/**
 * 인천 섬 명부 만들기(설계 05의 B-1): 명부 CSV(인천섬_197개_자료현황.csv) → src/data/island-registry.json,
 * 그리고 사람이 등급을 확인하는 검수표(data/geo/grade-review.csv). 이 파일은 순수 함수만 둔다(시험 대상).
 *
 * 지키는 것:
 *  - CSV의 위도·경도는 '있는지'만 본다. 값은 결과(명부, 검수표, 화면 출력)에 옮기지 않는다(AGENT_RULES 10).
 *  - 등급 초안은 구상 발전안 7-1의 규칙을 따른다. 모르면 더 멀리서 보는 쪽으로 둔다.
 *  - 사람이 검수표에 적은 등급이 가장 앞선다. 그다음이 게임에서 정한 등급(카드가 있는 섬), 특정도서, 초안 순이다.
 */
import type { Grade } from '../../src/data/island-facts';
import type { GradeWhy, People, RegistryFile, RegistryIsland } from '../../src/data/island-registry';

/** CSV 글을 칸으로 나눈다: 따옴표로 감싼 칸, 칸 안의 쉼표·줄바꿈, "" 이스케이프, BOM, CRLF를 다룬다. */
export function parseCsv(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === '') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((v) => v !== '')) rows.push(row);
  }
  return rows;
}

/** 명부 CSV에서 쓰는 칸(이 이름들이 머리줄에 있어야 한다) */
export const LIST_HEADERS = ['섬_ID', '섬_이름', '유무인', '시군구_원본', '읍면동', '위도', '경도', '관리유형', '육지연결', '여객선'] as const;

export interface ListRow {
  id: string;
  name: string;
  people: People;
  sigungu: string;
  eupmyeon: string | null;
  mgmt: string | null;
  linked: string | null;
  ferry: string | null;
  /** 위도와 경도가 둘 다 숫자로 적혀 있는지(값은 담지 않는다) */
  hasPoint: boolean;
}

const nz = (v: string | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};
const isNum = (v: string | undefined): boolean => (v ?? '').trim() !== '' && Number.isFinite(Number(v));

/** 명부 CSV → 행 목록과 문제 목록 */
export function readList(text: string): { rows: ListRow[]; errors: string[] } {
  const all = parseCsv(text);
  const errors: string[] = [];
  if (all.length === 0) return { rows: [], errors: ['CSV가 비었습니다'] };
  const head = all[0].map((h) => h.trim());
  const col: Record<string, number> = {};
  for (const h of LIST_HEADERS) {
    const i = head.indexOf(h);
    if (i < 0) errors.push(`머리줄에 '${h}' 칸이 없습니다`);
    col[h] = i;
  }
  if (errors.length) return { rows: [], errors };
  const rows: ListRow[] = [];
  const seen = new Set<string>();
  all.slice(1).forEach((r, k) => {
    const line = k + 2;
    const get = (h: (typeof LIST_HEADERS)[number]): string | undefined => r[col[h]];
    const id = nz(get('섬_ID'));
    const name = nz(get('섬_이름'));
    const people = nz(get('유무인'));
    const sigungu = nz(get('시군구_원본'));
    if (!id) return void errors.push(`${line}번째 줄: 섬_ID가 비었습니다`);
    if (seen.has(id)) return void errors.push(`${line}번째 줄: 섬_ID가 겹칩니다(${id})`);
    seen.add(id);
    if (!name) errors.push(`${line}번째 줄: 섬_이름이 비었습니다(${id})`);
    if (people !== '유인' && people !== '무인') errors.push(`${line}번째 줄: 유무인은 '유인' 또는 '무인'이어야 합니다(${id})`);
    if (!sigungu) errors.push(`${line}번째 줄: 시군구가 비었습니다(${id})`);
    if (!name || (people !== '유인' && people !== '무인') || !sigungu) return;
    const lat = get('위도');
    const lon = get('경도');
    rows.push({
      id,
      name,
      people,
      sigungu,
      eupmyeon: nz(get('읍면동')),
      mgmt: people === '무인' ? (nz(get('관리유형')) ?? '미지정') : null,
      linked: people === '유인' ? nz(get('육지연결')) : null,
      ferry: people === '유인' ? nz(get('여객선')) : null,
      hasPoint: isNum(lat) && isNum(lon),
    });
  });
  return { rows, errors };
}

