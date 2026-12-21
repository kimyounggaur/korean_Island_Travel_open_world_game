import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { PerspectiveCamera } from 'three';
import type { IjakLayout } from '../../src/ijak/layout';
import { seatWalk, type LoopSpots } from '../../src/ijak/spots';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { PierSite, XZ } from '../../src/world/pier-plan';

interface Probe {
  play: PlaySession;
  clock: GameClock;
  sea: { camera: PerspectiveCamera };
  pierSites: PierSite[];
  ijak: { layout: IjakLayout; spots: LoopSpots; state(): { seat: string | null } };
  stamps: { has(id: string): boolean };
  settings: { set(s: {calm?:boolean; sound?:boolean; bigText?:boolean; camFollow?:boolean}): void };
  setT(t: number): void;
  sync(): void;
  pause(): void;
  renderNow(): void;
  stepSim(frames: number, dt: number): void;
}

/** Capture the same paused frame. Read WebGL immediately after rendering, before buffer discard. */
async function compareFov(page: Page, seat: 'plaza' | 'largeBeach') {
  const size = page.viewportSize()!;
  if (size.width <= size.height) return;
  const { initial, samples } = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const {camera} = q.sea;
    const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
    const initial = camera.fov;
    try {
      const samples = [55,40].map(fov => {
        camera.fov = fov;
        camera.updateProjectionMatrix();
        q.renderNow();
        return {fov, data:canvas.toDataURL('image/png').split(',')[1]};
      });
      return {initial,samples};
    } finally {
      camera.fov = initial;
      camera.updateProjectionMatrix();
    }
  });
  expect(initial).toBe(40);
  for (const {fov,data} of samples) {
    const name = seat + '-' + fov + '.png';
    const path = test.info().outputPath(name);
    await writeFile(path, Buffer.from(data,'base64'));
    await test.info().attach(name, {contentType:'image/png',path});
  }
}

const action = (page: Page, id: string) => page.locator('#ijak-context [data-action="' + id + '"]');
const choice = (page: Page, id: string) => page.locator('#rest-dialog [data-rest-kind="' + id + '"]');
async function step(page: Page, frames = 1) {
  return page.evaluate(n => {
    const q = window.__iiv as unknown as Probe;
    q.stepSim(n, .05);
    q.sync();
    const { camera } = q.sea;
    const dir = camera.getWorldDirection(camera.position.clone());
    return {
      seat:q.ijak.state().seat, mode:q.play.mode, side:q.play.mooring?.berth.side,
      x:q.play.pl.x, z:q.play.pl.z, t:q.clock.t, comp:q.clock.comp,
      yaw:(Math.atan2(dir.x, -dir.z)*180/Math.PI + 360)%360, fov:camera.fov,
      found:q.stamps.has('bar-found'), skip:q.clock.skipping,
    };
  }, frames);
}

async function forecast(page: Page, t: number, comp = 60) {
  await page.evaluate(({t,comp}) => {
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = comp;
    q.setT(t);
    q.play.refresh();
  }, {t,comp});
  await action(page,'rest').click();
  await expect(page.locator('#rest-dialog')).toBeVisible();
}

async function walk(page: Page, points: XZ[]) {
  await page.evaluate(points => {
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    for (const goal of points) {
      for (let i = 0; i < 1200; i++) {
        const dx = goal.x-p.pl.x, dz = goal.z-p.pl.z;
        const meters = Math.hypot(dx,dz);
        if (meters < .05) break;
        p.pl.yaw = Math.atan2(dx,dz);
        const dt = Math.min(.05, meters/2.8);
        q.clock.advance(dt);
        p.update(dt, {x:0,y:1}, 0);
      }
      if (p.missedOpen || Math.hypot(goal.x-p.pl.x, goal.z-p.pl.z) > .12) throw Error('route interrupted');
    }
    q.stepSim(2,.05);
    q.sync();
  },points);
}

