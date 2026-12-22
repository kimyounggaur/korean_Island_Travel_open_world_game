import { expect, test, type Page } from '@playwright/test';

// B-2: 해도 시트의 '인천 전체' 보기. 컴퓨터·폰 세로·폰 가로 세 화면에서
// 점 그리기, 점 누르기, 확대·끌기·벌리기, 목록 197곳, 가로 넘침 없음, 이 바다 보기가 그대로인지를 본다.
type Chart = {
  selected: string | null;
  view: { k: number; ox: number; oz: number };
  size: { w: number; h: number };
  at: (id: string) => [number, number] | null;
  toPx: (x: number, z: number) => [number, number];
  select: (id: string | null, focus?: boolean) => void;
  setVisited: (ids: ReadonlySet<string>) => void;
};
type Iiv = { ready: boolean; incheon: Chart; mapTabs: { current: string }; play: { at: { x: number; z: number } } };

const DAEIJAK = '287201019';
const MOKSEOM = '인천-옹진-26-05';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url ?? '';
    if (/fonts\.(googleapis|gstatic)\.com/.test(loc) || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

async function openAll(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incCv')).toBeVisible();
  await page.waitForFunction(() => ((window.__iiv as unknown as Iiv).incheon.size.w ?? 0) > 100);
}

async function openList(page: Page): Promise<void> {
  const panel = page.locator('#incListPanel');
  if (!await panel.evaluate((e) => (e as HTMLDetailsElement).open)) await panel.locator('summary').click();
  await expect(page.locator('#incList button').first()).toBeVisible();
}

/** 캔버스 안의 게임 좌표 자리를 화면 눌림 자리(캔버스 왼쪽 위 기준 CSS px)로 */
async function pxOf(page: Page, id: string): Promise<[number, number]> {
  const p = await page.evaluate((i) => {
    const c = (window.__iiv as unknown as Iiv).incheon;
    const at = c.at(i);
    return at ? c.toPx(at[0], at[1]) : null;
  }, id);
  expect(p, `${id}의 자리`).not.toBeNull();
  return p as [number, number];
}

/** 지금 보이는 캔버스에서 어떤 점과도 30 px 넘게 떨어진 빈 자리(화면 안쪽) */
async function emptySpot(page: Page): Promise<[number, number]> {
  const p = await page.evaluate(() => {
    const c = (window.__iiv as unknown as Iiv).incheon;
    const ids = Array.from(document.querySelectorAll<HTMLElement>('#incList button[data-id]')).map((b) => b.dataset.id as string);
    const dots: Array<[number, number]> = [];
    for (const id of ids) {
      const at = c.at(id);
      if (at) dots.push(c.toPx(at[0], at[1]));
    }
    const { w, h } = c.size;
    const cv = document.getElementById('incCv')!;
    const r = cv.getBoundingClientRect();
    let best: [number, number] | null = null;
    let bestD = 0;
    for (let y = 12; y <= h - 12; y += 8) {
      for (let x = 12; x <= w - 12; x += 8) {
        if (document.elementFromPoint(r.left + x, r.top + y) !== cv) continue;
        let d = Infinity;
        for (const [dx, dy] of dots) d = Math.min(d, Math.hypot(dx - x, dy - y));
        if (d > bestD) {
          bestD = d;
          best = [x, y];
        }
      }
    }
    return bestD > 30 ? best : null;
  });
  expect(p, '점에서 30 px 넘게 떨어진 빈 자리').not.toBeNull();
  return p as [number, number];
}

/** 캔버스를 시트의 보이는 가운데로 스크롤하고, 캔버스 가운데의 화면 좌표를 돌려준다(위에 다른 것이 덮고 있으면 실패) */
async function canvasCentre(page: Page): Promise<[number, number]> {
  await page.locator('#incCv').evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = (await page.locator('#incCv').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id ?? '', [cx, cy]);
  expect(top, '캔버스 가운데를 다른 것이 덮고 있지 않다').toBe('incCv');
  return [cx, cy];
}

const selected = (page: Page): Promise<string | null> => page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.selected);
const view = (page: Page): Promise<{ k: number; ox: number; oz: number }> => page.evaluate(() => ({ ...(window.__iiv as unknown as Iiv).incheon.view }));

