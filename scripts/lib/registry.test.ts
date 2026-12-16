import { describe, expect, it } from 'vitest';
import { validateRegistry } from '../../src/data/island-registry';
import { REVIEW_HEADERS, buildRegistry, draftGrade, parseCsv, readGrade, readList, readReview, reviewCsv, summarize, type ListRow } from './registry';

// 시험용 명부: 머리줄은 실제 CSV와 같고, 행은 실제 섬 몇 곳의 이름·유형을 빌렸다.
// 위도·경도 자리의 숫자는 지어낸 값이다(실제 좌표가 아님). 결과에 이 숫자가 옮겨지지 않는지 본다.
const HEAD = '섬_ID,섬_이름,유무인,시군구_원본,읍면동,위도,경도,관리유형,육지연결,여객선,목록_출처,좌표_출처,정보_페이지,해수면_기준,표고_타일,좌표_상태';
const FAKE = ['1.2345678', '2.3456789', '1.1111111', '2.2222222', '1.3333333', '2.4444444', '1.5555555', '2.6666666', '1.7777777', '2.8888888', '1.9999999', '2.0000001'];
const CSV =
  '﻿' +
  [
    HEAD,
    `287201019,대이작도,유인,옹진군,,${FAKE[0]},${FAKE[1]},,미연결,운항,https://example.invalid/list,,,,,섬포털 지도 중심점`,
    '287101001,강화도,유인,강화군,,,,,연결,운항,https://example.invalid/list,,,,,미확인',
    `영해기점-23,소령도,무인,옹진군,덕적면,${FAKE[2]},${FAKE[3]},절대보전,,,https://example.invalid/list,,,,,공식 목록 대표점`,
    `인천-옹진-09-21,사승봉도,무인,옹진군,자월면,${FAKE[4]},${FAKE[5]},개발가능,,,,,,,,공식 목록 대표점`,
    `인천-옹진-09-28,사염,무인,옹진군,북도면,${FAKE[6]},${FAKE[7]},준보전/개발가능,,,,,,,,공식 목록 대표점`,
    `인천-옹진-26-05,목섬,무인,옹진군,자월면,${FAKE[8]},${FAKE[9]},미지정,,,,,,,,공식 목록 대표점`,
    `"인천-옹진-09-25","선염(신도먹염, 신오도)",무인,옹진군,북도면,${FAKE[10]},${FAKE[11]},이용가능,,,,,,,,공식 목록 대표점`,
    '인천-옹진-M17195,(미부여),무인,옹진군,덕적면,,,미지정,,,,,,,,',
    '인천-중구-10-07,실미도,무인,영종구,무의동,,,준보전,,,,,,,,',
  ].join('\r\n') +
  '\r\n';

describe('CSV 나누기', () => {
  it('BOM, 따옴표 안의 쉼표, "" 이스케이프, CRLF, 빈 줄을 다룬다', () => {
    const r = parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n\r\n,z\n');
    expect(r).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
      ['', 'z'],
    ]);
  });
  it('따옴표 칸 안의 줄바꿈도 한 칸', () => {
    expect(parseCsv('"a\nb",c')).toEqual([['a\nb', 'c']]);
  });
});

describe('명부 CSV 읽기', () => {
  const { rows, errors } = readList(CSV);
  const by = (id: string) => rows.find((r) => r.id === id)!;

  it('행과 칸을 읽는다', () => {
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(9);
    expect(by('인천-옹진-09-25').name).toBe('선염(신도먹염, 신오도)');
    expect(by('287201019')).toMatchObject({ people: '유인', mgmt: null, linked: '미연결', ferry: '운항', eupmyeon: null, hasPoint: true });
    expect(by('287101001').hasPoint).toBe(false);
    expect(by('인천-옹진-26-05')).toMatchObject({ people: '무인', mgmt: '미지정', linked: null, ferry: null, eupmyeon: '자월면' });
    expect(by('인천-옹진-M17195').hasPoint).toBe(false);
  });

  it('행에는 위도·경도 값이 들어가지 않는다', () => {
    const text = JSON.stringify(rows);
    for (const v of FAKE) expect(text).not.toContain(v);
  });

  it('머리줄에 필요한 칸이 없거나 ID가 겹치면 문제로 알린다', () => {
    expect(readList('섬_ID,섬_이름\n1,a\n').errors.join(' ')).toContain('유무인');
    const dup = readList(`${HEAD}\n1,가,무인,옹진군,,,,,,\n1,나,무인,옹진군,,,,,,\n`);
    expect(dup.errors.join(' ')).toContain('겹칩니다');
    expect(readList(`${HEAD}\n2,가,섬,옹진군,,,,,,\n`).errors.join(' ')).toContain("'유인' 또는 '무인'");
    expect(readList('').errors).toEqual(['CSV가 비었습니다']);
  });
});

describe('접근 등급 초안(구상 발전안 7-1)', () => {
  const row = (people: '유인' | '무인', mgmt: string | null): ListRow => ({ id: 'x', name: 'x', people, sigungu: '옹진군', eupmyeon: null, mgmt, linked: null, ferry: null, hasPoint: false });
  it.each([
    ['유인', null, 2, 'inhabited'],
    ['무인', '절대보전', 5, 'absolute'],
    ['무인', '준보전', 4, 'semi'],
    ['무인', '이용가능', 4, 'usable'],
    ['무인', '개발가능', 4, 'develop'],
    ['무인', '준보전/개발가능', 4, 'mixed'],
    ['무인', '절대보전/준보전', 5, 'absolute'],
    ['무인', '미지정', 4, 'unassigned'],
    ['무인', null, 4, 'unassigned'],
  ] as const)('%s %s → %i (%s)', (people, mgmt, grade, why) => {
    expect(draftGrade(row(people, mgmt))).toEqual({ grade, why });
  });
});

