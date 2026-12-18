import { expect, test, type Page } from '@playwright/test';

// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 시간을 움직여 본다.
type Probe = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  info: () => { calls: number; triangles: number };
  places: { start: { x: number; z: number }; piers: unknown[]; viewpoints: unknown[]; labels: unknown[] } | null;
  scale: number;
  treeCount: number;
  pierCount: number;
  labelCount: number;
  crest: number | null;
  heightAt: (x: number, z: number) => number;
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

test('처음부터 대이작도 권역이 열리고, 나무·선착장·이름표가 있다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const p = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    return { crest: q.crest, trees: q.treeCount, piers: q.pierCount, labels: q.labelCount, scale: q.scale, places: q.places, calls: q.info().calls };
  });
  // 물때 카드의 점선은 '풀등' 꼭대기(−2.0 m)
  expect(p.crest).toBe(-2);
  expect(p.scale).toBeCloseTo(0.25);
  expect(p.places).not.toBeNull();
  expect(p.piers).toBe(3); // 큰풀안은 부두가 아니라 해변이라 선착장이 세 곳(F-1)
  expect(p.places!.viewpoints).toHaveLength(3);
  expect(p.trees).toBeGreaterThanOrEqual(150);
  expect(p.trees).toBeLessThanOrEqual(400);
  // 이름표 10개: 큰 섬 셋, 목섬, 바다에서 보는 섬 다섯(사승봉도·상공경도·금도·하공경도·벌안(벌도)), 풀등
  expect(p.labels).toBe(10);

  // 이름표는 화면 위 글자(HTML)다. 시작 화면 뒤에서도 바다 위에 놓여 있다.
  await expect(page.locator('#labels .islandLabel')).toHaveCount(10);
  await page.locator('#go').click();
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#labels .islandLabel')].map((e) => ({ t: e.textContent, o: Number(e.style.opacity || 0) })),
  );
  expect(seen.filter((l) => l.o > 0.3).length).toBeGreaterThanOrEqual(2);

  // 그리는 양: 나무·선착장이 더해져도 폰 목표(그리기 150번, 삼각형 30만) 안
  const r = await page.evaluate(() => (window.__iiv as unknown as Probe).info());
  expect(r.calls).toBeGreaterThan(0);
  expect(r.calls).toBeLessThanOrEqual(150);
  expect(r.triangles).toBeLessThanOrEqual(300_000);
  console.log(`[${info.project.name}] 나무 ${p.trees}그루, 선착장 ${p.piers}곳, 그리기 ${r.calls}번, 삼각형 ${r.triangles}개`);

  // 사리 썰물 가까이: 풀등이 드러나고 이름표 '풀등'이 보인다
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.setT(q.nextExtreme(1.13, 'low')! - 0.2);
  });
  await page.waitForTimeout(500);
  const shot = await page.screenshot({ path: `test-results/screens/ijak-lowtide-${info.project.name}.png` });
  await info.attach('썰물의 풀등', { body: shot, contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('?terrain=practice-sea 로 연습 바다가 그대로 열린다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/?terrain=practice-sea');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const p = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    return { crest: q.crest, piers: q.pierCount, labels: q.labelCount, trees: q.treeCount, calls: q.info().calls, start: q.places?.start };
  });
  expect(p.crest).toBe(-2);
  expect(p.piers).toBe(1);
  expect(p.labels).toBe(3);
  expect(p.trees).toBeGreaterThan(20);
  expect(p.start).toMatchObject({ x: 100, z: -214.75 });
  expect(p.calls).toBeLessThanOrEqual(150);
  await page.locator('#go').click();
  await page.waitForTimeout(400);
  const shot = await page.screenshot({ path: `test-results/screens/practice-${info.project.name}.png` });
  await info.attach('연습 바다', { body: shot, contentType: 'image/png' });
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
