import { describe, expect, it } from 'vitest';
import { CARD_IDS, FACTS, GRADE, NOTES } from './island-facts';
import { loadIslands, validateIslands } from './islands';
import shipped from './islands.json';

const good = () => ({
  format: 'iiv-islands',
  version: 1,
  asOf: '2026년 12월',
  islands: Object.fromEntries(
    CARD_IDS.map((id) => [
      id,
      {
        intro: ['첫 문장입니다.', '둘째 문장입니다.'],
        sights: [{ name: '해변', type: 12 }, { name: '축제', type: 15 }, { name: '체험', type: 28 }],
        photo: { url: 'https://example.org/a.jpg', kogl: 1 },
      },
    ]),
  ),
});

describe('섬 자료 검사', () => {
  it('배포에 들어가는 islands.json이 검사를 통과한다', () => {
    expect(validateIslands(shipped)).toEqual([]);
  });

  it('올바른 자료는 통과한다', () => {
    expect(validateIslands(good())).toEqual([]);
  });

  it('사진은 공공누리 제1유형만 받는다(3유형, 없음, 숫자가 아닌 값은 모두 막는다)', () => {
    for (const kogl of [3, 2, 4, 0, '1', null, undefined]) {
      const j = good() as any;
      j.islands.daeijak.photo = { url: 'https://example.org/a.jpg', kogl };
      expect(validateIslands(j).join('\n')).toContain('공공누리 제1유형');
    }
  });

  it('사진 주소는 https여야 하고, 비어 있으면 안 된다', () => {
    for (const url of ['http://example.org/a.jpg', '', 'ftp://x/y.jpg', 'a.jpg']) {
      const j = good() as any;
      j.islands.soijak.photo = { url, kogl: 1 };
      expect(validateIslands(j).join('\n')).toContain('https');
    }
  });

  it('볼거리는 12·14·15·28만(숙박 32, 쇼핑 38, 음식점 39는 막는다), 5개까지', () => {
    for (const type of [32, 38, 39, 25, 0]) {
      const j = good() as any;
      j.islands.seungbong.sights = [{ name: '가게', type }];
      expect(validateIslands(j).join('\n')).toContain('숙박·음식점·쇼핑');
    }
    const six = good() as any;
    six.islands.daeijak.sights = Array.from({ length: 6 }, (_, i) => ({ name: `곳${i}`, type: 12 }));
    expect(validateIslands(six).join('\n')).toContain('5개 이하');
  });

  it('소개는 3문장 이하, 문장은 160자 이하', () => {
    const j = good() as any;
    j.islands.daeijak.intro = ['a', 'b', 'c', 'd'];
    expect(validateIslands(j).join('\n')).toContain('intro');
    const k = good() as any;
    k.islands.daeijak.intro = ['가'.repeat(161)];
    expect(validateIslands(k).join('\n')).toContain('intro');
  });

  it('기준일은 연·월만. 실제 날짜 전체와 실제 좌표는 막는다', () => {
    for (const asOf of ['2026-12-15', '2026년 12월 15일', '20261215', 7]) {
      const j = good() as any;
      j.asOf = asOf;
      expect(validateIslands(j).length).toBeGreaterThan(0);
    }
    const d = good() as any;
    d.islands.daeijak.intro = ['받은 날은 2026-12-15입니다.'];
    expect(validateIslands(d).join('\n')).toContain('실제 날짜');
    const c = good() as any;
    c.islands.daeijak.mapx = '126.1';
    c.islands.daeijak.sights = [{ name: 'a', type: 12, mapx: 1 }];
    c.islands.daeijak.lat = 37;
    expect(validateIslands(c).join('\n')).toContain('실제 좌표');
  });

  it('자료가 들어 있는데 기준일이 없으면 막는다', () => {
    const j = good() as any;
    j.asOf = null;
    expect(validateIslands(j).join('\n')).toContain('asOf');
  });

  it('알 수 없는 섬 id와 빠진 섬을 막는다', () => {
    const a = good() as any;
    a.islands.nowhere = { intro: [], sights: [], photo: null };
    expect(validateIslands(a).join('\n')).toContain('nowhere');
    const b = good() as any;
    delete b.islands.soijak;
    expect(validateIslands(b).join('\n')).toContain('islands.soijak');
  });

  it('형식이 틀리면 비어 있는 자료로 대신한다(카드는 고정 내용만 보인다)', () => {
    const f = loadIslands({ format: 'x' });
    expect(f.asOf).toBeNull();
    for (const id of CARD_IDS) expect(f.islands[id]).toEqual({ intro: [], sights: [], photo: null });
  });
});

describe('섬 카드의 고정 내용', () => {
  it('대이작도·소이작도·승봉도는 ① 걷는 섬, 풀등·목섬 바닷길은 ③ 물때에 걷는 곳', () => {
    for (const id of ['daeijak', 'soijak', 'seungbong'] as const) expect(GRADE[FACTS[id].grade].mark + GRADE[FACTS[id].grade].name).toBe('①걷는 섬');
    for (const id of ['pul-deung', 'mokseom-road'] as const) expect(GRADE[FACTS[id].grade].mark + GRADE[FACTS[id].grade].name).toBe('③물때에 걷는 곳');
  });

  it('안전·보호 문구가 설계서 그대로다', () => {
    expect(NOTES.protect).toBe('풀등 일대는 해양보호구역입니다. 생물과 모래를 가져가지 마세요.');
    expect(NOTES.tide).toBe('풀등은 썰물 때만 드러납니다. 물때를 확인하고, 안개가 끼면 일행과 떨어지지 마세요.');
    expect(NOTES.coast).toEqual(['들어가기 전에 물때를 확인하고 알람을 맞춥니다.', '혼자 가지 않습니다.', '출입금지 구역에 들어가지 않습니다.']);
  });

  it('물때에 걷는 곳(③)에는 물때 문구와 해경 요령이 모두 붙는다', () => {
    for (const id of CARD_IDS) {
      const f = FACTS[id];
      if (f.grade === 3) {
        expect(f.notes).toContain('tide');
        expect(f.notes).toContain('coast');
      }
    }
  });
});
