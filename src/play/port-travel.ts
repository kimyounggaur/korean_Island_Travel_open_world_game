/**
 * 항구 바로 가기(docs/11_항구바로가기_v1.0.md): 해도의 닻을 누르고 [이 항구로 가기]를 누르면 배를 그 선착장 옆 '도착 자리'로
 * 단번에 옮긴다. 바다 시간은 흐르지 않고(W-2), 배를 탔을 때만 가며(W-3), 배로 갈 수 없는 곳에는 닿지 않는다(W-4).
 * 화면(DOM, three)을 모르는 순수 계산이다. 좌표는 게임 m(땅은 실제의 1/4)이고 실제 위도·경도는 쓰지 않는다(AGENT_RULES 10).
 *
 * 도착 자리(설계서 3장):
 *  1. 선착장 뿌리에서 PORT.radius 안, 선착장 선에서 PORT.clear 넘게 비킨 칸의 가운데(배가 잔교와 겹치지 않게)
 *  2. 지금 물 깊이 ≥ PORT.needNow, 바다 시간 PORT.laterH 뒤에도 ≥ PORT.needLater(닿자마자 얹히지 않게)
 *  3. 그 자리에서 선착장까지 곧은 길이 구조물(방파제)에 막히지 않음
 *  4. 지금 배가 있는 물길과 이어짐: 물 깊이 ≥ PORT.navigable인 칸을 배 자리에서 위·아래·왼쪽·오른쪽으로 채워 닿는 칸
 *  5. 위를 채우는 칸 가운데 선착장 뿌리에 가장 가까운 곳. 뱃머리는 뿌리(섬) 쪽
 * 4를 빼고 찾은 자리가 배로 닿지 않는 곳이면(물이 빠져 항구 앞바다가 큰 바다와 끊김) '바깥'에 닿는다고 알린다.
 */
import { DRAFT, isGrounded } from './boat';
import { pierEnds, type Places } from '../world/places';

export const PORT = {
  /** 물길 칸 한 변(게임 m). 대이작도·소이작도 사이 물길이 끊기는 물 높이를 실험에서 이 크기로 쟀다 */
  cell: 4,
  /** 배가 지나갈 수 있는 칸: 물 깊이가 이만큼 이상(흘수 + 0.3 m) */
  navigable: DRAFT + 0.3,
  /** 도착 자리의 지금 물 깊이(흘수 + 0.6 m, 밀어내기의 여유와 같다) */
  needNow: DRAFT + 0.6,
  /** 도착 자리의 PORT.laterH 뒤 물 깊이(흘수 + 0.2 m) */
  needLater: DRAFT + 0.2,
  /** 바다 시간(시). 30분 */
  laterH: 0.5,
  /** 선착장 선에서 비켜야 하는 거리(m). 배 폭 2.3 m가 잔교와 겹치지 않게 */
  clear: 3.5,
  /** 선착장 뿌리에서 이 반지름(m) 안에서만 도착 자리를 찾는다(끊긴 때의 바깥 자리가 약 260 m) */
  radius: 400,
  /** 배가 이미 도착 자리에서 이만큼(m) 안에 있으면 '이미 이 항구 앞' */
  here: 40,
  /** 도착 자리가 선착장 선에서 이만큼(m) 안이면 '바로 옆' */
  beside: 15,
  /** 배 자리에서 지나갈 수 있는 칸을 찾는 반지름(게임 m) */
  snap: 32,
  /** 배가 있는 물길이 지나갈 수 있는 칸 전체의 이 비율보다 작으면 '끊긴 물길 안'으로 본다 */
  poolFrac: 0.5,
  /** 다시 이어지는 때를 찾는 범위(바다 시간, 시) */
  reopenH: 25,
  /** 다시 이어지는 물 높이를 이만큼(m) 안으로 좁힌다(물이 가장 빨리 변할 때 약 0.6분) */
  reopenTol: 0.02,
} as const;

/** 선착장 하나: 뿌리(뭍 쪽 끝)와 바다 쪽 끝(게임 m) */
export interface PortSpec {
  id: string;
  name: string;
  root: [number, number];
  end: [number, number];
}

