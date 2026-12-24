/** Fictional residents of the Mungap game village. This model is deliberately
 * independent of navigation, gifts, journal writes, and the user's clock. */
import { MUNGAP_GARDEN } from './garden';
import { MUNGAP_VILLAGE_LIFE_T } from '../data/mungap-layout';
import { MUNGAP_POINTS } from './layout';
import { MUNGAP_ROUTES } from './routes';

export const RESIDENT_IDS=['kkotnim','dodam','bomi','yeoul','chorok'] as const;
export const ANIMAL_IDS=['duri','moka'] as const;
export type MungapResidentId=typeof RESIDENT_IDS[number];
export type MungapAnimalId=typeof ANIMAL_IDS[number];
export type MungapLifeId=MungapResidentId|MungapAnimalId;
export type MungapDayPart=0|1|2|3|4|5;
type XZ={x:number;z:number};
export interface MungapLifeTraveler extends XZ {
  moving?:boolean;
  running?:boolean;
  /** Existing, verified game walk gate. Unprovided means that animals do not follow. */
  reachable?:(x:number,z:number)=>boolean;
}
export interface MungapLifeState extends XZ {id:MungapLifeId;active:boolean;activity:string;moving:boolean;heading:number;following:boolean}
export interface MungapResidentPrompt {id:MungapLifeId;name:string;message:string;activity:string}
const PEOPLE=MUNGAP_VILLAGE_LIFE_T.people;
const SITES={
  seeds:{x:-513.1,z:1224.4},
  flower:{x:-508.5,z:1208.7},
  garden:{x:-501.8,z:1219},
  workshop:{x:-484.9,z:1224.4},
  cafe:{x:-489.5,z:1208.9},
  plazaWest:{x:-500.5,z:1239.2},
  plazaEast:{x:-497.8,z:1239.5},
  grove:{x:-493.8,z:1234.8},
  wall:{x:-512.0,z:1226},
  seat:{x:-488.5,z:1212},
  shared:{x:-505,z:1234},
  workshopBack:{x:-485.3,z:1225.1},
  shelter:{x:-496.3,z:1219},
  animalWest:{x:-510.0,z:1220.5},
  animalEast:{x:-489.5,z:1215},
  animalPlaza:{x:-500.8,z:1235.7},
} as const;
interface Routine {site:keyof typeof SITES;activity:string}
const routine=(site:keyof typeof SITES,activity:string):Routine=>({site,activity});
/** Distinct occupied alcoves, outside the main path. Day parts use the game's
 * own sea clock, not wall-clock time; night never locks permissive gift UI. */
