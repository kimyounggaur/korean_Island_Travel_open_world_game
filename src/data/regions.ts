/**
 * 권역 설명: 게임이 한 번에 여는 바다 한 곳(지형 파일 한 벌)에 묶인 것들을 한곳에 모은 자료다.
 * 지금까지는 대이작도에 맞춘 것들이 코드 여러 곳에 박혀 있었다. 이 파일이 그것을 맡는다.
 *   - 카드 목록(번호, 이름, 종류, 접근 등급, 안전·보호 문구, 섬 목록 번호)
 *   - 물때 장소의 역할: 큰 모래톱(풀등)과 바닷길(목섬 바닷길)이 지형 파일의 어느 모래톱인가
 *   - 안내 말풍선: 기본 글(대이작도 이야기)을 쓸지, 이 권역의 글을 쓸지
 *   - 시작 물때 어긋남(시간)
 *   - 해도 '인천 전체' 지도 위의 자리(chart): 이 바다의 한가운데가 그 지도의 어느 점인지(게임 m 정수 둘). 안 적으면 그 지도에 이 바다를 그리지 않는다
 * 새 권역을 더하는 길(코드 로직은 고치지 않는다):
 *   1) 지형 파일 한 벌을 만든다: public/terrain/<지형 이름>.json·.u16·.places.json (npm run terrain:build)
 *   2) 이 파일에 권역 설명을 하나 더하고 REGIONS 목록 끝에 넣는다
 *   3) 카드를 더했다면 src/data/islands.json에도 카드 id 칸을 만든다(npm run tour:fetch)
 *   4) npm run check — 아래 검사기와 src/data/regions.test.ts가 빠진 것과 어긋난 것을 알려 준다
 * 아직 이 파일이 맡지 않는 것(권역마다 달라져야 하지만 다음 단계에서 다룬다): 시작 화면 소개글, 정보 화면의 출처 글,
 * 도장의 이름과 번호(bar-found, road-found), 항해록 빈 화면 글, 풍경 배치에서 대이작도 장소 이름을 직접 쓰는 곳(world/coastal-plan.ts).
 * 이 파일에는 실제 위도·경도와 실제 날짜를 쓰지 않는다(AGENT_RULES 10).
 */
import { CHART_LIMIT } from './incheon-chart';
import type { CardKind, Grade, NoteKey } from './island-facts';

/** 안내 말풍선의 이름들(play/guide.ts가 흐름 순서대로 한 번씩 낸다). 권역 설명이 글을 바꿀 수 있는 것들이다. */
export const GUIDE_IDS = ['drive', 'tideline', 'glow', 'emerged', 'canLand', 'observe', 'rising', 'next', 'speedboat'] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export interface GuideLine {
  readonly msg: string;
  /** 보여 주는 시간(초) */
  readonly sec: number;
}
export type GuideOverrides = { readonly [K in GuideId]?: GuideLine };

/** 물때 문구의 종류: 'tide'는 풀등 이야기, 'tideRoad'는 목섬 바닷길 이야기(island-facts.ts의 NOTES) */
export type TideNoteKind = 'tide' | 'tideRoad';

export interface RegionCardSpec {
  /** 카드 번호(영문 소문자·숫자·붙임표). 장소 파일의 카드 구역 id, 섬 자료(islands.json)의 열쇠와 같다 */
  readonly id: string;
  readonly name: string;
  readonly kind: CardKind;
  /** 이 게임에서 카드가 되는 곳은 ①(걷는 섬)과 ③(물때에 걷는 곳)뿐이다 */
  readonly grade: Grade;
  /** 관광공사 검색에 쓰는 낱말(받기 스크립트용) */
  readonly keywords: readonly string[];
  readonly notes: readonly NoteKey[];
  /** 인천 섬 목록의 공식 번호. 섬 목록에 없는 곳(모래톱)은 null */
  readonly registryId: string | null;
  /** 물때 문구의 종류. 안 적으면 'tide' */
  readonly tideNote?: TideNoteKind;
}

