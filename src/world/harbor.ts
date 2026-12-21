/**
 * 항구 시설(방파제·간이 대합실)의 계산. 화면을 모르는 순수 계산이다(three.js를 쓰지 않는다).
 * 설계: docs/09_항구시설_상세설계서_v0.1.md 4~5장, 3-3(지형 검사), 9-2(대합실 자리 찾기).
 *
 * 약속
 * - 이 파일의 좌표와 길이는 모두 '게임 m'다(장소 파일을 toGamePlaces로 바꾼 뒤의 값). 가로 축척 1/4을 다시 곱하지 않는다.
 * - 방위각은 0 = 북(−z), 90 = 동(+x). 방파제의 '왼쪽'은 뿌리에서 머리를 볼 때의 왼쪽이다.
 * - 놀이 코드(session.ts, main.ts)는 이 파일을 아직 부르지 않는다(F-2-2에서 붙인다). boat.ts와 walk.ts는 고치지 않는다.
 */
import { bearingDir, bearingTo, distToPolyline, distToSegment, pierEnds, type Breakwater, type Pier, type Places, type Shelter } from './places';

/** 상수(4장 표). 모두 게임 m다. */
export const HARBOR = {
  /** 윗면 높이. 가장 높은 물(+4.03)보다 1.57 m, 선착장 상판(4.9)보다 0.7 m 높다 */
  CREST_Y: 5.6,
  /** 윗길과 몸통의 너비 */
  CREST_W: 3.0,
  /** 윗길 판의 두께 */
  CAP_T: 0.35,
  /** 난간벽의 두께와 높이 */
  PARAPET_W: 0.4,
  PARAPET_H: 0.9,
  /** 테트라포드 더미가 윗길 가장자리에 닿는 높이 */
  ARMOR_TOP: 5.0,
  /** 더미의 비탈: 가장자리에서 1 m 멀어질 때마다 낮아지는 높이 */
  ARMOR_SLOPE: 1.5,
  /** 등대 받침(둥근 머리)의 반지름 */
  HEAD_R: 3.0,
  /** 등대 몸통에 사람이 다가갈 수 있는 한계(몸통 반지름 1.25 + 사람 0.25) */
  TOWER_R: 1.5,
  /** 뿌리 한 단의 길이 */
  STEP_LEN: 3.0,
  /** 윗길과 바깥 땅의 높이 차가 이보다 크면 드나들지 못한다 */
  STEP_MAX: 1.0,
  /** 발자국 가장자리에서 이 거리 안은 내리지 않는 자리 */
  KEEP_OUT: 2.0,
  /** 뿌리와 대합실의 땅은 가장 높은 물보다 이만큼 높아야 한다(걷기 한계 0.32 m보다 조금 작게) */
  ROOT_MARGIN: 0.27,
  /** 몸통을 바닥 아래로 묻는 깊이(썰물에 떠 보이지 않게) */
  BODY_SINK: 0.6,
  /** 빠른 거르기 상자의 여유 */
  BOX_PAD: 16,
  /** 배가 얹히지 않는 가장 얕은 물(흘수 0.7 × 0.9, boat.ts의 값과 같다. 시험이 대조한다) */
  FLOAT_MIN: 0.63,
  /** 대합실의 가로, 세로, 높이 */
  SHELTER_W: 6.0,
  SHELTER_D: 3.5,
  SHELTER_H: 3.0,
  /** 대합실 둘레의 걷기 막힘 여유 */
  SHELTER_PAD: 0.3,
  /** 대합실 받침의 가장 큰 높이 */
  SHELTER_BASE_MAX: 3.5,
  /** 이 거리 안으로 걸어오면 안내를 한 번 띄운다 */
  SHELTER_NOTICE_R: 12,
  /** 등대 높이(윗면에서)와 불빛의 가운데 높이(윗면에서) */
  LIGHT_H: 10.8,
  LAMP_Y: 9.2,
  /** 뿌리의 땅이 이보다 낮으면 뿌리 한 단을 둔다(5-2). 4장 표에는 없는, 5-2의 숫자 */
  STEP_BELOW: 5.3,
} as const;

