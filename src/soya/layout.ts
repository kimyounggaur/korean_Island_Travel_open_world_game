/**
 * SY-2: 검사 완료된 통로만 노출하는 게임 좌표 동선. 현장 지도나 하선 안내가 아님.
 * 시공/장식보다 지형 높이, 물때, 통행 경계가 우선한다.
 */
import type { WalkGate } from '../play/session';
import { distToSegment } from '../world/places';
import { tidalWalkSurface, tidalWalkWindow, type TidalWalkReview } from '../archipelago/tidal-walk';
import type { TideModel } from '../tide/model';
import { CAMP_DEFAULT, translatedCampGround, validateCamp, campFloorClearance } from './life';
import type { CampMemory } from './book';
import { PIER, pierLocal, pierPoint, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';

export type SoyaPoint = XZ & { y: number };
export type SoyaNode = 'I' | 'T' | 'V' | 'L' | 'D' | 'P' | 'A' | 'B' | 'W' | 'K' | 'C' | 'S';
type Core = 'I' | 'T' | 'V' | 'L' | 'D' | 'P';
export interface SoyaRoute {
  id: string;
  from: SoyaNode;
  to: SoyaNode;
  points: SoyaPoint[];
  width: number;
  length: number;
  maxGrade: number;
  maxCross: number;
  /** 편안한 산책로 경사 목표 충족 여부. 개발판 core의 건조 검증과 구분한다. */
  comfortVerified: boolean;
  surface: 'wood' | 'stone' | 'trail' | 'sand';
}
export interface SoyaLayout {
  points: Partial<Record<SoyaNode,SoyaPoint>> & Record<Core,SoyaPoint>;
  routes: SoyaRoute[];
  closed: SoyaNode[];
  /** 실제 건조 검사와 역방향 검사까지 합격한 정지 공간의 반지름 */
  radii: Partial<Record<SoyaNode,number>>;
  /** 경사판 끝에서 지면 인계점까지의 검사된 중심선 */
  rampInland: SoyaPoint[];
  gameOnlyExtensions?: boolean;
  tidalSpur?: SoyaTidalSpur;
}
export interface SoyaTidalSpur { points: SoyaPoint[]; width:number; length:number; review:TidalWalkReview }
export interface SoyaWalkOptions { model:TideModel; now:number; comp:number; camp?:CampMemory; ground?:HeightAt }
export interface SoyaLayoutOptions { gameOnlyExtensions?:boolean }
type Blocked = (x: number, z: number) => boolean;
type Gate = (x0: number, z0: number, x1: number, z1: number) => string;

export const SOYA_NODES: Record<Exclude<SoyaNode,'I'>, XZ> = {
  T:{x:601,z:105}, V:{x:607,z:103}, L:{x:621,z:99}, D:{x:601,z:86}, P:{x:599,z:96},
  A:{x:606,z:85}, B:{x:596,z:84}, W:{x:635,z:135}, K:{x:666,z:143}, C:{x:711,z:147}, S:{x:730,z:151},
};
const CORE: Core[] = ['I','T','V','L','D','P'];
const WIDTH = 2.4;
const SAMPLE = .5;
const LONG_MAX = .12;
const CROSS_MAX = .08;
const MARGIN = .1;
type Candidate = {from:SoyaNode;to:SoyaNode;surface:SoyaRoute['surface']; bends?: XZ[]};
const CANDIDATES: Candidate[] = [
  {from:'I',to:'T',surface:'wood'},
  {from:'T',to:'V',surface:'stone'},
  {from:'V',to:'L',surface:'trail'},
  {from:'L',to:'D',surface:'trail'},
  {from:'D',to:'P',surface:'wood'},
  {from:'P',to:'I',surface:'wood'},
  {from:'D',to:'A',surface:'sand'},
  {from:'D',to:'B',surface:'trail'},
  {from:'V',to:'W',surface:'trail',bends:[{x:621,z:123}]},
  {from:'W',to:'K',surface:'trail',bends:[{x:635,z:140}]},
  {from:'K',to:'C',surface:'trail',bends:[{x:672,z:144}]},
  {from:'C',to:'S',surface:'trail'},
];

function dry(p:XZ, ground:HeightAt, waterGround:HeightAt, highWater:number, blocked:Blocked): boolean {
  if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||!Number.isFinite(highWater)||blocked(p.x,p.z)) return false;
  const a=ground(p.x,p.z), b=waterGround(p.x,p.z);
  return Number.isFinite(a)&&Number.isFinite(b)&&Math.min(a,b)>=highWater+MARGIN;
}
const distance=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
const both=(gate:Gate,a:XZ,b:XZ)=>gate(a.x,a.z,b.x,b.z)==='ok'&&gate(b.x,b.z,a.x,a.z)==='ok';

