import {Assets,context,surface} from '../resources/assets.js';
import {clamp,ease} from './drawing.js';
import {harborSwimLanes} from './harbor-fish-routes.js';

export type ReefSpecies='clown'|'gold'|'violet'|'aqua';
const sprite:Record<ReefSpecies,readonly [number,number]>={
  clown:[0,21], gold:[1,20], violet:[2,17], aqua:[3,15],
};
const cellW=72,cellH=42;

export class HarborFish {
  private readonly original:HTMLImageElement;
  private readonly underwater:HTMLCanvasElement;
  private still:HTMLCanvasElement|undefined;

  constructor(assets:Assets){
    this.original=assets.image('reef-fish');
    this.underwater=surface(this.original.width,this.original.height);
    const tint=context(this.underwater);
    tint.drawImage(this.original,0,0);
    tint.globalCompositeOperation='source-atop';
    tint.fillStyle='rgba(23,77,94,.16)';
    tint.fillRect(0,0,this.underwater.width,this.underwater.height);
  }

  private body(g:CanvasRenderingContext2D,atlas:CanvasImageSource,species:ReefSpecies,width:number,
               x:number,y:number,heading:number,pitch:number,beat:number){
    const [index,joint]=sprite[species],sx=index*cellW,scale=width/cellW;
    g.save();g.translate(x,y);
    // A fish seen head-on has a narrower outline as it banks through a turn.
    const side=heading<0?-1:1;
    g.scale(side*(.68+.32*Math.tanh(4*Math.abs(heading))),1);
    g.rotate(pitch);g.scale(scale,scale);g.translate(-cellW/2,-cellH/2);
    // Sweep the tail about its peduncle. The body and eye keep their painted shape.
    g.save();g.translate(joint,cellH*.52);g.rotate(.14*Math.sin(beat));
    g.scale(.77+.23*Math.cos(beat),1);
    g.drawImage(atlas,sx,0,joint+1,cellH,-joint,-cellH*.52,joint+1,cellH);
    g.restore();
    g.drawImage(atlas,sx+joint,0,cellW-joint,cellH,joint,0,cellW-joint,cellH);
    g.restore();
  }

  drawFish(g:CanvasRenderingContext2D,species:ReefSpecies,x:number,y:number,width:number,
           heading:number,t:number,phase:number,rise=0,shade=.14){
    const beat=t*(5.2+15/width)+phase,side=heading<0?-1:1;
    const pitch=.027*Math.sin(beat*.52)-.70*rise;
    const cy=y+Math.sin(beat*.5)*width*.012-width*.17*rise;
    const waterline=y-width*(.37-.27*rise);
    const ringX=x+side*width*.13,ringW=width*(.23+.31*rise),ringH=width*.085;
    g.save();
    g.fillStyle='rgba(8,65,82,'+(.11+.06*rise)+')';
    g.beginPath();g.ellipse(x-1.5,y+width*(.20+.07*rise),width*.36,width*.052,0,0,Math.PI*2);g.fill();
    if(rise>.16){
      g.lineWidth=Math.max(.65,width*.027);g.strokeStyle='rgba(194,253,244,'+(.6*rise)+')';
      g.beginPath();g.ellipse(ringX,waterline,ringW,ringH,0,Math.PI,Math.PI*2);g.stroke();
    }
    g.globalAlpha=1-shade*.62;
    this.body(g,this.underwater,species,width,x,cy,heading,pitch,beat);
    if(rise>0){
      // A horizontal world-space waterline separates the exposed head from the submerged tail.
      g.save();g.beginPath();g.rect(x-width,y-width,width*2,waterline-(y-width));g.clip();
      g.globalAlpha=1;
      this.body(g,this.original,species,width,x,cy,heading,pitch,beat);
      g.restore();
    }
    if(rise>.16){
      g.globalAlpha=1;g.strokeStyle='rgba(228,255,247,'+(.8*rise)+')';
      g.beginPath();g.ellipse(ringX,waterline,ringW,ringH,0,.05,Math.PI*.91);g.stroke();
    }
    g.restore();
  }

  drawHarbor(g:CanvasRenderingContext2D,t:number,moving=true){
    if(!moving){
      if(!this.still){
        this.still=surface(1280,720);
        this.drawHarbor(context(this.still),0);
      }
      g.drawImage(this.still,0,0);
      return;
    }
    let id=0;
    for(const lane of harborSwimLanes){
      for(const [rank,[species,width,cx,cy]] of lane.fish.entries()){
        const phase=id++*2.39996;
        const a=t*lane.rate+lane.start+rank*.15;
        const x=cx+lane.dx*Math.sin(a);
        const y=cy+lane.dy*Math.sin(a)+lane.turn*Math.cos(a)+.65*Math.sin(t*.72+phase);
        const cadence=15+(id*11)%16,age=(t+id*7.19)%cadence;
        const rise=ease((age-.1)/.9)*(1-ease((age-1.22)/1.14));
        this.drawFish(g,species,x,y,width,Math.cos(a),t,phase,clamp(rise),lane.shade);
      }
    }
  }
}
