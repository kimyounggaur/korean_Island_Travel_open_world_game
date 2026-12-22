import { expect, test, type Page } from '@playwright/test';

// 해도 '인천 전체' 보강(구상 08의 M-3): 컴퓨터·폰 세로·폰 가로 세 화면에서
// 내 표시(어떤 배율에서도 같은 크기, 지금 바다 네모와 구별), '내 위치' 글자(멀리 볼 때만), '내 위치로'와 '지금 바다로',
// 해도를 열 때 내 자리를 가운데로 맞추는 것, 확대하면 지금 바다 네모 안에 지형이 깔리고 물때를 따르는 것,
// 끄는 동안의 성긴 칠하기, 지형이 보일 때만 그려지는 지나온 길(점선), 연습 바다(네모·내 표시·지형·단추가 없음)를 본다.
// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 시각과 자리를 정해 놓고, 캔버스 픽셀과 그리기 호출을 직접 읽는다.
type View = { k: number; ox: number; oz: number };
type P2 = { x: number; z: number };
type Chart = {
  view: View;
  size: { w: number; h: number };
  terrainCell: number;
  toPx: (x: number, z: number) => [number, number];
  refresh: (now: unknown) => void;
  select: (id: string | null) => void;
};
type Iiv = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number };
  heightAt: (x: number, z: number) => number;
  startPose: { x: number; z: number; h: number };
  bar: { x: number; z: number; crest: number } | null;
  sync: () => void;
  incheon: Chart;
  mapTabs: { current: string };
  track: { size: number; segments: P2[][]; tail: P2 | null };
  play: {
    mode: 'boat' | 'walk';
    lv: number;
    at: P2;
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    boat: { x: number; z: number; h: number; v: number; push: unknown };
  };
};

/** 지금 바다 네모의 반쪽(게임 m): 지형 3000 m의 절반 */
const HALF = 1500;
/** 내 표시의 바탕 원 반지름(CSS px): 표시 크기 24 px × 0.485 */
const MARKER_R = 24 * 0.485;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url ?? '';
    if (/fonts\.(googleapis|gstatic)\.com/.test(loc) || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

async function startGame(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

async function showAll(page: Page): Promise<void> {
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incCv')).toBeVisible();
  await page.waitForFunction(() => ((window.__iiv as unknown as Iiv).incheon.size.w ?? 0) > 100);
}

async function openAll(page: Page, path = '/'): Promise<void> {
  await startGame(page, path);
  await showAll(page);
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });
const view = (page: Page): Promise<View> => page.evaluate(() => ({ ...(window.__iiv as unknown as Iiv).incheon.view }));
const terrainCell = (page: Page): Promise<number> => page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.terrainCell);

/** 시간을 멈추고 t로 옮긴다 */
async function freezeAt(page: Page, t: number): Promise<void> {
  await page.evaluate((tt) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.setT(tt);
    q.play.refresh();
  }, t);
}

/** main.ts가 0.25초마다 하는 것과 같게, 지금 놀이 상태를 '인천 전체' 해도에 알려 바로 그리게 한다 */
const pushNow = (page: Page) =>
  page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    q.incheon.refresh({ x: p.at.x, z: p.at.z, h: p.boat.h, walking: p.mode === 'walk', lv: p.lv, track: q.track });
  });

/** 배를 (x, z)에 멈춰 세우고 해도에 바로 알린다(시트가 열려 있으면 그림이 바로 바뀐다) */
async function putBoat(page: Page, x: number, z: number): Promise<void> {
  await page.evaluate(
    ([bx, bz]) => {
      const q = window.__iiv as unknown as Iiv;
      q.play.boat.x = bx;
      q.play.boat.z = bz;
      q.play.boat.v = 0;
      q.play.boat.push = null;
      q.sync();
    },
    [x, z],
  );
}

/** 캔버스 가운데에서 내 자리까지의 거리(CSS px) */
const offCentre = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const c = q.incheon;
    const [x, y] = c.toPx(q.play.at.x, q.play.at.z);
    return Math.hypot(x - c.size.w / 2, y - c.size.h / 2);
  });

/** 캔버스를 시트의 보이는 가운데로 스크롤하고, 캔버스 가운데의 화면 좌표를 돌려준다(위에 다른 것이 덮고 있으면 실패) */
async function canvasCentre(page: Page): Promise<[number, number]> {
  await page.locator('#incCv').evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = (await page.locator('#incCv').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id ?? '', [cx, cy]);
  expect(top, '캔버스 가운데를 다른 것이 덮고 있지 않다').toBe('incCv');
  return [cx, cy];
}

/**
 * 내 표시 확인. 지금 놀이 상태로 한 번 다시 그리면서, 내 표시를 그리는 원(arc) 호출을 모은다(반지름과 가운데).
 * 그리고 내 표시가 있는 그림 A와 없는 그림 B(같은 자리, 같은 입력에서 now만 뺀 것)를 견주어,
 * 내 자리 둘레 반지름 16 px 안에서 A가 B보다 더 가진 크림색(바탕 원)과 주황(고리) 픽셀 수를 돌려준다.
 * 마지막에 원래 입력으로 한 번 더 그려 둔다.
 */