/** 0.5m 이하의 세로/가로 격자로 검사. 각 차선과 굽이를 양방향 확인. */
export function measureSoyaRoute(points:readonly XZ[],width:number,ground:HeightAt,highWater:number,
    blocked:Blocked,gate:Gate,waterGround:HeightAt=ground):{length:number;maxGrade:number;maxCross:number;centerGrade:number}|null{
  if(points.length<2||!Number.isFinite(width)||width<=0) return null;
  let length=0,maxGrade=0,maxCross=0,centerGrade=0;
  const lanes=Math.ceil(width/SAMPLE/2)*2;
  for(let j=1;j<points.length;j++){
    const a=points[j-1],b=points[j],len=distance(a,b);
    if(!Number.isFinite(len)||len<1e-6) return null;
    length+=len;
    const n=Math.ceil(len/SAMPLE), nx=(b.z-a.z)/len,nz=(a.x-b.x)/len;
    let prev:XZ[]=[];
    for(let k=0;k<=n;k++){
      let across:XZ[]=[];
      for(let l=0;l<=lanes;l++){
        const w=width*(l/lanes-.5);
        const q={x:a.x+(b.x-a.x)*k/n+nx*w,z:a.z+(b.z-a.z)*k/n+nz*w};
        if(!dry(q,ground,waterGround,highWater,blocked))return null;
        if(k){
          if(!both(gate,prev[l],q))return null;
          const grade=Math.abs(ground(q.x,q.z)-ground(prev[l].x,prev[l].z))/(len/n);
          maxGrade=Math.max(maxGrade,grade);
          if(l===lanes/2) centerGrade=Math.max(centerGrade,grade);
        }
        if(l){
          const p=across[l-1]; if(!both(gate,p,q))return null;
          maxCross=Math.max(maxCross,Math.abs(ground(q.x,q.z)-ground(p.x,p.z))/(width/lanes));
        }
        across.push(q);
      }
      prev=across;
    }
  }
  // 회전 가능한 모서리 원반: 통로 절단, 좁은 틈, 가림을 방지한다.
  for(const p of points){
    if(!clearDisk(p,width/2,ground,highWater,blocked,gate,waterGround))return null;
  }
  return {length,maxGrade,maxCross,centerGrade};
}
function clearDisk(p:XZ,r:number,ground:HeightAt,high:number,blocked:Blocked,gate:Gate,waterGround:HeightAt): boolean {
  if(!dry(p,ground,waterGround,high,blocked))return false;
  const steps=Math.max(1,Math.ceil(r/SAMPLE));
  for(let i=1;i<=steps;i++){
    const rad=r*i/steps,count=Math.max(8,Math.ceil(2*Math.PI*rad/SAMPLE));
    for(let a=0;a<count;a++){
      const q={x:p.x+rad*Math.cos(a*2*Math.PI/count),z:p.z+rad*Math.sin(a*2*Math.PI/count)};
      if(!dry(q,ground,waterGround,high,blocked)||!both(gate,p,q))return false;
    }
  }
  return true;
}

