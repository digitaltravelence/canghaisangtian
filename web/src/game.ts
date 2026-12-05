import { Farm } from './model/farm.js';
import type { CareKind, FarmState } from './model/types.js';
import { CROPS } from './data/catalog.js';
import { SaveStore, type SlotSummary } from './storage/save.js';
import { Fleet } from './automation/fleet.js';
import { Assets } from './resources/assets.js';
import { Player, type Point } from './character/player.js';
import { World, bed, approachPlot, buildingDoor, type WorldHit, type Scene } from './render/world.js';
import type { HarborRoom } from './render/terrain.js';
import { Mixer } from './audio/mixer.js';
import { Rod } from './fishing/rod.js';
import { connectPointer } from './input/pointer.js';
import { Hud } from './ui/hud.js';

export type { Scene };
export type Tool = 'hand'|'harvest'|'shovel'|'water'|'feed'|'seed';
export type ManualTool = Exclude<Tool,'hand'|'harvest'>;
export type Panel = ''|'tools'|'seeds'|'bag'|'machines'|'catches'|'settings'|'help'|'supply'|'grain'|'harbor'|'tech'|'seed-depot'|'cultivation'|'progress'|'expand'|'remove'|'bed';
const trayPanels: Panel[] = ['tools','seeds','bag','machines'];
const nowSeconds = () => Math.floor(Date.now()/1000);
const fieldHit = (h:WorldHit): h is Extract<WorldHit,{index:number}> => h.kind === 'plot' || h.kind === 'care';