/** 지형 검사(3-3)의 숫자. 게임 m. */
export const HARBOR_CHECK = {
  /** 출발점은 가운데선에서 이만큼 떨어져야 한다 */
  START_DIST: 20,
  /** 관측 지점은 가운데선에서 이만큼 떨어져야 한다 */
  VIEW_DIST: 10,
  /** 뿌리에서 뭍 쪽으로 이만큼 떨어진 반원 위에서 오르내릴 땅을 찾는다 */
  ROOT_HALF_R: 1.8,
  /** 그 땅에서 윗길로 오를 수 있는 가장 큰 높이 차 */
  ROOT_CLIMB: 0.8,
  /** 머리의 땅 높이는 이 이하여야 한다(머리가 뭍에 있지 않다) */
  HEAD_GROUND_MAX: 3.0,
  /** 땅 높이가 윗면 이상인 길이가 전체의 이 비율 이상이면 묻힌 것 */
  BURIED_RATIO: 0.5,
  /** 대합실 발자국 안의 높이 차: 오류 기준과 경고 기준 */
  SHELTER_RANGE_MAX: HARBOR.SHELTER_BASE_MAX,
  SHELTER_RANGE_FLAT: 1.2,
  /** 걸어서 찾는 섬 안쪽의 땅 높이, 격자 간격, 훑는 반지름 */
  INTERIOR_MIN: 8,
  ROUTE_STEP: 2,
  ROUTE_RADIUS: 150,
  /** 사람이 걸어 들어갈 수 있는 가장 깊은 물(walk.ts의 WALK.maxDepth와 같다. 시험이 대조한다) */
  WADE_MAX: 0.32,
  /** 윗면은 가장 높은 물보다 이만큼은 높아야 한다 */
  CREST_ABOVE_HIGH: 1.0,
  /** 항구 안 바닥을 보는 둘레 */
  BASIN_RADIUS: 40,
  /** 대합실이 서는 높이 범위(자리 찾기) */
  SPOT_GROUND_MIN: 4.5,
  SPOT_GROUND_MAX: 9,
} as const;

const EPS = 1e-9;
const HALF_W = HARBOR.CREST_W / 2;

export type GateResult = 'ok' | 'edge' | 'armor' | 'wall';
export type GroundFn = (x: number, z: number) => number;

/* ───────────────────────────── 방파제 하나의 모양 ───────────────────────────── */

export interface Located {
  /** 가운데선까지의 거리(끝 너머는 끝점까지) */
  dist: number;
  /** 뿌리에서 가운데선을 따라 잰 거리 */
  s: number;
  /** 뿌리에서 머리를 볼 때 어느 쪽인가 */
  side: 'left' | 'right';
  /** 뿌리 뒤(첫 구간의 시작 너머)인가 */
  before: boolean;
  /** 머리 너머(마지막 구간의 끝 너머)인가 */
  after: boolean;
}

/**
 * 방파제 하나의 발자국 계산. rootGround는 뿌리 자리의 땅 높이(뿌리 한 단 여부를 정한다).
 * 모든 함수는 이 방파제만 본다. 거르기 상자는 Harbor가 쓴다.
 */
export class BreakwaterShape {
  readonly id: string;
  readonly pts: readonly (readonly [number, number])[];
  readonly armor: Breakwater['armor'];
  readonly lighthouse: boolean;
  readonly rootGround: number;
  /** 가운데선의 전체 길이 */
  readonly length: number;
  readonly head: readonly [number, number];
  /** pts를 감싸는 네모에 BOX_PAD를 더한 것: [minX, minZ, maxX, maxZ] */
  readonly box: readonly [number, number, number, number];
  private readonly segs: { ax: number; az: number; ex: number; ez: number; len: number; s0: number }[] = [];

  constructor(bw: Breakwater, rootGround: number) {
    this.id = bw.id;
    this.pts = bw.pts;
    this.armor = bw.armor;
    this.lighthouse = !!bw.light;
    this.rootGround = rootGround;
    let acc = 0;
    for (let i = 0; i + 1 < bw.pts.length; i++) {
      const [ax, az] = bw.pts[i];
      const [bx, bz] = bw.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      this.segs.push({ ax, az, ex: bx - ax, ez: bz - az, len, s0: acc });
      acc += len;
    }
    this.length = acc;
    this.head = bw.pts[bw.pts.length - 1];
    const xs = bw.pts.map((q) => q[0]);
    const zs = bw.pts.map((q) => q[1]);
    const m = HARBOR.BOX_PAD;
    this.box = [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m];
  }

