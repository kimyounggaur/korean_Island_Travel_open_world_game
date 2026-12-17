import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { polygonCentroid } from '../../scripts/lib/chart';
import { signedDistance } from '../world/terrain-gen';
import type { Outline, Vec2 } from '../world/outline';
import { CHART_LIMIT, EMPTY_CHART, isProposal, loadChart, validateChart, type ChartFile } from './incheon-chart';
import { FACTS } from './island-facts';
import { loadRegistry, type RegistryFile, type RegistryIsland } from './island-registry';

const isl = (id: string, o: Partial<RegistryIsland> = {}): RegistryIsland => ({
  id,
  name: `섬${id}`,
  people: '무인',
  sigungu: '옹진군',
  eupmyeon: null,
  mgmt: '미지정',
  linked: null,
  ferry: null,
  region: null,
  grade: 4,
  why: 'unassigned',
  reviewed: false,
  hasPoint: true,
  ...o,
});
const reg = (islands: RegistryIsland[]): RegistryFile => ({ format: 'iiv-island-registry', version: 1, asOf: '2026년 12월', islands });
const chart = (islands: unknown[]): unknown => ({ format: 'iiv-incheon-chart', version: 1, unit: 'game-m', islands });

describe('해도 자리 형식', () => {
  it('바른 자리는 통과하고, 명부와의 짝도 맞는다', () => {
    const r = reg([isl('A'), isl('B'), isl('C', { people: '유인', hasPoint: false })]);
    expect(validateChart(chart([{ id: 'A', x: 10, z: -20 }, { id: 'B', x: -5, z: 0 }]), r)).toEqual([]);
    expect(validateChart(chart([]))).toEqual([]);
  });

  it('정수가 아니거나 범위를 벗어나면 막는다', () => {
    const bad = (o: unknown) => validateChart(o).join(' ');
    expect(bad(chart([{ id: 'A', x: 1.5, z: 0 }]))).toContain('정수');
    expect(bad(chart([{ id: 'A', x: 0, z: '3' }]))).toContain('정수');
    expect(bad(chart([{ id: 'A', x: CHART_LIMIT + 1, z: 0 }]))).toContain('범위');
    expect(bad(chart([{ id: 'A', x: 0, z: -CHART_LIMIT - 1 }]))).toContain('범위');
  });

  it('위도·경도 같은 다른 항목, 겹친 ID, 형식 오류를 막는다', () => {
    const bad = (o: unknown) => validateChart(o).join(' ');
    expect(bad(chart([{ id: 'A', x: 1, z: 2, lat: 3 }]))).toContain('id, x, z만');
    expect(bad(chart([{ id: 'A', x: 1, z: 2, 위도: 3 }]))).toContain('id, x, z만');
    expect(bad(chart([{ id: 'A', x: 1, z: 2 }, { id: 'A', x: 3, z: 4 }]))).toContain('겹칩니다');
    expect(bad(chart([{ id: '', x: 1, z: 2 }]))).toContain('id가 비었습니다');
    expect(bad({ format: 'x', version: 2, unit: 'm', islands: [] })).toMatch(/format.*version.*unit/s);
    expect(bad({ ...(chart([]) as object), islands: 3 })).toContain('목록이 아닙니다');
    expect(bad(null)).toContain('객체가 아닙니다');
    expect(bad(chart([{ id: '2026-12-16', x: 1, z: 2 }]))).toContain('실제 날짜');
  });

  it('명부와 맞지 않으면 막는다: 명부에 없는 섬, 점이 없다던 섬, 빠진 섬', () => {
    const r = reg([isl('A'), isl('B', { hasPoint: false })]);
    const msg = validateChart(chart([{ id: 'Z', x: 0, z: 0 }, { id: 'B', x: 1, z: 1 }]), r).join(' ');
    expect(msg).toContain('명부에 없는 섬입니다: Z');
    expect(msg).toContain('대표점이 없다고 한 섬에 자리가 있습니다: B');
    expect(msg).toContain('자리가 빠졌습니다: A');
  });

  it('형식이 틀리면 빈 자리로 대신하고 경고한다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadChart(undefined, { format: 'x' })).toEqual(EMPTY_CHART);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('제안 자리(p: true): 대표점이 없는 섬에 지형 자료로 대략 정한 자리', () => {
  const r = reg([isl('A'), isl('B', { people: '유인', hasPoint: false }), isl('C', { hasPoint: false })]);
  const bad = (o: unknown, rr?: RegistryFile) => validateChart(o, rr).join(' ');

  it('대표점이 없는 섬에 p: true를 붙인 자리는 통과하고, isProposal이 제안으로 가린다', () => {
    const j = chart([{ id: 'A', x: 1, z: 2 }, { id: 'B', p: true, x: 30, z: -40 }]);
    expect(validateChart(j, r)).toEqual([]);
    expect(isProposal({ p: true })).toBe(true);
    expect(isProposal({})).toBe(false);
    expect(loadChart(r, j).islands).toHaveLength(2);
  });

  it('p는 true만 쓴다: false나 문자열이면 막고, 다른 항목(위도 같은 것)이 더 있으면 p가 있어도 막는다', () => {
    expect(bad(chart([{ id: 'B', p: false, x: 1, z: 2 }]))).toContain('p는 true여야 합니다');
    expect(bad(chart([{ id: 'B', p: 'true', x: 1, z: 2 }]))).toContain('p는 true여야 합니다');
    expect(bad(chart([{ id: 'B', p: true, x: 1, z: 2, lat: 3 }]))).toContain('id, x, z만');
    expect(bad(chart([{ id: 'B', p: true, x: 1.5, z: 2 }]))).toContain('정수');
  });

  it('공식 대표점이 있는 섬에 p를 붙이면 막는다', () => {
    expect(bad(chart([{ id: 'A', p: true, x: 1, z: 2 }, { id: 'B', p: true, x: 3, z: 4 }]), r)).toContain('공식 대표점이 있는 섬에는 제안 표시(p)를 둘 수 없습니다: A');
  });

  it('대표점이 없는 섬의 자리에 p가 없으면 막고, 제안이면 p를 붙이라고 알린다. 자리가 빠진 공식 섬도 막는다', () => {
    const msg = bad(chart([{ id: 'C', x: 1, z: 2 }]), r);
    expect(msg).toContain('대표점이 없다고 한 섬에 자리가 있습니다: C');
    expect(msg).toContain('p: true');
    expect(msg).toContain('대표점이 있는 섬의 자리가 빠졌습니다: A');
  });
});

describe('저장소의 해도 자리 파일', () => {
  const regFile = loadRegistry();
  const j = JSON.parse(readFileSync('src/data/incheon-chart.json', 'utf8')) as ChartFile;

  it('검사를 통과하고, 공식 자리는 대표점이 있는 섬과 정확히 짝이 맞으며 제안 자리는 덕적도·소야도·문갑도뿐이다', () => {
    expect(validateChart(j, regFile)).toEqual([]);
    const withPoint = regFile.islands.filter((s) => s.hasPoint).length;
    const official = j.islands.filter((s) => !isProposal(s));
    const proposals = j.islands.filter(isProposal);
    expect(official.length).toBe(withPoint);
    expect(withPoint).toBeGreaterThan(0);
    expect(loadChart(regFile).islands.length).toBe(withPoint + proposals.length);
    // 제안 자리는 대표점이 없는 섬 가운데 지형 자료(윤곽 파일)를 딴 세 섬뿐이다
    const names = proposals.map((s) => regFile.islands.find((i) => i.id === s.id)?.name).sort();
    expect(names).toEqual(['덕적도', '문갑도', '소야도']);
    for (const s of proposals) expect(regFile.islands.find((i) => i.id === s.id)?.hasPoint, s.id).toBe(false);
  });

  it('제안 자리는 덕적도 권역 윤곽의 섬 안쪽에 있다(해도의 틀과 덕적도 권역의 틀이 같다는 뜻)', () => {
    // 해도의 틀(대이작도 권역 원점, 게임 m = 실제 m × 0.25)에서 덕적도 권역 틀(실제 m)로: 서쪽 11,800 m, 북쪽 6,500 m 옮김
    const toLocal = (x: number, z: number): Vec2 => [x * 4 + 11800, z * 4 + 6500];
    const o = JSON.parse(readFileSync('assets/terrain/deokjeok.outline.json', 'utf8')) as Outline;
    const inside = (id: string, islandName: string, minMeters: number): void => {
      const c = j.islands.find((s) => s.id === id);
      const isl = o.islands.find((i) => i.name === islandName);
      expect(c, islandName).toBeTruthy();
      expect(isl, islandName).toBeTruthy();
      if (!c || !isl) return;
      expect(isProposal(c), islandName).toBe(true);
      const [lx, lz] = toLocal(c.x, c.z);
      expect(signedDistance(isl.outline, lx, lz), `${islandName}의 제안 자리가 해안에서 안쪽으로`).toBeGreaterThan(minMeters);
    };
    inside('287201008', '덕적도', 1000);
    inside('287201009', '소야도', 400);
    inside('287201010', '문갑도', 500);
  });

  it('공식 대표점이 있는 선미도·먹도의 점이 새 덕적도 권역 윤곽 안에 든다(해도와 지형 자료가 같은 틀이라는 증거)', () => {
    const o = JSON.parse(readFileSync('assets/terrain/deokjeok.outline.json', 'utf8')) as Outline;
    for (const [id, name] of [['인천-옹진-10-14', '선미도'], ['인천-옹진-09-16', '먹도']] as const) {
      const c = j.islands.find((s) => s.id === id);
      const isl = o.islands.find((i) => i.name === name);
      expect(c, name).toBeTruthy();
      expect(isl, name).toBeTruthy();
      if (!c || !isl) continue;
      expect(isProposal(c), name).toBe(false);
      expect(signedDistance(isl.outline, c.x * 4 + 11800, c.z * 4 + 6500), `${name}의 공식 대표점`).toBeGreaterThan(20);
    }
  });

  it('실제 위도·경도, 원점, 실제 날짜가 없다(AGENT_RULES 10)', () => {
    const text = readFileSync('src/data/incheon-chart.json', 'utf8');
    expect(text).not.toMatch(/\d+\.\d{3,}/);
    expect(text).not.toMatch(/lat|lon|위도|경도|origin|원점/i);
    expect(text).not.toMatch(/\b20\d{2}[-./]\d{1,2}[-./]\d{1,2}\b/);
  });

  it('지금 바다의 세 섬은 지금 윤곽의 섬 가운데와 300 게임 m 안에서 맞고, 네모 안에 있다', () => {
    const terrain = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as { size: number; scale: number };
    const outline = JSON.parse(readFileSync('assets/terrain/ijak.outline.json', 'utf8')) as { islands: Array<{ name: string; outline: Array<[number, number]> }> };
    const half = terrain.size / 2;
    for (const card of ['daeijak', 'soijak', 'seungbong'] as const) {
      const f = FACTS[card];
      const s = j.islands.find((x) => x.id === f.registryId);
      const o = outline.islands.find((x) => x.name === f.name);
      expect(s, f.name).toBeTruthy();
      expect(o, f.name).toBeTruthy();
      if (!s || !o) continue;
      const c = polygonCentroid(o.outline);
      expect(Math.hypot(s.x - c.x * terrain.scale, s.z - c.z * terrain.scale), f.name).toBeLessThan(300);
      expect(Math.abs(s.x), f.name).toBeLessThanOrEqual(half);
      expect(Math.abs(s.z), f.name).toBeLessThanOrEqual(half);
    }
  });

  it('섬들이 한 점에 모여 있지 않고 인천 전체에 퍼져 있다(범위가 1만 게임 m 이상)', () => {
    const xs = j.islands.map((s) => s.x);
    const zs = j.islands.map((s) => s.z);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(10000);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(5000);
  });
});
