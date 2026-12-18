/**
 * 항구 시설을 그리기 위한 배치 계산(항구 상세 설계서 6-2). 화면을 모르는 순수 계산이다(three.js를 쓰지 않는다).
 * 입력은 게임 좌표로 바꾼 장소(gp)와 지형 높이 함수이고, 출력은 몸통·기둥·윗길 판·난간벽·테트라포드 더미·등대·대합실의
 * 자리와 크기다. 같은 입력이면 항상 같은 결과가 나온다(난수는 방파제 id에서 만든 씨앗만 쓴다).
 *
 * 약속
 * - 모든 좌표와 길이는 게임 m다. 방향(yaw)은 라디안이고 앞쪽이 (sin yaw, cos yaw)다(선착장 널판, 배와 같다).
 * - 모양과 높이는 harbor.ts의 `BreakwaterShape`·`ShelterShape`가 정한 것을 그대로 따른다. 이 파일은 놀이 계산을 바꾸지 않는다.
 * - 코드로 만든 단순 도형(F-2-3)과, 나중에 올 모델(F-3)이 같은 배치를 쓴다.
 */
import { HARBOR, BreakwaterShape, ShelterShape, shelterFootprintRange, type GroundFn } from './harbor';
import { bearingDir, type Breakwater, type Places } from './places';

/** 윗길과 몸통이 함께 쓰는 상자: 가운데 자리, 아래·위 높이, 앞쪽 길이, 가로 너비, 방향 */
export interface BoxSpec {
  cx: number;
  cz: number;
  y0: number;
  y1: number;
  /** 앞쪽(yaw 방향)으로 잰 길이 */
  len: number;
  /** 가로(앞쪽에 수직) 너비 */
  wid: number;
  yaw: number;
  /** 어느 방파제의 것인가 */
  of: string;
  role: 'body' | 'parapet';
}

/** 둥근 기둥(꼭짓점마다, 등대 받침) */
export interface DrumSpec {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  of: string;
  /** 등대 받침이면 참(위에 윗길 판을 놓지 않는다) */
  tower: boolean;
}

/** 윗길 판 한 장 */
export interface CapSpec {
  cx: number;
  cz: number;
  /** 윗면 높이(두께는 CAP_T) */
  y: number;
  len: number;
  wid: number;
  yaw: number;
  of: string;
}

/**
 * 테트라포드 더미 한 단. 안쪽 가운데선(inner)에서 바깥쪽(n 방향)으로 wid만큼 가는 쐐기다.
 * yIn은 안쪽 가장자리의 위 높이, yOut은 바깥쪽 끝의 위 높이(안쪽이 높다), yBot은 바닥(지형 아래)이다.
 */
export interface ArmorSpec {
  /** 쐐기 윗면의 가운데 */
  cx: number;
  cz: number;
  /** 바깥쪽 단위 방향 */
  nx: number;
  nz: number;
  /** 방파제를 따라 잰 길이와 바깥쪽 너비 */
  len: number;
  wid: number;
  yIn: number;
  yOut: number;
  yBot: number;
  /** 단 번호(0이 가장자리, 바깥으로 갈수록 커진다) */
  k: number;
  /** 모델이 올 때 방향을 0도 또는 180도로 흔들기 위한 값(단순 도형은 쓰지 않는다) */
  flip: 0 | 1;
  fan: boolean;
  of: string;
}

export interface LightSpec {
  x: number;
  z: number;
  /** 등대 바닥 높이(윗길 높이) */
  y: number;
  /** 문이 뿌리 쪽을 보게 돌린 방향 */
  yaw: number;
  /** 불빛의 가운데 높이(바닥에서 LAMP_Y 위) */
  lampY: number;
  color: 'green';
  sec: number;
  of: string;
}

