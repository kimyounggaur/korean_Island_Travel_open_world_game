/**
 * 한국관광공사 국문 관광정보 서비스(KorService2)의 원문 → src/data/islands.json 정리. 네트워크를 쓰지 않는 순수 함수들.
 *
 * 확인한 것(공공데이터포털 '한국관광공사_국문 관광정보 서비스_GW' 안내 페이지):
 *   서비스 주소 https://apis.data.go.kr/B551011/KorService2
 *   키워드 검색 searchKeyword2(keyword), 공통정보 detailCommon2(contentId), 이미지정보 detailImage2(contentId, imageYN)
 *   공통 변수 MobileOS, MobileApp, serviceKey, _type=json, numOfRows, pageNo
 *   관광타입 12 관광지, 14 문화시설, 15 축제공연행사, 25 여행코스, 28 레포츠, 32 숙박, 38 쇼핑, 39 음식점
 * 확인하지 못한 것: 응답 항목 이름. 안내 페이지에 없다. 아래 값은 TourAPI 응답에서 흔히 쓰이는 이름이며,
 * 처음 받은 원문의 항목 이름과 다르면 .env.local의 TOUR_PHOTO_TYPE_FIELD, TOUR_PHOTO_TYPE_OK로 바꾼다.
 * 사진의 공공누리 유형을 알려 주는 항목을 못 찾으면 사진은 쓰지 않는다(안전한 쪽).
 */
import { CARD_IDS, FACTS, type CardId } from '../../src/data/island-facts';
import { SIGHT_TYPES, validateIslands, type IslandData, type IslandsFile, type Photo, type Sight, type SightType } from '../../src/data/islands';

export const DEFAULT_PHOTO_FIELD = 'cpyrhtDivCd';
export const DEFAULT_PHOTO_OK = 'Type1';

export type Raw = Record<string, unknown>;

export interface TourItem extends Raw {
  contentid: string;
  contenttypeid: string;
  title: string;
}

/** 원문 하나(저장된 응답 JSON)와 그것이 어느 호출의 것인지 */
export interface RawFile {
  kind: 'list' | 'common' | 'image';
  /** list: 카드 id, common·image: contentid */
  key: string;
  /** list: 찾은 낱말 */
  sub?: string;
  /** 받은 순서(큰 수가 나중) */
  seq: number;
  json: unknown;
}

const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** 응답 JSON에서 항목 목록을 꺼낸다(항목이 하나면 객체, 여럿이면 배열, 없으면 빈 문자열이 올 수 있다) */
export function itemsOf(json: unknown): Raw[] {
  const body = (json as { response?: { body?: { items?: unknown } } } | null)?.response?.body;
  const items = body?.items;
  if (!items || typeof items !== 'object') return [];
  const it = (items as { item?: unknown }).item;
  if (Array.isArray(it)) return it.filter((x): x is Raw => !!x && typeof x === 'object');
  if (it && typeof it === 'object') return [it as Raw];
  return [];
}

/** 응답 머리: 성공이면 null, 아니면 오류 문장 */
export function headerError(json: unknown): string | null {
  const h = (json as { response?: { header?: { resultCode?: unknown; resultMsg?: unknown } } } | null)?.response?.header;
  if (!h) return '응답에 header가 없습니다(인증키·요청 주소·변수 확인)';
  const code = s(h.resultCode);
  return code === '0000' || code === '00' ? null : `${code} ${s(h.resultMsg)}`.trim();
}