  /** 점을 가운데선에 가장 가까운 자리로 옮겨 s, 쪽, 거리를 잰다 */
  locate(x: number, z: number): Located {
    const segs = this.segs;
    let bestDist = Infinity;
    let bestIdx = 0;
    let bestU = 0;
    let bestRaw = 0;
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      const raw = ((x - g.ax) * g.ex + (z - g.az) * g.ez) / (g.len * g.len);
      const u = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const d = Math.hypot(x - (g.ax + g.ex * u), z - (g.az + g.ez * u));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
        bestU = u;
        bestRaw = raw;
      }
    }
    const g = segs[bestIdx];
    // 왼쪽 법선(진행 방향이 북이면 서쪽)은 (ez, −ex)
    const left = (x - g.ax) * g.ez - (z - g.az) * g.ex >= 0;
    return {
      dist: bestDist,
      s: g.s0 + bestU * g.len,
      side: left ? 'left' : 'right',
      before: bestIdx === 0 && bestRaw < 0,
      after: bestIdx === segs.length - 1 && bestRaw > 1,
    };
  }

  private headDist(x: number, z: number): number {
    return Math.hypot(x - this.head[0], z - this.head[1]);
  }

  /** 윗길 발자국 안인가: 가운데선에서 1.5 m 안(양 끝은 반원), 등대가 있으면 머리를 가운데로 한 반지름 3.0 m 원도 */
  onCrest(x: number, z: number, loc: Located = this.locate(x, z)): boolean {
    if (loc.dist <= HALF_W + EPS) return true;
    return this.lighthouse && this.headDist(x, z) <= HARBOR.HEAD_R + EPS;
  }

  /** 윗길 발자국의 가장자리에서 바깥으로 잰 거리(안쪽이면 0 이하) */
  edgeDistance(x: number, z: number, loc: Located = this.locate(x, z)): number {
    const e = loc.dist - HALF_W;
    return this.lighthouse ? Math.min(e, this.headDist(x, z) - HARBOR.HEAD_R) : e;
  }

  /** 윗길의 높이: 5.6. 뿌리의 땅이 5.3보다 낮으면 뿌리에서 3 m까지는 (뿌리 땅 + 5.6) ÷ 2 (뿌리 한 단) */
  crestY(s: number): number {
    return s < HARBOR.STEP_LEN && this.rootGround < HARBOR.STEP_BELOW ? (this.rootGround + HARBOR.CREST_Y) / 2 : HARBOR.CREST_Y;
  }

  /** 테트라포드 자리인가(땅보다 높은 더미가 있는 곳) */
  onArmor(x: number, z: number, ground: number, loc: Located = this.locate(x, z)): boolean {
    return this.armorY(x, z, ground, loc) > -Infinity;
  }

  /** 테트라포드 더미의 높이. 없으면 −무한대. 뿌리 뒤에는 없고, 머리 너머에는 빙 둘러 있다 */
  armorY(x: number, z: number, ground: number, loc: Located = this.locate(x, z)): number {
    if (this.armor === 'none' || loc.before) return -Infinity;
    const onSide = loc.after || this.armor === 'both' || (this.armor === 'left' ? loc.side === 'left' : loc.side === 'right');
    if (!onSide) return -Infinity;
    const e = this.edgeDistance(x, z, loc);
    if (e <= 0) return -Infinity;
    const a = HARBOR.ARMOR_TOP - HARBOR.ARMOR_SLOPE * e;
    return a > ground ? a : -Infinity;
  }

  /** 올려놓은 높이: 윗길 발자국 안이면 윗길 높이, 테트라포드 자리면 더미 높이, 아니면 −무한대 */
  raisedY(x: number, z: number, ground: number, loc: Located = this.locate(x, z)): number {
    return this.onCrest(x, z, loc) ? this.crestY(loc.s) : this.armorY(x, z, ground, loc);
  }

  /** 등대 몸통(반지름 1.5 m 원) 안인가 */
  inTower(x: number, z: number): boolean {
    return this.lighthouse && this.headDist(x, z) < HARBOR.TOWER_R;
  }

  inBox(x: number, z: number): boolean {
    const b = this.box;
    return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
  }
}

/* ───────────────────────────── 대합실 하나의 모양 ───────────────────────────── */

/** 대합실 발자국: 가로 6.0 × 세로 3.5의 네모를 dirDeg만큼 돌린 것. 열린 앞면이 dirDeg 쪽을 본다 */
export class ShelterShape {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly dirDeg: number;
  /** 앞쪽 단위 방향 */
  readonly fx: number;
  readonly fz: number;
  readonly box: readonly [number, number, number, number];

  constructor(sh: Shelter) {
    this.id = sh.id;
    this.x = sh.x;
    this.z = sh.z;
    this.dirDeg = sh.dirDeg;
    [this.fx, this.fz] = bearingDir(sh.dirDeg);
    const m = HARBOR.BOX_PAD / 2;
    this.box = [sh.x - m, sh.z - m, sh.x + m, sh.z + m];
  }

  /** 점에서 발자국(네모)까지의 거리. 안쪽이면 0 */
  dist(x: number, z: number): number {
    const dx = x - this.x;
    const dz = z - this.z;
    const u = dx * this.fx + dz * this.fz;
    const v = -dx * this.fz + dz * this.fx;
    return Math.hypot(Math.max(Math.abs(u) - HARBOR.SHELTER_D / 2, 0), Math.max(Math.abs(v) - HARBOR.SHELTER_W / 2, 0));
  }

  /** 발자국 안인가 */
  contains(x: number, z: number): boolean {
    return this.dist(x, z) <= EPS;
  }

  /** 걷기 막힘(발자국 + 0.3 m) 안인가 */
  blocks(x: number, z: number): boolean {
    return this.dist(x, z) <= HARBOR.SHELTER_PAD + EPS;
  }

  /** 발자국의 네 귀와 가운데 */
  cornersAndCenter(): [number, number][] {
    const du = HARBOR.SHELTER_D / 2;
    const dv = HARBOR.SHELTER_W / 2;
    return [
      [-du, -dv],
      [-du, dv],
      [du, -dv],
      [du, dv],
      [0, 0],
    ].map(([u, v]) => this.at(u, v));
  }

