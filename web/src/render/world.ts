import type { Farm } from '../model/farm.js';
import type { Player, Point } from '../character/player.js';
import type { Fleet } from '../automation/fleet.js';
import { FleetPainter } from '../automation/painter.js';
import { Assets,context,surface } from '../resources/assets.js';
import { W,H,bed,walkable,boatHull,harborMarket,harborWorkshop,harborCottage,workshopSeller,rect,groundAt,shopOutlines,type Scene,type WorldHit,type Building } from './terrain.js';
import {harborRoute} from './harbor-layout.js';
import {FieldLayer,grassGrid,cellOutline} from './field.js';
import {Ambient} from './ambient.js';
import {drawHearth} from './hearth.js';
import {Foliage} from './foliage.js';
import {FarmWeather,WindowClouds} from './farm-weather.js';
import {Motion} from './motion.js';
import {HarborFish} from './harbor-fish.js';
import {HarborCargo} from './harbor-cargo.js';
import {FarmDoor} from './door.js';
import {FieldNotice} from './field-notice.js';
import {drawMarker,drawPlayer,playerCovers} from './actor.js';
import {careAt,drawCare} from './care.js';
import {fishingScene,type FishingView} from './fishing.js';
import {clamp,sign,fit,ellipse,plate,label} from './drawing.js';
export {bed,approachPlot,buildingDoor,groundAt} from './terrain.js';
export type {Scene,Building,WorldHit} from './terrain.js';

export interface WorldFrame {
  scene:Scene; farm:Farm; player:Player; fleet:Fleet;
  now:number; time:number; hover?:WorldHit; panelOpen?:boolean; fishing?:FishingView; tool?:string;
}
const signs:Record<Scene,readonly [string,number,number,Building][]> = {
  farm:[['山景农舍',145,226,'home'],['青芽种子铺',541,109,'supply'],['山村粮站',866,99,'grain']],
  house:[['返回农场',897,77,'leaveHouse']],
  harbor:[['码头收购摊',231,116,'harbor'],['科技工坊',628,91,'workshop'],['潜艇钓鱼',1108,334,'fishing-boat']],
  cottage:[],workshop:[],fishing:[]
};
export class World {
  private readonly harborCargo:HarborCargo;
  private readonly g:CanvasRenderingContext2D;
  private readonly hitContext=context(surface(1,1));
  private readonly field:FieldLayer;
  private readonly ambient:Ambient;
  private readonly foliage:Foliage;
  private readonly weather:FarmWeather;
  private readonly windowClouds:WindowClouds;
  private readonly harborFish:HarborFish;
  private readonly reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  private motionEnabled=false;
  private readonly machines:FleetPainter;
  private readonly door:FarmDoor;
  private readonly notice=new FieldNotice();
  private readonly maps=new Map<Scene,HTMLCanvasElement>();
  private readonly backdrops=new Map<Scene,HTMLCanvasElement>();
  private motion?:Motion;
  private current:Scene|null=null;
  private zoom=1;
  private nearCenter:Point={x:900,y:H/2};
  private center:Point={x:W/2,y:H/2};
  private width=1;
  private height=1;
  private dpr=1;
  private fitScale=1;
  private origin:Point={x:0,y:0};
  private readonly observer:ResizeObserver|undefined;

