/**
 * npm run geo:terrain 의 알맹이(개발 계획 07의 R-2). 시험할 수 있게 process를 건드리지 않고, 입출력은 io로 받는다.
 *
 * 하는 일: 지형 타일(GeoTIFF, 위도·경도 좌표계) → 권역 원점 중심 한 변 size m 상자를 m 격자로 → 섬 윤곽·봉우리·이름 후보 + 미리보기 그림.
 * 읽는 것:  data/geo/raw/regions.json(권역의 실제 원점. git 제외)  ·  타일(기본: data/geo/raw/dem-* 폴더의 .tif)
 *           data/geo/raw/인천섬_197개_자료현황.csv와 src/data/island-registry.json(섬 이름 붙이기. 없으면 건너뜀)
 * 쓰는 곳:  data/geo/raw/terrain/<권역>/ (git 제외). 이 밖의 곳에는 쓰지 않는다.
 * 위도·경도와 원점 값은 화면에도, 결과 파일에도 적지 않는다(AGENT_RULES 10).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { project, readPoints, type LatLon } from './chart';
import { GeoTiffError, openGeoTiff } from './geotiff';
import { cropAround, TerrainError, type Raster } from './terrain-grid';
import type { NamedPoint } from './terrain-names';
import { runTerrain, writeTerrainOutputs } from './terrain-run';

export interface CliIo {
  cwd: string;
  log: (line: string) => void;
  err: (line: string) => void;
}

export const HELP = `지형 읽기 도구(R-2)
  npm run geo:terrain -- [옵션]

옵션
  --region <이름>     권역 이름(기본 ijak). 원점은 data/geo/raw/regions.json의 이 이름 아래에 있어야 합니다
  --tile <경로>       지형 타일(.tif). 여러 번 쓸 수 있습니다. 없으면 data/geo/raw/dem-*/ 안의 .tif 전부
  --size <m>          상자 한 변(기본 10000, 500~40000)
  --cell <m>          격자 점 간격(기본 10, 2~200)
  --level <m>         땅과 바다를 가르는 높이(기본 0.5). 이보다 높으면 땅
  --min-area <m²>     이보다 좁은 섬은 버립니다(기본 20000)
  --max-points <수>   섬 윤곽 점 수의 위쪽 한계(기본 120). 둘레가 긴 큰 섬은 이 수만큼까지 점이 늘어납니다
  --spacing <m>       윤곽 점 사이의 목표 간격(기본 150). 점 수 = 둘레 ÷ 간격(40 ~ 위 한계 사이)
  --max-peaks <수>    섬마다 남길 봉우리 수(기본 6)
  --out <폴더>        결과 폴더(기본 data/geo/raw/terrain/<권역>). data/geo/raw/ 아래만 됩니다
  --no-names          섬 이름 붙이기를 건너뜁니다
  --help              이 도움말

