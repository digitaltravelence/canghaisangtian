import test from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../.test-build/model/types.js';
import { decodeSave, encodeSave, SaveStore } from '../.test-build/storage/save.js';

const firstKey='canghai.farm.v1';
const key=id=>id===1?firstKey:firstKey+'.slot'+id;
test('桌面恢复保留其他农场并在重开时选择较新的同一农场',()=>{
  const disk=memoryStorage(), store=new SaveStore(disk);
  const other=newState();
  store.save(other);
  const backup={...newState(),beginning:other.beginning-5000,harvestCount:848};
  store.resumeBackup(encodeSave(backup));
  assert.equal(store.activeSlot,2);
  assert.equal(JSON.parse(disk.getItem(key(1))).beginning,other.beginning);
  store.save({...backup,harvestCount:852});
  assert.equal(store.resumeBackup(encodeSave(backup)).harvestCount,852);
  assert.equal(new SaveStore(disk).load().harvestCount,852);
});
function memoryStorage() {
  const entries=new Map();
  return {entries,failKey:null,getItem:k=>entries.get(k)??null,
    setItem(k,v){if(k===this.failKey)throw Error('quota');entries.set(k,v);}};
}

test('原农场保留在一号，旧音量、引导和原备份仅用于一号迁移',()=>{
  const disk=memoryStorage();
  const {settings,...legacy}=newState();
  legacy.cash=818;
  disk.setItem(key(1),JSON.stringify(legacy));
  disk.setItem('canghai.audio.v1',JSON.stringify({music:15,musicOn:false,effects:72}));
  disk.setItem('canghai.help.tool-toggle.v1','1');
  const slots=new SaveStore(disk);
  const old=slots.load();
  assert.equal(slots.activeSlot,1);
  assert.equal(old.cash,818);
  assert.deepEqual(old.settings,{...settings,music:15,musicOn:false,effects:72,toolHintSeen:true});
  const oldFile=JSON.parse(encodeSave(old));
  delete oldFile.settings.master;
  delete oldFile.settings.masterOn;
  assert.deepEqual(decodeSave(JSON.stringify(oldFile)).settings,old.settings);
  const initial=slots.listSlots();
  assert.deepEqual(initial.map(s=>s.status),['saved','empty','empty','empty']);
  assert.equal(initial[0].savedAt,null);
  slots.save(old);
  const saved=slots.listSlots()[0].savedAt;
  assert.ok(saved>0);
  assert.equal(disk.getItem(key(1)+'.bak'),JSON.stringify(legacy));
  slots.save(old);
  assert.equal(slots.listSlots()[0].savedAt,saved);
  assert.deepEqual(slots.activate(2,'create').settings,settings);
  assert.throws(()=>slots.activate(0,'create'),/无效/);
  assert.throws(()=>slots.activate(5,'load'),/无效/);
});

test('四个位置独立保存整份农场、音量和最后选择，导出不携带槽号',()=>{
  const disk=memoryStorage(), slots=new SaveStore(disk), expected=[];
  for(let id=1;id<=4;id++){
    const f=slots.activate(id,'create');
    f.plots[0].opened=true;f.plots[0].cropId=0;f.plots[0].planted=f.beginning;
    f.cash=100+id;f.starCredits=10*id;f.harvestCount=id;f.hasHarvested=true;f.timeBonus=90*id;
    f.seeds[0]=id;f.machineCounts[2]=id;f.unlockedMachineMask|=1<<2;
    f.catchStock[1]=2*id;f.catchDiscovered[1]=true;
    f.settings.music=10*id;f.settings.musicOn=id%2===0;f.settings.toolHintSeen=true;
    f.settings.master=20*id;f.settings.masterOn=id!==3;
    slots.save(f);
    expected[id]=encodeSave(f);
  }
  assert.equal(slots.activeSlot,4);
  const other=new SaveStore(disk), fourth=other.load();
  assert.equal(other.activeSlot,4);
  assert.deepEqual(slots.listSlots().map(s=>[s.day,s.opened,s.cash,s.stars,s.harvests]),
    [1,2,3,4].map(id=>[1+id,1,100+id,10*id,id]));
  for(const id of [1,2,3]){
    const loaded=slots.activate(id,'load');
    assert.deepEqual(JSON.parse(encodeSave(loaded)),JSON.parse(expected[id]));
    assert.ok(!('storageSlot' in JSON.parse(encodeSave(loaded))));
  }
  fourth.cash=899;
  other.save(fourth);
  const resumed=new SaveStore(disk);
  assert.equal(resumed.load().cash,103);
  assert.equal(resumed.activeSlot,3,'较早窗口对四号的后台保存不改变最近选择');
  assert.equal(slots.activate(4,'load').cash,899);
});

