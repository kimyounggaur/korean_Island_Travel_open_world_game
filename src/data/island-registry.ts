/**
 * 인천 섬 명부(src/data/island-registry.json): 섬 목록 197곳의 공식 ID, 이름, 유무인, 관할, 관리유형, 접근 등급.
 * `npm run geo:registry`가 data/geo/raw/의 명부 CSV에서 만든다(scripts/geo-registry.ts). 손으로 고치지 않는다.
 * 사람이 정한 등급은 data/geo/grade-review.csv에 적고 다시 돌린다(설계 05의 B-1).
 * 지키는 것:
 *  - 실제 위도·경도는 넣지 않는다. 공식 대표점이 '있는지'만 적는다(AGENT_RULES 10).
 *  - 기준은 연·월만 적는다('2026년 12월'). 실제 날짜 전체를 쓰지 않는다.
 *  - 해수부 자료의 필지·소유 정보는 넣지 않는다.
 */
import type { CardId, Grade } from './island-facts';
import { FACTS } from './island-facts';
import raw from './island-registry.json';

export type People = '유인' | '무인';

/** 등급의 근거. inhabited 유인도, absolute 절대보전, semi 준보전, usable 이용가능, develop 개발가능, mixed 두 유형, unassigned 미지정, special 특정도서, game 게임에서 정함, human 사람이 검수표에서 정함 */
export const GRADE_WHYS = ['inhabited', 'absolute', 'semi', 'usable', 'develop', 'mixed', 'unassigned', 'special', 'game', 'human'] as const;
export type GradeWhy = (typeof GRADE_WHYS)[number];

export interface RegistryIsland {
  /** 공식 ID(섬 목록의 섬_ID) */
  id: string;
  /** 공식 이름. 이름이 없는 섬은 '(미부여)' */
  name: string;
  people: People;
  /** 시군구(원본 표기 그대로. 개편 전후 이름 맞추기는 검수표에서) */
  sigungu: string;
  eupmyeon: string | null;
  /** 무인도서 관리유형(원본 표기, 예: '준보전', '준보전/개발가능', '미지정'). 유인도는 null */
  mgmt: string | null;
  /** 육지 연결(유인도, 원본 표기) */
  linked: string | null;
  /** 여객선(유인도, 원본 표기) */
  ferry: string | null;
  /** 권역. 아직 매기지 않았으면 null */
  region: string | null;
  /** 접근 등급(검수 전이면 초안) */
  grade: Grade;
  why: GradeWhy;
  /** 사람이 검수표에서 확인했는지 */
  reviewed: boolean;
  /** 공식 대표점이 있는지(점 자체는 넣지 않는다) */
  hasPoint: boolean;
}