/** 장소 파일(게임 좌표)의 선착장들. 없으면 빈 목록 */
export function portsOf(gp: Pick<Places, 'piers'> | null | undefined): PortSpec[] {
  const piers = gp?.piers ?? [];
  const ids = new Map<string, number>();
  for (const p of piers) ids.set(p.id, (ids.get(p.id) ?? 0) + 1);
  return piers.flatMap((p) => {
    if (typeof p.id !== 'string' || !p.id.trim() || ids.get(p.id) !== 1 ||
        typeof p.name !== 'string' || !p.name.trim() ||
        ![p.x, p.z, p.dirDeg, p.len].every(Number.isFinite) || p.len <= 0 || p.dirDeg < 0 || p.dirDeg >= 360) return [];
    const { x0, z0, x1, z1 } = pierEnds(p);
    const port: PortSpec = { id: p.id, name: p.name, root: [x0, z0], end: [x1, z1] };
    return validPort(port) ? [port] : [];
  });
}

function validPort(p: PortSpec): boolean {
  return typeof p.id === 'string' && !!p.id.trim() &&
    typeof p.name === 'string' && !!p.name.trim() &&
    [...p.root, ...p.end].every(Number.isFinite) &&
    Math.hypot(p.root[0] - p.end[0], p.root[1] - p.end[1]) > 0;
}

/** 곧은 길이 구조물(방파제)에 막히는지(harbor.ts의 boatPathBlocked) */
export type PathBlocked = (x0: number, z0: number, x1: number, z1: number, lv: number) => boolean;

/** 갈 수 없는 까닭 */
/** 기존 선체 충돌과 하선 판정을 현재/미래 수위와 바다 시각으로 재사용한다. */
export type BerthAllowed = (x: number, z: number, h: number, lv: number, lvLater: number, t?: number) => boolean;

export type PortWhy = 'missed' | 'walking' | 'pushing' | 'grounded' | 'skipping' | 'here' | 'pool' | 'cut' | 'berth';

export type PortPlan =
  | {
      ok: true;
      x: number;
      z: number;
      /** 뱃머리(라디안, 앞이 (sin h, cos h)). 선착장 뿌리 쪽 */
      h: number;
      /** 바로 옆 / 물이 빠져 조금 떨어진 곳 / 앞바다가 끊겨 바깥 */
      kind: 'beside' | 'off' | 'outside';
      /** 도착 자리에서 선착장 선까지(m) */
      fromPier: number;
      /** 지금 배 자리에서 도착 자리까지 곧은 거리(m) */
      dist: number;
    }
  | {
      ok: false;
      why: PortWhy;
      /** 지금 배 자리에서 선착장 바다 쪽 끝(또는 도착 자리)까지 곧은 거리(m) */
      dist: number;
      /** 'pool'·'cut': 물이 차올라 갈 수 있게 되기까지 바다 시간(분). 찾지 못하면 null */
      reopenMin?: number | null;
    };

/** 배 자리에서 채운 물길: mark[i]가 1이면 배로 닿는 칸 */
export interface Reach {
  lv: number;
  mark: Uint8Array;
  /** 닿는 칸 수와, 지나갈 수 있는 칸 전체 수 */
  count: number;
  okTotal: number;
  /** 통행을 검사한 칸 사이에서 이 구간을 벗어나면 연결을 다시 계산한다. */
  edgeMinLv: number;
  edgeMaxLv: number;
  exactPath: boolean;
}

/** 점(px, pz)에서 선분 (ax, az)–(bx, bz)까지 가장 가까운 점 */
function closest(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const ex = bx - ax;
  const ez = bz - az;
  const len2 = ex * ex + ez * ez;
  const u = len2 ? Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / len2)) : 0;
  return [ax + ex * u, az + ez * u];
}

/**
 * 권역을 칸으로 나눈 땅 높이(처음 쓸 때 한 번 잰다)와 '배가 있는 물길' 채우기.
 * 높이는 놀이가 쓰는 높이(방파제를 덧씌운 높이)여야 방파제 몸통을 물길로 치지 않는다.
 */
