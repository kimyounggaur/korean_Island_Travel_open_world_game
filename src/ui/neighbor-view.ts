/** 김포 관찰층의 계산. 좌표는 게임 m, 입력과 충돌 판정은 CSS px다. */
import type { NeighborItem } from '../data/neighbors';
import { clampView, hitTest, toPx, type Bounds, type Hit, type LabelBox, type Limits, type View, type XZ } from './chart-view';

export const NEIGHBOR_GROUP = '@gimpo';
export const NEIGHBOR_RADIUS = 22;
export type NeighborPoint = { id: string; at: XZ };
export function neighborPoints(items: readonly NeighborItem[]): NeighborPoint[] {
  return items.flatMap(({ id, at }) => at ? [{ id, at: [at[0], at[1]] as XZ }] : []);
}

export function neighborCenter(points: readonly NeighborPoint[]): NeighborPoint {
  const mean = (i: number) => points.reduce((n, p) => n + p.at[i], 0) / points.length;
  return { id: NEIGHBOR_GROUP, at: [mean(0), mean(1)] };
}

export function shouldSpread(points: readonly NeighborPoint[], k: number, spread: boolean): boolean {
  for (const [i, a] of points.entries()) {
    for (const b of points.slice(i + 1)) {
      if (Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) * k < (spread ? 44 : 56)) return false;
    }
  }
  return points.length > 0;
}

export function combinedHits(local: Hit[], points: NeighborPoint[], v: View, x: number, y: number): Hit[] {
  const nearby = hitTest(points, v, x, y, NEIGHBOR_RADIUS);
  if (!nearby.length) return local;
  return local.concat(nearby).sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function overlaps(a: LabelBox, b: LabelBox, gap: number): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

/** 나침반·축척·카드를 제외한 가장 큰 연속 사각형. 이미 해도 밖에 있는 도구는 빼지 않는다. */
function freeArea(w: number, h: number, reserved: LabelBox[]): LabelBox | undefined {
  let rooms = [{ x: 12, y: 12, w: w - 24, h: h - 24 }];
  for (const box of reserved) {
    rooms = rooms.flatMap((r) => {
      if (!overlaps(r, box, 0)) return [r];
      const x = box.x + box.w;
      const y = box.y + box.h;
      return [
        { ...r, w: box.x - r.x }, { ...r, x, w: r.x + r.w - x },
        { ...r, h: box.y - r.y }, { ...r, y, h: r.y + r.h - y },
      ].filter((a) => a.w > 64 && a.h > 56);
    });
  }
  return rooms.filter((a) => a.w > 64 && a.h > 56).sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

export interface NeighborFrame {
  w: number; h: number; view: View; bounds: Bounds; limits: Limits; reserved: LabelBox[];
}

export function fitNeighborGroup(points: readonly NeighborPoint[], frame: NeighborFrame): View | null {
  const { w, h, bounds, limits, view, reserved } = frame;
  const room = freeArea(w, h, reserved);
  if (!points.length || !room) return null;
  const xs = points.map((p) => p.at[0]);
  const zs = points.map((p) => p.at[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const kw = (room.w - 64) / Math.max(Math.max(...xs) - Math.min(...xs), 1);
  const kh = (room.h - 56) / Math.max(Math.max(...zs) - Math.min(...zs), 1);
  const target = points.length === 1 ? Math.max(view.k, w / 4500) : Math.min(kw, kh);
  let k = Math.min(limits.max, Math.max(limits.min, target));
  for (let i = 0; i <= 4; i++) {
    const v = clampView({ k, ox: room.x + room.w / 2 - cx * k, oz: room.y + room.h / 2 - cz * k }, bounds, w, h, limits);
    if (points.every((p) => {
      const [x, y] = toPx(v, ...p.at);
      return x >= room.x && y >= room.y && x <= room.x + room.w && y <= room.y + room.h;
    })) return v;
    k = Math.max(limits.min, k * .9);
  }
  return null;
}

/** 다른 이름을 열 때 사용자가 정한 배율과 이동을 지킨다. 가려지면 가장 가까운 빈자리까지만 민다. */
export function revealNeighbor(at: readonly [number, number], frame: NeighborFrame): View {
  const { w, h, bounds, limits, view, reserved } = frame;
  const [x, y] = toPx(view, ...at);
  const dot = { x: x - 12, y: y - 12, w: 24, h: 24 };
  if (x >= 12 && y >= 12 && x <= w - 12 && y <= h - 12 && !reserved.some((r) => overlaps(dot, r, 0))) return view;
  const room = freeArea(w, h, reserved);
  if (!room) return view;
  const dx = Math.max(room.x + 22, Math.min(x, room.x + room.w - 22)) - x;
  const dy = Math.max(room.y + 22, Math.min(y, room.y + room.h - 22)) - y;
  return clampView({ ...view, ox: view.ox + dx, oz: view.oz + dy }, bounds, w, h, limits);
}

export interface NeighborLabel extends LabelBox { id: string }

/** 모임 이름표만 여덟 자리가 모두 막히면 이 거리(픽셀)의 열두 방향을 더 찾는다. 짧은 선으로 점과 이어진다. */
const GROUP_FAR_STEPS = [72, 90, 108];

/** 실제 단추 크기를 기준으로 우·좌·상·하·대각선 순으로 배치한다. 놓을 수 없는 이름은 목록에 남는다. */
export function placeNeighborLabels(reqs: NeighborLabel[], w: number, h: number, reserved: LabelBox[]): NeighborLabel[] {
  const boxes: NeighborLabel[] = [];
  const occupied = [...reserved, ...reqs.map(({ x, y }) => ({ x: x - 22, y: y - 22, w: 44, h: 44 }))];
  for (const req of reqs) {
    const { x, y } = req;
    const px = x - req.w / 2, py = y - req.h / 2;
    const l = x - req.w - 26, r = x + 26, t = y - req.h - 26, b = y + 26;
    const spots: [number, number][] = [[r, py], [l, py], [px, t], [px, b], [r, t], [l, t], [r, b], [l, b]];
    if (req.id === NEIGHBOR_GROUP) {
      for (const d of GROUP_FAR_STEPS) {
        for (let deg = 0; deg < 360; deg += 30) {
          const a = (deg * Math.PI) / 180;
          spots.push([x + Math.cos(a) * d - req.w / 2, y + Math.sin(a) * d - req.h / 2]);
        }
      }
    }
    for (const [left, top] of spots) {
      const box = { ...req, x: left, y: top };
      if (left < 4 || top < 4 || left + box.w > w - 4 || top + box.h > h - 4) continue;
      if (occupied.some((other) => overlaps(other, box, 4))) continue;
      boxes.push(box);
      occupied.push(box);
      break;
    }
  }
  return boxes;
}
