import { CROPS, DOTNET_EPOCH_SECONDS, INT_MAX } from '../data/catalog.js';
import { Farm } from '../model/farm.js';
import { emptyBatch, emptyFlight, emptyPlot, newState } from '../model/types.js';
import type { CareKind, FarmState, Plot, WarehouseLot } from '../model/types.js';

function child(e:Element,key:string):Element|undefined {return Array.from(e.children).find(n=>n.tagName===key);}
function list(e:Element,key:string):Element[]{return Array.from(child(e,key)?.children??[]);}
function integer(raw:string):number {
  if(!/^-?\d+$/.test(raw))throw new Error('旧档内含无效整数。');
  const n=Number(raw);if(!Number.isSafeInteger(n))throw new Error('旧档数值超出支持范围。');return n;
}
function num(e:Element,k:string,fallback=0):number {
  const n=child(e,k);return n?integer(n.textContent?.trim()??''):fallback;
}
function decimal(e:Element,k:string):number {
  const n=child(e,k);if(!n)return 0;
  const v=Number(n.textContent?.trim());if(!Number.isFinite(v))throw new Error('无效的飞行坐标。');return v;
}
function bool(raw:string):boolean {
  if(raw==='true'||raw==='1')return true;if(raw==='false'||raw==='0')return false;
  throw new Error('旧档包含无效的布尔值。');
}
function flag(e:Element,k:string,fallback=false):boolean {
  const n=child(e,k);return n?bool(n.textContent?.trim()??''):fallback;
}
function nums(e:Element,k:string):number[]{return list(e,k).map(n=>integer(n.textContent?.trim()??''));}
function flags(e:Element,k:string):boolean[]{return list(e,k).map(n=>bool(n.textContent?.trim()??''));}
function timestamp(e:Element,k:string):number {const t=num(e,k);return t===0?0:t-DOTNET_EPOCH_SECONDS;}
function care(e:Element,k:string):CareKind {
  const s=(child(e,k)?.textContent??'None').trim().toLowerCase();
  if(s==='water'||s==='pest'||s==='bird'||s==='none')return s;throw new Error('未知的田间事件。');
}
function readPlot(e:Element):Plot {
  return {...emptyPlot(),opened:flag(e,'Opened'), cropId:num(e,'CropId',-1), planted:timestamp(e,'Planted'),
    watered:flag(e,'Watered'),premium:flag(e,'Premium'),fertilized:flag(e,'AutoFed'),legacyYieldBonus:num(e,'LegacyYieldBonus'),
    careAlert:care(e,'CareAlert'),careTried:num(e,'CareTried'),careLesson:flag(e,'CareLesson'),
    finalCareWarning:flag(e,'FinalCareWarning'),severeCareRisk:flag(e,'SevereCareRisk'),terminalCareRisk:flag(e,'TerminalCareRisk'),
    careThreat:num(e,'CareThreat'),careLoss:num(e,'CareLoss'),lossCause:care(e,'LossCause'),frozenYield:num(e,'FrozenYield',-1),
    frozenBaseYield:num(e,'FrozenBaseYield')};
}
function lot(e:Element):WarehouseLot {
  return {firstOrder:num(e,'FirstOrder'),batchOrder:num(e,'BatchOrder'),cropId:num(e,'CropId'),
    quantity:num(e,'Quantity'),premium:flag(e,'Premium')};
}

// Keep queue arithmetic exact and fast even when a Windows long is already past 2^53.
// All pending serials are contiguous across the warehouse and the aircraft. A common
// base preserves ordering as well as the absolute identity exported in the JSON file.
function normalizeOrders(root:Element):string|undefined {
  const next=child(root,'NextSeedOrder');
  if(!next)return;
  function read(el:Element):bigint {
    const value=el.textContent?.trim()??'';
    if(!/^\d{1,19}$/.test(value)||BigInt(value)>9223372036854775807n)throw new Error('种子序号超出旧版范围。');
    return BigInt(value);
  }
  if(read(next)<=BigInt(Number.MAX_SAFE_INTEGER))return;
  const last=child(root,'LastSownOrder');
  if(!last)throw new Error('旧存档缺少播种序号。');
  const lots=[...list(root,'SeedWarehouse'),...list(root,'SeederFlights').flatMap(f=>list(f,'Cargo'))];
  const serials:Element[]=[next,last];
  let base=read(last);
  for(const l of lots){
    const batch=child(l,'BatchOrder'),first=child(l,'FirstOrder');
    if(!batch||!first)throw new Error('旧种子批次序号不完整。');
    const possibleBase=read(batch)-1n;
    if(possibleBase<base)base=possibleBase;
    serials.push(batch,first);
  }
  if(base<0n)throw new Error('旧种子批次序号无效。');
  for(const el of serials)el.textContent=String(read(el)-base);
  return String(base);
}

