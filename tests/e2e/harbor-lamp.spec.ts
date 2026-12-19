import { expect, test, type Page } from '@playwright/test';

// F-4-1: 대이작항 등대 불빛(항구 상세 설계서 6-5)을 본다.
// - 낮에는 꺼져 있고 그려지지 않는다(밝기 0).
// - 밤에는 화면 시간(실제 초) 5초마다 한 번 깜빡인다: 0.25초 밝아짐, 0.5초 머묾, 0.75초 어두워짐, 나머지 8%.
// - 흔들림 줄이기가 켜지면 깜빡이지 않고 60%로 늘 켜 둔다.
// - 불빛이 없는 바다(연습 바다)에는 불빛 객체 자체가 없다.
type Lamp = { count: number; night: number; level: number; drawn: boolean; px: number; t: number; calm: boolean };
type Obj = { visible: boolean } | null;
type Iiv = {
  ready: boolean;
  clock: { comp: number; clockOffset: number };
  setT: (t: number) => void;
  lamp: () => Lamp | null;
  settings: { set: (v: { calm: boolean }) => void };
  sea: { scene: { getObjectByName: (n: string) => Obj } };
};

declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

test.beforeEach(async ({ page }) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
});

async function open(page: Page, query = ''): Promise<void> {
  await page.goto('/' + query);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
}

/** 하루 중 hour시로 맞추고 시계를 세운다(바다 시간만 멈추고 화면 시간은 그대로 흐른다) */
const setHour = (page: Page, hour: number) =>
  page.evaluate((h) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.clock.clockOffset = 0;
    q.setT(h);
  }, hour);

/** 화면 시간이 seconds초 흐를 때까지 매 프레임 불빛 상태를 모은다(느린 기기에서도 화면 시간 기준으로 잰다) */
const sample = (page: Page, seconds: number) =>
  page.evaluate(
    (span) =>
      new Promise<Lamp[]>((resolve) => {
        const q = window.__iiv as unknown as Iiv;
        const out: Lamp[] = [];
        let first = -1;
        const tick = () => {
          const s = q.lamp();
          if (s && (out.length === 0 || s.t !== out[out.length - 1].t)) {
            if (first < 0) first = s.t;
            out.push(s);
            if (s.t - first >= span) return resolve(out);
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    seconds,
  );

/** 설계서 6-5의 곡선(시험용으로 따로 적은 사본). 화면 시간 t, 등대 주기 5초 */
function expected(t: number): number {
  const p = ((t % 5) + 5) % 5;
  if (p < 0.25) return 0.08 + 0.92 * (p / 0.25);
  if (p < 0.75) return 1;
  if (p < 1.5) return 1 - 0.92 * ((p - 0.75) / 0.75);
  return 0.08;
}

const lampVisible = (page: Page) =>
  page.evaluate(() => {
    const o = (window.__iiv as unknown as Iiv).sea.scene.getObjectByName('harbor-lamp');
    return o ? o.visible : null;
  });

test.describe('대이작항 등대 불빛', () => {
  test('낮에는 꺼져 있고 그리지 않는다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '불빛 계산은 화면 크기와 상관없다');
    await open(page);
    await setHour(page, 12);
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => (window.__iiv as unknown as Iiv).lamp());
    expect(s).toMatchObject({ count: 1, night: 0, level: 0, drawn: false });
    expect(await lampVisible(page)).toBe(false);
  });

  test('밤에는 5초마다 한 번 깜빡인다(화면 시간 기준, 바다 시간이 빨라도 같다)', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '불빛 계산은 화면 크기와 상관없다');
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 120_000);
    await open(page);
    await setHour(page, 0);
    // 바다 시간을 60배로 흘려도 깜빡임은 화면 시간을 따라야 한다
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 60;
    });
    await page.waitForTimeout(400);
    const xs = await sample(page, 11);
    expect(xs.length).toBeGreaterThan(10);
    expect(xs.every((x) => x.count === 1 && x.night > 0.99 && !x.calm)).toBe(true);
    // 모든 표본이 곡선을 따른다
    for (const x of xs) expect(Math.abs(x.level - expected(x.t)), `t=${x.t}`).toBeLessThan(1e-6);
    // 밝아진 적도 있고 8%까지 내려간 적도 있다
    expect(Math.max(...xs.map((x) => x.level))).toBeGreaterThan(0.95);
    expect(Math.min(...xs.map((x) => x.level))).toBeCloseTo(0.08, 6);
    // 밝아지는 순간(0.5를 처음 넘는 때)이 두 번 이상 있고 간격이 5초다
    const edges: number[] = [];
    for (let i = 1; i < xs.length; i++) if (xs[i - 1].level < 0.5 && xs[i].level >= 0.5) edges.push(xs[i].t);
    expect(edges.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < edges.length; i++) expect(edges[i] - edges[i - 1]).toBeGreaterThan(4.4);
    for (let i = 1; i < edges.length; i++) expect(edges[i] - edges[i - 1]).toBeLessThan(5.6);
    expect(xs.some((x) => x.drawn)).toBe(true);
    expect(await lampVisible(page)).toBe(true);
  });

  test('흔들림 줄이기를 켜면 깜빡이지 않고 60%로 늘 켜져 있다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '불빛 계산은 화면 크기와 상관없다');
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 120_000);
    await open(page);
    await setHour(page, 0);
    await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.set({ calm: true }));
    await page.waitForTimeout(400);
    const xs = await sample(page, 6);
    expect(xs.length).toBeGreaterThan(5);
    expect(xs.every((x) => x.calm)).toBe(true);
    expect([...new Set(xs.map((x) => x.level))]).toEqual([0.6]);
    expect(xs.every((x) => x.drawn)).toBe(true);
    // 흔들림 줄이기를 다시 끄면 깜빡임이 돌아온다
    await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.set({ calm: false }));
    const ys = await sample(page, 6);
    expect(ys.every((x) => !x.calm)).toBe(true);
    expect(new Set(ys.map((x) => x.level)).size).toBeGreaterThan(2);
  });

  test('해가 지면 켜지고 해가 뜨면 다시 꺼진다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '불빛 계산은 화면 크기와 상관없다');
    await open(page);
    const levels: number[] = [];
    for (const h of [12, 0, 12]) {
      await setHour(page, h);
      await expect.poll(async () => (await page.evaluate(() => (window.__iiv as unknown as Iiv).lamp()))?.night ?? -1,
        { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeCloseTo(h === 0 ? 1 : 0, 2);
      levels.push((await page.evaluate(() => (window.__iiv as unknown as Iiv).lamp()))!.night);
    }
    expect(levels[0]).toBe(0);
    expect(levels[1]).toBeGreaterThan(0.99);
    expect(levels[2]).toBe(0);
  });

  test('불빛이 없는 연습 바다에는 불빛 객체가 없다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '불빛 계산은 화면 크기와 상관없다');
    await open(page, '?terrain=practice-sea');
    await setHour(page, 0);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lamp())).toBeNull();
    expect(await lampVisible(page)).toBeNull();
  });
});
