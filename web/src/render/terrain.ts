import type { Point } from '../character/player.js';
import {bed,fieldPoint} from '../automation/geometry.js';
import {harborPaving} from './harbor-layout.js';
export {bed,fieldPoint};
export type HarborRoom = 'cottage'|'workshop';
export type Scene = 'farm'|'house'|'harbor'|'fishing'|HarborRoom;
export type Building = 'home'|'supply'|'grain'|'leaveHouse'|'bed'|'harbor'|'tech'|'fishing-boat'|'seed-depot'|'cultivation'|HarborRoom;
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
const doors:Record<Building,Point> = {
  home:{x:303,y:236},supply:{x:542,y:280},grain:{x:865,y:287},leaveHouse:{x:880,y:402},bed:{x:943,y:481},
  harbor:{x:286,y:324},workshop:{x:646,y:290},cottage:{x:1042,y:294},tech:{x:746,y:536},
  'fishing-boat':{x:745,y:469},'seed-depot':{x:977,y:604},cultivation:{x:951,y:477}
};
export const buildingDoor=(id:Building):Point=>({...doors[id]});
export function polygon(xy:readonly number[]):Path2D {
  const p=new Path2D();
  p.moveTo(xy[0],xy[1]); for(let i=2;i<xy.length;i+=2)p.lineTo(xy[i],xy[i+1]); p.closePath();return p;
}
export const walkable:Record<Scene,Path2D> = {
  farm:polygon([10,310,272,242,420,267,630,268,750,271,916,276,978,307,943,365,1022,408,1170,454,1165,568,1002,643,350,657,40,543]),
  harbor:polygon(harborPaving),
  house:polygon([455,451,596,408,890,393,944,414,997,565,984,686,411,686,409,551]),
  cottage:polygon([240,637,394,579,566,569,649,542,810,540,807,614,850,661,795,701,260,701]),
  workshop:polygon([330,489,620,427,774,427,780,563,896,591,887,670,801,701,340,701,321,604,272,551]),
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
export const harborMarket=polygon([8,145,25,132,73,120,131,94,100,65,99,55,110,53,169,68,155,45,129,20,
  128,12,139,9,195,25,288,48,329,70,369,102,421,132,440,145,438,155,414,158,400,188,
  390,221,390,259,403,271,396,287,359,290,338,300,203,322,163,319,155,308,100,306,68,295,
  51,269,43,249,48,214,63,186,55,157,20,158]);
export const harborWorkshop=polygon([383,100,390,55,405,17,418,0,688,0,733,25,770,52,786,84,
  791,95,774,125,758,136,732,130,713,127,704,141,698,176,691,208,720,228,747,254,
  739,271,711,279,595,281,559,276,534,278,524,265,556,224,544,209,495,215,
  468,222,432,211,406,192,397,173,414,159,439,155,441,144,416,122]);
export const boatHull=new Path2D('M985 451 Q985 432 1003 417 Q1017 392 1045 378 Q1071 364 1106 363 Q1131 350 1161 348 L1167 352 Q1156 358 1151 371 L1185 386 Q1219 360 1266 357 L1273 360 Q1256 366 1234 402 L1257 413 L1252 419 L1223 419 L1235 433 L1229 438 L1207 426 Q1195 453 1168 465 L1132 477 L1138 486 L1127 494 L1106 490 L1086 501 L1074 498 L1061 480 L1032 481 Q1001 493 990 475 Q984 466 985 451 Z');
// Trace the cottage facade and its steps. The fountain on its left is a separate landmark.
export const harborCottage=polygon([916,180,927,151,945,123,969,94,998,77,1021,78,
  1044,94,1070,93,1090,80,1121,77,1143,84,1174,91,1200,119,1221,140,
  1246,158,1248,199,1235,223,1215,230,1181,234,1148,249,1125,278,
  1037,278,1048,255,1028,246,1003,233,957,228,933,217]);
// The holographic shopkeeper, including its arms but excluding the adjacent touch screen.
export const workshopSeller=new Path2D('M973 398 Q975 371 997 366 Q1022 360 1035 382 Q1049 405 1034 407 L1020 408 Q1029 425 1043 427 Q1053 430 1061 423 Q1059 435 1045 436 L1058 437 Q1051 444 1039 441 L1023 434 L1035 449 L1028 447 L1017 435 L1025 453 L1020 451 L1012 434 L1014 437 L992 436 L989 441 L986 441 L991 427 L982 435 Q970 443 957 435 L952 425 Q968 431 979 421 L988 408 Q971 410 973 398 Z');
export function rect(p:Point,x:number,y:number,w:number,h:number):boolean {
  return p.x>=x && p.x<x+w && p.y>=y && p.y<y+h;
}
