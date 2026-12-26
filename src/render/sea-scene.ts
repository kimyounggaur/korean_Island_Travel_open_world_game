import * as THREE from 'three';
import { coastalGrid } from './coastal-grid';
import { shoreMaterial } from './shore-light';
import { SKY_FRAG, SKY_VERT, TERRAIN_FRAG, TERRAIN_VERT, WATER_FRAG, WATER_VERT } from './shaders';
import type { Heightfield } from '../world/heightfield';
import type { PierPlan, TreeSpec } from '../world/props-plan';
import { IslandProps } from './island-props';
import type { HarborPlan } from '../world/harbor-plan';
import type { Scenery } from '../world/coastal-plan';
import { hasMeokCoast, MeokBirds, planMeokRelief } from './meok-coast';
import { HorizonBand } from './horizon-band';
import type { HorizonData } from '../world/horizon-data';
import { resolveSeaFogRange, seaFogSky, type FogRange, type SeaFogSample } from '../fog/weather';

const TAU = Math.PI * 2;
const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** Same light sample for an instantaneous landing and the next rendered sky. */
const daylight = (se: number) => sm((se + 0.05) / 0.3);
export function lightAtHour(hour: number): number {
  const hr = ((hour % 24) + 24) % 24;
  return 0.35 + 0.65 * daylight(Math.sin((TAU * (hr - 6)) / 24));
}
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
    /** 바다의 연습 안개에 따라 하늘 색을 섞고 먼 섬 띠를 가린다. 기본은 기존과 같음. */
    uFogSky: { value: 0 },
    uFogHorizon: { value: 1 },
    uSkyH: { value: new THREE.Vector3(0.8, 0.9, 0.91) },
    uSkyZ: { value: new THREE.Vector3(0.3, 0.6, 0.77) },
    uLight: { value: 1 },
    /** 지형·물에 드리우는 그림자의 세기(0~1). 낮에는 1, 밤에는 0에 가깝다 */
    uShadow: { value: 1 },
    uCalm: { value: 0 },
    uH: { value: null as THREE.Texture | null },
    uL: { value: 2000 },
    uN: { value: 208 },
    uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uMoonI: { value: 0 },
    uLin: { value: 0 },
    // CSS viewport coordinates are converted to drawing-buffer pixels by setUnderseaLens.
    uLens: { value: new THREE.Vector3(0, 0, 0) },
    uLensOn: { value: 0 },
    /** 하늘 그림 속 가짜 먼 섬 무늬(1 켬, 0 끔). 진짜 먼 섬 띠(HorizonBand)가 있으면 끈다 */
    uRidge: { value: 1 },
    uMeokCoast: { value: 0 },
    uMeokCave: { value: new THREE.Vector4(0,0,0,0) },
    uMeokTangent: { value: new THREE.Vector2(1,0) },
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
  readonly U = makeUniforms();
  private terrain: THREE.Mesh | null = null;
  private water: THREE.Mesh | null = null;
  private heightTex: THREE.DataTexture | null = null;
  private props: IslandProps | null = null;
  private horizon: HorizonBand | null = null;
  private meokBirds: MeokBirds | null = null;
  private readonly sky: THREE.Mesh;
  private readonly sunL = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight(0xdff1fa, 0x9c9986, 1);
  private readonly sunDir = new THREE.Vector3();
  private readonly terrainMat: THREE.ShaderMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private rt: THREE.WebGLRenderTarget | null = null;
  private contextLost = false;
  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    if (this.heightTex) this.heightTex.needsUpdate = true;
    this.resize();
  };
  /** 그림자 영역의 가운데. null이면 카메라 자리 */
  private shadowFocus: THREE.Vector3 | null = null;
  size = 2000;

  constructor(canvas: HTMLCanvasElement, pixelRatio = Math.min(devicePixelRatio || 1, 2)) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.setPixelRatio(pixelRatio);
    this.scene.fog = new THREE.Fog(0xcfe7ea, 300, 1100);
    this.scene.add(this.hemi, this.sunL, this.sunL.target);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sunL.castShadow = true;
    this.sunL.shadow.mapSize.set(1024,1024);
    Object.assign(this.sunL.shadow.camera, {left:-27, right:27, bottom:-27, top:27, near:408, far:592});
    this.sunL.shadow.camera.updateProjectionMatrix();
    this.sunL.shadow.bias = -.00022;
    this.sunL.shadow.normalBias = .033;
    this.sunL.shadow.intensity = .65;
    this.terrainMat = shoreMaterial(this.U, TERRAIN_VERT, TERRAIN_FRAG);
    this.waterMat = shoreMaterial(this.U, WATER_VERT, WATER_FRAG, true);
    const skyMat = new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), skyMat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.camera.position.set(140, 110, -460);
  }

  /** 물 깊이 텍스처와 같은 원본 해안선을 그린다. */
  setHeightfield(hf: Heightfield): void {
    this.disposeWorld();
    this.U.uLensOn.value = 0;
    const L = hf.size;
    this.size = L;
    this.U.uMeokCoast.value=Number(hasMeokCoast(hf.meta));
    if(this.U.uMeokCoast.value){this.meokBirds=new MeokBirds();this.scene.add(this.meokBirds.mesh);}
    const relief=planMeokRelief(hf);
    if(relief){this.U.uMeokCave.value.set(relief.x,relief.z,relief.y,1);this.U.uMeokTangent.value.set(relief.tx,relief.tz);}
    const g = coastalGrid(hf);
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
    this.sky.scale.setScalar(L * 0.75);
    const fog = this.scene.fog as THREE.Fog;
    this.U.uFogN.value = fog.near = L * 0.15;
    this.U.uFogF.value = fog.far = L * 0.56;
    this.U.uFogSky.value = 0;
    this.U.uFogHorizon.value = 1;
  }

  /**
   * 섬 위의 나무와 선착장을 놓는다. 지난 것은 치운다. 높이 지형을 먼저 넣은 뒤에 부른다.
   * harbor를 주면 방파제·등대·대합실의 단순 도형도 놓는다(없으면 지금과 똑같다).
   */
  setProps(trees: TreeSpec[], piers: PierPlan[], harbor?: HarborPlan | null, scenery?: Scenery): IslandProps {
    this.disposeProps();
    this.props = new IslandProps(trees, piers, harbor, this.U, scenery);
    this.scene.add(this.props.group);
    return this.props;
  }

  /**
   * 수평선의 먼 섬 띠를 놓는다(설계 05의 A-3). 높이 지형을 먼저 넣은 뒤에 부른다(권역 크기를 쓴다).
   * data가 null이면 띠를 치우고, 하늘에 그려 둔 가짜 먼 섬 무늬로 돌아간다.
   */
  setHorizon(data: HorizonData | null): void {
    this.disposeHorizon();
    if (data) {
      this.horizon = new HorizonBand(this.U, data, this.size);
      this.horizon.follow(this.camera.position);
      this.horizon.group.visible = this.U.uFogHorizon.value > 0;
      this.scene.add(this.horizon.group);
    }
    this.U.uRidge.value = data ? 0 : 1;
  }

  /** 먼 섬 띠의 층 수(= 그리기 횟수)와 삼각형 수. 띠가 없으면 null */
  horizonStats(): { layers: number; triangles: number; radius: number } | null {
    return this.horizon ? { layers: this.horizon.layers, triangles: this.horizon.triangles, radius: this.horizon.radius } : null;
  }

  /** 흔들림 줄이기: 물결이 4배 느리게 움직인다(uCalm). 배와 부표의 출렁임은 Actors가 맡는다. */
  setCalm(on: boolean): void {
    this.U.uCalm.value = on ? 1 : 0;
  }

  /** Convert a CSS screen-space circle (top-left origin) into drawing-buffer pixels. */
  setUnderseaLens(circle: { x: number; y: number; diameter: number } | null, amount = 1): void {
    if (!circle || !Number.isFinite(amount) || amount <= 0 || circle.diameter <= 0) {
      this.U.uLensOn.value = 0;
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.U.uLensOn.value = 0;
      return;
    }
    const sx = this.renderer.domElement.width / rect.width;
    const sy = this.renderer.domElement.height / rect.height;
    this.U.uLens.value.set(
      (circle.x - rect.left) * sx,
      (rect.bottom - circle.y) * sy,
      circle.diameter * .5 * Math.min(sx, sy)
    );
    this.U.uLensOn.value = Math.min(1, amount);
  }

  /** 물 높이와 젖은 모래 자국 높이(지난 1.5시간 가장 높은 물). */
  setTide(level: number, wetTop: number): void {
    this.U.uWater.value = level;
    this.U.uWet.value = wetTop;
    if (this.water) this.water.position.y = level;
  }

  /** 그림자가 그려지는 네모 영역(약 54 m)의 가운데를 정한다. null이면 카메라 밑을 따른다. */
  setShadowFocus(p: { x: number; y: number; z: number } | null): void {
    if (!p) this.shadowFocus = null;
    else (this.shadowFocus ??= new THREE.Vector3()).set(p.x, p.y, p.z);
  }

  /** 하루 중 시각(0~24시)과 달 밝기(0~1)로 해·달·하늘 색을 맞춘다. 0단계 시안과 같은 식. */
  setTimeOfDay(hour: number, moonI: number): void {
    const hr = ((hour % 24) + 24) % 24;
    const phi = ((hr - 6) / 12) * Math.PI;
    const se = Math.sin((TAU * (hr - 6)) / 24);
    const el = (se * 62 * Math.PI) / 180;
    this.sunDir.set(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)).normalize();
    const day = daylight(se);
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
    // 밤에는 해를 쓰지 않으므로 지형·물에 낙주하는 해 그림자도 없앤다(낮과 같은 세기로 어두워지지 않게)
    U.uShadow.value = day;
    const focus = this.shadowFocus ?? this.camera.position;
    this.sunL.position.copy(L0).multiplyScalar(500).add(focus);
    this.sunL.target.position.copy(focus);
    this.sunL.intensity = useSun ? 2.2 * day + 0.2 : 0.25 * moonI + 0.05;
    this.sunL.color.setRGB(sc[0], sc[1], sc[2], THREE.SRGBColorSpace);
    this.hemi.intensity = 0.45 + 1.33 * day;
  }

  /** Compose the existing island mist and practice sea fog once per frame. */
  setIslandFog(factor = 1, practice?: SeaFogSample): void {
    const range = resolveSeaFogRange(this.size, factor, practice);
    const fog = this.scene.fog as THREE.Fog;
    this.U.uFogN.value = fog.near = range.near;
    this.U.uFogF.value = fog.far = range.far;
    const sky = practice ? seaFogSky(practice) : { haze: 0, horizon: 1 };
    this.U.uFogSky.value = sky.haze;
    this.U.uFogHorizon.value = sky.horizon;
    if (this.horizon) this.horizon.group.visible = sky.horizon > 0;
  }

  /** The same range can be read by world-label overlays (not HUD controls). */
  fogRange(): FogRange {
    return { near: this.U.uFogN.value, far: this.U.uFogF.value };
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, draw = true): void {
    this.U.uTime.value += dt;
    // 불투명한 전체 해도가 열려 있을 때만 화면 밖 WebGL 그리기를 생략한다. 바다 시간은 유지한다.
    if (!draw || this.contextLost) return;
    this.sky.position.copy(this.camera.position);
    this.horizon?.follow(this.camera.position);
    this.props?.updatePierEffects(this.camera.position);
    this.meokBirds?.update(this.U.uTime.value,this.U.uWater.value,this.camera.position);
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
    return this.captureFrame(cam, w, h, quality, false);
  }

  /** A fixed-pose underwater-pair photo fills the entire target, without a HUD ring. */
  captureUndersea(cam: THREE.Camera, w = 960, h = 720, quality = 0.86): string {
    return this.captureFrame(cam, w, h, quality, true);
  }

  private captureFrame(cam: THREE.Camera, w: number, h: number, quality: number, undersea: boolean): string {
    if (this.contextLost) throw new Error('WebGL context lost');
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
      this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    }
    const sp = this.sky.position.clone();
    const formerTarget = this.renderer.getRenderTarget();
    const formerLin = this.U.uLin.value;
    const formerLens = this.U.uLens.value.clone();
    const formerLensOn = this.U.uLensOn.value;
    let px: Uint8Array;
    try {
      this.sky.position.copy(cam.position);
      this.horizon?.follow(cam.position);
      this.U.uLin.value = 1;
      // Photo target pixels are independent of the current viewport and its device scale.
      this.U.uLensOn.value = undersea ? 1 : 0;
      if (undersea) this.U.uLens.value.set(w*.5, h*.5, Math.hypot(w,h));
      this.renderer.setRenderTarget(this.rt);
      this.renderer.clear();
      this.renderer.render(this.scene, cam);
      px = new Uint8Array(w * h * 4);
      this.renderer.readRenderTargetPixels(this.rt, 0, 0, w, h, px);
    } finally {
      this.renderer.setRenderTarget(formerTarget);
      this.U.uLin.value = formerLin;
      this.U.uLens.value.copy(formerLens);
      this.U.uLensOn.value = formerLensOn;
      this.sky.position.copy(sp);
      this.horizon?.follow(this.camera.position);
    }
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

  private disposeHorizon(): void {
    if (!this.horizon) return;
    this.scene.remove(this.horizon.group);
    this.horizon.dispose();
    this.horizon = null;
  }

  private disposeWorld(): void {
    this.disposeProps();
    this.meokBirds?.dispose();this.meokBirds=null;
    this.U.uMeokCoast.value=0;
    this.U.uMeokCave.value.set(0,0,0,0);
    this.setHorizon(null);
    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
    }
    if (this.water) {
      this.scene.remove(this.water);
      this.water.geometry.dispose();
    }
    this.heightTex?.dispose();
    this.U.uH.value = null;
    this.terrain = this.water = this.heightTex = null;
  }

  dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.disposeWorld();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.rt?.dispose();
    this.rt = null;
    this.renderer.dispose();
  }
}