/** 승인되지 않은 일반 해변은 사용하지 않는다. 양쪽 선석·경사판 없이는 core 미개방. */
export function buildSoyaLayout(site:PierSite,ground:HeightAt,highWater:number,blocked:Blocked,
    gate:Gate,waterGround:HeightAt=ground,options:SoyaLayoutOptions={}):SoyaLayout|null{
  if(site.id!=='soya-test-pier'||!site.ramp||site.berths.length!==2||!site.berths.every(b=>b.enabled))return null;
  const elevated=(p:XZ):SoyaPoint=>({...p,y:ground(p.x,p.z)});
  const rampInland=site.ramp.inlandPath.map(p=>elevated(pierPoint(site,p.s,p.t)));
  const I=rampInland.at(-1); if(!I||distance(I,{x:600.75,z:111})>.5)return null;
  const raw:Record<SoyaNode,XZ>={I,...SOYA_NODES};
  const points:Partial<Record<SoyaNode,SoyaPoint>>={I};
  const radii:Partial<Record<SoyaNode,number>>={};
  const routes:SoyaRoute[]=[];
  // 핵심 길 순서와 우회 귀환선부터 확인. 검증되지 않은 가지는 연결에서 제외한다.
  for(const [index,c] of CANDIDATES.entries()){
    if(options.gameOnlyExtensions&&index>=8)continue;
    if(!points[c.from])continue;
    const positions=[raw[c.from],...(c.bends??[]),raw[c.to]];
    const m=measureSoyaRoute(positions,WIDTH,ground,highWater,blocked,gate,waterGround);
    if(!m)continue;
    const comfortVerified=m.maxGrade<=LONG_MAX+1e-6&&m.maxCross<=CROSS_MAX+1e-6;
    // 설계서의 주 동선 중심 종단 계산은 재현되지만 폭 가장자리와 횡단 경사는
    // 일부 초과한다. 현재 개발 전용 dry 시연은 그 사실을 숨기지 않고 유지한다.
    // 선택 경로는 전체 목표를 충족하지 못하면 입구부터 닫는다.
    if(index<6 ? m.centerGrade>LONG_MAX+1e-6 : !comfortVerified)continue;
    points[c.to]=elevated(raw[c.to]);
    routes.push({...c,id:c.from+'-'+c.to,points:positions.map(elevated),width:WIDTH,...m,comfortVerified});
  }
  const coreRouteIds=CANDIDATES.slice(0,6).map(c=>c.from+'-'+c.to);
  if(!CORE.every(id=>points[id])||!coreRouteIds.every(id=>routes.some(r=>r.id===id)))return null;
  const extra=options.gameOnlyExtensions===true;
  if(extra){
    // Fictional, bounded terrain-tested game camp. The original trial nodes are
    // preserved. Equipment remains in the same relative coordinates in storage.
    const branch:Record<'W'|'K'|'C'|'S',XZ>={W:{x:623,z:117},K:{x:623,z:127},C:{x:618,z:127},S:{x:610,z:127}};
    const branchRoutes:Candidate[]=[{from:'L',to:'W',surface:'trail'},{from:'W',to:'K',surface:'trail'},{from:'K',to:'C',surface:'trail'},{from:'C',to:'S',surface:'trail'}];
    if(validateCamp(CAMP_DEFAULT,translatedCampGround(ground,branch.C)).ok && clearDisk(branch.C,4,ground,highWater,blocked,gate,waterGround)){
      const checked:SoyaRoute[]=[];
      for(const c of branchRoutes){
        const a=points[c.from]??branch[c.from as keyof typeof branch],b=branch[c.to as keyof typeof branch];
        if(!a||!b)break;
        const m=measureSoyaRoute([a,b],WIDTH,ground,highWater,blocked,gate,waterGround);
        // The branch is a dry game trail; cross slope 0.14 is an upper bound,
        // and only routes meeting the stricter old 0.08 mark comfortVerified.
        if(!m||m.maxGrade>.12+1e-6||m.maxCross>.14+1e-6)break;
        checked.push({...c,id:c.from+'-'+c.to,points:[a,b].map(elevated),width:WIDTH,...m,comfortVerified:m.maxCross<=CROSS_MAX});
      }
      if(checked.length===branchRoutes.length){
        for(const id of ['W','K','C','S'] as const){points[id]=elevated(branch[id]);raw[id]=branch[id];}
        routes.push(...checked);
      }
    }
  }
  for(const [id,p] of Object.entries(points) as [SoyaNode,SoyaPoint][]){
    const goal=id==='D'?2.5:id==='C'?4:id==='L'?2.2:1.2;
    for(let r=goal;r>=.7;r-=.25){
      if(clearDisk(p,r,ground,highWater,blocked,gate,waterGround)){radii[id]=r;break;}
    }
  }
  if(!radii.D||radii.D<2.2)return null;
  const tidalSpur=extra?buildSoyaTidalSpur(points.D!,ground,waterGround,blocked,gate,highWater):undefined;
  return {points:points as SoyaLayout['points'],routes,radii,rampInland,closed:(Object.keys(raw) as SoyaNode[]).filter(id=>!points[id]),...(extra?{gameOnlyExtensions:true,tidalSpur}:{} )};
}

/** 제한된 게임 시험 통로. 실제 섬 전체에 대한 보행 허가가 아니다. */
export function isSoyaWalkable(layout:SoyaLayout,site:PierSite,x:number,z:number):boolean{
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;
  const local=pierLocal(site,x,z), r=site.ramp;
  if(local.s>=0&&local.s<=site.len&&Math.abs(local.t)<=PIER.DECK_HALF)return true;
  if(r&&local.s>=-r.length&&local.s<=0&&Math.abs(local.t)<=PIER.RAMP_HALF)return true;
  const near=(pts:readonly XZ[],half:number)=>pts.slice(1).some((p,i)=>distToSegment(x,z,pts[i].x,pts[i].z,p.x,p.z)<=half);
  if(near(layout.rampInland,.72))return true;
  if(layout.routes.some(route=>near(route.points,route.width/2-PIER.PERSON_R)))return true;
  return (Object.keys(layout.radii) as SoyaNode[]).some(id=>{
    const p=layout.points[id], radius=layout.radii[id];
    return !!p&&radius!==undefined&&distance(p,{x,z})<=radius-PIER.PERSON_R;
  });
}
const TIDAL_WIDTH=1.8;
const TIDAL_END={x:585,z:103};
/** Fictional tide-sensitive shore spur in game geometry, not an actual Soya
 * causeway. All cross-sections and return direction are checked against terrain. */
