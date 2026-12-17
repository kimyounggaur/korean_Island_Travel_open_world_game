import { describe, expect, it } from 'vitest';
import { validateOutline } from '../../src/world/outline';
import { distanceToRing, isSimplePolygon, pointInRing } from './coast';
import type { Pt } from './coast';
import {
  IJAK_ISLANDS,
  MOKSEOM,
  OUTLINE_NOTES,
  OutlineBuildError,
  PEAK_MIN_HEIGHT,
  PENDING_MARK,
  ROAD_OVERLAP_ISLET_M,
  ROAD_OVERLAP_PARENT_M,
  buildOutline,
  closestPair,
  nearestOnRing,
  placeBigSandbar,
  planIslet,
  planRoad,
  ringGap,
  stringifyOutline,
} from './outline-from-dem';
import type { CandidatesFile } from './terrain-run';
import { circleForTest } from './testing/shapes';

// 시험용 가짜 후보: 실제 좌표가 아닌, 원점 중심 12 km 상자 안의 둥근 섬들이다.
type Cand = CandidatesFile['islands'][number];
type PeakC = Cand['peaks'][number];

const r1 = (v: number) => Math.round(v * 10) / 10;

function cand(id: string, regId: string, name: string, R: number, cx: number, cz: number, peaks: PeakC[] = [], o: { clipped?: boolean } = {}): Cand {
  const ring = circleForTest(R, 48, cx, cz).map((p): [number, number] => [r1(p[0]), r1(p[1])]);
  return {
    id,
    nameStatus: 'one',
    names: [{ id: regId, name, relation: 'inside', distance: 0, x: cx, z: cz }],
    areaM2: Math.round(Math.PI * R * R),
    landAreaM2: Math.round(Math.PI * R * R),
    perimeterM: Math.round(2 * Math.PI * R),
    centroid: { x: cx, z: cz },
    bbox: { minX: cx - R, maxX: cx + R, minZ: cz - R, maxZ: cz + R },
    maxElevation: peaks.length ? Math.max(...peaks.map((p) => p.elevation)) : null,
    maxAt: peaks.length ? { x: peaks[0].x, z: peaks[0].z } : null,
    clipped: o.clipped ?? false,
    rawPoints: 48,
    areaErrorPct: 0,
    outline: ring,
    peaks,
    holes: [],
  };
}

const peak = (x: number, z: number, elevation: number): PeakC => ({ x, z, elevation, height: r1(elevation / 3), radius: 180, power: 1.4 });

function fakeCandidates(o: { skip?: string; clip?: string; mokseom?: 'unmatched' | 'near' | 'none' } = {}): CandidatesFile {
  const defs: [string, string, string, number, number, number, PeakC[]][] = [
    ['c1', '287201019', '대이작도', 1000, -500, -450, [peak(-600, -500, 183.3), peak(-200, -300, 14)]],
    ['c2', '287201021', '승봉도', 900, 3400, 100, [peak(3300, 0, 97.8)]],
    ['c3', '287201020', '소이작도', 700, -3300, -1700, [peak(-3300, -1700, 157.8)]],
    ['c4', '인천-옹진-09-21', '사승봉도', 330, 550, 2300, [peak(550, 2300, 50)]],
    ['c5', '인천-옹진-09-20', '상공경도', 300, 3200, 3500, [peak(3200, 3500, 45)]],
    ['c6', '인천-옹진-09-19', '금도', 200, 4700, 1600, [peak(4700, 1600, 30)]],
    ['c7', '인천-옹진-09-22', '하공경도', 180, 2800, 4500, [peak(2800, 4500, 40)]],
    ['c8', '인천-옹진-09-17', '벌안(벌도)', 120, -4900, -2600, [peak(-4900, -2600, 25)]],
  ];
  const islands = defs.filter((d) => d[1] !== o.skip).map((d) => cand(d[0], d[1], d[2], d[3], d[4], d[5], d[6], { clipped: d[1] === o.clip }));
  // 목섬의 대표점: 승봉도 둘레 바깥 약 180 m(남동쪽)
  const rep = { id: MOKSEOM.registryId, name: MOKSEOM.name, x: 4300, z: 700 };
  const unmatchedNames = o.mokseom === 'none' ? [] : o.mokseom === 'near' ? [] : [rep];
  if (o.mokseom === 'near') {
    const c2 = islands.find((i) => i.id === 'c2');
    c2?.names.push({ ...rep, relation: 'near', distance: 181, x: rep.x, z: rep.z });
    if (c2) c2.nameStatus = 'several';
  }
  return {
    format: 'iiv-terrain-candidates',
    version: 1,
    region: 'ijak',
    size: 12000,
    step: 10,
    level: 3,
    source: '시험용 가짜 자료',
    note: '시험',
    grid: { n: 1201, missing: 0, min: 0, max: 183.3 },
    dropped: { islands: 0, totalAreaM2: 0, largestAreaM2: 0, holes: 0 },
    unmatchedNames,
    islands,
  };
}

