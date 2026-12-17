/**
 * 섬 후보에 이름 붙이기(설계 05의 A-2 3번): 공식 대표점(이름 있는 점) → 섬 후보.
 * 점이 어느 섬 윤곽 '안'에 있으면 그 섬이고(inside), 어느 윤곽에도 안 들면 둘레에서 nearDistance(m) 안의 가장 가까운 섬이다(near).
 * 한 섬에 점이 둘 이상이면 'several'이라서 사람이 가려야 한다(붙어 있는 섬이거나 대표점이 모자란 경우).
 * 점도, 결과도 m 좌표뿐이다(원점 중심, 동쪽 +x, 남쪽 +z). 위도·경도는 호출하는 쪽에서 m로 바꿔 넘긴다(AGENT_RULES 10).
 */
import { distanceToRing, pointInRing, ringArea, type Pt } from './coast';

export interface NamedPoint {
  id: string;
  name: string;
  x: number;
  z: number;
}

export interface NameMatch {
  id: string;
  name: string;
  relation: 'inside' | 'near';
  /** 윤곽 둘레까지의 거리(m). 안에 있으면 0 */
  distance: number;
  /** 대표점 자신의 자리(m, 원점 중심 좌표). 지형 자료로는 알아볼 수 없는 작은 섬(목섬 같은 곳)을 손으로 놓을 때 쓴다 */
  x: number;
  z: number;
}

export type NameStatus = 'one' | 'several' | 'none';

export interface NameAssignment {
  byIsland: Map<string, NameMatch[]>;
  /** 어느 섬에도 못 붙은 점 */
  unmatched: NamedPoint[];
}

export function nameStatus(matches: readonly NameMatch[] | undefined): NameStatus {
  const n = matches?.length ?? 0;
  return n === 0 ? 'none' : n === 1 ? 'one' : 'several';
}

export function assignNames(islands: readonly { id: string; points: readonly Pt[] }[], named: readonly NamedPoint[], options: { nearDistance?: number } = {}): NameAssignment {
  const near = options.nearDistance ?? 400;
  const byIsland = new Map<string, NameMatch[]>();
  const unmatched: NamedPoint[] = [];
  const areaOf = new Map(islands.map((i) => [i.id, Math.abs(ringArea(i.points as Pt[]))]));
  for (const p of named) {
    // 안에 든 섬(겹쳐 있으면 가장 작은 것)
    let target: { id: string; relation: 'inside' | 'near'; distance: number } | null = null;
    for (const isl of islands) {
      if (!pointInRing(p.x, p.z, isl.points as Pt[])) continue;
      if (!target || (areaOf.get(isl.id) ?? 0) < (areaOf.get(target.id) ?? 0)) target = { id: isl.id, relation: 'inside', distance: 0 };
    }
    if (!target) {
      for (const isl of islands) {
        const d = distanceToRing(p.x, p.z, isl.points as Pt[]);
        if (d <= near && (!target || d < target.distance)) target = { id: isl.id, relation: 'near', distance: d };
      }
    }
    if (!target) {
      unmatched.push(p);
      continue;
    }
    const list = byIsland.get(target.id) ?? [];
    list.push({ id: p.id, name: p.name, relation: target.relation, distance: Math.round(target.distance * 10) / 10, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
    byIsland.set(target.id, list);
  }
  for (const list of byIsland.values()) list.sort((a, b) => (a.relation === b.relation ? a.distance - b.distance : a.relation === 'inside' ? -1 : 1));
  return { byIsland, unmatched };
}
