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
    const desktop = !!document.querySelector('meta[name="canghai-desktop"]');
    const hasFarmMusic = desktop && await fetch('./assets/audio/farm-music.mp3', {method: 'HEAD', cache: 'no-store'})
      .then(response => response.ok && response.headers.get('Content-Type')?.startsWith('audio/mpeg') === true)
      .catch(() => false);
    const assets=new Assets('./assets/', hasFarmMusic);
    await assets.load((done,total)=>{ progress.max=total; progress.value=done; });
    let storage:StorageLike;
    try { storage=window.localStorage; } catch {
      storage={getItem:()=>null,setItem:()=>{throw Error('浏览器不允许持久化存储。');}};
    }
    const store=new SaveStore(storage);
    let state:FarmState|undefined, warning='';
    try { state=store.load()??undefined; }
    catch(error){ warning=error instanceof Error?error.message:'无法访问本地存档。'; }
    const resume=desktop && new URLSearchParams(location.search).get('resume');
    if(resume && storage.getItem('canghai.desktop.restored')!==resume){
      try {
        const response=await fetch('./desktop-farm-backup.json',{cache:'no-store'});
        if(!response.ok)throw new Error('无法读取农场备份。');
        state=store.resumeBackup(await response.text());
        storage.setItem('canghai.desktop.restored',resume);
        warning='';
      }catch(error){warning=error instanceof Error?error.message:'恢复农场失败。';}
    }
    const game=new Game(document.querySelector<HTMLCanvasElement>('#world')!,assets,store,state);
    if(warning){game.tell(warning);game.saveError=true;game.saveIssue=warning;game.show('settings');}
    else if(!state)game.save();
    loading.remove();
    if(desktop)game.sound.startOnEntry();
    if(import.meta.env.PROD && !desktop && 'serviceWorker' in navigator) {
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
