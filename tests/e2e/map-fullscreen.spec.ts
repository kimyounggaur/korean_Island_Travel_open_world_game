import { expect, test, type Page } from '@playwright/test';

type View = { k: number; ox: number; oz: number };
type Probe = { ready: boolean; incheon: { size: { w: number; h: number }; view: View }; mapSheet: { ui: { size: { w: number; h: number }; view: View; selected: { kind: string; id: string } | null } } };
const localView = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Probe).mapSheet.ui.view);

async function start(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.locator('#bMap').focus();
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
}

async function fillsViewport(page: Page): Promise<void> {
  // Software WebGL rendering can delay browser layout on the shared runner.
  // Keep the exact 1px geometry assertion, but use the suite's software-renderer
  // budget and report actual dimensions instead of an opaque Boolean on failure.
  const timeout = process.env.PW_SWIFTSHADER === '1' ? 60_000 : 10_000;
  try {
    await expect.poll(async () => {
      const box = await page.locator('#seaMap').boundingBox();
      const vp = page.viewportSize();
      if (!box || !vp) return false;
      return Math.abs(box.x) <= 1 && Math.abs(box.y) <= 1 &&
        Math.abs(box.width - vp.width) <= 1 && Math.abs(box.height - vp.height) <= 1;
    }, { timeout }).toBe(true);
  } catch (error) {
    const box = await page.locator('#seaMap').boundingBox();
    const viewport = page.viewportSize();
    const css = await page.locator('#seaMap').evaluate(el => ({
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      transform: getComputedStyle(el).transform,
    }));
    console.error('해도 화면 크기 판정 실패:', {box, viewport, ...css});
    throw error;
  }
}

test('해도는 전체 화면에 펼쳐지고, 두 보기와 닫기·포커스 복귀가 작동한다', async ({ page }, info) => {
  await start(page);
  await fillsViewport(page);
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
  for (const tab of ['#mapTabSea', '#mapTabAll', '#mapSearch', '#seaMap [data-close]', '#mapIn', '#mapOut', '#mapAll', '#mapHere']) {
    const box = await page.locator(tab).boundingBox();
    expect(box?.height, `${tab} 터치 영역 높이`).toBeGreaterThanOrEqual(44);
    expect(box?.width, `${tab} 터치 영역 너비`).toBeGreaterThanOrEqual(44);
    await expect(page.locator(tab)).toBeInViewport();
  }
  await expect(page.locator('#mapCv')).toBeVisible();
  await expect(page.locator('#seaMap [data-close]')).toBeInViewport();
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).mapSheet.ui.size.w > 100);
  const base = await localView(page);
  const canvasBox = (await page.locator('#mapCv').boundingBox())!;
  expect(canvasBox.width).toBeGreaterThanOrEqual(page.viewportSize()!.width * 0.75);
  expect(canvasBox.height).toBeGreaterThan(100);
  expect(await page.locator('#seaMap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:`test-results/screens/fullscreen-map-local-${info.project.name}.png`});
  if (info.project.name !== 'desktop') {
    // 두 손가락을 벌리고 놓을 때 배율만 바뀌며 마커가 잘못 선택되지 않는다.
    await page.locator('#mapCv').evaluate(cv => {
      const r = cv.getBoundingClientRect();
      const send = (type: string, id: number, dx: number) => cv.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: id === 31,
        clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2, bubbles: true, cancelable: true,
      }));
      send('pointerdown', 31, -20); send('pointerdown', 32, 20);
      send('pointermove', 31, -50); send('pointermove', 32, 50);
      send('pointerup', 31, -50); send('pointerup', 32, 50);
    });
    await expect.poll(() => localView(page).then(v => v.k)).toBeGreaterThan(base.k * 1.8);
    expect(await page.evaluate(() => (window.__iiv as unknown as Probe).mapSheet.ui.selected)).toBeNull();
    await page.locator('#mapAll').click();
    await expect.poll(() => localView(page).then(v => v.k)).toBeCloseTo(base.k, 6);
  }
  await page.locator('#mapIn').click();
  await expect.poll(() => localView(page).then(v => v.k)).toBeGreaterThan(base.k);
  const zoomed = await localView(page);
  await page.locator('#mapAll').click();
  await expect.poll(() => localView(page).then(v => v.k)).toBeCloseTo(base.k, 6);
  await page.locator('#mapIn').click();
  await expect.poll(() => localView(page).then(v => v.k)).toBeCloseTo(zoomed.k, 6);
  await page.locator('#mapListPanel summary').click();
  await expect(page.locator('#mapSpots button')).toHaveCount(3);
  await page.locator('#mapSpots button').filter({ hasText: '큰풀안 앞 관측 부표' }).click();
  await expect(page.locator('#mapInfo')).toContainText('큰풀안 앞 관측 부표');
  await expect(page.locator('#mapSelectionClose')).toBeInViewport();
  await page.screenshot({path:`test-results/screens/fullscreen-map-local-selection-${info.project.name}.png`});
  const localSelectedView = await localView(page);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#incCv')).toBeVisible();
  await expect(page.locator('#incList li')).toHaveCount(197);
  await page.waitForFunction(() => ((window.__iiv as unknown as Probe).incheon.size.w ?? 0) > 100);
  const before = await page.evaluate(() => (window.__iiv as unknown as Probe).incheon.view.k);
  await page.locator('#incIn').click();
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).incheon.view.k)).toBeGreaterThan(before);
  expect(await page.locator('#seaMap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:`test-results/screens/fullscreen-map-${info.project.name}.png`});
  await page.locator('#mapTabSea').click();
  await expect(page.locator('#mapInfo')).toContainText('큰풀안 앞 관측 부표');
  await expect.poll(() => localView(page)).toEqual(localSelectedView);
  await page.locator('#mapSelectionClose').click();
  await page.locator('#mapTabAll').click();
  await page.locator('#seaMap [data-close]').click();
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await expect(page.locator('#bMap')).toBeFocused();
  await page.locator('#bMap').click();
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await expect(page.locator('#bMap')).toBeFocused();
});

