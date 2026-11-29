import {context,surface} from '../resources/assets.js';
import {shopOutlines} from './terrain.js';
import {clamp,ease} from './drawing.js';

// Sample the two painted panels around their hinges. The gap shows the actual farmhouse interior.
export class FarmDoor {
  private readonly frames: HTMLCanvasElement[]=[];
  constructor(farm:HTMLCanvasElement,house:HTMLCanvasElement){
    const w=38,h=59,ox=241,oy=146;
    const sample=context(surface(w,h),true);
    sample.drawImage(farm,ox,oy,w,h,0,0,w,h);
    const wood=sample.getImageData(0,0,w,h).data;
    sample.imageSmoothingQuality='high';
    sample.drawImage(house,395,111,300,478,0,0,w,h);
    const room=sample.getImageData(0,0,w,h).data;
    const doorway=shopOutlines.find(s=>s.id==='home')!.shape;
    const mask=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)
      mask[y*w+x]=sample.isPointInPath(doorway,ox+x+.5,oy+y+.5)?1:0;
    for(let i=0;i<23;i++){
      const canvas=surface(w,h),g=context(canvas);
      const image=g.createImageData(w,h),pixels=image.data;
      const angle=1.45*ease(i/22),cos=Math.cos(angle),sin=Math.sin(angle);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const target=y*w+x;
        if(!mask[target])continue;
        const wx=ox+x+.5,wy=oy+y+.5;
        const left=wx<262.5,hinge=left?243:277,dir=left?1:-1,width=Math.abs(262.5-hinge);
        const u=(wx-hinge)*dir/width,divisor=cos-.26*sin*u,across=divisor>0?u/divisor:2;
        let source=room,index=target,light=.36+.30*y/h;
        if(across>=0&&across<=1){
          const sx=Math.floor(hinge+dir*across*width)-ox,sy=Math.floor(173+(wy-173)*(1+.26*sin*across))-oy;
          if(sx>=0&&sx<w&&sy>=0&&sy<h&&mask[sy*w+sx]){
            source=wood;index=sy*w+sx;light=1-sin*(left?.30:.43);
          }
        }
        for(let c=0;c<3;c++)pixels[target*4+c]=Math.floor(source[index*4+c]*light);
        pixels[target*4+3]=255;
      }
      g.putImageData(image,0,0);this.frames.push(canvas);
    }
  }
  draw(g:CanvasRenderingContext2D,age:number):void{
    const i=Math.round(clamp(age/.78)*22);
    if(i>0)g.drawImage(this.frames[i],241,146);
  }
}
