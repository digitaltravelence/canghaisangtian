import { context,surface } from '../resources/assets.js';

// Keep the painted base as the fallback on devices without transferable canvases.
export class Motion {
  private worker:Worker|null=null;
  private busy=false;
  private lastRequest=-Infinity;
  private interval=1/25;
  private requestedAt=0;
  private bitmap:ImageBitmap|null=null;
  time=0;
  constructor(base:HTMLCanvasElement,mask:HTMLImageElement) {
    if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||
       typeof OffscreenCanvas.prototype.transferToImageBitmap!=='function')return;
    try{
      const node=surface(mask.width,mask.height),ctx=context(node,true);ctx.drawImage(mask,0,0);
      const maskData=ctx.getImageData(0,0,node.width,node.height);
      const map=context(base).getImageData(0,0,base.width,base.height);
      this.worker=new Worker(new URL('./motion.worker.ts',import.meta.url),{type:'module'});
      this.worker.onmessage=(event:MessageEvent<{bitmap:ImageBitmap;time:number}>)=>{
        this.bitmap?.close();this.bitmap=event.data.bitmap;this.time=event.data.time;this.busy=false;
        const elapsed=(performance.now()-this.requestedAt)/1000;
        this.interval=Math.min(.20,Math.max(1/30,this.interval*.85+elapsed*.15));
      };
      this.worker.onerror=()=>this.dispose();
      this.worker.postMessage({type:'init',map,mask:maskData},[map.data.buffer,maskData.data.buffer]);
    }catch {this.dispose();}
  }
  draw(g:CanvasRenderingContext2D,base:HTMLCanvasElement,t:number):void{
    if(this.worker && !this.busy && (t<this.lastRequest||t-this.lastRequest>=this.interval)){
      this.busy=true;this.lastRequest=t;this.requestedAt=performance.now();this.worker.postMessage({type:'frame',time:t});
    }
    g.drawImage(this.bitmap??base,0,0);
  }
  dispose():void {this.worker?.terminate();this.worker=null;this.bitmap?.close();this.bitmap=null;this.busy=false;}
}
