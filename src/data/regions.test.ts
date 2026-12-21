import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUIDE_TEXT } from '../play/guide';
import type { HeightfieldMeta } from '../world/heightfield';
import type { Places } from '../world/places';
import { CARD_IDS, FACTS, NOTES, tideNote } from './island-facts';
import { CHART_LIMIT } from './incheon-chart';
import { DEFAULT_REGION, GUIDE_IDS, IJAK, PRACTICE, REGIONS, cardsOf, pickTidePlaces, regionForTerrain, validateRegion, validateRegions, type RegionSpec } from './regions';

const meta = (terrain: string): HeightfieldMeta => JSON.parse(readFileSync(`public/terrain/${terrain}.json`, 'utf8')) as HeightfieldMeta;
const places = (terrain: string): Places => JSON.parse(readFileSync(`public/terrain/${terrain}.places.json`, 'utf8')) as Places;

/** 복사해서 고쳐 볼 수 있는 대이작도 권역 설명(깊은 복사) */
const clone = (): Record<string, unknown> => JSON.parse(JSON.stringify(IJAK)) as Record<string, unknown>;

describe('대이작도 권역: 코드에 박혀 있던 값을 옮겨도 달라지지 않는다', () => {
  // 권역 설명 파일로 옮기기 전, src/data/island-facts.ts와 src/main.ts에 그대로 적혀 있던 값
  const BEFORE = {
    daeijak: { id: 'daeijak', name: '대이작도', kind: 'island', grade: 1, keywords: ['대이작도', '풀등'], notes: ['protect'], registryId: '287201019' },
    soijak: { id: 'soijak', name: '소이작도', kind: 'island', grade: 1, keywords: ['소이작도'], notes: [], registryId: '287201020' },
    seungbong: { id: 'seungbong', name: '승봉도', kind: 'island', grade: 1, keywords: ['승봉도'], notes: [], registryId: '287201021' },
    'pul-deung': { id: 'pul-deung', name: '풀등', kind: 'tideway', grade: 3, keywords: ['풀등'], notes: ['protect', 'tide', 'coast'], registryId: null },
    'mokseom-road': { id: 'mokseom-road', name: '목섬 바닷길', kind: 'tideway', grade: 3, keywords: ['목섬'], notes: ['tide', 'coast'], registryId: '인천-옹진-26-05' },
  };

  it('카드 다섯 곳의 이름·종류·등급·낱말·문구·섬 목록 번호가 같다', () => {
    expect(FACTS).toEqual(BEFORE);
  });

  it('카드 번호와 순서가 같다', () => {
    const order = ['daeijak', 'soijak', 'seungbong', 'pul-deung', 'mokseom-road'];
    expect([...CARD_IDS]).toEqual(order);
    expect(Object.keys(FACTS)).toEqual(order);
  });

  it('물때 문구: 목섬 바닷길만 바닷길 문구, 나머지는 풀등 문구', () => {
    for (const id of CARD_IDS) expect(tideNote(id), id).toBe(id === 'mokseom-road' ? NOTES.tideRoad : NOTES.tide);
  });

  it('물때 장소는 풀등과 목섬 바닷길, 시작 물때 어긋남은 0, 안내 글은 기본 글이다', () => {
    expect(IJAK.tide).toEqual({ bar: '풀등', road: '목섬 바닷길' });
    expect(IJAK.startShiftH).toBe(0);
    expect(IJAK.guide).toBe('default');
    expect(IJAK.terrain).toBe('ijak');
    expect(DEFAULT_REGION).toBe(IJAK);
  });
});

