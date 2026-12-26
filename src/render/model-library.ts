import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { SeaUniforms } from './sea-scene';
import { fenderMaterial } from './fender-material';
import { WALK } from '../play/walk';
import { TravelerSeatRig } from './traveler-seat';
import type { SeatedPose } from '../seungbong/seat';

export const MODEL_NAMES = [
  'coastal_boat', 'traveler', 'observation_buoy', 'observation_post',
  'pine_windswept', 'pine_round', 'shore_rock', 'pebble_patch',
  'pier_deck', 'pier_pile', 'mooring_bollard', 'rope_rail',
  'breakwater_cap', 'breakwater_armor', 'harbor_light', 'waiting_shelter',
  'pier_fender', 'pier_ladder', 'pier_lifebuoy', 'pier_rope', 'pier_sign', 'pier_lamp', 'pier_tide_post', 'pier_ramp',
] as const;
export type ModelId = typeof MODEL_NAMES[number];
export type ModelSet = Partial<Record<ModelId, GLTF>>;
export type Levels = [THREE.Object3D, THREE.Object3D, THREE.Object3D];

export function levels(root: THREE.Object3D): Levels {
  const nodes = [0, 1, 2].map(i => root.getObjectByName('LOD' + i));
  if (nodes.some(n => !n)) throw new Error('Missing LOD nodes');
  return nodes as Levels;
}

