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

describe('대이작도 권역 윤곽(AI가 그린 닮게 만든 모형)', () => {
  it('윤곽 파일 형식 검사를 통과한다', () => {
    expect(validateOutline(outline)).toEqual([]);
  });

  it('섬 네 개(대이작도, 소이작도, 승봉도, 목섬)와 모래톱 둘(풀등, 목섬 바닷길)', () => {
    expect(outline.islands.length).toBeGreaterThanOrEqual(4);
    for (const n of ['대이작도', '소이작도', '승봉도', '목섬']) expect(outline.islands.some((i) => i.name === n)).toBe(true);
    expect(outline.sandbars.map((s) => s.name).sort()).toEqual(['목섬 바닷길', '풀등']);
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

  it('위치 관계: 소이작도는 대이작도 서북쪽, 승봉도는 동쪽, 풀등은 남쪽', () => {
    const d = centroid(isl('대이작도').outline);
    const s = centroid(isl('소이작도').outline);
    const u = centroid(isl('승봉도').outline);
    const m = centroid(isl('목섬').outline);
    const p = bar('풀등');
    expect(s[0]).toBeLessThan(d[0] - 1500);
    expect(s[1]).toBeLessThan(d[1]);
    expect(u[0]).toBeGreaterThan(d[0] + 2000);
    expect(m[1]).toBeLessThan(centroid(isl('승봉도').outline)[1]); // 목섬은 승봉도 북쪽 바다
    const dMaxZ = Math.max(...isl('대이작도').outline.map((q) => q[1]));
    expect(p.cz - p.rz).toBeGreaterThan(dMaxZ); // 풀등은 대이작도 해안보다 남쪽
    expect(Math.abs(p.cx - d[0])).toBeLessThan(900);
  });

  it('섬 사이 거리: 소이작–대이작 해협 약 0.2~0.35 km, 대이작–승봉 약 1 km, 풀등까지 약 0.5 km', () => {
    expect(gap(isl('소이작도'), isl('대이작도'))).toBeGreaterThan(200);
    expect(gap(isl('소이작도'), isl('대이작도'))).toBeLessThan(350);
    expect(gap(isl('대이작도'), isl('승봉도'))).toBeGreaterThan(800);
    expect(gap(isl('대이작도'), isl('승봉도'))).toBeLessThan(1300);
    // 목섬 바닷길이 섬의 완만한 해변 비탈에 묻히지 않도록 해변과 목섬 사이를 150 m 넘게 둔다
    expect(gap(isl('승봉도'), isl('목섬'))).toBeGreaterThan(150);
    expect(gap(isl('승봉도'), isl('목섬'))).toBeLessThan(300);
    const p = bar('풀등');
    const toCoast = Math.abs(signedDistance(isl('대이작도').outline, p.cx, p.cz - p.rz));
    expect(toCoast).toBeGreaterThan(400);
    expect(toCoast).toBeLessThan(700);
  });

  it('섬 넓이는 공개 설명의 값과 크게 다르지 않다(대이작 2.57, 소이작 1.45, 승봉 약 2.4 ㎢)', () => {
    expect(area(isl('대이작도').outline)).toBeGreaterThan(2.0);
    expect(area(isl('대이작도').outline)).toBeLessThan(3.2);
    expect(area(isl('소이작도').outline)).toBeGreaterThan(1.0);
    expect(area(isl('소이작도').outline)).toBeLessThan(1.9);
    expect(area(isl('승봉도').outline)).toBeGreaterThan(1.7);
    expect(area(isl('승봉도').outline)).toBeLessThan(3.0);
  });

  it('섬 안쪽은 사리 만조(약 +4 m)에도 잠기지 않고, 산은 100 m를 넘지 않는다', () => {
    for (const name of ['대이작도', '소이작도', '승봉도']) {
      const i = isl(name);
      // 해안에서 안쪽으로 150 m 이상 들어간 점들을 모아 가장 낮은 곳을 본다
      const [cx, cz] = centroid(i.outline);
      let lowest = Infinity;
      for (let a = 0; a < 360; a += 15) {
        for (let r = 0; r <= 500; r += 50) {
          const x = cx + r * Math.cos((a * Math.PI) / 180);
          const z = cz + r * Math.sin((a * Math.PI) / 180);
          if (signedDistance(i.outline, x, z) > 150) lowest = Math.min(lowest, heightAt(outline, x, z));
        }
      }
      expect(lowest, `${name} 안쪽 가장 낮은 곳`).toBeGreaterThan(4.2);
      expect(Math.max(...i.peaks.map((p) => p.height))).toBeLessThan(100);
    }
  });

  it('물때에 따라 풀등이 드러나고 잠긴다(사리 썰물 −4 m, 사리 만조 +4 m)', () => {
    const p = bar('풀등');
    const top = heightAt(outline, p.cx, p.cz);
    expect(top).toBeGreaterThan(-4.03 + 0.5); // 사리 썰물에 드러남
    expect(top).toBeLessThan(0); // 만조에 잠김
    const m = bar('목섬 바닷길');
    expect(Math.abs(heightAt(outline, m.cx, m.cz) - m.crest)).toBeLessThan(0.4);
  });

  it('윤곽 파일에 실제 위도·경도를 넣지 않았다', () => {
    const txt = readFileSync('assets/terrain/ijak.outline.json', 'utf8');
    expect(txt).not.toMatch(/위도|경도|latitude|longitude|"lat"|"lng"|"lon"/i);
  });
});

describe('만들어 둔 높이 지형(public/terrain/ijak.*)', () => {
  const meta = JSON.parse(readFileSync('public/terrain/ijak.json', 'utf8')) as HeightfieldMeta;
  const raw = readFileSync('public/terrain/ijak.u16');
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));

  it('윤곽에서 만든 것과 같다(윤곽을 고치고 terrain:build를 잊지 않았는지)', () => {
    const n = meta.n;
    const fresh = buildGrid(outline, 33, meta.scale); // 33×33 표본
    const L = meta.size;
    for (const [i, j] of [[0, 0], [8, 12], [16, 16], [20, 9], [32, 32], [14, 21], [25, 18]]) {
      const x = -L / 2 + (i * L) / 32;
      const z = -L / 2 + (j * L) / 32;
      expect(hf.heightAt(x, z)).toBeCloseTo(fresh[j * 33 + i], 1);
    }
    expect(n).toBe(512);
    expect(meta.realSize).toBe(outline.size);
  });

  it('메타의 모래톱 목록에 풀등이 있고 꼭대기가 윤곽과 같다', () => {
    const bars = meta.sandbars ?? [];
    const p = bars.find((b) => b.name === '풀등');
    expect(p).toBeDefined();
    expect(p!.crest).toBe(bar('풀등').crest);
    expect(Math.abs(hf.heightAt(p!.x, p!.z) - p!.crest)).toBeLessThan(0.5);
  });

  it('배포 파일에 실제 날짜가 들어 있지 않다(AGENT_RULES 10)', () => {
    expect(JSON.stringify(meta)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
