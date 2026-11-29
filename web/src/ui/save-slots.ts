import type { Game } from '../game.js';
import type { SlotSummary } from '../storage/save.js';
import { button, dialogPanel } from './panels.js';

const dateFormat=new Intl.DateTimeFormat('zh-CN',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
});

function progress(slot:SlotSummary):string {
  if(slot.status==='damaged')return '本地存档与备份均无法读取';
  return `第 ${slot.day} 天 · 开垦 ${slot.opened}/36 块 · 采收 ${slot.harvests} 次`;
}

function card(slot:SlotSummary,active:number):string {
  const current=slot.id===active;
  const label=slot.status==='empty'?'空位':slot.status==='damaged'?'读取异常':'已存档';
  const title=`<div class="slot-title"><h3>存档位 ${slot.id}</h3><span>${current?'当前 · ':''}${label}</span></div>`;
  let body='',actions='';
  if(slot.status==='empty'){
    if(current)body='<p>当前农场尚未保存</p>';
    else actions=button('创建新农场','slot-create-'+slot.id);
  }else{
    body=`<p>${progress(slot)}</p>`;
    if(slot.status==='saved')body+=`<p>现钱 ${slot.cash} · 星元 ${slot.stars}</p>`;
    body+=`<small>上次保存　${slot.savedAt===null?'未记录':dateFormat.format(slot.savedAt)}</small>`;
    if(!current && slot.status==='saved')actions=button('读取农场','slot-load-'+slot.id,'primary');
    actions+=button('重新开始','slot-restart-'+slot.id,'slot-restart');
  }
  return `<article class="save-slot${current?' current':''}" data-slot="${slot.id}">${title}${body}<div class="actions">${actions}</div></article>`;
}

export class SaveSlots {
  open=false;
  nextFocus='';
  private slots:SlotSummary[]=[];
  private unavailable=false;
  private confirming?:{slot:SlotSummary;openedBy?:MouseEvent};

  constructor(private g:Game){}

  close(){
    this.open=false;
    this.confirming=undefined;
    this.nextFocus='';
  }

  refresh(){
    if(!this.open)return;
    try{
      this.slots=this.g.store.listSlots();
      this.unavailable=false;
    }catch{
      this.slots=[];
      this.unavailable=true;
    }
  }

  back(){
    if(!this.open)return false;
    if(this.confirming){
      this.nextFocus='slot-restart-'+this.confirming.slot.id;
      this.confirming=undefined;
    }else{
      this.close();
      this.nextFocus='manage-slots';
    }
    return true;
  }

  act(action:string,event?:MouseEvent):boolean {
    const g=this.g;
    if(action==='manage-slots'){
      this.open=true;
      this.refresh();
      if(this.slots.some(slot=>slot.id===g.store.activeSlot && slot.status==='empty')){
        g.save();
        this.refresh();
      }
      this.nextFocus='close';
      return true;
    }
    if(!this.open || !action.startsWith('slot-'))return false;
    if(action==='slot-back'||action==='slot-cancel'){this.back();return true;}
    if(action==='slot-confirm' && this.confirming){
      const {slot,openedBy}=this.confirming;
      // A second tap on the original button must not confirm a replacement.
      if(openedBy?.detail && event?.detail && event.timeStamp-openedBy.timeStamp<450 &&
        Math.hypot(event.clientX-openedBy.clientX,event.clientY-openedBy.clientY)<12)return true;
      this.confirming=undefined;
      g.switchSlot(slot.id,'overwrite',slot);
      return true;
    }
    if(this.confirming)return true;
    if(action==='slot-save'){
      if(g.save(true))g.tell('存档位 '+g.store.activeSlot+' 已保存。');
      return true;
    }
    const [,kind,id]=action.split('-');
    const slot=this.slots.find(s=>s.id===Number(id));
    if(!slot)return true;
    if(kind==='restart' && slot.status!=='empty'){
      let target=slot;
      if(slot.id===g.store.activeSlot && slot.status==='saved'){
        if(!g.save())return true;
        this.refresh();
        const saved=this.slots.find(s=>s.id===slot.id);
        if(!saved)return true;
        target=saved;
      }
      this.confirming={slot:target,openedBy:event};
      this.nextFocus='slot-cancel';
    }else if(kind==='create' && slot.status==='empty' && slot.id!==g.store.activeSlot){
      g.switchSlot(slot.id,'create',slot);
    }else if(kind==='load' && slot.status==='saved' && slot.id!==g.store.activeSlot){
      g.switchSlot(slot.id,'load',slot);
    }
    return true;
  }

  markup(){
    let body:string;
    if(this.confirming){
      const {slot}=this.confirming;
      body=`<div class="slot-confirm"><h3>覆盖存档位 ${slot.id}？</h3><p>${progress(slot)}</p>
        <p>确认后，将用一个全新的农场替换这个位置的进度。</p><div class="actions">
        ${button('取消','slot-cancel')}${button('确认覆盖并开始','slot-confirm','danger')}</div></div>`;
    }else{
      body=this.unavailable?'<p role="alert">无法读取本地存档。</p>':
        `<div class="save-slots">${this.slots.map(slot=>card(slot,this.g.store.activeSlot)).join('')}</div>`;
      body+=`<div class="actions slot-footer">${button('返回设置','slot-back')}
        ${this.unavailable?button('重试','slot-retry'):button('保存当前进度','slot-save','primary')}</div>`;
    }
    return dialogPanel('存档管理',body,true);
  }
}
