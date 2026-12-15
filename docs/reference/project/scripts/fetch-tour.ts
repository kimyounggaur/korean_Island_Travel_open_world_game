/**
 * 한국관광공사 국문 관광정보 서비스 받기(단계 9에서 완성한다).
 * 서비스 주소는 공공데이터포털에서 확인했다: https://apis.data.go.kr/B551011/KorService2
 * 기능별 요청 이름(예: 위치기반·지역기반 관광정보조회, 공통정보조회, 이미지정보조회)과 요청 변수,
 * 사진의 공공누리 유형을 알려 주는 항목은 국문 매뉴얼로 확인해 아래 값을 채운다.
 *
 * .env.local:
 *   DATA_GO_KR_KEY      공공데이터포털 인증키(Decoding)
 *   TOUR_LIST_URL       목록 기능의 전체 요청 주소(서비스 주소 + 기능 이름)
 *   TOUR_LIST_PARAMS    그 기능의 나머지 요청 변수(예: 'MobileOS=ETC&MobileApp=IslandVoyage&_type=json&...')
 * 받은 원문은 data/tour/raw/ 에 저장한다. 정리(data → src/data/islands.json)는 단계 9의 지시에 따른다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadEnvLocal, need, redact } from './lib/env';
import { findItems } from './lib/tidebed';

loadEnvLocal();
const key = need('DATA_GO_KR_KEY', '공공데이터포털 마이페이지의 일반 인증키(Decoding)');
const listUrl = need('TOUR_LIST_URL', '국문 매뉴얼의 목록 기능 요청 주소');
const extra = process.env.TOUR_LIST_PARAMS ?? '';
mkdirSync('data/tour/raw', { recursive: true });

const u = new URL(listUrl);
u.searchParams.set('serviceKey', key);
for (const [k, v] of new URLSearchParams(extra)) u.searchParams.set(k, v);
const res = await fetch(u);
const text = await res.text();
if (!res.ok) {
  console.error(`받기 실패 ${res.status}: ${redact(u.toString())}\n${text.slice(0, 300)}`);
  process.exit(1);
}
const file = `data/tour/raw/list-${Date.now()}.json`;
writeFileSync(file, text);
const items = findItems(JSON.parse(text));
console.log(`받았습니다: ${file} (${items.length}개)`);
console.log('첫 항목의 이름들:', Object.keys(items[0] ?? {}).join(', '));
