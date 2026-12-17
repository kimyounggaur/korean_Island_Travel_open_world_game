import { describe, expect, it } from 'vitest';
import { IJAK, PRACTICE, type RegionSpec } from '../data/regions';
import type { CardZone, Places } from '../world/places';
import { ChartVisits, chartRecordState, visitStampId, type VisitFrame } from './chart-records';
import { Journal } from './journal';
import { StampBook } from './stamps';
import { MemoryStore } from './store';

const poly = (left: number): CardZone['poly'] => [[left, 0], [left + 10, 0], [left + 10, 10], [left, 10]];
const card = (id: string, left: number): CardZone => ({ id, range: 7, poly: poly(left) });
const gp: Places = {
  format: 'iiv-places', version: 1, start: { x: 0, z: 0, heading: 0 },
  piers: [], viewpoints: [], labels: [],
  cards: [card('daeijak', 0), card('daeijak', 5), card('soijak', 20), card('seungbong', 40), card('pul-deung', 60), card('unknown', 80)],
  noLanding: [{ id: 'protected', name: '보호구역', margin: 0, poly: poly(42) }],
};
const frame = (x: number, patch: Partial<VisitFrame> = {}): VisitFrame => ({ mode: 'walk', x, z: 5, lv: 2, clock: '12:00', blocked: false, ...patch });
const stamp = (id: string) => ({ id, title: id, clock: '12:00', level: 2 });
const photo = (vp: string, slot: 'low' | 'high' | 'free') => ({ vp, slot, blob: new Blob(['x']), clock: '12:00', level: 2, t: 1 });

function tracker(region: RegionSpec | null = IJAK, heightAt: (x: number, z: number) => number = () => 2) {
  const stamps = new StampBook();
  return { stamps, visits: new ChartVisits(region, gp, heightAt, stamps) };
}

describe('실제 섬 방문 도장', () => {
  it('카드 주변 범위와 배 위는 제외하고, 걸어서 마른 다각형 안으로 들어가면 한 번만 찍는다', () => {
    const { visits, stamps } = tracker();
    expect(visits.update(frame(-1))).toEqual([]);
    expect(visits.update(frame(8, { mode: 'boat' }))).toEqual([]);
    expect(visits.update(frame(8))).toEqual([{ id: 'visit-ijak-daeijak', title: '대이작도 방문', clock: '12:00', level: 2 }]);
    expect(visits.update(frame(11))).toEqual([]);
    expect(visits.update(frame(18))).toEqual([]);
    expect(visits.update(frame(9))).toEqual([]);
    expect(stamps.all()).toHaveLength(1);
  });
  it('수면 아래, 보호구역, 물때 탐방로, 허용되지 않은 카드 및 건너뛰기는 방문이 아니다', () => {
    const { visits, stamps } = tracker(IJAK, (x) => x < 10 ? 1 : 2);
    expect(visits.update(frame(5))).toEqual([]);
    expect(visits.update(frame(44))).toEqual([]);
    expect(visits.update(frame(65))).toEqual([]);
    expect(visits.update(frame(85))).toEqual([]);
    expect(visits.update(frame(25, { blocked: true }))).toEqual([]);
    expect(visits.update(frame(25))).toEqual([]); // 같은 자리에서 놓침/건너뛰기 종료만으로 진입하지 않는다.
    expect(stamps.all()).toEqual([]);
    visits.update(frame(35));
    expect(visits.update(frame(25)).map((s) => s.id)).toEqual([visitStampId('ijak', 'soijak')]);
  });
  it('기록을 지워도 구역 안에서는 다시 찍지 않고, 겹치는 같은 id 구역도 유지하며 실제 재진입이 필요하다', () => {
    const { visits, stamps } = tracker();
    visits.update(frame(3));
    stamps.clear();
    expect(visits.update(frame(3))).toEqual([]);
    expect(visits.update(frame(12))).toEqual([]);
    expect(stamps.all()).toEqual([]);
    visits.update(frame(16));
    expect(visits.update(frame(12)).map((s) => s.id)).toEqual(['visit-ijak-daeijak']);
    stamps.clear();
    visits.update(frame(12, { mode: 'boat' }));
    expect(visits.update(frame(12)).map((s) => s.id)).toEqual(['visit-ijak-daeijak']);
  });
  it('다른 권역 또는 정보가 없는 권역에서 대이작도 방문을 만들지 않는다', () => {
    for (const region of [PRACTICE, null]) {
      const { visits, stamps } = tracker(region);
      expect(visits.update(frame(8))).toEqual([]);
      expect(stamps.all()).toEqual([]);
    }
  });
});

describe('해도 기록 상태는 실제 항해록의 파생값', () => {
  it('사진 슬롯, 일반 방문 도장, 이미 저장된 발견 도장을 각각 반영하고 지우면 모두 비운다', async () => {
    const stamps = new StampBook();
    const j = new Journal(new MemoryStore(), stamps, () => {});
    await j.init();
    const spots = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'free' }];
    await j.addPhoto(photo('a', 'low'));
    await j.addPhoto(photo('b', 'high'));
    await j.addPhoto(photo('c', 'low'));
    await j.addPhoto(photo('c', 'high'));
    await j.addPhoto(photo('free', 'free'));
    stamps.add(stamp('pair-free'));
    stamps.add(stamp('bar-top'));
    stamps.add(stamp('road-found'));
    stamps.add(stamp(visitStampId(IJAK.id, 'daeijak')));
    stamps.add(stamp(visitStampId(IJAK.id, 'mokseom-road'))); // 입력 데이터에 있어도 ③은 일반 방문이 아니다.
    const state = chartRecordState(j, IJAK, spots);
    expect([...state.spots]).toEqual([['a', 'low'], ['b', 'high'], ['c', 'both']]);
    expect(state.visited).toEqual(new Set(['daeijak', '대이작도']));
    expect(state.bars).toEqual(new Set(['pul-deung', '풀등', 'mokseom-road', '목섬 바닷길']));
    expect(state.registryVisited).toEqual(new Set(['287201019']));
    // 다른 권역에서 현재 위치의 방문/발견으로 표기하지 않는다. 등록된 방문은 인천 전체 명부에 남는다.
    expect(chartRecordState(j, PRACTICE, []).visited.size).toBe(0);
    expect(chartRecordState(j, PRACTICE, []).bars.size).toBe(0);
    expect(chartRecordState(j, PRACTICE, []).registryVisited).toEqual(state.registryVisited);
    await j.clearAll();
    expect(chartRecordState(j, IJAK, spots)).toEqual(chartRecordState(null, IJAK, []));
  });
  it('의도하지 않은 권역 및 카드 조합의 도장 id는 방문으로 표시하지 않는다', () => {
    const stamps = new StampBook();
    const j = new Journal(new MemoryStore(), stamps, () => {});
    stamps.add(stamp(visitStampId('practice', 'daeijak')));
    stamps.add(stamp(visitStampId('ijak', 'unknown')));
    expect(chartRecordState(j, IJAK, []).visited.size).toBe(0);
    expect(chartRecordState(j, IJAK, []).registryVisited.size).toBe(0);
  });
});
