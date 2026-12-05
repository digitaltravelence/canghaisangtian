import type { FarmState } from '../model/types.js';
import { newState } from '../model/types.js';
import { farmDay } from '../model/field-care.js';
import { validateState } from './validate.js';
import { readWindowsSave } from './windows-xml.js';

export interface StorageLike {
  getItem(key:string):string|null;
  setItem(key:string,value:string):void;
}

const CURRENT='canghai.farm.v1';
const MAX_LENGTH=4*1024*1024;

const SLOT_IDS = [1, 2, 3, 4] as const;
type SlotMode = 'load' | 'create' | 'overwrite';
export interface SlotSummary {
  id: number;
  status: 'empty' | 'saved' | 'damaged';
  savedAt: number | null;
  day: number;
  opened: number;
  harvests: number;
  cash: number;
  stars: number;
}
interface DiskPair { main: string | null; backup: string | null; }
interface Snapshot extends DiskPair {
  state: FarmState | null;
  status: SlotSummary['status'];
  recovered: boolean;
  savedAt: number | null;
  order: bigint;
}
function slotKey(id:number) {
  if(!Number.isInteger(id)||id<1||id>4)throw new Error('无效的存档位。');
  return id===1 ? CURRENT : CURRENT+'.slot'+id;
}
function sameVersion(a: DiskPair | undefined, b: DiskPair): boolean {
  return a!==undefined && a.main===b.main && a.backup===b.backup;
}
function conflict():never { throw new Error('其他窗口已更新农场，请刷新或导出当前进度。'); }

