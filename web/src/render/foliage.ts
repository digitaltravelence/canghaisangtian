import {layout} from './foliage-layout.js';
import type { Assets } from '../resources/assets.js';
import type { Point } from '../character/player.js';

interface Pose { part:typeof layout[number]; angle:number; width:number; parent?:Pose }

export const farmGust=(time:number)=>.55+.45*Math.sin(time*.79-.7);

// Coordinates refer to the original painting. Only the cutout turns around its joint.
export class Foliage {
  private readonly poses:Pose[]=[];
  private readonly named=new Map<string,Pose>();
  private readonly sheet:HTMLImageElement;

  constructor(assets:Assets){
    this.sheet=assets.image('farm-plant-parts');
    for(const part of layout){
      const pose={part,angle:0,width:1,parent:part.parent?this.named.get(part.parent):undefined};
      this.poses.push(pose);this.named.set(part.name,pose);
    }
  }

  draw(g:CanvasRenderingContext2D,t:number,wind:boolean):void{
    const gust=farmGust(t);
    for(const pose of this.poses){
      const {part,parent}=pose, p=part.phase;
      const [x,y]=part.pivot;
      const swell=Math.sin(t*1.52-x*.009+p*.35)+.29*Math.sin(t*2.27+p);
      let angle=0,width=1;
      if(wind)switch(part.motion){
        case 'flower': angle=.055*swell;break;
        case 'blade': angle=.085*swell;break;
        case 'broad': angle=.032*swell;width=1+.009*Math.sin(t*2.12+p);break;
        case 'twig':
          // A flexible offshoot responds slowly to a gust and brings its leaves along.
          angle=.046*gust*Math.sin(t*2.13+p)+.009*Math.sin(t*3.18+p);break;
        case 'leaf': {
          const rustle=Math.sin(t*4.5+p+x*.037)+.45*Math.sin(t*6.7-p);
          angle=.043*swell+.049*gust*rustle;
          width=1+.037*gust*rustle;break;
        }
      }
      pose.angle=angle;pose.width=width;
      const [sx,sy,w,h]=part.rect;
      g.save();
      if(parent){
        const [px,py]=parent.part.pivot;
        g.translate(px,py);g.rotate(parent.angle);g.translate(-px,-py);
      }
      g.translate(x,y);g.rotate(angle);g.scale(width,1);
      g.drawImage(this.sheet,sx,sy,w,h,part.at[0]-x,part.at[1]-y,w,h);
      g.restore();
    }
  }

  blossom(name:string,x:number,y:number):Point{
    const pose=this.named.get(name)!;
    const [px,py]=pose.part.pivot;
    const dx=x-px,dy=y-py,s=Math.sin(pose.angle),c=Math.cos(pose.angle);
    return {x:px+dx*c-dy*s,y:py+dx*s+dy*c};
  }
}