  constructor(private readonly canvas:HTMLCanvasElement,private readonly assets:Assets){
    this.g=context(canvas);this.field=new FieldLayer(assets);this.ambient=new Ambient(assets);this.machines=new FleetPainter(assets);
    this.foliage=new Foliage(assets);
    this.harborFish=new HarborFish(assets);
    const roomArt={farm:'farm',house:'house',harbor:'port',cottage:'coral-cottage',workshop:'tech-workshop'} as const;
    for(const scene of Object.keys(roomArt) as (keyof typeof roomArt)[]){
      const map=surface(W,H);const g=context(map);
      g.imageSmoothingQuality='high';
      g.drawImage(assets.image(roomArt[scene]),0,0,W,H);
      if(scene==='farm'){
        g.drawImage(assets.image('farm-plant-underlay'),0,0);
        grassGrid(g,assets.image('turf'));g.drawImage(assets.image('clear-sky'),0,0);
        g.drawImage(assets.image('farm-open-sky'),0,0);
      }
      if(scene==='house')g.drawImage(assets.image('window-valley'),181,188);
      this.maps.set(scene,map);
    }
    this.harborCargo=new HarborCargo(assets,this.maps.get('harbor')!);
    this.weather=new FarmWeather(assets,this.maps.get('farm')!);
    this.windowClouds=new WindowClouds(assets);
    this.door=new FarmDoor(this.maps.get('farm')!,this.maps.get('house')!);
    for(const scene of [...this.maps.keys(),'fishing' as const]){
      const soft=surface(32,18);
      context(soft).drawImage(this.maps.get(scene)??assets.image('fishing-bay'),0,0,soft.width,soft.height);
      this.backdrops.set(scene,soft);
    }
    this.observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(()=>this.resize());
    this.observer?.observe(canvas);this.resize();
  }
  private resize():void{
    const wasPortrait=this.portrait,wasOverview=this.overview;
    const bounds=this.canvas.getBoundingClientRect();
    this.width=Math.max(1,bounds.width);this.height=Math.max(1,bounds.height);
    // Preserve retina detail while bounding the allocation on 4K and high-DPR handsets.
    this.dpr=Math.min(window.devicePixelRatio||1,3,Math.sqrt(8_294_400/(this.width*this.height)));
    const w=Math.max(1,Math.round(this.width*this.dpr)),h=Math.max(1,Math.round(this.height*this.dpr));
    if(w!==this.canvas.width||h!==this.canvas.height){this.canvas.width=w;this.canvas.height=h;}
    this.fitScale=this.portrait ? this.height/H : Math.min(this.width/W,this.height/H);
    if(!wasPortrait&&this.portrait)this.center={...this.nearCenter};
    this.zoom=wasOverview&&this.portrait?this.minZoom:clamp(this.zoom,this.minZoom,3);
    this.view();
  }
  private get portrait():boolean{return this.width<=this.height;}
  private get minZoom():number{return this.portrait ? Math.min(1,this.width/W/this.fitScale) : 1;}
  get overview():boolean{return this.portrait && this.zoom<=this.minZoom+.001;}
  toggleOverview():void{
    if(!this.portrait)return;
    if(this.overview){this.zoom=1;this.center={...this.nearCenter};}
    else {this.nearCenter={...this.center};this.zoom=this.minZoom;}
    this.view();
  }
  private view():void{
    const scale=this.fitScale*this.zoom;
    const halfW=Math.min(W/2,this.width/(2*scale)),halfH=Math.min(H/2,this.height/(2*scale));
    this.center.x=clamp(this.center.x,halfW,W-halfW);this.center.y=clamp(this.center.y,halfH,H-halfH);
    this.origin={x:this.width/2-this.center.x*scale,y:this.height/2-this.center.y*scale};
  }
  pointer(clientX:number,clientY:number):Point{
    const r=this.canvas.getBoundingClientRect(),s=this.fitScale*this.zoom;
    return {x:(clientX-r.left-this.origin.x)/s,y:(clientY-r.top-this.origin.y)/s};
  }
  zoomAt(factor:number,world:Point):void{
    const next=clamp(this.zoom*factor,this.minZoom,3);
    if(this.portrait&&this.zoom>=1)this.nearCenter={...this.center};
    this.center={x:world.x+(this.center.x-world.x)*this.zoom/next,y:world.y+(this.center.y-world.y)*this.zoom/next};
    this.zoom=next;this.view();
  }
  pan(dx:number,dy:number):void {
    this.center.x-=dx/(this.fitScale*this.zoom);this.center.y-=dy/(this.fitScale*this.zoom);this.view();
  }
  resetView():void{this.zoom=1;this.center=this.portrait?{...this.nearCenter}:{x:W/2,y:H/2};this.view();}
  dispose():void{this.observer?.disconnect();this.motion?.dispose();}
  private switchScene(scene:Scene,player:Point):void{
    const sceneChanged=this.current!==scene,enabled=!this.reducedMotion.matches;
    if(!sceneChanged&&this.motionEnabled===enabled)return;
    this.motion?.dispose();this.motion=undefined;this.current=scene;
    if(sceneChanged){
      this.nearCenter={x:scene==='fishing'?497:scene==='workshop'?900:scene==='farm'&&player.x>950?920:player.x,y:H/2};
      this.resetView();
    }
    this.motionEnabled=enabled;
    if(scene==='harbor'&&this.motionEnabled)this.motion=new Motion(this.maps.get(scene)!,this.assets.image('harbor-motion'));
  }
  private station(g:CanvasRenderingContext2D,f:WorldFrame){
    const count=f.farm.machineCount(1);
    if(!count)return;
    ellipse(g,935.5,443.5,31.5,7.5,'rgba(55,53,27,.25)');
    fit(g,this.assets.machine(1),898,375,76,75);
    const ready=f.farm.state.cultivationBatches.some(b=>b.quantity>0&&b.readyAt<=f.now);
    plate(g,893,446,88,22,'rgba(40,55,42,.92)',ready?'#ffd681':'#b79b69',7);
    label(g,ready?'优种可领取':'培育仪 × '+count,937,457,ready?'#ffd681':'#fff3d2',12);
  }
  draw(f:WorldFrame):void{
    this.switchScene(f.scene,f.player);
    const g=this.g;
    const s=this.fitScale*this.zoom;
    g.setTransform(this.dpr,0,0,this.dpr,0,0);
    if(this.origin.y>.5 || this.origin.x>.5){
      // Carry the colours of the current scene into the margins of the optional overview.
      const bg=this.backdrops.get(f.scene)!;
      const cover=Math.max(this.width/bg.width,this.height/bg.height);
      g.drawImage(bg,(this.width-bg.width*cover)/2,(this.height-bg.height*cover)/2,bg.width*cover,bg.height*cover);
      g.fillStyle='rgba(26,38,28,.48)';g.fillRect(0,0,this.width,this.height);
    }
    g.translate(this.origin.x,this.origin.y);g.scale(s,s);g.save();
    g.beginPath();g.rect(0,0,W,H);g.clip();g.imageSmoothingEnabled=true;
    if(f.scene==='fishing')fishingScene(g,this.assets,this.harborFish,this.motionEnabled?f.time:0,f.fishing,
      this.portrait?{left:-this.origin.x/s,width:this.width/s}:undefined);
    else{
      const base=this.maps.get(f.scene)!;
      if(this.motion)this.motion.draw(g,base,f.time);else g.drawImage(base,0,0);
      if(f.scene==='farm'){
        this.weather.draw(g,f.time,this.motionEnabled);
        this.foliage.draw(g,f.time,this.motionEnabled);
        this.ambient.farm(g,f.time,this.foliage);
        if(f.player.entranceAge>=0)this.door.draw(g,f.player.entranceAge);
        this.field.update(f.farm,f.now,f.time,f.fleet);this.field.ground(g);
        if(!f.panelOpen && f.hover?.kind==='plot' && (f.tool==='shovel'||f.tool==='seed')) cellOutline(g,f.hover.index);
        this.machines.drawShadows(g,f.fleet);this.station(g,f);this.machines.drawDepot(g,f.farm.machineCount(6));
        if(f.farm.machineCount(6)>0&&!f.panelOpen)sign(g,'种子仓',923,594);
        drawMarker(g,f.player);
        this.field.plants(g,f.time,f.player.y,()=>drawPlayer(g,this.assets,f.player,f.time));
        this.machines.drawDrones(g,f.fleet);
        if(!f.panelOpen)drawCare(g,f.farm,f.player,f.fleet,f.time,f.now);
      } else if(f.scene==='house'){
        if(this.motionEnabled)this.windowClouds.draw(g,f.time);
        this.ambient.room(g,f.time);
        drawHearth(g,this.motionEnabled?f.time:0);
        drawMarker(g,f.player);drawPlayer(g,this.assets,f.player,f.time,true);
      } else if(f.scene==='harbor'){
        this.harborFish.drawHarbor(g,f.time,this.motionEnabled);
        drawMarker(g,f.player);
        this.harborCargo.draw(g,f.player,()=>drawPlayer(g,this.assets,f.player,f.time));
        if(!f.panelOpen&&f.hover?.kind==='building'&&f.hover.id==='fishing-boat'){
          g.save();
          g.fillStyle='rgba(255,217,112,.16)';g.fill(boatHull);g.lineWidth=3;g.strokeStyle='#fff3a4';g.stroke(boatHull);
          g.restore();
        }
      } else {
        if(f.scene==='cottage'){
          const robot=this.assets.image('cottage-bot');
          const t=this.motionEnabled?f.time:0;
          const x=900+105*Math.sin(t*.52),y=412+9*Math.sin(t*1.07);
          g.drawImage(robot,x*W/1672,y*H/941,robot.width*W/1672,robot.height*H/941);
        }
        drawMarker(g,f.player);drawPlayer(g,this.assets,f.player,f.time,true);
      }
      if(!f.panelOpen)for(const [name,x,y] of signs[f.scene])
        sign(g,name,x,y,f.scene==='harbor'?'#36484a':f.scene==='house'?'#5d3e2a':'#3b462f');
    }
    g.restore();
    const notice=f.player.fieldNotice;
    if(f.scene==='farm'&&notice){
      const x=this.origin.x+notice.at.x*s,y=this.origin.y+notice.at.y*s;
      if(x>=0&&x<=this.width&&y>=0&&y<=this.height){
        g.setTransform(this.dpr,0,0,this.dpr,0,0);
        this.notice.draw(g,notice.text,x,y-(20+notice.age*21)*s,s,this.width,this.height);
      }
    }
    if(f.player.entranceAge>=0){
      const age=f.player.entranceAge;
      const shade=f.scene==='farm'?(age-1.10)/.24:(1.56-age)/.22;
      if(shade>0){
        g.setTransform(this.dpr,0,0,this.dpr,0,0);g.fillStyle='rgba(39,28,19,'+clamp(shade)+')';
        g.fillRect(0,0,this.width,this.height);
      }
    }
    g.setTransform(1,0,0,1,0,0);
  }
  harborRoute(from:Point,to:Point):Point[]|undefined {
    return harborRoute(from,to,(x,y)=>this.hitContext.isPointInPath(walkable.harbor,x,y));
  }
  hit(p:Point,f:WorldFrame):WorldHit {
    if(!rect(p,0,0,W,H))return {kind:'none'};
    const building=(id:Building):WorldHit=>({kind:'building',id});
    const path=(outline:Path2D)=>this.hitContext.isPointInPath(outline,p.x,p.y);
    if(f.scene==='fishing')return {kind:'ground'};
    if(!f.panelOpen){
      for(const [name,x,y,id] of signs[f.scene]){const w=name.length*18+25;if(rect(p,x-w/2,y,w,27))return building(id);}
    }
    if(f.scene==='farm'){
      const behind=playerCovers(p,f.player,this.assets,f.time);
      const plant=this.field.plantAt(p,f.farm,f.player.y,behind);
      const mature=(i:number)=>i>=0&&f.farm.state.plots[i].cropId>=0&&f.farm.left(i,f.now)===0;
      if(!f.panelOpen){
        const alert=careAt(p,f.farm,f.now);if(alert>=0)return {kind:'care',index:alert};
        // Ripe ears can extend over buildings and equipment painted behind the field.
        if(mature(plant))return {kind:'plot',index:plant};
        if(!behind&&f.farm.machineCount(6)>0&&this.machines.depotContains(p.x,p.y,f.fleet))return building('seed-depot');
        if(!behind&&f.farm.machineCount(1)>0&&rect(p,893,375,88,94))return building('cultivation');
        if(!behind && rect(p,240,136,728,140)){
          for(const id of ['home','supply','grain'] as const){
            let inside=false;
            for(const s of shopOutlines)if(s.id===id&&path(s.shape))inside=s.include;
            if(inside)return building(id);
          }
        }
      }
      const ground=groundAt(p);
      const groundTool=f.tool==='shovel'||f.tool==='seed';
      if(f.panelOpen&&ground>=0)return {kind:'plot',index:mature(plant)?plant:ground};
      if(plant>=0&&(!groundTool||mature(plant)||mature(ground)))return {kind:'plot',index:plant};
      if(ground>=0&&(!behind||groundTool&&!mature(ground)))return {kind:'plot',index:ground};
    }else if(f.scene==='house'){
      if(rect(p,836,154,123,236)||rect(p,802,378,143,32))return building('leaveHouse');
      if(rect(p,1013,316,261,143)||rect(p,1090,252,182,71))return building('bed');
    }else if(f.scene==='harbor'){
      if(path(boatHull))return building('fishing-boat');
      if(path(harborMarket))return building('harbor');
      if(path(harborWorkshop))return building('workshop');
      if(path(harborCottage))return building('cottage');
    }else if(f.scene==='workshop'&&!f.panelOpen&&path(workshopSeller))return building('tech');
    return {kind:path(walkable[f.scene])?'ground':'none'};
  }
}
