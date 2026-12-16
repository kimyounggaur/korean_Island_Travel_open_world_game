/**
 * 국립해양조사원 TideBED 예측 조위 받기 → data/tide/raw/ 에 원문 저장 → (항목 이름을 정하면) data/tide/series.json
 *
 * .env.local에 넣을 것(값은 화면과 기록에 찍지 않는다):
 *   DATA_GO_KR_KEY   공공데이터포털 인증키(일반 인증키 Decoding)
 *   TIDEBED_URL      TideBED 상세기능의 요청 주소(활용신청 승인 뒤 상세 화면이나 활용가이드에 있음)
 *   TIDE_LAT, TIDE_LON   풀등 지점의 위도·경도(게임 화면과 저장소 문서에는 적지 않음)
 *   TIDE_START       받기 시작할 날(yyyyMMdd), TIDE_DAYS 받을 날 수(기본 30), TIDE_MIN 간격(분, 기본 10)
 * 응답 항목 이름은 공개 페이지에 없다. 처음 한 번 원문을 받아 항목 이름을 확인한 뒤
 * data/tide/fields.json 에 {"time": "...", "level": "...", "msl": "..."} 로 적는다(비밀값 아님, 저장소에 올림).
 *   time  선택지점 예측 일시 / level  선택지점 예측 조위(cm) / msl  평균해면(cm)
 * 한 번만 바꿔 보려면 --time-field= --level-field= --msl-field= 를 붙인다.
 *
 * 쓰는 법: npm run tide:fetch                    (받기 + 정리)
 *          npm run tide:fetch -- --normalize-only (이미 받은 원문만 다시 정리. 인증키 없이 됨)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { loadEnvLocal, need, redact, safeFetch } from './lib/env';
import { buildTideBedUrl, findItems, normalizeTideItems, resolveFields, type TideFields } from './lib/tidebed';
import type { TideSeries } from '../src/tide/tide-file';

loadEnvLocal();
const normalizeOnly = process.argv.includes('--normalize-only');
const min = Number(process.env.TIDE_MIN || 10);
if (!Number.isInteger(min) || min <= 0) {
  console.error(`TIDE_MIN은 1 이상의 정수여야 합니다: ${process.env.TIDE_MIN}`);
  process.exit(1);
}
const rawDir = 'data/tide/raw';
const fieldsPath = 'data/tide/fields.json';

if (normalizeOnly) {
  normalize();
} else {
  await fetchAll();
  normalize();
}

function parse(text: string, where: string, secrets: readonly string[] = []): unknown {
  try {
    return JSON.parse(text);
  } catch {
    console.error(`${where}: 응답이 JSON이 아닙니다(인증키·요청 주소·변수 확인). 앞부분:\n${redact(text.slice(0, 300), secrets)}`);
    process.exit(1);
  }
}

async function fetchAll(): Promise<void> {
  const key = need('DATA_GO_KR_KEY', '공공데이터포털 마이페이지의 일반 인증키(Decoding)');
  const base = need('TIDEBED_URL', 'TideBED 상세기능 요청 주소');
  const lat = need('TIDE_LAT', '풀등 지점 위도');
  const lon = need('TIDE_LON', '풀등 지점 경도');
  const start = need('TIDE_START', '예: 20270401');
  const secrets = [key, lat, lon];
  const days = Number(process.env.TIDE_DAYS || 30);
  if (!Number.isInteger(days) || days <= 0) {
    console.error(`TIDE_DAYS는 1 이상의 정수여야 합니다: ${process.env.TIDE_DAYS}`);
    process.exit(1);
  }
  if (!/^\d{8}$/.test(start)) {
    console.error('TIDE_START는 yyyyMMdd 8자리여야 합니다(예: 20270401)');
    process.exit(1);
  }
  const day0 = new Date(`${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}T00:00:00+09:00`);
  if (Number.isNaN(day0.getTime())) {
    console.error('TIDE_START 날짜가 올바르지 않습니다');
    process.exit(1);
  }
  mkdirSync(rawDir, { recursive: true });
  const ymd = (d: Date) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  for (let k = 0; k < days; k++) {
    const d = ymd(new Date(day0.getTime() + k * 86400e3));
    for (let page = 1; page <= 20; page++) {
      const url = buildTideBedUrl(base, { key, lat, lon, date: d, min, page, rows: 300 });
      const res = await safeFetch(url, { secrets });
      const text = await res.text();
      if (!res.ok) {
        console.error(`받기 실패 ${res.status}: ${redact(url, secrets)}\n${redact(text.slice(0, 300), secrets)}`);
        process.exit(1);
      }
      const items = findItems(parse(text, `${d} ${page}쪽`, secrets));
      if (page === 1 && items.length === 0) {
        console.error(`${d}: 자료가 0개입니다. 응답 앞부분(결과 코드와 메시지를 보세요):\n${redact(text.slice(0, 300), secrets)}`);
        process.exit(1);
      }
      writeFileSync(`${rawDir}/${d}-p${page}.json`, text);
      console.log(`${d} ${page}쪽: ${items.length}개`);
      if (items.length < 300) break;
    }
  }
}

function normalize(): void {
  if (!existsSync(rawDir)) return void console.error('받은 원문이 없습니다. 먼저 npm run tide:fetch 를 돌리세요.');
  const files = readdirSync(rawDir).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) return void console.error('받은 원문이 없습니다.');
  const first = findItems(parse(readFileSync(`${rawDir}/${files[0]}`, 'utf8'), files[0]));
  const file = existsSync(fieldsPath) ? (JSON.parse(readFileSync(fieldsPath, 'utf8')) as Partial<TideFields>) : undefined;
  const fields = resolveFields(process.argv, process.env, file);
  if (!fields) {
    console.log('원문 첫 항목의 이름들(이 중에서 고르세요):');
    console.log(Object.keys((first[0] as Record<string, unknown>) ?? {}).join(', '));
    console.log(`고른 이름을 ${fieldsPath} 에 {"time": "...", "level": "...", "msl": "..."} 로 적고 npm run tide:fetch -- --normalize-only 를 돌리세요.`);
    return;
  }
  const all = files.flatMap((f) => findItems(parse(readFileSync(`${rawDir}/${f}`, 'utf8'), f)));
  const { startISO, values } = normalizeTideItems(all, fields, min);
  const series: TideSeries = {
    format: 'iiv-tide-series',
    version: 1,
    source: '국립해양조사원, TideBED 예측 조위(공공누리 제1유형)',
    startISO,
    intervalMin: min,
    values,
  };
  mkdirSync('data/tide', { recursive: true });
  writeFileSync('data/tide/series.json', JSON.stringify(series) + '\n');
  console.log(`정리했습니다: data/tide/series.json (${values.length}개, ${(values.length * min / 60 / 24).toFixed(1)}일)`);
}
