import { SEUNGBONG_LAYOUT_T } from "../ui/texts";
/** 승봉도 창작 구역. 표시 좌표는 게임 m이며 실제 항해/보행 안내가 아니다.
 * 기존 선착장과 지형·수심 판정만 사용한다. 검증되지 않은 길과 가구는 생성하지 않는다.
 */
import { buildSeatAccess, type SeatAccesses } from './seat';
import { buildLongTrail, TRAIL, type LongTrail } from './long-trail';
import { promenadeSurface } from '../world/promenade';
import { pierPoint, type HeightAt, type PierSite, type XZ } from '../world/pier-plan';

export type SeungbongPoint = XZ & { y: number };
export type SeungbongZoneId = 'shelter' | 'workshop' | 'stage' | 'forest' | 'sunset' | 'returnBend' | 'waitingHall' | 'beach';
export type SeungbongNode = 'ramp' | SeungbongZoneId;
export type SeungbongZone = SeungbongPoint & {
  id: SeungbongZoneId;
  name: string;
  /** 상호작용 반경; 지형 검사의 반경과 다르다. */
  radius: number;
  clearRadius: number;
  seaDirection: XZ;
};
export interface SeungbongRoute {
  id: string;
  from: SeungbongNode;
  to: SeungbongNode;
  points: SeungbongPoint[];
  width: number;
  length: number;
  maxGrade: number;
}
export type SeungbongFixtureId = 'canopy' | 'workshop' | 'stage' | 'bench' | 'forestBench' | 'sunsetBench' | 'rockingChair' | 'swing' | 'returnSign' | 'waitingSign';
export interface SeungbongFixture extends SeungbongPoint {
  id: SeungbongFixtureId;
  zone: SeungbongZoneId;
  width: number; // world X span
  depth: number; // world Z span
  yaw: number;
}
export interface SeungbongLayout {
  rampEnd: SeungbongPoint;
  zones: Partial<Record<SeungbongZoneId, SeungbongZone>> & { shelter: SeungbongZone; stage: SeungbongZone };
  routes: SeungbongRoute[];
  fixtures: Partial<Record<SeungbongFixtureId, SeungbongFixture>>;
  seatAccess?: SeatAccesses;
  /** Full F–P only. Partial prefix can still provide a validated forest route. */
  longTrailOpen: boolean;
  longTrail?: LongTrail;
  longTrailCandidate: readonly XZ[];
  dryFloor: number;
}

type Blocked = (x: number, z: number) => boolean;
type WalkGate = (x0: number, z0: number, x1: number, z1: number) => string;
const ROOT = { x: 554.75, z: -198.25 };
const WIDTH = 2;
const CLEARANCE = .25;
const dryMargin = .10;
const sampleStep = .5;
const candidates = {
  shelter: {name:SEUNGBONG_LAYOUT_T.layout_001,x:571,z:-197,clearRadius:2.5,radius:2.5},
  workshop:{name:SEUNGBONG_LAYOUT_T.layout_002,x:577,z:-190,clearRadius:3,radius:2.2},
  stage:{name:SEUNGBONG_LAYOUT_T.layout_003,x:577,z:-178,clearRadius:3,radius:2.5},
  forest:{name:SEUNGBONG_LAYOUT_T.layout_004,x:578,z:-160,clearRadius:4,radius:2.5},
  sunset:{name:SEUNGBONG_LAYOUT_T.layout_005,x:549,z:-161,clearRadius:3,radius:2.5},
  returnBend:{name:SEUNGBONG_LAYOUT_T.layout_006,x:565,z:-174,clearRadius:1.5,radius:1.5},
  waitingHall:{name:SEUNGBONG_LAYOUT_T.layout_007,x:564,z:-188,clearRadius:1.5,radius:1.5},
} satisfies Record<Exclude<SeungbongZoneId,'beach'>,{name:string;x:number;z:number;clearRadius:number;radius:number}>;
const edges: readonly (readonly [SeungbongNode,SeungbongNode])[] = [
  ['ramp','shelter'],['shelter','workshop'],['workshop','stage'],['stage','forest'],
  ['forest','sunset'],['sunset','returnBend'],['returnBend','waitingHall'],['waitingHall','ramp'],
];
/** 좌표 검토용이다. 신규 안내, 충돌면, 지도 아이콘으로 직접 사용하지 않는다. */
export const SEUNGBONG_LONG_TRAIL: readonly XZ[] = [
  [578,-160],[648,-87],[683,-44],[733,-8],[806,-5],[841,-5],[891,10],
  [957,41],[1019,76],[1089,163],[1112,187],[1118,200],[1124,205],[1130,211],
  [1136,216],[1141,220],[1146,223],[1152,225],[1157,226],
].map(([x,z])=>({x,z}));

