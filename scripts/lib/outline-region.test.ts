import { describe, expect, it } from 'vitest';
import { validateOutline } from '../../src/world/outline';
import { OutlineBuildError, PENDING_MARK, peakOf, stringifyOutline } from './outline-from-dem';
import { DEOKJEOK_ISLANDS, DEOKJEOK_SPEC, buildRegionOutline, type RegionBuildSpec, type RegionIslandSpec } from './outline-region';
import type { CandidatesFile } from './terrain-run';
import { circleForTest } from './testing/shapes';

// 시험용 가짜 후보: 실제 좌표가 아닌, 원점 중심 16 km 상자 안의 둥근 섬들이다.
type Cand = CandidatesFile['islands'][number];
type PeakC = Cand['peaks'][number];

const r1 = (v: number) => Math.round(v * 10) / 10;

function cand(id: string, names: { id: string; name: string }[], R: number, cx: number, cz: number, peaks: PeakC[] = [], o: { clipped?: boolean; ring?: [number, number][] } = {}): Cand {
  const ring = o.ring ?? circleForTest(R, 48, cx, cz).map((p): [number, number] => [r1(p[0]), r1(p[1])]);
  return {
    id,
    nameStatus: names.length === 0 ? 'none' : 'one',
    names: names.map((n) => ({ ...n, relation: 'inside' as const, distance: 0, x: cx, z: cz })),
    areaM2: Math.round(Math.PI * R * R),
    landAreaM2: Math.round(Math.PI * R * R),
    perimeterM: Math.round(2 * Math.PI * R),
    centroid: { x: cx, z: cz },
    bbox: { minX: cx - R, maxX: cx + R, minZ: cz - R, maxZ: cz + R },
    maxElevation: peaks.length ? Math.max(...peaks.map((p) => p.elevation)) : null,
    maxAt: peaks.length ? { x: peaks[0].x, z: peaks[0].z } : null,
    clipped: o.clipped ?? false,
    rawPoints: 48,
    areaErrorPct: 0,
    outline: ring,
    peaks,
    holes: [],
  };
}

const peak = (x: number, z: number, elevation: number): PeakC => ({ x, z, elevation, height: r1(elevation / 3), radius: 900, power: 1.4 });

function file(islands: Cand[], level = 3): CandidatesFile {
  return {
    format: 'iiv-terrain-candidates',
    version: 1,
    region: 'deokjeok',
    size: 16000,
    step: 10,
    level,
    source: '시험용 가짜 자료',
    note: '시험',
    grid: { n: 1601, missing: 0, min: 0, max: 300 },
    dropped: { islands: 0, totalAreaM2: 0, largestAreaM2: 0, holes: 0 },
    unmatchedNames: [],
    islands,
  };
}

/** 덕적도 권역 표(DEOKJEOK_SPEC)에 맞는 가짜 후보 모음 */
function fakeDeokjeok(o: { drop?: string; clip?: string } = {}): CandidatesFile {
  const defs: Cand[] = [
    cand('c1', [], 2500, -1400, -1200, [peak(-2810, -2520, 300), peak(-500, -500, 150)]),
    cand('c2', [], 1100, -3300, 5500, [peak(-3650, 5600, 270)]),
    cand('c3', [], 1000, 3700, 1500, [peak(3210, 940, 150)]),
    cand('c4', [{ id: '인천-옹진-10-14', name: '선미도' }], 720, -4300, -6300, [peak(-4300, -6300, 200)]),
    cand('c5', [{ id: '인천-옹진-09-16', name: '먹도' }], 280, -6200, -2500, [peak(-6200, -2500, 75)]),
    // 상자 동쪽 가장자리에 걸려 잘린 소이작도 조각
    cand('c6', [], 400, 7500, 4760, [peak(7600, 4760, 60)], { clipped: true }),
    cand('c7', [{ id: '인천-옹진-09-17', name: '벌안(벌도)' }], 125, 7000, -5000, [peak(7000, -5000, 41)]),
    // 이름도 설명도 없는 작은 섬
    cand('c8', [], 150, 5000, -6000, []),
  ];
  return file(defs.filter((d) => d.id !== o.drop).map((d) => (d.id === o.clip ? { ...d, clipped: true } : d)));
}

