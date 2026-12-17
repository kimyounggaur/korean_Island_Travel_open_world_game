import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bandMesh, HORIZON_FORMAT, loadHorizon, MAX_LAYERS, parseHorizon, validateHorizon, type HorizonData } from './horizon-data';

const zeros = (n = 36): number[] => new Array<number>(n).fill(0);
const hs = (set: Record<number, number>, n = 36): number[] => {
  const a = zeros(n);
  for (const [k, v] of Object.entries(set)) a[Number(k)] = v;
  return a;
};
/** 방위 10도 간격 36칸짜리 정상 파일 */
const good = (over: Partial<HorizonData> & Record<string, unknown> = {}): HorizonData => ({
  format: HORIZON_FORMAT,
  version: 1,
  notes: '시험용 설명(코페르니쿠스)',
  ring: 2200,
  step: 10,
  layers: [
    { name: '먼 섬', h: hs({ 1: 3, 3: 1.5 }) },
    { name: '가까운 섬', h: hs({ 0: 10 }) },
  ],
  ...over,
});

describe('validateHorizon', () => {
  it('정상 파일은 문제가 없다', () => {
    expect(validateHorizon(good())).toEqual([]);
    expect(parseHorizon(good()).layers).toHaveLength(2);
  });

  it('객체가 아니면 거절한다', () => {
    expect(validateHorizon(null)).not.toEqual([]);
    expect(validateHorizon([])).not.toEqual([]);
    expect(validateHorizon('x')).not.toEqual([]);
  });

  it('허용하지 않은 항목(위도·경도 등)이 있으면 거절한다: 게임 값만 적을 수 있다', () => {
    expect(validateHorizon(good({ lat: 37.1 })).join(' ')).toMatch(/lat/);
    expect(validateHorizon(good({ origin: { lon: 126 } })).join(' ')).toMatch(/origin/);
    const f = good();
    (f.layers[0] as unknown as Record<string, unknown>).lon = 126;
    expect(validateHorizon(f).join(' ')).toMatch(/lon/);
  });

  it('format·version·notes·ring·step을 확인한다', () => {
    expect(validateHorizon(good({ format: 'x' as never })).join(' ')).toMatch(/format/);
    expect(validateHorizon(good({ version: 2 as never })).join(' ')).toMatch(/version/);
    expect(validateHorizon(good({ notes: ' ' })).join(' ')).toMatch(/notes/);
    expect(validateHorizon(good({ ring: 50 })).join(' ')).toMatch(/ring/);
    expect(validateHorizon(good({ ring: Number.NaN })).join(' ')).toMatch(/ring/);
    expect(validateHorizon(good({ step: 7 })).join(' ')).toMatch(/step/);
    expect(validateHorizon(good({ step: 0 })).join(' ')).toMatch(/step/);
    expect(validateHorizon(good({ step: 20 })).join(' ')).toMatch(/step/);
    expect(validateHorizon(good({ step: 0.5, layers: [{ name: 'a', h: zeros(720) }] }))).toEqual([]);
  });

  it('층 수와 높이 목록의 길이·값 범위를 확인한다', () => {
    expect(validateHorizon(good({ layers: [] })).join(' ')).toMatch(/layers/);
    const many = Array.from({ length: MAX_LAYERS + 1 }, (_, k) => ({ name: `층${k}`, h: zeros() }));
    expect(validateHorizon(good({ layers: many })).join(' ')).toMatch(/layers/);
    expect(validateHorizon(good({ layers: [{ name: 'a', h: zeros(35) }] })).join(' ')).toMatch(/길이는 36/);
    expect(validateHorizon(good({ layers: [{ name: 'a', h: hs({ 1: -1 }) }] })).join(' ')).toMatch(/h에/);
    expect(validateHorizon(good({ layers: [{ name: 'a', h: hs({ 1: Number.NaN }) }] })).join(' ')).toMatch(/h에/);
    // 기준 반지름의 1/4(= 550)보다 높으면 잘못된 파일이다
    expect(validateHorizon(good({ layers: [{ name: 'a', h: hs({ 1: 551 }) }] })).join(' ')).toMatch(/h에/);
    expect(validateHorizon(good({ layers: [{ name: 'a', h: hs({ 1: 550 }) }] }))).toEqual([]);
    expect(validateHorizon(good({ layers: [{ name: '', h: zeros() }] })).join(' ')).toMatch(/name/);
  });

  it('parseHorizon은 잘못된 파일이면 던진다', () => {
    expect(() => parseHorizon(good({ step: 7 }))).toThrow(/step/);
  });
});

