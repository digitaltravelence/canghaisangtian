import type { Farm } from '../model/farm.js';
import type { Player, Point } from '../character/player.js';
import type { Fleet } from '../automation/fleet.js';
import { FleetPainter } from '../automation/painter.js';
import { Assets,context,surface } from '../resources/assets.js';
import { W,H,bed,walkable,boatHull,rect,groundAt,shopOutlines,type Scene,type WorldHit,type Building } from './terrain.js';
import {FieldLayer,grassGrid,cellOutline} from './field.js';
import {Ambient} from './ambient.js';
import {drawHearth} from './hearth.js';
import {Foliage} from './foliage.js';
import {FarmWeather,WindowClouds} from './farm-weather.js';
import {Motion} from './motion.js';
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
  house:[['返回农场',897,77,'leaveHouse']],harbor:[['码头收购摊',352,80,'harbor'],['科技工坊',948,74,'tech']],fishing:[]
};
export class World {
  private readonly g:CanvasRenderingContext2D;
  private readonly hitContext=context(surface(1,1));
  private readonly field:FieldLayer;
  private readonly ambient:Ambient;
  private readonly foliage:Foliage;
  private readonly weather:FarmWeather;
  private readonly windowClouds:WindowClouds;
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
    for(const scene of ['farm','house','harbor'] as const){
      const map=surface(W,H);const g=context(map);
      g.imageSmoothingQuality='high';
      g.drawImage(assets.image(scene==='harbor'?'port':scene),0,0,W,H);
      if(scene==='farm'){
        g.drawImage(assets.image('farm-plant-underlay'),0,0);
        grassGrid(g,assets.image('turf'));g.drawImage(assets.image('clear-sky'),0,0);
        g.drawImage(assets.image('farm-open-sky'),0,0);
      }
      if(scene==='house')g.drawImage(assets.image('window-valley'),181,188);
      if(scene==='harbor'){const blades=assets.image('mill-blades');g.drawImage(blades,0,0,blades.width/2,blades.height,764,56,blades.width/2,blades.height);}
      this.maps.set(scene,map);
    }
    this.weather=new FarmWeather(assets,this.maps.get('farm')!);
    this.windowClouds=new WindowClouds(assets);
    this.door=new FarmDoor(this.maps.get('farm')!,this.maps.get('house')!);
    for(const scene of ['farm','house','harbor','fishing'] as const){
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
    if(this.current===scene)return;
    this.motion?.dispose();this.motion=undefined;this.current=scene;
    this.nearCenter={x:scene==='fishing'?497:scene==='farm'&&player.x>950?920:player.x,y:H/2};
    this.resetView();
    this.motionEnabled=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(scene==='harbor'&&this.motionEnabled)this.motion=new Motion(this.maps.get(scene)!,this.assets.image('harbor-motion'));
  }
  private boatDrift():Point {
    const t=this.motion?.time??0;
    if(!t)return {x:0,y:0};
    const a=Math.sin(t*1.12),b=Math.sin(t*1.12*1.67+.8+1.1);
    return {x:-1.35*b,y:-3.1*a+1.65*5/90*b};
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
    if(f.scene==='fishing')fishingScene(g,this.assets,f.time,f.fishing,this.portrait?{left:-this.origin.x/s,width:this.width/s}:undefined);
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
        this.field.plants(g,f.time,f.player.y,()=>{this.machines.drawDrones(g,f.fleet);drawPlayer(g,this.assets,f.player,f.time);});
        if(!f.panelOpen)drawCare(g,f.farm,f.player,f.fleet,f.time,f.now);
      } else if(f.scene==='house'){
        if(this.motionEnabled)this.windowClouds.draw(g,f.time);
        this.ambient.room(g,f.time);
        drawHearth(g,this.motionEnabled?f.time:0);
        drawMarker(g,f.player);drawPlayer(g,this.assets,f.player,f.time,true);
      } else {
        const blades=this.assets.image('mill-blades'),w=blades.width/2,h=blades.height;
        g.save();g.translate(789.5,85.5);g.rotate((f.time*29%360)*Math.PI/180);
        g.drawImage(blades,w,0,w,h,-25.5,-29.5,w,h);g.restore();
        drawMarker(g,f.player);drawPlayer(g,this.assets,f.player,f.time);
        if(!f.panelOpen&&f.hover?.kind==='building'&&f.hover.id==='fishing-boat'){
          const drift=this.boatDrift();g.save();g.translate(drift.x,drift.y);
          g.fillStyle='rgba(255,217,112,.16)';g.fill(boatHull);g.lineWidth=3;g.strokeStyle='#fff3a4';g.stroke(boatHull);
          sign(g,'点击钓鱼',1163,531,'#36484a');g.restore();
        }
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
  hit(p:Point,f:WorldFrame):WorldHit {
    if(!rect(p,0,0,W,H))return {kind:'none'};
    const building=(id:Building):WorldHit=>({kind:'building',id});
    const path=(outline:Path2D,x=p.x,y=p.y)=>this.hitContext.isPointInPath(outline,x,y);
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
    }else{
      const d=this.boatDrift();
      if(path(boatHull,p.x-d.x,p.y-d.y))return building('fishing-boat');
      if(rect(p,98,90,420,224))return building('harbor');
      if(rect(p,852,57,402,254))return building('tech');
    }
    return {kind:path(walkable[f.scene])?'ground':'none'};
  }
}
