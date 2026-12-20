import { expect, test, type Page } from '@playwright/test';

type View = { k: number; ox: number; oz: number };
type Spot = { id: string; name: string; x: number; z: number };
type Selection = { kind: string; id: string } | null;
type Probe = {
  ready: boolean;
  clock: { t: number };
  input: { read: () => { x: number; y: number } };
  play: { boat: { x: number; z: number } };
  obsSpots: Spot[];
  mapSheet: { toPx: (x: number, z: number) => [number, number]; ui: { view: View; size: { w: number; h: number }; selected: Selection } };
  journal: {
    count: () => number;
    addPhoto: (x: { vp: string; slot: 'low' | 'high' | 'free'; blob: Blob; t: number; level: number; clock: string }) => Promise<unknown>;
  };
};
const getState = (page: Page) => page.evaluate(() => {
  const p = window.__iiv as unknown as Probe;
  return { selection: p.mapSheet.ui.selected, view: p.mapSheet.ui.view, size: p.mapSheet.ui.size, t: p.clock.t, boat: { x: p.play.boat.x, z: p.play.boat.z }, count: p.journal.count(), axis: p.input.read() };
});
async function start(page: Page, route = '/') {
  await page.goto(route);
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).mapSheet.ui.size.w > 100);
}
async function selectSpot(page: Page, name: string) {
  const details = page.locator('#mapListPanel');
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await details.locator('summary').click();
  await page.locator('#mapSpots button').filter({ hasText: name }).click();
  await expect(page.locator('#mapInfo')).toContainText(name);
}

test('지도 키보드·드래그·검색 취소는 뷰와 시계를 보존하고 실제 관측점 검색은 정확한 ID를 선택한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '입력 및 검색 연동은 마우스/키보드가 있는 환경에서 검증');
  await start(page);
  const base = await getState(page);
  await page.locator('#mapCv').focus();
  await page.keyboard.press('+');
  await expect.poll(() => getState(page).then(s => s.view.k)).toBeGreaterThan(base.view.k);
  const zoomed = await getState(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => getState(page).then(s => Math.abs(s.view.ox - zoomed.view.ox))).toBeGreaterThan(1);
  const keyboardPan = await getState(page);
  const box = (await page.locator('#mapCv').boundingBox())!;
  // 지도 중심에서 끌기: 좌표가 이동하고 선택은 발생하지 않는다.
  await page.mouse.move(box.x + box.width * .48, box.y + box.height * .48);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .55, box.y + box.height * .53, { steps: 7 });
  await page.mouse.up();
  await expect.poll(() => getState(page).then(s => Math.abs(s.view.ox - keyboardPan.view.ox))).toBeGreaterThan(5);
  expect((await getState(page)).selection).toBeNull();
  expect((await getState(page)).axis).toEqual({ x: 0, y: 0 });
  await page.keyboard.press('0');
  await expect.poll(() => getState(page).then(s => s.view.k)).toBeCloseTo(base.view.k, 6);
  await selectSpot(page, '소이작도 풀등전망대');
  const selected = await getState(page);
  expect(selected.selection).toEqual({ kind: 'spot', id: 'soijak-lookout' });
  expect(selected.count).toBe(base.count); // 선택만으로 사진을 만든 것은 아니다.

  await page.locator('#mapSearch').click();
  await expect(page.locator('#globalSearch')).toBeVisible();
  const paused = await getState(page);
  await page.locator('#searchInput').fill('큰풀안 앞 관측 부표');
  const result = page.locator('#searchResults button[data-kind="observation"][data-id="buoy-keunpulan"]');
  await expect(result).toBeVisible();
  await page.waitForTimeout(250);
  expect((await getState(page)).t).toBeCloseTo(paused.t, 7);
  await page.keyboard.press('Escape');
  await expect(page.locator('#globalSearch')).toBeHidden();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#mapSearch')).toBeFocused();
  expect((await getState(page)).selection).toEqual(selected.selection);
  expect((await getState(page)).view).toEqual(selected.view);
  await expect.poll(() => getState(page).then(s => s.t)).toBeGreaterThan(paused.t);

  await page.locator('#mapSearch').click();
  await page.locator('#searchInput').fill('큰풀안 앞 관측 부표');
  await result.click();
  await expect(page.locator('#globalSearch')).toBeHidden();
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mapInfo')).toContainText('큰풀안 앞 관측 부표');
  const after = await getState(page);
  expect(after.selection).toEqual({ kind: 'spot', id: 'buoy-keunpulan' });
  expect(after.count).toBe(base.count);
  // 검색/지도에서 배를 순간이동하지 않는다. 물결·표류로 조금 움직이는 기존 동작은 허용한다.
  expect(Math.hypot(after.boat.x - base.boat.x, after.boat.z - base.boat.z)).toBeLessThan(50);
  const projection = await page.evaluate(() => {
    const p = window.__iiv as unknown as Probe;
    const s = p.obsSpots.find(v => v.id === 'buoy-keunpulan')!;
    return p.mapSheet.toPx(s.x, s.z);
  });
  expect(projection[0]).toBeGreaterThan(0);
  expect(projection[0]).toBeLessThan(after.size.w);
  expect(projection[1]).toBeGreaterThan(0);
  expect(projection[1]).toBeLessThan(after.size.h);
  await page.screenshot({ path: 'test-results/screens/chart-remaster-search-selected.png' });
  // 검색 선택을 닫고 실제 캔버스의 좌표를 누르면 같은 지점을 고른다.
  await page.locator('#mapSelectionClose').click();
  await page.locator('#mapCv').click({ position: { x: projection[0], y: projection[1] } });
  await expect(page.locator('#mapSelection')).toBeVisible();
  const choice = page.locator('#mapInfo button[data-map-kind="spot"][data-map-id="buoy-keunpulan"]');
  if (await choice.isVisible()) await choice.click();
  await expect.poll(() => getState(page).then(s => s.selection)).toEqual({ kind: 'spot', id: 'buoy-keunpulan' });
});