/** 캔버스에서 종이색이 아닌 칸의 비율(그림이 그려졌는지) */
async function inkRatio(page: Page): Promise<number> {
  return page.evaluate(() => {
    const cv = document.querySelector<HTMLCanvasElement>('#incCv') as HTMLCanvasElement;
    const d = cv.getContext('2d')?.getImageData(0, 0, cv.width, cv.height).data;
    if (!d) return 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 244) + Math.abs(d[i + 1] - 234) + Math.abs(d[i + 2] - 208) > 40) n++;
    return n / (d.length / 4);
  });
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

test('해도에 두 탭이 있고, 인천 전체를 누르면 지도와 목록이 나온다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);

  // 처음에는 '이 바다'가 보인다
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#mapCv')).toBeVisible();
  await expect(page.locator('#mapAllPane')).toBeHidden();

  await page.locator('#mapTabAll').click();
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mapSeaPane')).toBeHidden();
  await expect(page.locator('#incCv')).toBeVisible();
  await page.waitForFunction(() => ((window.__iiv as unknown as Iiv).incheon.size.w ?? 0) > 100);

  // 글: 요약, 범례(등급 6 + 확인 전 + 지금 바다 + 큰 점 + 제안 자리의 점선 고리), 안내
  await expect(page.locator('#incSummary')).toContainText('섬 197곳 중 4곳은 등급을 정했고');
  // 김포 점을 승인하면 생기는 마름모 한 줄(.neighbor-key)은 인천 범례 열 줄과 따로 센다.
  await expect(page.locator('#incLegend li').filter({ hasNot: page.locator('.neighbor-key') })).toHaveCount(10);
  await expect(page.locator('#incLegend')).toContainText('확인 전인 섬');
  await expect(page.locator('#incLegend')).toContainText('지금 바다');
  await expect(page.locator('#incLegend')).toContainText('점선 고리');
  await expect(page.locator('#incNote')).toContainText('실제와 다르고');
  await expect(page.locator('#incNote')).toContainText('섬 목록: 인천 섬포털 · 공공누리 제1유형 · 2026년 12월 확인');
  await expect(page.locator('#incInfo')).toContainText('점을 누르면');
  await expect(page.locator('#incSelection')).toBeHidden();

  // 그림이 그려졌고(종이색이 아닌 칸이 있다), 캔버스가 화면 폭을 넘지 않는다
  expect(await inkRatio(page)).toBeGreaterThan(0.005);
  const vp = page.viewportSize()!;
  const box = (await page.locator('#incCv').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);

  // 목록: 197곳 모두, 이름순, 이름 없는 섬은 맨 뒤, 자리가 없는 29곳에는 '목록에만', 제안 자리 3곳에는 '자리는 제안'
  await expect(page.locator('#incListT')).toHaveText('섬 목록 197곳');
  await expect(page.locator('#incList li')).toHaveCount(197);
  const names = await page.locator('#incList .nm').allTextContents();
  const unnamed = names.filter((n) => n.startsWith('이름 없는 섬('));
  expect(unnamed.length).toBe(27);
  expect(names.slice(-27)).toEqual(unnamed);
  const named = names.slice(0, 170);
  const sorted = [...named].sort((a, b) => a.localeCompare(b, 'ko'));
  expect(named).toEqual(sorted);
  await expect(page.locator('#incList .meta', { hasText: '목록에만' })).toHaveCount(29);
  await expect(page.locator('#incList .meta', { hasText: '자리는 제안' })).toHaveCount(3);
  expect(new Set(await page.locator('#incList button').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.id))).size).toBe(197);
  // 전체 보기에서 모든 대표점과 제안 자리가 잘리지 않는다. 목록 전용은 그대로 29곳.
  const extent = await page.evaluate(() => {
    const c = (window.__iiv as unknown as Iiv).incheon;
    const ids = [...document.querySelectorAll<HTMLElement>('#incList button[data-id]')].map(b => b.dataset.id!);
    const pts = ids.flatMap(id => { const at = c.at(id); return at ? [c.toPx(...at)] : []; });
    return { n: pts.length, outside: pts.filter(([x, y]) => x < 0 || y < 0 || x > c.size.w || y > c.size.h).length };
  });
  expect(extent).toEqual({ n: 168, outside: 0 });

  await shot(page, `incheon-all-${info.project.name}`);
  expect(errors).toEqual([]);
});

