import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Farm,newState } from '../.test-build/model/farm.js';
import { Fleet } from '../.test-build/automation/fleet.js';
import { CATCHES,CROPS,MACHINES,rollCatch } from '../.test-build/data/catalog.js';
import { SaveStore,decodeSave,encodeSave } from '../.test-build/storage/save.js';

const start=1785100000;
const create=(progress={})=>new Farm(Object.assign(newState(start),progress));
function emptyBeds(farm,n){farm.state.cash=1000000;for(let i=0;i<n;i++)assert.equal(farm.till(i),true);}
function setupSeeders(n=2){
  const f=create({harvestCount:24});emptyBeds(f,24);f.state.starCredits=100000;
  assert.ok(f.equip(2));
  for(let i=0;i<n;i++)assert.ok(f.equip(6));
  return f;
}
test('开局、边际地价以及 36 格上限',()=>{
  const f=create();assert.deepEqual([f.state.cash,f.state.fertilizer,f.state.seeds],[40,2,[5,0,0,0,0]]);
  for(const i of [9,3,8,7,1])assert.ok(f.till(i));
  assert.equal(f.state.cash,40);assert.equal(f.nextPlotCost,120);assert.equal(f.till(6),false);
  f.state.cash=270;assert.ok(f.till(6));assert.ok(f.till(20));assert.equal(f.state.cash,0);
  assert.equal(f.till(36),false);assert.equal(f.nextPlotCost,190);
  const remaining=f.state.plots.flatMap((p,i)=>p.opened?[]:[i]);
  f.state.cash=100000;
  const prices=[120,150];
  for(const i of remaining){prices.push(f.nextPlotCost);assert.ok(f.till(i));}
  assert.equal(prices[30],5370);
  for(let i=2;i<prices.length;i++)assert.equal(prices[i]-2*prices[i-1]+prices[i-2],10);
  assert.equal(f.nextPlotCost,0);assert.equal(f.till(2),false);
});
test('五种普通种和优种、施肥争抢、成熟和再次播种',()=>{
  for(const [id,crop] of CROPS.entries())for(const premium of [false,true]){
    const f=create({unlockedCropMask:31});f.till(7);
    (premium?f.state.premiumSeeds:f.state.seeds)[id]=2;
    assert.ok(f.sow(7,id,start,premium));assert.equal(f.sow(7,id,start,premium),false);
    const duration=premium?Math.ceil(crop.seconds*.8):crop.seconds;
    assert.equal(f.left(7,start),duration);assert.equal(f.water(7,start),false);
    const p=f.state.plots[7];p.careAlert='water';
    assert.ok(f.water(7,start));assert.equal(f.left(7,start),duration-5);
    f.state.machineCounts[5]=1;assert.ok(f.autoFeed(7,start));assert.equal(f.feed(7,start),false);
    assert.equal(f.state.fertilizer,1);assert.equal(f.left(7,start),duration-25);
    assert.equal(f.harvest(7,start+duration-26),0);
    assert.equal(f.harvest(7,start+duration-25),premium?crop.yield*1.5:crop.yield);
    assert.ok(f.sow(7,id,start+1000,premium));assert.ok(f.feed(7,start+1000));
    assert.equal(f.autoFeed(7,start+1000),false);
  }
});
test('照料教学、到田后锁定，动画越过成熟点仍能结算',()=>{
  const f=create();f.till(0);f.sow(0,0,start);
  f.advanceFieldCare(start+5,.2,true);assert.equal(f.state.plots[0].careAlert,'none');
  f.advanceFieldCare(start+6,.2,true);assert.equal(f.state.plots[0].careAlert,'water');
  assert.ok(f.tryReserveCare(0,'water',-1,start+6));
  assert.equal(f.tryReserveCare(0,'water',4,start+7),false);
  assert.ok(f.startCareWork(0,'water',-1,start+8));assert.equal(f.uproot(0),false);
  assert.equal(f.harvest(0,start+50),0);assert.ok(f.finishCare(0,'water',-1,start+50));
  assert.equal(f.harvest(0,start+50),4);
});
test('收成在前台预警后减产，挂起后的同一茬不会因后台时间受罚',()=>{
  function pest(){
    const f=create();f.till(0);f.sow(0,0,start);
    Object.assign(f.state.plots[0],{careAlert:'pest',careTried:2,careLesson:false,severeCareRisk:true});
    f.state.careLessons=2;
    for(let i=0;i<47*4;i++)f.advanceFieldCare(start+Math.floor(i/4),.25,true);
    assert.equal(f.state.plots[0].careThreat,50);return f;
  }
  const visible=pest();visible.advanceFieldCare(start+47,.25,true);
  assert.equal(visible.harvestCareNote(0,start+47),'');
  assert.equal(visible.harvestCareNote(0,start+48),'虫害减产 50%（原产 4 份）');
  assert.equal(visible.harvest(0,start+48),2);
  assert.equal(visible.harvestCareNote(0,start+48),'');
  const hidden=pest();hidden.advanceFieldCare(start+47,0,false);
  assert.equal(hidden.harvestCareNote(0,start+120),'');assert.equal(hidden.harvest(0,start+120),4);
});
test('采收无人机反馈灾害、实收和原产量，绝收也完成一次作业',()=>{
  for(const [loss,cause,qty,expected] of [
    [25,'pest',3,'无人机收获 3 份 · 虫害减产 25%（原产 4 份）'],
    [100,'bird',0,'无人机收获 0 份 · 鸟害绝收（原产 4 份）'],
    [0,'none',4,''],
  ]){
    const farm=create();farm.till(0);farm.sow(0,0,start);
    Object.assign(farm.state.plots[0],{careLoss:loss,lossCause:cause});
    farm.state.machineCounts[2]=1;
    const fleet=new Fleet(farm),notices=[],sounds=[];
    fleet.onHarvestNotice=message=>notices.push(message);
    fleet.onSound=name=>sounds.push(name);
    for(let step=0;step<600 && !farm.state.harvestCount;step++)
      fleet.tick(.2,start+60+Math.floor(step*.2));
    assert.equal(farm.state.harvestCount,1);
    assert.equal(farm.state.stock[0],qty);
    assert.deepEqual(notices,expected?[expected]:[]);
    assert.deepEqual(sounds,qty>0?['reap','harvest-reward']:['reap']);
  }
});
test('目标市场、两种余额、200 份交易上限、救济和捕获概率',()=>{
  const f=create();f.state.cash=10000;
  assert.equal(f.tryTrade(true,false,1,1),false);
  f.state.harvestCount=20;emptyBeds(f,8);assert.ok(f.tryTrade(true,false,1,200));assert.equal(f.tryTrade(true,false,1,201),false);
  const wheel=Array(6).fill(0);for(let i=0;i<100;i++)wheel[rollCatch(()=>i/100+.00001)]++;
  assert.deepEqual(wheel,CATCHES.map(c=>c.weight));
  for(const [id,c] of CATCHES.entries()){
    assert.ok(f.addCatch(id));const sea=!c.isFish;const balance=sea?'starCredits':'cash';const before=f.state[balance];
    assert.equal(f.tryTrade(false,!sea,6+id,1),false);assert.ok(f.tryTrade(false,sea,6+id,1));
    assert.equal(f.state[balance],before+c.price);assert.equal(f.state.catchDiscovered[id],true);
  }
  f.state.cash=0;f.state.seeds.fill(0);assert.ok(f.claimRelief());assert.equal(f.claimRelief(),false);
});
test('设备解锁、逐台加价、五号扩建、每台培育仪与自动化达成',()=>{
  const locked=create({starCredits:100000});
  assert.equal(locked.equip(4),false);assert.equal(locked.equip(0),false);assert.equal(locked.equip(1),false);
  const f=create({harvestCount:5,starCredits:100000});assert.ok(f.equip(1));
  assert.equal(f.startCultivation(0,0,11,start),false);
  assert.ok(f.startCultivation(0,0,5,start));assert.equal(f.collectCultivation(0,start+44),0);
  assert.equal(f.collectCultivation(0,start+45),5);assert.equal(f.collectCultivation(0,start+45),0);
  f.state.harvestCount=32;f.state.hasClearedPests=f.state.hasChasedBird=true;emptyBeds(f,8);assert.ok(f.equip(2));
  for(let i=0;i<4;i++)assert.ok(f.equip(6));
  assert.equal(f.machinePrice(6),1000);assert.equal(f.equip(6),false);
  for(let i=8;i<36;i++)assert.ok(f.till(i));
  for(const [id,m] of MACHINES.entries()){
    while(f.machineCount(id)<m.limit)assert.ok(f.equip(id));
    assert.equal(f.equip(id),false);f.recordMachineWork(id);
  }
  assert.equal(f.completedAutomationKinds,6);assert.ok(f.automationComplete);
});
test('实际落种遵循投仓顺序，抢地、关机、在途退种均不丢包',()=>{
  const f=setupSeeders();f.state.seeds[0]=7;f.state.premiumSeeds[1]=3;
  assert.ok(f.depositSeeds(0,false,3));assert.ok(f.depositSeeds(1,true,3));
  assert.ok(f.loadSeedOrders(0,[1,3,5]));assert.ok(f.loadSeedOrders(1,[2,4,6]));
  f.state.seederFlights[1].targetPlot=1;assert.equal(f.plantSeeder(1,1,start),false);
  f.state.seederFlights[0].targetPlot=0;assert.ok(f.plantSeeder(0,0,start));
  assert.ok(f.sow(1,0,start));assert.ok(f.state.seederFlights[1].returning);assert.equal(f.unloadSeeder(1),3);
  assert.deepEqual(f.state.seedWarehouse.map(l=>l.firstOrder),[2,4,6]);assert.equal(f.isNextSeeder(0),false);
  const restored=new Farm(decodeSave(encodeSave(f.state)));
  restored.setAutoSow(false);assert.ok(restored.state.seederFlights[0].returning);assert.equal(restored.unloadSeeder(0),2);
  assert.deepEqual(restored.state.seedWarehouse.map(l=>[l.firstOrder,l.quantity]),[[2,2],[4,3]]);
});
test('备份恢复、写盘中断、多窗口冲突与坏队列拒收',()=>{
  const memory=new Map();const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  const f=create(),a=new SaveStore(storage);assert.equal(a.load(),null);a.save(f.state);
  const b=new SaveStore(storage);b.load();f.state.cash=51;a.save(f.state);
  assert.throws(()=>b.save(f.state),/其他窗口/);
  memory.set('canghai.farm.v1','bad primary');const recovery=new SaveStore(storage);
  const recovered=recovery.load();assert.equal(recovered.cash,40);
  recovered.cash=70;recovery.save(recovered);
  assert.equal(decodeSave(memory.get('canghai.farm.v1.bak')).cash,40);
  const corrupt=setupSeeders();assert.ok(corrupt.depositSeeds(0,false,3));corrupt.state.seedWarehouse[0].firstOrder++;
  assert.throws(()=>decodeSave(encodeSave(corrupt.state)),/存档字段/);
});
test('双坏档等到确认导入才替换，配额失败重试保住上一份进度',()=>{
  const main='canghai.farm.v1',backup=main+'.bak',memory=new Map([[main,'bad'],[backup,'also bad']]);
  let fail=false;
  const adapter={getItem:k=>memory.get(k)??null,setItem:(k,v)=>{
    if(k===main&&fail)throw new Error('quota');memory.set(k,v);
  }};
  const store=new SaveStore(adapter),f=create();
  assert.throws(()=>store.load(),/备份均无法读取/);
  assert.throws(()=>store.save(f.state),/损坏/);
  assert.deepEqual([...memory.values()],['bad','also bad']);
  store.replace(f.state);assert.equal(decodeSave(memory.get(main)).cash,40);
  f.state.cash=113;fail=true;assert.throws(()=>store.save(f.state),/quota/);
  assert.equal(decodeSave(memory.get(main)).cash,40);assert.equal(decodeSave(memory.get(backup)).cash,40);
  fail=false;store.save(f.state);assert.equal(decodeSave(memory.get(main)).cash,113);
  const second=new SaveStore(adapter);second.load();f.state.cash=224;store.save(f.state);
  assert.throws(()=>second.replace(create().state),/其他窗口/);
});
