import * as THREE from 'three';
import {describe,expect,it,vi} from 'vitest';
import type {SeungbongFixture,SeungbongFixtureId} from '../seungbong/layout';
import {seatSurface} from '../seungbong/seat';
import {FIXTURE_PRODUCTION_IDS,registerFixtureProduction} from './seungbong-production-fixtures';
import {ProductionLayer} from './seungbong-production-layer';

const fixture=(id:SeungbongFixtureId,width:number,depth:number):SeungbongFixture=>({
  id,width,depth,x:25,y:5,z:10,yaw:0,zone:id==='stage'?'stage':id==='workshop'?'workshop':'shelter',
});
function setup(f:SeungbongFixture){
  const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({vertexColors:true}));
  root.add(mesh);root.position.set(f.x,f.y,f.z);
  const flags=new Map<string,THREE.Group>(),hems=[new THREE.Group()];root.add(hems[0]);
  if(f.id==='stage')for(const season of ['spring','summer','autumn','winter']){
    const flag=new THREE.Group();flag.add(new THREE.Object3D());flag.visible=false;root.add(flag);flags.set(season,flag);
  }
  const layer=new ProductionLayer(),register=vi.spyOn(layer,'addBatch');
  const ground=(x:number)=>5-(x-25)*.15;
  return {root,mesh,flags,layer,register,ground,hems,
    run:()=>registerFixtureProduction(layer,root,f,mesh,{flags,ground,hems}),
    dispose:()=>{layer.dispose();root.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});mesh.material.dispose();},
  };
}

describe('선별 기존 시설에 제작 GLB를 직접 연결',()=>{
  it('28 fixture asset IDs are placed only in existing corresponding fixture/season',()=>{
    const rows=[fixture('canopy',4.4,3.2),fixture('bench',1.55,.58),fixture('returnSign',.8,.3),fixture('waitingSign',.8,.3),
      fixture('workshop',3.6,4.8),fixture('stage',3.8,5.2)];
    const ids=new Set<string>();
    for(const f of rows){
      const s=setup(f);s.run();
      for(const [parent,key,placements] of s.register.mock.calls){
        expect(key).toMatch(/^fixture-/);
        expect(parent===s.root||[...s.flags.values()].includes(parent as THREE.Group)).toBe(true);
        placements.forEach(p=>ids.add(p.id));
      }
      s.dispose();
    }
    expect(ids.size).toBe(28);
    expect([...ids].sort()).toEqual([...FIXTURE_PRODUCTION_IDS].sort());
  });
  it('canopy preserves checked post footprints, moving hem and postcard',()=>{
    const f=fixture('canopy',4.4,3.2),s=setup(f);
    const buoy=new THREE.Mesh();buoy.position.set(f.width/2-.13,1.21,0);s.root.add(buoy);
    const postcard=new THREE.Mesh(new THREE.PlaneGeometry(.78,.50));postcard.position.set(1.33,1.96,-f.depth/2+.1);s.root.add(postcard);
    s.run();
    const [,,placements,options]=s.register.mock.calls[0];
    expect(options?.fallback).toEqual([s.mesh,buoy]);
    expect(options?.fallback).not.toContain(postcard);
    expect(options?.fallback).not.toContain(s.hems[0]);
    expect(placements.find(p=>p.id==='SB51')?.hideNodes).toContain('line_post');
    for(const p of placements.filter(p=>p.id==='SB02')){
      expect(Math.abs(p.position[0])).toBeCloseTo(f.width/2-.12);
      expect(p.size![0]).toBe(.24);expect(p.size![2]).toBe(.22);
      expect(p.position[1]).toBeCloseTo(s.ground(f.x+p.position[0])-f.y);
      expect(p.position[1]+p.size![1]).toBeCloseTo(2.45);
    }
    expect(options?.supplemental).toHaveLength(1);
    expect(options?.supplemental?.[0].visible).toBe(false);
    s.dispose();
  });
  it('bench seat datum and sign direction retain runtime constraints',()=>{
    const f=fixture('bench',1.55,.58),s=setup(f);s.run();
    const p=s.register.mock.calls[0][2][0];
    expect(.444*p.scale![1]).toBeCloseTo(seatSurface(f).seatY);
    expect(p.anchor).toBe('native');expect(p.position).toEqual([0,0,0]);s.dispose();
    const sign=setup(fixture('returnSign',.8,.3));sign.run();
    const q=sign.register.mock.calls[0][2][0];
    expect(q.id).toBe('SB08');expect(q.hideNodes).toEqual(['left_arrow','arrowhead']);sign.dispose();
  });
  it('workshop floor, surveyed supports and bell handles align',()=>{
    const f=fixture('workshop',3.6,4.8),s=setup(f);s.run();
    const [,,placements,options]=s.register.mock.calls[0];
    const model=placements.find(p=>p.id==='SB09')!;
    expect(model.position[1]+.1725*model.scale![1]).toBeCloseTo(.085);
    expect(model.scale![0]*4.8).toBeCloseTo(f.width);
    expect(model.scale![2]*3.5).toBeCloseTo(f.depth);
    expect(model.rotation?.[1]).toBe(Math.PI);
    const chime=placements.find(p=>p.id==='SB06')!,clapper=placements.find(p=>p.id==='SB07')!;
    expect(chime.position[0]).toBe(clapper.position[0]);
    expect(chime.position[2]).toBe(clapper.position[2]);
    expect(chime.position[1]+.30).toBeCloseTo(clapper.position[1]+.31,8);
    expect(chime.position[1]+.449).toBeLessThan(.085+2.385);
    expect(chime.position[2]).toBeGreaterThan(-2.55/2);
    const support=options?.supplemental?.[0];
    expect(support?.name).toBe('seungbong-workshop-foundation');
    expect(new THREE.Box3().setFromObject(support!).min.y).toBeLessThan(s.ground(f.x+1.6));
    const bells=placements.filter(p=>p.id==='SB21');
    const grips=placements.filter(p=>['SB22','SB23','SB24'].includes(p.id));
    expect(bells).toHaveLength(3);expect(grips).toHaveLength(3);
    for(let i=0;i<3;i++){
      expect(grips[i].position[0]).toBe(bells[i].position[0]);
      expect(grips[i].position[2]).toBe(bells[i].position[2]);
      expect(grips[i].position[1]-bells[i].position[1]).toBeCloseTo(.105);
    }
    s.dispose();
  });
  it('all nine marimba centers/strike height and season parent visibility are unchanged',()=>{
    const s=setup(fixture('stage',3.8,5.2));s.run();
    const bars=s.register.mock.calls[0][2].find(p=>p.id==='SB18')!;
    const rot=new THREE.Euler(...bars.rotation!),scale=new THREE.Vector3(...bars.scale!),pos=new THREE.Vector3(...bars.position);
    for(let i=0;i<9;i++){
      const bar=new THREE.Vector3((i-4)*.16,.829+.063/2,0).multiply(scale).applyEuler(rot).add(pos);
      expect(bar.x).toBeCloseTo(.30);expect(bar.y).toBeCloseTo(1.02);expect(bar.z).toBeCloseTo((i-4)*.18);
    }
    for(const [season,flag] of s.flags){
      const [parent,,placements,options]=s.register.mock.calls.find(call=>call[1]==='fixture-season-'+season)!;
      expect(parent).toBe(flag);expect(placements).toHaveLength(1);expect(options?.enabled?.()).toBe(false);
      flag.visible=true;expect(options?.enabled?.()).toBe(true);flag.visible=false;
    }
    s.dispose();
  });
});
