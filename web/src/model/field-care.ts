import { CROPS, CROP_ORDER, MACHINES, DOTNET_EPOCH_SECONDS } from '../data/catalog.js';
import { BIRD_EVENT_PLOTS, CROP_REQUIREMENTS, plotPrice } from '../data/progression.js';
import { countCropTypes, progressionMasks, requirementHint } from './progression.js';
import { emptyPlot, newState } from './types.js';
import type { FarmState, Plot, CareKind } from './types.js';

const bits = {none:0, water:1, pest:2, bird:4};
const kinds = {none:0, water:1, pest:2, bird:3};
export function farmDay(state: FarmState, now: number): number {
  return 1 + Math.floor(Math.max(0, now + state.timeBonus - state.beginning) / 90);
}
function clearAlert(p: Plot): void {
  p.careAlert='none'; p.careLesson=p.finalCareWarning=p.severeCareRisk=p.terminalCareRisk=false;
  p.alertSeconds=p.careThreat=p.careOwner=0; p.careExecuting=false;
}
function careRoll(p: Plot, i: number, kind: CareKind): number {
  // Windows hashes its .NET epoch planting time in unsigned 32-bit arithmetic.
  let x=(p.planted+DOTNET_EPOCH_SECONDS) ^ Math.imul(i+1,0x9e3779b9) ^ Math.imul(kinds[kind],0x85ebca6b);
  x = Math.imul(x^(x>>>16),0x85ebca6b);
  x = Math.imul(x^(x>>>13),0xc2b2ae35);
  return (x^(x>>>16))>>>0;
}
function prompt(kind:CareKind, lesson:boolean):string {
  if(kind==='water')return '水滴表示作物需要水，点气泡或拿水壶点作物，走近浇水。';
  const hint=kind==='pest'?'叶片上有虫，点虫子或作物，走近捉虫。':'飞鸟在谷物上盘旋，点气泡或作物，走近驱赶。';
  return hint+(lesson?' 首次练习不会损失收成。':'');
}
export class Fields {
  readonly state: FarmState;
  private careWasVisible=false;
  private lastCareView=0;
  private nextCareDelay=0;
  private readonly unlockNotices: string[] = [];
  constructor(state: FarmState = newState()) {
    this.state=state;
    Object.assign(state, progressionMasks(state));
  }
  protected updateProgression(): void {
    const {unlockedCropMask, unlockedMachineMask} = progressionMasks(this.state);
    const newCrops = unlockedCropMask & ~this.state.unlockedCropMask;
    const newMachines = unlockedMachineMask & ~this.state.unlockedMachineMask;
    this.state.unlockedCropMask = unlockedCropMask;
    this.state.unlockedMachineMask = unlockedMachineMask;
    for (const id of CROP_ORDER) {
      if (newCrops & (1 << id)) this.unlockNotices.push(CROPS[id].name+'种子');
    }
    for (let id=0;id<MACHINES.length;id++) {
      if (newMachines & (1 << id)) this.unlockNotices.push(MACHINES[id].name);
    }
  }
  drainUnlocks(): string[] {return this.unlockNotices.splice(0);}
  get unlockedCropCount(): number {return countCropTypes(this.state.unlockedCropMask);}
  cropUnlocked(id:number):boolean {return !!CROPS[id] && !!(this.state.unlockedCropMask & (1 << id));}
  cropUnlockHint(id:number):string {
    if (!CROPS[id]) return '未知种子';
    return this.cropUnlocked(id) ? '已解锁' : requirementHint(this.state,CROP_REQUIREMENTS[id]);
  }
  get openCount(): number { return this.state.plots.reduce((n,p)=>n+Number(p.opened),0); }
  get nextPlotCost(): number { return plotPrice(this.openCount+1); }
  day(now:number): number { return farmDay(this.state,now); }
  rest():void { this.state.timeBonus+=90; }
  machineCount(id:number):number { return this.state.machineCounts[id]??0; }
  growthSeconds(p:Plot):number {
    const seconds=CROPS[p.cropId]?.seconds??0;
    return p.premium?Math.ceil(seconds*0.8):seconds;
  }
  baseYield(p:Plot):number {
    const qty=CROPS[p.cropId]?.yield??0;
    return (p.premium?Math.floor(qty*1.5):qty)+p.legacyYieldBonus;
  }
  left(i:number, now:number):number {
    const p=this.state.plots[i];
    return !p || p.cropId<0 ? 0 : Math.max(p.careExecuting?1:0,p.planted+this.growthSeconds(p)-now);
  }
  till(i:number):boolean {
    const p=this.state.plots[i], cost=this.nextPlotCost;
    if(!p||p.opened||this.state.cash<cost)return false;
    p.opened=true; this.state.cash-=cost; this.updateProgression(); return true;
  }
  uproot(i:number):boolean {
    const p=this.state.plots[i];
    if(!p?.opened || p.cropId<0||p.careExecuting)return false;
    Object.assign(p,emptyPlot(),{opened:true}); return true;
  }
  canPlant(i:number):boolean {const p=this.state.plots[i]; return !!p?.opened&&p.cropId<0;}
  protected plant(i:number,cropId:number,now:number,premium:boolean):void {
    Object.assign(this.state.plots[i],emptyPlot(),{opened:true,cropId,planted:now,premium});
  }
  sow(i:number,cropId:number,now:number,premium=false):boolean {
    const bags=premium?this.state.premiumSeeds:this.state.seeds;
    if(!this.canPlant(i)||!this.cropUnlocked(cropId)||bags[cropId]<1)return false;
    bags[cropId]--; this.plant(i,cropId,now,premium);
    for(const f of this.state.seederFlights) if(f.targetPlot===i && f.cargo.length) { f.returning=true;f.targetPlot=-1; }
    return true;
  }
  canWater(i:number,now:number):boolean {
    const p=this.state.plots[i];return !!p&&p.cropId>=0&&!p.watered&&p.careAlert==='water'&&this.left(i,now)>0;
  }
  private applyWater(p:Plot):void {p.watered=true; p.planted-=5; clearAlert(p);}
  water(i:number,now:number):boolean {
    if(!this.canWater(i,now)||this.state.plots[i].careExecuting)return false;
    this.applyWater(this.state.plots[i]);return true;
  }
  canFeed(i:number,now:number):boolean {
    const p=this.state.plots[i];return !!p?.opened&&p.cropId>=0&&this.state.fertilizer>0&&!p.fertilized&&
      !p.careExecuting&&p.frozenYield<0&&now>=p.planted&&this.left(i,now)>0;
  }
  feed(i:number,now:number):boolean {
    if(!this.canFeed(i,now))return false;
    const p=this.state.plots[i];this.state.fertilizer--;p.planted-=20;p.fertilized=true;return true;
  }
  canAutoFeed(i:number,now:number):boolean { return this.machineCount(5)>0&&this.canFeed(i,now); }
  autoFeed(i:number,now:number):boolean { return this.canAutoFeed(i,now)&&this.feed(i,now); }
  getCareYield(i:number,now:number,normal=this.baseYield(this.state.plots[i])):number {
    const p=this.state.plots[i];if(!p||p.cropId<0||this.left(i,now)>0)return 0;
    if(p.frozenYield<0) {
      if(this.careWasVisible&&now>=this.lastCareView&&now-this.lastCareView<=1&&p.careThreat>0&&
        (p.careAlert==='pest'||p.careAlert==='bird')) {p.careLoss=p.careThreat;p.lossCause=p.careAlert;}
      p.frozenBaseYield=normal;
      p.frozenYield=p.careLoss>=100?0:Math.max(1,Math.floor((normal*(100-p.careLoss)+50)/100));
    }
    clearAlert(p);return p.frozenYield;
  }
  harvestCareNote(i:number,now:number):string {
    const plot=this.state.plots[i];
    if(!plot || plot.cropId<0 || this.left(i,now)>0)return '';
    this.getCareYield(i,now);
    if(plot.careLoss===0)return '';
    const cause=plot.lossCause==='bird'?'鸟害':'虫害';
    const loss=plot.careLoss===100?'绝收':'减产 '+plot.careLoss+'%';
    return cause+loss+'（原产 '+plot.frozenBaseYield+' 份）';
  }
  harvest(i:number,now:number):number {
    const p=this.state.plots[i];
    if(!p||p.cropId<0||this.left(i,now)>0)return 0;
    const qty=this.getCareYield(i,now);
    this.state.stock[p.cropId]+=qty;
    Object.assign(p,emptyPlot(),{opened:true});
    this.state.hasHarvested=true; this.state.harvestCount=Math.min(2147483647,this.state.harvestCount+1);
    this.updateProgression();
    return qty;
  }
  private liveCare(i:number,kind:CareKind,now:number):boolean {
    const p=this.state.plots[i];return !!p&&kind!=='none'&&p.cropId>=0&&p.careAlert===kind&&this.left(i,now)>0&&
      (kind!=='water'||this.canWater(i,now));
  }
  careAvailable(i:number,kind:CareKind,now:number):boolean {return this.liveCare(i,kind,now)&&this.state.plots[i].careOwner===0;}
  careReservedBy(i:number,kind:CareKind,owner:number,now:number):boolean {
    return owner!==0&&this.liveCare(i,kind,now)&&this.state.plots[i].careOwner===owner;
  }
  tryReserveCare(i:number,kind:CareKind,owner:number,now:number):boolean {
    if(!owner||!this.liveCare(i,kind,now))return false;
    const p=this.state.plots[i];if(p.careOwner&&p.careOwner!==owner)return false;
    p.careOwner=owner;return true;
  }
  startCareWork(i:number,kind:CareKind,owner:number,now:number):boolean {
    if(!this.careReservedBy(i,kind,owner,now))return false;
    this.state.plots[i].careExecuting=true; return true;
  }
  releaseCare(i:number,owner:number):void {
    const p=this.state.plots[i];if(p?.careOwner===owner&&!p.careExecuting)p.careOwner=0;
  }
  finishCare(i:number,kind:CareKind,owner:number,now:number):boolean {
    if(!this.careReservedBy(i,kind,owner,now))return false;
    const p=this.state.plots[i];
    if(kind==='water')this.applyWater(p);
    else {
      if(owner<0&&kind==='bird')this.state.hasChasedBird=true;
      if(owner<0&&kind==='pest')this.state.hasClearedPests=true;
      clearAlert(p);
      if(owner<0)this.updateProgression();
    }
    return true;
  }
  private raise(i:number,p:Plot,left:number,watching:boolean):boolean {
    if(left<12)return false;
    const grown=1-left/this.growthSeconds(p);
    let kind:CareKind;
    if(grown>=.34&&grown<.57&&this.state.harvestCount>=5)kind='pest';
    else if(grown>=.60&&(p.cropId===0||p.cropId===2)&&(this.machineCount(2)>0||this.openCount>=BIRD_EVENT_PLOTS))kind='bird';
    else return false;
    if(!watching&&!this.machineCount(kind==='pest'?3:0))return false;
    const bit=bits[kind];if(p.careTried&bit)return false;
    const unseen=!(this.state.careLessons&bit),lesson=watching&&unseen,roll=careRoll(p,i,kind);
    if(!lesson&&roll%100>=(kind==='pest'?22:24)){if(!unseen)p.careTried|=bit;return false;}
    clearAlert(p);p.careTried|=bit;if(lesson)this.state.careLessons|=bit;
    p.careAlert=kind;p.careLesson=lesson;
    p.severeCareRisk=!lesson&&(Math.floor(roll/100)%5===0||p.careLoss>0);
    p.terminalCareRisk=p.severeCareRisk&&this.machineCount(2)>0&&this.openCount>=9&&Math.floor(roll/500)%8===0&&left>=22;
    return true;
  }
  advanceFieldCare(now:number,visibleSeconds:number,watching:boolean):{changed:boolean;message:string} {
    let changed=false,active=0,message='';
    const elapsed=Math.max(0,Math.min(.25,visibleSeconds));
    const continuous=watching&&this.careWasVisible&&now>=this.lastCareView&&now-this.lastCareView<=1;
    this.nextCareDelay=Math.max(0,this.nextCareDelay-elapsed);
    const plots=this.state.plots;
    for(let i=0;i<plots.length;i++) {
      const p=plots[i];if(p.cropId<0)continue;
      if(p.careExecuting){if(p.careAlert==='pest'||p.careAlert==='bird')active++;continue;}
      if(!continuous&&p.careAlert!=='none') {
        if(p.careThreat||p.finalCareWarning)changed=true;
        p.careThreat=0;p.finalCareWarning=false;p.alertSeconds=0;
      }
      const left=this.left(i,now);
      if(!left){if(p.frozenYield<0||p.careAlert!=='none'){this.getCareYield(i,now);changed=true;}continue;}
      if(p.careAlert==='none')continue;
      const bit=bits[p.careAlert];
      if(watching&&p.careOwner<=0&&!(this.state.careLessons&bit)){
        p.careLesson=true;this.state.careLessons|=bit;message ||= prompt(p.careAlert,true);changed=true;
      }
      if(p.careAlert==='water')continue;
      if(watching&&!p.careLesson&&(!p.careThreat||(p.finalCareWarning&&p.careThreat<100))){
        p.alertSeconds+=elapsed;
        if(p.alertSeconds>=10){
          const cause=p.careAlert==='bird'?'鸟害':'虫害';
          if(p.finalCareWarning){p.careThreat=100;message=cause+'威胁整茬收成，成熟前处理仍可救回。';}
          else {
            p.careThreat=p.severeCareRisk?50:25;
            if(p.terminalCareRisk&&left>=12){p.finalCareWarning=true;p.alertSeconds=0;message='第二次警报！'+cause+'正在加重。';}
            else message=cause+'若留到成熟，作物将减产 '+p.careThreat+'%。';
          }
          changed=true;
        }
      }
      active++;
    }
    this.careWasVisible=watching;this.lastCareView=now;
    const mayWater=watching||this.machineCount(4)>0;
    if(mayWater||this.machineCount(3)||this.machineCount(0))for(let i=0;i<plots.length;i++){
      const p=plots[i];if(p.cropId<0||p.careOwner||p.careLoss>=100||(p.careAlert!=='none'&&p.careAlert!=='water'))continue;
      const left=this.left(i,now);if(left<=0)continue;
      if(active<2&&this.nextCareDelay<=0&&this.raise(i,p,left,watching)){
        if(watching)message ||= prompt(p.careAlert,p.careLesson);
        this.nextCareDelay=4;active++;changed=true;continue;
      }
      const threshold=.12+((i+3*p.cropId)%7)*.02;
      if(!mayWater||p.careAlert!=='none'||p.watered||left<7||1-left/this.growthSeconds(p)<threshold)continue;
      p.careAlert='water';p.careLesson=watching&&!(this.state.careLessons&1);
      if(p.careLesson){this.state.careLessons|=1;message ||= prompt('water',true);}
      changed=true;
    }
    return {changed,message};
  }
}