test('점을 누르면 이름·등급·확인 여부가 보이고, 목록에서 고르면 그 섬으로 간다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openAll(page);

  // 지금 바다로 가면 네모 안의 섬이 나뉘어 보인다
  await page.locator('#incHere').click();
  const v0 = await view(page);
  const cv = page.locator('#incCv');

  // 대이작도(게임에서 정한 ① 걷는 섬)
  const [dx, dz] = await pxOf(page, DAEIJAK);
  await cv.click({ position: { x: dx, y: dz } });
  expect(await selected(page)).toBe(DAEIJAK);
  await expect(page.locator('#incInfo')).toContainText('대이작도');
  await expect(page.locator('#incInfo')).toContainText('① 걷는 섬');
  await expect(page.locator('#incInfo')).toContainText('게임에서 정함');
  await expect(page.locator('#incInfo')).toContainText('유인도');
  await expect(page.locator('#incList button[aria-current="true"]')).toHaveCount(1);
  expect(await view(page)).toEqual(v0); // 지도에서 누른 것은 보는 자리를 옮기지 않는다

  // 작은 화면에 정보 카드가 겹치지 않도록 닫은 뒤 목섬 선택
  await page.locator('#incSelectionClose').click();
  // 목섬(③ 물때에 걷는 곳)
  const [mx, mz] = await pxOf(page, MOKSEOM);
  await cv.click({ position: { x: mx, y: mz } });
  expect(await selected(page)).toBe(MOKSEOM);
  await expect(page.locator('#incInfo')).toContainText('목섬');
  await expect(page.locator('#incInfo')).toContainText('③ 물때에 걷는 곳');

  // 빈 곳을 누르면 선택이 풀린다(어떤 점과도 멀리 떨어진 자리)
  const [ex, ez] = await emptySpot(page);
  await cv.click({ position: { x: ex, y: ez } });
  expect(await selected(page)).toBeNull();
  await expect(page.locator('#incInfo')).toContainText('점을 누르면');
  await expect(page.locator('#incList button[aria-current="true"]')).toHaveCount(0);

  // 확인 전(초안) 섬을 목록에서 고르면 그 섬이 가운데로 오고 회색 섬의 설명이 나온다
  await page.locator('#incAll').click();
  await openList(page);
  const draft = page.locator('#incList button', { hasText: '확인 전(초안)' }).filter({ hasNotText: '목록에만' }).first();
  const id = await draft.getAttribute('data-id');
  await draft.click();
  expect(await selected(page)).toBe(id);
  await expect(page.locator('#incInfo')).toContainText('확인 전(초안)');
  await expect(page.locator('#incInfo')).toContainText('④ 바다에서 보는 섬');
  const [px, pz] = await pxOf(page, id as string);
  const size = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.size);
  expect(Math.abs(px - size.w / 2)).toBeLessThan(2);
  expect(Math.abs(pz - size.h / 2)).toBeLessThan(2);
  expect((await view(page)).k).toBeGreaterThan(v0.k * 0.2); // 목록에서 고르면 한 번에 가까이 간다

  await shot(page, `incheon-pick-${info.project.name}`);
  expect(errors).toEqual([]);
});

