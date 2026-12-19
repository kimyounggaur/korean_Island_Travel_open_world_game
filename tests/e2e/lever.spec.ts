import { expect, test, type Page } from '@playwright/test';

// 레버 조종 L-2~L-4. 실제 HUD의 이벤트와 물리 계산을 별개로 확인한다.
type Act = 'land' | 'board' | 'push' | null;
type Boat = { x: number; z: number; h: number; v: number; grounded: boolean; anchored: boolean; push: unknown };
type Iiv = {
  ready: boolean;
  clock: { t: number; comp: number; skipping: boolean };
  setT(t: number): void;
  nextExtreme(t: number, k: 'low' | 'high'): number | null;
  bar: { x: number; z: number; crest: number } | null;
  startPose: { x: number; z: number; h: number };
  sync(): void;
  settings: { value: { lever: boolean }; set(v: { lever: boolean }): void };
  input: {
    read(): { x: number; y: number };
    camYaw: number; camPitch: number; locked: boolean; sheetOpen: boolean;
    keys: Set<string>;
  };
  lever: { step: number; set(n: number): boolean; y(): number; neutral(): boolean };
  play: {
    boat: Boat; mode: 'boat' | 'walk'; pl: { x: number; z: number; yaw: number };
    lv: number; uiLock: boolean; missedOpen: boolean;
    depthAt(x: number, z: number): number;
    refresh(): void; reset(b: { x: number; z: number; h: number }): void;
    update(dt: number, inp: { x: number; y: number }, yaw: number): void;
    evalAct(): Act; tooFastToLand(): boolean;
  };
  obsSpots: { x: number; z: number }[];
  guide: { next: (...args: unknown[]) => unknown };
  toaster: {
    tick(dt: number): void;
    show(msg: string, sec?: number): void;
    showIfIdle(msg: string, sec?: number): boolean;
    clear(): void; busy: boolean;
  };
};

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.toaster.clear();
  });
}

function button(page: Page, value: number) {
  return page.locator(`#lever [data-v="${value}"]`);
}

async function step(page: Page, value: number): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(value);
  await expect(button(page, value)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#lever [aria-checked="true"]')).toHaveCount(1);
}

async function choose(page: Page, value: number): Promise<void> {
  await button(page, value).click();
  await step(page, value);
}

async function enable(page: Page, value = true): Promise<void> {
  await page.locator('#bSettings').click();
  await expect(page.locator('#settings')).toHaveClass(/open/);
  const checked = await page.locator('#tgLever').getAttribute('aria-checked');
  if ((checked === 'true') !== value) {
    // 설정 시트가 모바일에서 긴 경우 토글을 중앙으로 스크롤한 후 실제 클릭한다.
    await page.locator('#tgLever').evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await page.locator('#tgLever').click();
  }
  await expect(page.locator('#tgLever')).toHaveAttribute('aria-checked', String(value));
  await page.locator('#settings [data-close]').click();
  await expect(page.locator('#settings')).not.toHaveClass(/open/);
  if (value) {
    await expect(page.locator('#helm')).toBeVisible();
    await step(page, 0);
  } else {
    await expect(page.locator('#helm')).toBeHidden();
  }
  // 설정 속도와 별개로 물때를 고정한다.
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.toaster.clear();
  });
}

async function freezeLow(page: Page): Promise<number> {
  const lv = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const t = q.nextExtreme(1.13, 'low');
    if (t === null) throw new Error('썰물 시각 없음');
    q.clock.comp = 0;
    q.setT(t);
    q.play.refresh();
    return q.play.lv;
  });
  expect(lv).toBeLessThan(-2.4);
  return lv;
}

async function toOpenWater(page: Page): Promise<void> {
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    p.refresh();
    // 시험 중 210 m 안에서 배가 얕은 물에 닿지 않는 곳을 찾는다.
    for (let x = -1000; x <= 1000; x += 50) for (let z = -1000; z <= 1000; z += 50) {
      if (p.depthAt(x, z) < 2) continue;
      let clear = true;
      for (let d = -50; d <= 210; d += 2) if (p.depthAt(x, z + d) < 2) { clear = false; break; }
      if (!clear) continue;
      p.reset({ x, z, h: 0 });
      q.lever.neutral();
      q.sync();
      return;
    }
    throw new Error('깊은 시험 해역 없음');
  });
}

