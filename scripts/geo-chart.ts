/**
 * 인천 전체 해도 좌표 만들기(설계 05의 B-2)
 *   명부 CSV(data/geo/raw/인천섬_197개_자료현황.csv)의 대표점
 *   → src/data/incheon-chart.json(게임에 들어감: 반올림한 게임 m뿐, 위도·경도·원점 없음)
 *   → data/geo/raw/regions.json(권역의 실제 원점. git에 올라가지 않는다)
 *
 * 쓰는 법: npm run geo:chart
 *          npm run geo:chart -- --refit         원점을 다시 맞춘다(손으로 그린 윤곽일 때만. 아래 참고)
 *          npm run geo:chart -- <CSV 경로>       명부 CSV의 자리를 바꾼다
 *          npm run geo:chart -- --out <파일>     해도 자리 파일을 다른 곳에 쓴다(시험 삼아 돌려 볼 때)
 *
 * 대표점이 없는 섬 가운데 지형 자료(윤곽 파일)가 있는 섬(덕적도·소야도·문갑도)은 '제안 자리'를 더한다(개발 계획 07의 R-3):
 * 윤곽 안쪽에서 해안까지 가장 먼 점을 해도 틀로 옮기고 p: true로 표시한다. 공식 대표점이 아니라 AI가 제안한 자리이고,
 * 사람이 '인천 전체' 해도에서 보고 확인한다. 권역 원점은 data/geo/raw/regions.json에 있어야 한다(npm run geo:region).
 *
 * 원점은 처음 한 번 맞춘다: 그때의 윤곽(옛 손그림 윤곽)의 대이작도·소이작도·승봉도 가운데와
 * 세 섬의 공식 대표점이 가장 잘 겹치게 옮긴다(돌리기·늘리기 없음). 그래서 장소 파일과 게임 안의 좌표는 움직이지 않는다.
 * 목섬은 맞추는 데 쓰지 않는다: 게임의 목섬 바닷길은 이작 권역 안에 모형으로 둔 것이고, 공식 대표점은 실제 목섬의 자리다.
 *
 * 설계 05의 A-2부터 대이작도 권역 윤곽은 지형 자료(같은 원점 기준 실제 m)에서 딴 것이라, 해도의 대표점과 처음부터 맞는다.
 * 이때 --refit을 하면 큰 섬의 '대표점'과 '윤곽 가운데'가 원래 다른 자리라서(수백 m) 원점이 오히려 어긋나므로 막아 둔다.
 * 실제 위도·경도는 화면에도 기록에도 찍지 않는다(AGENT_RULES 10). 찍는 값은 게임 m와 어긋남의 크기뿐이다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { FACTS } from '../src/data/island-facts';
import { validateChart, type ChartFile } from '../src/data/incheon-chart';
import { validateRegistry, type RegistryFile } from '../src/data/island-registry';
import { fitOrigin, polygonCentroid, readPoints, toChartPoint, type FitPair, type LatLon } from './lib/chart';
import { innermostPoint, proposeChartPoint } from './lib/proposal';

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
if (outAt >= 0 && !args[outAt + 1]) {
  console.error('--out 뒤에 파일 이름이 필요합니다');
  process.exit(1);
}
const OUT = outAt >= 0 ? args[outAt + 1] : 'src/data/incheon-chart.json';
const input = args.find((a, i) => !a.startsWith('--') && i !== outAt + 1) ?? 'data/geo/raw/인천섬_197개_자료현황.csv';
const refit = args.includes('--refit');
const REGIONS = 'data/geo/raw/regions.json';
const REGISTRY = 'src/data/island-registry.json';
const OUTLINE = 'assets/terrain/ijak.outline.json';
const TERRAIN = 'public/terrain/ijak.json';
/** 원점을 맞출 섬: 지금 윤곽에 있고 실제 위치가 같은 곳(카드 번호) */
const FIT_CARDS = ['daeijak', 'soijak', 'seungbong'] as const;
/**
 * 공식 대표점이 없는 섬 가운데 윤곽 파일이 있는 섬의 '제안 자리'를 만들 권역(윤곽 파일의 섬 id → 명부 ID).
 * 굴업도·백아도·울도는 지형 타일이 없어서 아직 없다(개발 계획 07의 R-3).
 */
const PROPOSALS: readonly { region: string; outline: string; command: string; islands: Readonly<Record<string, string>> }[] = [
  {
    region: 'deokjeok',
    outline: 'assets/terrain/deokjeok.outline.json',
    command: 'npm run geo:region -- --name deokjeok --east -11800 --south -6500',
    islands: { deokjeokdo: '287201008', soyado: '287201009', mungapdo: '287201010' },
  },
];

function die(lines: string[]): never {
  for (const l of lines) console.error(l);
  process.exit(1);
}

for (const f of [input, REGISTRY, OUTLINE, TERRAIN]) {
  if (!existsSync(f)) {
    die([`파일이 없습니다: ${f}`, f === input ? '구글 드라이브의 인천섬_197개_자료현황.csv를 data/geo/raw/에 넣고 다시 돌리세요(이 폴더는 git에 올라가지 않습니다).' : '저장소가 온전한지 확인하세요.']);
  }
}

