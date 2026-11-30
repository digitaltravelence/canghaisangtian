import './ui/style.css';
import { Assets } from './resources/assets.js';
import { Game } from './game.js';
import { SaveStore, type StorageLike } from './storage/save.js';
import type { FarmState } from './model/types.js';

async function start() {
  const loading=document.querySelector<HTMLElement>('#loading')!;
  loading.style.setProperty('--farm-background','url("'+new URL('./assets/art/scenes/farm.png',document.baseURI).href+'")');
  const text=loading.querySelector('span')!, progress=loading.querySelector('progress')!;
  try {
    const assets=new Assets();
    await assets.load((done,total)=>{ progress.max=total; progress.value=done; });
    let storage:StorageLike;
    try { storage=window.localStorage; } catch {
      storage={getItem:()=>null,setItem:()=>{throw Error('浏览器不允许持久化存储。');}};
    }
    const store=new SaveStore(storage);
    let state:FarmState|undefined, warning='';
    try { state=store.load()??undefined; }
    catch(error){ warning=error instanceof Error?error.message:'无法访问本地存档。'; }
    const game=new Game(document.querySelector<HTMLCanvasElement>('#world')!,assets,store,state);
    if(warning){game.tell(warning);game.saveError=true;game.saveIssue=warning;game.show('settings');}
    else if(!state)game.save();
    loading.remove();
    if(import.meta.env.PROD && !document.querySelector('meta[name="canghai-desktop"]') && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('./sw.js').catch(()=>{});
    }
  } catch(error) {
    text.textContent='农场未能加载。'+(error instanceof Error?error.message:'请刷新页面重试。');
    progress.remove();
    const retry=document.createElement('button');retry.textContent='重新打开';retry.onclick=()=>location.reload();
    loading.append(retry);
    console.error(error);
  }
}
void start();
