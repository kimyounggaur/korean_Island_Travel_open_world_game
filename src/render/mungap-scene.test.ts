import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { Heightfield, decodeU16, type HeightfieldMeta } from '../world/heightfield';
import { surfaceHeight } from './coastal-grid';
import { describe, expect, it, vi } from 'vitest';
import { createMungapViewCamera, illustrativeMungapGround, MungapScene, MungapBoatStand, projectMungapTargets } from './mungap-scene';
import { defaultPotteryDesign } from '../mungap/pottery';

const names = ['fork', 'bench'] as const;
function memory(slot:'fork'|'bench', state:string, previousReply?:string) {
  return {gifts:[{slot,state,previousReply,snapshot:{species:'rugosa',color:'pink',seed:17,design:defaultPotteryDesign()}}]};
}

describe('Mungap scene MG-2 visual-only layers',()=>{
  it('gives fixed view: fork right, bench left at all design tides',()=>{
    for(const water of [-4.03,0,4.03]) {
      const camera=createMungapViewCamera(water),p=projectMungapTargets(camera,960,720);
      expect(camera.fov).toBe(6);expect(camera.position.toArray()).toEqual([-499,water+5,1018]);
      expect(p.fork.visible&&p.bench.visible).toBe(true);
      expect(p.fork.x).toBeCloseTo(766,-1);expect(p.bench.x).toBeCloseTo(194,-1);
      expect(p.fork.y).toBeCloseTo(355,-1);expect(p.bench.y).toBeCloseTo(344,-1);
    }
  });
  it('keeps the upper outlines clear of actual terrain at all three design water levels',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
    const file=readFileSync('public/terrain/deokjeok.u16');
    const values=new Uint16Array(meta.n*meta.n);for(let i=0;i<values.length;i++)values[i]=file.readUInt16LE(i*2);
    const hm=new Heightfield(meta,decodeU16(values,meta.hmin,meta.hmax));
    const sample=(x:number,z:number)=>surfaceHeight((x,z)=>hm.heightAt(x,z),hm.size,hm.size/(hm.n-1),x,z);
    const targets=[[-507.3,1209.78,.70],[-489.32,1209.78,.70],[-508.12,1209.82,.70],[-509.17,1210.28,.70],[-492.05,1209.90,1],[-493,1209.80,.70]];
    // Test only terrain occlusion, not browser pixels, weather, or user QA.
    for(const water of [-4.03,0,4.03]) {
      const view=createMungapViewCamera(water);
      for(const [x,z,h] of targets){
        const y=sample(x,z)+h;
        let min=Infinity;
        for(let i=0;i<=2000;i++){
          const u=i/2000, px=THREE.MathUtils.lerp(view.position.x,x,u), pz=THREE.MathUtils.lerp(view.position.z,z,u), py=THREE.MathUtils.lerp(view.position.y,y,u);
          min=Math.min(min,py-sample(px,pz));
        }
        expect(min).toBeGreaterThan(0);
      }
    }
  },30_000);
  it('changes only the chosen location when sent/replied and hides without deleting',()=>{
    const scene=new MungapScene(illustrativeMungapGround);
    const node=(name:string)=>scene.group.getObjectByName(name)!;
    for(const target of names) {
      expect(node(`mungap-${target}-gift`).visible).toBe(false);
      expect(node(`mungap-${target}-reply`).visible).toBe(false);
      expect(node(`mungap-${target}-base`).visible).toBe(true);
    }
    for(const slot of names){
      const other=slot==='fork'?'bench':'fork';
      const sent=memory(slot,'sent');scene.setMemory(sent);
      expect(node(`mungap-${slot}-gift`).visible).toBe(true);
      expect(node(`mungap-${slot}-reply`).visible).toBe(false);
      expect(node(`mungap-${other}-gift`).visible).toBe(false);
      expect(node(`mungap-${other}-reply`).visible).toBe(false);
      scene.setMemory(memory(slot,'away'));expect(node(`mungap-${slot}-reply`).visible).toBe(false);
      scene.setMemory(memory(slot,'replied'));expect(node(`mungap-${slot}-reply`).visible).toBe(true);
      scene.setMemory(memory(slot,'seen'));expect(node(`mungap-${slot}-reply`).visible).toBe(true);
      scene.setMemory({...memory(slot,'seen'),hiddenSlots:[slot]});expect(node(`mungap-${slot}-gift`).visible).toBe(false);
      scene.setMemory({...memory(slot,'seen'),decorLevel:'reduced'});expect(node(`mungap-${slot}-reply`).visible).toBe(true);
      expect(node('mungap-village-decor').visible).toBe(false);
    }
    scene.dispose();
  },30_000);
  it('preview never alters the saved memory or reveals another slot and returns to live',()=>{
    const state=memory('bench','sent'),frozen=JSON.stringify(state);
    const scene=new MungapScene(illustrativeMungapGround);scene.setMemory(state);
    const visible=(name:string)=>scene.group.getObjectByName(name)!.visible;
    scene.setPreview('base');expect(visible('mungap-bench-gift')).toBe(false);
    scene.setPreview('reply','fork');expect(visible('mungap-fork-gift')).toBe(true);expect(visible('mungap-fork-reply')).toBe(true);expect(visible('mungap-bench-gift')).toBe(false);
    scene.setPreview('live');expect(visible('mungap-bench-gift')).toBe(true);expect(visible('mungap-bench-reply')).toBe(false);
    expect(JSON.stringify(state)).toBe(frozen);
    scene.setMemory(memory('bench','sent','old-reply'));expect(visible('mungap-bench-reply')).toBe(true);
    // Replacement proposal uses the current saved aboard profile, without
    // changing the prior reply or overwriting its actual snapshot.
    const replacing={...memory('bench','seen'),pots:[{id:'new',location:'boatStand' as const,revision:2,plantId:'p',design:defaultPotteryDesign('square','teal')}],plants:[{id:'p',species:'rugosa' as const,seed:17,color:'pink'}]};
    scene.setMemory(replacing);scene.setPreview('proposal','bench');
    expect(scene.group.getObjectByName('mungap-bench-gift-copy')?.getObjectByName('Pottery-square')).toBeDefined();expect(visible('mungap-bench-reply')).toBe(true);
    scene.setPreview('live');expect(scene.group.getObjectByName('mungap-bench-gift-copy')?.getObjectByName('Pottery-round')).toBeDefined();
    scene.dispose();
  },30_000);
  it('reuses immutable snapshots, releases generated resources and keeps the visual-only draw-call budget',()=>{
    const root=new THREE.Group(),scene=new MungapScene(illustrativeMungapGround);root.add(scene.group);
    const state=memory('fork','replied');scene.setMemory(state);
    const copy=scene.group.getObjectByName('mungap-fork-gift-copy')!;
    scene.setMemory(memory('fork','seen'));expect(scene.group.getObjectByName('mungap-fork-gift-copy')).toBe(copy);
    const meshes:THREE.Mesh[]=[];copy.traverse(o=>{if(o instanceof THREE.Mesh)meshes.push(o);});
    const geometryDispose=vi.spyOn(meshes[0].geometry,'dispose');
    scene.setMemory({...state,gifts:[{...state.gifts[0],snapshot:{...state.gifts[0].snapshot,design:defaultPotteryDesign('square','teal')}}]});
    expect(geometryDispose).toHaveBeenCalledOnce();expect(scene.group.getObjectByName('mungap-fork-gift-copy')).not.toBe(copy);
    scene.setMemory({gifts:[...memory('fork','replied').gifts,...memory('bench','replied').gifts]});
    const stats=MungapScene.visibleStats(scene.group);
    expect(stats.calls).toBeLessThanOrEqual(65);expect(stats.triangles).toBeLessThan(120_000);
    scene.dispose();scene.dispose();expect(root.children).toHaveLength(0);expect(scene.group.children).toHaveLength(0);
  },30_000);
  it('keeps a saved pot outside actor children, tracks its transform and hides on storage or transformed hull',()=>{
    const boat=new THREE.Group(),world=new THREE.Group(),stand=new MungapBoatStand(); world.add(boat,stand.group);
    boat.position.set(7,2,20);boat.rotation.y=.7;
    stand.follow(boat,true);expect(stand.group.visible).toBe(false);
    const pot={id:'pot',revision:1,location:'boatStand' as const,plantId:'p',design:defaultPotteryDesign()};
    const plant={id:'p',species:'rugosa' as const,color:'pink',seed:17,watered:true,growthMs:120_000,firstMatured:true,budSerial:1,availableBudId:'bud',pendingGiftId:null};
    stand.setMemory({pots:[pot],plants:[plant]});stand.follow(boat,true);
    expect(stand.group.visible).toBe(true);expect(stand.group.position.toArray()).toEqual([7,2,20]);
    const oldWork=stand.group.getObjectByName('mungap-deck-work')!.children[0];
    boat.clear();stand.follow(boat,false);expect(stand.group.visible).toBe(false);
    stand.follow(boat,true);expect(stand.group.visible).toBe(true);expect(stand.group.getObjectByName('mungap-deck-work')!.children[0]).toBe(oldWork);
    expect(stand.group.getObjectByName('OffsetBud')?.visible).toBe(true);
    stand.setMemory({pots:[pot],plants:[{...plant,availableBudId:null,pendingGiftId:'gift'}]});
    expect(stand.group.getObjectByName('OffsetBud')?.visible).toBe(false);
    stand.setMemory({pots:[pot],plants:[{...plant,availableBudId:'bud2'}]});
    expect(stand.group.getObjectByName('OffsetBud')?.visible).toBe(true);
    stand.setMemory({pots:[{...pot,location:'storage'}],plants:[plant]});stand.follow(boat,true);expect(stand.group.visible).toBe(false);
    stand.dispose();expect(world.children).toEqual([boat]);
  },30_000);
});

