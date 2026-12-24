import { expect, test, type Page } from '@playwright/test';
import type { GameClock } from '../../src/play/clock';
import type { PlaySession } from '../../src/play/session';
import type { SeamarkOverlay } from '../../src/play/seamark-guess';
import type { IncheonChart } from '../../src/ui/incheon-chart';
import type { MapSheet } from '../../src/ui/map-sheet';

type Game = {
  ready: boolean;
  play: PlaySession;
  mapSheet: MapSheet;
  incheon: IncheonChart;
  clock: GameClock;
  miniRefresh(): void;
  pause(): void;
  sync(): void;
  bar: { x: number; z: number };
  nextExtreme(t: number, type: 'low'): number;
};

async function start(page: Page, big = false) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/?preview=seamark');
  await page.waitForFunction(() => (window.__iiv as Game | undefined)?.ready);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  // 지도·버튼은 그대로 사용하고 배와 시계만 시험에서 한 번씩 움직인다.
  await page.evaluate(() => (window.__iiv as unknown as Game).pause());
  await page.locator('#bSettings').click();
  await expect(page.locator('#tgSeamark')).toHaveAttribute('aria-checked', 'false');
  if (big) await page.locator('#tgBig').click();
  await page.locator('#tgMini').click();
  await page.locator('#tgSeamark').click();
  await expect(page.locator('#tgMini')).toHaveAttribute('aria-checked', 'false');
  await page.locator('#settings [data-close]').click();
  await expect(page.locator('#miniMap[data-compass]')).toBeVisible();
}

// 그림에 공개한 정보만 읽는다. 숨겨 둔 시작 표본은 시험에서도 들여다보지 않는다.
const overlay = (page: Page) => page.evaluate(() => {
  const ui = (window.__iiv as unknown as Game).mapSheet.ui;
  return (ui as unknown as { seamark: SeamarkOverlay }).seamark;
});

test('물표 나침반은 가로 화면의 높이 보기·사진을 가리지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-landscape', '가로 폰의 기존 겹침 검증');
  await start(page);
  for (const big of [false,true]) for (const lever of [false,true]) {
    await page.locator('#bSettings').click();
    for (const [id, enabled] of [['tgBig',big],['tgLever',lever]] as const) {
      const btn = page.locator('#'+id);
      if (await btn.getAttribute('aria-checked') !== String(enabled)) await btn.click();
    }
    await page.locator('#settings [data-close]').click();
    await expect(page.locator('#miniMap[data-compass]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const mini = document.getElementById('miniMap')!.getBoundingClientRect();
      const clashes = ['#tide','#tools','#viewb','#shot','#form','#act','#helm'].filter(sel=>{
        const elt=document.querySelector<HTMLElement>(sel)!;
        const b=elt.getBoundingClientRect();
        return b.width>0 && b.height>0 && getComputedStyle(elt).visibility!=='hidden' &&
          mini.left < b.right-1 && mini.right > b.left+1 && mini.top < b.bottom-1 && mini.bottom > b.top+1;
      });
      return clashes;
    })).toEqual([]);
    const rect = await page.locator('#miniMap').boundingBox();
    expect(rect!.width).toBeGreaterThanOrEqual(44);
    expect(rect!.height).toBeGreaterThanOrEqual(44);
  }
});

