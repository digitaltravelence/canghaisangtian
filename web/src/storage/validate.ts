import { INT_MAX } from '../data/catalog.js';
import { progressionMasks } from '../model/progression.js';
import { defaultSettings, emptyPlot, newState } from '../model/types.js';
import type { CareKind, FarmSettings, FarmState, WarehouseLot } from '../model/types.js';

const isInt=(n:unknown,min=0,max=INT_MAX):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
function requireValue(condition:unknown,field:string):asserts condition {
  if(!condition)throw new Error('无效的农场存档字段：'+field);
}
const record=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&!Array.isArray(o);
const intArray=(value:unknown,size:number)=>Array.isArray(value)&&value.length===size&&value.every(v=>isInt(v));
const kinds:CareKind[]=['none','water','pest','bird'];
const kind=(value:unknown):boolean=>kinds.includes(value as CareKind);

function readSettings(value:unknown, legacy:unknown):FarmSettings {
  const settings=defaultSettings();
  if(value!==undefined)requireValue(record(value),'设置');
  const source=value??legacy;
  if(!record(source))return settings;
  for(const channel of ['master','music','effects'] as const){
    const volume=source[channel];
    const enabledKey=`${channel}On` as const, enabled=source[enabledKey];
    // Earlier v6 farms had only the two individual channels.
    if(channel==='master' && volume===undefined && enabled===undefined)continue;
    if(value!==undefined){
      requireValue(typeof volume==='number'&&Number.isFinite(volume)&&volume>=0&&volume<=100,channel);
      requireValue(typeof enabled==='boolean',enabledKey);
    }
    if(typeof volume==='number'&&Number.isFinite(volume))settings[channel]=Math.max(0,Math.min(100,volume));
    if(typeof enabled==='boolean')settings[enabledKey]=enabled;
  }
  if(value!==undefined&&source.toolHintSeen!==undefined)requireValue(typeof source.toolHintSeen==='boolean','道具引导');
  settings.toolHintSeen=source.toolHintSeen===true;
  return settings;
}

// v5 stored purchase prerequisites and inventory, but had no cash-sales ledger.
function upgradeV5Progress(s:FarmState):void {
  const oldHarvestGoals=[0,5,10,1,20];
  let crops=s.legacyCropMask&31;
  if(s.legacySeedCatalog)crops|=(1<<1)|(1<<2);
  for(let id=0;id<oldHarvestGoals.length;id++){
    if(s.harvestCount>=oldHarvestGoals[id] || s.seeds[id]>0 || s.premiumSeeds[id]>0 || s.stock[id]>0)crops|=1<<id;
  }
  for(const plot of s.plots)if(plot.cropId>=0)crops|=1<<plot.cropId;
  for(const batch of s.cultivationBatches)if(batch.quantity)crops|=1<<batch.cropId;
  for(const lot of s.seedWarehouse)crops|=1<<lot.cropId;
  for(const flight of s.seederFlights)for(const lot of flight.cargo)crops|=1<<lot.cropId;

  const fields=s.plots.filter(p=>p.opened).length;
  const harvester=s.machineCounts[2]>0;
  // The old harvester had no milestone. An unpurchased first machine follows the new land gate.
  const earned=[s.hasChasedBird,s.harvestCount>=5,harvester,s.hasClearedPests,harvester,
    harvester&&fields>=6,harvester&&fields>=8];
  s.unlockedCropMask=crops;
  s.unlockedMachineMask=earned.reduce((mask,met,id)=>met||s.machineCounts[id]>0?mask|(1<<id):mask,0);
  s.lifetimeCashIncome=0;
  s.saveVersion=6;
}

