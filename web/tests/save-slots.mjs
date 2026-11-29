import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

// All operations use the isolated browser profile created by playthrough.mjs.
export async function checkSlots({cmd,evaluate,until,control,state,screen,profile}) {
  const button = action => 'button[data-action="'+action+'"]';
  const click = async action => {
    const selector=JSON.stringify(button(action));
    await until('document.querySelector('+selector+')?.offsetWidth>0',action);
    await evaluate("document.querySelector("+selector+").scrollIntoView({block:'nearest'})");
    await control(action);
  };
  const reload = async () => {
    await evaluate('window.previousFarmPage=true');
    await cmd('Page.reload');
    await until("!window.previousFarmPage && !document.querySelector('#loading') && document.querySelector('#place')?.innerText==='云岫农场'",'resume last farm',30000);
  };
  const manage = async () => {await click('open-settings');await click('manage-slots');};
  const cashIs = value => until("document.querySelector('#cash').innerText==='现钱 "+value+"'",'farm balance '+value);
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
  // An existing single-slot farm has no per-farm preferences.
  await evaluate(`(()=>{
    const farm=${state}; farm.cash=725; delete farm.settings;
    localStorage.setItem('canghai.farm.v1',JSON.stringify(farm));
    localStorage.setItem('canghai.audio.v1',JSON.stringify({music:37,effects:64,musicOn:false,effectsOn:true}));
  })()`);
  await reload();await cashIs(725);await click('open-settings');
  assert.equal(await evaluate("document.querySelector('[data-range=music]').value"),'37');
  await click('manage-slots');await click('slot-save');
  assert.equal(await evaluate("document.querySelectorAll('[data-slot]').length"),4);
  const downloads=await mkdtemp(join(profile,'farm-exports-'));
  await cmd('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await click('slot-back');await click('export');
  let exported;
  for(let i=0;i<100 && !exported;i++){
    exported=(await readdir(downloads)).find(name=>name.endsWith('.json'));
    if(!exported)await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(exported,'farm export produced a JSON file');
  const file=join(downloads,exported);
  const original=JSON.parse(await readFile(file,'utf8'));
  assert.equal(original.settings.musicOn,false);
  assert.ok(original.plots.filter(p=>p.opened).length>=10 && original.machineCounts[2]>=1);
  await click('manage-slots');
  await click('slot-create-2');await cashIs(40);
  assert.match(await evaluate("document.querySelector('#toast').textContent"),/已保存/);
  await click('open-settings');
  assert.equal(await evaluate("document.querySelector('[data-range=music]').value"),'100');
  await click('mute-effects');await click('close');
  await reload();await cashIs(40);await manage();
  await click('slot-restart-1');
  const beforeConcurrentWrite=await evaluate("localStorage.getItem('canghai.farm.v1')");
  await evaluate(`localStorage.setItem('canghai.farm.v1',JSON.stringify({...(${state}),cash:728}))`);
  await click('slot-confirm');
  await until("document.querySelector('#toast').textContent.includes('其他窗口')",'reject stale overwrite confirmation');
  assert.equal(await evaluate(state+'.cash'),728);
  assert.match(await evaluate("document.querySelector('[data-slot=\"2\"]').innerText"),/当前/);
  await evaluate("localStorage.setItem('canghai.farm.v1',"+JSON.stringify(beforeConcurrentWrite)+")");
  await click('slot-back');await click('manage-slots');
  await click('slot-load-1');await cashIs(725);
  await click('open-settings');
  assert.equal(await evaluate("document.querySelector('[data-range=effects]').value"),'64');
  await click('manage-slots');await click('slot-restart-1');
  await click('slot-cancel');await cashIs(725);
  await click('slot-load-2');await cashIs(40);
  await click('open-settings');

  // Feed an exported farm to the real file-input change handler in a different slot.
  const importFile=async()=>{
    const {root}=await cmd('DOM.getDocument');
    const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:'#save-file'});
    await cmd('DOM.setFileInputFiles',{nodeId,files:[file]});
  };
  await importFile();await click('cancel-import');await cashIs(40);
  await importFile();await click('apply-import');await cashIs(725);
  const afterImport=await evaluate(state);
  for(const field of ['cash','starCredits','machineCounts','catchStock','seeds','unlockedCropMask','settings'])
    assert.deepEqual(afterImport[field],original[field],field+' in slot 1 after importing into slot 2');
  await manage();await click('slot-restart-2');await click('slot-confirm');await cashIs(40);
  await manage();
  if(process.env.CANGHAI_SHOTS)await until("document.querySelector('#toast').hidden",'save picker unobscured');
  await screen('save-slots');
  await click('slot-create-3');await manage();
  await evaluate(`window.originalSet=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){
    if(k.endsWith('.slot4'))throw new DOMException('quota test','QuotaExceededError');
    return window.originalSet.call(this,k,v);
  }`);
  await click('slot-create-4');
  assert.match(await evaluate("document.querySelector('[data-slot=\"3\"]').innerText"),/当前/);
  assert.match(await evaluate("document.querySelector('[data-slot=\"4\"]').innerText"),/空位/);
  await evaluate('Storage.prototype.setItem=window.originalSet');
  await click('slot-create-4');await manage();
  assert.equal(await evaluate("document.querySelectorAll('[data-action^=slot-create-]').length"),0);
  await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  if(process.env.CANGHAI_SHOTS)await until("document.querySelector('#toast').hidden",'portrait picker unobscured');
  await screen('save-slots-mobile');
  await click('slot-load-1');await cashIs(725);
  await cmd('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await manage();await click('slot-back');await click('close');
  console.log('PASS four slots: legacy farm and sound, save, create, switch, resume, cancel/confirm overwrite, import isolation and portrait navigation.');
}