function markerProbe(walking: boolean | null): { arcs: Array<{ r: number; x: number; y: number }>; at: [number, number]; creamGain: number; signalGain: number } {
  const q = window.__iiv as unknown as Iiv;
  const c = q.incheon;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const p = q.play;
  // walking을 주면 걷는 모양으로 그려 본다(놀이 상태는 바꾸지 않는다)
  const now = { x: p.at.x, z: p.at.z, h: p.boat.h, walking: walking ?? p.mode === 'walk', lv: p.lv, track: q.track };
  const proto = CanvasRenderingContext2D.prototype;
  const origArc = proto.arc;
  const dpr = Math.min(2, window.devicePixelRatio || 1); // 해도가 캔버스에 거는 기본 배율과 같게
  const all: Array<{ r: number; x: number; y: number }> = [];
  proto.arc = function (this: CanvasRenderingContext2D, x: number, y: number, r: number, s: number, e: number, ccw?: boolean) {
    if (this.canvas === cv) {
      const t = this.getTransform();
      // 내 표시는 좌표를 옮긴(translate) 뒤 (0, 0)에 그린다. 점들은 옮기지 않고 자기 좌표에 그린다
      if ((t.e !== 0 || t.f !== 0) && Math.abs(t.a - dpr) < 1e-6 && r > 5 && r < 20) all.push({ r, x: t.e / t.a, y: t.f / t.a });
    }
    return origArc.call(this, x, y, r, s, e, ccw);
  };
  const grab = (): Uint8ClampedArray => cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  let A: Uint8ClampedArray;
  let B: Uint8ClampedArray;
  try {
    c.refresh(now);
    c.select(null);
    A = grab();
  } finally {
    proto.arc = origArc;
  }
  c.refresh(null);
  c.select(null);
  B = grab();
  c.refresh(now);
  c.select(null);
  const [cx, cy] = c.toPx(p.at.x, p.at.z);
  const R = 16 * k;
  let cream = 0;
  let signal = 0;
  const count = (D: Uint8ClampedArray): { cream: number; signal: number } => {
    cream = 0;
    signal = 0;
    for (let y = Math.max(0, Math.floor(cy * k - R)); y < Math.min(cv.height, Math.ceil(cy * k + R)); y++) {
      for (let x = Math.max(0, Math.floor(cx * k - R)); x < Math.min(cv.width, Math.ceil(cx * k + R)); x++) {
        if (Math.hypot(x + 0.5 - cx * k, y + 0.5 - cy * k) > R) continue;
        const i = (y * cv.width + x) * 4;
        const r = D[i];
        const g = D[i + 1];
        const b = D[i + 2];
        if (Math.abs(r - 248) < 9 && Math.abs(g - 238) < 9 && Math.abs(b - 213) < 9) cream++; // 바탕 원(크림색 F8EED5)
        if (r > 200 && g > 70 && g < 150 && b > 30 && b < 110) signal++; // 주황 고리(FF6A3D)
      }
    }
    return { cream, signal };
  };
  const a = count(A);
  const b = count(B);
  // 내 자리에서 3 px 안에 가운데가 있는 원만 내 표시의 바탕 원으로 본다(다른 원이 우연히 섞여도 걸러 낸다)
  const arcs = all.filter((m) => Math.hypot(m.x - cx, m.y - cy) < 3);
  return { arcs, at: [cx, cy], creamGain: a.cream - b.cream, signalGain: a.signal - b.signal };
}

/** 한 번 다시 그리면서 캔버스에 그려지는 글자들을 모은다. withNow가 거짓이면 내 자리를 알리지 않고 그린다 */
function textProbe(withNow: boolean): string[] {
  const q = window.__iiv as unknown as Iiv;
  const c = q.incheon;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const p = q.play;
  const now = { x: p.at.x, z: p.at.z, h: p.boat.h, walking: p.mode === 'walk', lv: p.lv, track: q.track };
  const proto = CanvasRenderingContext2D.prototype;
  const orig = proto.fillText;
  const drawn: string[] = [];
  proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, max?: number) {
    if (this.canvas === cv) drawn.push(text);
    return max === undefined ? orig.call(this, text, x, y) : orig.call(this, text, x, y, max);
  };
  try {
    c.refresh(withNow ? now : null);
    c.select(null);
  } finally {
    proto.fillText = orig;
  }
  c.refresh(now);
  c.select(null);
  return drawn;
}

