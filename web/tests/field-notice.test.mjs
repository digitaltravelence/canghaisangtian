import test from 'node:test';
import assert from 'node:assert/strict';
import {FieldNotice} from '../.test-build/render/field-notice.js';

test('田间提示按字体量宽，在视口边缘换行、扩高并保留全部文字',()=>{
  let left,top,right,bottom;
  const texts=[];
  const g={
    font:'',beginPath(){},closePath(){},fill(){},stroke(){},
    moveTo(x,y){left=right=x;top=bottom=y;},
    arcTo(x,y){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);},
    measureText(text){
      const size=Number(this.font.match(/(\d+)px/)[1]);
      return {width:Array.from(text).reduce((w,c)=>w+size*(c.charCodeAt(0)>127?1:.56),0)};
    },
    fillText(text,x,y){texts.push({text,x,y,width:this.measureText(text).width});}
  };
  const bubble=new FieldNotice();
  function draw(text,width,x,scale=1){
    texts.length=0;
    bubble.draw(g,text,x,10,scale,width,400);
    assert.ok(left>=5&&right<=width-5&&top>=5&&bottom<=395);
    for(const line of texts){
      assert.ok(line.x-line.width/2>left+4 && line.x+line.width/2<right-4);
      assert.ok(line.y-6>top && line.y+6<bottom);
    }
    assert.equal(texts.map(line=>line.text).join('').replace(/\s/gu,''),text.replace(/\s/gu,''));
    return {width:right-left,height:bottom-top,count:texts.length};
  }
  const short=draw('已开垦',1280,700);
  const watered=draw('已浇水，提前 5 秒成熟。',1280,700);
  assert.equal(watered.count,1);
  assert.ok(watered.width>short.width);
  const long='已浇水，提前 5 秒成熟。新的作物也已经播种，普通小麦和优质南瓜可以分批采收。';
  assert.ok(draw(long,390,388).height>watered.height);
  assert.ok(draw(long,220,2,3).count>2);
  assert.ok(draw('已播种\nW'.padEnd(63,'W'),180,178).count>=3);
});
