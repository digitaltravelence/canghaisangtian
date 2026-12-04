import type { Point } from '../character/player.js';
import type { FishingPhase } from '../fishing/rod.js';
import { context,surface,type Assets } from '../resources/assets.js';
import {clamp,ease,ellipse,line} from './drawing.js';
import type { HarborFish,ReefSpecies } from './harbor-fish.js';

export interface FishingView {phase:FishingPhase;age:number;lastCatch:number}
const hooks=[[10,84],[12,88],[28,103],[85,8],[110,50],[96,12]];
const dippedHulls=new WeakMap<HTMLImageElement,HTMLCanvasElement>();

function ring(g:CanvasRenderingContext2D,x:number,y:number,r:number,opacity:number){
  if(r<1||opacity<=0)return;
  g.strokeStyle='rgba(220,255,249,'+opacity+')';g.lineWidth=1.7;
  g.beginPath();g.ellipse(x,y,r,r*.24,0,.16,2.84);g.stroke();
  g.beginPath();g.ellipse(x,y,r,r*.24,0,3.28,5.97);g.stroke();
}
function splash(g:CanvasRenderingContext2D,x:number,y:number,age:number,size:number){
  const a=clamp(age),fade=1-a;
  ring(g,x,y,(7+51*a)*size,.76*fade);
  for(let i=0;i<8;i++){
    const angle=-2.85+i*.36,w=(1.6+i%3)*size*fade+.35;
    ellipse(g,x+Math.cos(angle)*(7+36*a)*size,y+Math.sin(angle)*(7+47*a)*size+28*a*a*size,w,w*1.45,'rgba(232,255,246,'+fade+')');
  }
}

// The upper channel and the two lower lanes stay clear of the submarine at either camera scale.
const shoals:readonly [ReefSpecies,number,number,number][]=[
  ['aqua',486,580,4],['gold',925,564,3],['violet',704,266,3]
];
function bayWater(g:CanvasRenderingContext2D,fish:HarborFish,t:number){
  for(let i=0;i<shoals.length;i++){
    const [kind,cx,cy,count]=shoals[i];
    for(let j=0;j<count;j++){
      const angle=t*(.18+.026*i)+i*1.71-j*.065,seed=i*4+j;
      const width=25-j*2;
      // Separate their turning points as well as their phases so the school stays open at either end.
      const x=cx+Math.sin(angle)*(74+i*7)+(j-(count-1)/2)*38;
      const y=cy+Math.cos(angle)*6+(j%2)*7;
      const surfacing=(t+seed*6.2)%(14+(seed*7)%13);
      const rise=ease((surfacing-.18)/.85)*(1-ease((surfacing-1.17)/.95));
      fish.drawFish(g,kind,x,y,width,Math.cos(angle),t,seed*1.63,rise,.27);
    }
  }
  for(let i=0;i<88;i++){
    const y=211+(i*83)%480,depth=(y-190)/510;
    const pass=(t*(.22+(i%4)*.017)+i*.618)%1;
    const x=(i*193.3)%1280+pass*(7+22*depth);
    const reef=Math.max(0,y-410)*.79;
    if(x<reef+28||x>1258-reef)continue;
    const width=(2+depth*10)*(1+.22*Math.cos(i)),alpha=Math.sin(Math.PI*pass)**3;
    g.beginPath();g.moveTo(x-width,y);g.quadraticCurveTo(x,y+1+depth,x+width,y-.7);
    g.strokeStyle='rgba(221,255,250,'+(.52*alpha)+')';g.lineWidth=.8+depth*.75;g.stroke();
    if(i%9===0)line(g,x,y-2*alpha,x,y+2*alpha,'rgba(255,255,238,'+(.69*alpha)+')',1);
  }
}