export function stripHtml(t: string): string {
  return t
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** 글을 문장으로 잘라 앞쪽 max개를 돌려준다. 160자를 넘는 문장과 연-월-일이 든 문장은 건너뛴다. */
export function firstSentences(text: string, max = 3): string[] {
  const clean = stripHtml(text);
  const parts = clean.match(/[^.!?。]+(?:[.!?。]+|$)/g) ?? [];
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (t.length < 8 || t.length > 160) continue;
    if (/\d{4}-\d{2}-\d{2}/.test(t)) continue;
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** http 주소는 https로 바꾸고(관광공사 사진 서버는 https를 받는다), 그 밖의 주소는 버린다 */
export function toHttps(url: string): string | null {
  const u = url.trim();
  if (/^https:\/\/[^\s]+$/.test(u)) return u;
  if (/^http:\/\/[^\s]+$/.test(u)) return `https://${u.slice('http://'.length)}`;
  return null;
}

/** 공공누리 제1유형인지. 값은 'Type1'이 기본이고, 'Type 1', '1', '제1유형' 같은 쓰기도 받는다. 3유형 등은 받지 않는다. */
export function isKogl1(value: unknown, ok: string = DEFAULT_PHOTO_OK): boolean {
  const v = s(value).trim();
  if (!v) return false;
  if (v === ok) return true;
  return /^(type|kogl|제)?\s*1\s*(유형)?$/i.test(v);
}

export interface PhotoRule {
  /** 사진의 공공누리 유형이 들어 있는 항목 이름 */
  field: string;
  /** 제1유형을 뜻하는 값 */
  ok: string;
}

/** 이미지 항목 목록에서 공공누리 제1유형 사진 하나를 고른다. 유형 항목이 없거나 제1유형이 아니면 쓰지 않는다. */
export function pickPhoto(images: Raw[], rule: PhotoRule): Photo | null {
  for (const im of images) {
    if (!(rule.field in im) || !isKogl1(im[rule.field], rule.ok)) continue;
    const url = toHttps(s(im.smallimageurl) || s(im.originimgurl) || s(im.firstimage2) || s(im.firstimage));
    if (!url) continue;
    const title = stripHtml(s(im.imgname));
    return title ? { url, kogl: 1, title: title.slice(0, 80) } : { url, kogl: 1 };
  }
  return null;
}

/** 목록 항목 자체가 가진 대표 사진(firstimage)을 이미지 항목 모양으로 바꾼다. 유형 항목(field)이 있으면 함께 옮긴다. */
export function listImage(item: Raw, field: string): Raw[] {
  const u = s(item.firstimage2) || s(item.firstimage);
  if (!u) return [];
  return [{ smallimageurl: u, imgname: s(item.title), ...(field in item ? { [field]: item[field] } : {}) }];
}

const isSightType = (n: number): n is SightType => (SIGHT_TYPES as readonly number[]).includes(n);

/** 이 항목이 카드의 섬·장소와 관련이 있는지: 이름이나 주소에 낱말이 있고, 주소가 있다면 인천이어야 한다 */
export function matchesCard(item: Raw, id: CardId): boolean {
  const title = s(item.title);
  const addr = `${s(item.addr1)} ${s(item.addr2)}`;
  if (addr.trim() && !addr.includes('인천')) return false;
  return FACTS[id].keywords.some((k) => title.includes(k) || addr.includes(k));
}

export interface CardRaw {
  /** 카드 id별로 모은 목록 항목(타입 12·14·15·28만) */
  list: TourItem[];
  /** contentid → 공통정보 항목 */
  common: Map<string, Raw>;
  /** contentid → 이미지 항목들 */
  images: Map<string, Raw[]>;
}

/** 한 카드의 자료를 만든다 */
export function buildIslandData(id: CardId, raw: CardRaw, rule: PhotoRule): IslandData {
  const f = FACTS[id];
  const cands = raw.list.filter((it) => isSightType(Number(it.contenttypeid)) && matchesCard(it, id));
  // 대표 항목: 이름이 카드 이름이나 낱말과 같은 것. 없으면 소개글이 있는 첫 항목
  const exact = cands.find((c) => c.title === f.name || f.keywords.includes(c.title));
  const withOverview = cands.find((c) => s(raw.common.get(c.contentid)?.overview));
  const main = exact ?? withOverview ?? null;
  const intro = main ? firstSentences(s(raw.common.get(main.contentid)?.overview)) : [];
  const seen = new Set<string>(main ? [main.title] : []);
  const sights: Sight[] = [];
  for (const c of cands) {
    const name = stripHtml(c.title);
    if (!name || name.length > 40 || seen.has(name)) continue;
    seen.add(name);
    sights.push({ name, type: Number(c.contenttypeid) as SightType });
    if (sights.length >= 5) break;
  }
  // 사진: 대표 항목의 이미지 → 대표 항목의 목록 사진 → 다른 항목들의 이미지. 공공누리 제1유형만.
  let photo: Photo | null = null;
  const order = main ? [main, ...cands.filter((c) => c !== main)] : cands;
  for (const c of order) {
    photo = pickPhoto([...(raw.images.get(c.contentid) ?? []), ...listImage(c, rule.field)], rule);
    if (photo) break;
  }
  return { intro, sights, photo };
}

/** 저장해 둔 원문 파일들 → 카드 id별 원자료 */
export function groupRaw(files: RawFile[]): Record<CardId, CardRaw> {
  const out = {} as Record<CardId, CardRaw>;
  for (const id of CARD_IDS) out[id] = { list: [], common: new Map(), images: new Map() };
  const latest = new Map<string, RawFile>();
  for (const f of files) {
    const k = `${f.kind}:${f.key}:${f.sub ?? ''}`;
    const cur = latest.get(k);
    if (!cur || f.seq > cur.seq) latest.set(k, f);
  }
  for (const f of latest.values()) {
    if (headerError(f.json)) continue;
    const items = itemsOf(f.json);
    if (f.kind === 'list') {
      const id = f.key as CardId;
      if (!out[id]) continue;
      for (const it of items) {
        const t = it as TourItem;
        if (t.contentid && !out[id].list.some((x) => x.contentid === String(t.contentid))) out[id].list.push({ ...t, contentid: String(t.contentid), contenttypeid: String(t.contenttypeid), title: s(t.title) });
      }
    } else if (f.kind === 'common') {
      if (items[0]) for (const id of CARD_IDS) out[id].common.set(f.key, items[0]);
    } else {
      for (const id of CARD_IDS) out[id].images.set(f.key, items);
    }
  }
  return out;
}

/** '2026년 12월' */
export const asOfText = (d: Date): string => `${d.getFullYear()}년 ${d.getMonth() + 1}월`;

/** 전체 정리. 결과가 검사(validateIslands)를 통과하지 못하면 문제를 함께 돌려준다. */
export function buildIslands(files: RawFile[], rule: PhotoRule, now: Date): { file: IslandsFile; errors: string[] } {
  const g = groupRaw(files);
  const islands = {} as Record<CardId, IslandData>;
  for (const id of CARD_IDS) islands[id] = buildIslandData(id, g[id], rule);
  const any = Object.values(islands).some((d) => d.intro.length || d.sights.length || d.photo);
  const file: IslandsFile = { format: 'iiv-islands', version: 1, asOf: any ? asOfText(now) : null, islands };
  return { file, errors: validateIslands(file) };
}

// ---- 받기 도우미(네트워크 없음) ----

export const DEFAULT_BASE = 'https://apis.data.go.kr/B551011/KorService2';
export const DEFAULT_PARAMS = 'MobileOS=ETC&MobileApp=IslandVoyage&_type=json&numOfRows=50&pageNo=1&arrange=A';

/**
 * 요청 주소 만들기. 인증키는 Decoding 값을 받는다(Encoding 값처럼 %가 들어 있으면 한 번 풀어서 쓴다).
 * 이 주소에는 인증키가 들어 있으므로 화면과 기록에는 redact()를 거쳐서만 찍는다.
 */
export function buildTourUrl(base: string, op: string, key: string, params: URLSearchParams | string, over: Record<string, string | number> = {}): string {
  const u = new URL(`${base.replace(/\/+$/, '')}/${op}`);
  u.searchParams.set('serviceKey', /%[0-9A-Fa-f]{2}/.test(key) ? decodeURIComponent(key) : key);
  for (const [k, v] of new URLSearchParams(params)) u.searchParams.set(k, v);
  for (const [k, v] of Object.entries(over)) u.searchParams.set(k, String(v));
  return u.toString();
}

/** 저장 파일 이름 ↔ RawFile 정보. 이름: <kind>__<key>__<sub>__<seq>.json (sub가 없으면 비워 둔다) */
export function rawName(f: Omit<RawFile, 'json'>): string {
  const safe = (t: string) => t.replace(/[^0-9A-Za-z가-힣_-]/g, '-');
  return `${f.kind}__${safe(f.key)}__${safe(f.sub ?? '')}__${f.seq}.json`;
}

export function parseRawName(name: string): Omit<RawFile, 'json'> | null {
  const m = name.match(/^(list|common|image)__([^_]+(?:_[^_]+)*?)__([^_]*(?:_[^_]+)*?)__(\d+)\.json$/);
  if (!m) return null;
  return { kind: m[1] as RawFile['kind'], key: m[2], ...(m[3] ? { sub: m[3] } : {}), seq: Number(m[4]) };
}

/** 소개글·사진을 더 받을 항목: 이름이 카드 이름이나 낱말과 같은 것을 앞에, 나머지는 목록 차례대로. 카드마다 max개까지. */
export function selectForDetail(list: TourItem[], id: CardId, max = 3): TourItem[] {
  const f = FACTS[id];
  const cands = list.filter((it) => isSightType(Number(it.contenttypeid)) && matchesCard(it, id));
  const exact = cands.filter((c) => c.title === f.name || f.keywords.includes(c.title));
  return [...exact, ...cands.filter((c) => !exact.includes(c))].slice(0, max);
}

/** 받은 결과의 한 줄 요약(어느 카드에 어떤 항목이 붙었는지) */
export function summarizeIslands(file: IslandsFile): string[] {
  return CARD_IDS.map((id) => {
    const d = file.islands[id];
    return `${FACTS[id].name}: 소개 ${d.intro.length}문장, 볼거리 ${d.sights.length}곳${d.sights.length ? ` (${d.sights.map((x) => x.name).join(', ')})` : ''}, 사진 ${d.photo ? '있음' : '없음'}`;
  });
}