/** 물때 장소의 역할. 이름은 지형 파일(.json)의 sandbars[].name과 같아야 한다. 없는 역할은 null */
export interface TideRoles {
  /** 큰 모래톱(풀등 같은 곳): 물때 카드의 점선 높이, 처음 보는 자리, 발견·꼭대기 도장, 안내 말풍선의 기준 */
  readonly bar: string | null;
  /** 바닷길(목섬 바닷길 같은 작은 모래톱): 바닷길 발견 도장의 기준 */
  readonly road: string | null;
}

/**
 * 해도 '인천 전체' 지도 위의 자리. 이 권역 지형 파일의 한가운데 (0, 0)이 그 지도의 어느 점에 놓이는지를 게임 m 정수로 적는다
 * (동쪽이 +x, 남쪽이 +z). '인천 전체' 지도는 대이작도 권역의 한가운데를 원점으로 하므로 대이작도 권역은 (0, 0)이다.
 * 실제 위도·경도가 아니다(AGENT_RULES 10).
 */
export interface RegionChartSpot {
  readonly x: number;
  readonly z: number;
}

export interface RegionSpec {
  /** 권역 번호(영문 소문자·숫자·붙임표) */
  readonly id: string;
  readonly name: string;
  /** 지형 파일 이름: public/terrain/<terrain>.json, 주소의 ?terrain=<terrain>과 같다 */
  readonly terrain: string;
  readonly cards: readonly RegionCardSpec[];
  readonly tide: TideRoles;
  /** 'default': 기본 안내 글(대이작도 이야기, ui/texts.ts의 GUIDE_T)을 그대로 쓴다. 객체: 바꿀 말풍선만 적는다(drive와 next는 꼭) */
  readonly guide: 'default' | GuideOverrides;
  /** 시작 시각을 앞뒤로 옮기는 값(시간). npm run tide:start가 안내한다. 어긋남이 없으면 0 */
  readonly startShiftH: number;
  /**
   * 해도 '인천 전체' 지도 위의 자리(RegionChartSpot). 안 적으면(연습 바다처럼 그 지도에 놓을 수 없는 바다)
   * '인천 전체'에 지금 바다 네모·내 표시·지형을 그리지 않고 '지금 바다로'·'내 위치로' 단추를 감춘다
   */
  readonly chart?: RegionChartSpot;
}

/** 대이작도 권역(1단계 데모). 이 값은 예전에 코드에 박혀 있던 것을 그대로 옮긴 것이다 */
export const IJAK = {
  id: 'ijak',
  name: '대이작도 권역',
  terrain: 'ijak',
  cards: [
    { id: 'daeijak', name: '대이작도', kind: 'island', grade: 1, keywords: ['대이작도', '풀등'], notes: ['protect'], registryId: '287201019' },
    { id: 'soijak', name: '소이작도', kind: 'island', grade: 1, keywords: ['소이작도'], notes: [], registryId: '287201020' },
    { id: 'seungbong', name: '승봉도', kind: 'island', grade: 1, keywords: ['승봉도'], notes: [], registryId: '287201021' },
    { id: 'pul-deung', name: '풀등', kind: 'tideway', grade: 3, keywords: ['풀등'], notes: ['protect', 'tide', 'coast'], registryId: null },
    { id: 'mokseom-road', name: '목섬 바닷길', kind: 'tideway', grade: 3, keywords: ['목섬'], notes: ['tide', 'coast'], registryId: '인천-옹진-26-05', tideNote: 'tideRoad' },
  ],
  tide: { bar: '풀등', road: '목섬 바닷길' },
  guide: 'default',
  startShiftH: 0,
  chart: { x: 0, z: 0 },
} as const satisfies RegionSpec;

/** 연습 바다: 카드 없이 모래톱 하나만 있는 바다(?terrain=practice-sea). 설명 파일만 더해서 불러오는 보기이기도 하다 */
export const PRACTICE = {
  id: 'practice',
  name: '연습 바다',
  terrain: 'practice-sea',
  cards: [],
  tide: { bar: '연습 모래톱', road: null },
  guide: 'default',
  startShiftH: 0,
} as const satisfies RegionSpec;

/**
 * 덕적도 바다: 공식 하선 위치와 접근 등급은 아직 검토 중이다.
 * 정식 카드는 생성하지 않고 기존 명부의 제안 점(287201008)을 통해 바다를 연다.
 * 가상 선착장과 생활 장소는 명시적인 개발 시험 옵션에서만 추가한다.
 */
