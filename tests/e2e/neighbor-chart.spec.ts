import { expect, test, type Page } from '@playwright/test';
import fixture from '../fixtures/gimpo/chart.json' with { type: 'json' };
import { APPROVED, LABEL_IDS, PUBLISHED } from './gimpo-published';

type View = { k: number; ox: number; oz: number };
type Probe = {
  ready: boolean;
  clock: { t: number };
  incheon: { view: View; size: { w: number; h: number }; selected: string | null; neighborActive: boolean; at: (id: string) => [number, number] | null };
  play: { boat: { x: number; z: number }; at: { x: number; z: number }; mode: string; lv: number };
  input: { read: () => { x: number; y: number } };
  journal: { count: () => number; quiz: unknown; unseen: number };
  stamps: { all: () => unknown[] };
  track: { segments: unknown[]; tail: unknown };
};
const snapshot = (page: Page) => page.evaluate(() => {
  const p = window.__iiv as unknown as Probe;
  return {
    t: p.clock.t, lv: p.play.lv, boat: { x: p.play.boat.x, z: p.play.boat.z }, place: { x: p.play.at.x, z: p.play.at.z }, mode: p.play.mode,
    axes: p.input.read(), track: p.track.segments, tail: p.track.tail,
    stamps: p.stamps.all(), photos: p.journal.count(), quiz: p.journal.quiz, unseen: p.journal.unseen,
  };
});
const view = (page: Page) => page.evaluate(() => ({ ...(window.__iiv as unknown as Probe).incheon.view }));
const active = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Probe).incheon.neighborActive);
const group = (page: Page) => page.locator('#incInfo #neighborGroup');
const card = (page: Page) => page.locator('#incInfo .neighbor-card');

async function start(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}
async function openAll(page: Page) {
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incCv')).toBeVisible();
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).incheon.size.w > 100);
}
async function openIslandList(page: Page) {
  const panel = page.locator('#incListPanel');
  if (!(await panel.evaluate(el => (el as HTMLDetailsElement).open))) await panel.locator('summary').click();
  await expect(page.locator('#neighborJump')).toBeVisible();
}
const STORIES = [
  { id: 'gp-buraedo', name: '부래도', q: '다리 아래에도 길이 있을까요?', answer: '배가 지나는 물길이에요.' },
  { id: 'gp-yudo', name: '유도', q: '이 새의 부리 끝은 어떤 모양일까요?', answer: '끝이 주걱처럼 넓은 저어새예요.' },
  { id: 'gp-dokdo', name: '김포 독도', q: '형제섬과 독도는 다른 섬일까요?', answer: '김포에서는 두 이름이 같은 섬을 가리켜요.' },
  { id: 'gp-baengmado', name: '백마도', q: '강가에 어떤 쉼터를 그려 볼까요?', answer: '점선으로 쉼터를 상상해 봤어요.' },
];

