import type { Assets } from '../resources/assets.js';
import { context,surface } from '../resources/assets.js';
import type { Point } from '../character/player.js';
import type { Farm } from '../model/farm.js';
import type { Fleet } from '../automation/fleet.js';
import { bed,fieldPoint } from './terrain.js';
import { parallelogram,spark } from './drawing.js';
import { prepareSoil } from './soil-surface.js';

export function grassGrid(g:CanvasRenderingContext2D,texture:HTMLImageElement):void {
  const w=texture.width/4,h=texture.height;
  function edge(from:Point,to:Point,frame:number) {
    const start=frame<2?20:160,end=h-start,dx=to.x-from.x,dy=to.y-from.y;
    const scale=.115/Math.hypot(dx,dy),nx=-dy*scale,ny=dx*scale;
    parallelogram(g,texture,frame*w,0,w,h,
      {x:from.x-nx*start,y:from.y-ny*start},{x:to.x-nx*end,y:to.y-ny*end},
      {x:from.x+nx*(h-start),y:from.y+ny*(h-start)});
  }
  for(let row=0;row<=4;row++)for(let col=0;col<9;col++)
    edge(fieldPoint(col,row),fieldPoint(col+1,row),(col+row)%2);
  for(let col=0;col<=9;col++)for(let row=0;row<4;row++)
    edge(fieldPoint(col,row+1),fieldPoint(col,row),2+(col+row)%2);
}
const meadowInset=.03, sharedInset=.02;
function drawSoil(g:CanvasRenderingContext2D,texture:HTMLCanvasElement,opened:Uint8Array,i:number):void {
  const col=i%9,row=Math.floor(i/9);
  const left=col>0 && opened[i-1]?sharedInset:meadowInset;
  const right=col<8 && opened[i+1]?sharedInset:meadowInset;
  const back=row>0 && opened[i-9]?sharedInset:meadowInset;
  const front=row<3 && opened[i+9]?sharedInset:meadowInset;
  const u=col+(1+left-right)/2, v=row+(1+back-front)/2;
  const width=1-left-right, depth=1-back-front;
  // The source rectangle surrounds a diamond. Project its three corners in field coordinates.
  parallelogram(g,texture,0,0,texture.width,texture.height,
    fieldPoint(u-width,v),fieldPoint(u,v-depth),fieldPoint(u,v+depth));
}
export function cellOutline(g:CanvasRenderingContext2D,i:number):void {
  const col=i%9,row=Math.floor(i/9);
  const pts=[fieldPoint(col,row),fieldPoint(col+1,row),fieldPoint(col+1,row+1),fieldPoint(col,row+1)];
  g.beginPath();g.moveTo(pts[0].x,pts[0].y);
  for(const p of pts.slice(1))g.lineTo(p.x,p.y);
  g.closePath();g.fillStyle='rgba(255,212,81,.27)';g.strokeStyle='#ffdf63';g.lineWidth=3;g.fill();g.stroke();
}

interface PlantLayer {
  plot:number;
  image:HTMLCanvasElement;
  anchor:Point;
  depth:number;
  width:number;
  height:number;
  bendIndex:number;
  sparkle:boolean;
}

const tuftRoots=[[.24,.43],[.74,.43],[.49,.74]] as const;
const RADISH=1, CABBAGE=3, PUMPKIN=4;

// The two side bulbs sit behind the middle one in the painted cluster.
// Follow their equators so the bed shows through below each shoulder.
function buriedRadishes(image:HTMLCanvasElement):HTMLCanvasElement {
  const w=image.width,h=image.height;
  const frame=surface(w,Math.ceil(h*.79)),g=context(frame);
  g.scale(w,h);
  g.beginPath();g.moveTo(0,0);g.lineTo(1,0);g.lineTo(1,.71);
  g.bezierCurveTo(.84,.71,.76,.75,.67,.737);
  g.bezierCurveTo(.60,.75,.59,.782,.50,.782);
  g.bezierCurveTo(.42,.782,.37,.756,.33,.74);
  g.bezierCurveTo(.26,.755,.17,.726,0,.718);
  g.closePath();g.clip();g.drawImage(image,0,0,1,1);
  return frame;
}

function pumpkinVines(image:HTMLCanvasElement):HTMLCanvasElement[] {
  // Only the upper leaves and curling vine clear the shoulder of the fruit.
  const hinge=Math.floor(image.height*.25);
  return Array.from({length:9},(_,i)=>{
    if(i===4)return image;
    const frame=surface(image.width,image.height),g=context(frame);
    g.drawImage(image,0,0);
    g.clearRect(0,0,image.width,hinge);
    for(let y=0;y<hinge;y++){
      const shift=(i-4)*.9*(1-y/hinge)**2;
      g.drawImage(image,0,y,image.width,1,shift,y,image.width,1);
    }
    return frame;
  });
}

