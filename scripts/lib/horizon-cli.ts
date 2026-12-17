/**
 * npm run geo:horizon 의 알맹이(설계 05의 A-3). 시험할 수 있게 process를 건드리지 않고, 입출력은 io로 받는다.
 *
 * 하는 일: 지형 타일 → 권역 가운데에서 본 방위별 먼 섬 높이 → public/terrain/<권역>.horizon.json (게임 값만).
 * 읽는 것:  data/geo/raw/regions.json(권역의 실제 원점. git 제외) · 타일(기본: data/geo/raw/dem-* 폴더의 .tif)
 *           public/terrain/<권역>.json(게임 지형 설명: 상자 크기와 축척을 여기서 읽는다)
 * 쓰는 곳:  public/terrain/ 아래의 .horizon.json 한 파일.
 * 위도·경도와 원점 값은 화면에도, 결과 파일에도 적지 않는다(AGENT_RULES 10).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { GeoTiffError, openGeoTiff } from './geotiff';
import { buildHorizonFile, checkParams, clusters, computeHorizon, DEFAULT_PARAMS, stringifyHorizon, type HorizonParams } from './horizon';
import { findTiles, readOrigin, type CliIo } from './terrain-cli';
import { cropAround, mosaic, TerrainError, type Raster } from './terrain-grid';
import { validateHorizon } from '../../src/world/horizon-data';

export const HELP = `수평선의 먼 섬 도구(A-3)
  npm run geo:horizon -- [옵션]

권역 가운데에서 본 방위별 먼 섬 높이(게임 값)를 public/terrain/<권역>.horizon.json 에 씁니다.

옵션
  --region <이름>     권역 이름(기본 ijak). 원점은 data/geo/raw/regions.json의 이 이름 아래에 있어야 합니다
  --tile <경로>       지형 타일(.tif). 여러 번 쓸 수 있습니다. 없으면 data/geo/raw/dem-*/ 안의 .tif 전부
  --terrain <경로>    게임 지형 설명 파일(기본 public/terrain/<권역>.json). 상자 크기와 축척을 읽습니다
  --out <경로>        결과 파일(기본 public/terrain/<권역>.horizon.json). public/terrain/ 아래만 됩니다
  --ring <m>          기준 반지름(게임 m, 기본 ${DEFAULT_PARAMS.ring})
  --max-km <km>       광선이 닿는 가장 먼 거리(기본 ${DEFAULT_PARAMS.dMax / 1000})
  --split-km <km>     가까운 섬과 먼 섬을 가르는 거리(기본 ${DEFAULT_PARAMS.split / 1000})
  --step <도>         방위 간격(기본 ${DEFAULT_PARAMS.stepDeg}). 360을 나누어 떨어뜨려야 합니다
  --min-height <m>    이보다 낮은 능선은 0으로 둡니다(게임 m, 기준 반지름 위. 기본 ${DEFAULT_PARAMS.minHeight})
  --dry-run           계산과 보고만 하고 파일은 쓰지 않습니다
  --help              이 도움말