test('김포 4곳의 목록과 관찰 카드를 모두 읽고 인천 197곳, 원래 시야와 기록을 보존한다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await openAll(page);

  // 해도의 김포 점은 승인 장부에서 위치까지 승인한 섬과 같다(승인 0곳이면 하나도 없다).
  // 승인하지 않은 섬(확인 중·보류)이나 시험용 점을 지도에 섞으면 실패해야 한다.
  // 점이 있으면 범례에 마름모 한 줄, 이름표 단추(점마다 하나, 2곳 이상이면 묶음 하나 더)가 생긴다.
  expect([...PUBLISHED.keys()].sort(), '공개 파일의 점 = 승인 장부의 승인 섬').toEqual(APPROVED);
  await expect(page.locator('#incListT')).toHaveText('섬 목록 197곳');
  await expect(page.locator('#incList li')).toHaveCount(197);
  await expect(page.locator('#incLegend li')).toHaveCount(10 + (PUBLISHED.size ? 1 : 0));
  await expect(page.locator('#neighborLabels button')).toHaveCount(LABEL_IDS.length);
  expect((await page.locator('#neighborLabels button').evaluateAll(bs => bs.map(b => (b as HTMLElement).dataset.neighbor ?? ''))).sort())
    .toEqual(LABEL_IDS);
  expect(await page.evaluate((ids) => {
    const chart = (window.__iiv as unknown as Probe).incheon;
    return ids.map(id => chart.at(id));
  }, STORIES.map(s => s.id))).toEqual(STORIES.map(s => PUBLISHED.get(s.id) ?? null));

  // 일반 해도는 원래 물때 흐름을 유지한다. 시야를 변경한 뒤 김포에 들어간다.
  const ordinary = await snapshot(page);
  await expect.poll(() => snapshot(page).then(s => s.t)).toBeGreaterThan(ordinary.t);
  await page.locator('#incIn').click();
  const oldView = await view(page);
  await openIslandList(page);
  await expect(page.locator('#neighborList button[data-neighbor]')).toHaveCount(4);
  await page.locator('#neighborJump').click();
  await expect(group(page)).toBeVisible();
  await expect(group(page).locator('button[data-neighbor]')).toHaveCount(4);
  await expect.poll(() => active(page)).toBe(true);
  const before = await snapshot(page);

  for (const s of STORIES) {
    await group(page).locator(`button[data-neighbor="${s.id}"]`).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute('data-neighbor-id', s.id);
    await expect(card(page).locator('.neighbor-title')).toHaveText(s.name);
    await expect(card(page)).toContainText(s.q);
    await expect(card(page)).toHaveAttribute('data-layer', 'base');
    await expect(card(page).locator('.neighbor-toggle')).toHaveText('기록 겹쳐 보기');
    const baseView = await view(page);
    await card(page).locator('.neighbor-toggle').click();
    await expect(card(page)).toHaveAttribute('data-layer', 'record');
    await expect(card(page).locator('.neighbor-toggle')).toHaveText('처음 그림 보기');
    await expect(card(page).locator('[data-layer-copy="record"]')).toBeVisible();
    await expect(card(page).locator('[data-layer-copy="record"]')).toContainText(s.answer);
    expect(await view(page)).toEqual(baseView);
    await card(page).locator('.neighbor-toggle').click();
    await expect(card(page)).toHaveAttribute('data-layer', 'base');
    await expect(card(page).locator('[data-layer-copy="record"]')).toBeHidden();
    await card(page).locator('.neighbor-sources-toggle').click();
    await expect(card(page).locator('.neighbor-sources')).toBeVisible();
    await expect(card(page).locator('.neighbor-sources-toggle')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(card(page).locator('.neighbor-sources')).toBeHidden();
    await expect(card(page).locator('.neighbor-sources-toggle')).toBeFocused();
    await page.locator('#incSelectionClose').click();
    await expect(group(page)).toBeVisible();
  }

  expect(await snapshot(page)).toEqual(before);
  await page.locator('#incSelectionClose').click();
  await expect.poll(() => active(page)).toBe(false);
  await expect(group(page)).not.toBeVisible();
  const restored = await view(page);
  expect(restored.k).toBeCloseTo(oldView.k, 6);
  expect(restored.ox).toBeCloseTo(oldView.ox, 3);
  expect(restored.oz).toBeCloseTo(oldView.oz, 3);
  await expect.poll(() => snapshot(page).then(s => s.t)).toBeGreaterThan(before.t);
  expect(errors).toEqual([]);
});