describe("해도 '인천 전체' 위의 자리(chart, 구상 08의 M-3)", () => {
  it('대이작도 권역은 (0, 0), 연습 바다는 적지 않았다(그 지도에 그리지 않는다)', () => {
    expect(IJAK.chart).toEqual({ x: 0, z: 0 });
    expect('chart' in PRACTICE).toBe(false);
    expect(REGIONS.filter((r) => 'chart' in r).map((r) => r.id)).toEqual(['ijak', 'deokjeok']);
  });

  it('chart를 안 적어도 통과한다(빠진 항목으로 알리지 않는다)', () => {
    const r = clone();
    delete r.chart;
    expect(validateRegion(r)).toEqual([]);
  });

  it('게임 m 정수 둘이면 통과한다: 음수, 0, 범위의 끝까지', () => {
    for (const [x, z] of [[0, 0], [-35382, -17982], [7060, 6615], [CHART_LIMIT, -CHART_LIMIT], [-0, 5]]) {
      expect(validateRegion({ ...clone(), chart: { x, z } }), `${x}, ${z}`).toEqual([]);
    }
  });

  it('정수가 아니거나 숫자가 아니면 막는다(실제 위도·경도처럼 보이는 값 포함)', () => {
    const bad: unknown[] = [37.5665, 126.978, 0.5, '12', null, undefined, Number.NaN, Number.POSITIVE_INFINITY, true, [], {}];
    for (const v of bad) {
      const e = validateRegion({ ...clone(), chart: { x: v, z: 0 } }).join('\n');
      expect(e, `x=${String(v)}`).toContain('chart.x');
      const f = validateRegion({ ...clone(), chart: { x: 0, z: v } }).join('\n');
      expect(f, `z=${String(v)}`).toContain('chart.z');
    }
    expect(validateRegion({ ...clone(), chart: { x: 37.5665, z: 126.978 } }).join('\n')).toContain('AGENT_RULES 10');
  });

  it('범위(±CHART_LIMIT)를 벗어나면 막는다', () => {
    expect(validateRegion({ ...clone(), chart: { x: CHART_LIMIT + 1, z: 0 } }).join('\n')).toContain('chart.x가 범위');
    expect(validateRegion({ ...clone(), chart: { x: 0, z: -CHART_LIMIT - 1 } }).join('\n')).toContain('chart.z가 범위');
  });

  it('x, z 둘 다 있어야 하고 다른 항목은 둘 수 없다', () => {
    expect(validateRegion({ ...clone(), chart: { x: 0 } }).join('\n')).toContain('chart.z');
    expect(validateRegion({ ...clone(), chart: { z: 0 } }).join('\n')).toContain('chart.x');
    expect(validateRegion({ ...clone(), chart: {} }).join('\n')).toContain('chart.x');
    expect(validateRegion({ ...clone(), chart: { x: 0, z: 0, y: 1 } }).join('\n')).toContain('chart.y는 알 수 없는 항목');
    // 실제 좌표 이름을 쓰면 (항목 이름 검사에 더해) 좌표 항목 검사에도 걸린다
    const e = validateRegion({ ...clone(), chart: { lat: 37, lng: 126 } }).join('\n');
    expect(e).toContain('chart.lat는 알 수 없는 항목');
    expect(e).toContain('실제 좌표 항목');
  });

  it('객체가 아니면 항목째 빼라고 알린다', () => {
    for (const v of [null, 0, 'x', [0, 0], true]) expect(validateRegion({ ...clone(), chart: v }).join('\n'), String(v)).toContain('chart(인천 전체 지도 위의 자리)');
  });

  it('권역 목록 검사도 chart의 문제를 권역 번호를 붙여 알린다', () => {
    const e = validateRegions([IJAK, { ...clone(), id: 'bad', terrain: 'bad', chart: { x: 1.5, z: 0 } }]);
    expect(e.some((m) => m.startsWith('권역 bad: chart.x'))).toBe(true);
  });
});