describe('bandMesh', () => {
  it('방위 0은 북(−z), 90은 동(+x), 180은 남(+z), 270은 서(−x)에 놓인다', () => {
    const m = bandMesh([5, 6, 7, 8], 90, 100, 1, -8);
    const at = (j: number) => ({ bx: m.positions[j * 6], by: m.positions[j * 6 + 1], bz: m.positions[j * 6 + 2], ty: m.positions[j * 6 + 4] });
    expect(at(0).bx).toBeCloseTo(0, 4);
    expect(at(0).bz).toBeCloseTo(-100, 4);
    expect(at(1).bx).toBeCloseTo(100, 4);
    expect(at(1).bz).toBeCloseTo(0, 4);
    expect(at(2).bx).toBeCloseTo(0, 4);
    expect(at(2).bz).toBeCloseTo(100, 4);
    expect(at(3).bx).toBeCloseTo(-100, 4);
    expect(at(3).bz).toBeCloseTo(0, 4);
    expect([at(0).ty, at(1).ty, at(2).ty, at(3).ty]).toEqual([5, 6, 7, 8]);
    expect(at(0).by).toBe(-8);
  });

  it('삼각형은 방위 칸 수의 2배이고, 마지막 칸이 처음과 이어진다', () => {
    const n = 720;
    const m = bandMesh(new Array(n).fill(2), 0.5, 2200, 1, -8);
    expect(m.triangles).toBe(1440);
    expect(m.positions.length).toBe(n * 6);
    expect(m.tops.length).toBe(n * 2);
    expect(m.indices.length).toBe(1440 * 3);
    expect(Math.max(...m.indices)).toBe(n * 2 - 1);
    // 마지막 칸(719)의 사각형은 0번 칸의 꼭짓점(0, 1)을 쓴다
    const last = Array.from(m.indices.slice(719 * 6, 720 * 6));
    expect(last).toContain(0);
    expect(last).toContain(1);
  });

  it('높이는 비율(heightScale)을 곱하고, 꼭대기 값은 0이어도 0이 되지 않게 한다', () => {
    const m = bandMesh([0, 10, 0, 4], 90, 100, 0.5, -8);
    expect(m.positions[1 * 6 + 4]).toBe(5);
    expect(m.positions[3 * 6 + 4]).toBe(2);
    expect(m.positions[0 * 6 + 4]).toBe(0);
    expect(m.tops[0]).toBeGreaterThan(0);
    expect(m.tops[2]).toBe(5);
    expect(m.tops[3]).toBe(5);
  });

  it('방위 칸 수와 간격이 360도를 채우지 않으면 던진다', () => {
    expect(() => bandMesh([1, 2, 3], 90, 100, 1, -8)).toThrow(/360/);
    expect(() => bandMesh([1, 2], 180, 100, 1, -8)).toThrow(/360/);
  });
});

describe('loadHorizon', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const stub = (res: unknown): ReturnType<typeof vi.fn> => {
    const f = vi.fn(async () => res);
    vi.stubGlobal('fetch', f);
    return f;
  };

  it('정상 파일을 읽는다(주소는 base + .horizon.json)', async () => {
    const f = stub({ ok: true, json: async () => good() });
    const d = await loadHorizon('/terrain/ijak');
    expect(d?.layers).toHaveLength(2);
    expect(f).toHaveBeenCalledWith('/terrain/ijak.horizon.json');
  });

  it('파일이 없거나(404), JSON이 아니거나, 통신이 실패하면 null이다', async () => {
    stub({ ok: false, json: async () => ({}) });
    expect(await loadHorizon('/terrain/x')).toBeNull();
    stub({ ok: true, json: async () => Promise.reject(new Error('not json')) });
    expect(await loadHorizon('/terrain/x')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await loadHorizon('/terrain/x')).toBeNull();
  });

  it('형식이 잘못된 파일은 경고하고 null이다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    stub({ ok: true, json: async () => good({ step: 7 }) });
    expect(await loadHorizon('/terrain/x')).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

describe('public/terrain/ijak.horizon.json(도구가 만든 실제 파일)', () => {
  const text = readFileSync('public/terrain/ijak.horizon.json', 'utf8');
  const f = JSON.parse(text) as HorizonData;

  it('형식 검사를 통과한다', () => {
    expect(validateHorizon(f)).toEqual([]);
  });

  it('게임 값만 있다: 위도·경도·실제 날짜가 없고, 출처 표기가 있다', () => {
    expect(text).not.toMatch(/"lat"|"lon"|"lng"|latitude|longitude/i);
    expect(text).not.toMatch(/20\d\d-\d\d-\d\d/);
    expect(f.notes).toContain('코페르니쿠스');
    expect(f.notes).toContain('Copernicus');
  });

  it('두 겹(먼 섬 → 가까운 섬)이고, 방위 0.5도 간격 720칸이다', () => {
    expect(f.layers.map((l) => l.name)).toEqual(['먼 섬', '가까운 섬']);
    expect(f.step).toBe(0.5);
    for (const l of f.layers) expect(l.h).toHaveLength(720);
  });

  it('먼 섬이 실제로 있고(0이 아닌 칸), 너무 높지 않다(낮은 띠)', () => {
    for (const l of f.layers) {
      expect(l.h.filter((v) => v > 0).length).toBeGreaterThan(20);
      expect(Math.max(...l.h)).toBeLessThan(80);
    }
  });

  it('삼각형은 두 겹 합쳐 1만 개 안이다(설계 05의 A-3)', () => {
    const tri = f.layers.reduce((s, l) => s + bandMesh(l.h, f.step, f.ring, 1, -8).triangles, 0);
    expect(tri).toBeLessThanOrEqual(10_000);
  });
});