const ROUTINES:Record<MungapLifeId,readonly [Routine,Routine,Routine,Routine,Routine,Routine]>={
  kkotnim:[routine('garden',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[0]),routine('garden',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[1]),routine('plazaWest',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[2]),routine('shared',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[3]),routine('garden',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[4]),routine('plazaWest',MUNGAP_VILLAGE_LIFE_T.activities.kkotnim[5])],
  dodam:[routine('workshop',MUNGAP_VILLAGE_LIFE_T.activities.dodam[0]),routine('workshop',MUNGAP_VILLAGE_LIFE_T.activities.dodam[1]),routine('plazaEast',MUNGAP_VILLAGE_LIFE_T.activities.dodam[2]),routine('workshopBack',MUNGAP_VILLAGE_LIFE_T.activities.dodam[3]),routine('workshop',MUNGAP_VILLAGE_LIFE_T.activities.dodam[4]),routine('workshop',MUNGAP_VILLAGE_LIFE_T.activities.dodam[5])],
  bomi:[routine('seeds',MUNGAP_VILLAGE_LIFE_T.activities.bomi[0]),routine('seeds',MUNGAP_VILLAGE_LIFE_T.activities.bomi[1]),routine('shared',MUNGAP_VILLAGE_LIFE_T.activities.bomi[2]),routine('flower',MUNGAP_VILLAGE_LIFE_T.activities.bomi[3]),routine('flower',MUNGAP_VILLAGE_LIFE_T.activities.bomi[4]),routine('seeds',MUNGAP_VILLAGE_LIFE_T.activities.bomi[5])],
  yeoul:[routine('cafe',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[0]),routine('cafe',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[1]),routine('seat',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[2]),routine('cafe',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[3]),routine('seat',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[4]),routine('cafe',MUNGAP_VILLAGE_LIFE_T.activities.yeoul[5])],
  chorok:[routine('wall',MUNGAP_VILLAGE_LIFE_T.activities.chorok[0]),routine('grove',MUNGAP_VILLAGE_LIFE_T.activities.chorok[1]),routine('grove',MUNGAP_VILLAGE_LIFE_T.activities.chorok[2]),routine('plazaEast',MUNGAP_VILLAGE_LIFE_T.activities.chorok[3]),routine('grove',MUNGAP_VILLAGE_LIFE_T.activities.chorok[4]),routine('grove',MUNGAP_VILLAGE_LIFE_T.activities.chorok[5])],
  duri:[routine('animalPlaza',MUNGAP_VILLAGE_LIFE_T.activities.duri[0]),routine('animalWest',MUNGAP_VILLAGE_LIFE_T.activities.duri[1]),routine('animalPlaza',MUNGAP_VILLAGE_LIFE_T.activities.duri[2]),routine('animalWest',MUNGAP_VILLAGE_LIFE_T.activities.duri[3]),routine('animalEast',MUNGAP_VILLAGE_LIFE_T.activities.duri[4]),routine('animalPlaza',MUNGAP_VILLAGE_LIFE_T.activities.duri[5])],
  moka:[routine('shelter',MUNGAP_VILLAGE_LIFE_T.activities.moka[0]),routine('shelter',MUNGAP_VILLAGE_LIFE_T.activities.moka[1]),routine('animalEast',MUNGAP_VILLAGE_LIFE_T.activities.moka[2]),routine('shelter',MUNGAP_VILLAGE_LIFE_T.activities.moka[3]),routine('shelter',MUNGAP_VILLAGE_LIFE_T.activities.moka[4]),routine('shelter',MUNGAP_VILLAGE_LIFE_T.activities.moka[5])],
};
const ALL_IDS=[...RESIDENT_IDS,...ANIMAL_IDS] as const;
export function mungapDayPart(hour:number):MungapDayPart {
  const h=Number.isFinite(hour)?((hour%24)+24)%24:0;
  return h<6||h>=21?5:h<9?0:h<12?1:h<15?2:h<18?3:4;
}
export function mungapRoutine(id:MungapLifeId,hour:number):MungapLifeState {
  const part=mungapDayPart(hour),r=ROUTINES[id][part];
  return {id,...SITES[r.site],active:part!==5||id==='duri'||id==='moka',activity:r.activity,moving:false,heading:Math.PI,following:false};
}
export function mungapResidentMessage(id:MungapLifeId,hour:number):MungapResidentPrompt {
  return {id,...PEOPLE[id],activity:mungapRoutine(id,hour).activity};
}
/** Closest distance to one of the already-defined training village paths. */
export function mungapPathDistance(x:number,z:number):number {
  let best=Infinity;
  for(const route of MUNGAP_ROUTES){
    const a=MUNGAP_POINTS[route.from],b=MUNGAP_POINTS[route.to],dx=b.x-a.x,dz=b.z-a.z;
    const t=Math.min(1,Math.max(0,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));
    best=Math.min(best,Math.hypot(x-a.x-t*dx,z-a.z-t*dz));
  }
  return best;
}
function animalWalkAllowed(x:number,z:number,gate:MungapLifeTraveler['reachable']):boolean {
  const garden=MUNGAP_GARDEN;
  // No dog on the pier or inside the player's editable garden.
  return !!gate&&z>1205&&(x<garden.minX||x>garden.maxX||z<garden.minZ||z>garden.maxZ)&&
    mungapPathDistance(x,z)<=.65&&gate(x,z);
}
/** One proximity prompt, stable while inside the dismissal radius. NPCs are
 * non-blocking visuals and gifts remain entirely in the journal transaction. */