위도·경도와 원점은 화면과 결과 파일에 적지 않습니다.`;

interface Opts {
  region: string;
  tiles: string[];
  terrain: string | null;
  out: string | null;
  ring: number;
  maxKm: number;
  splitKm: number;
  step: number;
  minHeight: number;
  dry: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Opts | string {
  const o: Opts = { region: 'ijak', tiles: [], terrain: null, out: null, ring: DEFAULT_PARAMS.ring, maxKm: DEFAULT_PARAMS.dMax / 1000, splitKm: DEFAULT_PARAMS.split / 1000, step: DEFAULT_PARAMS.stepDeg, minHeight: DEFAULT_PARAMS.minHeight, dry: false, help: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const v = argv[k + 1];
    const take = (): string | undefined => {
      k++;
      return v;
    };
    const num = (): number | string => {
      const t = take();
      const x = Number(t);
      return t !== undefined && t.trim() !== '' && Number.isFinite(x) ? x : `${a} 뒤에는 숫자가 와야 합니다`;
    };
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--dry-run') o.dry = true;
    else if (a === '--region' || a === '--tile' || a === '--terrain' || a === '--out') {
      const t = take();
      if (!t) return `${a} 뒤에는 값이 와야 합니다`;
      if (a === '--region') o.region = t;
      else if (a === '--tile') o.tiles.push(t);
      else if (a === '--terrain') o.terrain = t;
      else o.out = t;
    } else if (a === '--ring' || a === '--max-km' || a === '--split-km' || a === '--step' || a === '--min-height') {
      const x = num();
      if (typeof x === 'string') return x;
      if (a === '--ring') o.ring = x;
      else if (a === '--max-km') o.maxKm = x;
      else if (a === '--split-km') o.splitKm = x;
      else if (a === '--min-height') o.minHeight = x;
      else o.step = x;
    } else return `알 수 없는 옵션입니다: ${a}  (npm run geo:horizon -- --help)`;
  }
  return o;
}

/** 게임 지형 설명(public/terrain/<권역>.json)에서 상자 크기와 축척만 읽는다 */
function readTerrainMeta(path: string): { realSize: number; scale: number } | string {
  if (!existsSync(path)) return `게임 지형 설명 파일이 없습니다: ${path}  (npm run terrain:build로 먼저 만드세요)`;
  let j: { realSize?: unknown; scale?: unknown };
  try {
    j = JSON.parse(readFileSync(path, 'utf8')) as typeof j;
  } catch {
    return `게임 지형 설명 파일을 읽을 수 없습니다(JSON이 망가졌습니다): ${path}`;
  }
  if (typeof j.realSize === 'number' && typeof j.scale === 'number' && j.realSize > 0 && j.scale > 0) return { realSize: j.realSize, scale: j.scale };
  return `게임 지형 설명 파일에 realSize·scale이 없습니다: ${path}`;
}

const fmtBearing = (b: number): string => `${b.toFixed(1)}°`;
const COMPASS = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];
const compass = (b: number): string => COMPASS[Math.round((((b % 360) + 360) % 360) / 22.5) % 16];

export function notesFor(p: HorizonParams): string {
  return (
    `코페르니쿠스 지형(Copernicus DEM)에서 권역 가운데에서 본 방위별 능선을 따서 게임 값으로 바꿈. ` +
    `방위 ${p.stepDeg}도 간격(0도=북, 90도=동), 높이는 기준 반지름 ${p.ring} 게임 m 위의 값. ` +
    `권역 상자 안은 3D 지형으로 따로 그리므로 뺐고, 지구 곡률(굴절 ${p.refraction})로 가려지는 만큼을 뺐으며, 게임의 가로 ×${p.horizontal}·세로 ÷${p.vertical} 축척으로 환산함. ` +
    `실제 위치 값은 들어 있지 않음. 멀리 보이는 모양만 보는 것이며 걸어 갈 수도 부딪히지도 않는다. ` +
    `출처: Copernicus DEM(produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved)`
  );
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
  const terrainDir = resolve(io.cwd, 'public', 'terrain');
  const outPath = resolve(io.cwd, opts.out ?? join('public', 'terrain', `${opts.region}.horizon.json`));
  if (!outPath.startsWith(terrainDir + sep) || !outPath.endsWith('.horizon.json')) return fail('결과 파일은 public/terrain/ 아래의 ○○.horizon.json이어야 합니다');

  const origin = readOrigin(io.cwd, opts.region);
  if (typeof origin === 'string') return fail(origin);
  const meta = readTerrainMeta(resolve(io.cwd, opts.terrain ?? join('public', 'terrain', `${opts.region}.json`)));
  if (typeof meta === 'string') return fail(meta);

  const params: HorizonParams = {
    ...DEFAULT_PARAMS,
    stepDeg: opts.step,
    dMax: opts.maxKm * 1000,
    split: opts.splitKm * 1000,
    ring: opts.ring,
    minHeight: opts.minHeight,
    innerHalf: meta.realSize / 2,
    horizontal: meta.scale,
  };
  const bad = checkParams(params);
  if (bad) return fail(bad);

  const tiles = (opts.tiles.length ? opts.tiles.map((t) => resolve(io.cwd, t)) : findTiles(io.cwd)).filter((t, k, all) => all.indexOf(t) === k);
  if (tiles.length === 0) return fail('지형 타일(.tif)을 찾지 못했습니다. data/geo/raw/dem-copernicus/ 같은 폴더에 넣거나 --tile <경로>로 알려 주세요');

  try {
    const rasters: Raster[] = [];
    for (const t of tiles) {
      if (!existsSync(t)) return fail(`타일이 없습니다: ${t}`);
      const tiff = openGeoTiff(new Uint8Array(readFileSync(t)));
      const crop = cropAround(tiff, origin, params.dMax + 2000);
      const name = t.split(/[\\/]/).pop();
      if (crop) {
        rasters.push(crop);
        io.log(`타일 ${name}: ${tiff.info.width}×${tiff.info.height}칸 중 ${crop.width}×${crop.height}칸을 읽었습니다`);
      } else io.log(`타일 ${name}: 이 권역 둘레 ${params.dMax / 1000} km와 겹치지 않아 건너뜁니다`);
    }
    if (rasters.length === 0) return fail('읽은 타일 중 이 권역 둘레를 덮는 것이 없습니다. 타일 이름의 위치와 --region을 확인하세요');
    const raster = mosaic(rasters);

    const res = computeHorizon(raster, origin, params);
    const file = buildHorizonFile(res, params, notesFor(params));
    const errs = validateHorizon(file);
    if (errs.length) return fail('만든 파일이 형식 검사를 통과하지 못했습니다:', ...errs.map((e) => ` - ${e}`));

    // 보고(실제 위치 값 없이, 방위·거리·높이만)
    io.log(`상자 한 변 ${meta.realSize} m(안쪽은 3D 지형), 축척 가로 ×${meta.scale}, 세로 ÷${params.vertical}, 기준 반지름 ${params.ring} 게임 m, 방위 ${res.count}칸(${params.stepDeg}도), 광선 ${params.subRays}줄 × ${params.dStep} m 간격, 최대 ${params.dMax / 1000} km, 가까운/먼 섬 경계 ${params.split / 1000} km`);
    const reachMin = Math.min(...res.reach);
    io.log(`지형 자료가 닿은 거리: 가장 짧은 방위 ${(reachMin / 1000).toFixed(1)} km`);
    const short: string[] = [];
    let run: { from: number; to: number; min: number } | null = null;
    for (let j = 0; j <= res.count; j++) {
      const short1 = j < res.count && res.reach[j] < params.dMax - 1;
      if (short1) {
        const b = j * res.step;
        if (!run) run = { from: b, to: b, min: res.reach[j] };
        else {
          run.to = b;
          run.min = Math.min(run.min, res.reach[j]);
        }
      } else if (run) {
        short.push(`${fmtBearing(run.from)}~${fmtBearing(run.to)}(${compass((run.from + run.to) / 2)}쪽) 최소 ${(run.min / 1000).toFixed(1)} km`);
        run = null;
      }
    }
    io.log(short.length ? `타일 가장자리에서 끊긴 방위: ${short.join(' · ')}` : '모든 방위에서 최대 거리까지 지형 자료가 있습니다');
    for (const layer of ['far', 'near'] as const) {
      const h = layer === 'far' ? file.layers[0].h : file.layers[1].h;
      const on = h.filter((v) => v > 0).length;
      io.log(`${layer === 'far' ? '먼 섬 층' : '가까운 섬 층'}: 능선이 있는 방위 ${on}/${h.length}칸, 가장 높은 곳 ${Math.max(...h)} 게임 m`);
    }
    for (const c of clusters(res, params.minHeight).sort((a, b) => b.peakHeight - a.peakHeight)) {
      io.log(
        ` ${c.layer === 'far' ? '먼' : '가까운'} 능선 ${fmtBearing(c.from)}~${fmtBearing(c.to)}(${compass(c.peakBearing)}쪽) · 가장 높은 곳 ${fmtBearing(c.peakBearing)}, 높이 ${c.peakHeight.toFixed(1)} 게임 m(실제 ${c.peakElev.toFixed(0)} m 지형, ${c.peakDistKm.toFixed(1)} km 너머)`,
      );
    }

    if (opts.dry) {
      io.log('--dry-run: 파일은 쓰지 않았습니다');
      return 0;
    }
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, stringifyHorizon(file), 'utf8');
    io.log(`쓴 파일: ${outPath.slice(io.cwd.length + 1)}`);
    return 0;
  } catch (e) {
    if (e instanceof GeoTiffError || e instanceof TerrainError) return fail(`지형 읽기를 멈췄습니다: ${e.message}`);
    throw e;
  }
}
