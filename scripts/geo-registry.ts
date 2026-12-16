/**
 * 인천 섬 명부 만들기(설계 05의 B-1)
 *   명부 CSV(구글 드라이브의 인천섬_197개_자료현황.csv를 data/geo/raw/에 둔 것)
 *   → src/data/island-registry.json(게임에 들어감, 좌표 없음)
 *   → data/geo/grade-review.csv(사람이 등급을 확인하는 검수표)
 *
 * 쓰는 법: npm run geo:registry
 *          npm run geo:registry -- <CSV 경로> --asof="2026년 12월"
 * 검수표의 '사람_등급'(①~⑥ 또는 1~6)과 '검수'(O) 칸을 채우고 다시 돌리면 명부에 반영된다. 다른 칸은 다시 만들어진다.
 * CSV의 위도·경도는 '있는지'만 보고, 값은 어디에도 옮기거나 찍지 않는다(AGENT_RULES 10).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CARD_IDS, FACTS, type Grade } from '../src/data/island-facts';
import { validateRegistry } from '../src/data/island-registry';
import { buildRegistry, readList, readReview, reviewCsv, summarize } from './lib/registry';

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith('--')) ?? 'data/geo/raw/인천섬_197개_자료현황.csv';
const asOfArg = args.find((a) => a.startsWith('--asof='))?.slice('--asof='.length);
const OUT = 'src/data/island-registry.json';
const REVIEW = 'data/geo/grade-review.csv';

if (!existsSync(input)) {
  console.error(`명부 CSV가 없습니다: ${input}`);
  console.error('구글 드라이브의 인천섬_197개_자료현황.csv를 data/geo/raw/에 넣고 다시 돌리세요(이 폴더는 git에 올라가지 않습니다).');
  process.exit(1);
}

const now = new Date();
const asOf = asOfArg ?? `${now.getFullYear()}년 ${now.getMonth() + 1}월`;
if (!/^\d{4}년 \d{1,2}월$/.test(asOf)) {
  console.error('--asof는 "2026년 12월"처럼 연·월만 적어야 합니다');
  process.exit(1);
}

const { rows, errors } = readList(readFileSync(input, 'utf8'));
if (errors.length) {
  console.error('명부 CSV에 문제가 있습니다:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

// 게임에서 정한 등급: 카드가 있는 섬(대이작도·소이작도·승봉도는 ① 걷는 섬, 목섬은 ③ 물때에 걷는 곳)
const game: Record<string, Grade> = {};
for (const id of CARD_IDS) {
  const f = FACTS[id];
  if (f.registryId) game[f.registryId] = f.grade;
}
for (const rid of Object.keys(game)) if (!rows.some((r) => r.id === rid)) console.warn(`주의: 카드에 짝지은 공식 ID ${rid}가 명부에 없습니다`);

let review;
if (existsSync(REVIEW)) {
  const r = readReview(readFileSync(REVIEW, 'utf8'));
  for (const e of r.errors) console.warn('주의: ' + e);
  review = r.review;
  const ids = new Set(rows.map((x) => x.id));
  for (const id of review.keys()) if (!ids.has(id)) console.warn(`주의: 검수표의 ${id}가 명부에 없어 검수표에서 빠집니다`);
}

const base = buildRegistry(rows, { asOf, game });
const reg = buildRegistry(rows, { asOf, game, review });
const bad = validateRegistry(reg);
if (bad.length) {
  console.error('만든 명부가 검사를 통과하지 못했습니다:');
  for (const e of bad) console.error(' - ' + e);
  process.exit(1);
}

writeFileSync(OUT, JSON.stringify(reg, null, 1) + '\n');
mkdirSync(dirname(REVIEW), { recursive: true });
writeFileSync(REVIEW, reviewCsv(base, review));

console.log(`명부: ${OUT}`);
console.log(`검수표: ${REVIEW} (스프레드시트에서 열어 '사람_등급'과 '검수' 칸을 채우세요)`);
for (const l of summarize(reg)) console.log('  ' + l);
