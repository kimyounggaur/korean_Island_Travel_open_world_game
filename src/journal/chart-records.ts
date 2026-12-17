/** 해도의 기록 상태를 항해록에서 바로 읽고, 실제 걷기 진입에서만 새 섬 방문을 기록한다. */
import { IJAK, REGIONS, type RegionSpec } from '../data/regions';
import { STAMP_T } from '../ui/texts';
import { distToPoly, isNoLanding, type CardZone, type Places } from '../world/places';
import type { Journal } from './journal';
import type { Stamp, StampBook } from './stamps';

export type SpotRecordState = 'low' | 'high' | 'both';

export interface ChartRecordState {
  spots: Map<string, SpotRecordState>;
  visited: Set<string>;
  bars: Set<string>;
  registryVisited: Set<string>;
}

export const visitStampId = (regionId: string, cardId: string): string => `visit-${regionId}-${cardId}`;

/** 기존 도장과 사진을 복제 저장하지 않는다. 사진 짝은 반드시 현재 슬롯을 읽는다. */
export function chartRecordState(journal: Journal | null, region: RegionSpec | null, spots: readonly { id: string }[]): ChartRecordState {
  const state: ChartRecordState = { spots: new Map(), visited: new Set(), bars: new Set(), registryVisited: new Set() };
  if (!journal) return state;
  for (const spot of spots) {
    const { low, high } = journal.pair(spot.id);
    if (low || high) state.spots.set(spot.id, low && high ? 'both' : low ? 'low' : 'high');
  }
  const stamps = journal.stamps;
  const regions: readonly RegionSpec[] = region ? [...REGIONS.filter((r) => r.id !== region.id), region] : REGIONS;
  for (const r of regions) {
    for (const card of r.cards) {
      if (card.kind !== 'island' || card.grade !== 1 || !stamps.has(visitStampId(r.id, card.id))) continue;
      if (r.id === region?.id) {
        state.visited.add(card.id);
        state.visited.add(card.name);
      }
      if (card.registryId !== null) state.registryVisited.add(card.registryId);
    }
  }
  // 이전 도장은 권역 번호가 없고 대이작도 장소 이름으로 저장되어 있다. 다른 권역의 방문으로 확대 해석하지 않는다.
  if (region?.id === IJAK.id) {
    if (stamps.has('bar-found') || stamps.has('bar-top')) {
      state.bars.add('pul-deung');
      state.bars.add(IJAK.tide.bar);
    }
    if (stamps.has('road-found')) {
      state.bars.add('mokseom-road');
      state.bars.add(IJAK.tide.road);
    }
  }
  return state;
}

export interface VisitFrame {
  mode: 'boat' | 'walk';
  x: number;
  z: number;
  lv: number;
  clock: string;
  /** 시간 건너뛰기 또는 놓침 중인 상태. 이때는 방문 도장을 만들지 않는다. */
  blocked: boolean;
}

interface VisitZone {
  zone: CardZone;
  name: string;
  bounds: [number, number, number, number];
}

/** CardZone.range가 아닌 다각형을 사용한다. 도장 삭제와 별개로 마지막 걷기 구역을 추적한다. */
export class ChartVisits {
  private readonly zones: VisitZone[] = [];
  private inside = new Set<string>();

  constructor(
    private readonly region: RegionSpec | null,
    private readonly gp: Places | null,
    private readonly heightAt: (x: number, z: number) => number,
    private readonly stamps: StampBook,
  ) {
    for (const zone of gp?.cards ?? []) {
      const card = region?.cards.find((c) => c.id === zone.id && c.kind === 'island' && c.grade === 1);
      if (!card || zone.poly.length < 3) continue;
      const bounds: VisitZone['bounds'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, z] of zone.poly) {
        bounds[0] = Math.min(bounds[0], x);
        bounds[1] = Math.min(bounds[1], z);
        bounds[2] = Math.max(bounds[2], x);
        bounds[3] = Math.max(bounds[3], z);
      }
      this.zones.push({ zone, name: card.name, bounds });
    }
  }

  update(frame: VisitFrame): readonly Stamp[] {
    const { mode, x, z, lv, clock, blocked } = frame;
    if (mode !== 'walk') {
      this.inside.clear();
      return [];
    }
    if (!this.region || !Number.isFinite(x) || !Number.isFinite(z)) return [];
    const now = new Set<string>();
    const arrivals: VisitZone[] = [];
    for (const v of this.zones) {
      const [x0, z0, x1, z1] = v.bounds;
      if (now.has(v.zone.id) || x < x0 || x > x1 || z < z0 || z > z1 || distToPoly(v.zone.poly, x, z) !== 0) continue;
      now.add(v.zone.id);
      if (!this.inside.has(v.zone.id)) arrivals.push(v);
    }
    // 유효하지 않은 진입도 위치 전이에는 반영한다. 같은 자리에 서서 물이나 상태만 바뀌어도 새 진입은 아니다.
    this.inside = now;
    if (!arrivals.length || blocked || !Number.isFinite(lv) || isNoLanding(this.gp?.noLanding, x, z)) return [];
    const h = this.heightAt(x, z);
    if (!Number.isFinite(h) || h < lv) return [];
    const earned: Stamp[] = [];
    for (const { zone, name } of arrivals) {
      const s: Stamp = { id: visitStampId(this.region.id, zone.id), title: STAMP_T.visit(name), clock, level: lv };
      if (this.stamps.add(s)) earned.push(s);
    }
    return earned;
  }
}
