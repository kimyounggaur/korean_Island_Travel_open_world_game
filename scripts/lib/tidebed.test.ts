import { describe, expect, it } from 'vitest';
import { buildTideBedUrl, findItems, normalizeTideItems, resolveFields, toKstISO } from './tidebed';

describe('TideBED 받기 도우미', () => {
  it('요청 주소에 필요한 값이 들어간다(인증키는 한 번만 인코딩)', () => {
    const u = new URL(buildTideBedUrl('https://example.test/tidebed', { key: 'a+b/c==', lat: '37.1', lon: '126.1', date: '20270401', min: 10, page: 2, rows: 300 }));
    expect(u.searchParams.get('serviceKey')).toBe('a+b/c==');
    expect(u.searchParams.get('lot')).toBe('126.1');
    expect(u.searchParams.get('reqDate')).toBe('20270401');
    expect(u.searchParams.get('pageNo')).toBe('2');
  });

  it('공공데이터포털 모양의 응답에서 항목을 찾는다', () => {
    const json = { response: { header: { resultCode: '00' }, body: { items: { item: [{ a: 1 }, { a: 2 }] } } } };
    expect(findItems(json)).toHaveLength(2);
    expect(findItems({ response: { body: { items: { item: { a: 1 } } } } })).toHaveLength(1);
    expect(findItems({})).toEqual([]);
  });

  it('시각 글자 읽기', () => {
    expect(toKstISO('2027-04-01 06:10')).toBe('2027-04-01T06:10:00+09:00');
    expect(toKstISO('202704010610')).toBe('2027-04-01T06:10:00+09:00');
  });

  // 항목 이름(T, L, M)은 시험용으로 지어낸 것이다. 실제 이름은 받은 원문을 보고 정한다.
  it('cm → 평균해면 기준 m, 고른 간격', () => {
    const items = [
      { T: '2027-04-01 00:10', L: '520', M: '470' },
      { T: '2027-04-01 00:00', L: '500', M: '470' },
      { T: '2027-04-01 00:20', L: '480', M: '470' },
    ];
    const r = normalizeTideItems(items, { time: 'T', level: 'L', msl: 'M' }, 10);
    expect(r.startISO).toBe('2027-04-01T00:00:00+09:00');
    expect(r.values.map((v) => Math.round(v * 100) / 100)).toEqual([0.3, 0.5, 0.1]);
  });

  it('빠진 시각이 있으면 멈춘다', () => {
    const items = [
      { T: '2027-04-01 00:00', L: '500', M: '470' },
      { T: '2027-04-01 00:20', L: '480', M: '470' },
    ];
    expect(() => normalizeTideItems(items, { time: 'T', level: 'L', msl: 'M' }, 10)).toThrow(/빠진 시각/);
  });

  it('null 배열은 무시하고, 빈 문자열·잘못된 간격은 멈추며 항목의 좌표 필드를 오류에 찍지 않는다', () => {
    expect(findItems({ items: [null] })).toEqual([]);
    expect(() => normalizeTideItems([], { time: 'T', level: 'L', msl: 'M' }, 10)).toThrow(/비어 있습니다/);
    expect(() => normalizeTideItems([{ T: '2027-04-01 00:00', L: '500', M: '470' }], { time: 'T', level: 'L', msl: 'M' }, 0)).toThrow(/intervalMin/);
    let errMsg = '';
    try {
      normalizeTideItems([{ T: '2027-04-01 00:00', L: '', M: '470', lat: '37.12345', lon: '126.12345' }], { time: 'T', level: 'L', msl: 'M' }, 10);
    } catch (e) {
      errMsg = (e as Error).message;
    }
    expect(errMsg).toMatch(/숫자가 아닌 값/);
    expect(errMsg).not.toContain('37.12345');
    expect(errMsg).not.toContain('126.12345');
  });
});

describe('항목 이름 고르기', () => {
  it('명령줄이 환경 변수와 파일보다 먼저다', () => {
    const f = resolveFields(['--time-field=A', '--level-field=B'], { TIDE_LEVEL_FIELD: 'X', TIDE_MSL_FIELD: 'C' }, { time: 'Z' });
    expect(f).toEqual({ time: 'A', level: 'B', msl: 'C' });
  });
  it('파일만 있어도 된다', () => {
    expect(resolveFields([], {}, { time: 'T', level: 'L', msl: 'M' })).toEqual({ time: 'T', level: 'L', msl: 'M' });
  });
  it('하나라도 없으면 null', () => {
    expect(resolveFields([], { TIDE_TIME_FIELD: 'T' }, { level: 'L' })).toBeNull();
  });
});