/** 썰물 풀등의 물 위 하선 가능 점. 기존 play.spec.ts와 같이 실제 판정을 사용한다. */
async function toLanding(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const b = q.bar!;
    if (!b) return false;
    p.mode = 'boat';
    p.refresh();
    for (let r = 40; r <= 900; r += 2) for (let a = 0; a < 360; a += 15) {
      const rad = a * Math.PI / 180;
      const x = b.x + Math.cos(rad) * r, z = b.z + Math.sin(rad) * r;
      if (p.depthAt(x, z) < 0.8) continue;
      Object.assign(p.boat, { x, z, h: Math.atan2(b.x - x, b.z - z), v: 0, push: null, grounded: false, anchored: false });
      if (p.evalAct() === 'land') { q.sync(); return true; }
    }
    return false;
  });
  expect(result).toBe(true);
  await expect(page.locator('#act')).toHaveText('내리기');
}

async function toBoardableShore(page: Page): Promise<void> {
  // 배에 닻을 내린 위치까지의 직선 위, 걷기 가능한 물가를 구한다.
  const result = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const old = { x: p.pl.x, z: p.pl.z };
    const dx = p.boat.x - old.x, dz = p.boat.z - old.z;
    const d = Math.hypot(dx, dz) || 1;
    // 처음에는 하선한 자리에서도 다시 오를 수 있는 경우가 있다.
    for (let s = 0; s < d; s += 0.25) {
      const x = old.x + dx * s / d, z = old.z + dz * s / d;
      if (p.depthAt(x, z) > 0.32) break;
      p.pl.x = x;
      p.pl.z = z;
      if (p.evalAct() === 'board') { q.sync(); return true; }
    }
    Object.assign(p.pl, old);
    return false;
  });
  expect(result).toBe(true);
  await expect(page.locator('#act')).toHaveText('배에 오르기');
}