export interface ShelterSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  dirDeg: number;
  /** 열린 앞면이 보는 방향(앞쪽이 (sin yaw, cos yaw)) */
  yaw: number;
  floorY: number;
  /** 받침의 아래 높이. 받침을 두지 않으면 null */
  baseY0: number | null;
  p: boolean;
}

export interface ClearCircle {
  x: number;
  z: number;
  r: number;
}

export interface HarborPlan {
  /** 몸통과 난간벽 */
  boxes: BoxSpec[];
  drums: DrumSpec[];
  caps: CapSpec[];
  armor: ArmorSpec[];
  lights: LightSpec[];
  shelters: ShelterSpec[];
  /** 바위·자갈·나무를 빼는 원(F-4에서 쓴다) */
  clear: ClearCircle[];
}

/** 대합실 받침의 크기(발자국보다 사방으로 0.2 m씩 넓다) */
export const SHELTER_BASE = { W: 6.4, D: 3.9 } as const;
/** 난간벽이 가운데선에서 떨어진 거리(안쪽 면, 바깥 면) */
export const PARAPET_FROM = 1.5;
/** 테트라포드 쐐기의 바깥쪽 너비(단 하나), 그리고 단과 단 사이 간격 */
export const ARMOR_WID = 2.4;
export const ARMOR_STEP = 2.0;
/** 쐐기 윗면이 계산 면보다 높은 만큼 */
export const ARMOR_RAISE = 0.3;
/** 이보다 낮아지는 단은 놓지 않는다(가장 낮은 물에도 보이지 않는 깊이) */
export const ARMOR_MIN_TOP = -4.5;
/** 단의 높이를 흔드는 폭(±) */
export const ARMOR_JITTER = 0.15;
/** 머리 너머 부채꼴의 간격(도) */
export const FAN_STEP_DEG = 30;
/** 빼는 원의 반지름과 간격 */
export const CLEAR_BW = { r: 6, every: 3 } as const;
export const CLEAR_SHELTER_R = 7;
/** 대합실에 받침을 두는 가장 작은 높이 차 */
export const SHELTER_BASE_MIN_RANGE = 0.15;
/** 윗길 판의 길이 */
const CAP_LEN = 3.0;

/** 항구 모델 네 종류(`public/models`의 파일 이름과 같다. 항구 상세 설계서 7-2) */
export const HARBOR_MODEL_IDS = ['breakwater_cap', 'breakwater_armor', 'harbor_light', 'waiting_shelter'] as const;
export type HarborModelId = (typeof HARBOR_MODEL_IDS)[number];

/**
 * 그 바다에서 쓰이는 항구 모델(7-4의 '받는 규칙').
 * - `breakwater_cap`: 윗길 판이 하나라도 놓일 때(방파제가 있을 때), `breakwater_armor`: 테트라포드 더미가 놓일 때
 * - `harbor_light`: 등대가 있을 때, `waiting_shelter`: 대합실이 있을 때
 * 놓을 자리가 있는 모델만 받는 것과 같다(그 자리는 `harborPlacements`).
 * 방파제도 대합실도 없는 바다(연습 바다, 방파제를 아직 놓지 않은 권역)는 아무것도 받지 않는다.
 */
export function harborModelsNeeded(plan: HarborPlan | null | undefined): Set<HarborModelId> {
  const need = new Set<HarborModelId>();
  if (!plan) return need;
  if (plan.caps.length) need.add('breakwater_cap');
  if (plan.armor.length) need.add('breakwater_armor');
  if (plan.lights.length) need.add('harbor_light');
  if (plan.shelters.length) need.add('waiting_shelter');
  return need;
}

/** 받지 않을 항구 모델(`loadModels`의 skip) */
export function harborModelsSkipped(plan: HarborPlan | null | undefined): HarborModelId[] {
  const need = harborModelsNeeded(plan);
  return HARBOR_MODEL_IDS.filter((id) => !need.has(id));
}

