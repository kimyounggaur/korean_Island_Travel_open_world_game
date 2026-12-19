import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Outline } from './outline';
import {
  bearingDir,
  bearingTo,
  canSee,
  distToPoly,
  ellipsePoly,
  headingFromBearing,
  isNoLanding,
  nearestCard,
  nearestPierRoot,
  pierEnds,
  toGamePlaces,
  validatePlaces,
  distToPolyline,
  polylineDistance,
  segmentsDistance,
  segmentsTouch,
  type Breakwater,
  type Places,
  type Shelter,
} from './places';
import { heightAt, signedDistance } from './terrain-gen';

const read = (p: string) => readFileSync(p, 'utf8');
const ijakOutline = JSON.parse(read('assets/terrain/ijak.outline.json')) as Outline;
const ijak = JSON.parse(read('assets/terrain/ijak.places.json')) as Places;
const practice = JSON.parse(read('assets/terrain/practice-sea.places.json')) as Places;
const H = (x: number, z: number) => heightAt(ijakOutline, x, z);

const base = (): Places => ({
  format: 'iiv-places',
  version: 1,
  start: { x: 0, z: 0, heading: 90 },
  piers: [{ id: 'p', name: '부두', x: 0, z: 0, len: 100, dirDeg: 180 }],
  viewpoints: [{ id: 'v', name: '관측', x: 0, z: 0, lookX: 100, lookZ: 100 }],
  labels: [{ name: '섬', x: 10, z: 10 }],
});

describe('방위각 약속(0 = 북 = −z, 90 = 동 = +x)', () => {
  it('bearingDir', () => {
    const [nx, nz] = bearingDir(0);
    expect(nx).toBeCloseTo(0);
    expect(nz).toBeCloseTo(-1);
    const [ex, ez] = bearingDir(90);
    expect(ex).toBeCloseTo(1);
    expect(ez).toBeCloseTo(0);
    const [sx, sz] = bearingDir(180);
    expect(sx).toBeCloseTo(0);
    expect(sz).toBeCloseTo(1);
  });
  it('bearingTo는 bearingDir의 거꾸로', () => {
    for (const d of [0, 33, 90, 148, 180, 269, 355]) {
      const [x, z] = bearingDir(d);
      expect(bearingTo(0, 0, x * 100, z * 100)).toBeCloseTo(d, 5);
    }
  });
  it('배 방향(라디안)은 앞이 (sin h, cos h) — 남쪽(+z)이 0', () => {
    for (const d of [0, 45, 90, 148, 180, 270]) {
      const h = headingFromBearing(d);
      const [dx, dz] = bearingDir(d);
      expect(Math.sin(h)).toBeCloseTo(dx, 9);
      expect(Math.cos(h)).toBeCloseTo(dz, 9);
    }
    expect(headingFromBearing(180)).toBeCloseTo(0, 9);
  });
  it('pierEnds', () => {
    const e = pierEnds({ id: 'p', name: 'p', x: 10, z: 20, len: 50, dirDeg: 90 });
    expect(e.x1).toBeCloseTo(60);
    expect(e.z1).toBeCloseTo(20);
  });
});

describe('장소 파일 검사 함수', () => {
  it('올바른 파일은 통과한다', () => {
    expect(validatePlaces(base())).toEqual([]);
  });
  it('형식·버전·시작점', () => {
    expect(validatePlaces(null).length).toBeGreaterThan(0);
    expect(validatePlaces({ ...base(), format: 'x' }).join()).toContain('format');
    expect(validatePlaces({ ...base(), version: 2 }).join()).toContain('version');
    expect(validatePlaces({ ...base(), start: { x: 0, z: 0, heading: 400 } }).join()).toContain('start');
    expect(validatePlaces({ ...base(), start: { x: 'a', z: 0, heading: 0 } }).join()).toContain('start');
  });
  it('선착장: 길이 범위, 방향, 겹친 id', () => {
    const b = base();
    expect(validatePlaces({ ...b, piers: [{ ...b.piers[0], len: 5 }] }).join()).toContain('len');
    expect(validatePlaces({ ...b, piers: [{ ...b.piers[0], dirDeg: 360 }] }).join()).toContain('dirDeg');
    expect(validatePlaces({ ...b, piers: [b.piers[0], b.piers[0]] }).join()).toContain('겹칩니다');
    expect(validatePlaces({ ...b, piers: [{ ...b.piers[0], name: ' ' }] }).join()).toContain('name');
  });
  it('관측 지점: 바라볼 자리가 너무 가깝거나 기준 높이가 뒤집힘', () => {
    const b = base();
    expect(validatePlaces({ ...b, viewpoints: [{ ...b.viewpoints[0], lookX: 5, lookZ: 5 }] }).join()).toContain('가깝');
    expect(validatePlaces({ ...b, viewpoints: [{ ...b.viewpoints[0], lowLevel: 2, highLevel: 1 }] }).join()).toContain('lowLevel');
    expect(validatePlaces({ ...b, viewpoints: [{ ...b.viewpoints[0], lowLevel: -1, highLevel: 1.5 }] })).toEqual([]);
  });
  it('이름표: 높이와 종류', () => {
    const b = base();
    expect(validatePlaces({ ...b, labels: [{ name: '섬', x: 0, z: 0, lift: 999 }] }).join()).toContain('lift');
    expect(validatePlaces({ ...b, labels: [{ name: '섬', x: 0, z: 0, kind: 'bar' }] })).toEqual([]);
    expect(validatePlaces({ ...b, labels: [{ name: '섬', x: 0, z: 0, kind: 'x' as 'bar' }] }).join()).toContain('kind');
  });
  it('권역 크기를 주면 밖으로 나간 좌표를 잡는다', () => {
    const b = base();
    expect(validatePlaces({ ...b, start: { x: 6000, z: 0, heading: 0 } }, { size: 10000 }).join()).toContain('권역 밖');
    expect(validatePlaces({ ...b, start: { x: 4000, z: 0, heading: 0 } }, { size: 10000 })).toEqual([]);
  });
});

describe('게임 좌표로 바꾸기', () => {
  it('좌표와 길이만 scale배, 방향과 기준 높이는 그대로', () => {
    const p = { ...base(), viewpoints: [{ id: 'v', name: '관측', x: 40, z: -80, lookX: 400, lookZ: 800, lowLevel: -2.4, highLevel: 1.5 }] };
    const g = toGamePlaces({ ...p, piers: [{ id: 'p', name: '부두', x: 100, z: -200, len: 160, dirDeg: 192 }] }, 0.25);
    expect(g.piers[0]).toMatchObject({ x: 25, z: -50, len: 40, dirDeg: 192 });
    expect(g.viewpoints[0]).toMatchObject({ x: 10, z: -20, lookX: 100, lookZ: 200, lowLevel: -2.4, highLevel: 1.5 });
    expect(g.start.heading).toBe(90);
  });
});

