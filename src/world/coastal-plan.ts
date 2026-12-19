import { DECK_Y, type PierPlan, type TreeSpec } from './props-plan';
import type { Places } from './places';
import type { ModelId } from '../render/model-library';
import type { HarborModelId, HarborPlan } from './harbor-plan';
import { pierPoint, rampY, type PierSite } from './pier-plan';

export type PropId = Exclude<ModelId,'traveler'|'coastal_boat'|'observation_buoy'|'observation_post'>;
export interface Placement {
  x:number; y:number; z:number; yaw:number; sx:number; sy:number; sz:number; shade:number;
  pierId?: string;
  groundY?: number;
  ramp?: RampCorners;
}
/** Four ramp heights at local x=±1, z=0/1. The final twisted module
 * retains its exact support triangles even when a GLB is available. */
export interface RampCorners { nearLeft: number; nearCenter:number; nearRight: number; farLeft: number; farCenter:number; farRight: number; bottom: number; fixed: boolean }
export const PIER_PROP_IDS = ['pier_fender','pier_ladder','pier_lifebuoy','pier_rope','pier_sign','pier_lamp','pier_tide_post','pier_ramp'] as const;
export type PierPropId = typeof PIER_PROP_IDS[number];
export type Scenery = Record<PropId, Placement[]>;
export type Ground = (x:number,z:number) => number;

/** 모델 파일의 크기(항구 상세 설계서 7-2). 놓을 때의 배율은 이 값을 기준으로 한다. */
export const HARBOR_MODEL_SIZE = {
  /** 윗길 판: 가로, 두께, 길이 */
  cap: { w: 3.0, h: 0.35, l: 3.0 },
  /** 테트라포드 더미: 바깥쪽 너비(+X), 높이, 길이(+Z). 윗면의 비탈은 너비 2.4 m에 3.6 m(1.5 : 1)다 */
  armor: { w: 2.4, h: 3.6, l: 3.0 },
} as const;
/** 등대 받침 윗면이 몸통 윗면과 겹쳐 깜박이지 않게 모델을 올려놓는 높이 */
export const LIGHT_LIFT = 0.02;
/** 같은 모양이 줄지어 보이지 않게 방향 대신 밝기를 흔든다(비탈이 한 방향이라 180도 돌릴 수 없다) */
const ARMOR_SHADES = [1.0, 0.93] as const;

/**
 * 항구 배치(HarborPlan)를 항구 모델의 놓을 자리로 바꾼다. 순수 계산이다.
 * - 윗길 판: 윗면 가운데에 놓고 길이만 늘이고 줄인다.
 * - 테트라포드 더미: 원점이 안쪽 가장자리 가운데의 윗면이고 바깥이 +X다. 너비와 높이를 같은 비율로 줄여(비탈 1.5 : 1을 지킨다) 길이는 따로 맞춘다.
 * - 등대: 머리 가운데, 문(+Z)이 뿌리를 본다. 대합실: 바닥 가운데, 열린 앞면(+Z)이 yaw 방향을 본다.
 */
export function harborPlacements(plan: HarborPlan | null | undefined): Record<HarborModelId, Placement[]> {
  const out: Record<HarborModelId, Placement[]> = { breakwater_cap: [], breakwater_armor: [], harbor_light: [], waiting_shelter: [] };
  if (!plan) return out;
  for (const c of plan.caps) {
    out.breakwater_cap.push({ x: c.cx, y: c.y, z: c.cz, yaw: c.yaw, sx: c.wid / HARBOR_MODEL_SIZE.cap.w, sy: 1, sz: c.len / HARBOR_MODEL_SIZE.cap.l, shade: 1 });
  }
  for (const a of plan.armor) {
    const s = a.wid / HARBOR_MODEL_SIZE.armor.w;
    out.breakwater_armor.push({
      x: a.cx - a.nx * a.wid / 2,
      y: a.yIn,
      z: a.cz - a.nz * a.wid / 2,
      yaw: Math.atan2(-a.nz, a.nx),
      sx: s,
      sy: s,
      sz: a.len / HARBOR_MODEL_SIZE.armor.l,
      shade: ARMOR_SHADES[a.flip],
    });
  }
  for (const l of plan.lights) {
    out.harbor_light.push({ x: l.x, y: l.y + LIGHT_LIFT, z: l.z, yaw: l.yaw, sx: 1, sy: 1, sz: 1, shade: 1 });
  }
  for (const sh of plan.shelters) {
    out.waiting_shelter.push({ x: sh.x, y: sh.floorY, z: sh.z, yaw: sh.yaw, sx: 1, sy: 1, sz: 1, shade: 1 });
  }
  return out;
}

