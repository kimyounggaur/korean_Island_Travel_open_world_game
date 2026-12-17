import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { validateOutline, type Island, type Outline, type Vec2 } from './outline';
import { buildGrid, heightAt, signedDistance } from './terrain-gen';

const outline = JSON.parse(readFileSync('assets/terrain/ijak.outline.json', 'utf8')) as Outline;

const area = (poly: Vec2[]) => {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(s) / 2 / 1e6; // ㎢
};
const centroid = (poly: Vec2[]): Vec2 => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
const isl = (name: string): Island => {
  const f = outline.islands.find((i) => i.name === name);
  if (!f) throw new Error(`섬 ${name}이 없습니다`);
  return f;
};
const gap = (a: Island, b: Island) => {
  let best = Infinity;
  for (const p of a.outline) best = Math.min(best, Math.abs(signedDistance(b.outline, p[0], p[1])));
  for (const p of b.outline) best = Math.min(best, Math.abs(signedDistance(a.outline, p[0], p[1])));
  return best;
};
const bar = (name: string) => {
  const f = outline.sandbars.find((s) => s.name === name);
  if (!f) throw new Error(`모래톱 ${name}이 없습니다`);
  return f;
};
/** 모래톱 가장자리(타원 둘레) 위의 점들 */
const edgeOf = (name: string, k = 72): Vec2[] => {
  const b = bar(name);
  const a = (b.rotDeg * Math.PI) / 180;
  return Array.from({ length: k }, (_, i) => {
    const t = (i / k) * Math.PI * 2;
    const lx = b.rx * Math.cos(t);
    const lz = b.rz * Math.sin(t);
    return [b.cx + lx * Math.cos(a) - lz * Math.sin(a), b.cz + lx * Math.sin(a) + lz * Math.cos(a)] as Vec2;
  });
};
/** 모래톱 가장자리에서 섬 해안까지의 가장 짧은 거리(m). 가장자리가 섬 안으로 들어가면 음수 */
const barToIsland = (barName: string, island: Island) => Math.min(...edgeOf(barName).map((p) => -signedDistance(island.outline, p[0], p[1])));

const BIG_THREE = ['대이작도', '소이작도', '승봉도'];
const VIEW_ONLY = ['사승봉도', '상공경도', '금도', '하공경도', '벌안(벌도)'];