/** 방파제·대합실 항목(docs/09_항구시설_상세설계서 3-2). 틀린 보기마다 표의 문장이 하나만 나와야 한다. */
describe('방파제와 대합실 항목 검사(validatePlaces)', () => {
  // 설계서 3-1의 보기와 같은 숫자(지어낸 값). base()의 선착장은 (0, 0)에서 남쪽으로 100 m
  const bwOk = (): Breakwater => ({ id: 'daeijak-bw', name: '대이작항 방파제', pts: [[100, -40], [100, -152], [156, -208]], armor: 'right', light: { color: 'green', sec: 5 }, p: true });
  const shOk = (): Shelter => ({ id: 'ijak-shelter', name: '대합실', x: 60, z: -10, dirDeg: 0, p: true });
  const withBw = (o: Partial<Breakwater> | Breakwater[]): Places => ({ ...base(), breakwaters: Array.isArray(o) ? o : [{ ...bwOk(), ...o }] });
  const withSh = (o: Partial<Shelter> | Shelter[], bws = false): Places => ({ ...base(), ...(bws ? { breakwaters: [bwOk()] } : {}), shelters: Array.isArray(o) ? o : [{ ...shOk(), ...o }] });
  const only = (p: unknown, msg: string, opts: { size?: number } = {}) => expect(validatePlaces(p, opts)).toEqual([msg]);

  it('설계서 3-1의 보기는 통과한다(둘 다 없어도, 있어도)', () => {
    expect(validatePlaces(base())).toEqual([]);
    expect(validatePlaces({ ...base(), breakwaters: [bwOk()], shelters: [shOk()] })).toEqual([]);
    expect(validatePlaces({ ...base(), breakwaters: [], shelters: [] })).toEqual([]);
  });
  it('breakwaters, shelters는 목록이어야 한다', () => {
    only({ ...base(), breakwaters: 'x' }, 'breakwaters가 목록이 아닙니다');
    only({ ...base(), shelters: {} }, 'shelters가 목록이 아닙니다');
  });
  it('방파제 id: 비어 있거나 겹치면', () => {
    only(withBw({ id: ' ' }), 'breakwater의 id가 비어 있습니다');
    only(withBw([bwOk(), { ...bwOk(), pts: [[300, -40], [300, -152]] }]), 'breakwater id가 겹칩니다: daeijak-bw');
    expect(validatePlaces(withBw([bwOk(), { ...bwOk(), id: 'other', pts: [[300, -40], [300, -152]] }]))).toEqual([]);
  });
  it('방파제 name이 비어 있으면', () => {
    only(withBw({ name: '' }), 'breakwaters[0].name이 비어 있습니다');
  });
  it('pts: 점 2~6개, 점마다 숫자 두 개', () => {
    const pts = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [100, -40 - 40 * i]);
    only(withBw({ pts: pts(1) }), 'breakwaters[0].pts는 점 2~6개여야 합니다');
    only(withBw({ pts: pts(7) }), 'breakwaters[0].pts는 점 2~6개여야 합니다');
    only(withBw({ pts: 5 as unknown as [number, number][] }), 'breakwaters[0].pts는 점 2~6개여야 합니다');
    expect(validatePlaces(withBw({ pts: pts(2) }))).toEqual([]);
    expect(validatePlaces(withBw({ pts: pts(6) }))).toEqual([]);
    only(withBw({ pts: [[100, -40], ['a', 3]] as unknown as [number, number][] }), 'breakwaters[0].pts의 점은 [x, z] 숫자 쌍이어야 합니다');
    only(withBw({ pts: [[100, -40], [100, NaN]] }), 'breakwaters[0].pts의 점은 [x, z] 숫자 쌍이어야 합니다');
    only(withBw({ pts: [[100, -40], [100, -80, 3]] as unknown as [number, number][] }), 'breakwaters[0].pts의 점은 [x, z] 숫자 쌍이어야 합니다');
  });
  it('모든 점이 권역 안', () => {
    only(withBw({}), 'breakwaters[0]가 권역 밖입니다', { size: 300 }); // (156, −208)이 ±150 밖
    expect(validatePlaces(withBw({}), { size: 1000 })).toEqual([]);
  });
  it('구간 길이 16~400 m', () => {
    only(withBw({ pts: [[100, -40], [100, -55]] }), 'breakwaters[0]: 구간 길이는 16~400 m여야 합니다');
    only(withBw({ pts: [[100, -40], [100, -441]] }), 'breakwaters[0]: 구간 길이는 16~400 m여야 합니다');
    expect(validatePlaces(withBw({ pts: [[100, -40], [100, -56]] }))).toEqual([]); // 16 m
    expect(validatePlaces(withBw({ pts: [[100, -40], [100, -440]] }))).toEqual([]); // 400 m
  });
  it('꺾임은 60도 이하', () => {
    only(withBw({ pts: [[100, -40], [100, -152], [190, -152]] }), 'breakwaters[0]: 꺾임은 60도 이하여야 합니다'); // 90도
    const turn = (deg: number): [number, number][] => [[100, -40], [100, -152], [100 + 100 * Math.sin((deg * Math.PI) / 180), -152 - 100 * Math.cos((deg * Math.PI) / 180)]];
    expect(validatePlaces(withBw({ pts: turn(60) }))).toEqual([]); // 딱 60도
    only(withBw({ pts: turn(61) }), 'breakwaters[0]: 꺾임은 60도 이하여야 합니다');
    expect(validatePlaces(withBw({ pts: [[100, -40], [100, -152], [100, -264]] }))).toEqual([]); // 곧은 선
  });
  it('이웃하지 않은 구간이 만나면 "선이 스스로 만납니다"', () => {
    // 60도씩 다섯 구간으로 돌아 가운데 구간들 너머에서 첫 구간을 가른다
    let [x, z] = [500, 500];
    const pts: [number, number][] = [[x, z]];
    [200, 60, 60, 80, 130].forEach((len, k) => {
      x += len * Math.cos((60 * k * Math.PI) / 180);
      z += len * Math.sin((60 * k * Math.PI) / 180);
      pts.push([x, z]);
    });
    only(withBw({ pts }), 'breakwaters[0]: 선이 스스로 만납니다');
    expect(validatePlaces(withBw({ pts: pts.slice(0, 5) }))).toEqual([]); // 마지막 구간을 빼면 만나지 않는다
  });
  it('armor는 네 낱말 가운데 하나', () => {
    for (const a of ['left', 'right', 'both', 'none']) expect(validatePlaces(withBw({ armor: a as Breakwater['armor'] }))).toEqual([]);
    only(withBw({ armor: 'up' as Breakwater['armor'] }), 'breakwaters[0].armor는 "left", "right", "both", "none" 중 하나여야 합니다');
    only(withBw({ armor: undefined }), 'breakwaters[0].armor는 "left", "right", "both", "none" 중 하나여야 합니다');
  });
  it('light는 {color: "green", sec: 2~30}', () => {
    const msg = 'breakwaters[0].light는 {color: "green", sec: 2~30}이어야 합니다';
    expect(validatePlaces(withBw({ light: undefined }))).toEqual([]);
    expect(validatePlaces(withBw({ light: { color: 'green', sec: 2 } }))).toEqual([]);
    expect(validatePlaces(withBw({ light: { color: 'green', sec: 30 } }))).toEqual([]);
    only(withBw({ light: { color: 'red', sec: 5 } as unknown as Breakwater['light'] }), msg);
    only(withBw({ light: { color: 'green', sec: 1.9 } }), msg);
    only(withBw({ light: { color: 'green', sec: 31 } }), msg);
    only(withBw({ light: { color: 'green' } as unknown as Breakwater['light'] }), msg);
    only(withBw({ light: 'green' as unknown as Breakwater['light'] }), msg);
  });
  it('p는 참·거짓', () => {
    expect(validatePlaces(withBw({ p: false }))).toEqual([]);
    expect(validatePlaces(withBw({ p: undefined }))).toEqual([]);
    only(withBw({ p: 'yes' as unknown as boolean }), 'breakwaters[0].p는 true 또는 false여야 합니다');
    only(withSh({ p: 1 as unknown as boolean }), 'shelters[0].p는 true 또는 false여야 합니다');
  });
  it('방파제 선이 선착장 선에서 16 m 이상 떨어져야 한다', () => {
    const near = (x: number): Partial<Breakwater> => ({ pts: [[x, 20], [x, 132]] }); // 선착장은 x = 0, z 0~100
    only(withBw(near(15.9)), 'breakwaters[0]: 선착장 p와 너무 가깝습니다(16 m 이상)');
    expect(validatePlaces(withBw(near(16.01)))).toEqual([]); // 선착장 방향이 sin·cos로 계산돼 딱 16.00은 소수점 오차가 끼므로 조금 더 띄운다
    // 선착장 끝 너머도 선분 거리로 잰다: 끝(0, 100)에서 (10, 110)은 14.1 m
    only(withBw({ pts: [[10, 110], [10, 222]] }), 'breakwaters[0]: 선착장 p와 너무 가깝습니다(16 m 이상)');
  });
  it('방파제끼리 16 m 이상 떨어져야 한다(나중 것에 알린다)', () => {
    const a: Breakwater = { ...bwOk(), id: 'a', pts: [[100, -40], [100, -152]] };
    const b = (x: number): Breakwater => ({ ...a, id: 'b', pts: [[x, -40], [x, -152]] });
    only(withBw([a, b(110)]), 'breakwaters[1]: 방파제 a와 너무 가깝습니다(16 m 이상)');
    only(withBw([a, b(115.5)]), 'breakwaters[1]: 방파제 a와 너무 가깝습니다(16 m 이상)'); // 15.5 m
    expect(validatePlaces(withBw([a, b(116.01)]))).toEqual([]);
  });
  it('대합실: id, name, x·z, 권역, dirDeg', () => {
    only(withSh({ id: '' }), 'shelter의 id가 비어 있습니다');
    only(withSh([shOk(), { ...shOk(), x: 300 }]), 'shelter id가 겹칩니다: ijak-shelter');
    only(withSh({ name: ' ' }), 'shelters[0].name이 비어 있습니다');
    only(withSh({ x: 'a' as unknown as number }), 'shelters[0]의 x, z가 숫자가 아닙니다');
    only(withSh({ z: NaN }), 'shelters[0]의 x, z가 숫자가 아닙니다');
    only(withSh({ x: 400 }), 'shelters[0]가 권역 밖입니다', { size: 600 });
    for (const d of [-1, 360, NaN]) only(withSh({ dirDeg: d }), 'shelters[0].dirDeg는 0 이상 360 미만이어야 합니다');
    for (const d of [0, 359.9]) expect(validatePlaces(withSh({ dirDeg: d }))).toEqual([]);
  });
  it('대합실 가운데는 선착장 선에서 20 m, 방파제 선에서 24 m 이상', () => {
    only(withSh({ x: 19.9, z: 50 }), 'shelters[0]: 선착장 p와 너무 가깝습니다(20 m 이상)');
    expect(validatePlaces(withSh({ x: 20.01, z: 50 }))).toEqual([]);
    only(withSh({ x: 123.9, z: -100 }, true), 'shelters[0]: 방파제 daeijak-bw와 너무 가깝습니다(24 m 이상)');
    expect(validatePlaces(withSh({ x: 124.01, z: -100 }, true))).toEqual([]);
  });
  it('대합실끼리는 가운데가 40 m 이상(나중 것에 알린다)', () => {
    const a: Shelter = { ...shOk(), id: 'a' };
    only(withSh([a, { ...a, id: 'b', x: a.x + 39.9 }]), 'shelters[1]: 대합실 a와 겹칩니다(40 m 이상)');
    expect(validatePlaces(withSh([a, { ...a, id: 'b', x: a.x + 40 }]))).toEqual([]);
  });
  it('선착장 숫자가 틀려 선이 없으면 거리 검사는 건너뛰고 다른 문제만 알린다', () => {
    const p = { ...withBw({}), piers: [{ id: 'p', name: '부두', x: 'a', z: 0, len: 100, dirDeg: 180 }] } as unknown as Places;
    expect(validatePlaces(p)).toEqual(['piers[0]의 x, z가 숫자가 아닙니다']);
  });
  it('이름 검사: 장소 파일의 이름에 회사·기관·가게 이름이 없다(AGENT_RULES 15, 17)', () => {
    // 낱말 목록은 docs/문구점검표.md의 17번 점검과 같은 뜻이다. 새 항목(방파제 name, 대합실 name)도 같은 눈으로 본다.
    const banned = /주식회사|㈜|\(주\)|유한회사|공사|공단|관리소|해양경찰|해경|경찰|소방|부대|사령부|레이더|편의점|슈퍼|마트|식당|횟집|민박|펜션|모텔|카페|상회|약국|보건소|우체국|학교|교회|성당|해양수산부|수협/;
    const names = (p: Places) => [...p.piers, ...p.viewpoints, ...p.labels, ...(p.noLanding ?? []), ...(p.breakwaters ?? []), ...(p.shelters ?? [])].map((q) => q.name);
    for (const pl of [ijak, practice, { ...base(), breakwaters: [bwOk()], shelters: [shOk()] }]) for (const n of names(pl)) expect(n, n).not.toMatch(banned);
    expect(names({ ...base(), breakwaters: [bwOk()], shelters: [shOk()] })).toContain('대합실');
  });
});

