import { describe, expect, it } from 'vitest';
import { assignNames, nameStatus, type NamedPoint } from './terrain-names';
import { circleForTest } from './testing/shapes';

const A = { id: 'c1', points: circleForTest(500, 60) };
const B = { id: 'c2', points: circleForTest(300, 40, 1500, 0) };
const pt = (id: string, x: number, z: number): NamedPoint => ({ id, name: `이름${id}`, x, z });

describe('assignNames — 대표점으로 섬 이름 붙이기', () => {
  it('윤곽 안의 점은 그 섬(inside), 둘레 가까이의 점은 가장 가까운 섬(near), 먼 점은 못 붙은 점이다', () => {
    const r = assignNames([A, B], [pt('a', 100, 100), pt('b', 700, 0), pt('c', 1500, 50), pt('d', 3000, 3000)]);
    expect(r.byIsland.get('c1')?.map((m) => [m.id, m.relation])).toEqual([
      ['a', 'inside'],
      ['b', 'near'],
    ]);
    expect(r.byIsland.get('c1')?.[1].distance).toBeGreaterThan(190);
    expect(r.byIsland.get('c1')?.[1].distance).toBeLessThan(210);
    expect(r.byIsland.get('c2')?.map((m) => [m.id, m.relation, m.distance])).toEqual([['c', 'inside', 0]]);
    expect(r.unmatched.map((p) => p.id)).toEqual(['d']);
  });

  it('붙은 이름에는 대표점 자신의 자리(m)가 0.1 m로 반올림되어 따라온다(작은 섬을 손으로 놓을 때 쓴다)', () => {
    const r = assignNames([A, B], [pt('b', 700.04, -12.36)]);
    const m = r.byIsland.get('c1')?.[0];
    expect([m?.x, m?.z]).toEqual([700, -12.4]);
  });

  it('nearDistance를 줄이면 둘레 가까이의 점도 못 붙는다', () => {
    const r = assignNames([A, B], [pt('b', 700, 0)], { nearDistance: 100 });
    expect(r.byIsland.size).toBe(0);
    expect(r.unmatched.length).toBe(1);
  });

  it('한 섬에 점이 둘 이상이면 several, 하나면 one, 없으면 none', () => {
    const r = assignNames([A, B], [pt('a', 0, 0), pt('b', 50, 50), pt('c', 1500, 0)]);
    expect(nameStatus(r.byIsland.get('c1'))).toBe('several');
    expect(nameStatus(r.byIsland.get('c2'))).toBe('one');
    expect(nameStatus(undefined)).toBe('none');
    expect(nameStatus([])).toBe('none');
  });

  it('섬 안의 섬(호수 속 작은 섬)에서는 안쪽 작은 섬이 먼저다', () => {
    const outer = { id: 'big', points: circleForTest(1000, 80) };
    const islet = { id: 'islet', points: circleForTest(150, 40, 200, 0) };
    const r = assignNames([outer, islet], [pt('x', 200, 0), pt('y', -400, 0)]);
    expect(r.byIsland.get('islet')?.map((m) => m.id)).toEqual(['x']);
    expect(r.byIsland.get('big')?.map((m) => m.id)).toEqual(['y']);
  });

  it('섬도 점도 없으면 빈 결과다', () => {
    expect(assignNames([], []).byIsland.size).toBe(0);
    expect(assignNames([], [pt('a', 0, 0)]).unmatched.length).toBe(1);
  });
});
