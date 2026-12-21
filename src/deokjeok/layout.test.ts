import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites, pierPoint, PIER, type XZ } from '../world/pier-plan';
import { walkSupport, type Support } from '../world/pier-surface';
import { decodeU16, Heightfield, type HeightfieldMeta } from '../world/heightfield';
import { stepWalk, WALK } from '../play/walk';
import { buildDeokjeokLayout, deokjeokBlocked, deokjeokWalkGate, deokjeokClearScenery, zoneAt } from './layout';
const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/deokjeok.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const h=(x:number,z:number)=>hf.heightAt(x,z);
const surface=(x:number,z:number)=>surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z);
const high=4.03;
const sites=buildPierSites([{id:'dj-test-pier',name:'시험 선착장',x:-1022,z:-378,len:70,dirDeg:270}],surface,h,{limit:meta.size*.47,highWater:high});
const site=sites[0];
const layout=buildDeokjeokLayout(site,surface,high,()=>false,()=> 'ok',h)!;
function travel(path:readonly XZ[],init:Support,water:number):Support{
  const walker={...path[0],yaw:0};let support=init;
  for(const goal of path.slice(1)){
    let d=Math.hypot(goal.x-walker.x,goal.z-walker.z);
    for(let i=0;d>1e-4&&i<20000;i++){
      const old={x:walker.x,z:walker.z};
      let next:Support|null=support;
      const r=stepWalk(walker,[(goal.x-walker.x)/d,(goal.z-walker.z)/d],Math.min(.05,d/WALK.speed),(x,z)=>{
        if(x===old.x&&z===old.z)return water-support.y;
        next=walkSupport(sites,surface,support,old,{x,z});return next?water-next.y:Infinity;
      });
      if(!r.moved||!next||deokjeokWalkGate(layout,old.x,old.z,walker.x,walker.z)!=='ok')throw new Error('blocked '+JSON.stringify(old));
      support=next;d=Math.hypot(goal.x-walker.x,goal.z-walker.z);
    }
    expect(d).toBeLessThan(.0001);
  }
  return support;
}
describe('덕적도 가상 마을 검증',()=>{
  it('설계 지형의 승인된 점과 통로만 제공하고 전망대를 닫는다',()=>{
    expect(layout).toBeTruthy();
    expect(Object.keys(layout.zones)).toEqual(['I','W','D','G','C','F','K']);
    expect(layout.routes).toHaveLength(7);
    expect(layout.buildings).toHaveLength(4);
    expect(layout.closed.H).toBeTruthy();
    for(const b of layout.buildings){
      expect(deokjeokBlocked(layout,b.x,b.z)).toBe(true);
      expect(deokjeokClearScenery(layout,b.x,b.z)).toBe(true);
      expect(deokjeokWalkGate(layout,b.x-100,b.z,b.x,b.z)).toBe('wall');
    }
    expect(zoneAt(layout,layout.zones.W.x,layout.zones.W.z)?.id).toBe('W');
  });
  it.each([-4.03,-.9,0,1.5,2.077,4.03])('양면 왕복과 열린 산책길의 보행 지원면 수위 %s',water=>{
    for(const b of site.berths.filter(x=>x.enabled)){
      const inland=site.ramp!.inlandPath.map(p=>pierPoint(site,p.s,p.t));
      const prefix=[b.foot,pierPoint(site,site.len-PIER.BERTH_BACK,0),site.root,...inland];
      const core=['I','W','D','G','C','I'].map(id=>layout.zones[id as 'I']!);
      const path=[...prefix,...core,...prefix.slice().reverse()];
      expect(travel(path,{kind:'deck',y:PIER.DECK_Y,pierId:site.id},water).kind).toBe('deck');
    }
    for(const r of layout.routes){
      const a=r.points[0],b=r.points.at(-1)!;
      expect(travel(r.points,{kind:'ground',y:a.y},water).kind).toBe('ground');
      expect(travel(r.points.slice().reverse(),{kind:'ground',y:b.y},water).kind).toBe('ground');
    }
  });
  it('불안전한 경사로 혹은 물에 잠긴 마을, 한쪽만 통과하는 경로를 닫는다',()=>{
    expect(buildDeokjeokLayout({...site,ramp:null},surface,high,()=>false,()=>'ok',h)).toBeNull();
    expect(buildDeokjeokLayout(site,surface,high,()=>false,()=>'ok',()=>0)).toBeNull();
    expect(buildDeokjeokLayout(site,surface,high,()=>false,(x0,_z0,x1)=>x0>x1?'wall':'ok',h)).toBeNull();
    const noOutside=buildDeokjeokLayout(site,surface,high,(x,z)=>x>-950||z>-340,()=>'ok',h)!;
    expect(noOutside.zones.F).toBeUndefined();
    expect(noOutside.zones.K).toBeUndefined();
    expect(noOutside.zones.W).toBeDefined();
  });
});