  /** 발자국을 0.5 m 간격으로 훑은 점들 */
  dense(): [number, number][] {
    const out: [number, number][] = [];
    for (let u = -HARBOR.SHELTER_D / 2; u <= HARBOR.SHELTER_D / 2 + EPS; u += 0.5)
      for (let v = -HARBOR.SHELTER_W / 2; v <= HARBOR.SHELTER_W / 2 + EPS; v += 0.5) out.push(this.at(u, v));
    return out;
  }

  /** 발자국 안쪽 좌표(u: 앞쪽으로, v: 가로로)를 지도 위 자리로 바꾼다. 가로 방향의 단위 벡터는 (−fz, fx) */
  private at(u: number, v: number): [number, number] {
    return [this.x + u * this.fx - v * this.fz, this.z + u * this.fz + v * this.fx];
  }
}

/** 발자국 안의 땅 높이 범위 */
export function shelterFootprintRange(ground: GroundFn, sh: Shelter): { lo: number; hi: number; range: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of new ShelterShape(sh).dense()) {
    const h = ground(x, z);
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  return { lo, hi, range: hi - lo };
}

/* ───────────────────────────── 항구 ───────────────────────────── */

export interface Harbor {
  /** 방파제도 대합실도 없으면 참. 참이면 모든 함수가 지형 값을 그대로 돌려준다 */
  readonly empty: boolean;
  /** 덧씌운 높이: 지형과 올려놓은 높이 가운데 큰 값 */
  heightAt(x: number, z: number): number;
  /** 올려놓은 높이(윗길, 테트라포드). 올려놓지 않은 자리는 −무한대 */
  raisedAt(x: number, z: number): number;
  /** 한 걸음(P0 → P1)을 걸어도 되는가. 'ok'가 아니면 막힌 까닭 */
  walkGate(x0: number, z0: number, x1: number, z1: number): GateResult;
  /** 내리지 않는 자리인가 */
  keepOut(x: number, z: number): boolean;
  /** 배를 곧게 옮길 때 윗길이나 물 밖 테트라포드를 지나는가(물 높이 lv) */
  boatPathBlocked(x0: number, z0: number, x1: number, z1: number, lv: number): boolean;
  /** 이 자리 둘레 r m 안에 방파제(윗길, 등대 받침, 테트라포드)가 있는가 */
  near(x: number, z: number, r: number): boolean;
  /** 이 자리 둘레 r m 안(발자국 가운데에서)의 가장 가까운 대합실. 없으면 null */
  shelterNear(x: number, z: number, r: number): Shelter | null;
}

/** 선분 (x0,z0)–(x1,z1)이 네모와 만나는가(Liang–Barsky) */
export function segmentHitsBox(x0: number, z0: number, x1: number, z1: number, b: readonly [number, number, number, number]): boolean {
  // 바다의 인접 칸 검사 대부분은 방파제 상자에서 멀다.
  // 사각형 가장자리에 닿는 경우는 그대로 Liang–Barsky의 정확한 판정을 받는다.
  if ((x0 < b[0] && x1 < b[0]) || (x0 > b[2] && x1 > b[2]) ||
      (z0 < b[1] && z1 < b[1]) || (z0 > b[3] && z1 > b[3])) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, x0 - b[0]) && clip(dx, b[2] - x0) && clip(-dz, z0 - b[1]) && clip(dz, b[3] - z0);
}

/**
 * 게임 좌표로 바꾼 장소(gp)와 지형 높이 함수로 항구를 만든다.
 * gp에 방파제도 대합실도 없으면(또는 gp가 없으면) 빈 항구를 돌려준다: 모든 함수가 지형 값을 그대로 낸다.
 */
