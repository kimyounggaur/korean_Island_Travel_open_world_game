import { DEOKJEOK_COPY } from "../ui/deokjeok-scene-copy";
import type { DeokjeokLayout, DeokjeokZoneId } from './layout';
import { deokjeokBlocked, isVillageWalk } from './layout';
import type { XZ } from '../world/pier-plan';

export type ResidentId='doyun'|'yunseul'|'naru'|'eunha'|'danchu'|'bori';
export type ResidentTask='rope'|'cloth'|'frame'|'chair'|'greet'|'rest'|'walk'|'music'|'lamp'|'sleep';
export interface Resident {
 id:ResidentId; name:string; role:string; zone:DeokjeokZoneId; animal:boolean;
 outfit:number; accent:number; first:string;
}
export const RESIDENTS:readonly Resident[]=[
 {id:'doyun',name:DEOKJEOK_COPY.residents_01,role:DEOKJEOK_COPY.residents_02,zone:'D',animal:false,outfit:0x234856,accent:0xba4a39,first:DEOKJEOK_COPY.residents_03},
 {id:'yunseul',name:DEOKJEOK_COPY.residents_04,role:DEOKJEOK_COPY.residents_05,zone:'W',animal:false,outfit:0xe9d7ab,accent:0x398985,first:DEOKJEOK_COPY.residents_06},
 {id:'naru',name:DEOKJEOK_COPY.residents_07,role:DEOKJEOK_COPY.residents_08,zone:'G',animal:false,outfit:0xb67e4d,accent:0x785333,first:DEOKJEOK_COPY.residents_09},
 {id:'eunha',name:DEOKJEOK_COPY.residents_10,role:DEOKJEOK_COPY.residents_11,zone:'C',animal:false,outfit:0x7d8978,accent:0xaacbaa,first:DEOKJEOK_COPY.residents_12},
 {id:'danchu',name:DEOKJEOK_COPY.residents_13,role:DEOKJEOK_COPY.residents_14,zone:'W',animal:true,outfit:0xcc7c43,accent:0xffead0,first:DEOKJEOK_COPY.residents_15},
 {id:'bori',name:DEOKJEOK_COPY.residents_16,role:DEOKJEOK_COPY.residents_17,zone:'I',animal:true,outfit:0x9d6740,accent:0xe5c493,first:DEOKJEOK_COPY.residents_18},
];
export interface Schedule {zone:DeokjeokZoneId;task:ResidentTask;slot:0|1}
export function residentSchedule(id:ResidentId,hour:number):Schedule{
 const h=((Number.isFinite(hour)?hour:12)%24+24)%24;
 const night=h<6||h>=21, late=h>=16&&h<19, music=h>=19&&h<21, afternoon=h>=10&&h<16;
 if(id==='doyun')return {zone:'D',task:night?'rest':late?'greet':music?'music':'rope',slot:afternoon||late?1:0};
 if(id==='yunseul')return {zone:'W',task:night?'rest':music?'music':'cloth',slot:afternoon||late?1:0};
 if(id==='naru')return {zone:'G',task:night?'rest':music?'music':late?'greet':'frame',slot:afternoon||late?1:0};
 if(id==='eunha')return {zone:'C',task:night?'lamp':music?'music':late?'lamp':afternoon?'greet':'chair',slot:afternoon||late?1:0};
 if(id==='danchu')return {zone:'W',task:night||afternoon?'sleep':'rest',slot:1};
 return {zone:'I',task:night?'sleep':music||late?'greet':afternoon?'walk':'rest',slot:1};
}
/** Dialogue does not claim the appearance of a nonexistent or stale flag. */
export function residentDialogue(id:ResidentId,met:boolean,flag?:{motif:string;ink:string}|null):string{
 const r=RESIDENTS.find(r=>r.id===id);
 if(!r)return '';
 if(!met)return r.first;
 if(id==='doyun'&&flag){
  if(flag.motif==='pine')return flag.ink==='light'?DEOKJEOK_COPY.residents_19:DEOKJEOK_COPY.residents_20;
  if(flag.motif==='pebble')return DEOKJEOK_COPY.residents_21;
  if(flag.motif==='reed')return DEOKJEOK_COPY.residents_22;
 }
 const lines:Record<ResidentId,string>={doyun:DEOKJEOK_COPY.residents_23,yunseul:DEOKJEOK_COPY.residents_24,naru:DEOKJEOK_COPY.residents_25,eunha:DEOKJEOK_COPY.residents_26,danchu:DEOKJEOK_COPY.residents_27,bori:DEOKJEOK_COPY.residents_28};
 return lines[id];
}
/** All waiting spots remain in the checked dry standing circle, off the central loop. */
export function residentSpot(layout:DeokjeokLayout,id:ResidentId,schedule:Schedule):XZ|null{
 const z=layout.zones[schedule.zone];if(!z)return null;
 const r=z.radius-(id==='bori'?.1:.25);
 // Outward vectors avoid incoming path and adjacent workshop facade.
 const base:Partial<Record<DeokjeokZoneId,number>>={I:Math.PI/2,W:-Math.PI/2,D:-Math.PI/2,G:0,C:Math.PI/2};
 const a=(base[schedule.zone]??0)+(schedule.slot?-.5:.45)+(id==='danchu'?1.15:0);
 // Standing spots must be off the center path; use an alternate angle if needed.
 for(let i=0;i<16;i++){
  const theta=a+i*Math.PI/8,p={x:z.x+r*Math.cos(theta),z:z.z+r*Math.sin(theta)};
  if(!deokjeokBlocked(layout,p.x,p.z,.35)&&isVillageWalk(layout,p.x,p.z))return p;
 }
 return null;
}
export function residentCanFollow(layout:DeokjeokLayout,x0:number,z0:number,x1:number,z1:number):boolean{
 const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.25));
 for(let i=0;i<=n;i++)if(!isVillageWalk(layout,x0+(x1-x0)*i/n,z0+(z1-z0)*i/n))return false;
 return true;
}