const ringOf = (o: ReturnType<typeof buildOutline>['outline'], id: string): Pt[] => {
  const isl = o.islands.find((i) => i.id === id);
  if (!isl) throw new Error(`섬 ${id} 없음`);
  return isl.outline.map((p): Pt => [p[0], p[1]]);
};

describe('기하 도우미', () => {
  const sq: Pt[] = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];
  it('nearestOnRing은 둘레에서 가장 가까운 점과 거리를 돌려준다', () => {
    const q = nearestOnRing(150, 50, sq);
    expect(q.d).toBeCloseTo(50, 6);
    expect(q.x).toBeCloseTo(100, 6);
    expect(q.z).toBeCloseTo(50, 6);
  });
  it('closestPair는 두 고리 사이의 가장 짧은 거리와 두 자리를 돌려준다', () => {
    const other: Pt[] = sq.map((p): Pt => [p[0] + 160, p[1]]);
    const c = closestPair(sq, other);
    expect(c.d).toBeCloseTo(60, 6);
    expect(c.pa[0]).toBeCloseTo(100, 6);
    expect(c.pb[0]).toBeCloseTo(160, 6);
    expect(ringGap(sq, other)).toBeCloseTo(60, 6);
  });
});

describe('planIslet — 목섬을 규칙으로 놓기', () => {
  const parent = circleForTest(900, 64, 3400, 100);
  it('대표점 쪽 바다에, 부모 해안과 gap(m) 떨어진 작은 섬을 놓는다', () => {
    const p = planIslet(parent, [4300, 700], { gap: 200, a: 75, b: 55 });
    expect(isSimplePolygon(p.outline)).toBe(true);
    expect(p.gap).toBeGreaterThan(185);
    expect(p.gap).toBeLessThan(215);
    // 승봉도 중심에서 대표점으로 향하는 쪽(남동)에 있다
    expect(p.center[0]).toBeGreaterThan(3400);
    expect(p.center[1]).toBeGreaterThan(100);
    expect(pointInRing(p.center[0], p.center[1], parent)).toBe(false);
    // 대표점과 멀지 않다(가까운 해안에서 gap만 떼었으므로 대표점의 바깥 거리와의 차이 정도)
    expect(p.shiftFromRep).toBeLessThan(300);
  });
  it('대표점이 부모 섬 안(해안 가까이)에 있어도 바깥 바다 쪽으로 놓는다', () => {
    const rep: Pt = [3400 + 880 * Math.cos(0.5), 100 + 880 * Math.sin(0.5)];
    const p = planIslet(parent, rep, { gap: 200, a: 75, b: 55 });
    expect(pointInRing(p.center[0], p.center[1], parent)).toBe(false);
    expect(p.gap).toBeGreaterThan(185);
    expect(p.gap).toBeLessThan(215);
  });
  it('점이 모두 소수 첫째 자리이고 같은 입력이면 같은 결과다', () => {
    const a = planIslet(parent, [4300, 700], { gap: 200, a: 75, b: 55 });
    const b = planIslet(parent, [4300, 700], { gap: 200, a: 75, b: 55 });
    expect(a).toEqual(b);
    for (const [x, z] of a.outline) {
      expect(Math.round(x * 10) / 10).toBe(x);
      expect(Math.round(z * 10) / 10).toBe(z);
    }
  });
});