// Validate the whole snapshot before replacing either slot. Session-only care claims
// are cleared because their owners and animation timers are not persisted.
export function validateState(input:unknown,legacySettings?:unknown):FarmState {
  requireValue(record(input),'根节点');
  const legacy=input.saveVersion===5;
  requireValue(legacy||input.saveVersion===6,'版本');
  if(!legacy){
    requireValue(isInt(input.unlockedCropMask,1,31)&&(input.unlockedCropMask&1)===1,'种子解锁记录');
    requireValue(isInt(input.unlockedMachineMask,0,127),'设备解锁记录');
    requireValue(isInt(input.lifetimeCashIncome,0,Number.MAX_SAFE_INTEGER),'累计现钱收入');
  }
  for(const key of ['timeBonus','beginning'])requireValue(isInt(input[key],0,Number.MAX_SAFE_INTEGER),key);
  for(const key of ['cash','starCredits','fertilizer','harvestCount','legacyCropMask','careLessons','automationWorkMask'])
    requireValue(isInt(input[key]),key);
  for(const key of ['hasHarvested','hasTraveled','legacySeedCatalog','hasChasedBird','hasClearedPests','autoSowEnabled'])
    requireValue(typeof input[key]==='boolean',key);
  for(const key of ['seeds','stock','premiumSeeds'])requireValue(intArray(input[key],5),key);
  requireValue(intArray(input.catchStock,6),'钓获物');
  requireValue(Array.isArray(input.catchDiscovered)&&input.catchDiscovered.length===6&&input.catchDiscovered.every(v=>typeof v==='boolean'),'图鉴');
  requireValue(intArray(input.machineCounts,7)&&(input.machineCounts as number[]).every(n=>n<=36),'设备');
  const s=input as unknown as FarmState;
  const workMask=s.machineCounts.reduce((mask,n,id)=>n&&id!==1?mask|(1<<id):mask,0);
  requireValue(!(s.automationWorkMask&~workMask),'自动作业记录');
  requireValue(Array.isArray(s.plots)&&s.plots.length===36,'田块数');
  const template=emptyPlot();
  for(const p of s.plots){
    requireValue(record(p),'田块');
    for(const [key,fallback] of Object.entries(template)){
      const val=p[key as keyof typeof p];
      if(key==='careExecuting'||key==='alertSeconds'||key==='careOwner')continue;
      if(typeof fallback==='boolean')requireValue(typeof val==='boolean',key);
      if(typeof fallback==='number')requireValue(typeof val==='number'&&Number.isSafeInteger(val),key);
    }
    requireValue(isInt(p.cropId,-1,4)&&(p.cropId===-1||p.opened),'作物编号');
    requireValue(kind(p.careAlert)&&kind(p.lossCause),'照料事件');
    requireValue(isInt(p.careLoss,0,100)&&isInt(p.careThreat,0,100)&&p.frozenYield>=-1,'作物产量');
    p.careOwner=0;p.careExecuting=false;p.alertSeconds=0;
  }
  requireValue(Array.isArray(s.cultivationBatches)&&s.cultivationBatches.length===s.machineCounts[1],'培育仪');
  for(const b of s.cultivationBatches){
    requireValue(record(b)&&isInt(b.quantity,0,10)&&isInt(b.cropId,-1,4)&&isInt(b.readyAt,0,Number.MAX_SAFE_INTEGER),'培育批次');
    requireValue(b.quantity>0?b.cropId>=0&&b.readyAt>0:b.cropId===-1&&b.readyAt===0,'培育批次时间');
  }
  requireValue(isInt(s.nextSeedOrder,1,Number.MAX_SAFE_INTEGER)&&isInt(s.lastSownOrder,0,s.nextSeedOrder-1),'种子序号');
  if(s.seedOrderBase!==undefined){
    requireValue(typeof s.seedOrderBase==='string'&&/^\d{1,19}$/.test(s.seedOrderBase)&&
      BigInt(s.seedOrderBase)+BigInt(s.nextSeedOrder)<=9223372036854775807n,'种子绝对序号');
  }
  const all:WarehouseLot[]=[];
  function validateLots(lots:unknown):void {
    requireValue(Array.isArray(lots),'种子队列');let end=1;
    for(const lot of lots){
      requireValue(record(lot)&&isInt(lot.cropId,0,4)&&isInt(lot.quantity,1)&&typeof lot.premium==='boolean','种子批次');
      requireValue(isInt(lot.batchOrder,1,s.nextSeedOrder)&&isInt(lot.firstOrder,Math.max(lot.batchOrder,end),s.nextSeedOrder-lot.quantity),'批次序号');
      end=lot.firstOrder+lot.quantity;all.push(lot as unknown as WarehouseLot);
    }
  }
  validateLots(s.seedWarehouse);
  requireValue(s.machineCounts[6]||s.seedWarehouse.length===0,'未解锁的种仓');
  requireValue(Array.isArray(s.seederFlights)&&s.seederFlights.length===s.machineCounts[6],'播种机');
  for(const f of s.seederFlights){
    requireValue(record(f)&&isInt(f.targetPlot,-1,35)&&typeof f.returning==='boolean'&&typeof f.hasPosition==='boolean'&&
      [f.height,f.groundX,f.groundY].every(Number.isFinite),'航线');
    validateLots(f.cargo);
    if(!s.autoSowEnabled&&f.cargo.length){f.returning=true;f.targetPlot=-1;}
  }
  all.sort((a,b)=>a.firstOrder-b.firstOrder);
  let expected=s.lastSownOrder+1;
  let previous:WarehouseLot|undefined;
  for(const lot of all){
    requireValue(lot.firstOrder===expected,'种子序号不连续');
    if(previous)requireValue(lot.batchOrder===previous.batchOrder?
      lot.cropId===previous.cropId&&lot.premium===previous.premium:lot.batchOrder>=expected,'种仓批序');
    expected+=lot.quantity;previous=lot;
  }
  requireValue(expected===s.nextSeedOrder,'种子遗失');
  s.catchStock.forEach((qty,id)=>{if(qty>0)s.catchDiscovered[id]=true;});
  if(legacy)upgradeV5Progress(s);
  const state=Object.assign(newState(s.beginning),s,{settings:readSettings(input.settings,legacySettings)});
  return Object.assign(state,progressionMasks(state));
}
