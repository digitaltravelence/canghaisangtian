import assert from 'node:assert/strict';
import test from 'node:test';
import {cloudPass} from '../.test-build/render/farm-weather.js';
import {ShadowEdges} from '../.test-build/render/shadow-edges.js';

test('多朵云始终缓慢向东，各自在画外进出，山脊附近持续有远云',()=>{
  const key=c=>c.band+'/'+c.slot;
  let previous=new Map(cloudPass(0).map(c=>[key(c),c]));
  const shapes=new Set();
  for(let t=1;t<=1600;t++){
    const clouds=cloudPass(t);
    const now=new Map(clouds.map(c=>[key(c),c]));
    const opening=clouds.filter(c=>c.x+15<820 && c.x+c.w-15>270);
    assert.ok(opening.length>=3);
    assert.ok(opening.some(c=>c.band===0));
    for(const cloud of clouds){
      shapes.add(cloud.shape);
      const old=previous.get(key(cloud));
      if(old){
        assert.equal(cloud.shape,old.shape);
        assert.equal(cloud.y,old.y);
        const speed=cloud.x-old.x;
        assert.ok(speed>0 && speed<3.26);
      }else assert.ok(cloud.x+cloud.w<3.26);
    }
    for(const [id,cloud] of previous)if(!now.has(id))assert.ok(cloud.x>=1276.74);
    previous=now;
  }
  assert.deepEqual([...shapes].sort(),[0,1,2]);
});

test('外沿短弧各自摆动，连续长边和浓荫中心固定，静风可还原原画',()=>{
  const width=260,height=72;
  const frame={width,height,data:new Uint8ClampedArray(width*height*4)};
  const mask={width,height,data:new Uint8ClampedArray(width*height*4)};
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    const core=y>=49 && y<59;
    const coverage=core?238+y%10:Math.round(255*Math.min(1,Math.max(0,(y-27)/9)));
    const grain=(7*x+3*y)%19;
    frame.data.set([177+grain-coverage*.35,192+grain-coverage*.22,22+grain*.1,255],i);
    const tip=[35,60,85,110,135].some(center=>Math.abs(x-center)<=8);
    const longEdge=x>=165&&x<=236;
    const active=(Math.abs(y-32)<=6&&(tip||longEdge))||(core&&x>=40&&x<66);
    mask.data.set([coverage,255,active?255:0,255],i);
  }
  const original=frame.data.slice(),animation=new ShadowEdges(frame,mask);
  let moved=false,opposite=false;
  for(let i=1;i<=90;i++){
    animation.paint(i/15);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const p=(y*width+x)*4;
      if(!mask.data[p+2] || mask.data[p]>=235 || x>=165)assert.equal(frame.data[p],original[p]);
    }
    const changes=[29,54,79,104,129].map(x=>{
      const p=(32*width+x)*4;
      return frame.data[p]-original[p];
    });
    moved ||= changes.some(delta=>Math.abs(delta)>=8);
    opposite ||= changes.some(delta=>delta>4)&&changes.some(delta=>delta<-4);
  }
  assert.ok(moved && opposite);
  animation.paint(0);
  assert.deepEqual(frame.data,original);
});