export function makeHarbor(gp: Places | null | undefined, terrain: GroundFn): Harbor {
  const bws = (gp?.breakwaters ?? []).map((b) => new BreakwaterShape(b, terrain(b.pts[0][0], b.pts[0][1])));
  const shs = (gp?.shelters ?? []).map((s) => new ShelterShape(s));
  const shData = new Map<ShelterShape, Shelter>(shs.map((q, i) => [q, gp!.shelters![i]]));
  if (!bws.length && !shs.length) {
    return { empty: true, heightAt: terrain, raisedAt: () => -Infinity, walkGate: () => 'ok', keepOut: () => false, boatPathBlocked: () => false, near: () => false, shelterNear: () => null };
  }

  const raisedAt = (x: number, z: number, ground?: number): number => {
    let y = -Infinity;
    for (const b of bws) {
      if (!b.inBox(x, z)) continue;
      const g = ground ?? terrain(x, z);
      const r = b.raisedY(x, z, g);
      if (r > y) y = r;
    }
    return y;
  };

  return {
    empty: false,
    raisedAt: (x, z) => raisedAt(x, z),
    heightAt(x, z) {
      const g = terrain(x, z);
      const r = raisedAt(x, z, g);
      return r > g ? r : g;
    },
    walkGate(x0, z0, x1, z1) {
      for (const b of bws) {
        const in0 = b.inBox(x0, z0);
        const in1 = b.inBox(x1, z1);
        if (!in0 && !in1) continue;
        const l0 = b.locate(x0, z0);
        const l1 = b.locate(x1, z1);
        // 1. 밖에서 테트라포드 자리로
        if (b.onArmor(x1, z1, terrain(x1, z1), l1) && !b.onArmor(x0, z0, terrain(x0, z0), l0)) return 'armor';
        // 2. 밖에서 등대 몸통으로
        if (b.inTower(x1, z1) && !b.inTower(x0, z0)) return 'wall';
        // 3. 윗길의 가장자리: 안과 밖 가운데 하나만 윗길 발자국 안이고 높이 차가 1.0 m보다 크면 막힌다
        const c0 = b.onCrest(x0, z0, l0);
        const c1 = b.onCrest(x1, z1, l1);
        if (c0 !== c1) {
          const inner = c1 ? l1 : l0;
          const outer = c1 ? terrain(x0, z0) : terrain(x1, z1);
          if (b.crestY(inner.s) - outer > HARBOR.STEP_MAX + EPS) return 'edge';
        }
      }
      for (const q of shs) {
        if (q.blocks(x1, z1) && !q.blocks(x0, z0)) return 'wall';
      }
      return 'ok';
    },
    keepOut(x, z) {
      for (const b of bws) {
        if (!b.inBox(x, z)) continue;
        const loc = b.locate(x, z);
        if (loc.dist <= HALF_W + HARBOR.KEEP_OUT + EPS) return true;
        if (b.lighthouse && Math.hypot(x - b.head[0], z - b.head[1]) <= HARBOR.HEAD_R + HARBOR.KEEP_OUT + EPS) return true;
        if (b.onArmor(x, z, terrain(x, z), loc)) return true;
      }
      for (const q of shs) {
        if (x < q.box[0] || x > q.box[2] || z < q.box[1] || z > q.box[3]) continue;
        if (q.dist(x, z) <= 1.0 + EPS) return true;
      }
      return false;
    },
    boatPathBlocked(x0, z0, x1, z1, lv) {
      let hits = false;
      for (const b of bws) {
        if (segmentHitsBox(x0, z0, x1, z1, b.box)) {
          hits = true;
          break;
        }
      }
      if (!hits) return false;
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
      let started = false;
      // 출발 자리가 어디인가: 윗길 위(사람), 물 밖 더미 위(물이 빠져 더미에 얹힌 배), 그 밖
      let from: 'crest' | 'armor' | 'none' = 'none';
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        const z = z0 + ((z1 - z0) * i) / n;
        let raised = -Infinity;
        let onCrest = false;
        let g = NaN;
        for (const b of bws) {
          if (!b.inBox(x, z)) continue;
          const loc = b.locate(x, z);
          if (b.onCrest(x, z, loc)) {
            onCrest = true;
            raised = Math.max(raised, b.crestY(loc.s));
          } else {
            if (g !== g) g = terrain(x, z);
            raised = Math.max(raised, b.armorY(x, z, g, loc));
          }
        }
        const onArmor = !onCrest && raised > -Infinity;
        if (i === 0) from = onCrest ? 'crest' : onArmor ? 'armor' : 'none';
        // 시작 자리가 윗길 위면(사람이 윗길에 서 있을 때) 윗길을, 물 밖 더미 위면(더미에 얹힌 배를 밀어낼 때)
        // 그 더미를 벗어난 뒤부터 본다. 더미 위에서 윗길로 건너가는 길은 그대로 막는다(항구 설계서 F-2-2 보강).
        if (!started) {
          if (from === 'crest' && onCrest) continue;
          if (from === 'armor' && onArmor) continue;
          if (from === 'armor' && onCrest) return true;
          started = true;
        }
        if (raised > -Infinity && lv - raised < HARBOR.FLOAT_MIN) return true;
      }
      return false;
    },
    near(x, z, r) {
      for (const b of bws) {
        const [x0, z0, x1, z1] = b.box;
        const pad = Math.max(0, r - HARBOR.BOX_PAD);
        if (x < x0 - pad || x > x1 + pad || z < z0 - pad || z > z1 + pad) continue;
        const loc = b.locate(x, z);
        if (loc.dist - HALF_W <= r + EPS) return true;
        if (b.lighthouse && Math.hypot(x - b.head[0], z - b.head[1]) - HARBOR.HEAD_R <= r + EPS) return true;
        if (b.armor === 'none') continue;
        // 테트라포드 더미가 r m 안에 있는가: 가운데와 둘레의 점들을 본다
        for (const k of [0.5, 1]) {
          for (let a = 0; a < 8; a++) {
            const px = x + Math.cos((a * Math.PI) / 4) * r * k;
            const pz = z + Math.sin((a * Math.PI) / 4) * r * k;
            if (b.onArmor(px, pz, terrain(px, pz))) return true;
          }
        }
        if (b.onArmor(x, z, terrain(x, z), loc)) return true;
      }
      return false;
    },
    shelterNear(x, z, r) {
      let best: Shelter | null = null;
      let bd = Infinity;
      for (const q of shs) {
        const d = Math.hypot(x - q.x, z - q.z);
        if (d <= r + EPS && d < bd) {
          bd = d;
          best = shData.get(q)!;
        }
      }
      return best;
    },
  };
}

