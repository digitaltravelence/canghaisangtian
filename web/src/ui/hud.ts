import type { Game, ManualTool, Panel } from '../game.js';
import { CROPS, CATCHES, MACHINES } from '../data/catalog.js';
import { decodeSaveFile, encodeSave } from '../storage/save.js';
import { panelMarkup, marketInfo, quantityLimit, button, image, growthGoal, TOOL_TOGGLE_HINT, type PanelState } from './panels.js';
import { WorkshopPurchase } from './workshop-purchase.js';
import { UnlockNotice } from './unlock-notice.js';
import { SaveSlots } from './save-slots.js';

const sceneNames={farm:'云岫农场',house:'山景农舍',harbor:'海上避难所',fishing:'潮汐海钓',workshop:'科技工坊',cottage:'珊瑚小屋'};
// These controls play their own cue when the corresponding game action succeeds.
const actionCues=new Set(['till','remove','travel','rod','sleep','confirm-trade','confirm-machine',
  'deposit','incubate','collect','mute-effects','mute-master']);
export class Hud {
  private state:PanelState={item:-1,quantity:1,premium:false,catchTab:false,crop:0,station:0};
  private importRequest=0;
  private readonly elements = new Map<string,HTMLElement>();
  private lastPanel = '';
  private lastBar = '';
  private lastSecond = -1;
  private lastRev = -1;
  private marketSnapshot='';
  private scroll = 0;
  private panelDirty = false;
  private editing=false;
  private catchReturn:Panel='bag';
  private celebrated=false;
  private milestoneTimer?:number;
  private readonly slots:SaveSlots;
  private readonly workshop:WorkshopPurchase;
  private readonly unlockNotice:UnlockNotice;
  private unlockRevision=-1;
  get unlockNoticeOpen(){return this.unlockNotice.open;}
  resetForFarm(){
    this.unlockNotice.dismiss();this.unlockRevision=-1;
    this.celebrated=false;window.clearTimeout(this.milestoneTimer);this.el('milestone').hidden=true;
    this.editing=false;this.catchReturn='bag';this.marketSnapshot='';this.lastRev=-1;
    this.opened('');
  }
  constructor(private root:HTMLElement,private g:Game) {
    root.innerHTML=`<div id="status" class="plate"><span id="farm-mark"></span><div><h1 id="place"></h1><small id="day"></small></div></div>
      <button id="goal" class="plate" data-action="open-progress"></button>
      <button id="overview" class="plate" data-action="overview" aria-label="切换近景与全景">全景</button>
      <div id="top-actions"><span class="plate wallet">${image(g,'tool',6)}<span id="cash"></span></span>
      <span class="plate wallet">${image(g,'tool',7)}<span id="stars"></span></span>
      ${button('?','open-help','plate help')}${button('⚙ 设置','open-settings','plate')}</div>
      <div id="milestone" class="plate" role="status" hidden>全田自动化达成 · 36 块田，六种无人作业</div>
      <div id="prompt" class="plate" role="status"></div><nav id="bar" aria-label="农具栏"></nav>
      <div id="dialog"></div><div id="toast" class="plate" role="status"></div><div id="travel-light"></div>`;
    for(const el of root.querySelectorAll<HTMLElement>('[id]'))this.elements.set(el.id,el);
    this.workshop=new WorkshopPurchase(root,g);
    this.unlockNotice=new UnlockNotice(root);
    this.slots=new SaveSlots(g);
    window.addEventListener('storage',()=>{if(this.slots.open)this.refresh();});
    // Native dialogs handle their own buttons and stop bubbling to the HUD.
    root.addEventListener('click',event=>{
      const button=(event.target as Element).closest<HTMLButtonElement>('button[data-action]');
      if(!button || button.disabled || g.busy)return;
      g.sound.unlock();
      if(!actionCues.has(button.dataset.action!))g.sound.play('ui-click');
    },{capture:true});
    root.addEventListener('click',event=>{
      const el=(event.target as Element)?.closest<HTMLButtonElement>('button[data-action]');
      if(el&&!el.disabled)this.action(el.dataset.action!,event);
    });
    root.addEventListener('contextmenu',e=>{e.preventDefault();g.back();});
    root.addEventListener('input',event=>{
      const el=event.target as HTMLInputElement;
      const range=el.dataset.range;
      if(range==='qty'){this.state.quantity=Number(el.value);this.quantities();}
      if(range==='master'||range==='music'||range==='effects'){
        g.sound.set(range,Number(el.value),g.sound.preferences[`${range}On`]);
        const output=this.root.querySelector('#v-'+range);if(output)output.textContent=el.value+'%';
      }
    });
    root.addEventListener('pointerdown',e=>{this.editing=(e.target as Element).matches('input[type=range]');});
    window.addEventListener('pointerup',()=>{this.editing=false;});
    root.addEventListener('change',async e=>{
      const el=e.target as HTMLInputElement;
      if(el.dataset.range==='effects')g.sound.play('ui-click');
      const file=el.files?.[0];
      if(el.id!=='save-file'||!file)return;
      const request=++this.importRequest,slot=g.store.activeSlot;
      this.state.pendingImport=undefined;
      this.refresh();
      try {
        const farm=await decodeSaveFile(file);
        if(request!==this.importRequest || slot!==g.store.activeSlot || g.panel!=='settings' || this.slots.open)return;
        this.state.pendingImport=farm;
        this.refresh();
      }catch(error){if(request===this.importRequest)g.tell(error instanceof Error?error.message:'无法识别这个存档。');}
    });
  }
  private el(id:string){return this.elements.get(id)!;}
  private text(id:string,value:string){const e=this.el(id);if(e.textContent!==value)e.textContent=value;}
  opened(panel:Panel){
    if(panel==='expand'||(panel && this.g.message===TOOL_TOGGLE_HINT))this.g.messageUntil=0;
    this.workshop.cancel();
    this.slots.close();
    this.importRequest++;this.state.pendingImport=undefined;
    this.state.item=-1;this.state.quantity=1;this.state.catchTab=false;this.scroll=0;
    if(panel==='seeds')this.state.premium=this.g.premium;
    if(panel==='cultivation'||panel==='seed-depot'){this.state.crop=0;this.state.station=0;this.state.premium=false;}
    this.refresh();
  }
  private refresh(){this.panelDirty=true;}
  private marketChanged(){
    const g=this.g,s=this.state;
    if(!['grain','supply','harbor'].includes(g.panel))return false;
    const farm=g.farm.state;
    const snapshot=s.item>=0 ? [g.panel,s.item,quantityLimit(g,s)].join('/') :
      [g.panel,s.catchTab,farm.cash,farm.starCredits,farm.harvestCount,farm.unlockedCropMask,
        farm.lifetimeCashIncome,g.farm.openCount,farm.fertilizer,farm.seeds,farm.stock,farm.catchStock].join('/');
    if(this.marketSnapshot===snapshot)return false;
    this.marketSnapshot=snapshot;
    return true;
  }
  back(){
    if(this.unlockNotice.dismiss())return true;
    if(this.workshop.cancel())return true;
    if(this.slots.back()){this.refresh();return true;}
    if(this.state.pendingImport){this.state.pendingImport=undefined;this.importRequest++;this.refresh();return true;}
    if(this.g.panel==='catches'){this.g.show(this.catchReturn);return true;}
    if(this.state.item>=0 && ['grain','harbor','supply'].includes(this.g.panel)){this.state.item=-1;this.refresh();return true;}
    return false;
  }
  tradeKey(key:string){
    if(this.state.item<0 || !['grain','harbor','supply'].includes(this.g.panel))return false;
    switch(key){
      case 'ArrowLeft':case 'ArrowDown':this.action('less');break;
      case 'ArrowRight':case 'ArrowUp':this.action('more');break;
      case 'Home':this.state.quantity=1;this.quantities();break;
      case 'End':this.state.quantity=quantityLimit(this.g,this.state);this.quantities();break;
      case 'Enter':this.action('confirm-trade');break;
      default:return false;
    }
    return true;
  }
  private quantities(){
    const limit=quantityLimit(this.g,this.state);
    this.state.quantity=Math.max(1,Math.min(this.state.quantity,limit));
    const out=this.root.querySelector('#qty-value');if(out)out.textContent=String(limit?this.state.quantity:0);
    const input=this.root.querySelector<HTMLInputElement>('[data-range=qty]');if(input)input.value=String(this.state.quantity);
    const total=this.root.querySelector('#trade-total');
    if(total)total.textContent=String(marketInfo(this.g,this.state.item).price*(limit?this.state.quantity:0));
  }
  selectTool(tool:ManualTool,seed=this.g.seed,premium=this.g.premium){
    const g=this.g;
    if(g.busy)return;
    const same=g.tool===tool && (tool!=='seed'||g.seed===seed&&g.premium===premium);
    g.equip(same?'hand':tool,seed,premium);
    if(same||g.farm.state.settings.toolHintSeen||g.farm.state.hasHarvested)return;
    g.farm.state.settings.toolHintSeen=true;
    g.save();
    g.tell(TOOL_TOGGLE_HINT);
  }
  private action(a:string, click?:MouseEvent) {
    const g=this.g,s=this.state,f=g.farm;
    if(g.busy)return;
    if(g.panel==='settings' && this.slots.act(a,click)){
      this.importRequest++;s.pendingImport=undefined;this.refresh();return;
    }
    if(a.startsWith('open-')){const panel=a.slice(5) as Panel;
      if(panel==='seeds'&&!g.panel&&g.tool==='seed'){g.equip('hand');return;}
      if(panel==='catches')this.catchReturn=g.tray?g.panel:'bag';
      if(g.panel===panel)g.close();else g.show(panel,g.tray?g.activePlot:-1);return;}
    if(a.startsWith('tool-')){
      const tool=a.slice(5) as ManualTool;
      if(g.panel==='tools' && tool==='feed' && g.tool!==tool && g.activePlot>=0 && f.state.plots[g.activePlot].fertilized){g.tell('这茬作物已施肥。');return;}
      this.selectTool(tool);return;
    }
    if(a.startsWith('seed-')){this.selectTool('seed',Number(a.slice(5)),s.premium);return;}
    if(a.startsWith('item-')){
      const id=Number(a.slice(5));
      if(g.panel==='supply' && id<CROPS.length && !f.cropUnlocked(id))return;
      this.scroll=this.root.querySelector('[data-scroll]')?.scrollTop??0;
      s.item=id;s.quantity=1;this.refresh();return;
    }
    if(a.startsWith('buy-machine-')){
      this.workshop.open(Number(a.slice(12)),click);return;
    }
    if(a.startsWith('crop-')){s.crop=Number(a.slice(5));s.quantity=1;this.refresh();return;}
    if(a.startsWith('station-')){s.station=Number(a.slice(8));s.quantity=1;this.refresh();return;}
    if(a.startsWith('inspect-')){
      const [,kind,value]=a.split('-'),id=Number(value);
      if(kind==='catch'){const c=CATCHES[id];g.tell(f.state.catchDiscovered[id]?c.name+' · '+c.rarity+' · '+c.price+(c.isFish?' 现钱':' 星元'):'点击未来码头右下角的潜艇，出海寻找钓获。');}
      if(kind==='crop'){const c=CROPS[id];g.tell(c.name+' · 粮站 '+c.cashPrice+' 现钱 / 码头 '+c.starPrice+' 星元');}
      if(kind==='machine'){if(id===1&&f.machineCount(id))g.show('cultivation');else if(id===6&&f.machineCount(id))g.show('seed-depot');
        else g.tell(MACHINES[id].name+' · '+(f.machineUnlockHint(id)||'未来科技工坊可购买。'));}
      return;
    }
    switch(a){
      case 'close': if(!this.back())g.close();return;
      case 'travel':g.travel();return;
      case 'overview':g.world.toggleOverview();return;
      case 'rod':g.useRod();return;
      case 'dock':g.leaveFishing();return;
      case 'leave-room':g.leaveRoom();return;
      case 'till':g.till();return;
      case 'remove':g.remove();return;
      case 'sleep':f.rest();g.sound.play('sleep');g.save();g.close();g.tell('天亮了，去看看田里的收成吧。');return;
      case 'relief':if(f.claimRelief()){g.save();g.tell('领到了一袋应急麦种。');}break;
      case 'grade':s.premium=!s.premium;break;
      case 'premium':case 'normal':s.premium=a==='premium';s.quantity=1;break;
      case 'market-crops':case 'market-catches':s.catchTab=a==='market-catches';this.scroll=0;break;
      case 'detail-back':s.item=-1;break;
      case 'less':case 'more':s.quantity+=a==='more'?1:-1;this.quantities();return;
      case 'confirm-trade':{
        if(s.item<0)return;const m=marketInfo(g,s.item);
        if(f.tryTrade(g.panel==='supply',g.panel==='harbor',s.item,s.quantity)){
          g.sound.play('trade');g.save();g.tell((g.panel==='supply'?'买入':'售出')+m.name+' × '+s.quantity);s.item=-1;
        }else g.tell('库存或余额已变化，请重新选择数量。');break;
      }
      case 'sow-toggle':f.setAutoSow(!f.state.autoSowEnabled);g.save();break;
      case 'deposit':if(f.depositSeeds(s.crop,s.premium,s.quantity)){g.sound.play('deposit');g.save();g.tell('种子已按顺序入仓。');s.quantity=1;}break;
      case 'incubate':if(f.startCultivation(s.station,s.crop,s.quantity,g.now)){g.sound.play('incubate');g.save();g.tell('种子已开始培育。');}break;
      case 'collect':if(f.collectCultivation(s.station,g.now)){g.sound.play('collect-seeds');g.save();g.tell('优质种子已入袋。');}else g.tell('这批种子仍在培育。');break;
      case 'mute-master':case 'mute-music':case 'mute-effects':{
        const ch=a==='mute-master'?'master':a==='mute-music'?'music':'effects';
        g.sound.set(ch,g.sound.preferences[ch],!g.sound.preferences[`${ch}On`]);
        if(ch!=='music')g.sound.play('ui-click');
        break;
      }
      case 'export':{
        const url=URL.createObjectURL(new Blob([encodeSave(f.state)],{type:'application/json'}));
        const link=document.createElement('a');link.href=url;link.download='沧海桑田-农场存档-位'+g.store.activeSlot+'.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),5000);return;
      }
      case 'import':this.root.querySelector<HTMLInputElement>('#save-file')?.click();return;
      case 'apply-import':if(s.pendingImport)g.replace(s.pendingImport);break;
      case 'cancel-import':s.pendingImport=undefined;this.importRequest++;break;
    }
    this.refresh();
  }
  update(){
    const g=this.g,f=g.farm,st=f.state;
    const fishing=g.scene==='fishing';
    if(this.lastRev!==g.revision)this.workshop.update();
    if(!f.automationComplete)this.celebrated=false;
    else if(!this.celebrated){
      this.celebrated=true;const ribbon=this.el('milestone');ribbon.hidden=false;
      this.milestoneTimer=window.setTimeout(()=>{ribbon.hidden=true;},9000);
    }
    this.text('place',sceneNames[g.scene]); this.text('day',fishing?'珊瑚外湾 · 潜艇出钓':
      (g.inFuture?'2126 · 百年后':'2026 · 现代')+'　 第 '+f.day(g.now)+' 天');
    this.text('cash','现钱 '+st.cash);this.text('stars','星元 '+st.starCredits);
    if(this.lastRev!==g.revision){
      const goal=growthGoal(f);
      this.text('goal',goal.title);
      this.el('goal').title=goal.detail;
      this.el('goal').setAttribute('aria-label','农场成长 · '+goal.title+'。'+goal.detail);
    }
    const mark=this.el('farm-mark');if(mark.dataset.scene!==g.scene){
      mark.innerHTML=image(g,fishing?'catch':g.inFuture?'tool':'crop',!fishing&&g.inFuture?7:0);mark.dataset.scene=g.scene;
    }
    this.el('goal').hidden=fishing||!!g.panel;
    this.text('overview',g.world.overview?'近景':'全景');this.el('overview').hidden=fishing||!!g.panel;
    const toast=g.saveError?'存档未写入 · '+g.saveIssue:g.time<g.messageUntil?g.message:'';
    this.text('toast',toast);this.el('toast').hidden=!toast;
    const phase=g.rod.phase,barKey=[g.scene,g.tool,g.panel,phase,g.rod.lastCatch,g.rod.reason].join(':');
    if(this.lastBar!==barKey){
      this.lastBar=barKey;const bar=this.el('bar');bar.hidden=!!g.panel;bar.className=fishing?'fishing-bar':'toolbelt';
      if(fishing){
        const labels={idle:'准备抛竿',cast:'抛竿入海',wait:'等鱼咬钩',bite:'咬钩了！',haul:'正在收线',caught:g.rod.lastCatch>=0?CATCHES[g.rod.lastCatch].name+' ×1':'上钩了',missed:g.rod.reason};
        const landed=CATCHES[g.rod.lastCatch];
        const detail=phase==='caught'&&landed?landed.rarity+' · 已入背包 · '+(landed.isFish?'粮站 '+landed.price+' 现钱':'码头收购摊 '+landed.price+' 星元'):
          phase==='bite'?'现在点击水面提竿。':'浮漂沉下、铃声响起时提竿。';
        bar.innerHTML=`<div><b>${labels[phase]}</b><small>${detail}</small></div>`+
          button(['idle','caught','missed'].includes(phase)?'抛竿':'提竿','rod','primary',phase==='haul'||phase==='cast')+button('返回码头','dock');
      }else{
        const buttons=([['铲子','tool-shovel',0,'shovel'],['种袋','open-seeds',1,'seed'],['水壶','tool-water',2,'water'],['化肥','tool-feed',3,'feed'],['背包','open-bag',4,''],[g.inFuture?'回到农场':'时空怀表','travel',5,'']] as const)
          .filter((_,i)=>g.scene==='farm'||i>=4);
        bar.innerHTML=buttons.map(([label,act,id,tool])=>button(image(g,'tool',id)+'<span>'+label+'</span>',act,g.tool===tool?'selected':'')).join('');
        if(g.inHarborRoom)bar.insertAdjacentHTML('afterbegin',button('返回码头','leave-room'));
      }
    }
    const h=g.hover;let hint='';
    if(!g.panel&&g.scene==='farm'){
      if(g.tool==='seed')hint=(g.premium?'优质':'')+CROPS[g.seed].name+'种 × '+(g.premium?st.premiumSeeds:st.seeds)[g.seed]+' · 点空田或划过空田播种';
      else if(g.tool==='shovel')hint='铲子 · '+(f.openCount===36?'全部田地已开垦':f.nextPlotCost?'下一块 '+f.nextPlotCost+' 现钱':'还可免费开垦 '+(5-f.openCount)+' 块');
      else if(g.tool==='water')hint='水壶 · 点击水滴气泡浇水';
      else if(g.tool==='feed')hint='化肥 × '+st.fertilizer+' · 每茬作物限施一次';
      else if(!f.openCount)hint='点草地确认开垦 · 前 5 块免费';
      if(h.kind==='plot'){
        const p=st.plots[h.index];
        if(!p.opened)hint='点击开垦新田 · '+(f.nextPlotCost?f.nextPlotCost+' 现钱':'免费');
        else if(p.cropId>=0){const left=f.left(h.index,g.now);
          hint=CROPS[p.cropId].name+' · '+(left?left+' 秒后成熟':'已成熟，点击采收')+(p.fertilized?' · 已施肥':'');}
      }
    }
    if(!g.panel&&g.scene==='workshop'&&h.kind==='building'&&h.id==='tech')hint='全息售货员 · 选购农场科技';
    this.text('prompt',hint);this.el('prompt').hidden=!hint||!!toast;
    const market=['supply','grain','harbor'].includes(g.panel);
    const changed=!this.editing && (market ? this.marketChanged():this.lastRev!==g.revision && (g.panel!=='settings'||this.slots.open));
    if(g.panel && (this.panelDirty||this.lastPanel!==g.panel||changed)){
      const focused=this.el('dialog').contains(document.activeElement)?document.activeElement as HTMLElement:null;
      const focusKey=focused?.dataset.lock||focused?.dataset.action||focused?.dataset.range;
      const scrollNode=this.root.querySelector('[data-scroll]');if(scrollNode)this.scroll=scrollNode.scrollTop;
      if(this.slots.open)this.slots.refresh();
      this.el('dialog').innerHTML=this.slots.open?this.slots.markup():panelMarkup(g,this.state);
      const newList=this.root.querySelector('[data-scroll]');if(newList)newList.scrollTop=this.scroll;
      if(this.slots.nextFocus){
        this.el('dialog').querySelector<HTMLElement>('[data-action="'+this.slots.nextFocus+'"]')?.focus();
        this.slots.nextFocus='';
      }else if(focusKey && this.lastPanel===g.panel){
        this.el('dialog').querySelector<HTMLElement>('[data-lock="'+focusKey+'"],[data-action="'+focusKey+'"]:not(:disabled),[data-range="'+focusKey+'"]')?.focus({preventScroll:true});
      }
    }else if(!g.panel&&this.el('dialog').childElementCount)this.el('dialog').replaceChildren();
    this.panelDirty=false;this.lastRev=g.revision;this.lastPanel=g.panel;
    const shelfOpen=['supply','grain','harbor','tech','progress'].includes(g.panel);
    if(this.unlockRevision!==g.revision && g.readyForUnlockNotice && !this.editing && !this.unlockNotice.open &&
      !this.workshop.openQuote && (!g.panel || shelfOpen && this.state.item<0)){
      this.unlockRevision=g.revision;
      this.unlockNotice.show(g,f.drainUnlocks());
    }
    if(this.lastSecond!==g.now||g.panel==='cultivation'){
      this.lastSecond=g.now;const ready=this.root.querySelector<HTMLElement>('[data-ready]');
      if(ready)ready.textContent=Number(ready.dataset.ready)<=g.now?'培育完成':(Number(ready.dataset.ready)-g.now)+' 秒后完成';
    }
  }
}