export interface RegistryFile {
  format: 'iiv-island-registry';
  version: 1;
  /** 명부를 만든 때(연·월). 아직 만들지 않았으면 null */
  asOf: string | null;
  islands: RegistryIsland[];
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const strOrNull = (v: unknown): boolean => v === null || isStr(v);
export const YEAR_MONTH = /^\d{4}년 \d{1,2}월$/;

/** 검사: 문제 문장 목록(비어 있으면 통과) */
export function validateRegistry(j: unknown): string[] {
  const e: string[] = [];
  const o = j as Partial<RegistryFile> | null;
  if (!o || typeof o !== 'object') return ['섬 명부가 객체가 아닙니다'];
  if (o.format !== 'iiv-island-registry') e.push('format은 "iiv-island-registry"여야 합니다');
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  if (!Array.isArray(o.islands)) return [...e, 'islands가 목록이 아닙니다'];
  if (o.asOf === null || o.asOf === undefined) {
    if (o.islands.length > 0) e.push('섬이 들어 있는데 asOf(기준 연·월)가 없습니다');
  } else if (typeof o.asOf !== 'string' || !YEAR_MONTH.test(o.asOf)) {
    e.push('asOf는 "YYYY년 M월"처럼 연·월만 적어야 합니다');
  }
  const ids = new Set<string>();
  o.islands.forEach((s, i) => {
    const tag = `islands[${i}]`;
    if (!s || typeof s !== 'object') {
      e.push(`${tag}가 객체가 아닙니다`);
      return;
    }
    if (!isStr(s.id)) e.push(`${tag}.id가 비었습니다`);
    else if (ids.has(s.id)) e.push(`${tag}.id가 겹칩니다: ${s.id}`);
    else ids.add(s.id);
    if (!isStr(s.name)) e.push(`${tag}.name이 비었습니다`);
    if (s.people !== '유인' && s.people !== '무인') e.push(`${tag}.people은 '유인' 또는 '무인'이어야 합니다`);
    if (!isStr(s.sigungu)) e.push(`${tag}.sigungu가 비었습니다`);
    for (const k of ['eupmyeon', 'mgmt', 'linked', 'ferry', 'region'] as const) if (!strOrNull(s[k])) e.push(`${tag}.${k}는 글자 또는 null이어야 합니다`);
    if (!([1, 2, 3, 4, 5, 6] as unknown[]).includes(s.grade)) e.push(`${tag}.grade는 1~6이어야 합니다`);
    if (!(GRADE_WHYS as readonly unknown[]).includes(s.why)) e.push(`${tag}.why를 알 수 없습니다: ${String(s.why)}`);
    if (typeof s.reviewed !== 'boolean') e.push(`${tag}.reviewed는 참/거짓이어야 합니다`);
    if (typeof s.hasPoint !== 'boolean') e.push(`${tag}.hasPoint는 참/거짓이어야 합니다`);
    if (s.people === '유인' && s.mgmt !== null) e.push(`${tag}: 유인도에는 관리유형(mgmt)을 두지 않습니다`);
  });
  const text = JSON.stringify(j);
  if (/\d{4}-\d{2}-\d{2}/.test(text) || /\d{4}\.\s?\d{1,2}\.\s?\d{1,2}/.test(text)) e.push('실제 날짜(연-월-일)가 들어 있습니다');
  if (/"(lat|lng|lon|latitude|longitude|위도|경도|x|y)"\s*:/.test(text)) e.push('좌표 항목이 들어 있습니다');
  if (/\d+\.\d{4,}/.test(text)) e.push('좌표처럼 보이는 숫자(소수점 아래 4자리 이상)가 들어 있습니다');
  return e;
}

/** 공식 목록에서 이름이 아직 없는 섬의 표기 */
export const UNNAMED_NAME = '(미부여)';
export const isUnnamed = (s: Pick<RegistryIsland, 'name'>): boolean => s.name === UNNAMED_NAME;
/** 유인도인가(화면 코드에는 한글 글자를 박지 않으므로 비교는 여기서 한다) */
export const isInhabited = (s: Pick<RegistryIsland, 'people'>): boolean => s.people === '유인';

export const EMPTY_REGISTRY: RegistryFile = { format: 'iiv-island-registry', version: 1, asOf: null, islands: [] };

/** 번들에 들어 있는 명부. 형식이 틀리면 빈 명부로 대신한다(카드의 명부 줄만 빠진다). */
export function loadRegistry(json: unknown = raw): RegistryFile {
  const errs = validateRegistry(json);
  if (errs.length === 0) return json as RegistryFile;
  console.warn('섬 명부에 문제가 있어 쓰지 않습니다:', errs);
  return EMPTY_REGISTRY;
}

/** 카드에 짝지은 명부 행(없으면 null) */
export function registryFor(reg: RegistryFile, id: CardId): RegistryIsland | null {
  const rid = FACTS[id].registryId;
  return rid === null ? null : (reg.islands.find((s) => s.id === rid) ?? null);
}

/** 등급별 섬 수 */
export function countByGrade(reg: RegistryFile): Record<Grade, number> {
  const c: Record<Grade, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  for (const s of reg.islands) c[s.grade]++;
  return c;
}