export class SeaGrid {
  /** 한 줄의 칸 수 */
  readonly n: number;
  private h: Float64Array | null = null;
  private sorted: Float64Array | null = null;
  private edgeEast: Float64Array | null = null;
  private edgeSouth: Float64Array | null = null;
  private queue: Int32Array | null = null;
  private last: { key: string; pathBlocked?: PathBlocked; reach: Reach | null } | null = null;

  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    /** 배가 갈 수 있는 끝(권역 가운데에서, 게임 m) */
    readonly limit: number,
    readonly cell: number = PORT.cell,
  ) {
    if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(cell) || cell <= 0) {
      throw new RangeError('Invalid sea grid');
    }
    this.n = Math.floor((2 * limit) / cell) + 1;
  }

  /** 칸 번호의 가운데 자리 */
  center(i: number): [number, number] {
    const col = i % this.n;
    const row = (i - col) / this.n;
    return [-this.limit + col * this.cell, -this.limit + row * this.cell];
  }

  /** 자리에 가장 가까운 칸의 줄·칸 번호(권역 밖이면 끝으로 붙인다) */
  colOf(x: number): number {
    return Math.max(0, Math.min(this.n - 1, Math.round((x + this.limit) / this.cell)));
  }

  /** 땅 높이를 미리 잰다(해도를 열 때 한가한 틈에). 이미 쟀으면 아무것도 하지 않는다 */
  warm(): void {
    this.heights();
  }

  /** 칸 가운데의 땅 높이 */
  heightOf(i: number): number {
    return this.heights()[i];
  }

  private heights(): Float64Array {
    if (this.h) return this.h;
    const { n } = this;
    const h = new Float64Array(n * n);
    for (let row = 0; row < n; row++) {
      const z = -this.limit + row * this.cell;
      for (let col = 0; col < n; col++) {
        const y = this.heightAt(-this.limit + col * this.cell, z);
        h[row * n + col] = Number.isFinite(y) ? y : Infinity;
      }
    }
    this.h = h;
    return h;
  }

  contains(x: number, z: number): boolean {
    return Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= this.limit && Math.abs(z) <= this.limit;
  }

  /** 정확한 수심 경계가 바뀌면 2.5 cm 미리보기 칸 안에서도 결과를 다시 계산한다. */
  depthKey(lv: number, need: number): number {
    const sorted = this.sorted ??= this.heights().slice().sort();
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (lv - sorted[m] >= need) lo = m + 1;
      else hi = m;
    }
    return lo;
  }

  /** 실제 배 쪽에서 얕은 데를 빠져나갈 수 있는 가까운 칸만 출발로 쓴다. */
  startCell(lv: number, x: number, z: number, pathBlocked?: PathBlocked): number {
    if (!Number.isFinite(lv) || !this.contains(x, z)) return -1;
    const y = this.heightAt(x, z);
    const depth = lv - y;
    if (!Number.isFinite(depth) || isGrounded(depth)) return -1;
    const h = this.heights();
    const minDepth = Math.min(depth, PORT.navigable);
    const clear = (i: number, d2: number): boolean => {
      const [cx, cz] = this.center(i);
      if (pathBlocked?.(x, z, cx, cz, lv)) return false;
      const parts = Math.max(1, Math.ceil(Math.sqrt(d2)));
      for (let j = 1; j < parts; j++) {
        const gy = this.heightAt(x + (cx - x) * j / parts, z + (cz - z) * j / parts);
        if (!Number.isFinite(gy) || lv - gy < minDepth) return false;
      }
      return true;
    };
    const nearest = this.colOf(z) * this.n + this.colOf(x);
    const [nx, nz] = this.center(nearest);
    const nearestD2 = (nx - x) ** 2 + (nz - z) ** 2;
    // 보통 배는 바로 옆의 안전한 칸에 있다. 얕은 곳에서만 주변 칸을 넓게 찾는다.
    if (nearestD2 <= PORT.snap ** 2 && lv - h[nearest] >= PORT.navigable && clear(nearest, nearestD2)) return nearest;
    const candidates: { i: number; d2: number }[] = [];
    const c0 = this.colOf(x - PORT.snap);
    const c1 = this.colOf(x + PORT.snap);
    const r0 = this.colOf(z - PORT.snap);
    const r1 = this.colOf(z + PORT.snap);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.n + c;
        if (i === nearest || lv - h[i] < PORT.navigable) continue;
        const dx = -this.limit + c * this.cell - x;
        const dz = -this.limit + r * this.cell - z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= PORT.snap * PORT.snap) candidates.push({ i, d2 });
      }
    }
    candidates.sort((a, b) => a.d2 - b.d2 || a.i - b.i);
    for (const candidate of candidates) if (clear(candidate.i, candidate.d2)) return candidate.i;
    return -1;
  }

  /** 인접 칸 사이의 좁은 둑도 지나치지 않도록 중간 지형을 한 번 재 둔다. */
  private edgeY(i: number, m: number): number {
    const a = Math.min(i, m);
    const east = Math.abs(i - m) === 1;
    const cache = east
      ? (this.edgeEast ??= new Float64Array(this.n * this.n).fill(NaN))
      : (this.edgeSouth ??= new Float64Array(this.n * this.n).fill(NaN));
    if (!Number.isNaN(cache[a])) return cache[a];
    const [x, z] = this.center(a);
    let high = -Infinity;
    const parts = Math.max(2, Math.ceil(this.cell));
    for (let k = 1; k < parts; k++) {
      const d = k * this.cell / parts;
      const y = this.heightAt(east ? x + d : x, east ? z : z + d);
      high = Math.max(high, Number.isFinite(y) ? y : Infinity);
    }
    cache[a] = high;
    return high;
  }

  /**
   * 현재 배에서 상하좌우로 닿는 칸. 같은 실제 수위·같은 출발 칸이면 다시 쓰며,
   * 이동 확정에서는 그 값도 사용하지 않는다.
   */
  reach(lv: number, x: number, z: number, pathBlocked?: PathBlocked, fresh = false): Reach | null {
    return this.reachFrom(lv, this.startCell(lv, x, z, pathBlocked), pathBlocked, fresh);
  }

  reachFrom(lv: number, start: number, pathBlocked?: PathBlocked, fresh = false): Reach | null {
    const { n } = this;
    const h = this.heights();
    const key = `${lv}|${start}`;
    if (!fresh && this.last?.key === key && this.last.pathBlocked === pathBlocked) return this.last.reach;
    const need = PORT.navigable;
    let reach: Reach | null = null;
    if (Number.isFinite(lv) && Number.isInteger(start) && start >= 0 && start < h.length && lv - h[start] >= need) {
      const mark = new Uint8Array(n * n);
      const queue = (this.queue ??= new Int32Array(n * n));
      let head = 0;
      let tail = 0;
      let edgeMinLv = -Infinity;
      let edgeMaxLv = Infinity;
      let exactPath = false;
      queue[tail++] = start;
      mark[start] = 1;
      while (head < tail) {
        const i = queue[head++];
        const c = i % n;
        const r = (i - c) / n;
        const x = -this.limit + c * this.cell;
        const z = -this.limit + r * this.cell;
        // 위·아래·왼쪽·오른쪽으로만 잇는다. 대각선 모서리나 얕은 둑을 건너지 않는다.
        for (let k = 0; k < 4; k++) {
          const cc = c + (k === 0 ? 1 : k === 1 ? -1 : 0);
          const rr = r + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (cc < 0 || rr < 0 || cc >= n || rr >= n) continue;
          const m = rr * n + cc;
          if (mark[m] || lv - h[m] < need) continue;
          const edgeY = this.edgeY(i, m);
          if (lv - edgeY < need) {
            edgeMaxLv = Math.min(edgeMaxLv, edgeY + need);
            continue;
          }
          edgeMinLv = Math.max(edgeMinLv, edgeY + need);
          if (pathBlocked?.(x, z, -this.limit + cc * this.cell, -this.limit + rr * this.cell, lv)) {
            exactPath = true;
            continue;
          }
          mark[m] = 1;
          queue[tail++] = m;
        }
      }
      let okTotal = 0;
      for (let i = 0; i < h.length; i++) if (lv - h[i] >= need) okTotal++;
      reach = { lv, mark, count: tail, okTotal, edgeMinLv, edgeMaxLv, exactPath };
    }
    this.last = { key, pathBlocked, reach };
    return reach;
  }

}