export const emptyPlan = (): HarborPlan => ({ boxes: [], drums: [], caps: [], armor: [], lights: [], shelters: [], clear: [] });
export const isEmptyPlan = (p: HarborPlan): boolean => !p.boxes.length && !p.drums.length && !p.armor.length && !p.lights.length && !p.shelters.length;

/** 문자열에서 32비트 씨앗을 만든다(FNV-1a) */
export function seedOf(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 작은 난수 줄기(mulberry32): 0 이상 1 미만 */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 앞쪽 단위 방향 (dx, dz) → yaw */
export const yawOf = (dx: number, dz: number): number => Math.atan2(dx, dz);

interface Leg {
  ax: number;
  az: number;
  /** 단위 방향 */
  dx: number;
  dz: number;
  len: number;
  /** 뿌리에서 이 구간 시작까지의 거리 */
  s0: number;
}

function legsOf(bw: Breakwater): Leg[] {
  const out: Leg[] = [];
  let s = 0;
  for (let i = 0; i + 1 < bw.pts.length; i++) {
    const [ax, az] = bw.pts[i];
    const [bx, bz] = bw.pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    out.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s0: s });
    s += len;
  }
  return out;
}

/**
 * 길이 L을 3 m 조각으로 나눈다. 남는 길이는 마지막 두 장에 나눈다(선착장 상판과 같은 방식).
 * L < 3이면 한 장이다. 돌려주는 값은 조각 길이들(앞에서부터)이고, 합이 L이다.
 */
export function splitCaps(L: number): number[] {
  if (L <= 1e-9) return [];
  const n = Math.floor(L / CAP_LEN + 1e-9);
  const r = L - n * CAP_LEN;
  if (r < 1e-6) return Array.from({ length: n }, () => CAP_LEN);
  if (n === 0) return [L];
  const share = (CAP_LEN + r) / 2;
  return [...Array.from({ length: n - 1 }, () => CAP_LEN), share, share];
}

/** 구간 위의 한 줄(가운데선에서 off만큼 옆)을 따라 땅 높이의 가장 낮은 값을 잰다 */
function lowestAlong(terrain: GroundFn, leg: Leg, from: number, to: number, halfWid: number): number {
  let lo = Infinity;
  const n = Math.max(1, Math.ceil((to - from) / 1.0));
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    const px = leg.ax + leg.dx * s;
    const pz = leg.az + leg.dz * s;
    for (const off of [-halfWid, 0, halfWid]) {
      const g = terrain(px - leg.dz * off, pz + leg.dx * off);
      if (g < lo) lo = g;
    }
  }
  return lo;
}

function lowestAround(terrain: GroundFn, x: number, z: number, r: number): number {
  let lo = terrain(x, z);
  for (let a = 0; a < 8; a++) {
    const g = terrain(x + Math.cos((a * Math.PI) / 4) * r, z + Math.sin((a * Math.PI) / 4) * r);
    if (g < lo) lo = g;
  }
  return lo;
}

