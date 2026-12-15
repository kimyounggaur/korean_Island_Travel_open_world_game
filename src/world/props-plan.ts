/**
 * 섬 위의 꾸밈(나무, 선착장)을 어디에 놓을지 정하는 순수 계산. 화면 그리기(three)와 떨어져 있어 시험하기 쉽다.
 * 0단계 시안(docs/prototype/물때시안.html)의 buildWorld 방식을 옮겼다.
 */
import { bearingDir, headingFromBearing, type Pier } from './places';

export interface TreeSpec {
  /** 게임 좌표 */
  x: number;
  y: number;
  z: number;
  /** 가로(x, z) 배율과 세로 배율 */
  sx: number;
  sy: number;
  /** 0~1: 잎 색 밝기 흔들림 */
  shade: number;
}

export interface TreeOptions {
  /** 게임 좌표 한 변 */
  size: number;
  /** 게임 좌표 = 실제 m × scale */
  scale: number;
  seed?: number;
  /** 심을 수 있는 가장 많은 그루 수(설계서: 400 이하) */
  max?: number;
  attempts?: number;
  /** 땅 높이 범위(m) */
  minH?: number;
  maxH?: number;
  /** 실제 12 m 앞뒤 높이 차의 합 한도(m) */
  maxSlope?: number;
}

export const TREE_MAX = 400;

/**
 * 나무 심을 자리. hAt은 '게임 좌표'의 땅 높이.
 * 시안과 같이 시드가 같은 난수로 뽑고, 높이 6~40 m이며 경사가 완만한 곳만 받는다.
 */
export function planTrees(hAt: (x: number, z: number) => number, o: TreeOptions): TreeSpec[] {
  const max = Math.min(o.max ?? TREE_MAX, TREE_MAX);
  const attempts = o.attempts ?? 60000;
  const minH = o.minH ?? 6;
  const maxH = o.maxH ?? 40;
  const maxSlope = o.maxSlope ?? 4.5;
  const step = 12 * o.scale;
  let seed = o.seed ?? 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const out: TreeSpec[] = [];
  for (let i = 0; i < attempts && out.length < max; i++) {
    const x = (rnd() - 0.5) * o.size;
    const z = (rnd() - 0.5) * o.size;
    const h = hAt(x, z);
    if (h < minH || h > maxH) continue;
    const slope = Math.abs(hAt(x + step, z) - h) + Math.abs(hAt(x, z + step) - h);
    if (slope > maxSlope) continue;
    const k = 0.8 + rnd() * 0.6;
    out.push({ x, y: h - 0.3, z, sx: k, sy: k * (0.9 + rnd() * 0.4), shade: rnd() });
  }
  return out;
}

export const DECK_Y = 4.9;
export const DECK_W = 3;
export const POST_SIDE = 1.3;
export const POSTS_PER_SIDE = 12;

export interface PierPlan {
  id: string;
  /** 널판 가운데 자리(게임 좌표) */
  cx: number;
  cz: number;
  /** 널판 길이(게임 m)와 Y축 회전(라디안) */
  len: number;
  yaw: number;
  posts: { x: number; z: number; base: number; height: number }[];
}

/** 게임 좌표로 바뀐 선착장 하나를 널판 한 장과 기둥 24개로 풀어 놓는다. 기둥 밑은 바닥에 닿는다. */
export function planPier(p: Pier, hAt: (x: number, z: number) => number): PierPlan {
  const [dx, dz] = bearingDir(p.dirDeg);
  const px = -dz; // 옆쪽 방향
  const pz = dx;
  const posts: PierPlan['posts'] = [];
  for (let i = 0; i < POSTS_PER_SIDE; i++) {
    const t = (p.len * i) / (POSTS_PER_SIDE - 1);
    for (const s of [-POST_SIDE, POST_SIDE]) {
      const x = p.x + dx * t + px * s;
      const z = p.z + dz * t + pz * s;
      const base = hAt(x, z);
      posts.push({ x, z, base, height: Math.max(0.2, DECK_Y - 0.1 - base) });
    }
  }
  return { id: p.id, cx: p.x + (dx * p.len) / 2, cz: p.z + (dz * p.len) / 2, len: p.len, yaw: headingFromBearing(p.dirDeg), posts };
}
