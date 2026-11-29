import {clamp, labelFont, plate} from './drawing.js';

interface Layout {
  text:string;
  fontSize:number;
  available:number;
  lines:string[];
  width:number;
  height:number;
}

function wrap(text:string, limit:number, measure:(text:string)=>number):string[] {
  const lines:string[]=[];
  for(const paragraph of text.split(/\r?\n/)){
    let line='';
    // Keep numbers and Latin words together, and closing punctuation with its character.
    const tokens=paragraph.match(/\s+|(?:[A-Za-z0-9_%+.\-]+|[^\s])[，。！？、：；）】》」]*/gu)??[];
    for(const token of tokens){
      if(line && measure(line+token)>limit){
        lines.push(line.trimEnd());
        line='';
      }
      const next=line?token:token.trimStart();
      if(measure(next)<=limit){line+=next;continue;}
      // Even an unbroken identifier must fit when the viewport is narrow.
      for(const character of next){
        if(line && measure(line+character)>limit){lines.push(line);line='';}
        line+=character;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export class FieldNotice {
  private layout?:Layout;

  draw(g:CanvasRenderingContext2D,text:string,center:number,bottom:number,scale:number,width:number,height:number):void{
    const margin=6;
    const fontSize=Math.round(clamp(15*scale,12,20));
    const padX=Math.ceil(fontSize*.7),padY=Math.ceil(fontSize*.35),leading=Math.ceil(fontSize*1.4);
    const available=Math.min(18*fontSize,width-2*(margin+padX));
    if(available<fontSize || height<leading+2*(margin+padY))return;
    g.font=labelFont(fontSize);
    let box=this.layout;
    if(!box||box.text!==text||box.fontSize!==fontSize||box.available!==available){
      const measure=(value:string)=>g.measureText(value).width;
      const lines=wrap(text,available,measure);
      box={text,fontSize,available,lines,width:Math.ceil(Math.max(...lines.map(measure)))+2*padX,
        height:lines.length*leading+2*padY};
      this.layout=box;
    }
    const left=clamp(center-box.width/2,margin,width-box.width-margin);
    const top=clamp(bottom-box.height,margin,height-box.height-margin);
    plate(g,left,top,box.width,box.height,'rgba(43,65,43,.91)','#edd08c');
    g.fillStyle='#ffdc8b';g.textAlign='center';g.textBaseline='middle';
    for(let i=0;i<box.lines.length;i++)g.fillText(box.lines[i],left+box.width/2,top+padY+(i+.5)*leading);
  }
}
