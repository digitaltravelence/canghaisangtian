// Warp only the painted parts identified by the original five-pixel material masks.
// This worker owns its pixel buffers. The UI requests one frame at a time.
export {};
interface Init {type:'init';map:ImageData;mask:ImageData}
interface Frame {type:'frame';time:number}
const workerScope = self as unknown as {
  onmessage: ((e:MessageEvent<Init|Frame>)=>void)|null;
  postMessage(message:unknown, transfer?:Transferable[]):void;
};
const W=1280,H=720,STEP=5,COLS=W/STEP+1;
const frequency=[0,.32,1.23,.48,1.08,5.3,3.8,1.65,2.7,1.12,2.8];
let original:Uint32Array,output:ImageData,canvas:OffscreenCanvas,g:OffscreenCanvasRenderingContext2D;
let kind:Uint8Array,sinA:Float32Array,cosA:Float32Array,sinB:Float32Array,cosB:Float32Array,depth:Float32Array;
let offsetX:Float32Array,offsetY:Float32Array,gain:Float32Array;
let moving:number[]=[], cells:number[]=[];
let cellFlags:Uint8Array;
const clocks=new Float32Array(44);
function init(map:ImageData,mask:ImageData) {
  original=new Uint32Array(map.data.buffer);output=new ImageData(new Uint8ClampedArray(map.data),W,H);
  canvas=new OffscreenCanvas(W,H);g=canvas.getContext('2d')!;
  const count=mask.width*mask.height;
  kind=new Uint8Array(count);cellFlags=new Uint8Array(count);
  [sinA,cosA,sinB,cosB,depth,offsetX,offsetY,gain]=Array.from({length:8},()=>new Float32Array(count));
  moving=[];cells=[];
  for(let i=0;i<count;i++){
    const k=mask.data[i*4],weight=mask.data[i*4+1]/255;
    if(!weight||!k)continue;
    kind[i]=k;
    const x=i%COLS*STEP,y=Math.floor(i/COLS)*STEP;
    let a:number,b:number;
    switch(k){
      case 1:a=-x*.002+y*.003;b=-x*.004-y*.009;break;
      case 3:a=-x*.009+y*.012;b=-x*.016-y*.006;break;
      case 2:a=-x*.013+y*.021;b=x*.026+y*.035;break;
      case 4:a=y*.035-x*.018;b=y*.053+x*.033;break;
      case 5:a=y*.12+x*.1;b=-x*.22+y*.08;break;
      case 6:a=.4;b=1;break;
      case 7:a=y*.105-x*.024;b=y*.065+x*.048;depth[i]=.40+.70*y/H;break;
      case 8:a=-x*.093+y*.025;b=-x*.053;depth[i]=Math.max(0,Math.min(1,(x-296)/44));break;
      case 9:a=0;b=1.1;depth[i]=(x-1170)/90;break;
      default:a=-y*.16;b=-y*.09+x*.05;
    }
    sinA[i]=Math.sin(a)*weight;cosA[i]=Math.cos(a)*weight;
    sinB[i]=Math.sin(b)*weight;cosB[i]=Math.cos(b)*weight;moving.push(i);
  }
  for(let y=0;y<H;y+=STEP)for(let x=0;x<W;x+=STEP){
    const i=y/STEP*COLS+x/STEP;
    for(const n of [i,i+1,i+COLS,i+COLS+1]){
      const k=kind[n];
      if(!k)continue;
      if(k!==3&&k!==6)cellFlags[i]|=1;
      if(k===3||k===5||k===6||k===7)cellFlags[i]|=2;
    }
    if(cellFlags[i])cells.push(i);
  }
}
function nodes(t:number) {
  for(let k=1;k<frequency.length;k++){
    const a=t*frequency[k],b=a*1.67+.8,j=k*4;
    clocks[j]=Math.sin(a);clocks[j+1]=Math.cos(a);clocks[j+2]=Math.sin(b);clocks[j+3]=Math.cos(b);
  }
  for(const i of moving){
    const k=kind[i],j=k*4;
    const a=clocks[j]*cosA[i]+clocks[j+1]*sinA[i],b=clocks[j+2]*cosB[i]+clocks[j+3]*sinB[i];
    let x=0,y=0,light=0;
    switch(k){
      case 1:x=13*a+3*b;y=.9*b;break;
      case 2:x=3.8*a+1.3*b;y=1.7*a-.65*b;break;
      case 3:light=12*a+4*b;break;
      case 4:x=3.1*a+1.1*b;y=1.3*b;break;
      case 5:x=1.6*a+b;y=3.4*a+1.7*b;light=38*a+14*b;break;
      case 6:light=11*a+5*b;break;
      case 7:x=(3.6*a+1.45*b)*depth[i];y=(1.85*b+.7*a)*depth[i];light=7*a+3*b;break;
      case 8:x=1.65*b*depth[i];y=(4.2*a+1.4*b)*depth[i];break;
      case 9:x=1.35*b;y=3.1*a+1.65*depth[i]*b;break;
      case 10:x=.6*b;y=2.8*a+1.1*b;break;
    }
    offsetX[i]=x;offsetY[i]=y;gain[i]=light;
  }
}
function blend(a:number,b:number,f:number):number{
  return (((((a&0xff00ff)*(16-f)+(b&0xff00ff)*f)>>>4)&0xff00ff) |
          ((((a&0xff00)*(16-f)+(b&0xff00)*f)>>>4)&0xff00));
}
function sample(x:number,y:number):number{
  const u=Math.max(0,Math.min(W-1,x)),s=Math.max(0,Math.min(H-1,y));
  const ix=Math.floor(u),iy=Math.floor(s),p=iy*W+ix;
  const right=ix===W-1?p:p+1,down=iy===H-1?0:W;
  const fu=Math.floor((u-ix)*16),fv=Math.floor((s-iy)*16);
  return blend(blend(original[p],original[right],fu),blend(original[p+down],original[right+down],fu),fv);
}
function shade(color:number,light:number):number{
  const scale=1+light/256;
  return (Math.min(255,(color&255)*scale)|0)|
    ((Math.min(255,((color>>>8)&255)*scale)|0)<<8)|
    ((Math.min(255,((color>>>16)&255)*scale)|0)<<16);
}
function frame(t:number){
  nodes(t); const dst=new Uint32Array(output.data.buffer);
  for(const i of cells){
    const px=(i%COLS)*STEP,py=Math.floor(i/COLS)*STEP;
    const warp=cellFlags[i]&1,tint=cellFlags[i]&2;
    for(let row=0;row<STEP;row++){
      const v=row/STEP,p=i+COLS;
      let lx=offsetX[i]+(offsetX[p]-offsetX[i])*v;
      let ly=offsetY[i]+(offsetY[p]-offsetY[i])*v;
      let light=gain[i]+(gain[p]-gain[i])*v;
      const dx=(offsetX[i+1]+(offsetX[p+1]-offsetX[i+1])*v-lx)/STEP;
      const dy=(offsetY[i+1]+(offsetY[p+1]-offsetY[i+1])*v-ly)/STEP;
      const dl=(gain[i+1]+(gain[p+1]-gain[i+1])*v-light)/STEP;
      for(let col=0;col<STEP;col++,lx+=dx,ly+=dy,light+=dl){
        const y=py+row,x=px+col,index=y*W+x;
        const color=warp?sample(x+lx,y+ly):original[index];
        dst[index]=(0xff000000|(tint?shade(color,light):color))>>>0;
      }
    }
  }
  g.putImageData(output,0,0);
  const bitmap=canvas.transferToImageBitmap();
  workerScope.postMessage({bitmap,time:t},[bitmap]);
}
workerScope.onmessage=({data})=>{if(data.type==='init')init(data.map,data.mask);else frame(data.time);};
