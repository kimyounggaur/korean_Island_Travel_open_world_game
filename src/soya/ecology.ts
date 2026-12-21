import { SOYA_T_TEXT } from '../ui/texts';
/** Soya west-deck game fiction. No species presence or real-world approach is implied. */
export type SoyaGround = (x:number,z:number)=>number;
export type Subject = 'shorebird'|'gull'|'heron'|'crab'|'hermit'|'starfish'|'shoal'|'butterfly'|'dragonfly'|'wildflower';
export type Spot = 'F'|'B'|`${Subject}-site`|null;
export type Evidence = 'direct'|'track'|'trace';
export interface SoyaPoint3 { x:number;z:number;y:number }
export interface SoyaCandidate extends SoyaPoint3 {
  id:string; label:string; subject:Subject; evidence:Evidence; action:string; spot:Spot;
}
export interface SoyaPlayer {x:number;z:number;speed:number;running:boolean;quiet?:boolean}
export interface EcologyFrame {dt:number;tide:number;player:SoyaPlayer|null;active?:boolean}
export interface Track extends SoyaPoint3 { id:string; side:-1|1; yaw:number; opacity:number; flooded:boolean }
export const DECK = {x:601,z:86};
export const SPOTS = {F:{x:590,z:86}, B:{x:580,z:90}} as const;
export const LABELS:Record<Subject,string> = {
  shorebird:SOYA_T_TEXT.controller_001,gull:SOYA_T_TEXT.controller_002,heron:SOYA_T_TEXT.controller_003,crab:SOYA_T_TEXT.controller_004,hermit:SOYA_T_TEXT.controller_005,
  starfish:SOYA_T_TEXT.controller_006,shoal:SOYA_T_TEXT.controller_007,butterfly:SOYA_T_TEXT.controller_008,dragonfly:SOYA_T_TEXT.controller_009,wildflower:SOYA_T_TEXT.controller_010
};
export const ACTION_LABELS:Record<string,string> = {
  idle:SOYA_T_TEXT.controller_015,step3:SOYA_T_TEXT.controller_014,look:SOYA_T_TEXT.controller_012,peck:SOYA_T_TEXT.ecology_001,preen:SOYA_T_TEXT.controller_016,retreat:SOYA_T_TEXT.ecology_002,
  lift:SOYA_T_TEXT.controller_018,glide:SOYA_T_TEXT.controller_019,land:SOYA_T_TEXT.ecology_003,rock:SOYA_T_TEXT.ecology_004,spread:SOYA_T_TEXT.controller_022,fly:SOYA_T_TEXT.ecology_005,rest:SOYA_T_TEXT.ecology_006,
  'side-step':SOYA_T_TEXT.ecology_007,claw:SOYA_T_TEXT.ecology_008,shell:SOYA_T_TEXT.ecology_009,crawl:SOYA_T_TEXT.ecology_010,
  bend:SOYA_T_TEXT.ecology_011,turn:SOYA_T_TEXT.ecology_012,flutter:SOYA_T_TEXT.ecology_013,hover:SOYA_T_TEXT.ecology_014,sway:SOYA_T_TEXT.ecology_015,
  'three-toes':SOYA_T_TEXT.controller_011,'trace-board':SOYA_T_TEXT.ecology_016
};
const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
function spotFor(p:{x:number;z:number}):Spot {
  return distance(p,SPOTS.F)<distance(p,SPOTS.B)?'F':'B';
}

