import assert from 'node:assert/strict';

const inRoom = name => "document.querySelector('#place')?.textContent===" + JSON.stringify(name) + " && !document.querySelector('#travel-light.room-fade')";
const shopOpen = "!!document.querySelector('[role=dialog][aria-label=科技工坊]')";

async function enterWorkshop({tap, ground, until}) {
  await tap(await ground(624, 177));
  await until(inRoom('科技工坊'), 'enter the workshop from the harbor');
}

async function talkToVendor({tap, ground, until}) {
  await tap(await ground(1007, 390));
  await until(shopOpen, 'talk to the holographic sales robot');
}

async function checkCottage({cmd, tap, ground, until, evaluate, screen}) {
  await tap(await ground(1090, 187));
  await until(inRoom('珊瑚小屋'), 'enter the coral cottage');
  // Observe the coordinates actually drawn on the world canvas. Furniture movement cannot
  // satisfy the test on behalf of a missing or stationary robot.
  await evaluate(`(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage;
    window.robotRange = {left:Infinity, right:-Infinity, top:Infinity, bottom:-Infinity};
    CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
      if (this.canvas.id === 'world' && image.src?.endsWith('/cottage-bot.png')) {
        const [x, y] = args.length > 4 ? args.slice(4) : args;
        const r = window.robotRange;
        r.left = Math.min(r.left, x); r.right = Math.max(r.right, x);
        r.top = Math.min(r.top, y); r.bottom = Math.max(r.bottom, y);
      }
      return original.call(this, image, ...args);
    };
    window.stopRobotProbe = () => { CanvasRenderingContext2D.prototype.drawImage = original; };
  })()`);
  try {
    await until('robotRange.right-robotRange.left > 24 && robotRange.bottom-robotRange.top > 1', 'robot drifts across the room and bobs', 20000);
    assert.ok(await evaluate('robotRange.bottom-robotRange.top < 28'), 'vertical bob stays gentle');
    await screen('coral-cottage');
  } finally { await evaluate('stopRobotProbe()'); }
  await cmd('Input.dispatchKeyEvent', {type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27});
  await cmd('Input.dispatchKeyEvent', {type:'keyUp', key:'Escape', code:'Escape', windowsVirtualKeyCode:27});
  await until(inRoom('海上避难所'), 'Escape returns to the harbor');
}