export interface Berth {
  x: number;
  z: number;
  h: number;
  /** 칸 번호 */
  cell: number;
  /** 선착장 뿌리까지, 선착장 선까지(m) */
  fromRoot: number;
  fromPier: number;
}

/**
 * 도착 자리(파일 머리의 1~5). reach가 null이면 물길 이어짐(4)을 보지 않는다.
 * 그런 자리가 없으면 null.
 */
export function findBerth(o: {
  port: PortSpec;
  lv: number;
  lvLater: number;
  grid: SeaGrid;
  reach: Reach | null;
  pathBlocked?: PathBlocked;
  arrivalAllowed?: BerthAllowed;
  t?: number;
}): Berth | null {
  const { grid, lv, lvLater, reach } = o;
  if (!validPort(o.port) || !Number.isFinite(lv) || !Number.isFinite(lvLater)) return null;
  const [rx, rz] = o.port.root;
  const [ex, ez] = o.port.end;
  const R = PORT.radius;
  const c0 = grid.colOf(rx - R);
  const c1 = grid.colOf(rx + R);
  const r0 = grid.colOf(rz - R);
  const r1 = grid.colOf(rz + R);
  const found: { d: number; i: number; x: number; z: number }[] = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * grid.n + c;
      const [x, z] = grid.center(i);
      const d = Math.hypot(x - rx, z - rz);
      if (d > R) continue;
      const ground = grid.heightOf(i);
      if (lv - ground < PORT.needNow || lvLater - ground < PORT.needLater) continue;
      if (reach && !reach.mark[i]) continue;
      const [px, pz] = closest(x, z, rx, rz, ex, ez);
      if (Math.hypot(x - px, z - pz) <= PORT.clear) continue;
      found.push({ d, i, x, z });
    }
  }
  found.sort((a, b) => a.d - b.d || a.i - b.i);
  for (const f of found) {
    const [px, pz] = closest(f.x, f.z, rx, rz, ex, ez);
    if (o.pathBlocked?.(f.x, f.z, px, pz, lv)) continue;
    const heading = Math.atan2(rx - f.x, rz - f.z);
    if (o.arrivalAllowed && !o.arrivalAllowed(f.x, f.z, heading, lv, lvLater, o.t)) continue;
    return { x: f.x, z: f.z, h: heading, cell: f.i, fromRoot: f.d, fromPier: Math.hypot(f.x - px, f.z - pz) };
  }
  return null;
}

