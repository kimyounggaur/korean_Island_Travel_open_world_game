/**
 * 김포 관찰 기록의 공개 자료 생성기.
 * npm run geo:neighbors — 검토 장부에 따라 세 공개 파일을 다시 만든다.
 * npm run geo:neighbors -- --check — 같은 파일인지 비교만 한다.
 * 원자료는 Git에서 제외한 data/geo/raw/에만 둔다. 실제 위치값은 알리지 않는다.
 */
import { readFileSync, writeFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  type EditorialReview, type NeighborChartFile, type NeighborStory, type NeighborSource, type NeighborId,
  isNeighborId, validateNeighbors, validateEditorialReviews, EMPTY_NEIGHBOR_CHART,
} from '../src/data/neighbors';
import { toChartPoint, type LatLon } from './lib/chart';
import { parseCsv } from './lib/registry';

const RAW_POINTS = 'data/geo/raw/gimpo/points.csv';
const RAW_ORIGINS = 'data/geo/raw/regions.json';

interface RawPoint extends LatLon { sourceKey: string }
interface GenerationInput {
  stories: unknown; sources: unknown; reviews: unknown;
  pointCsv?: string; origin?: unknown; scale?: unknown;
}
export interface NeighborFiles {
  'neighbor-islands.json': NeighborStory[];
  'neighbor-sources.json': NeighborSource[];
  'neighbor-chart.json': NeighborChartFile;
}
const byId = <T extends { id: string }>(a: T, b: T) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function isPosition(v: unknown): v is LatLon {
  if (!v || typeof v !== 'object') return false;
  const { lat, lon } = v as Partial<LatLon>;
  return typeof lat === 'number' && lat >= 33 && lat <= 39 && typeof lon === 'number' && lon >= 124 && lon <= 132;
}

/** 기존 명부 표기와 같고 근거 코드 한 칸만 더 둔다. */
export function readNeighborPoints(csv: string): Map<NeighborId, RawPoint> {
  const [head, ...rows] = parseCsv(csv);
  if (!head || head.length !== 4 || head.map((v) => v.trim()).join(',') !== '섬_ID,위도,경도,근거코드')
    throw Error('김포 위치 CSV의 필수 머리줄을 확인하세요.');
  const points = new Map<NeighborId, RawPoint>();
  rows.forEach((row, i) => {
    const [id, latVal, lonVal, sourceKey] = row.map((v) => v.trim());
    const position = { lat: Number(latVal), lon: Number(lonVal) };
    if (row.length !== 4 || !isNeighborId(id) || !latVal || !lonVal || !isPosition(position) ||
        !/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(sourceKey ?? '')) throw Error(`김포 위치 CSV ${i + 2}번째 줄의 형식을 확인하세요.`);
    if (points.has(id)) throw Error(`${id}: 위치 ID가 겹칩니다.`);
    points.set(id, { ...position, sourceKey });
  });
  return points;
}

/** 순수 생성. 유효하지 않은 입력으로 파일을 갱신하지 않는다. */
export function generateNeighborFiles(input: GenerationInput): NeighborFiles {
  const errors = validateNeighbors(input.stories, EMPTY_NEIGHBOR_CHART, input.sources);
  if (errors.length) throw Error(errors.join('\n'));
  const stories = input.stories as NeighborStory[];
  const sources = input.sources as NeighborSource[];
  const reviewErrors = validateEditorialReviews(input.reviews, stories);
  if (reviewErrors.length) throw Error(reviewErrors.join('\n'));
  const reviews = input.reviews as EditorialReview[];
  const byReview = new Map(reviews.map((r) => [r.id, r]));
  const publicStories = stories.filter((s) => byReview.get(s.id)?.story === 'approved').sort(byId);
  const publicSources = sources.filter((s) => publicStories.some((story) => story.sourceIds.includes(s.id))).sort(byId);
  const approvedPoints = publicStories.filter((s) => byReview.get(s.id)?.point === 'approved');
  const chart: NeighborChartFile = { ...EMPTY_NEIGHBOR_CHART, islands: [] };

  if (approvedPoints.length) {
    if (typeof input.pointCsv !== 'string') throw Error('승인 위치의 원자료 파일이 없습니다. 기존 산출물을 유지합니다.');
    if (!isPosition(input.origin)) throw Error('기존 대이작도 원점을 확인하세요.');
    if (typeof input.scale !== 'number' || !Number.isFinite(input.scale) || !(input.scale > 0))
      throw Error('기존 지형의 게임 배율을 확인하세요.');
    const points = readNeighborPoints(input.pointCsv);
    for (const story of approvedPoints) {
      const point = points.get(story.id);
      const review = byReview.get(story.id);
      if (!point || !review || review.pointSourceKey !== point.sourceKey || !review.reuseChecked)
        throw Error(`${story.id}: 승인 위치의 대표점·근거·이용 조건을 확인하세요.`);
      const { x, z } = toChartPoint(story.id, point, input.origin, input.scale);
      chart.islands.push({ id: story.id, x, z });
    }
  }
  const outputErrors = validateNeighbors(publicStories, chart, publicSources);
  if (outputErrors.length) throw Error(outputErrors.join('\n'));
  return { 'neighbor-islands.json': publicStories, 'neighbor-sources.json': publicSources, 'neighbor-chart.json': chart };
}

