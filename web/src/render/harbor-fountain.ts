// Flow lines follow the painted outlets, suspended water ribbons and receiving basin.
// Their dashed highlights travel by arc length, including around the tightest bends.
interface Filament { path:Path2D; width:number; speed:number; phase:number; tint:string }
function filament(curve:string,width:number,speed:number,phase:number,tint:string):Filament {
  return {path:new Path2D(curve),width,speed,phase,tint};
}
const ribbons=[
  filament('M707 130 C727 127 736 146 762 148',1.1,48,9,'#ffd084'),
  filament('M705 133 C732 133 738 160 767 166 S807 170 826 165',1.65,65,28,'#ff97d0'),
  filament('M705 135 C730 142 730 164 757 178 S804 188 831 181',1.4,61,47,'#d9aaff'),
  filament('M706 137 C725 146 727 174 757 188 S803 198 831 194',1.6,69,4,'#ff86cf'),
  filament('M707 139 C724 152 725 183 752 196 S800 209 829 205',1.4,64,32,'#ffabd7'),
  filament('M711 142 C727 159 722 187 747 202 Q760 211 787 213',1.4,66,56,'#dba4ff'),
  filament('M710 144 C720 162 718 190 740 205 Q749 212 764 216',1.15,62,15,'#9beeff'),
  filament('M784 151 C782 172 783 191 780 215',1.05,46,6,'#ffafe5'),
  filament('M807 126 C809 148 803 180 805 215',1.1,53,22,'#b2f8ff'),
  filament('M882 123 Q879 131 878 138 M886 122 Q888 131 889 137',.85,42,0,'#b7e9ff')
];
const sheet=new Path2D('M792 167 Q816 164 835 157 Q845 153 853 153 C846 163 845 176 847 186 L851 215 Q825 220 792 215 Z');
const basin=new Path2D();
basin.ellipse(828,216.5,76,8.7,0,0,Math.PI*2);

function stream(g:CanvasRenderingContext2D,t:number):void {
  g.lineCap='round';
  for(const r of ribbons){
    g.setLineDash([]);
    g.lineWidth=r.width*1.85;g.strokeStyle='rgba(148,70,166,.31)';g.stroke(r.path);
    g.setLineDash([15,23,5,34]);
    g.lineDashOffset=r.phase-r.speed*t;
    g.strokeStyle=r.tint;g.lineWidth=r.width*2.1;g.globalAlpha=.72;g.stroke(r.path);
    g.setLineDash([8.6,29.4,2.2,36.8]);g.lineDashOffset-=3.3;
    g.strokeStyle='#ffffed';g.lineWidth=r.width;g.globalAlpha=.99;g.stroke(r.path);
    g.globalAlpha=1;
  }
  g.setLineDash([]);
}

function waterfall(g:CanvasRenderingContext2D,t:number):void {
  g.save();g.clip(sheet);
  // Translucent gathers descend together while individual filaments stretch and catch the sun.
  const wash=g.createLinearGradient(790,0,853,0);
  wash.addColorStop(0,'rgba(255,223,159,0)');
  wash.addColorStop(.18,'rgba(255,213,154,.76)');
  wash.addColorStop(.45,'rgba(225,182,255,.77)');
  wash.addColorStop(.69,'rgba(160,234,255,.72)');
  wash.addColorStop(1,'rgba(247,197,240,0)');
  for(let band=0;band<7;band++){
    const amount=(band/7+t*.305)%1;
    const y=153+amount*64;
    const billow=3.8*Math.sin(band*1.14+t*1.75);
    g.beginPath();g.moveTo(786,y+2.8);
    g.bezierCurveTo(804,y+6.3,825,y+2.7+billow,857,y-2.8);
    g.strokeStyle='rgba(132,75,180,.27)';g.lineWidth=1.7;g.stroke();
    g.beginPath();g.moveTo(786,y+1);
    g.bezierCurveTo(804,y+4.5,825,y+1+billow,857,y-4.1);
    g.strokeStyle=wash;g.lineWidth=2.25;g.stroke();
    g.strokeStyle='rgba(255,255,225,.73)';g.lineWidth=.85;g.stroke();
  }
  for(let i=0;i<13;i++){
    const x=792+i*4.7;
    const progress=(t*(.46+i%4*.06)+i*.379)%1;
    const y=151+progress*(34+progress*34);
    const length=3.5+progress*8;
    g.strokeStyle=i%3===0?'#fff0bb':'#e7ffff';
    g.lineWidth=i%3===0?1.2:.85;
    g.beginPath();g.moveTo(x,y);g.lineTo(x+.15,y+length);g.stroke();
  }
  g.restore();
}

function basinRipples(g:CanvasRenderingContext2D,t:number):void {
  g.save();g.clip(basin);
  for(let i=0;i<4;i++){
    const phase=(i*.25+t*.42)%1;
    const width=8+phase*67;
    g.globalAlpha=Math.sin(phase*Math.PI)*.83;
    g.beginPath();g.ellipse(815+phase*10,216,width,width*.123,0,.02,Math.PI*1.98);
    g.strokeStyle='rgba(209,110,185,.68)';g.lineWidth=1.8;g.stroke();
    g.strokeStyle=i%2?'#fffbc0':'#c0ffff';g.lineWidth=1;g.stroke();
  }
  g.restore();
}

export function drawHarborFountain(g:CanvasRenderingContext2D,t:number):void{
  g.save();
  stream(g,t);
  waterfall(g,t);
  basinRipples(g,t);
  g.restore();
}
