// The two currents move the painted caustics at different rates. Finer capillary
// waves carry little sun reflections continuously across the surface above them.
const STEP=5;
const TILE_W=256,TILE_H=128;
const speeds=[0,.96,1.48];

function reflectionTile():Uint8Array {
  const tile=new Uint8Array(TILE_W*TILE_H);
  for(let y=0;y<TILE_H;y++)for(let x=0;x<TILE_W;x++){
    const u=x*2*Math.PI/TILE_W,v=y*2*Math.PI/TILE_H;
    const slope=.51*Math.sin(2*u+8*v+1.2*Math.sin(u+2*v))+
      .32*Math.sin(-3*u+5*v+.92*Math.sin(2*u-v))+
      .17*Math.sin(7*u+11*v+.65*Math.sin(2*u+v));
    const sunFacing=Math.max(0,(slope-.32)/.68);
    tile[y*TILE_W+x]=Math.min(255,255*sunFacing*sunFacing);
  }
  return tile;
}

const glints=reflectionTile();

function reflectedSun(u:number,v:number):number {
  const x=Math.floor(u),y=Math.floor(v),fx=u-x,fy=v-y;
  const left=x&(TILE_W-1),right=(x+1)&(TILE_W-1);
  const row=(y&(TILE_H-1))*TILE_W,next=((y+1)&(TILE_H-1))*TILE_W;
  const top=glints[row+left]+(glints[row+right]-glints[row+left])*fx;
  const bottom=glints[next+left]+(glints[next+right]-glints[next+left])*fx;
  return (top+(bottom-top)*fy)/255;
}

function blend(a:number,b:number,f:number):number {
  return (((((a&0xff00ff)*(16-f)+(b&0xff00ff)*f)>>>4)&0xff00ff)|
    ((((a&0xff00)*(16-f)+(b&0xff00)*f)>>>4)&0xff00));
}

export class HarborSea {
  private readonly original:Uint32Array;
  private readonly output:ImageData;
  private readonly pixels:Uint32Array;
  private readonly width:number;
  private readonly height:number;
  private readonly columns:number;
  private readonly moving:number[]=[];
  private readonly cells:number[]=[];
  private readonly kind:Uint8Array;
  private readonly weight:Float32Array;
  private readonly phase:Float32Array[];
  private readonly clocks=new Float32Array(12);
  private readonly offsetX:Float32Array;
  private readonly offsetY:Float32Array;
  private readonly reflected:Float32Array;
  private readonly facet:Float32Array;
  private readonly shiftX:Float32Array;
  private readonly shiftY:Float32Array;
  private readonly projectedY:Float32Array;

  constructor(map:ImageData,mask:ImageData){
    this.width=map.width;this.height=map.height;this.columns=mask.width;
    this.original=new Uint32Array(map.data.buffer,map.data.byteOffset,map.data.length/4);
    this.output=new ImageData(new Uint8ClampedArray(map.data),map.width,map.height);
    this.pixels=new Uint32Array(this.output.data.buffer);
    const count=mask.width*mask.height;
    this.kind=new Uint8Array(count);this.weight=new Float32Array(count);
    this.phase=Array.from({length:6},()=>new Float32Array(count));
    this.offsetX=new Float32Array(count);this.offsetY=new Float32Array(count);
    this.reflected=new Float32Array(count);this.facet=new Float32Array(count);
    this.shiftX=Float32Array.from({length:map.height},(_,y)=>y*.17+3*Math.sin(y*.041));
    this.shiftY=Float32Array.from({length:map.width},(_,x)=>2.8*Math.sin(x*.022)+1.7*Math.sin(x*.049));
    this.projectedY=Float32Array.from({length:map.height},(_,y)=>y*1.62-.00057*(y-240)*(y-240));
    for(let i=0;i<count;i++){
      const k=mask.data[i*4];
      if(!k)continue;
      const x=i%mask.width*STEP,y=Math.floor(i/mask.width)*STEP;
      const near=Math.max(0,Math.min(1,(y-280)/440));
      this.kind[i]=k;
      this.weight[i]=mask.data[i*4+1]/255*(k===1?.70:.76+.24*near);
      const waveY=k===1?y*1.48:y-.00044*(y-280)*(y-280);
      const angles=[
        -waveY*.154+x*.048+1.52*Math.sin(x*.023),
        -waveY*.119-x*.061+1.85*Math.sin(y*.047+x*.019),
        -waveY*.035+x*.015
      ];
      for(let j=0;j<angles.length;j++){
        this.phase[j*2][i]=Math.sin(angles[j]);
        this.phase[j*2+1][i]=Math.cos(angles[j]);
      }
      this.moving.push(i);
    }
    for(let y=0;y<map.height;y+=STEP)for(let x=0;x<map.width;x+=STEP){
      const i=y/STEP*mask.width+x/STEP;
      if(this.kind[i]||this.kind[i+1]||this.kind[i+mask.width]||this.kind[i+mask.width+1])this.cells.push(i);
    }
  }

