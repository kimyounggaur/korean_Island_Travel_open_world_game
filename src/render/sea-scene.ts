import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SKY_FRAG, SKY_VERT, TERRAIN_FRAG, TERRAIN_VERT, WATER_FRAG, WATER_VERT } from './shaders';
import type { Heightfield } from '../world/heightfield';
import type { PierPlan, TreeSpec } from '../world/props-plan';
import { IslandProps } from './island-props';

const TAU = Math.PI * 2;
const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
type V3 = [number, number, number];
const mix3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const SKY: Record<string, V3> = { dH: [0.8, 0.9, 0.91], dZ: [0.31, 0.62, 0.77], sH: [0.96, 0.71, 0.52], sZ: [0.27, 0.44, 0.62], nH: [0.1, 0.17, 0.26], nZ: [0.03, 0.06, 0.12] };

/** 셰이더 세 개(지형·물·하늘)가 함께 쓰는 값. 이름은 0단계 시안과 같다. */
function makeUniforms() {
  return {
    uWater: { value: 0 },
    uWet: { value: 0 },
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Vector3(1, 1, 1) },
    uAmb: { value: new THREE.Vector3(0.4, 0.45, 0.5) },
    uFogC: { value: new THREE.Vector3(0.8, 0.9, 0.91) },
    uFogN: { value: 300 },
    uFogF: { value: 1100 },
    uSkyH: { value: new THREE.Vector3(0.8, 0.9, 0.91) },
    uSkyZ: { value: new THREE.Vector3(0.3, 0.6, 0.77) },
    uLight: { value: 1 },
    uCalm: { value: 0 },
    uH: { value: null as THREE.Texture | null },
    uL: { value: 2000 },
    uN: { value: 208 },
    uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uMoonI: { value: 0 },
    uLin: { value: 0 },
  };
}
export type SeaUniforms = ReturnType<typeof makeUniforms>;

/**
 * 바다 장면: 지형(높이 지형에서 만든 격자), 물(깊이를 픽셀마다 계산), 하늘, 해와 달.
 * 게임 놀이(배, 걷기)는 이 위에 따로 올린다.
 */
