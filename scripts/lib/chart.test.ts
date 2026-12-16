import { describe, expect, it } from 'vitest';
import { fitOrigin, polygonCentroid, project, radiusAt, readPoints, toChartPoint, unproject, type LatLon } from './chart';

// 시험에는 실제와 상관없는 가상의 원점만 쓴다(AGENT_RULES 10: 실제 좌표는 저장소에 두지 않는다).
const O1: LatLon = { lat: 10, lon: 20 };
const O2: LatLon = { lat: 60, lon: -100 };

describe('지구 반지름과 투영', () => {
  it('적도에서는 평균 곡률 반지름이 6,356 km쯤이고 극에서는 6,399 km쯤이다', () => {
    expect(radiusAt(0)).toBeGreaterThan(6_356_000);
    expect(radiusAt(0)).toBeLessThan(6_357_500);
    expect(radiusAt(90)).toBeGreaterThan(6_399_000);
    expect(radiusAt(90)).toBeLessThan(6_400_200);
  });

  it('원점에서 북쪽으로 1도는 z가 −110~−112 km, 동쪽으로 1도는 위도 60도에서 55~56.5 km', () => {
    const n = project({ lat: 11, lon: 20 }, O1);
    expect(n.x).toBeCloseTo(0, 3);
    expect(n.z).toBeLessThan(-110_000);
    expect(n.z).toBeGreaterThan(-112_000);
    const e = project({ lat: 60, lon: -99 }, O2);
    expect(e.x).toBeGreaterThan(55_000);
    expect(e.x).toBeLessThan(56_500);
    // 같은 위도선은 원점에서 곧게 간 길보다 북쪽으로 휜다(400 m쯤: 거리² × tan(위도) ÷ 2R)
    expect(e.z).toBeLessThan(-350);
    expect(e.z).toBeGreaterThan(-500);
  });

  it('원점 자신은 (0, 0)이고, 동쪽이 +x, 남쪽이 +z다', () => {
    const o = project(O1, O1);
    expect(Math.abs(o.x)).toBeLessThan(1e-6);
    expect(Math.abs(o.z)).toBeLessThan(1e-6);
    expect(project({ lat: 10, lon: 20.01 }, O1).x).toBeGreaterThan(0);
    expect(project({ lat: 9.99, lon: 20 }, O1).z).toBeGreaterThan(0);
  });

  it('투영했다가 되돌리면 150 km 밖에서도 1 mm 안으로 돌아온다', () => {
    for (const o of [O1, O2]) {
      for (const [x, z] of [
        [0, 0],
        [1234.5, -987.6],
        [-150_000, 40_000],
        [60_000, -140_000],
        [-20, 5],
      ]) {
        const back = project(unproject({ x, z }, o), o);
        expect(Math.abs(back.x - x)).toBeLessThan(0.001);
        expect(Math.abs(back.z - z)).toBeLessThan(0.001);
      }
    }
  });

  it('가까운 두 점의 거리는 위도와 상관없이 실제 거리와 같다(0.2% 안)', () => {
    for (const o of [O1, O2]) {
      const a = unproject({ x: 3000, z: -4000 }, o);
      const p = project(a, o);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(5000 * 0.998);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(5000 * 1.002);
    }
  });
});

describe('다각형 가운데', () => {
  it('정사각형의 가운데는 정사각형의 한가운데이고, 도는 방향이 달라도 같다', () => {
    const sq: Array<[number, number]> = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ];
    expect(polygonCentroid(sq)).toEqual({ x: 1, z: 1 });
    expect(polygonCentroid([...sq].reverse())).toEqual({ x: 1, z: 1 });
  });

  it('ㄱ자 모양은 넓이가 큰 쪽으로 쏠린다', () => {
    const l: Array<[number, number]> = [
      [0, 0],
      [4, 0],
      [4, 1],
      [1, 1],
      [1, 3],
      [0, 3],
    ];
    const c = polygonCentroid(l);
    expect(c.x).toBeCloseTo(1.5, 6);
    expect(c.z).toBeCloseTo(1, 6); // 가로 4×1(넓이 4, 가운데 z 0.5)과 세로 1×2(넓이 2, 가운데 z 2)를 합친 모양
  });

  it('넓이가 0인 모양은 꼭짓점 평균을 돌려준다', () => {
    expect(polygonCentroid([[1, 1], [3, 3], [5, 5]])).toEqual({ x: 3, z: 3 });
    expect(polygonCentroid([])).toEqual({ x: 0, z: 0 });
  });
});