/** 방파제 하나의 배치를 plan에 더한다 */
function addBreakwater(plan: HarborPlan, bw: Breakwater, terrain: GroundFn): void {
  const shape = new BreakwaterShape(bw, terrain(bw.pts[0][0], bw.pts[0][1]));
  const legs = legsOf(bw);
  const total = shape.length;
  const lighthouse = !!bw.light;
  const hw = HARBOR.CREST_W / 2;
  const sinkTo = HARBOR.BODY_SINK;
  const step = shape.rootGround < HARBOR.STEP_BELOW;
  const rng = makeRng(seedOf(bw.id));

  // 몸통과 윗길 판: 구간마다, 뿌리 한 단이 있으면 s = 3.0에서 둘로 나눈다
  const towerCut = lighthouse ? HARBOR.HEAD_R : 0;
  legs.forEach((leg, i) => {
    const spans: [number, number][] = [];
    const cut = HARBOR.STEP_LEN - leg.s0;
    if (step && cut > 1e-9 && cut < leg.len - 1e-9) spans.push([0, cut], [cut, leg.len]);
    else spans.push([0, leg.len]);
    for (const [a, b] of spans) {
      const mid = leg.s0 + (a + b) / 2;
      const top = shape.crestY(mid);
      const lo = lowestAlong(terrain, leg, a, b, hw);
      const y0 = Math.min(lo - sinkTo, top - HARBOR.CAP_T - 0.5);
      const c = (a + b) / 2;
      plan.boxes.push({
        cx: leg.ax + leg.dx * c,
        cz: leg.az + leg.dz * c,
        y0,
        y1: top - HARBOR.CAP_T,
        len: b - a,
        wid: HARBOR.CREST_W,
        yaw: yawOf(leg.dx, leg.dz),
        of: bw.id,
        role: 'body',
      });
      // 윗길 판: 등대 받침 위에는 놓지 않는다
      const lastLeg = i === legs.length - 1;
      const capEnd = lastLeg && b >= leg.len - 1e-9 ? Math.max(a, b - towerCut) : b;
      let at = a;
      for (const l of splitCaps(capEnd - a)) {
        const cc = at + l / 2;
        plan.caps.push({
          cx: leg.ax + leg.dx * cc,
          cz: leg.az + leg.dz * cc,
          y: shape.crestY(leg.s0 + cc),
          len: l,
          wid: HARBOR.CREST_W,
          yaw: yawOf(leg.dx, leg.dz),
          of: bw.id,
        });
        at += l;
      }
    }
  });

  // 둥근 기둥: 모든 꼭짓점. 등대가 있으면 머리는 반지름 3.0
  bw.pts.forEach((p, i) => {
    const head = i === bw.pts.length - 1;
    const tower = head && lighthouse;
    const s = i === 0 ? 0 : legs[i - 1].s0 + legs[i - 1].len;
    const r = tower ? HARBOR.HEAD_R : hw;
    const top = shape.crestY(s);
    plan.drums.push({
      x: p[0],
      z: p[1],
      r,
      y0: Math.min(lowestAround(terrain, p[0], p[1], r) - sinkTo, top - 0.5),
      // 윗길 판과 같은 높이에서 겹쳐 깜빡이지 않게 2 cm 낮춘다(등대 받침은 판이 없어서 그대로)
      y1: tower ? top : top - 0.02,
      of: bw.id,
      tower,
    });
  });

  // 난간벽: 테트라포드가 있는 쪽의 윗길 바깥. 뿌리 한 단 구간과 등대 받침 둘레에는 놓지 않는다
  if (bw.armor !== 'none') {
    const sides = bw.armor === 'both' ? [1, -1] : bw.armor === 'left' ? [1] : [-1];
    legs.forEach((leg, i) => {
      const from = Math.max(0, (step ? HARBOR.STEP_LEN : 0) - leg.s0);
      const to = leg.len - (i === legs.length - 1 ? towerCut : 0);
      if (to - from < 0.5) return;
      const c = (from + to) / 2;
      const lo = lowestAlong(terrain, leg, from, to, hw);
      for (const side of sides) {
        // 왼쪽 법선은 (dz, −dx)
        const nx = leg.dz * side;
        const nz = -leg.dx * side;
        const off = PARAPET_FROM + HARBOR.PARAPET_W / 2;
        plan.boxes.push({
          cx: leg.ax + leg.dx * c + nx * off,
          cz: leg.az + leg.dz * c + nz * off,
          y0: Math.min(lo - sinkTo, HARBOR.CREST_Y - 0.5),
          y1: HARBOR.CREST_Y + HARBOR.PARAPET_H,
          len: to - from,
          wid: HARBOR.PARAPET_W,
          yaw: yawOf(leg.dx, leg.dz),
          of: bw.id,
          role: 'parapet',
        });
      }
    });
  }

  // 테트라포드 더미: 가장자리에서 바깥으로 단을 쌓는다
  if (bw.armor !== 'none') {
    const sides = bw.armor === 'both' ? [1, -1] : bw.armor === 'left' ? [1] : [-1];
    /** 돌출 검사의 여유: 모서리를 이만큼 안쪽으로 당긴 점이 계산 자리 안이면, 모서리는 계산 자리에서 0.5 m 안에 있다 */
    const INSET = 0.3;
    const inPlace = (x: number, z: number): boolean => shape.onCrest(x, z) || shape.armorY(x, z, terrain(x, z)) > -Infinity;
    const place = (cx: number, cz: number, nx: number, nz: number, len0: number, k: number, fan: boolean): void => {
      // 가운데에서 더미 면이 지형보다 0.3 m 이상 높을 때만 놓는다
      const g = terrain(cx, cz);
      const a = shape.armorY(cx, cz, g);
      if (!(a >= g + ARMOR_RAISE)) return;
      const tx = -nz;
      const tz = nx;
      const px = cx - nx * (ARMOR_WID / 2);
      const pz = cz - nz * (ARMOR_WID / 2);
      // 네 모서리가 모두 계산 자리 안(0.3 m 안쪽으로 당긴 점)에 들도록 너비와 길이를 줄인다
      let wid = 0;
      let len = 0;
      search: for (const w of [ARMOR_WID, 1.8, 1.2, 0.6]) {
        for (const l of [len0, 2.0, 1.2]) {
          if (l > len0 + 1e-9) continue;
          let ok = true;
          for (const u of [0, 1]) {
            for (const v of [-1, 1]) {
              const ox = px + nx * (u ? w - INSET : INSET) + tx * v * (l / 2 - INSET);
              const oz = pz + nz * (u ? w - INSET : INSET) + tz * v * (l / 2 - INSET);
              if (!inPlace(ox, oz)) ok = false;
            }
          }
          if (ok) {
            wid = w;
            len = l;
            break search;
          }
        }
      }
      if (!wid) return;
      const topAt = (x: number, z: number): number => HARBOR.ARMOR_TOP - HARBOR.ARMOR_SLOPE * Math.max(0, shape.edgeDistance(x, z)) + ARMOR_RAISE;
      const jitter = (rng() * 2 - 1) * ARMOR_JITTER;
      const flip = rng() < 0.5 ? 0 : 1;
      const yIn = topAt(px, pz) + jitter;
      if (yIn < ARMOR_MIN_TOP) return;
      const ex = px + nx * wid;
      const ez = pz + nz * wid;
      const yOut = topAt(ex, ez) + jitter;
      const mx = px + nx * (wid / 2);
      const mz = pz + nz * (wid / 2);
      let lo = terrain(mx, mz);
      for (const [fx, fz] of [[px, pz], [ex, ez]] as const) {
        for (const o of [-len / 2, len / 2]) lo = Math.min(lo, terrain(fx + tx * o, fz + tz * o));
      }
      plan.armor.push({
        cx: mx,
        cz: mz,
        nx,
        nz,
        len,
        wid,
        yIn,
        yOut,
        yBot: Math.min(lo - 0.3, Math.min(yIn, yOut) - 0.5),
        k,
        flip,
        fan,
        of: bw.id,
      });
    };

    const kMax = Math.ceil((HARBOR.ARMOR_TOP + ARMOR_RAISE - ARMOR_MIN_TOP) / 3);
    legs.forEach((leg) => {
      const n = Math.max(1, Math.ceil(leg.len / CAP_LEN - 1e-9));
      const piece = leg.len / n;
      for (let j = 0; j < n; j++) {
        const c = (j + 0.5) * piece;
        for (const side of sides) {
          const nx = leg.dz * side;
          const nz = -leg.dx * side;
          for (let k = 0; k <= kMax; k++) {
            const off = hw + ARMOR_STEP * k + ARMOR_WID / 2;
            place(leg.ax + leg.dx * c + nx * off, leg.az + leg.dz * c + nz * off, nx, nz, piece, k, false);
          }
        }
      }
    });

    // 머리 너머: 머리(또는 등대 받침)를 가운데로 30도마다 같은 단을 둥글게 놓는다
    const last = legs[legs.length - 1];
    const baseR = lighthouse ? HARBOR.HEAD_R : hw;
    const fwd = Math.atan2(last.dz, last.dx);
    for (let a = -90; a <= 90; a += FAN_STEP_DEG) {
      // 옆으로 90도인 자리(머리의 가로선 위)는 그쪽에 테트라포드가 있을 때만 놓는다(없는 쪽은 앞쪽만 더미가 있다).
      // 앞쪽 방향에서 +90도는 오른쪽, −90도는 왼쪽이다.
      if (a === 90 && !sides.includes(-1)) continue;
      if (a === -90 && !sides.includes(1)) continue;
      const ang = fwd + (a * Math.PI) / 180;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      for (let k = 0; k <= kMax; k++) {
        const off = baseR + ARMOR_STEP * k + ARMOR_WID / 2;
        place(shape.head[0] + nx * off, shape.head[1] + nz * off, nx, nz, CAP_LEN, k, true);
      }
    }
  }

  // 등대: 머리의 가운데. 문이 뿌리 쪽을 본다
  if (bw.light) {
    const last = legs[legs.length - 1];
    plan.lights.push({
      x: shape.head[0],
      z: shape.head[1],
      y: shape.crestY(total),
      yaw: yawOf(-last.dx, -last.dz),
      lampY: shape.crestY(total) + HARBOR.LAMP_Y,
      color: bw.light.color,
      sec: bw.light.sec,
      of: bw.id,
    });
  }

  // 빼는 원: 가운데선을 따라 3 m마다
  for (let s = 0; s <= total + 1e-9; s += CLEAR_BW.every) {
    const leg = legs.find((l) => s <= l.s0 + l.len + 1e-9) ?? legs[legs.length - 1];
    const t = Math.min(leg.len, s - leg.s0);
    plan.clear.push({ x: leg.ax + leg.dx * t, z: leg.az + leg.dz * t, r: CLEAR_BW.r });
  }
  const end = shape.head;
  const lastClear = plan.clear[plan.clear.length - 1];
  if (!lastClear || Math.hypot(lastClear.x - end[0], lastClear.z - end[1]) > 0.5) plan.clear.push({ x: end[0], z: end[1], r: CLEAR_BW.r });
}

