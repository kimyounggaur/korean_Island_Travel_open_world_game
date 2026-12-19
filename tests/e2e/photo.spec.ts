import { expect, test, type Page } from '@playwright/test';

// 7·8단계: 관측 사진(썰물·밀물 짝), 앨범, 항해록 저장(새로고침 뒤에도 남는지), 기록 지우기, 사진 60장 한도.
type Spot = { id: string; name: string; x: number; z: number; lookX: number; lookZ: number; type: 'buoy' | 'post' };
type Iiv = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number };
  obsSpots: Spot[];
  play: { boat: { x: number; z: number; v: number; push: unknown }; refresh: () => void };
  sync: () => void;
  stamps: { all: () => { id: string; title: string }[] };
  journal: {
    count: () => number;
    album: { id: string }[];
    unseen: number;
    storageKind: 'idb' | 'memory';
    pair: (id: string) => { low: { url: string } | null; high: { url: string } | null };
    addPhoto: (p: unknown, o?: unknown) => Promise<{ status: string }>;
  };
};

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

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

/** 시간을 멈추고 물때(kind)의 극값으로 옮긴다. 반환은 그때 물 높이 */
async function freezeAtExtreme(page: Page, kind: 'low' | 'high'): Promise<number> {
  return page.evaluate((k) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    const t = q.nextExtreme(q.clock.t, k)!;
    q.setT(t);
    q.play.refresh();
    return q.level(t);
  }, kind);
}

/** 배를 첫 관측 지점 위로 옮기고 멈춘다 */
async function toBuoy(page: Page): Promise<Spot> {
  const sp = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const s = q.obsSpots[0];
    q.play.boat.x = s.x;
    q.play.boat.z = s.z;
    q.play.boat.v = 0;
    q.play.boat.push = null;
    q.sync();
    return s;
  });
  return sp;
}

/** 이미지(data URL 또는 blob URL)의 평균 밝기(0~255) */
async function meanBrightness(page: Page, src: { dataUrl?: string; url?: string }): Promise<number> {
  return page.evaluate(async (s) => {
    const img = new Image();
    img.src = s.dataUrl ?? s.url!;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return sum / (d.length / 4);
  }, src);
}

/** 사진기 틀 안(가장자리 8 px 안쪽)을 화면에서 잘라 평균 밝기를 잰다 */
async function finderBrightness(page: Page): Promise<number> {
  const r = await page.locator('#frame').boundingBox();
  expect(r).not.toBeNull();
  const buf = await page.screenshot({ clip: { x: r!.x + 8, y: r!.y + 8, width: r!.width - 16, height: r!.height - 16 } });
  return meanBrightness(page, { dataUrl: `data:image/png;base64,${buf.toString('base64')}` });
}

