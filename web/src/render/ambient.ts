import type { Assets } from '../resources/assets.js';
import {context,surface} from '../resources/assets.js';
import {clamp,ease,ellipse} from './drawing.js';
import { polygon } from './terrain.js';
import type {Foliage} from './foliage.js';
const blossoms=[
  [['daisy-left',46,593],['daisy-high',91,567],['daisy-right',120,610]],
  [['pink-left',1216,428],['pink-high',1249,404],['pink-edge',1275,413]],
] as const;
const roomWindow=polygon([110,139,329,156,332,179,340,202,347,220,84,220,99,181]);
const farWing=new Path2D('M1 0 Q-2 -5 0 -7 Q4 -10 6 -10 Q3 -5 2 1 Z');
const birdBody=new Path2D('M-8 1 Q-3 1 0 0 Q4 -1 5 -2 Q7 -3 8 0 Q4 4 -3 3 L-8 4 Z');
export function flyingBird(g:CanvasRenderingContext2D,x:number,y:number,right:boolean,size:number,flap:number):void{
  g.save();g.translate(x,y);g.scale(right?size:-size,size);
  g.save();g.scale(1,1+flap*.45);g.fillStyle='#a9b5b5';g.fill(farWing);g.restore();
  g.fillStyle='#737571';g.fill(birdBody);g.translate(0,-.6);g.fillStyle='#fbf2d6';g.fill(birdBody);
  const lift=flap*5;
  g.beginPath();g.moveTo(2,1);g.bezierCurveTo(0,-1,-3,-3-lift,-5,-4-lift);
  g.bezierCurveTo(-7,-6-lift,-10,-6-lift*1.35,-12,-7-lift*1.35);
  g.bezierCurveTo(-10,-3-lift,-7,-1-lift,-6,-1-lift);
  g.bezierCurveTo(-4,1,-1,3,2,1);g.fillStyle='#f9f1dd';g.fill();
  g.strokeStyle='rgba(110,109,103,.65)';g.lineWidth=.64;g.stroke();
  g.fillStyle='#a9722b';g.beginPath();g.moveTo(7.5,-1.3);g.lineTo(10.6,-.15);g.lineTo(7.8,.1);g.fill();g.restore();
}
export class Ambient {
  private readonly skyMask=new Path2D();
  constructor(private readonly assets:Assets){
    const mask=assets.image('flight-window'),can=surface(mask.width,mask.height),g=context(can,true);
    g.drawImage(mask,0,0);const pix=g.getImageData(0,0,mask.width,mask.height).data;
    for(let y=0;y<mask.height;y++){
      let x=0;while(x<mask.width){
        while(x<mask.width&&pix[(y*mask.width+x)*4]<128)x++;
        const start=x;while(x<mask.width&&pix[(y*mask.width+x)*4]>=128)x++;
        if(x>start)this.skyMask.rect(start,y,x-start,1);
      }
    }
  }
  flock(g:CanvasRenderingContext2D,t:number) {
    const timeline=t+2.6,cycle=Math.floor(timeline/25),pass=timeline%25;
    if(pass>15)return;
    const right=cycle%2===0;g.save();g.clip(this.skyMask);
    for(let i=0;i<4+(cycle*7+1)%4;i++){
      const row=Math.floor((i+1)/2),dist=pass*113-row*35-(i%2)*14,x=right?dist-115:1395-dist;
      if(x<0||x>1280)continue;
      const rhythm=t*5.85+i*1.23,y=54+Math.sin(dist*.006+cycle*.8)*10+(i%2===0?-1:1)*row*6+1.1*Math.cos(rhythm);
      flyingBird(g,x,y,right,.76+.13*(i%3),(.58+.42*Math.cos(t*1.32+i*.37))*Math.sin(rhythm));
    }
    g.restore();
  }
  farm(g:CanvasRenderingContext2D,t:number,foliage:Foliage):void{
    this.flock(g,t);
    for(let i=0;i<2;i++){
      const c=t+(i===0?2.1:6.7),hop=Math.floor(c/9.2),age=c%9.2;
      const start=blossoms[i][hop%3],end=blossoms[i][(hop+1)%3];
      const s=foliage.blossom(start[0],start[1],start[2]),e=foliage.blossom(end[0],end[1],end[2]);
      const u=ease(age/5.4),arc=Math.sin(Math.PI*u);
      const x=s.x+(e.x-s.x)*u+2.2*arc*Math.sin(2*Math.PI*u);
      const y=s.y+(e.y-s.y)*u-13*arc-2.2*arc*Math.sin(4*Math.PI*u);
      const wing=age>=5.4?.23+.13*(1+Math.cos(t*1.65+i)):.28+.72*Math.abs(Math.sin(t*9.4+i));
      g.save();g.translate(x,y);g.rotate(-.32);g.fillStyle=i===0?'#6db0ca':'#e0993d';
      for(const side of [-1,1]){g.beginPath();g.ellipse(side*1.8*wing,-1,2.5*wing,2.8,side*.5,0,Math.PI*2);g.fill();}
      g.restore();
    }
  }
  room(g:CanvasRenderingContext2D,t:number):void{
    g.save();g.clip(roomWindow);g.translate(-100,153);g.scale(.62,.62);this.flock(g,t);g.restore();
    const breeze=(time:number)=> .08+.88*ease(.5-.5*Math.cos((time+1.2+.6*Math.sin(time*.44)+.22*Math.sin(time*.81))*.93))*(.87+.13*Math.sin(time*.43+.8));
    const section=(name:string,x:number,y:number,force:number,top=0,bottom=Infinity)=>{
      const img=this.assets.image(name),w=img.width/8,h=img.height/5;
      const pose=Math.round(39*clamp(force)),b=Math.min(h,bottom);
      if(pose&&b>top)g.drawImage(img,pose%8*w,Math.floor(pose/8)*h+top,w,b-top,x,y+top,w,b-top);
    };
    section('window-flowers',63,219,breeze(t-.13));
    section('curtain-left',9,89,breeze(t),0,155);section('curtain-left',9,89,breeze(t-.4),155);
    section('curtain-right',322,121,breeze(t-.16),0,118);section('curtain-right',322,121,breeze(t-.67),118);
    const beat=(t+1.6)%8.9,twitch=beat<1.1?Math.sin(Math.PI*beat/1.1)**2*(.65+.35*Math.cos(beat*13)):0;
    section('trailing-vine',392,94,twitch,0,54);section('trailing-vine',392,94,breeze(t-.68),54);
    for(let i=0;i<3;i++){
      const age=(t*.41+i/3)%1,x=631+4*age*Math.sin(t*1.6+i*2.1),y=244-age*29,spread=1+3*age;
      g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x-spread,y-3,x+spread,y-5,x+spread,y-8);
      g.strokeStyle='rgba(255,242,216,'+(.34*Math.sin(age*Math.PI))+')';g.lineWidth=1.3+age;g.stroke();
    }
    for(let i=0;i<14;i++){
      const age=(t*(.054+.006*(i%3))+i*.38197)%1;
      ellipse(g,156+(i*63)%112+age*45+5*Math.sin(t*.6+i),245+(i*37)%158+age*30+3*Math.sin(t*.82+i),
        i%3===0?1.3:.75,i%3===0?1.3:.75,'rgba(255,247,208,'+(.29*Math.sin(age*Math.PI))+')');
    }
  }
}