  private waves(t:number):void{
    for(let k=1;k<=2;k++){
      const elapsed=t*speeds[k],j=(k-1)*6;
      const angles=[elapsed,elapsed*1.36+.9,elapsed*.41+1.7];
      for(let n=0;n<3;n++){
        this.clocks[j+2*n]=Math.sin(angles[n]);this.clocks[j+2*n+1]=Math.cos(angles[n]);
      }
    }
    for(const i of this.moving){
      const k=this.kind[i],j=(k-1)*6,amount=this.weight[i];
      const a=this.clocks[j]*this.phase[1][i]+this.clocks[j+1]*this.phase[0][i];
      const b=this.clocks[j+2]*this.phase[3][i]+this.clocks[j+3]*this.phase[2][i];
      const swell=this.clocks[j+4]*this.phase[5][i]+this.clocks[j+5]*this.phase[4][i];
      this.offsetX[i]=(a+.55*b+.36*swell)*(k===1?.78:2.65)*amount;
      this.offsetY[i]=(b-.4*a+.3*swell)*(k===1?.34:1.24)*amount;
      const crest=Math.max(0,.57*a+.43*b-.20);
      this.reflected[i]=crest*crest*.25*amount;
      this.facet[i]=(.69+.28*swell+.12*a)*amount;
    }
  }

  private sample(x:number,y:number):number{
    const u=Math.max(0,Math.min(this.width-1,x)),v=Math.max(0,Math.min(this.height-1,y));
    const ix=Math.floor(u),iy=Math.floor(v),p=iy*this.width+ix;
    const right=ix===this.width-1?p:p+1,down=iy===this.height-1?0:this.width;
    const fx=Math.floor((u-ix)*16),fy=Math.floor((v-iy)*16),src=this.original;
    return blend(blend(src[p],src[right],fx),blend(src[p+down],src[right+down],fx),fy);
  }

  frame(t:number):ImageData{
    this.waves(t);
    const columns=this.columns;
    for(const i of this.cells){
      const px=i%columns*STEP,py=Math.floor(i/columns)*STEP;
      const bottom=i+columns;
      for(let row=0;row<STEP;row++){
        const v=row/STEP,y=py+row;
        let dx=this.offsetX[i]+(this.offsetX[bottom]-this.offsetX[i])*v;
        let dy=this.offsetY[i]+(this.offsetY[bottom]-this.offsetY[i])*v;
        let sheen=this.reflected[i]+(this.reflected[bottom]-this.reflected[i])*v;
        let shine=this.facet[i]+(this.facet[bottom]-this.facet[i])*v;
        const sx=(this.offsetX[i+1]+(this.offsetX[bottom+1]-this.offsetX[i+1])*v-dx)/STEP;
        const sy=(this.offsetY[i+1]+(this.offsetY[bottom+1]-this.offsetY[i+1])*v-dy)/STEP;
        const ss=(this.reflected[i+1]+(this.reflected[bottom+1]-this.reflected[i+1])*v-sheen)/STEP;
        const sf=(this.facet[i+1]+(this.facet[bottom+1]-this.facet[i+1])*v-shine)/STEP;
        const u=this.shiftX[y]-t*13.4,vy=this.projectedY[y]-t*5.8;
        for(let col=0;col<STEP;col++,dx+=sx,dy+=sy,sheen+=ss,shine+=sf){
          const x=px+col,color=this.sample(x+dx,y+dy);
          const light=Math.min(1,sheen+shine*reflectedSun(x+u,vy+this.shiftY[x]));
          const r=color&255,g=color>>>8&255,b=color>>>16&255;
          this.pixels[y*this.width+x]=0xff000000|
            (r+(255-r)*light)|((g+(255-g)*light)<<8)|((b+(251-b)*light)<<16);
        }
      }
    }
    return this.output;
  }
}
