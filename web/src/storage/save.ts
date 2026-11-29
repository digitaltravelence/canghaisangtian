import type { FarmState } from '../model/types.js';
import { validateState } from './validate.js';
import { readWindowsSave } from './windows-xml.js';

export interface StorageLike {
  getItem(key:string):string|null;
  setItem(key:string,value:string):void;
}

const CURRENT='canghai.farm.v1';
const BACKUP=CURRENT+'.bak';
const MAX_LENGTH=4*1024*1024;

export function decodeSave(text:string, now=Math.floor(Date.now()/1000)):FarmState {
  if(text.length>MAX_LENGTH)throw new Error('存档超过 4 MiB。');
  const clean=text.trim();
  if(clean.startsWith('<'))return validateState(readWindowsSave(clean,now));
  const parsed:unknown=JSON.parse(clean);
  return validateState(parsed);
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
export function encodeSave(state:FarmState):string {
  // Keep the Windows fields persisted by the original; movement reservations are transient.
  return JSON.stringify({...state,plots:state.plots.map(p=>({...p,careOwner:0,careExecuting:false,alertSeconds:0}))});
}
export class SaveStore {
  private previous:string|null|undefined;
  private previousBackup:string|null|undefined;
  private recovered=false;
  private damaged=false;
  constructor(private readonly storage:StorageLike = globalThis.localStorage) {}
  load():FarmState|null {
    const main=this.storage.getItem(CURRENT),backup=this.storage.getItem(BACKUP);
    this.previous=main;this.previousBackup=backup;
    this.recovered=false;
    this.damaged=false;
    for(const [i,raw] of [main,backup].entries()){
      if(!raw)continue;
      try { const state=decodeSave(raw);this.recovered=i===1;return state; }catch{ /* Try the backup. */ }
    }
    if(main!==null||backup!==null){
      this.damaged=true;
      throw new Error('农场存档和备份均无法读取，请导入有效备份。');
    }
    return null;
  }
  save(state:FarmState):void {
    if(this.previous===undefined)this.load();
    if(this.damaged)throw new Error('原存档已损坏，请在设置中导入备份。');
    this.commit(encodeSave(state));
  }
  /** Called only after the user has previewed and confirmed a replacement. */
  replace(state:FarmState):void {
    const next=encodeSave(state);
    decodeSave(next);
    if(this.previous===undefined){
      try{this.load();}catch(error){if(!this.damaged)throw error;}
    }
    this.commit(next);
  }
  private commit(next:string):void {
    const current=this.storage.getItem(CURRENT);
    if(current!==this.previous||this.storage.getItem(BACKUP)!==this.previousBackup)
      throw new Error('其他窗口已更新农场，请刷新或导出当前进度。');
    if(next===current){this.previous=current;return;}
    if(current&&!this.recovered&&!this.damaged){
      this.storage.setItem(BACKUP,current);
      this.previousBackup=current;
    }
    this.storage.setItem(CURRENT,next);
    this.previous=next;this.recovered=false;this.damaged=false;
  }
}