// 1) 대표점 읽기(값은 메모리에만)
const { points, errors } = readPoints(readFileSync(input, 'utf8'));
if (errors.length) die(['명부 CSV의 대표점에 문제가 있습니다:', ...errors.map((e) => ' - ' + e)]);

// 2) 명부와 짝 맞추기: 대표점이 있는 섬이 같아야 한다
const reg = JSON.parse(readFileSync(REGISTRY, 'utf8')) as RegistryFile;
const regErrs = validateRegistry(reg);
if (regErrs.length) die(['섬 명부가 검사를 통과하지 못했습니다(npm run geo:registry로 다시 만드세요):', ...regErrs.map((e) => ' - ' + e)]);
const withPoint = new Set(reg.islands.filter((s) => s.hasPoint).map((s) => s.id));
const missing = [...withPoint].filter((id) => !points.has(id));
const extra = [...points.keys()].filter((id) => !withPoint.has(id));
if (missing.length || extra.length) {
  die([
    '명부(island-registry.json)와 CSV의 대표점이 맞지 않습니다. npm run geo:registry를 먼저 돌리세요.',
    ` - CSV에 점이 없는 섬 ${missing.length}곳, 명부에 점이 없다고 적힌 섬 ${extra.length}곳`,
  ]);
}

// 3) 게임 좌표의 배율(실제 m → 게임 m)
const terrain = JSON.parse(readFileSync(TERRAIN, 'utf8')) as { scale: number; size: number };
if (!(terrain.scale > 0) || !(terrain.size > 0)) die(['지형 자료(ijak.json)의 scale·size가 올바르지 않습니다']);
const scale = terrain.scale;
const half = terrain.size / 2;

// 4) 원점: 파일이 있으면 그대로, 없거나 --refit이면 맞춘다
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function readOrigin(): LatLon | null {
  if (refit || !existsSync(REGIONS)) return null;
  const j = JSON.parse(readFileSync(REGIONS, 'utf8')) as { ijak?: { lat?: unknown; lon?: unknown } };
  const o = j.ijak;
  if (o && isNum(o.lat) && isNum(o.lon)) return { lat: o.lat, lon: o.lon };
  console.warn('주의: regions.json에 ijak 원점이 없어 새로 맞춥니다');
  return null;
}

if (refit) {
  const notes = (JSON.parse(readFileSync(OUTLINE, 'utf8')) as { notes?: string }).notes ?? '';
  if (notes.includes('코페르니쿠스')) {
    die([
      '--refit을 하지 않습니다: 지금 윤곽은 지형 자료(코페르니쿠스)에서 딴 것이라 원점이 이미 맞습니다.',
      '큰 섬의 공식 대표점은 윤곽의 가운데가 아니라서, 가운데에 맞추면 원점이 수백 m 어긋나고 지형·장소 파일과도 틀어집니다.',
      '윤곽이 손으로 그린 것일 때만 쓰는 선택입니다.',
    ]);
  }
}

let origin = readOrigin();
if (origin) {
  console.log(`원점: ${REGIONS}의 값을 씁니다(다시 맞추려면 --refit)`);
} else {
  const outline = JSON.parse(readFileSync(OUTLINE, 'utf8')) as { islands: Array<{ name: string; outline: Array<[number, number]> }> };
  const pairs: FitPair[] = [];
  for (const card of FIT_CARDS) {
    const f = FACTS[card];
    const real = f.registryId ? points.get(f.registryId) : undefined;
    const isl = outline.islands.find((s) => s.name === f.name);
    if (!real || !isl) die([`원점을 맞출 수 없습니다: ${f.name}의 대표점 또는 윤곽이 없습니다`]);
    pairs.push({ name: f.name, real, model: polygonCentroid(isl.outline) });
  }
  const fit = fitOrigin(pairs);
  origin = fit.origin;
  mkdirSync(dirname(REGIONS), { recursive: true });
  const rounded = { lat: Math.round(origin.lat * 1e6) / 1e6, lon: Math.round(origin.lon * 1e6) / 1e6 };
  origin = rounded;
  let existingRegions: Record<string, unknown> = {};
  if (existsSync(REGIONS)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(REGIONS, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existingRegions = parsed as Record<string, unknown>;
    } catch { /* 새 파일로 덮어쓴다 */ }
  }
  writeFileSync(
    REGIONS,
    JSON.stringify(
      {
        ...existingRegions,
        _메모: '권역 원점(실제 위치). 이 파일은 git에 올라가지 않습니다. 화면·기록·보고에 값을 쓰지 않습니다(AGENT_RULES 10).',
        ijak: { ...rounded, 맞춘_섬: pairs.map((p) => p.name), 맞춤_방식: '옮기기만 맞춤(돌리기·늘리기 없음), 지금 윤곽의 섬 가운데 기준' },
      },
      null,
      1,
    ) + '\n',
  );
  console.log(`원점: 대이작도·소이작도·승봉도로 맞춰 ${REGIONS}에 적었습니다(${fit.iterations}번 만에 수렴)`);
  for (const r of fit.residuals) console.log(`  ${r.name}: 모형과 대표점의 어긋남 실제 ${Math.round(r.metres)} m = 게임 ${Math.round(r.metres * scale)} m`);
}

