import { expect, test, type Page, type TestInfo } from '@playwright/test';

test.use({ actionTimeout: 30_000 });

// 항구 바로 가기(사용자 요청 2026-12-19: "전체 맵 지도에 항구마다 닻 아이콘이 있고, 닻 아이콘을 클릭하면 현재 위치에서 선택한 항구로
// 바로 이동하는 기능", 결정 W-1~W-6은 추천대로): 닻을 누르면 항구 카드가 뜨고, 두 번째로 [이 항구로 가기]를 눌러야 옮겨 간다.
// 바다 시간은 흐르지 않고, 배를 탔을 때만 가며, 물이 빠져 선착장 앞이 끊기면 배로 닿는 바깥에 닿는다. docs/11_항구바로가기_v1.0.md
// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 배·시각·닻 자리를 읽고, 캔버스 픽셀로 닻이 실제로 그려졌는지 본다.
type XZ = [number, number];
type Mark = { id: string; x: number; y: number; ax: number; ay: number };
type Plan = { ok: boolean; kind?: string; why?: string; x?: number; z?: number; fromPier?: number; reopenMin?: number | null };
type Reach = { mark: Uint8Array; count: number; okTotal: number };
type PathBlocked = (x0: number, z0: number, x1: number, z1: number, lv: number) => boolean;
type TravelGrid = {
  n: number;
  center: (i: number) => XZ;
  reach: (lv: number, x: number, z: number, blocked?: PathBlocked, fresh?: boolean) => Reach | null;
};
type Iiv = {
  ready: boolean;
  clock: { t: number; comp: number };
  setT: (t: number) => void;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  places: { piers: Array<{ id: string; name: string; x: number; z: number; dirDeg: number; len: number }> };
  play: { mode: 'boat' | 'walk'; lv: number; depthAt: (x: number, z: number) => number; boat: { x: number; z: number; h: number; v: number; grounded: boolean }; evalAct: () => string | null; doAct: () => string | null; refresh: () => void; relocate: (x: number, z: number, h: number) => boolean; restartFromBoat: () => void };
  startPose: { x: number; z: number; h: number };
  track: { cut: () => void };
  rig: { snap: () => void };
  sync: () => void;
  mapSheet: { ui: { size: { w: number; h: number }; portMarks: Mark[]; selected: { kind: string; id: string } | null }; select: (kind: string, id: string, focus?: boolean) => boolean };
  incheon: { size: { w: number; h: number }; portMarks: Mark[] };
  mapTabs: { current: 'sea' | 'all' };
  portTransition: { busy: boolean };
  harbor: { boatPathBlocked: PathBlocked };
  portTravel: { grid: TravelGrid; plan: (id: string, s: unknown, fresh?: boolean) => Plan | null } | null;
  tripState: () => unknown;
};

const touchOf = (info: TestInfo): boolean => info.project.name !== 'desktop';
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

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
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(path);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await realButton(page, '#go');
  await expect(page.locator('#start')).toBeHidden();
  // 시험 중에는 바다 시간을 멈춘다(물 높이가 달라지지 않게)
  await page.evaluate(() => { (window.__iiv as unknown as Iiv).clock.comp = 0; });
}

/** 외부 소프트웨어 렌더러의 느린 프레임과 무관하게 화면에 보이는 버튼에 실제 포인터를 보낸다.
 * 좌표의 최상위 요소가 대상 또는 그 자식인지 검사해 가려진 버튼은 통과시키지 않는다. */
async function realButton(page: Page, selector: string, touch = false): Promise<void> {
  const button = page.locator(selector);
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  // 이미 화면에서 직접 누를 수 있는 버튼은 3D 프레임 안정화를 기다리지 않는다.
  // 가려졌거나 화면 밖인 경우에는 기존처럼 먼저 스크롤한다.
  const ready = await button.evaluate((el) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && !!top && (top === el || el.contains(top));
  });
  if (!ready) await button.scrollIntoViewIfNeeded({ timeout: 30_000 });
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + box!.width / 2, y = box!.y + box!.height / 2;
  const hit = await button.evaluate((el, point) => {
    const top = document.elementFromPoint(point.x, point.y);
    return !!top && (top === el || el.contains(top));
  }, { x, y });
  expect(hit, `${selector} 버튼이 다른 요소에 가려져 있음`).toBe(true);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function openMap(page: Page): Promise<void> {
  await realButton(page, '#bMap');
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForFunction(() => (window.__iiv as unknown as Iiv).mapSheet.ui.size.w > 100);
}