test('덕적도·소야도·문갑도는 지형 자료로 대략 정한 제안 자리로 나오고, 설명에 제안이라고 적힌다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openAll(page);
  const ids = { 덕적도: '287201008', 소야도: '287201009', 문갑도: '287201010' };

  // 세 섬 모두 점(자리)이 있고, 목록에는 '자리는 제안'이 적힌다('목록에만'은 없다)
  for (const [name, id] of Object.entries(ids)) {
    const btn = page.locator(`#incList button[data-id="${id}"]`);
    await expect(btn).toContainText(name);
    await expect(btn.locator('.meta')).toContainText('자리는 제안');
    await expect(btn.locator('.meta')).not.toContainText('목록에만');
    expect(await page.evaluate((i) => (window.__iiv as unknown as Iiv).incheon.at(i), id), name).not.toBeNull();
  }

  // 덕적도를 목록에서 고르면 그 점이 가운데로 오고, 설명에 제안 자리라고 적힌다
  await openList(page);
  await page.locator(`#incList button[data-id="${ids.덕적도}"]`).click();
  expect(await selected(page)).toBe(ids.덕적도);
  await expect(page.locator('#incInfo')).toContainText('덕적도');
  await expect(page.locator('#incInfo')).toContainText('지형 자료로 대략 정한 자리');
  await expect(page.locator('#incInfo')).not.toContainText('목록에만');
  const [px, pz] = await pxOf(page, ids.덕적도);
  const size = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.size);
  expect(Math.abs(px - size.w / 2)).toBeLessThan(2);
  expect(Math.abs(pz - size.h / 2)).toBeLessThan(2);
  await shot(page, `incheon-proposed-${info.project.name}`);

  // 공식 대표점이 있는 섬(대이작도)의 설명에는 제안 문구가 없다
  await openList(page);
  await page.locator(`#incList button[data-id="${DAEIJAK}"]`).click();
  expect(await selected(page)).toBe(DAEIJAK);
  await expect(page.locator('#incInfo')).not.toContainText('지형 자료로 대략 정한 자리');
  expect(errors).toEqual([]);
});

test('점이 없는 섬은 목록에서 골라도 지도가 움직이지 않고 목록에만 있다고 알린다', async ({ page }) => {
  await openAll(page);
  const v0 = await view(page);
  await openList(page);
  const only = page.locator('#incList button', { hasText: '목록에만' }).first();
  const id = await only.getAttribute('data-id');
  await only.click();
  expect(await selected(page)).toBe(id);
  await expect(page.locator('#incInfo')).toContainText('지도에 점이 없어서 목록에만 있어요.');
  await expect(page.locator('#incInfo')).toContainText('유인도');
  expect(await view(page)).toEqual(v0);
  expect(await page.evaluate((i) => (window.__iiv as unknown as Iiv).incheon.at(i), id as string)).toBeNull();
});

test('확대·축소·전체 보기·끌기·마우스 휠·두 손가락 벌리기가 된다', async ({ page }, info) => {
  const errors = watchErrors(page);
  await openAll(page);
  const base = await view(page);
  const size = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.size);

  await page.locator('#incIn').click();
  const z1 = await view(page);
  expect(z1.k / base.k).toBeCloseTo(1.8, 3);
  await page.locator('#incOut').click();
  expect((await view(page)).k / base.k).toBeCloseTo(1, 3);

  // 더 줄여도 전체 보기보다 멀어지지 않는다
  await page.locator('#incOut').click();
  expect((await view(page)).k).toBeCloseTo(base.k, 12);

  // 지금 바다로: 네모의 가운데가 캔버스 가운데에 온다
  await page.locator('#incHere').click();
  const here = await view(page);
  expect(here.k).toBeGreaterThan(base.k * 4);
  const [ox, oz] = await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.toPx(0, 0));
  expect(Math.abs(ox - size.w / 2)).toBeLessThan(1);
  expect(Math.abs(oz - size.h / 2)).toBeLessThan(1);

  // 끌기: 마우스로 오른쪽 아래로 끌면 보는 자리가 그만큼 옮겨진다
  const [cx, cy] = await canvasCentre(page);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 30, cy + 20, { steps: 5 });
  await page.mouse.up();
  const dragged = await view(page);
  expect(dragged.ox - here.ox).toBeGreaterThan(20);
  expect(dragged.oz - here.oz).toBeGreaterThan(10);
  expect(dragged.k).toBeCloseTo(here.k, 12);
  expect(await selected(page)).toBeNull(); // 끌기는 누르기가 아니다

  // 마우스 휠: 위로 굴리면 확대
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await view(page)).k).toBeGreaterThan(dragged.k * 1.2);

  // 두 손가락 벌리기(합성 포인터 이벤트): 배율이 커진다
  await page.locator('#incAll').click();
  const before = await view(page);
  await page.evaluate(
    ([x, y]) => {
      const cv = document.querySelector('#incCv') as HTMLCanvasElement;
      const r = cv.getBoundingClientRect();
      const fire = (type: string, id: number, dx: number) =>
        cv.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 31, clientX: r.left + x + dx, clientY: r.top + y, bubbles: true, cancelable: true }));
      fire('pointerdown', 31, -20);
      fire('pointerdown', 32, 20);
      fire('pointermove', 31, -50);
      fire('pointermove', 32, 50);
      fire('pointerup', 31, -50);
      fire('pointerup', 32, 50);
    },
    [size.w / 2, size.h / 2],
  );
  const pinched = await view(page);
  expect(pinched.k / before.k).toBeGreaterThan(1.8);

  await shot(page, `incheon-zoom-${info.project.name}`);
  expect(errors).toEqual([]);
});

