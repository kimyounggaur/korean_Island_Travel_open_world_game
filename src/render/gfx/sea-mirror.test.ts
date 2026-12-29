import * as THREE from 'three';
import { expect,it,describe } from 'vitest';
import { reflectCamera,reflectWater,mirrorSize,isMirrorFacility,mirrorSelection,MIRROR_LAYER,SeaMirror } from './sea-mirror';
describe('선택된 물 반사',()=>{
  it('수면 기준 위 1m는 아래 1m로 가고 투영의 사선 클립은 아래를 버린다',()=>{
    const c=new THREE.PerspectiveCamera(55,1.6,.3,3000);
    c.position.set(0,7,12);c.lookAt(0,1,0);
    const m=new THREE.PerspectiveCamera();
    const tex=reflectCamera(c,m,2);
    expect(tex).not.toBeNull();
    expect(m.position.y).toBe(-3);
    expect(reflectWater(new THREE.Vector3(1,3,2),2).toArray()).toEqual([1,1,2]);
    const above=new THREE.Vector3(0,3,0).project(m),below=new THREE.Vector3(0,1,0).project(m);
    expect(above.z).toBeGreaterThan(-1);expect(below.z).toBeLessThan(-1);
  });
  it('수면 아래 카메라에게 반사하지 않는다',()=>{
    const c=new THREE.PerspectiveCamera();c.position.y=.5;
    expect(reflectCamera(c,new THREE.PerspectiveCamera(),1)).toBeNull();
  });
  it('품질 상한의 래스터 크기는 데스크톱 1/2, 터치 .35다',()=>{
    expect(mirrorSize(1280,720,false)).toEqual([640,360]);
    expect(mirrorSize(824,1678,true)).toEqual([288,587]);
    expect(mirrorSize(1,1,true)).toEqual([1,1]);
  });
  it('선착장·등대·방파제만 가깝고 적은 비용으로 선택한다',()=>{
    expect(isMirrorFacility('pier_deck-2')).toBe(true);expect(isMirrorFacility('harbor_light-0')).toBe(true);
    expect(isMirrorFacility('dj-asset-pier')).toBe(true);
    expect(isMirrorFacility('trees')).toBe(false);expect(isMirrorFacility('pier-lamp-glow')).toBe(false);
    const scene=new THREE.Scene(),g=new THREE.BoxGeometry(),mat=new THREE.MeshBasicMaterial();
    for(let i=0;i<30;i++){const m=new THREE.Mesh(g,mat);m.name='pier_deck-'+i;m.position.x=i;scene.add(m);}
    const far=new THREE.Mesh(g,mat);far.name='harbor_light-2';far.position.x=301;scene.add(far);
    const layer=new THREE.Mesh(g,mat);layer.name='pier-decks';layer.layers.set(MIRROR_LAYER);scene.add(layer);
    scene.updateMatrixWorld(true);
    const s=mirrorSelection(scene,new THREE.Vector3());
    expect(s.selected.length).toBe(19);
    expect(s.cost.calls).toBeLessThanOrEqual(20);expect(s.cost.triangles).toBeLessThanOrEqual(26000);
    expect(s.selected.some(x=>x.mesh===far||x.mesh===layer)).toBe(false);
    expect(scene.children.every(o=>o===layer||o.layers.mask===1)).toBe(true);
    g.dispose();mat.dispose();
  });
  it('숨겨져 있는 실제 배 LOD2의 활성 형태만 선택하며 다른 LOD는 건드리지 않는다',()=>{
    const scene=new THREE.Scene(),boat=new THREE.Group(),near=new THREE.Group(),low=new THREE.Group();
    near.name='LOD0';low.name='LOD2';low.visible=false;
    const g=new THREE.BoxGeometry(),mat=new THREE.MeshBasicMaterial(),detail=new THREE.Mesh(g,mat);
    const survey=new THREE.Mesh(g,mat),foil=new THREE.Mesh(g,mat),launch=new THREE.Mesh(g,mat);survey.visible=false;
    survey.name='Survey2';foil.name='Hydrofoil2';launch.name='Launch2';
    low.add(launch,survey,foil);
    // Runtime cleats and horns live outside of the authored form meshes.
    for(let i=0;i<8;i++){const fitting=new THREE.Mesh(g,mat);fitting.name=i%2?'A007CleatVisualL':'';low.add(fitting);}near.add(detail);boat.add(near,low);scene.add(boat);
    scene.updateMatrixWorld(true);
    const result=mirrorSelection(scene,new THREE.Vector3(),boat);
    expect(result.boatLod).toBe(low);
    expect(result.selected.map(x=>x.mesh)).toEqual([launch,foil]);
    expect(result.boatProxy).toBe(false);
    expect(low.visible).toBe(false);expect(near.visible).toBe(true);expect(foil.layers.mask).toBe(1);
    g.dispose();mat.dispose();
  });
  it('재진입을 막고 화면 배경·레이어·타깃·사진용 반사 쌍을 모두 복구한다',()=>{
    const scene=new THREE.Scene(),bg=new THREE.Color(0x779999),cam=new THREE.PerspectiveCamera(60,1,.2,1000);
    scene.background=bg;cam.position.set(0,3,5);cam.lookAt(0,1,0);
    const boat=new THREE.Group(),lod=new THREE.Group(),g=new THREE.BoxGeometry(),mat=new THREE.MeshBasicMaterial();
    lod.name='LOD2';lod.visible=false;const boatMesh=new THREE.Mesh(g,mat);lod.add(boatMesh);boat.add(lod);scene.add(boat);
    const p=new THREE.Mesh(g,mat);p.name='pier_deck-0';scene.add(p);
    const tree=new THREE.Mesh(g,mat);tree.name='trees';tree.layers.set(MIRROR_LAYER);scene.add(tree);
    const prior=new THREE.WebGLRenderTarget(10,10);
    const U={uLin:{value:0}};let bound:THREE.WebGLRenderTarget|null=prior;let clears=new THREE.Color(0x456789),alpha=1;
    let mirror:SeaMirror, renders=0,throwNow=false;
    const r={
      xr:{enabled:true},shadowMap:{autoUpdate:true,needsUpdate:true},autoClear:false,autoClearColor:false,autoClearDepth:false,
      getRenderTarget:()=>bound,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
      setRenderTarget:(target:THREE.WebGLRenderTarget|null)=>{bound=target;},
      getClearColor:(target:THREE.Color)=>target.copy(clears),getClearAlpha:()=>alpha,
      setClearColor:(color:THREE.ColorRepresentation,a:number)=>{clears.set(color);alpha=a;},
      getContext:()=>({isContextLost:()=>false}),
      render:()=>{
        renders++;expect(scene.background).toBeNull();expect(alpha).toBe(0);expect(U.uLin.value).toBe(1);
        expect(r.shadowMap.autoUpdate).toBe(false);expect(r.xr.enabled).toBe(false);
        expect(lod.visible).toBe(true);expect(boatMesh.layers.isEnabled(MIRROR_LAYER)).toBe(true);
        expect(tree.layers.isEnabled(MIRROR_LAYER)).toBe(false);expect(p.layers.isEnabled(MIRROR_LAYER)).toBe(true);
        expect(mirror.update(cam,0,boat)).toBe(false);
        if(throwNow)throw Error('failed render');
      },
    };
    mirror=new SeaMirror(r as unknown as THREE.WebGLRenderer,scene,{size:20,heightAt:()=>0},mat,U as never);
    expect(mirror.update(cam,0,boat)).toBe(true);expect(renders).toBe(1);
    const tex=mirror.uniforms.uMirror.value,matrix=mirror.uniforms.uMirrorMat.value.clone();
    const photoCam=cam.clone();photoCam.position.z=8;photoCam.lookAt(0,1,0);
    mirror.withPhoto(photoCam,0,120,90,false,()=>{
      expect(mirror.uniforms.uMirror.value).not.toBe(tex);
      expect(mirror.uniforms.uMirrorMat.value.equals(matrix)).toBe(false);
    },boat);
    expect(mirror.uniforms.uMirror.value).toBe(tex);expect(mirror.uniforms.uMirrorMat.value.equals(matrix)).toBe(true);
    throwNow=true;expect(mirror.update(cam,0,boat)).toBe(false);expect(mirror.uniforms.uMirrorK.value).toBe(0);
    expect(bound).toBe(prior);expect(scene.background).toBe(bg);expect(U.uLin.value).toBe(0);expect(alpha).toBe(1);
    expect(clears.getHex()).toBe(0x456789);expect(r.xr.enabled).toBe(true);
    expect(r.shadowMap.autoUpdate).toBe(true);expect(r.shadowMap.needsUpdate).toBe(true);
    expect(r.autoClear).toBe(false);expect(r.autoClearDepth).toBe(false);expect(r.autoClearColor).toBe(false);
    expect(lod.visible).toBe(false);expect(tree.layers.mask).toBe(1<<MIRROR_LAYER);expect(p.layers.mask).toBe(1);
    mirror.dispose();prior.dispose();g.dispose();mat.dispose();
  });
});
