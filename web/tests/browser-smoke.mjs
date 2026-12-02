// Run after npm test. Pass additional Windows XML fixtures as command-line arguments.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const tests=dirname(fileURLToPath(import.meta.url));
const modules=resolve(tests,'../.test-build');
const fixtures=[join(tests,'fixtures/windows-v5.xml'),...process.argv.slice(2)];
const browsers=[process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=browsers.find(p=>p&&existsSync(p));
if(!browser)throw new Error('Set CHROME_BIN to a Chromium browser executable.');
if(!existsSync(join(modules,'storage/save.js')))throw new Error('Compile the modules first with npm test.');
const xml=await Promise.all(fixtures.map(f=>readFile(f,'utf8')));

async function runInBrowser() {
  const { Farm,newState }=await import('/modules/model/farm.js');
  const { decodeSave,decodeSaveFile,encodeSave,SaveStore }=await import('/modules/storage/save.js');
  const { Rod }=await import('/modules/fishing/rod.js');
  const { Fleet }=await import('/modules/automation/fleet.js');
  const { CATCHES }=await import('/modules/data/catalog.js');
  const check=(condition,title)=>{if(!condition)throw new Error(title);};
  const xml=await (await fetch('/fixtures')).json();
  const old=decodeSave(xml[0]),now=1785110000;
  check(old.cash===637&&old.fertilizer===8&&old.plots.length===36,'Windows fixture inventory');
  check(old.saveVersion===6 && old.lifetimeCashIncome===0 && (old.unlockedCropMask&1)!==0,'Windows progression migration');
  check(old.beginning===63931551439-62135596800,'Windows epoch');
  check(old.plots[1].fertilized&&!old.plots[0].fertilized,'AutoFed is per crop');
  for(const little of [true,false]){
    const words=new Uint8Array((xml[0].length+1)*2);
    const view=new DataView(words.buffer);view.setUint16(0,0xfeff,little);
    for(let i=0;i<xml[0].length;i++)view.setUint16(2+i*2,xml[0].charCodeAt(i),little);
    for(const offset of [0,2]){
      const decoded=await decodeSaveFile(new Blob([words.subarray(offset)]));
      check(decoded.beginning===old.beginning&&decoded.plots[1].fertilized,'UTF-16 file, BOM offset '+offset);
    }
  }
  for(let i=1;i<xml.length;i++)check(decodeSave(xml[i]).plots.length===36,'additional Windows fixture '+i);
  const document5=new DOMParser().parseFromString(xml[0],'application/xml');
  const plots=document5.querySelector('Plots');const template=plots.children[3].cloneNode(true);
  plots.replaceChildren();
  for(let i=0;i<44;i++){const p=template.cloneNode(true);p.querySelector('Opened').textContent='true';plots.appendChild(p);}
  const wide=decodeSave(new XMLSerializer().serializeToString(document5));
  check(wide.cash===637+Array.from({length:8},(_,n)=>(37+n-5)*500).reduce((a,b)=>a+b,0),'44 wide land refund');
  const xml0='<FarmState><Beginning>63931551439</Beginning><Cash>1</Cash><TimeBonus>0</TimeBonus>'+
    '<Seeds><int>5</int><int>1</int><int>3</int></Seeds><Stock><int>0</int><int>0</int><int>0</int></Stock>'+
    '<MachinesOwned><boolean>true</boolean><boolean>false</boolean><boolean>false</boolean></MachinesOwned>'+
    '<Plots><Plot><CropId>1</CropId><Planted>63000000000</Planted></Plot>'+
    '<Plot><CropId>-1</CropId></Plot>'.repeat(8)+'</Plots></FarmState>';
  const nine=decodeSave(xml0,now);
  check(nine.starCredits===30&&nine.plots.every(p=>!p.opened)&&nine.stock[1]===5,'9-cell migration');
  let bigFailed=false;try{decodeSave(xml[0].replace('<NextSeedOrder>1</NextSeedOrder>','<NextSeedOrder>9223372036854775807</NextSeedOrder>'));}catch{bigFailed=true;}
  check(bigFailed,'unsafe serial rejected');
  const large=decodeSave(xml[0].replace('<NextSeedOrder>1</NextSeedOrder>','<NextSeedOrder>9223372036854775806</NextSeedOrder>')
    .replace('<LastSownOrder>0</LastSownOrder>','<LastSownOrder>9223372036854775805</LastSownOrder>'));
  const stable=decodeSave(encodeSave(large));
  check(BigInt(stable.seedOrderBase)+BigInt(stable.nextSeedOrder)===9223372036854775806n,'Windows 64-bit order');
  const store=new SaveStore();store.load();
  if(location.search==='?reload'){
    const f=new Farm(store.load());
    check(f.state.starCredits===36&&f.state.catchDiscovered.every(Boolean),'refresh persists sales and catch discoveries');
    check(f.state.lastSownOrder===6&&f.state.premiumSeeds[0]===5,'refresh persists FIFO and cultivation');
    return {ok:true,checks:'Windows XML (v0/v5, 9/36/44 cells), fishing, both markets, two seeders, cultivation, Web Storage, page reload',xmlFixtures:xml.length};
  }
  const matureState=newState(now);
  Object.assign(matureState,{cash:100000,starCredits:100000,harvestCount:24});
  const f=new Farm(matureState);
  for(let i=0;i<9;i++)check(f.till(i),'till');
  [2,6,6,1].forEach(i=>check(f.equip(i),'equipment '+i));
  check(f.startCultivation(0,0,5,now),'start culture');check(f.collectCultivation(0,now+44)===0,'early collect');
  check(f.collectCultivation(0,now+45)===5,'collect premium');
  f.state.seeds[3]=6;check(f.depositSeeds(3,false,6),'deposit');
  const fleet=new Fleet(f);
  for(let i=0;i<24000&&f.state.lastSownOrder<6;i++)fleet.tick(1/30,now+Math.floor(i/30));
  check(f.state.lastSownOrder===6,'two seeders finish 6');
  f.state.cash=0;f.state.starCredits=0;
  const sounds=[];
  for(let id=0;id<CATCHES.length;id++){
    const offset=CATCHES.slice(0,id).reduce((n,c)=>n+c.weight,0);
    const rod=new Rod(s=>sounds.push(s),c=>f.addCatch(c),()=>(offset+.5)/100);
    rod.use();rod.tick(.81);check(rod.phase==='wait','cast');
    while(rod.phase==='wait')rod.tick(.1);
    check(rod.phase==='bite','bite');rod.use();rod.use();rod.tick(1);
    check(rod.phase==='caught'&&f.state.catchStock[id]===1,'land exactly once '+id);
    check(!f.tryTrade(false,CATCHES[id].isFish,6+id,1),'wrong market');
    check(f.tryTrade(false,!CATCHES[id].isFish,6+id,1),'correct market');
  }
  check(f.state.cash===28&&f.state.starCredits===22,'sale proceeds');
  check(sounds.join(',')===CATCHES.map(()=>'cast,float-splash,bite,fish-catch').join(','),'ordered fishing sounds');
  f.state.stock[0]=7;check(f.tryTrade(false,true,0,7),'wheat sale');check(f.state.starCredits===36,'combined sales');
  store.save(f.state);
  check(decodeSave(encodeSave(f.state)).lastSownOrder===6,'portable save');
  return {reload:true};
}
let resolveResult;
const result=new Promise(resolve=>{resolveResult=resolve;});
const html='<!doctype html><meta charset="utf-8"><pre id="log"></pre><script type="module">('+runInBrowser.toString()+')().then(async r=>{if(r.reload){location.search="?reload";return;}document.querySelector("pre").textContent=JSON.stringify(r);await fetch("/result",{method:"POST",body:JSON.stringify(r)});}).catch(async e=>{await fetch("/result",{method:"POST",body:JSON.stringify({ok:false,error:String(e.stack||e)})});});</script>';
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/result'&&req.method==='POST'){
      let body='';for await(const part of req)body+=part;
      res.end('received');resolveResult(JSON.parse(body));return;
    }
    if(path==='/fixtures'){res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(xml));return;}
    if(path.startsWith('/modules/')&&path.endsWith('.js')){
      const file=resolve(modules,decodeURIComponent(path.slice('/modules/'.length)));
      if(!file.startsWith(modules+sep))throw new Error('out of bounds');
      res.setHeader('Content-Type','application/javascript');res.end(await readFile(file));return;
    }
    if(path==='/favicon.ico'){res.writeHead(204).end();return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
  }catch{res.writeHead(404).end();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const endpoint='http://127.0.0.1:'+server.address().port+'/';
const profile=await mkdtemp(join(tmpdir(),'canghai-browser-test-'));
let child,timer;
try {
  child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-extensions',
    '--disable-background-networking','--user-data-dir='+profile,endpoint],{stdio:'ignore',windowsHide:true});
  const outcome=await Promise.race([result,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('Browser fixture timed out.')),40000);
    child.once('error',reject);child.once('exit',code=>reject(new Error('Browser closed early: '+code)));
  })]);
  if(!outcome.ok)throw new Error(outcome.error);
  console.log(JSON.stringify(outcome,null,2));
}finally{
  clearTimeout(timer);if(child?.pid&&child.exitCode===null){const finished=once(child,'exit').catch(()=>{});child.kill();await finished;}
  server.closeAllConnections();server.close();
  if(dirname(profile)===resolve(tmpdir())&&profile.startsWith(join(tmpdir(),'canghai-browser-test-')))
    await rm(profile,{recursive:true,force:true,maxRetries:12,retryDelay:200});
}
