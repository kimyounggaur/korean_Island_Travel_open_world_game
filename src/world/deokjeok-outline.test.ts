import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAFT, findDry, isGrounded, newBoat, stepBoat } from '../play/boat';
import { moveVector, stepWalk, WALK } from '../play/walk';
import { decodeU16, Heightfield, type HeightfieldMeta } from './heightfield';
import { validateOutline, type Island, type Outline, type Vec2 } from './outline';
import { buildGrid, heightAt, signedDistance } from './terrain-gen';

const outline = JSON.parse(readFileSync('assets/terrain/deokjeok.outline.json', 'utf8')) as Outline;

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

const NAMES = ['덕적도', '소야도', '문갑도', '선미도', '먹도'];

describe('덕적도 권역 윤곽(코페르니쿠스 지형에서 딴 윤곽, 사람이 다듬기 전의 첫 윤곽)', () => {
  it('윤곽 파일 형식 검사를 통과하고 권역은 한 변 16 km다', () => {
    expect(validateOutline(outline)).toEqual([]);
    expect(outline.size).toBe(16000);
    expect(outline.name).toBe('덕적도 권역');
  });

  it('섬 다섯 개(덕적도, 소야도, 문갑도, 선미도, 먹도)가 있고 모래톱·바닷길은 아직 없다(R-4에서 사람이 사실을 확인한 뒤 만든다)', () => {
    expect(outline.islands.map((i) => i.name)).toEqual(NAMES);
    expect(new Set(outline.islands.map((i) => i.id)).size).toBe(5);
    expect(outline.sandbars).toEqual([]);
  });

  it('출처 문구: 코페르니쿠스 지형에서 따서 사람이 다듬음 + 저작권 표시', () => {
    expect(outline.notes).toContain('코페르니쿠스 지형에서 따서 사람이 다듬음');
    expect(outline.notes).toContain('Copernicus WorldDEM-30');
    expect(outline.notes).toContain('DLR e.V.');
    expect(outline.notes).toContain('Airbus Defence and Space');
  });

  it('위치 관계: 소야도는 덕적도 동쪽, 문갑도는 남쪽, 선미도는 북서쪽, 먹도는 덕적도 남쪽 바다의 작은 섬', () => {
    const d = centroid(isl('덕적도').outline);
    const s = centroid(isl('소야도').outline);
    const m = centroid(isl('문갑도').outline);
    const n = centroid(isl('선미도').outline);
    const k = centroid(isl('먹도').outline);
    expect(s[0]).toBeGreaterThan(d[0] + 3500); // 소야도: 동쪽
    expect(Math.abs(s[1] - d[1])).toBeLessThan(4000);
    expect(m[1]).toBeGreaterThan(d[1] + 5000); // 문갑도: 남쪽
    expect(n[0]).toBeLessThan(d[0] - 2000); // 선미도: 북서쪽
    expect(n[1]).toBeLessThan(d[1] - 4000);
    expect(k[1]).toBeGreaterThan(d[1] + 3000); // 먹도: 덕적도 남쪽 바다
    expect(signedDistance(isl('덕적도').outline, k[0], k[1])).toBeLessThan(-500);
  });

  it('섬 사이 거리: 덕적도–소야도 해협 약 0.4 km, 덕적도–선미도 약 0.4 km, 나머지는 서로 100 m 넘게 떨어져 있다', () => {
    expect(gap(isl('덕적도'), isl('소야도'))).toBeGreaterThan(350);
    expect(gap(isl('덕적도'), isl('소야도'))).toBeLessThan(550);
    expect(gap(isl('덕적도'), isl('선미도'))).toBeGreaterThan(350);
    expect(gap(isl('덕적도'), isl('선미도'))).toBeLessThan(550);
    for (let a = 0; a < NAMES.length; a++)
      for (let b = a + 1; b < NAMES.length; b++) expect(gap(isl(NAMES[a]), isl(NAMES[b])), `${NAMES[a]}–${NAMES[b]}`).toBeGreaterThan(100);
  });

  it('섬 넓이는 공개 설명의 값과 크게 다르지 않다(덕적도 22.97, 소야도 3.04 ㎢)', () => {
    expect(area(isl('덕적도').outline)).toBeGreaterThan(20.5);
    expect(area(isl('덕적도').outline)).toBeLessThan(24.5);
    expect(area(isl('소야도').outline)).toBeGreaterThan(2.7);
    expect(area(isl('소야도').outline)).toBeLessThan(3.5);
    // 문갑도·선미도·먹도는 지형 자료에서 딴 크기
    expect(area(isl('문갑도').outline)).toBeGreaterThan(3.2);
    expect(area(isl('문갑도').outline)).toBeLessThan(4.3);
    expect(area(isl('선미도').outline)).toBeGreaterThan(1.3);
    expect(area(isl('선미도').outline)).toBeLessThan(2.0);
    expect(area(isl('먹도').outline)).toBeGreaterThan(0.15);
    expect(area(isl('먹도').outline)).toBeLessThan(0.4);
  });

  it('섬 안쪽은 사리 만조(약 +4 m)에도 잠기지 않고, 산은 100 m를 넘지 않는다', () => {
    for (const name of NAMES) {
      const i = isl(name);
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
      expect(n, `${name} 안쪽 표본 수`).toBeGreaterThanOrEqual(name === '먹도' ? 1 : 10);
      expect(lowest, `${name} 안쪽 가장 낮은 곳`).toBeGreaterThan(4.2);
      expect(Math.max(...i.peaks.map((p) => p.height)), name).toBeLessThan(100);
      expect(i.peaks.length, name).toBeGreaterThan(0);
    }
  });

  it('섬마다 봉우리가 자기 윤곽 안에 있다', () => {
    for (const i of outline.islands) for (const p of i.peaks) expect(signedDistance(i.outline, p.x, p.z), `${i.name} 봉우리`).toBeGreaterThan(0);
  });

  it('공식 대표점(해도 자리)이 있는 선미도·먹도는 새 윤곽 안에 든다: 지형 자료와 해도가 같은 틀에 있다는 뜻', () => {
    const chart = JSON.parse(readFileSync('src/data/incheon-chart.json', 'utf8')) as { islands: { id: string; x: number; z: number }[] };
    // 해도의 틀은 대이작도 권역 원점 기준이다. 덕적도 권역 원점은 거기서 서쪽 11,800 m·북쪽 6,500 m(실제)에 있다.
    const at = (id: string): Vec2 => {
      const c = chart.islands.find((q) => q.id === id);
      if (!c) throw new Error(`해도에 ${id}가 없습니다`);
      return [c.x * 4 + 11800, c.z * 4 + 6500];
    };
    expect(signedDistance(isl('선미도').outline, ...at('인천-옹진-10-14'))).toBeGreaterThan(20);
    expect(signedDistance(isl('먹도').outline, ...at('인천-옹진-09-16'))).toBeGreaterThan(20);
  });

  it('윤곽 파일에 실제 위도·경도나 실제 날짜를 넣지 않았다', () => {
    const txt = readFileSync('assets/terrain/deokjeok.outline.json', 'utf8');
    expect(txt).not.toMatch(/(?<![가-힣])(위도|경도)|latitude|longitude|"lat"|"lng"|"lon"/i);
    expect(txt).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe('만들어 둔 높이 지형(public/terrain/deokjeok.*)', () => {
  const meta = JSON.parse(readFileSync('public/terrain/deokjeok.json', 'utf8')) as HeightfieldMeta;
  const raw = readFileSync('public/terrain/deokjeok.u16');
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const hf = new Heightfield(meta, decodeU16(u16, meta.hmin, meta.hmax));

  it('윤곽에서 만든 것과 같다(윤곽을 고치고 terrain:build를 잊지 않았는지)', () => {
    const fresh = buildGrid(outline, 33, meta.scale);
    const L = meta.size;
    for (const [i, j] of [[0, 0], [8, 12], [16, 16], [20, 9], [32, 32], [14, 21], [25, 18], [5, 6], [27, 22], [10, 4], [22, 26]]) {
      const x = -L / 2 + (i * L) / 32;
      const z = -L / 2 + (j * L) / 32;
      expect(Math.abs(hf.heightAt(x, z) - fresh[j * 33 + i]), `표본 ${i},${j}`).toBeLessThan(0.3);
    }
    for (const i of outline.islands) {
      const p = i.peaks[0];
      // 파일은 칸 간격 7.8 m의 격자라 뾰족한 꼭대기는 2 m쯤 깎일 수 있다
      expect(Math.abs(hf.heightAt(p.x * meta.scale, p.z * meta.scale) - heightAt(outline, p.x, p.z)), `${i.name} 봉우리`).toBeLessThan(3);
    }
    expect(meta.n).toBe(512);
    expect(meta.realSize).toBe(outline.size);
    expect(meta.size).toBe(4000);
    expect(meta.scale).toBe(0.25);
    expect(meta.name).toBe(outline.name);
  });

  it('메타의 모래톱 목록이 윤곽과 같다(지금은 둘 다 비어 있다)', () => {
    expect(meta.sandbars ?? []).toHaveLength(outline.sandbars.length);
  });

  it('배포 파일에 실제 날짜가 들어 있지 않다(AGENT_RULES 10)', () => {
    expect(JSON.stringify(meta)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  // ───────────── 배와 걷기 ─────────────
  const STEP = 10;
  const N = Math.round(meta.size / STEP) + 1;
  const at = (i: number) => -meta.size / 2 + i * STEP;
  const depthFn = (tide: number) => (x: number, z: number) => tide - hf.heightAt(x, z);

  /** 이웃 8칸으로 이어지는 칸 덩어리: 번호표와 덩어리별 칸 수 */
  function components(pred: (i: number, j: number) => boolean): { label: Int32Array; sizes: number[] } {
    const label = new Int32Array(N * N).fill(-1);
    const sizes: number[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        if (label[j * N + i] !== -1 || !pred(i, j)) continue;
        const id = sizes.length;
        let cnt = 0;
        const stack = [j * N + i];
        label[j * N + i] = id;
        while (stack.length) {
          const c = stack.pop()!;
          cnt++;
          const ci = c % N;
          const cj = (c / N) | 0;
          for (let dj = -1; dj <= 1; dj++)
            for (let di = -1; di <= 1; di++) {
              if (!di && !dj) continue;
              const ni = ci + di;
              const nj = cj + dj;
              if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
              const k = nj * N + ni;
              if (label[k] !== -1 || !pred(ni, nj)) continue;
              label[k] = id;
              stack.push(k);
            }
        }
        sizes.push(cnt);
      }
    return { label, sizes };
  }
  const cellOf = (x: number, z: number): [number, number] => [Math.round((x + meta.size / 2) / STEP), Math.round((z + meta.size / 2) / STEP)];

  it('바다는 어느 물때에도 한 덩어리로 이어진다: 배가 어느 섬 둘레든 갈 수 있다(사리 썰물 −4 m, 보통 0 m, 사리 만조 +4 m)', () => {
    for (const tide of [-4, 0, 4]) {
      const d = depthFn(tide);
      const { sizes } = components((i, j) => d(at(i), at(j)) >= DRAFT + 0.2);
      const total = sizes.reduce((s, v) => s + v, 0);
      const biggest = Math.max(...sizes);
      expect(biggest / total, `물때 ${tide} m 바다 덩어리`).toBeGreaterThan(0.999); // 남는 것은 해변 안쪽의 작은 웅덩이뿐
      expect(biggest, `물때 ${tide} m`).toBeGreaterThan(100000);
    }
  });

  it('가장 낮은 썰물(−4 m)에도 다섯 섬은 걸어서 이어지지 않는다(덕적도–소야도 해협이 드러나지 않는다)', () => {
    const d = depthFn(-4);
    const { label, sizes } = components((i, j) => d(at(i), at(j)) < WALK.maxDepth);
    const big = sizes.map((s, k) => [s, k] as const).filter(([s]) => s > 100);
    expect(big).toHaveLength(5);
    // 섬마다 가장 안쪽 한 자리(해안에서 먼 곳)가 서로 다른 덩어리에 든다
    const ids = outline.islands.map((i) => {
      const p = i.peaks[0];
      const [ci, cj] = cellOf(p.x * meta.scale, p.z * meta.scale);
      return label[cj * N + ci];
    });
    expect(new Set(ids).size).toBe(5);
  });

  it('덕적도–소야도 해협 한가운데는 사리 썰물(−4 m)에도 물이 1.5 m 넘게 남는다', () => {
    const A = isl('덕적도');
    const B = isl('소야도');
    let best = Infinity;
    let mid: Vec2 = [0, 0];
    for (const p of A.outline)
      for (const q of B.outline) {
        const dd = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (dd < best) {
          best = dd;
          mid = [((p[0] + q[0]) / 2) * meta.scale, ((p[1] + q[1]) / 2) * meta.scale];
        }
      }
    expect(depthFn(-4)(mid[0], mid[1])).toBeGreaterThan(1.5);
    // 같은 자리가 가장 낮은 썰물에 배가 다닐 수 있는 칸 덩어리(바다 한 덩어리)에 든다
    const d = depthFn(-4);
    const { label, sizes } = components((i, j) => d(at(i), at(j)) >= DRAFT + 0.2);
    const [ci, cj] = cellOf(mid[0], mid[1]);
    expect(label[cj * N + ci]).toBe(sizes.indexOf(Math.max(...sizes)));
  });

  /** 두 섬의 해안에서 가장 가까운 두 점(실제 m)과 그 가운데(게임 m) */
  function straitOf(a: string, b: string): { pa: Vec2; pb: Vec2; gap: number; mid: Vec2 } {
    let gap = Infinity;
    let pa: Vec2 = [0, 0];
    let pb: Vec2 = [0, 0];
    for (const p of isl(a).outline)
      for (const q of isl(b).outline) {
        const dd = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (dd < gap) {
          gap = dd;
          pa = p;
          pb = q;
        }
      }
    return { pa, pb, gap, mid: [((pa[0] + pb[0]) / 2) * meta.scale, ((pa[1] + pb[1]) / 2) * meta.scale] };
  }

  it('덕적도–소야도 해협: 가장 낮은 썰물(−4.03 m)에는 배가 뜨는 폭이 좁아져(약 50 m) 곧장 가면 얕은 곳에 걸리지만, 물길은 이어져 있고, 보통 물때에는 넉넉하다', () => {
    const { pa, pb, gap, mid } = straitOf('덕적도', '소야도');
    // 가장 가까운 두 점을 잇는 선 위의 물 깊이를 훑는다(실제 3 m 간격)
    const widthAt = (tide: number, minDepth: number) => {
      const n = 140;
      let w = 0;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const dep = tide - hf.heightAt((pa[0] + (pb[0] - pa[0]) * t) * meta.scale, (pa[1] + (pb[1] - pa[1]) * t) * meta.scale);
        if (dep >= minDepth) w += gap / n;
      }
      return w;
    };
    expect(widthAt(-4.03, DRAFT)).toBeGreaterThan(30);
    expect(widthAt(-4.03, DRAFT)).toBeLessThan(100);
    expect(widthAt(-2, DRAFT)).toBeGreaterThan(100);
    expect(widthAt(0, DRAFT)).toBeGreaterThan(150);
    // 해협 둘레 1 km(게임 250 m) 안에서, 해협 한가운데에서 이어지는 배 다닐 물(수심 0.9 m 이상)이 그 둘레의 양쪽 끝까지 닿는다
    const d = depthFn(-4.03);
    const R = 250;
    const near = (i: number, j: number) => Math.hypot(at(i) - mid[0], at(j) - mid[1]) <= R;
    const { label } = components((i, j) => near(i, j) && d(at(i), at(j)) >= DRAFT + 0.2);
    const [ci, cj] = cellOf(mid[0], mid[1]);
    const id = label[cj * N + ci];
    expect(id, '해협 한가운데가 배 다닐 물').toBeGreaterThanOrEqual(0);
    const reached: Vec2[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        if (label[j * N + i] === id && Math.hypot(at(i) - mid[0], at(j) - mid[1]) > R - STEP * 1.5) reached.push([at(i), at(j)]);
    expect(reached.length, '바깥 둘레에 닿는 칸').toBeGreaterThan(1);
    let span = 0;
    for (const p of reached) for (const q of reached) span = Math.max(span, Math.hypot(p[0] - q[0], p[1] - q[1]));
    expect(span, '해협을 가로질러 양쪽 끝이 이어짐(게임 m)').toBeGreaterThan(R * 1.6);
  });

  it('배를 섬 쪽으로 곧장 몰면 해변 앞에서 튕겨 멈추고, 바닥에 얹히거나 땅 위로 올라가지 않는다', () => {
    const d = depthFn(0);
    for (const [name, sx, sz, heading] of [
      ['덕적도 서쪽', -1750, -375, Math.PI / 2], // 동쪽(+x)으로
      ['덕적도 남쪽', -300, 700, Math.PI], // 북쪽(−z)으로: h=π → 앞이 (0, −1)
      ['문갑도 북쪽', -800, 750, 0], // 남쪽(+z)으로
    ] as const) {
      expect(d(sx, sz), `${name} 출발점 깊이`).toBeGreaterThan(5);
      const b = newBoat(sx, sz, heading);
      let bounced = false;
      let minDepth = Infinity;
      for (let t = 0; t < 240 * 30; t++) {
        const r = stepBoat(b, { x: 0, y: 1 }, 1 / 30, d, meta.size / 2);
        bounced = bounced || r.bounced;
        minDepth = Math.min(minDepth, d(b.x, b.z));
      }
      expect(bounced, `${name}: 해변에서 튕김`).toBe(true);
      expect(minDepth, `${name}: 가장 얕은 곳`).toBeGreaterThanOrEqual(DRAFT - 0.05);
      expect(isGrounded(d(b.x, b.z)), `${name}: 얹히지 않음`).toBe(false);
      expect(d(b.x, b.z)).toBeGreaterThan(0);
    }
  });

  it('배에서 내리기: 해변 앞에서 가까운 마른 땅을 찾을 수 있고, 거기서 걷기가 된다', () => {
    const d = depthFn(0);
    // 덕적도 서쪽 바다에서 동쪽으로 몰아 해변 앞에 선 배
    const b = newBoat(-1750, -375, Math.PI / 2);
    for (let t = 0; t < 240 * 30; t++) stepBoat(b, { x: 0, y: 1 }, 1 / 30, d, meta.size / 2);
    const dry = findDry(d, b.x, b.z, WALK.landRange);
    expect(dry, '해변 앞에서 마른 땅까지 40 m 안').not.toBeNull();
    expect(d(dry!.x, dry!.z)).toBeLessThan(-0.06);
  });

  it('걷기: 해변에서 산꼭대기까지 걸어 올라갈 수 있고, 걷는 중 깊은 물에 막히지 않는다(덕적도·소야도)', () => {
    const d = depthFn(0);
    for (const name of ['덕적도', '소야도']) {
      const island = isl(name);
      const top = island.peaks.reduce((a, p) => (p.height > a.height ? p : a), island.peaks[0]);
      const goal: Vec2 = [top.x * meta.scale, top.z * meta.scale];
      // 해변: 그 섬 윤곽에서 봉우리와 가장 가까운 해안점 바로 안쪽(마른 땅)
      let bestD = Infinity;
      let shore: Vec2 = [0, 0];
      for (const q of island.outline) {
        const dd = Math.hypot(q[0] - top.x, q[1] - top.z);
        if (dd < bestD) {
          bestD = dd;
          shore = [q[0] * meta.scale, q[1] * meta.scale];
        }
      }
      // 마른 땅 칸(물 깊이 0.25 m 미만)만 지나는 가장 짧은 길(8방향 너비 우선)
      const dry = (i: number, j: number) => d(at(i), at(j)) < 0.25;
      const [si0, sj0] = cellOf(shore[0], shore[1]);
      let start: [number, number] | null = null;
      for (let r = 0; r < 6 && !start; r++)
        for (let dj = -r; dj <= r && !start; dj++) for (let di = -r; di <= r && !start; di++) if (dry(si0 + di, sj0 + dj)) start = [si0 + di, sj0 + dj];
      expect(start, `${name} 해변의 마른 땅`).not.toBeNull();
      const [gi, gj] = cellOf(goal[0], goal[1]);
      const prev = new Int32Array(N * N).fill(-2);
      const q: number[] = [start![1] * N + start![0]];
      prev[q[0]] = -1;
      for (let h = 0; h < q.length && prev[gj * N + gi] === -2; h++) {
        const c = q[h];
        const ci = c % N;
        const cj = (c / N) | 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ni = ci + di;
            const nj = cj + dj;
            if ((!di && !dj) || ni < 0 || nj < 0 || ni >= N || nj >= N || prev[nj * N + ni] !== -2 || !dry(ni, nj)) continue;
            prev[nj * N + ni] = c;
            q.push(nj * N + ni);
          }
      }
      expect(prev[gj * N + gi], `${name}: 해변에서 산꼭대기까지 마른 길`).not.toBe(-2);
      const path: [number, number][] = [];
      for (let c = gj * N + gi; c !== -1; c = prev[c]) path.push([at(c % N), at((c / N) | 0)]);
      path.reverse();
      // stepWalk로 길을 따라 걷는다(걸음마다 다음 칸 쪽으로)
      const p = { x: path[0][0], z: path[0][1], yaw: 0 };
      let blocked = 0;
      let steps = 0;
      for (const [wx, wz] of path.slice(1)) {
        for (let k = 0; k < 400 && Math.hypot(wx - p.x, wz - p.z) > 1; k++, steps++) {
          const dist = Math.hypot(wx - p.x, wz - p.z);
          const mv = moveVector(Math.atan2(wx - p.x, wz - p.z), { x: 0, y: 1 });
          const dt = Math.min(0.1, dist / WALK.speed);
          const r = stepWalk(p, mv, dt, d);
          if (r.blocked) blocked++;
        }
      }
      expect(blocked, `${name}: 걷다가 막힌 횟수`).toBe(0);
      expect(Math.hypot(p.x - goal[0], p.z - goal[1]), `${name}: 산꼭대기와의 거리`).toBeLessThan(15);
      expect(steps).toBeGreaterThan(30);
    }
  });

  it('걷기: 바다 쪽으로는 0.32 m보다 깊은 곳에 들어가지 못한다(물때 놓침 0.35 m보다 얕게 막힌다)', () => {
    const d = depthFn(0);
    // 덕적도 서쪽 해변 앞: 배를 몰아 해변에 세운 뒤 마른 땅에 내려, 다시 바다 쪽(서쪽)으로 걸어 본다
    const b = newBoat(-1750, -375, Math.PI / 2);
    for (let t = 0; t < 240 * 30; t++) stepBoat(b, { x: 0, y: 1 }, 1 / 30, d, meta.size / 2);
    const dry = findDry(d, b.x, b.z, WALK.landRange)!;
    const p = { x: dry.x, z: dry.z, yaw: 0 };
    let blocked = false;
    let maxDepth = -Infinity;
    for (let k = 0; k < 3000; k++) {
      const r = stepWalk(p, [-1, 0], 0.1, d); // 서쪽(바다 쪽)
      blocked = blocked || r.blocked;
      maxDepth = Math.max(maxDepth, d(p.x, p.z));
    }
    expect(blocked).toBe(true);
    expect(maxDepth).toBeLessThan(WALK.missedDepth);
  });
});