/** 닻 표가 다 그려질 때까지(두 번 읽어 같을 때까지) 기다린 뒤 자리를 돌려준다 */
async function marks(page: Page, n: number): Promise<Mark[]> {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const now = await page.evaluate(() => JSON.stringify((window.__iiv as unknown as Iiv).mapSheet.ui.portMarks));
    if (now === last && (JSON.parse(now) as Mark[]).length === n) return JSON.parse(now) as Mark[];
    last = now;
    await page.waitForTimeout(250);
  }
  throw new Error(`닻이 ${n}개 그려지지 않았다: ${last}`);
}

async function tap(page: Page, info: TestInfo, canvas: string, x: number, y: number): Promise<void> {
  const b = (await page.locator(canvas).boundingBox())!;
  if (touchOf(info)) await page.touchscreen.tap(b.x + x, b.y + y);
  else await page.mouse.click(b.x + x, b.y + y);
}

/** 캔버스 CSS px (x, y)의 색 */
async function pixel(page: Page, canvas: string, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(
    ([sel, px, py]) => {
      const cv = document.querySelector(sel) as HTMLCanvasElement;
      const dpr = cv.width / cv.getBoundingClientRect().width;
      const d = cv.getContext('2d')!.getImageData(Math.round(px * dpr), Math.round(py * dpr), 1, 1).data;
      return [d[0], d[1], d[2]] as [number, number, number];
    },
    [canvas, x, y] as const,
  );
}

const boat = (page: Page) => page.evaluate(() => {
  const p = (window.__iiv as unknown as Iiv).play;
  return { x: p.boat.x, z: p.boat.z, h: p.boat.h, v: p.boat.v, mode: p.mode, act: p.evalAct(), t: (window.__iiv as unknown as Iiv).clock.t };
});

/** 선착장 뿌리(게임 좌표) */
const rootOf = (page: Page, id: string) => page.evaluate((pid) => {
  const p = (window.__iiv as unknown as Iiv).places.piers.find((v) => v.id === pid)!;
  return [p.x, p.z] as XZ;
}, id);

test('닻을 누르면 항구 카드가 뜨고, [이 항구로 가기]를 눌러야 선착장 옆으로 옮겨 간다. 바다 시간은 그대로다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '흐름은 컴퓨터 화면에서 한 번 본다(폰 크기는 아래 배치 시험)');
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await startGame(page);
  await openMap(page);
  const ms = await marks(page, 3);
  expect(ms.map((m) => m.id).sort()).toEqual(['ijak-pier', 'seungbong-pier', 'soijak-pier']);
  // 닻 표가 캔버스에 실제로 그려졌다: 표 안쪽(닻 선을 비킨 자리)은 종이색
  const ijak = ms.find((m) => m.id === 'ijak-pier')!;
  const px = await pixel(page, '#mapCv', ijak.x + 8, ijak.y - 6);
  expect(px.every((v, i) => Math.abs(v - [251, 243, 223][i]) <= 14)).toBe(true);
  await shot(page, 'port-travel-map');

  const before = await boat(page);
  await tap(page, info, '#mapCv', ijak.x, ijak.y);
  // 첫 번째 누르기(W-1): 카드만 뜨고 배는 그대로
  await expect(page.locator('#mapInfo')).toContainText('대이작 선착장');
  await expect(page.locator('#mapInfo')).toContainText('지금 배 자리에서 곧게 약');
  await expect(page.locator('#mapPortWhere')).toHaveText('닿으면 선착장 바로 옆에 배를 대요.');
  await expect(page.locator('#mapPortNote')).toContainText('바다 시간은 그대로');
  await expect(page.locator('#mapPortGo')).toBeEnabled();
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.ui.selected)).toEqual({ kind: 'port', id: 'ijak-pier' });
  expect([(await boat(page)).x, (await boat(page)).z]).toEqual([before.x, before.z]);
  await shot(page, 'port-travel-card');

  // 두 번째 누르기: 해도가 닫히고 종이색 막이 잠깐 덮었다가 걷힌다
  await realButton(page, '#mapPortGo');
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await expect(page.locator('#portFade')).toHaveClass(/on/);
  await expect(page.locator('#toast')).toHaveText('대이작 선착장에 닿았어요.');
  await expect(page.locator('#portFade')).not.toHaveClass(/on|out/);
  const after = await boat(page);
  const root = await rootOf(page, 'ijak-pier');
  expect(Math.hypot(after.x - root[0], after.z - root[1])).toBeLessThan(40);
  expect(after.v).toBe(0);
  expect(after.mode).toBe('boat');
  expect(after.act).toBe('land');
  // 뱃머리는 선착장 뿌리(섬) 쪽
  const toRoot = Math.atan2(root[0] - after.x, root[1] - after.z);
  expect(Math.abs(Math.atan2(Math.sin(after.h - toRoot), Math.cos(after.h - toRoot)))).toBeLessThan(0.2);
  // 바다 시간은 흐르지 않았다(W-2)
  expect(after.t).toBeCloseTo(before.t, 6);
  await expect(page.locator('#act')).toBeEnabled();
  await shot(page, 'port-travel-arrived');

  // 이미 이 항구 앞이면 단추가 눌리지 않는다
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'ijak-pier', false));
  await expect(page.locator('#mapPortNote')).toHaveText('배가 이미 이 항구 앞에 있어요.');
  await expect(page.locator('#mapPortGo')).toBeDisabled();
  // Esc는 카드를 먼저 닫는다
  await page.keyboard.press('Escape');
  await expect(page.locator('#mapSelection')).toBeHidden();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('걷는 동안에는 갈 수 없고(W-3), 카드가 까닭을 알려 준다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '한 환경에서 본다');
  test.setTimeout(150_000);
  await startGame(page);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'ijak-pier', false));
  await realButton(page, '#mapPortGo');
  await expect(page.locator('#toast')).toHaveText('대이작 선착장에 닿았어요.');
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.evalAct())).toBe('land');
  await page.locator('#act').click();
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('walk');
  const at = await boat(page);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'seungbong-pier', false));
  await expect(page.locator('#mapPortNote')).toHaveText('걷는 동안에는 갈 수 없어요. 배에 오른 뒤 가세요.');
  await expect(page.locator('#mapPortGo')).toBeDisabled();
  await page.locator('#mapPortGo').click({ force: true });
  await page.waitForTimeout(600);
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  const still = await boat(page);
  expect([still.x, still.z]).toEqual([at.x, at.z]);
  await shot(page, 'port-travel-walking');
});