function migrateEquipment(root:Element,s:FarmState,version:number):void {
  const original=version===0, owned=flags(root,'MachinesOwned'), drones=num(root,'DroneCount');
  if(owned.length!==(original?3:4)||drones<0||drones>36)throw new Error('旧档设备数量不正确。');
  const harvests=original?3:5;
  for(let i=0;i<harvests;i++)if(s.seeds[i]||s.stock[i])s.legacyCropMask|=1<<i;
  for(const p of s.plots)if(p.cropId>=0){s.legacyCropMask|=1<<p.cropId;if(owned[1])p.legacyYieldBonus=2;}
  if(!original){
    const stage=num(root,'GreenhouseStage'),deposits=nums(root,'GreenhouseDelivered');
    if(stage<0||stage>4)throw new Error('旧档任务阶段无效。');
    if(stage<3&&deposits.length){
      if(deposits.length!==10)throw new Error('旧档订单库存无效。');
      deposits.forEach((amount,i)=>{
        const bag=i<5?s.stock:s.seeds,idx=i%5;
        if(amount<0||bag[idx]+amount>INT_MAX)throw new Error('旧档订单数量无效。');
        bag[idx]+=amount;
      });
    }
    if(stage>=1)s.legacyCropMask|=14;
    if(stage>=2)s.legacyCropMask|=16;
  }
  owned.forEach((owns,id)=>{s.machineCounts[id]=Number(owns);});
  if(original){
    if(owned[0])s.starCredits+=30;
    s.machineCounts[0]=0;
  }else s.machineCounts[2]=Math.max(s.machineCounts[2],drones);
  if(s.machineCounts[1])s.cultivationBatches.push(emptyBatch());
}
function migratePlots(s:FarmState,version:number,now:number):void {
  const old=s.plots,farm=new Farm(s),v0=version===0;
  const oldSeconds=[32,48,64], oldYields=[4,5,6];
  const migrationClock=now+(v0?s.timeBonus:0);
  function refund(p:Plot):void {
    if(p.cropId<0)return;
    const id=p.cropId,seconds=v0?oldSeconds[id]:farm.growthSeconds(p);
    if(p.planted+seconds>migrationClock){(p.premium?s.premiumSeeds:s.seeds)[id]++;return;}
    const amount=v0?oldYields[id]+p.legacyYieldBonus:farm.getCareYield(old.indexOf(p),migrationClock);
    s.stock[id]+=amount;
  }
  if(old.length===9){old.forEach(refund);s.plots=Array.from({length:36},emptyPlot);}
  else if(old.length!==36){
    const cols=old.length/4;
    const at=(row:number,col:number)=>old[row*cols+(cols===11?Math.floor(col/2)+(col%2===0?0:6):col)];
    const field=Array.from({length:36},(_,i)=>at(Math.floor(i/9),i%9));
    const overflow:{row:number;column:number;plot:Plot}[]=[];
    for(let row=0;row<4;row++){
      let dst=row*9+8;
      for(let col=9;col<cols;col++){
        const p=at(row,col);if(!p.opened)continue;
        while(dst>=row*9&&field[dst].opened)dst--;
        if(dst>=row*9)field[dst--]=p;
        else overflow.push({row,column:col,plot:p});
      }
    }
    for(const move of overflow){
      let best=-1,distance=Infinity;
      field.forEach((p,i)=>{
        const d=(move.column-i%9)**2+(move.row-Math.floor(i/9))**2;
        if(!p.opened&&d<distance){best=i;distance=d;}
      });
      if(best>=0)field[best]=move.plot;else refund(move.plot);
    }
    for(let n=farm.openCount;n>36;n--)s.cash+=(n-5)*500;
    s.plots=field;
  }
  if(v0){
    for(const p of s.plots)if(p.cropId>=0)p.planted+=oldSeconds[p.cropId]-CROPS[p.cropId].seconds-s.timeBonus;
    s.legacySeedCatalog=true;s.harvestCount=Number(s.hasHarvested);
    s.seeds.push(0,0);s.stock.push(0,0);
  }else if(version===1){
    for(const p of s.plots)if(p.cropId===0)p.planted+=32-CROPS[0].seconds;
  }
}
export function readWindowsSave(text:string,now:number) {
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('存档不支持 DTD 或外部实体。');
  const parsed=new DOMParser().parseFromString(text,'application/xml'),root=parsed.documentElement;
  if(root.tagName!=='FarmState'||parsed.getElementsByTagName('parsererror').length)throw new Error('未识别的农场 XML。');
  const version=num(root,'SaveVersion');
  if(version<0||version>5)throw new Error('不支持的 Windows 存档版本：'+version);
  const s=newState(), beginning=timestamp(root,'Beginning');
  if(!Number.isSafeInteger(beginning)||beginning<=0)throw new Error('农场开始时间无效。');
  Object.assign(s,{beginning,timeBonus:num(root,'TimeBonus'),cash:num(root,'Cash',40),fertilizer:num(root,'Fertilizer',2),
    starCredits:num(root,'Tide'),harvestCount:num(root,'HarvestCount'),legacyCropMask:num(root,'LegacyCropMask'),
    legacySeedCatalog:flag(root,'LegacySeedCatalog'),hasHarvested:flag(root,'HasHarvested'),hasTraveled:flag(root,'HasTraveled'),
    careLessons:num(root,'CareLessons'),hasChasedBird:flag(root,'HasChasedBird'),hasClearedPests:flag(root,'HasClearedPests'),
    seeds:nums(root,'Seeds'),stock:nums(root,'Stock'),plots:list(root,'Plots').map(readPlot)});
  const cropCount=version===0?3:5;
  if(s.seeds.length!==cropCount||s.stock.length!==cropCount||![9,36,40,44].includes(s.plots.length)||
     s.plots.some(p=>p.cropId< -1||p.cropId>=cropCount||s.plots.length!==9&&!p.opened&&p.cropId>=0))
    throw new Error('旧档的作物或田块无效。');
  if(version<3)migrateEquipment(root,s,version);
  else {
    s.machineCounts=nums(root,'MachineCounts');
    s.premiumSeeds=nums(root,'PremiumSeeds');
    s.automationWorkMask=num(root,'AutomationWorkMask');
    s.cultivationBatches=list(root,'CultivationBatches').map(b=>({cropId:num(b,'CropId',-1),quantity:num(b,'Quantity'),readyAt:timestamp(b,'ReadyAt')}));
  }
  if(version>=4){
    const orderBase=normalizeOrders(root);if(orderBase!==undefined)s.seedOrderBase=orderBase;
    s.seedWarehouse=list(root,'SeedWarehouse').map(lot);s.nextSeedOrder=num(root,'NextSeedOrder',1);
    s.lastSownOrder=num(root,'LastSownOrder');s.autoSowEnabled=flag(root,'AutoSowEnabled');
    s.seederFlights=list(root,'SeederFlights').map(f=>({
      cargo:list(f,'Cargo').map(lot),targetPlot:num(f,'TargetPlot',-1),returning:flag(f,'Returning'),hasPosition:flag(f,'HasPosition'),
      height:decimal(f,'Height'),groundX:decimal(f,'GroundX'),groundY:decimal(f,'GroundY')
    }));
  }else {
    if(!Number.isInteger(s.machineCounts[6])||s.machineCounts[6]<0||s.machineCounts[6]>36)throw new Error('播种机数量无效。');
    s.seederFlights=Array.from({length:s.machineCounts[6]},emptyFlight);
    s.autoSowEnabled=flag(root,'AutoSowEnabled');
  }
  if(version>=5){s.catchStock=nums(root,'CatchStock');s.catchDiscovered=flags(root,'CatchDiscovered');}
  migratePlots(s,version,now);
  // An XML farm has v5 entitlements after the historical layout/equipment migrations.
  // Route it through the same progression upgrade as a pre-progression Web snapshot.
  return {...s,saveVersion:5 as const};
}