export class FieldLayer {
  private readonly soil:HTMLCanvasElement;
  private readonly opened=new Uint8Array(36);
  private readonly soilSurface=surface(920,252);
  private readonly stages=new Int8Array(36).fill(-1);
  private readonly crops=new Int8Array(36).fill(-1);
  private readonly layers:PlantLayer[]=[];
  private readonly bends=new Float32Array(108);
  private readonly radishes:HTMLCanvasElement;
  private readonly pumpkins:HTMLCanvasElement[];
  private readonly ripePumpkins:PlantLayer[]=[];
  constructor(private readonly assets:Assets){
    this.soil=prepareSoil(assets.soil);
    this.radishes=buriedRadishes(assets.plant(RADISH,2));
    this.pumpkins=pumpkinVines(assets.plant(PUMPKIN,2));
  }
  private arrangePlants():void {
    this.layers.length=0;
    this.ripePumpkins.length=0;
    for(let plot=0;plot<this.stages.length;plot++){
      const stage=this.stages[plot],crop=this.crops[plot];
      if(stage<0)continue;
      const col=plot%9,row=Math.floor(plot/9);
      if(crop===0&&stage===2){
        // Both rows belong to one registered painting. Share the wind and anchor
        // while sorting each row at its own roots so the farmer can walk between them.
        const anchor=fieldPoint(col+.53,row+.86);
        for(let rank=0;rank<2;rank++){
          const image=this.assets.ripeWheat(rank),width=142,height=width*image.height/image.width;
          // Root lines in the 438 × 257 painted frame, measured from its top.
          const rootV=(rank===0?164:253)/257;
          const depth=anchor.y-height*(1-rootV);
          this.layers.push({plot,image,anchor,depth,width,height,bendIndex:plot*3+1,sparkle:rank===1});
        }
      }else{
        const original=this.assets.plant(crop,stage);
        const image=crop===RADISH&&stage===2?this.radishes:original;
        const scale=stage!==2?1:crop===CABBAGE?1.15:crop===PUMPKIN?1.25:1;
        const fullHeight=[19,32,45][stage];
        const width=scale*Math.min(42,fullHeight*original.width/original.height);
        const height=scale*fullHeight*image.height/original.height;
        for(let tuft=0;tuft<tuftRoots.length;tuft++){
          const [u,v]=tuftRoots[tuft],anchor=fieldPoint(col+u,row+v);
          const layer={plot,image,anchor,depth:anchor.y,width,height,bendIndex:plot*3+tuft,sparkle:tuft===2&&stage===2};
          this.layers.push(layer);
          if(crop===PUMPKIN&&stage===2)this.ripePumpkins.push(layer);
        }
      }
    }
    this.layers.sort((a,b)=>a.depth-b.depth || a.anchor.x-b.anchor.x);
  }
  update(farm:Farm,now:number,time:number,fleet:Fleet):void {
    let changed=false,plantsChanged=false;
    for(let i=0;i<36;i++){
      const p=farm.state.plots[i],open=p.opened?1:0;
      if(this.opened[i]!==open){this.opened[i]=open;changed=true;}
      let stage=-1;
      if(p.cropId>=0){
        const left=farm.left(i,now);
        stage=left===0?2:left<farm.growthSeconds(p)*.7?1:0;
      }
      if(stage!==this.stages[i]||p.cropId!==this.crops[i]){
        this.stages[i]=stage;this.crops[i]=p.cropId;plantsChanged=true;
      }
      if(stage<0 || (p.cropId===PUMPKIN&&stage===2))continue;
      const at=bed(i);
      for(let j=0;j<3;j++){
        const phase=time*1.23-at.x*.013+at.y*.021+j*.23;
        this.bends[i*3+j]=(Math.sin(phase)+.28*Math.sin(phase*1.67+j))*(1+stage*1.15)+fleet.plantBend(i,j);
      }
    }
    if(plantsChanged)this.arrangePlants();
    for(const layer of this.ripePumpkins){
      const phase=time*1.23-layer.anchor.x*.013+layer.anchor.y*.021;
      layer.image=this.pumpkins[Math.round(4+4*Math.sin(phase))];
      this.bends[layer.bendIndex]=0;
    }
    if(changed){
      const g=context(this.soilSurface);g.clearRect(0,0,920,252);
      g.save();g.translate(0,-286);
      for(let i=0;i<36;i++)if(this.opened[i])drawSoil(g,this.soil,this.opened,i);
      g.restore();
    }
  }
  ground(g:CanvasRenderingContext2D):void {g.drawImage(this.soilSurface,0,286);}
  plants(g:CanvasRenderingContext2D,time:number,playerY:number,drawActor:()=>void):void {
    let drawn=false;
    for(const layer of this.layers){
      if(!drawn&&playerY<layer.depth){drawActor();drawn=true;}
      const bend=this.bends[layer.bendIndex],left=layer.anchor.x-layer.width/2,top=layer.anchor.y-layer.height;
      g.save(); g.translate(left+bend,top);g.transform(1,0,-bend/layer.height,1,0,0);
      g.drawImage(layer.image,0,0,layer.width,layer.height);g.restore();
      if(layer.sparkle){
        const at=bed(layer.plot);spark(g,at.x+19,at.y-49+Math.sin(time*2+layer.plot)*3,3.8,'#ffd681');
      }
    }
    if(!drawn)drawActor();
  }
  plantAt(p:Point,farm:Farm,playerY:number,behind:boolean):number {
    for(let i=this.layers.length-1;i>=0;i--){
      const layer=this.layers[i]; if(behind&&layer.depth<=playerY)break;
      if(farm.state.plots[layer.plot].cropId!==this.crops[layer.plot])continue;
      const v=1+(p.y-layer.anchor.y)/layer.height;
      if(v<0||v>=1)continue;
      const u=.5+(p.x-layer.anchor.x-this.bends[layer.bendIndex]*(1-v))/layer.width;
      if(this.assets.opaque(layer.image,u,v,60))return layer.plot;
    }
    return -1;
  }
}
