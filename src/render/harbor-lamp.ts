import * as THREE from 'three';
import type { LightSpec } from '../world/harbor-plan';
import { isPostTarget, SRGB_TO_LINEAR_GLSL } from './gfx/post-chain';

/**
 * 등대 불빛(항구 상세 설계서 6-5).
 * 등대마다 늘 카메라를 보는 둥근 번짐 하나를 뒤의 색에 더해 그린다. 그림 파일이 없고(코드로 만든 번짐),
 * 불빛이 있는 항구가 없으면 아무것도 만들지 않는다. 둘레를 비추는 조명 계산은 더하지 않는다.
 */

/** 불빛의 모든 숫자(설계서 6-5). 시험과 화면이 같은 값을 쓴다 */
export const LAMP = {
  /** 밤이 이보다 작으면 끈다 */
  offBelow: 0.15,
  /** 끈 값에서 이만큼 더 밤이 깊어지는 동안 서서히 켠다(켜질 때 한 번에 튀지 않게) */
  fadeBand: 0.2,
  /** 한 번 깜빡이는 모습(초): 밝아짐, 머묾, 어두워짐 */
  rise: 0.25,
  hold: 0.5,
  fall: 0.75,
  /** 깜빡이지 않는 사이의 밝기 */
  idle: 0.08,
  /** 흔들림 줄이기(calm)일 때 늘 켜 두는 밝기 */
  calm: 0.6,
  /** 가까이서 지름(게임 m) */
  diameter: 1.6,
  /** 이 거리(게임 m)보다 멀면 거리에 맞춰 키워 점으로 보이게 한다 */
  scaleFrom: 120,
  /** 이 거리(게임 m) 밖에서는 끈다 */
  farOut: 1400,
  /** 화면에 그리는 지름의 가장자리(픽셀). 기기마다 점 크기에 한계가 있어 넘지 않게 한다 */
  maxPx: 64,
  /**
   * 등대의 유리 방과 난간에 가려지지 않게 카메라 쪽으로 당기는 거리(게임 m)의 기본값.
   * 불빛 지름의 반을 더해 당긴다(멀리서 키운 불빛이 난간에 파묻히지 않게). 카메라까지 거리의 반을 넘지는 않는다.
   */
  pull: 2.5,
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 지금 장면의 밝기 값(uLight, 0.35~1)에서 밤의 정도(0 낮, 1 한밤)를 구한다 */
export function nightOf(uLight: number): number {
  return clamp01(1 - (uLight - 0.35) / 0.65);
}

/**
 * 밤이 깊어짐에 따른 켜짐 정도(0~1). 0.15보다 작으면 0이고, 거기서부터 0.2 사이에서 1까지 오른다.
 * 설계서의 '0.15보다 작으면 끈다'를 그대로 지키되, 해 질 녘에 불이 갑자기 튀지 않게 한다.
 */
export function nightFade(night: number): number {
  if (night < LAMP.offBelow) return 0;
  return clamp01((night - LAMP.offBelow) / LAMP.fadeBand);
}

/**
 * 깜빡이는 모습만 본 밝기(0~1). 화면 시간(실제 초) t를 쓴다. 바다 시간은 압축돼 있어 쓰지 않는다.
 * 한 주기(sec초) 안에서 0.25초 밝아지고 0.5초 머물고 0.75초 어두워지며, 나머지는 idle이다.
 */
export function blinkLevel(t: number, sec: number): number {
  const s = Math.max(1, sec);
  const p = ((t % s) + s) % s;
  const { rise, hold, fall, idle } = LAMP;
  if (p < rise) return idle + (1 - idle) * (p / rise);
  if (p < rise + hold) return 1;
  if (p < rise + hold + fall) return 1 - (1 - idle) * ((p - rise - hold) / fall);
  return idle;
}

/** 지금 불빛의 밝기(0~1). 밤낮, 깜빡임, 흔들림 줄이기를 모두 합친 값이다 */
export function lampLevel(uLight: number, t: number, sec: number, calm: boolean, practiceFog = 0): number {
  // During practice fog it is possible to see the lighthouse's signal in
  // daylight. Only the envelope changes; the individual blink period stays.
  const fog = clamp01(practiceFog);
  const fade = Math.max(nightFade(nightOf(uLight)), fog) * (1 - 0.25 * fog);
  if (fade <= 0) return 0;
  return fade * (calm ? LAMP.calm : blinkLevel(t, sec));
}

/** 거리(게임 m)에 따른 불빛 지름(게임 m). 1400 m 밖은 0(끔) */
export function lampDiameter(dist: number, practiceFog = 0): number {
  if (dist > LAMP.farOut) return 0;
  const diameter = dist <= LAMP.scaleFrom ? LAMP.diameter : (LAMP.diameter * dist) / LAMP.scaleFrom;
  return diameter * (1 + 2 * clamp01(practiceFog));
}

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aLevel;
  varying float vLevel;
  uniform float uPull;
  uniform float uDia;
  uniform float uScaleFrom;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    float d = length(mv.xyz);
    // 유리 방과 난간 안쪽에 있는 불이 그 깊이에 가려지지 않게, 불빛 지름의 반만큼 더해 카메라 쪽으로 당긴다
    float dia = d <= uScaleFrom ? uDia : uDia * d / uScaleFrom;
    mv.xyz *= 1. - min(uPull + dia * .5, d * .5) / max(d, .001);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize;
    vLevel = aLevel;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying float vLevel;
  uniform vec3 uColor;
  uniform float uPostLinear;
  ${SRGB_TO_LINEAR_GLSL}
  void main(){
    vec2 q = gl_PointCoord * 2. - 1.;
    float r = length(q);
    if (r >= 1. || vLevel <= 0.) discard;
    // 가운데는 하얗게 가깝고 가장자리로 갈수록 초록으로 번지며 사라진다
    float core = pow(1. - r, 3.);
    float halo = pow(1. - r, 1.6) * .55;
    vec3 col = uColor * (halo + core * .9) + vec3(.55) * core * .6;
    vec3 lit = col * vLevel;
    // The old screen/photo shader emitted display RGB. Only new post targets
    // need linear RGB before their final explicit sRGB encoding.
    if(uPostLinear>0.5) lit=gfxLinear(lit);
    gl_FragColor = vec4(lit, 1.);
  }
`;

const COLORS: Record<LightSpec['color'], [number, number, number]> = { green: [0.2, 1.0, 0.42] };

export interface LampState {
  /** 불빛 개수 */
  count: number;
  /** 밤의 정도 0~1 */
  night: number;
  /** 지금 밝기 0~1(카메라 거리와 상관없이 밝기 곡선만) */
  level: number;
  /** 화면에 그려지는지 */
  drawn: boolean;
  /** 지금 점 지름(픽셀), 불빛이 하나면 그 값, 여럿이면 가장 큰 값 */
  px: number;
  /** 이 상태를 계산할 때 쓴 화면 시간(실제 초) */
  t: number;
  /** 흔들림 줄이기로 계산했는지 */
  calm: boolean;
}

/**
 * 등대 불빛 모두를 점 하나짜리 그리기 한 번으로 그린다(Points 하나). 낮에는 그리기 자체를 끈다.
 */
export class HarborLamp {
  readonly points: THREE.Points | null;
  private readonly lights: readonly LightSpec[];
  private readonly size: THREE.BufferAttribute | null = null;
  private readonly level: THREE.BufferAttribute | null = null;
  private readonly tmp = new THREE.Vector3();
  private last: LampState;

  constructor(lights: readonly LightSpec[]) {
    this.lights = lights;
    this.last = { count: lights.length, night: 0, level: 0, drawn: false, px: 0, t: 0, calm: false };
    if (!lights.length) {
      this.points = null;
      return;
    }
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(lights.length * 3);
    lights.forEach((l, i) => pos.set([l.x, l.lampY, l.z], i * 3));
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.size = new THREE.BufferAttribute(new Float32Array(lights.length), 1);
    this.level = new THREE.BufferAttribute(new Float32Array(lights.length), 1);
    this.size.setUsage(THREE.DynamicDrawUsage);
    this.level.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSize', this.size);
    geo.setAttribute('aLevel', this.level);
    const color = COLORS[lights[0].color];
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: new THREE.Vector3(...color) },
        uPostLinear: { value: 0 },
        uPull: { value: LAMP.pull },
        uDia: { value: LAMP.diameter },
        uScaleFrom: { value: LAMP.scaleFrom },
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.name = 'harbor-lamp';
    this.points.onBeforeRender=(renderer)=>{mat.uniforms.uPostLinear.value=Number(isPostTarget(renderer.getRenderTarget()));};
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 5;
  }

  /**
   * 한 장면마다 한 번. simT는 화면 시간(실제 초), uLight는 sea.U.uLight.value, viewH는 그리는 면의 세로 픽셀이다.
   * 불빛마다 거리에 맞춰 지름을 바꾸고, 낮이거나 모두 1400 m 밖이면 그리기를 끈다.
   */
  update(cam: THREE.PerspectiveCamera, simT: number, uLight: number, calm: boolean, viewH: number, practiceFog = 0): void {
    const night = nightOf(uLight);
    const base = this.points ? lampLevel(uLight, simT, this.lights[0].sec, calm, practiceFog) : 0;
    let any = false;
    let maxPx = 0;
    if (this.points && this.size && this.level && base > 0) {
      // 세로 시야에서 1 m가 거리 1 m에서 차지하는 픽셀 수
      const k = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
      for (let i = 0; i < this.lights.length; i++) {
        const l = this.lights[i];
        const lv = lampLevel(uLight, simT, l.sec, calm, practiceFog);
        const dist = this.tmp.set(l.x, l.lampY, l.z).distanceTo(cam.position);
        const dia = lv > 0 ? lampDiameter(dist, practiceFog) : 0;
        const px = Math.min(LAMP.maxPx, (dia * k) / Math.max(dist, 0.3));
        this.size.setX(i, px);
        this.level.setX(i, dia > 0 ? lv : 0);
        if (dia > 0) any = true;
        maxPx = Math.max(maxPx, dia > 0 ? px : 0);
      }
      this.size.needsUpdate = true;
      this.level.needsUpdate = true;
    }
    if (this.points) this.points.visible = any;
    this.last = { count: this.lights.length, night, level: base, drawn: any, px: maxPx, t: simT, calm };
  }

  /** 시험용으로 지금 모습을 알려 준다 */
  state(): LampState {
    return { ...this.last };
  }

  dispose(): void {
    if (!this.points) return;
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