test('가장 낮은 물: 선착장 앞이 끊기면 배로 닿는 바깥 바다에 닿고, 끊긴 웅덩이 안의 배는 다시 이어지는 때를 본다(W-4)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '한 환경에서 본다');
  test.setTimeout(150_000);
  await startGame(page);
  // 다음 고조 뒤의 저조를 재현한다. 고조 도착 자리는 저조에도 떠 있다는 보장이 없으므로,
  // 저조에 떠 있으면서 지금 바다와 끊기고 다음 고조에는 다시 이어지는 실제 지형 칸을 찾는다.
  const fixture = await page.evaluate(() => {
    const w = window.__iiv as unknown as Iiv;
    const high = w.nextExtreme(w.clock.t, 'high');
    const low = high === null ? null : w.nextExtreme(high, 'low');
    const nextHigh = low === null ? null : w.nextExtreme(low, 'high');
    const grid = w.portTravel?.grid;
    const pier = w.places.piers.find((p) => p.id === 'ijak-pier');
    if (low === null || nextHigh === null || !grid || !pier) return null;
    const { x: originX, z: originZ } = w.play.boat;
    const blocked: PathBlocked = (x0, z0, x1, z1, lv) => w.harbor.boatPathBlocked(x0, z0, x1, z1, lv);
    w.setT(nextHigh);
    w.play.refresh();
    const atHigh = grid.reach(w.play.lv, originX, originZ, blocked, true);
    w.setT(low);
    w.play.refresh();
    const atLow = grid.reach(w.play.lv, originX, originZ, blocked, true);
    if (!atHigh || !atLow) return null;
    const candidates: Array<{ i: number; x: number; z: number; depth: number; d2: number }> = [];
    for (let i = 0; i < grid.n * grid.n; i++) {
      if (!atHigh.mark[i] || atLow.mark[i]) continue;
      const [x, z] = grid.center(i);
      const d2 = (x - pier.x) ** 2 + (z - pier.z) ** 2;
      if (d2 > 400 ** 2) continue;
      const depth = w.play.depthAt(x, z);
      if (depth >= 1.3) candidates.push({ i, x, z, depth, d2 });
    }
    candidates.sort((a, b) => a.d2 - b.d2 || a.i - b.i);
    for (const candidate of candidates) {
      const pool = grid.reach(w.play.lv, candidate.x, candidate.z, blocked, true);
      if (pool && pool.count < pool.okTotal * 0.5) {
        return { ...candidate, low, nextHigh, lowLevel: w.play.lv, poolCells: pool.count, seaCells: pool.okTotal };
      }
    }
    return null;
  });
  expect(fixture, '저조에는 떠 있으나 큰 바다와 끊기고 다음 고조에 연결되는 곳이 있어야 한다').not.toBeNull();
  expect(fixture!.depth).toBeGreaterThanOrEqual(1.3);
  expect(fixture!.poolCells).toBeLessThan(fixture!.seaCells * 0.5);
  expect(fixture!.nextHigh).toBeGreaterThan(fixture!.low);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.lv)).toBeLessThan(-3.5);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'ijak-pier', false));
  await expect(page.locator('#mapPortWhere')).toContainText('바깥 바다에 닿아요');
  await expect(page.locator('#mapPortGo')).toBeEnabled();
  await realButton(page, '#mapPortGo');
  await expect(page.locator('#toast')).toContainText('대이작 선착장 바깥 바다에 닿았어요');
  // 막이 걷힐 때까지는 조작을 받지 않는다(그동안 [내리기]도 꺼져 있다)
  await expect(page.locator('#portFade')).not.toHaveClass(/on|out/);
  const out = await boat(page);
  const root = await rootOf(page, 'ijak-pier');
  expect(Math.hypot(out.x - root[0], out.z - root[1])).toBeGreaterThan(100);
  expect(Math.hypot(out.x - root[0], out.z - root[1])).toBeLessThan(400);
  expect(out.act).toBe('land');
  // 현재 하선 가능성을 요구하는 relocate와 달리 테스트 장치로 배의 초기 위치만 설정한다.
  const pool = await page.evaluate((spot) => {
    const w = window.__iiv as unknown as Iiv;
    if (!spot) return null;
    const depth = w.play.depthAt(spot.x, spot.z);
    if (depth < 0.63) return null;
    Object.assign(w.play.boat, { x: spot.x, z: spot.z, v: 0, grounded: false, anchored: false, push: null });
    w.play.refresh();
    w.track.cut();
    w.rig.snap();
    return [spot.x, spot.z];
  }, fixture);
  expect(pool).not.toBeNull();
  await page.waitForTimeout(400);
  expect((await boat(page)).mode).toBe('boat');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.boat.grounded)).toBe(false);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'seungbong-pier', false));
  await expect(page.locator('#mapPortNote')).toContainText('지금 배가 있는 물길이 큰 바다와 끊겨 있어요.');
  await expect(page.locator('#mapPortNote')).toContainText(/바다 시간 약 \d+(시간|분)/);
  await expect(page.locator('#mapPortGo')).toBeDisabled();
  await shot(page, 'port-travel-pool');
  // 안내한 시간이 실제로 물길을 여는지도 확인한다(반올림 여유 1분).
  const reopened = await page.evaluate(() => {
    const w = window.__iiv as unknown as Iiv;
    const plan = w.portTravel?.plan('seungbong-pier', w.tripState(), true);
    if (plan?.why !== 'pool' || !plan.reopenMin || plan.reopenMin <= 0) return null;
    w.setT(w.clock.t + (plan.reopenMin + 1) / 60);
    w.play.refresh();
    const after = w.portTravel?.plan('seungbong-pier', w.tripState(), true) ?? null;
    w.mapSheet.select('port', 'seungbong-pier', false);
    return after;
  });
  expect(reopened?.ok).toBe(true);
  await expect(page.locator('#mapPortGo')).toBeEnabled();
});

