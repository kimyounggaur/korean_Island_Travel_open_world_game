import * as THREE from 'three';
import { describe,expect,it } from 'vitest';
import { farShadowNeedsUpdate,farFade,insideFarShadow,positionFarCamera,proxyTerrain } from './far-shadow';
describe('두 번째 그림자',()=>{
  it('높이 자료를 바꾸지 않고 64×64 정점 또는 96×96 정점 대용 지형을 만든다',()=>{
    const hf={size:3000,heightAt:(x:number,z:number)=>x+z};
    for(const n of [64,96]){
      const g=proxyTerrain(hf,n);
      expect(g.attributes.position.count).toBe(n*n);
      expect(g.index?.count).toBe((n-1)**2*6);
      expect(g.attributes.position.getY(0)).toBe(-3000);
      expect(g.attributes.position.getY(n*n-1)).toBe(3000);
      expect(g.attributes.normal.getY(8)).toBeGreaterThan(0);
      g.dispose();
    }
  });
  it('빛 공간에 양자화하고 초점을 중심 텍셀 이내로 보낸다',()=>{
    const c=new THREE.OrthographicCamera();
    const bounds=new THREE.Box3(new THREE.Vector3(-1500,-40,-1500),new THREE.Vector3(1500,210,1500));
    const sun=new THREE.Vector3(.4,.7,.5),p=new THREE.Vector3(17,4,-30),m=positionFarCamera(c,sun,p,3000,bounds);
    const q=p.clone().applyMatrix4(m);
    expect(Math.abs(q.x-.5)).toBeLessThanOrEqual(1/1024);
    expect(Math.abs(q.y-.5)).toBeLessThanOrEqual(1/1024);
    expect(insideFarShadow(q)).toBe(true);
    expect(insideFarShadow(new THREE.Vector3(-.1,.5,.5))).toBe(false);
  });
  it('해 방향 0.5도 초과, 초점 24m 초과나 최초에만 갱신한다',()=>{
    const s=new THREE.Vector3(0,1,0),f=new THREE.Vector3();
    const a=(deg:number)=>s.clone().applyAxisAngle(new THREE.Vector3(1,0,0),THREE.MathUtils.degToRad(deg));
    expect(farShadowNeedsUpdate(undefined,f,s,f)).toBe(true);
    expect(farShadowNeedsUpdate(s,f,a(.5),new THREE.Vector3(24,0,0))).toBe(false);
    expect(farShadowNeedsUpdate(s,f,a(.51),f)).toBe(true);
    expect(farShadowNeedsUpdate(s,f,s,new THREE.Vector3(24.01,0,0))).toBe(true);
    expect(farFade(.04)).toBe(0);expect(farFade(.14)).toBe(1);
  });
});