test.describe('L2 조종대', () => {
  test('기본 끔 · 설정 켬 · 오단 선택 · 접근성 · 새로고침 및 복원', async ({ page, isMobile }, info) => {
    await openGame(page);
    await expect(page.locator('#helm')).toBeHidden();
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.lever)).toBe(false);
    await enable(page);
    await toOpenWater(page);
    await expect(page.locator('#spdNum')).toHaveText('0.0');
    const camera = await page.evaluate(() => {
      const i = (window.__iiv as unknown as Iiv).input;
      return [i.camYaw, i.camPitch];
    });
    const labels = ['전속', '순항', '전진 저속', '중립', '후진 저속'];
    for (const [i, value] of [3, 2, 1, 0, -1].entries()) {
      await expect(button(page, value)).toHaveAccessibleName(labels[i]);
      if (isMobile) await button(page, value).tap(); else await button(page, value).click();
      await step(page, value);
      expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.y())).toBe([1, .6, .3, 0, -.4][i]);
    }
    expect(await page.evaluate(() => {
      const i = (window.__iiv as unknown as Iiv).input;
      return [i.camYaw, i.camPitch];
    })).toEqual(camera);
    await choose(page, 2);
    await choose(page, 0);
    // Tab으로 다섯 칸에 접근하고 Space·Enter로 선택한다.
    if (!isMobile) {
      await button(page, 3).focus();
      await page.keyboard.press('Space');
      await step(page, 3);
      await page.keyboard.press('Tab');
      await expect(button(page, 2)).toBeFocused();
      await page.keyboard.press('Enter');
      await step(page, 2);
    }
    await choose(page, 2);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.boat.v), { timeout: 45_000 }).toBeGreaterThan(4);
    await expect.poll(async () => Number(await page.locator('#spdNum').textContent())).toBeGreaterThan(0);
    // 레버가 중립으로 바뀐 직후에도 속도가 0이 아니고 숫자만 서서히 줄어든다.
    const neutralResult = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const before = q.play.boat.v;
      document.querySelector<HTMLButtonElement>('#lever [data-v="0"]')!.click();
      return { before, after: q.play.boat.v, step: q.lever.step };
    });
    expect(neutralResult.step).toBe(0);
    expect(neutralResult.before).toBeGreaterThan(4);
    expect(neutralResult.after).toBe(neutralResult.before);
    const spoken = await page.locator('#helmNow').textContent();
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.boat.v), { timeout: 45_000 }).toBeLessThan(neutralResult.before - .5);
    expect(await page.locator('#helmNow').textContent()).toBe(spoken);
    await page.screenshot({ path: `test-results/screens/lever-neutral-${info.project.name}.png` });
    await choose(page, 3);
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    await page.locator('#go').click();
    await expect(page.locator('#helm')).toBeVisible();
    await enable(page, false);
    expect(await page.evaluate(() => document.documentElement.dataset.lever)).toBeUndefined();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1') ?? '{}').lever)).toBe(false);
  });

  test('N1·N3·N4·N7·N8 시트·검색·롤북·사진·시간 건너뛰기·재시작·설정 끔', async ({ page }) => {
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 150_000);
    await openGame(page);
    await enable(page);
    await choose(page, 2);
    await page.locator('#bSettings').click();
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    // 메뉴 뒤에 지연된 클릭이 도달해도 추진하지 않는다.
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('#lever [data-v="3"]')!.click());
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    await page.locator('#settings [data-close]').click();
    await step(page, 0);

    for (const [open, close] of [['#bMap', '#seaMap [data-close]'], ['#bJournal', '#journal [data-close]'], ['#bRollbook', '#rbClose'], ['#bSearch', '#searchClose']]) {
      await choose(page, 3);
      await page.locator(open).click();
      await expect(page.locator(close)).toBeVisible();
      expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
      await page.locator(close).click();
      await step(page, 0);
    }

    await choose(page, 2);
    await page.locator('#skLow').click();
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).clock.skipping),
      { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 45_000 }).toBe(false);
    await freezeLow(page);
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const spot = q.obsSpots[0];
      Object.assign(q.play.boat, { x: spot.x, z: spot.z, v: 0, push: null });
      q.sync();
    });
    await expect(page.locator('#shotl')).toHaveText('관측 사진');
    await choose(page, 1);
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    await page.locator('#fClose').click();
    await step(page, 0);

    await choose(page, 2);
    await page.locator('#bSettings').click();
    // 시트 열기 중립과 resetPlay의 독립 복귀를 각각 확인한다.
    expect(await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(2);
      document.querySelector<HTMLButtonElement>('#restart')!.click();
      return q.lever.step;
    })).toBe(0);
    await step(page, 0);

    await choose(page, 2);
    await page.locator('#bSettings').click();
    expect(await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(2);
      document.querySelector<HTMLButtonElement>('#tgLever')!.click();
      return q.lever.step;
    })).toBe(0);
    await page.locator('#settings [data-close]').click();
    await expect(page.locator('#helm')).toBeHidden();
  });

  test('N5·N6·N9 실제 행동 버튼: 내리기·오르기·밀어내기·물때 놓침 복귀', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '긴 해상 행동 시험은 데스크톱에서 진행');
    test.setTimeout(150_000);
    await openGame(page);
    await enable(page);
    await freezeLow(page);
    await toLanding(page);
    // 같은 JS 턴에서 비중립을 선택하고 행동하여 프레임의 예비 복귀를 배제한다.
    const land = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(2);
      document.querySelector<HTMLButtonElement>('#act')!.click();
      return { step: q.lever.step, mode: q.play.mode };
    });
    expect(land).toEqual({ step: 0, mode: 'walk' });
    await expect(page.locator('#helm')).toBeHidden();
    await toBoardableShore(page);
    expect(await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(3);
      document.querySelector<HTMLButtonElement>('#act')!.click();
      return { step: q.lever.step, mode: q.play.mode };
    })).toEqual({ step: 0, mode: 'boat' });
    await expect(page.locator('#helm')).toBeVisible();

    const stranded = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      for (let x = -1000; x <= 1000; x += 20) for (let z = -1000; z <= 1000; z += 20) {
        const d = p.depthAt(x, z);
        if (d < 0.05 || d > 0.62) continue;
        Object.assign(p.boat, { x, z, grounded: true, push: null, v: 0 });
        if (p.evalAct() === 'push') { q.sync(); return true; }
      }
      return false;
    });
    expect(stranded).toBe(true);
    await expect(page.locator('#act')).toHaveText('밀어내기');
    expect(await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(-1);
      document.querySelector<HTMLButtonElement>('#act')!.click();
      return q.lever.step;
    })).toBe(0);
    await expect(page.locator('#toast')).toHaveText(/깊은 쪽으로 밀어냈어요|주변이 모두 얕아요/);

    await toLanding(page);
    await page.locator('#act').click();
    await expect(page.locator('#helm')).toBeHidden();
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      // 최고 물때로 전환하면 풀등에서 실제 놓침 판정이 발생한다.
      const t = q.nextExtreme(q.clock.t, 'high');
      if (t === null) throw new Error('밀물 시각 없음');
      q.setT(t);
      q.play.refresh();
    });
    await expect(page.locator('#missed')).toBeVisible();
    expect(await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.lever.set(2);
      document.querySelector<HTMLButtonElement>('#miGo')!.click();
      return { step: q.lever.step, mode: q.play.mode, missed: q.play.missedOpen };
    })).toEqual({ step: 0, mode: 'boat', missed: false });
    await step(page, 0);
  });
});