test('통합 검색에서 김포 독도와 별칭을 한 건으로 찾고 읽기·검색 취소·시간 흐름을 복원한다', async ({ page }) => {
  await page.goto('/');
  await page.locator('#stSearch').click();
  await page.locator('#searchInput').fill('형제섬');
  const result = page.locator('#searchResults button[data-kind="neighbor"][data-id="gp-dokdo"]');
  await expect(result).toHaveCount(1);
  await expect(result).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await page.locator('#bSearch').click();
  await page.locator('#searchFilters button', { hasText: '이웃 섬' }).click();
  for (const alias of ['김포 독도', '김포독도', '형제섬', '獨島']) {
    await page.locator('#searchInput').fill(alias);
    await expect(result).toHaveCount(1);
    await expect(page.locator('#searchResults button[data-kind="neighbor"]')).toHaveCount(1);
  }
  await expect(result).toHaveText('관찰 카드 열기');
  await result.click();
  await expect(page.locator('#globalSearch')).toBeHidden();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'true');
  await expect(card(page)).toHaveAttribute('data-neighbor-id', 'gp-dokdo');
  await card(page).locator('.neighbor-toggle').click();
  await expect(card(page)).toHaveAttribute('data-layer', 'record');
  const before = await snapshot(page);
  // 읽는 동안 일반 조작 키를 눌러도 배·인물·물때·도장·사진 등이 그대로다.
  await page.keyboard.down('KeyW');
  await page.keyboard.press('KeyT');
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyF');
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(350);
  await page.keyboard.up('KeyW');
  expect(await snapshot(page)).toEqual(before);

  await page.locator('#mapSearch').click();
  await page.locator('#searchInput').fill('유도');
  await page.keyboard.press('Escape');
  await expect(page.locator('#globalSearch')).toBeHidden();
  await expect(card(page)).toHaveAttribute('data-neighbor-id', 'gp-dokdo');
  await expect(card(page)).toHaveAttribute('data-layer', 'record');
  expect(await snapshot(page)).toEqual(before);
  await page.keyboard.press('KeyM');
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await expect.poll(() => active(page)).toBe(false);
  await expect.poll(() => snapshot(page).then(s => s.t)).toBeGreaterThan(before.t);
  const after = await snapshot(page);
  expect(after.photos).toBe(before.photos);
  expect(after.stamps).toEqual(before.stamps);
  await page.locator('#bMap').click();
  await expect(card(page)).not.toBeVisible();
});


// 실제 위치를 승인한 것처럼 배포하지 않는다. 이 한 브라우저 안의 Vite JSON 모듈 응답만
// 시험 전용 네 점으로 바꿔 묶음에서 네 섬을 고를 수 있는지 확인한다.
test('시험용 네 점에서 묶음의 표시·확대·섬 선택과 원래 해도로 복귀를 확인한다', async ({ page }) => {
  let served = false;
  await page.route(/\/src\/data\/neighbor-chart\.json(?:\?|$)/, async route => {
    served = true;
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: 'export default ' + JSON.stringify(fixture) + ';' });
  });
  await start(page);
  expect(served, '시험용 위치 모듈을 브라우저에서만 교체했다').toBe(true);
  await openAll(page);
  const base = await view(page);
  expect(await page.evaluate(ids => {
    const chart = (window.__iiv as unknown as Probe).incheon;
    return ids.map(id => chart.at(id));
  }, fixture.islands.map(s => s.id))).toEqual(fixture.islands.map(s => [s.x, s.z]));
  // 좁은 지도에서는 묶음 이름표를 놓지 못할 수 있다. 지도 이름표와 목록 양쪽의 같은 진입 경로를 사용한다.
  const cluster = page.locator('#neighborLabels button[data-neighbor="@gimpo"]');
  if (await cluster.isVisible()) {
    await expect(cluster).toContainText('김포 4곳');
    await cluster.click();
  } else {
    await openIslandList(page);
    await page.locator('#neighborJump').click();
  }
  await expect(group(page)).toBeVisible();
  await expect(group(page).locator('button[data-neighbor]')).toHaveCount(4);
  // 지도에서 개별 표식을 직접 누를 공간이 없는 작은 화면에서도 목록으로 네 섬을 모두 선택할 수 있다.
  for (const s of STORIES) {
    await group(page).locator(`button[data-neighbor="${s.id}"]`).click();
    await expect(card(page)).toHaveAttribute('data-neighbor-id', s.id);
    await page.locator('#incSelectionClose').click();
    await expect(group(page)).toBeVisible();
  }
  await page.locator('#incSelectionClose').click();
  await expect.poll(() => active(page)).toBe(false);
  const returned = await view(page);
  expect(returned.k).toBeCloseTo(base.k, 6);
  expect(returned.ox).toBeCloseTo(base.ox, 3);
  expect(returned.oz).toBeCloseTo(base.oz, 3);
  await expect(page.locator('#incList li')).toHaveCount(197);
});