describe('등록된 권역들(REGIONS)', () => {
  it('모두 형식 검사를 통과한다', () => {
    expect(validateRegions(REGIONS)).toEqual([]);
    for (const r of REGIONS) expect(validateRegion(r), r.id).toEqual([]);
  });

  it('지형 이름으로 권역을 찾는다. 설명이 없는 지형은 null', () => {
    expect(regionForTerrain('ijak')).toBe(IJAK);
    expect(regionForTerrain('practice-sea')).toBe(PRACTICE);
    expect(regionForTerrain('no-such-terrain')).toBeNull();
  });

  it('말풍선 이름 목록(GUIDE_IDS)이 기본 안내 글의 이름들과 같다', () => {
    expect([...GUIDE_IDS].sort()).toEqual(Object.keys(GUIDE_TEXT).sort());
  });

  it('권역마다 지형 파일 한 벌이 있고, 물때 장소 이름과 카드 구역이 지형·장소 파일과 맞는다', () => {
    for (const r of REGIONS) {
      for (const ext of ['json', 'u16', 'places.json']) expect(existsSync(`public/terrain/${r.terrain}.${ext}`), `${r.id}: ${r.terrain}.${ext}`).toBe(true);
      const sb = meta(r.terrain).sandbars ?? [];
      const names = sb.map((b) => b.name);
      for (const role of ['bar', 'road'] as const) {
        const n = r.tide[role];
        if (n !== null) expect(names, `${r.id}: tide.${role}`).toContain(n);
      }
      // 장소 파일의 카드 구역 번호 = 권역의 카드 번호(모자라지도 남지도 않게)
      const zones = new Set((places(r.terrain).cards ?? []).map((c) => c.id));
      expect([...zones].sort(), `${r.id}: 카드 구역`).toEqual(r.cards.map((c) => c.id).sort());
    }
  });

  it('지형 파일에서 고른 큰 모래톱과 바닷길: 대이작도는 풀등과 목섬 바닷길, 연습 바다는 연습 모래톱뿐', () => {
    const a = pickTidePlaces(meta('ijak').sandbars, IJAK);
    expect(a.bar?.name).toBe('풀등');
    expect(a.road?.name).toBe('목섬 바닷길');
    const b = pickTidePlaces(meta('practice-sea').sandbars, PRACTICE);
    expect(b.bar?.name).toBe('연습 모래톱');
    expect(b.bar?.crest).toBe(-2);
    expect(b.road).toBeNull();
  });
});

describe('모래톱 고르기(pickTidePlaces)', () => {
  const sb = [{ name: '가' }, { name: '나' }, { name: '다' }];

  it('권역 설명이 없는 지형은 첫 모래톱이 큰 모래톱이고 바닷길은 없다(설명 파일이 없던 때와 같다)', () => {
    expect(pickTidePlaces(sb, null)).toEqual({ bar: { name: '가' }, road: null });
    expect(pickTidePlaces([], null)).toEqual({ bar: null, road: null });
    expect(pickTidePlaces(undefined, null)).toEqual({ bar: null, road: null });
  });

  it('권역 설명이 이름을 적으면 그 이름의 모래톱을 쓴다(순서와 상관없다)', () => {
    expect(pickTidePlaces(sb, { tide: { bar: '다', road: '나' } })).toEqual({ bar: { name: '다' }, road: { name: '나' } });
  });

  it('없다고 적은 역할(null)은 비우고, 지형 파일에 없는 이름도 비운다', () => {
    expect(pickTidePlaces(sb, { tide: { bar: null, road: '나' } })).toEqual({ bar: null, road: { name: '나' } });
    expect(pickTidePlaces(sb, { tide: { bar: '없는 이름', road: null } })).toEqual({ bar: null, road: null });
  });
});