export function seungbongDistance(a:XZ,b:XZ):number{return Math.hypot(a.x-b.x,a.z-b.z);}
function distanceToSegment(p:XZ,a:XZ,b:XZ):number {
  const dx=b.x-a.x,dz=b.z-a.z,n=dx*dx+dz*dz;
  const t=n?Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/n)):0;
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
}
function direction(a:XZ,b:XZ):XZ {
  const n=seungbongDistance(a,b);
  return n>.001?{x:(b.x-a.x)/n,z:(b.z-a.z)/n}:{x:0,z:-1};
}
export function seungbongDryPoint(x:number,z:number,ground:HeightAt,highWater:number,blocked:Blocked,waterGround:HeightAt=ground):boolean {
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(highWater)||blocked(x,z)) return false;
  const a=ground(x,z),b=waterGround(x,z);
  return Number.isFinite(a)&&Number.isFinite(b)&&Math.min(a,b)>=highWater+dryMargin;
}
function both(gate:WalkGate,a:XZ,b:XZ):boolean {
  return gate(a.x,a.z,b.x,b.z)==='ok'&&gate(b.x,b.z,a.x,a.z)==='ok';
}
function checkCircle(p:XZ,r:number,clear:(x:number,z:number)=>boolean,gate:WalkGate):boolean {
  if(!clear(p.x,p.z)) return false;
  const step=.25;
  for(let d=step;d<r+step;d+=step){
    const rr=Math.min(d,r),n=Math.max(8,Math.ceil(2*Math.PI*rr/step));
    for(let j=0;j<n;j++){
      const q={x:p.x+rr*Math.cos(j*2*Math.PI/n),z:p.z+rr*Math.sin(j*2*Math.PI/n)};
      if(!clear(q.x,q.z)||!both(gate,p,q))return false;
    }
  }
  return true;
}

/** 폭 양끝과 중앙 및 그 사이를 최대 0.5m 간격으로 검사한다.
 * 검증의 의미는 정적 지형/게이트 안전뿐이며 실제 접안 성공을 뜻하지 않는다.
 */
export function inspectSeungbongRoute(points:readonly XZ[],width:number,ground:HeightAt,
 highWater:number,blocked:Blocked,gate:WalkGate,waterGround:HeightAt=ground):{length:number;maxGrade:number;maxCrossGrade:number}|null {
  if(points.length<2||!Number.isFinite(width)||width<=0)return null;
  const clear=(x:number,z:number)=>seungbongDryPoint(x,z,ground,highWater,blocked,waterGround);
  let length=0,maxGrade=0,maxCrossGrade=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],len=seungbongDistance(a,b);
    if(!Number.isFinite(len)||len<.001)return null;
    const nx=(b.z-a.z)/len,nz=(a.x-b.x)/len,n=Math.ceil(len/sampleStep);
    const lanes=Math.max(2,Math.ceil(width/(2*sampleStep))*2);
    let previous:XZ[]|null=null;
    for(let j=0;j<=n;j++){
      const x=a.x+(b.x-a.x)*j/n,z=a.z+(b.z-a.z)*j/n;
      const row:XZ[]=[];
      for(let k=0;k<=lanes;k++){
        const w=width*(k/lanes-.5),q={x:x+nx*w,z:z+nz*w};row.push(q);
        if(!clear(q.x,q.z))return null;
        if(previous){
          const p=previous[k];
          if(!both(gate,p,q))return null;
          maxGrade=Math.max(maxGrade,Math.abs(ground(q.x,q.z)-ground(p.x,p.z))/(len/n));
        }
        if(k){
          const p=row[k-1];
          if(!both(gate,p,q))return null;
          maxCrossGrade=Math.max(maxCrossGrade,Math.abs(ground(q.x,q.z)-ground(p.x,p.z))/(width/lanes));
        }
      }
      previous=row;
    }
    length+=len;
  }
  return {length,maxGrade,maxCrossGrade};
}