describe('방파제·대합실의 기하 도우미', () => {
  it('선분 만남과 거리', () => {
    expect(segmentsTouch([0, 0], [10, 10], [0, 10], [10, 0])).toBe(true); // 가위 모양
    expect(segmentsTouch([0, 0], [10, 0], [10, 0], [20, 5])).toBe(true); // 끝이 닿음
    expect(segmentsTouch([0, 0], [10, 0], [5, 0], [15, 0])).toBe(true); // 겹침
    expect(segmentsTouch([0, 0], [10, 0], [11, 0], [20, 0])).toBe(false); // 같은 선 위지만 떨어짐
    expect(segmentsTouch([0, 0], [10, 0], [0, 1], [10, 1])).toBe(false);
    expect(segmentsDistance([0, 0], [10, 0], [0, 3], [10, 3])).toBeCloseTo(3, 9);
    expect(segmentsDistance([0, 0], [10, 0], [13, 4], [20, 4])).toBeCloseTo(5, 9); // 끝끼리
    expect(segmentsDistance([0, 0], [10, 10], [0, 10], [10, 0])).toBe(0);
  });
  it('꺾은선 사이, 점에서 꺾은선까지의 거리', () => {
    const a: [number, number][] = [[0, 0], [10, 0], [10, 10]];
    expect(polylineDistance(a, [[20, 5], [30, 5]])).toBeCloseTo(10, 9);
    expect(distToPolyline(a, 5, 4)).toBeCloseTo(4, 9);
    expect(distToPolyline(a, 14, 12)).toBeCloseTo(Math.hypot(4, 2), 9);
  });
});

