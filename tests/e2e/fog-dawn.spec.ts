import { expect, test, type Page } from '@playwright/test';
import type { SeaFogSample } from '../../src/fog/weather';
import type { FogRouteReading } from '../../src/fog/route';
import type { GameClock } from '../../src/play/clock';
import type { PlaySession } from '../../src/play/session';
import type { SeaScene } from '../../src/render/sea-scene';
import type { IjakLayout } from '../../src/ijak/layout';
import { seatWalk } from '../../src/ijak/spots';
import type { PierSite } from '../../src/world/pier-plan';

interface Probe {
  ready: boolean;
  clock: GameClock;
  sea: SeaScene;
  play: PlaySession;
  loop: { rest: boolean };
  fog: { enabled(): boolean; sample(): SeaFogSample; reading(): FogRouteReading; refresh(): void };
  settings: { set(s: { fogEnabled?: boolean; sound?: boolean; calm?: boolean; camFollow?: boolean }): void };
  ijak: { layout: IjakLayout; state(): { seat: string | null } };
  pierSites: PierSite[];
  setT(t: number): void;
  pause(): void;
  sync(): void;
  stepSim(frames: number, dt: number): void;
}

async function open(page: Page) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/?terrain=ijak&preview=fog');
  await page.waitForFunction(() => !!(window.__iiv as unknown as Probe)?.ready);
  await page.evaluate(() => {const q = window.__iiv as unknown as Probe; q.pause(); q.fog.refresh();});
}

async function setHour(page: Page, hour: number) {
  await page.evaluate(hour => {
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = 0;
    q.clock.clockOffset = 0;
    q.setT(hour);
    q.play.refresh();
    q.sync();
    q.fog.refresh();
  }, hour);
}

async function reading(page: Page) {
  return page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const sample = q.fog.sample();
    return {
      active: sample.active, phase: sample.phase, strength: sample.strength,
      visibility: sample.active ? sample.visibility : null,
      range: q.sea.fogRange(), size: q.sea.size,
      sky: q.sea.U.uFogSky.value, horizon: q.sea.U.uFogHorizon.value,
      route: q.fog.reading().visibility,
      labels: Array.from(document.querySelectorAll<HTMLElement>('#labels .islandLabel')).map(e => ({
        name: e.textContent, opacity: Number(e.style.opacity || 0),
      })),
      lv: q.play.lv, mode: q.play.mode, warning: q.play.warnOn, missed: q.play.missedOpen,
      mini: (document.querySelector('#miniMap') as HTMLElement).getBoundingClientRect().width > 0,
      skipDisabled: (document.querySelector('#skLow') as HTMLButtonElement).disabled,
    };
  });
}

async function toggleFog(page: Page, on: boolean) {
  await page.locator('#bSettings').click();
  const toggle = page.locator('#tgFog');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', String(on));
  await page.locator('#settings [data-close]').click();
  await page.evaluate(() => (window.__iiv as unknown as Probe).fog.refresh());
}

test('DA-2/3 · 새벽 바다 안개, 먼 이름표와 하늘, 걷힘, 스위치 복원과 항해 기능 유지', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await open(page);
  // DA-3: the game's first screen begins with half of the day's dawn fog.
  await expect.poll(async () => (await reading(page)).phase).toBe('dawn');
  const opening = await reading(page);
  expect(opening.strength).toBeCloseTo(0.5, 2);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.settings.set({ sound: false, calm: true, camFollow: false });
    q.clock.comp = 0;
  });
  await setHour(page, 5);
  await expect.poll(async () => (await reading(page)).strength).toBe(1);
  const dawn = await reading(page);
  expect(dawn.visibility!).toBeGreaterThanOrEqual(450);
  expect(dawn.visibility!).toBeLessThanOrEqual(800);
  expect(dawn.range.far).toBeCloseTo(dawn.visibility!, 4);
  expect(dawn.range.near).toBeCloseTo(dawn.visibility! * 0.06, 4);
  expect(dawn.horizon).toBe(0);
  expect(dawn.sky).toBeGreaterThan(0);
  expect(dawn.route).toBeNull();
  expect(dawn.mode).toBe('boat');
  await expect(page.locator('#fogHudStatus')).toContainText('실제 날씨가 아니에요');
  await expect(page.locator('#bMap')).toBeVisible();
  // The existing compact landscape layout hides the ordinary mini-map by CSS.
  // Fog must not change that baseline; the full-map button is always available.
  const miniExpected = page.viewportSize()!.height > 480;
  if (miniExpected) await expect(page.locator('#miniMap')).toBeVisible();
  else await expect(page.locator('#miniMap')).toBeHidden();
  expect(dawn.mini).toBe(miniExpected);

  // Same game time and same world: switch off via the actual settings UI.
  await toggleFog(page, false);
  await expect.poll(async () => (await reading(page)).active).toBe(false);
  const clear = await reading(page);
  expect(clear.range.far).toBeCloseTo(clear.size * 0.56, 5);
  expect(clear.range.near).toBeCloseTo(clear.size * 0.15, 5);
  expect(clear.horizon).toBe(1);
  expect(clear.sky).toBe(0);
  expect(clear.lv).toBeCloseTo(dawn.lv, 6);
  expect(clear.mode).toBe(dawn.mode);
  expect(clear.warning).toBe(dawn.warning);
  expect(clear.missed).toBe(dawn.missed);
  expect(clear.skipDisabled).toBe(dawn.skipDisabled);
  expect(clear.mini).toBe(dawn.mini);
  await expect(page.locator('#fogHud')).toBeHidden();
  expect(clear.labels.length).toBe(dawn.labels.length);
  expect(clear.labels.some(l => l.opacity > 0.05)).toBe(true);
  expect(clear.labels.some((v, i) => v.opacity > dawn.labels[i].opacity + 0.05)).toBe(true);

  // Restore even when sound is off. At 07:00 the opacity and range have begun clearing.
  await toggleFog(page, true);
  await expect.poll(async () => (await reading(page)).strength).toBe(1);
  expect((await reading(page)).range.far).toBeCloseTo(dawn.range.far, 4);
  await setHour(page, 7);
  await expect.poll(async () => (await reading(page)).strength).toBeCloseTo(0.5, 3);
  const clearing = await reading(page);
  expect(clearing.range.far).toBeGreaterThan(dawn.range.far);
  expect(clearing.range.far).toBeLessThan(clear.range.far);
  await setHour(page, 7.5);
  await expect.poll(async () => (await reading(page)).phase).toBe('clear');
  expect((await reading(page)).range).toEqual(clear.range);
  await expect(page.locator('#fogHud')).toBeHidden();
  if (miniExpected) await expect(page.locator('#miniMap')).toBeVisible();
  else await expect(page.locator('#miniMap')).toBeHidden();
  await expect(page.locator('#bMap')).toBeVisible();
  await setHour(page, 29);
  await expect.poll(async () => (await reading(page)).phase).toBe('dawn');
  expect((await reading(page)).visibility).not.toBe(dawn.visibility);
  expect(errors).toEqual([]);
});

