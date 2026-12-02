import type { Game } from '../game.js';
import { CROPS, MACHINES } from '../data/catalog.js';
import { button, image } from './panels.js';

export class UnlockNotice {
  private readonly dialog=document.createElement('dialog');

  constructor(root:HTMLElement){
    this.dialog.className='panel unlock-notice';
    this.dialog.setAttribute('aria-label','农场解锁通知');
    root.append(this.dialog);
    this.dialog.addEventListener('click',event=>{
      event.stopPropagation();
      if((event.target as Element).closest('[data-action="ack-unlocks"]'))this.dismiss();
    });
  }

  get open(){return this.dialog.open;}

  dismiss(){
    if(!this.open)return false;
    this.dialog.close();
    return true;
  }

  show(game:Game,names:string[]){
    if(!names.length)return;
    const rows=names.map(name=>{
      const crop=CROPS.findIndex(c=>name===c.name+'种子');
      const icon=crop>=0?image(game,'seed',crop):image(game,'machine',MACHINES.findIndex(m=>m.name===name));
      const shop=crop>=0?'青芽种子铺':'未来科技工坊';
      return `<li>${icon}<div><strong>${name}已解锁！</strong><small>可前往${shop}购买</small></div></li>`;
    }).join('');
    this.dialog.innerHTML=`<header><h2>农场新收获</h2></header><div class="panel-body">
      <ul class="unlocked-items">${rows}</ul><div class="actions">${button('知道了','ack-unlocks','primary')}</div></div>`;
    this.dialog.showModal();
    game.sound.play('unlock');
  }
}