describe('명부 만들기', () => {
  const { rows } = readList(CSV);
  const game = { '287201019': 1, '인천-옹진-26-05': 3 } as const;

  it('게임에서 정한 등급과 특정도서가 초안보다 앞서고, 검사를 통과한다', () => {
    const reg = buildRegistry(rows, { asOf: '2026년 12월', game, special: new Set(['인천-옹진-09-21']) });
    expect(validateRegistry(reg)).toEqual([]);
    const g = (id: string) => reg.islands.find((s) => s.id === id)!;
    expect(g('287201019')).toMatchObject({ grade: 1, why: 'game', reviewed: false });
    expect(g('인천-옹진-26-05')).toMatchObject({ grade: 3, why: 'game' });
    expect(g('인천-옹진-09-21')).toMatchObject({ grade: 5, why: 'special' });
    expect(g('287101001')).toMatchObject({ grade: 2, why: 'inhabited' });
    expect(g('영해기점-23')).toMatchObject({ grade: 5, why: 'absolute' });
    expect(g('인천-중구-10-07')).toMatchObject({ grade: 4, why: 'semi' });
  });

  it('사람이 검수표에 적은 등급이 가장 앞서고, 검수 표시와 권역이 옮겨진다', () => {
    const review = new Map([
      ['인천-중구-10-07', { id: '인천-중구-10-07', grade: 3 as const, reviewed: true, region: '영종', memo: '바닷길' }],
      ['287201019', { id: '287201019', grade: null, reviewed: true, region: null, memo: '' }],
    ]);
    const reg = buildRegistry(rows, { asOf: '2026년 12월', game, review });
    const g = (id: string) => reg.islands.find((s) => s.id === id)!;
    expect(g('인천-중구-10-07')).toMatchObject({ grade: 3, why: 'human', reviewed: true, region: '영종' });
    expect(g('287201019')).toMatchObject({ grade: 1, why: 'game', reviewed: true });
  });

  it('명부와 요약에는 위도·경도 값이 없다', () => {
    const reg = buildRegistry(rows, { asOf: '2026년 12월', game });
    const text = JSON.stringify(reg) + summarize(reg).join('\n');
    for (const v of FAKE) expect(text).not.toContain(v);
    expect(validateRegistry(reg)).toEqual([]);
  });

  it('요약: 섬 수, 등급별 수, 대표점 수', () => {
    const s = summarize(buildRegistry(rows, { asOf: '2026년 12월', game }));
    expect(s[0]).toBe('섬 9곳(유인 2, 무인 7), 대표점 있음 6');
    expect(s[1]).toBe('접근 등급: ① 1 · ② 1 · ③ 1 · ④ 5 · ⑤ 1 · ⑥ 0');
  });
});

describe('검수표', () => {
  const { rows } = readList(CSV);
  const base = buildRegistry(rows, { asOf: '2026년 12월', game: { '287201019': 1 } });

  it('BOM과 정해진 머리줄로 시작하고, 섬마다 한 줄, 좌표 값은 없다', () => {
    const csv = reviewCsv(base);
    expect(csv.startsWith('﻿' + REVIEW_HEADERS.join(','))).toBe(true);
    expect(csv.trim().split('\n')).toHaveLength(10);
    expect(csv).toContain('"선염(신도먹염, 신오도)"');
    for (const v of FAKE) expect(csv).not.toContain(v);
    const back = parseCsv(csv);
    const dae = back.find((r) => r[0] === '287201019')!;
    expect(dae[7]).toBe('①');
    expect(dae[8]).toContain('게임에서 정함');
  });

  it('사람이 적은 칸(권역, 사람_등급, 검수, 메모)은 다시 만들어도 그대로 남는다', () => {
    const first = parseCsv(reviewCsv(base));
    const i = first.findIndex((r) => r[0] === '인천-중구-10-07');
    first[i][6] = '영종';
    first[i][9] = '③';
    first[i][10] = 'O';
    first[i][11] = '실미도 바닷길, 3순위 권역';
    const edited = first.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
    const { review, errors } = readReview(edited);
    expect(errors).toEqual([]);
    const again = parseCsv(reviewCsv(base, review)).find((r) => r[0] === '인천-중구-10-07')!;
    expect(again.slice(6)).toEqual(['영종', '④', '무인도서 준보전', '③', 'O', '실미도 바닷길, 3순위 권역']);
  });

  it('사람_등급을 못 읽으면 알려 주고 그 칸은 쓰지 않는다', () => {
    const { review, errors } = readReview(`${REVIEW_HEADERS.join(',')}\n영해기점-23,소령도,무인,옹진군,덕적면,절대보전,,⑤,무인도서 절대보전,일곱,,\n`);
    expect(errors.join(' ')).toContain("'일곱'");
    expect(review.get('영해기점-23')!.grade).toBeNull();
  });

  it('등급 글자 읽기', () => {
    expect(readGrade('③')).toBe(3);
    expect(readGrade('3')).toBe(3);
    expect(readGrade(' 4등급 ')).toBe(4);
    expect(readGrade('7')).toBeNull();
    expect(readGrade('')).toBeNull();
    expect(readGrade(undefined)).toBeNull();
  });
});
