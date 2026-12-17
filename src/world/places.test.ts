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
  pierEnds,
  toGamePlaces,
  validatePlaces,
  type Places,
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
  it('연습 바다는 시안과 같은 자리: 출발 (400, −859) 남쪽, 선착장 −1150…−900, 부표 (150, −860)', () => {
    expect(practice.start).toEqual({ x: 400, z: -859, heading: 180 });
    const e = pierEnds(practice.piers[0]);
    expect([e.z0, e.z1]).toEqual([-1150, -900]);
    expect(practice.viewpoints[0]).toMatchObject({ x: 150, z: -860 });
  });
});

describe('대이작도 권역의 장소(윤곽의 높이 지형으로 확인)', () => {
  const HW = 4.03; // 사리 만조
  const LW = -4.03; // 사리 간조
  const DRAFT = 0.7;

  it('이름이 있는 선착장 넷, 관측 지점 셋, 이름표 열(섬 아홉 + 풀등)', () => {
    expect(ijak.piers.map((p) => p.name)).toEqual(['대이작 선착장', '큰풀안 부두', '소이작 선착장', '승봉도 선착장']);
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
    const owner: Record<string, string> = { 'ijak-pier': 'daeijakdo', 'keunpulan-pier': 'daeijakdo', 'soijak-pier': 'soijakdo', 'seungbong-pier': 'seungbongdo' };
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
    // 큰풀안 부두 끝에서 100~500 m 떨어진 앞바다
    const kp = ijak.piers.find((p) => p.id === 'keunpulan-pier')!;
    const e = pierEnds(kp);
    const dist = Math.hypot(s.x - e.x1, s.z - e.z1);
    expect(dist).toBeGreaterThanOrEqual(90);
    expect(dist).toBeLessThanOrEqual(520);
  });

  it('큰풀안 앞 관측 부표: 깊은 곳에서 풀등이 보인다', () => {
    const v = ijak.viewpoints.find((q) => q.id === 'buoy-keunpulan')!;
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
    expect(near(pier('keunpulan-pier').x, pier('keunpulan-pier').z)).toBe('daeijak');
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