/**
 * 난수 줄기는 둘이다. 선착장(판자 밝기, 기둥 밝기)은 1701에서, 해안(바위, 자갈, 나무)은 323011156에서 시작한다.
 * 323011156은 줄기가 하나였을 때 선착장 네 곳이 난수를 142번 쓴 뒤에 갖던 값이다. 그래서 나눈 뒤에도 해안 배치는 그대로고,
 * 선착장 수가 바뀌어도(큰풀안 부두를 뺀 F-1) 바위·자갈·나무의 자리는 바뀌지 않는다. 시험이 배치의 지문으로 이를 지킨다.
 */
const PIER_SEED = 1701;
const SHORE_SEED = 323011156;
const stream = (start: number) => {
  let seed = start;
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
};

/** 좌표는 장소 파일에서 이미 게임 m로 바뀌었다. GLB에 지리 좌표를 넣지 않는다. */
export function coastalPlan(trees: TreeSpec[], piers: PierPlan[], places: Places|null, ground: Ground, harbor?: HarborPlan|null, pierSites: readonly PierSite[] = [], blockedGround?: (x:number,z:number)=>boolean): Scenery {
  const plan: Scenery = {
    pine_round:[], pine_windswept:[], shore_rock:[], pebble_patch:[],
    pier_deck:[], pier_pile:[], rope_rail:[], mooring_bollard:[],
    ...harborPlacements(harbor),
    ...pierPlacements(pierSites, ground, blockedGround),
  };
  const pierRandom = stream(PIER_SEED);
  const shoreRandom = stream(SHORE_SEED);
  function add(id: PropId, x:number,y:number,z:number,yaw:number,sx=1,sy=sx,sz=sx,shade=1) {
    plan[id].push({x,y,z,yaw,sx,sy,sz,shade});
  }
  const viewpoints = places?.viewpoints ?? [];
  function inSight(x:number,z:number) {
    return viewpoints.some(v=>{
      const dx=v.lookX-v.x, dz=v.lookZ-v.z, len=Math.hypot(dx,dz)||1;
      const dist=((x-v.x)*dx+(z-v.z)*dz)/len;
      const side=Math.abs((z-v.z)*dx-(x-v.x)*dz)/len;
      return dist>-6 && dist<Math.min(65,len+6) && side<5+dist*.31;
    });
  }
  for (const pier of piers) {
    const {cx,cz,len,yaw}=pier;
    const dx=Math.sin(yaw), dz=Math.cos(yaw);
    const project=(across:number, along:number) => [cx+dz*across+dx*along,cz-dx*across+dz*along] as const;
    // 목재의 결은 같은 길이로 반복하고, 남는 길이만 마지막 두 장에 나눈다.
    const count=Math.ceil(len/3);
    let cursor=-len/2;
    for(let i=0;i<count;i++){
      const length=i<count-2?3:(len/2-cursor)/(count-i);
      const t=cursor+length*.5;
      const [x,z]=project(0,t);
      add('pier_deck',x,DECK_Y+.2,z,yaw,1,1,length/3,.9+.1*pierRandom());
      if(i<count-2 && i>0) for (const side of [-1,1]) {
        const [rx,rz]=project(side*1.33,t);
        add('rope_rail',rx,DECK_Y+.2,rz,yaw,1,1,length/3);
      }
      cursor+=length;
    }
    for(const p of pier.posts) add('pier_pile',p.x,p.base,p.z,0,1,p.height,1,.85+.15*pierRandom());
    for(const s of [-1,1]) {
      const [x,z]=project(s*1.07,len/2-1.15);
      add('mooring_bollard',x,DECK_Y+.2,z,yaw);
    }
  }

  // 섬의 윤곽을 따라 무리를 만든다. 모래톱과 목섬의 통행로는 배치 후보에서 제외한다.
  for(const card of places?.cards ?? []) {
    if(!['daeijak','seungbong','soijak'].includes(card.id)) continue;
    for(let i=0;i<card.poly.length;i+=2) {
      const [cx,cz]=card.poly[i];
      const [nx,nz]=card.poly[(i+1)%card.poly.length];
      const yaw=Math.atan2(nx-cx,nz-cz);
      if (shoreRandom()<.18) continue;
      for (let j=0;j<4;j++) {
        const x=cx+(shoreRandom()-.5)*14,z=cz+(shoreRandom()-.5)*14;
        const h=ground(x,z), s=.55+shoreRandom()*.95;
        if(h>6 || h<-.7 || inSight(x,z) || piers.some(p=>Math.hypot(p.cx-x,p.cz-z)<p.len*.55+4)) continue;
        add('shore_rock',x,h-.56*s,z,yaw+1.25+shoreRandom()*.6,s*1.28,s*.86,s,.77+shoreRandom()*.23);
        add('pebble_patch',x+2,ground(x+2,z)-.035,z,yaw+shoreRandom(),1.3,.95,1.3);
      }
    }
  }

  // 목섬 중심과 바닷길의 상대 방향을 이용한다. 새 윤곽에서도 정면의 모랫길이 남는다.
  const islet=places?.labels.find(l=>l.name==='목섬');
  const beach=viewpoints.find(v=>v.id==='seungbong-beach');
  const crown: Placement[]=[];
  if (islet && beach) {
    const yaw=Math.atan2(beach.x-islet.x,beach.z-islet.z);
    const dx=Math.sin(yaw), dz=Math.cos(yaw);
    const at=(l:number,d:number)=>[islet.x+dz*l+dx*d,islet.z-dx*l+dz*d] as const;
    for (const [l,d,s] of [[-6,2,1.38],[1,5,1.1],[8,1,.92]]) {
      const [x,z]=at(l,d);
      crown.push({x,z,y:ground(x,z)-.28,yaw:yaw+.27*l/6,sx:1.28*s,sy:s,sz:s,shade:.95});
    }
    for(let i=0;i<44;i++) {
      const a=2*Math.PI*i/44;
      const [x,z]=at(Math.cos(a)*(19+shoreRandom()*6),Math.sin(a)*(14+shoreRandom()*5));
      const h=ground(x,z),s=1.2+shoreRandom()*1.35;
      if (h<-.2 || (Math.sin(a)>.5 && Math.abs(Math.cos(a))<.25)) continue;
      add('shore_rock',x,h-.68*s,z,yaw+a,s*1.35,s,s,.83+shoreRandom()*.17);
    }
  }
  const lookout=viewpoints.find(v=>v.id==='soijak-lookout');
  if(lookout){
    const yaw=Math.atan2(lookout.lookX-lookout.x,lookout.lookZ-lookout.z);
    for(const side of [-1,1]){
      const x=lookout.x+side*3.35*Math.cos(yaw),z=lookout.z-side*3.35*Math.sin(yaw);
      add('rope_rail',x,ground(x,z)-.14,z,yaw,1,.82,1);
    }
    const x=lookout.x+7*Math.cos(yaw),z=lookout.z-7*Math.sin(yaw);
    crown.push({x,z,y:ground(x,z)-.28,yaw,sx:1.1,sy:1.17,sz:1.2,shade:.95});
  }
  plan.pine_windswept.push(...crown.slice(0,trees.length));
  for (const t of trees){
    if (plan.pine_windswept.length+plan.pine_round.length>=trees.length) break;
    if(inSight(t.x,t.z) || (islet && Math.hypot(t.x-islet.x,t.z-islet.z)<28)) continue;
    const s=t.sx;
    add(shoreRandom()<.38?'pine_windswept':'pine_round',t.x,ground(t.x,t.z)-.3,t.z,shoreRandom()*Math.PI*2,s,t.sy,s,.79+.25*t.shade);
  }
  clearAroundHarbor(plan, harbor?.clear);
  // Keep small planted meshes out of the ramp and the immediate sign area.
  clearAroundHarbor(plan, [...plan.pier_ramp.map(p => ({x:p.x,z:p.z,r:2.2})), ...plan.pier_sign.map(p => ({x:p.x,z:p.z,r:2}))]);
  return plan;
}

