/**
 * 지형 읽기 도구의 알맹이(개발 계획 07의 R-2): 이미 읽어 둔 Raster들 → m 격자 → 섬 윤곽 후보·봉우리·이름 → 미리보기 그림.
 * 파일을 읽고 쓰는 일은 writeTerrainOutputs와 terrain-cli.ts가 맡고, 여기는 계산만 한다(시험하기 쉽게).
 *
 * 결과 파일(모두 data/geo/raw/terrain/<권역>/ 아래, git에 올라가지 않는다):
 *   grid.f32        높이 격자(실제 m, float32 리틀 엔디언, n×n, 줄 0이 북쪽, 값 없음은 NaN)
 *   grid.json       격자 설명
 *   candidates.json 섬 윤곽·봉우리·이름 후보(형식 iiv-terrain-candidates v1)
 *   preview.png     미리보기 그림
 * 위도·경도와 원점은 어느 파일에도 적지 않는다. 좌표는 모두 권역 중심 (0, 0)의 실제 크기 m다(AGENT_RULES 10).
 * 이 윤곽은 '후보'다. 게임 윤곽(assets/terrain/*.outline.json)으로 옮기는 일은 사람이 편집기에서 다듬는 뒤의 단계(A-2의 5~8번, R-3)다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LatLon } from './chart';
import { extractIslands, type CoastOptions, type HoleCandidate } from './coast';
import { findPeaks, type PeakCandidate, type PeakOptions } from './peaks';
import { encodePng, renderPreview } from './png';
import { gridStats, mosaic, sampleBox, TerrainError, type Grid, type GridStats, type Raster } from './terrain-grid';
import { assignNames, nameStatus, type NameMatch, type NamedPoint, type NameStatus } from './terrain-names';

export interface TerrainRunInput {
  rasters: readonly Raster[];
  /** 권역 원점(실제 위치). 계산에만 쓰고 결과에는 적지 않는다 */
  origin: LatLon;
  regionId: string;
  /** 정사각형 상자의 한 변(m) */
  size: number;
  /** 격자 점 간격(m). 실제 간격은 size ÷ round(size ÷ cell) */
  cell: number;
  coast?: CoastOptions;
  peaks?: Omit<PeakOptions, 'level'>;
  /** 이름이 있는 대표점(m 좌표) */
  named?: readonly NamedPoint[];
  nearDistance?: number;
  /** 파일에 적는 자료 이름(위치·날짜 없이) */
  sourceLabel: string;
}

export interface CandidatesFile {
  format: 'iiv-terrain-candidates';
  version: 1;
  region: string;
  /** 상자 한 변(m) */
  size: number;
  /** 격자 점 간격(m) */
  step: number;
  /** 땅과 바다를 가르는 높이(m) */
  level: number;
  source: string;
  note: string;
  grid: { n: number; missing: number; min: number | null; max: number | null };
  dropped: { islands: number; totalAreaM2: number; largestAreaM2: number; holes: number };
  /** 대표점은 있는데 맞는 섬 윤곽이 없는 것 */
  unmatchedNames: { id: string; name: string; x: number; z: number }[];
  islands: {
    id: string;
    nameStatus: NameStatus;
    names: NameMatch[];
    areaM2: number;
    landAreaM2: number;
    perimeterM: number;
    centroid: { x: number; z: number };
    bbox: { minX: number; maxX: number; minZ: number; maxZ: number };
    maxElevation: number | null;
    maxAt: { x: number; z: number } | null;
    clipped: boolean;
    rawPoints: number;
    areaErrorPct: number;
    outline: [number, number][];
    peaks: PeakCandidate[];
    holes: { areaM2: number; outline: [number, number][] }[];
  }[];
}

