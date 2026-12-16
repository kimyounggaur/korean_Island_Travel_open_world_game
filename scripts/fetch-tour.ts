/**
 * 한국관광공사 국문 관광정보 서비스 받기 → data/tour/raw/ 에 원문 저장 → src/data/islands.json 정리
 *
 * 서비스 주소와 기능 이름은 공공데이터포털 안내 페이지에서 확인했다(15101578, KorService2).
 *   searchKeyword2 (keyword)      섬 이름·지명으로 찾기
 *   detailCommon2  (contentId)    소개글(overview)
 *   detailImage2   (contentId)    사진과 공공누리 유형
 *
 * .env.local에 넣을 것(값은 화면과 기록에 찍지 않는다):
 *   DATA_GO_KR_KEY          공공데이터포털 인증키(일반 인증키 Decoding). 한국관광공사 국문 관광정보 서비스 활용신청이 승인돼 있어야 한다.
 * 바꿔 쓸 일이 있을 때만(모두 선택):
 *   TOUR_BASE_URL           기본 https://apis.data.go.kr/B551011/KorService2
 *   TOUR_LIST_URL           목록 기능의 전체 주소(기본 TOUR_BASE_URL/searchKeyword2)
 *   TOUR_LIST_PARAMS        공통 요청 변수(기본 MobileOS=ETC&MobileApp=IslandVoyage&_type=json&numOfRows=50&pageNo=1&arrange=A)
 *   TOUR_PHOTO_TYPE_FIELD   사진의 공공누리 유형이 든 항목 이름(기본 cpyrhtDivCd). 첫 응답의 항목 이름과 다르면 이 값을 바꾼다.
 *   TOUR_PHOTO_TYPE_OK      제1유형을 뜻하는 값(기본 Type1)
 *
 * 사진의 유형 항목이 없거나 제1유형이 아니면 사진은 쓰지 않는다. 처음 받을 때 아래에 찍히는
 * "사진 유형 항목" 줄로 항목 이름이 맞는지 확인한다.
 *
 * 쓰는 법: npm run tour:fetch                    (받기 + 정리)
 *          npm run tour:fetch -- --normalize-only (이미 받은 원문만 다시 정리. 인증키 없이 됨)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { CARD_IDS, FACTS } from '../src/data/island-facts';
import { loadEnvLocal, need, redact, safeFetch } from './lib/env';
import {
  DEFAULT_BASE,
  DEFAULT_PARAMS,
  DEFAULT_PHOTO_FIELD,
  DEFAULT_PHOTO_OK,
  buildIslands,
  buildTourUrl,
  groupRaw,
  headerError,
  itemsOf,
  parseRawName,
  rawName,
  selectForDetail,
  summarizeIslands,
  type RawFile,
} from './lib/tour';

loadEnvLocal();
const normalizeOnly = process.argv.includes('--normalize-only');
const rawDir = 'data/tour/raw';
const outPath = 'src/data/islands.json';
const rule = { field: process.env.TOUR_PHOTO_TYPE_FIELD || DEFAULT_PHOTO_FIELD, ok: process.env.TOUR_PHOTO_TYPE_OK || DEFAULT_PHOTO_OK };

if (!normalizeOnly) await fetchAll();
normalize();

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function call(url: string, kind: RawFile['kind'], key: string, sub: string | undefined, secrets: readonly string[]): Promise<unknown> {
  const res = await safeFetch(url, { secrets });
  const text = await res.text();
  if (!res.ok) {
    console.error(`받기 실패 ${res.status}: ${redact(url, secrets)}\n${redact(text.slice(0, 300), secrets)}`);
    process.exit(1);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // 인증키 오류 등은 JSON이 아니라 XML 글로 올 때가 있다
    console.error(`응답이 JSON이 아닙니다(인증키·요청 주소·변수 확인): ${redact(url, secrets)}\n${redact(text.slice(0, 300), secrets)}`);
    process.exit(1);
  }
  const err = headerError(json);
  if (err) {
    console.error(`응답 오류: ${redact(err, secrets)}\n  ${redact(url, secrets)}`);
    process.exit(1);
  }
  mkdirSync(rawDir, { recursive: true });
  writeFileSync(`${rawDir}/${rawName({ kind, key, sub, seq: Date.now() })}`, text);
  await sleep(150); // 서버에 부담을 주지 않도록 천천히
  return json;
}

async function fetchAll(): Promise<void> {
  const key = need('DATA_GO_KR_KEY', '공공데이터포털 마이페이지의 일반 인증키(Decoding)');
  const secrets = [key];
  const base = (process.env.TOUR_BASE_URL || (process.env.TOUR_LIST_URL ? process.env.TOUR_LIST_URL.replace(/\/[^/]*$/, '') : DEFAULT_BASE)).replace(/\/+$/, '');
  const listOp = process.env.TOUR_LIST_URL ? process.env.TOUR_LIST_URL.replace(/^.*\//, '') : 'searchKeyword2';
  const params = process.env.TOUR_LIST_PARAMS || DEFAULT_PARAMS;
  console.log(`관광정보 받기: ${base}/${listOp}`);

  // 1. 카드마다 낱말로 찾기
  const seenWords = new Set<string>();
  for (const id of CARD_IDS) {
    for (const word of FACTS[id].keywords) {
      const k = `${id}:${word}`;
      if (seenWords.has(k)) continue;
      seenWords.add(k);
      const json = await call(buildTourUrl(base, listOp, key, params, { keyword: word }), 'list', id, word, secrets);
      console.log(`  찾기 ${FACTS[id].name} ← "${word}": ${itemsOf(json).length}개`);
    }
  }

  // 2. 카드마다 대표 항목 몇 개의 소개글과 사진
  const grouped = groupRaw(loadRaw());
  const detailParams = new URLSearchParams(params);
  for (const k of ['numOfRows', 'pageNo', 'arrange']) detailParams.delete(k);
  const done = new Set<string>();
  for (const id of CARD_IDS) {
    for (const it of selectForDetail(grouped[id].list, id)) {
      if (done.has(it.contentid)) continue;
      done.add(it.contentid);
      await call(buildTourUrl(base, 'detailCommon2', key, detailParams, { contentId: it.contentid }), 'common', it.contentid, undefined, secrets);
      const img = await call(buildTourUrl(base, 'detailImage2', key, detailParams, { contentId: it.contentid, imageYN: 'Y', numOfRows: 10, pageNo: 1 }), 'image', it.contentid, undefined, secrets);
      console.log(`  자세히 ${FACTS[id].name} ← ${it.title}(${it.contentid}): 사진 ${itemsOf(img).length}장`);
    }
  }
}

function loadRaw(): RawFile[] {
  if (!existsSync(rawDir)) return [];
  const out: RawFile[] = [];
  for (const name of readdirSync(rawDir)) {
    const meta = parseRawName(name);
    if (!meta) continue;
    try {
      out.push({ ...meta, json: JSON.parse(readFileSync(`${rawDir}/${name}`, 'utf8')) });
    } catch {
      console.warn(`읽지 못한 원문을 건너뜁니다: ${name}`);
    }
  }
  return out;
}

/** 원문 → src/data/islands.json. 검사를 통과하지 못하면 파일을 바꾸지 않는다. */
function normalize(): void {
  const files = loadRaw();
  if (!files.length) {
    console.log(`원문이 없습니다(${rawDir}). 먼저 npm run tour:fetch 로 받아 주세요. ${outPath}는 그대로 둡니다.`);
    return;
  }
  const { file, errors } = buildIslands(files, rule, new Date());
  if (errors.length) {
    console.error('정리 결과가 검사를 통과하지 못했습니다. 파일을 바꾸지 않았습니다:');
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }
  writeFileSync(outPath, JSON.stringify(file, null, 2) + '\n');
  console.log(`\n${outPath} 를 갱신했습니다(기준일 ${file.asOf ?? '없음'}):`);
  for (const line of summarizeIslands(file)) console.log('  ' + line);

  // 사진 유형 항목 이름 확인용: 받은 이미지 항목들 중 유형 항목이 있었는지
  const g = groupRaw(files);
  const imgs = [...g[CARD_IDS[0]].images.values()].flat(); // 이미지 원문은 카드마다 같은 것이 들어 있으니 한 카드 것만 센다
  const withField = imgs.filter((im) => rule.field in im);
  const values = [...new Set(withField.map((im) => String(im[rule.field])))];
  console.log(
    `\n사진 유형 항목: "${rule.field}" — 받은 사진 ${imgs.length}장 중 ${withField.length}장에 있음` +
      (values.length ? `, 값: ${values.join(', ')}(제1유형으로 보는 값: ${rule.ok})` : '') +
      (imgs.length && !withField.length ? '\n  ! 이 항목이 없어서 사진을 쓰지 않았습니다. 받은 사진의 항목 이름: ' + Object.keys(imgs[0]).join(', ') : ''),
  );
  console.log('항목 이름이 다르면 .env.local에 TOUR_PHOTO_TYPE_FIELD=<이름> 을 넣고 npm run tour:fetch -- --normalize-only 를 다시 실행하세요.');
}
