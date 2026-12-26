import { expect, test, type Locator, type Page } from '@playwright/test';

// 그림 롤북: 출항 전/후, 15개 목차·47장 그림, 찾기, 키보드·터치 화면, 읽는 동안 놀이 잠금.
type RollbookProbe = {
  ready: boolean;
  clock: { t: number };
  input: { read: () => { x: number; y: number } };
  play: { boat: { x: number; z: number; v: number } };
};

const chapters = (page: Page) => page.locator('#rbToc button');
const chapter = (page: Page, id: string) => page.locator('#rbToc button[data-section-id='+id+']');
const illustrations = (page: Page) => page.locator('#rbContent img');
const dialog = (page: Page) => page.locator('#rollbook');

async function openBook(page: Page, button: string): Promise<void> {
  await expect(page.locator(button)).toBeVisible();
  // 터치 브라우저의 포커스 차이와 관계없이 닫은 뒤 정확한 시작점으로 돌려 주어야 한다.
  await page.locator(button).focus();
  await page.locator(button).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveJSProperty('open', true);
  await expect(dialog(page)).toHaveAccessibleName('롤북');
  expect(await dialog(page).evaluate((el) => el.matches(':modal'))).toBe(true);
}

async function expectClosed(page: Page, opener: string): Promise<void> {
  await expect(dialog(page)).toHaveJSProperty('open', false);
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator(opener)).toBeFocused();
}

async function expectInViewport(locator: Locator, page: Page): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const vp = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-0.5);
  expect(box!.y).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 0.5);
}

test('출항 전에도 롤북을 열어 읽고, 목차·이전/다음·검색을 쓰고, 출항 화면으로 돌아간다', async ({ page }, info) => {
  await page.goto('/?seungbong=1');
  await expect(page.locator('#start')).toBeVisible();
  await openBook(page, '#stRollbook');
  await expect(chapters(page)).toHaveCount(15);
  await expect(chapters(page).nth(0)).toHaveAttribute('aria-current', 'true');
  await expect(illustrations(page)).toHaveCount(3);
  await expect(page.locator('#rbPrev')).toBeDisabled();
  if (info.project.name === 'desktop') {
    await expect.poll(() => illustrations(page).evaluateAll((images) =>
      images.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0),
    )).toBe(true);
    await page.screenshot({ path: 'test-results/screens/rollbook-final-desktop-ch1.png', scale: 'css' });
  }

  await page.locator('#rbNext').click();
  await expect(chapters(page).nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(illustrations(page)).toHaveCount(3);
  if (info.project.name === 'phone') {
    await expect.poll(() => illustrations(page).evaluateAll((images) =>
      images.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0),
    )).toBe(true);
    await page.screenshot({ path: 'test-results/screens/rollbook-final-phone-ch2.png', scale: 'css' });
  }
  await page.locator('#rbPrev').click();
  await expect(chapters(page).nth(0)).toHaveAttribute('aria-current', 'true');
  await chapter(page,'gimpo-observation').click();
  await expect(chapter(page,'gimpo-observation')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#rbNext')).toBeEnabled();
  await page.locator('#rbNext').click();
  await expect(chapter(page,'soijak-remaster')).toHaveAttribute('aria-current', 'true');
  await expect(illustrations(page)).toHaveCount(4);
  await expect(page.locator('#rbNext')).toBeEnabled();

  const search = page.locator('#rbSearch');
  for (const [query, filename] of [
    ['김포', 'gimpo-find.webp'],
    ['부래도', 'gimpo-observe.webp'],
    ['저어새', 'gimpo-observe.webp'],
    ['백마도', 'gimpo-observe.webp'],
    ['형제섬', 'gimpo-journal.webp'],
    ['흰 종이', 'soijak-yard.webp'],
    ['같은 자리의 두 물때', 'soijak-tides.webp'],
    ['두 시선', 'soijak-views.webp'],
    ['우체통', 'soijak-mail.webp'],
  ]) {
    await search.fill(query);
    await expect(page.locator(`#rbContent img[data-filename="${filename}"]`)).toBeVisible();
  }
  await search.fill('풀등');
  await expect(page.locator('#rbContent')).toContainText('풀등');
  await expect.poll(() => illustrations(page).count()).toBeGreaterThan(0);
  await expect(page.locator('#rbNext')).toBeDisabled();
  await search.fill('xyznoresults123');
  await expect(page.locator('#rbContent')).toContainText('검색 결과가 없습니다.');
  await expect(illustrations(page)).toHaveCount(0);
  await search.fill('');
  await expect(illustrations(page)).toHaveCount(4);
  await page.locator('#rbContent img[data-filename="soijak-mail.webp"]').scrollIntoViewIfNeeded();
  await expect(page.locator('#rbContent img[data-filename="soijak-mail.webp"]')).toBeInViewport({ ratio: 0.05 });
  await page.locator('#rbNext').click();
  await expect(chapter(page,'seungbong-remaster')).toContainText('승봉도');
  await expect(illustrations(page)).toHaveCount(4);
  await expect(page.locator('#rbNext')).toBeEnabled();
  await page.locator('#rbNext').click();
  await expect(chapter(page,'mungap-garden')).toContainText('문갑도');
  await expect(illustrations(page)).toHaveCount(3);
  await expect(page.locator('#rbNext')).toBeDisabled();

  await expectInViewport(dialog(page), page);
  await expectInViewport(page.locator('#rbClose'), page);
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `test-results/screens/rollbook-${info.project.name}.png`, scale: 'css' });
  await page.locator('#rbClose').click();
  await expectClosed(page, '#stRollbook');
  await expect(page.locator('#start')).toBeVisible();
});