describe('원점 맞추기', () => {
  it('모형이 실제와 옮기기만 다르면 그 원점을 되찾는다', () => {
    const shape = [
      { name: '가', at: { x: -1500, z: 900 } },
      { name: '나', at: { x: 2100, z: -700 } },
      { name: '다', at: { x: 300, z: 2500 } },
    ];
    const pairs = shape.map((s) => ({ name: s.name, real: unproject(s.at, O1), model: s.at }));
    // 엉뚱한 곳(약 2 km 옆)에서 시작해도 되찾는다
    const start = unproject({ x: 1800, z: -1500 }, O1);
    const fit = fitOrigin(pairs, start);
    expect(Math.abs(fit.origin.lat - O1.lat)).toBeLessThan(1e-7);
    expect(Math.abs(fit.origin.lon - O1.lon)).toBeLessThan(1e-7);
    for (const r of fit.residuals) expect(r.metres).toBeLessThan(0.05);
  });

  it('모형이 어긋나 있으면 어긋남의 크기를 섬마다 알려 준다', () => {
    const pairs = [
      { name: '가', real: unproject({ x: 0, z: 0 }, O1), model: { x: 400, z: 0 } },
      { name: '나', real: unproject({ x: 5000, z: 0 }, O1), model: { x: 4600, z: 0 } },
    ];
    const fit = fitOrigin(pairs);
    // 평균으로 맞추면 두 섬이 서로 반대로 같은 만큼(0이 아닌 값) 남는다
    expect(fit.residuals).toHaveLength(2);
    expect(fit.residuals[0].metres).toBeGreaterThan(300);
    expect(fit.residuals[0].metres).toBeLessThan(500);
  });

  it('맞출 섬이 없으면 오류', () => {
    expect(() => fitOrigin([])).toThrow();
  });
});

describe('게임 m로 바꾸기', () => {
  it('실제 m에 0.25를 곱해 정수로 반올림한다', () => {
    const p = toChartPoint('가', unproject({ x: 1000, z: -2000 }, O1), O1, 0.25);
    expect(p).toEqual({ id: '가', x: 250, z: -500 });
  });

  it('원점 위의 점은 -0이 아닌 0', () => {
    const p = toChartPoint('가', unproject({ x: -0.4, z: 0.4 }, O1), O1, 0.25);
    expect(Object.is(p.x, 0)).toBe(true);
    expect(Object.is(p.z, 0)).toBe(true);
  });

  it('결과에는 위도·경도가 없다', () => {
    const p = toChartPoint('가', { lat: 10.12345, lon: 20.54321 }, O1, 0.25);
    expect(Object.keys(p).sort()).toEqual(['id', 'x', 'z']);
    expect(Number.isInteger(p.x) && Number.isInteger(p.z)).toBe(true);
  });
});

describe('명부 CSV에서 대표점 읽기', () => {
  const head = '﻿섬_ID,섬_이름,위도,경도,메모\r\n';

  it('위도·경도가 둘 다 있는 줄만 점이 된다(BOM과 따옴표 칸, 칸 안의 줄바꿈을 다룬다)', () => {
    const csv = `${head}A,"가, 섬",35.5,126.5,\r\nB,나,,,\r\nC,다,36.25,127.25,"줄\n바꿈"\r\n`;
    const r = readPoints(csv);
    expect(r.errors).toEqual([]);
    expect([...r.points.keys()]).toEqual(['A', 'C']);
    expect(r.points.get('C')).toEqual({ lat: 36.25, lon: 127.25 });
  });

  it('한쪽만 있거나 숫자가 아니거나 범위 밖이거나 ID가 겹치면 오류인데, 오류 글에는 값이 없다', () => {
    const csv = `${head}A,가,35.5,126.5,\r\nB,나,35.5,,\r\nC,다,abc,126.5,\r\nD,라,95,126.5,\r\nA,마,35.6,126.6,\r\n,바,35.5,126.5,\r\n`;
    const r = readPoints(csv);
    expect(r.points.size).toBe(1);
    expect(r.errors).toHaveLength(5);
    const all = r.errors.join(' ');
    for (const v of ['35.5', '126.5', 'abc', '95', '35.6', '126.6']) expect(all).not.toContain(v);
    expect(all).toContain('3번째 줄');
    expect(all).toContain('(B)');
  });

  it('머리줄에 필요한 칸이 없으면 알린다', () => {
    expect(readPoints('섬_ID,이름\r\nA,가\r\n').errors).toEqual(["머리줄에 '위도' 칸이 없습니다", "머리줄에 '경도' 칸이 없습니다"]);
    expect(readPoints('').errors).toEqual(['CSV가 비었습니다']);
  });
});
