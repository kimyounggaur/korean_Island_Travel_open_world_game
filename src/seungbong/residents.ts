import { SEUNGBONG_RESIDENTS_T } from "../ui/texts";
// Seungbong inhabitants are an optional visual/interaction layer. They never own
// collision, navigation, tide, photo, or visit state.
export type SeungbongResidentId = 'baram' | 'haesol' | 'yeoul';
export type SeungbongAnimalId = 'morae' | 'gureum';
export type SeungbongActorId = SeungbongResidentId | SeungbongAnimalId;
export type SeungbongSeason = 'base' | 'default' | 'spring' | 'summer' | 'autumn' | 'winter';
export type ResidentPose = 'wash' | 'practice' | 'welcome' | 'tidy' | 'carve' | 'inspect' |
  'bell' | 'lamp' | 'pines' | 'tide' | 'notebook' | 'sketch' | 'stretch' | 'sniff' |
  'lie' | 'sleep' | 'sun' | 'doze' | 'follow' | 'sit' | 'performance' | 'retreat';
export type ResidentZone = 'stage' | 'workshop' | 'forest' | 'sunset' | 'waitingHall' | 'shelter';
export interface SeungbongActorPoint { x: number; y: number; z: number }
export interface SeungbongActorAnchor {
  zone: ResidentZone;
  point: SeungbongActorPoint;
}
export type SeungbongActorAnchors = Partial<Record<SeungbongActorId, Partial<Record<ResidentZone, SeungbongActorPoint>>>>;
export type ActorPhase = 'idle' | 'notice' | 'interact' | 'release';
export interface ActorSnapshot {
  id: SeungbongActorId;
  name: string;
  pose: ResidentPose;
  phase: ActorPhase;
  phaseTime: number;
  point: SeungbongActorPoint;
  yaw: number;
  visible: boolean;
  walking: boolean;
  earPulse: number;
}
export interface ResidentDialogue { id: SeungbongResidentId; text: string }
export interface ResidentFrame {
  /** Approved points supplied by layout validation; no point means no actor at that location. */
  anchors: SeungbongActorAnchors;
  player: SeungbongActorPoint;
  /** Positive, bounded real-world seconds. */
  dt: number;
  hour: number;
  active: boolean;
  onLand: boolean;
  warning?: boolean;
  blocked?: boolean;
  ready?: boolean;
  answered?: boolean;
  missedReply?: boolean;
  performing?: boolean;
  directionObserved?: boolean;
  reducedMotion?: boolean;
  level?: number;
  facing?: { x: number; z: number };
  /** Must provide approval from real ground + vetted zone for autonomous motion. */
  walkable?(x: number, z: number): number | undefined;
  /** Logical same-support/visibility tests, not merely distance. */
  sameSupport?(id: SeungbongResidentId, point: SeungbongActorPoint): boolean;
  lineOfSight?(id: SeungbongResidentId, point: SeungbongActorPoint): boolean;
  /** Conservative default: any actor near the player is onscreen. */
  isVisible?(point: SeungbongActorPoint): boolean;
  /** Only a validated spot beside a seat. */
  catYieldPoint?: SeungbongActorPoint;
}
export interface ResidentsSnapshot {
  actors: readonly ActorSnapshot[];
  nearby: SeungbongResidentId | null;
  dialogue: ResidentDialogue | null;
  followingDog: boolean;
}
export const RESIDENT_NAMES: Record<SeungbongActorId, string> = {
  baram: SEUNGBONG_RESIDENTS_T.residents_001, haesol: SEUNGBONG_RESIDENTS_T.residents_002, yeoul: SEUNGBONG_RESIDENTS_T.residents_003, morae: SEUNGBONG_RESIDENTS_T.residents_004, gureum: SEUNGBONG_RESIDENTS_T.residents_005
};
const IDS = ['baram', 'haesol', 'yeoul', 'morae', 'gureum'] as const;
const isResident = (id: SeungbongActorId): id is SeungbongResidentId =>
  id === 'baram' || id === 'haesol' || id === 'yeoul';
