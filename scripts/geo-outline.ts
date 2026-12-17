/**
 * 지형 후보 → 윤곽 파일(설계 05의 A-2, 개발 계획 07의 R-3). 대이작도 권역의 규칙은 scripts/lib/outline-from-dem.ts에,
 * 덕적도 권역의 규칙은 scripts/lib/outline-region.ts에 있다.
 *
 * 쓰는 법
 *   npm run geo:terrain -- --size 12000 --level 3      (먼저: DEM 타일에서 후보 만들기)
 *   npm run geo:outline                                (후보 → assets/terrain/ijak.outline.json)
 *   npm run geo:outline -- --region deokjeok           (덕적도 권역: 후보 → assets/terrain/deokjeok.outline.json)
 *   npm run geo:outline -- --force                     (사람이 다듬은 윤곽 위에 덮어쓸 때만)
 *   선택: --region <권역>(기본 ijak)  --candidates <파일>  --out <파일>
 *
 * 사람이 편집기에서 다듬은 윤곽(notes에 '다듬기 전이다'가 없는 코페르니쿠스 윤곽)은 --force 없이는 덮어쓰지 않는다.
 * 이 스크립트는 raw 폴더(git에 올라가지 않음)의 후보를 읽고, 위도·경도·원점은 다루지 않는다(AGENT_RULES 10).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { OutlineBuildError, PENDING_MARK, buildOutline, stringifyOutline } from './lib/outline-from-dem';
import { DEOKJEOK_SPEC, buildRegionOutline, type RegionBuildResult } from './lib/outline-region';
import type { CandidatesFile } from './lib/terrain-run';
import type { Outline } from '../src/world/outline';

const args = process.argv.slice(2);
const opt = (name: string, def: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const REGION = opt('region', 'ijak');
const CAND = opt('candidates', `data/geo/raw/terrain/${REGION}/candidates.json`);
const OUT = opt('out', `assets/terrain/${REGION}.outline.json`);
const force = args.includes('--force');
/** 권역별 상자 크기 안내(후보가 없을 때 알려 주는 명령) */
const HOW: Record<string, string> = {
  ijak: 'npm run geo:terrain -- --size 12000 --level 3',
  deokjeok: 'npm run geo:region -- --name deokjeok --east -11800 --south -6500 (원점, 한 번) 그리고 npm run geo:terrain -- --region deokjeok --size 16000 --level 3 --max-points 300 --max-peaks 14',
};
if (!(REGION in HOW)) {
  console.error(`알 수 없는 권역입니다: ${REGION} (지금 있는 것: ${Object.keys(HOW).join(', ')})`);
  process.exit(1);
}

function die(lines: string[]): never {
  for (const l of lines) console.error(l);
  process.exit(1);
}

if (!existsSync(CAND)) die([`후보 파일이 없습니다: ${CAND}`, `먼저 ${HOW[REGION]} 을 돌리세요(DEM 타일은 data/geo/raw/dem-*/ 에 있어야 합니다).`]);

// 사람이 다듬은 윤곽 보호
if (existsSync(OUT) && !force) {
  try {
    const old = JSON.parse(readFileSync(OUT, 'utf8')) as { notes?: string };
    const notes = old.notes ?? '';
    if (notes.includes('코페르니쿠스') && !notes.includes(PENDING_MARK)) {
      die([`${OUT}은(는) 사람이 다듬은 윤곽으로 보여서 덮어쓰지 않습니다.`, '정말 새로 만들려면 --force를 붙이세요(다듬은 것이 사라집니다. 먼저 파일을 따로 복사해 두세요).']);
    }
  } catch {
    die([`${OUT}을(를) 읽지 못했습니다. 파일이 깨졌으면 지우고 다시 돌리세요.`]);
  }
}

let cand: CandidatesFile;
try {
  cand = JSON.parse(readFileSync(CAND, 'utf8')) as CandidatesFile;
} catch {
  die([`후보 파일을 읽지 못했습니다: ${CAND}`]);
}
if (cand.format !== 'iiv-terrain-candidates' || cand.version !== 1) die(['후보 파일의 형식이 맞지 않습니다(geo:terrain이 만든 파일이어야 합니다)']);

try {
  let outline: Outline;
  let report: string[];
  let next: string;
  if (REGION === 'ijak') {
    const r = buildOutline(cand);
    outline = r.outline;
    report = r.report;
    next = 'npm run terrain:build -- assets/terrain/ijak.outline.json public/terrain/ijak --n=512, 그리고 장소 파일(npx tsx scripts/make-ijak-places.ts)';
  } else {
    const r: RegionBuildResult = buildRegionOutline(cand, DEOKJEOK_SPEC);
    outline = r.outline;
    report = r.report;
    next = `npm run terrain:build -- ${OUT} public/terrain/${REGION} --n=512 (장소 파일은 R-4에서 만듭니다)`;
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, stringifyOutline(outline));
  console.log(`윤곽 파일을 만들었습니다: ${OUT}`);
  console.log(`  권역 한 변 ${outline.size} m, 땅 높이 ${cand.level} m, 섬 ${outline.islands.length}개, 모래톱 ${outline.sandbars.length}개`);
  for (const line of report) console.log('  ' + line);
  console.log(`  다음: ${next}`);
  console.log('  사람 확인: 편집기(/tools/outline-editor.html)에서 이 윤곽과 지형 밑그림(preview.png)을 겹쳐 보고 다듬습니다.');
} catch (e) {
  if (e instanceof OutlineBuildError) die(['윤곽을 만들지 못했습니다:', e.message]);
  throw e;
}
