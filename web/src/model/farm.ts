import { CROPS, CATCHES, FERTILIZER_ITEM, FIRST_CATCH_ITEM, FERTILIZER_PRICE, INT_MAX, MAX_TRADE } from '../data/catalog.js';
import { Automation } from './automation.js';

export {newState, lotCount} from './types.js';
export type {FarmState, Plot, CareKind, SeedFlight, WarehouseLot} from './types.js';
export class Farm extends Automation {
  addCatch(id:number):boolean {
    if(!CATCHES[id]||this.state.catchStock[id]>=INT_MAX)return false;
    this.state.catchStock[id]++;this.state.catchDiscovered[id]=true;return true;
  }
  tradePrice(buying:boolean,sea:boolean,item:number):number {
    const entry=CATCHES[item-FIRST_CATCH_ITEM];
    if(entry)return !buying&&entry.isFish!==sea?entry.price:0;
    if(buying&&item===FERTILIZER_ITEM)return FERTILIZER_PRICE;
    const crop=CROPS[item];
    return !crop?0:buying?crop.seedCost:sea?crop.starPrice:crop.cashPrice;
  }
  tradeHeld(buying:boolean,item:number):number {
    if(!buying&&CATCHES[item-FIRST_CATCH_ITEM])return this.state.catchStock[item-FIRST_CATCH_ITEM];
    if(buying&&item===FERTILIZER_ITEM)return this.state.fertilizer;
    return (buying?this.state.seeds:this.state.stock)[item]??0;
  }
  tradeLimit(buying:boolean,sea:boolean,item:number):number {
    const price=this.tradePrice(buying,sea,item),held=this.tradeHeld(buying,item);
    if(!price)return 0;
    if(buying){
      if(item!==FERTILIZER_ITEM&&!this.cropUnlocked(item))return 0;
      return Math.min(MAX_TRADE,Math.floor(this.state.cash/price),INT_MAX-held);
    }
    const balance=sea?this.state.starCredits:this.state.cash;
    return Math.min(MAX_TRADE,held,Math.floor((INT_MAX-balance)/price));
  }
  tryTrade(buying:boolean,sea:boolean,item:number,quantity:number):boolean {
    if(!Number.isInteger(quantity)||quantity<1||quantity>this.tradeLimit(buying,sea,item))return false;
    const total=quantity*this.tradePrice(buying,sea,item);
    if(buying){
      this.state.cash-=total;
      if(item===FERTILIZER_ITEM)this.state.fertilizer+=quantity;
      else this.state.seeds[item]+=quantity;
    }else{
      if(item>=FIRST_CATCH_ITEM)this.state.catchStock[item-FIRST_CATCH_ITEM]-=quantity;
      else this.state.stock[item]-=quantity;
      if(sea)this.state.starCredits+=total;
      else {
        this.state.cash+=total;
        this.state.lifetimeCashIncome=Math.min(Number.MAX_SAFE_INTEGER,this.state.lifetimeCashIncome+total);
        this.updateProgression();
      }
    }
    return true;
  }
  needsSeed():boolean {
    return this.state.cash<CROPS[0].seedCost&&!this.state.seeds.some(Boolean)&&!this.state.premiumSeeds.some(Boolean)&&
      !this.state.stock.some(Boolean)&&!this.warehouseSeedCount&&!this.seederCargoCount&&!this.state.plots.some(p=>p.cropId>=0);
  }
  claimRelief():boolean {if(!this.needsSeed())return false;this.state.seeds[0]++;return true;}
}