/** 물에서 방금 나온 암반과 목재의 표면도 모래와 같은 수위를 읽는다. */
export function tideMaterial(m: THREE.Material, sea: SeaUniforms) {
  m.onBeforeCompile = s => {
    s.uniforms.iivWater = sea.uWater;
    s.uniforms.iivWetTop = sea.uWet;
    s.vertexShader = 'varying vec3 iivPos;\n' + s.vertexShader.replace('#include <project_vertex>', `
      vec4 world = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        world = instanceMatrix * world;
      #endif
      iivPos = (modelMatrix * world).xyz;
      #include <project_vertex>
    `);
    s.fragmentShader = 'varying vec3 iivPos; uniform float iivWater, iivWetTop;\n' +
      s.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float waterline = iivPos.y - iivWater + 0.028*sin(7.*iivPos.x + 3.*iivPos.z);
      float wetBand = 1. - smoothstep(0., max(iivWetTop-iivWater,.06), waterline);
      float submerged = 1.-smoothstep(-1.4, .03, waterline);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.53,.51,.48),wetBand);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.016,.125,.14),.58*submerged);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,0.29,wetBand*.85);
    `);
  };
  m.customProgramCacheKey = () => 'iiv-tidal-pbr-v1';
}

function isMesh(node: THREE.Object3D): node is THREE.Mesh {
  return (node as THREE.Mesh).isMesh === true;
}

function prepare(gltf: GLTF, id: ModelId, sea: SeaUniforms) {
  const nodes = levels(gltf.scene);
  const isActor = id === 'coastal_boat' || id === 'traveler';
  const wet = ['pier_pile','shore_rock','pebble_patch','observation_post','breakwater_armor','pier_ladder','pier_tide_post'].includes(id);
  const mats = new Set<THREE.Material>();
  nodes.forEach((node, i) => {
    if (!isActor && !isMesh(node)) throw new Error('Expected one mesh per prop LOD');
    node.visible = i === 0;
    node.traverse(o => {
      if (!isMesh(o)) return;
      if (!o.geometry.attributes.position?.count) throw new Error('Empty mesh');
      o.castShadow = i === 0;
      o.receiveShadow = i === 0;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (mats.has(m)) continue;
        mats.add(m);
        if (id === 'pier_fender') fenderMaterial(m, sea);
        else if (wet) tideMaterial(m, sea);
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map) map.anisotropy = 2;
      }
    });
  });
  if (id === 'traveler' && !['Idle','Walk','Wade','Camera'].every(n => gltf.animations.some(c => c.name === n))) {
    throw new Error('Missing traveler clips');
  }
}

/**
 * 한 종류가 느리거나 손상되어도 나머지 모델과 게임 시작을 막지 않는다.
 * skip에 든 모델은 받지 않는다(그 바다에서 쓰지 않는 항구 모델, 항구 상세 설계서 7-4의 '받는 규칙').
 */
export async function loadModels(sea: SeaUniforms, use: (id: ModelId, model: GLTF) => void, skip?: ReadonlySet<ModelId>): Promise<ModelSet> {
  const loader = new GLTFLoader();
  const set: ModelSet = {};
  const queue = MODEL_NAMES.filter(id => !skip?.has(id));
  async function next() {
    while (queue.length) {
      const id = queue.shift()!;
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 18000);
      try {
        const r = await fetch(import.meta.env.BASE_URL + 'models/' + id + '.glb', { signal: ctrl.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const bytes = await r.arrayBuffer();
        if (new DataView(bytes).getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB header');
        const gltf = await loader.parseAsync(bytes, '');
        prepare(gltf, id, sea);
        use(id, gltf);
        set[id] = gltf;
      } catch (e) {
        console.warn('[IIV] Using fallback geometry', id, e);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  await Promise.all(Array.from({length:4}, next));
  return set;
}

/** 경계에서 파도나 손 떨림으로 세부 단계가 번갈아 바뀌지 않게 한다. */
export function detail(distance: number, near: number, far: number, previous = -1) {
  const enter = 0.93, leave = 1.07;
  if (distance < near * (previous === 0 ? leave : previous < 0 ? 1 : enter)) return 0;
  if (distance < far * (previous === 2 ? enter : previous < 0 ? 1 : leave)) return 1;
  return 2;
}

export class MovingModel {
  private current = -1;
  private readonly nodes: Levels;
  private readonly flags: THREE.Object3D[] = [];

  constructor(readonly root: THREE.Group, readonly near: number, readonly far: number) {
    this.nodes = levels(root);
    root.traverse(o => { if (o.name.startsWith('Pennant')) this.flags.push(o); });
  }

  update(camera: THREE.Vector3, time: number, calm: boolean) {
    const i = detail(camera.distanceTo(this.root.position), this.near, this.far, this.current);
    if (this.current !== i) {
      this.nodes.forEach((n, j) => n.visible = j === i);
      this.current = i;
    }
    for (const flag of this.flags) flag.rotation.y = calm ? 0 : .16 * Math.sin(time*3) + .07 * Math.sin(time*5.9);
  }
}

/** 변신은 화면 시간과 별개로 운항 상태가 정한 자세를 그대로 찾는다. */
export class BoatFormPose {
  private readonly mixer: THREE.AnimationMixer;
  private readonly action: THREE.AnimationAction;
  private readonly survey: THREE.Object3D | undefined;
  private readonly hydrofoil: THREE.Object3D | undefined;
  private previous = NaN;

  constructor(root: THREE.Object3D, clip: THREE.AnimationClip) {
    this.mixer = new THREE.AnimationMixer(root);
    this.action = this.mixer.clipAction(clip);
    this.action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    this.action.play();
    this.action.paused = true;
    this.survey = root.getObjectByName('Survey2');
    this.hydrofoil = root.getObjectByName('Hydrofoil2');
  }

  /** 모든 LOD의 트랙을 같이 평가한다. 같은 시각에는 다시 계산하지 않는다. */
  setProgress(p: number, calm = false): boolean {
    const pose = calm ? Number(p > .5) : THREE.MathUtils.clamp(p, 0, 1);
    if (pose === this.previous) return false;
    this.previous = pose;
    this.action.time = pose * this.action.getClip().duration;
    this.mixer.update(0);
    if (this.survey && this.hydrofoil) {
      this.survey.visible = pose < .69;
      this.hydrofoil.visible = !this.survey.visible;
      // GLB STEP 키 시각은 Float32라 정확히 .69에서 아주 작게 어긋날 수 있다.
      // 실루엣 자체의 배율은 1로 두고 화면에서는 가시성으로 하나만 고른다.
      (this.survey.visible ? this.survey : this.hydrofoil).scale.setScalar(1);
    }
    return true;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}

export class WalkerAnimation {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<string, THREE.AnimationAction> = {};
  private playing = '';
  private cameraTime = 0;
  private x = NaN;
  private z = NaN;
  private wasVisible = false;
  private readonly seatRig:TravelerSeatRig;

  constructor(model: GLTF) {
    this.mixer = new THREE.AnimationMixer(model.scene);
    for (const clip of model.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    this.actions.Camera.setLoop(THREE.LoopOnce,1).clampWhenFinished = true;
    this.seatRig=new TravelerSeatRig(model.scene);
  }

  raiseCamera() {
    this.cameraTime = this.actions.Camera.getClip().duration + .18;
    if (this.playing === 'Camera') this.actions.Camera.reset().play();
  }

  /** 실제로 재생 중인 동작 이름(시험 통로용). */
  get clip(): string { return this.playing; }

  get supportsSeating():boolean{return this.seatRig.ready;}

  update(dt: number, p: THREE.Vector3, visible: boolean, depth: number, calm: boolean, seat?:SeatedPose|null) {
    const step = this.wasVisible ? Math.hypot(p.x-this.x,p.z-this.z) : 0;
    this.x = p.x;
    this.z = p.z;
    this.wasVisible = visible;
    if(seat&&visible&&this.seatRig.ready){
      if(this.playing!=='Seat')this.mixer.stopAllAction();
      this.playing='Seat';this.cameraTime=0;this.seatRig.apply(seat);return;
    }
    const leaving=this.playing==='Seat';
    if(leaving){this.seatRig.reset();this.playing='';}
    if (!visible) {
      this.cameraTime = 0;
      return;
    }
    this.cameraTime -= dt;
    // 느린 기기에서 정상 이동을 순간 이동으로 오판하지 않는다.
    const moving = !leaving && dt > 0 && step > .0001 && step < Math.max(.65, dt * 13);
    const speed = step / Math.max(dt, .001);
    const line = (WALK.speed + WALK.runSpeed) / 2;
    // 실제 속도로 고르고, 경계에서 ±.2m/s만큼 지금 동작을 지킨다.
    // 구형 여행자 GLB에는 Run이 없어도 Walk로 안전하게 달린다.
    const fast = !!this.actions.Run && speed > (this.playing === 'Run' ? line - .2 : line + .2);
    const name = moving ? (depth > WALK.wadeDepth ? 'Wade' : fast ? 'Run' : 'Walk') : this.cameraTime > 0 ? 'Camera' : 'Idle';
    if (moving) this.cameraTime = 0;
    if (this.playing !== name) {
      this.actions[this.playing]?.fadeOut(.14);
      this.actions[name].reset().fadeIn(.14).play();
      this.playing = name;
    }
    const stride = name === 'Wade' ? 1.56 : name === 'Run' ? WALK.runSpeed * WALK.runCycle : 2.24;
    this.actions[name].timeScale = moving ? THREE.MathUtils.clamp(step * this.actions[name].getClip().duration / Math.max(.001,dt*stride), .48, 1.5) : calm && name === 'Idle' ? 0 : 1;
    this.mixer.update(dt);
  }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