test('상단 롤북을 여는 동안 이동과 물때 시간이 멈추고, Escape 뒤 원래 조작으로 돌아온다', async ({ page }) => {
  await page.goto('/?seungbong=1');
  await page.waitForFunction(() => (window.__iiv as RollbookProbe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await expectInViewport(page.locator('#bRollbook'), page);
  await page.evaluate(() => { (window.__iiv as unknown as RollbookProbe).play.boat.v = 0; });
  await openBook(page, '#bRollbook');

  const readState = () => page.evaluate(() => {
    const p = window.__iiv as unknown as RollbookProbe;
    return { t: p.clock.t, x: p.play.boat.x, z: p.play.boat.z, axes: p.input.read() };
  });
  const before = await readState();
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(350);
  const after = await readState();
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ArrowRight');
  expect(after.axes).toEqual({ x: 0, y: 0 });
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.001);
  expect(after.t).toBeCloseTo(before.t, 7);

  // 검색 입력에 초점이 있더라도 네이티브 대화상자의 취소 동작(Esc)은 작동한다.
  await page.locator('#rbSearch').focus();
  await page.keyboard.press('Escape');
  await expectClosed(page, '#bRollbook');
  await expect.poll(async () => (await readState()).t).toBeGreaterThan(after.t);

  // 기존 해도와 항해록은 그대로 작동한다.
  for (const [btn, sheet] of [['#bMap', '#seaMap'], ['#bJournal', '#journal']]) {
    await page.locator(btn).click();
    await expect(page.locator(sheet)).toHaveClass(/open/);
    await page.locator(`${sheet} [data-close]`).click();
    await expect(page.locator(sheet)).not.toHaveClass(/open/);
  }
});

test('출항 전후 통합 검색에서 김포 롤북의 해당 카드로 이동하고 읽는 동안 시간이 멈춘다', async ({ page }) => {
  await page.goto('/?seungbong=1');

  const openFromSearch = async (trigger: string) => {
    await page.locator(trigger).click();
    await expect(page.locator('#globalSearch')).toBeVisible();
    await page.locator('#searchInput').fill('형제섬');
    const result = page.locator('#searchResults button[data-kind="rollbook"][data-id="gimpo-journal"]');
    await expect(result).toHaveCount(1);
    await result.click();
    await expect(page.locator('#globalSearch')).toBeHidden();
    await expect(dialog(page)).toBeVisible();
    await expect(chapter(page,'gimpo-observation')).toHaveAttribute('aria-current', 'true');
    const card = page.locator('#rbContent article').filter({
      has: page.locator('img[data-filename="gimpo-journal.webp"]'),
    });
    await expect(card).toHaveCount(1);
    await expect(card).toBeInViewport({ ratio: 0.01 });
  };

  await openFromSearch('#stSearch');
  await page.locator('#rbClose').click();
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#stRollbook')).toBeFocused();

  await page.waitForFunction(() => (window.__iiv as RollbookProbe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await openFromSearch('#bSearch');
  const time = () => page.evaluate(() => (window.__iiv as unknown as RollbookProbe).clock.t);
  const before = await time();
  await page.waitForTimeout(350);
  expect(await time()).toBeCloseTo(before, 7);
  await page.keyboard.press('Escape');
  await expectClosed(page, '#bRollbook');
  await expect.poll(time).toBeGreaterThan(before);
});

test('15개 장의 설명 그림 47개가 서로 다르고 대체 설명과 실제 화소를 가진다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '같은 이미지 묶음은 한 번만 전수 검사');
  test.setTimeout(120_000);
  await page.goto('/?seungbong=1');
  await openBook(page, '#stRollbook');
  const images = new Set<string>();
  const sectionIds = await chapters(page).evaluateAll(bs => bs.map(b => (b as HTMLElement).dataset.sectionId!));
  expect(sectionIds).toHaveLength(15);
  expect(new Set(sectionIds).size).toBe(15);
  for (const id of sectionIds) {
    await chapter(page,id).click();
    await expect(chapter(page,id)).toHaveAttribute('aria-current', 'true');
    await expect(illustrations(page)).toHaveCount(['soijak-remaster','seungbong-remaster'].includes(id) ? 4 : 3);
    for (const image of await illustrations(page).all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)).toBe(true);
      const details = await image.evaluate((img: HTMLImageElement) => ({
        src: img.currentSrc,
        filename: img.dataset.filename ?? '',
        alt: img.alt,
        width: img.naturalWidth,
        height: img.naturalHeight,
      }));
      expect(details.alt.trim().length).toBeGreaterThan(0);
      expect(details.width).toBeGreaterThanOrEqual(160);
      expect(details.height).toBeGreaterThanOrEqual(120);
      expect(details.src).toMatch(/^(blob:|https?:.*\/rollbook\/)/);
      expect(details.filename).toMatch(/^[a-z][a-z-]*\.webp$/);
      expect(images.has(details.filename), `중복 그림 파일: ${details.filename}`).toBe(false);
      images.add(details.filename);
    }
  }
  expect(images.size).toBe(47);
});

