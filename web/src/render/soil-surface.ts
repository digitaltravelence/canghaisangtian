import {fieldPoint} from '../automation/geometry.js';
import {context,surface} from '../resources/assets.js';

/** Shape the original painted furrows once, before placing beds into the terrain cache. */
export function prepareSoil(original:HTMLCanvasElement):HTMLCanvasElement {
  const {width,height}=original;
  const result=surface(width,height),g=context(result);
  const source=context(original).getImageData(0,0,width,height).data;
  const pixels=g.createImageData(width,height);

  // Convert one vertical scene pixel back to the axes of the diamond-shaped sprite.
  const origin=fieldPoint(0,0),right=fieldPoint(1,0),front=fieldPoint(0,1);
  const bedWidth=right.x-origin.x,depth=front.y-origin.y,skew=(origin.x-front.x)/bedWidth;
  const stepX=width*(skew-1)/(2*depth),stepY=height*(skew+1)/(2*depth);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const out=(y*width+x)*4,alpha=source[out+3];
    if(!alpha)continue;
    const u=(x+.5)/width,v=(y+.5)/height;
    const across=Math.max(-1,Math.min(1,2*(u+v-1)));
    const forward=Math.max(-1,Math.min(1,2*(v-u)));
    const a=1-across*across,b=1-forward*forward;
    const archX=a*a*(3-2*a),archY=b*b*(3-2*b);
    const crown=archX*archY,lift=1.9*crown;

    // The broad top and the four edges have zero slope. The back-right shoulder
    // catches the farm's low sun and the front shoulder rolls gently into shade.
    const light=10*crown + 62*across**3*a*archY - 99*forward**3*b*archX;
    // The furrows spread very slightly over the crown, following its curved surface.
    const sideways=-3.6*across*crown/(2*bedWidth);
    const sx=Math.max(0,Math.min(width-1,x+stepX*lift+width*sideways));
    const sy=Math.max(0,Math.min(height-1,y+stepY*lift+height*sideways));
    const left=Math.floor(sx),top=Math.floor(sy),fx=sx-left,fy=sy-top;
    const tl=4*(top*width+left),tr=left+1<width?tl+4:tl;
    const down=top+1<height?4*width:0;
    for(let c=0;c<3;c++){
      const upper=source[tl+c]*(1-fx)+source[tr+c]*fx;
      const lower=source[tl+down+c]*(1-fx)+source[tr+down+c]*fx;
      pixels.data[out+c]=(upper*(1-fy)+lower*fy)*pigment[c]+shadow[c]+light*sun[c];
    }
    pixels.data[out+3]=alpha;
  }
  g.putImageData(pixels,0,0);
  return result;
}

// Keep the furrow brushwork visible in the deeper, less red soil.
const pigment=[.64,.69,.73],shadow=[14,12,8],sun=[1,.85,.64];