/** 구상 발전안 7-1에 따른 등급 초안 */
export function draftGrade(r: ListRow): { grade: Grade; why: GradeWhy } {
  if (r.people === '유인') return { grade: 2, why: 'inhabited' };
  const m = (r.mgmt ?? '미지정').replace(/\s/g, '');
  if (m.includes('절대보전')) return { grade: 5, why: 'absolute' };
  if (m.includes('/')) return { grade: 4, why: 'mixed' };
  if (m === '준보전') return { grade: 4, why: 'semi' };
  if (m === '이용가능') return { grade: 4, why: 'usable' };
  if (m === '개발가능') return { grade: 4, why: 'develop' };
  return { grade: 4, why: 'unassigned' };
}

/** 검수표에서 읽은 사람의 결정 */
export interface ReviewRow {
  id: string;
  /** 사람이 정한 등급(비었으면 null) */
  grade: Grade | null;
  /** 검수 칸에 표시했는가 */
  reviewed: boolean;
  /** 권역(사람이 적었으면) */
  region: string | null;
  memo: string;
}

/** 검수표의 칸 이름(순서대로) */
export const REVIEW_HEADERS = ['섬_ID', '섬_이름', '유무인', '시군구', '읍면동', '관리유형', '권역', '초안_등급', '초안_근거', '사람_등급', '검수', '메모'] as const;

const MARKS: Record<string, Grade> = { '①': 1, '②': 2, '③': 3, '④': 4, '⑤': 5, '⑥': 6 };
/** '③', '3', '3등급' 같은 글자를 등급으로. 못 읽으면 null */
export function readGrade(v: string | undefined): Grade | null {
  const t = (v ?? '').trim();
  if (!t) return null;
  if (MARKS[t[0]]) return MARKS[t[0]];
  const n = Number(t.replace(/등급$/, ''));
  return Number.isInteger(n) && n >= 1 && n <= 6 ? (n as Grade) : null;
}
const YES = new Set(['O', 'o', 'Y', 'y', '예', '네', '확인', 'v', 'V', '✓', '✔']);

/** 검수표 CSV → 섬_ID별 사람의 결정. 못 읽은 등급은 문제 목록에 넣고 건너뛴다. */
export function readReview(text: string): { review: Map<string, ReviewRow>; errors: string[] } {
  const all = parseCsv(text);
  const review = new Map<string, ReviewRow>();
  const errors: string[] = [];
  if (all.length === 0) return { review, errors };
  const head = all[0].map((h) => h.trim());
  const at = (h: string): number => head.indexOf(h);
  if (at('섬_ID') < 0) return { review, errors: ['검수표 머리줄에 섬_ID 칸이 없습니다'] };
  all.slice(1).forEach((r, k) => {
    const id = nz(r[at('섬_ID')]);
    if (!id) return;
    const raw = r[at('사람_등급')];
    const grade = readGrade(raw);
    if ((raw ?? '').trim() && grade === null) errors.push(`검수표 ${k + 2}번째 줄(${id}): 사람_등급 '${raw}'을 읽지 못했습니다(①~⑥ 또는 1~6)`);
    review.set(id, {
      id,
      grade,
      reviewed: YES.has((r[at('검수')] ?? '').trim()),
      region: at('권역') >= 0 ? nz(r[at('권역')]) : null,
      memo: at('메모') >= 0 ? (r[at('메모')] ?? '').trim() : '',
    });
  });
  return { review, errors };
}

export interface BuildOptions {
  /** 기준 연·월('2026년 12월') */
  asOf: string;
  /** 게임에서 정한 등급(카드가 있는 섬): 섬_ID → 등급 */
  game?: Record<string, Grade>;
  /** 특정도서의 섬_ID(목록을 받으면) */
  special?: ReadonlySet<string>;
  /** 검수표에서 읽은 사람의 결정 */
  review?: ReadonlyMap<string, ReviewRow>;
}