describe('게임 좌표로 바꾸기: 방파제와 대합실', () => {
  const p: Places = { ...base(), breakwaters: [{ id: 'b', name: '방파제', pts: [[100, -40], [100, -152], [156, -208]], armor: 'right', light: { color: 'green', sec: 5 }, p: true }], shelters: [{ id: 's', name: '대합실', x: 60, z: -10, dirDeg: 45, p: true }] };
  it('점과 대합실의 자리만 scale배, 방향·테트라포드 쪽·불빛·p는 그대로', () => {
    const g = toGamePlaces(p, 0.25);
    expect(g.breakwaters![0].pts).toEqual([[25, -10], [25, -38], [39, -52]]);
    expect(g.breakwaters![0]).toMatchObject({ id: 'b', name: '방파제', armor: 'right', light: { color: 'green', sec: 5 }, p: true });
    expect(g.shelters![0]).toMatchObject({ id: 's', name: '대합실', x: 15, z: -2.5, dirDeg: 45, p: true });
  });
  it('원본은 바뀌지 않는다', () => {
    toGamePlaces(p, 0.25);
    expect(p.breakwaters![0].pts[0]).toEqual([100, -40]);
    expect(p.shelters![0].x).toBe(60);
  });
  it('항목이 없으면 결과에도 없다(키 자체가 없다)', () => {
    const g = toGamePlaces(base(), 0.25);
    expect('breakwaters' in g).toBe(false);
    expect('shelters' in g).toBe(false);
    // 연습 바다는 항구가 없다. 대이작도 권역은 F-4-1부터 방파제가, F-4-3부터 대합실이 있다.
    expect('breakwaters' in toGamePlaces(practice, 0.25)).toBe(false);
    expect('shelters' in toGamePlaces(practice, 0.25)).toBe(false);
    expect(toGamePlaces(ijak, 0.25).shelters).toHaveLength(3);
  });
  it('하나만 있어도 그것만 바뀐다', () => {
    const g = toGamePlaces({ ...base(), shelters: p.shelters }, 0.25);
    expect('breakwaters' in g).toBe(false);
    expect(g.shelters![0].z).toBe(-2.5);
  });
});

describe('지금 있는 장소 파일은 새 항목이 없어도 그대로 통과한다', () => {
  it('ijak, practice-sea: 검사 통과. 연습 바다에는 새 목록이 없고, 대이작도에는 방파제와 대합실 목록이 있다(F-4-1, F-4-3)', () => {
    for (const f of [ijak, practice]) expect(validatePlaces(f)).toEqual([]);
    expect('breakwaters' in practice || 'shelters' in practice).toBe(false);
    expect('breakwaters' in ijak).toBe(true);
    expect('shelters' in ijak).toBe(true);
    expect(validatePlaces(ijak, { size: ijakOutline.size })).toEqual([]);
  });
});

describe('시선 검사(canSee)', () => {
  const ridge = (x: number) => (Math.abs(x - 500) < 40 ? 30 : -5);
  it('능선이 가로막으면 보이지 않고, 눈이 능선보다 높으면 보인다', () => {
    expect(canSee((x) => ridge(x), 0, 0, 2, 1000, 0)).toBe(false);
    expect(canSee((x) => ridge(x), 0, 0, 80, 1000, 0)).toBe(true);
  });
  it('트인 바다는 보인다', () => {
    expect(canSee(() => -9, 0, 0, 4, 800, 800)).toBe(true);
  });
});