function clearance(layout:Pick<SeungbongLayout,'routes'|'longTrail'>,p:XZ):number {
  let best=Infinity;
  for(const route of layout.routes)for(let j=1;j<route.points.length;j++)
    best=Math.min(best,distanceToSegment(p,route.points[j-1],route.points[j])-route.width/2);
  const points=layout.longTrail?.points;
  if(points)for(let i=1;i<points.length;i++){
    // The final P platform is wider than the ordinary trail.
    const wide=layout.longTrail?.beach && seungbongDistance(points[i],layout.longTrail.beach)<5;
    best=Math.min(best,distanceToSegment(p,points[i-1],points[i])-(wide?1.85:TRAIL.width/2));
  }
  return best;
}
export function seungbongTrailSurface(layout:SeungbongLayout|null|undefined,x:number,z:number):number|null {
  for(const deck of layout?.longTrail?.decks??[]){const h=promenadeSurface(deck,x,z);if(h!==null)return h;}
  return null;
}
/** 기존 장식 수목만 산책 폭에서 제거할 때 사용. 항구 고정 시설은 대상이 아니다. */
export function clearSeungbongWalk(layout:SeungbongLayout,x:number,z:number):boolean {
  const p={x,z};
  return clearance(layout,p)<1.2||Object.values(layout.zones).some(q=>!!q&&seungbongDistance(p,q)<q.clearRadius+1)||
    (!!layout.fixtures.workshop&&inside(layout.fixtures.workshop,x,z,.20))||
    Object.values(layout.seatAccess??{}).some(a=>a&&a.path.some((q,i)=>i>0&&distanceToSegment(p,a.path[i-1],q)<.65));
}
function inside(f:SeungbongFixture,x:number,z:number,pad=0):boolean {
  return Math.abs(x-f.x)<=f.width/2+pad&&Math.abs(z-f.z)<=f.depth/2+pad;
}
/** 장식 외곽의 모든 표본이 건조하고, 보행 폭과 정지점에 여유가 있어야 한다. */
function fixture(layout:SeungbongLayout,id:SeungbongFixtureId,zone:SeungbongZoneId,cx:number,cz:number,
 width:number,depth:number,ground:HeightAt,clear:(x:number,z:number)=>boolean):SeungbongFixture|undefined {
  // 지정된 지점 주변의 승인을 먼저 확인한다. 기존 건물 위치는 변경하지 않는다.
  if(!layout.zones[zone])return;
  let lo=Infinity,hi=-Infinity,frontLo=Infinity;
  const columns=Math.ceil(width/.25),rows=Math.ceil(depth/.25);
  for(let i=0;i<=columns;i++)for(let j=0;j<=rows;j++){
    const x=cx+(i/columns-.5)*width,z=cz+(j/rows-.5)*depth;
    if(!clear(x,z)||clearance(layout,{x,z})<CLEARANCE-1e-6||
      Object.values(layout.fixtures).some(p=>!!p&&(p.id==='canopy'?
        [-1,1].some(sign=>inside({...p,x:p.x+sign*(p.width/2-.12),width:.24,depth:.24},x,z,.18)):
        inside(p,x,z,.18))))return;
    const y=ground(x,z);lo=Math.min(lo,y);hi=Math.max(hi,y);
    if(i===0)frontLo=Math.min(frontLo,y);
  }
  if(id==='workshop'&&width===3.6&&depth===4.8){
    // Open counter faces W on the west side. A level, nonwalkable booth is
    // supported on individually measured piers, never on new walking terrain.
    const w=layout.zones.workshop!;
    if(hi-lo>.65||hi+.02-frontLo>.18||Math.abs(hi+.02-w.y)>.25||
      Math.hypot(cx-width/2-w.x,cz-w.z)>w.radius)return;
    return {id,zone,x:cx,z:cz,y:hi+.02,width,depth,yaw:0};
  }
  if(hi-lo>.35)return;
  return {id,zone,x:cx,z:cz,y:ground(cx,cz),width,depth,yaw:0};
}
function chooseFixtures(layout:SeungbongLayout,ground:HeightAt,clear:(x:number,z:number)=>boolean,dx:number,dz:number):void {
  const place=(id:SeungbongFixtureId,zone:SeungbongZoneId,width:number,depth:number,positions:readonly (readonly [number,number])[])=>{
    for(const [x,z] of positions){
      const f=fixture(layout,id,zone,x+dx,z+dz,width,depth,ground,clear);
      if(f){layout.fixtures[id]=f;return;}
    }
  };
  // Exact M stage / W facing west. Props stay outside the 2m corridors.
  place('stage','stage',3.8,5.2,[[573.5,-178]]);
  place('workshop','workshop',3.6,4.8,[[580.3,-190],[581,-190],[580.6,-192]]);
  // Search nearby east-side supported footprints before compact fallback.
  // Retain W and the route; a changed terrain may invalidate the full booth.
  if(!layout.fixtures.workshop){
    const w=layout.zones.workshop;
    if(w){
      const around: [number,number][]=[];
      for(let x=2.7;x<=5;x+=.3)for(let z=-2.4;z<=2.4;z+=.3)around.push([577+x,-190+z]);
      around.sort((a,b)=>Math.hypot(a[0]-577,a[1]+190)-Math.hypot(b[0]-577,b[1]+190));
      place('workshop','workshop',3.6,4.8,around);
    }
  }
  if(!layout.fixtures.workshop)place('workshop','workshop',2,2.5,[[579.5,-190],[579.5,-190.5],[579.5,-189.5]]);
  // A roof may overhang the walking lane at 2.45m. Only its two piers touch the ground.
  // Check each post and the center, not the empty space beneath a canopy as a solid footprint.
  for(const [x,z] of [[571,-197.2],[571,-197.4],[571,-197.6],[570.8,-197.4]]){
    const cx=x+dx,cz=z+dz;
    if(!clear(cx,cz))continue;
    const posts=[-1,1].map(sign=>fixture(layout,'canopy','shelter',cx+sign*2.08,cz,.24,.24,ground,clear));
    if(posts.every(Boolean)){
      layout.fixtures.canopy={id:'canopy',zone:'shelter',x:cx,z:cz,y:ground(cx,cz),width:4.4,depth:3.2,yaw:0};
      break;
    }
  }
  place('bench','shelter',1.55,.58,[[569,-199.6],[573.5,-199.6],[568.5,-198],[573,-200.2],[568.5,-200.5]]);
  place('forestBench','forest',1.55,.58,[[581,-161],[581,-158],[575,-157]]);
  place('rockingChair','sunset',.96,1.45,[[549,-163.7],[546.5,-161],[551.5,-158.5],[547,-163.5]]);
  place('swing','sunset',2.75,2.35,[[545.5,-163.5],[549,-165.3],[548.5,-157.5],[544.8,-161.1],[546.5,-157.5],[552,-165]]);
  if(!layout.fixtures.rockingChair&&!layout.fixtures.swing)place('sunsetBench','sunset',1.55,.58,[[549,-164],[546,-161],[551,-158]]);
  place('returnSign','returnBend',.8,.3,[[567.5,-174],[563,-174],[565,-171.5]]);
  place('waitingSign','waitingHall',.8,.3,[[561.7,-188],[566.5,-188],[563,-190.5],[561.5,-189]]);
}
/** NPC는 승인된 육지 구간에서만 배치한다. NPC는 충돌체가 아니며 도보 진행 폭을 차단하지 않는다. */
export function isSeungbongActorPoint(layout:SeungbongLayout,x:number,z:number):boolean {
  const inZone=Object.values(layout.zones).some(q=>!!q&&seungbongDistance(q,{x,z})<q.clearRadius);
  return inZone&&clearance(layout,{x,z})>.05&&!Object.values(layout.fixtures).some(f=>!!f&&
    (f.id==='canopy'?[-1,1].some(sign=>inside({...f,x:f.x+sign*(f.width/2-.12),width:.24,depth:.24},x,z,.12)):inside(f,x,z,.12)));
}
/** 자연스러운 실제 입력 상태를 별도로 검사한 후 이 근접점만 사용한다. */
export function nearestSeungbongZone(layout:SeungbongLayout,x:number,z:number):SeungbongZone|null {
  let best:SeungbongZone|null=null,dist=Infinity;
  for(const q of Object.values(layout.zones))if(q){
    const d=Math.hypot(x-q.x,z-q.z);
    if(d<q.radius&&d<dist){dist=d;best=q;}
  }
  return best;
}