test('인천 전체에서도 크게 보면 닻이 보이고, 누르면 "이 바다"의 그 항구 카드가 열린다(W-5)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '한 환경에서 본다');
  test.setTimeout(150_000);
  await startGame(page);
  await openMap(page);
  await page.locator('#mapTabAll').click();
  await page.waitForFunction(() => ((window.__iiv as unknown as Iiv).incheon.size.w ?? 0) > 100);
  // 전체 보기에서는 닻이 겹치므로 그리지 않는다
  await page.locator('#incAll').click();
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.portMarks.length)).toBe(0);
  await page.locator('#incHere').click();
  let n = 0;
  for (let i = 0; i < 4 && n < 3; i++) {
    await page.locator('#incIn').click();
    await page.waitForTimeout(300);
    n = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.portMarks.length);
  }
  expect(n).toBe(3);
  const ms = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.portMarks);
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) expect(Math.hypot(ms[i].x - ms[j].x, ms[i].y - ms[j].y)).toBeGreaterThan(30);
  await shot(page, 'port-travel-incheon');
  const s = ms.find((m) => m.id === 'seungbong-pier')!;
  await tap(page, info, '#incCv', s.x, s.y);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).mapTabs.current)).toBe('sea');
  await expect(page.locator('#mapInfo')).toContainText('승봉도 선착장');
  await expect(page.locator('#mapPortGo')).toBeEnabled();
});