function submarine(g:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,width:number,t:number){
  const h=width*img.height/img.width,waterY=y+h*.803-1.4*Math.sin(t*1.04);
  let tinted=dippedHulls.get(img);
  if(!tinted){
    tinted=surface(img.width,img.height);
    const layer=context(tinted);
    layer.drawImage(img,0,0);layer.globalCompositeOperation='source-atop';
    layer.fillStyle='rgba(6,144,158,.53)';layer.fillRect(0,0,img.width,img.height);
    dippedHulls.set(img,tinted);
  }
  const shadowX=x+width*.59;
  ellipse(g,shadowX,waterY+17,width*.40,12,'rgba(6,93,110,.23)');
  for(let i=0;i<2;i++){
    const age=(t*.32+i*.5)%1;
    ring(g,shadowX,waterY+8,75+113*age,.32*(1-age));
  }
  g.drawImage(img,x,y,width,h);
  const wave=(px:number)=>waterY+1.3*Math.sin((px-x)*.048-t*1.48)+.5*Math.sin((px-x)*.1+t);
  g.save();g.beginPath();g.moveTo(x,wave(x));
  for(let px=x+4;px<=x+width+4;px+=4)g.lineTo(px,wave(px));
  g.lineTo(x+width+4,y+h+5);g.lineTo(x,y+h+5);g.closePath();g.clip();
  g.drawImage(tinted,x,y,width,h);g.restore();
  for(let i=0;i<11;i++){
    const px=x+width*(.34+i*.055),span=4+5*(.5+.5*Math.sin(i*2.5-t*1.8));
    line(g,px,wave(px),px+span,wave(px+span),'rgba(183,255,251,.71)',1.2);
  }
  // Centre of the brass reel socket in the cropped 960 × 446 hull sprite.
  return {x:x+width*.836,y:y+h*.635};
}

function rodArm(g:CanvasRenderingContext2D,mount:Point,swing:number,cock:number,pull:number):Point{
  const baseAngle=-1.13+.37*swing-.46*cock;
  const elbow={x:mount.x+58*Math.cos(baseAngle),y:mount.y+58*Math.sin(baseAngle)};
  const nextAngle=-.82+.54*swing-.73*cock;
  const wrist={x:elbow.x+53*Math.cos(nextAngle),y:elbow.y+53*Math.sin(nextAngle)};
  const tip={x:wrist.x+63*Math.cos(nextAngle+.30),y:wrist.y+63*Math.sin(nextAngle+.30)+pull};
  g.lineCap='round';
  line(g,mount.x,mount.y,elbow.x,elbow.y,'#503f36',11);
  line(g,mount.x,mount.y,elbow.x,elbow.y,'#f7bb65',7.5);
  line(g,mount.x,mount.y-1,elbow.x,elbow.y-1,'#fff0bc',2);
  line(g,elbow.x,elbow.y,wrist.x,wrist.y,'#304957',8);
  line(g,elbow.x,elbow.y,wrist.x,wrist.y,'#64cbd3',4);
  g.beginPath();g.moveTo(wrist.x,wrist.y);g.quadraticCurveTo(wrist.x+29,wrist.y-15,tip.x,tip.y);
  g.strokeStyle='#3a5362';g.lineWidth=3.9;g.stroke();g.strokeStyle='#a6f4ef';g.lineWidth=1.4;g.stroke();
  for(const [joint,r] of [[mount,6],[elbow,5],[wrist,3.5]] as const){
    ellipse(g,joint.x,joint.y,r,r,'#744d2b');ellipse(g,joint.x,joint.y,r*.72,r*.72,'#f7c26a');
    ellipse(g,joint.x,joint.y,r*.35,r*.35,'#5ee6df');
  }
  ellipse(g,tip.x,tip.y,2,2,'#e8ffff');
  return tip;
}

function beacon(g:CanvasRenderingContext2D,bob:Point,t:number,bite:boolean,dip:number){
  g.save();g.translate(bob.x,bob.y);
  if(dip>0){g.beginPath();g.rect(-24,-48,48,49-dip);g.clip();}
  g.rotate((bite?.17*Math.sin(t*8):.07*Math.sin(t*1.65)));
  line(g,0,-25,0,-9,'#57453b',2.6);
  ellipse(g,0,-22,2.5,2.6,bite?'#ffe792':'#68ffff');
  g.fillStyle='#f8ba61';g.strokeStyle='#504e48';g.lineWidth=1.7;
  g.beginPath();g.moveTo(0,-15);g.bezierCurveTo(5,-15,8,-8,7,-3);
  g.quadraticCurveTo(6,4,0,7);g.quadraticCurveTo(-8,3,-7,-3);g.bezierCurveTo(-7,-8,-5,-14,0,-15);g.fill();g.stroke();
  ellipse(g,0,-5,7.6,3.2,'#bc542f');ellipse(g,0,-6.2,7.2,1.6,bite?'#ffde71':'#63fcfa');
  ellipse(g,-2,-11,1.8,2.2,'#fff4d6');g.restore();
}

