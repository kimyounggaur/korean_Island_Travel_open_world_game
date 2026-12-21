import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toGamePlaces, type Places } from '../world/places';
import { MAPT, buildMapSpec, fmtLevel, harborSymbols } from './map-sheet';
import { CELL, mapAspect } from './sea-map';

const ijak = JSON.parse(readFileSync('assets/terrain/ijak.places.json', 'utf8')) as Places;
const gp = toGamePlaces(ijak, 0.25);
/** 방파제와 대합실을 뺀 같은 장소(연습 바다와 같은 '시설 없는 바다') */
const withoutHarbor = (g: ReturnType<typeof toGamePlaces>) => {
  const { breakwaters: _b, shelters: _s, ...rest } = g;
  return rest;
};
// 실제 지형 파일의 크기(게임 m)와 모래톱 자리: 손으로 적지 않고 만들어진 파일에서 읽는다
const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as { size: number; sandbars: { id: string; name: string; x: number; z: number }[] };
const SIZE = meta.size;
const BARS = meta.sandbars;

describe('해도 글', () => {
  it('물 높이는 부호를 붙인 소수 한 자리', () => {
    expect(fmtLevel(1.234)).toBe('+1.2');
    expect(fmtLevel(-3.449)).toBe('−3.4');
    expect(fmtLevel(0)).toBe('+0.0');
    expect(fmtLevel(-0.04)).toBe('+0.0');
    expect(fmtLevel(3.38)).toBe('+3.4');
  });

  it('지금 물때 문장: 빠지는 중·차오르는 중·멈춘 때', () => {
    expect(MAPT.now(1.2, -0.5)).toBe('지금 물 높이 +1.2 m · 물이 빠지는 중');
    expect(MAPT.now(-2.2, 0.3)).toBe('지금 물 높이 −2.2 m · 물이 차오르는 중');
    expect(MAPT.now(0, 0)).toContain('멈춘');
  });

  it('범례는 다섯 종류가 서로 다른 칸이고, 실제 해도가 아니라는 말이 있다', () => {
    expect(new Set(MAPT.legend.map((l) => l.cls)).size).toBe(5);
    expect(MAPT.legend.map((l) => l.cls).sort()).toEqual([CELL.deep, CELL.mid, CELL.shoal, CELL.sand, CELL.land]);
    expect(MAPT.note).toContain('실제 해도가 아니');
    expect(MAPT.note).toContain('게임 m');
  });
});

