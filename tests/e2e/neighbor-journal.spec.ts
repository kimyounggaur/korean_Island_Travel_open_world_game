import { expect, test, type Page } from '@playwright/test';

type Slot = 'low' | 'high';
type Photo = { id: string; clock: string; level: number; t: number };
type Probe = {
  ready: boolean;
  clock: { t: number };
  play: { boat: { x: number; z: number } };
  mapSheet: { ui: { selected: unknown; view: unknown; size: { w: number } } };
  stamps: { all: () => unknown[] };
  journal: {
    addPhoto: (x: { vp: string; slot: Slot; blob: Blob; clock: string; level: number; t: number }) => Promise<unknown>;
    pair: (id: string) => { low: Photo | null; high: Photo | null };
    count: () => number; quiz: unknown; unseen: number;
  };
};
const spots = ['buoy-keunpulan', 'soijak-lookout'];
const link = (page: Page, spot: string) => page.locator(`#jBody button[data-neighbor-spot="${spot}"]`);
const panel = (page: Page) => page.locator('#jNeighborReading');
const state = (page: Page) => page.evaluate((ids) => {
  const p = window.__iiv as unknown as Probe;
  const record = (photo: Photo | null) => photo && ({ id: photo.id, clock: photo.clock, level: photo.level, t: photo.t });
  return { t: p.clock.t, boat: { x: p.play.boat.x, z: p.play.boat.z }, stamps: p.stamps.all(), count: p.journal.count(), quiz: p.journal.quiz, unseen: p.journal.unseen,
    pairs: ids.map(id => { const pair = p.journal.pair(id); return [record(pair.low), record(pair.high)]; }) };
}, spots);
const mapState = (page: Page) => page.evaluate(() => {
  const p = window.__iiv as unknown as Probe;
  return { selected: p.mapSheet.ui.selected, view: p.mapSheet.ui.view };
});
async function add(page: Page, vp: string, slot: Slot) {
  await page.evaluate(async ({ vp, slot }) => {
    const p = window.__iiv as unknown as Probe;
    // 사진기 자체의 시험은 photo.spec.ts. 여기서는 유효한 소형 이미지와 저장 인터페이스로 쌍만 마련한다.
    const canvas = document.createElement('canvas');
    canvas.width = 6; canvas.height = 4;
    const g = canvas.getContext('2d')!;
    g.fillStyle = slot === 'low' ? '#c8a06b' : '#125876';
    g.fillRect(0, 0, 6, 4);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('png')), 'image/png'));
    await p.journal.addPhoto({ vp, slot, blob, clock: slot === 'low' ? '06:00' : '12:00', level: slot === 'low' ? -2.5 : 2, t: slot === 'low' ? 6 : 12 });
  }, { vp, slot });
}

test('같은 지점의 짝 사진에만 김포 독도 연결이 나오고 사진·퀴즈·해도와 항해록 초점이 보존된다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await page.locator('#bJournal').click();
  await expect(page.locator('#journal')).toHaveClass(/open/);
  const links = page.locator('#jBody button[data-neighbor-spot]');
  await expect(links).toHaveCount(0);
  await add(page, spots[0], 'low');
  await expect(links).toHaveCount(0);
  await add(page, spots[1], 'high');
  await expect(links).toHaveCount(0);
  await add(page, spots[0], 'high');
  await expect(links).toHaveCount(1);
  await expect(link(page, spots[0])).toBeVisible();
  await add(page, spots[1], 'low');
  await expect(links).toHaveCount(2);
  // 기존 항해록 물음은 그대로 응답할 수 있다.
  await page.locator('#quiz button[data-quiz]').first().click();
  await expect(page.locator('#qFb')).not.toBeEmpty();
  await page.locator('#journal [data-close]').click();

  // 기존 '이 바다' 해도 관측 지점 → 항해록 경로에서 열기.
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).mapSheet.ui.size.w > 100);
  const drawer = page.locator('#mapListPanel');
  if (!(await drawer.evaluate(e => (e as HTMLDetailsElement).open))) await drawer.locator('summary').click();
  await page.locator('#mapSpots button[data-map-id="buoy-keunpulan"]').click();
  await expect(page.locator('#mapInfo')).toContainText('큰풀안 앞 관측 부표');
  const originalMap = await mapState(page);
  await page.locator('#mapInfo').getByRole('button', { name: /항해록/ }).click();
  await expect(page.locator('#journal')).toHaveClass(/open/);
  await expect(links).toHaveCount(2);
  const feedback = await page.locator('#qFb').textContent();
  const open = link(page, spots[1]);
  await open.scrollIntoViewIfNeeded();
  await open.focus();
  const offset = await page.locator('#journal').evaluate(el => el.scrollTop);
  await open.click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('#jBody')).toBeHidden();
  expect(await page.locator('#jBody').evaluate(el => (el as HTMLElement).inert)).toBe(true);
  await expect(panel(page).locator('.neighbor-card')).toHaveAttribute('data-neighbor-id', 'gp-dokdo');
  await panel(page).locator('.neighbor-toggle').click();
  await expect(panel(page).locator('.neighbor-card')).toHaveAttribute('data-layer', 'record');
  const before = await state(page);
  await panel(page).locator('.neighbor-sources-toggle').click();
  await page.waitForTimeout(300);
  expect(await state(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(panel(page).locator('.neighbor-sources')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#jBody')).toBeVisible();
  expect(await page.locator('#jBody').evaluate(el => (el as HTMLElement).inert)).toBe(false);
  await expect(open).toBeFocused();
  expect(await page.locator('#journal').evaluate(el => el.scrollTop)).toBeCloseTo(offset, 0);
  expect(await page.locator('#qFb').textContent()).toBe(feedback);
  const after = await state(page);
  expect(after.pairs).toEqual(before.pairs);
  expect(after.quiz).toEqual(before.quiz);
  expect(after.count).toBe(before.count);
  expect(after.stamps).toEqual(before.stamps);
  expect(after.unseen).toBe(before.unseen);
  await expect(links).toHaveCount(2);

  // J는 관찰 패널부터 닫고, 다시 누르면 기존 해도를 복원한다.
  await open.click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('KeyJ');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('#journal')).toHaveClass(/open/);
  await page.keyboard.press('KeyJ');
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#mapInfo')).toContainText('큰풀안 앞 관측 부표');
  expect(await mapState(page)).toEqual(originalMap);
  expect(errors).toEqual([]);
});