test.describe('L3 키보드와 조이스틱', () => {
  test('K1~K7 키 반복·경계·조향·잠금·브라우저 조합·기존 걷기와 이동', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '키보드 시험');
    test.setTimeout(150_000);
    await openGame(page);
    await enable(page);
    await toOpenWater(page);
    await page.keyboard.down('KeyW');
    await step(page, 1);
    for (let i = 0; i < 4; i++) await page.keyboard.down('KeyW');
    await step(page, 1);
    await page.keyboard.up('KeyW');
    await step(page, 1);
    await page.keyboard.press('KeyW');
    await step(page, 2);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).input.read().y)).toBe(0);
    await page.keyboard.press('ArrowUp');
    await step(page, 3);
    await page.keyboard.press('ArrowUp');
    await step(page, 3);
    await page.keyboard.press('KeyS');
    await step(page, 2);
    await page.keyboard.press('ArrowDown');
    await step(page, 1);
    await page.keyboard.press('KeyX');
    await step(page, 0);
    await page.keyboard.press('KeyS');
    await step(page, -1);
    await page.keyboard.press('ArrowDown');
    await step(page, -1);
    await page.keyboard.press('KeyW');
    await step(page, 0);

    await page.keyboard.down('KeyA');
    await page.keyboard.press('KeyW');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).input.read())).toEqual({ x: -1, y: 0 });
    await page.keyboard.up('KeyA');
    await step(page, 1);
    await page.keyboard.press('KeyW');
    await page.keyboard.press('KeyM');
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await step(page, 0);
    for (const code of ['KeyW', 'KeyS', 'KeyX']) await page.keyboard.press(code);
    await step(page, 0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    await choose(page, 2);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await step(page, 0);
    await choose(page, 2);
    await page.evaluate(() => { (window.__iiv as unknown as Iiv).input.locked = true; });
    await step(page, 0);
    await page.evaluate(() => { (window.__iiv as unknown as Iiv).input.locked = false; });
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', ctrlKey: true, cancelable: true, bubbles: true })));
    await step(page, 0);
    await page.locator('#bSearch').click();
    await page.locator('#searchInput').fill('풀등');
    await page.locator('#searchInput').press('KeyW');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
    await page.locator('#searchClose').click();

    await freezeLow(page);
    await toLanding(page);
    await page.locator('#act').click();
    await expect(page.locator('#helm')).toBeHidden();
    // 걷기에서는 전후축이 다시 기존 방식으로 동작한다.
    await page.keyboard.down('KeyW');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).input.read().y)).toBe(1);
    await page.keyboard.up('KeyW');
    await toBoardableShore(page);
    await page.locator('#act').click();
    await expect(page.locator('#helm')).toBeVisible();
    await step(page, 0);
    await enable(page, false);
    await page.keyboard.down('KeyW');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).input.read().y)).toBe(1);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyX');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).lever.step)).toBe(0);
  });

  test('K8~K9 수직·대각선 제한, 두 손가락 조향+레버, 손 놓기', async ({ page, isMobile }) => {
    test.skip(!isMobile, '터치 조이스틱 시험');
    await openGame(page);
    await enable(page);
    await toOpenWater(page);
    const box = (await page.locator('#stick').boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const input = () => page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return { ...q.input.read(), camera: [q.input.camYaw, q.input.camPitch], v: q.play.boat.v, h: q.play.boat.h,
        knob: getComputedStyle(document.querySelector('#knob')!).transform };
    });
    const camera = (await input()).camera;
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', touchPoints: { x: number; y: number; id: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x, y, id: 11 }]);
    await send('touchMove', [{ x, y: y - 40, id: 11 }]);
    expect((await input()).y).toBe(0);
    expect((await input()).v).toBeCloseTo(0, 3);
    const angle = (await input()).h;
    await send('touchMove', [{ x: x + 40, y, id: 11 }]);
    await expect.poll(async () => (await input()).x).toBeGreaterThan(.4);
    await expect.poll(async () => Math.abs((await input()).h - angle)).toBeGreaterThan(.001);
    const lateral = (await input()).x;
    await send('touchMove', [{ x: x + 40, y: y - 40, id: 11 }]);
    expect((await input()).x).toBeCloseTo(lateral, 2);
    expect((await input()).y).toBe(0);
    const vertical = await page.locator('#knob').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    expect(vertical).toBeCloseTo(0, 3);

    const b = (await button(page, 2).boundingBox())!;
    await send('touchStart', [{ x: x + 40, y: y - 40, id: 11 }, { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 22 }]);
    await step(page, 2);
    // CDP touchEnd에 남길 손가락이 아니라 떼는 포인터의 id를 보낸다.
    await send('touchEnd', [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 22 }]);
    expect((await input()).x).toBeCloseTo(lateral, 2);
    expect((await input()).camera).toEqual(camera);
    await send('touchEnd', []);
    await expect.poll(async () => (await input()).x).toBe(0);
    await step(page, 2);
    await choose(page, 0);
    await enable(page, false);
    // 끄면 같은 터치 조이스틱이 다시 앞뒤 입력을 읽어야 한다.
    await send('touchStart', [{ x, y, id: 31 }]);
    await send('touchMove', [{ x, y: y - 40, id: 31 }]);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).input.read().y)).toBeGreaterThan(.3);
    await send('touchEnd', []);
    await cdp.detach();
  });
});