const BASE: Omit<RegionIslandSpec, 'id' | 'name' | 'find' | 'areaKm2'> = { registryId: null, beachTop: 2.6, beachWidth: 300, coastRise: 60, roughness: 0.18, inland: 4, viewOnly: false };
const spec = (s: Partial<RegionIslandSpec> & Pick<RegionIslandSpec, 'id' | 'name' | 'find' | 'areaKm2'>): RegionIslandSpec => ({ ...BASE, ...s });
const region = (islands: RegionIslandSpec[], extra: Partial<RegionBuildSpec> = {}): RegionBuildSpec => ({
  name: '시험 권역',
  seabed: { depth: -9.2, noise: 1.1, noiseScale: 1100, noiseOffset: [1, 2] },
  islands,
  skip: [],
  notesTail: '시험용 끝말.',
  ...extra,
});

describe('buildRegionOutline: 덕적도 권역 표', () => {
  it('가짜 후보에서 윤곽 파일(형식 검사 통과)을 만든다', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const o = r.outline;
    expect(validateOutline(o)).toEqual([]);
    expect(o.format).toBe('iiv-outline');
    expect(o.name).toBe('덕적도 권역');
    expect(o.size).toBe(16000);
    expect(o.islands.map((i) => i.id)).toEqual(['deokjeokdo', 'soyado', 'mungapdo', 'seonmido', 'meokdo']);
    expect(o.islands.map((i) => i.name)).toEqual(['덕적도', '소야도', '문갑도', '선미도', '먹도']);
    expect(o.sandbars).toEqual([]);
  });

  it('찾는 길이 둘이다: 윤곽 안의 자리(덕적도·소야도·문갑도)와 공식 번호(선미도·먹도)', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const by = Object.fromEntries(r.info.islands.map((i) => [i.id, i.candidate]));
    expect(by).toEqual({ deokjeokdo: 'c1', mungapdo: 'c2', soyado: 'c3', seonmido: 'c4', meokdo: 'c5' });
  });

  it('후보에서 윤곽과 봉우리를 옮긴다: 봉우리 높이는 (실제 − 12 m) ÷ 3', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const deok = r.outline.islands[0];
    expect(deok.outline).toHaveLength(48);
    expect(deok.peaks).toHaveLength(2);
    expect(deok.peaks[0].height).toBe(96); // (300 − 12) ÷ 3
    expect(deok.peaks[0]).toEqual(peakOf(peak(-2810, -2520, 300)));
    expect(deok.beachTop).toBe(2.6);
    expect(deok.inland).toBe(4);
  });

  it('notes에 출처와 저작권 표시, 다듬기 전이라는 말, 땅 높이, 이 권역에 없는 것이 들어 있다', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const n = r.outline.notes ?? '';
    expect(n).toContain('코페르니쿠스 지형에서 따서 사람이 다듬음');
    expect(n).toContain('Copernicus WorldDEM-30');
    expect(n).toContain('DLR e.V.');
    expect(n).toContain('Airbus Defence and Space');
    expect(n).toContain(PENDING_MARK);
    expect(n).toContain('땅 높이 3 m');
    expect(n).not.toContain('{level}');
    expect(n).toContain('모래톱과 바닷길은 아직 없다');
  });

  it('바다에서 보는 섬(초안)은 문갑도·선미도·먹도이다', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    expect([...r.info.viewOnlyIds].sort()).toEqual(['meokdo', 'mungapdo', 'seonmido']);
  });

  it('넣지 않은 후보와 이유를 알린다: 잘린 조각, 다른 권역의 섬, 설명 없는 작은 섬', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const un = Object.fromEntries(r.info.unused.map((u) => [u.candidate, u.reason]));
    expect(Object.keys(un).sort()).toEqual(['c6', 'c7', 'c8']);
    expect(un.c6).toContain('소이작도');
    expect(un.c7).toContain('대이작도 권역');
    expect(un.c8).toContain('권역 설명에 없는');
    expect(r.report.some((l) => l.includes('넣지 않은 후보 c7'))).toBe(true);
  });

  it('권역 한 변 16000 m 밖으로 나온 점이 없고, 위도·경도나 실제 날짜가 없다', () => {
    const r = buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC);
    const json = stringifyOutline(r.outline);
    expect(json).not.toMatch(/"(lat|lon|latitude|longitude)"/i);
    expect(json).not.toMatch(/20\d\d[-./]\d\d[-./]\d\d/);
    for (const isl of r.outline.islands) for (const p of isl.outline) expect(Math.max(Math.abs(p[0]), Math.abs(p[1]))).toBeLessThanOrEqual(8000);
  });

  it('같은 입력이면 같은 결과가 나온다(되풀이 가능)', () => {
    const a = stringifyOutline(buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC).outline);
    const b = stringifyOutline(buildRegionOutline(fakeDeokjeok(), DEOKJEOK_SPEC).outline);
    expect(a).toBe(b);
  });
});