test('R01–R10 · 두 좌석, 쉬는 동안 물때와 도장, 긴 승선 대기와 사다리 복귀', async ({page}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/?terrain=ijak&preview=rest');
  // Use stepSim as the sole simulation clock before the first input.
  await page.waitForFunction(() => {
    if (!window.__iiv?.ready) return false;
    (window.__iiv as unknown as Probe).pause();
    return true;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await expect(action(page,'rest')).toBeHidden();
  // Only stage the initial vessel. Landing and boarding must pass the real action and collision checks.
  const {site,layout} = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.settings.set({sound:false,bigText:true,calm:false,camFollow:false});
    q.clock.comp = 0;
    q.setT(1.13);
    const site = q.pierSites.find(s=>s.id==='ijak-pier')!;
    const berth = site.berths.find(b=>b.side===-1 && b.enabled)!;
    Object.assign(q.play.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
    q.play.refresh();
    q.sync();
    return {site,layout:q.ijak.layout};
  });
  const berth = site.berths.find(b=>b.side===-1)!;
  const plaza = seatWalk(layout,site,'plaza',berth)!;
  const beach = seatWalk(layout,site,'largeBeach',berth)!.slice(plaza.length-1);
  await page.locator('#act').click();
  expect((await step(page,8)).mode).toBe('walk');
  await expect(action(page,'sit')).toBeHidden();
  await walk(page,plaza);
  await action(page,'sit').click();
  const start = await step(page);
  expect(start.seat).toBe('plaza');
  await forecast(page,1.13);
  await expect(choice(page,'low')).toContainText('12:01');
  await expect(choice(page,'high')).toContainText('18:10');
  await expect(choice(page,'board')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#rest-dialog')).toBeHidden();
  await expect(action(page,'stand')).toBeVisible();

  // A submerged start and finish should not collect the exposed sandbar in between.
  await forecast(page,1.13);
  await choice(page,'high').click();
  await expect(page.locator('#rest-stop')).toBeVisible();
  await expect(page.locator('#skLow')).toBeHidden();
  await expect(page.locator('#miniMap')).toBeHidden();
  const middle = await step(page,140);
  expect(middle.yaw).toBeCloseTo(11, 3);
  expect(middle.found).toBe(false);
  await compareFov(page,'plaza');
  const end = await step(page,141);
  expect(end).toMatchObject({seat:'plaza',mode:'walk',side:-1,found:false,fov:start.fov,x:start.x,z:start.z});
  await expect(page.locator('#rest-strip')).toBeHidden();

  // Short and long windows are the same forecast evaluated at different compression settings.
  await forecast(page,152);
  await expect(choice(page,'board')).toHaveCount(0);
  await expect(page.locator('#rest-short')).toContainText('44분');
  await expect(choice(page,'low')).toContainText('조금 무렵');
  await page.locator('#rest-close').click();
  await forecast(page,152,30);
  await choice(page,'board').click();
  const black = await step(page,100);
  expect(black.t).toBeCloseTo(221.95,6);
  expect(black.skip).toBe(false);
  await expect(page.locator('#rest-fade')).toContainText('5번');
  await page.locator('#rest-stop').click();
  await expect(page.locator('#rest-fade')).toBeHidden();
  const interrupted = await step(page);
  expect(interrupted.t).toBeCloseTo(221.95 + .05*30/3600, 7);
  expect(interrupted.seat).toBe('plaza');
  expect(interrupted.fov).toBe(start.fov);

  await forecast(page,1.13);
  await choice(page,'low').click();
  const low = await step(page,225);
  expect(low).toMatchObject({found:true,seat:'plaza',mode:'walk',side:-1});
  // Revalidate a forecast across the 30-minute cutoff with the chooser still open.
  await forecast(page,5.64);
  await expect(choice(page,'low')).toBeEnabled();
  await step(page,30);
  await choice(page,'low').click();
  await expect(choice(page,'low')).toBeDisabled();
  await expect(page.locator('#rest-notice')).toBeVisible();
  await page.locator('#rest-close').click();
  await action(page,'stand').click();
  await step(page);
  await walk(page,beach);
  await action(page,'sit').click();
  expect((await step(page)).seat).toBe('largeBeach');
  await forecast(page,6,120);
  await expect(choice(page,'board')).toHaveCount(0);
  await page.locator('#rest-close').click();
  await forecast(page,6);
  await expect(choice(page,'board')).toContainText('16:17');
  await choice(page,'board').click();
  const a = await step(page,5), b = await step(page,90);
  await compareFov(page,'largeBeach');
  if (page.viewportSize()!.width > page.viewportSize()!.height) {
    expect(a.yaw).toBeCloseTo(196,3);
    expect(b.yaw).toBeCloseTo(196,3);
  } else {
    expect(a.yaw).toBeCloseTo(184 + 22 * .25 / 10.3, 3);
    expect(b.yaw).toBeGreaterThan(a.yaw);
  }
  await page.keyboard.press('Escape');
  expect((await step(page)).seat).toBe('largeBeach');
  await page.evaluate(() => (window.__iiv as unknown as Probe).settings.set({calm:true}));
  await forecast(page,6);
  await choice(page,'board').click();
  const calm = await step(page,10);
  expect(calm.yaw).toBeCloseTo(page.viewportSize()!.width > page.viewportSize()!.height ? 196 : 200,3);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#rest-strip')).toBeHidden();
  expect(await step(page)).toMatchObject({seat:'largeBeach', x:calm.x,z:calm.z});
  await action(page,'stand').click();
  await step(page);
  await walk(page,[...beach].reverse());
  await action(page,'sit').click();
  await step(page);
  await forecast(page,152,30);
  await choice(page,'board').click();
  const arrived = await step(page,208);
  expect(arrived.t).toBeCloseTo(223.95,6);
  expect(arrived).toMatchObject({side:-1,seat:'plaza',comp:30,mode:'walk',skip:false});
  expect(Math.hypot(arrived.x-start.x,arrived.z-start.z)).toBeLessThan(.15);
  await action(page,'stand').click();
  await step(page);
  await walk(page,[...plaza].reverse());
  await page.locator('#act').click();
  expect((await step(page,8)).mode).toBe('boat');
  await expect(action(page,'rest')).toBeHidden();
  expect(errors).toEqual([]);
});
