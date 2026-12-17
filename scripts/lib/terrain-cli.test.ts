import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { project, unproject, type LatLon } from './chart';
import { HELP, runCli } from './terrain-cli';
import type { CandidatesFile } from './terrain-run';
import { decodePngRgba } from './testing/png-decode';
import { makeTestTiff } from './testing/geotiff-writer';

// 시험용 원점: 한국 바다 범위(대표점 CSV 검사)의 안이지만 섬이 없는 바다 한가운데의 가상 위치다(게임의 실제 권역과 상관없다).
const O: LatLon = { lat: 33.123457, lon: 124.654321 };
const LEAK = ['33.1234', '124.6543', '33.123457', '124.654321'];

/** 시험 지형: 큰 섬(R 1200, 가운데 봉우리 120 m)과 동북쪽 작은 섬(R 500). 바다는 0 m(진짜 DEM처럼) */
const ramp = (d: number): number => Math.max(0, Math.min(10, d / 5));
const terrain = (x: number, z: number): number => {
  const r1 = Math.hypot(x, z);
  const r2 = Math.hypot(x - 3000, z + 2000);
  return Math.max(ramp(1200 - r1) + 120 * Math.max(0, 1 - r1 / 500), ramp(500 - r2));
};

/** 큰 섬 위에 봉우리가 셋(가운데 130 m, 동북쪽 약 100 m, 서남쪽 약 70 m)인 시험 지형 */
const bump = (x: number, z: number, cx: number, cz: number, h: number): number => h * Math.max(0, 1 - Math.hypot(x - cx, z - cz) / 260);
const terrain3 = (x: number, z: number): number => terrain(x, z) + bump(x, z, 700, -500, 90) + bump(x, z, -650, 400, 60);

function tileBytes(origin: LatLon, opts: { projected?: boolean; fn?: (x: number, z: number) => number } = {}): Uint8Array {
  const f = opts.fn ?? terrain;
  const cell = 0.00025;
  const half = 240; // 칸 수: 원점이 가운데 칸에 오고, 한 변이 약 13 km
  const N = half * 2 + 1;
  const values = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const q = project({ lat: origin.lat + (half - j) * cell, lon: origin.lon + (i - half) * cell }, origin);
      values[j * N + i] = f(q.x, q.z);
    }
  }
  const geo = opts.projected
    ? { x0: 500000, y0: 3500000, dx: 30, dy: -30, pixelIsPoint: false, projected: true }
    : { x0: origin.lon - half * cell, y0: origin.lat + half * cell, dx: cell, dy: -cell, pixelIsPoint: true };
  return makeTestTiff({ width: N, height: N, values, tile: 64, deflate: true, predictor: true, geo });
}

let root: string;
const logs: string[] = [];
const errs: string[] = [];
const io = () => ({ cwd: root, log: (l: string) => logs.push(l), err: (l: string) => errs.push(l) });
const reset = (): void => {
  logs.length = 0;
  errs.length = 0;
};

