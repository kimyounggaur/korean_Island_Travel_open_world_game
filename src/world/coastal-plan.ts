import { DECK_Y, type PierPlan, type TreeSpec } from './props-plan';
import type { Places } from './places';
import type { ModelId } from '../render/model-library';

export type PropId = Exclude<ModelId,'traveler'|'coastal_boat'|'observation_buoy'|'observation_post'>;
export interface Placement {
  x:number; y:number; z:number; yaw:number; sx:number; sy:number; sz:number; shade:number;
}
export type Scenery = Record<PropId, Placement[]>;
export type Ground = (x:number,z:number) => number;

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
export function coastalPlan(trees: TreeSpec[], piers: PierPlan[], places: Places|null, ground: Ground): Scenery {
  const plan: Scenery = {
    pine_round:[], pine_windswept:[], shore_rock:[], pebble_patch:[],
    pier_deck:[], pier_pile:[], rope_rail:[], mooring_bollard:[],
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
  return plan;
}