describe('해도 자료 만들기', () => {
  it('장소 파일이 없으면 지형 가운데 일대를 보인다', () => {
    const spec = buildMapSpec(null, [], SIZE);
    expect(spec.bounds.x1 - spec.bounds.x0).toBeCloseTo(SIZE * 0.6);
    expect(spec.labels).toEqual([]);
    expect(spec.spots).toEqual([]);
  });

  it('대이작도 권역: 이름 10개(섬 9 + 풀등), 선착장 3곳, 관측 지점 3곳, 모래톱 2곳', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    expect(spec.labels.map((l) => l.name).sort()).toEqual(
      ['대이작도', '소이작도', '승봉도', '목섬', '사승봉도', '상공경도', '금도', '하공경도', '벌안(벌도)', '풀등'].sort(),
    );
    expect(spec.labels.find((l) => l.name === '풀등')?.kind).toBe('bar');
    expect(spec.labels.find((l) => l.name === '승봉도')?.kind).toBe('island');
    expect(spec.labels.find((l) => l.name === '사승봉도')?.kind).toBe('island');
    expect(spec.piers.length).toBe(3);
    expect(spec.spots.length).toBe(3);
    expect(spec.bars.length).toBe(2);
  });

  it('항구 이동 자료는 선착장 정보와 같은 끝점과 ID를 사용한다', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    expect(spec.ports).toHaveLength(3);
    for (const port of spec.ports ?? []) {
      const pier = spec.piers.find(p => p.id === port.id);
      expect(pier).toBeDefined();
      expect(port.root).toEqual([pier!.x0, pier!.z0]);
      expect(port.end[0]).toBeCloseTo(pier!.x1);
      expect(port.end[1]).toBeCloseTo(pier!.z1);
    }
    expect(buildMapSpec(null, [], SIZE).ports).toEqual([]);
  });

  it('범위 안에 이름·선착장 두 끝·관측 지점·모래톱·카드 구역이 모두 들어온다', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    const b = spec.bounds;
    const inside = (x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
    for (const l of spec.labels) expect(inside(l.x, l.z), l.name).toBe(true);
    for (const p of spec.piers) {
      expect(inside(p.x0, p.z0)).toBe(true);
      expect(inside(p.x1, p.z1)).toBe(true);
    }
    for (const s of spec.spots) expect(inside(s.x, s.z), s.name).toBe(true);
    for (const x of spec.bars) expect(inside(x.x, x.z), x.name).toBe(true);
    for (const c of gp.cards ?? []) for (const [x, z] of c.poly) expect(inside(x, z), c.id).toBe(true);
    // 권역(가운데에서 ±size/2) 안쪽이고, 가로로 긴 지도 비율
    expect(SIZE).toBe(3000);
    expect(b.x0).toBeGreaterThanOrEqual(-SIZE / 2 - 1);
    expect(b.x1).toBeLessThanOrEqual(SIZE / 2 + 1);
    expect(b.z0).toBeGreaterThanOrEqual(-SIZE / 2 - 1);
    expect(b.z1).toBeLessThanOrEqual(SIZE / 2 + 1);
    expect(mapAspect(b)).toBeGreaterThanOrEqual(0.5);
    expect(mapAspect(b)).toBeLessThanOrEqual(1);
  });

  it('선착장은 뭍 쪽 끝에서 방위 방향으로 길이만큼 뻗는다(북은 −z)', () => {
    // 북쪽(0도)을 보는 선착장을 하나 끼워 넣어 방위 약속을 본다
    const north = { id: 'north-pier', name: '북쪽 선착장', x: 100, z: 200, len: 60, dirDeg: 0 };
    const withNorth = { ...gp, piers: [...gp.piers, north] };
    const spec = buildMapSpec(withNorth, [], SIZE);
    const p = spec.piers[withNorth.piers.length - 1];
    expect(p.x0).toBeCloseTo(100, 6);
    expect(p.z0).toBeCloseTo(200, 6);
    expect(p.x1).toBeCloseTo(100, 6);
    expect(p.z1).toBeCloseTo(200 - 60, 6);
    // 동쪽(90도)은 +x
    const east = buildMapSpec({ ...gp, piers: [{ ...north, dirDeg: 90 }] }, [], SIZE).piers[0];
    expect(east.x1).toBeCloseTo(100 + 60, 6);
    expect(east.z1).toBeCloseTo(200, 6);
    // 모든 선착장의 길이가 장소 파일의 길이와 같다
    const real = buildMapSpec(gp, [], SIZE);
    gp.piers.forEach((q, k) => expect(Math.hypot(real.piers[k].x1 - real.piers[k].x0, real.piers[k].z1 - real.piers[k].z0)).toBeCloseTo(q.len, 6));
  });

  it('선착장 ID, 섬 카드 연결과 미확인 상태를 같은 지도 자료로 보존한다', () => {
    const spec = buildMapSpec(gp,BARS,SIZE);
    expect(spec.piers.map(p=>p.id).sort()).toEqual(['ijak-pier','seungbong-pier','soijak-pier']);
    expect(spec.piers.find(p=>p.id==='ijak-pier')?.cardId).toBe('daeijak');
    expect(spec.piers.find(p=>p.id==='seungbong-pier')?.cardId).toBe('seungbong');
    expect(spec.piers.every(p => p.sides.length === 0)).toBe(true);
    expect(spec.piers.some(p => p.name.includes('큰풀안'))).toBe(false);
    const practice = buildMapSpec({...gp, piers:[{id:'practice-pier',name:'연습 선착장',x:0,z:0,len:12,dirDeg:0}]},[],SIZE);
    expect(practice.piers[0].cardId).toBeNull();
  });

  it('게임 좌표만 쓴다: 이름표가 실제 m(×4)가 아니라 게임 m이다', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    const pul = spec.labels.find((l) => l.name === '풀등');
    const real = ijak.labels.find((l) => l.name === '풀등')!;
    expect(pul?.x).toBeCloseTo(real.x * 0.25);
    expect(pul?.z).toBeCloseTo(real.z * 0.25);
    // 지형 파일의 모래톱 자리(게임 m)와도 같다
    const bar = BARS.find((b) => b.id === 'pul-deung')!;
    expect(pul?.x).toBeCloseTo(bar.x, 0);
    expect(pul?.z).toBeCloseTo(bar.z, 0);
    // 모든 이름표가 권역(±size/2) 안이다: 실제 m 값이었다면 4배 밖으로 나간다
    for (const l of spec.labels) {
      expect(Math.abs(l.x), l.name).toBeLessThanOrEqual(SIZE / 2);
      expect(Math.abs(l.z), l.name).toBeLessThanOrEqual(SIZE / 2);
    }
  });
});

