import test from 'node:test';
import assert from 'node:assert/strict';
import { Farm, newState } from '../.test-build/model/farm.js';
import { decodeSave, encodeSave, SaveStore } from '../.test-build/storage/save.js';

const slot='canghai.farm.v1';
const epoch=1785110000;

function oldSnapshot() {
  const { unlockedCropMask, unlockedMachineMask, lifetimeCashIncome, ...state }=newState(epoch);
  return {...state,saveVersion:5};
}

test('旧网页档迁移永久资格，余额与退款不会被当作销售收入',()=>{
  const old=oldSnapshot();
  Object.assign(old,{cash:8000,starCredits:300,harvestCount:1,hasHarvested:true,hasChasedBird:true});
  old.premiumSeeds[4]=1;
  old.plots[0].opened=true;
  const converted=decodeSave(JSON.stringify(old));
  const farm=new Farm(converted);
  assert.equal(converted.saveVersion,6);
  assert.equal(converted.lifetimeCashIncome,0);
  assert.equal(converted.cash,8000);
  assert.ok(farm.cropUnlocked(3),'原先收割一次已开放的青菜即使背包没有也保留');
  assert.ok(farm.cropUnlocked(4),'旧档仍有优质南瓜种');
  assert.ok(farm.machineUnlocked(0),'旧档亲手赶鸟已经挣得的资格');
  assert.equal(farm.machineUnlocked(2),false,'仅攒星元、未购买的首架采收机执行新门槛');
  assert.deepEqual(farm.drainUnlocks(),[]);
  farm.state.premiumSeeds[4]=0;
  const resumed=new Farm(decodeSave(encodeSave(farm.state)));
  assert.ok(resumed.cropUnlocked(4));
  assert.deepEqual(resumed.drainUnlocks(),[]);
});

test('主档损坏时从 v5 备份恢复，随后原位升级并保住旧机队',()=>{
  const old=oldSnapshot();old.machineCounts[2]=2;old.seeds[0]=0;
  old.harvestCount=5;old.plots.slice(0,8).forEach(p=>{p.opened=true;});
  const backup=JSON.stringify(old);
  const raw=new Map([[slot,'invalid'],[slot+'.bak',backup]]);
  const store=new SaveStore({getItem:key=>raw.get(key)??null,setItem:(key,value)=>raw.set(key,value)});
  const f=new Farm(store.load());
  for(const id of [1,2,4,5,6])assert.ok(f.machineUnlocked(id),'旧资格 '+id);
  assert.equal(f.machineCount(2),2);
  store.save(f.state);
  assert.equal(JSON.parse(raw.get(slot)).saveVersion,6);
  assert.equal(raw.get(slot+'.bak'),backup);
  assert.deepEqual(new Farm(store.load()).drainUnlocks(),[]);
});

test('新档进度字段有明确范围，已保存的资格可独立于当前余额恢复',()=>{
  const base=newState(epoch);
  for(const changes of [{lifetimeCashIncome:-1},{lifetimeCashIncome:1.5},{unlockedCropMask:0},
    {unlockedCropMask:32},{unlockedMachineMask:128},{saveVersion:7}]){
    assert.throws(()=>decodeSave(JSON.stringify({...base,...changes})));
  }
  const restored=new Farm(decodeSave(encodeSave({...base,cash:0,unlockedCropMask:31,unlockedMachineMask:127,lifetimeCashIncome:4200})));
  assert.equal(restored.state.lifetimeCashIncome,4200);
  assert.ok(restored.cropUnlocked(4)&&restored.machineUnlocked(6));
  assert.deepEqual(restored.drainUnlocks(),[]);
});