test('화면 크기에 맞게 들어가고(가로 넘침 없음), 단추와 목록 칸은 손가락으로 누를 수 있는 크기이며, 이 바다 보기는 그대로다', async ({ page }, info) => {
  // 화면 사진을 여러 번 찍는 느린 시험이다. 소프트웨어로 그리는 크롬에서는 혼자 돌려도 90초 가까이 걸려, 전체 시험(168개)에서 제한을 넘긴 적이 있어 제한을 늘렸다.
  test.setTimeout(180_000);
  await openAll(page);
  const vp = page.viewportSize()!;

  // 가로로 넘치는 것이 없다
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);
  const sheetOverflow = await page.evaluate(() => {
    const s = document.querySelector('#seaMap') as HTMLElement;
    return s.scrollWidth - s.clientWidth;
  });
  expect(sheetOverflow).toBeLessThanOrEqual(1);

  // 가로 폰(낮고 넓은 화면): 확대·축소 단추가 지도 오른쪽에 세로로 놓여, 지도와 함께 눈에 들어온다
  if (vp.height <= 480 && vp.width >= 600) {
    const cvBox = (await page.locator('#incCv').boundingBox())!;
    const inBox = (await page.locator('#incIn').boundingBox())!;
    const hereBox = (await page.locator('#incHere').boundingBox())!;
    expect(inBox.x).toBeGreaterThanOrEqual(cvBox.x + cvBox.width);
    expect(hereBox.y).toBeGreaterThan(inBox.y);
    expect(hereBox.y + hereBox.height).toBeLessThanOrEqual(cvBox.y + cvBox.height + 14);
  }

  // 목록을 펼치면 손가락으로 조작할 수 있다. 닫혔을 때 지도는 최대 영역을 사용한다.
  await openList(page);
  // 탭, 확대 단추, 목록 칸이 44 px 이상
  for (const sel of ['#mapTabSea', '#mapTabAll', '#incIn', '#incOut', '#incAll', '#incHere', '#incList button']) {
    const bs = await page.locator(sel).first().boundingBox();
    expect(bs, sel).not.toBeNull();
    expect(bs!.height, sel).toBeGreaterThanOrEqual(43.5);
    expect(bs!.x, sel).toBeGreaterThanOrEqual(0);
    expect(bs!.x + bs!.width, sel).toBeLessThanOrEqual(vp.width + 0.5);
  }

  await page.locator('#incListPanel summary').click();
  // 키보드: 탭 단추에서 ← 를 누르면 이 바다로 돌아간다(방향키가 배 조종으로 새어 나가지 않는다)
  await page.evaluate(() => {
    const w = window as unknown as { __arrows?: number };
    w.__arrows = 0;
    window.addEventListener('keydown', (e) => {
      if (e.key.startsWith('Arrow')) w.__arrows = (w.__arrows ?? 0) + 1;
    });
  });
  await page.locator('#mapTabAll').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mapTabSea')).toBeFocused();
  await expect(page.locator('#mapCv')).toBeVisible();
  await expect(page.locator('#mapAllPane')).toBeHidden();
  await expect(page.locator('#mapNow')).toContainText('지금 물 높이');
  await expect(page.locator('#mapLegend li')).toHaveCount(5);

  // 다시 인천 전체로: 보던 자리가 남아 있다
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#mapTabAll')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#incCv')).toBeVisible();
  expect(await inkRatio(page)).toBeGreaterThan(0.005);
  expect(await page.evaluate(() => (window as unknown as { __arrows: number }).__arrows)).toBe(0);

  // 닫았다 열어도 마지막에 보던 탭이 그대로다
  await page.locator('#seaMap [data-close]').click();
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#incCv')).toBeVisible();
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).mapTabs.current)).toBe('all');

  // 글자 크게(설정과 같은 표시): 단추 글이 잘리지 않고, 가로로 넘치지 않는다
  await page.evaluate(() => {
    document.documentElement.dataset.big = '1';
  });
  for (const sel of ['#mapTabSea', '#mapTabAll', '#incIn', '#incOut', '#incAll', '#incHere']) {
    const bs = (await page.locator(sel).boundingBox())!;
    expect(bs.x + bs.width, `${sel} (글자 크게)`).toBeLessThanOrEqual(vp.width + 0.5);
    const clipped = await page.locator(sel).evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, `${sel} 글이 잘리지 않는다(글자 크게)`).toBe(false);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);
  const bigOver = await page.evaluate(() => {
    const sh = document.querySelector('#seaMap') as HTMLElement;
    return sh.scrollWidth - sh.clientWidth;
  });
  expect(bigOver).toBeLessThanOrEqual(1);
  await shot(page, `incheon-layout-big-${info.project.name}`);
  await page.evaluate(() => {
    delete document.documentElement.dataset.big;
  });

  await shot(page, `incheon-layout-${info.project.name}`);
});


