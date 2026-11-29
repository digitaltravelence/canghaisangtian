import type { Point } from '../character/player.js';
import {bed,fieldPoint} from '../automation/geometry.js';
export {bed,fieldPoint};
export type Scene = 'farm'|'house'|'harbor'|'fishing';
export type Building = 'home'|'supply'|'grain'|'leaveHouse'|'bed'|'harbor'|'tech'|'fishing-boat'|'seed-depot'|'cultivation';
export type WorldHit = {kind:'plot'|'care';index:number} | {kind:'building';id:Building} | {kind:'ground'} | {kind:'none'};
export const W=1280,H=720;
export function approachPlot(i:number,playerX:number,care=false):Point {
  const b=bed(i),side=playerX<b.x ? -1:1;
  return {x:b.x+side*(care?32:52),y:b.y+(care?15:16)};
}
export function groundAt(point:Point):number {
  const row=(point.y-309)/51,column=(point.x-152+row*30)/84;
  return row<0||row>4||column<0||column>9 ? -1 : Math.min(8,Math.floor(column))+9*Math.min(3,Math.floor(row));
}
export const sites=Array.from({length:108},(_,i)=>{
  const plot=Math.floor(i/3),tuft=i%3;
  return {plot,tuft,root:fieldPoint(plot%9+[.24,.74,.49][tuft],Math.floor(plot/9)+(tuft===2?.74:.43))};
}).sort((a,b)=>a.root.y-b.root.y || a.root.x-b.root.x);

const doors:Record<Building,Point> = {
  home:{x:303,y:236},supply:{x:542,y:280},grain:{x:865,y:287},leaveHouse:{x:880,y:402},bed:{x:943,y:481},
  harbor:{x:342,y:344},tech:{x:1016,y:347},'fishing-boat':{x:1120,y:500},'seed-depot':{x:977,y:604},cultivation:{x:951,y:477}
};
export const buildingDoor=(id:Building):Point=>({...doors[id]});
export function polygon(xy:readonly number[]):Path2D {
  const p=new Path2D();
  p.moveTo(xy[0],xy[1]); for(let i=2;i<xy.length;i+=2)p.lineTo(xy[i],xy[i+1]); p.closePath();return p;
}
export const walkable:Record<Scene,Path2D> = {
  farm:polygon([10,310,272,242,420,267,630,268,750,271,916,276,978,307,943,365,1022,408,1170,454,1165,568,1002,643,350,657,40,543]),
  harbor:polygon([227,354,566,306,932,321,1075,373,1180,487,945,535,467,563,81,502]),
  house:polygon([455,451,596,408,890,393,944,414,997,565,984,686,411,686,409,551]),
  fishing:new Path2D(),
};
export const shopOutlines = [
  {id:'supply', include:true, shape:polygon([482,155,482,148,484,145,488,145,491,148,491,151,601,155,602,150,605,148,608,149,610,153,610,155,613,156,614,160,613,163,624,174,630,178,630,184,628,191,626,192,621,192,621,235,625,236,626,240,626,242,623,243,623,265,614,266,614,265,585,266,584,263,581,263,581,266,556,266,547,265,520,265,518,266,510,265,508,266,502,265,501,263,496,264,495,266,478,266,477,265,467,265,466,263,467,260,468,260,468,240,465,239,465,234,469,233,469,212,477,210,479,202,479,191,474,187,475,182,478,178,478,171,474,177,472,176,477,168,478,161,478,156])},
  {id:'supply', include:true, shape:polygon([480,162,484,160,481,169,478,174,478,179,492,179,497,180,497,186,480,186,479,189,482,188,485,190,488,192,490,196,492,198,492,204,491,207,491,210,489,213,487,210,485,212,485,218,483,217,482,213,480,211,477,215,470,216,465,214,462,211,461,213,462,218,460,222,459,224,457,222,456,218,454,217,454,211,451,207,449,206,449,203,452,201,452,196,454,194,456,194,457,191,461,190,462,188,465,188,464,185,465,182,469,178,469,172,471,168,473,167,474,170,476,168])},
  {id:'supply', include:false, shape:polygon([599,196,609,206,610,208,610,219,606,218,606,215,608,211,608,208,605,208,601,213,599,211,598,209,598,200])},
  {id:'supply', include:false, shape:polygon([608,191,610,191,610,194])},
  {id:'supply', include:false, shape:polygon([608,223,610,223,610,234,607,234,608,229])},
  {id:'grain', include:true, shape:polygon([772,190,793,178,819,163,844,149,862,138,864,139,880,148,905,160,925,171,945,183,960,192,963,194,961,196,959,199,950,198,949,200,949,270,945,272,941,272,940,275,928,275,915,275,891,275,865,274,839,273,810,273,800,273,786,272,786,266,787,262,789,261,789,198,786,198,784,197,775,197])},
  {id:'home', include:true, shape:polygon([243,195,243,170,244,163,247,156,251,152,256,149,261,147,264,148,269,151,273,156,276,161,277,167,277,202,248,203,248,199,246,196])},
] as const;
export const boatHull=new Path2D('M1072 596 L1086 588 L1101 593 C1140 575 1193 555 1227 565 L1244 558 L1265 564 L1263 578 L1257 583 C1250 627 1215 648 1175 657 C1149 665 1110 668 1088 661 C1080 645 1074 615 1072 596 Z');
export function rect(p:Point,x:number,y:number,w:number,h:number):boolean {
  return p.x>=x && p.x<x+w && p.y>=y && p.y<y+h;
}
