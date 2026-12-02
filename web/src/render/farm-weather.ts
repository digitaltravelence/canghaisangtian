import {Assets,context,surface} from '../resources/assets.js';
import {ShadowEdges} from './shadow-edges.js';


// Distant banks peek through the ridge. Higher clouds catch more direct sun.
// Each slot keeps the same art, size and height for its whole crossing.
const cloudBands=[
  {speed:1.85,spacing:183,origin:138,clouds:[
    {shape:1,offset:-17,y:49,w:116,h:26,alpha:.66},
    {shape:2,offset:7,y:51,w:90,h:33,alpha:.64},
    {shape:1,offset:14,y:46,w:134,h:25,alpha:.66},
    {shape:0,offset:-2,y:40,w:90,h:34,alpha:.70},
    {shape:2,offset:12,y:53,w:109,h:27,alpha:.63}]},
  {speed:3.25,spacing:216,origin:38,clouds:[
    {shape:1,offset:-22,y:0,w:178,h:53,alpha:.86},
    {shape:0,offset:-1,y:8,w:189,h:67,alpha:.96},
    {shape:2,offset:16,y:14,w:154,h:49,alpha:.89},
    {shape:1,offset:-4,y:18,w:184,h:43,alpha:.82},
    {shape:0,offset:17,y:-8,w:153,h:57,alpha:.91},
    {shape:2,offset:-11,y:7,w:194,h:55,alpha:.91}]}
] as const;

function cloudTravel(band:number,time:number){
  return time*cloudBands[band].speed;
}

export function cloudPass(time:number){
  return cloudBands.flatMap(({spacing,origin,clouds},band)=>{
    const result=[];
    const drift=origin+cloudTravel(band,time);
    const first=Math.floor((-drift-216)/spacing);
    const last=Math.ceil((1280-drift+22)/spacing);
    for(let slot=first;slot<=last;slot++){
      const index=(slot%clouds.length+clouds.length)%clouds.length;
      const cloud=clouds[index],x=slot*spacing+drift+cloud.offset;
      if(x+cloud.w>0 && x<1280)result.push({...cloud,x,slot,band});
    }
    return result;
  });
}

export class WindowClouds {
  private readonly atlas:HTMLImageElement;
  private readonly sky:HTMLCanvasElement;
  private readonly brush:CanvasRenderingContext2D;
  private readonly layers:CanvasPattern[];
  private firstVisit?:number;

  constructor(assets:Assets){
    this.atlas=assets.image('room-sky');
    // Four atlas rows: clear sky, distant clouds, near clouds, window mask.
    const width=this.atlas.width,height=this.atlas.height/4;
    this.sky=surface(width/2,height);
    this.brush=context(this.sky);
    this.layers=cloudBands.map((_,band)=>{
      const tile=surface(width,height);
      context(tile).drawImage(this.atlas,0,(band+1)*height,width,height,0,0,width,height);
      return this.brush.createPattern(tile,'repeat-x')!;
    });
  }

  draw(g:CanvasRenderingContext2D,time:number){
    this.firstVisit??=time;
    const elapsed=time-this.firstVisit;
    if(elapsed<=0)return;
    const {width,height}=this.sky,brush=this.brush;
    brush.drawImage(this.atlas,0,0,width,height,0,0,width,height);
    for(const [band,layer] of this.layers.entries()){
      const shift=cloudTravel(band,elapsed)%this.atlas.width;
      brush.save();
      brush.translate(shift,0);
      brush.fillStyle=layer;
      brush.fillRect(-shift,0,width,height);
      brush.restore();
    }
    brush.globalCompositeOperation='destination-in';
    brush.drawImage(this.atlas,0,3*height,width,height,0,0,width,height);
    brush.globalCompositeOperation='source-over';
    g.save();
    g.globalAlpha*=Math.min(1,elapsed/.8);
    g.drawImage(this.sky,72,128);
    g.restore();
  }
}

const shadowLeft=420,shadowTop=300;
class LeafShadows {
  private readonly canvas:HTMLCanvasElement;
  private readonly brush:CanvasRenderingContext2D;
  private readonly edges:ShadowEdges;
  private previous=-Infinity;

  constructor(base:HTMLCanvasElement,field:HTMLImageElement){
    const {width,height}=field;
    this.canvas=surface(width,height);
    this.brush=context(this.canvas,true);
    this.brush.drawImage(field,0,0);
    const mask=this.brush.getImageData(0,0,width,height);
    this.brush.drawImage(base,shadowLeft,shadowTop,width,height,0,0,width,height);
    this.edges=new ShadowEdges(this.brush.getImageData(0,0,width,height),mask);
  }

  draw(g:CanvasRenderingContext2D,time:number){
    if(time<this.previous || time-this.previous>=1/30){
      this.previous=time;
      this.edges.paint(time);
      this.brush.putImageData(this.edges.frame,0,0);
    }
    g.drawImage(this.canvas,shadowLeft,shadowTop);
  }
}

export class FarmWeather {
  private readonly clouds:HTMLImageElement;
  private readonly window:HTMLImageElement;
  private readonly sky:HTMLCanvasElement;
  private readonly brush:CanvasRenderingContext2D;
  private readonly shadows:LeafShadows;

  constructor(assets:Assets,base:HTMLCanvasElement){
    this.clouds=assets.image('farm-clouds');
    this.window=assets.image('farm-sky-window');
    this.sky=surface(this.window.width,this.window.height);
    this.brush=context(this.sky);
    this.shadows=new LeafShadows(base,assets.image('farm-shadow-field'));
  }

  draw(g:CanvasRenderingContext2D,time:number,wind:boolean){
    const sw=this.clouds.width,sh=this.clouds.height/3;
    const brush=this.brush;
    brush.clearRect(0,0,this.sky.width,this.sky.height);
    for(const cloud of cloudPass(wind?time:0)){
      brush.globalAlpha=cloud.alpha;
      brush.drawImage(this.clouds,0,sh*cloud.shape,sw,sh,cloud.x,cloud.y,cloud.w,cloud.h);
    }
    brush.globalAlpha=1;
    brush.globalCompositeOperation='destination-in';
    brush.drawImage(this.window,0,0);
    brush.globalCompositeOperation='source-over';
    g.drawImage(this.sky,0,0);
    if(wind)this.shadows.draw(g,time);
  }
}