export function normalizeHour(hour: number): number {
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
}
export function residentSchedule(id: SeungbongActorId, hour: number, ready = false, performing = false):
{zone: ResidentZone; pose: ResidentPose} {
  const h = normalizeHour(hour), period = h >= 6 && h < 11 ? 0 : h >= 11 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3;
  if (id === 'baram' && (ready || performing)) return {zone:'stage', pose: performing ? 'performance' : 'welcome'};
  const schedule: Record<SeungbongActorId, readonly [ResidentZone, ResidentPose][]> = {
    baram: [['stage','wash'], ['stage','practice'], ['stage','welcome'], ['shelter','tidy']],
    haesol: [['workshop','carve'], ['workshop','inspect'], ['stage','bell'], ['workshop','lamp']],
    // The long forest/beach path remains closed until qualified. F/S/R are safe fallbacks.
    yeoul: [['forest','pines'], ['forest','tide'], ['sunset','notebook'], ['waitingHall','sketch']],
    morae: [['shelter','stretch'], ['workshop','sniff'], ['stage','lie'], ['shelter','sleep']],
    gureum: [['shelter','sun'], ['workshop','sun'], ['stage','doze'], ['workshop','sleep']]
  };
  const [zone, pose] = schedule[id][period];
  return {zone, pose};
}
export type SeungbongDayPeriod = 'mist' | 'day' | 'sunset' | 'prelude' | 'concert' | 'closing' | 'night';
export function seungbongDay(hour: number) {
  const h = normalizeHour(hour);
  const period: SeungbongDayPeriod = h >= 4 && h < 7 ? 'mist' : h >= 7 && h < 17 ? 'day' :
    h >= 17 && h < 18 ? 'sunset' : h >= 18 && h < 19 ? 'prelude' : h >= 19 && h < 21 ? 'concert' :
    h >= 21 && h < 22 ? 'closing' : 'night';
  return { period, eveningConcert: period === 'concert', outdoorLamps: h >= 17 || h < 4,
    crickets: h >= 18 && h < 22, fog: period === 'mist' };
}
export function festivalName(season: SeungbongSeason): string {
  return {base:SEUNGBONG_RESIDENTS_T.residents_006,default:SEUNGBONG_RESIDENTS_T.residents_006,spring:SEUNGBONG_RESIDENTS_T.residents_007,summer:SEUNGBONG_RESIDENTS_T.residents_008,autumn:SEUNGBONG_RESIDENTS_T.residents_009,winter:SEUNGBONG_RESIDENTS_T.residents_010}[season];
}
export function residentLine(id: SeungbongResidentId, frame: Pick<ResidentFrame,'ready'|'answered'|'missedReply'|'directionObserved'|'level'>): string {
  if (id === 'baram') {
    if (frame.answered) return SEUNGBONG_RESIDENTS_T.residents_011;
    if (frame.missedReply) return SEUNGBONG_RESIDENTS_T.residents_012;
    if (frame.ready) return SEUNGBONG_RESIDENTS_T.residents_013;
    return frame.directionObserved ? SEUNGBONG_RESIDENTS_T.residents_014 : SEUNGBONG_RESIDENTS_T.residents_015;
  }
  if (id === 'haesol') return SEUNGBONG_RESIDENTS_T.residents_016;
  const lv = frame.level;
  if (lv === undefined || !Number.isFinite(lv)) return SEUNGBONG_RESIDENTS_T.residents_017;
  if (lv <= -0.9) return SEUNGBONG_RESIDENTS_T.residents_018;
  if (lv >= 1.5) return SEUNGBONG_RESIDENTS_T.residents_019;
  return SEUNGBONG_RESIDENTS_T.residents_020;
}
function finitePoint(point: SeungbongActorPoint | undefined): point is SeungbongActorPoint {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}
function distance(a: SeungbongActorPoint, b: SeungbongActorPoint): number { return Math.hypot(a.x-b.x, a.z-b.z); }
function angleTo(a: SeungbongActorPoint, b: SeungbongActorPoint): number { return Math.atan2(b.x-a.x,b.z-a.z); }
function stepAngle(a: number, b: number, k: number) {
  const d = ((b-a+Math.PI*3)%(Math.PI*2))-Math.PI;
  return a+d*k;
}
function safeStep(from: SeungbongActorPoint, target: SeungbongActorPoint, dt: number,
                  walkable: ResidentFrame['walkable'], speed: number): SeungbongActorPoint | undefined {
  if (!walkable || !finitePoint(from) || !finitePoint(target)) return;
  const dist = distance(from,target);
  if (dist < 1e-3 || dt <= 0) return;
  const frac = Math.min(1, speed*dt/dist);
  const nx = from.x+(target.x-from.x)*frac, nz = from.z+(target.z-from.z)*frac;
  const steps = Math.max(1, Math.ceil(Math.hypot(nx-from.x,nz-from.z)/0.15));
  let y = from.y;
  for (let i=1;i<=steps;i++) {
    const v = walkable(from.x+(nx-from.x)*i/steps, from.z+(nz-from.z)*i/steps);
    if (v === undefined || !Number.isFinite(v) || Math.abs(v-y)>0.18) return;
    y = v;
  }
  return {x:nx,y,z:nz};
}
export class SeungbongResidents {
  private actors = new Map<SeungbongActorId, ActorSnapshot>();
  private currentFrame?: ResidentFrame;
  private dialogue: ResidentDialogue | null = null;
  private nearby: SeungbongResidentId | null = null;
  private dog = false;
  private catYield = false;
  private catTime = 0;
  private catNext = 8;
  private catPulse = 0;
  private noticed: SeungbongResidentId | null = null;
  private get snapshot(): ResidentsSnapshot {
    return { actors: [...this.actors.values()].map(a=>({...a,point:{...a.point}})), nearby:this.nearby, dialogue:this.dialogue, followingDog:this.dog };
  }
  talk(id: SeungbongResidentId): boolean {
    if (!this.currentFrame || this.nearby !== id || this.dialogue) return false;
    const actor = this.actors.get(id);
    if (!actor?.visible) return false;
    actor.phase = 'interact'; actor.phaseTime = 0;
    this.dialogue = {id,text:residentLine(id,this.currentFrame)};
    return true;
  }
  closeDialogue(): void {
    if (this.dialogue) {
      const actor = this.actors.get(this.dialogue.id);
      if (actor) { actor.phase='release'; actor.phaseTime=0; }
    }
    this.dialogue = null;
  }
  setDogFollowing(enabled: boolean): boolean {
    if (!enabled) {this.dog=false; return false;}
    const f=this.currentFrame, dog=this.actors.get('morae');
    this.dog=!!(f?.active && f.onLand && !f.warning && !f.blocked && dog?.visible &&
      distance(dog.point,f.player)<=2.2 && f.walkable?.(f.player.x,f.player.z)!==undefined);
    return this.dog;
  }
  yieldSeat(): void { this.catYield = true; }
  reset(): void {
    this.closeDialogue();this.actors.clear();this.dog=false;this.catYield=false;this.nearby=null;
    this.noticed=null;this.currentFrame=undefined;this.catTime=0;this.catNext=8;this.catPulse=0;
  }
  private interactionAllowed(id: SeungbongResidentId, actor: ActorSnapshot, f: ResidentFrame, radius: number): boolean {
    // Failing closed on missing visibility/support data avoids dialogue through walls.
    return actor.visible && distance(actor.point,f.player)<=radius && Math.abs(actor.point.y-f.player.y)<=0.7 &&
      f.sameSupport?.(id,actor.point)===true && f.lineOfSight?.(id,actor.point)===true;
  }
  update(f: ResidentFrame): ResidentsSnapshot {
    if (!f.active || !finitePoint(f.player)) {this.reset();return this.snapshot;}
    this.currentFrame=f;
    const dt=f.dt>0 && f.dt<=0.25 && Number.isFinite(f.dt) ? f.dt : 0;
    const clear=!f.warning && !f.blocked && f.onLand;
    if (!clear) {this.closeDialogue();this.dog=false;this.catYield=false;this.nearby=null;this.noticed=null;}
    if (this.dialogue) {
      const a=this.actors.get(this.dialogue.id);
      if (!a || !this.interactionAllowed(this.dialogue.id,a,f,2.7)) this.closeDialogue();
    }
    if (!f.reducedMotion) {
      this.catTime+=dt;this.catPulse=Math.max(0,this.catPulse-dt*2.6);
      if(this.catTime>=this.catNext){this.catTime=0;this.catPulse=1;this.catNext=this.catNext===8?9:this.catNext===9?7:8;}
    } else this.catPulse=0;
    for (const id of IDS) {
      const schedule=residentSchedule(id,f.hour,f.ready,f.performing);
      const own=f.anchors[id];
      const target=own?.[schedule.zone] ?? (own && Object.values(own).find(finitePoint));
      const a=this.actors.get(id);
      if(!finitePoint(target)){if(a)a.visible=false;continue;}
      if(!a){
        this.actors.set(id,{id,name:RESIDENT_NAMES[id],pose:schedule.pose,phase:'idle',phaseTime:0,
          point:{...target},yaw:angleTo(target,f.player),visible:true,walking:false,earPulse:0});
        continue;
      }
      a.visible=true; a.walking=false;
      if(f.warning) a.pose='retreat';
      a.phaseTime+=dt;
      if(a.phase==='release' && a.phaseTime>=.4) {a.phase='idle';a.phaseTime=0;}
      if(a.phase==='notice'||a.phase==='interact'||a.phase==='release'){
        a.yaw=stepAngle(a.yaw,angleTo(a.point,f.player),f.reducedMotion?1:Math.min(1,dt/.2));
        continue;
      }
      // In a warning, nobody beckons toward the beach or competes with navigation.
      a.pose=f.warning?'retreat':schedule.pose;
      let movementTarget=target;
      if(id==='gureum'){
        a.earPulse=this.catPulse;
        if(this.catYield && finitePoint(f.catYieldPoint)){ movementTarget=f.catYieldPoint; a.pose='sit'; }
      } else if(id==='morae' && this.dog){
        const face=f.facing, len=face?Math.hypot(face.x,face.z):0;
        const playerY=f.walkable?.(f.player.x,f.player.z);
        if(!clear||playerY===undefined||!Number.isFinite(playerY)||Math.hypot(a.point.x-f.player.x,a.point.z-f.player.z)>6||!face||len<1e-3){
          this.dog=false; a.pose='sit'; continue;
        }
        const vx=face.x/len,vz=face.z/len;
        const x=f.player.x-vx*1.8+vz*.55,z=f.player.z-vz*1.8-vx*.55;
        const py=f.walkable?.(x,z);
        if(py===undefined||!Number.isFinite(py)){a.pose='sit';continue;}
        movementTarget={x,y:py,z};a.pose='follow';
        // Never cross ahead of the player or walk underneath their feet.
        if(distance(a.point,f.player)<=.9||distance(a.point,movementTarget)<=.3){a.pose='sit';continue;}
        const ahead=(a.point.x-f.player.x)*vx+(a.point.z-f.player.z)*vz;
        if(ahead>0){a.pose='sit';continue;}
      }
      if(!clear||f.reducedMotion||distance(a.point,movementTarget)<.04) continue;
      const onscreen=f.isVisible?.(a.point)??distance(a.point,f.player)<60;
      const targetVisible=f.isVisible?.(movementTarget)??distance(movementTarget,f.player)<60;
      if(!onscreen&&!targetVisible&&id!=='morae') {a.point={...movementTarget};continue;}
      const next=safeStep(a.point,movementTarget,dt,f.walkable,id==='morae'?1.8:1.2);
      if(next && (id!=='morae'||!this.dog||distance(next,f.player)>.9)){
        a.yaw=stepAngle(a.yaw,angleTo(a.point,next),Math.min(1,dt/.2));
        a.point=next;a.walking=true;
      }
    }
    this.nearby=null;
    if(clear&&!this.dialogue){
      this.nearby=[...this.actors.values()].filter(a=>isResident(a.id)&&
        this.interactionAllowed(a.id as SeungbongResidentId,a,f,2.2))
        .sort((a,b)=>distance(a.point,f.player)-distance(b.point,f.player))[0]?.id as SeungbongResidentId|undefined ?? null;
      if(this.noticed!==this.nearby){
        const prior=this.noticed?this.actors.get(this.noticed):undefined;
        if(prior?.phase==='notice'){prior.phase='release';prior.phaseTime=0;}
        this.noticed=this.nearby;
        const actor=this.nearby?this.actors.get(this.nearby):undefined;
        if(actor?.phase==='idle'){actor.phase='notice';actor.phaseTime=0;}
      }
    }
    return this.snapshot;
  }
}