/** 놀이 상태(배를 옮기기 전에 보는 것) */
export interface TripState {
  mode: 'boat' | 'walk';
  missedOpen?: boolean;
  grounded: boolean;
  /** 밀어내는 중 */
  pushing: boolean;
  /** 시간을 건너뛰는 중 */
  skipping: boolean;
  boat: { x: number; z: number };
  /** 지금 바다 시각(시)과, 시각에서 물 높이를 셈하는 함수 */
  t: number;
  levelAt: (t: number) => number;
}

/** 배를 옮길 수 없는 놀이 상태(W-3). 없으면 null */
export function stateRefusal(s: TripState): 'walking' | 'pushing' | 'grounded' | 'skipping' | 'missed' | null {
  if (s.missedOpen) return 'missed';
  if (s.mode === 'walk') return 'walking';
  if (s.pushing) return 'pushing';
  if (s.grounded) return 'grounded';
  if (s.skipping) return 'skipping';
  return null;
}

/** 물 높이와 배 자리에서 정해지는 셈(거리는 빼고). 같은 물 높이·같은 칸이면 다시 쓸 수 있다 */
export interface TripCore {
  near: Berth | null;
  /** 물길을 보지 않고 찾은 자리가 배로 닿지 않는 곳(항구 앞바다가 배 물길과 끊김) */
  outside: boolean;
  /** 배가 있는 물길이 작은 웅덩이(또는 둘레에 지나갈 칸이 없음) */
  pool: boolean;
  free?: Berth | null;
  edgeMinLv?: number;
  edgeMaxLv?: number;
  exactPath?: boolean;
}

export function tripCore(
  port: PortSpec, lv: number, lvLater: number, boat: { x: number; z: number }, grid: SeaGrid,
  pathBlocked?: PathBlocked, arrivalAllowed?: BerthAllowed, t?: number,
  fresh = false, start = grid.startCell(lv, boat.x, boat.z, pathBlocked),
): TripCore {
  const reach = grid.reachFrom(lv, start, pathBlocked, fresh);
  const pool = !reach || reach.count < reach.okTotal * PORT.poolFrac;
  const near = reach ? findBerth({ port, lv, lvLater, grid, reach, pathBlocked, arrivalAllowed, t }) : null;
  if (!near) return { near, outside: false, pool, edgeMinLv: reach?.edgeMinLv, edgeMaxLv: reach?.edgeMaxLv, exactPath: reach?.exactPath };
  const free = findBerth({ port, lv, lvLater, grid, reach: null, pathBlocked, arrivalAllowed, t });
  return { near, free, outside: !!free && !reach!.mark[free.cell], pool, edgeMinLv: reach!.edgeMinLv, edgeMaxLv: reach!.edgeMaxLv, exactPath: reach!.exactPath };
}

/** 셈을 놀이 상태와 합쳐 카드에 쓸 답으로 */
function assemble(port: PortSpec, s: TripState, core: TripCore, reopenMin: () => number | null): PortPlan {
  const away = (x: number, z: number): number => Math.hypot(x - s.boat.x, z - s.boat.z);
  const { near } = core;
  if (!near) return { ok: false, why: core.pool ? 'pool' : 'cut', dist: away(port.end[0], port.end[1]), reopenMin: reopenMin() };
  const dist = away(near.x, near.z);
  if (dist < PORT.here) return { ok: false, why: 'here', dist };
  const kind = core.outside ? 'outside' : near.fromPier <= PORT.beside ? 'beside' : 'off';
  return { ok: true, x: near.x, z: near.z, h: near.h, kind, fromPier: near.fromPier, dist };
}