type PoolRay = { angle: number; rInner: number; rOuter: number; width: number; x: number; z: number; h: number };
type Run = 'A' | 'A2' | 'B' | 'B2' | 'C' | 'D' | 'D2' | 'E' | 'F';

/** 실제 하선 가능 구간을 찾는다. 바다에 닿은 뒤 첫 연속 구간만 사용한다. */
async function poolRays(page: Page): Promise<PoolRay[]> {
  const rays = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const b = q.bar;
    if (!b) throw new Error('풀등 없음');
    const saved = { ...p.boat };
    const rays: PoolRay[] = [];
    p.refresh();
    const mode = p.mode;
    p.mode = 'boat';
    for (let a = 0; a < 360; a += 15) {
      const rad = a * Math.PI / 180;
      const point = (r: number) => ({ x: b.x + Math.cos(rad) * r, z: b.z + Math.sin(rad) * r });
      const dry = (r: number) => {
        const pos = point(r);
        if (p.depthAt(pos.x, pos.z) < .7) return false;
        Object.assign(p.boat, { ...pos, v: 0, grounded: false, anchored: false, push: null });
        return p.evalAct() === 'land';
      };
      let inner: number | null = null, outer: number | null = null;
      for (let r = 0; r <= 1200; r += .5) {
        const pos = point(r);
        if (p.depthAt(pos.x, pos.z) < .7) continue;
        // 방향별 바다의 첫 경계에서 하선 구간이 시작하지 않으면 다른 섬을 찾지 않는다.
        if (!dry(r)) break;
        inner = r;
        while (inner >= .25 && dry(inner - .25)) inner -= .25;
        outer = r;
        while (outer < 1200 && dry(outer + .25)) outer += .25;
        break;
      }
      if (inner === null || outer === null || outer - inner <= 0) continue;
      const pos = point(outer + 120);
      let approach = true;
      for (let d = outer; d <= outer + 120; d += 1) {
        const n = point(d);
        if (p.depthAt(n.x, n.z) < .7) { approach = false; break; }
      }
      if (!approach) continue;
      rays.push({ angle: a, rInner: inner, rOuter: outer, width: outer - inner, ...pos, h: Math.atan2(b.x - pos.x, b.z - pos.z) });
    }
    Object.assign(p.boat, saved);
    p.mode = mode;
    return rays;
  });
  expect(rays.some(r => r.width >= 9), '9m 이상 하선 구간과 120m 수상 접근 경로').toBe(true);
  console.log('[풀등 방향]', JSON.stringify(rays.map(({ angle, width }) => ({ angle, width }))));
  return rays;
}