/** Foot contact is discrete, dry, bounded. A submerged imprint is irrevocably lost. */
export class Footprints {
  private pool:Track[]=[];
  private seq=0;
  constructor(private readonly ground:SoyaGround){}
  add(x:number,z:number,yaw:number,side:-1|1,tide:number):Track|null{
    const y=this.ground(x,z);
    if(!Number.isFinite(y)||y-tide<=.02)return null;
    if(this.pool.some(p=>!p.flooded&&distance(p,{x,z})<=.12))return null;
    const track:Track={id:'track-'+(++this.seq),x,z,y:y+.003,yaw,side,opacity:1,flooded:false};
    if(this.pool.length>=24)this.pool.shift();
    this.pool.push(track);return track;
  }
  tick(dt:number,tide:number):void{
    for(const p of this.pool){
      if(this.ground(p.x,p.z)-tide<=.02)p.flooded=true;
      if(p.flooded)p.opacity=Math.max(0,p.opacity-dt/.4);
    }
    this.pool=this.pool.filter(p=>p.opacity>1e-5);
  }
  get tracks():readonly Track[]{return this.pool;}
  clear():void{this.pool=[];}
}

export type BirdState='search'|'alert'|'retreat'|'hide'|'recover'|'relocate';
export interface Bird extends SoyaPoint3 {
  state:BirdState; action:string; visible:boolean;yaw:number; elapsed:number; phase:number; support:-1|1;
}
export interface Creature extends SoyaPoint3 {
  id:string;subject:Subject;action:string;visible:boolean;yaw:number; phase:number; groupSize:number;
}
interface Flight {start:SoyaPoint3;end:SoyaPoint3;duration:number;elapsed:number}

/** Terrain occlusion at fixed D viewpoint. The scene keeps the two sightlines clear of props. */
export function visibleFromDeck(ground:SoyaGround,p:SoyaPoint3):boolean{
  const ox=DECK.x,oz=DECK.z,oy=ground(ox,oz)+1.60;
  if(!Number.isFinite(oy)||![p.x,p.z,p.y].every(Number.isFinite))return false;
  const dx=p.x-ox,dz=p.z-oz,d=Math.hypot(dx,dz);
  if(d<.02)return true;
  const n=Math.ceil(d/.025);
  // Test above terrain, stopping just short of the contact point so the mesh does not occlude itself.
  for(let i=1;i<n-1;i++){
    const t=i/n,y=ground(ox+dx*t,oz+dz*t);
    if(!Number.isFinite(y)||y>oy+(p.y-oy)*t+.002)return false;
  }
  const yaw=-Math.PI/2+.09, pitch=-11*Math.PI/180;
  const f=Math.sin(yaw)*dx+Math.cos(yaw)*dz;
  const dy=p.y-oy;
  const right=-Math.cos(yaw)*dx+Math.sin(yaw)*dz;
  const depth=f*Math.cos(pitch)+dy*Math.sin(pitch);
  const vertical=dy*Math.cos(pitch)-f*Math.sin(pitch);
  const h=Math.tan(19*Math.PI/180);
  return depth>.1&&Math.abs(vertical/depth)<=h&&Math.abs(right/depth)<=h*4/3;
}