/** 한 번 다시 그리면서 지금 바다 네모의 테두리(주황갈색 strokeRect)가 몇 번 그려지는지 센다 */
function areaProbe(): number {
  const q = window.__iiv as unknown as Iiv;
  const c = q.incheon;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const p = q.play;
  const now = { x: p.at.x, z: p.at.z, h: p.boat.h, walking: p.mode === 'walk', lv: p.lv, track: q.track };
  const proto = CanvasRenderingContext2D.prototype;
  const orig = proto.strokeRect;
  let n = 0;
  proto.strokeRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    if (this.canvas === cv && String(this.strokeStyle).toLowerCase() === '#ad522c') n++;
    return orig.call(this, x, y, w, h);
  };
  try {
    c.refresh(now);
    c.select(null);
  } finally {
    proto.strokeRect = orig;
  }
  return n;
}

type RGB = readonly [number, number, number];
/** '이 바다' 해도와 같은 색칠의 색(src/ui/sea-map.ts) */
const PAL = {
  deep: [216, 183, 131],
  mid: [167, 199, 186],
  shoal: [84, 139, 136],
  sand: [225, 188, 114],
  land: [246, 231, 200],
} as const satisfies Record<string, RGB>;

/** 이 바다 좌표 (x, z) 둘레 반지름 r(CSS px) 안에서 색 rgb(±tol)와 같은 픽셀의 수 */
function paletteAround(a: { x: number; z: number; r: number; rgb: RGB; tol: number }): number {
  const q = window.__iiv as unknown as Iiv;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const [px, py] = q.incheon.toPx(a.x, a.z);
  const x0 = Math.max(0, Math.floor((px - a.r) * k));
  const y0 = Math.max(0, Math.floor((py - a.r) * k));
  const w = Math.min(cv.width - x0, Math.ceil(a.r * 2 * k));
  const h = Math.min(cv.height - y0, Math.ceil(a.r * 2 * k));
  if (w <= 0 || h <= 0) return -1;
  const d = cv.getContext('2d')!.getImageData(x0, y0, w, h).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - a.rgb[0]) <= a.tol && Math.abs(d[i + 1] - a.rgb[1]) <= a.tol && Math.abs(d[i + 2] - a.rgb[2]) <= a.tol) n++;
  return n;
}

/**
 * 땅과 깊은 물이 제 자리에 칠해졌나. 지형 높이로 안쪽 땅(높이 8 m 이상이고 둘레 40 m도 5 m 이상)과
 * 깊은 물(물 높이보다 5 m 넘게 낮고 둘레 40 m도 그렇다) 후보를 격자에서 고르고, 그 자리의 화면 픽셀을 읽는다.
 * 이름표·섬 점·내 표시가 덮은 후보는 지형 색이 아니라서 읽을 수 없으니(seen에서 뺀다) 센 것은 지형 색(다섯 가지) 중 하나인 후보만이다.
 * n은 후보 수, seen은 그중 지형 색이 보이는 수, ok는 seen 가운데 기대한 색인 수다.
 */
function alignProbe(pal: Record<'deep' | 'mid' | 'shoal' | 'sand' | 'land', readonly [number, number, number]>): { land: { n: number; seen: number; ok: number }; deep: { n: number; seen: number; ok: number } } {
  const q = window.__iiv as unknown as Iiv;
  const c = q.incheon;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const lv = q.play.lv;
  const img = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  const near = (x: number, z: number, test: (h: number) => boolean): boolean => {
    for (const [dx, dz] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40], [28, 28], [-28, 28], [28, -28], [-28, -28]]) if (!test(q.heightAt(x + dx, z + dz))) return false;
    return true;
  };
  const colours = Object.values(pal);
  const is = (i: number, rgb: readonly [number, number, number]): boolean => Math.abs(img[i] - rgb[0]) <= 6 && Math.abs(img[i + 1] - rgb[1]) <= 6 && Math.abs(img[i + 2] - rgb[2]) <= 6;
  const out = { land: { n: 0, seen: 0, ok: 0 }, deep: { n: 0, seen: 0, ok: 0 } };
  const read = (kind: 'land' | 'deep', x: number, z: number): void => {
    out[kind].n++;
    const [px, py] = c.toPx(x, z);
    const i = (Math.floor(py * k) * cv.width + Math.floor(px * k)) * 4;
    if (!colours.some((rgb) => is(i, rgb))) return; // 이름표·점·내 표시가 덮고 있다
    out[kind].seen++;
    if (is(i, pal[kind])) out[kind].ok++;
  };
  for (let x = -1350; x <= 1350; x += 90) {
    for (let z = -1350; z <= 1350; z += 90) {
      const [px, py] = c.toPx(x, z);
      if (px < 4 || py < 4 || px > c.size.w - 4 || py > c.size.h - 4) continue;
      if (near(x, z, (h) => h >= 5) && q.heightAt(x, z) >= 8) read('land', x, z);
      else if (near(x, z, (h) => lv - h > 5)) read('deep', x, z);
    }
  }
  return out;
}