/** 같은 JS 턴에 실제 PlaySession을 60Hz로 진행하므로 렌더 루프의 별도 이동이 섞이지 않는다. */
async function poolRun(page: Page, ray: PoolRay, run: Run) {
  return page.evaluate(({ ray, run }) => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const b = q.bar!;
    p.reset(ray);
    q.lever.set(['D', 'D2', 'E', 'F'].includes(run) ? 3 : 2);
    q.toaster.clear();
    const origin = { x: p.boat.x, z: p.boat.z };
    let entered: number | null = null, ready: number | null = null, bounces = 0;
    let entryV = 0, entryDistance = 0, minDepth = Infinity;
    const dt = 1 / 60;
    let n = 0, tooFast = false;
    const edgeDistance = () => Math.hypot(p.boat.x - b.x, p.boat.z - b.z) - ray.rOuter;
    for (; n < 3000; n++) {
      const remaining = edgeDistance();
      if ((run === 'A' || run === 'A2') && remaining <= 30 && q.lever.step === 2) q.lever.set(1);
      if (run === 'B2' && remaining <= 5) q.lever.neutral();
      if (run === 'D2' && remaining <= 11) q.lever.neutral();
      if (entered === null && remaining <= 0) {
        entered = n * dt;
        entryDistance = Math.hypot(p.boat.x - origin.x, p.boat.z - origin.z);
        entryV = p.boat.v;
        if (run === 'A' || run === 'B' || run === 'D') q.lever.neutral();
      }
      const prevV = p.boat.v, oldX = p.boat.x, oldZ = p.boat.z;
      p.update(dt, { x: 0, y: q.lever.y() }, 0);
      const bounced = prevV > 0 && p.boat.v < 0 && p.boat.x === oldX && p.boat.z === oldZ;
      if (bounced) {
        bounces++;
        if (run === 'A2' || run === 'C' || run === 'E') q.lever.neutral();
      }
      minDepth = Math.min(minDepth, p.depthAt(p.boat.x, p.boat.z));
      if (!tooFast && entered !== null && p.tooFastToLand()) tooFast = true;
      if (entered !== null && ready === null && p.evalAct() === 'land') {
        ready = (n + 1) * dt;
        if (run !== 'F') { n++; break; }
      }
    }
    const result = { angle: ray.angle, run, entered, ready, afterEntry: ready === null || entered === null ? null : ready - entered,
      bounces, entryV, entryDistance, minDepth, tooFast, elapsed: n * dt, finalV: p.boat.v,
      action: p.evalAct(), step: q.lever.step, distance: Math.hypot(p.boat.x - origin.x, p.boat.z - origin.z) };
    q.sync();
    return result;
  }, { ray, run });
}