/** 방파제·대합실 둘레에서 빼는 바위·자갈·나무(항구 설계서 6-7). 항구가 없으면 아무것도 빼지 않는다. */
const CLEARED: readonly PropId[] = ['shore_rock','pebble_patch','pine_round','pine_windswept'];

/**
 * 난수를 다 쓴 '뒤에' 원 안의 것을 뺀다. 뽑는 도중에 건너뛰면 난수가 밀려 원 밖의 것까지 달라지기 때문이다.
 * 원의 경계는 안쪽만 뺀다(중심에서 r보다 가까운 것). 빠진 자리는 다시 채우지 않는다.
 */
function clearAroundHarbor(plan: Scenery, circles: readonly { x: number; z: number; r: number }[] | undefined): void {
  if (!circles?.length) return;
  for (const id of CLEARED) plan[id] = plan[id].filter(p => !circles.some(c => Math.hypot(p.x - c.x, p.z - c.z) < c.r));
}

/** Only actual placements request new model files. */
export function pierModelsSkipped(plan: Scenery): PierPropId[] {
  return PIER_PROP_IDS.filter(id => plan[id].length === 0);
}

/** Pure art placement over the same game-coordinate site and ramp data used
 * by movement. Decorations stay outside the centre 1.6m of the walkway. */