/** 유효한 시각·배 자리·수위만 셈한다. 화면에서 판정이 없으면 갈 수 없다. */
function validState(s: TripState, grid: SeaGrid): boolean {
  return !!s && (s.mode === 'boat' || s.mode === 'walk') && !!s.boat &&
    grid.contains(s.boat.x, s.boat.z) && Number.isFinite(s.t) &&
    typeof s.levelAt === 'function' && Number.isFinite(s.levelAt(s.t)) &&
    Number.isFinite(s.levelAt(s.t + PORT.laterH));
}

function remainingMinutes(at: number | null, t: number): number | null {
  return at === null ? null : Math.max(1, Math.round((at - t) * 60));
}

/** 이 항구로 갈 수 있는지와 도착 자리 */
export function planTrip(
  port: PortSpec, s: TripState, grid: SeaGrid, pathBlocked?: PathBlocked, arrivalAllowed?: BerthAllowed,
): PortPlan | null {
  if (!validPort(port) || !validState(s, grid)) return null;
  const why = stateRefusal(s);
  if (why) return { ok: false, why, dist: Math.hypot(port.end[0] - s.boat.x, port.end[1] - s.boat.z) };
  const core = tripCore(port, s.levelAt(s.t), s.levelAt(s.t + PORT.laterH), s.boat, grid, pathBlocked, arrivalAllowed, s.t);
  return assemble(port, s, core, () => remainingMinutes(reopenAt(port, s, grid, pathBlocked, arrivalAllowed), s.t));
}

/**
 * 25시간 안에 처음 갈 수 있는 분. 물길·후보 위치의 물 높이 하한을 반씩 좁히고,
 * 매 분의 현재 수위와 30분 뒤 수위·실제 하선 판정을 다시 확인한다.
 */
export function reopenAt(
  port: PortSpec, s: TripState, grid: SeaGrid, pathBlocked?: PathBlocked, arrivalAllowed?: BerthAllowed,
): number | null {
  if (!validPort(port) || !validState(s, grid)) return null;
  // 지금보다 낮아져도 30분 뒤의 수위나 하선 판정 때문에 가능해질 수 있다.
  // 전체 1분 표본을 가볍게 계산하며 10분 간격 표본 최고치를 포함해 좁은 극댓값도 놓치지 않는다.
  const minutes = PORT.reopenH * 60;
  const levels = Array.from({ length: minutes + 1 }, (_, m) => s.levelAt(s.t + m / 60));
  let top = -Infinity;
  for (const L of levels) if (Number.isFinite(L)) top = Math.max(top, L);
  if (!Number.isFinite(top)) return null;
  const bottom = Math.min(...levels.filter(Number.isFinite));
  // 출발 칸마다 단조적인 낙관적 하한을 구한다. 실제 출발 칸을 고정하므로
  // 수위에 따라 다른 물길로 스냅되는 경우에도 앞선 분을 놓치지 않는다.
  // 30분 뒤 수위와 시간별 하선 검사는 실제 시각에서만 적용한다.
  const lowerBounds = new Map<number, number>();
  const can = (L: number, start: number): boolean => {
    const reach = grid.reachFrom(L, start);
    return !!reach && !!findBerth({ port, lv: L, lvLater: L, grid, reach });
  };
  function lowerBound(start: number): number {
    const old = lowerBounds.get(start);
    if (old !== undefined) return old;
    // 최고 수위에서도 지형 조건으로 갈 수 없다면 이 출발칸은 어느 시각에도 불가능하다.
    if (!can(top, start)) {
      lowerBounds.set(start, Infinity);
      return Infinity;
    }
    let lo = bottom;
    let hi = top;
    for (let k = 0; k < 14 && hi - lo > PORT.reopenTol; k++) {
      const mid = (lo + hi) / 2;
      if (can(mid, start)) hi = mid;
      else lo = mid;
    }
    lowerBounds.set(start, lo);
    return lo;
  }
  const failed = new Set<string>();
  for (let m = 1; m <= minutes; m++) {
    const t = s.t + m / 60;
    const lv = levels[m];
    const lvLater = s.levelAt(t + PORT.laterH);
    if (!Number.isFinite(lv) || !Number.isFinite(lvLater)) continue;
    const start = grid.startCell(lv, s.boat.x, s.boat.z, pathBlocked);
    if (start < 0 || lv < lowerBound(start)) continue;
    const key = `${lv}|${lvLater}|${start}`;
    if (!arrivalAllowed && failed.has(key)) continue;
    const reach = grid.reachFrom(lv, start, pathBlocked);
    // 대기 시각에는 분류나 화면용 free 칸이 필요 없다.
    const near = reach && findBerth({ port, lv, lvLater, grid, reach, pathBlocked, arrivalAllowed, t });
    if (near && Math.hypot(near.x - s.boat.x, near.z - s.boat.z) >= PORT.here) return t;
    if (!arrivalAllowed) failed.add(key);
  }
  return null;
}