export const DEOKJEOK = {
  id: 'deokjeok',
  name: '덕적도 권역',
  terrain: 'deokjeok',
  cards: [],
  tide: { bar: null, road: null },
  guide: {
    drive: { msg: '덕적도 바다의 윤곽을 보며 천천히 조종해 보세요.', sec: 6 },
    next: { msg: '공방 처마에서 깃발을 찾아보세요.', sec: 5 },
  },
  startShiftH: 0,
  chart: { x: -2950, z: -1625 },
} as const satisfies RegionSpec;

/** 이 게임이 아는 권역들. 새 권역은 여기에 더한다 */
export const REGIONS = [IJAK, PRACTICE, DEOKJEOK] as const;

/** 주소에 ?terrain=이 없을 때 여는 권역 */
export const DEFAULT_REGION: RegionSpec = IJAK;

/** 모든 권역의 카드 번호(권역 설명이 정한다) */
export type CardId = (typeof REGIONS)[number]['cards'][number]['id'];

/** 지형 파일 이름으로 권역 설명을 찾는다. 설명이 없는 지형(실험용 지형)이면 null */
export function regionForTerrain(terrain: string, list: readonly RegionSpec[] = REGIONS): RegionSpec | null {
  return list.find((r) => r.terrain === terrain) ?? null;
}

/** 권역들의 카드를 한 줄로 모은다 */
export function cardsOf(list: readonly RegionSpec[] = REGIONS): RegionCardSpec[] {
  return list.flatMap((r) => [...r.cards]);
}

/**
 * 지형 파일의 모래톱 가운데 큰 모래톱(bar)과 바닷길(road)을 고른다.
 * 권역 설명이 없는 지형은 첫 모래톱을 큰 모래톱으로 쓰고 바닷길은 없다(연습 바다가 설명 파일이 없던 때와 같다).
 * 설명이 이름을 적었는데 지형 파일에 그 이름이 없으면 그 역할은 비운다(어긋남은 시험이 알려 준다).
 */
export function pickTidePlaces<S extends { readonly name: string }>(
  sandbars: readonly S[] | undefined,
  region: { readonly tide: TideRoles } | null,
): { bar: S | null; road: S | null } {
  const list = sandbars ?? [];
  if (!region) return { bar: list[0] ?? null, road: null };
  const named = (n: string | null): S | null => (n === null ? null : (list.find((b) => b.name === n) ?? null));
  return { bar: named(region.tide.bar), road: named(region.tide.road) };
}

// ── 형식 검사 ─────────────────────────────────────────────