function readRecord(text:string, now:number, legacySettings?:unknown) {
  if(text.length>MAX_LENGTH)throw new Error('存档超过 4 MiB。');
  const clean=text.trim();
  let parsed=clean.startsWith('<')?readWindowsSave(clean,now):JSON.parse(clean);
  let savedAt:number|null=null, order=0n;
  // Local slot metadata never travels with exported/imported farm progress.
  if(parsed && typeof parsed==='object' && 'storageSlot' in parsed){
    const {storageSlot,...farm}=parsed;
    parsed=farm;
    if(Number.isSafeInteger(storageSlot?.savedAt)&&storageSlot.savedAt>0&&storageSlot.savedAt<=8_640_000_000_000_000)savedAt=storageSlot.savedAt;
    const rank=storageSlot?.order;
    if(typeof rank==='string'&&/^\d{1,64}$/.test(rank))order=BigInt(rank);
    else if(typeof rank==='number'&&Number.isSafeInteger(rank)&&rank>=0)order=BigInt(rank);
  }
  return {state:validateState(parsed,legacySettings),savedAt,order};
}
export function decodeSave(text:string, now=Math.floor(Date.now()/1000)):FarmState {
  return readRecord(text,now).state;
}
/** File.text() always uses UTF-8. Older .NET XML exports may carry UTF-16 on disk. */
export async function decodeSaveFile(file:Blob, now=Math.floor(Date.now()/1000)):Promise<FarmState> {
  if(file.size>MAX_LENGTH)throw new Error('存档超过 4 MiB。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const little=(bytes[0]===0xff&&bytes[1]===0xfe)||(bytes[0]!==0&&bytes[1]===0);
  const big=(bytes[0]===0xfe&&bytes[1]===0xff)||(bytes[0]===0&&bytes[1]!==0);
  const encoding=little?'utf-16le':big?'utf-16be':'utf-8';
  return decodeSave(new TextDecoder(encoding,{fatal:true}).decode(bytes),now);
}
function portableState(state:FarmState) {
  // Keep the Windows fields persisted by the original; movement reservations are transient.
  return {...state,plots:state.plots.map(p=>({...p,careOwner:0,careExecuting:false,alertSeconds:0}))};
}
export function encodeSave(state:FarmState):string {
  return JSON.stringify(portableState(state));
}
export class SaveStore {
  private selected=1;
  private observed?:DiskPair;
  private damaged=false;
  private readonly snapshots=new Map<number,Snapshot>();
  private readonly quotes=new WeakMap<SlotSummary,Snapshot>();
  constructor(private readonly storage:StorageLike = globalThis.localStorage) {}

  get activeSlot():number {return this.selected;}
  get activeDamaged():boolean {return this.damaged;}

  private legacySettings():unknown {
    let audio={};
    try{audio=JSON.parse(this.storage.getItem('canghai.audio.v1')??'{}');}catch{/* Malformed old audio preferences use defaults. */}
    return {...audio,toolHintSeen:this.storage.getItem('canghai.help.tool-toggle.v1')==='1'};
  }
  private snapshot(id:number):Snapshot {
    const key=slotKey(id), main=this.storage.getItem(key), backup=this.storage.getItem(key+'.bak');
    const previous=this.snapshots.get(id);
    if(previous && previous.main===main && previous.backup===backup)return previous;
    const slot:Snapshot={main,backup,state:null,status:main===null&&backup===null?'empty':'damaged',recovered:false,savedAt:null,order:0n};
    for(const [index,raw] of [main,backup].entries()){
      if(!raw)continue;
      try{
        const record=readRecord(raw,Math.floor(Date.now()/1000),id===1?this.legacySettings():undefined);
        Object.assign(slot,record,{status:'saved',recovered:index===1});
        break;
      }catch{/* Try this slot's previous copy before reporting damage. */}
    }
    this.snapshots.set(id,slot);
    return slot;
  }
  listSlots():SlotSummary[] {
    const now=Math.floor(Date.now()/1000);
    return SLOT_IDS.map(id=>{
      const slot=this.snapshot(id), state=slot.state;
      const summary:SlotSummary={id,status:slot.status,savedAt:slot.savedAt,
        day:state?farmDay(state,now):0,opened:state?.plots.filter(p=>p.opened).length??0,
        harvests:state?.harvestCount??0,cash:state?.cash??0,stars:state?.starCredits??0};
      this.quotes.set(summary,slot);
      return summary;
    });
  }
  load():FarmState|null {
    if(!this.observed){
      for(const id of SLOT_IDS){
        if(this.snapshot(id).order>this.snapshot(this.selected).order)this.selected=id;
      }
    }
    const slot=this.snapshot(this.selected);
    this.observed=slot;
    this.damaged=slot.status==='damaged';
    if(this.damaged)throw new Error('农场存档和备份均无法读取，请导入有效备份。');
    return slot.state?structuredClone(slot.state):null;
  }
  save(state:FarmState,touch=false):void {
    if(!this.observed)this.load();
    if(this.damaged)throw new Error('原存档已损坏，请在设置中导入备份。');
    const slot=this.snapshot(this.selected);
    if(!sameVersion(this.observed,slot))conflict();
    const same=slot.state!==null && !slot.recovered && slot.savedAt!==null && encodeSave(state)===encodeSave(slot.state);
    if(!same||touch)this.write(this.selected,slot,state,Date.now(),slot.order,!same);
  }
  replace(state:FarmState):void {
    const valid=decodeSave(encodeSave(state));
    if(!this.observed){
      try{this.load();}catch(error){if(!this.damaged)throw error;}
    }
    const slot=this.snapshot(this.selected);
    if(!sameVersion(this.observed,slot))conflict();
    this.write(this.selected,slot,valid,Date.now(),slot.order,true);
  }

  resumeBackup(text:string):FarmState {
    const backup=decodeSave(text);
    const slots=SLOT_IDS.map(id=>({id,slot:this.snapshot(id)}));
    const match=slots.filter(({slot})=>slot.state?.beginning===backup.beginning)
      .sort((a,b)=>b.slot.state!.harvestCount-a.slot.state!.harvestCount ||
        (b.slot.savedAt??0)-(a.slot.savedAt??0))[0];
    const target=match??slots.find(({slot})=>slot.status==='empty');
    if(!target)throw new Error('四个存档位都已占用，请在设置中选择要导入的存档位。');
    const {id,slot}=target;
    const current=slot.state;
    const keep=current!==null && current.harvestCount>=backup.harvestCount;
    const state=keep?current:backup;
    const order=slots.reduce((max,s)=>s.slot.order>max?s.slot.order:max,0n)+1n;
    this.write(id,slot,state,Date.now(),order,!keep);
    return structuredClone(state);
  }

  activate(id:number,mode:SlotMode,expected?:SlotSummary):FarmState {
    const slot=this.snapshot(id);
    if(!this.observed){
      try{this.load();}catch(error){if(!this.damaged)throw error;}
    }
    if(!sameVersion(this.observed,this.snapshot(this.selected)))conflict();
    if(expected && (expected.id!==id || !this.quotes.has(expected) || id!==this.selected && !sameVersion(this.quotes.get(expected),slot)))conflict();
    if(mode==='load' && !slot.state)throw new Error(slot.status==='damaged'?'此存档位已损坏。':'此存档位为空。');
    if(mode==='create' && slot.status!=='empty')throw new Error('存档位已有农场，请确认后再覆盖。');
    if(mode==='overwrite' && (!expected||slot.status==='empty'))throw new Error('请先确认要覆盖的存档位。');
    if(mode!=='load' && mode!=='create' && mode!=='overwrite')throw new Error('无效的存档操作。');
    const next=mode==='load'?slot.state!:newState();
    // The resume order is part of the target's atomic write. A quota failure cannot switch farms,
    // and an older tab's ordinary autosaves never take back the last explicit selection.
    const latest=SLOT_IDS.reduce((max,slotId)=>{
      const order=this.snapshot(slotId).order;
      return order>max?order:max;
    },0n);
    const order=latest+1n;
    if(order.toString().length>64)throw new Error('存档位切换序号超出范围，当前农场仍可导出。');
    this.write(id,slot,next,mode==='load'?slot.savedAt:Date.now(),order,mode==='overwrite');
    return structuredClone(next);
  }

  private write(id:number,slot:Snapshot,state:FarmState,savedAt:number|null,order:bigint,rotate:boolean) {
    const key=slotKey(id), main=JSON.stringify({...portableState(state),storageSlot:{savedAt,order:order.toString()}});
    if(main.length>MAX_LENGTH)throw new Error('存档超过 4 MiB。');
    if(!sameVersion(slot,this.snapshot(id)))conflict();
    let backup=slot.backup;
    if(rotate && slot.status==='saved' && !slot.recovered && slot.main!==null && slot.main!==backup){
      this.storage.setItem(key+'.bak',slot.main);
      backup=slot.main;
      // The primary may still fail to write, e.g. browser quota. Permit a safe retry.
      if(this.selected===id)this.observed={main:slot.main,backup};
    }
    this.storage.setItem(key,main);
    this.selected=id;
    this.observed={main,backup};
    this.damaged=false;
  }
}