test('흔들림 줄이기에서는 막 없이 바로 옮겨 간다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '한 환경에서 본다');
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startGame(page);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'soijak-pier', false));
  await realButton(page, '#mapPortGo');
  const after = await boat(page);
  const root = await rootOf(page, 'soijak-pier');
  expect(Math.hypot(after.x - root[0], after.z - root[1])).toBeLessThan(40);
  await expect(page.locator('#portFade')).not.toHaveClass(/on/);
  await expect(page.locator('#toast')).toHaveText('소이작 선착장에 닿았어요.');
});

test('배치: 컴퓨터·폰 세로·폰 가로에서 닻은 캔버스 안에 겹치지 않고, 항구 카드와 단추가 화면 안에 들어온다. 목록에서도 고를 수 있다', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await startGame(page);
  await openMap(page);
  // 폰 가로 기본 줌에서는 일부 항구가 화면 밖이다. 세 닻을 함께 검사하기 전에 실제 전체 보기 단추로 지도를 맞춘다.
  await realButton(page, '#mapAll', touchOf(info));
  const ms = await marks(page, 3);
  const { w, h } = await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.ui.size);
  for (const m of ms) {
    expect(m.x).toBeGreaterThanOrEqual(13);
    expect(m.x).toBeLessThanOrEqual(w - 13);
    expect(m.y).toBeGreaterThanOrEqual(13);
    expect(m.y).toBeLessThanOrEqual(h - 13);
  }
  // 표끼리 겹치지 않는다: 자리가 좁아 한 표로 묶인 닻(같은 자리)은 하나로 세고, 서로 다른 표는 26 px 넘게 떨어진다
  const spots = [...new Map(ms.map((m) => [`${m.x},${m.y}`, ms.filter((v) => v.x === m.x && v.y === m.y)])).values()];
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i][0].x - spots[j][0].x, spots[i][0].y - spots[j][0].y)).toBeGreaterThanOrEqual(26);
  const shared = spots.find((g) => g.length > 1);
  if (shared) {
    // 묶인 표를 누르면 '가까운 장소'에서 고른다
    await tap(page, info, '#mapCv', shared[0].x, shared[0].y);
    await expect(page.locator('#mapInfo')).toContainText('가까운 장소');
    for (const m of shared) await expect(page.locator(`#mapInfo button[data-map-kind="port"][data-map-id="${m.id}"]`)).toBeVisible();
    await page.locator(`#mapInfo button[data-map-kind="port"][data-map-id="${shared[0].id}"]`).click();
    await expect(page.locator('#mapPortGo')).toBeVisible();
    await shot(page, `port-travel-group-${info.project.name}`);
    await page.locator('#mapSelectionClose').click();
  }
  // 장소 목록의 '항구' 묶음
  await page.locator('#mapListPanel summary').click();
  await expect(page.locator('#mapPortsH')).toBeVisible();
  await expect(page.locator('#mapPorts button')).toHaveCount(3);
  await realButton(page, '#mapPorts button[data-map-id="seungbong-pier"]', touchOf(info));
  await expect(page.locator('#mapInfo')).toContainText('승봉도 선착장');
  const vp = page.viewportSize()!;
  for (const sel of ['#mapSelection', '#mapPortGo']) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
  }
  const go = page.locator('#mapPortGo');
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  expect(await go.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // 범례에 닻 한 줄
  await page.locator('#mapLegendPanel summary').click();
  await expect(page.locator('#symPort')).toBeVisible();
  await expect(page.locator('#symPort')).toHaveText('배로 바로 갈 수 있는 항구');
  await page.locator('#mapLegendPanel summary').click();
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'seungbong-pier', false));
  await expect(page.locator('#mapSelection')).toBeVisible();
  await shot(page, `port-travel-layout-${info.project.name}`);
  expect(errors).toEqual([]);
});

