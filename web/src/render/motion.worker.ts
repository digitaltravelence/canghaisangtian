import { HarborSea } from './motion-water.js';

interface Init {type:'init';map:ImageData;mask:ImageData}
interface Frame {type:'frame';time:number}
const workerScope=self as unknown as {
  onmessage: ((e:MessageEvent<Init|Frame>)=>void)|null;
  postMessage(message:unknown,transfer?:Transferable[]):void;
};
let sea:HarborSea,canvas:OffscreenCanvas,g:OffscreenCanvasRenderingContext2D;

workerScope.onmessage=({data})=>{
  if(data.type==='init'){
    sea=new HarborSea(data.map,data.mask);
    canvas=new OffscreenCanvas(data.map.width,data.map.height);
    g=canvas.getContext('2d')!;
    return;
  }
  g.putImageData(sea.frame(data.time),0,0);
  const bitmap=canvas.transferToImageBitmap();
  workerScope.postMessage({bitmap},[bitmap]);
};