describe('권역 설명 검사기(validateRegion)', () => {
  it('대이작도와 연습 바다 설명은 통과한다', () => {
    expect(validateRegion(IJAK)).toEqual([]);
    expect(validateRegion(PRACTICE)).toEqual([]);
  });

  it('객체가 아니면 이유를 알린다', () => {
    for (const bad of [null, undefined, 3, 'ijak', []]) expect(validateRegion(bad)).toEqual(['권역 설명이 객체가 아닙니다']);
  });

  it('빠진 항목마다 그 항목의 이름을 들어 알려 준다(권역)', () => {
    for (const k of ['id', 'name', 'terrain', 'cards', 'tide', 'guide', 'startShiftH']) {
      const r = clone();
      delete r[k];
      const e = validateRegion(r);
      expect(e.length, `${k}가 빠졌는데 통과함`).toBeGreaterThan(0);
      expect(e.join('\n'), k).toContain(k);
    }
  });

  it('빠진 항목마다 그 항목의 이름을 들어 알려 준다(카드). tideNote만 안 적어도 된다', () => {
    for (const k of ['id', 'name', 'kind', 'grade', 'keywords', 'notes', 'registryId']) {
      const r = clone();
      delete (r.cards as Record<string, unknown>[])[0][k];
      const e = validateRegion(r);
      expect(e.length, `카드 ${k}가 빠졌는데 통과함`).toBeGreaterThan(0);
      expect(e.join('\n'), k).toContain(`cards[0]`);
      expect(e.join('\n'), k).toContain(k);
    }
    const r = clone();
    for (const c of r.cards as Record<string, unknown>[]) delete c.tideNote;
    expect(validateRegion(r)).toEqual([]);
  });

  it('항목 이름을 잘못 적으면(오타) 알려 준다', () => {
    expect(validateRegion({ ...clone(), startShift: 1 }).join('\n')).toContain('알 수 없는 항목입니다: startShift');
    const r = clone();
    (r.cards as Record<string, unknown>[])[1].gradee = 1;
    expect(validateRegion(r).join('\n')).toContain('알 수 없는 항목입니다: gradee');
  });

  it('번호와 지형 이름은 영문 소문자·숫자·붙임표만', () => {
    expect(validateRegion({ ...clone(), id: 'Ijak' }).join('\n')).toContain('id(권역 번호)');
    expect(validateRegion({ ...clone(), terrain: '대이작' }).join('\n')).toContain('terrain(지형 이름)');
    expect(validateRegion({ ...clone(), name: '' }).join('\n')).toContain('name(권역 이름)');
  });

  it('카드: 접근 등급은 ①과 ③뿐, 물때에 걷는 곳은 ③이고 물때 문구와 해양경찰 요령이 꼭 붙는다', () => {
    const grade = clone();
    (grade.cards as Record<string, unknown>[])[0].grade = 2;
    expect(validateRegion(grade).join('\n')).toContain('1(걷는 섬) 또는 3(물때에 걷는 곳)');

    const kind = clone();
    (kind.cards as Record<string, unknown>[])[3].grade = 1;
    expect(validateRegion(kind).join('\n')).toContain('물때에 걷는 곳(tideway)은 grade가 3');

    const note = clone();
    (note.cards as Record<string, unknown>[])[4].notes = ['tide'];
    expect(validateRegion(note).join('\n')).toContain('"coast"(해양경찰 요령)');

    const note2 = clone();
    (note2.cards as Record<string, unknown>[])[4].notes = ['coast'];
    expect(validateRegion(note2).join('\n')).toContain('"tide"(물때 문구)');
  });

  it('카드: 번호 겹침, 종류·문구·섬 목록 번호·물때 문구 종류 오류', () => {
    const dup = clone();
    (dup.cards as Record<string, unknown>[])[1].id = 'daeijak';
    expect(validateRegion(dup).join('\n')).toContain('같은 권역 안에서 겹칩니다: daeijak');

    const k = clone();
    (k.cards as Record<string, unknown>[])[0].kind = 'sand';
    expect(validateRegion(k).join('\n')).toContain('"island"(섬) 또는 "tideway"');

    const n = clone();
    (n.cards as Record<string, unknown>[])[0].notes = ['protect', 'protect'];
    expect(validateRegion(n).join('\n')).toContain('겹치지 않게 고른 목록');

    const n2 = clone();
    (n2.cards as Record<string, unknown>[])[0].notes = ['danger'];
    expect(validateRegion(n2).join('\n')).toContain('"protect"·"tide"·"coast"');

    const w = clone();
    (w.cards as Record<string, unknown>[])[0].keywords = [];
    expect(validateRegion(w).join('\n')).toContain('keywords');

    const t = clone();
    (t.cards as Record<string, unknown>[])[4].tideNote = 'tideSea';
    expect(validateRegion(t).join('\n')).toContain('"tide" 또는 "tideRoad"');
  });

  it('물때 장소의 역할: 둘 다 적고(없으면 null), 같은 모래톱이면 안 된다', () => {
    const one = clone();
    one.tide = { bar: '풀등' };
    expect(validateRegion(one).join('\n')).toContain('tide.road는');
    const same = clone();
    same.tide = { bar: '풀등', road: '풀등' };
    expect(validateRegion(same).join('\n')).toContain('같은 모래톱');
    const none = clone();
    none.tide = { bar: null, road: null };
    expect(validateRegion(none)).toEqual([]);
  });

  it('안내 말풍선: "default"이거나, 직접 쓰려면 drive와 next가 꼭 있어야 한다', () => {
    const lacking = { ...clone(), guide: { drive: { msg: '바다예요.', sec: 5 } } };
    expect(validateRegion(lacking).join('\n')).toContain('guide.next가 없습니다');
    const unknown = { ...clone(), guide: { drive: { msg: 'a', sec: 5 }, next: { msg: 'b', sec: 5 }, hello: { msg: 'c', sec: 5 } } };
    expect(validateRegion(unknown).join('\n')).toContain('guide.hello는 알 수 없는 말풍선');
    const slow = { ...clone(), guide: { drive: { msg: 'a', sec: 99 }, next: { msg: '', sec: 5 } } };
    const e = validateRegion(slow).join('\n');
    expect(e).toContain('guide.drive.sec');
    expect(e).toContain('guide.next.msg');
    expect(validateRegion({ ...clone(), guide: 'mine' }).join('\n')).toContain('guide는 "default"');
  });

  it('시작 물때 어긋남은 -12~12 사이 숫자', () => {
    for (const v of [13, -12.5, Number.NaN, '0', undefined]) expect(validateRegion({ ...clone(), startShiftH: v }).join('\n'), String(v)).toContain('startShiftH');
    for (const v of [0, 0.35, -2, 12]) expect(validateRegion({ ...clone(), startShiftH: v }), String(v)).toEqual([]);
  });

  it('실제 날짜와 실제 좌표 항목이 들어 있으면 막는다(AGENT_RULES 10)', () => {
    expect(validateRegion({ ...clone(), name: '권역 2026-05-17' }).join('\n')).toContain('실제 날짜');
    expect(validateRegion({ ...clone(), lat: 37.1 }).join('\n')).toContain('실제 좌표 항목');
  });
});