describe('planRoad — 목섬 바닷길', () => {
  const parent = circleForTest(900, 64, 3400, 100);
  const islet = planIslet(parent, [4300, 700], { gap: 200, a: 75, b: 55 });
  const road = planRoad(
    parent,
    islet.outline.map((p): Pt => [p[0], p[1]]),
  );
  it('이름·꼭대기·가장자리 값이 정해진 모양이다', () => {
    expect(road.id).toBe('mokseom-road');
    expect(road.name).toBe('목섬 바닷길');
    expect(road.crest).toBe(-0.5);
    expect(road.edge).toBe(-1.8);
    expect(road.outer).toBe(-9.4);
  });
  it('길이는 두 해안 사이 거리에 승봉도 쪽 40 m, 목섬 쪽 12 m를 더한 것이다', () => {
    const isletPts = islet.outline.map((p): Pt => [p[0], p[1]]);
    const d = ringGap(parent, isletPts);
    expect(ROAD_OVERLAP_PARENT_M).toBe(40);
    expect(ROAD_OVERLAP_ISLET_M).toBe(12);
    expect(road.rx).toBe(Math.round(d / 2 + 26));
    // 가운데는 두 해안의 한가운데에서 승봉도 쪽으로 14 m 옮겨 있다
    expect(road.cx).toBeGreaterThan(3400);
    expect(road.cz).toBeGreaterThan(100);
    expect(distanceToRing(road.cx, road.cz, parent)).toBeGreaterThan(d / 2 - 14 - 15);
    expect(distanceToRing(road.cx, road.cz, parent)).toBeLessThan(d / 2 - 14 + 15);
    // 두 끝이 각 땅 안으로 파고든 길이
    const a = (road.rotDeg * Math.PI) / 180;
    const back: Pt = [road.cx - Math.cos(a) * road.rx, road.cz - Math.sin(a) * road.rx];
    const front: Pt = [road.cx + Math.cos(a) * road.rx, road.cz + Math.sin(a) * road.rx];
    expect(pointInRing(back[0], back[1], parent)).toBe(true);
    expect(distanceToRing(back[0], back[1], parent)).toBeGreaterThan(40 - 3);
    expect(distanceToRing(back[0], back[1], parent)).toBeLessThan(40 + 3);
    expect(pointInRing(front[0], front[1], isletPts)).toBe(true);
    expect(distanceToRing(front[0], front[1], isletPts)).toBeGreaterThan(12 - 3);
    expect(distanceToRing(front[0], front[1], isletPts)).toBeLessThan(12 + 3);
  });
  it('기울기는 승봉도 해안에서 목섬 쪽을 향한다(0~360도)', () => {
    expect(road.rotDeg).toBeGreaterThanOrEqual(0);
    expect(road.rotDeg).toBeLessThan(360);
    const a = (road.rotDeg * Math.PI) / 180;
    const ux = Math.cos(a);
    const uz = Math.sin(a);
    // 길 방향의 앞쪽 끝은 목섬 쪽, 뒤쪽 끝은 승봉도 쪽
    const front = [road.cx + ux * road.rx, road.cz + uz * road.rx] as const;
    const back = [road.cx - ux * road.rx, road.cz - uz * road.rx] as const;
    expect(pointInRing(back[0], back[1], parent)).toBe(true);
    expect(distanceToRing(front[0], front[1], islet.outline.map((p): Pt => [p[0], p[1]]))).toBeLessThan(80);
  });
});

describe('placeBigSandbar — 풀등 놓기', () => {
  const rings = [
    { id: 'a', points: circleForTest(1000, 48, -500, -450) },
    { id: 'b', points: circleForTest(330, 48, 550, 2300) },
    { id: 'c', points: circleForTest(700, 48, -3300, -1700) },
  ];
  const opts = {
    rx: 1800,
    rz: 600,
    target: 500,
    minGap: 350,
    minOuter: 120,
    range: { x0: -3000, x1: 2000, z0: 0, z1: 3000 },
    step: 100,
    rots: [-10, 0, 10],
    size: 12000,
  };
  it('어느 섬에서도 minGap 이상, 1.3배 바깥 비탈은 minOuter 이상 떨어진 자리를 찾는다', () => {
    const p = placeBigSandbar(rings, ['a', 'b'], opts);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.distAny).toBeGreaterThanOrEqual(350);
    expect(p.distA).toBeGreaterThanOrEqual(350);
    expect(p.distB).toBeGreaterThanOrEqual(350);
    // 두 섬 사이(a의 남쪽, b의 서쪽)
    expect(p.cz).toBeGreaterThan(0);
    expect(p.cx).toBeLessThan(550);
  });
  it('같은 입력이면 같은 자리다', () => {
    expect(placeBigSandbar(rings, ['a', 'b'], opts)).toEqual(placeBigSandbar(rings, ['a', 'b'], opts));
  });
  it('섬 id가 없거나 자리가 없으면 null이다', () => {
    expect(placeBigSandbar(rings, ['a', 'zzz'], opts)).toBeNull();
    expect(placeBigSandbar(rings, ['a', 'b'], { ...opts, minGap: 5000 })).toBeNull();
  });
  it('작은 섬을 통째로 덮는 자리는 둘레가 멀어도 쓰지 않는다', () => {
    // 가운데에 작은 섬이 있고 타원이 그 섬을 감싸는 자리만 남는 좁은 조건
    const only = [
      { id: 'a', points: circleForTest(100, 24, 0, 0) },
      { id: 'b', points: circleForTest(100, 24, 0, 5000) },
    ];
    const p = placeBigSandbar(only, ['a', 'b'], { rx: 1800, rz: 600, target: 500, minGap: 350, minOuter: 120, range: { x0: 0, x1: 0, z0: 0, z1: 0 }, step: 100, rots: [0], size: 12000 });
    // 타원 가운데(0, 0)에 섬 a가 있으므로 둘레(가장 가까운 곳 600 m)는 떨어져 있어도 놓을 수 없다
    expect(p).toBeNull();
  });
  it('권역 한 변이 좁아 타원이 상자를 벗어나면 그 자리는 쓰지 않는다', () => {
    expect(placeBigSandbar(rings, ['a', 'b'], { ...opts, size: 3000 })).toBeNull();
  });
});