export function fishingScene(g:CanvasRenderingContext2D,a:Assets,fish:HarborFish,t:number,state:FishingView|undefined,view?:{left:number;width:number}):void{
  g.drawImage(a.image('fishing-bay'),0,0,1280,720);
  bayWater(g,fish,t);
  g.save();
  // Reframe the entire assembly together so the pilot, rod and landing point fit on a phone.
  if(view&&view.width<820){
    const ratio=view.width/820;
    g.translate(view.left+view.width/2,417);g.scale(ratio,ratio);g.translate(-520,-417);
  }
  const x=144+1.9*Math.sin(t*.66),y=307+2.3*Math.sin(t*1.04);
  const mount=submarine(g,a.image('fishing-skiff'),x,y,470,t);
  const water={x:865+2.4*Math.sin(t*1.4),y:456+1.8*Math.sin(t*1.92)};
  const phase=state?.phase??'idle',age=state?.age??0,id=state?.lastCatch??-1;
  const cast=phase==='cast',wait=phase==='wait',bite=phase==='bite',haul=phase==='haul',miss=phase==='missed';
  const ct=clamp(age/.8),ht=clamp(age/.85),mt=clamp(age/.67);
  const away=wait||bite?1:cast?ease((ct-.24)/.76):haul?1-ease(ht):miss?1-ease(mt):0;
  const dip=bite?3+9*Math.abs(Math.sin(age*7.6)):0;
  const tip=rodArm(g,mount,away,cast?Math.sin(Math.PI*clamp(ct/.52)):0,bite?dip*.56:haul?10*Math.sin(ht*Math.PI):0);
  const rest={x:tip.x+3+2*Math.sin(t*1.05),y:tip.y+47};
  const arc=(cast?106:haul?119:miss?45:0)*Math.sin(away*Math.PI);
  const bob={x:rest.x+(water.x-rest.x)*away,y:rest.y+(water.y-rest.y)*away-arc+dip};
  const sag=(6+24*away)*(bite||haul?.17:1);
  g.beginPath();g.moveTo(tip.x,tip.y);g.bezierCurveTo(tip.x+2,tip.y+13,tip.x+(bob.x-tip.x)*.54,bob.y-25+sag,bob.x,bob.y-23);
  g.strokeStyle='rgba(28,81,91,.76)';g.lineWidth=2.1;g.stroke();g.strokeStyle='#e2f8de';g.lineWidth=1;g.stroke();
  if(wait||bite){
    const p=(bite?age*1.45:t*.62)%1;
    ring(g,water.x,water.y+4,(bite?13:9)+(bite?43:27)*p,.78*(1-p));
    if(wait&&age<.68)splash(g,water.x,water.y,age/.68,.8);
    if(bite)splash(g,water.x,water.y,age*1.25%1,.66);
  }
  if((haul||miss)&&age<.72)splash(g,water.x,water.y,age/.72,haul?1.23:.8);
  beacon(g,bob,bite?age:t,bite,dip);
  if(bite)for(let k=0;k<3;k++){
    const angle=(-132+44*k)*Math.PI/180,pulse=(1+Math.sin(age*8))*.5;
    line(g,water.x+Math.cos(angle)*19,water.y-14+Math.sin(angle)*19,water.x+Math.cos(angle)*(24+6*pulse),water.y-14+Math.sin(angle)*(24+6*pulse),'#ffdc72',3);
  }
  if((haul||phase==='caught')&&id>=0&&id<hooks.length){
    const size=70*(haul?ease((ht-.05)/.28):1);
    if(size>1){
      const left=bob.x-size*hooks[id][0]/160,top=bob.y+11-size*hooks[id][1]/160;
      line(g,bob.x,bob.y+5,bob.x,bob.y+11,'#d4f5eb',1.4);g.drawImage(a.catch(id),left,top,size,size);
    }
  }
  g.restore();
}