describe('파일 두 개(윤곽 옆 원본 → public 복사본)', () => {
  it('ijak, practice-sea 장소 파일이 형식 검사를 통과한다', () => {
    expect(validatePlaces(ijak, { size: ijakOutline.size })).toEqual([]);
    expect(validatePlaces(practice, { size: 8000 })).toEqual([]);
  });
  it('public 복사본이 원본과 같다(다르면 npm run terrain:build를 다시 돌린다)', () => {
    expect(read('public/terrain/ijak.places.json')).toBe(read('assets/terrain/ijak.places.json'));
    expect(read('public/terrain/practice-sea.places.json')).toBe(read('assets/terrain/practice-sea.places.json'));
  });
  it('위도·경도·날짜가 들어 있지 않다(AGENT_RULES 10)', () => {
    for (const f of ['ijak', 'practice-sea']) {
      const t = read(`public/terrain/${f}.places.json`);
      // '상공경도·하공경도'는 섬 이름이라, 앞에 한글이 붙은 '경도'는 건너뛴다
      expect(t).not.toMatch(/(?<![가-힣])(위도|경도)|latitude|longitude|\blat\b|\blng\b|\blon\b/i);
      expect(t).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });
  it('연습 바다는 출발·부표와 선착장 바다 끝을 유지하고 뭍 쪽만 연장: 출발 (400, −859) 남쪽, 선착장 −1190…−900, 부표 (150, −860)', () => {
    expect(practice.start).toEqual({ x: 400, z: -859, heading: 180 });
    const e = pierEnds(practice.piers[0]);
    expect([e.z0, e.z1]).toEqual([-1190, -900]);
    expect(practice.viewpoints[0]).toMatchObject({ x: 150, z: -860 });
  });
});

describe('대이작도 권역의 장소(윤곽의 높이 지형으로 확인)', () => {
  const HW = 4.03; // 사리 만조
  const LW = -4.03; // 사리 간조
  const DRAFT = 0.7;

  it('이름이 있는 선착장 셋(큰풀안에는 부두가 없다), 관측 지점 셋, 이름표 열(섬 아홉 + 풀등)', () => {
    expect(ijak.piers.map((p) => p.name)).toEqual(['대이작 선착장', '소이작 선착장', '승봉도 선착장']);
    expect(ijak.viewpoints).toHaveLength(3);
    expect(ijak.labels.map((l) => l.name).sort()).toEqual(
      ['대이작도', '소이작도', '승봉도', '목섬', '사승봉도', '상공경도', '금도', '하공경도', '벌안(벌도)', '풀등'].sort(),
    );
  });

  it('선착장 뿌리는 뭍(높이 2 m 이상)에, 끝은 사리 만조에 물에 잠기는 곳에 있다', () => {
    for (const p of ijak.piers) {
      const e = pierEnds(p);
      expect(H(p.x, p.z), `${p.name} 뿌리`).toBeGreaterThanOrEqual(2);
      expect(H(e.x1, e.z1), `${p.name} 끝`).toBeLessThan(HW - 1);
    }
  });

  it('선착장 뿌리는 해안선에서 20 m 안쪽 이내(바다 쪽으로 뻗는다)', () => {
    const owner: Record<string, string> = { 'ijak-pier': 'daeijakdo', 'soijak-pier': 'soijakdo', 'seungbong-pier': 'seungbongdo' };
    for (const p of ijak.piers) {
      const isl = ijakOutline.islands.find((i) => i.id === owner[p.id])!;
      const d = signedDistance(isl.outline, p.x, p.z); // 안쪽이 +
      expect(d, p.name).toBeGreaterThan(0);
      expect(d, p.name).toBeLessThan(20);
      const e = pierEnds(p);
      expect(signedDistance(isl.outline, e.x1, e.z1), `${p.name} 끝`).toBeLessThan(0);
    }
  });

  it('배 출발점: 가장 낮은 썰물에도 배가 뜨는 깊은 곳이고, 풀등 쪽을 본다', () => {
    const s = ijak.start;
    expect(LW - H(s.x, s.z)).toBeGreaterThanOrEqual(DRAFT + 0.4);
    const pul = ijakOutline.sandbars.find((b) => b.name === '풀등')!;
    const want = bearingTo(s.x, s.z, pul.cx, pul.cz);
    const diff = Math.abs(((s.heading - want + 540) % 360) - 180);
    expect(diff).toBeLessThan(15);
    // 큰풀안 부두를 지운 뒤(F-1)에도 출발점은 그대로: 큰풀안 앞바다의 같은 자리(실제 m). 일부러 옮길 때는 이 숫자를 새 자리로 고친다.
    expect(s).toEqual({ x: -1102, z: -135, heading: 201 });
  });

  it('큰풀안 앞 관측 부표: 깊은 곳에서 풀등이 보인다', () => {
    const v = ijak.viewpoints.find((q) => q.id === 'buoy-keunpulan')!;
    // 부표도 큰풀안 부두를 지운 뒤(F-1)에 그대로 있어야 한다.
    expect(v).toMatchObject({ x: -1342, z: -65 });
    expect(LW - H(v.x, v.z)).toBeGreaterThanOrEqual(DRAFT + 0.4);
    const pul = ijakOutline.sandbars.find((b) => b.name === '풀등')!;
    expect(Math.hypot(v.lookX - pul.cx, v.lookZ - pul.cz)).toBeLessThan(10);
    expect(canSee(H, v.x, v.z, 4, v.lookX, v.lookZ)).toBe(true);
  });

  it('관측 지점마다 사진기가 바라볼 자리가 가려지지 않는다(눈높이 1.8 m, 부표는 4 m)', () => {
    for (const v of ijak.viewpoints) {
      const eye = v.id.startsWith('buoy') ? 4 : 1.8;
      expect(canSee(H, v.x, v.z, eye, v.lookX, v.lookZ), v.name).toBe(true);
    }
  });

  it('섬 위 관측 지점은 섬 안쪽에 서고, 5 m 안팎 이상의 땅이다', () => {
    const own: Record<string, string> = { 'soijak-lookout': 'soijakdo', 'seungbong-beach': 'seungbongdo' };
    for (const [id, islId] of Object.entries(own)) {
      const v = ijak.viewpoints.find((q) => q.id === id)!;
      const isl = ijakOutline.islands.find((i) => i.id === islId)!;
      expect(signedDistance(isl.outline, v.x, v.z), v.name).toBeGreaterThan(10);
      expect(H(v.x, v.z), v.name).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('승봉도 부두치 해변 지점은 목섬 바닷길이 드러날 때(−0.9 m)와 잠길 때(+1.5 m)를 가른다', () => {
    const v = ijak.viewpoints.find((q) => q.id === 'seungbong-beach')!;
    const road = ijakOutline.sandbars.find((b) => b.name === '목섬 바닷길')!;
    expect(v.lowLevel!).toBeLessThan(road.crest);
    expect(v.highLevel!).toBeGreaterThan(road.crest + 1);
  });

  it('이름표는 제 섬 안쪽(풀등은 모래톱 위)에 있다', () => {
    for (const l of ijak.labels) {
      if (l.kind === 'bar') {
        const pul = ijakOutline.sandbars.find((b) => b.name === l.name)!;
        expect(Math.hypot(l.x - pul.cx, l.z - pul.cz), l.name).toBeLessThan(10);
        continue;
      }
      const isl = ijakOutline.islands.find((i) => i.name === l.name);
      expect(isl, `${l.name} 섬이 윤곽에 있다`).toBeTruthy();
      expect(signedDistance(isl!.outline, l.x, l.z), l.name).toBeGreaterThan(15);
    }
    expect(ijak.labels.find((l) => l.name === '풀등')!.kind).toBe('bar');
    // 섬 이름표는 섬마다 하나씩이고, 윤곽의 모든 섬이 이름표를 가진다
    expect(ijak.labels.filter((l) => l.kind !== 'bar').map((l) => l.name).sort()).toEqual(ijakOutline.islands.map((i) => i.name).sort());
  });
});

describe('내리지 않는 구역(noLanding)', () => {
  const sq = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const zone = (over: Record<string, unknown> = {}) => ({ id: 'z', name: '구역', margin: 200, poly: sq(0, 0, 100, 100), ...over });

  it('검사: noLanding은 없어도 되고, 있으면 id·name·margin·poly를 본다', () => {
    const b = base();
    expect(validatePlaces({ ...b, noLanding: [zone()] })).toEqual([]);
    expect(validatePlaces({ ...b, noLanding: [] })).toEqual([]);
    expect(validatePlaces({ ...b, noLanding: 'x' as unknown as [] }).join()).toContain('noLanding');
    expect(validatePlaces({ ...b, noLanding: [zone({ id: ' ' })] }).join()).toContain('id');
    expect(validatePlaces({ ...b, noLanding: [zone(), zone()] }).join()).toContain('겹칩니다');
    expect(validatePlaces({ ...b, noLanding: [zone({ name: '' })] }).join()).toContain('name');
    expect(validatePlaces({ ...b, noLanding: [zone({ margin: 5 })] }).join()).toContain('margin');
    expect(validatePlaces({ ...b, noLanding: [zone({ margin: 5000 })] }).join()).toContain('margin');
    expect(validatePlaces({ ...b, noLanding: [zone({ poly: [[0, 0], [1, 1]] })] }).join()).toContain('poly');
    expect(validatePlaces({ ...b, noLanding: [zone({ poly: [[0, 0], [1, 1], [1, 'x']] })] }).join()).toContain('poly');
    expect(validatePlaces({ ...b, noLanding: [zone({ poly: sq(0, 0, 9000, 10) })] }, { size: 10000 }).join()).toContain('권역 밖');
  });

  it('isNoLanding: 안쪽과 둘레 margin 이내는 true, 그보다 멀면 false, 구역이 없으면 false', () => {
    const zs = [zone({ margin: 50 })] as never;
    expect(isNoLanding(zs, 50, 50)).toBe(true); // 안쪽
    expect(isNoLanding(zs, 140, 50)).toBe(true); // 둘레에서 40 m
    expect(isNoLanding(zs, 150, 50)).toBe(true); // 정확히 50 m(경계는 안쪽으로 본다)
    expect(isNoLanding(zs, 151, 50)).toBe(false);
    expect(isNoLanding(zs, -60, -60)).toBe(false);
    expect(isNoLanding(undefined, 50, 50)).toBe(false);
    expect(isNoLanding([], 50, 50)).toBe(false);
    // 구역이 둘이면 어느 쪽이든
    const two = [zone({ margin: 20 }), zone({ id: 'w', poly: sq(500, 0, 600, 100), margin: 20 })] as never;
    expect(isNoLanding(two, 520, 50)).toBe(true);
    expect(isNoLanding(two, 300, 50)).toBe(false);
  });

  it('isNoLanding은 distToPoly(둘레 거리) <= margin 의 풀이와 어디서나 같은 답이다(빠른 길이 답을 바꾸지 않는다)', () => {
    // 오목한 다각형(ㄱ자)과 대이작 권역의 실제 구역 다섯 개를 함께 놓고, 흩어 뿌린 점들로 견준다
    const ell: [number, number][] = [[0, 0], [300, 0], [300, 100], [100, 100], [100, 300], [0, 300]];
    const mixed = [zone({ id: 'l', poly: ell, margin: 60 }), ...(ijak.noLanding ?? [])] as never;
    const slow = (zs: readonly { poly: [number, number][]; margin: number }[], x: number, z: number): boolean => zs.some((q) => distToPoly(q.poly, x, z) <= q.margin);
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    let yes = 0;
    let no = 0;
    for (let i = 0; i < 6000; i++) {
      // 앞 절반은 ㄱ자 둘레, 뒤 절반은 대이작 권역 전체(±6 km)에서 뽑는다
      const [x, z] = i < 3000 ? [-150 + rnd() * 600, -150 + rnd() * 600] : [(rnd() - 0.5) * 12000, (rnd() - 0.5) * 12000];
      const fast = isNoLanding(mixed, x, z);
      expect(fast, `${x.toFixed(1)},${z.toFixed(1)}`).toBe(slow(mixed as never, x, z));
      if (fast) yes++;
      else no++;
    }
    expect(yes).toBeGreaterThan(300); // 두 쪽 답이 모두 충분히 나왔다(한쪽만 시험하지 않았다)
    expect(no).toBeGreaterThan(300);
    // 구역 둘레 margin 바로 안팎(0.01 m)의 점도 같다
    for (const q of ijak.noLanding ?? []) {
      for (let k = 0; k < q.poly.length; k += 3) {
        const [ax, az] = q.poly[k];
        const [bx, bz] = q.poly[(k + 1) % q.poly.length];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const nx = -(bz - az) / len;
        const nz = (bx - ax) / len;
        for (const d of [q.margin - 0.01, q.margin + 0.01]) for (const sgn of [-1, 1]) {
          const x = (ax + bx) / 2 + sgn * nx * d;
          const z = (az + bz) / 2 + sgn * nz * d;
          expect(isNoLanding(ijak.noLanding, x, z), `${q.name} ${k} ${d}`).toBe(slow(ijak.noLanding as never, x, z));
        }
      }
    }
  });

  it('게임 좌표로 바꾸면 점과 margin이 scale배(둘레 거리 판정이 그대로 이어진다)', () => {
    const g = toGamePlaces({ ...base(), noLanding: [zone({ margin: 200, poly: sq(0, 0, 400, 800) })] }, 0.25);
    expect(g.noLanding?.[0].margin).toBe(50);
    expect(g.noLanding?.[0].poly).toEqual([[0, 0], [100, 0], [100, 200], [0, 200]]);
    expect(g.noLanding?.[0].id).toBe('z');
    expect(toGamePlaces(base(), 0.25).noLanding).toBeUndefined();
    // 실제 m에서 둘레 199 m / 201 m인 점은 게임 m(×0.25)에서도 같은 쪽이다
    const real = [zone({ margin: 200, poly: sq(0, 0, 400, 800) })] as never;
    for (const [x, z] of [[599, 400], [601, 400], [200, 999], [200, 1001]] as const) {
      expect(isNoLanding(g.noLanding, x * 0.25, z * 0.25), `${x},${z}`).toBe(isNoLanding(real, x, z));
    }
  });

  const VIEW_ONLY = ['사승봉도', '상공경도', '금도', '하공경도', '벌안(벌도)'];

  it('대이작도 권역: 바다에서 보는 다섯 섬만 내리지 않는 구역이다', () => {
    const zs = ijak.noLanding ?? [];
    expect(zs.map((q) => q.name).sort()).toEqual([...VIEW_ONLY].sort());
    for (const q of zs) {
      expect(q.margin, q.name).toBe(200);
      const isl = ijakOutline.islands.find((i) => i.name === q.name)!;
      expect(isl, q.name).toBeTruthy();
      // 구역 다각형은 섬 윤곽(소수 첫째 자리까지 어림)과 같다
      expect(q.poly.length, q.name).toBe(isl.outline.length);
      q.poly.forEach(([x, z], k) => {
        expect(Math.abs(x - isl.outline[k][0]), q.name).toBeLessThan(0.6);
        expect(Math.abs(z - isl.outline[k][1]), q.name).toBeLessThan(0.6);
      });
    }
    // 이 다섯 섬에는 섬 카드가 없다(카드는 내릴 수 있는 곳의 것)
    const cardIds = new Set((ijak.cards ?? []).map((c) => c.id));
    expect([...cardIds].sort()).toEqual(['daeijak', 'mokseom-road', 'pul-deung', 'seungbong', 'soijak']);
  });

  it('다섯 섬의 이름표 자리는 구역 안, 내릴 수 있는 곳(출발점·선착장·관측 지점·큰 세 섬·목섬·풀등·바닷길)은 구역 밖', () => {
    const zs = ijak.noLanding;
    for (const n of VIEW_ONLY) {
      const l = ijak.labels.find((q) => q.name === n)!;
      expect(isNoLanding(zs, l.x, l.z), n).toBe(true);
    }
    expect(isNoLanding(zs, ijak.start.x, ijak.start.z), '출발점').toBe(false);
    for (const p of ijak.piers) {
      const e = pierEnds(p);
      expect(isNoLanding(zs, e.x0, e.z0), `${p.name} 뿌리`).toBe(false);
      expect(isNoLanding(zs, e.x1, e.z1), `${p.name} 끝`).toBe(false);
    }
    for (const v of ijak.viewpoints) expect(isNoLanding(zs, v.x, v.z), v.name).toBe(false);
    for (const n of ['대이작도', '소이작도', '승봉도', '목섬', '풀등']) {
      const l = ijak.labels.find((q) => q.name === n)!;
      expect(isNoLanding(zs, l.x, l.z), n).toBe(false);
    }
    // 풀등 마루 타원 둘레 전체와 목섬 바닷길 타원 둘레 전체도 구역 밖이다: 풀등에서는 내릴 수 있어야 한다
    for (const id of ['pul-deung', 'mokseom-road']) {
      const b = ijakOutline.sandbars.find((q) => q.id === id)!;
      for (const [x, z] of ellipsePoly(b.cx, b.cz, b.rx, b.rz, b.rotDeg, 72)) expect(isNoLanding(zs, x, z), `${b.name} ${x.toFixed(0)},${z.toFixed(0)}`).toBe(false);
    }
  });

  it('풀등 가장자리는 어느 구역에서도 margin보다 100 m 넘게 떨어져 있다', () => {
    const b = ijakOutline.sandbars.find((q) => q.id === 'pul-deung')!;
    const ring = ellipsePoly(b.cx, b.cz, b.rx, b.rz, b.rotDeg, 144);
    for (const q of ijak.noLanding ?? []) {
      const d = Math.min(...ring.map(([x, z]) => distToPoly(q.poly, x, z)));
      expect(d, q.name).toBeGreaterThan(q.margin + 100);
    }
  });

  it('게임 좌표로 바꿔도 같은 결과', () => {
    const g = toGamePlaces(ijak, 0.25);
    expect(g.noLanding).toHaveLength(5);
    const pts: [number, number][] = [[ijak.start.x, ijak.start.z], [-1700, 1400], [550, 2312], [3185, 3526], [4685, 1634], [4000, 1000], [-4929, -2638], [-4500, -2400], [550, 2000], [550, 1800]];
    for (const [x, z] of pts) expect(isNoLanding(g.noLanding, x * 0.25, z * 0.25), `${x},${z}`).toBe(isNoLanding(ijak.noLanding, x, z));
  });
});

describe('섬 카드 구역', () => {
  const sq = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

  it('검사: cards는 없어도 되고, 있으면 id·range·poly를 본다', () => {
    const b = base();
    expect(validatePlaces({ ...b, cards: [{ id: 'a', range: 100, poly: sq(0, 0, 10, 10) }] })).toEqual([]);
    expect(validatePlaces({ ...b, cards: 'x' as unknown as [] }).join()).toContain('cards');
    expect(validatePlaces({ ...b, cards: [{ id: ' ', range: 100, poly: sq(0, 0, 10, 10) }] }).join()).toContain('id');
    expect(validatePlaces({ ...b, cards: [{ id: 'a', range: 5, poly: sq(0, 0, 10, 10) }] }).join()).toContain('range');
    expect(validatePlaces({ ...b, cards: [{ id: 'a', range: 100, poly: [[0, 0], [1, 1]] }] }).join()).toContain('poly');
    expect(validatePlaces({ ...b, cards: [{ id: 'a', range: 100, poly: [[0, 0], [1, 1], [1, 'x' as unknown as number]] }] }).join()).toContain('poly');
    expect(validatePlaces({ ...b, cards: [{ id: 'a', range: 100, poly: sq(0, 0, 9000, 10) }] }, { size: 10000 }).join()).toContain('권역 밖');
  });

  it('다각형까지의 거리: 안쪽 0, 변 옆은 수직 거리, 모서리 옆은 모서리까지', () => {
    const q = sq(0, 0, 100, 100);
    expect(distToPoly(q, 50, 50)).toBe(0);
    expect(distToPoly(q, 100, 50)).toBe(0); // 경계는 안쪽으로 본다(거리 0)
    expect(distToPoly(q, 130, 50)).toBeCloseTo(30);
    expect(distToPoly(q, 130, 140)).toBeCloseTo(50);
    expect(distToPoly(q, -10, 50)).toBeCloseTo(10);
    // 오목한 다각형(ㄷ자)의 안쪽 빈 곳은 밖이다
    const c: [number, number][] = [[0, 0], [100, 0], [100, 20], [20, 20], [20, 80], [100, 80], [100, 100], [0, 100]];
    expect(distToPoly(c, 10, 50)).toBe(0);
    expect(distToPoly(c, 60, 50)).toBeCloseTo(30);
  });

  it('가장 가까운 카드: range 안이어야 하고, 가까운 쪽이 이긴다', () => {
    const cards = [
      { id: 'a', range: 50, poly: sq(0, 0, 100, 100) },
      { id: 'b', range: 50, poly: sq(200, 0, 300, 100) },
    ];
    expect(nearestCard(cards, 50, 50)).toEqual({ id: 'a', dist: 0 });
    expect(nearestCard(cards, 130, 50)).toEqual({ id: 'a', dist: 30 });
    expect(nearestCard(cards, 170, 50)).toEqual({ id: 'b', dist: 30 });
    expect(nearestCard(cards, 150, 50)).toEqual({ id: 'a', dist: 50 }); // 같으면 앞선 것
    expect(nearestCard(cards, 150, 300)).toBeNull();
    expect(nearestCard(undefined, 0, 0)).toBeNull();
    expect(nearestCard([], 0, 0)).toBeNull();
  });

  it('같은 id의 구역이 여러 개여도 된다', () => {
    const cards = [
      { id: 'x', range: 30, poly: sq(0, 0, 10, 10) },
      { id: 'x', range: 30, poly: sq(100, 0, 110, 10) },
    ];
    expect(nearestCard(cards, 120, 5)?.id).toBe('x');
    expect(nearestCard(cards, 55, 5)).toBeNull();
  });

  it('게임 좌표로 바꾸면 점과 range가 scale배', () => {
    const g = toGamePlaces({ ...base(), cards: [{ id: 'a', range: 320, poly: sq(0, 0, 400, 800) }] }, 0.25);
    expect(g.cards?.[0].range).toBe(80);
    expect(g.cards?.[0].poly).toEqual([[0, 0], [100, 0], [100, 200], [0, 200]]);
    expect(toGamePlaces(base(), 0.25).cards).toBeUndefined();
  });

  it('타원 → 다각형: 모래톱 높이 식과 같은 회전 규칙(rotDeg 90이면 가로 반지름이 남북으로 선다)', () => {
    const p = ellipsePoly(10, 20, 100, 50, 0, 8);
    expect(p).toHaveLength(8);
    expect(p[0]).toEqual([110, 20]);
    expect(p[2]).toEqual([10, 70]);
    const q = ellipsePoly(0, 0, 100, 50, 90, 8);
    expect(q[0]).toEqual([0, 100]);
    expect(q[2]).toEqual([-50, 0]);
  });
});

describe('대이작도 권역의 섬 카드 구역', () => {
  const scale = 0.25;
  const near = (x: number, z: number) => nearestCard(ijak.cards, x, z)?.id ?? null;

  it('다섯 카드가 모두 구역을 가진다(카드 id는 src/data/island-facts.ts와 같다)', () => {
    const ids = new Set((ijak.cards ?? []).map((c) => c.id));
    expect([...ids].sort()).toEqual(['daeijak', 'mokseom-road', 'pul-deung', 'seungbong', 'soijak']);
  });

  it('섬 이름표 자리는 자기 섬 카드, 풀등 이름표는 풀등 카드', () => {
    const lab = (n: string) => ijak.labels.find((l) => l.name === n)!;
    expect(near(lab('대이작도').x, lab('대이작도').z)).toBe('daeijak');
    expect(near(lab('소이작도').x, lab('소이작도').z)).toBe('soijak');
    expect(near(lab('승봉도').x, lab('승봉도').z)).toBe('seungbong');
    expect(near(lab('목섬').x, lab('목섬').z)).toBe('mokseom-road');
    expect(near(lab('풀등').x, lab('풀등').z)).toBe('pul-deung');
  });

  it('출발점에서 처음부터 카드가 열린다: 대이작도 카드 범위 안이고, 풀등이 조금 더 가깝다', () => {
    const z = ijak.cards!.find((c) => c.id === 'daeijak')!;
    expect(distToPoly(z.poly, ijak.start.x, ijak.start.z)).toBeLessThanOrEqual(z.range);
    expect(['daeijak', 'pul-deung']).toContain(near(ijak.start.x, ijak.start.z));
  });

  it('선착장 뿌리는 자기 섬의 카드다', () => {
    const pier = (id: string) => ijak.piers.find((p) => p.id === id)!;
    expect(near(pier('ijak-pier').x, pier('ijak-pier').z)).toBe('daeijak');
    expect(near(pier('soijak-pier').x, pier('soijak-pier').z)).toBe('soijak');
    expect(near(pier('seungbong-pier').x, pier('seungbong-pier').z)).toBe('seungbong');
  });

  it('관측 지점마다 가까운 카드가 하나 있다', () => {
    for (const v of ijak.viewpoints) expect(near(v.x, v.z), v.name).not.toBeNull();
  });

  it('섬에서 멀리 떨어진 바다(권역 가장자리)는 카드가 없다', () => {
    expect(near(-4500, 4500)).toBeNull();
    expect(near(4500, 4500)).toBeNull();
  });

  it('게임 좌표로 바꿔도 같은 결과(거리와 range가 함께 줄어든다)', () => {
    const g = toGamePlaces(ijak, scale);
    for (const [x, z] of [[ijak.start.x, ijak.start.z], [-290, 1090], [3275, -548], [-4500, 4500]] as const) {
      expect(nearestCard(g.cards, x * scale, z * scale)?.id ?? null).toBe(near(x, z));
    }
  });
});

describe('가장 가까운 선착장 뿌리에서의 방위와 거리', () => {
  const piers = [
    { id: 'a', name: '가 선착장', x: 0, z: 0, len: 100, dirDeg: 90 },
    { id: 'b', name: '나 선착장', x: 1000, z: 500, len: 100, dirDeg: 0 },
  ];
  it('가장 가까운 뿌리를 고르고 방위는 북 0·동 90·남 180·서 270이다', () => {
    expect(nearestPierRoot(piers, 0, -50)).toMatchObject({ name: '가 선착장', deg: 0, dist: 50 });
    const east = nearestPierRoot(piers, 80, 0)!;
    expect(east.deg).toBeCloseTo(90);
    expect(east.dist).toBeCloseTo(80);
    expect(nearestPierRoot(piers, 0, 30)!.deg).toBeCloseTo(180);
    expect(nearestPierRoot(piers, -40, 0)!.deg).toBeCloseTo(270);
    // 나 선착장 쪽 점은 나 선착장 뿌리 기준(남서쪽 45도 방향)
    const near = nearestPierRoot(piers, 950, 550)!;
    expect(near.name).toBe('나 선착장');
    expect(near.deg).toBeCloseTo(225);
    expect(near.dist).toBeCloseTo(Math.hypot(50, 50));
  });
  it('선착장이 없으면 null, 뿌리 위의 점은 거리 0', () => {
    expect(nearestPierRoot([], 1, 2)).toBeNull();
    expect(nearestPierRoot(piers, 0, 0)).toMatchObject({ dist: 0, deg: 0 });
  });
});