describe('여행 장식의 실물 및 선물 스냅샷',()=>{
  const ink1=Array.from({length:65},(_,i)=>40+i);
  const ink2=ink1.map((n,i)=>i===20?250:n);
  const pot={id:'pot',revision:1,location:'boatStand' as const,plantId:'p',design:defaultPotteryDesign()};
  const plant={id:'p',species:'rugosa' as const,color:'pink',seed:17,watered:true,growthMs:120_000,firstMatured:true,budSerial:1,availableBudId:'b',pendingGiftId:null};
  it('repaints the deck model on pattern-only change, restores original ceramic without changing pot id',()=>{
    const stand=new MungapBoatStand(),read={pots:[pot],plants:[plant]};
    stand.setMemory(read,{ink:ink1});
    const first=stand.group.getObjectByName('TravelPattern-ink')!;
    const disposed=vi.spyOn((first as THREE.Mesh).geometry,'dispose');
    stand.setMemory(read,{ink:ink2});
    const next=stand.group.getObjectByName('TravelPattern-ink')!;
    expect(next.userData.diagram).not.toEqual(first.userData.diagram);
    expect(disposed).toHaveBeenCalledOnce();
    stand.setMemory(read,null);
    expect(stand.group.getObjectByName('TravelPattern-ink')).toBeUndefined();
    expect(stand.group.getObjectByName('Ceramic')).toBeDefined();
    expect(pot.revision).toBe(1);expect(plant.availableBudId).toBe('b');
    stand.dispose();
  });
  it('shows the sent pattern in live village and current decoration only in the proposal',()=>{
    const scene=new MungapScene(illustrativeMungapGround);
    const record={...memory('fork','seen'),pots:[pot],plants:[plant],
      gifts:[{...memory('fork','seen').gifts[0],giftId:'gift-1'}],
      travelPatterns:{pots:{pot:{ink:ink2}},gifts:{'gift-1':{ink:ink1}}}};
    scene.setMemory(record);
    const sent=scene.group.getObjectByName('TravelPattern-ink')?.userData.diagram;
    expect(sent).toHaveLength(65);
    scene.setPreview('proposal','fork');
    expect(scene.group.getObjectByName('TravelPattern-ink')?.userData.diagram).not.toEqual(sent);
    scene.setPreview('live');expect(scene.group.getObjectByName('TravelPattern-ink')?.userData.diagram).toEqual(sent);
    scene.setMemory({...record,travelPatterns:{pots:{pot:null},gifts:{'gift-1':{ink:ink1}}}});
    expect(scene.group.getObjectByName('TravelPattern-ink')?.userData.diagram).toEqual(sent);
    scene.dispose();
  });
});