test('WebGL을 사용할 수 없어도 출항 전 그림 롤북은 열린다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '그래픽 초기화 실패 시나리오는 컴퓨터에서만 검사');
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    // 그래픽 장치 없는 브라우저를 재현하되 2D 캔버스는 그대로 둔다.
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, options?: unknown) {
      if (/^(webgl2?|experimental-webgl)$/.test(id)) return null;
      return Reflect.apply(getContext, this, [id, options]);
    } as typeof getContext;
  });
  await page.goto('/?seungbong=1');
  await openBook(page, '#stRollbook');
  await expect(illustrations(page)).toHaveCount(3);
  await page.locator('#rbClose').click();
  await expectClosed(page, '#stRollbook');
});

test('문갑도 옵트인 선상 도움말은 기존 목차 뒤에 추가되고 육상 도움말은 닫혀 있다', async ({ page }) => {
  // 출항 전에 읽는 도움말과 검색은 그래픽 장치에 의존하지 않아야 한다.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, options?: unknown) {
      if (/^(webgl2?|experimental-webgl)$/.test(id)) return null;
      return Reflect.apply(getContext, this, [id, options]);
    } as typeof getContext;
  });
  await page.goto('/?terrain=deokjeok&mungap=1&seungbong=0');
  await openBook(page, '#stRollbook');
  await expect(chapters(page)).toHaveCount(12);
  await expect(chapter(page,'gimpo-observation')).toContainText('김포');
  await chapter(page,'mungap-garden').click();
  await expect(chapter(page,'mungap-garden')).toContainText('문갑도');
  await expect(illustrations(page)).toHaveCount(3);
  await expect(page.locator('#rbContent')).toContainText('배에서 첫 화분 만들기');
  await expect(page.locator('#rbContent')).not.toContainText('정원에서 다시 배로');
  await expect.poll(() => illustrations(page).evaluateAll(images =>
    images.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth === 512)
  )).toBe(true);
  await page.locator('#rbClose').click();
  await expectClosed(page, '#stRollbook');

  await page.locator('#stSearch').click();
  await page.locator('#searchInput').fill('모종');
  await expect(page.locator('#searchResults button[data-id="mungap-share-bud"]')).toBeVisible();
  await page.locator('#searchResults button[data-id="mungap-share-bud"]').click();
  await expect(dialog(page)).toBeVisible();
  await expect(chapter(page,'mungap-garden')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('img[data-filename="mungap-share-bud.webp"]').locator('..')).toBeInViewport({ratio:0.01});
  await page.locator('#rbClose').click();
  await expectClosed(page, '#stRollbook');
  await page.goto('/?mungap=1&seungbong=1');
  await openBook(page, '#stRollbook');
  await expect(chapters(page)).toHaveCount(15);
  await chapter(page,'seungbong-remaster').click();
  await expect(chapter(page,'seungbong-remaster')).toContainText('승봉도');
  await expect(illustrations(page)).toHaveCount(4);
  await expect(page.locator('#rbNext')).toBeEnabled();
  await page.locator('#rbNext').click();
  await expect(chapter(page,'mungap-garden')).toContainText('문갑도');
  await page.locator('#rbClose').click();
  await expectClosed(page, '#stRollbook');
  await page.locator('#stSearch').click();
  await page.locator('#searchInput').fill('모종');
  const result = page.locator('#searchResults button[data-kind="rollbook"][data-id="mungap-share-bud"]');
  await expect(result).toBeVisible();
  await result.click();
  await expect(dialog(page)).toBeVisible();
  await expect(chapter(page,'mungap-garden')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('img[data-filename="mungap-share-bud.webp"]')).toBeVisible();
});
