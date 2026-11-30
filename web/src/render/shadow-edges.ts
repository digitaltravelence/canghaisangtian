import {farmGust} from './foliage.js';

interface RimPixel {
  index:number; x:number; y:number; dx:number; dy:number; receive:number; flex:number;
}

interface Rim {
  pixels:RimPixel[]; maxAngle:number; phase:number; period:number; delay:number;
}

export class ShadowEdges {
  private readonly original:Uint8ClampedArray;
  private readonly coverage:Uint8Array;
  private readonly rims:Rim[]=[];

  constructor(readonly frame:ImageData,mask:ImageData){
    const {width,height}=frame;
    this.original=frame.data.slice();
    const coverage=this.coverage=new Uint8Array(width*height);
    const eligible=new Uint8Array(coverage.length);
    for(let i=0;i<coverage.length;i++)coverage[i]=mask.data[i*4];
    // The matte marks only tips that meet the open lawn. Keep the dark face of
    // each tip fixed too, even if a future matte admits part of a broad shadow.
    for(let y=4;y<height-4;y++)for(let x=4;x<width-4;x++){
      const i=y*width+x;
      if(coverage[i]<235 && mask.data[i*4+1]*mask.data[i*4+2]>.05*255*255)eligible[i]=1;
    }
    const neighbors=[-width-1,-width,-width+1,-1,1,width-1,width,width+1];
    for(let i=0;i<eligible.length;i++){
      if(!eligible[i])continue;
      const component=[i];
      eligible[i]=0;
      for(let k=0;k<component.length;k++)for(const step of neighbors){
        const next=component[k]+step;
        if(eligible[next]){eligible[next]=0;component.push(next);}
      }
      if(component.length>=7)this.addRim(component,mask);
    }
  }

  private addRim(indices:number[],mask:ImageData){
    const width=this.frame.width,opacity=this.coverage;
    let left=width,right=0,top=this.frame.height,bottom=0;
    let px=0,py=0,nx=0,ny=0,weightSum=0;
    const pixels:RimPixel[]=[];
    for(const i of indices){
      const x=i%width,y=Math.floor(i/width);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      const receive=mask.data[i*4+1]/255,flex=mask.data[i*4+2]/255;
      const gx=opacity[i+2]-opacity[i-2],gy=opacity[i+2*width]-opacity[i-2*width];
      const gradient=Math.hypot(gx,gy);
      if(gradient<2)continue;
      const weight=receive*flex*gradient;
      px+=weight*x;py+=weight*y;weightSum+=weight;
      nx+=receive*flex*gx;ny+=receive*flex*gy;
      pixels.push({index:i,x,y,dx:0,dy:0,receive,flex});
    }
    // A merged stretch of canopy has no single petiole to swing from.
    if(weightSum===0 || Math.max(right-left,bottom-top)>40)return;
    px/=weightSum;py/=weightSum;
    const normal=Math.hypot(nx,ny);
    if(normal<1)return;
    nx/=normal;ny/=normal;
    const seed=(Math.imul(Math.round(px),73856093)^Math.imul(Math.round(py),19349663))>>>0;
    const phase=(seed%1021)/1021,period=1.65+((seed>>>10)%97)*.011;
    const side=(seed&1)?1:-1;
    // Place the hinge on the shaded side of the painted rim. A small offset
    // toward one shoulder lets the opposite corner swing further.
    const arm=8+.24*Math.max(right-left,bottom-top);
    px+=arm*(nx-.36*side*ny);py+=arm*(ny+.36*side*nx);
    let radius=1;
    for(const p of pixels){
      p.dx=p.x-px;p.dy=p.y-py;
      radius=Math.max(radius,Math.hypot(p.dx,p.dy));
    }
    this.rims.push({pixels,maxAngle:side*Math.min(.32,3.65/radius),phase,period,delay:px*.003+py*.002});
  }

  paint(t:number){
    const {width,data}=this.frame,opacity=this.coverage;
    const onset=Math.min(1,Math.max(0,t/.65));
    for(const rim of this.rims){
      // Each painted tip leans, recoils and rests. Its entire short arc uses
      // the same angle, so phase never travels along the contour like a wave.
      const beat=(t+.075*Math.sin(t*.91+rim.phase*6))/rim.period+rim.phase;
      const u=Math.min(1,(beat-Math.floor(beat))/.83);
      const swing=u<1?Math.sin(Math.PI*u)*Math.sin(1.85*Math.PI*u):0;
      const angle=onset*rim.maxAngle*(.80+.20*farmGust(t-rim.delay))*swing;
      const c=Math.cos(angle)-1,s=Math.sin(angle);
      for(const p of rim.pixels){
        const x=p.x+p.flex*(c*p.dx+s*p.dy),y=p.y+p.flex*(c*p.dy-s*p.dx);
        const ix=Math.floor(x),iy=Math.floor(y),sample=iy*width+ix,fx=x-ix,fy=y-iy;
        const upper=opacity[sample]+fx*(opacity[sample+1]-opacity[sample]);
        const lower=opacity[sample+width]+fx*(opacity[sample+width+1]-opacity[sample+width]);
        // Read light from the moving edge, but pigment from the same grass pixel.
        const light=(opacity[p.index]-upper-fy*(lower-upper))*p.receive/255;
        const dest=p.index*4;
        data[dest]=this.original[dest]+100*light;
        data[dest+1]=this.original[dest+1]+63*light;
        data[dest+2]=this.original[dest+2]-8*light;
      }
    }
  }
}