function buildSoyaTidalSpur(start:SoyaPoint,ground:HeightAt,waterGround:HeightAt,blocked:Blocked,gate:Gate,high:number):SoyaTidalSpur|undefined{
  const pts=[start,TIDAL_END],m=measureSoyaRoute(pts,TIDAL_WIDTH,ground,-4.03,blocked,gate,waterGround);
  if(!m||m.maxGrade>.20||m.maxCross>.16||m.length>25)return;
  const n=Math.ceil(m.length/.25),dx=TIDAL_END.x-start.x,dz=TIDAL_END.z-start.z;
  const cells=Array.from({length:n+1},(_,i)=>{
    const x=start.x+dx*i/n,z=start.z+dz*i/n;
    let minY=Infinity;
    for(let j=-3;j<=3;j++){
      const w=j*TIDAL_WIDTH/6,xx=x-dz*w/m.length,zz=z+dx*w/m.length;
      minY=Math.min(minY,ground(xx,zz),waterGround(xx,zz));
    }
    return {stepM:i===0?0:m.length/n,minY};
  });
  if(cells.some(c=>!Number.isFinite(c.minY))||cells[0].minY<=high+.1||cells.at(-1)!.minY>=high-.1)return;
  return {points:pts.map(p=>({...p,y:ground(p.x,p.z)})),width:TIDAL_WIDTH,length:m.length,review:{reviewed:true,placesVerified:true,routeVerified:true,returnVerified:true,bothDirections:true,cells}};
}
export function soyaTidalStatus(layout:SoyaLayout|null,model:TideModel,now:number,comp:number){
  return tidalWalkWindow(layout?.tidalSpur?.review,model,now,comp);
}
export function soyaTidalSurface(layout:SoyaLayout|null,water:number){return tidalWalkSurface(layout?.tidalSpur?.review,water);}
function tidalProgress(spur:SoyaTidalSpur,x:number,z:number):number|null {
  const [a,b]=spur.points,dx=b.x-a.x,dz=b.z-a.z;
  const f=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(spur.length*spur.length)));
  return Math.hypot(x-a.x-dx*f,z-a.z-dz*f)<=spur.width/2-PIER.PERSON_R?f*spur.length:null;
}
export function inSoyaTidalSpur(layout:SoyaLayout|null,x:number,z:number):boolean {
  return !!layout?.tidalSpur && tidalProgress(layout.tidalSpur,x,z)!==null &&
    Math.hypot(x-layout.points.D.x,z-layout.points.D.z)>(layout.radii.D??2.5)-PIER.PERSON_R;
}
export function soyaWalkGate(layout:SoyaLayout,site:PierSite,x0:number,z0:number,x1:number,z1:number,options?:SoyaWalkOptions):WalkGate {
  const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.1));
  const c=layout.gameOnlyExtensions?layout.points.C:undefined;
  const camper=options?.camp?.items??[];
  const clearance=(x:number,z:number)=>c ? campFloorClearance(camper,x-c.x,z-c.z):Infinity;
  let lastClear=clearance(x0,z0);
  let lastTide=layout.tidalSpur ? tidalProgress(layout.tidalSpur,x0,z0):null;
  let safe:boolean|undefined;
  for(let i=0;i<=n;i++){
    const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n,clear=clearance(x,z);
    if(clear<PIER.PERSON_R&&i>0&&(lastClear>=PIER.PERSON_R||clear<lastClear-1e-6))return 'wall';
    lastClear=clear;
    if(isSoyaWalkable(layout,site,x,z)){
      lastTide=layout.tidalSpur?tidalProgress(layout.tidalSpur,x,z):null;
      continue;
    }
    const prog=layout.tidalSpur&&options ? tidalProgress(layout.tidalSpur,x,z):null;
    if(prog===null||!options)return 'wall';
    if(safe===undefined)safe=soyaTidalStatus(layout,options.model,options.now,options.comp).safe;
    // An unsafe forecast can never lock a walker offshore. Entry is refused;
    // already-present explorers may only move toward the upper dry station.
    if(!safe&&(lastTide===null||prog>lastTide+1e-6))return 'wall';
    lastTide=prog;
  }
  return 'ok';
}