/* ───────────────────────────── 지형과 맞는지 검사(만들 때만) ───────────────────────────── */

export interface HarborCheck {
  /** 하나라도 있으면 지형·장소 파일을 만들지 않고 멈춘다 */
  errors: string[];
  /** 파일은 만들고 단계 보고에 적는다 */
  warnings: string[];
}

const fmt = (v: number): string => v.toFixed(2);

/** 가운데선을 step m 간격으로 훑은 점들(처음과 끝 포함) */
function sampleLine(pts: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [[pts[0][0], pts[0][1]]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

/** 관측 지점의 사진 시야 안인가(coastal-plan.ts의 inSight와 같은 식) */
function inPhotoSight(v: { x: number; z: number; lookX: number; lookZ: number }, x: number, z: number): boolean {
  const dx = v.lookX - v.x;
  const dz = v.lookZ - v.z;
  const len = Math.hypot(dx, dz) || 1;
  const dist = ((x - v.x) * dx + (z - v.z) * dz) / len;
  const side = Math.abs((z - v.z) * dx - (x - v.x) * dz) / len;
  return dist > -6 && dist < Math.min(65, len + 6) && side < 5 + dist * 0.31;
}

/**
 * 뿌리에서 가장 높은 물에도 걸어 섬 안쪽(땅 높이 8 m 이상)으로 갈 길이 있는가.
 * 2 m 격자로 둘레 150 m를 훑고, 사람이 걸어 들어갈 수 있는 땅(물 깊이 0.32 m 이하)만 지난다.
 */
function hasRouteInland(terrain: GroundFn, ox: number, oz: number, highWater: number): boolean {
  const C = HARBOR_CHECK;
  const half = Math.round(C.ROUTE_RADIUS / C.ROUTE_STEP);
  const w = half * 2 + 1;
  const seen = new Uint8Array(w * w);
  const queue = new Int32Array(w * w);
  let qh = 0;
  let qt = 0;
  const start = half * w + half;
  seen[start] = 1;
  queue[qt++] = start;
  while (qh < qt) {
    const cur = queue[qh++];
    const ix = cur % w;
    const iz = (cur - ix) / w;
    const x = ox + (ix - half) * C.ROUTE_STEP;
    const z = oz + (iz - half) * C.ROUTE_STEP;
    if (terrain(x, z) >= C.INTERIOR_MIN) return true;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= w) continue;
        const k = nz * w + nx;
        if (seen[k]) continue;
        if (Math.hypot((nx - half) * C.ROUTE_STEP, (nz - half) * C.ROUTE_STEP) > C.ROUTE_RADIUS) continue;
        const px = ox + (nx - half) * C.ROUTE_STEP;
        const pz = oz + (nz - half) * C.ROUTE_STEP;
        if (terrain(px, pz) < highWater - C.WADE_MAX) continue;
        seen[k] = 1;
        queue[qt++] = k;
      }
  }
  return false;
}

/**
 * 방파제와 대합실이 지형과 맞는지 본다(3-3). gp는 게임 좌표로 바꾼 장소, terrain은 지형의 땅 높이,
 * highWater는 가장 높은 물(지금 4.03). 지형을 만드는 스크립트가 방금 만든 지형으로 부른다.
 */
