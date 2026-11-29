import type { Assets } from '../resources/assets.js';
import { context,surface } from '../resources/assets.js';
import type { Point } from '../character/player.js';
import type { Farm } from '../model/farm.js';
import type { Fleet } from '../automation/fleet.js';
import { bed,fieldPoint,sites } from './terrain.js';
import { parallelogram,spark } from './drawing.js';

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
export function soilTile(assets:Assets):HTMLCanvasElement {
  const img=assets.soil,out=surface(172,106),g=context(out);
  const x=86,y=53.5,k=.94;
  parallelogram(g,img,0,0,img.width,img.height,{x:x-84*k,y},{x:x+30*k,y:y-51*k},{x:x-30*k,y:y+51*k});
  return out;
}
export function cellOutline(g:CanvasRenderingContext2D,i:number):void {
  const col=i%9,row=Math.floor(i/9);
  const pts=[fieldPoint(col,row),fieldPoint(col+1,row),fieldPoint(col+1,row+1),fieldPoint(col,row+1)];
  g.beginPath();g.moveTo(pts[0].x,pts[0].y);
  for(const p of pts.slice(1))g.lineTo(p.x,p.y);
  g.closePath();g.fillStyle='rgba(255,212,81,.27)';g.strokeStyle='#ffdf63';g.lineWidth=3;g.fill();g.stroke();
}

export class FieldLayer {
  private readonly soil:HTMLCanvasElement;
  private readonly opened=new Uint8Array(36);
  private readonly soilSurface=surface(920,252);
  private readonly stages=new Int8Array(36);
  private readonly bends=new Float32Array(108);
  constructor(private readonly assets:Assets){this.soil=soilTile(assets);}
  update(farm:Farm,now:number,time:number,fleet:Fleet):void {
    let changed=false;
    for(let i=0;i<36;i++){
      const p=farm.state.plots[i],open=p.opened?1:0;
      if(this.opened[i]!==open){this.opened[i]=open;changed=true;}
      if(p.cropId<0){this.stages[i]=-1;continue;}
      const left=farm.left(i,now);
      const stage=left===0?2:left<farm.growthSeconds(p)*.7?1:0;
      this.stages[i]=stage;
      const at=bed(i);
      for(let j=0;j<3;j++){
        const phase=time*1.23-at.x*.013+at.y*.021+j*.23;
        this.bends[i*3+j]=(Math.sin(phase)+.28*Math.sin(phase*1.67+j))*(1+stage*1.15)+fleet.plantBend(i,j);
      }
    }
    if(changed){
      const g=context(this.soilSurface);g.clearRect(0,0,920,252);
      for(let i=0;i<36;i++)if(this.opened[i]){
        const p=bed(i); g.drawImage(this.soil,Math.floor(p.x)-86,Math.floor(p.y)-53-286);
      }
    }
  }
  ground(g:CanvasRenderingContext2D):void {g.drawImage(this.soilSurface,0,286);}
  plants(g:CanvasRenderingContext2D,farm:Farm,time:number,playerY:number,drawActor:()=>void):void {
    let drawn=false;
    for(const site of sites){
      if(!drawn&&playerY<site.root.y){drawActor();drawn=true;}
      const stage=this.stages[site.plot]; if(stage<0)continue;
      const img=this.assets.plant(farm.state.plots[site.plot].cropId,stage);
      const h=[19,32,45][stage],w=Math.min(42,h*img.width/img.height);
      const bend=this.bends[site.plot*3+site.tuft],left=site.root.x-w/2,top=site.root.y-h;
      g.save(); g.translate(left+bend,top);g.transform(1,0,-bend/h,1,0,0);
      g.drawImage(img,0,0,w,h);g.restore();
      if(site.tuft===2&&stage===2){
        const at=bed(site.plot);spark(g,at.x+19,at.y-49+Math.sin(time*2+site.plot)*3,3.8,'#ffd681');
      }
    }
    if(!drawn)drawActor();
  }
  plantAt(p:Point,farm:Farm,playerY:number,behind:boolean):number {
    for(let i=sites.length-1;i>=0;i--){
      const site=sites[i]; if(behind&&site.root.y<=playerY) break;
      const stage=this.stages[site.plot],crop=farm.state.plots[site.plot].cropId;
      if(stage<0||crop<0)continue;
      const img=this.assets.plant(crop,stage),h=[19,32,45][stage],w=Math.min(42,h*img.width/img.height);
      const v=1+(p.y-site.root.y)/h;
      if(v<0||v>=1)continue;
      const u=.5+(p.x-site.root.x-this.bends[site.plot*3+site.tuft]*(1-v))/w;
      if(this.assets.opaque(img,u,v,60))return site.plot;
    }
    return -1;
  }
}