function requireIgnored(path: string): void {
  try {
    execFileSync('git', ['check-ignore', '-q', '--', path], { stdio: 'ignore' });
  } catch {
    throw Error('위치 원자료 경로가 Git에서 제외되지 않았습니다. 위치 자료를 읽지 않았습니다.');
  }
}

function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw Error(`필요한 자료 파일의 형식을 확인하세요: ${path}`); }
}

export const stringifyNeighborFile = (data: unknown) => JSON.stringify(data, null, 2) + '\n';

/** 임시 파일을 전부 준비한 뒤 교체한다. 손상되면 앞 상태를 복원한다. */
function saveAll(files: NeighborFiles, check: boolean): void {
  const entries = Object.entries(files).map(([name, data]) => {
    const file = join('src/data', name);
    return {
      file, tmp: file + '.tmp-' + process.pid,
      old: existsSync(file) ? readFileSync(file) : null, next: stringifyNeighborFile(data),
    };
  });
  if (check) {
    if (entries.some((e) => e.old?.toString('utf8') !== e.next)) throw Error('검토 장부·공개 파일의 차이가 있습니다. geo:neighbors로 다시 생성하세요.');
    return;
  }
  const replaced: typeof entries = [];
  try {
    for (const e of entries) writeFileSync(e.tmp, e.next, { flag: 'wx' });
    for (const e of entries) {
      renameSync(e.tmp, e.file);
      replaced.push(e);
    }
  } catch {
    for (const e of replaced) {
      if (e.old) writeFileSync(e.file, e.old);
      else rmSync(e.file, { force: true });
    }
    throw Error('공개 파일을 교체하지 못했습니다. 직전 파일로 복원했습니다.');
  } finally {
    for (const e of entries) rmSync(e.tmp, { force: true });
  }
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--check')) throw Error('geo:neighbors는 --check 인수만 허용합니다.');
  const input: GenerationInput = {
    stories: readJson('data/geo/gimpo-stories.json'),
    sources: readJson('data/geo/gimpo-sources.json'),
    reviews: readJson('data/geo/gimpo-review.json'),
  };
  const validation = validateNeighbors(input.stories, EMPTY_NEIGHBOR_CHART, input.sources);
  if (validation.length) throw Error(validation.join('\n'));
  const reviewErrors = validateEditorialReviews(input.reviews, input.stories as NeighborStory[]);
  if (reviewErrors.length) throw Error(reviewErrors.join('\n'));
  if ((input.reviews as EditorialReview[]).some((r) => r.story === 'approved' && r.point === 'approved')) {
    requireIgnored(RAW_POINTS);
    requireIgnored(RAW_ORIGINS);
    if (!existsSync(RAW_POINTS) || !existsSync(RAW_ORIGINS)) throw Error('승인 위치에 필요한 원자료가 없습니다. 기존 산출물을 유지합니다.');
    input.pointCsv = readFileSync(RAW_POINTS, 'utf8');
    const regions = readJson(RAW_ORIGINS) as { ijak?: unknown } | null;
    input.origin = regions?.ijak;
    const terrain = readJson('public/terrain/ijak.json') as { scale?: unknown } | null;
    input.scale = terrain?.scale;
  }
  const files = generateNeighborFiles(input);
  saveAll(files, args.includes('--check'));
  console.log(`김포 공개 이야기 ${files['neighbor-islands.json'].length}곳 · 승인한 위치 ${files['neighbor-chart.json'].islands.length}곳 · 자료 ${files['neighbor-sources.json'].length}건`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) {
    // 위 함수의 검증 예외는 정해진 메시지로만 알린다. 시스템 오류에는 원자료 값이 섞일 수 있다.
    if (error instanceof Error && !('code' in error) && error.name === 'Error') console.error(error.message);
    else console.error('김포 공개 자료를 만들지 못했습니다. 원자료와 직전 산출물을 확인하세요.');
    process.exitCode = 1;
  }
}