describe('buildOutline — 지형 후보에서 윤곽 파일 만들기', () => {
  const built = buildOutline(fakeCandidates());
  const o = built.outline;

  it('형식 검사를 통과하고 섬 9개(8 + 목섬)와 모래톱 2개가 있다', () => {
    expect(validateOutline(o)).toEqual([]);
    expect(o.islands.map((i) => i.id)).toEqual(['daeijakdo', 'soijakdo', 'seungbongdo', 'mokseom', 'saseungbongdo', 'sangonggyeongdo', 'geumdo', 'hagonggyeongdo', 'beolando']);
    expect(o.sandbars.map((s) => s.name)).toEqual(['풀등', '목섬 바닷길']);
    expect(o.size).toBe(12000);
    expect(o.name).toBe('대이작도 권역');
  });

  it('섬 이름은 섬 표에서 오고, 바다에서 보는 섬은 5곳이다', () => {
    expect(built.info.viewOnlyIds).toEqual(['saseungbongdo', 'sangonggyeongdo', 'geumdo', 'hagonggyeongdo', 'beolando']);
    expect(IJAK_ISLANDS.filter((s) => s.viewOnly)).toHaveLength(5);
    expect(o.islands.find((i) => i.id === 'beolando')?.name).toBe('벌안(벌도)');
  });

  it('후보의 윤곽을 그대로 쓴다(소수 첫째 자리 반올림)', () => {
    const c = fakeCandidates().islands.find((i) => i.id === 'c1');
    expect(o.islands[0].outline).toEqual(c?.outline);
  });

  it('봉우리 높이 = 실제에서 나무 높이 12 m를 뺀 값의 1/3, 아래 한계 3 m', () => {
    const d = o.islands.find((i) => i.id === 'daeijakdo');
    expect(d?.peaks[0].height).toBe(57.1);
    expect(d?.peaks[1].height).toBe(PEAK_MIN_HEIGHT);
    expect(d?.peaks[0].radius).toBe(180);
    expect(d?.peaks[0].power).toBe(1.4);
  });

  it('목섬은 승봉도 남동쪽 바다에 있고 승봉도와 약 200 m 떨어진다', () => {
    const m = o.islands.find((i) => i.id === 'mokseom');
    expect(m).toBeDefined();
    if (!m) return;
    const cx = m.peaks[0].x;
    const cz = m.peaks[0].z;
    expect(cx).toBeGreaterThan(3400);
    expect(cz).toBeGreaterThan(100);
    expect(ringGap(ringOf(o, 'seungbongdo'), ringOf(o, 'mokseom'))).toBeGreaterThan(190);
    expect(ringGap(ringOf(o, 'seungbongdo'), ringOf(o, 'mokseom'))).toBeLessThan(215);
    expect(built.info.islet.gap).toBeCloseTo(ringGap(ringOf(o, 'seungbongdo'), ringOf(o, 'mokseom')), 0);
  });

  it('목섬 바닷길은 승봉도 해안에서 목섬까지를 덮는다', () => {
    const road = o.sandbars.find((s) => s.id === 'mokseom-road');
    expect(road).toBeDefined();
    if (!road) return;
    const gap = ringGap(ringOf(o, 'seungbongdo'), ringOf(o, 'mokseom'));
    expect(road.rx).toBe(Math.round(gap / 2 + (ROAD_OVERLAP_PARENT_M + ROAD_OVERLAP_ISLET_M) / 2));
    expect(distanceToRing(road.cx, road.cz, ringOf(o, 'seungbongdo'))).toBeLessThan(gap);
    expect(distanceToRing(road.cx, road.cz, ringOf(o, 'mokseom'))).toBeLessThan(gap);
  });

  it('풀등은 대이작도와 사승봉도 사이에 있고 어느 섬과도 겹치지 않는다', () => {
    const pul = o.sandbars.find((s) => s.id === 'pul-deung');
    expect(pul).toBeDefined();
    if (!pul) return;
    expect(pul.name).toBe('풀등');
    expect(pul.crest).toBeLessThan(0);
    expect(pul.crest).toBeGreaterThan(pul.edge);
    expect(pul.edge).toBeGreaterThanOrEqual(pul.outer);
    const a = (pul.rotDeg * Math.PI) / 180;
    for (let k = 0; k < 72; k++) {
      const t = (k / 72) * Math.PI * 2;
      const lx = pul.rx * Math.cos(t);
      const lz = pul.rz * Math.sin(t);
      const x = pul.cx + lx * Math.cos(a) - lz * Math.sin(a);
      const z = pul.cz + lx * Math.sin(a) + lz * Math.cos(a);
      for (const isl of o.islands) {
        expect(pointInRing(x, z, ringOf(o, isl.id))).toBe(false);
        expect(distanceToRing(x, z, ringOf(o, isl.id))).toBeGreaterThan(300);
      }
    }
    expect(built.info.bigSandbar.cx).toBe(pul.cx);
  });

  it('notes에 출처와 "사람이 다듬음" 문구, 다듬기 전 표지가 있고 위도·경도 말은 없다', () => {
    expect(o.notes).toContain('코페르니쿠스 지형에서 따서 사람이 다듬음');
    expect(o.notes).toContain('Copernicus');
    expect(o.notes).toContain(PENDING_MARK);
    expect(o.notes).toContain('땅 높이 3 m');
    expect(OUTLINE_NOTES).toContain('{level}');
    expect(o.notes).not.toMatch(/위도|경도|latitude|longitude/i);
  });

  it('같은 입력이면 파일 내용이 같고, 저장 글은 점 하나가 한 줄이다', () => {
    const again = buildOutline(fakeCandidates());
    expect(stringifyOutline(again.outline)).toBe(stringifyOutline(o));
    const text = stringifyOutline(o);
    expect(JSON.parse(text)).toEqual(o);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toMatch(/\[-?\d+(\.\d+)?, -?\d+(\.\d+)?\]/);
    // 점 하나가 여러 줄에 걸치지 않는다
    expect(text).not.toMatch(/\[\s*\n\s*-?\d/);
  });

  it('목섬 대표점이 승봉도 후보에 near로 붙어 있어도 같은 목섬이 나온다', () => {
    const near = buildOutline(fakeCandidates({ mokseom: 'near' }));
    expect(near.outline.islands.find((i) => i.id === 'mokseom')?.outline).toEqual(o.islands.find((i) => i.id === 'mokseom')?.outline);
  });

  it('섬 후보가 없으면 어느 섬인지 밝히고 멈춘다', () => {
    expect(() => buildOutline(fakeCandidates({ skip: '287201021' }))).toThrow(OutlineBuildError);
    expect(() => buildOutline(fakeCandidates({ skip: '287201021' }))).toThrow(/승봉도/);
  });

  it('윤곽이 상자 가장자리에서 잘렸으면 멈춘다', () => {
    expect(() => buildOutline(fakeCandidates({ clip: '인천-옹진-09-21' }))).toThrow(/사승봉도.*잘렸/);
  });

  it('목섬 대표점이 없으면 멈춘다', () => {
    expect(() => buildOutline(fakeCandidates({ mokseom: 'none' }))).toThrow(/목섬/);
  });

  it('쓰지 않은 섬 후보는 보고에 적힌다', () => {
    const c = fakeCandidates();
    c.islands.push(cand('c9', '인천-옹진-99-99', '이름 없는 바위', 100, -2000, 4000));
    const b = buildOutline(c);
    expect(b.info.unusedCandidates).toEqual(['c9']);
    expect(b.report.join('\n')).toContain('쓰지 않은 섬 후보: c9');
  });
});
