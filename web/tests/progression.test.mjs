import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Farm, newState } from '../.test-build/model/farm.js';
import { decodeSave, encodeSave } from '../.test-build/storage/save.js';

const now=1_800_000_000;
function farmAt(beds, progress={}) {
  const state=Object.assign(newState(now),{cash:50000,starCredits:10000},progress);
  for (const plot of state.plots.slice(0,beds)) plot.opened=true;
  return new Farm(state);
}
function harvestWheat(farm) {
  assert.ok(farm.sow(0,0,now));
  assert.equal(farm.harvest(0,now+48),4);
}

test('多项种子前置在同一操作中依次解锁，种子用完后权限与读档均保留',()=>{
  const f=farmAt(8,{harvestCount:9});
  assert.equal(f.unlockedCropCount,1);
  assert.deepEqual(f.drainUnlocks(),[]); // Existing cultivator eligibility was loaded silently.
  assert.equal(f.tradeLimit(true,false,3),0);
  assert.equal(f.tryTrade(true,false,1,1),false);
  assert.match(f.cropUnlockHint(3),/9\/10/);
  assert.match(f.cropUnlockHint(1),/青菜种子待解锁/);
  f.state.premiumSeeds[4]=1; assert.equal(f.sow(1,4,now,true),false);f.state.premiumSeeds[4]=0;
  harvestWheat(f);
  assert.deepEqual(f.drainUnlocks(),['青菜种子','萝卜种子']);
  assert.equal(f.unlockedCropCount,3);
  assert.ok(f.tryTrade(true,false,1,1));
  assert.ok(f.sow(1,1,now)); assert.equal(f.state.seeds[1],0);
  assert.deepEqual(f.drainUnlocks(),[]);
  const reopened=new Farm(decodeSave(encodeSave(f.state)));
  assert.equal(reopened.unlockedCropCount,3);
  assert.ok(reopened.cropUnlocked(1)); assert.deepEqual(reopened.drainUnlocks(),[]);
});

test('粮站销售累计收入，花费、星元收入、余额与失败交易均不计入',()=>{
  const f=farmAt(10,{harvestCount:65,lifetimeCashIncome:1395});
  assert.equal(f.cropUnlocked(2),false);
  assert.match(f.cropUnlockHint(2),/1395\/1400/);
  assert.ok(f.tryTrade(true,false,0,1));
  assert.ok(f.till(10)); assert.equal(f.state.lifetimeCashIncome,1395);
  f.state.stock[0]=2;
  assert.ok(f.tryTrade(false,true,0,1));
  assert.equal(f.tryTrade(false,false,0,2),false);
  assert.equal(f.state.lifetimeCashIncome,1395);
  assert.ok(f.tryTrade(false,false,0,1));assert.equal(f.state.lifetimeCashIncome,1400);
  assert.deepEqual(f.drainUnlocks(),['玉米种子']);

  const g=farmAt(14,{harvestCount:64,lifetimeCashIncome:3496});
  assert.ok(g.addCatch(0)); assert.ok(g.tryTrade(false,false,6,1));
  assert.equal(g.state.lifetimeCashIncome,3500);
  assert.equal(g.cropUnlocked(4),false);assert.deepEqual(g.drainUnlocks(),[]);
  harvestWheat(g);assert.deepEqual(g.drainUnlocks(),['南瓜种子']);
});

test('星元不能绕过开荒和手动经营，六类无人机允许独立购买',()=>{
  const f=farmAt(5,{harvestCount:24});
  assert.equal(f.equip(2),false);assert.equal(f.state.starCredits,10000);
  assert.equal(f.equip(6),false);assert.equal(f.machineCount(6),0);
  assert.ok(f.till(5));assert.ok(f.till(6));
  assert.deepEqual(new Set(f.drainUnlocks()),new Set(['采收无人机','浇水无人机']));
  assert.ok(f.equip(4)); // No prior harvest drone purchase.
  assert.ok(f.till(7));assert.deepEqual(f.drainUnlocks(),['萝卜种子','播种无人机']);
  assert.ok(f.equip(6));assert.equal(f.machineCount(2),0);
  assert.equal(f.machineUnlocked(3),false);
  assert.ok(f.till(8));assert.equal(f.machineUnlocked(3),false);
  assert.equal(f.machineUnlocked(5),false);
  const near=farmAt(9,{harvestCount:31});assert.ok(near.till(9));
  assert.equal(near.machineUnlocked(5),false);
  harvestWheat(near);assert.ok(near.equip(5));
  assert.equal(near.machineCount(2),0);
});

test('手动处理照料才计赶鸟除虫，首次鸟害可在购买采收机之前发生',()=>{
  const f=farmAt(8);
  assert.ok(f.sow(0,0,now));
  f.advanceFieldCare(now+30,.2,true);
  assert.equal(f.state.plots[0].careAlert,'bird');
  assert.ok(f.tryReserveCare(0,'bird',5,now+30));
  assert.ok(f.startCareWork(0,'bird',5,now+30));
  assert.ok(f.finishCare(0,'bird',5,now+32));
  assert.equal(f.machineUnlocked(0),false);
  assert.ok(f.sow(1,0,now));
  f.state.plots[1].careAlert='bird';
  assert.ok(f.tryReserveCare(1,'bird',-1,now+30));
  assert.ok(f.startCareWork(1,'bird',-1,now+30));
  assert.ok(f.finishCare(1,'bird',-1,now+32));
  assert.ok(f.equip(0));assert.deepEqual(f.drainUnlocks(),['驱鸟无人机']);

  const g=farmAt(9,{harvestCount:10});
  assert.ok(g.sow(0,0,now));g.state.plots[0].careAlert='pest';
  assert.ok(g.tryReserveCare(0,'pest',-1,now+20));assert.ok(g.startCareWork(0,'pest',-1,now+20));
  assert.ok(g.finishCare(0,'pest',-1,now+22));
  assert.deepEqual(g.drainUnlocks(),['治虫无人机']);assert.ok(g.equip(3));
});