test('캔버스 키보드와 내 위치, 방문 기록 카드가 서로 독립적이다', async ({ page }) => {
  await openAll(page);
  const cv = page.locator('#incCv');
  const base = await view(page);
  await cv.focus();
  await page.keyboard.press('+');
  expect((await view(page)).k / base.k).toBeCloseTo(1.8, 4);
  const before = await view(page);
  await page.keyboard.press('ArrowLeft');
  expect((await view(page)).ox).toBeGreaterThan(before.ox + 1);
  await page.keyboard.press('0');
  expect(await view(page)).toEqual(base);

  await page.locator('#incPlayer').click();
  const result = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { center: [q.incheon.size.w / 2, q.incheon.size.h / 2], pos: q.incheon.toPx(q.play.at.x, q.play.at.z) };
  });
  expect(result.pos[0]).toBeCloseTo(result.center[0], 1);
  expect(result.pos[1]).toBeCloseTo(result.center[1], 1);

  await openList(page);
  await page.locator(`#incList button[data-id="${DAEIJAK}"]`).click();
  await expect(page.locator('#incInfo')).toContainText('방문 기록 없음');
  await expect(page.locator('#incInfo button[data-card]')).toHaveAttribute('data-card', 'daeijak');
  // 렌더링의 상태 적용 시험: 실제 방문 도장 생성 여부는 별도 기록 흐름 시험에 맡긴다.
  await page.evaluate((id) => (window.__iiv as unknown as Iiv).incheon.setVisited(new Set([id])), DAEIJAK);
  await expect(page.locator('#incInfo')).toContainText('방문 기록 있음');
  await expect(page.locator(`#incList button[data-id="${DAEIJAK}"]`)).toContainText('방문 기록 있음');
  await page.evaluate(() => (window.__iiv as unknown as Iiv).incheon.setVisited(new Set()));
  await expect(page.locator('#incInfo')).toContainText('방문 기록 없음');
  await expect(page.locator(`#incList button[data-id="${DAEIJAK}"]`)).not.toContainText('방문 기록 있음');
  await page.locator('#incInfo button[data-card]').click();
  await expect(page.locator('#islandCard')).toHaveClass(/open/);
  await page.locator('#islandCard [data-close]').click();
  expect(await selected(page)).toBe(DAEIJAK);
});

test('기준 원점이 없는 연습 권역에서 전체 해도의 가짜 위치를 표시하지 않는다', async ({ page }) => {
  await openAll(page, '/?terrain=practice-sea');
  await expect(page.locator('#incHere')).toBeDisabled();
  await expect(page.locator('#incPlayer')).toBeDisabled();
  await expect(page.locator('#incLegend')).toContainText('좌표가 연결되지 않았습니다.');
  await expect(page.locator('#incList li')).toHaveCount(197);
  const base = await view(page);
  await page.evaluate(() => {
    const c = (window.__iiv as unknown as { incheon: { fitHereView: () => void; fitPlayerView: () => void } }).incheon;
    c.fitHereView();
    c.fitPlayerView();
  });
  expect(await view(page)).toEqual(base);
  await page.locator('#incLocal').click();
  await expect(page.locator('#mapTabSea')).toHaveAttribute('aria-selected', 'true');
});