// 5) 게임 m로 바꾸기
const official = [...withPoint].sort().map((id) => toChartPoint(id, points.get(id) as LatLon, origin as LatLon, scale));

// 5-1) 제안 자리: 대표점이 없는 섬 가운데 윤곽 파일이 있는 섬. 윤곽 안쪽에서 해안까지 가장 먼 점(AI가 제안, 사람이 확인)
const regionsRaw = existsSync(REGIONS) ? (JSON.parse(readFileSync(REGIONS, 'utf8')) as Record<string, { lat?: unknown; lon?: unknown } | undefined>) : {};
const proposed: { id: string; p: true; x: number; z: number }[] = [];
const proposedNames = new Map<string, string>();
for (const pr of PROPOSALS) {
  if (!existsSync(pr.outline)) die([`파일이 없습니다: ${pr.outline}`, '저장소가 온전한지 확인하세요.']);
  const ro = regionsRaw[pr.region];
  if (!ro || !isNum(ro.lat) || !isNum(ro.lon)) {
    die([
      `${REGIONS}에 '${pr.region}' 권역의 원점이 없어 제안 자리를 만들 수 없습니다.`,
      `먼저 ${pr.command} 를 돌리세요(원점은 git에 올라가지 않는 파일에 적힙니다).`,
    ]);
  }
  const regionOrigin: LatLon = { lat: ro.lat, lon: ro.lon };
  const ol = JSON.parse(readFileSync(pr.outline, 'utf8')) as { islands: Array<{ id: string; name: string; outline: Array<[number, number]> }> };
  for (const [outlineId, regId] of Object.entries(pr.islands)) {
    const isl = ol.islands.find((i) => i.id === outlineId);
    if (!isl) die([`${pr.outline}에 섬 '${outlineId}'가 없습니다`]);
    const rs = reg.islands.find((i) => i.id === regId);
    if (!rs) die([`명부에 ${regId}(${isl.name})가 없습니다`]);
    if (rs.hasPoint) die([`${isl.name}(${regId})은 공식 대표점이 있어 제안 자리를 만들지 않습니다(PROPOSALS에서 빼세요)`]);
    const pole = innermostPoint(isl.outline);
    if (!pole) die([`${isl.name}의 윤곽에서 안쪽 점을 찾지 못했습니다`]);
    const pt = proposeChartPoint(regId, pole, regionOrigin, origin as LatLon, scale);
    proposed.push({ id: pt.id, p: true, x: pt.x, z: pt.z });
    proposedNames.set(regId, isl.name);
  }
}
const islands = [...official, ...proposed].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const chart: ChartFile = { format: 'iiv-incheon-chart', version: 1, unit: 'game-m', islands };
const bad = validateChart(chart, reg);
if (bad.length) die(['만든 해도 자리가 검사를 통과하지 못했습니다:', ...bad.map((e) => ' - ' + e)]);

// 한 섬이 한 줄이라 바뀐 곳을 git에서 읽기 쉽다
const body = islands.map((s) => `  ${JSON.stringify(s)}`).join(',\n');
writeFileSync(OUT, `{\n "format": "iiv-incheon-chart",\n "version": 1,\n "unit": "game-m",\n "islands": [\n${body}\n ]\n}\n`);

// 6) 알림: 게임 m와 개수만
const xs = islands.map((s) => s.x);
const zs = islands.map((s) => s.z);
const range = (a: number[]) => `${Math.min(...a)} ~ ${Math.max(...a)}`;
console.log(`해도 자리: ${OUT}`);
console.log(`  공식 대표점이 있는 섬 ${official.length}곳 + 제안 자리 ${proposed.length}곳 / 명부 ${reg.islands.length}곳 → 자리 없이 목록에만 ${reg.islands.length - islands.length}곳`);
for (const q of proposed) console.log(`  제안(AI가 지형 자료에서 정함, 사람이 확인): ${proposedNames.get(q.id)} x ${q.x}, z ${q.z}`);
console.log(`  게임 m 범위: x ${range(xs)}, z ${range(zs)}`);
const inside = (s: { x: number; z: number }) => Math.abs(s.x) <= half && Math.abs(s.z) <= half;
const inArea = official.filter(inside);
console.log(`  지금 바다의 네모(±${half} 게임 m) 안의 대표점: ${inArea.length}곳`);
for (const card of ['daeijak', 'soijak', 'seungbong', 'mokseom-road'] as const) {
  const rid = FACTS[card].registryId;
  const s = rid ? islands.find((x) => x.id === rid) : undefined;
  if (s) console.log(`  ${FACTS[card].name}: x ${s.x}, z ${s.z} (${inside(s) ? '네모 안' : '네모 밖'})`);
}