결과(git에 올라가지 않는 폴더): grid.f32, grid.json, candidates.json, preview.png
위도·경도와 원점은 화면과 결과 파일에 적지 않습니다.`;

interface Opts {
  region: string;
  tiles: string[];
  size: number;
  cell: number;
  level: number;
  minArea: number;
  maxPoints: number | null;
  spacing: number | null;
  maxPeaks: number | null;
  out: string | null;
  names: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Opts | string {
  const o: Opts = { region: 'ijak', tiles: [], size: 10000, cell: 10, level: 0.5, minArea: 20000, maxPoints: null, spacing: null, maxPeaks: null, out: null, names: true, help: false };
  const num = (flag: string, v: string | undefined): number | string => {
    const x = Number(v);
    return v !== undefined && v.trim() !== '' && Number.isFinite(x) ? x : `${flag} 뒤에는 숫자가 와야 합니다`;
  };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const v = argv[k + 1];
    const take = (): string | undefined => {
      k++;
      return v;
    };
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--no-names') o.names = false;
    else if (a === '--region') {
      const t = take();
      if (!t) return '--region 뒤에는 이름이 와야 합니다';
      o.region = t;
    } else if (a === '--tile') {
      const t = take();
      if (!t) return '--tile 뒤에는 경로가 와야 합니다';
      o.tiles.push(t);
    } else if (a === '--out') {
      const t = take();
      if (!t) return '--out 뒤에는 폴더가 와야 합니다';
      o.out = t;
    } else if (a === '--size' || a === '--cell' || a === '--level' || a === '--min-area' || a === '--max-points' || a === '--spacing' || a === '--max-peaks') {
      const x = num(a, take());
      if (typeof x === 'string') return x;
      if (a === '--size') o.size = x;
      else if (a === '--cell') o.cell = x;
      else if (a === '--level') o.level = x;
      else if (a === '--min-area') o.minArea = x;
      else if (a === '--max-points') {
        if (!Number.isInteger(x) || x < 40 || x > 1000) return '--max-points는 40 ~ 1000 사이의 정수여야 합니다';
        o.maxPoints = x;
      } else if (a === '--spacing') {
        if (!(x >= 20 && x <= 2000)) return '--spacing은 20 ~ 2000 m 사이여야 합니다';
        o.spacing = x;
      } else {
        if (!Number.isInteger(x) || x < 1 || x > 60) return '--max-peaks는 1 ~ 60 사이의 정수여야 합니다';
        o.maxPeaks = x;
      }
    } else return `알 수 없는 옵션입니다: ${a}  (npm run geo:terrain -- --help)`;
  }
  return o;
}

const REGIONS = 'data/geo/raw/regions.json';
const POINTS_CSV = 'data/geo/raw/인천섬_197개_자료현황.csv';
const REGISTRY = 'src/data/island-registry.json';

export function findTiles(cwd: string): string[] {
  const raw = join(cwd, 'data', 'geo', 'raw');
  if (!existsSync(raw)) return [];
  const out: string[] = [];
  for (const d of readdirSync(raw, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!d.isDirectory() || !d.name.startsWith('dem-')) continue;
    for (const f of readdirSync(join(raw, d.name)).sort()) if (/\.tiff?$/i.test(f)) out.push(join(raw, d.name, f));
  }
  return out;
}

export function readOrigin(cwd: string, region: string): LatLon | string {
  const p = join(cwd, REGIONS);
  if (!existsSync(p)) return `${REGIONS}가 없습니다. 먼저 npm run geo:chart로 권역 원점을 만드세요(이 파일은 git에 올라가지 않습니다)`;
  let j: Record<string, { lat?: unknown; lon?: unknown } | undefined>;
  try {
    j = JSON.parse(readFileSync(p, 'utf8')) as typeof j;
  } catch {
    return `${REGIONS}를 읽을 수 없습니다(JSON이 망가졌습니다)`;
  }
  const o = j[region];
  if (o && typeof o.lat === 'number' && typeof o.lon === 'number' && Number.isFinite(o.lat) && Number.isFinite(o.lon)) return { lat: o.lat, lon: o.lon };
  return `${REGIONS}에 '${region}' 권역의 원점이 없습니다(권역 이름을 확인하세요)`;
}

function loadNames(cwd: string, origin: LatLon, half: number, io: CliIo): NamedPoint[] {
  const csv = join(cwd, POINTS_CSV);
  const reg = join(cwd, REGISTRY);
  if (!existsSync(csv) || !existsSync(reg)) {
    io.log('이름 붙이기: 섬 대표점 CSV나 섬 명부가 없어 건너뜁니다');
    return [];
  }
  const { points, errors } = readPoints(readFileSync(csv, 'utf8'));
  if (errors.length) {
    io.log(`이름 붙이기: 대표점 CSV에 문제가 있어 건너뜁니다(${errors.length}건)`);
    return [];
  }
  const names = new Map<string, string>();
  for (const s of (JSON.parse(readFileSync(reg, 'utf8')) as { islands: { id: string; name: string }[] }).islands) names.set(s.id, s.name);
  const margin = 1000; // 상자 둘레 1 km까지의 점은 '근처'로 쓸 수 있다
  const out: NamedPoint[] = [];
  for (const [id, ll] of points) {
    const q = project(ll, origin);
    if (Math.abs(q.x) <= half + margin && Math.abs(q.z) <= half + margin) out.push({ id, name: names.get(id) ?? id, x: q.x, z: q.z });
  }
  return out;
}

/** 종료 코드(0 성공, 1 실패)를 돌려준다. */
export function runCli(argv: string[], io: CliIo): number {
  const fail = (...lines: string[]): number => {
    for (const l of lines) io.err(l);
    return 1;
  };
  const opts = parseArgs(argv);
  if (typeof opts === 'string') return fail(opts);
  if (opts.help) {
    io.log(HELP);
    return 0;
  }
  const outDir = resolve(io.cwd, opts.out ?? join('data', 'geo', 'raw', 'terrain', opts.region));
  const allowed = resolve(io.cwd, 'data', 'geo', 'raw') + sep;
  if (!(outDir + sep).startsWith(allowed)) return fail('결과 폴더는 data/geo/raw/ 아래여야 합니다(그 폴더만 git에 올라가지 않습니다)');

  const origin = readOrigin(io.cwd, opts.region);
  if (typeof origin === 'string') return fail(origin);

  const tiles = (opts.tiles.length ? opts.tiles.map((t) => resolve(io.cwd, t)) : findTiles(io.cwd)).filter((t, k, all) => all.indexOf(t) === k);
  if (tiles.length === 0) return fail('지형 타일(.tif)을 찾지 못했습니다. data/geo/raw/dem-copernicus/ 같은 폴더에 넣거나 --tile <경로>로 알려 주세요');

  try {
    const half = opts.size / 2;
    const rasters: Raster[] = [];
    for (const t of tiles) {
      if (!existsSync(t)) return fail(`타일이 없습니다: ${t}`);
      const tiff = openGeoTiff(new Uint8Array(readFileSync(t)));
      const crop = cropAround(tiff, origin, half * Math.SQRT2 + 100);
      const name = t.split(/[\\/]/).pop();
      if (crop) {
        rasters.push(crop);
        io.log(`타일 ${name}: ${tiff.info.width}×${tiff.info.height}칸 중 ${crop.width}×${crop.height}칸을 읽었습니다`);
      } else io.log(`타일 ${name}: 이 권역과 겹치지 않아 건너뜁니다`);
    }
    if (rasters.length === 0) return fail('읽은 타일 중 이 권역을 덮는 것이 없습니다. 타일 이름의 위치와 --region을 확인하세요');

    const named = opts.names ? loadNames(io.cwd, origin, half, io) : [];
    const result = runTerrain({
      rasters,
      origin,
      regionId: opts.region,
      size: opts.size,
      cell: opts.cell,
      coast: {
        level: opts.level,
        minArea: opts.minArea,
        ...(opts.maxPoints !== null ? { maxPoints: opts.maxPoints } : {}),
        ...(opts.spacing !== null ? { spacing: opts.spacing } : {}),
      },
      ...(opts.maxPeaks !== null ? { peaks: { maxPeaks: opts.maxPeaks } } : {}),
      named,
      sourceLabel: 'DEM 타일(Copernicus DEM 등 공개 지형 자료, 출처는 docs/자료출처장부.md)',
    });
    const files = writeTerrainOutputs(outDir, result, opts.region);

    const c = result.candidates;
    const total = result.stats.count;
    io.log(`격자: ${c.grid.n}×${c.grid.n}점, 간격 ${c.step} m, 값 없음 ${result.stats.missing}점(${((result.stats.missing / total) * 100).toFixed(1)}%), 높이 ${c.grid.min} ~ ${c.grid.max} m`);
    io.log(`섬 후보 ${c.islands.length}개(너무 작아 버린 것 ${c.dropped.islands}개, 땅과 바다를 가르는 높이 ${c.level} m)`);
    for (const i of c.islands) {
      const nm = i.names.length ? i.names.map((m) => `${m.name}(${m.relation === 'inside' ? '안' : `근처 ${m.distance} m`})`).join(', ') : '이름 없음';
      io.log(
        ` ${i.id}: ${nm} · 넓이 ${(i.areaM2 / 1e6).toFixed(3)} km² · 둘레 ${(i.perimeterM / 1000).toFixed(2)} km · 최고 ${i.maxElevation ?? '-'} m · 윤곽 ${i.outline.length}점(원래 ${i.rawPoints}점, 넓이 차이 ${i.areaErrorPct}%) · 봉우리 ${i.peaks.length}개${i.clipped ? ' · 상자 가장자리에 닿음(잘렸을 수 있음)' : ''}`,
      );
    }
    if (c.unmatchedNames.length) io.log(`맞는 윤곽이 없는 대표점 ${c.unmatchedNames.length}개: ${c.unmatchedNames.map((u) => u.name).join(', ')}`);
    io.log(`쓴 파일(${outDir}): ${files.join(', ')}`);
    io.log('이 윤곽·봉우리는 후보입니다. 미리보기(preview.png)로 모양을 확인한 뒤 윤곽 편집기에서 다듬습니다.');
    return 0;
  } catch (e) {
    if (e instanceof GeoTiffError || e instanceof TerrainError) return fail(`지형 읽기를 멈췄습니다: ${e.message}`);
    throw e;
  }
}
