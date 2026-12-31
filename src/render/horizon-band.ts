import * as THREE from 'three';
import { bandMesh, type HorizonData } from '../world/horizon-data';
import { OUTF } from './shaders';
import type { SeaUniforms } from './sea-scene';

/**
 * 수평선의 먼 섬 띠(설계 05의 A-3). 카메라를 따라다니는 원통 띠 두 겹(먼 섬·가까운 섬)이고, 그리기 2번·삼각형 수천 개다.
 * 방위마다의 높이(게임 값)는 파일(.horizon.json)에서 읽는다. 띠는 보기만 한다: 부딪히지도, 내릴 수도 없다.
 *
 * 색은 따로 두지 않고 안개 색(uFogC)에서 나온다. 바탕은 안개 색 그대로, 위로 갈수록 하늘 먹색(ink)에 가까워져
 * 바다에서 솟는 섬이 안개 속에서 떠오르게 한다. 그래서 하루 시각이 바뀌어도 하늘·안개와 저절로 어울린다.
 */
const VERT = `
attribute float aTop;
varying float vY;
varying float vTop;
void main(){
  vY=position.y;
  vTop=aTop;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const FRAG = `
precision highp float;
uniform vec3 uFogC,uSkyZ;
uniform float uLight,uInk,uFogHorizon;
varying float vY;
varying float vTop;
${OUTF}
void main(){
  // 바다 높이(0)에서 꼭대기까지 0~1. 아래쪽 6할은 안개 속으로 풀어서 바다와 이음새가 없게 한다.
  float k=clamp(vY/vTop,0.,1.);
  vec3 ink=mix(uSkyZ,vec3(.12,.25,.32)*uLight,.55);
  vec3 c=mix(uFogC,ink,uInk*smoothstep(0.,.6,k));
  gl_FragColor=vec4(outc(c),uFogHorizon);
}`;

/** 층마다 먹색을 섞는 세기: 먼 섬은 옅게, 가까운 섬은 짙게 */
const INK = [0.37, 0.52];
/** 아래 꼭짓점의 높이(게임 m). 가장 낮은 물높이보다 아래라서 물 밑이 되고, 그 색은 안개 색이라 바다와 이어진다 */
const FLOOR = -8;
/** 띠의 반지름이 놓일 수 있는 범위(권역 크기 L의 비율): 안개 끝(0.56 L)보다 멀고 하늘(0.75 L)·먼 면(0.95 L)보다 가깝다 */
const RING_MIN = 0.62;
const RING_MAX = 0.74;

export class HorizonBand {
  readonly group = new THREE.Group();
  /** 띠 삼각형 수(모든 층) */
  readonly triangles: number;
  /** 층 수 = 그리기 횟수 */
  readonly layers: number;
  /** 그림의 반지름(게임 m) */
  readonly radius: number;
  private readonly meshes: THREE.Mesh[] = [];

  /**
   * U: 바다 장면이 하늘·지형과 나누는 값(안개 색 등), data: 파일 내용, L: 권역 한 변(게임 m).
   * 파일의 기준 반지름이 이 권역에서 놓일 수 있는 범위를 벗어나면 가까운 값으로 옮기고, 높이를 같은 비율로 맞춘다.
   */
  constructor(U: SeaUniforms, data: HorizonData, L: number) {
    this.radius = Math.min(Math.max(data.ring, L * RING_MIN), L * RING_MAX);
    const scale = this.radius / data.ring;
    let tri = 0;
    data.layers.forEach((layer, k) => {
      const m = bandMesh(layer.h, data.step, this.radius, scale, FLOOR);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      g.setAttribute('aTop', new THREE.BufferAttribute(m.tops, 1));
      g.setIndex(new THREE.BufferAttribute(m.indices, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uFogC: U.uFogC, uSkyZ: U.uSkyZ, uLight: U.uLight, uLin: U.uLin, uFogHorizon: U.uFogHorizon, uInk: { value: INK[Math.min(k, INK.length - 1)] } },
        side: THREE.DoubleSide,
        forceSinglePass: true,
        // 물(renderOrder 2)보다 나중에 그려서 바다 끝의 안개 위에 올리고, 깊이는 쓰지 않는다(가까운 땅·나무·배가 앞에서 가린다)
        transparent: true,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = 2.5;
      mesh.frustumCulled = false;
      mesh.name = `horizon-${layer.name}`;
      this.group.add(mesh);
      this.meshes.push(mesh);
      tri += m.triangles;
    });
    this.triangles = tri;
    this.layers = this.meshes.length;
    this.group.name = 'horizon-band';
  }

  /** 카메라(또는 사진기) 자리를 따라간다. 높이는 바다 높이 기준 그대로 둔다 */
  follow(p: { x: number; z: number }): void {
    this.group.position.set(p.x, 0, p.z);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.meshes.length = 0;
    this.group.clear();
  }
}