describe('권역 목록 검사(validateRegions): 권역 사이에 겹치는 것', () => {
  it('권역 번호·지형 이름·카드 번호가 다른 권역과 겹치면 알린다', () => {
    const a = clone();
    const dupId = validateRegions([IJAK, { ...clone(), terrain: 'other' }]).join('\n');
    expect(dupId).toContain('권역 번호가 다른 권역과 겹칩니다');
    const dupTerrain = validateRegions([IJAK, { ...a, id: 'other' }]).join('\n');
    expect(dupTerrain).toContain('terrain(ijak)이 다른 권역과 겹칩니다');
    const dupCard = validateRegions([IJAK, { ...a, id: 'other', terrain: 'other' }]).join('\n');
    expect(dupCard).toContain('카드 번호(daeijak)가 권역 ijak과 겹칩니다');
  });

  it('한 권역 안에서 겹친 카드 번호는 한 번만 알린다', () => {
    const r = clone();
    (r.cards as Record<string, unknown>[])[1].id = 'daeijak';
    const e = validateRegions([r]).filter((m) => m.includes('daeijak'));
    expect(e).toHaveLength(1);
  });

  it('권역마다 문제를 권역 번호를 붙여 알린다', () => {
    const e = validateRegions([IJAK, { ...clone(), id: 'bad', terrain: 'bad', startShiftH: 99 }]);
    expect(e.some((m) => m.startsWith('권역 bad: startShiftH'))).toBe(true);
  });
});

describe('시험용 권역을 더해도 코드를 고치지 않고 쓸 수 있다', () => {
  // 지형 파일(연습 바다의 것)을 빌려 쓰는 가짜 권역. 설명 파일에 이 값만 더하면 되는지 본다.
  const TEST: RegionSpec = {
    id: 'test-sea',
    name: '시험 바다',
    terrain: 'test-sea',
    cards: [{ id: 'test-isle', name: '시험섬', kind: 'island', grade: 1, keywords: ['시험섬'], notes: [], registryId: null }],
    tide: { bar: '연습 모래톱', road: null },
    guide: { drive: { msg: '시험 바다예요.', sec: 4 }, next: { msg: '다음은 시험섬이에요.', sec: 5 } },
    startShiftH: 0.5,
  };
  const all = [...REGIONS, TEST];

  it('형식 검사를 통과한다', () => {
    expect(validateRegions(all)).toEqual([]);
  });

  it('지형 이름으로 찾아지고, 카드가 목록에 더해지고, 모래톱이 골라진다', () => {
    expect(regionForTerrain('test-sea', all)).toBe(TEST);
    expect(regionForTerrain('test-sea')).toBeNull(); // 등록 목록(REGIONS)은 그대로다
    expect(cardsOf(all).map((c) => c.id)).toEqual([...CARD_IDS, 'test-isle']);
    const p = pickTidePlaces(meta('practice-sea').sandbars, TEST);
    expect(p.bar?.name).toBe('연습 모래톱');
    expect(p.road).toBeNull();
  });
});