export class SeaScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 3000);
  readonly controls: OrbitControls;
  readonly U = makeUniforms();
  private terrain: THREE.Mesh | null = null;
  private water: THREE.Mesh | null = null;
  private heightTex: THREE.DataTexture | null = null;
  private props: IslandProps | null = null;
  private readonly sky: THREE.Mesh;
  private readonly sunL = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight(0xcfe7ea, 0x6b5a3e, 1);
  private readonly sunDir = new THREE.Vector3();
  private readonly terrainMat: THREE.ShaderMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private rt: THREE.WebGLRenderTarget | null = null;
  size = 2000;

  constructor(canvas: HTMLCanvasElement, pixelRatio = Math.min(devicePixelRatio || 1, 2)) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(pixelRatio);
    this.scene.fog = new THREE.Fog(0xcfe7ea, 300, 1100);
    this.scene.add(this.hemi, this.sunL, this.sunL.target);
    this.terrainMat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: TERRAIN_VERT, fragmentShader: TERRAIN_FRAG });
    this.waterMat = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });
    const skyMat = new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), skyMat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 25;
    this.camera.position.set(140, 110, -460);
    this.controls.target.set(0, -2, 0);
  }

  /** 높이 지형을 받아 지형 격자(meshN×meshN)와 물 깊이용 텍스처를 만든다. */
  setHeightfield(hf: Heightfield, meshN = 256): void {
    this.disposeWorld();
    const L = hf.size;
    this.size = L;
    const N = meshN;
    const pos = new Float32Array(N * N * 3);
    for (let iz = 0; iz < N; iz++)
      for (let ix = 0; ix < N; ix++) {
        const x = -L / 2 + (ix * L) / (N - 1);
        const z = -L / 2 + (iz * L) / (N - 1);
        const k = iz * N + ix;
        pos[k * 3] = x;
        pos[k * 3 + 1] = hf.heightAt(x, z);
        pos[k * 3 + 2] = z;
      }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);
    let q = 0;
    for (let iz = 0; iz < N - 1; iz++)
      for (let ix = 0; ix < N - 1; ix++) {
        const a = iz * N + ix;
        const b = a + 1;
        const c = a + N;
        const d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b;
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    this.terrain = new THREE.Mesh(g, this.terrainMat);
    this.scene.add(this.terrain);

    const half = new Uint16Array(hf.n * hf.n);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(hf.data[i]);
    this.heightTex = new THREE.DataTexture(half, hf.n, hf.n, THREE.RedFormat, THREE.HalfFloatType);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
    this.U.uH.value = this.heightTex;
    this.U.uL.value = L;
    this.U.uN.value = hf.n;

    const wg = new THREE.PlaneGeometry(L * 1.7, L * 1.7, 1, 1);
    wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.renderOrder = 2;
    this.scene.add(this.water);

    this.camera.far = L * 0.95;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = L * 0.6;
    this.sky.scale.setScalar(L * 0.75);
    const fog = this.scene.fog as THREE.Fog;
    this.U.uFogN.value = fog.near = L * 0.15;
    this.U.uFogF.value = fog.far = L * 0.56;
  }

  /** 섬 위의 나무와 선착장을 놓는다. 지난 것은 치운다. 높이 지형을 먼저 넣은 뒤에 부른다. */
  setProps(trees: TreeSpec[], piers: PierPlan[]): IslandProps {
    this.disposeProps();
    this.props = new IslandProps(trees, piers);
    this.scene.add(this.props.group);
    return this.props;
  }

  /** 흔들림 줄이기: 물결이 4배 느리게 움직인다(uCalm). 배와 부표의 출렁임은 Actors가 맡는다. */
  setCalm(on: boolean): void {
    this.U.uCalm.value = on ? 1 : 0;
  }

  /** 물 높이와 젖은 모래 자국 높이(지난 1.5시간 가장 높은 물). */
  setTide(level: number, wetTop: number): void {
    this.U.uWater.value = level;
    this.U.uWet.value = wetTop;
    if (this.water) this.water.position.y = level;
  }

  /** 하루 중 시각(0~24시)과 달 밝기(0~1)로 해·달·하늘 색을 맞춘다. 0단계 시안과 같은 식. */
  setTimeOfDay(hour: number, moonI: number): void {
    const hr = ((hour % 24) + 24) % 24;
    const phi = ((hr - 6) / 12) * Math.PI;
    const se = Math.sin((TAU * (hr - 6)) / 24);
    const el = (se * 62 * Math.PI) / 180;
    this.sunDir.set(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)).normalize();
    const day = sm((se + 0.05) / 0.3);
    const dusk = sm(1 - Math.abs(se) / 0.35) * sm((se + 0.2) / 0.22);
    let H = mix3(SKY.nH, SKY.dH, day);
    let Z = mix3(SKY.nZ, SKY.dZ, day);
    H = mix3(H, SKY.sH, dusk * 0.75);
    Z = mix3(Z, SKY.sZ, dusk * 0.5);
    const U = this.U;
    U.uSkyH.value.set(...H);
    U.uSkyZ.value.set(...Z);
    U.uFogC.value.set(...H);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setRGB(H[0], H[1], H[2], THREE.SRGBColorSpace);
    this.scene.background = fog.color;
    U.uMoon.value.set(-this.sunDir.x, Math.abs(this.sunDir.y) * 0.8 + 0.25, -this.sunDir.z).normalize();
    U.uMoonI.value = moonI * (1 - day);
    const useSun = day > 0.02;
    const L0 = useSun ? this.sunDir : U.uMoon.value;
    U.uSun.value.copy(L0);
    const sc = mix3([1, 0.93, 0.8], [1, 0.98, 0.94], sm(se / 0.5));
    const si = useSun ? 0.18 + 0.62 * day : 0.16 * moonI + 0.05;
    U.uSunCol.value.set(sc[0] * si, sc[1] * si, sc[2] * si * (useSun ? 1 : 1.15));
    const am = 0.17 + 0.19 * day;
    U.uAmb.value.set(am * 0.9 + H[0] * 0.12, am * 0.95 + H[1] * 0.12, am + H[2] * 0.14);
    U.uLight.value = 0.35 + 0.65 * day;
    this.sunL.position.copy(L0).multiplyScalar(500).add(this.camera.position);
    this.sunL.target.position.copy(this.camera.position);
    this.sunL.intensity = useSun ? 2.2 * day + 0.2 : 0.25 * moonI + 0.05;
    this.sunL.color.setRGB(sc[0], sc[1], sc[2], THREE.SRGBColorSpace);
    this.hemi.intensity = 0.35 + 0.75 * day;
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number): void {
    this.U.uTime.value += dt;
    // 놀이 중에는 카메라를 코드가 직접 움직이므로 둘러보기 컨트롤을 끈다(켜져 있으면 가까이 오는 거리를 제한해 버린다)
    if (this.controls.enabled) this.controls.update();
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  info(): { calls: number; triangles: number } {
    const i = this.renderer.info.render;
    return { calls: i.calls, triangles: i.triangles };
  }

  /**
   * 사진 찍기: 주어진 카메라로 960×720에 그려 JPEG 주소(data URL)를 돌려준다.
   * sRGB 렌더 타깃은 저장할 때 색을 한 번 더 바꾸므로, 그리는 동안만 uLin = 1로 둔다.
   */
  capture(cam: THREE.Camera, w = 960, h = 720, quality = 0.86): string {
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
      this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    }
    const sp = this.sky.position.clone();
    this.sky.position.copy(cam.position);
    this.U.uLin.value = 1;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    const px = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.rt, 0, 0, w, h, px);
    this.renderer.setRenderTarget(null);
    this.U.uLin.value = 0;
    this.sky.position.copy(sp);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const id = g.createImageData(w, h);
    for (let y = 0; y < h; y++) id.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(id, 0, 0);
    return c.toDataURL('image/jpeg', quality);
  }

  private disposeProps(): void {
    if (!this.props) return;
    this.scene.remove(this.props.group);
    this.props.dispose();
    this.props = null;
  }

  private disposeWorld(): void {
    this.disposeProps();
    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
    }
    if (this.water) {
      this.scene.remove(this.water);
      this.water.geometry.dispose();
    }
    this.heightTex?.dispose();
    this.terrain = this.water = this.heightTex = null;
  }
}