test('세 항구 닻은 실제 포인터로 각각 고를 수 있고 묶인 표에서는 후보를 선택한다', async ({ page }, info) => {
  test.setTimeout(180_000);
  await startGame(page);
  await openMap(page);
  await realButton(page, '#mapAll', touchOf(info));
  const ms = await marks(page, 3);
  expect(ms.map(m => m.id).sort()).toEqual(['ijak-pier', 'seungbong-pier', 'soijak-pier']);
  for (const { id } of ms) {
    const mark = (await marks(page, 3)).find(m => m.id === id)!;
    const canvas = page.locator('#mapCv');
    expect(await canvas.evaluate((el, p) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + p.x, r.top + p.y) === el;
    }, { x: mark.x, y: mark.y })).toBe(true);
    await tap(page, info, '#mapCv', mark.x, mark.y);
    const candidate = page.locator(`#mapInfo button[data-map-kind="port"][data-map-id="${id}"]`);
    if (await candidate.isVisible()) await realButton(page, `#mapInfo button[data-map-kind="port"][data-map-id="${id}"]`, touchOf(info));
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.ui.selected)).toEqual({ kind: 'port', id });
    await expect(page.locator('#mapPortGo')).toBeVisible();
    await realButton(page, '#mapSelectionClose', touchOf(info));
  }
});

test('연습 바다: 선착장 하나에 닻 하나, 인천 전체 지도와 이어지지 않아 그쪽에는 닻이 없다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '한 환경에서 본다');
  test.setTimeout(150_000);
  await startGame(page, '/?terrain=practice-sea');
  await openMap(page);
  const ms = await marks(page, 1);
  expect(ms[0].id).toBe('practice-pier');
  await page.locator('#mapTabAll').click();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.portMarks.length)).toBe(0);
});

test('바다 시간이 정상 배속인 상태에서 항구 이동 중 정지하고 이동 뒤 다시 흐른다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시계 동작은 데스크톱에서 검증한다');
  test.setTimeout(180_000);
  await startGame(page);
  await page.evaluate(() => { (window.__iiv as unknown as Iiv).clock.comp = 60; });
  const first = await page.evaluate(() => (window.__iiv as unknown as Iiv).clock.t);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).clock.t), { timeout: 30_000 }).toBeGreaterThan(first);
  await openMap(page);
  await page.evaluate(() => (window.__iiv as unknown as Iiv).mapSheet.select('port', 'ijak-pier', false));
  await expect(page.locator('#mapPortGo')).toBeEnabled({ timeout: 60_000 });
  await page.evaluate(() => {
    const probe = window.__iiv as unknown as Iiv;
    const output: { t: number; busy: boolean }[] = [];
    (window as unknown as { portClockSamples: typeof output }).portClockSamples = output;
    const timer = window.setInterval(() => {
      output.push({ t: probe.clock.t, busy: probe.portTransition.busy });
      if (output.some(v => v.busy) && !probe.portTransition.busy) window.clearInterval(timer);
    }, 5);
  });
  await realButton(page, '#mapPortGo');
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).portTransition.busy), { timeout: 60_000 }).toBe(false);
  const samples = await page.evaluate(() => (window as unknown as { portClockSamples: { t: number; busy: boolean }[] }).portClockSamples);
  const frozen = samples.filter(v => v.busy);
  expect(frozen.length).toBeGreaterThanOrEqual(2);
  expect(Math.max(...frozen.map(v => v.t)) - Math.min(...frozen.map(v => v.t))).toBeLessThan(1e-9);
  const after = await page.evaluate(() => (window.__iiv as unknown as Iiv).clock.t);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).clock.t), { timeout: 30_000 }).toBeGreaterThan(after);
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).clock.comp)).toBe(60);
});

test('휴대폰에서 항구 목록을 터치해 확인한 뒤 이동하고 바로 내릴 수 있다', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '휴대폰의 세로·가로 터치를 검증한다');
  test.setTimeout(180_000);
  await startGame(page);
  await openMap(page);
  const before = await boat(page);
  const list = page.locator('#mapListPanel');
  if (!(await list.evaluate((el: HTMLDetailsElement) => el.open))) await list.locator('summary').tap();
  const button = page.locator('#mapPorts button').filter({ hasText: '승봉도 선착장' });
  await expect(button).toBeVisible();
  await button.tap();
  await expect(page.locator('#mapPortGo')).toBeEnabled({ timeout: 60_000 });
  const still = await boat(page);
  expect([still.x, still.z]).toEqual([before.x, before.z]);
  await realButton(page, '#mapPortGo', true);
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).portTransition.busy), { timeout: 60_000 }).toBe(false);
  const after = await boat(page);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(40);
  expect(after.act).toBe('land');
  expect(after.v).toBe(0);
  await expect(page.locator('#act')).toBeEnabled();
});
