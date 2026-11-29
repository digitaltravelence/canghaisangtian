import { FIELD_MACHINES, INT_MAX, MACHINES } from '../data/catalog.js';
import { MACHINE_REQUIREMENTS, SEEDER_EXPANSION_PLOTS } from '../data/progression.js';
import { requirementHint } from './progression.js';
import { Fields } from './field-care.js';
import { emptyBatch, emptyFlight, lotCount } from './types.js';
import type { WarehouseLot, SeedFlight } from './types.js';

const validQty=(n:number):boolean=>Number.isSafeInteger(n)&&n>0;
function joinable(a:WarehouseLot,b:WarehouseLot):boolean {
  return a.batchOrder===b.batchOrder && a.firstOrder+a.quantity===b.firstOrder;
}
export class Automation extends Fields {
  get seedWarehouseUnlocked():boolean {return this.machineCount(6)>0;}
  get warehouseSeedCount():number {return lotCount(this.state.seedWarehouse);}
  get seederCargoCount():number {return this.state.seederFlights.reduce((sum,f)=>sum+lotCount(f.cargo),0);}
  get completedAutomationKinds():number {return FIELD_MACHINES.filter(id=>this.hasMachineWorked(id)).length;}
  get automationComplete():boolean {return this.openCount===36&&this.completedAutomationKinds===6;}
  hasMachineWorked(id:number):boolean {return id!==1&&!!MACHINES[id]&&!!(this.state.automationWorkMask&(1<<id));}
  recordMachineWork(id:number):void {if(id!==1&&this.machineCount(id)>0)this.state.automationWorkMask|=1<<id;}
  machinePrice(id:number):number {return (MACHINES[id]?.cost??0)*(this.machineCount(id)+1);}
  machineUnlocked(id:number):boolean {return !!MACHINES[id] && !!(this.state.unlockedMachineMask & (1 << id));}
  machineUnlockHint(id:number):string {
    if(!MACHINES[id])return '未知设备';
    if(!this.machineUnlocked(id))return requirementHint(this.state,MACHINE_REQUIREMENTS[id]);
    const n=this.machineCount(id);
    if(id===6&&n>=4&&n<MACHINES[6].limit&&this.openCount<SEEDER_EXPANSION_PLOTS)
      return '增购需要扩建泊位 · 已开垦田块 '+this.openCount+'/'+SEEDER_EXPANSION_PLOTS;
    return '';
  }
  canEquip(id:number):boolean {
    return !!MACHINES[id]&&this.machineCount(id)<MACHINES[id].limit&&!this.machineUnlockHint(id)&&this.state.starCredits>=this.machinePrice(id);
  }
  equip(id:number):boolean {
    if(!this.canEquip(id))return false;
    this.state.starCredits-=this.machinePrice(id);
    this.state.machineCounts[id]++;
    if(id===1)this.state.cultivationBatches.push(emptyBatch());
    if(id===6){this.state.seederFlights.push(emptyFlight());if(this.machineCount(6)===1)this.setAutoSow(true);}
    return true;
  }
  startCultivation(station:number,crop:number,quantity:number,now:number):boolean {
    const batch=this.state.cultivationBatches[station];
    if(!batch||batch.quantity||!this.cropUnlocked(crop)||!validQty(quantity)||quantity>10||this.state.seeds[crop]<quantity)return false;
    this.state.seeds[crop]-=quantity;
    Object.assign(batch,{cropId:crop,quantity,readyAt:now+30+3*quantity});return true;
  }
  collectCultivation(station:number,now:number):number {
    const b=this.state.cultivationBatches[station];
    if(!b||!b.quantity||b.readyAt>now||this.state.premiumSeeds[b.cropId]>INT_MAX-b.quantity)return 0;
    this.state.premiumSeeds[b.cropId]+=b.quantity;
    this.state.cultivationBatches[station]=emptyBatch();return b.quantity;
  }
  setAutoSow(enabled:boolean):void {
    this.state.autoSowEnabled=enabled;
    if(!enabled)for(let n=0;n<this.state.seederFlights.length;n++)this.beginSeederReturn(n);
  }
  depositSeeds(crop:number,premium:boolean,quantity:number):boolean {
    const bag=premium?this.state.premiumSeeds:this.state.seeds;
    const order=this.state.nextSeedOrder;
    if(!this.seedWarehouseUnlocked||!this.cropUnlocked(crop)||!validQty(quantity)||bag[crop]<quantity||!Number.isSafeInteger(order+quantity))return false;
    if(this.state.seedOrderBase&&BigInt(this.state.seedOrderBase)+BigInt(order+quantity)>9223372036854775807n)return false;
    this.state.seedWarehouse.push({batchOrder:order,firstOrder:order,cropId:crop,premium,quantity});
    this.state.nextSeedOrder+=quantity;bag[crop]-=quantity;return true;
  }
  getSeederFlight(number:number):SeedFlight|undefined{return this.state.seederFlights[number];}
  private warehouseIndex(order:number):number {
    const lots=this.state.seedWarehouse;
    let lo=0,hi=lots.length-1;
    while(lo<=hi){
      const mid=Math.floor((lo+hi)/2),lot=lots[mid];
      if(order<lot.firstOrder)hi=mid-1;
      else if(order-lot.firstOrder>=lot.quantity)lo=mid+1;
      else return mid;
    }
    return -1;
  }
  warehouseBag(order:number):WarehouseLot|undefined {return this.state.seedWarehouse[this.warehouseIndex(order)];}
  warehouseSeedsForBeds(empty:number):number {
    let n=0;
    for(const lot of this.state.seedWarehouse){
      const earlier=lot.firstOrder-this.state.lastSownOrder-1;
      if(earlier>=empty)break;
      n+=Math.min(lot.quantity,empty-earlier);
    }
    return n;
  }
  loadSeedOrders(number:number,orders:readonly number[]):boolean {
    const f=this.getSeederFlight(number),lots=this.state.seedWarehouse;
    if(!this.state.autoSowEnabled||!f||f.returning||f.cargo.length||!orders.length)return false;
    let previous=this.state.lastSownOrder;
    for(const order of orders) {
      if(!Number.isSafeInteger(order)||order<=previous||this.warehouseIndex(order)<0)return false;
      previous=order;
    }
    for(const order of orders) {
      const idx=this.warehouseIndex(order),lot=lots[idx],before=order-lot.firstOrder,after=lot.quantity-before-1;
      const head={...lot,firstOrder:order,quantity:1};
      if(!before){
        if(!after)lots.splice(idx,1);
        else {lot.firstOrder++;lot.quantity=after;}
      }else {
        lot.quantity=before;
        if(after)lots.splice(idx+1,0,{...lot,firstOrder:order+1,quantity:after});
      }
      const tail=f.cargo[f.cargo.length-1];
      if(tail&&joinable(tail,head))tail.quantity++;
      else f.cargo.push(head);
    }
    return true;
  }
  isNextSeeder(number:number):boolean {
    const f=this.getSeederFlight(number);
    return this.state.autoSowEnabled&&!!f&&!f.returning&&f.cargo[0]?.firstOrder===this.state.lastSownOrder+1;
  }
  canPlantSeeder(number:number,i:number):boolean {
    const f=this.getSeederFlight(number);
    return !!f&&this.isNextSeeder(number)&&this.canPlant(i)&&(f.targetPlot<0||f.targetPlot===i);
  }
  plantSeeder(number:number,i:number,now:number):boolean {
    const f=this.getSeederFlight(number);
    if(!f||f.targetPlot!==i||!this.canPlantSeeder(number,i))return false;
    const head=f.cargo[0];
    this.plant(i,head.cropId,now,head.premium);this.state.lastSownOrder=head.firstOrder;
    head.quantity--;head.firstOrder++;if(!head.quantity)f.cargo.shift();
    f.targetPlot=-1;return true;
  }
  beginSeederReturn(number:number):boolean {
    const f=this.getSeederFlight(number);
    if(!f||!f.cargo.length||f.returning)return false;
    f.returning=true;f.targetPlot=-1;return true;
  }
  unloadSeeder(number:number):number {
    const f=this.getSeederFlight(number);
    if(!f||!f.returning)return 0;
    const count=lotCount(f.cargo),lots=this.state.seedWarehouse;
    lots.push(...f.cargo);lots.sort((a,b)=>a.firstOrder-b.firstOrder);
    for(let i=lots.length-2;i>=0;i--)if(joinable(lots[i],lots[i+1])){
      lots[i].quantity+=lots[i+1].quantity;lots.splice(i+1,1);
    }
    f.cargo=[];f.returning=false;f.targetPlot=-1;return count;
  }
}