describe('대이작도 권역 윤곽(코페르니쿠스 지형에서 딴 윤곽, 목섬·바닷길·풀등은 규칙으로 놓은 모형)', () => {
  it('윤곽 파일 형식 검사를 통과하고 권역은 한 변 12 km다', () => {
    expect(validateOutline(outline)).toEqual([]);
    expect(outline.size).toBe(12000);
  });

  it('섬 아홉 개(대이작도, 소이작도, 승봉도, 목섬, 바다에서 보는 섬 다섯)와 모래톱 둘(풀등, 목섬 바닷길)', () => {
    expect(outline.islands.map((i) => i.name)).toEqual(['대이작도', '소이작도', '승봉도', '목섬', ...VIEW_ONLY]);
    expect(outline.sandbars.map((s) => s.name).sort()).toEqual(['목섬 바닷길', '풀등']);
    expect(new Set([...outline.islands.map((i) => i.id), ...outline.sandbars.map((s) => s.id)]).size).toBe(11);
  });

  it('출처 문구: 코페르니쿠스 지형에서 따서 사람이 다듬음 + 저작권 표시', () => {
    expect(outline.notes).toContain('코페르니쿠스 지형에서 따서 사람이 다듬음');
    expect(outline.notes).toContain('Copernicus WorldDEM-30');
    expect(outline.notes).toContain('DLR e.V.');
    expect(outline.notes).toContain('Airbus Defence and Space');
  });

  it('풀등 꼭대기는 −3~−1 m, 목섬 바닷길은 풀등보다 높고 물 위로는 나오지 않는다', () => {
    const p = bar('풀등');
    expect(p.crest).toBeGreaterThanOrEqual(-3);
    expect(p.crest).toBeLessThanOrEqual(-1);
    const m = bar('목섬 바닷길');
    expect(m.crest).toBeGreaterThan(p.crest);
    expect(m.crest).toBeLessThan(0);
  });

  it('풀등 크기는 동서 약 3.6 km, 남북 약 1.2 km', () => {
    const p = bar('풀등');
    expect(p.rx * 2).toBeGreaterThan(3300);
    expect(p.rx * 2).toBeLessThan(3900);
    expect(p.rz * 2).toBeGreaterThan(1000);
    expect(p.rz * 2).toBeLessThan(1400);
  });

  it('위치 관계: 소이작도는 대이작도 서북쪽, 승봉도는 동쪽, 목섬은 승봉도 남동쪽', () => {
    const d = centroid(isl('대이작도').outline);
    const s = centroid(isl('소이작도').outline);
    const u = centroid(isl('승봉도').outline);
    const m = centroid(isl('목섬').outline);
    expect(s[0]).toBeLessThan(d[0] - 1500);
    expect(s[1]).toBeLessThan(d[1]);
    expect(u[0]).toBeGreaterThan(d[0] + 2000);
    expect(m[0]).toBeGreaterThan(u[0]); // 승봉도 중심보다 동쪽
    expect(m[1]).toBeGreaterThan(u[1]); // 승봉도 중심보다 남쪽
    // 목섬은 승봉도의 어느 해안점보다 남쪽이 아니라, 해안 바깥 바다에 있다
    expect(signedDistance(isl('승봉도').outline, m[0], m[1])).toBeLessThan(-100);
  });

  it('바다에서 보는 섬 다섯은 큰 섬들과 떨어져 있고 서로 겹치지 않는다', () => {
    const d = centroid(isl('대이작도').outline);
    expect(centroid(isl('사승봉도').outline)[1]).toBeGreaterThan(d[1] + 2000); // 대이작도 남쪽
    expect(centroid(isl('벌안(벌도)').outline)[0]).toBeLessThan(centroid(isl('소이작도').outline)[0]); // 소이작도 서쪽 끝
    for (const n of VIEW_ONLY) {
      expect(isl(n).peaks.length).toBeGreaterThan(0);
      for (const m of outline.islands) if (m.name !== n) expect(gap(isl(n), m), `${n}–${m.name}`).toBeGreaterThan(100);
    }
  });

  it('섬 사이 거리: 소이작–대이작 해협 약 0.2~0.35 km, 대이작–승봉 약 1 km, 목섬은 승봉도에서 약 0.2 km', () => {
    expect(gap(isl('소이작도'), isl('대이작도'))).toBeGreaterThan(200);
    expect(gap(isl('소이작도'), isl('대이작도'))).toBeLessThan(350);
    expect(gap(isl('대이작도'), isl('승봉도'))).toBeGreaterThan(800);
    expect(gap(isl('대이작도'), isl('승봉도'))).toBeLessThan(1300);
    // 목섬 바닷길이 섬의 완만한 해변 비탈에 묻히지 않도록 해변과 목섬 사이를 150 m 넘게 둔다
    expect(gap(isl('승봉도'), isl('목섬'))).toBeGreaterThan(150);
    expect(gap(isl('승봉도'), isl('목섬'))).toBeLessThan(300);
  });

  it('풀등은 대이작도와 사승봉도 사이에 있고, 둘에서 약 0.5 km 떨어지며 어느 섬과도 겹치지 않는다', () => {
    const toD = barToIsland('풀등', isl('대이작도'));
    const toS = barToIsland('풀등', isl('사승봉도'));
    expect(toD).toBeGreaterThan(350);
    expect(toD).toBeLessThan(800);
    expect(toS).toBeGreaterThan(350);
    expect(toS).toBeLessThan(800);
    // 가장 가까운 섬 둘이 바로 대이작도와 사승봉도다
    for (const m of outline.islands) {
      if (['대이작도', '사승봉도'].includes(m.name)) continue;
      expect(barToIsland('풀등', m), `풀등–${m.name}`).toBeGreaterThan(Math.max(toD, toS));
    }
    // 대이작도 남쪽이고, 사승봉도 서쪽이다
    const p = bar('풀등');
    expect(p.cz).toBeGreaterThan(centroid(isl('대이작도').outline)[1]);
    expect(p.cx).toBeLessThan(centroid(isl('사승봉도').outline)[0]);
  });

  it('섬 넓이는 공개 설명의 값과 크게 다르지 않다(대이작 2.57, 소이작 1.45, 승봉 약 2.4 ㎢)', () => {
    expect(area(isl('대이작도').outline)).toBeGreaterThan(2.3);
    expect(area(isl('대이작도').outline)).toBeLessThan(3.2);
    expect(area(isl('소이작도').outline)).toBeGreaterThan(1.3);
    expect(area(isl('소이작도').outline)).toBeLessThan(1.9);
    expect(area(isl('승봉도').outline)).toBeGreaterThan(1.7);
    expect(area(isl('승봉도').outline)).toBeLessThan(3.0);
    // 작은 섬들은 0.02 ~ 0.6 ㎢ 사이(실제 자료에서 딴 크기)
    for (const n of VIEW_ONLY) {
      expect(area(isl(n).outline), n).toBeGreaterThan(0.02);
      expect(area(isl(n).outline), n).toBeLessThan(0.6);
    }
  });

  it('섬 안쪽은 사리 만조(약 +4 m)에도 잠기지 않고, 산은 100 m를 넘지 않는다', () => {
    for (const name of BIG_THREE) {
      const i = isl(name);
      // 해안에서 안쪽으로 150 m 이상 들어간 자리들을 100 m 격자로 훑어 가장 낮은 곳을 본다
      const xs = i.outline.map((q) => q[0]);
      const zs = i.outline.map((q) => q[1]);
      let lowest = Infinity;
      let n = 0;
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 100)
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += 100)
          if (signedDistance(i.outline, x, z) > 150) {
            lowest = Math.min(lowest, heightAt(outline, x, z));
            n++;
          }
      expect(n, `${name} 안쪽 표본 수`).toBeGreaterThan(50);
      expect(lowest, `${name} 안쪽 가장 낮은 곳`).toBeGreaterThan(4.2);
      expect(Math.max(...i.peaks.map((p) => p.height))).toBeLessThan(100);
    }
    for (const i of outline.islands) expect(Math.max(...i.peaks.map((p) => p.height))).toBeLessThan(100);
  });

  it('물때에 따라 풀등이 드러나고 잠긴다(사리 썰물 −4 m, 사리 만조 +4 m)', () => {
    const p = bar('풀등');
    const top = heightAt(outline, p.cx, p.cz);
    expect(top).toBeGreaterThan(-4.03 + 0.5); // 사리 썰물에 드러남
    expect(top).toBeLessThan(0); // 만조에 잠김
  });

  it('목섬 바닷길은 승봉도 해안에서 목섬까지 이어지고, 한가운데가 꼭대기 높이에 가깝다', () => {
    const m = bar('목섬 바닷길');
    // 타원 가운데는 승봉도 쪽 해변 비탈이 조금 올려 주므로 꼭대기보다 0.6 m까지 높을 수 있다. 길 축에서 가장 낮은 곳은 꼭대기 값과 0.4 m 안이다
    const centreH = heightAt(outline, m.cx, m.cz);
    expect(centreH).toBeGreaterThan(m.crest - 0.4);
    expect(centreH).toBeLessThan(m.crest + 0.6);
    // 길 축에서 두 해안으로부터 20 m 넘게 바다 쪽으로 떨어진 구간은 땅과 땅 사이의 낮은 길이다. 가장 낮은 곳은 −1.2 ~ −0.3 m라서,
    // 사리 썰물(−4 m)과 부두치 해변 관측 기준(−0.9 m)에서는 마른 길이 되고 평소 만조(+1.5 m)에는 잠긴다.
    const a = (m.rotDeg * Math.PI) / 180;
    const hs: number[] = [];
    for (let t = -m.rx; t <= m.rx; t += 10) {
      const x = m.cx + t * Math.cos(a);
      const z = m.cz + t * Math.sin(a);
      if (signedDistance(isl('승봉도').outline, x, z) < -20 && signedDistance(isl('목섬').outline, x, z) < -20) hs.push(heightAt(outline, x, z));
    }
    expect(hs.length, '두 해안 사이 구간의 표본(10 m 간격)').toBeGreaterThanOrEqual(12);
    expect(Math.min(...hs)).toBeGreaterThan(-1.2);
    expect(Math.min(...hs)).toBeLessThan(-0.3);
    expect(Math.abs(Math.min(...hs) - m.crest)).toBeLessThan(0.4);
    expect(Math.max(...hs)).toBeLessThan(3.2);
    expect(hs.filter((h) => h < 0).length, '물 아래로 내려가는 구간').toBeGreaterThanOrEqual(6);
    // 양쪽 끝은 땅이다: 승봉도 쪽은 해안 안, 목섬 쪽은 목섬 해안 근처
    const ends = [-1, 1].map((s) => [m.cx + s * m.rx * Math.cos(a), m.cz + s * m.rx * Math.sin(a)] as Vec2);
    const insideSeungbong = ends.filter((e) => signedDistance(isl('승봉도').outline, e[0], e[1]) > 0);
    expect(insideSeungbong).toHaveLength(1);
    const other = ends.find((e) => e !== insideSeungbong[0])!;
    expect(Math.abs(signedDistance(isl('목섬').outline, other[0], other[1]))).toBeLessThan(80);
  });

  it('공식 대표점(해도 자리)이 새 윤곽 안에 있다: 지형 자료와 해도가 같은 틀에 있다는 뜻', () => {
    const chart = JSON.parse(readFileSync('src/data/incheon-chart.json', 'utf8')) as { islands: { id: string; x: number; z: number }[] };
    const at = (id: string): Vec2 => {
      const c = chart.islands.find((q) => q.id === id);
      if (!c) throw new Error(`해도에 ${id}가 없습니다`);
      return [c.x * 4, c.z * 4]; // 게임 m → 실제 m(배율 0.25)
    };
    // 큰 세 섬의 대표점은 윤곽 안쪽(해안에서 20 m 넘게 들어간 곳)에 있다
    expect(signedDistance(isl('대이작도').outline, ...at('287201019'))).toBeGreaterThan(20);
    expect(signedDistance(isl('소이작도').outline, ...at('287201020'))).toBeGreaterThan(20);
    expect(signedDistance(isl('승봉도').outline, ...at('287201021'))).toBeGreaterThan(20);
    // 바다에서 보는 섬 다섯의 대표점은 윤곽 안이거나 바로 곁(120 m 안)
    for (const [id, name] of [
      ['인천-옹진-09-21', '사승봉도'],
      ['인천-옹진-09-20', '상공경도'],
      ['인천-옹진-09-19', '금도'],
      ['인천-옹진-09-22', '하공경도'],
      ['인천-옹진-09-17', '벌안(벌도)'],
    ] as const)
      expect(signedDistance(isl(name).outline, ...at(id)), name).toBeGreaterThan(-120);
    // 목섬은 규칙으로 놓은 것이라, 대표점에서 250 m 안에 있으면 된다
    const rep = at('인천-옹진-26-05');
    const c = centroid(isl('목섬').outline);
    expect(Math.hypot(c[0] - rep[0], c[1] - rep[1])).toBeLessThan(250);
  });

  it('윤곽 파일에 실제 위도·경도를 넣지 않았다', () => {
    const txt = readFileSync('assets/terrain/ijak.outline.json', 'utf8');
    // '상공경도·하공경도'의 '경도'는 섬 이름이라 앞에 한글이 붙은 것은 건너뛴다
    expect(txt).not.toMatch(/(?<![가-힣])(위도|경도)|latitude|longitude|"lat"|"lng"|"lon"/i);
    expect(txt).not.toMatch(/\d{4}-\d{2}-\d{2}/); // 실제 날짜도 없다
  });
});