// Anchors are generated only from spatially approved geometry. Never change the
// real support or make actors enter the pier; stage deck is visual-only and a
// known exception to ground placement.
import { isSeungbongActorPoint, type SeungbongLayout } from './layout';
export function makeSeungbongActorAnchors(
  layout: SeungbongLayout,
  ground: (x:number,z:number)=>number,
): SeungbongActorAnchors {
  const anchors: SeungbongActorAnchors = {};
  const used: {point:SeungbongActorPoint;id:SeungbongActorId}[]=[];
  const set=(id:SeungbongActorId,zone:ResidentZone,p:SeungbongActorPoint)=>{
    if(!finitePoint(p))return;
    (anchors[id]??={})[zone]=p;used.push({id,point:p});
  };
  const stage=layout.fixtures.stage;
  if(stage){
    set('baram','stage',{x:stage.x-.65,y:stage.y+.16,z:stage.z});
    set('haesol','stage',{x:stage.x-.45,y:stage.y+.16,z:stage.z-1.9});
    set('morae','stage',{x:stage.x-.9,y:stage.y+.16,z:stage.z+1.8});
    set('gureum','stage',{x:stage.x+.75,y:stage.y+.16,z:stage.z+1.8});
  }
  const zones: Record<SeungbongActorId,readonly ResidentZone[]>={
    baram:['stage','shelter'],haesol:['workshop','stage'],yeoul:['forest','sunset','waitingHall'],
    morae:['shelter','workshop','stage'],gureum:['shelter','workshop','stage']
  };
  for(const id of IDS)for(const zone of zones[id]){
    if(anchors[id]?.[zone])continue;
    const q=layout.zones[zone];if(!q)continue;
    // Choose available spots with room beside the primary access line.
    const candidates:{x:number;z:number}[]=[];
    const shift=IDS.indexOf(id)*Math.PI/5;
    for(const r of [1.65,2.1,2.45,1.4,1.25,2.85,3.2]){
      if(r+.22>=q.clearRadius) continue;
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8+shift;candidates.push({x:q.x+r*Math.cos(a),z:q.z+r*Math.sin(a)});
      }
    }
    for(const p of candidates){
      if(!isSeungbongActorPoint(layout,p.x,p.z)||
        used.some(other=>other.id!==id&&distance(other.point,{...p,y:0})<.75)) continue;
      if(![[.18,0],[-.18,0],[0,.18],[0,-.18]].every(([dx,dz])=>isSeungbongActorPoint(layout,p.x+dx,p.z+dz)))continue;
      const y=ground(p.x,p.z);if(!Number.isFinite(y)||y<layout.dryFloor)continue;
      set(id,zone,{...p,y});break;
    }
  }
  return anchors;
}
export function seungbongActorGround(layout:SeungbongLayout,ground:(x:number,z:number)=>number,x:number,z:number):number|undefined {
  if(!isSeungbongActorPoint(layout,x,z))return;
  const y=ground(x,z);
  return Number.isFinite(y)&&y>=layout.dryFloor?y:undefined;
}