test('열린 해도는 화면 크기가 바뀌어도 화면을 채우고, 다른 패널은 기존 크기다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '화면 크기 변경은 하나의 브라우저에서 확인');
  await start(page);
  await fillsViewport(page);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incCv')).toBeVisible();
  await page.setViewportSize({width: 760, height: 500});
  await fillsViewport(page);
  await expect(page.locator('#seaMap [data-close]')).toBeInViewport();
  await page.locator('#mapTabSea').click();
  await expect(page.locator('#mapCv')).toBeVisible();
  await page.locator('#mapIn').click();
  await page.locator('#mapIn').click();
  const center = () => page.evaluate(() => {
    const u = (window.__iiv as unknown as Probe).mapSheet.ui;
    return { x:(u.size.w/2-u.view.ox)/u.view.k, z:(u.size.h/2-u.view.oz)/u.view.k, w:u.size.w };
  });
  const old = await center();
  await page.setViewportSize({width: 400, height: 800});
  await fillsViewport(page);
  await expect.poll(() => center().then(s => s.w)).toBeLessThan(old.w);
  const changed = await center();
  expect(Math.hypot(changed.x-old.x, changed.z-old.z)).toBeLessThan(5);
  await expect(page.locator('#seaMap [data-close]')).toBeInViewport();
  await page.setViewportSize({width: 320, height: 568});
  await fillsViewport(page);
  await expect(page.locator('#seaMap [data-close]')).toBeInViewport();
  await expect(page.locator('#mapSearch')).toBeInViewport();
  expect(await page.locator('#seaMap').evaluate(e => e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:'test-results/screens/chart-remaster-narrow-320.png'});
  await page.locator('#seaMap [data-close]').click();
  await page.setViewportSize({width: 1280, height: 720});
  await page.locator('#bSettings').click();
  const settings = await page.locator('#settings').boundingBox();
  expect(settings).not.toBeNull();
  expect(settings!.width).toBeLessThan(1000);
});