/**
 * 해도 카드 갱신용 계산기. 지형은 불변이며 이동 확정 시 모든 판정 메모를 우회한다.
 */
export class PortTravel {
  readonly grid: SeaGrid;
  private cores = new Map<string, { key: string; core: TripCore; t: number; lv: number; lvLater: number; model: TripState['levelAt'] }>();
  private reopens = new Map<string, { key: string; at: number | null; t: number; model: TripState['levelAt'] }>();
  private observedT = new Map<string, number>();

  constructor(
    readonly ports: readonly PortSpec[],
    heightAt: (x: number, z: number) => number,
    limit: number,
    private readonly pathBlocked?: PathBlocked,
    private readonly arrivalAllowed?: BerthAllowed,
    /** A return visit can require a real deck transfer. A beach landing never counts. */
    private readonly returnPoses?: (id:string)=>readonly {x:number;z:number;h:number}[]|undefined,
    /** Ports that permit landing only through a verified ladder. Undefined means
     * the ordinary beach-capable search; an empty list means no approved berth. */
    private readonly ladderPoses?: (id:string)=>readonly {x:number;z:number;h:number}[]|undefined,
  ) {
    this.grid = new SeaGrid(heightAt, limit);
  }

  port(id: string): PortSpec | undefined {
    const all = this.ports.filter((p) => p.id === id);
    return all.length === 1 && validPort(all[0]) ? all[0] : undefined;
  }

  private candidateValid(port: PortSpec, b: Berth, lv: number, lvLater: number, t: number): boolean {
    const y = this.grid.heightOf(b.cell);
    const [px, pz] = closest(b.x, b.z, ...port.root, ...port.end);
    return lv - y >= PORT.needNow && lvLater - y >= PORT.needLater &&
      !this.pathBlocked?.(b.x, b.z, px, pz, lv) &&
      (!this.arrivalAllowed || this.arrivalAllowed(b.x, b.z, b.h, lv, lvLater, t));
  }

  /** Ladder-only islands have a narrow, aligned transfer pose. Searching every
   * 4 m cell with its heading towards the root cannot reliably find it and a
   * 25-hour retry of that search blocks the UI. Test only approved poses,
   * then check that the boat and each destination share navigable water. */
  private ladderPlan(port: PortSpec, s: TripState, poses: readonly {x:number;z:number;h:number}[], fresh: boolean): PortPlan {
    const lv = s.levelAt(s.t), lvLater = s.levelAt(s.t + PORT.laterH);
    const dist = Math.hypot(port.end[0] - s.boat.x, port.end[1] - s.boat.z);
    const candidates = poses.flatMap(({x,z,h}) => {
      if (!this.arrivalAllowed || ![x,z,h].every(Number.isFinite) || !this.grid.contains(x,z) ||
          Math.hypot(x-port.root[0],z-port.root[1]) > PORT.radius) return [];
      const [px,pz] = closest(x,z,...port.root,...port.end);
      const fromPier = Math.hypot(x-px,z-pz);
      if (fromPier <= PORT.clear || fromPier > PORT.beside || this.pathBlocked?.(x,z,px,pz,lv) ||
          !this.arrivalAllowed(x,z,h,lv,lvLater,s.t)) return [];
      return [{x,z,h,fromPier,dist:Math.hypot(x-s.boat.x,z-s.boat.z)}];
    });
    // No speculative minute-by-minute full-region search. A tide refusal is
    // truthful without an unverified future arrival time; retry at a new tide.
    if (!candidates.length) return {ok:false,why:'berth',dist};
    const water = this.grid.reach(lv,s.boat.x,s.boat.z,this.pathBlocked,fresh);
    if (!water) return {ok:false,why:'pool',dist};
    for (const pose of candidates.sort((a,b)=>a.dist-b.dist)) {
      const cell = this.grid.startCell(lv,pose.x,pose.z,this.pathBlocked);
      if (cell < 0 || !water.mark[cell]) continue;
      if (pose.dist < PORT.here) return {ok:false,why:'here',dist:pose.dist};
      return {ok:true,kind:'beside',...pose};
    }
    return {ok:false,why:water.count < water.okTotal * PORT.poolFrac ? 'pool' : 'cut',dist};
  }

