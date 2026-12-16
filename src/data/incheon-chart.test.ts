import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { polygonCentroid } from '../../scripts/lib/chart';
import { CHART_LIMIT, EMPTY_CHART, loadChart, validateChart, type ChartFile } from './incheon-chart';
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

describe('저장소의 해도 자리 파일', () => {
  const regFile = loadRegistry();
  const j = JSON.parse(readFileSync('src/data/incheon-chart.json', 'utf8')) as ChartFile;

  it('검사를 통과하고, 대표점이 있는 섬과 정확히 짝이 맞는다', () => {
    expect(validateChart(j, regFile)).toEqual([]);
    const withPoint = regFile.islands.filter((s) => s.hasPoint).length;
    expect(j.islands.length).toBe(withPoint);
    expect(loadChart(regFile).islands.length).toBe(withPoint);
    expect(withPoint).toBeGreaterThan(0);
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
