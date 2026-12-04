import type { Assets } from '../resources/assets.js';
import { atlasFrames } from '../resources/atlas.js';
import { polygon } from './terrain.js';

// Coordinates in the original 316 × 468 standing pose. The resting arm stays
// in the body painting. Only the arm on the field side is articulated.
const [sx,sy,width,height]=atlasFrames.farmer[0];
const sleeve=polygon([135,225,146,225,155,232,162,244,164,256,161,272,155,285,151,292,
  151,300,144,305,133,301,114,298,101,303,96,299,95,289,98,277,101,271,106,269,
  111,250,119,239,126,232]);
const fist=polygon([104,295,112,290,123,290,138,294,146,297,143,306,140,314,144,323,
  146,334,144,343,138,349,130,354,120,355,108,353,100,347,97,339,99,323,102,313]);
const body=new Path2D();
body.rect(0,0,width,height);
body.addPath(polygon([217,225,228,234,238,251,248,267,250,278,245,286,249,297,255,310,
  256,329,251,339,242,345,227,345,225,316,224,288,222,273]));
const bib=polygon([217,240,228,254,232,292,231,337,217,344,212,306]);
const beats=[[0,0],[.12,0],[.25,.37],[.37,1],[.49,.52],[.61,.96],[.72,.46],[.9,0],[1,0]] as const;
const rad=Math.PI/180;
const upperLength=Math.hypot(16,59),foreLength=Math.hypot(1,44);
const upperRest=Math.atan2(16,59),foreRest=Math.atan2(1,44);

function liftAt(u:number){
  for(let i=1;i<beats.length;i++){
    const [end,b]=beats[i];
    if(u<=end){
      const [start,a]=beats[i-1],t=(u-start)/(end-start);
      return a+(b-a)*t*t*(3-2*t);
    }
  }
  return 0;
}

function kerchief(g:CanvasRenderingContext2D,x:number,y:number,lift:number,u:number){
  const flap=Math.sin(Math.PI*7*u)*lift;
  g.save();g.translate(x,y);
  g.lineJoin='round';g.lineCap='round';
  g.beginPath();g.moveTo(-2,2);g.lineTo(17,5);
  g.quadraticCurveTo(29,13-10*flap,37+18*lift,13-14*flap);
  g.lineTo(28+24*lift,45-20*flap);g.quadraticCurveTo(20,42,10,34);g.closePath();
  g.fillStyle='#cc5639';g.fill();g.lineWidth=2.8;g.strokeStyle='#683721';g.stroke();
  g.beginPath();g.moveTo(10,30);g.quadraticCurveTo(21,39-8*flap,28+23*lift,40-19*flap);
  g.strokeStyle='#ffcf83';g.stroke();
  g.beginPath();g.moveTo(3,5);g.quadraticCurveTo(12,11,22,26-8*flap);
  g.strokeStyle='#963c30';g.stroke();g.restore();
}

function paintedPart(g:CanvasRenderingContext2D,sheet:HTMLImageElement,cut:Path2D){
  g.save();g.clip(cut);
  g.drawImage(sheet,sx,sy,width,height,0,0,width,height);g.restore();
}

export function drawBirdWave(g:CanvasRenderingContext2D,assets:Assets,x:number,y:number,flip:boolean,u:number){
  const lift=liftAt(u),upper=(14+62*lift)*rad,fore=(9+120*lift)*rad;
  const sheet=assets.image('farmer'),scale=106/height;
  g.save();g.translate(x,y);g.scale(flip?-scale:scale,scale);
  g.rotate(3.4*rad*lift);g.translate(-width/2,-height);
  g.save();g.translate(220,244);
  // Constant foreshortening for the far arm. From shoulder to hand, only
  // rotations and fixed bone lengths are used, even at the top of the swing.
  g.scale(.82,.82);
  g.save();g.rotate(-upper);g.translate(0,upperLength);g.rotate(upper-fore);
  g.save();g.translate(0,foreLength);g.rotate(fore);
  kerchief(g,0,0,lift,u);g.restore();
  g.rotate(foreRest);g.scale(-1,1);g.translate(-123,-296);
  paintedPart(g,sheet,fist);g.restore();
  g.rotate(upperRest-upper);g.scale(-1,1);g.translate(-139,-237);
  paintedPart(g,sheet,sleeve);g.restore();
  g.fillStyle='#435b5e';g.fill(bib);
  g.clip(body,'evenodd');g.drawImage(sheet,sx,sy,width,height,0,0,width,height);g.restore();
}