describe('buildRegionOutline: 맞지 않을 때는 이유를 한국어로 알리고 멈춘다', () => {
  it('섬에 맞는 후보가 없으면 그 섬 이름을 말한다', () => {
    expect(() => buildRegionOutline(fakeDeokjeok({ drop: 'c2' }), DEOKJEOK_SPEC)).toThrowError(/문갑도.*맞는 섬 후보가 없습니다/);
  });

  it('공식 번호의 후보가 없을 때도 마찬가지다', () => {
    expect(() => buildRegionOutline(fakeDeokjeok({ drop: 'c4' }), DEOKJEOK_SPEC)).toThrowError(/선미도.*인천-옹진-10-14/);
  });

  it('쓸 섬의 윤곽이 상자 가장자리에서 잘렸으면 멈춘다', () => {
    expect(() => buildRegionOutline(fakeDeokjeok({ clip: 'c3' }), DEOKJEOK_SPEC)).toThrowError(/소야도.*잘렸습니다/);
  });

  it('후보의 넓이가 기대 범위 밖이면 엉뚱한 후보일 수 있다고 알린다', () => {
    const s = region([spec({ id: 'a', name: '가', find: { inside: [-1400, -1200] }, areaKm2: [1, 5] })]);
    expect(() => buildRegionOutline(fakeDeokjeok(), s)).toThrowError(/가.*c1.*기대 범위/);
  });

  it('한 자리에 후보가 둘이면 좁혀 달라고 알린다', () => {
    const two = file([cand('c1', [], 1000, 0, 0), cand('c2', [], 500, 0, 0)]);
    const s = region([spec({ id: 'a', name: '가', find: { inside: [10, 10] }, areaKm2: [0.5, 5] })]);
    expect(() => buildRegionOutline(two, s)).toThrowError(/가.*2개.*c1, c2/);
  });

  it('같은 후보를 두 섬에 짝지으면 멈춘다', () => {
    const one = file([cand('c1', [], 1000, 0, 0)]);
    const s = region([spec({ id: 'a', name: '가', find: { inside: [10, 10] }, areaKm2: [1, 5] }), spec({ id: 'b', name: '나', find: { inside: [-10, 20] }, areaKm2: [1, 5] })]);
    expect(() => buildRegionOutline(one, s)).toThrowError(/c1.*함께 짝지어졌습니다/);
  });

  it('스스로 겹치는 윤곽은 받지 않는다', () => {
    const bow: [number, number][] = [
      [0, 0],
      [1000, 1000],
      [1000, 0],
      [0, 1000],
    ];
    const bad = file([cand('c1', [], 700, 500, 500, [], { ring: bow })]);
    const s = region([spec({ id: 'a', name: '가', find: { inside: [100, 450] }, areaKm2: [0, 5] })]);
    expect(() => buildRegionOutline(bad, s)).toThrowError(/가.*스스로 겹칩니다/);
  });

  it('두 섬이 100 m 안으로 붙어 있으면 멈춘다', () => {
    const near = file([cand('c1', [], 1000, 0, 0), cand('c2', [], 500, 1550, 0)]); // 둘레 사이 50 m
    const s = region([spec({ id: 'a', name: '가', find: { inside: [0, 0] }, areaKm2: [1, 5] }), spec({ id: 'b', name: '나', find: { inside: [1550, 0] }, areaKm2: [0.5, 5] })]);
    expect(() => buildRegionOutline(near, s)).toThrowError(/가과 나.*가깝습니다/);
  });

  it('붙은 간격 기준은 권역 표에서 바꿀 수 있다', () => {
    const near = file([cand('c1', [], 1000, 0, 0), cand('c2', [], 500, 1550, 0)]);
    const s = region([spec({ id: 'a', name: '가', find: { inside: [0, 0] }, areaKm2: [1, 5] }), spec({ id: 'b', name: '나', find: { inside: [1550, 0] }, areaKm2: [0.5, 5] })], { minGapM: 20 });
    expect(buildRegionOutline(near, s).outline.islands).toHaveLength(2);
  });

  it('형식 검사를 못 넘는 윤곽(권역 밖 점)은 만들지 않는다', () => {
    const out = file([cand('c1', [], 1000, 7900, 0)]); // 점이 ±8000 m를 넘는다
    const s = region([spec({ id: 'a', name: '가', find: { inside: [7900, 0] }, areaKm2: [1, 5] })]);
    expect(() => buildRegionOutline(out, s)).toThrowError(OutlineBuildError);
    expect(() => buildRegionOutline(out, s)).toThrowError(/형식 검사/);
  });
});