/** 두 선석과 기존 경사로를 참조하되 어느 것도 생성·이동하지 않는다. */
export function buildSeungbongLayout(site:PierSite,ground:HeightAt,highWater:number,blocked:Blocked,
 gate:WalkGate,waterGround:HeightAt=ground,allowLongTrail=false):SeungbongLayout|null {
  if(site.id!=='seungbong-pier'||!site.ramp||!site.berths.some(b=>b.enabled))return null;
  const end=site.ramp.inlandPath.at(-1);
  if(!end||end.s>=-site.ramp.length)return null;
  const p=pierPoint(site,end.s,end.t);
  const elevate=(q:XZ):SeungbongPoint=>({...q,y:ground(q.x,q.z)});
  const rampEnd=elevate(p);
  const clear=(x:number,z:number)=>seungbongDryPoint(x,z,ground,highWater,blocked,waterGround);
  if(!checkCircle(p,.72,clear,gate))return null;
  const dx=site.root.x-ROOT.x,dz=site.root.z-ROOT.z;
  const available:Partial<Record<SeungbongZoneId,SeungbongZone>>={};
  for(const id of Object.keys(candidates) as Exclude<SeungbongZoneId,'beach'>[]){
    const c=candidates[id],q={x:c.x+dx,z:c.z+dz};
    if(checkCircle(q,c.clearRadius,clear,gate))
      available[id]={...c,...elevate(q),id,seaDirection:direction(q,site.root)};
  }
  if(!available.shelter||!available.stage)return null;
  const approved:SeungbongRoute[]=[];
  const reached=new Set<SeungbongNode>(['ramp']);
  const point=(id:SeungbongNode)=>id==='ramp'?rampEnd:available[id];
  for(let pass=0;pass<edges.length;pass++){
    let expanded=false;
    for(const [from,to] of edges){
      if(!reached.has(from)&&!reached.has(to))continue;
      const id=from+'-'+to,a=point(from),b=point(to);
      if(!a||!b||approved.some(r=>r.id===id))continue;
      const result=inspectSeungbongRoute([a,b],WIDTH,ground,highWater,blocked,gate,waterGround);
      // The straight existing ground may be slightly rough; new slopes aren't introduced.
      if(!result||result.maxGrade>.17)continue;
      approved.push({id,from,to,points:[a,b],width:WIDTH,length:result.length,maxGrade:result.maxGrade});
      reached.add(from);reached.add(to);expanded=true;
    }
    if(!expanded)break;
  }
  if(!reached.has('shelter')||!reached.has('stage'))return null;
  const zones:SeungbongLayout['zones']={shelter:available.shelter,stage:available.stage};
  for(const id of Object.keys(candidates) as Exclude<SeungbongZoneId,'beach'>[])if(reached.has(id)&&available[id])zones[id]=available[id];
  const layout:SeungbongLayout={rampEnd,zones,routes:approved,fixtures:{},longTrailOpen:false,
    longTrailCandidate:SEUNGBONG_LONG_TRAIL.map(q=>({x:q.x+dx,z:q.z+dz})),dryFloor:highWater+dryMargin};
  if(allowLongTrail&&layout.zones.forest){
    const long=buildLongTrail(layout.longTrailCandidate,ground,highWater,blocked,gate,waterGround);
    if(long){
      // The old direct routes converge on F from the sides. The new first deck
      // may have rails there, so reroute them through the surveyed approach.
      const entry=long.points[0],toward=direction(entry,long.points[1]);
      const join=elevate({x:entry.x-toward.x*2,z:entry.z-toward.z*2});
      const connectors:SeungbongRoute[]=[];
      let safe=true;
      for(const route of layout.routes){
        if(route.from!=='forest'&&route.to!=='forest'){connectors.push(route);continue;}
        const stageTurn=elevate({x:577.3+dx,z:-172.4+dz});
        const points=route.from==='forest'?[entry,join,...route.points.slice(1)]:route.from==='stage'?[...route.points.slice(0,-1),stageTurn,join,entry]:[...route.points.slice(0,-1),join,entry];
        const q=inspectSeungbongRoute(points,route.width,ground,highWater,blocked,gate,waterGround);
        if(!q||q.maxGrade>.10||q.maxCrossGrade>.03){safe=false;break;}
        // Check the full cross-section does not enter the new side rails.
        for(let i=1;i<points.length;i++){
          const a=points[i-1],b=points[i],d=seungbongDistance(a,b),nx=(b.z-a.z)/d,nz=(a.x-b.x)/d;
          for(let j=0;j<=Math.ceil(d/.25)&&safe;j++){
            const t=j/Math.ceil(d/.25);
            for(const w of [-1,-.5,0,.5,1])if(long.decks.some(plan=>promenadeSurface(plan,a.x+(b.x-a.x)*t+nx*w,a.z+(b.z-a.z)*t+nz*w)!==null)){safe=false;break;}
          }
        }
        connectors.push({...route,points,length:q.length,maxGrade:q.maxGrade});
      }
      if(safe){
        layout.routes=connectors;layout.longTrail=long;layout.longTrailOpen=!!long.beach;
        const forest=layout.zones.forest,fy=seungbongTrailSurface(layout,forest.x,forest.z);
        if(fy!==null)forest.y=fy;
        if(long.beach)layout.zones.beach={...long.beach,id:'beach',name:SEUNGBONG_LAYOUT_T.layout_008,radius:1.5,clearRadius:1.5,seaDirection:direction(long.beach,{x:1159.5+dx,z:269.75+dz})};
      }
    }
  }
  chooseFixtures(layout,ground,clear,dx,dz);
  layout.seatAccess=buildSeatAccess(layout,ground,(x,z)=>clear(x,z)&&seungbongTrailSurface(layout,x,z)===null,(x0,z0,x1,z1)=>gate(x0,z0,x1,z1)==='ok'&&seungbongFixtureGate(layout,x0,z0,x1,z1)==='ok'?'ok':'wall');
  return layout;
}

/** 이 지점의 장식 충돌을 기존 보행 판정 뒤에 덧붙일 때만 사용한다.
 * 피난을 위해 외곽 안에서 시작한 보행은 밖으로 빠져나올 수 있다. */
export function seungbongFixtureGate(layout:SeungbongLayout,x0:number,z0:number,x1:number,z1:number):'ok'|'wall' {
  const obstacles:SeungbongFixture[]=[];
  for(const f of Object.values(layout.fixtures))if(f) {
    if(f.id==='canopy') {
      for(const sign of [-1,1])obstacles.push({...f,x:f.x+sign*(f.width/2-.12),z:f.z,width:.16,depth:.20});
    }else obstacles.push(f);
  }
  const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/.1));
  for(const f of obstacles){
    if(inside(f,x0,z0,.12))continue;
    for(let j=1;j<=n;j++){
      const t=j/n;
      if(inside(f,x0+(x1-x0)*t,z0+(z1-z0)*t,.12))return 'wall';
    }
  }
  return 'ok';
}
