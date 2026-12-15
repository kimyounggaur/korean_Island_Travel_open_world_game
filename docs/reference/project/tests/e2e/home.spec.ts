import { expect, test, type Page } from '@playwright/test';

// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 시간을 움직여 본다.
type Probe = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  info: () => { calls: number; triangles: number };
};
declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url ?? '';
    // 글꼴(Google Fonts)을 못 받는 환경이면 생기는 오류는 게임과 무관하다
    if (/fonts\.(googleapis|gstatic)\.com/.test(loc) || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

test('바다가 뜨고 물때 카드가 움직인다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('#start')).toBeVisible();
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);

  // 썰물 30분 전으로 옮기면 물 높이가 음수로 보인다
  const low = await page.evaluate(() => {
    const p = window.__iiv as unknown as Probe;
    const t = p.nextExtreme(1.13, 'low')!;
    p.setT(t - 0.5);
    return { t, lv: p.level(t - 0.5) };
  });
  expect(low.lv).toBeLessThan(-3);
  await expect(page.locator('#tnum')).toHaveText(/^−\d\.\d m$/);
  await page.waitForTimeout(600);

  // 그리는 양이 폰 목표 안
  const r = await page.evaluate(() => (window.__iiv as unknown as Probe).info());
  expect(r.calls).toBeGreaterThan(0);
  expect(r.calls).toBeLessThanOrEqual(150);
  expect(r.triangles).toBeLessThanOrEqual(300_000);

  const shot = await page.screenshot({ path: `test-results/screens/sea-${info.project.name}.png` });
  await info.attach('바다', { body: shot, contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('설정에서 시간 압축을 바꾸면 물때 카드 글자가 바뀐다', async ({ page }) => {
  await page.goto('/');
  await page.locator('#go').click();
  await page.locator('#bSettings').click();
  await page.locator('#segComp button[data-v="30"]').click();
  await expect(page.locator('#compNote')).toContainText('30분');
  await page.locator('#settings [data-close]').click();
  await expect(page.locator('#tcomp')).toHaveText('1분 = 바다 30분');
});

test('폰 세로 화면에서 알림 자리가 물때 카드와 겹치지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', '폰 화면에서만 본다');
  await page.goto('/');
  await page.locator('#go').click();
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const tide = await page.locator('#tide').boundingBox();
  const msgs = await page.locator('#msgs').boundingBox();
  expect(tide && msgs).toBeTruthy();
  expect(msgs!.y).toBeGreaterThanOrEqual(tide!.y + tide!.height - 1);
});
