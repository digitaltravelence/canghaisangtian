// End-to-end input and storage checks. Run against npm run dev or the production preview.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {once} from 'node:events';
import {checkGrowth,checkWorkshop} from './workshop.mjs';
import {checkSlots} from './save-slots.mjs';
import {checkFieldInput,toolTipVisible} from './field-input.mjs';
import {observeGameAudio,expectSounds,checkGameAudio} from './game-audio.mjs';
const endpoint=process.argv[2] || 'http://127.0.0.1:4175/';
const browser=[process.env.CHROME_BIN,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&existsSync(p));
if(!browser)throw Error('Specify CHROME_BIN for browser tests.');
const profile=await mkdtemp(join(tmpdir(),'canghai-pointer-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const child=spawn(browser,['--headless=new','--remote-debugging-port=0','--no-first-run','--disable-background-networking',
  '--disable-extensions','--mute-audio','--window-size=1280,800','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let socket;const errors=[];
try{
  const portFile=join(profile,'DevToolsActivePort');
  const deadline=Date.now()+15000;
  let port;
  while(Date.now()<deadline){
    try{
      const contents=await readFile(portFile,'utf8');
      const candidate=Number(/^(\d+)\r?\n/.exec(contents)?.[1]);
      if(Number.isInteger(candidate)&&candidate>0&&candidate<=65535){port=candidate;break;}
    }catch(error){
      if(error.code!=='ENOENT'&&error.code!=='EBUSY')throw error;
    }
    await sleep(100);
  }
  if(!port)throw Error('Chrome did not publish its debugging port within 15 seconds.');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail;});
  let seq=0;const pending=new Map();
  socket.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id){
    const handler=pending.get(msg.id);pending.delete(msg.id);handler?.(msg);
  }else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);};
  const cmd=(method,params={})=>new Promise((ok,fail)=>{const id=++seq;pending.set(id,m=>m.error?fail(Error(m.error.message)):ok(m.result));socket.send(JSON.stringify({id,method,params}));});
  async function evaluate(expression){
    const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||expression);
    return result.result.value;
  }
  async function until(predicate,what,timeout=10000){
    const end=Date.now()+timeout;while(Date.now()<end){
      if(errors.length)throw Error(errors.join('\n'));
      if(await evaluate(predicate))return;await sleep(70);
    }throw Error(what+' · '+await evaluate("document.body.innerText.slice(-550)"));
  }
  const rect=async selector=>evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  async function mouse(type,p,extra={}){await cmd('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,...extra});}
  async function tap(p){assert.ok(p);await mouse('mouseMoved',p);await mouse('mousePressed',p,{button:'left',buttons:1,clickCount:1});await mouse('mouseReleased',p,{button:'left',buttons:0,clickCount:1});await sleep(95);}
  const control=async a=>{const selector='button[data-action="'+a+'"]';await until('document.querySelector('+JSON.stringify(selector)+')?.offsetWidth>0',a);await tap(await rect(selector));};
  const ground=async(x,y)=>evaluate(`(()=>{const r=document.querySelector('#world').getBoundingClientRect(),s=Math.min(r.width/1280,r.height/720);return{x:r.x+r.width/2+(${x}-640)*s,y:r.y+r.height/2+(${y}-360)*s}})()`);
  const state="JSON.parse(localStorage.getItem('canghai.farm.v1')||'null')";
  const screen=async name=>{if(!process.env.CANGHAI_SHOTS)return;const img=await cmd('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.CANGHAI_SHOTS,name+'.png'),Buffer.from(img.data,'base64'));};
  await cmd('Runtime.enable');await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"const realNow=Date.now.bind(Date);globalThis.testTimeShift=0;Date.now=()=>realNow()+globalThis.testTimeShift;"});
  await cmd('Page.addScriptToEvaluateOnNewDocument',{source:'('+observeGameAudio.toString()+')()'});
  await cmd('Page.navigate',{url:endpoint});
  await until("!document.querySelector('#loading') && document.querySelector('#place')?.innerText==='云岫农场'","farm startup",30000);
  await screen('farm');
  assert.deepEqual(await evaluate('audioProbe.starts'),[], 'no sources before the first gesture');
  await checkFieldInput({cmd,evaluate,until,mouse,tap,control,rect,ground,state,screen});
  await expectSounds(until,'till','sow','ui-click','farm-music');
  assert.equal(await evaluate("audioProbe.levels('farm-music').length"),1);
  const a=await ground(179,334);
  // Chrome bypasses the installed worker for a forced reload. Exercise an ordinary player refresh.
  await evaluate('window.preRefreshDocument=true');
  await cmd('Page.reload');await until("!window.preRefreshDocument&&!document.querySelector('#loading')&&document.querySelector('#place')?.textContent==='云岫农场'",'refresh farm',30000);
  await evaluate('globalThis.testTimeShift=60000');
  await control('tool-feed');
  await until("!!document.querySelector('#bar [data-action=tool-feed].selected')",'select tool after reload');
  assert.equal(await evaluate(toolTipVisible),false,'the one-time hint stays dismissed after reloading');
  await mouse('mousePressed',a,{button:'left',buttons:1,clickCount:1});await mouse('mouseReleased',await ground(900,600),{button:'left',clickCount:1});await sleep(200);
  assert.equal(await evaluate(state+'.stock[0]'),0);
  await tap(a);await until(state+'.stock[0]===4','mature priority with fertilizer equipped',12000);
  await tap(await ground(865,110));await until("document.querySelector('[role=dialog]')?.ariaLabel==='山村粮站'",'walk to grain station',12000);
  await control('item-0');
  const quantity="Number(document.querySelector('[data-range=qty]').value)";
  await until(quantity+'===1','trade starts at one unit');
  const second=await evaluate("(()=>{const r=document.querySelector('[data-range=qty]').getBoundingClientRect();return {x:r.left+r.width/3,y:r.top+r.height/2}})()");
  await tap(second);await until(quantity+'===2','clicking quantity slider selects two');
  for(const [key,code,expected] of [['End',35,4],['Home',36,1],['ArrowRight',39,2]]){
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
    await until(quantity+'==='+expected,'trade quantity key '+key);
  }
  assert.equal(await evaluate("document.querySelector('#trade-total').textContent"),'10');
  await control('confirm-trade');
  await until(state+'.cash===50 && '+state+'.stock[0]===2','sell exactly two wheat');await screen('market');await control('close');
  const continuousScore = async () => {
    assert.equal(await evaluate("audioProbe.starts.filter(s=>s==='farm-music').length"),1,'score continues from the same playback position');
    assert.equal(await evaluate("audioProbe.levels('farm-music').filter(gain=>gain>0).length"),1);
    assert.equal(await evaluate("audioProbe.starts.includes('pasture')"),false);
  };
  await continuousScore();
  await tap(await ground(259,178));
  await until("document.querySelector('#place').textContent==='山景农舍'",'enter the farmhouse');
  await continuousScore();
  await sleep(350); // Wait for the last frames of the doorway animation.
  await tap(await ground(888,269));
  await until("document.querySelector('#place').textContent==='云岫农场'",'exit the farmhouse');
  await control('travel');await until("document.querySelector('#place').innerText==='海上避难所'",'time travel');
  await continuousScore();
  await sleep(650);await tap(await ground(220,222));
  await until("document.querySelector('[role=dialog]')?.ariaLabel==='码头收购摊'",'open the coral market');await control('close');
  for(const [room,x,y] of [['科技工坊',624,177],['珊瑚小屋',1090,187]]){
    await tap(await ground(x,y));
    await until("document.querySelector('#place').textContent==="+JSON.stringify(room)+" && !document.querySelector('#travel-light.room-fade')",'enter '+room);
    await continuousScore();await control('leave-room');
    await until("document.querySelector('#place').textContent==='海上避难所' && !document.querySelector('#travel-light.room-fade')",'leave '+room);
  }
  await tap(await ground(1081,415));await until("document.querySelector('#place').innerText==='潮汐海钓'",'click the fishing submarine');
  await continuousScore();
  await control('dock');await until("document.querySelector('#place').innerText==='海上避难所'",'return to coral harbor');
  await tap(await ground(1108,347));await until("document.querySelector('#place').innerText==='潮汐海钓'",'click the fishing sign');
  await control('rod');await until("document.querySelector('#bar b')?.innerText==='咬钩了！'",'fishing bite',19000);
  await control('rod');await until(state+'.catchStock.reduce((a,b)=>a+b,0)===1','catch committed');await screen('fishing');await control('dock');
  await expectSounds(until,'reap','harvest-reward','trade','travel','cast','float-splash','bite','fish-catch');
  await control('open-settings');await control('mute-music');await until(state+'.settings.musicOn===false','save music preference in the current farm');await control('close');
  await control('travel');await sleep(1200);
  await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await sleep(400);
  const t=await rect('[data-action="open-bag"]');
  assert.ok(t.x>0&&t.x<390&&t.y>0&&t.y<844);
  await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:t.x,y:t.y}]});
  await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until("!!document.querySelector('.drawer')","touch opens inventory");await screen('mobile-bag');
  await control('close');await screen('mobile');
  await control('overview');await until("document.querySelector('#overview').innerText==='近景'",'portrait overview');
  await control('overview');await until("document.querySelector('#overview').innerText==='全景'",'portrait close-up');
  if(await evaluate("Array.from(document.scripts).some(s=>/assets\\/index-.*\\.js/.test(s.src))")){
    await until("!!navigator.serviceWorker?.controller",'service worker has cached the full game',45000);
    await cmd('Network.enable');
    await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await evaluate('window.preRefreshDocument=true');
    await cmd('Page.reload');
    await until("!window.preRefreshDocument && !document.querySelector('#loading') && document.querySelector('#place')?.innerText==='云岫农场'",'offline reload',45000);
    assert.ok(await evaluate("performance.getEntriesByType('navigation')[0].workerStart>0"),'worker served offline navigation');
    assert.equal(await evaluate(state+'.cash'),50);
    assert.equal(await evaluate(state+'.catchStock.reduce((a,b)=>a+b,0)'),1);
    await control('open-bag');await until("!!document.querySelector('.drawer')",'offline inventory');
    console.log('PASS offline production reload, cached game assets and saved farm.');
  }
  const helpers={cmd,evaluate,until,tap,control,ground,state,screen};
  await checkGrowth(helpers);
  await expectSounds(until,'unlock');
  await checkWorkshop(helpers);
  await checkGameAudio(helpers);
  await checkSlots({...helpers,profile});
  assert.deepEqual(errors,[]);console.log('PASS real browser: till, drag sow, reload, cancel & harvest, grain sale, time travel, boat, fishing, settings, portrait touch and camera.');
}finally{
  socket?.close();if(child.pid&&child.exitCode===null){const stopped=once(child,'exit').catch(()=>{});child.kill();await stopped;}
  if(dirname(profile)===resolve(tmpdir()) && profile.startsWith(join(tmpdir(),'canghai-pointer-')))await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:200});
}