export interface TerrainRunResult {
  grid: Grid;
  stats: GridStats;
  candidates: CandidatesFile;
  previewPng: Uint8Array;
  previewWidth: number;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r0 = (v: number): number => Math.round(v);
const pts = (p: readonly (readonly [number, number])[]): [number, number][] => p.map((q) => [r1(q[0]), r1(q[1])]);

export function runTerrain(input: TerrainRunInput): TerrainRunResult {
  const { size, cell } = input;
  if (!(size >= 500 && size <= 40000)) throw new TerrainError('상자 한 변은 500 ~ 40,000 m 사이여야 합니다');
  if (!(cell >= 2 && cell <= 200)) throw new TerrainError('격자 점 간격은 2 ~ 200 m 사이여야 합니다');
  const cells = Math.max(1, Math.round(size / cell));
  const n = cells + 1;
  const level = input.coast?.level ?? 0.5;

  const raster = mosaic(input.rasters);
  const grid = sampleBox(raster, input.origin, size, n);
  const stats = gridStats(grid);
  if (stats.missing === stats.count) {
    throw new TerrainError('상자 안에 읽은 값이 하나도 없습니다. 타일이 이 권역을 덮는지, 권역 이름(--region)이 맞는지 확인하세요');
  }

  const coast = extractIslands(grid, { ...input.coast, level });
  const names = assignNames(
    coast.islands.map((i) => ({ id: i.id, points: i.points })),
    input.named ?? [],
    { nearDistance: input.nearDistance },
  );

  const islands = coast.islands.map((i) => {
    const peaks = findPeaks(grid, i.cells, { ...input.peaks, level }).map((p) => ({
      x: r1(p.x),
      z: r1(p.z),
      elevation: r1(p.elevation),
      height: p.height,
      radius: p.radius,
      power: p.power,
    }));
    const matches = names.byIsland.get(i.id) ?? [];
    return {
      id: i.id,
      nameStatus: nameStatus(matches),
      names: matches,
      areaM2: r0(i.area),
      landAreaM2: r0(i.landArea),
      perimeterM: r0(i.perimeter),
      centroid: { x: r1(i.centroid.x), z: r1(i.centroid.z) },
      bbox: { minX: r1(i.bbox.minX), maxX: r1(i.bbox.maxX), minZ: r1(i.bbox.minZ), maxZ: r1(i.bbox.maxZ) },
      maxElevation: i.maxElevation === null ? null : r1(i.maxElevation),
      maxAt: i.maxAt === null ? null : { x: r1(i.maxAt.x), z: r1(i.maxAt.z) },
      clipped: i.clipped,
      rawPoints: i.rawPointCount,
      areaErrorPct: Math.round(i.areaErrorPct * 100) / 100,
      outline: pts(i.points),
      peaks,
      holes: i.holes.map((h: HoleCandidate) => ({ areaM2: r0(h.area), outline: pts(h.points) })),
    };
  });

  const candidates: CandidatesFile = {
    format: 'iiv-terrain-candidates',
    version: 1,
    region: input.regionId,
    size,
    step: Math.round(grid.step * 1000) / 1000,
    level,
    source: input.sourceLabel,
    note: '좌표는 권역 중심이 (0, 0), 동쪽이 +x, 남쪽이 +z, 단위는 실제 크기 m다. 이 윤곽·봉우리는 후보일 뿐이고, 사람이 윤곽 편집기에서 다듬는다(설계 05의 A-2). 게임에는 배율 0.25로 줄어 들어간다.',
    grid: {
      n,
      missing: stats.missing,
      min: Number.isNaN(stats.min) ? null : r1(stats.min),
      max: Number.isNaN(stats.max) ? null : r1(stats.max),
    },
    dropped: { islands: coast.dropped.count, totalAreaM2: r0(coast.dropped.totalArea), largestAreaM2: r0(coast.dropped.largestArea), holes: coast.holesDropped.count },
    unmatchedNames: names.unmatched.map((p) => ({ id: p.id, name: p.name, x: r1(p.x), z: r1(p.z) })),
    islands,
  };

  const img = renderPreview(
    grid,
    coast.islands.map((i) => ({ id: i.id, points: i.points, centroid: i.centroid })),
    { level },
  );
  return { grid, stats, candidates, previewPng: encodePng(img.width, img.height, img.rgba), previewWidth: img.width };
}

/** 결과를 폴더에 쓴다. 쓴 파일 이름을 돌려준다. */
export function writeTerrainOutputs(dir: string, result: TerrainRunResult, regionId: string): string[] {
  mkdirSync(dir, { recursive: true });
  const { grid } = result;
  // float32 리틀 엔디언으로 명시적으로 쓴다(어느 컴퓨터에서 만들어도 같은 파일)
  const bytes = new Uint8Array(grid.z.length * 4);
  const dv = new DataView(bytes.buffer);
  for (let k = 0; k < grid.z.length; k++) dv.setFloat32(k * 4, grid.z[k], true);
  writeFileSync(join(dir, 'grid.f32'), bytes);
  writeFileSync(
    join(dir, 'grid.json'),
    JSON.stringify(
      {
        format: 'iiv-terrain-grid',
        version: 1,
        region: regionId,
        n: grid.n,
        size: grid.size,
        step: grid.step,
        dtype: 'float32-le',
        order: '줄 순서: 줄 j는 z = −size/2 + j·step(줄 0이 북쪽), 칸 i는 x = −size/2 + i·step(동쪽이 +x). 값 없음은 NaN',
        unit: 'm(실제 크기, 높이도 실제 m)',
        missing: result.stats.missing,
        min: Number.isNaN(result.stats.min) ? null : result.stats.min,
        max: Number.isNaN(result.stats.max) ? null : result.stats.max,
      },
      null,
      1,
    ) + '\n',
  );
  writeFileSync(join(dir, 'candidates.json'), JSON.stringify(result.candidates, null, 1) + '\n');
  writeFileSync(join(dir, 'preview.png'), result.previewPng);
  return ['grid.f32', 'grid.json', 'candidates.json', 'preview.png'];
}