/** 지나온 길(점선) 확인: 길을 넣은 그림 A와 길을 뺀 그림 B(같은 자리, now.track만 null)가 달라진 픽셀 수, 그리고 길을 따라 바뀌는 횟수와 달라진 곳의 비율 */
function trackProbe(): { changed: number; transitions: number; fraction: number } {
  const q = window.__iiv as unknown as Iiv;
  const c = q.incheon;
  const cv = document.getElementById('incCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const p = q.play;
  const mk = (track: unknown) => ({ x: p.at.x, z: p.at.z, h: p.boat.h, walking: p.mode === 'walk', lv: p.lv, track });
  const grab = (): Uint8ClampedArray => cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  c.refresh(mk(q.track));
  c.select(null);
  const A = grab();
  c.refresh(mk(null));
  c.select(null);
  const B = grab();
  c.refresh(mk(q.track));
  c.select(null);
  const diff = (i: number): boolean => Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 40;
  let changed = 0;
  for (let i = 0; i < A.length; i += 4) if (diff(i)) changed++;
  const seg = q.track.segments[0];
  if (!seg || seg.length < 2) return { changed, transitions: 0, fraction: 0 };
  const p0 = c.toPx(seg[0].x, seg[0].z);
  const p1 = c.toPx(seg[seg.length - 1].x, seg[seg.length - 1].z);
  const full = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const len = full - 14; // 끝에는 내 표시(반지름 약 12 px)가 덮는다
  let transitions = 0;
  let on = 0;
  let n = 0;
  let prev: boolean | null = null;
  for (let s = 0; s <= len; s += 0.5) {
    const x = p0[0] + ((p1[0] - p0[0]) * s) / full;
    const y = p0[1] + ((p1[1] - p0[1]) * s) / full;
    if (x < 0 || y < 0 || x >= c.size.w || y >= c.size.h) continue;
    const d = diff((Math.floor(y * k) * cv.width + Math.floor(x * k)) * 4);
    if (d) on++;
    n++;
    if (prev !== null && d !== prev) transitions++;
    prev = d;
  }
  return { changed, transitions, fraction: n ? on / n : 0 };
}

/** 짧은 변이 짧은 화면에서도 '지금 바다로'의 네모가 이 길이(CSS px)보다 길다(지형이 칠해지는 기준) */
const TERRAIN_MIN_PX = 80;

test.describe("해도 '인천 전체' 보강(M-3)", () => {
  test('내 표시는 어떤 배율에서도 같은 크기로 내 자리에 그려지고, 지금 바다 네모와 구별된다', async ({ page }, info) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openAll(page);

    // 전체 보기: 지금 바다 네모는 21 px쯤이다. 내 표시는 바탕 원 + 먹 테두리 + 주황 고리 + 그림이다
    await page.locator('#incAll').click();
    const full = await page.evaluate(markerProbe, null);
    expect(full.arcs.length, '내 표시의 바탕 원이 한 번 그려진다').toBeGreaterThanOrEqual(1);
    for (const a of full.arcs) {
      expect(a.r, '바탕 원 반지름(CSS px)').toBeCloseTo(MARKER_R, 2);
      expect(Math.hypot(a.x - full.at[0], a.y - full.at[1]), '바탕 원의 가운데가 내 자리').toBeLessThan(0.05);
    }
    expect(full.creamGain, '바탕 원의 크림색 픽셀(지금 바다 네모에는 없는 색)').toBeGreaterThan(60);
    expect(full.signalGain, '주황 고리 픽셀').toBeGreaterThan(3);
    await shot(page, `incheon-marker-full-${info.project.name}`);

    // 지금 바다로(지형이 깔린다), 끝까지 확대해도 같은 크기다
    await page.locator('#incHere').click();
    const here = await page.evaluate(markerProbe, null);
    expect(here.arcs.length).toBeGreaterThanOrEqual(1);
    expect(here.arcs[0].r, '지금 바다로에서의 바탕 원 반지름').toBeCloseTo(full.arcs[0].r, 6);
    expect(here.creamGain).toBeGreaterThan(60);
    expect(here.signalGain).toBeGreaterThan(3);
    // 확대는 캔버스 가운데를 기준으로 하므로, 좁은 화면(폰 세로)에서도 내 표시가 화면 밖으로 나가지 않게 먼저 내 위치로 가운데를 맞춘다
    await page.locator('#incPlayer').click();
    for (let i = 0; i < 5; i++) await page.locator('#incIn').click();
    const max = await page.evaluate(markerProbe, null);
    expect(max.arcs.length).toBeGreaterThanOrEqual(1);
    expect(max.arcs[0].r, '가장 크게 확대했을 때의 바탕 원 반지름').toBeCloseTo(full.arcs[0].r, 6);

    // 걷는 중에는 사람 모양으로 바뀐다(같은 크기, 같은 고리)
    await page.locator('#incAll').click();
    const walk = await page.evaluate(markerProbe, true);
    expect(walk.arcs.length).toBeGreaterThanOrEqual(1);
    expect(walk.arcs[0].r, '걷는 모양의 바탕 원 반지름').toBeCloseTo(full.arcs[0].r, 6);
    expect(walk.creamGain).toBeGreaterThan(60);
    expect(walk.signalGain).toBeGreaterThan(3);
    expect(errors).toEqual([]);
  });

  test("'내 위치' 글자는 멀리 보아 지형이 안 보일 때만 내 표시 옆에 나온다", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await openAll(page);

    await page.locator('#incAll').click();
    expect(await terrainCell(page), '전체 보기에서는 지형을 칠하지 않는다').toBe(0);
    expect(await page.evaluate(textProbe, true), '전체 보기: 글자가 나온다').toContain('내 위치');
    expect(await page.evaluate(textProbe, false), '내 자리를 모르면 글자도 없다').not.toContain('내 위치');

    await page.locator('#incHere').click();
    expect(await terrainCell(page), '지금 바다로에서는 지형을 칠한다').toBeGreaterThan(0);
    expect(await page.evaluate(textProbe, true), '지형이 보이면 글자는 없다(표시만)').not.toContain('내 위치');
    expect(errors).toEqual([]);
  });

  test("'내 위치로': 멀리서는 '지금 바다로'만큼 당기고 가까이서는 배율을 그대로 둔다. '지금 바다로'는 그대로 지금 바다 한가운데로 간다", async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openAll(page);

    // '지금 바다로': 지금 바다 한가운데(0, 0)가 캔버스 가운데에 온다
    await page.locator('#incHere').click();
    const here = await view(page);
    const base = await page.evaluate(() => {
      const c = (window.__iiv as unknown as Iiv).incheon;
      const [x, y] = c.toPx(0, 0);
      return { dx: Math.abs(x - c.size.w / 2), dy: Math.abs(y - c.size.h / 2) };
    });
    expect(base.dx, "'지금 바다로'의 가로 어긋남").toBeLessThan(1);
    expect(base.dy, "'지금 바다로'의 세로 어긋남").toBeLessThan(1);
    expect(await page.evaluate((half) => {
      const c = (window.__iiv as unknown as Iiv).incheon;
      const side = 2 * half * c.view.k;
      return side;
    }, HALF), '네모의 한 변이 지형을 칠할 만큼 크다').toBeGreaterThan(TERRAIN_MIN_PX);

    // 먼 곳(전체 보기)에서 '내 위치': 내 자리가 가운데 오고, 배율은 '지금 바다로'와 같다
    await page.locator('#incAll').click();
    await page.locator('#incPlayer').click();
    expect(await offCentre(page), '전체 보기 → 내 위치: 가운데에서 내 자리까지').toBeLessThan(1);
    expect((await view(page)).k / here.k, '멀리서는 지금 바다로만큼 당긴다').toBeCloseTo(1, 9);

    // 조금 멀리(지금 바다로보다 약간 덜 확대)에서도 같다
    await page.locator('#incIn').click();
    await page.locator('#incOut').click();
    await page.locator('#incOut').click();
    const mid = await view(page);
    expect(mid.k, '지금 바다로보다 덜 가까운 상태').toBeLessThan(here.k);
    await page.locator('#incPlayer').click();
    expect((await view(page)).k / here.k).toBeCloseTo(1, 9);

    // 가까이(지금 바다로보다 더 확대)에서 배를 옮기고 '내 위치': 배율은 그대로, 내 자리가 가운데
    await page.locator('#incIn').click();
    const near = await view(page);
    expect(near.k).toBeGreaterThan(here.k);
    const start = await page.evaluate(() => (window.__iiv as unknown as Iiv).startPose);
    await putBoat(page, start.x + 220, start.z + 60);
    await pushNow(page);
    await page.locator('#incPlayer').click();
    expect(await offCentre(page), '가까이에서 → 내 위치: 가운데에서 내 자리까지').toBeLessThan(1);
    expect((await view(page)).k / near.k, '가까이에서는 배율을 그대로 둔다').toBeCloseTo(1, 12);

    // '지금 바다로'는 내 자리가 아니라 지금 바다 한가운데로 간다(배가 옮겨져 있어도)
    await page.locator('#incHere').click();
    const [hx, hy] = await page.evaluate(() => {
      const c = (window.__iiv as unknown as Iiv).incheon;
      const [x, y] = c.toPx(0, 0);
      return [x - c.size.w / 2, y - c.size.h / 2];
    });
    expect(Math.hypot(hx, hy), "'지금 바다로': 한가운데").toBeLessThan(1);
    expect((await view(page)).k / here.k).toBeCloseTo(1, 9);
    expect(errors).toEqual([]);
  });

  test("해도를 열 때: 확대해 둔 채 닫고 배를 옮긴 뒤 다시 열면 내 자리가 가운데이고, 전체 보기였다면 그대로다", async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    await openAll(page);
    const start = await page.evaluate(() => (window.__iiv as unknown as Iiv).startPose);

    // 확대해 둔 상태: 지금 바다로 → 닫기 → 배 옮기기 → 열기
    await page.locator('#incHere').click();
    const zoomed = await view(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    await putBoat(page, start.x + 240, start.z - 90);
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).mapTabs.current), '닫기 전의 탭 그대로').toBe('all');
    await expect.poll(() => offCentre(page), { timeout: 5_000, message: '다시 열면 내 자리가 가운데' }).toBeLessThan(1);
    expect((await view(page)).k / zoomed.k, '배율은 그대로').toBeCloseTo(1, 12);

    // 전체 보기였다면 그대로: 전체 보기 → 닫기 → 배 옮기기 → 열기
    await page.locator('#incAll').click();
    const full = await view(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    await putBoat(page, start.x - 200, start.z + 120);
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await page.waitForTimeout(600); // 0.25초마다 그리는 일이 두어 번 돌게 한다
    const after = await view(page);
    expect(after.k).toBeCloseTo(full.k, 12);
    expect(after.ox).toBeCloseTo(full.ox, 6);
    expect(after.oz).toBeCloseTo(full.oz, 6);

    // 전체 보기에서도 내 표시가 보이는 자리에 있다(캔버스 안)
    const inside = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const [x, y] = q.incheon.toPx(q.play.at.x, q.play.at.z);
      return x > 0 && y > 0 && x < q.incheon.size.w && y < q.incheon.size.h;
    });
    expect(inside, '전체 보기에서 내 자리가 캔버스 안').toBe(true);
    expect(errors).toEqual([]);
  });

  test('지금 바다 네모를 크게 보면 안에 지형이 깔리고(전체 보기에는 없음), 풀등 자리의 색이 물때를 따른다', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openAll(page);
    const bar = await page.evaluate(() => (window.__iiv as unknown as Iiv).bar);
    expect(bar, '풀등').not.toBeNull();
    const tLow = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    const tHigh = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'high')!;
    });

    // 썰물에 멈추고, 배를 풀등에서 150 m 떨어진 곳에 세운다(작은 해도 시험과 같은 자리). 전체 보기에서는 지형을 깔지 않는다
    await freezeAt(page, tLow);
    await putBoat(page, bar!.x, bar!.z + 150);
    await pushNow(page);
    await page.locator('#incAll').click();
    expect(await terrainCell(page), '전체 보기: 지형 없음').toBe(0);
    const farSand = await page.evaluate(paletteAround, { x: bar!.x, z: bar!.z, r: 3, rgb: PAL.sand, tol: 6 });
    expect(farSand, '전체 보기에서는 풀등 자리에 모래색이 없다').toBeLessThan(12);

    // 지금 바다로: 지형이 깔린다. 땅과 깊은 물이 제 자리에 있다(좌우·위아래가 뒤집히거나 어긋나지 않았다)
    await page.locator('#incHere').click();
    const cell = await terrainCell(page);
    expect(cell, '지금 바다로: 지형 칸의 크기').toBeGreaterThanOrEqual(1.5);
    expect(cell, '칸이 너무 크지 않다').toBeLessThanOrEqual(3);
    await shot(page, `incheon-terrain-low-${info.project.name}`);
    // 가로 폰에서는 지금 바다 네모가 100 px쯤이라 이름표와 섬 점이 땅을 거의 다 덮는다. 네모가 280 px 이상이 되게 확대한 뒤(컴퓨터 화면은 이미 그렇다) 읽는다
    for (let i = 0; i < 3; i++) {
      const side = await page.evaluate((half) => 2 * half * (window.__iiv as unknown as Iiv).incheon.view.k, HALF);
      if (side >= 280) break;
      await page.locator('#incIn').click();
    }
    const aligned = await page.evaluate(alignProbe, PAL);
    expect(aligned.land.n, '안쪽 땅 후보').toBeGreaterThanOrEqual(3);
    expect(aligned.deep.n, '깊은 물 후보').toBeGreaterThanOrEqual(3);
    expect(aligned.land.seen, `지형 색이 보이는 땅 후보(후보 ${aligned.land.n})`).toBeGreaterThanOrEqual(3);
    expect(aligned.deep.seen, `지형 색이 보이는 깊은 물 후보(후보 ${aligned.deep.n})`).toBeGreaterThanOrEqual(3);
    expect(aligned.land.ok / aligned.land.seen, `보이는 땅 자리가 땅 색인 비율(${aligned.land.ok}/${aligned.land.seen})`).toBeGreaterThan(0.7);
    expect(aligned.deep.ok / aligned.deep.seen, `보이는 깊은 물 자리가 깊은 물 색인 비율(${aligned.deep.ok}/${aligned.deep.seen})`).toBeGreaterThan(0.7);

    // 지금 바다로 돌아가 내 위치로 가운데 맞추고 세 번 확대: 풀등이 화면에서 큼직하게 보인다
    await page.locator('#incHere').click();
    await page.locator('#incPlayer').click();
    for (let i = 0; i < 3; i++) await page.locator('#incIn').click();
    const R = 28;
    const spec = { x: bar!.x, z: bar!.z, r: R, rgb: PAL.sand, tol: 6 } as const;
    const barPx = await page.evaluate(([x, z]) => {
      const c = (window.__iiv as unknown as Iiv).incheon;
      const [px, py] = c.toPx(x, z);
      return { px, py, w: c.size.w, h: c.size.h };
    }, [bar!.x, bar!.z]);
    expect(barPx.px - R, '풀등 둘레가 캔버스 안에 들어온다(왼쪽)').toBeGreaterThan(0);
    expect(barPx.px + R, '풀등 둘레가 캔버스 안에 들어온다(오른쪽)').toBeLessThan(barPx.w);
    expect(barPx.py - R, '풀등 둘레가 캔버스 안에 들어온다(위)').toBeGreaterThan(0);
    expect(barPx.py + R, '풀등 둘레가 캔버스 안에 들어온다(아래)').toBeLessThan(barPx.h);
    const lowSand = await page.evaluate(paletteAround, spec);
    await shot(page, `incheon-terrain-bar-low-${info.project.name}`);

    // 밀물: 풀등이 잠겨 모래색이 거의 없다
    await freezeAt(page, tHigh);
    await pushNow(page);
    const highSand = await page.evaluate(paletteAround, spec);
    await shot(page, `incheon-terrain-bar-high-${info.project.name}`);
    expect(highSand, '밀물일 때 풀등 둘레의 모래색').toBeLessThan(30);
    expect(lowSand, `썰물일 때 풀등 둘레의 모래색(밀물 ${highSand})`).toBeGreaterThan(highSand + 150);

    // 다시 썰물: 물높이가 바뀌면 색이 다시 가려진다
    await freezeAt(page, tLow);
    await pushNow(page);
    const lowAgain = await page.evaluate(paletteAround, spec);
    expect(lowAgain, '다시 썰물이면 모래색이 돌아온다').toBeGreaterThan(highSand + 150);

    // pushNow 없이도(0.25초마다 도는 해도 갱신만으로) 따라간다: 밀물로 옮긴 뒤 기다리면 저절로 사라진다
    await freezeAt(page, tHigh);
    await expect
      .poll(() => page.evaluate(paletteAround, spec), { timeout: 8_000, message: '밀물로 바뀌면 해도가 저절로 따라간다' })
      .toBeLessThan(30);
    expect(errors).toEqual([]);
  });

  test("끄는 동안에는 성기게 칠하고, 놓으면 제 크기로 다시 칠한다. 지형 칸은 네모 밖으로 번지지 않는다", async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openAll(page);
    await page.locator('#incHere').click();
    const fine = await terrainCell(page);
    expect(fine).toBeGreaterThan(0);

    const [cx, cy] = await canvasCentre(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 40, cy + 25, { steps: 6 });
    await expect.poll(() => terrainCell(page), { timeout: 3_000, message: '끄는 동안의 칸(성김)' }).toBeCloseTo(fine * 2, 9);
    await page.mouse.up();
    await expect.poll(() => terrainCell(page), { timeout: 3_000, message: '놓으면 제 크기로' }).toBeCloseTo(fine, 9);

    // 확대 단추·바퀴로 크게 확대해도(네모가 화면보다 커진다) 칸 수가 폭주하지 않고 그려진다
    for (let i = 0; i < 5; i++) await page.locator('#incIn').click();
    const big = await page.evaluate((half) => {
      const c = (window.__iiv as unknown as Iiv).incheon;
      return { side: 2 * half * c.view.k, cell: c.terrainCell, w: c.size.w, h: c.size.h };
    }, HALF);
    expect(big.side, '네모가 캔버스보다 크다').toBeGreaterThan(Math.max(big.w, big.h));
    expect(big.cell, '크게 확대해도 지형 칸이 그려진다').toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('지나온 길은 지형이 보이는 배율에서만 점선으로 그려진다', async ({ page }, info) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await startGame(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });

    // 시작 자리에서 트인 바다 쪽으로 16 m씩 열한 번 옮겨 놓는다. 게임 프레임이 돌면서 점이 찍힌다(M-2 시험과 같은 방법)
    const line = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const s = q.startPose;
      q.play.refresh();
      for (let a = 0; a < 360; a += 10) {
        const ux = Math.sin((a * Math.PI) / 180);
        const uz = Math.cos((a * Math.PI) / 180);
        let ok = true;
        for (let d = 0; d <= 200 && ok; d += 4) if (q.play.depthAt(s.x + ux * d, s.z + uz * d) < 1.5) ok = false;
        if (ok) return { ux, uz };
      }
      return null;
    });
    expect(line, '시작 자리에서 200 m 곧게 갈 수 있는 깊은 바다').not.toBeNull();
    const size = await page.evaluate(async (ln) => {
      const q = window.__iiv as unknown as Iiv;
      const s = q.startPose;
      const next = (n: number) =>
        new Promise<void>((done) => {
          let i = 0;
          const step = () => (++i >= n ? done() : requestAnimationFrame(step));
          requestAnimationFrame(step);
        });
      for (let i = 0; i <= 11; i++) {
        q.play.boat.x = s.x + ln.ux * i * 16;
        q.play.boat.z = s.z + ln.uz * i * 16;
        q.play.boat.v = 0;
        await next(2);
      }
      return q.track.size;
    }, line!);
    expect(size, '찍힌 점의 수').toBeGreaterThanOrEqual(11);
    await showAll(page);

    // 전체 보기: 길을 넣고 빼도 그림이 달라지지 않는다(그리지 않는다)
    await page.locator('#incAll').click();
    const far = await page.evaluate(trackProbe);
    expect(far.changed, '전체 보기: 길 때문에 달라진 픽셀').toBeLessThan(5);
    expect(await terrainCell(page)).toBe(0);

    // 지금 바다로: 네모는 크지만 길이 짧아(약 10 px) 점이 한두 개뿐이므로, 내 자리를 가운데 두고 끝까지 확대해 길이 길게 보이게 한다
    await page.locator('#incHere').click();
    await page.locator('#incPlayer').click();
    for (let i = 0; i < 5; i++) await page.locator('#incIn').click();
    expect(await terrainCell(page), '확대한 상태: 지형을 깔고 있다').toBeGreaterThan(0);
    const near = await page.evaluate(trackProbe);
    expect(near.changed, '길 때문에 달라진 픽셀').toBeGreaterThan(40);
    expect(near.transitions, '길 위의 점과 빈 곳이 바뀌는 횟수(점선)').toBeGreaterThanOrEqual(4);
    expect(near.fraction, '길 위에서 점이 차지하는 비율(이어진 줄이 아니라 점선)').toBeGreaterThan(0.1);
    expect(near.fraction).toBeLessThan(0.8);
    await shot(page, `incheon-track-${info.project.name}`);

    // 다시 멀리: 길이 사라진다
    await page.locator('#incAll').click();
    const back = await page.evaluate(trackProbe);
    expect(back.changed, '다시 전체 보기: 길 때문에 달라진 픽셀').toBeLessThan(5);
    expect(errors).toEqual([]);
  });

  test('연습 바다: 지금 바다 네모·내 표시·지형이 없고 두 단추가 감춰진다. 이 바다 열기와 목록은 그대로다', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openAll(page, '/?terrain=practice-sea');

    for (const id of ['#incHere', '#incPlayer']) {
      await expect(page.locator(id), `${id} 감춤`).toBeHidden();
      await expect(page.locator(id), `${id} 눌러지지 않음`).toBeDisabled();
    }
    for (const id of ['#incIn', '#incOut', '#incAll', '#incLocal']) await expect(page.locator(id), id).toBeVisible();
    await expect(page.locator('#incList li')).toHaveCount(197);

    // 아무리 확대해도 지형을 칠하지 않고, 네모 테두리도 내 표시도 '내 위치' 글자도 그려지지 않는다
    expect(await page.evaluate(areaProbe), '지금 바다 네모').toBe(0);
    const probe = await page.evaluate(markerProbe, null);
    expect(probe.arcs, '내 표시').toEqual([]);
    expect(await page.evaluate(textProbe, true), '내 위치 글자').not.toContain('내 위치');
    for (let i = 0; i < 8; i++) await page.locator('#incIn').click();
    expect(await terrainCell(page), '지형').toBe(0);
    expect(await page.evaluate(areaProbe), '확대해도 네모 없음').toBe(0);
    expect((await page.evaluate(markerProbe, null)).arcs).toEqual([]);

    // 이 바다 열기는 그대로 '이 바다' 탭으로 간다
    await page.locator('#incLocal').click();
    await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
    expect(errors).toEqual([]);
  });

  test("대이작도 권역에서는 지금 바다 네모가 한 번 그려지고, '지금 바다로'·'내 위치' 단추가 보이며 누르기 편하다", async ({ page }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openAll(page);

    expect(await page.evaluate(areaProbe), '지금 바다 네모(테두리)').toBe(1);
    for (const id of ['#incHere', '#incPlayer', '#incLocal']) {
      await expect(page.locator(id), id).toBeVisible();
      await expect(page.locator(id), id).toBeEnabled();
      const box = (await page.locator(id).boundingBox())!;
      expect(box.height, `${id} 높이(CSS px)`).toBeGreaterThanOrEqual(43.5);
      expect(box.width, `${id} 너비(CSS px)`).toBeGreaterThanOrEqual(43.5);
    }

    // 가로로 넘치지 않는다(확대·글 늘림 뒤에도)
    const vp = page.viewportSize()!;
    await page.locator('#incHere').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);
    const overflow = await page.evaluate(() => {
      const s = document.querySelector('#seaMap') as HTMLElement;
      return s.scrollWidth - s.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);

    // 범례 아래 글에 내 표시 안내가 있다. 인천 범례의 줄 수는 그대로 열 줄이다(김포 마름모 줄은 따로)
    await page.locator('#incLegendPanel summary').click();
    await expect(page.locator('#incNote')).toContainText('주황 고리를 두른 그림');
    await expect(page.locator('#incLegend li').filter({ hasNot: page.locator('.neighbor-key') })).toHaveCount(10);
    expect(errors).toEqual([]);
  });
});