  /** fresh면 앞서 셈한 것을 쓰지 않는다([이 항구로 가기]를 누른 순간).
   *  같은 물때 모델에는 같은 levelAt 함수 참조를 넘겨 미리보기 셈을 재사용한다.
   */
  plan(id: string, s: TripState, fresh = false): PortPlan | null {
    const port = this.port(id);
    if (!port || !validState(s, this.grid)) return null;
    const observed = this.observedT.get(id);
    if (observed !== undefined && s.t < observed) {
      this.cores.delete(id);
      this.reopens.delete(id);
    }
    this.observedT.set(id, s.t);
    const why = stateRefusal(s);
    if (why) return { ok: false, why, dist: Math.hypot(port.end[0] - s.boat.x, port.end[1] - s.boat.z) };
    const ladder = this.ladderPoses?.(id);
    if (ladder !== undefined) return this.ladderPlan(port,s,ladder,fresh);
    const lv = s.levelAt(s.t);
    const lvLater = s.levelAt(s.t + PORT.laterH);
    const start = this.grid.startCell(lv, s.boat.x, s.boat.z, this.pathBlocked);
    const cellKey = `${this.grid.colOf(s.boat.x)}|${this.grid.colOf(s.boat.z)}|${start}`;
    // 양쪽 수위와 각 수심 임계값 통과 여부를 모두 본다.
    const key = `${Math.round(lv * 40)}|${Math.round(lvLater * 40)}|${cellKey}|${this.grid.depthKey(lv, PORT.navigable)}|${this.grid.depthKey(lv, PORT.needNow)}|${this.grid.depthKey(lvLater, PORT.needLater)}`;
    let memo = this.cores.get(id);
    const core = memo?.core;
    const changed = memo && (lv !== memo.lv || lvLater !== memo.lvLater || s.t !== memo.t);
    const staleCandidates = core && changed && (
      (core.exactPath && lv !== memo!.lv) ||
      lv < (core.edgeMinLv ?? -Infinity) || lv >= (core.edgeMaxLv ?? Infinity) ||
      (core.near && !this.candidateValid(port, core.near, lv, lvLater, s.t)) ||
      (core.free && core.free.cell !== core.near?.cell && !this.candidateValid(port, core.free, lv, lvLater, s.t)) ||
      // 시간별 하선 조건이 있는 실패 판정은 시각이 바뀌면 다시 구한다.
      (!core.near && !!this.arrivalAllowed)
    );
    if (fresh || memo?.key !== key || memo.model !== s.levelAt || s.t < memo.t || staleCandidates) {
      memo = { key, core: tripCore(port, lv, lvLater, s.boat, this.grid, this.pathBlocked, this.arrivalAllowed, s.t, fresh, start),
        t: s.t, lv, lvLater, model: s.levelAt };
      this.cores.set(id, memo);
    }
    const ordinary=assemble(port, s, memo.core, () => {
      let r = this.reopens.get(id);
      const stale = !r || r.key !== cellKey || r.model !== s.levelAt || s.t < r.t ||
        (r.at === null ? s.t - r.t >= 1 : s.t >= r.at || s.t - r.t >= 1);
      if (fresh || stale) {
        r = { key: cellKey, at: reopenAt(port, s, this.grid, this.pathBlocked, this.arrivalAllowed), t: s.t, model: s.levelAt };
        this.reopens.set(id, r);
      }
      return remainingMinutes(r!.at, s.t);
    });
    // Only refine a successful, connected local arrival. A refusal, an outer
    // anchorage or an invalid berth must preserve the ordinary plan.
    if(!ordinary.ok||ordinary.kind!=='beside'||!this.arrivalAllowed)return ordinary;
    const poses=this.returnPoses?.(id);
    if(!poses?.length)return ordinary;
    const water=this.grid.reachFrom(lv,start,this.pathBlocked);
    for(const {x,z,h} of poses){
      if(![x,z,h].every(Number.isFinite)||Math.hypot(x-port.root[0],z-port.root[1])>PORT.radius)continue;
      const [px,pz]=closest(x,z,...port.root,...port.end),fromPier=Math.hypot(x-px,z-pz);
      const dist=Math.hypot(x-s.boat.x,z-s.boat.z);
      if(fromPier<=PORT.clear||fromPier>PORT.beside||dist<PORT.here||this.pathBlocked?.(x,z,px,pz,lv))continue;
      const cell=this.grid.startCell(lv,x,z,this.pathBlocked);
      if(cell<0||!water?.mark[cell]||!this.arrivalAllowed(x,z,h,lv,lvLater,s.t))continue;
      return {ok:true,kind:'beside',x,z,h,dist,fromPier};
    }
    return ordinary;
  }
}