export function checkHarborOnTerrain(gp: Places, terrain: GroundFn, opts: { highWater: number }): HarborCheck {
  const { highWater } = opts;
  const errors: string[] = [];
  const warnings: string[] = [];
  const C = HARBOR_CHECK;
  const dryMin = highWater + HARBOR.ROOT_MARGIN;
  const views = gp.viewpoints ?? [];
  const shelters = gp.shelters ?? [];

  for (const bw of gp.breakwaters ?? []) {
    const id = bw.id;
    const shape = new BreakwaterShape(bw, terrain(bw.pts[0][0], bw.pts[0][1]));
    const [rx, rz] = bw.pts[0];
    const rootGround = shape.rootGround;

    // 1. 뿌리의 땅이 늘 말라 있다
    const rootDry = rootGround >= dryMin - EPS;
    if (!rootDry) errors.push(`${id}: 뿌리가 가장 높은 물에 잠깁니다(땅 ${fmt(rootGround)} m, ${fmt(dryMin)} m 이상이어야 함)`);

    // 2. 뿌리로 오르내릴 수 있다: 뿌리에서 1.8 m 떨어진 뭍 쪽 반원 위에 오를 만한 마른 땅이 있다
    {
      const [x1, z1] = bw.pts[1];
      const len = Math.hypot(x1 - rx, z1 - rz) || 1;
      const bx = -(x1 - rx) / len;
      const bz = -(z1 - rz) / len;
      const up = shape.crestY(0);
      let found = false;
      for (let deg = -90; deg <= 90 && !found; deg += 15) {
        const a = (deg * Math.PI) / 180;
        const dx = bx * Math.cos(a) - bz * Math.sin(a);
        const dz = bx * Math.sin(a) + bz * Math.cos(a);
        const g = terrain(rx + dx * C.ROOT_HALF_R, rz + dz * C.ROOT_HALF_R);
        // 오르는 높이만 본다: 윗길보다 높은 땅에서는 내려서 들어가므로 막히지 않는다
        if (g >= dryMin - EPS && up - g <= C.ROOT_CLIMB + EPS) found = true;
      }
      if (!found) errors.push(`${id}: 뿌리로 오르내릴 마른 땅이 없습니다`);
    }

    // 3. 머리가 뭍에 있지 않다
    const [hx, hz] = shape.head;
    const headGround = terrain(hx, hz);
    if (headGround > C.HEAD_GROUND_MAX + EPS) errors.push(`${id}: 머리가 뭍에 있습니다(땅 ${fmt(headGround)} m)`);

    // 4. 대부분이 바다 위에 선다: 가운데선을 1 m 간격으로 훑어 땅 높이가 윗면 이상인 길이가 절반 미만
    {
      const line = sampleLine(bw.pts, 1);
      const buried = line.filter(([x, z]) => terrain(x, z) >= HARBOR.CREST_Y).length;
      if (buried / line.length >= C.BURIED_RATIO) errors.push(`${id}: 절반 넘게 땅에 묻힙니다`);
    }

    // 5. 출발점과 떨어져 있다
    if (gp.start && distToPolyline(bw.pts, gp.start.x, gp.start.z) < C.START_DIST) errors.push(`${id}: 출발점과 너무 가깝습니다`);

    // 6. 관측 지점과 겹치지 않는다
    for (const v of views) if (distToPolyline(bw.pts, v.x, v.z) < C.VIEW_DIST) errors.push(`${id}: 관측 지점 ${v.id}와 겹칩니다`);

    // 경고: 가장 높은 물에 뿌리에서 섬 안쪽으로 걸어갈 길이 없다(뿌리가 이미 잠기면 위 오류가 알리므로 건너뛴다)
    if (rootDry && !hasRouteInland(terrain, rx, rz, highWater)) warnings.push(`${id}: 가장 높은 물에는 뿌리에서 섬 안쪽(땅 ${C.INTERIOR_MIN} m 이상)으로 걸어갈 길이 없습니다`);
    // 경고: 윗면이 가장 높은 물 + 1.0 m보다 낮다
    if (HARBOR.CREST_Y < highWater + C.CREST_ABOVE_HIGH - EPS) warnings.push(`${id}: 윗면(${fmt(HARBOR.CREST_Y)} m)이 가장 높은 물(${fmt(highWater)} m) + ${C.CREST_ABOVE_HIGH} m보다 낮습니다`);
    // 경고: 관측 지점의 사진 시야 안에 있다
    for (const v of views) if (sampleLine(bw.pts, 2).some(([x, z]) => inPhotoSight(v, x, z))) warnings.push(`${id}: 관측 지점 ${v.id}의 사진 시야 안에 있습니다`);
    // 경고: 방파제 둘레의 물 쪽 바닥이 모두 0 m(평균 물 높이)보다 높다 = 평균 물 높이에도 항구 안이 마름
    {
      const xs = bw.pts.map((q) => q[0]);
      const zs = bw.pts.map((q) => q[1]);
      const R = C.BASIN_RADIUS;
      let seaPoints = 0;
      let wet = false;
      for (let x = Math.min(...xs) - R; x <= Math.max(...xs) + R && !wet; x += 4)
        for (let z = Math.min(...zs) - R; z <= Math.max(...zs) + R; z += 4) {
          const d = distToPolyline(bw.pts, x, z);
          if (d > R || d <= HALF_W) continue;
          const g = terrain(x, z);
          if (g >= highWater) continue; // 가장 높은 물에도 잠기지 않는 땅은 뭍이다
          seaPoints++;
          if (g <= 0) {
            wet = true;
            break;
          }
        }
      if (seaPoints > 0 && !wet) warnings.push(`${id}: 방파제 둘레의 바닥이 모두 0 m보다 높아 평균 물 높이에도 항구 안이 마릅니다`);
    }
  }

  for (const sh of shelters) {
    const id = sh.id;
    const shape = new ShelterShape(sh);
    // 7. 대합실의 땅이 늘 말라 있다: 발자국의 네 귀와 가운데에서 가장 낮은 땅
    const lowest = Math.min(...shape.cornersAndCenter().map(([x, z]) => terrain(x, z)));
    if (lowest < dryMin - EPS) errors.push(`${id}: 대합실 자리가 가장 높은 물에 잠깁니다`);
    // 8. 대합실의 받침이 너무 높지 않다: 발자국 안의 높이 차
    const { range } = shelterFootprintRange(terrain, sh);
    if (range > C.SHELTER_RANGE_MAX + EPS) errors.push(`${id}: 대합실 자리가 너무 가파릅니다(높이 차 ${fmt(range)} m)`);
    else if (range > C.SHELTER_RANGE_FLAT + EPS) warnings.push(`${id}: 대합실 발자국의 높이 차가 ${fmt(range)} m라 받침 위에 서게 됩니다`);
    // 6(대합실 쪽). 관측 지점이 발자국 안에 있지 않다
    for (const v of views) if (shape.contains(v.x, v.z)) errors.push(`${id}: 관측 지점 ${v.id}와 겹칩니다`);
    // 경고: 관측 지점의 사진 시야 안에 있다
    for (const v of views) if (inPhotoSight(v, sh.x, sh.z)) warnings.push(`${id}: 관측 지점 ${v.id}의 사진 시야 안에 있습니다`);
  }

  return { errors, warnings };
}

