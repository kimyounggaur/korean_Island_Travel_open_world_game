import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IjakScene, IJAK_ACCENTS } from './ijak-scene';
import type { IjakLayout } from '../ijak/layout';

const fakeContext={fillRect(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},quadraticCurveTo(){},fillText(){},drawImage(){}};
const fakeCanvas=()=>({width:0,height:0,getContext:()=>fakeContext});
const zone=(id:'plaza'|'music',x:number)=>({id,name:id,x,y:10,z:0,radius:4});
function layout():IjakLayout {
  const plaza=zone('plaza',0),music=zone('music',20);
  return {rampEnd:{x:-10,y:10,z:0},zones:{plaza,music},
    routes:[{id:'plaza-music',from:'plaza',to:'music',points:[plaza,music],surface:'wood',width:2.2,length:20,maxGrade:0}],
    bridgeWalkable:false,
  };
}
afterEach(()=>vi.unstubAllGlobals());

describe('대이작 시각 자원',()=>{
  it('GLB 파일에 분리된 원본 상세도 메시와 줄어드는 삼각형을 담는다',()=>{
    for(const id of IJAK_ACCENTS){
      const file=readFileSync('public/models/'+id+'.glb');
      expect(file.toString('ascii',0,4)).toBe('glTF');
      expect(file.readUInt32LE(8)).toBe(file.length);
      const data=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
      const counts=[0,1,2].map(i=>{
        const node=data.nodes.find((n:{name:string})=>n.name==='LOD'+i);
        expect(node).toBeDefined();
        const primitive=data.meshes[node.mesh].primitives[0];
        return data.accessors[primitive.indices??primitive.attributes.POSITION].count/3;
      });
      expect(counts[0]).toBeGreaterThan(counts[1]);
      expect(counts[1]).toBeGreaterThan(counts[2]);
      expect(file.length).toBeLessThan(400_000);
    }
  });
  it('무음 나무패 및 전시 그림의 순서를 바꾸고 모델을 해제한다',()=>{
    vi.stubGlobal('document',{createElement:fakeCanvas});
    const scene=new IjakScene(layout(),()=>10);
    const a=scene.group.getObjectByName('exhibit-0') as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
    const b=scene.group.getObjectByName('exhibit-1') as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
    const high=a.material.map,low=b.material.map;
    expect(high).not.toBe(low);
    scene.setExhibit([null,null],['low','high']);
    expect(a.material.map).toBe(low);
    expect(b.material.map).toBe(high);
    scene.setNote(3);
    const bar=scene.group.getObjectByName('xylophone-3') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    expect(bar.material.emissiveIntensity).toBeGreaterThan(0);
    scene.setNote(null);expect(bar.material.emissiveIntensity).toBe(0);
    const dispose=vi.spyOn(high!,'dispose');scene.dispose();
    expect(dispose).toHaveBeenCalledOnce();expect(scene.group.children.length).toBe(0);
  });
  it('삭제 이후 늦게 도착한 사진 결과를 무시하고 선택 설정을 유지한다',()=>{
    vi.stubGlobal('document',{createElement:fakeCanvas});
    const images:Array<{onload?:()=>void;src?:string}>=[];
    vi.stubGlobal('Image',class{onload?:()=>void; constructor(){images.push(this);} });
    const scene=new IjakScene(layout(),()=>10,undefined,{residents:false});
    const a=scene.group.getObjectByName('exhibit-0') as THREE.Mesh<THREE.PlaneGeometry,THREE.MeshStandardMaterial>;
    const high=a.material.map;
    scene.setExhibit(['blob:old',null]);expect(images.length).toBe(1);
    scene.setExhibit([null,null]);
    images[0].onload?.();
    expect(a.material.map).toBe(high);
    expect(scene.group.getObjectByName('resident-sol')).toBeUndefined();
    scene.dispose();
  });
});