describe('리마스터 선택 자료', () => {
  it('실제 카드와 모래톱의 안정된 ID, 제한 구역 및 관측 수위 기준을 그대로 보존한다', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    const labels = spec.labels;
    expect(labels.find(l => l.name === '대이작도')?.id).toBe('daeijak');
    expect(labels.find(l => l.name === '풀등')?.id).toBe('pul-deung');
    expect(labels.find(l => l.name === '목섬')?.id).toBe('mokseom-road');
    expect(labels.find(l => l.name === '사승봉도')?.noLanding).toBe(true);
    expect(spec.spots.find(s => s.id === 'seungbong-beach')).toMatchObject({ lowLevel: -0.9, highLevel: 1.5 });
    expect(spec.terrainBounds).toEqual({ x0: -SIZE / 2, x1: SIZE / 2, z0: -SIZE / 2, z1: SIZE / 2 });
  });
  it('연습 바다에서 대이작도 카드 ID를 임의로 생성하지 않는다', () => {
    const practice = JSON.parse(readFileSync('public/terrain/practice-sea.places.json', 'utf8')) as Places;
    const meta = JSON.parse(readFileSync('public/terrain/practice-sea.json', 'utf8')) as { size: number; sandbars: { id: string; name: string; x: number; z: number; crest: number }[] };
    const spec = buildMapSpec(toGamePlaces(practice, 0.25), meta.sandbars, meta.size);
    expect(spec.spots.map(s => s.id)).toEqual(['buoy']);
    expect(spec.labels.find(l => l.name === '연습 모래톱')?.id).toBe('practice-bar');
    expect(spec.labels.some(l => l.id === 'daeijak')).toBe(false);
    expect(spec.bars[0].crest).toBe(meta.sandbars[0].crest);
  });
});

