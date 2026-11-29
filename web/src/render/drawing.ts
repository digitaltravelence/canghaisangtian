import type { Point } from '../character/player.js';

export function ellipse(g:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,color:string):void {
  if(rx<=0 || ry<=0) return;
  g.fillStyle=color; g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2); g.fill();
}
export function plate(g:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,
                      fill:string,edge:string,radius=6):void {
  g.beginPath(); const r=Math.min(radius,w/2,h/2);
  g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath();
  g.fillStyle=fill;g.fill();g.strokeStyle=edge;g.lineWidth=1.5;g.stroke();
}
export const labelFont=(size:number)=>'bold '+size+'px "Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif';
export function label(g:CanvasRenderingContext2D,text:string,x:number,y:number,color:string,size:number):void {
  g.fillStyle=color;g.font=labelFont(size);
  g.textAlign='center';g.textBaseline='middle';g.fillText(text,x,y);
}
export function sign(g:CanvasRenderingContext2D,text:string,cx:number,y:number,face='#3b462f'):void {
  const h=27,w=text.length*18+25,x=cx-w/2;
  plate(g,x,y+2,w,h,'rgba(46,34,22,.5)','rgba(46,34,22,.5)',5);
  plate(g,x,y,w,h,face,'#dbb579',5);
  ellipse(g,x+6.5,y+h/2,1.5,1.5,'#dbb579'); ellipse(g,x+w-6.5,y+h/2,1.5,1.5,'#dbb579');
  label(g,text,cx,y+h/2,'#fff3d2',18);
}
export function line(g:CanvasRenderingContext2D,x:number,y:number,x2:number,y2:number,color:string,width=1):void {
  g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();
}
export function fit(g:CanvasRenderingContext2D,img:HTMLCanvasElement,x:number,y:number,w:number,h:number):void {
  const scale=Math.min(w/img.width,h/img.height),dw=img.width*scale,dh=img.height*scale;
  g.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
// Canvas equivalent of GDI's three-corner DrawImage overload.
export function parallelogram(g:CanvasRenderingContext2D,image:CanvasImageSource,
    sx:number,sy:number,sw:number,sh:number,tl:Point,tr:Point,bl:Point):void {
  g.save();
  g.transform((tr.x-tl.x)/sw,(tr.y-tl.y)/sw,(bl.x-tl.x)/sh,(bl.y-tl.y)/sh,tl.x,tl.y);
  g.drawImage(image,sx,sy,sw,sh,0,0,sw,sh);
  g.restore();
}
export const clamp=(n:number,low=0,high=1)=>Math.min(high,Math.max(low,n));
export function ease(n:number):number {const t=clamp(n);return t*t*(3-2*t);}
export function spark(g:CanvasRenderingContext2D,x:number,y:number,r:number,color:string):void{
  g.fillStyle=color;g.beginPath();g.moveTo(x,y-r*1.6);
  g.lineTo(x+r*.32,y-r*.25);g.lineTo(x+r,y);g.lineTo(x+r*.32,y+r*.25);g.lineTo(x,y+r*1.6);
  g.lineTo(x-r*.32,y+r*.25);g.lineTo(x-r,y);g.lineTo(x-r*.32,y-r*.25);g.closePath();g.fill();
}