const ID_RE = /^[a-z][a-z0-9-]*$/;
const KINDS: readonly string[] = ['island', 'tideway'];
const NOTE_KEYS: readonly string[] = ['protect', 'tide', 'coast'];
const TIDE_NOTES: readonly string[] = ['tide', 'tideRoad'];
const REGION_KEYS: readonly string[] = ['id', 'name', 'terrain', 'cards', 'tide', 'guide', 'startShiftH', 'chart'];
const CARD_KEYS: readonly string[] = ['id', 'name', 'kind', 'grade', 'keywords', 'notes', 'registryId', 'tideNote'];

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 권역 설명 하나를 검사한다: 문제 문장 목록(비어 있으면 통과). 빠진 항목은 이름과 쓰는 법을 알려 준다 */
export function validateRegion(j: unknown): string[] {
  if (!isObj(j)) return ['권역 설명이 객체가 아닙니다'];
  const e: string[] = [];
  for (const k of Object.keys(j)) if (!REGION_KEYS.includes(k)) e.push(`알 수 없는 항목입니다: ${k}(오타인지 확인하세요)`);

  if (typeof j.id !== 'string' || !ID_RE.test(j.id)) e.push('id(권역 번호)는 영문 소문자로 시작하고 소문자·숫자·붙임표(-)만 쓰는 글자여야 합니다(예: ijak)');
  if (!isStr(j.name) || j.name.length > 24) e.push('name(권역 이름)이 비었거나 24자를 넘습니다');
  if (typeof j.terrain !== 'string' || !ID_RE.test(j.terrain)) e.push('terrain(지형 이름)은 public/terrain/<이름>.json의 이름과 같은 영문 소문자·숫자·붙임표 글자여야 합니다');

  if (!Array.isArray(j.cards)) e.push('cards(카드 목록)가 목록이 아닙니다. 카드가 없으면 빈 목록 []으로 두세요');
  else {
    const seen = new Set<string>();
    j.cards.forEach((c: unknown, i: number) => {
      const tag = `cards[${i}]`;
      if (!isObj(c)) {
        e.push(`${tag}가 객체가 아닙니다`);
        return;
      }
      const t = typeof c.id === 'string' ? `${tag}(${c.id})` : tag;
      for (const k of Object.keys(c)) if (!CARD_KEYS.includes(k)) e.push(`${t}: 알 수 없는 항목입니다: ${k}`);
      if (typeof c.id !== 'string' || !ID_RE.test(c.id)) e.push(`${tag}.id(카드 번호)는 영문 소문자로 시작하고 소문자·숫자·붙임표(-)만 쓰는 글자여야 합니다`);
      else if (seen.has(c.id)) e.push(`${tag}.id가 같은 권역 안에서 겹칩니다: ${c.id}`);
      else seen.add(c.id);
      if (!isStr(c.name) || c.name.length > 20) e.push(`${t}.name(카드 이름)이 비었거나 20자를 넘습니다`);
      if (typeof c.kind !== 'string' || !KINDS.includes(c.kind)) e.push(`${t}.kind는 "island"(섬) 또는 "tideway"(물때에 걷는 곳)여야 합니다`);
      if (c.grade !== 1 && c.grade !== 3) e.push(`${t}.grade는 1(걷는 섬) 또는 3(물때에 걷는 곳)이어야 합니다. 이 게임에서 카드가 되는 곳은 이 둘뿐입니다`);
      if (c.kind === 'tideway' && c.grade !== 3) e.push(`${t}: 물때에 걷는 곳(tideway)은 grade가 3이어야 합니다`);
      if (!Array.isArray(c.keywords) || c.keywords.length === 0 || !c.keywords.every(isStr)) e.push(`${t}.keywords(관광공사 검색 낱말)는 글자가 든 목록이어야 합니다`);
      if (!Array.isArray(c.notes) || !c.notes.every((n: unknown) => typeof n === 'string' && NOTE_KEYS.includes(n)) || new Set(c.notes).size !== c.notes.length) {
        e.push(`${t}.notes는 "protect"·"tide"·"coast" 중에서 겹치지 않게 고른 목록이어야 합니다(없으면 [])`);
      } else if (c.grade === 3 && !(c.notes.includes('tide') && c.notes.includes('coast'))) {
        e.push(`${t}: 물때에 걷는 곳(grade 3)에는 notes에 "tide"(물때 문구)와 "coast"(해양경찰 요령)가 꼭 있어야 합니다(AGENT_RULES 14)`);
      }
      if (c.registryId !== null && !isStr(c.registryId)) e.push(`${t}.registryId는 글자이거나 null이어야 합니다(섬 목록에 없는 곳은 null로 적어 주세요)`);
      if (c.tideNote !== undefined && (typeof c.tideNote !== 'string' || !TIDE_NOTES.includes(c.tideNote))) e.push(`${t}.tideNote는 "tide" 또는 "tideRoad"여야 합니다`);
    });
  }

  if (!isObj(j.tide)) e.push('tide(물때 장소의 역할)가 없습니다. { bar: "큰 모래톱 이름" 또는 null, road: "바닷길 이름" 또는 null } 꼴로 적어 주세요');
  else {
    for (const k of ['bar', 'road'] as const) {
      const v = j.tide[k];
      if (v !== null && !isStr(v)) e.push(`tide.${k}는 지형 파일의 모래톱 이름(글자)이거나 없다는 뜻의 null이어야 합니다(비워 두지 말고 null로 적어 주세요)`);
    }
    if (isStr(j.tide.bar) && j.tide.bar === j.tide.road) e.push('tide.bar와 tide.road가 같은 모래톱입니다');
  }

  if (j.guide !== 'default') {
    if (!isObj(j.guide)) e.push('guide는 "default"(대이작도 기본 안내 글을 씀)이거나 말풍선 글 꾸러미여야 합니다');
    else {
      for (const [k, line] of Object.entries(j.guide)) {
        if (!(GUIDE_IDS as readonly string[]).includes(k)) {
          e.push(`guide.${k}는 알 수 없는 말풍선입니다(${GUIDE_IDS.join(', ')} 중 하나)`);
          continue;
        }
        if (!isObj(line) || !isStr(line.msg) || line.msg.length > 160) e.push(`guide.${k}.msg가 비었거나 160자를 넘습니다`);
        if (!isObj(line) || typeof line.sec !== 'number' || !(line.sec >= 2 && line.sec <= 12)) e.push(`guide.${k}.sec(보여 주는 시간, 초)은 2~12 사이 숫자여야 합니다`);
      }
      for (const must of ['drive', 'next'] as const) {
        if (!(must in j.guide)) e.push(`guide.${must}가 없습니다. 기본 글은 대이작도(큰풀안, 승봉도, 목섬 바닷길) 이야기라서 다른 권역은 이 말풍선을 직접 써야 합니다`);
      }
    }
  }

  if (typeof j.startShiftH !== 'number' || !Number.isFinite(j.startShiftH) || Math.abs(j.startShiftH) > 12) {
    e.push('startShiftH(시작 물때 어긋남, 시간)는 -12~12 사이 숫자여야 합니다. 어긋남이 없으면 0');
  }

  if (j.chart !== undefined) {
    if (!isObj(j.chart)) e.push('chart(인천 전체 지도 위의 자리)는 { x: 정수, z: 정수 } 꼴이어야 합니다. 지도에 놓을 수 없는 바다는 chart 항목을 아예 빼 주세요');
    else {
      for (const k of Object.keys(j.chart)) if (k !== 'x' && k !== 'z') e.push(`chart.${k}는 알 수 없는 항목입니다(x와 z만 씁니다)`);
      for (const k of ['x', 'z'] as const) {
        const v = j.chart[k];
        if (typeof v !== 'number' || !Number.isInteger(v)) e.push(`chart.${k}는 게임 m 정수여야 합니다. 소수점이 있거나 숫자가 아닌 값은 실제 위도·경도처럼 보이므로 쓰지 않습니다(AGENT_RULES 10)`);
        else if (Math.abs(v) > CHART_LIMIT) e.push(`chart.${k}가 범위(±${CHART_LIMIT})를 벗어났습니다`);
      }
    }
  }

  const text = JSON.stringify(j);
  if (/\d{4}-\d{2}-\d{2}/.test(text)) e.push('실제 날짜(연-월-일)가 들어 있습니다(AGENT_RULES 10)');
  if (/"(mapx|mapy|mapX|mapY|lat|lng|lon|latitude|longitude)"/.test(text)) e.push('실제 좌표 항목이 들어 있습니다(AGENT_RULES 10)');
  return e;
}