export function pierPlacements(sites: readonly PierSite[], ground: Ground, blockedGround?: (x:number,z:number)=>boolean): Record<PierPropId, Placement[]> {
  const out: Record<PierPropId, Placement[]> = {
    pier_fender:[], pier_ladder:[], pier_lifebuoy:[], pier_rope:[], pier_sign:[], pier_lamp:[], pier_tide_post:[], pier_ramp:[]
  };
  for (const site of sites) {
    const deck = DECK_Y + .2;
    const put = (id: PierPropId, s: number, t: number, y: number, yaw: number) => {
      const p: Placement = {...pierPoint(site,s,t), y, yaw, sx:1,sy:1,sz:1,shade:1,pierId:site.id};
      out[id].push(p); return p;
    };
    const facing = (side: number) => Math.atan2(site.right.x * side, site.right.z * side);
    for (const berth of site.berths.filter(b => b.enabled)) {
      for (const s of [site.len-1.85,site.len-4.10]) put('pier_fender',s,berth.side*1.5,deck,facing(berth.side));
      put('pier_ladder',site.len-3,berth.side*1.5,deck,facing(berth.side));
      put('pier_rope',site.len-1.85,berth.side*1.15,deck,site.heading);
    }
    if (!site.ramp) continue;
    // Lifebuoy mounted outboard on the shore-side rail; ladder zone remains open.
    if (site.len > 9) put('pier_lifebuoy', 5.2, 1.34, deck+.58, facing(1));
    // The calibration post must lie landward of the berthing area and outside
    // the raised walkway. Skip when its exposed section would float.
    if(site.tidePost) {
      const {s,t}=site.tidePost;
      const p=pierPoint(site,s,t);
      put('pier_tide_post',s,t,0,facing(Math.sign(t))).groundY=ground(p.x,p.z);
    }
    const r = site.ramp;
    // Explicit module breakpoint at the last 1m; the same diagonal and corners
    // are sampled by the avatar support and rendering.
    for (let d=0;d<r.length-1e-7;) {
      const end = d < r.length-1-1e-7 ? Math.min(d+1,r.length-1) : r.length;
      const a=-d,b=-end;
      const nearLeft=rampY(site,a,-1), nearRight=rampY(site,a,1);
      const farLeft=rampY(site,b,-1), farRight=rampY(site,b,1);
      const mid = pierPoint(site, (a+b)/2, 0);
      const p=put('pier_ramp',a,0,(nearLeft+nearRight)/2,site.heading+Math.PI);
      p.sz=end-d;
      p.ramp={nearLeft,nearCenter:rampY(site,a,0),nearRight,farLeft,farCenter:rampY(site,b,0),farRight,bottom:ground(mid.x,mid.z),fixed:end>=r.length-1e-7};
      d=end;
    }
    // A sign and a light on firm, clear ground outside the approach lane.
    // Search rather than floating a prop above the terrain. Content lives in
    // the HTML island card; the physical sign carries no fabricated lettering.
    const dry = (s:number,t:number,long:number,across:number) => {
      const hs=[-long,0,long].flatMap(ds=>[-across,0,across].map(dt=>{
        const p=pierPoint(site,s+ds,t+dt);return blockedGround?.(p.x,p.z) ? NaN : ground(p.x,p.z);
      }));
      return hs.every(Number.isFinite) && Math.min(...hs)>=4.2 && Math.max(...hs)-Math.min(...hs)<.24
        ? Math.min(...hs) : null;
    };
    const clearPath=(s:number,t:number,radius:number) => !(r.inlandPath??[]).some(p=>Math.hypot(s-p.s,t-p.t)<radius);
    const candidates:{s:number,t:number,y:number,dist:number}[]=[];
    for(let d=-1;d<=4;d+=.25)for(let t=-4;t<=4;t+=.25){
      const dist=Math.hypot(d,t),s=-r.length-d;
      if(Math.abs(t)<1.75||dist<1.5||dist>4||!clearPath(s,t,1.35))continue;
      const y=dry(s,t,.15,.75);
      if(y!==null)candidates.push({s,t,y,dist});
    }
    const sign=candidates.sort((a,b)=>a.dist-b.dist)[0];
    if(sign){
      put('pier_sign',sign.s,sign.t,sign.y,site.heading);
      // Keep lamps close to the sign but never in the path or sign footprint.
      for(const [ds,dt] of [[-1,0],[1,0],[0,Math.sign(sign.t)],[0,-Math.sign(sign.t)]]) {
        const s=sign.s+ds,t=sign.t+dt;
        if(!clearPath(s,t,1.1)||Math.abs(t)<1.5)continue;
        const y=dry(s,t,.28,.28);
        if(y!==null){put('pier_lamp',s,t,y,site.heading);break;}
      }
    }
  }
  return out;
}