test.describe('L4 풀등 접근', () => {
  test('A·C·D·F 실제 풀등 지형의 순항·저속·중립, 전속 반동, 관성, 하선과 재승선', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '시간이 오래 걸리는 풀등 접근 시험');
    test.setTimeout(150_000);
    await openGame(page);
    await enable(page);
    await freezeLow(page);
    const rays = await poolRays(page);
    const ray = rays.find(r => r.width >= 9)!;
    const a = await poolRun(page, ray, 'A');
    console.log('[A]', a);
    expect(a.bounces).toBe(0);
    expect(a.afterEntry).not.toBeNull();
    expect(a.afterEntry!).toBeLessThanOrEqual(2);
    expect(a.action).toBe('land');
    expect(a.step).toBe(0);
    await expect(page.locator('#act')).toHaveText('내리기');
    await page.locator('#act').click();
    await expect(page.locator('#helm')).toBeHidden();
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('walk');
    await toBoardableShore(page);
    await page.locator('#act').click();
    await expect(page.locator('#helm')).toBeVisible();
    await step(page, 0);

    const c = await poolRun(page, ray, 'F');
    console.log('[C]', c);
    expect(c.elapsed).toBe(50);
    expect(c.bounces).toBeGreaterThan(0);
    expect(c.step).toBe(3);
    expect(c.action).toBe('land');

    await toOpenWater(page);
    const d = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      const start = { x: p.boat.x, z: p.boat.z, h: p.boat.h };
      const advance = (n: number) => { for (let i = 0; i < n; i++) p.update(1/60, { x: 0, y: q.lever.y() }, 0); };
      q.lever.set(3);
      advance(1200);
      q.lever.neutral();
      advance(60);
      const drift = p.boat.v;
      p.reset(start);
      q.lever.set(2);
      advance(1200);
      q.lever.set(-1);
      let stayedForward = true;
      for (let i = 0; i < 90; i++) { advance(1); if (p.boat.v <= 0) stayedForward = false; }
      advance(120);
      const reverse = p.boat.v;
      q.lever.neutral();
      q.sync();
      return { drift, stayedForward, reverse };
    });
    console.log('[D]', d);
    expect(d.drift).toBeGreaterThanOrEqual(4.2);
    expect(d.drift).toBeLessThanOrEqual(5.4);
    expect(d.stayedForward).toBe(true);
    expect(d.reverse).toBeLessThan(0);
  });

  test('B 속도 과다 안내는 실제 UI 및 8초 억제를 따른다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '실제 풀등 속도 판정 시험');
    test.setTimeout(150_000);
    await openGame(page);
    await enable(page);
    await freezeLow(page);
    const ray = (await poolRays(page)).find(r => r.width >= 9)!;
    const approach = await poolRun(page, ray, 'A2');
    console.log('[B 접근]', approach);
    expect(approach.tooFast).toBe(true);
    expect(approach.bounces).toBe(1);
    // 조건을 8초 이상 유지하기 위해 물리만 일시 정지한다. 실제 프레임/UI/알림 경로는 계속 돈다.
    await page.evaluate((r) => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play, b = q.bar!;
      const rad = r.angle * Math.PI / 180, middle = (r.rInner + r.rOuter) / 2;
      p.reset({ x: b.x + Math.cos(rad) * middle, z: b.z + Math.sin(rad) * middle, h: r.h });
      p.boat.v = 2.49;
      q.lever.set(1);
      p.update = () => undefined;
      // 이 시험은 기존 Guide를 반복 검증하지 않고 새 알림의 우선순위를 관찰한다.
      q.guide.next = () => null;
      q.toaster.clear();
      q.toaster.show('기존 시험 안내', 120);
      q.sync();
      if (!p.tooFastToLand()) throw new Error('풀등 중간 구역은 속도만 낮추면 하선 가능해야 한다');
      const old = q.toaster.showIfIdle.bind(q.toaster);
      const calls: { msg: string; sec: number | undefined; ok: boolean }[] = [];
      (window as Window & { leverToastCalls?: typeof calls }).leverToastCalls = calls;
      q.toaster.showIfIdle = (msg, sec) => { const ok = old(msg, sec); calls.push({ msg, sec, ok }); return ok; };
    }, ray);
    await expect(page.locator('#toast')).toHaveText('기존 시험 안내');
    await expect.poll(() => page.evaluate(() => (window as unknown as Window & { leverToastCalls: { msg: string; ok: boolean }[] }).leverToastCalls
      .some(c => c.msg === '조금 더 감속하세요' && !c.ok)), { timeout: 20_000 }).toBe(true);
    await page.evaluate(() => (window.__iiv as unknown as Iiv).toaster.clear());
    // 기존 섬 카드 안내가 같은 프레임에서 먼저 보일 수도 있다. 새 알림이 이를
    // 덮어 쓰지 않는지 확인한 뒤, 기존 메시지의 표시를 끝내 다음 프레임을 기다린다.
    const firstFree = await page.waitForFunction(() => {
      const calls = (window as unknown as Window & { leverToastCalls: { msg: string; ok: boolean }[] }).leverToastCalls;
      return calls.find(c => c.ok)?.msg ?? false;
    }, undefined, { timeout: 45_000 });
    const firstText = await firstFree.jsonValue();
    if (firstText !== '조금 더 감속하세요') {
      expect(firstText).toMatch(/가까이 왔어요.*섬 카드를 볼 수 있어요/);
      await expect(page.locator('#toast')).toHaveText(firstText as string);
      await page.evaluate(() => {
        const q = window.__iiv as unknown as Iiv;
        if (!q.play.tooFastToLand() || q.lever.step !== 1) throw new Error('감속 안내 조건이 유지되어야 한다');
        q.toaster.clear();
      });
    }
    await expect(page.locator('#toast')).toHaveText('조금 더 감속하세요', { timeout: 45_000 });
    const cooldown = await page.evaluate(() => {
      type Hook = Iiv & { maybeShowSlower: (nowSec: number) => void };
      const q = window.__iiv as unknown as Hook;
      const calls = (window as unknown as Window & { leverToastCalls: { msg: string; sec?: number; ok: boolean }[] }).leverToastCalls;
      const n = () => calls.filter(c => c.msg === '조금 더 감속하세요' && c.ok).length;
      const normalFrameCalls = n();
      q.toaster.clear();
      // 실제 함수의 시간 경계만 제어한다. 다른 판정, 레버, 토스터는 그대로 사용한다.
      const base = 1_000_000;
      q.maybeShowSlower(base);
      const first = n();
      q.toaster.tick(3);
      q.maybeShowSlower(base + 7.99);
      const before = n();
      q.maybeShowSlower(base + 8);
      const after = n();
      q.toaster.clear();
      for (const value of [0, 3, -1]) { q.lever.set(value); q.maybeShowSlower(base + 16); }
      const excluded = n();
      q.lever.set(2);
      q.play.boat.v = 2.19;
      q.maybeShowSlower(base + 16);
      const below = { n: n(), act: q.play.evalAct(), tooFast: q.play.tooFastToLand() };
      q.play.boat.v = 2.2;
      q.maybeShowSlower(base + 16);
      const boundary = { n: n(), act: q.play.evalAct(), tooFast: q.play.tooFastToLand() };
      return { normalFrameCalls, first, before, after, excluded, below, boundary, seconds: calls.find(c => c.msg === '조금 더 감속하세요' && c.ok)?.sec };
    });
    expect(cooldown.normalFrameCalls).toBe(1);
    expect(cooldown.first).toBe(2);
    expect(cooldown.before).toBe(cooldown.first);
    expect(cooldown.after).toBe(cooldown.first + 1);
    expect(cooldown.excluded).toBe(cooldown.after);
    expect(cooldown.below).toEqual({ n: cooldown.after, act: 'land', tooFast: false });
    expect(cooldown.boundary).toEqual({ n: cooldown.after + 1, act: null, tooFast: true });
    expect(cooldown.seconds).toBe(3);
  });

  test('E 기본 조작에서 실제 W 접근·내리기·오르기', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '시간이 오래 걸리는 흐름');
    test.setTimeout(150_000);
    await openGame(page);
    await expect(page.locator('#helm')).toBeHidden();
    await freezeLow(page);
    const ray = (await poolRays(page)).find(r => r.width >= 9)!;
    // 구역 바깥에서 W를 누른 뒤 중립 입력으로 미끄러져 실제 하선 버튼을 켠다.
    await page.evaluate((r) => {
      const q = window.__iiv as unknown as Iiv;
      const b = q.bar!, rad = r.angle * Math.PI / 180;
      const distance = r.rOuter + .5;
      q.play.reset({ x: b.x + Math.cos(rad) * distance, z: b.z + Math.sin(rad) * distance, h: r.h });
      q.sync();
    }, ray);
    await page.keyboard.down('KeyW');
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.boat.v), { timeout: 20_000 }).toBeGreaterThan(2.4);
    await page.keyboard.up('KeyW');
    // 이전 프레임의 '내리기' 글자가 남아 있을 수 있으므로 실제 하선 조건과 표시가 모두 갱신될 때 기다린다.
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.evalAct()),
      { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 30_000 }).toBe('land');
    await expect(page.locator('#act')).toHaveText('내리기', { timeout: 30_000 });
    await expect(page.locator('#act')).toBeEnabled();
    await page.keyboard.press('KeyE');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('walk');
    await expect(page.locator('#helm')).toBeHidden();
    await toBoardableShore(page);
    await page.keyboard.press('KeyE');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('boat');
    await expect(page.locator('#helm')).toBeHidden();
  });

  test('8방향 원문 기준 접근 결과를 새 지형에서 측정한다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '시간이 오래 걸리는 흐름');
    test.setTimeout(150_000);
    await openGame(page);
    await enable(page);
    const level = await freezeLow(page);
    const rays = await poolRays(page);
    const measured: unknown[] = [], absent: number[] = [];
    for (const a of [60, 75, 90, 105, 120, 135, 225, 240]) {
      const ray = rays.find(r => r.angle === a);
      if (!ray) { absent.push(a); continue; }
      for (const kind of ['A', 'A2', 'B', 'B2', 'C', 'D', 'D2', 'E', 'F'] as const) {
        const row = await poolRun(page, ray, kind);
        measured.push(row);
      }
    }
    // 측정 불가 방향도 숨기지 않고 첨부한다. 통과 판정은 A~F의 독립 시험에 있다.
    await info.attach('lever-pool-8-rays.json', { contentType: 'application/json', body: Buffer.from(JSON.stringify({ level, absent, measured }, null, 2)) });
    console.log('[8방향 풀등 측정]', JSON.stringify({ level, absent, measured }));
    expect(measured.length).toBeGreaterThan(0);
  });
});