/** 권역 목록 전체를 검사한다: 각 권역의 문제와, 권역 사이에 겹치는 번호·지형 이름 */
export function validateRegions(list: readonly unknown[]): string[] {
  const e: string[] = [];
  const ids = new Set<string>();
  const terrains = new Set<string>();
  const cardOwner = new Map<string, string>();
  list.forEach((r, i) => {
    const o = isObj(r) ? r : null;
    const rid = o && typeof o.id === 'string' ? o.id : null;
    const tag = rid ? `권역 ${rid}` : `권역[${i}]`;
    for (const m of validateRegion(r)) e.push(`${tag}: ${m}`);
    if (!o) return;
    if (rid) {
      if (ids.has(rid)) e.push(`${tag}: 권역 번호가 다른 권역과 겹칩니다`);
      ids.add(rid);
    }
    if (typeof o.terrain === 'string') {
      if (terrains.has(o.terrain)) e.push(`${tag}: terrain(${o.terrain})이 다른 권역과 겹칩니다`);
      terrains.add(o.terrain);
    }
    if (Array.isArray(o.cards)) {
      for (const c of o.cards) {
        const cid = isObj(c) && typeof c.id === 'string' ? c.id : null;
        if (!cid) continue;
        const owner = cardOwner.get(cid);
        if (owner !== undefined && owner !== (rid ?? tag)) e.push(`${tag}: 카드 번호(${cid})가 권역 ${owner}과 겹칩니다`);
        else cardOwner.set(cid, rid ?? tag);
      }
    }
  });
  return e;
}
