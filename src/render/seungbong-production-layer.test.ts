import {describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {ProductionLayer,PRODUCTION_MODELS,type ProductionId} from './seungbong-production-layer';
const at=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const turn=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
function asset(){
  const model=new THREE.Group(),material=new THREE.MeshStandardMaterial();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,4,6),material);mesh.position.y=2;model.add(mesh);
  const extra=mesh.clone();extra.name='exclude_extra';extra.position.set(0,9,0);model.add(extra);
  const socket=new THREE.Object3D();socket.name='GripSocket';socket.position.set(0,1,0);model.add(socket);
  return model;
}
function authoredClapper(){
  // Use the original quaternion samples (no WebGL/image dependency for this
  // focused motion test). Recreate only the GLB's transform hierarchy.
  const file=readFileSync('public/models/seungbong/'+PRODUCTION_MODELS.SB07),view=new DataView(file.buffer,file.byteOffset,file.byteLength);
  const n=view.getUint32(12,true),json=JSON.parse(file.subarray(20,20+n).toString('utf8'));
  const source=new THREE.Group(),pivot=new THREE.Group(),contact=new THREE.Object3D();
  pivot.name='ClapperPivot';pivot.position.y=.31;contact.name='ClapperContact';contact.position.y=.11;
  for(const name of ['clapper','pendulum_cord','wind_catcher']){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(.025,.02,.025),new THREE.MeshStandardMaterial());mesh.name=name;mesh.position.y=-.2;pivot.add(mesh);
  }
  source.add(pivot,contact);
  const data=(index:number,width:number)=>{
    const a=json.accessors[index],b=json.bufferViews[a.bufferView],start=28+n+(b.byteOffset??0)+(a.byteOffset??0);
    return Float32Array.from({length:a.count*width},(_,i)=>view.getFloat32(start+Math.floor(i/width)*(b.byteStride??width*4)+(i%width)*4,true));
  };
  const wind=json.animations.find((a:{name:string})=>a.name==='wind');
  expect(json.nodes[wind.channels[0].target.node].name).toBe('ClapperPivot');
  const s=wind.samplers[wind.channels[0].sampler],track=new THREE.QuaternionKeyframeTrack('ClapperPivot.quaternion',data(s.input,1),data(s.output,4));
  source.animations=[new THREE.AnimationClip('wind',-1,[track])];return source;
}
describe('seungbong authored-production streaming',()=>{
  it('catalogs the 55 unique published GLB files',()=>{
    expect(Object.keys(PRODUCTION_MODELS)).toHaveLength(55);
    expect(new Set(Object.values(PRODUCTION_MODELS)).size).toBe(55);
  });
  it('delays requests, switches atomically, fits floor bounds, and shares cached models',async()=>{
    const root=new THREE.Group(),old=new THREE.Group(),extra=new THREE.Group();root.add(old,extra);
    const resolvers=new Map<ProductionId,(g:THREE.Group)=>void>();
    const loader=vi.fn((id:ProductionId)=>new Promise<THREE.Group>(resolve=>resolvers.set(id,resolve)));
    const layer=new ProductionLayer(loader,2);
    layer.addBatch(root,'fixture',[{id:'SB01',position:[1,2,3],size:[1,2,3],hideNodes:['exclude']},{id:'SB02',position:[0,0,0],anchor:'native'}],{range:12,fallback:[old],supplemental:[extra]});
    layer.update(at(100));expect(loader).not.toHaveBeenCalled();expect(old.visible).toBe(true);expect(extra.visible).toBe(false);
    layer.update(at());expect(loader).toHaveBeenCalledTimes(2);
    resolvers.get('SB01')!(asset());await turn();layer.update(at());expect(old.visible).toBe(true);
    resolvers.get('SB02')!(asset());await turn();layer.update(at());expect(old.visible).toBe(false);expect(extra.visible).toBe(true);
    const instance=root.getObjectByName('production-SB01')!;
    const bounds=new THREE.Box3().setFromObject(instance),size=bounds.getSize(at());
    expect(size.toArray()).toEqual([1,2,3]);expect(bounds.min.y).toBeCloseTo(2);expect(instance.getObjectByName('GripSocket')).toBeTruthy();
    expect(layer.snapshot().activeIds.sort()).toEqual(['SB01','SB02']);
    layer.update(at(100));expect(old.visible).toBe(true);expect(extra.visible).toBe(false);expect(layer.snapshot().activeIds).toEqual([]);
    layer.update(at());expect(old.visible).toBe(false);expect(loader).toHaveBeenCalledTimes(2);
    layer.dispose();expect(old.visible).toBe(true);expect(extra.visible).toBe(false);expect(root.getObjectByName('production-SB01')).toBeUndefined();
  });
  it('uses full authored geometry nearby with a compact-device range cap',async()=>{
    const root=new THREE.Group(),old=new THREE.Group();root.add(old);
    const loader=vi.fn(async()=>asset()),layer=new ProductionLayer(loader,3,18);
    layer.addBatch(root,'compact',[{id:'SB01',position:[0,0,0]}],{range:60,fallback:[old]});
    layer.update(at(25));expect(loader).not.toHaveBeenCalled();expect(old.visible).toBe(true);
    layer.update(at(10));await turn();layer.update(at(10));expect(old.visible).toBe(false);
    layer.update(at(25));expect(old.visible).toBe(true);layer.dispose();
  });
  it('evicts only distant cached art, clears instances and reloads safely',async()=>{
    const root=new THREE.Group(),a=new THREE.Group(),b=new THREE.Group();root.add(a,b);
    const loader=vi.fn(async()=>asset()),layer=new ProductionLayer(loader,2,14,1);
    layer.addBatch(root,'a',[{id:'SB01',position:[0,0,0]}],{fallback:[a]});
    layer.addBatch(root,'b',[{id:'SB02',position:[50,0,0]}],{fallback:[b]});
    layer.update(at());await turn();layer.update(at());
    expect(a.visible).toBe(false);
    layer.update(at(50));await turn();layer.update(at(50));
    expect(a.visible).toBe(true);expect(b.visible).toBe(false);
    expect(root.getObjectByName('production-SB01')).toBeUndefined();
    expect(layer.snapshot().loadedIds).toEqual(['SB02']);
    layer.update(at());await turn();layer.update(at());
    expect(a.visible).toBe(false);expect(b.visible).toBe(true);expect(loader).toHaveBeenCalledTimes(3);
    layer.dispose();
  });
  it('keeps originals when assets fail; bounded concurrency and cache sharing',async()=>{
    const root=new THREE.Group(),old=new THREE.Group();root.add(old);
    const loader=vi.fn(async(id:ProductionId)=>{if(id==='SB02')throw Error('test unavailable');return asset()});
    const layer=new ProductionLayer(loader,1);
    layer.addBatch(root,'primary',[{id:'SB01',position:[0,0,0]},{id:'SB02',position:[0,0,0]}],{fallback:[old]});
    layer.addBatch(root,'repeated',[{id:'SB01',position:[0,0,0]},{id:'SB01',position:[1,0,0]}]);
    layer.update(at());expect(loader).toHaveBeenCalledTimes(1);await turn();
    layer.update(at());expect(loader).toHaveBeenCalledTimes(2);await turn();layer.update(at());
    expect(old.visible).toBe(true);expect(layer.snapshot().failedIds).toEqual(['SB02']);
    expect(layer.snapshot().activeIds).toEqual(['SB01']);layer.dispose();
  });
  it('does not request inactive season batches; late loads dispose without mount',async()=>{
    let active=false,resolve!:(g:THREE.Group)=>void;
    const loader=vi.fn(()=>new Promise<THREE.Group>(r=>resolve=r)),layer=new ProductionLayer(loader);
    const root=new THREE.Group();layer.addBatch(root,'winter',[{id:'SB64',position:[0,0,0]}],{enabled:()=>active});
    layer.update(at());expect(loader).not.toHaveBeenCalled();active=true;layer.update(at());expect(loader).toHaveBeenCalledOnce();
    const source=asset(),mesh=source.children[0] as THREE.Mesh,dispose=vi.spyOn(mesh.geometry,'dispose');
    layer.dispose();resolve(source);await turn();expect(dispose).toHaveBeenCalled();expect(root.children).toHaveLength(0);
  });
  it('preserves the original SB07 wind clip, pivot children and moving contact; neutral at clear/calm/far',async()=>{
    const root=new THREE.Group(),layer=new ProductionLayer(async()=>authoredClapper(),3,14);
    layer.addBatch(root,'clapper',[{id:'SB07',position:[0,2.02,0],anchor:'native'}]);
    const frame=(elapsed:number,wind=true,calm=false)=>({elapsed,wind,calm});
    layer.update(at(),frame(0));await turn();layer.update(at(),frame(0));
    const pivot=root.getObjectByName('ClapperPivot')!,contact=root.getObjectByName('ClapperContact')!;
    expect(contact.parent).toBe(pivot);expect(pivot.getObjectByName('clapper')).toBeTruthy();
    expect(pivot.getWorldPosition(at()).y).toBeCloseTo(2.33);
    const neutral=contact.getWorldPosition(at());expect(neutral.y).toBeCloseTo(2.13);
    layer.update(at(),frame(1));expect(pivot.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(.12);
    expect(contact.getWorldPosition(at()).distanceTo(neutral)).toBeGreaterThan(.02);
    layer.update(at(),frame(1.2,true,true));expect(pivot.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
    layer.update(at(),frame(2,false));expect(pivot.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
    layer.update(at(),frame(3));layer.update(at(),frame(4));expect(pivot.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(.12);
    layer.update(at(50),frame(4.1));expect(pivot.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
    expect(layer.snapshot().activeIds).toEqual([]);layer.dispose();
  });
  it('keeps the majority of SB63 static, lands one matched leaf pair and clears it on calm/season exit',async()=>{
    const root=new THREE.Group(),source=new THREE.Group(),mat=new THREE.MeshStandardMaterial();
    for(const name of ['fallen_leaf','leaf_vein','fallen_leaf003','leaf_vein003']){
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(.08,.01,.08),mat);mesh.name=name;source.add(mesh);
    }
    const layer=new ProductionLayer(async()=>source);let active=true;
    layer.addBatch(root,'autumn',[{id:'SB63',position:[0,0,0]}],{enabled:()=>active});
    const frame=(elapsed:number,calm=false)=>({elapsed,calm,wind:false});
    layer.update(at(),frame(0));await turn();layer.update(at(),frame(0));
    const drop=root.getObjectByName('seungbong-falling-leaf')!;
    expect(drop.children).toHaveLength(2);expect(drop.position.y).toBeCloseTo(.15);
    layer.update(at(),frame(.4));expect(drop.position.y).toBeGreaterThan(0);expect(drop.position.y).toBeLessThan(.1);
    layer.update(at(),frame(.5,true));expect(drop.position.y).toBe(0);
    layer.update(at(),frame(.6));expect(drop.position.y).toBe(0);
    active=false;layer.update(at(),frame(.7));expect(drop.position.y).toBe(0);expect(layer.snapshot().activeIds).toEqual([]);
    active=true;layer.update(at(),frame(1));expect(drop.position.y).toBeCloseTo(.15);
    layer.update(at(),frame(2));expect(drop.position.y).toBe(0);layer.dispose();
  });
});
