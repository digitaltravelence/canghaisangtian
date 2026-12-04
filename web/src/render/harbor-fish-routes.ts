import type {ReefSpecies} from './harbor-fish.js';

type Swimmer=readonly [species:ReefSpecies,width:number,centerX:number,centerY:number];
interface SwimLane {
  dx:number;dy:number;turn:number;rate:number;start:number;shade:number;
  fish:Swimmer[];
}

// Measured on the 1280 × 720 harbor. Every fish has its own center: the full
// turning body, lifted head and ripple fit in water at both ends of the lane.
// The bridge opening behind the toolbar and the coral-lined shallows are left clear.
export const harborSwimLanes:readonly SwimLane[]=[
  {dx:10,dy:3,turn:2,rate:.65,start:-.4,shade:.20,fish:[
    ['violet',15,171,464],['aqua',12,176,448],['violet',13,134,472]]},
  {dx:13,dy:2,turn:3,rate:.58,start:.1,shade:.19,fish:[
    ['aqua',15,145,493],['violet',17,170,491],['aqua',18,179,512],
    ['violet',14,153,509],['violet',12,191,526]]},
  {dx:16,dy:2,turn:4,rate:.59,start:.24,shade:.12,fish:[
    ['clown',30,253,575],['clown',25,236,551],['clown',23,266,554]]},
  {dx:19,dy:3,turn:3,rate:.54,start:.61,shade:.14,fish:[
    ['gold',24,398,591],['gold',30,407,615],['gold',23,444,605],['gold',20,482,603]]},
  {dx:17,dy:-4,turn:4,rate:.52,start:-.6,shade:.19,fish:[
    ['violet',19,373,672],['aqua',16,394,686]]},
  {dx:8,dy:1,turn:3,rate:.71,start:1.1,shade:.17,fish:[
    ['aqua',15,377,641],['violet',17,417,643]]},
  {dx:8,dy:1,turn:2,rate:.73,start:2.1,shade:.19,fish:[
    ['violet',17,337,697],['violet',14,274,600]]},
  {dx:10,dy:3,turn:3,rate:.67,start:-.9,shade:.16,fish:[
    ['gold',18,1025,516],['gold',23,1041,532]]},
  {dx:15,dy:3,turn:4,rate:.57,start:.05,shade:.14,fish:[
    ['gold',25,1084,569],['gold',23,1055,562],['gold',18,1111,574]]},
  {dx:13,dy:-2,turn:4,rate:.62,start:1.8,shade:.16,fish:[
    ['violet',22,1222,535],['aqua',17,1247,545]]},
  {dx:17,dy:-1,turn:3,rate:.52,start:.5,shade:.17,fish:[
    ['violet',21,1182,576],['violet',19,1213,572]]},
];