test('M01·M04–06 · 나침반에서 해도를 열고 터치와 키보드로 짚고 확인한다', async ({ page }) => {
  await start(page, true);
  const mini = page.locator('#miniMap');
  const canvas = page.locator('#mapCv');
  const begin = page.locator('#mapGuessStart');
  const compare = page.locator('#mapGuessCompare');
  const message = page.locator('#mapGuessMessage');
  for (const [i, name] of ['남', '동', '북', '서'].entries()) {
    await page.evaluate(index => {
      const g = window.__iiv as unknown as Game;
      g.play.boat.h = index * Math.PI / 2;
      g.play.boat.v = -1;
      g.miniRefresh();
      g.play.boat.v = 0;
    }, i);
    await expect(mini).toHaveAccessibleName('나침반, 뱃머리 ' + name + '쪽. 해도 열기');
  }
  await mini.click();
  await expect(mini).toBeHidden();
  await expect(page.locator('#mapHere')).toHaveAccessibleName('확인한 자리로');
  await expect(begin).toBeInViewport();
  await expect(page.locator('#mapReveal')).toBeInViewport();
  await page.locator('#mapPinPanel summary').click();
  await page.locator('#mapPinAdd').click();
  await begin.click();
  await expect(message).toHaveText('먼저 핀 편집을 마쳐 주세요.');
  await canvas.press('Enter');
  await expect(page.locator('#mapPinDelete')).toBeVisible();
  const pins = () => page.evaluate(() => (window.__iiv as unknown as Game).mapSheet.spec.pins);
  const saved = await pins();
  expect(saved).toHaveLength(1);
  await begin.click();
  await expect(canvas).toBeFocused();
  await expect(compare).toBeDisabled();
  await expect(page.locator('#mapPinAdd')).toBeDisabled();
  for (const id of ['mapGuessCompare', 'mapReveal', 'mapGuessCancel']) {
    const btn = page.locator('#' + id);
    await expect(btn).toBeInViewport();
    const rect = (await btn.boundingBox())!;
    expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
  }
  await canvas.evaluate(cv => {
    const r = cv.getBoundingClientRect();
    const send = (type: string, id: number, dx: number) => cv.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true,
      clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2,
    }));
    send('pointerdown', 11, 0); send('pointermove', 11, 20); send('pointerup', 11, 20);
    send('pointerdown', 12, -20); send('pointerdown', 13, 20);
    send('pointermove', 12, -35); send('pointermove', 13, 35);
    send('pointerup', 12, -35); send('pointerup', 13, 35);
    send('pointerdown', 14, 0); send('pointercancel', 14, 0); send('pointerup', 14, 0);
  });
  await expect(compare).toBeDisabled();
  await canvas.press('ArrowRight');
  await canvas.evaluate(cv => {
    const r = cv.getBoundingClientRect();
    for (const type of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(type, {
      pointerId: 15, pointerType: 'touch', bubbles: true, cancelable: true,
      clientX: r.left + Math.floor(r.width) / 2, clientY: r.top + Math.floor(r.height) / 2,
    }));
  });
  await expect(compare).toBeFocused();
  const tapped = (await overlay(page)).candidate;
  expect(tapped).not.toBeNull();
  await canvas.press('Enter');
  expect((await overlay(page)).candidate).toEqual(tapped);
  await page.keyboard.press('Escape');
  await expect(begin).toBeFocused();
  expect((await overlay(page)).candidate).toBeNull();
  expect(await pins()).toEqual(saved);
  await begin.click();
  await page.locator('#mapGuessCancel').click();
  await expect(begin).toBeFocused();

  // 시작 때와 확인 때가 다르다. 맞춰 보기는 시작 때, 직접 보기는 매번 현재 시각이다.
  const startPoint = await page.evaluate(() => {
    const g = window.__iiv as unknown as Game;
    return { x: g.play.boat.x, z: g.play.boat.z, clock: g.clock.clockText() };
  });
  await begin.press('Enter');
  await canvas.press('Enter');
  const move = () => page.evaluate(() => {
    const g = window.__iiv as unknown as Game;
    g.play.boat.x += 18;
    g.clock.t += 1;
    return { x: g.play.boat.x, z: g.play.boat.z, clock: g.clock.clockText() };
  });
  await move();
  await compare.press('Enter');
  await expect(message).toContainText('짚기를 시작한 때');
  expect((await overlay(page)).confirmed).toMatchObject(startPoint);
  await page.getByRole('button', { name: '비교선 지우기' }).click();
  expect(await overlay(page)).toMatchObject({ confirmed: startPoint, candidate: null, result: null });
  await begin.click();
  await canvas.press('Enter');
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incPlayer')).toBeHidden();
  await page.locator('#incLocal').click();
  expect((await overlay(page)).candidate).toBeNull();
  await begin.click();
  await canvas.press('Enter');
  for (let i = 0; i < 2; i++) {
    const point = await move();
    await page.locator('#mapReveal').click();
    await expect(message).toContainText('여기가 방금 확인한 자리예요.');
    expect(await overlay(page)).toMatchObject({ confirmed: point, candidate: null, picking: false });
  }
  const last = (await overlay(page)).confirmed;
  await page.locator('#seaMap [data-close]').click();
  await move();
  await mini.click();
  expect(await overlay(page)).toMatchObject({ confirmed: last, candidate: null, result: null });
  await expect(message).toContainText('마지막으로 확인한 때');
  await page.locator('#mapHere').click();
  expect(await page.evaluate(point => {
    const ui = (window.__iiv as unknown as Game).mapSheet.ui;
    const [x, y] = ui.toPx(point.x, point.z);
    return Math.hypot(x - ui.size.w / 2, y - ui.size.h / 2);
  }, last!)).toBeLessThan(1);
  await page.locator('#seaMap [data-close]').click();
  await page.locator('#bSettings').click();
  await page.locator('#tgSeamark').click();
  await page.locator('#settings [data-close]').click();
  await expect(mini).toBeHidden();
  await page.locator('#bMap').click();
  await expect(begin).toBeHidden();
  await expect(page.locator('#mapHere')).toHaveAccessibleName('내 위치');
  await page.locator('#mapTabAll').click();
  await expect(page.locator('#incPlayer')).toBeVisible();
});

