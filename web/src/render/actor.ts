import type { Player,Point } from '../character/player.js';
import type { Assets } from '../resources/assets.js';
import {clamp,ease,ellipse,line} from './drawing.js';
import {polygon} from './terrain.js';

type Pose = readonly number[];
const standing=[0,0,1,0,-9,-31,18,-31,0];
const water:Pose[]=[standing,[.13,-3,.97,0,0,-35,14,-37,-18],[.29,3,.98,0,12,-48,23,-41,12],[.44,7,.94,0,15,-50,26,-42,42],[.66,9,.92,0,18,-48,27,-40,48],[.77,6,.95,0,15,-48,25,-41,34],[.88,2,.98,0,5,-40,20,-35,-5],[1,0,1,0,-9,-31,18,-31,0]];
const pest:Pose[]=[standing,[.17,-6,.96,0,-3,-46,19,-39,-24],[.31,-7,.94,0,7,-62,24,-44,-40],[.44,6,.92,-2,17,-59,30,-43,-16],[.58,14,.81,0,21,-38,34,-32,18],[.66,12,.83,0,21,-37,33,-32,17],[.79,5,.96,-1,15,-49,25,-41,-32],[.88,1,.98,0,12,-51,23,-42,-45],[1,0,1,0,-9,-31,18,-31,-40]];
const bird:Pose[]=[standing,[.14,-3,.88,1,-15,-33,20,-37,0],[.29,4,1.01,-4,2,-75,34,-61,0],[.41,7,.95,0,16,-60,40,-71,0],[.54,-3,.98,-3,-18,-72,24,-68,0],[.66,6,1.02,-5,10,-78,42,-66,0],[.76,9,.91,0,20,-56,36,-49,0],[.86,3,.97,0,0,-55,27,-47,0],[1,0,1,0,-9,-31,18,-31,0]];
const nearCut=polygon([51,85,57,86,62,94,62,107,58,113,54,117,54,121,57,130,51,137,42,138,32,137,32,107,38,94]);
const farCut=polygon([86,99,93,98,102,108,102,137,88,137,87,131,87,112]);
const torsoMask=new Path2D();torsoMask.rect(0,0,122,180);torsoMask.addPath(nearCut);torsoMask.addPath(farCut);
const sleeve=polygon([52,86,57,87,61,93,61,104,58,110,56,115,52,118,47,116,40,115,36,113,37,106,42,101,44,92]);
const hand=polygon([40,113,49,113,54,116,53,121,56,126,56,131,51,136,47,138,40,136,37,132,38,124]);
const pants=polygon([52,92,65,96,63,128,47,142,42,141,45,126,48,114]);
const pantsLight=polygon([55,100,63,101,58,130,45,138,49,119]);
const radians=Math.PI/180;
function poseAt(keys:Pose[],u:number):number[]{
  let i=0;while(i<keys.length-2 && u>keys[i+1][0])i++;
  const a=keys[i],b=keys[i+1],p=keys[Math.max(0,i-1)],c=keys[Math.min(keys.length-1,i+2)];
  const t=clamp((u-a[0])/(b[0]-a[0]));
  return a.map((x,j)=>x+.5*t*((b[j]-p[j])+t*((2*p[j]-5*x+4*b[j]-c[j])+t*(3*(x-b[j])+c[j]-p[j]))));
}
function toolPoint(x:number,y:number,angle:number,scale:number,dx:number,dy:number):Point{
  const r=angle*radians,c=Math.cos(r),s=Math.sin(r);
  return {x:x+scale*(dx*c-dy*s),y:y+scale*(dx*s+dy*c)};
}
const droplets=Array.from({length:27},(_,i)=>{
  const emitted=.275+i*.019,pose=poseAt(water,emitted);
  return {emitted,start:toolPoint(pose[4],pose[5],pose[8],1,26,0),dx:8+Math.sin(i*2.35)*7,dy:5+Math.cos(i*1.7)*2};
});
function pour(g:CanvasRenderingContext2D,u:number,target:Point):void{
  for(let i=0;i<droplets.length;i++){
    const d=droplets[i],age=(u-d.emitted)/.15;
    if(age<0||age>1.65)continue;
    const x=target.x+d.dx,y=target.y+d.dy;
    if(age<=1){
      const strength=ease(age/.14)*(1-ease((age-.87)/.13));
      if(strength<=.05)continue;
      const px=d.start.x+(x-d.start.x)*age+Math.sin(age*Math.PI)*5;
      const py=d.start.y+(y-d.start.y)*age-6*age*(1-age);
      line(g,px,py-2,px,py,'#3d899b',1.5+strength);
      line(g,px-.3,py-2,px-.3,py,'#bceaf0',strength);
    }else if(i%3===0){
      const fade=(age-1)/.65,r=1+5*fade;
      g.strokeStyle='rgba(174,222,219,'+(.51*(1-fade))+')';g.lineWidth=1;
      g.beginPath();g.ellipse(x,y,r,r*.34,0,0,2*Math.PI);g.stroke();
    }
  }
}
function caughtBug(g:CanvasRenderingContext2D,grip:Point,angle:number,size:number,u:number,target:Point):void{
  const hoop=toolPoint(grip.x,grip.y,angle,size,21,0);
  const bag=toolPoint(hoop.x,hoop.y,angle+16,size,11,1);
  const caught=ease((u-.47)/.12),scale=1-ease((u-.86)/.11);
  if(scale<=0)return;
  const x=(target.x+8+Math.sin(u*18)*3)*(1-caught)+bag.x*caught;
  const y=(target.y-15-Math.abs(Math.sin(u*15))*2)*(1-caught)+bag.y*caught;
  g.save();g.translate(x,y);g.scale(scale,scale);
  for(let i=-1;i<=1;i++){
    line(g,i*2,-2,i*2-1,-4,'#48522e',1);line(g,i*2,2,i*2+1,4,'#48522e',1);
  }
  ellipse(g,-.3,0,4.3,3.1,'#46562e');ellipse(g,-.9,-.15,3,2.45,'#adcc56');
  ellipse(g,3.9,-.05,1.9,2.25,'#43592d');g.restore();
}
function limb(g:CanvasRenderingContext2D,img:HTMLCanvasElement,a:Point,b:Point,
              sx:number,sy:number,ex:number,ey:number,cut:Path2D,thickness:number){
  g.save();g.translate(a.x,a.y);g.rotate(Math.atan2(b.y-a.y,b.x-a.x));
  g.scale(Math.max(.04,Math.hypot(b.x-a.x,b.y-a.y)/Math.hypot(ex-sx,ey-sy)),thickness);
  g.rotate(-Math.atan2(ey-sy,ex-sx));g.translate(-sx,-sy);g.clip(cut);g.drawImage(img,0,0);g.restore();
}
function arm(g:CanvasRenderingContext2D,img:HTMLCanvasElement,base:Point,wrist:Point,near:boolean,waving:boolean){
  const dx=wrist.x-base.x,dy=wrist.y-base.y,d=Math.max(.01,Math.hypot(dx,dy));
  const bend=(near?.65:-.55)*Math.sqrt(Math.max(0,13.4*13.4-d*d*.25));
  const elbow={x:(base.x+wrist.x)/2-dy/d*bend,y:(base.y+wrist.y)/2+dx/d*bend};
  limb(g,img,elbow,wrist,46,114,46,130,hand,near?.58:.48);
  limb(g,img,base,elbow,53,89,46,114,sleeve,near?.58:.48);
  if(waving)for(let f=-1;f<=1;f++)line(g,wrist.x+f*1.3,wrist.y-1,wrist.x+f*2.2,wrist.y-4.4+Math.abs(f),'#edb080',1.8);
}
function careActor(g:CanvasRenderingContext2D,assets:Assets,p:Player):boolean {
  const w=p.action;
  if(!w || (w.kind!=='water'&&w.kind!=='bird'&&w.kind!=='pest'))return false;
  const u=clamp(w.age/w.duration);
  const [,lean,scaleY,foot,nx,ny,fx,fy,angle]=poseAt(w.kind==='water'?water:w.kind==='pest'?pest:bird,u);
  const dir=p.flip?-1:1,rad=lean*radians;
  const target={x:(w.target.x-p.x)*dir,y:w.target.y-p.y};
  const joint=(x:number,y:number)=>({x:x*Math.cos(rad)-y*scaleY*Math.sin(rad),y:foot+x*Math.sin(rad)+y*scaleY*Math.cos(rad)});
  const img=assets.farmer(false,0),size=ease(u/.13)*(1-ease((u-.88)/.12));
  g.save();g.translate(p.x,p.y);g.scale(dir,1);
  arm(g,img,joint(16,-47),{x:fx,y:fy},false,w.kind==='bird');
  g.save();g.translate(0,foot);g.rotate(rad);g.scale(1,scaleY);
  const scale=106/img.height;
  g.translate(-img.width*scale/2,-106);g.scale(scale,scale);
  g.fillStyle='#283a37';g.fill(pants);g.fillStyle='#497075';g.fill(pantsLight);
  g.clip(torsoMask,'evenodd');g.drawImage(img,0,0);g.restore();
  if(w.kind==='water'&&size>.005) {
    g.save();g.translate(nx,ny);g.rotate(angle*radians);g.scale(-size,size);
    g.drawImage(assets.tool(2),-29,-10.5,36,32);g.restore();
    pour(g,u,target);
  } else if(w.kind==='pest'&&size>.02) {
    g.save();g.translate(nx,ny);g.rotate(angle*radians);g.scale(size,size);
    line(g,0,0,21,0,'#624b30',3.5);line(g,0,0,21,0,'#bd9658',1.6);g.translate(21,0);g.rotate(16*radians);
    const bag=new Path2D('M-2 -7 C4 -9 17 -6 18 0 C17 6 8 9 -2 7 Z');
    g.fillStyle='rgba(210,225,191,.7)';g.fill(bag);g.strokeStyle='#89967e';g.lineWidth=1;g.stroke(bag);
    g.save();g.clip(bag);for(let n=-18;n<24;n+=4){line(g,n,-10,n+16,10,'#9cae92',.7);line(g,n+16,-10,n,10,'#9cae92',.7);}g.restore();
    g.beginPath();g.ellipse(-1,0,4,8.5,0,0,Math.PI*2);g.strokeStyle='#73572c';g.lineWidth=2;g.stroke();
    g.restore();
  }
  if(w.kind==='pest')caughtBug(g,{x:nx,y:ny},angle,size,u,target);
  arm(g,img,joint(-4,-50),{x:nx,y:ny},true,w.kind==='bird');
  if(w.kind==='bird'){
    const wave=ease((u-.2)/.09)*(1-ease((u-.72)/.12));
    if(wave>.02){
      g.strokeStyle='rgba(250,232,168,'+(.61*wave)+')';g.lineWidth=1.55;
      g.beginPath();g.ellipse(nx-1,ny+1,8,10,0,187*radians,256*radians);g.stroke();
      g.beginPath();g.ellipse(nx-2,ny+.5,11,12.5,0,198*radians,251*radians);g.stroke();
    }
  }
  g.restore();return true;
}
function pose(p:Player,assets:Assets,time:number,inside:boolean) {
  const beat=p.stride*Math.PI*2,step=Math.floor(p.stride*4)%4;
  const pick=Math.sin(Math.PI*clamp(p.pickAge/.38));
  const stepping=p.walking||(p.threshold>0&&p.threshold<1);
  const img=assets.farmer(p.back,stepping ? (step===0?1:step===2?2:0) : 0);
  const height=inside ? 162+(p.y-402)*.16 : 106-pick*8-p.threshold*47;
  return {img,height,width:height*img.width/img.height,y:p.y-(stepping?Math.abs(Math.sin(beat))*3.7:Math.sin(time*2.2)*.65),
    angle:(stepping?Math.sin(beat)*2:-pick*8)*radians};
}
export function playerCovers(point:Point,p:Player,assets:Assets,time:number,inside=false):boolean {
  if(Math.abs(point.x-p.x)>90 || point.y>p.y+5) return false;
  const body=pose(p,assets,time,inside),dx=(point.x-p.x)*(p.flip?-1:1),dy=point.y-body.y;
  return assets.opaque(body.img,(dx*Math.cos(body.angle)+dy*Math.sin(body.angle))/body.width+.5,
    (-dx*Math.sin(body.angle)+dy*Math.cos(body.angle))/body.height+1,96);
}
export function drawMarker(g:CanvasRenderingContext2D,p:Player):void {
  const fade=p.walking?1:1-p.arrivalAge/.38;
  if(!Number.isFinite(p.markerAge)||fade<=0)return;
  for(let i=0;i<2;i++){
    const phase=(p.markerAge*1.3+i*.5)%1,r=9+20*phase;
    g.beginPath();g.ellipse(p.destination.x,p.destination.y,r,r*.45,0,0,Math.PI*2);
    g.strokeStyle='rgba(133,80,13,'+(.65*fade*(1-phase))+')';g.lineWidth=4;g.stroke();
    g.strokeStyle='rgba(255,219,92,'+(fade*(1-phase))+')';g.lineWidth=2.5;g.stroke();
  }
}
export function drawPlayer(g:CanvasRenderingContext2D,assets:Assets,p:Player,time:number,inside=false):void{
  const shadow=1-p.threshold*.48;
  ellipse(g,p.x,p.y,22*shadow,6*shadow,'rgba(74,61,29,.27)');
  if(careActor(g,assets,p))return;
  const body=pose(p,assets,time,inside);
  g.save();g.translate(p.x,body.y);g.scale(p.flip?-1:1,1);g.rotate(body.angle);
  g.drawImage(body.img,-body.width/2,-body.height,body.width,body.height);g.restore();
}