function project1(x: number, z: number): { lat: string; lon: string } {
  const ll = unproject({ x, z }, O);
  return { lat: ll.lat.toFixed(7), lon: ll.lon.toFixed(7) };
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'iiv-terrain-'));
  mkdirSync(join(root, 'data', 'geo', 'raw', 'dem-test'), { recursive: true });
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  writeFileSync(join(root, 'data', 'geo', 'raw', 'regions.json'), JSON.stringify({ ijak: { lat: O.lat, lon: O.lon } }));
  writeFileSync(join(root, 'data', 'geo', 'raw', 'dem-test', 'synthetic.tif'), tileBytes(O));
  // 봉우리 셋인 타일은 dem-* 폴더 밖에 두어 자동 찾기에 섞이지 않게 하고 --tile로만 쓴다
  mkdirSync(join(root, 'data', 'geo', 'raw', 'extra'), { recursive: true });
  writeFileSync(join(root, 'data', 'geo', 'raw', 'extra', 'three-peaks.tif'), tileBytes(O, { fn: terrain3 }));
  // 대표점: A1 큰 섬 안, A2 작은 섬 둘레 가까이(바깥 150 m쯤), A3 상자 밖, A4 상자 안이지만 섬에서 먼 곳
  const rows = [
    ['A1', ...Object.values(project1(100, 100))],
    ['A2', ...Object.values(project1(3000 + 650 * Math.cos(Math.PI / 4), -2000 - 650 * Math.sin(Math.PI / 4)))],
    ['A3', ...Object.values(project1(20000, 0))],
    ['A4', ...Object.values(project1(-4500, 4500))],
  ];
  writeFileSync(join(root, 'data', 'geo', 'raw', '인천섬_197개_자료현황.csv'), ['섬_ID,위도,경도', ...rows.map((r) => r.join(','))].join('\n') + '\n');
  writeFileSync(
    join(root, 'src', 'data', 'island-registry.json'),
    JSON.stringify({ islands: [{ id: 'A1', name: '가짜큰섬' }, { id: 'A2', name: '가짜작은섬' }, { id: 'A4', name: '가짜먼점' }] }),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('npm run geo:terrain (runCli) — 가짜 타일로 처음부터 끝까지', () => {
  it('결과 네 파일을 data/geo/raw/terrain/ijak/에 쓰고, 섬 둘을 큰 순서로 찾는다', () => {
    reset();
    const code = runCli(['--size', '10000', '--cell', '20'], io());
    expect(errs).toEqual([]);
    expect(code).toBe(0);
    const dir = join(root, 'data', 'geo', 'raw', 'terrain', 'ijak');
    expect(readdirSync(dir).sort()).toEqual(['candidates.json', 'grid.f32', 'grid.json', 'preview.png']);

    const c = JSON.parse(readFileSync(join(dir, 'candidates.json'), 'utf8')) as CandidatesFile;
    expect([c.format, c.version, c.region, c.size, c.step, c.level]).toEqual(['iiv-terrain-candidates', 1, 'ijak', 10000, 20, 0.5]);
    expect(c.grid.n).toBe(501);
    expect(c.grid.missing).toBe(0);
    expect(c.islands.map((i) => i.id)).toEqual(['c1', 'c2']);

    const big = c.islands[0];
    const small = c.islands[1];
    const wantBig = Math.PI * 1197.5 ** 2;
    expect(Math.abs(big.areaM2 - wantBig) / wantBig).toBeLessThan(0.04);
    expect(Math.hypot(big.centroid.x, big.centroid.z)).toBeLessThan(40);
    expect(big.maxElevation).toBeGreaterThan(115);
    expect(big.maxElevation).toBeLessThan(135);
    expect(big.peaks.length).toBeGreaterThanOrEqual(1);
    expect(Math.hypot(big.peaks[0].x, big.peaks[0].z)).toBeLessThan(60);
    expect(big.peaks[0].height).toBeCloseTo(big.peaks[0].elevation / 3, 1);
    expect(big.outline.length).toBeGreaterThanOrEqual(40);
    expect(big.outline.length).toBeLessThanOrEqual(120);
    expect(big.clipped).toBe(false);
    expect(Math.abs(small.centroid.x - 3000)).toBeLessThan(40);
    expect(Math.abs(small.centroid.z + 2000)).toBeLessThan(40);
    expect(big.areaM2).toBeGreaterThan(small.areaM2);

    // 이름: A1은 큰 섬 안, A2는 작은 섬 근처, A4는 맞는 섬이 없다. A3(상자 밖)은 아예 건너뛴다
    expect(big.nameStatus).toBe('one');
    expect(big.names.map((m) => [m.name, m.relation])).toEqual([['가짜큰섬', 'inside']]);
    expect(small.names.map((m) => [m.name, m.relation])).toEqual([['가짜작은섬', 'near']]);
    expect(small.names[0].distance).toBeGreaterThan(100);
    expect(small.names[0].distance).toBeLessThan(200);
    expect(c.unmatchedNames.map((u) => u.name)).toEqual(['가짜먼점']);

    // 격자 파일: 크기 = n² × 4바이트, 한가운데(원점)는 큰 섬의 봉우리 높이
    const f32 = readFileSync(join(dir, 'grid.f32'));
    expect(f32.length).toBe(501 * 501 * 4);
    const mid = f32.readFloatLE((250 * 501 + 250) * 4);
    expect(mid).toBeGreaterThan(125);
    expect(mid).toBeLessThan(135);
    expect(f32.readFloatLE(0)).toBe(0); // 북서쪽 모서리는 바다
    const meta = JSON.parse(readFileSync(join(dir, 'grid.json'), 'utf8')) as { n: number; step: number; dtype: string };
    expect([meta.n, meta.step, meta.dtype]).toEqual([501, 20, 'float32-le']);

    // 미리보기 그림은 올바른 PNG이고 점 하나가 화소 둘이다(점이 600개 미만이라서)
    const img = decodePngRgba(new Uint8Array(readFileSync(join(dir, 'preview.png'))));
    expect([img.width, img.height]).toEqual([1002, 1002]);
  });

  it('원점의 위도·경도 숫자가 결과 파일·화면 출력 어디에도 없다', () => {
    const dir = join(root, 'data', 'geo', 'raw', 'terrain', 'ijak');
    const texts = [
      readFileSync(join(dir, 'candidates.json'), 'utf8'),
      readFileSync(join(dir, 'grid.json'), 'utf8'),
      logs.join('\n'),
    ];
    for (const t of texts) {
      for (const needle of LEAK) expect(t.includes(needle)).toBe(false);
      expect(/"(lat|lon|latitude|longitude)"/i.test(t)).toBe(false);
    }
    // 이진 파일에는 원점 값이 부동소수 그대로 들어 있지 않다(격자는 높이뿐이다)
    expect(logs.join('\n')).toContain('섬 후보 2개');
  });

  it('--level을 올리면 윤곽이 안쪽으로 들어오고, --min-area를 키우면 작은 섬이 사라진다', () => {
    reset();
    expect(runCli(['--size', '10000', '--cell', '20', '--level', '5', '--min-area', '1000000', '--out', 'data/geo/raw/terrain/test2', '--no-names'], io())).toBe(0);
    const c = JSON.parse(readFileSync(join(root, 'data', 'geo', 'raw', 'terrain', 'test2', 'candidates.json'), 'utf8')) as CandidatesFile;
    expect(c.level).toBe(5);
    expect(c.islands.length).toBe(1); // 작은 섬(약 0.78 km²)은 최소 넓이 1 km² 미만이라 버려진다
    expect(c.dropped.islands).toBe(1);
    expect(c.islands[0].names).toEqual([]);
    expect(logs.join('\n')).not.toContain('이름 붙이기');
  });

  it('--spacing·--max-points는 윤곽 점 수를, --max-peaks는 섬마다 남길 봉우리 수를 바꾼다', () => {
    const run = (extra: string[], out: string): CandidatesFile => {
      reset();
      const code = runCli(['--tile', 'data/geo/raw/extra/three-peaks.tif', '--size', '10000', '--cell', '20', '--no-names', '--out', `data/geo/raw/terrain/${out}`, ...extra], io());
      expect(errs).toEqual([]);
      expect(code).toBe(0);
      return JSON.parse(readFileSync(join(root, 'data', 'geo', 'raw', 'terrain', out, 'candidates.json'), 'utf8')) as CandidatesFile;
    };
    const big = (c: CandidatesFile) => c.islands[0];

    // 기본: 간격 150 m → 둘레 약 7.5 km ÷ 150 = 약 50점, 봉우리는 셋 다 찾는다
    const base = run([], 'opt-base');
    expect(big(base).outline.length).toBeGreaterThanOrEqual(40);
    expect(big(base).outline.length).toBeLessThanOrEqual(60);
    expect(big(base).peaks).toHaveLength(3);
    const el = big(base).peaks.map((p) => p.elevation);
    expect(el[0]).toBeGreaterThan(115); // 가운데 봉우리(약 130 m)
    expect(el[0]).toBeLessThan(135);
    expect(el[1]).toBeGreaterThan(80); // 동북쪽(약 100 m, 평활화로 조금 낮아진다)
    expect(el[1]).toBeLessThan(105);
    expect(el[2]).toBeGreaterThan(55); // 서남쪽(약 70 m)
    expect(el[2]).toBeLessThan(80);

    // 간격을 좁히고 점 수 한계를 풀면 점이 늘고(약 7.5 km ÷ 60 m = 약 125점), 120점 한계 밑에서는 120점에서 멈춘다
    const dense = run(['--spacing', '60', '--max-points', '300'], 'opt-dense');
    expect(big(dense).outline.length).toBeGreaterThan(120);
    expect(big(dense).outline.length).toBeLessThanOrEqual(300);
    const capped = run(['--spacing', '60'], 'opt-capped');
    expect(big(capped).outline.length).toBe(120);

    // 점 수 한계를 낮추면 한계에서 멈춘다(간격으로는 더 필요해도)
    const few = run(['--max-points', '45', '--spacing', '60'], 'opt-few');
    expect(big(few).outline.length).toBe(45);

    // 봉우리 수: 높은 것부터 남긴다
    const two = run(['--max-peaks', '2'], 'opt-peaks2');
    expect(big(two).peaks.map((p) => p.elevation)).toEqual(el.slice(0, 2));
    const one = run(['--max-peaks', '1'], 'opt-peaks1');
    expect(big(one).peaks).toHaveLength(1);
    expect(big(one).peaks[0].elevation).toBeGreaterThan(125);

    // 옵션이 도움말에도 있다
    expect(HELP).toContain('--max-points');
    expect(HELP).toContain('--spacing');
    expect(HELP).toContain('--max-peaks');
  });

  it('--help는 도움말을 보이고 0으로 끝난다', () => {
    reset();
    expect(runCli(['--help'], io())).toBe(0);
    expect(logs.join('\n')).toContain(HELP.split('\n')[0]);
    expect(logs.join('\n')).toContain('--tile');
  });
});

describe('npm run geo:terrain — 실패는 쉬운 말로 알리고 1로 끝난다', () => {
  const fails = (argv: string[], expectText: RegExp): void => {
    reset();
    expect(runCli(argv, io())).toBe(1);
    expect(errs.join('\n')).toMatch(expectText);
  };

  it('알 수 없는 옵션·숫자가 아닌 값', () => {
    fails(['--foo'], /알 수 없는 옵션/);
    fails(['--size', 'abc'], /숫자/);
    fails(['--size'], /숫자/);
    fails(['--region'], /이름/);
  });

  it('결과 폴더가 data/geo/raw/ 밖이면 거절한다', () => {
    fails(['--out', 'public/terrain'], /data\/geo\/raw/);
    fails(['--out', '../밖'], /data\/geo\/raw/);
  });

  it('권역 원점이 없는 이름', () => {
    fails(['--region', 'nowhere'], /nowhere/);
  });

  it('상자 크기·간격이 범위 밖', () => {
    fails(['--size', '100'], /500/);
    fails(['--cell', '1'], /2 ~ 200/);
  });

  it('윤곽 점 수·점 간격·봉우리 수가 범위 밖이거나 정수가 아님', () => {
    fails(['--max-points', '39'], /--max-points.*40 ~ 1000/);
    fails(['--max-points', '1001'], /--max-points.*40 ~ 1000/);
    fails(['--max-points', '80.5'], /--max-points.*정수/);
    fails(['--spacing', '19'], /--spacing.*20 ~ 2000/);
    fails(['--spacing', '2001'], /--spacing.*20 ~ 2000/);
    fails(['--max-peaks', '0'], /--max-peaks.*1 ~ 60/);
    fails(['--max-peaks', '61'], /--max-peaks.*1 ~ 60/);
    fails(['--max-peaks', '2.5'], /--max-peaks.*정수/);
    fails(['--max-points'], /숫자/);
  });

  it('타일이 없거나 권역을 덮지 않는다', () => {
    fails(['--tile', 'data/geo/raw/dem-test/없는파일.tif'], /타일이 없습니다/);
    // 원점을 멀리 옮긴 가짜 regions.json으로는 타일이 덮지 못한다
    const other = mkdtempSync(join(tmpdir(), 'iiv-terrain-b-'));
    try {
      mkdirSync(join(other, 'data', 'geo', 'raw', 'dem-test'), { recursive: true });
      writeFileSync(join(other, 'data', 'geo', 'raw', 'regions.json'), JSON.stringify({ ijak: { lat: 36.5, lon: 129.5 } }));
      writeFileSync(join(other, 'data', 'geo', 'raw', 'dem-test', 'synthetic.tif'), tileBytes(O));
      reset();
      expect(runCli([], { cwd: other, log: (l) => logs.push(l), err: (l) => errs.push(l) })).toBe(1);
      expect(errs.join('\n')).toMatch(/덮는 것이 없습니다/);
      expect(logs.join('\n')).toContain('겹치지 않아 건너뜁니다');
      // 타일 폴더가 비어 있으면 찾을 곳을 알려 준다
      rmSync(join(other, 'data', 'geo', 'raw', 'dem-test'), { recursive: true });
      reset();
      expect(runCli([], { cwd: other, log: (l) => logs.push(l), err: (l) => errs.push(l) })).toBe(1);
      expect(errs.join('\n')).toMatch(/타일\(\.tif\)을 찾지 못했습니다/);
      // regions.json이 없으면 만드는 법을 알려 준다
      rmSync(join(other, 'data', 'geo', 'raw', 'regions.json'));
      reset();
      expect(runCli([], { cwd: other, log: (l) => logs.push(l), err: (l) => errs.push(l) })).toBe(1);
      expect(errs.join('\n')).toMatch(/geo:chart/);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('위도·경도가 아닌(투영) 타일은 쉬운 말로 거절한다', () => {
    const other = mkdtempSync(join(tmpdir(), 'iiv-terrain-c-'));
    try {
      mkdirSync(join(other, 'data', 'geo', 'raw', 'dem-test'), { recursive: true });
      writeFileSync(join(other, 'data', 'geo', 'raw', 'regions.json'), JSON.stringify({ ijak: O }));
      writeFileSync(join(other, 'data', 'geo', 'raw', 'dem-test', 'projected.tif'), tileBytes(O, { projected: true }));
      reset();
      expect(runCli([], { cwd: other, log: (l) => logs.push(l), err: (l) => errs.push(l) })).toBe(1);
      expect(errs.join('\n')).toMatch(/EPSG:4326/);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });
});