test('M02·M03·M08 · 배만 옮겨도 두 해도 그림은 같고 물높이를 바꾸면 바뀐다', async ({ page }) => {
  await start(page);
  await page.locator('#bMap').click();
  const compareFrames = (global: boolean) => page.evaluate(all => {
    const g = window.__iiv as unknown as Game;
    const canvas = document.getElementById(all ? 'incCv' : 'mapCv') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    // 캔버스를 여러 번 읽으면 Chromium이 합성 방식을 바꾼다. 비교 전에 같은 방식으로 고정한다.
    for (let i = 0; i < 4; i++) ctx.getImageData(0, 0, 1, 1);
    const sample = (x: number, lv: number) => {
      const now = { x, z: -x / 2, h: x, lv, walking: false,
        track: { segments: [[{ x: 0, z: 0 }, { x, z: 0 }]], tail: { x, z: 0 } } };
      if (all) {
        g.incheon.reopen();
        g.incheon.refresh({ ...now, hiddenPlayer: true });
      } else g.mapSheet.refresh(now, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const before = sample(12, -3);
    const same = (data: Uint8ClampedArray) => before.every((v, i) => v === data[i]);
    return [same(sample(600, -3)), same(sample(4000, -3)), same(sample(4000, 3))];
  }, global);
  expect(await compareFrames(false)).toEqual([true, true, false]);
  const ports = page.locator('#mapPorts button');
  expect(await ports.count()).toBeGreaterThan(0);
  for (const port of await ports.all()) {
    await page.locator('#mapListPanel summary').click();
    await port.click();
    await expect(page.locator('#mapPortDist')).toBeHidden();
    await expect(page.locator('#mapPortDist')).toHaveText('');
    await expect(page.locator('#mapPortNote')).not.toHaveText('');
  }
  await page.locator('#mapTabAll').click();
  await page.locator('#incHere').click();
  await expect(page.locator('#incPlayer')).toBeHidden();
  expect(await compareFrames(true)).toEqual([true, true, false]);
  await page.locator('#seaMap [data-close]').click();
  // 썰물 때 풀등 근처에서 실제 하선 판정을 통과하는 자리를 찾는다.
  const possible = await page.evaluate(() => {
    const g = window.__iiv as unknown as Game;
    const p = g.play;
    g.clock.t = g.nextExtreme(1.13, 'low');
    p.refresh();
    for (let r = 40; r <= 500; r += 2) for (let i = 0; i < 24; i++) {
      const x = g.bar.x + Math.cos(i * Math.PI / 12) * r;
      const z = g.bar.z + Math.sin(i * Math.PI / 12) * r;
      if (p.depthAt(x, z) < .8) continue;
      Object.assign(p.boat, { x, z, v: 0, push: null, h: Math.atan2(g.bar.x - x, g.bar.z - z) });
      if (p.evalAct() === 'land') { g.sync(); return true; }
    }
    return false;
  });
  expect(possible).toBe(true);
  await page.locator('#act').click();
  expect(await page.evaluate(() => (window.__iiv as unknown as Game).play.mode)).toBe('walk');
  await expect(page.locator('#miniMap')).toBeHidden();
  await page.locator('#bMap').click();
  await expect(page.locator('#incPlayer')).toBeVisible();
  await page.locator('#incLocal').click();
  await expect(page.locator('#mapHere')).toHaveAccessibleName('내 위치');
  await expect(page.locator('#mapGuessStart')).toBeHidden();
});