describe('덕적도 권역 표(DEOKJEOK_SPEC) 자체', () => {
  it('섬 id는 영문 소문자·붙임표이고 겹치지 않으며, 이름은 한국어이다', () => {
    const ids = DEOKJEOK_ISLANDS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of DEOKJEOK_ISLANDS) {
      expect(i.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(i.name).toMatch(/^[가-힣()]+$/);
    }
  });

  it('덕적도·소야도는 내리는 섬, 문갑도·선미도·먹도는 바다에서 보는 섬(초안)이다', () => {
    const view = Object.fromEntries(DEOKJEOK_ISLANDS.map((i) => [i.name, i.viewOnly]));
    expect(view).toEqual({ 덕적도: false, 소야도: false, 문갑도: true, 선미도: true, 먹도: true });
  });

  it('섬 명부 번호가 있고, 넓이 범위와 해변·평지 값이 알맞다', () => {
    for (const i of DEOKJEOK_ISLANDS) {
      expect(i.registryId).toBeTruthy();
      expect(i.areaKm2[0]).toBeGreaterThan(0);
      expect(i.areaKm2[1]).toBeGreaterThan(i.areaKm2[0]);
      expect(i.beachTop).toBeGreaterThan(2);
      expect(i.inland).toBeGreaterThanOrEqual(4); // 안쪽 평지는 해변 위쪽보다 낮아지지 않게(대이작도 권역과 같은 규칙)
      expect(i.beachWidth).toBeGreaterThan(100);
    }
  });

  it('찾는 자리는 상자 안(±8000 m)에 있고, 넣지 않을 후보마다 이유가 적혀 있다', () => {
    for (const i of DEOKJEOK_ISLANDS) if ('inside' in i.find) for (const v of i.find.inside) expect(Math.abs(v)).toBeLessThan(8000);
    expect(DEOKJEOK_SPEC.skip.length).toBeGreaterThanOrEqual(2);
    for (const s of DEOKJEOK_SPEC.skip) expect(s.reason.length).toBeGreaterThan(10);
  });

  it('바다 밑 깊이는 대이작도 권역과 같은 깊이의 모형 값이고 무늬만 다르다', () => {
    expect(DEOKJEOK_SPEC.seabed.depth).toBe(-9.2);
    expect(DEOKJEOK_SPEC.seabed.noiseOffset).not.toEqual([5.2, 2.4]);
  });
});
