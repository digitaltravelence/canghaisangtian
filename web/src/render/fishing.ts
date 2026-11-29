import type { Assets } from '../resources/assets.js';
import {clamp,ease,ellipse,line} from './drawing.js';
export interface FishingView {phase:string;age:number;lastCatch:number}
function ring(g:CanvasRenderingContext2D,x:number,y:number,r:number,opacity:number){
  if(r<1||opacity<=0)return;
  g.strokeStyle='rgba(221,255,244,'+opacity+')';g.lineWidth=1.8;
  g.beginPath();g.ellipse(x,y,r,r*.25,0,.17,2.81);g.stroke();
  g.beginPath();g.ellipse(x,y,r,r*.25,0,3.26,5.66);g.stroke();
}
function splash(g:CanvasRenderingContext2D,x:number,y:number,age:number,size:number){
  const a=clamp(age),fade=1-a;
  ring(g,x,y,(9+51*a)*size,.8*fade);
  for(let i=0;i<8;i++){
    const angle=-2.85+i*.36,w=(2+i%3)*size*fade+.5;
    ellipse(g,x+Math.cos(angle)*(7+36*a)*size,y+Math.sin(angle)*(7+47*a)*size+28*a*a*size,w,w*1.45,'rgba(232,255,243,'+fade+')');
  }
}
const hooks=[[10,84],[12,88],[28,103],[85,8],[110,50],[96,12]];
export function fishingScene(g:CanvasRenderingContext2D,a:Assets,t:number,state?:FishingView,view?:{left:number;width:number}):void {
  g.drawImage(a.image('fishing-bay'),0,0);
  for(let i=0;i<35;i++){
    const p=(t*(.14+(i%4)*.015)+i*.618)%1;
    const x=(i*187.3)%1280+Math.sin(t*.22+i)*7,y=226+(i*61)%493;
    const width=4+(y-226)*.024;
    g.beginPath();g.moveTo(x-width,y);g.quadraticCurveTo(x,y+1.7,x+width,y);
    g.strokeStyle='rgba(213,252,246,'+(.24*Math.sin(Math.PI*p))+')';g.lineWidth=1.3;g.stroke();
  }
  // The boat, rod and float share one space. Keep their entire arc visible on a portrait screen.
  g.save();
  if(view && view.width<760){
    const ratio=view.width/760;
    g.translate(view.left+view.width/2,422);
    g.scale(ratio,ratio);
    g.translate(-484,-422);
  }
  const x=141+2.4*Math.sin(t*.77),y=285+3.1*Math.sin(t*1.42);
  const hand={x:x+474*346/572,y:y+272*120/328},water={x:811+3.4*Math.sin(t*1.56),y:395+2.3*Math.sin(t*2)};
  const phase=state?.phase??'idle',age=state?.age??0,id=state?.lastCatch??-1;
  const cast=phase==='cast',wait=phase==='wait',bite=phase==='bite',haul=phase==='haul',miss=phase==='missed';
  const ct=clamp(age/.8),ht=clamp(age/.85),mt=clamp(age/.67);
  const swing=cast?ease(ct)-.8*Math.sin(Math.min(1,ct/.52)*Math.PI):wait||bite?1:haul?1-ease(ht):miss?1-ease(mt):0;
  const dip=bite?2+8*Math.abs(Math.sin(age*7.6)):0;
  const pull=bite?dip*.4:haul?12*Math.sin(ht*Math.PI):0;
  const tip={x:hand.x+119+66*swing,y:hand.y-160+48*swing+pull};
  const rest={x:tip.x+5+2*Math.sin(t*1.42),y:tip.y+49};
  const away=wait||bite?1:cast?ease((ct-.24)/.76):haul?1-ease(ht):miss?1-ease(mt):0;
  const arc=(cast?98:haul?120:miss?40:0)*Math.sin(away*Math.PI);
  const bob={x:rest.x+(water.x-rest.x)*away,y:rest.y+(water.y-rest.y)*away-arc+dip};
  ellipse(g,x+237,y+269,214.5,13.5,'rgba(9,79,85,.17)');
  g.lineCap='round';g.beginPath();g.moveTo(hand.x,hand.y);
  g.bezierCurveTo(hand.x+23,hand.y-56,tip.x-55,tip.y-17-pull,tip.x,tip.y);
  g.strokeStyle='#644220';g.lineWidth=4;g.stroke();g.strokeStyle='#ffcc68';g.lineWidth=2;g.stroke();
  const sag=(7+26*away)*(bite||haul?.22:1);
  g.beginPath();g.moveTo(tip.x,tip.y);
  g.bezierCurveTo(tip.x+5,tip.y+12,tip.x+(bob.x-tip.x)*.55,tip.y+(bob.y-tip.y)*.55+sag,bob.x,bob.y-18);
  g.strokeStyle='rgba(44,91,91,.55)';g.lineWidth=2.1;g.stroke();g.strokeStyle='#edf3d1';g.lineWidth=1;g.stroke();
  g.drawImage(a.image('fishing-skiff'),x,y,474,272);
  ring(g,x+232,y+276,64+68*((t*.34)%1),.32*(1-(t*.34)%1));
  if(wait||bite){
    const ripple=t*(bite?1.46:.61)%1;
    ring(g,water.x,water.y+4,(bite?15:8)+(bite?41:26)*ripple,.6*(1-ripple));
    if(wait&&age<.68)splash(g,water.x,water.y,age/.68,.78);
    if(bite)splash(g,water.x,water.y,age*1.25%1,.61);
  }
  if((haul||miss)&&age<.72)splash(g,water.x,water.y,age/.72,haul?1.23:.82);
  g.save();g.translate(bob.x,bob.y);g.rotate((bite?12*Math.sin(age*11):4*Math.sin(t*1.65))*Math.PI/180);
  if(dip>0){g.beginPath();g.rect(-24,-58,48,58-dip*.63);g.clip();}
  line(g,0,-22,0,-5,'#653d2b',2);ellipse(g,0,-20,2,2.5,'#f85f3d');
  ellipse(g,0,-3,6,9,'#fff0b8');g.beginPath();g.ellipse(0,-3,6,9,0,Math.PI,2*Math.PI);
  g.fillStyle='#f25635';g.fill();g.beginPath();g.ellipse(0,-3,6,9,0,0,Math.PI*2);g.strokeStyle='#653d2b';g.lineWidth=1.7;g.stroke();
  ellipse(g,-2,-8,1.35,1.7,'#fffade');g.restore();
  if(bite)for(let k=0;k<3;k++){
    const angle=(-132+44*k)*Math.PI/180,pulse=(1+Math.sin(age*8))*.5;
    line(g,water.x+Math.cos(angle)*19,water.y-14+Math.sin(angle)*19,water.x+Math.cos(angle)*(24+6*pulse),water.y-14+Math.sin(angle)*(24+6*pulse),'#ffdc72',3);
  }
  if((haul||phase==='caught')&&id>=0&&id<6){
    const s=70*(haul?ease((ht-.05)/.28):1),left=bob.x-s/2,top=bob.y+2;
    if(s>1){line(g,bob.x,bob.y+4,left+s*hooks[id][0]/160,top+s*hooks[id][1]/160,'#e9dfbf',1.3);g.drawImage(a.catch(id),left,top,s,s);}
  }
  g.restore();
}
