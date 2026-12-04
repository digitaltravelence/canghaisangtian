import { context, surface } from '../resources/assets.js';
import { HarborSea } from './motion-water.js';
import { drawHarborFountain } from './harbor-fountain.js';

export class Motion {
  private worker:Worker|null=null;
  private busy=false;
  private lastRequest=-Infinity;
  private interval=1/25;
  private requestedAt=0;
  private bitmap:ImageBitmap|null=null;
  private fallback?:{sea:HarborSea; canvas:HTMLCanvasElement; g:CanvasRenderingContext2D};

  constructor(private readonly base:HTMLCanvasElement,private readonly mask:HTMLImageElement) {
    if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||
       typeof OffscreenCanvas.prototype.transferToImageBitmap!=='function'){
      this.startFallback();
      return;
    }
    try{
      const {map,maskData}=this.readWater();
      this.worker=new Worker(new URL('./motion.worker.ts',import.meta.url),{type:'module'});
      this.worker.onmessage=(event:MessageEvent<{bitmap:ImageBitmap}>)=>{
        this.bitmap?.close();this.bitmap=event.data.bitmap;this.busy=false;
        const elapsed=(performance.now()-this.requestedAt)/1000;
        this.interval=Math.min(.20,Math.max(1/30,this.interval*.85+elapsed*.15));
      };
      this.worker.onerror=()=>this.startFallback();
      this.worker.postMessage({type:'init',map,mask:maskData},[map.data.buffer,maskData.data.buffer]);
    }catch {this.startFallback();}
  }
  private readWater(){
    const node=surface(this.mask.width,this.mask.height),ctx=context(node,true);
    ctx.drawImage(this.mask,0,0);
    return {
      map:context(this.base).getImageData(0,0,this.base.width,this.base.height),
      maskData:ctx.getImageData(0,0,node.width,node.height)
    };
  }
  private startFallback():void{
    this.dispose();
    try{
      const {map,maskData}=this.readWater();
      const canvas=surface(map.width,map.height);
      this.fallback={sea:new HarborSea(map,maskData),canvas,g:context(canvas)};
      this.lastRequest=-Infinity;this.interval=1/18;
    }catch{
      // Browsers that block canvas pixel access can still draw the harbor and its fountain.
      this.fallback=undefined;
    }
  }
  draw(g:CanvasRenderingContext2D,base:HTMLCanvasElement,t:number):void{
    if(!this.busy&&(t<this.lastRequest||t-this.lastRequest>=this.interval)){
      this.lastRequest=t;
      if(this.worker){
        this.busy=true;this.requestedAt=performance.now();
        this.worker.postMessage({type:'frame',time:t});
      }else if(this.fallback){
        const started=performance.now();
        this.fallback.g.putImageData(this.fallback.sea.frame(t),0,0);
        this.interval=Math.max(1/18,(performance.now()-started)/1000*2);
      }
    }
    g.drawImage(this.bitmap??this.fallback?.canvas??base,0,0);
    drawHarborFountain(g,t);
  }
  dispose():void {
    this.worker?.terminate();this.worker=null;
    this.bitmap?.close();this.bitmap=null;this.busy=false;this.fallback=undefined;
  }
}
