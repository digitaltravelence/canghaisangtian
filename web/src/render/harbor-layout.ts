import type {Point} from '../character/player.js';

// Follow the feet of the shop counters, tanks, shipping crates and railings.
// The narrow strip at the lower right is the planked bridge.
export const harborPaving=[
  173,335, 279,313, 349,302, 374,292, 370,309, 348,322, 345,351, 361,373,
  399,382, 475,383, 515,380, 553,365, 557,337, 550,313, 528,284, 586,281,
  657,280, 744,283, 791,276, 809,276, 816,289, 795,288, 751,293, 738,309,
  708,316, 676,327, 664,345, 662,390, 679,402, 716,406, 759,395, 782,384,
  812,379, 834,361, 858,353, 865,336, 865,284, 898,275, 938,283, 994,286,
  1047,285, 1068,284, 1066,301, 1034,321,
  1019,325, 1020,308, 1016,295, 991,294, 982,302, 982,328, 953,342,
  931,350, 930,326, 922,309, 906,307, 893,320, 893,372, 858,392, 817,407,
  787,421, 774,439, 763,466, 757,481, 790,507, 847,543, 938,592, 1000,628,
  1082,674, 1153,716, 1156,719, 1100,719, 1015,673, 948,630, 877,591,
  802,546, 752,515, 709,486, 699,480, 700,448, 696,432, 685,421, 666,423,
  655,435, 650,451, 650,507, 648,541, 622,557, 575,547, 527,537, 472,541,
  420,531, 369,511, 374,490, 366,465, 347,447, 310,428, 279,415, 247,397,
  215,371, 192,351
] as const;

// Paving visible on both sides of each obstruction links the market, courtyard
// and bridge. A straight click-to-walk remains a single segment whenever possible.
const corners:Point[]=[
  {x:329,y:340},{x:354,y:309},{x:343,y:387},{x:400,y:400},{x:518,y:396},{x:570,y:365},
  {x:574,y:302},{x:742,y:287},{x:643,y:379},{x:650,y:407},{x:708,y:415},
  {x:755,y:408},{x:819,y:385},{x:877,y:363},{x:877,y:304},{x:963,y:309},
  {x:973,y:290},{x:1023,y:289},{x:1034,y:302},
  {x:728,y:463},{x:735,y:498},{x:800,y:534},{x:983,y:638},{x:1115,y:707}
];

export function harborRoute(from:Point,to:Point,onPaving:(x:number,y:number)=>boolean):Point[]|undefined {
  function clear(a:Point,b:Point):boolean {
    if(!onPaving((a.x+b.x)/2,(a.y+b.y)/2))return false;
    const dx=b.x-a.x,dy=b.y-a.y;
    for(let i=0,j=harborPaving.length-2;i<harborPaving.length;j=i,i+=2){
      const x=harborPaving[j],y=harborPaving[j+1];
      const ex=harborPaving[i]-x,ey=harborPaving[i+1]-y,det=dx*ey-dy*ex;
      if(det===0)continue;
      // Intersection parameters on the route and paving edge, respectively.
      const t=((x-a.x)*ey-(y-a.y)*ex)/det;
      const u=((x-a.x)*dy-(y-a.y)*dx)/det;
      if(t>0 && t<1 && u>=0 && u<=1)return false;
    }
    return true;
  }
  if(clear(from,to))return [];
  const points=[from,...corners,to], end=points.length-1;
  const distances=points.map(()=>Infinity), previous=points.map(()=>-1), seen=new Set<number>();
  distances[0]=0;
  while(seen.size<points.length){
    let next=-1;
    for(let i=0;i<points.length;i++)
      if(!seen.has(i)&&distances[i]<Infinity&&(next<0||distances[i]<distances[next]))next=i;
    if(next<0)return;
    if(next===end){
      const turns:Point[]=[];
      for(let i=previous[end];i>0;i=previous[i])turns.unshift(points[i]);
      return turns;
    }
    seen.add(next);
    const a=points[next];
    for(let i=1;i<points.length;i++){
      if(seen.has(i))continue;
      const b=points[i],length=distances[next]+Math.hypot(b.x-a.x,b.y-a.y);
      if(length<distances[i]&&clear(a,b)){distances[i]=length;previous[i]=next;}
    }
  }
}