export async function checkGrowth({cmd,evaluate,until,tap,control,ground,state,screen}){
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cmd('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  const popup="!!document.querySelector('dialog.unlock-notice:modal')";
  const reload=async(harvests)=>{
    await evaluate(`(()=>{
      const f=${state};
      f.cash=900;f.starCredits=900;f.lifetimeCashIncome=100;f.harvestCount=${harvests};
      f.unlockedCropMask=1;f.unlockedMachineMask=0;
      f.plots.forEach((p,i)=>{p.opened=i<7;p.cropId=i===0?0:-1;if(i===0)p.planted=Math.floor(Date.now()/1000)-3600});
      localStorage.setItem('canghai.farm.v1',JSON.stringify(f));window.oldFarmPage=true;
    })()`);
    await cmd('Page.reload');
    await until("!window.oldFarmPage && document.querySelector('#cash')?.innerText==='现钱 900'",'progress fixture loaded');
    assert.equal(await evaluate(popup),false,'loading a progressed farm is silent');
  };
  const locked=async(action,requirement)=>{
    const selector=JSON.stringify('[data-lock="'+action+'"]');
    const point=await evaluate(`(()=>{const e=document.querySelector(${selector});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    const text=await evaluate(`(()=>{const e=document.querySelector(${selector}),t=e.querySelector('[role=tooltip]');return {disabled:e.querySelector('button').disabled,visible:getComputedStyle(t).visibility,text:t.innerText};})()`);
    assert.equal(text.disabled,true);assert.equal(text.visible,'visible');assert.match(text.text,requirement);
    await tap(point);
    assert.equal(await evaluate("!!document.querySelector('dialog.workshop-purchase:modal, [data-action=confirm-trade]')"),false);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    assert.equal(await evaluate(`(()=>{const e=document.querySelector(${selector});e.focus();return getComputedStyle(e.querySelector('[role=tooltip]')).visibility;})()`),'visible');
  };
  const go=async(scene)=>{
    await control('travel');await until("document.querySelector('#place').innerText==="+JSON.stringify(scene),'travel '+scene);
    await new Promise(done=>setTimeout(done,650));
  };
  await reload(9);
  await tap(await ground(541,120));await until("!!document.querySelector('[aria-label=青芽种子铺]')",'open seed shop');
  await locked('item-3',/9\s*\/\s*10/);
  await control('close');await go('海上避难所');
  await enterWorkshop({tap,ground,until});await talkToVendor({tap,ground,until});
  await locked('buy-machine-2',/9\s*\/\s*18/);
  assert.doesNotMatch(await evaluate("document.querySelector('[data-lock=buy-machine-2]').textContent"),/星元|上限/);
  assert.equal(await evaluate(state+'.starCredits'),900);
  await control('close');await control('leave-room');await until(inRoom('海上避难所'),'leave workshop');await go('云岫农场');
  await tap(await ground(179,334));await until(state+'.harvestCount===10','qualifying harvest committed',12000);
  await until(popup,'10th harvest opens the unlock dialog');
  assert.match(await evaluate("document.querySelector('dialog.unlock-notice').innerText"),/青菜种子已解锁！/);
  assert.equal(await evaluate(state+'.harvestCount'),10);
  await screen('seed-unlocked');await control('ack-unlocks');
  await evaluate('window.oldFarmPage=true');await cmd('Page.reload');
  await until("!window.oldFarmPage && !document.querySelector('#loading') && document.querySelector('#place')?.innerText==='云岫农场'",'reload earned crop');
  assert.equal(await evaluate(popup),false);
  await tap(await ground(541,120));await until("!!document.querySelector('[aria-label=青芽种子铺]')",'green seed for sale');
  await control('item-3');await control('confirm-trade');assert.equal(await evaluate(state+'.seeds[3]'),1);
  await control('close');

  await reload(24);
  await control('tool-shovel');await tap(await ground(767,334));
  await until("!!document.querySelector('[aria-label=开垦新田]')",'8th plot quote');
  assert.match(await evaluate("document.querySelector('[aria-label=开垦新田]').innerText"),/190 现钱/);
  await control('till');await until(popup,'land milestone popup');
  const earned=await evaluate("Array.from(document.querySelectorAll('.unlocked-items strong'),e=>e.textContent)");
  assert.ok(earned.includes('萝卜种子已解锁！'));assert.ok(earned.includes('播种无人机已解锁！'));
  assert.equal(await evaluate(state+'.cash'),710);
  await control('ack-unlocks');assert.equal(await evaluate(popup),false);
  console.log('PASS progression: seed and machine hover/focus locks, high star balance cannot skip requirements, qualifying harvest, persisted unlock, and 8th plot unlocks seed and seeder together.');
}

// Called by playthrough.mjs in the same isolated Chrome profile as the rest of the game.
export async function checkWorkshop({cmd, evaluate, until, tap, control, ground, state, screen}) {
  await cmd('Emulation.setTouchEmulationEnabled', {enabled:false});
  await cmd('Emulation.setDeviceMetricsOverride', {width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await evaluate(`(() => {
    const farm = ${state};
    farm.starCredits = 340;
    farm.harvestCount = 32;
    farm.machineCounts[2] = 1;
    farm.machineCounts[4] = 1;
    farm.machineCounts[5] = 1;
    farm.hasClearedPests = farm.hasChasedBird = true;
    for (const plot of farm.plots.slice(0, 10)) plot.opened = true;
    localStorage.setItem('canghai.farm.v1',JSON.stringify(farm));
    window.beforeWorkshopReload = true;
  })()`);
  await cmd('Page.reload');
  await until("!window.beforeWorkshopReload && document.querySelector('#stars')?.innerText==='星元 340'", 'workshop fixture loaded', 30000);
  await control('travel');
  await until("document.querySelector('#place').innerText==='海上避难所'", 'travel to workshop');
  // The lamp finishes fading just before field input is enabled again.
  await new Promise(done=>setTimeout(done,650));
  await checkCottage({cmd,tap,ground,until,evaluate,screen});
  await enterWorkshop({tap,ground,until});
  assert.equal(await evaluate(shopOpen),false,'entering the building does not buy or open the shelves');
  for (const [x,y] of [[960,386], [987,367], [440,350]]) {
    await tap(await ground(x,y));
    assert.equal(await evaluate("document.querySelector('#world').style.cursor"),'default','only the vendor has an interaction cursor here');
    assert.equal(await evaluate(shopOpen),false,'the counter and display models do not open the shop');
  }
  await screen('tech-workshop');
  await talkToVendor({tap,ground,until});
  const displayed="!!document.querySelector('dialog.workshop-purchase:modal')";
  const funds=async()=>evaluate(`[${state}.starCredits,${state}.machineCounts[2],${state}.machineCounts[1]]`);
  const pressKey=async(key,code)=>{
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
  };
  await control('buy-machine-2');
  await until(displayed, 'selection opens a modal confirmation');
  assert.match(await evaluate("document.querySelector('#purchase-details').innerText"), /采收无人机[\s\S]*200 星元/);
  assert.equal(await evaluate("document.activeElement.dataset.action"),'cancel-machine');
  assert.deepEqual(await funds(), [340,1,0]);
  await until("document.querySelector('#toast').hidden", 'travel notice clears before capture');
  await screen('workshop-confirm');
  const confirmPoint="(()=>{const r=document.querySelector('[data-action=confirm-machine]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()";
  const overlap=await evaluate(confirmPoint);
  await control('cancel-machine');
  await until('!('+displayed+')', 'cancel dismisses the confirmation');
  assert.deepEqual(await funds(), [340,1,0]);
  // Find the card under the confirmation button. A fast double tap there must only open the quote.
  const underlying=await evaluate(`document.elementFromPoint(${overlap.x},${overlap.y})?.closest('button')?.dataset.action`);
  assert.ok(underlying?.startsWith('buy-machine-'));
  await tap(overlap);
  await tap(overlap);
  assert.equal(await evaluate(displayed),true);
  assert.deepEqual(await funds(), [340,1,0]);
  await control('cancel-machine');
  await control('buy-machine-2');
  await pressKey('Escape',27);
  await until('!('+displayed+')', 'Escape stays in workshop');
  assert.deepEqual(await funds(), [340,1,0]);
  await control('buy-machine-2');
  await pressKey('Tab',9);
  assert.equal(await evaluate("document.activeElement.dataset.action"),'confirm-machine');
  const staleButton="window.previousConfirm=document.querySelector('[data-action=confirm-machine]')";
  await evaluate(staleButton+';true');
  await pressKey('Enter',13);
  await evaluate("window.previousConfirm.click()");
  await until(state+".starCredits===140", 'one confirmed purchase writes exactly once');
  assert.deepEqual(await funds(), [140,2,0]);
  await until("document.querySelector('[data-action=buy-machine-2]')?.disabled",'workshop refreshes the unaffordable next unit');
  assert.match(await evaluate("document.querySelector('[data-action=buy-machine-2]').innerText"), /300 星元/);
  await evaluate("document.querySelector('[data-action=buy-machine-1]').scrollIntoView({block:'nearest'})");
  await control('buy-machine-1');
  await until(displayed, 'cultivator confirmation');
  assert.match(await evaluate("document.querySelector('#purchase-details').innerText"), /种子培育仪[\s\S]*55 星元/);
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const point=await evaluate(confirmPoint);
  await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until(state+".starCredits===85", 'touch confirmation deducts the quoted price');
  assert.deepEqual(await funds(), [85,2,1]);
  assert.equal(await evaluate(state+'.cultivationBatches.length'),1);
  console.log('PASS workshop: quote, cancel, Escape, keyboard/touch confirmation, duplicate input, next-unit price, and insufficient funds.');
}
