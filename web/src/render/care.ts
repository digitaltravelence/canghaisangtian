import type { Farm } from '../model/farm.js';
import type { Plot,CareKind } from '../model/types.js';
import type { Player,Point } from '../character/player.js';
import type { Fleet } from '../automation/fleet.js';
import { bed,rect } from './terrain.js';
import { flyingBird } from './ambient.js';
import {plate,label,line,ellipse,ease} from './drawing.js';

const drop=new Path2D('M12 1 C10 7 3 13 3 17 C3 27 20 27 21 17 C21 12 15 7 12 1 Z');
const wing=new Path2D('M1 7 L13 12 L20 7 L18 16 L11 21 L6 18 Z');
function icon(g:CanvasRenderingContext2D,kind:CareKind,x:number,y:number){
  g.save();g.translate(x,y);g.lineCap='round';g.lineWidth=1.7;g.strokeStyle='#4d5238';
  if(kind==='water'){
    g.fillStyle='#60b9d1';g.fill(drop);g.stroke(drop);g.beginPath();g.arc(11,16,5,1.4,3.1);g.strokeStyle='#d0f5f6';g.stroke();
  } else if(kind==='pest'){
    for(let i=0;i<3;i++){line(g,7,11+i*4,3,13+i*4,'#4d5238',1.7);line(g,16,11+i*4,21,13+i*4,'#4d5238',1.7);}
    ellipse(g,12,15.5,6,7.5,'#9aba49');g.stroke();line(g,12,9,12,21,'#4d5238');
    ellipse(g,12,7.5,4.5,3.5,'#536037');line(g,9,6,6,3,'#536037');line(g,15,6,18,3,'#536037');
  }else{
    g.fillStyle='#a78b66';g.fill(wing);g.stroke(wing);ellipse(g,18,9.5,4,4.5,'#667483');
    g.fillStyle='#d79a42';g.fill(new Path2D('M21 8 L26 10 L21 12 Z'));ellipse(g,19,8,1,1,'#362e27');
  }
  g.restore();
}
const verbs={water:'浇水',pest:'除虫',bird:'赶鸟',none:''};
function bubble(g:CanvasRenderingContext2D,b:Point,p:Plot){
  const x=b.x-39,y=b.y-79,urgent=p.finalCareWarning,water=p.careAlert==='water';
  const rim=urgent?'#9c3b24':p.severeCareRisk?'#af5728':water?'#34748a':'#82592c',paper=urgent?'#ffe2b8':'#fff5d5';
  if(water&&!p.careLesson){plate(g,b.x-13,y+9,26,28,paper,rim,9);icon(g,'water',b.x-12,y+10);return;}
  g.beginPath();g.moveTo(x+33,y+35);g.lineTo(x+39,y+44);g.lineTo(x+45,y+35);g.closePath();
  g.fillStyle=paper;g.fill();g.strokeStyle=rim;g.lineWidth=1.8;g.stroke();
  plate(g,x,y,78,37,paper,rim,8);icon(g,p.careAlert,x+5,y+5);label(g,verbs[p.careAlert],x+52,y+11,rim,15);
  const seconds=Math.max(1,Math.ceil(10-p.alertSeconds));
  const text=p.careLesson?'练习':water?'按需':p.careThreat===100?'将绝收':urgent?'急警'+seconds+'秒':p.careThreat>0?'将减 '+p.careThreat+'%':(p.severeCareRisk?'重警':'')+seconds+'秒';
  label(g,text,x+50,y+27,rim,11);
}
export function careAt(pos:Point,farm:Farm,now:number):number{
  for(let i=35;i>=0;i--){
    const p=farm.state.plots[i];if(p.careAlert==='none'||p.cropId<0||p.careOwner>0||p.careExecuting||farm.left(i,now)===0)continue;
    const b=bed(i),water=p.careAlert==='water'&&!p.careLesson;
    if(water?rect(pos,b.x-14,b.y-71,28,31):rect(pos,b.x-39,b.y-79,78,44))return i;
  }
  return -1;
}
export function drawCare(g:CanvasRenderingContext2D,farm:Farm,player:Player,fleet:Fleet,t:number,now:number){
  for(let i=0;i<36;i++){
    const p=farm.state.plots[i];if(p.careAlert==='none'||p.cropId<0||farm.left(i,now)===0)continue;
    const b=bed(i),action=player.action;
    const manual=action?.kind===p.careAlert && Math.abs(action.target.x-b.x)<1&&Math.abs(action.target.y-b.y)<1;
    let progress=manual&&action?Math.min(1,action.age/action.duration):0;
    if(p.careAlert==='bird'){
      if(!manual&&p.careOwner>0){
        const d=fleet.drones.find(d=>d.plot===i&&d.phase==='work');
        if(d)progress=Math.min(1,d.age/d.spec.workSeconds);
      }
      for(let k=0;k<2;k++){
        const phase=t*2.4+i*.71+k*Math.PI,alert=ease((progress-.26)/.3);
        const flee=ease((progress-.53-k*.06)/.43),scale=(k===0?1.08:.9)*(1-ease((progress-.76-k*.03)/.23));
        if(scale>.018)flyingBird(g,b.x+Math.cos(phase)*(35-k*5)+(k===0?1:-1)*(alert*5+flee*(66+k*9)),b.y-24-k*4+Math.sin(phase)*5-alert*9-flee*(44+k*12),flee>.06?k===0:Math.sin(phase)<0,scale,Math.sin(phase*4+alert*3+flee*12));
      }
    }
    if(p.careOwner>0){g.save();g.translate(b.x+18,b.y-13);g.scale(.58,.58);icon(g,p.careAlert,0,0);g.restore();}
    else if(!manual)bubble(g,b,p);
    else{
      const x=b.x+(player.x<b.x?9:-72),y=b.y+17;
      plate(g,x,y,63,22,'#32412e','#d1bf84');label(g,verbs[p.careAlert]+'中',x+31.5,y+9,'#fff3d2',12);
      g.fillStyle='#89937a';g.fillRect(x+7,y+17,49,2);g.fillStyle='#e3c87f';g.fillRect(x+7,y+17,49*progress,2);
    }
  }
}