test.describe('관측 사진과 항해록', () => {
  test('썰물·밀물 짝 사진 → 도장·물음 카드 → 새로고침 뒤에도 남음 → 기록 지우기', async ({ page }, info) => {
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 240_000);
    const errors = watchErrors(page);
    await openGame(page);
    await expect(page.locator('#jBadge')).toBeHidden();

    // 썰물: 관측 부표 옆에서 사진 단추가 '관측 사진'이 된다
    const lvLow = await freezeAtExtreme(page, 'low');
    expect(lvLow).toBeLessThanOrEqual(-2.4);
    const sp = await toBuoy(page);
    await expect(page.locator('#shotl')).toHaveText('관측 사진');
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await expect(page.locator('#fName')).toContainText(sp.name);
    await expect(page.locator('#fMsg')).toHaveText('늘 같은 자리, 같은 방향으로 찍습니다.');
    await expect(page.locator('#ghostT')).toBeHidden(); // 아직 겹쳐 볼 지난 사진이 없다
    await page.waitForTimeout(600); // 화면 그리기가 사진기 자리로 옮겨 갈 시간
    const live = await finderBrightness(page);
    await shot(page, `photo-finder-low-${info.project.name}`);

    await page.locator('#snap').click();
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    await expect(page.locator('#toast')).toHaveText('썰물 사진을 남겼어요.');
    const lowUrl = await page.evaluate((id) => (window.__iiv as unknown as Iiv).journal.pair(id).low?.url ?? '', sp.id);
    expect(lowUrl).toMatch(/^blob:/);
    const saved = await meanBrightness(page, { url: lowUrl });
    // 사진기 화면과 저장된 사진의 밝기가 5(0~255) 안에서 같다
    expect(Math.abs(live - saved)).toBeLessThanOrEqual(5);
    // 새 기록 표시 = 사진 1장 + 그 사이에 찍힌 도장(썰물 때 풀등 곁이라 '풀등 발견' 도장이 함께 찍힌다)
    const nStamps = await page.evaluate(() => (window.__iiv as unknown as Iiv).stamps.all().length);
    await expect(page.locator('#jBadge')).toHaveText(String(1 + nStamps));

    // 밀물: 같은 자리·방향. 지난 썰물 사진이 흐리게 겹쳐 보인다
    const lvHigh = await freezeAtExtreme(page, 'high');
    expect(lvHigh).toBeGreaterThanOrEqual(1.5);
    await toBuoy(page);
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await expect(page.locator('#fMsg')).toHaveText('흐린 그림은 지난번 사진입니다. 달라진 것을 찾아보세요.');
    await expect(page.locator('#ghost')).toHaveClass(/on/);
    await expect(page.locator('#ghostT')).toBeVisible();
    await page.locator('#ghostT').click();
    await expect(page.locator('#ghost')).not.toHaveClass(/on/);
    await page.locator('#ghostT').click();
    await expect(page.locator('#ghost')).toHaveClass(/on/);
    await shot(page, `photo-finder-high-${info.project.name}`);
    await page.locator('#snap').click();

    // 짝 완성: 도장, 항해록이 저절로 열림, 물음 카드
    await expect(page.locator('#journal')).toHaveClass(/open/, { timeout: 10_000 });
    const titles = await page.evaluate(() => (window.__iiv as unknown as Iiv).stamps.all().map((s) => s.title));
    expect(titles.some((t) => t.startsWith('물때 짝 사진 완성'))).toBe(true);
    await expect(page.locator('#jBody .stamp').filter({ hasText: '물때 짝 사진 완성' })).toHaveCount(1);
    await expect(page.locator('#jBody .pair .slot img')).toHaveCount(2);
    await expect(page.locator('#quiz')).toContainText('물음 카드');
    await expect(page.locator('#quiz')).toContainText('그렇다면 이 모래톱은 하루에 몇 번 드러날까요?');
    await expect(page.locator('#quiz')).toContainText('물은 약 12시간 25분마다 다시 차오릅니다.');
    await shot(page, `photo-journal-pair-${info.project.name}`);
    await page.locator('#quiz .opts button', { hasText: '네 번' }).click();
    await expect(page.locator('#qFb')).toContainText('정답은 ‘대개 두 번’입니다.');
    await expect(page.locator('#jBadge')).toBeHidden(); // 항해록을 열어 둔 동안은 새 기록 표시가 없다

    // 새로고침해도 도장·사진·답이 남는다
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await page.locator('#go').click();
    await expect(page.locator('#start')).toBeHidden();
    const kind = await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.storageKind);
    expect(kind).toBe('idb');
    await page.locator('#bJournal').click();
    await expect(page.locator('#jBody .stamp').filter({ hasText: '물때 짝 사진 완성' })).toHaveCount(1);
    await expect(page.locator('#jBody .pair .slot img')).toHaveCount(2);
    await expect(page.locator('#qFb')).toContainText('정답은 ‘대개 두 번’입니다.');
    await expect(page.locator('#jBody')).toContainText('기록은 이 기기 안에만 저장됩니다.');
    await expect(page.locator('#jBadge')).toBeHidden();

    // 기록 지우기: 한 번 더 눌러야 지워진다
    const stampsBefore = await page.locator('#jBody .stamp').count();
    expect(stampsBefore).toBeGreaterThanOrEqual(1);
    await page.locator('#jClear').click();
    await expect(page.locator('#jClear')).toContainText('한 번 더 누르면');
    await expect(page.locator('#jBody .stamp')).toHaveCount(stampsBefore);
    await page.locator('#jClear').click();
    await expect(page.locator('#jBody .stamp')).toHaveCount(0);
    await expect(page.locator('#jBody .pair .slot img')).toHaveCount(0);
    await expect(page.locator('#jBody')).toContainText('아직 발견한 것이 없어요.');
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await page.locator('#go').click();
    await page.locator('#bJournal').click();
    await expect(page.locator('#jBody .stamp')).toHaveCount(0);
    await expect(page.locator('#jBody .pair .slot img')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('관측 지점이 아닌 곳의 사진은 앨범으로, 중간 물때 관측 사진도 앨범으로 간다', async ({ page }) => {
    const errors = watchErrors(page);
    await openGame(page);
    // 처음 자리는 관측 부표에서 멀다 → 그냥 '사진'
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      q.sync();
    });
    await expect(page.locator('#shotl')).toHaveText('사진');
    await page.locator('#shot').click();
    await expect(page.locator('#toast')).toHaveText('사진을 앨범에 넣었어요.');
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    await expect(page.locator('#jBadge')).toHaveText('1');
    const c1 = await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.album.length);
    expect(c1).toBe(1);

    // 중간 물때(−2.4 m와 +1.5 m 사이)에 부표 옆에서: 안내 글이 달라지고 사진은 앨범으로
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const t0 = q.clock.t;
      let t = t0;
      for (let i = 0; i < 400; i++) {
        t = t0 + i * 0.05;
        const l = q.level(t);
        if (l > -0.5 && l < 0.5) break;
      }
      q.setT(t);
      q.play.refresh();
    });
    await toBuoy(page);
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await expect(page.locator('#fMsg')).toHaveText('지금은 중간 물때예요. 썰물(−2.4 m 이하)이나 밀물(+1.5 m 이상)에 찍어야 짝 사진이 됩니다.');
    await page.locator('#snap').click();
    await expect(page.locator('#toast')).toHaveText('중간 물때 사진은 앨범에 넣었어요.');
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.album.length)).toBe(2);
    // 항해록 앨범에 보인다
    await page.locator('#bJournal').click();
    await expect(page.locator('#jBody .grid img')).toHaveCount(2);
    await expect(page.locator('#jBadge')).toBeHidden();
    // 닫기 단추와 Esc로 사진기를 닫을 수 있다
    await page.locator('.sheet.open [data-close]').click();
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    await page.locator('#shot').click();
    await page.locator('#fClose').click();
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    expect(errors).toEqual([]);
  });

  test('저장소를 쓸 수 없는 기기(사생활 보호 모드 등)에서도 놀이는 계속되고 안내는 한 번만 나온다', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
    });
    await openGame(page);
    await expect(page.locator('#toast')).toHaveText('이 기기에서는 기록을 저장할 수 없어요. 지금 접속해 있는 동안만 기억합니다.');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.storageKind)).toBe('memory');
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      q.sync();
    });
    await page.locator('#toast').waitFor({ state: 'attached' });
    await page.waitForTimeout(6500); // 안내가 사라질 때까지
    await page.locator('#shot').click();
    await expect(page.locator('#toast')).toHaveText('사진을 앨범에 넣었어요.'); // 같은 안내가 다시 나오지 않는다
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.album.length)).toBe(1);
    await page.locator('#bJournal').click();
    await expect(page.locator('#jBody .grid img')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('사진이 60장 차면 묻고, 허락하면 오래된 앨범 사진부터 지운다', async ({ page }) => {
    const errors = watchErrors(page);
    await openGame(page);
    await page.evaluate(async () => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      for (let i = 0; i < 60; i++) await q.journal.addPhoto({ vp: '', slot: 'free', blob: new Blob([new Uint8Array(8)], { type: 'image/jpeg' }), clock: '12:00', level: 0, t: i });
      q.sync();
    });
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.count())).toBe(60);
    await page.locator('#shot').click();
    await expect(page.locator('#photoFull')).toHaveClass(/on/);
    await expect(page.locator('#pfMsg')).toContainText('60장');
    await page.locator('#pfNo').click();
    await expect(page.locator('#photoFull')).not.toHaveClass(/on/);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.count())).toBe(60);
    await page.locator('#shot').click();
    await page.locator('#pfYes').click();
    await expect(page.locator('#toast')).toHaveText('사진을 앨범에 넣었어요.');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).journal.count())).toBe(60);
    expect(errors).toEqual([]);
  });
});