test('DA-2/6 · 안전 좌석의 안개가 걷힐 때까지 메뉴와 시간 이동', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '좌석과 쉬어 가기 시간 이동은 기기 크기와 무관하며 기존 R01–R10은 3화면에서 시험한다');
  await open(page);
  const available = await page.evaluate(() => (window.__iiv as unknown as Probe).loop.rest);
  // The dedicated fog preview must enable its required safe-seat rest mode.
  expect(available).toBe(true);
  await page.evaluate(() => (window.__iiv as unknown as Probe).pause());
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  const route = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.settings.set({ sound:false, calm:true, camFollow:false, fogEnabled:true });
    q.clock.comp = 0;
    q.setT(1.13);
    const site = q.pierSites.find(p => p.id === 'ijak-pier')!;
    const berth = site.berths.find(b => b.enabled && b.side === -1)!;
    Object.assign(q.play.boat, berth.boat, { v:0, grounded:false, anchored:false, push:null });
    q.play.refresh();
    q.sync();
    return { site, layout:q.ijak.layout, berth };
  });
  await page.locator('#act').click();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.stepSim(8, .05);
    q.sync();
  });
  const points = seatWalk(route.layout, route.site, 'plaza', route.berth)!;
  await page.evaluate(points => {
    const q = window.__iiv as unknown as Probe, p = q.play;
    for (const goal of points) {
      for (let i = 0; i < 1200; i++) {
        const dx = goal.x - p.pl.x, dz = goal.z - p.pl.z;
        const meters = Math.hypot(dx, dz);
        if (meters < .05) break;
        p.pl.yaw = Math.atan2(dx, dz);
        p.update(Math.min(.05, meters / 2.8), {x:0,y:1}, 0);
      }
      if (p.missedOpen || Math.hypot(goal.x - p.pl.x, goal.z - p.pl.z) > .12)
        throw Error('seat route interrupted');
    }
    q.stepSim(2,.05);
    q.sync();
  }, points);
  const action = (id: string) => page.locator(`#ijak-context [data-action="${id}"]`);
  await action('sit').click();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.stepSim(1,.05);
    q.clock.clockOffset = 0;
    q.clock.comp = 60;
    q.setT(5);
    q.play.refresh();
    q.sync();
  });
  await action('rest').click();
  const fog = page.locator('#rest-dialog [data-rest-kind="fog"]');
  await expect(fog).toBeVisible();
  await expect(fog).toContainText('07:30쯤');
  await expect(fog).toContainText('물때는 그대로 흘러요');
  await fog.click();
  await expect(page.locator('#rest-stop')).toBeVisible();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.stepSim(280,.05);
    q.sync();
  });
  await expect(page.locator('#rest-strip')).toBeHidden();
  const result = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    return { t:q.clock.t, mode:q.play.mode, seat:q.ijak.state().seat, skipping:q.clock.skipping };
  });
  // End remains on the safe seat. A few natural frames may follow completion.
  expect(result.t).toBeGreaterThanOrEqual(7.5);
  expect(result.t).toBeLessThan(7.7);
  expect(result).toMatchObject({ mode:'walk', seat:'plaza', skipping:false });
  await action('rest').click();
  await expect(fog).toHaveCount(0);
});