/** Pure ecology state driven by actual successful walking, average water level and fixed 10Hz simulation. */
export class SoyaEcology {
  private readonly pool:Footprints;
  private animal:Bird;
  private others:Creature[]=[];
  private base=SPOTS.B as {x:number;z:number};
  private time=0;private accum=0;private tide=0;private runningT=0;private quietT=0;private cooldown=0;
  private contact=-1;private stepSide:-1|1=-1;private flight:Flight|null=null;
  private retreatTarget:SoyaPoint3|null=null;
  private retreatStart:SoyaPoint3|null=null;
  private initialized=false;
  constructor(private readonly ground:SoyaGround){
    this.pool=new Footprints(ground);
    const p=this.toGround(this.base);
    this.animal={...p,state:'search',action:'idle',visible:true,yaw:Math.PI/2,elapsed:0,phase:0,support:-1};
  }
  get bird():Readonly<Bird>{return this.animal;}
  get tracks():readonly Track[]{return this.pool.tracks;}
  get life():readonly Creature[]{return this.others;}
  private toGround(p:{x:number;z:number}):SoyaPoint3 {return {...p,y:this.ground(p.x,p.z)};}
  private dry(p:{x:number;z:number},margin=.09):boolean{
    const y=this.ground(p.x,p.z);return Number.isFinite(y)&&y-this.tide>margin;
  }
  private targetOnLand(from:{x:number;z:number}):SoyaPoint3|null{
    const points=[SPOTS.B,SPOTS.F].filter(p=>this.dry(p)).sort((a,b)=>distance(a,from)-distance(b,from));
    return points.length?this.toGround(points[0]):null;
  }
  private start(state:BirdState,action:string):void{
    this.animal.state=state;this.animal.action=action;this.animal.elapsed=0;this.contact=-1;
  }
  private addStep(p:{x:number;z:number},yaw:number):void{
    const side=this.stepSide;
    const x=p.x+Math.cos(yaw)*side*.041,z=p.z-Math.sin(yaw)*side*.041;
    this.pool.add(x,z,yaw,side,this.tide);
    this.animal.support=side;this.stepSide=side===1?-1:1;
  }
  private startFlight(end:SoyaPoint3):void{
    this.animal.visible=true;this.start('relocate','glide');
    const p=this.animal;
    this.flight={start:{x:p.x,z:p.z,y:p.y},end,elapsed:0,duration:Math.max(1.1,distance(p,end)/5)};
    this.animal.yaw=Math.atan2(end.x-p.x,end.z-p.z);
  }
  private moveToward(p:SoyaPoint3,u:number,start:SoyaPoint3):void {
    this.animal.x=start.x+(p.x-start.x)*u;this.animal.z=start.z+(p.z-start.z)*u;
    this.animal.y=this.ground(this.animal.x,this.animal.z);
  }
  tick({dt,tide,player,active=true}:EcologyFrame):void{
    if(!Number.isFinite(tide)||!Number.isFinite(dt)||dt<0||!active)return;
    this.tide=tide;
    if(!this.initialized){
      const p=this.targetOnLand(SPOTS.B);
      if(p){this.base={x:p.x,z:p.z};Object.assign(this.animal,p);}
      else this.animal.visible=false;
      this.initialized=true;
      if(p)this.addStep(p,this.animal.yaw);
    }
    // Prevent catch-up after paused/hidden tabs; main clock owns its own elapsed time.
    this.accum+=Math.min(dt,.25);
    while(this.accum>=.1-1e-8){
      this.accum=Math.max(0,this.accum-.1);this.step(.1,player);
    }
    // On the first partial frame flood handling still protects selectable old tracks.
    this.updateLife();
  }
  private step(dt:number,player:SoyaPlayer|null):void{
    this.time+=dt;
    this.pool.tick(dt,this.tide);
    const b=this.animal;
    b.elapsed+=dt;b.phase+=dt;
    this.cooldown=Math.max(0,this.cooldown-dt);
    const d=player?distance(player,b):Infinity;
    const v=player?Math.max(0,player.speed):0;
    this.runningT=player?.running&&v>3.4&&d<=11.5?this.runningT+dt:0;
    this.quietT=d>=6&&v<=.1?this.quietT+dt:0;
    if(this.flight){
      const f=this.flight;f.elapsed+=dt;const u=clamp(f.elapsed/f.duration,0,1);
      b.x=f.start.x+(f.end.x-f.start.x)*u;b.z=f.start.z+(f.end.z-f.start.z)*u;
      b.y=Math.max(this.tide+.1,this.ground(b.x,b.z)+.1,f.start.y+(f.end.y-f.start.y)*u)+Math.sin(Math.PI*u)*1.2;
      if(u>=1){
        this.flight=null;
        if(this.dry(f.end)){
          Object.assign(b,f.end);this.base={x:f.end.x,z:f.end.z};this.start('recover','land');this.addStep(b,b.yaw);this.cooldown=2;
        }else{b.visible=false;this.start('hide','glide');}
      }
      return;
    }
    if(b.state==='hide'){
      if(b.elapsed>=4&&d>=6){
        const p=this.targetOnLand(this.base);
        if(p){Object.assign(b,p);this.base={x:p.x,z:p.z};b.visible=true;this.start('recover','look');this.cooldown=2;}
      }
      return;
    }
    if(!this.dry(b)){
      const p=this.targetOnLand(b);
      if(p&&b.visible)this.startFlight(p);
      else{b.visible=false;this.start('hide','glide');}
      return;
    }
    if(!b.visible){ const p=this.targetOnLand(this.base); if(p){Object.assign(b,p);b.visible=true;this.start('recover','look');} return; }
    // Real contact movement, not input or rotating camera, causes disturbance.
    if(d<=3&&v>.1){this.addStep(b,b.yaw);b.visible=false;this.start('hide','glide');this.cooldown=2;return;}
    if(b.state==='retreat'&&this.retreatTarget&&this.retreatStart){
      const u=clamp(b.elapsed/1.2,0,1);
      this.moveToward(this.retreatTarget,u,this.retreatStart);
      if(!this.dry(b)){this.retreatTarget=null;this.retreatStart=null;b.visible=false;this.start('hide','glide');return;}
      const contact=Math.min(2,Math.floor(b.elapsed/.5));
      if(contact>this.contact){this.addStep(b,b.yaw);this.contact=contact;}
      if(u===1){this.base={x:b.x,z:b.z};this.retreatTarget=null;this.retreatStart=null;this.start('recover','look');this.cooldown=2;}
      return;
    }
    if(this.cooldown===0&&(this.runningT>=.3||(d<=5&&v>.1))&&player){
      const yaw=Math.atan2(b.x-player.x,b.z-player.z);
      const offsets=[0,.55,-.55,1.0,-1.0];
      const p=offsets.map(a=>this.toGround({x:b.x+2*Math.sin(yaw+a),z:b.z+2*Math.cos(yaw+a)}))
        .find(q=>this.dry(q)&&Math.min(distance(q,SPOTS.F),distance(q,SPOTS.B))<2.65&&[.25,.5,.75].every(k=>this.dry({x:b.x+(q.x-b.x)*k,z:b.z+(q.z-b.z)*k})));
      this.addStep(b,b.yaw);
      if(!p){b.visible=false;this.start('hide','glide');this.cooldown=2;}
      else { b.yaw=Math.atan2(p.x-b.x,p.z-b.z);this.retreatTarget=p;this.retreatStart={x:b.x,y:b.y,z:b.z};this.start('retreat','retreat');}
      return;
    }
    const alert=d<=14&&v>3.4||d<=8&&v>1.4;
    const holdAlert=b.state==='alert'&&((d<=15&&v>3.4)||(d<=9&&v>1.4));
    if(alert||holdAlert){
      if(b.state!=='alert')this.start('alert','look');
      if(player)b.yaw=Math.atan2(player.x-b.x,player.z-b.z);
      return;
    }
    if(b.state==='alert'&&b.elapsed<.4)return;
    if(this.quietT>=1.2&&b.state!=='recover'&&b.state!=='search')this.start('recover','look');
    if(b.state==='alert')this.start('recover','look');
    if(b.state==='recover'){
      b.action=b.elapsed<.6?'look':b.elapsed<1.25?'peck':'lift';
      if(b.elapsed>=2)this.start('search','idle');
      return;
    }
    // Walk within a small dry patch; three alternating contact events over .9 seconds.
    if(b.state!=='search')this.start('search','idle');
    const cycle=b.elapsed%4.5;
    const action=cycle<.9?'step3':cycle<1.4?'idle':cycle<2.25?'peck':cycle<3.2?'look':'preen';
    b.action=action;
    if(action==='step3'){
      const theta=(Math.floor(b.elapsed/4.5)%4)*Math.PI/2+Math.PI*.25;
      const end={x:this.base.x+Math.sin(theta)*.39*(cycle/.9),z:this.base.z+Math.cos(theta)*.39*(cycle/.9)};
      if(this.dry(end)){Object.assign(b,this.toGround(end));b.yaw=theta;}
      const contact=Math.floor(cycle/.3);
      if(contact!==this.contact){this.addStep(b,b.yaw);this.contact=contact;}
    }else this.contact=-1;
  }
  private updateLife():void{
    const t=this.time;const sample=(id:string,subject:Subject,x:number,z:number,action:string,yExtra=0,groupSize=1,wet=false):Creature=>{
      const y=this.ground(x,z), depth=this.tide-y;
      const valid=Number.isFinite(y)&&(wet?depth>=.18:depth<-.06);
      return {id,subject,x,z,y:subject==='shoal'?this.tide-.12:y+yExtra,action,visible:valid,yaw:t*.12,phase:t,groupSize};
    };
    const ripple=Math.sin(t*1.8), slow=Math.sin(t*.6);
    const gullAction=['rock','spread','fly','preen'][Math.floor(t/3)%4];
    const gullLift=gullAction==='fly'?Math.max(0,Math.sin((t%3)/3*Math.PI))*1.8:0;
    this.others=[
      sample('gull','gull',586,91,gullAction,gullLift),
      sample('heron','heron',590.5,90,Math.floor(t/2)%2?'lift':'look'),
      sample('crab','crab',589+Math.sin(t*2)*.35,85,Math.floor(t/1.2)%2?'claw':'side-step'),
      sample('hermit','hermit',592+Math.sin(t*.9)*.25,88,Math.floor(t/1.8)%3?'crawl':'shell'),
      sample('starfish','starfish',580,91,'bend',0,1,true),
      sample('shoal','shoal',579+slow*.4,90+ripple*.28,'turn',0,5,true),
      sample('butterfly','butterfly',621.6+slow*.22,123.9,'flutter',.65),
      sample('dragonfly','dragonfly',606.8+ripple*.35,88.1,'hover',1.05+.07*slow),
      sample('wildflower','wildflower',604,88,'sway')
    ];
    // Fish and starfish must remain below the water. No "swimming" on exposed sand.
    const fish=this.others.find(c=>c.subject==='shoal')!;
    fish.visible=fish.visible&&this.tide-this.ground(fish.x,fish.z)>.28;
  }
  candidates():SoyaCandidate[]{
    const out:SoyaCandidate[]=[];
    const b=this.animal;
    // Actual mid-flight is not saved as a standing observation.
    if(b.visible&&b.state!=='relocate'&&this.dry(b)&&visibleFromDeck(this.ground,{...b,y:b.y+.12})){
      out.push({id:'shorebird',subject:'shorebird',label:LABELS.shorebird,evidence:'direct',action:b.action,spot:spotFor(b),x:b.x,y:b.y+.05,z:b.z});
    }
    for(const p of [...this.pool.tracks].reverse()){
      if(!p.flooded&&this.dry(p,.02)&&visibleFromDeck(this.ground,{...p,y:p.y+.047})){
        out.push({id:p.id,subject:'shorebird',label:SOYA_T_TEXT.controller_011,evidence:'track',action:'three-toes',spot:spotFor(p),x:p.x,y:p.y+.047,z:p.z});
      }
    }
    for(const c of this.others){
      if(c.visible&&c.subject!=='shoal'&&c.subject!=='starfish'&&visibleFromDeck(this.ground,{...c,y:c.y+.1})){
        out.push({id:c.id,subject:c.subject,label:LABELS[c.subject],evidence:'direct',action:c.action,spot:`${c.subject}-site`,x:c.x,y:c.y+.1,z:c.z});
      }
    }
    // The verified paper box is a fallback, never proof of direct contact.
    if(!out.some(c=>c.subject==='shorebird'))out.push({id:'paper-trace',subject:'shorebird',label:SOYA_T_TEXT.ecology_017,evidence:'trace',action:'trace-board',spot:null,...this.toGround(DECK)});
    return out;
  }
  reset():void{
    this.pool.clear();this.initialized=false;this.accum=0;this.time=0;this.runningT=0;this.quietT=0;this.cooldown=0;this.flight=null;
    this.retreatTarget=null;this.retreatStart=null;this.base=SPOTS.B;Object.assign(this.animal,this.toGround(this.base),{visible:true,phase:0,support:-1,yaw:Math.PI/2});this.start('search','idle');this.others=[];
  }
}
