import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toGamePlaces, type Places } from '../world/places';
import { MAPT, buildMapSpec, fmtLevel } from './map-sheet';
import { CELL, mapAspect } from './sea-map';

const ijak = JSON.parse(readFileSync('assets/terrain/ijak.places.json', 'utf8')) as Places;
const gp = toGamePlaces(ijak, 0.25);
const BARS = [
  { id: 'pul-deung', name: '풀등', x: -72.5, z: 272.5 },
  { id: 'mokseom-road', name: '목섬 바닷길', x: 768.75, z: -344.25 },
];

describe('해도 글', () => {
  it('물 높이는 부호를 붙인 소수 한 자리', () => {
    expect(fmtLevel(1.234)).toBe('+1.2');
    expect(fmtLevel(-3.449)).toBe('−3.4');
    expect(fmtLevel(0)).toBe('+0.0');
    expect(fmtLevel(-0.04)).toBe('+0.0');
    expect(fmtLevel(3.38)).toBe('+3.4');
  });

  it('지금 물때 문장: 빠지는 중·차오르는 중·멈춘 때', () => {
    expect(MAPT.now(1.2, -0.5)).toBe('지금 물 높이 +1.2 m · 물이 빠지는 중');
    expect(MAPT.now(-2.2, 0.3)).toBe('지금 물 높이 −2.2 m · 물이 차오르는 중');
    expect(MAPT.now(0, 0)).toContain('멈춘');
  });

  it('범례는 다섯 종류가 서로 다른 칸이고, 실제 해도가 아니라는 말이 있다', () => {
    expect(new Set(MAPT.legend.map((l) => l.cls)).size).toBe(5);
    expect(MAPT.legend.map((l) => l.cls).sort()).toEqual([CELL.deep, CELL.mid, CELL.shoal, CELL.sand, CELL.land]);
    expect(MAPT.note).toContain('실제 해도가 아니');
    expect(MAPT.note).toContain('게임 m');
  });
});

describe('해도 자료 만들기', () => {
  it('장소 파일이 없으면 지형 가운데 일대를 보인다', () => {
    const spec = buildMapSpec(null, [], 2500);
    expect(spec.bounds.x1 - spec.bounds.x0).toBeCloseTo(1500);
    expect(spec.labels).toEqual([]);
    expect(spec.spots).toEqual([]);
  });

  it('대이작도 권역: 이름 5개, 선착장 4곳, 관측 지점 3곳, 모래톱 2곳', () => {
    const spec = buildMapSpec(gp, BARS, 2500);
    expect(spec.labels.map((l) => l.name).sort()).toEqual(['대이작도', '목섬', '소이작도', '승봉도', '풀등']);
    expect(spec.labels.find((l) => l.name === '풀등')?.kind).toBe('bar');
    expect(spec.labels.find((l) => l.name === '승봉도')?.kind).toBe('island');
    expect(spec.piers.length).toBe(4);
    expect(spec.spots.length).toBe(3);
    expect(spec.bars.length).toBe(2);
  });

  it('범위 안에 이름·선착장 두 끝·관측 지점·모래톱·카드 구역이 모두 들어온다', () => {
    const spec = buildMapSpec(gp, BARS, 2500);
    const b = spec.bounds;
    const inside = (x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
    for (const l of spec.labels) expect(inside(l.x, l.z), l.name).toBe(true);
    for (const p of spec.piers) {
      expect(inside(p.x0, p.z0)).toBe(true);
      expect(inside(p.x1, p.z1)).toBe(true);
    }
    for (const s of spec.spots) expect(inside(s.x, s.z), s.name).toBe(true);
    for (const x of spec.bars) expect(inside(x.x, x.z), x.name).toBe(true);
    for (const c of gp.cards ?? []) for (const [x, z] of c.poly) expect(inside(x, z), c.id).toBe(true);
    // 권역(±1250 m) 안쪽이고, 가로로 긴 지도 비율
    expect(b.x0).toBeGreaterThan(-1250 - 1);
    expect(b.x1).toBeLessThan(1250 + 1);
    expect(mapAspect(b)).toBeGreaterThanOrEqual(0.5);
    expect(mapAspect(b)).toBeLessThanOrEqual(1);
  });

  it('선착장은 뭍 쪽 끝에서 방위 방향으로 길이만큼 뻗는다(북은 −z)', () => {
    const spec = buildMapSpec(gp, [], 2500);
    const north = gp.piers.find((p) => p.dirDeg === 0);
    expect(north).toBeTruthy();
    const i = gp.piers.findIndex((p) => p.id === north?.id);
    const p = spec.piers[i];
    expect(p.x1).toBeCloseTo(p.x0, 6);
    expect(p.z1).toBeCloseTo(p.z0 - (north?.len ?? 0), 6);
    // 모든 선착장의 길이가 장소 파일의 길이와 같다
    gp.piers.forEach((q, k) => expect(Math.hypot(spec.piers[k].x1 - spec.piers[k].x0, spec.piers[k].z1 - spec.piers[k].z0)).toBeCloseTo(q.len, 6));
  });

  it('게임 좌표만 쓴다: 이름표가 실제 m(×4)가 아니라 게임 m이다', () => {
    const spec = buildMapSpec(gp, BARS, 2500);
    const pul = spec.labels.find((l) => l.name === '풀등');
    expect(pul?.x).toBeCloseTo(-72.5);
    expect(pul?.z).toBeCloseTo(272.5);
  });
});