describe('만들어 둔 높이 지형(public/terrain/ijak.*)', () => {
  const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
  const raw = readFileSync('public/terrain/ijak.u16');
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));

  it('윤곽에서 만든 것과 같다(윤곽을 고치고 terrain:build를 잊지 않았는지)', () => {
    const fresh = buildGrid(outline, 33, meta.scale); // 33×33 표본
    const L = meta.size;
    // 파일은 512×512 격자(칸 5.9 m)라 33×33 표본 자리에서는 칸 사이를 이은 값이다: 거의 같으면 된다(윤곽이 달라지면 몇 m씩 어긋난다)
    for (const [i, j] of [[0, 0], [8, 12], [16, 16], [20, 9], [32, 32], [14, 21], [25, 18], [5, 6], [27, 22]]) {
      const x = -L / 2 + (i * L) / 32;
      const z = -L / 2 + (j * L) / 32;
      expect(Math.abs(hf.heightAt(x, z) - fresh[j * 33 + i]), `표본 ${i},${j}`).toBeLessThan(0.2);
    }
    // 섬 안쪽 한 자리씩(해안에서 150 m 넘게 들어간 무게중심): 윤곽이 바뀌면 여기서 바로 어긋난다
    for (const i of outline.islands) {
      const [cx, cz] = centroid(i.outline);
      if (signedDistance(i.outline, cx, cz) < 150) continue;
      expect(Math.abs(hf.heightAt(cx * meta.scale, cz * meta.scale) - heightAt(outline, cx, cz)), i.name).toBeLessThan(0.4);
    }
    expect(meta.n).toBe(512); // 칸 수는 옛 모델과 같다(삼각형 약 13.9만 개: src/render/coastal-grid.test.ts의 15만 개 한도 안)
    expect(meta.realSize).toBe(outline.size);
    expect(meta.size).toBe(3000);
    expect(meta.scale).toBe(0.25);
  });

  it('메타의 모래톱 목록에 풀등이 있고 꼭대기가 윤곽과 같다', () => {
    const bars = meta.sandbars ?? [];
    const p = bars.find((b) => b.name === '풀등');
    expect(p).toBeDefined();
    expect(p!.crest).toBe(bar('풀등').crest);
    expect(Math.abs(hf.heightAt(p!.x, p!.z) - p!.crest)).toBeLessThan(0.5);
    const m = bars.find((b) => b.name === '목섬 바닷길');
    expect(m).toBeDefined();
    expect(m!.crest).toBe(bar('목섬 바닷길').crest);
  });

  it('배포 파일에 실제 날짜가 들어 있지 않다(AGENT_RULES 10)', () => {
    expect(JSON.stringify(meta)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
