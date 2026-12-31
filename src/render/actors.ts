import type { SeatedPose } from '../seungbong/seat';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BoatFormPose, MovingModel, WalkerAnimation, type ModelId } from './model-library';
import { DRAFT } from '../play/boat';
import { BoatMooringCleats } from './boat-cleats';
import type { WavePose, WaveSample } from './gfx/waves';

/**
 * 놀이에 쓰는 물건 모양: 배, 서 있는 사람, 관측 표시(부표·말뚝).
 * 모양과 색은 0단계 시안과 같다. 재질은 모두 합쳐 쓴다.
 */
const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

const lambert = (color: number, double = false) =>
  new THREE.MeshLambertMaterial({ color, side: double ? THREE.DoubleSide : THREE.FrontSide });

function makeHullGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(2.3, 0.9, 6.2, 1, 1, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    const z = p.getZ(i);
    // 뱃머리(−z)는 뾰족하게, 바닥은 좁게
    const bw = z < 0 ? sm((-z - 0.4) / 2.7) : 0;
    x *= 1 - 0.86 * bw;
    if (y < 0) x *= 0.72;
    if (bw > 0) y += 0.28 * bw * (y > 0 ? 1 : 0.3);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export type MarkerKind = 'buoy' | 'post';
export interface MarkerSpec {
  id: string;
  x: number;
  z: number;
  kind: MarkerKind;
}

/** 놀이 상태를 읽기만 하는 그리기 전용 입력. */
export interface BoatVisualState {
  p: number;
  mix: number;
  v: number;
  steer: number;
  lowEffects?: boolean;
}

/** 놀이 물건들을 담은 한 덩어리. scene.add(actors.group) 해서 쓴다. */
export class Actors {
  readonly group = new THREE.Group();
  readonly boat = new THREE.Group();
  readonly person = new THREE.Group();
  private readonly models: MovingModel[] = [];
  private readonly mooringCleats = new BoatMooringCleats();
  private boatForm?: BoatFormPose;
  private boatProgress = 0;
  private fallback?: { cab: THREE.Mesh; mast: THREE.Mesh; flag: THREE.Mesh };
  private fallbackPose = 0;
  private readonly formEuler = new THREE.Euler();
  private readonly formRotation = new THREE.Quaternion();
  private walker?: WalkerAnimation;
  private seatPose:SeatedPose|null=null;
  private photoMode = false;
  private wantPerson = false;
  /** 흔들림 줄이기: 켜면 배와 부표가 출렁이지 않는다(높이만 물을 따라간다) */
  calm = false;
  private readonly markers = new Map<string, { kind: MarkerKind; g: THREE.Group; x: number; z: number }>();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly mats = {
    hull: lambert(0xf4efe4),
    cab: lambert(0x2a6f7d),
    mast: lambert(0xe8e2d4),
    flag: lambert(0xff6a3d, true),
    person: lambert(0xff6a3d),
    head: lambert(0xf1d2b0),
    white: lambert(0xfff8ea),
  };

  constructor() {
    const m = this.mats;
    this.disposables.push(...Object.values(m));
    // 배
    const hull = new THREE.Mesh(this.own(makeHullGeometry()), m.hull);
    hull.position.y = 0.2;
    const cab = new THREE.Mesh(this.own(new THREE.BoxGeometry(1.6, 1.1, 1.8)), m.cab);
    cab.position.set(0, 1.2, 1.0);
    const mast = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6)), m.mast);
    mast.position.set(0, 2.6, 0.7);
    const flag = new THREE.Mesh(this.own(new THREE.PlaneGeometry(0.9, 0.5)), m.flag);
    flag.position.set(0.46, 3.5, 0.7);
    flag.rotation.y = Math.PI / 2;
    this.boat.add(hull, cab, mast, flag);
    this.mooringCleats.install(this.boat);
    this.fallback = { cab, mast, flag };
    // 사람
    const body = new THREE.Mesh(this.own(new THREE.CapsuleGeometry(0.3, 0.9, 4, 10)), m.person);
    body.position.y = 0.78;
    const head = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.21, 14, 10)), m.head);
    head.position.y = 1.62;
    this.person.add(body, head);
    this.person.visible = false;
    this.group.add(this.boat, this.person);
  }

  /** 관측 자리 표시를 새로 놓는다. 물 위는 부표, 땅 위는 말뚝. */
  setMarkers(list: MarkerSpec[], heightAt: (x: number, z: number) => number): void {
    const oldGroups = new Set([...this.markers.values()].map(v => v.g));
    if (oldGroups.size) for (let i = this.models.length - 1; i >= 0; i--) if (oldGroups.has(this.models[i].root)) this.models.splice(i, 1);
    for (const v of this.markers.values()) this.group.remove(v.g);
    this.markers.clear();
    const m = this.mats;
    const orange = lambert(0xff6a3d);
    this.disposables.push(orange);
    for (const s of list) {
      const g = new THREE.Group();
      if (s.kind === 'buoy') {
        const body = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.55, 0.7, 1.3, 12)), orange);
        body.position.y = 0.3;
        const top = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 6)), m.white);
        top.position.y = 1.7;
        g.add(body, top);
      } else {
        const pole = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.1, 0.12, 2.6, 6)), m.white);
        pole.position.y = 1.3;
        const cap = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.7, 0.45, 0.06)), orange);
        cap.position.set(0.38, 2.3, 0);
        g.add(pole, cap);
      }
      g.position.set(s.x, s.kind === 'post' ? Math.max(0, heightAt(s.x, s.z)) : 0, s.z);
      this.group.add(g);
      this.markers.set(s.id, { kind: s.kind, g, x: s.x, z: s.z });
    }
  }

  /** 동작과 위치는 기존 그룹에 남겨 둔다. 로드가 끝난 모델의 자식만 교체한다. */
  attach(id: ModelId, model: GLTF): void {
    const install = (root: THREE.Group, asset: THREE.Group, near: number, far: number) => {
      // 같은 모델을 다시 받아도 예전 LOD 제어기가 남지 않는다.
      const old = this.models.findIndex(m => m.root === root);
      if (old >= 0) this.models.splice(old, 1);
      root.clear();
      root.add(asset);
      this.models.push(new MovingModel(root, near, far));
    };
    if (id === 'coastal_boat') {
      this.boatForm?.dispose();
      this.boatForm = undefined;
      install(this.boat, model.scene, 34, 127);
      this.mooringCleats.install(this.boat, model.scene);
      this.fallback = undefined;
      const clip = model.animations.find(c => c.name === 'Transform' && Math.abs(c.duration - 2.6) < .001 && c.tracks.length > 0);
      if (clip) {
        this.boatForm = new BoatFormPose(model.scene, clip);
        this.boatForm.setProgress(this.boatProgress, this.calm); // 늦게 받은 모형도 현재 자세로 바로 나타난다.
      }
    }
    if (id === 'traveler') {
      install(this.person, model.scene, 19, 52);
      this.walker?.dispose();
      this.walker = new WalkerAnimation(model);
    }
    for (const marker of this.markers.values()) {
      if ('observation_' + marker.kind === id) install(marker.g, model.scene.clone(), 25, 108);
    }
  }

  /** 모형을 못 받은 경우에도 대체 배의 조타실과 돛대를 함께 낮춘다. */
  private setBoatProgress(p: number): void {
    this.boatProgress = p;
    if (this.boatForm) {
      this.boatForm.setProgress(p, this.calm);
    } else if (this.fallback) {
      const pose = this.calm ? Number(p > .5) : p;
      if (pose === this.fallbackPose) return;
      this.fallbackPose = pose;
      const { cab, mast, flag } = this.fallback;
      const lower = .5 * pose;
      cab.scale.y = 1 - lower / 1.1;
      cab.position.y = 1.2 - lower / 2;
      mast.scale.y = 1 - .5 * pose;
      mast.position.y = 1.4 - lower + 1.2 * mast.scale.y;
      flag.position.y = 1.4 - lower + 2.1 * mast.scale.y;
      flag.scale.y = mast.scale.y;
    }
  }

  animate(cam: THREE.Vector3, dt: number, time: number, depth: number): void {
    for (const m of this.models) m.update(cam, time, this.calm);
    this.walker?.update(dt, this.person.position, this.person.visible, depth, this.calm,this.seatPose);
  }

  /** 아직 모델이 없으면 빈 이름을 돌려준다. */
  get hasSeatedRig():boolean{return !!this.walker?.supportsSeating;}
  get personClip(): string { return this.walker?.clip ?? ''; }

  poseForPhoto(): void {
    if (this.person.visible) this.walker?.raiseCamera();
  }

  private own<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  /** 부표를 물 높이에 맞춰 흔들리게 한다 */
  floatMarkers(level: number, simT: number, waveAt?: (x:number,z:number) => WaveSample): void {
    let i = 0;
    for (const v of this.markers.values()) {
      if (v.kind === 'buoy') {
        const wave=waveAt?.(v.x,v.z);
        v.g.position.y = level + (wave ? wave.h : this.calm ? 0 : Math.sin(simT * 1.1 + i) * 0.05);
        v.g.rotation.x = !this.calm && wave ? -.8*Math.atan(wave.sz) : 0;
        v.g.rotation.z = this.calm ? 0 : wave ? .8*Math.atan(wave.sx) : Math.sin(simT * 0.8 + i) * 0.03;
      }
      i++;
    }
  }

  /** 배를 놓는다. 높이는 물 위(또는 바닥에 얹힌 높이) + 출렁임. 돌려준 값이 배의 높이. */
  placeBoat(x: number, z: number, heading: number, level: number, groundY: number, simT: number, visual?: BoatVisualState, wave?: WavePose): number {
    const bob = wave ? wave.h : this.calm ? 0 : Math.sin(simT * 1.3) * 0.06;
    const mix = THREE.MathUtils.clamp(visual?.mix ?? 0, 0, 1);
    const y = Math.max(level, groundY + DRAFT * 0.6) + bob + .35 * mix;
    this.boat.position.set(x, y, z);
    // 모델의 뱃머리는 −z. 진행 방향 (sin h, cos h)로 향하게 h + π만큼 돌린다
    this.boat.rotation.set(this.calm || wave ? 0 : Math.sin(simT * 0.9) * 0.02, heading + Math.PI, this.calm || wave ? 0 : Math.sin(simT * 1.1) * 0.025);
    if (!this.calm && wave) {
      this.formEuler.set(wave.pitch, 0, wave.roll, 'YXZ');
      this.boat.quaternion.multiply(this.formRotation.setFromEuler(this.formEuler));
    }
    if (!this.calm && mix > 0 && visual) {
      const speed = THREE.MathUtils.clamp(visual.v / 16.8, 0, 1);
      // 선수는 로컬 -Z, 우현은 +X: 속력이 붙으면 들리고 조타 방향으로 기운다.
      const pitch = THREE.MathUtils.degToRad(2.6) * mix * speed;
      const roll = -THREE.MathUtils.degToRad(6) * mix * speed * THREE.MathUtils.clamp(visual.steer, -1, 1);
      this.formEuler.set(pitch, 0, roll, 'YXZ');
      this.boat.quaternion.multiply(this.formRotation.setFromEuler(this.formEuler));
    }
    this.setBoatProgress(THREE.MathUtils.clamp(visual?.p ?? 0, 0, 1));
    return y;
  }

  /** 사람을 놓는다. 걷는 방향 angle(라디안). 돌려준 값이 사람의 발 높이. */
  placePerson(x: number, z: number, angle: number, level: number, groundY: number,seat?:SeatedPose|null): number {
    this.seatPose=this.hasSeatedRig?seat??null:null;
    if(this.seatPose){
      const p=this.seatPose;this.person.position.set(p.pelvis.x,p.pelvis.y,p.pelvis.z);
      this.person.rotation.set(p.tilt,p.yaw,0,'YXZ');return p.cameraY;
    }
    this.person.rotation.x=0;this.person.rotation.z=0;
    const y = Math.max(groundY, level - 0.3);
    this.person.position.set(x, y, z);
    if (!Number.isNaN(angle)) this.person.rotation.y = angle;
    return y;
  }

  /** 걷는 중일 때만 사람을 보인다. 사진기가 열려 있는 동안에는 늘 감춘다. */
  setPersonVisible(v: boolean): void {
    this.wantPerson = v;
    this.person.visible = v && !this.photoMode;
  }

  /** 관측 사진기가 열려 있는 동안은 풍경만 보이게 배와 사람을 감춘다(짝 사진이 늘 같은 그림이 되도록) */
  setPhotoMode(on: boolean): void {
    this.photoMode = on;
    this.boat.visible = !on;
    this.person.visible = this.wantPerson && !on;
  }

  /** 그려지는 물건 수(그리기 횟수 점검용) */
  get meshCount(): number {
    let n = 0;
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) n++;
    });
    return n;
  }

  dispose(): void {
    this.mooringCleats.dispose();
    this.boatForm?.dispose();
    this.walker?.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