/**
 * 장소(게임 좌표)의 방파제와 대합실을 그릴 배치로 바꾼다. 방파제도 대합실도 없으면 빈 배치다.
 * terrain은 순수한 지형 높이(올려놓은 높이를 더하기 전)다.
 */
export function planHarbor(gp: Places | null | undefined, terrain: GroundFn): HarborPlan {
  const plan = emptyPlan();
  for (const bw of gp?.breakwaters ?? []) addBreakwater(plan, bw, terrain);
  for (const sh of gp?.shelters ?? []) {
    const shape = new ShelterShape(sh);
    let hi = -Infinity;
    for (const [x, z] of shape.cornersAndCenter()) hi = Math.max(hi, terrain(x, z));
    const range = shelterFootprintRange(terrain, sh);
    const [fx, fz] = bearingDir(sh.dirDeg);
    plan.shelters.push({
      id: sh.id,
      name: sh.name,
      x: sh.x,
      z: sh.z,
      dirDeg: sh.dirDeg,
      yaw: yawOf(fx, fz),
      floorY: hi + 0.05,
      baseY0: range.range >= SHELTER_BASE_MIN_RANGE ? range.lo - 0.3 : null,
      p: !!sh.p,
    });
    plan.clear.push({ x: sh.x, z: sh.z, r: CLEAR_SHELTER_R });
  }
  return plan;
}
