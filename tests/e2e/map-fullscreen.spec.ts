import { expect, test, type Page } from '@playwright/test';

type Probe = { ready: boolean; incheon: { size: { w: number; h: number }; view: { k: number } } };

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
  await expect.poll(async () => {
    const box = await page.locator('#seaMap').boundingBox();
    const vp = page.viewportSize();
    if (!box || !vp) return false;
    return Math.abs(box.x) <= 1 && Math.abs(box.y) <= 1 &&
      Math.abs(box.width - vp.width) <= 1 && Math.abs(box.height - vp.height) <= 1;
  }, { timeout: 10000 }).toBe(true);
}

test('해도는 전체 화면에 펼쳐지고, 두 보기와 닫기·포커스 복귀가 작동한다', async ({ page }, info) => {
  await start(page);
  await fillsViewport(page);
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
  for (const tab of ['#mapTabSea', '#mapTabAll']) {
    const box = await page.locator(tab).boundingBox();
    expect(box?.height, `${tab} 터치 영역`).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator('#mapCv')).toBeVisible();
  await expect(page.locator('#seaMap [data-close]')).toBeInViewport();
  await page.screenshot({path:`test-results/screens/fullscreen-map-local-${info.project.name}.png`});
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
  await page.locator('#seaMap [data-close]').click();
  await page.setViewportSize({width: 1280, height: 720});
  await page.locator('#bSettings').click();
  const settings = await page.locator('#settings').boundingBox();
  expect(settings).not.toBeNull();
  expect(settings!.width).toBeLessThan(1000);
});
