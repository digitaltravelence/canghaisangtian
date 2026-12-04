export interface Point { x:number; y:number }
export type WorkKind = 'water'|'pest'|'bird'|'harvest'|'feed';
export interface Work {
  kind:WorkKind;
  target:Point;
  age:number;
  duration:number;
  finish:()=>void;
}

export class Player implements Point {
  x=1040;
  y=493;
  flip=true;
  back=false;
  stride=0;
  destination:Point={x:this.x,y:this.y};
  walking=false;
  markerAge=Infinity;
  arrivalAge=Infinity;
  pickAge=Infinity;
  fieldNotice:{text:string;at:Point;age:number}|null=null;
  entranceAge=-1;
  threshold=0;
  action:Work|null=null;
  private turns:Point[]=[];
  private arrived:(()=>void)|undefined;
  private inside:(()=>void)|undefined;
  get locked():boolean {return this.action !== null || this.entranceAge>=0;}
  get position():Point {return this;}
  reset(point:Point):void {
    this.action=null;this.inside=undefined;this.entranceAge=-1;this.threshold=0;this.pickAge=Infinity;this.fieldNotice=null;this.stop();
    this.x=point.x; this.y=point.y;
    this.back=false; this.flip=true;
    this.destination={...point};
  }
  pick(at?:Point,text?:string):void {
    this.pickAge=0;this.back=false;
    if(at){this.flip=at.x<this.x;if(text)this.notice(at,text);}
  }
  notice(at:Point,text:string):void{this.fieldNotice={at:{...at},text,age:0};}
  enterHouse(onEntered:()=>void):void{
    if(this.locked)return;
    this.stop();this.flip=true;this.back=true;
    this.inside=onEntered;this.threshold=0;this.entranceAge=0;
  }
  private advanceDoor(dt:number):void{
    this.entranceAge+=dt;
    if(this.inside&&this.entranceAge>=1.34){
      this.x=880;this.y=402;this.destination={x:this.x,y:this.y};
      this.flip=true;this.back=false;this.threshold=0;
      const entered=this.inside;this.inside=undefined;entered();
    }else if(this.inside&&this.entranceAge>.78){
      const step=Math.min(1,(this.entranceAge-.78)/.48);
      this.stride+=(step-this.threshold)*.64;this.threshold=step;
      this.x=303-41*step;this.y=236-32*step;
    }
    if(this.entranceAge>=1.56)this.entranceAge=-1;
  }
  walkTo(point:Point,onArrival?:()=>void,turns:Point[]=[]):void {
    if(this.locked) return;
    this.destination={...point};
    this.turns=turns;this.arrived=onArrival; this.walking=true;
    this.markerAge=0; this.arrivalAge=Infinity;
    this.faceTravel(this.turns[0]??point);
  }
  private faceTravel(point:Point):void {
    const dx=point.x-this.x,dy=point.y-this.y;
    if(Math.abs(dx)>3) this.flip=dx<0;
    this.back=dy < -Math.abs(dx)*.3;
  }
  stop():void {
    if(this.locked) return;
    this.walking=false; this.turns=[];this.arrived=undefined; this.destination={x:this.x,y:this.y};
    this.markerAge=Infinity; this.arrivalAge=Infinity;
  }
  work(kind:WorkKind,target:Point,duration:number,onComplete:()=>void):void {
    if(this.locked) return;
    this.stop(); this.flip=target.x<this.x; this.back=false;
    this.action={kind,target:{...target},duration:Math.max(.001,duration),age:0,finish:onComplete};
  }
  update(dt:number):void {
    dt=Math.min(.2,Math.max(0,dt));
    this.markerAge+=dt; this.arrivalAge+=dt;this.pickAge+=dt;
    if(this.fieldNotice){this.fieldNotice.age+=dt;if(this.fieldNotice.age>=1.4)this.fieldNotice=null;}
    if(this.entranceAge>=0){this.advanceDoor(dt);return;}
    if(this.action) {
      this.action.age+=dt;
      if(this.action.age>=this.action.duration) {
        const done=this.action.finish;
        this.action=null; done();
      }
      return;
    }
    if(!this.walking) return;
    const next=this.turns[0]??this.destination;
    const dx=next.x-this.x,dy=next.y-this.y;
    const distance=Math.hypot(dx,dy),step=Math.min(distance,328*dt);
    if(distance>.001){this.x+=dx*step/distance; this.y+=dy*step/distance; this.stride+=step/124;}
    if(distance-step<.01){
      this.x=next.x;this.y=next.y;
      if(this.turns.length){this.turns.shift();this.faceTravel(this.turns[0]??this.destination);return;}
      this.walking=false; this.arrivalAge=0;
      const done=this.arrived; this.arrived=undefined; done?.();
    }
  }
}
