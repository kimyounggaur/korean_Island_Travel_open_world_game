import { expect, test, type Page } from '@playwright/test';

type Probe = { ready: boolean; clock: { t: number }; input: { read: () => { x: number; y: number } }; play: { boat: { x: number; z: number } } };
const dialog = (page: Page) => page.locator('#globalSearch');
const input = (page: Page) => page.locator('#searchInput');

async function openSearch(page: Page, from: string) {
  await page.locator(from).focus();
  await page.locator(from).click();
  await expect(dialog(page)).toBeVisible();
  expect(await dialog(page).evaluate((el) => el.matches(':modal'))).toBe(true);
}

test('출항 전 검색에서 롤북 설명을 찾고 결과의 원래 장으로 이동한다', async ({ page }) => {
  await page.goto('/');
  await openSearch(page, '#stSearch');
  await input(page).fill('물때');
  const results = page.locator('#searchResults button[data-kind="rollbook"]');
  await expect(results.first()).toBeVisible();
  await expect(page.locator('#searchStatus')).not.toBeEmpty();
  await results.first().click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('#rollbook')).toBeVisible();
  await expect(page.locator('#rbContent')).toContainText('물때');
  await page.locator('#rbClose').click();
  await expect(page.locator('#start')).toBeVisible();
});

test('검색 입력은 안전하게 처리하며 결과가 없으면 상태를 알린다', async ({ page }) => {
  await page.goto('/');
  await openSearch(page, '#stSearch');
  await input(page).fill('<img src=x onerror=alert(1)>');
  await expect(page.locator('#searchResults img')).toHaveCount(0);
  await expect(page.locator('#searchStatus')).not.toBeEmpty();
  await input(page).fill('no_such_result_314159');
  await expect(page.locator('#searchResults button[data-kind]')).toHaveCount(0);
  await expect(page.locator('#searchStatus')).not.toBeEmpty();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('#stSearch')).toBeFocused();
});

test('항해 중 검색은 물때와 조작을 멈추고 닫은 다음 재개한다', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await openSearch(page, '#bSearch');
  const getState = () => page.evaluate(() => {
    const p = window.__iiv as unknown as Probe;
    return { t: p.clock.t, x: p.play.boat.x, z: p.play.boat.z, axes: p.input.read() };
  });
  const before = await getState();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  const after = await getState();
  await page.keyboard.up('KeyW');
  expect(after.t).toBeCloseTo(before.t, 7);
  expect(after.axes).toEqual({ x: 0, y: 0 });
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(.001);
  await page.locator('#searchClose').click();
  await expect(page.locator('#bSearch')).toBeFocused();
  await expect.poll(async () => (await getState()).t).toBeGreaterThan(after.t);
});

test('섬 검색 결과는 실제 해도에 해당 섬을 선택한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '해도 이동은 같은 데이터이므로 한 환경에서 확인');
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await openSearch(page, '#bSearch');
  await input(page).fill('대이작도');
  const result = page.locator('#searchResults article').filter({ hasText: '대이작도' }).locator('button[data-kind="island"]').first();
  await expect(result).toBeVisible();
  await result.click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#incInfo')).toContainText('대이작도');
});

test('기기에 저장한 도장과 사진은 다시 열어도 검색되고 항해록으로 이동한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '개인 저장 검사는 한 환경에서 수행');
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await page.evaluate(async () => {
    const p = window.__iiv as unknown as {
      stamps: { add(s: {id: string; title: string; clock: string; level: number}): boolean };
      journal: { addPhoto(s: {vp: string; slot: 'free'; blob: Blob; clock: string; level: number; t: number}): Promise<unknown> };
    };
    p.stamps.add({ id: 'search-test-stamp', title: '테스트 발견 도장', clock: '12:34', level: 0 });
    await p.journal.addPhoto({ vp: '', slot: 'free', blob: new Blob(['test image'], { type: 'image/png' }), clock: '14:21', level: 0, t: 1 });
  });
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await openSearch(page, '#bSearch');
  await input(page).fill('테스트 발견 도장');
  const result = page.locator('#searchResults button[data-kind="journal"]').first();
  await expect(result).toBeVisible();
  await input(page).fill('앨범 사진');
  await expect(page.locator('#searchResults button[data-kind="journal"]').first()).toBeVisible();
  await result.click();
  await expect(page.locator('#journal')).toHaveClass(/open/);
});

test('소이작 창작 안내의 검색 결과를 골라 기존 섬 카드와 관측점, 롤북으로 이동한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '실제 결과 연결은 같은 공개 자료이므로 한 환경에서 실행');
  await page.goto('/');
  await openSearch(page, '#stSearch');
  await input(page).fill('우체통');
  await page.locator('#searchResults button[data-kind="rollbook"][data-id="soijak-mail"]').click();
  const last = page.locator('#rbContent article').filter({ has: page.locator('img[data-filename="soijak-mail.webp"]') });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: .01 });
  await page.locator('#rbClose').click();
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  for (const query of ['민서', '화실']) {
    await openSearch(page, '#bSearch');
    await input(page).fill(query);
    await page.locator('#searchResults button[data-kind="card"][data-id="soijak"]').click();
    await expect(page.locator('#islandCard')).toHaveClass(/open/);
    await expect(page.locator('#cardBody')).toContainText('섬에서 할 일');
    await expect(page.locator('#cardBody')).toContainText('게임 속 창작 활동');
    await expect(page.locator('#cardBody')).toContainText('그림대 전시');
    await page.locator('#islandCard [data-close]').click();
  }
  for (const [query, id, title] of [['두 물때', 'soijak-lookout', '풀등전망대'], ['두 시선', 'buoy-keunpulan', '큰풀안']]) {
    await openSearch(page, '#bSearch');
    await input(page).fill(query);
    await page.locator(`#searchResults button[data-kind="observation"][data-id="${id}"]`).click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#mapInfo h3')).toContainText(title);
    await page.locator('#seaMap [data-close]').click();
  }
});