export class MungapVillageLife {
  private part:MungapDayPart|null=null;
  private states:MungapLifeState[]=[];
  private candidate:MungapLifeId|null=null;
  private stable=0;
  private prompt:MungapResidentPrompt|null=null;
  private previous:XZ|null=null;
  private followSeconds=0;
  private followSpent=false;
  private follower=false;
  get characters():readonly MungapLifeState[]{return this.states;}
  get nearby():MungapResidentPrompt|null{return this.prompt;}
  update(hour:number,dt:number,player:MungapLifeTraveler|null,paused:boolean):void {
    const elapsed=Number.isFinite(dt)&&dt>=0&&dt<=.25?dt:0;
    const part=mungapDayPart(hour);
    // Paused dialogue or other panel: don't move residents between activity
    // sites mid-conversation. Initialize once for the very first frame.
    if(this.part===null||(!paused&&this.part!==part)){
      this.part=part;this.states=ALL_IDS.map(id=>mungapRoutine(id,hour));
      this.prompt=null;this.candidate=null;this.stable=0;this.follower=false;
    }
    if(paused)return;
    const valid=!!player&&Number.isFinite(player.x)&&Number.isFinite(player.z);
    if(!valid||!player){
      this.previous=null;this.prompt=null;this.candidate=null;this.stable=0;
      this.followSeconds=0;this.followSpent=false;this.follower=false;
      const dog=this.states.find(s=>s.id==='duri');if(dog)Object.assign(dog,mungapRoutine('duri',hour));
      return;
    }
    const moved=this.previous?Math.hypot(player.x-this.previous.x,player.z-this.previous.z)>Math.max(.012,elapsed*.08):false;
    const moving=player.moving===true||moved;
    const promptAt=this.states.find(s=>s.id===this.prompt?.id&&s.active);
    if(this.prompt&&(!promptAt||Math.hypot(player.x-promptAt.x,player.z-promptAt.z)>2.8))this.prompt=null;
    if(!this.prompt){
      const nearest=this.states.filter(s=>s.active&&Math.hypot(player.x-s.x,player.z-s.z)<=2.2)
        .sort((a,b)=>Math.hypot(player.x-a.x,player.z-a.z)-Math.hypot(player.x-b.x,player.z-b.z))[0];
      if(!nearest||moving){this.stable=0;this.candidate=null;}
      else{
        if(this.candidate!==nearest.id){this.candidate=nearest.id;this.stable=0;}
        this.stable+=elapsed;
        if(this.stable>=.3-1e-8)this.prompt=mungapResidentMessage(nearest.id,hour);
      }
    }
    const dog=this.states.find(s=>s.id==='duri')!;
    dog.moving=false;dog.following=false;
    const dist=Math.hypot(dog.x-player.x,dog.z-player.z);
    if(this.part!==5&&!this.followSpent&&moving&&dist<=2.5&&player.reachable&&animalWalkAllowed(player.x,player.z,player.reachable))this.follower=true;
    if(this.follower){
      const dx=player.x-dog.x,dz=player.z-dog.z,n=Math.hypot(dx,dz);
      const step=Math.min(Math.max(0,n-1.8),elapsed*2.4);
      const x=dog.x+(n>0?dx/n*step:0),z=dog.z+(n>0?dz/n*step:0);
      const safe=animalWalkAllowed(player.x,player.z,player.reachable)&&animalWalkAllowed(x,z,player.reachable);
      if(!safe||this.followSeconds>=8||n>5){
        this.follower=false;this.followSpent=true;
      } else {
        this.followSeconds=Math.min(8,this.followSeconds+elapsed);
        dog.x=x;dog.z=z;dog.heading=Math.atan2(dx,dz);dog.moving=step>0;dog.following=true;
      }
    }
    if(this.followSpent&&dist>5){this.followSpent=false;this.followSeconds=0;Object.assign(dog,mungapRoutine('duri',hour));}
    this.previous={x:player.x,z:player.z};
  }
}