test('占用槽禁止直接新建，覆盖确认能容许自己的自动保存并拒绝其他窗口修改',()=>{
  const disk=memoryStorage(),a=new SaveStore(disk);
  const f=a.activate(1,'create');
  assert.throws(()=>a.activate(1,'create'),/已/);
  assert.throws(()=>a.activate(1,'overwrite'),/确认/);
  const own=a.listSlots()[0];
  f.cash=111;a.save(f);
  assert.equal(a.activate(1,'overwrite',own).cash,40);
  assert.equal(decodeSave(disk.getItem(key(1)+'.bak')).cash,111);
  const b=new SaveStore(disk),one=b.load();
  a.activate(2,'create');
  const quote=a.listSlots()[0];
  one.cash=777;b.save(one);
  assert.throws(()=>a.activate(1,'overwrite',quote),/其他窗口/);
  assert.equal(a.activeSlot,2);
  assert.equal(decodeSave(disk.getItem(key(1))).cash,777);
  const two=a.activate(2,'load'), stale=a.listSlots()[1];
  const c=new SaveStore(disk),remote=c.load();
  remote.cash=999;c.save(remote);
  assert.throws(()=>a.activate(2,'overwrite',stale),/其他窗口/);
  assert.throws(()=>a.save(two),/其他窗口/);
});

test('切换写满时仍恢复原位，损坏的槽不能当空槽，其他农场可继续读取',()=>{
  const disk=memoryStorage(),s=new SaveStore(disk);
  s.activate(1,'create');
  disk.failKey=key(2);
  assert.throws(()=>s.activate(2,'create'),/quota/);
  assert.equal(s.activeSlot,1);
  assert.equal(s.listSlots()[1].status,'empty');
  disk.failKey=null;
  const b=s.activate(2,'create');b.cash=500;s.save(b);
  s.activate(1,'load');
  const target=s.listSlots()[1];
  disk.failKey=key(2);
  assert.throws(()=>s.activate(2,'overwrite',target),/quota/);
  assert.equal(s.activeSlot,1);
  const resume=new SaveStore(disk);
  resume.load();assert.equal(resume.activeSlot,1);
  assert.equal(decodeSave(disk.getItem(key(2))).cash,500);
  disk.failKey=null;
  assert.equal(s.activate(2,'load').cash,500);
  disk.setItem(key(2),'bad');disk.setItem(key(2)+'.bak','also bad');
  assert.throws(()=>s.load(),/备份均无法读取/);
  assert.equal(s.activeDamaged,true);
  assert.equal(s.listSlots()[1].status,'damaged');
  assert.throws(()=>s.activate(2,'create'),/已有/);
  assert.equal(s.activate(1,'load').cash,40);
  assert.equal(disk.getItem(key(2)),'bad');
  assert.equal(disk.getItem(key(2)+'.bak'),'also bad');
});

test('异常日期不会使卡片格式化出错，选择序号可超过 Number 安全整数',()=>{
  const disk=memoryStorage();
  disk.setItem(key(3),JSON.stringify({...newState(),storageSlot:{savedAt:Number.MAX_SAFE_INTEGER,order:Number.MAX_SAFE_INTEGER}}));
  const s=new SaveStore(disk);
  s.load();assert.equal(s.activeSlot,3);
  assert.equal(s.listSlots()[2].savedAt,null);
  s.activate(2,'create');s.activate(1,'create');
  const next=new SaveStore(disk);
  next.load();assert.equal(next.activeSlot,1);
  disk.setItem(key(4),JSON.stringify({...newState(),storageSlot:{order:'9'.repeat(64)}}));
  assert.throws(()=>next.activate(4,'load'),/序号超出范围/);
  assert.equal(next.activeSlot,1);
});