describe('expanded fictional village scenes',()=>{
  it('displays all six slots independently, preserves a saved vase snapshot and separate returned decorations',()=>{
    const scene=new MungapScene(illustrativeMungapGround,true);
    const vase=defaultPotteryDesign('vase','teal'),snapshot={design:vase,sourceRevision:2};
    const slots=['cafe','seat','light','birdhouse'] as const;
    const kinds=['vase','bench','lantern','birdhouse'];
    for(let i=0;i<slots.length;i++){
      const slot=slots[i],gift={giftId:'gift-'+slot,slot,state:'sent',snapshot:slot==='cafe'?snapshot:{design:{kind:kinds[i],variant:'white'},sourceRevision:1}};
      const mem={gifts:[gift]};
      scene.setMemory(mem);
      expect(scene.group.getObjectByName('mungap-'+slot+'-gift')?.visible).toBe(true);
      expect(scene.group.getObjectByName('mungap-'+slot+'-reply')?.visible).toBe(false);
      for(const other of slots.filter(s=>s!==slot))expect(scene.group.getObjectByName('mungap-'+other+'-gift')?.visible).toBe(false);
      if(slot==='cafe')expect(scene.group.getObjectByName('mungap-cafe-gift-copy')?.getObjectByName('Pottery-vase')).toBeDefined();
      scene.setMemory({...mem,gifts:[{...gift,state:'replied'}]});
      expect(scene.group.getObjectByName('mungap-'+slot+'-reply')?.visible).toBe(true);
      const old=JSON.stringify(mem);scene.setMemory({...mem,hiddenSlots:[slot]});expect(scene.group.getObjectByName('mungap-'+slot+'-gift')?.visible).toBe(false);
      expect(JSON.stringify(mem)).toBe(old);
    }
    scene.dispose();
  });
  it('renders saved garden placements but not stored ones and switches fictional season/progression without changing gift state',()=>{
    const scene=new MungapScene(illustrativeMungapGround,true),bench={id:'bench-1',kind:'bench',variant:'white',revision:1,mode:'grid',c:1,r:1,w:4,d:2,rotation:0};
    const mem={gifts:[],placements:[bench,{...bench,id:'stored-bench',stored:true}],season:'winter' as const,discoveredSlots:['fork','bench','cafe'] as const};
    const before=JSON.stringify(mem);scene.setMemory(mem);
    const group=scene.group.getObjectByName('mungap-personal-garden-saved')!;
    expect(group.children.map(c=>c.name)).toEqual(['mungap-garden-bench-1']);
    expect(scene.group.getObjectByName('mungap-season-winter')?.visible).toBe(true);
    expect(scene.group.getObjectByName('mungap-season-summer')?.visible).toBe(false);
    expect(scene.group.getObjectByName('mungap-shared-garden-complete')?.visible).toBe(true);
    scene.setMemory({...mem,season:'spring',decorLevel:'reduced'});
    expect(scene.group.getObjectByName('mungap-season-spring')?.visible).toBe(false);
    expect(group.children).toHaveLength(1);expect(JSON.stringify(mem)).toBe(before);
    scene.dispose();
  });
  it('has five distinct human silhouettes by day and only animal models at night, preserving nearby prompt',()=>{
    const scene=new MungapScene(illustrativeMungapGround,true);
    scene.tickLife(9,.1,{x:-512,z:1224.4},false);scene.tickLife(9,.1,{x:-512,z:1224.4},false);scene.tickLife(9,.1,{x:-512,z:1224.4},false);
    expect(scene.nearbyResident?.id).toBe('bomi');
    for(const id of ['kkotnim','dodam','bomi','yeoul','chorok','duri','moka'])expect(scene.group.getObjectByName('mungap-life-'+id)?.visible).toBe(true);
    scene.tickLife(22,.1,null,false);
    for(const id of ['kkotnim','dodam','bomi','yeoul','chorok'])expect(scene.group.getObjectByName('mungap-life-'+id)?.visible).toBe(false);
    expect(scene.nearbyResident).toBeNull();scene.dispose();
  });
});
