import * as THREE from 'three';
import { describe,it,expect,vi } from 'vitest';
import { buildSeungbongCabinScene } from './seungbong-cabin';

describe('승봉도 독립 3D 선실',()=>{
  it('조타실, 계기, 액자, 책상, 접이식 카드와 라디오를 독립 실물로 만들고 자원을 해제한다',()=>{
    const scene=buildSeungbongCabinScene(),r=scene.root;
    for(const id of ['Helm','HelmWindow','GaugeFace','Wheel','HelmPostcardFrame','CabinDesk','FoldablePostcard','DeskReverseFace','CabinRadio','SpeakerGrille','RadioSignal'])
      expect(r.getObjectByName(id),id).toBeTruthy();
    const helm=r.getObjectByName('HelmCoverFace') as THREE.Mesh;
    const desk=r.getObjectByName('DeskCoverFace') as THREE.Mesh;
    expect(helm.material).toBe(desk.material);
    const fold=r.getObjectByName('FoldablePostcard')!;
    const back=r.getObjectByName('DeskReverseFace') as THREE.Mesh;
    scene.setFolded(true);expect(fold.rotation.y).toBe(0);expect(back.visible).toBe(false);
    const frontCanvas={width:48,height:36} as HTMLCanvasElement;
    const backCanvas={width:48,height:36} as HTMLCanvasElement;
    scene.setFaces(frontCanvas,backCanvas);scene.setFolded(true);
    expect(fold.rotation.y).toBeLessThan(-2.8);expect(back.visible).toBe(true);
    const frontMat=helm.material as THREE.MeshStandardMaterial,old=frontMat.map!;
    const release=vi.spyOn(old,'dispose');
    scene.setFaces(null,null);expect(release).toHaveBeenCalledOnce();expect(back.visible).toBe(false);expect(fold.rotation.y).toBe(0);
    const lamp=(r.getObjectByName('RadioSignal') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    scene.setPlaying(true);expect(lamp.emissiveIntensity).toBeGreaterThan(0);
    scene.setPlaying(false);expect(lamp.emissiveIntensity).toBe(0);
    const meshCount=r.children.reduce((sum,o)=>{let n=0;o.traverse(x=>{if(x instanceof THREE.Mesh)n++;});return sum+n;},0);
    expect(meshCount).toBeLessThan(150);
    const released=vi.spyOn(helm.geometry,'dispose');scene.dispose();scene.dispose();
    expect(released).toHaveBeenCalledOnce();expect(r.children).toHaveLength(0);
  });
});