/** 행 목록 → 명부. 등급의 앞섬: 사람 > 게임 > 특정도서 > 초안 */
export function buildRegistry(rows: readonly ListRow[], o: BuildOptions): RegistryFile {
  const islands: RegistryIsland[] = rows.map((r) => {
    let { grade, why } = draftGrade(r);
    if (o.special?.has(r.id) && r.people === '무인') ({ grade, why } = { grade: 5, why: 'special' });
    const g = o.game?.[r.id];
    if (g) ({ grade, why } = { grade: g, why: 'game' });
    const h = o.review?.get(r.id);
    if (h?.grade) ({ grade, why } = { grade: h.grade, why: 'human' });
    return {
      id: r.id,
      name: r.name,
      people: r.people,
      sigungu: r.sigungu,
      eupmyeon: r.eupmyeon,
      mgmt: r.mgmt,
      linked: r.linked,
      ferry: r.ferry,
      region: h?.region ?? null,
      grade,
      why,
      reviewed: h?.reviewed ?? false,
      hasPoint: r.hasPoint,
    };
  });
  return { format: 'iiv-island-registry', version: 1, asOf: o.asOf, islands };
}

const WHY_KO: Record<GradeWhy, string> = {
  inhabited: '유인도(걷는 구역을 만든 곳만 ①)',
  absolute: '무인도서 절대보전',
  semi: '무인도서 준보전',
  usable: '무인도서 이용가능',
  develop: '무인도서 개발가능',
  mixed: '무인도서 두 유형',
  unassigned: '무인도서 관리유형 미지정(특정도서 확인 전)',
  special: '특정도서',
  game: '게임에서 정함(카드가 있는 섬)',
  human: '사람이 정함',
};
const MARK = ['', '①', '②', '③', '④', '⑤', '⑥'] as const;

const csvCell = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * 검수표 CSV(엑셀에서 한글이 깨지지 않게 BOM을 붙인다).
 * base는 사람의 결정 없이 만든 명부(초안·게임 등급)이고, 사람이 적은 칸(권역, 사람_등급, 검수, 메모)은 review에서 그대로 옮긴다.
 */
export function reviewCsv(base: RegistryFile, review?: ReadonlyMap<string, ReviewRow>): string {
  const lines = [REVIEW_HEADERS.join(',')];
  for (const s of base.islands) {
    const h = review?.get(s.id);
    const cells = [
      s.id,
      s.name,
      s.people,
      s.sigungu,
      s.eupmyeon ?? '',
      s.mgmt ?? '',
      h?.region ?? s.region ?? '',
      MARK[s.grade],
      WHY_KO[s.why],
      h?.grade ? MARK[h.grade] : '',
      h?.reviewed ? 'O' : '',
      h?.memo ?? '',
    ];
    lines.push(cells.map(csvCell).join(','));
  }
  return '\ufeff' + lines.join('\n') + '\n';
}

/** 화면에 찍을 요약(좌표 없음) */
export function summarize(reg: RegistryFile): string[] {
  const byGrade = [1, 2, 3, 4, 5, 6].map((g) => `${MARK[g]} ${reg.islands.filter((s) => s.grade === g).length}`).join(' · ');
  const byWhy = new Map<GradeWhy, number>();
  for (const s of reg.islands) byWhy.set(s.why, (byWhy.get(s.why) ?? 0) + 1);
  const people = (p: People) => reg.islands.filter((s) => s.people === p).length;
  return [
    `섬 ${reg.islands.length}곳(유인 ${people('유인')}, 무인 ${people('무인')}), 대표점 있음 ${reg.islands.filter((s) => s.hasPoint).length}`,
    `접근 등급: ${byGrade}`,
    `근거: ${[...byWhy].map(([k, n]) => `${WHY_KO[k]} ${n}`).join(' · ')}`,
    `사람이 검수함: ${reg.islands.filter((s) => s.reviewed).length}곳`,
  ];
}