/* ───────────────────────────── 대합실 자리 찾기 ───────────────────────────── */

export interface ShelterSpot {
  x: number;
  z: number;
  /** 앞면이 선착장 뿌리를 보는 방위각 */
  dirDeg: number;
  /** 발자국 안의 땅 높이 차 */
  range: number;
  /** 1.2 m 이하면 평지, 크면 받침 위에 선다 */
  flat: boolean;
  /** 뿌리에서의 거리 */
  dist: number;
}

/**
 * 선착장 뿌리 둘레에서 늘 마르고 가장 평평한 대합실 자리를 찾는다(9-2). 좌표는 게임 m.
 * - 뿌리에서 7~35 m를 1 m 격자로 훑는다. 뿌리보다 바다 쪽으로 2 m 넘게 나간 자리는 뺀다.
 * - 가운데 땅이 4.5~9 m이고 발자국(0.5 m 격자)의 가장 낮은 땅이 (가장 높은 물 + 0.27) 이상인 자리만 본다.
 * - 방파제 선에서 6 m, 선착장 선에서 5 m 이상 떨어진 자리만 본다. 앞면은 선착장 뿌리를 본다.
 * - '발자국 높이 차 + 0.01 × 뿌리에서의 거리'가 가장 작은 자리를 고른다.
 * - opts.around를 주면(사람이 자리를 정했을 때) 그 둘레 15 m만 훑는다. 이때는 7~35 m 띠를 적용하지 않는다.
 * 맞는 자리가 없으면 null.
 */
export function findShelterSpot(
  pier: Pier,
  terrain: GroundFn,
  opts: { highWater?: number; breakwaters?: readonly Breakwater[]; around?: { x: number; z: number } } = {},
): ShelterSpot | null {
  const C = HARBOR_CHECK;
  const dryMin = (opts.highWater ?? 4.03) + HARBOR.ROOT_MARGIN;
  const { x0, z0, x1, z1 } = pierEnds(pier);
  const [dx, dz] = bearingDir(pier.dirDeg);
  const center = opts.around ?? { x: pier.x, z: pier.z };
  const reach = opts.around ? 15 : 35;
  let best: ShelterSpot | null = null;
  let bestScore = Infinity;
  for (let ox = -reach; ox <= reach; ox += 1) {
    for (let oz = -reach; oz <= reach; oz += 1) {
      const x = center.x + ox;
      const z = center.z + oz;
      const fromRoot = Math.hypot(x - pier.x, z - pier.z);
      if (opts.around) {
        if (Math.hypot(ox, oz) > reach) continue;
      } else if (fromRoot < 7 || fromRoot > 35) continue;
      if ((x - pier.x) * dx + (z - pier.z) * dz > 2) continue;
      const g = terrain(x, z);
      if (g < C.SPOT_GROUND_MIN || g > C.SPOT_GROUND_MAX) continue;
      if (distToSegment(x, z, x0, z0, x1, z1) < 5) continue;
      if ((opts.breakwaters ?? []).some((b) => distToPolyline(b.pts, x, z) < 6)) continue;
      const dirDeg = bearingTo(x, z, pier.x, pier.z);
      const sh: Shelter = { id: 'spot', name: '대합실', x, z, dirDeg };
      // 발자국 안에서 가장 낮은 땅(0.5 m 격자)이 마른 높이 이상이어야 한다. 3-3의 7번(네 귀와 가운데)보다 촘촘하니 7번도 통과한다
      const { lo, range } = shelterFootprintRange(terrain, sh);
      if (lo < dryMin - EPS) continue;
      const score = range + 0.01 * fromRoot;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z, dirDeg, range, flat: range <= C.SHELTER_RANGE_FLAT + EPS, dist: fromRoot };
      }
    }
  }
  return best;
}
