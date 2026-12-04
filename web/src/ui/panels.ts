import type { Game,Panel } from '../game.js';
import { CROPS, CROP_ORDER, MACHINES, MACHINE, CATCHES, FIELD_MACHINES, FERTILIZER_PRICE } from '../data/catalog.js';
import type { Farm } from '../model/farm.js';
import type { Assets } from '../resources/assets.js';
import type { FarmState } from '../model/types.js';
export interface PanelState {
  item:number; quantity:number; premium:boolean; catchTab:boolean; crop:number; station:number;
  pendingImport?:FarmState;
}
type Category=Parameters<Assets['icon']>[0];
export const image=(g:Game,kind:Category,id:number)=>`<img draggable="false" alt="" src="${g.assets.icon(kind,id)}">`;
export function button(label:string,act:string,cls='',disabled=false){
  return `<button type="button" data-action="${act}" class="${cls}" ${disabled?'disabled':''}>${label}</button>`;
}
const tab=(text:string,action:string,active:boolean)=>button(text,action,active?'selected':'');
function card(g:Game,kind:Category,id:number,title:string,sub:string,action:string,disabled=false,state:''|'muted'|'selected'=''){
  return button(image(g,kind,id)+`<span><b>${title}</b><small>${sub}</small></span>`,action,state?'card '+state:'card',disabled);
}
function lockedOffer(g:Game,kind:Category,id:number,name:string,action:string,hint:string){
  return `<div class="locked-offer" tabindex="0" role="group" aria-disabled="true"
    aria-label="${name}，未解锁" aria-describedby="require-${action}" data-lock="${action}">
    ${card(g,kind,id,name,'未解锁 · 查看条件',action,true)}
    <div class="lock-tip" role="tooltip" id="require-${action}"><b>${name} · 未解锁</b><small>${hint}</small></div>
  </div>`;
}
const amount=(value:number,max:number)=>`<div class="amount">${button('−','less','round',max<1)}<input aria-label="数量" data-range="qty" type="range" min="1" max="${Math.max(1,max)}" value="${Math.min(value,Math.max(1,max))}" ${max<1?'disabled':''}>${button('+','more','round',max<1)}<output id="qty-value">${max<1?0:value}</output></div>`;
export const TOOL_TOGGLE_HINT='再次点击同一道具即可取消使用，光标会恢复默认。';
const helpLines=[
  '点击荒地，核对费用后确认开垦，前五块免费。打开种袋，点选小麦后可划过空田连续播种。',
  TOOL_TOGGLE_HINT+'选好种子后，也可以再点底部种袋放下。',
  '点水滴、害虫或飞鸟气泡，角色会走到田边照料。拿着任何工具都能点击成熟作物采收。',
  '粮站收购作物和鲜鱼，所得现钱可开田。累计采收、开垦和粮站销售收入会逐步解锁新种子。',
  '点左上角成长目标查看进度。达到各机型的农场条件后，才可在未来工坊用星元购买。',
  '未来码头左侧是收购摊。进入中间的海螺工坊，点击右侧柜台的全息机器人购买设备。右侧的珊瑚小屋可以进入，右下角的潜艇可出海钓鱼。鲜鱼交粮站，科技藏品可收藏或卖给码头。',
  '滚轮或双指缩放，双指拖动画面，鼠标按住 Shift 拖动平移。也可用鼠标右键放下手中的道具。',
  '1 农具，2 种袋，3 化肥，W 水壶，B 背包，T / 空格穿越，Esc 收起。'
];
const marketInfo=(g:Game,id:number)=>{
  const buy=g.panel==='supply', sea=g.panel==='harbor';
  if(id===5)return {name:'化肥',price:FERTILIZER_PRICE,kind:'tool' as const,icon:3};
  if(id>=6){const c=CATCHES[id-6];return {name:c.name,price:c.price,kind:'catch' as const,icon:id-6};}
  const c=CROPS[id];
  return {name:c.name+(buy?'种':''),
    price:buy?c.seedCost:sea?c.starPrice:c.cashPrice,kind:buy?'seed' as const:'crop' as const,icon:id};
};
export { marketInfo };
export function quantityLimit(g:Game,s:PanelState){
  if(['grain','supply','harbor'].includes(g.panel)&&s.item>=0)
    return g.farm.tradeLimit(g.panel==='supply',g.panel==='harbor',s.item);
  if(g.panel==='cultivation')return Math.min(10,g.farm.state.seeds[s.crop]);
  return (s.premium?g.farm.state.premiumSeeds:g.farm.state.seeds)[s.crop];
}
function market(g:Game,s:PanelState){
  const buy=g.panel==='supply',sea=g.panel==='harbor',currency=sea?'星元':'现钱';
  if(s.item!==-1){
    const m=marketInfo(g,s.item),limit=quantityLimit(g,s);
    if(limit>0)s.quantity=Math.min(s.quantity,limit);
    return `<div class="item-hero">${image(g,m.kind,m.icon)}<div><h3>${m.name}</h3><p>每份 ${m.price} ${currency} · ${buy?'可购':'可售'} ${limit} 份</p></div></div>${amount(s.quantity,limit)}
      <div class="actions">${button('返回货架','detail-back')}${button(`确认${buy?'购买':'出售'} · <span id="trade-total">${m.price*(limit?s.quantity:0)}</span> ${currency}`,'confirm-trade','primary',!limit)}</div>`;
  }
  const ids=buy?[...CROP_ORDER,5]:s.catchTab?(sea?[9,10,11]:[6,7,8]):CROP_ORDER;
  const tabs=buy?'':`<nav class="tabs">${tab('农作物','market-crops',!s.catchTab)}${tab(sea?'海中藏品':'鲜鱼','market-catches',s.catchTab)}</nav>`;
  return tabs+'<div class="catalog scroll" data-scroll>'+ids.map(id=>{
    const m=marketInfo(g,id),locked=buy&&id<5&&!g.farm.cropUnlocked(id);
    const held=id===5?g.farm.state.fertilizer:id>=6?g.farm.state.catchStock[id-6]:(buy?g.farm.state.seeds:g.farm.state.stock)[id];
    if(locked)return lockedOffer(g,m.kind,m.icon,m.name,'item-'+id,g.farm.cropUnlockHint(id));
    return card(g,m.kind,m.icon,m.name,`${m.price} ${currency} / 份 · 持有 ${held}`,'item-'+id);
  }).join('')+'</div>'+(buy&&g.farm.needsSeed()?button('领取一袋应急麦种','relief','primary'):'');
}
function drawer(g:Game,s:PanelState){
  const f=g.farm,st=f.state,p=g.activePlot>=0?st.plots[g.activePlot]:null;
  const tabs=([['tools','农具'],['seeds','种子'],['bag','农作物'],['machines','设备'],['catches','钓获']] as const)
    .filter(([key])=>g.scene==='farm'||key!=='tools').map(([key,text])=>tab(text,'open-'+key,g.panel===key)).join('');
  let content='';
  if(g.panel==='tools'){
    content=([['铲子','shovel',0],['水壶','water',2],['化肥','feed',3]] as const).map(([name,action,id])=>{
      const selected=g.tool===action;
      const unavailable=action==='water' ? !!p&&!f.canWater(g.activePlot,g.now) : action==='feed'&&!p?.fertilized&&(!!p?!f.canFeed(g.activePlot,g.now):st.fertilizer<1);
      const detail=action==='feed'?(p?.fertilized?'这茬已施肥':'库存 '+st.fertilizer+' 袋'):'选择农具';
      const state=selected?'selected':action==='feed'&&p?.fertilized?'muted':'';
      return card(g,'tool',id,name,selected?'再次点击放下':detail,'tool-'+action,!selected&&unavailable,state);
    }).join('');
  }else if(g.panel==='seeds'){
    content=button(s.premium?'优种 › 普通种':'普通种 › 优种','grade','grade')+CROP_ORDER.map(i=>{
      const count=(s.premium?st.premiumSeeds:st.seeds)[i];
      const selected=g.tool==='seed'&&g.seed===i&&g.premium===s.premium;
      return card(g,s.premium?'premium':'seed',i,CROPS[i].name,'× '+count,'seed-'+i,g.scene!=='farm'||!selected&&!count,selected?'selected':'');
    }).join('');
  }else if(g.panel==='bag')content=CROP_ORDER.map(i=>card(g,'crop',i,CROPS[i].name,'库存 '+st.stock[i],'inspect-crop-'+i)).join('');
  else if(g.panel==='machines'){
    content=button('自动化进度','open-progress')+(f.machineCount(6)?button('种子仓','open-seed-depot'):'')+(f.machineCount(1)?button('种子培育仪','open-cultivation'):'');
    content+=MACHINES.map((m,i)=>card(g,'machine',i,m.name,'持有 '+f.machineCount(i),'inspect-machine-'+i)).join('');
  }
  return `<div class="drawer-head"><nav class="tabs">${tabs}</nav>${button('收起','close')}</div>
    <div class="drawer-body">${p?.opened?`<b>${p.cropId<0?'空田':CROPS[p.cropId].name}</b>`:''}${content}</div>`;
}
function machinePanel(g:Game){
  const f=g.farm;
  return '<div class="catalog scroll" data-scroll>'+[2,4,3,0,5,6,1].map(i=>{
    const m=MACHINES[i],hint=f.machineUnlockHint(i);
    if(!f.machineUnlocked(i))return lockedOffer(g,'machine',i,m.name,'buy-machine-'+i,hint);
    const count=f.machineCount(i),status=count>=m.limit?'已达购买上限':hint||f.machinePrice(i)+' 星元';
    return card(g,'machine',i,m.name,`${count}/${m.limit} · ${status}`,'buy-machine-'+i,!f.canEquip(i));
  }).join('')+'</div>'+management(g);
}
function management(g:Game){
  return '<div class="actions">'+button('管理种子仓','open-seed-depot','',!g.farm.machineCount(6))+
    button('管理培育仪','open-cultivation','',!g.farm.machineCount(1))+'</div>';
}
function catchCollection(g:Game){
  const s=g.farm.state;
  return '<p>已发现 '+s.catchDiscovered.filter(Boolean).length+' / '+CATCHES.length+' 种</p>'+
    [true,false].map(fish=>'<h3>'+(fish?'鲜鱼 · 山村粮站收购':'科技藏品 · 未来码头收购')+'</h3><div class="catch-grid">'+
      CATCHES.map((c,i)=>{
        if(c.isFish!==fish)return '';
        const known=s.catchDiscovered[i];
        const icon=known?image(g,'catch',i):'<span class="unknown" aria-hidden="true">？</span>';
        return '<article class="card">'+icon+'<div><b>'+(known?c.name:'尚未发现')+'</b><small>'+c.rarity+
          (known&&c.caption?' · '+c.caption:'')+'</small><small>持有 '+s.catchStock[i]+' · '+c.price+(fish?' 现钱':' 星元')+'</small></div></article>';
      }).join('')+'</div>').join('')+'<div class="actions">'+button('返回背包','close')+'</div>';
}
function seedChoices(g:Game,s:PanelState){
  return '<div class="seed-choices">'+CROP_ORDER.map(i=>button(image(g,s.premium?'premium':'seed',i)+CROPS[i].name+' ×'+
    (s.premium?g.farm.state.premiumSeeds:g.farm.state.seeds)[i],'crop-'+i,i===s.crop?'selected':'')).join('')+'</div>';
}
function depot(g:Game,s:PanelState) {
  const f=g.farm,st=f.state;
  if(!f.machineCount(6))return '<p>购买首架播种无人机后即可使用种子仓。</p>';
  const lots=st.seedWarehouse,lim=quantityLimit(g,s);s.quantity=Math.max(1,Math.min(s.quantity,lim));
  const queue=lots.length?lots.map(l=>(l.premium?'优质':'')+CROPS[l.cropId].name+' ×'+l.quantity).join('　→　'):'仓内暂无待播种子';
  return `<p>仓内 ${f.warehouseSeedCount} 袋 · 在途 ${f.seederCargoCount} 袋 · ${f.openCount} 块田</p>
    <div class="tabs">${tab('普通种','normal',!s.premium)}${tab('优质种','premium',s.premium)}</div>${seedChoices(g,s)}
    ${amount(s.quantity,lim)}<div class="actions">${button(st.autoSowEnabled?'暂停自动播种':'恢复自动播种','sow-toggle')}${button('按此数量投仓','deposit','primary',lim<1)}</div>
    <h3>待播顺序</h3><p class="queue">${queue}</p>`;
}
function incubator(g:Game,s:PanelState) {
  const batches=g.farm.state.cultivationBatches;
  if(!batches.length)return '<p>在未来科技工坊购入种子培育仪后即可投料。</p>';
  const batch=batches[s.station]||batches[0];
  const tabs='<div class="tabs">'+batches.map((b,i)=>tab((i+1)+' 号 · '+(b.quantity?(b.readyAt<=g.now?'可领取':'培育中'):'空闲'),'station-'+i,i===s.station)).join('')+'</div>';
  if(batch.quantity)return tabs+`<p>${CROPS[batch.cropId].name} × ${batch.quantity} · <span data-ready="${batch.readyAt}"></span></p>${button('领取优质种子','collect','primary')}`;
  const lim=quantityLimit(g,s);s.quantity=Math.max(1,Math.min(s.quantity,lim));
  return tabs+'<p>每批投入 1–10 袋同种普通种子，完成后领取等量优种。</p>'+seedChoices(g,s)+amount(s.quantity,lim)+button('开始培育','incubate','primary',lim<1);
}
export function growthGoal(f:Farm):{title:string;detail:string}{
  if(f.openCount<5)return {title:'免费开田 '+f.openCount+'/5',detail:'点一块草地，确认开垦后就能播下小麦。'};
  const nextSeed=CROP_ORDER.find(id=>!f.cropUnlocked(id));
  if(nextSeed===CROP_ORDER[1])return {title:CROPS[nextSeed].name+' · '+f.cropUnlockHint(nextSeed),
    detail:'每收完一块田计一次。'+f.cropUnlockHint(nextSeed)+' 后可到青芽种子铺购买。'};
  if(!f.machineUnlocked(MACHINE.harvest))return {title:'扩地解锁采收无人机',detail:f.machineUnlockHint(MACHINE.harvest)};
  if(!f.machineCount(MACHINE.harvest)){
    const price=f.machinePrice(MACHINE.harvest);
    return {title:'采收无人机 '+Math.min(f.state.starCredits,price)+'/'+price+' 星元',
      detail:'采收无人机已解锁。到未来码头卖粮筹集星元，再去科技工坊购买。'};
  }
  if(nextSeed!==undefined)return {title:'下一种子 · '+CROPS[nextSeed].name,detail:f.cropUnlockHint(nextSeed)};
  const nextMachine=FIELD_MACHINES.find(id=>!f.machineUnlocked(id));
  if(nextMachine!==undefined)return {title:'解锁'+MACHINES[nextMachine].name,detail:f.machineUnlockHint(nextMachine)};
  return {title:f.automationComplete?'全田自动化已达成':'开垦 '+f.openCount+'/36 · 自动作业 '+f.completedAutomationKinds+'/6',
    detail:'开满全部 36 块农田，让六类无人机各实际完成一次作业。'};
}
function growthPanel(g:Game){
  const f=g.farm,goal=growthGoal(f);
  const crops=CROP_ORDER.map(id=>`<li><b>${CROPS[id].name}种子</b><span>${f.cropUnlocked(id)?'已解锁':f.cropUnlockHint(id)}</span></li>`).join('');
  const equipment=FIELD_MACHINES.map(id=>{
    const status=f.hasMachineWorked(id)?'已完成田间作业':f.machineCount(id)?'等待首单':
      f.machineUnlocked(id)?'已解锁 · 可去工坊选购':f.machineUnlockHint(id);
    return `<li><b>${MACHINES[id].name}</b><span>${status}</span></li>`;
  }).join('');
  return `<h3>${goal.title}</h3><p>${goal.detail}</p>
    <dl class="growth-stats"><div><dt>已开垦</dt><dd>${f.openCount} / 36 块</dd></div>
    <div><dt>累计采收</dt><dd>${f.state.harvestCount} 次</dd></div>
    <div><dt>已解锁种类</dt><dd>${f.unlockedCropCount} / ${CROPS.length} 种</dd></div>
    <div><dt>粮站累计收入</dt><dd>${f.state.lifetimeCashIncome} 现钱</dd></div></dl>
    <h3>种子解锁</h3><ul class="growth-list">${crops}</ul>
    <h3>无人机 · 已完成 ${f.completedAutomationKinds} / 6 类作业</h3><ul class="growth-list">${equipment}</ul>
    <p>种仓 ${f.warehouseSeedCount} 袋 · 在途 ${f.seederCargoCount} 袋 · 化肥 ${f.state.fertilizer} 袋</p>`+
    button(f.state.autoSowEnabled?'暂停自动播种':'恢复自动播种','sow-toggle','',!f.machineCount(6))+management(g);
}
const titles:Record<string,string>={supply:'青芽种子铺',grain:'山村粮站',harbor:'码头收购摊',tech:'科技工坊','seed-depot':'田边种子仓',cultivation:'种子培育仪',catches:'钓获收藏',settings:'声音与存档',help:'田间小记',expand:'开垦新田',remove:'铲除作物',progress:'农场成长',bed:'床边休息'};
export function panelMarkup(g:Game,s:PanelState) {
  if(!g.panel)return '';
  if(g.tray)return '<section class="drawer" aria-label="农场行囊">'+drawer(g,s)+'</section>';
  let body='';
  const f=g.farm;
  switch(g.panel){
    case 'supply':case 'grain':case 'harbor':body=market(g,s);break;
    case 'tech':body=machinePanel(g);break;
    case 'cultivation':body=incubator(g,s);break;
    case 'catches':body=catchCollection(g);break;
    case 'seed-depot':body=depot(g,s);break;
    case 'progress':body=growthPanel(g);break;
    case 'help':body='<div class="scroll"><p>翻地时，我捡到一只旧怀表。拧动表冠，山谷里竟有了潮声。</p><ul>'+helpLines.map(l=>'<li>'+l+'</li>').join('')+'</ul></div>';break;
    case 'expand':{
      const cost=f.nextPlotCost;
      body=`<p>开垦第 ${f.openCount+1} 块田${cost?'需要 '+cost+' 现钱':'免费（0 现钱）'}。现有 ${f.state.cash} 现钱。</p>
        <div class="actions">${button('取消','close')}${button('确认开垦','till','primary',cost>f.state.cash)}</div>`;
      break;
    }
    case 'remove':body='<p>铲除后这格可以重新播种，当前作物会被移除。</p>'+button('保留作物','close')+button('确认铲除','remove','primary');break;
    case 'bed':body='<p>睡到次日清晨。田间作物按实际时间生长。</p>'+button('休息到明天','sleep','primary');break;
    case 'settings':{
      const p=g.sound.preferences;
      const labels={master:'总音量',music:'背景音乐',effects:'动作音效'};
      body=(['master','music','effects'] as const).map(ch=>{
        const on=p[`${ch}On`];
        return `<div class="volume"><label for="volume-${ch}">${labels[ch]}</label>
          <input id="volume-${ch}" type="range" data-range="${ch}" min="0" max="100" value="${p[ch]}">
          <output id="v-${ch}" for="volume-${ch}">${p[ch]}%</output>
          <button type="button" data-action="mute-${ch}" aria-label="${labels[ch]}开关" aria-pressed="${on}">${on?'开启':'静音'}</button></div>`;
      }).join('')+
        `<div class="settings-slots"><b>当前农场 · 存档位 ${g.store.activeSlot}</b>${button('存档管理','manage-slots','primary')}</div>
        <div class="actions">${button('导出农场存档','export')}${button('导入存档','import')}<input type="file" id="save-file" accept=".json,.xml,.bak" hidden></div>`;
      if(s.pendingImport){
        const next=s.pendingImport;
        body+=`<div class="slot-confirm import-confirm"><h3>导入到存档位 ${g.store.activeSlot}？</h3>
          <p>文件内有 ${next.plots.filter(plot=>plot.opened).length} 块田、${next.cash} 现钱、${next.starCredits} 星元。确认后将替换此存档位的农场。</p>
          <div class="actions">${button('取消导入','cancel-import')}${button('确认载入','apply-import','danger')}</div></div>`;
      }
      break;
    }
  }
  return dialogPanel(titles[g.panel],body,g.panel==='progress');
}

export function dialogPanel(title:string,body:string,rememberScroll=false):string {
  return `<div class="scrim"><section class="panel" role="dialog" aria-modal="true" aria-label="${title}">
    <header><h2>${title}</h2>${button('×','close','close')}</header><div class="panel-body" ${rememberScroll?'data-scroll':''}>${body}</div></section></div>`;
}