export class Game {
  farm: Farm;
  fleet: Fleet;
  readonly player = new Player();
  readonly world: World;
  readonly sound: Mixer;
  readonly rod: Rod;
  readonly ui: Hud;
  private currentScene: Scene = 'farm';
  get scene(): Scene { return this.currentScene; }
  set scene(next: Scene) {
    this.currentScene = next;
    this.sound.setMusicScene(next);
  }
  panel: Panel = '';
  tool: Tool = 'hand';
  seed = 0;
  premium = false;
  activePlot = -1;
  revision = 0;
  message = '';
  messageUntil = 0;
  saveError = false;
  saveIssue = '';
  time = 0;
  now = nowSeconds();
  hover: WorldHit = {kind:'none'};
  private pressed: WorldHit | null = null;
  private pressedStamp = '';
  private sowing = false;
  private previousPoint?: Point;
  private hoverPoint?: Point;
  private manual = -1;
  private walkingPlot = -1;
  private removeStamp = '';
  private previousFrame = 0;
  private flightSaveDue = 0;
  private returnPanel: Panel = '';
  private travelTime = 0;
  private switching = false;
  private roomTransition: {scene:HarborRoom|'harbor'; at:Point; elapsed:number} | null = null;
  private lastCursor = '';
  private viewportFocus = true;
  private nextPaint = 0;
  private paintedRevision = -1;
  private cursorRevision = -1;
  private cursorSecond = -1;
  get tray() { return trayPanels.includes(this.panel); }
  get inHarborRoom() { return this.scene==='workshop'||this.scene==='cottage'; }
  get inFuture() { return this.scene==='harbor'||this.inHarborRoom||this.scene==='fishing'; }
  get busy() { return this.player.locked || this.travelTime > 0 || !!this.roomTransition; }
  get readyForUnlockNotice(){
    return this.viewportFocus && !this.busy && !this.player.walking && !this.pressed && this.scene!=='fishing';
  }
  constructor(private canvas: HTMLCanvasElement, readonly assets: Assets, readonly store: SaveStore, initial?: FarmState) {
    this.farm = new Farm(initial);
    this.fleet = this.createFleet();
    this.world = new World(canvas, assets);
    this.sound = new Mixer(assets,this.farm.state.settings,()=>this.save());
    this.rod = new Rod(sound => this.sound.play(sound), id => {
      if (!this.farm.addCatch(id)) return false;
      this.save(); return true;
    });
    this.ui = new Hud(document.querySelector<HTMLElement>('#hud')!, this);
    document.addEventListener('pointerdown', e => { if(e.pointerType==='mouse')this.sound.unlock(); }, { capture:true });
    document.addEventListener('pointerup', e => { if(e.pointerType!=='mouse')this.sound.unlock(); }, { capture:true });
    document.addEventListener('keydown', e => { this.sound.unlock(); this.key(e); });
    connectPointer(canvas, {
      point:(x,y)=>this.world.pointer(x,y), press:p=>this.press(p), release:p=>this.release(p),
      hover:p=>this.setHover(p), drag:p=>this.drag(p), cancel:()=>this.cancelGesture(),
      drop:()=>this.back(),
      zoom:(factor,center)=>this.world.zoomAt(factor,center), pan:(dx,dy)=>this.world.pan(dx,dy)
    });
    window.addEventListener('blur',()=>{this.viewportFocus=false;});
    window.addEventListener('focus',()=>{this.viewportFocus=true;this.previousFrame=0;});
    window.addEventListener('pagehide',()=>this.save());
    document.addEventListener('visibilitychange',()=>{this.previousFrame=0;if(document.hidden)this.save();});
    requestAnimationFrame(t=>this.frame(t));
  }
  private createFleet() {
    const fleet = new Fleet(this.farm);
    fleet.onSound = sound => { if(this.scene === 'farm' && !this.panel)this.sound.play(sound); };
    fleet.onHarvestNotice = message => {if(this.scene==='farm'&&!this.panel)this.tell(message);};
    return fleet;
  }
  private enterFarm(state:FarmState) {
    this.farm=new Farm(state);
    this.fleet=this.createFleet();
    this.flightSaveDue=0;
    this.travelTime=0;this.switching=false;this.roomTransition=null;
    this.manual=-1;this.walkingPlot=-1;this.removeStamp='';
    this.scene='farm';this.panel='';this.returnPanel='';this.activePlot=-1;
    this.tool='hand';this.seed=0;this.premium=false;
    this.cancelGesture();
    this.player.reset({x:1040,y:493});
    this.rod.reset();
    this.world.resetView();
    this.setHover(undefined);
    this.now=nowSeconds();this.previousFrame=0;
    this.saveError=false;this.saveIssue='';
    this.sound.useSettings(state.settings);
    this.ui.resetForFarm();
    this.revision++;
  }
  replace(state:FarmState):boolean {
    if(!this.store.activeDamaged && !this.save())return false;
    try {this.store.replace(state);}
    catch(error){this.reportSaveError(error);return false;}
    this.enterFarm(state);
    this.tell('农场已载入存档位 '+this.store.activeSlot+'。');
    return true;
  }
  switchSlot(id:number,mode:'load'|'create'|'overwrite',expected?:SlotSummary):boolean {
    if(this.busy)return false;
    const previous=this.store.activeSlot, damaged=this.store.activeDamaged;
    if(!damaged && !this.save())return false;
    let next:FarmState;
    try {next=this.store.activate(id,mode,expected);}
    catch(error){
      const message=error instanceof Error?error.message:'无法打开这个存档位。';
      if(this.saveError)this.saveIssue=message;
      this.tell(message);return false;
    }
    this.enterFarm(next);
    if(damaged && previous!==id)this.tell('已保留受损的存档位 '+previous+'，已进入存档位 '+id+'。');
    else if(previous===id && mode==='overwrite')this.tell('存档位 '+id+' 已重新开局。');
    else this.tell('存档位 '+previous+' 的进度已保存，已进入存档位 '+id+'。');
    return true;
  }
  private reportSaveError(error:unknown) {
    this.saveError=true;
    this.saveIssue=error instanceof Error?error.message:'可以在设置中导出当前农场。';
    this.revision++;
  }
  save(touch=false):boolean {
    this.flightSaveDue=0;
    try {this.store.save(this.farm.state,touch);}
    catch(error){this.reportSaveError(error);return false;}
    this.saveError=false;this.saveIssue='';this.revision++;
    return true;
  }
  tell(text:string) { this.message=text;this.messageUntil=this.time+3.4;this.revision++; }
  stop() {
    if(this.player.locked)return;
    if(this.manual>=0)this.farm.releaseCare(this.manual,-1);
    this.manual=-1; this.walkingPlot=-1; this.player.stop();
  }
  show(panel:Panel, plot=-1) {
    if(this.busy)return;
    this.stop();this.cancelGesture();
    if((panel==='bag'||panel==='machines') && this.tool!=='harvest')this.tool='hand';
    if(panel==='settings')this.returnPanel=this.panel;
    this.panel=panel; this.activePlot=plot; this.revision++;
    this.ui?.opened(panel);
  }
  close() {
    if(this.busy)return;
    if(this.panel==='settings'){const back=this.returnPanel;this.returnPanel='';this.show(back);return;}
    this.show('');
  }
  back(){
    if(this.busy||this.ui.back())return;
    if(this.panel)this.close();else if(this.scene==='fishing')this.leaveFishing();else if(this.inHarborRoom)this.leaveRoom();else this.equip('hand');
  }
  equip(tool:Tool, seed=this.seed, premium=this.premium) {
    if(this.busy)return;
    this.show('');this.tool=tool;this.seed=seed;this.premium=premium;
    this.messageUntil=0;this.revision++;
    this.setHover(this.hoverPoint);
  }
  travel() {
    if(this.busy || this.scene==='fishing')return;
    this.equip('hand');this.travelTime=.9;this.switching=true;this.sound.play('travel');
  }
  leaveFishing() { this.scene='harbor';this.rod.reset();this.panel='';this.revision++; }
  leaveRoom() {
    if(this.busy || (this.scene!=='workshop'&&this.scene!=='cottage'))return;
    this.changeRoom('harbor',buildingDoor(this.scene));
  }
  private changeRoom(scene:HarborRoom|'harbor',at:Point) {
    this.equip('hand');
    this.roomTransition={scene,at,elapsed:0};
  }
  useRod() { if(this.scene==='fishing'&&!this.panel){this.rod.use();this.revision++;} }
  private get snapshot() {
    return { scene:this.scene, farm:this.farm, player:this.player, fleet:this.fleet, now:this.now,
      time:this.time, hover:this.hover, panelOpen:!!this.panel, fishing:this.rod, tool:this.tool };
  }
  private frame(timestamp:number) {
    const dt=this.previousFrame?Math.min(.2,Math.max(0,(timestamp-this.previousFrame)/1000)):0;
    this.previousFrame=timestamp;
    if(!document.hidden){
      this.now=nowSeconds();this.time+=dt;
      if(this.travelTime>0){
        this.travelTime=Math.max(0,this.travelTime-dt);
        if(this.switching && this.travelTime<=.5){
          this.switching=false;this.scene=this.inFuture?'farm':'harbor';
          this.player.reset(this.scene==='farm'?{x:1040,y:493}:{x:477,y:508});
          this.player.flip=this.scene==='farm';
          this.farm.state.hasTraveled=true;this.save();
          this.tell(this.scene==='harbor'?'百年以后，昔日的山谷成了大海。':'回到了云岫农场。');
        }
      }
      const room=this.roomTransition;
      if(room){
        room.elapsed+=dt;
        if(room.elapsed>=.24 && this.scene!==room.scene){
          this.scene=room.scene;this.player.reset(room.at);this.setHover(undefined);this.revision++;
          if(this.scene==='workshop')this.tell('点击右侧柜台的全息机器人选购农场科技。');
        }
        if(room.elapsed>=.48)this.roomTransition=null;
      }
      const watching=this.viewportFocus && this.scene==='farm' && !this.panel && !this.travelTime && this.player.entranceAge<0 && !this.ui.unlockNoticeOpen;
      const steps=Math.max(1,Math.ceil(dt*30));
      for(let i=0;i<steps;i++){
        const elapsed=dt/steps;
        const care=this.farm.advanceFieldCare(this.now,elapsed,watching);
        if(care.changed)this.dirty();
        if(care.message&&watching&&!this.busy)this.tell(care.message);
        if(!this.player.locked || this.viewportFocus)this.player.update(elapsed);
        if(this.fleet.tick(elapsed,this.now,this.manualTarget()))this.dirty();
      }
      this.sound.setFlight(this.scene==='farm' && this.travelTime===0 && this.fleet.drones.some(drone=>!drone.resting));
      if(this.scene==='fishing'&&this.viewportFocus&&!this.panel)this.rod.tick(dt);
      if(this.flightSaveDue>0 && this.time>=this.flightSaveDue)this.save();
      if(this.hoverPoint && (this.cursorRevision!==this.revision || this.cursorSecond!==this.now)){
        this.setHover(this.hoverPoint);
        this.cursorSecond=this.now; this.cursorRevision=this.revision;
      }
      if(this.time>=this.nextPaint || this.paintedRevision!==this.revision){
        this.world.draw(this.snapshot);
        this.paintedRevision=this.revision;
        this.nextPaint=this.time+(this.panel&&!this.tray?1/12:0);
      }
      this.ui.update();
      const overlay=document.getElementById('travel-light');
      if(overlay){
        overlay.classList.toggle('room-fade',!!room);
        const opacity=room?1-Math.abs(room.elapsed-.24)/.24:1-Math.abs(this.travelTime-.48)/.42;
        overlay.style.opacity=String(Math.max(0,opacity));
      }
    }
    requestAnimationFrame(t=>this.frame(t));
  }
  private dirty(){if(!this.flightSaveDue)this.flightSaveDue=this.time+.65;}
  private manualTarget(){
    if(this.scene!=='farm')return -1;
    if(this.pressed && fieldHit(this.pressed) && this.ripe(this.pressed.index))return this.pressed.index;
    if(this.walkingPlot>=0)return this.walkingPlot;
    if(this.manual>=0)return this.manual;
    return this.panel==='seeds'?this.activePlot:-1;
  }
  private hit(p:Point){return this.world.hit(p,this.snapshot);}
  private stamp(i:number) {
    const p=this.farm.state.plots[i];return [p.cropId,p.planted,p.premium].join('/');
  }
  private ripe(i:number) {const p=this.farm.state.plots[i];return p.cropId>=0 && !p.careExecuting && this.farm.left(i,this.now)===0;}
  private setHover(p?:Point) {
    this.hoverPoint=p;
    this.hover=p?this.hit(p):{kind:'none'};
    const hover=this.hover;
    const ripe=fieldHit(hover)&&this.ripe(hover.index);
    let cursor=hover.kind==='building'||hover.kind==='care'?'pointer':'default';
    if(ripe){
      const pinching=!!this.pressed && fieldHit(this.pressed) && this.pressed.index===hover.index;
      cursor=this.assets.harvestCursor(pinching);
    }else if(this.scene==='farm' && !this.panel && this.tool==='harvest'){
      cursor=this.assets.harvestCursor(false);
    }
    if(!ripe && this.scene==='farm' && !this.panel && ['seed','water','feed','shovel'].includes(this.tool)){
      cursor=this.assets.cursor(this.tool==='seed'?(this.premium?'premium':'seed'):'tool',
        this.tool==='seed'?this.seed:this.tool==='water'?2:this.tool==='feed'?3:0);
    }
    if(cursor!==this.lastCursor){this.canvas.style.cursor=cursor;this.lastCursor=cursor;}
  }
  private cancelGesture(){this.pressed=null;this.sowing=false;this.previousPoint=undefined;}
  private press(p:Point) {
    if(this.busy||this.panel&&!this.tray)return;
    const hit=this.hit(p);this.pressed=hit;this.previousPoint=p;this.sowing=false;
    if(fieldHit(hit) && this.ripe(hit.index))this.stop();
    this.pressedStamp=fieldHit(hit)?this.stamp(hit.index):'';
    if(!this.panel && this.scene==='farm' && this.tool==='seed' && hit.kind==='plot' && !this.ripe(hit.index)){
      const plot=this.farm.state.plots[hit.index];
      if(plot.opened && plot.cropId<0)this.sowing=true;
    }
    this.setHover(p);
  }
  private drag(p:Point) {
    if(this.sowing && this.previousPoint){
      const a=this.previousPoint,steps=Math.max(1,Math.ceil(Math.hypot(a.x-p.x,a.y-p.y)/10));
      for(let i=0;i<=steps;i++){const h=this.hit({x:a.x+(p.x-a.x)*i/steps,y:a.y+(p.y-a.y)*i/steps});
        if(h.kind==='plot')this.sow(h.index);}
    }
    this.previousPoint=p;this.setHover(p);
  }
  private release(p:Point) {
    if(this.sowing && !this.busy)this.drag(p);
    const old=this.pressed,h=this.hit(p),dragged=this.sowing,stamp=this.pressedStamp;this.cancelGesture();
    if(this.busy||!old||dragged||this.panel&&!this.tray)return;
    if(this.scene==='fishing'){this.useRod();return;}
    if(fieldHit(h)&&fieldHit(old)&&h.index===old.index&&stamp===this.stamp(h.index)){
      this.field(h.index,h.kind==='care');return;
    }
    if(h.kind==='building'&&old.kind==='building'&&h.id===old.id){this.building(h.id);return;}
    if(h.kind==='ground'&&old.kind==='ground'){this.show('');this.walkTo(p);}
  }
  private sow(i:number) {
    if(this.farm.sow(i,this.seed,this.now,this.premium)){
      this.stop();this.player.walkTo(approachPlot(i,this.player.x));this.sound.play('sow');this.save();
      this.player.notice(bed(i),(this.premium?'优质':'')+CROPS[this.seed].name+'已播种');
    }
  }
  private field(i:number,bubble:boolean) {
    const f=this.farm,p=f.state.plots[i];
    if(!p.opened){this.show('expand',i);return;}
    if(p.careExecuting){this.tell('这块田正在照料中。');return;}
    if(this.ripe(i)){
      this.equip('harvest');const stamp=this.stamp(i);this.walkingPlot=i;
      this.player.walkTo(approachPlot(i,this.player.x),()=>{
        this.walkingPlot=-1;
        if(stamp!==this.stamp(i)||!this.ripe(i))return;
        const crop=p.cropId,loss=f.harvestCareNote(i,this.now),first=!f.state.hasHarvested;
        const amount=f.harvest(i,this.now);this.player.pick(bed(i),'+'+amount+' '+CROPS[crop].name);
        this.sound.play(crop===0?'reap':'pick');
        if(amount>0)this.sound.play('harvest-reward',.32);
        this.save();
        this.tell(loss?'实收 '+amount+' 份 · '+loss:first?'第一茬入袋了！到粮站卖粮换现钱，补好种子后就能攒钱扩地。':'实收 '+amount+' 份'+CROPS[crop].name+'。');
      });return;
    }
    if(this.tray){this.show(p.cropId<0?'seeds':'tools',i);return;}
    if(!bubble && this.tool==='feed' && p.fertilized){this.tell('这茬作物已施肥。');return;}
    if(p.careAlert!=='none'&&(bubble || this.tool!=='shovel' && (p.careAlert!=='water'||['hand','harvest','water'].includes(this.tool)))){
      this.care(i,p.careAlert);return;
    }
    if(this.tool==='shovel'){
      if(p.cropId>=0){this.removeStamp=this.stamp(i);this.show('remove',i);}
      else this.tell('这格已开垦，可以播种。');return;
    }
    if(this.tool==='seed'){
      if(p.cropId>=0)this.tell('这格已经种了'+CROPS[p.cropId].name+'。');
      else if((this.premium?f.state.premiumSeeds:f.state.seeds)[this.seed]===0)this.tell('种子用完了，可去种子铺补货。');
      else this.sow(i);return;
    }
    if(this.tool==='feed'){
      if(!f.canFeed(i,this.now)){this.tell(p.fertilized?'这茬作物已施肥。':f.state.fertilizer<1?'化肥用完了，可以到种子铺补货。':'请点一株正在生长的作物施肥。');return;}
      this.stop();const stamp=this.stamp(i);this.walkingPlot=i;this.player.walkTo(approachPlot(i,this.player.x),()=>{
        this.walkingPlot=-1;
        if(this.stamp(i)!==stamp||!f.feed(i,this.now))return;
        this.player.pick(bed(i),'已施肥 · 提前 20 秒');this.sound.play('fertilize');this.save();this.tell('已施肥，提前 20 秒成熟。');
      });return;
    }
    if(this.tool==='water'){this.tell('水滴气泡出现时才能浇水。');return;}
    this.show(p.cropId<0?'seeds':'tools',i);
    this.player.walkTo(approachPlot(i,this.player.x));
  }
  till(){
    const i=this.activePlot;
    if(this.panel!=='expand'||i<0)return;
    if(!this.farm.till(i)){this.tell('现钱不足，暂时无法开垦。');return;}
    this.close();this.player.walkTo(approachPlot(i,this.player.x));
    this.player.notice(bed(i),'已开垦');this.sound.play('till');this.save();this.tell('田地已开垦，可以播种。');
  }
  remove(){
    const i=this.activePlot;
    if(i>=0 && this.stamp(i)===this.removeStamp && this.farm.uproot(i)){this.sound.play('uproot');this.save();this.tell('作物已铲除。');}
    this.equip('shovel');
  }
  private care(i:number,kind:Exclude<CareKind,'none'>) {
    this.show('');
    if(!this.farm.tryReserveCare(i,kind,-1,this.now)){this.tell('这块田已有照料安排。');return;}
    this.manual=i;
    this.player.walkTo(approachPlot(i,this.player.x,true),()=>{
      if(!this.farm.startCareWork(i,kind,-1,this.now)){this.stop();return;}
      this.sound.play(kind);
      this.player.work(kind,bed(i),kind==='water'?2.30:kind==='pest'?2.10:2.40,()=>{
        if(this.farm.finishCare(i,kind,-1,this.now)){
          const result=kind==='water'?'已浇水，提前 5 秒成熟。':kind==='pest'?'害虫已清除。':'鸟群已驱散。';
          this.player.notice(bed(i),result);this.save();this.tell(result);
        }
        this.farm.releaseCare(i,-1);this.manual=-1;
      });
    });
  }
  private walkTo(point:Point,onArrival?:()=>void){
    const route=this.scene==='harbor'?this.world.harborRoute(this.player,point):[];
    if(route)this.player.walkTo(point,onArrival,route);
  }
  private building(id:Extract<WorldHit,{kind:'building'}>['id']){
    this.show('');
    if(id==='fishing-boat'){this.scene='fishing';this.rod.reset();this.tool='hand';return;}
    this.tool='hand';this.walkTo(buildingDoor(id),()=>{
      if(id==='home'){this.player.enterHouse(()=>{this.scene='house';this.revision++;});}
      else if(id==='leaveHouse'){this.scene='farm';this.player.reset({x:303,y:236});this.player.flip=false;}
      else if(id==='workshop'||id==='cottage')this.changeRoom(id,id==='workshop'?{x:722,y:590}:{x:627,y:638});
      else this.show(id);
      this.revision++;
    });
  }
  private key(e:KeyboardEvent) {
    if(this.ui.unlockNoticeOpen)return;
    if(e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.busy)return;
    if(e.key==='Escape'){e.preventDefault();this.back();return;}
    if(this.ui.tradeKey(e.key)){e.preventDefault();return;}
    if(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)return;
    if(e.target instanceof HTMLButtonElement && (e.key==='Enter'||e.code==='Space'))return;
    if(this.panel&&!this.tray)return;
    if(this.scene==='fishing'){if(e.key==='Enter'||e.code==='Space'){e.preventDefault();this.useRod();}return;}
    const key=e.key.toLowerCase();
    if(key==='f1'){e.preventDefault();this.show('help');}
    else if(key==='b'||key==='4')this.show('bag',this.activePlot);
    else if(key==='t'||e.code==='Space'){e.preventDefault();this.travel();}
    else if(this.scene==='farm'){
      if(key==='1')this.show('tools',this.activePlot);if(key==='2')this.show('seeds',this.activePlot);
      if(key==='3')this.ui.selectTool('feed');if(key==='w')this.ui.selectTool('water');
    }
  }
}
