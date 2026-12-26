import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites} from '../world/pier-plan';
import {decodeU16,Heightfield,type HeightfieldMeta} from '../world/heightfield';
import {isNoLanding,toGamePlaces,type Places} from '../world/places';
import {makeHarbor} from '../world/harbor';
import {PROTOTYPE_MODEL} from '../tide';
import {buildSeungbongLayout,seungbongDryPoint,seungbongFixtureGate} from './layout';
import {buildSeatAccess,makeSeatedPose,SeatMotion,SEAT_MAX_ANGLE,SEAT_TOUCH,seatSurface} from './seat';
import {TravelerSeatRig,solveSeatLeg} from '../render/traveler-seat';

const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
const raw=readFileSync('public/terrain/ijak.u16');
const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
const hAt=(x:number,z:number)=>hf.heightAt(x,z);
const harbor=makeHarbor(gp,hAt);
const surface=(x:number,z:number)=>Math.max(surfaceHeight(hAt,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,c)=>s+Math.abs(c.amp),0);
const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
const sites=buildPierSites(gp.piers,surface,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked});
const site=sites.find(s=>s.id==='seungbong-pier')!;
const layout=buildSeungbongLayout(site,surface,high,blocked,harbor.walkGate,harbor.heightAt,true)!;

const ids=['rockingChair','swing','bench'] as const;
describe('승봉도 좌석 — 실측 접근과 안전한 독립 상태',()=>{
  it('모든 의자의 접근 경로가 건조하고 충돌하지 않으며 실제 가구는 충돌을 유지한다',()=>{
    for(const id of ids){
      const a=layout.seatAccess?.[id],f=layout.fixtures[id]!;
      expect(a).toBeDefined();
      expect(a!.point.z-f.z).toBeGreaterThan(f.depth/2+SEAT_TOUCH);
      expect(seungbongFixtureGate(layout,a!.point.x,a!.point.z,f.x,f.z)).toBe('wall');
      for(let i=1;i<a!.path.length;i++){
        const p=a!.path[i-1],q=a!.path[i];
        expect(seungbongFixtureGate(layout,p.x,p.z,q.x,q.z)).toBe('ok');
        expect(seungbongFixtureGate(layout,q.x,q.z,p.x,p.z)).toBe('ok');
        for(let j=0;j<=20;j++){
          const x=p.x+(q.x-p.x)*j/20,z=p.z+(q.z-p.z)*j/20;
          expect(seungbongDryPoint(x,z,surface,high,blocked,harbor.heightAt)).toBe(true);
        }
      }
    }
    expect(buildSeatAccess(layout,surface,()=>false,()=> 'ok')).toEqual({});
    expect(buildSeatAccess(layout,surface,()=>true,()=> 'wall')).toEqual({});
  });
  it.each(ids)('%s: 착석 중 지지면·상태 고정, 좌석 피벗과 골반 일치, 움직임 줄이기 및 해제',id=>{
    const motion=new SeatMotion(layout,surface),f=layout.fixtures[id]!,a=layout.seatAccess![id]!;
    expect(motion.start(id,a.point,false)).toBe(true);
    expect(motion.pose?.pelvis.y).toBeCloseTo(a.point.y+.882);
    for(let i=0;i<40;i++)motion.update(.05,false);
    const pose=motion.pose!,angle=motion.angles[id]??0,s=seatSurface(f);
    const c=Math.cos(angle),sin=Math.sin(angle);
    expect(pose.blend).toBe(1);
    expect(pose.pelvis.y).toBeCloseTo(f.y+s.pivotY+(s.seatY+.1)*c-(-.075)*sin,6);
    expect(pose.tilt).toBeCloseTo(angle,6);
    if(id!=='bench'){
      expect(Math.abs(angle)).toBeLessThan(SEAT_MAX_ANGLE[id]);
      expect(Math.abs(angle)).toBeGreaterThan(.002);
    }
    const entry={...motion.entry};
    motion.leave(false);motion.update(.10,false);expect(motion.pose!.blend).toBeLessThan(1);expect(motion.entry).toEqual(entry);
    for(let i=0;i<30;i++)motion.update(.05,false);
    expect(motion.pose).toBeNull();expect(Math.abs(motion.angles[id]??0)).toBeLessThan(.001);
    expect(motion.start(id,a.point,true)).toBe(true);
    motion.update(.05,true);expect(motion.pose?.blend).toBe(1);expect(motion.pose?.tilt).toBe(0);
    motion.cancel();expect(motion.pose).toBeNull();
  });
});

type GltfNode={name:string;translation?:number[];children?:number[]};
function travelerRig(){
  // Parse node hierarchy from the actual shipped GLB; use THREE bones to
  // verify the same bind positions and analytic IK exactly, without WebGL.
  const bytes=readFileSync('public/models/traveler.glb');
  const length=bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,20+length).toString()) as {nodes:GltfNode[];skins:{joints:number[]}[];scenes:{nodes:number[]}[]};
  const root=new THREE.Group(),bones=j.nodes.map(d=>{
    const node=new THREE.Bone();node.name=d.name;if(d.translation)node.position.fromArray(d.translation);return node;
  });
  for(let i=0;i<j.nodes.length;i++)for(const child of j.nodes[i].children??[])bones[i].add(bones[child]);
  for(const i of j.scenes[0].nodes)root.add(bones[i]);
  return {root,rig:new TravelerSeatRig(root),jointCount:j.skins[0].joints.length};
}
describe('여행자 실제 GLB 리그',()=>{
  it('지속적인 걷기 바인드 자세와 IK를 오차 없이 왕복한다',()=>{
    const {root,rig,jointCount}=travelerRig();
    expect(jointCount).toBeGreaterThanOrEqual(15);expect(rig.ready).toBe(true);
    const q=solveSeatLeg(-.38,.48,.391,.388),y=-.391*Math.cos(q[0])-.388*Math.cos(q[0]+q[1]),z=.391*Math.sin(-q[0])+.388*Math.sin(-q[0]-q[1]);
    expect(y).toBeCloseTo(-.38,6);expect(z).toBeCloseTo(.48,6);
    for(const id of ids){
      const f=layout.fixtures[id]!,a=layout.seatAccess![id]!;
      const pose=makeSeatedPose(f,a.point,surface,1,0);
      root.position.set(pose.pelvis.x,pose.pelvis.y,pose.pelvis.z);
      root.rotation.set(pose.tilt,pose.yaw,0,'YXZ');
      rig.apply(pose);root.updateMatrixWorld(true);
      const hip=root.getObjectByName('Pelvis')!.getWorldPosition(new THREE.Vector3());
      expect(hip.y).toBeCloseTo(pose.pelvis.y,7);
      for(const side of ['L','R']){
        const foot=root.getObjectByName('Foot'+side)!.getWorldPosition(new THREE.Vector3());
        expect(foot.y-surface(foot.x,foot.z)).toBeGreaterThan(.07);
        expect(foot.y-surface(foot.x,foot.z)).toBeLessThan(id==='swing'?.5:.15);
      }
      rig.reset();expect(root.getObjectByName('Pelvis')!.position.y).toBeCloseTo(.882,5);
      expect(root.getObjectByName('ThighL')!.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0,7);
    }
  });
});