test('지도 카드의 실제 관측 기록이 한 장·두 장 완성·다시 열기·지우기 상태에 맞게 갱신된다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '저장 상태 및 항해록 이동은 한 환경에서 검증');
  test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 150_000);
  await start(page);
  const name = '큰풀안 앞 관측 부표';
  const infoCard = page.locator('#mapInfo');
  await selectSpot(page, name);
  await expect(infoCard).toContainText('썰물');
  await expect(infoCard).toContainText('밀물');
  const status = infoCard.locator('.chart-record');
  const pair = infoCard.locator('.chart-photo-pair');
  await expect(status).toHaveText('미촬영');
  await expect(pair.locator('.chart-photo-empty')).toHaveCount(2);
  expect((await getState(page)).count).toBe(0);
  // PhotoFlow의 실제 촬영 검증은 photo.spec.ts에 있다. 여기서는 Journal의 쓰기/변경 통지와 지도 연동만 검증한다.
  const add = (slot: 'low' | 'high' | 'free') => page.evaluate(async (s) => {
    const p = window.__iiv as unknown as Probe;
    const blob = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJfEAAAAASUVORK5CYII=')).blob();
    await p.journal.addPhoto({ vp: s === 'free' ? '' : 'buoy-keunpulan', slot: s, blob, t: s === 'low' ? 3 : 9, clock: s === 'low' ? '03:00' : '09:00', level: s === 'low' ? -1 : 3 });
  }, slot);
  await add('free');
  await expect(status).toHaveText('미촬영');
  await expect(pair.locator('img')).toHaveCount(0);
  await add('low');
  await expect(status).toHaveText('썰물 촬영');
  await expect(pair.locator('img')).toHaveCount(1);
  await expect(pair.locator('figure').first()).toContainText('03:00');
  await expect(pair.locator('figure').last()).toContainText('미촬영');
  await add('high');
  await expect(status).toContainText('짝 사진 완성');
  await expect(pair.locator('img')).toHaveCount(2);
  await expect(pair.locator('figure').last()).toContainText('09:00');
  await expect(infoCard).toContainText('4.0 m');
  expect((await getState(page)).count).toBe(3);
  await page.screenshot({ path: 'test-results/screens/chart-remaster-observation-complete.png' });
  await infoCard.getByRole('button', { name: /항해록/ }).click();
  await expect(page.locator('#journal')).toHaveClass(/open/);
  await expect(page.locator('#jBody')).toContainText(name);
  await expect(page.locator('#jBody [data-spot-id="buoy-keunpulan"]')).toBeFocused();
  await page.locator('#journal [data-close]').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(infoCard).toContainText('완성');

  // 재접속 후 실제 저장소의 쌍과 자유 사진 그대로 복원된다.
  await page.reload();
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await page.locator('#bMap').click();
  await selectSpot(page, name);
  await expect(infoCard).toContainText('완성');
  expect((await getState(page)).count).toBe(3);
  await infoCard.getByRole('button', { name: /항해록/ }).click();
  // 확인 상태가 4초 동안 유지되므로 두 번의 실제 클릭을 한 동작으로 보낸다.
  await page.locator('#jClear').dblclick();
  await expect.poll(() => getState(page).then(s => s.count)).toBe(0);
  await page.locator('#journal [data-close]').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(status).toHaveText('미촬영');
  await expect(pair.locator('.chart-photo-empty')).toHaveCount(2);
});

test('연습 바다의 인천 전체 해도에는 인천 내 위치를 꾸며 넣지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '연습 권역 자료 검증은 한 환경에서 확인');
  await start(page, '/?terrain=practice-sea');
  await expect(page.locator('#mapSpots button')).toHaveCount(1);
  await expect(page.locator('#mapSpots button')).toHaveAttribute('data-map-id', 'buoy');
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).obsSpots.map(s => s.id))).toEqual(['buoy']);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incList li')).toHaveCount(197);
  await expect(page.locator('#incPlayer')).toBeDisabled();
});