describe('해도의 방파제·대합실 자료', () => {
  const bw = { id: 'bw-a', name: 'bw-a', pts: [[300, 400], [330, 400], [350, 420]] as [number, number][], armor: 'right' as const, light: { color: 'green' as const, sec: 5 } };
  const bw2 = { id: 'bw-b', name: 'bw-b', pts: [[-100, -120], [-90, -100]] as [number, number][], armor: 'none' as const, p: true };
  const sh = { id: 'sh-a', name: '대합실', x: 280, z: 390, dirDeg: 90 };

  it('시설이 없으면 harbor 항목 자체가 없다(연습 바다처럼 시설이 없는 장소 파일)', () => {
    const spec = buildMapSpec(withoutHarbor(gp), BARS, SIZE);
    expect('harbor' in spec).toBe(false);
    expect('harbor' in buildMapSpec(null, [], SIZE)).toBe(false);
    expect('harbor' in buildMapSpec({ ...gp, breakwaters: [], shelters: [] }, BARS, SIZE)).toBe(false);
  });

  it('대이작도 권역(F-4-1, F-4-2, F-4-3): 방파제 셋과 대합실 셋이 모두 제안(p)으로 실리고, 등대는 대이작항만 있다', () => {
    const spec = buildMapSpec(gp, BARS, SIZE);
    expect(spec.harbor?.breakwaters).toHaveLength(3);
    expect(spec.harbor?.breakwaters.map((b) => b.p)).toEqual([true, true, true]);
    expect(spec.harbor?.breakwaters.map((b) => b.light)).toEqual([true, false, false]);
    expect(spec.harbor?.shelters).toHaveLength(3);
    expect(spec.harbor?.shelters.map((q) => q.p)).toEqual([true, true, true]);
    expect(harborSymbols(spec.harbor)).toEqual({ breakwater: true, light: true, shelter: true, proposed: true });
  });

  it('방파제는 점 목록·등대 여부·p를, 대합실은 자리와 p를 그대로 싣는다', () => {
    const spec = buildMapSpec({ ...gp, breakwaters: [bw, bw2], shelters: [sh] }, BARS, SIZE);
    expect(spec.harbor?.breakwaters).toEqual([
      { pts: [[300, 400], [330, 400], [350, 420]], light: true, p: false },
      { pts: [[-100, -120], [-90, -100]], light: false, p: true },
    ]);
    expect(spec.harbor?.shelters).toEqual([{ x: 280, z: 390, p: false }]);
  });

  it('해도 범위에 방파제의 모든 점과 대합실이 들어온다(다른 표시가 없을 때는 시설이 범위를 정한다)', () => {
    const far = { ...bw, pts: [[1100, 1000], [1140, 1000], [1160, 1030]] as [number, number][] };
    const bare = { ...withoutHarbor(gp), cards: [], labels: [], piers: [], viewpoints: [], noLanding: [] };
    const none = buildMapSpec(bare, [], SIZE).bounds;
    expect(none.x1 - none.x0).toBeCloseTo(SIZE * 0.6); // 아무것도 없으면 기본 범위
    const spec = buildMapSpec({ ...bare, breakwaters: [far], shelters: [{ ...sh, x: 1090, z: 990 }] }, [], SIZE);
    const b = spec.bounds;
    const inside = (x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
    for (const [x, z] of far.pts) expect(inside(x, z)).toBe(true);
    expect(inside(1090, 990)).toBe(true);
    expect(b.x1 - b.x0).toBeLessThan(SIZE * 0.6); // 기본 범위가 아니라 시설 둘레
  });

  it('기호 설명 줄: 있는 시설만 보이고, 점선 줄은 p가 있을 때만', () => {
    expect(harborSymbols(undefined)).toEqual({ breakwater: false, light: false, shelter: false, proposed: false });
    const only = buildMapSpec({ ...gp, breakwaters: [{ ...bw, light: undefined }], shelters: [] }, BARS, SIZE).harbor;
    expect(harborSymbols(only)).toEqual({ breakwater: true, light: false, shelter: false, proposed: false });
    const all = buildMapSpec({ ...gp, breakwaters: [bw], shelters: [sh] }, BARS, SIZE).harbor;
    expect(harborSymbols(all)).toEqual({ breakwater: true, light: true, shelter: true, proposed: false });
    const draft = buildMapSpec({ ...gp, breakwaters: [bw, bw2], shelters: [sh] }, BARS, SIZE).harbor;
    expect(harborSymbols(draft)).toEqual({ breakwater: true, light: true, shelter: true, proposed: true });
  });
});

describe('덕적군도 선상 지도 안내',()=>{
  it('uses opt-in guide marks without inventing piers or a photo tide threshold',()=>{
    const base=buildMapSpec(null,[],4000);
    const marks=[{id:'dj-a',name:'먹도 관측 시작',x:450,z:595,guide:'게임 속 선상 안내'},{id:'dj-s',name:'출발 수역',x:-1750,z:-375,guide:'하선 지점 아님'}];
    const spec=buildMapSpec(null,[],4000,[],marks);
    expect(base.spots).toEqual([]);
    expect(spec.spots).toEqual(marks);
    expect(spec.piers).toEqual(base.piers);
    expect(spec.bounds.x0).toBeLessThanOrEqual(-1750);
    expect(spec.spots[0].lowLevel).toBeUndefined();
  });
});
