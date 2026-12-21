import { expect, test, type Page } from '@playwright/test';
import type { GameClock } from '../../src/play/clock';
import type { PlaySession } from '../../src/play/session';
import type { TideVillage } from '../../src/ijak/tide-village';
import type { VillageMemory } from '../../src/journal/record-box';

interface Probe {
  clock: GameClock;
  input: { camYaw: number };
  settings: { set(s: { sound: boolean; camFollow: boolean; calm: boolean; bigText: boolean }): void };
  play: PlaySession;
  tideVillage: Pick<TideVillage, 'state'>;
  journal: { villageMemory: VillageMemory };
  level(t: number): number;
  nextExtreme(t: number, kind: 'low'): number;
  pause(): void;
  setT(t: number): void;
  sync(): void;
  stepSim(n: number, dt: number, keys?: string[]): void;
}

/** Set up a dry walking start just outside speech range, then use ordinary simulation steps and controls. */
async function start(page: Page, time: number, speaker?: 'haneul' | 'yeonok') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  await page.goto('/?preview=tides');
  // Use stepSim as the sole simulation clock before the first input.
  await page.waitForFunction(() => {
    if (!window.__iiv?.ready) return false;
    (window.__iiv as unknown as Probe).pause();
    return true;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(({ time, speaker }) => {
    const q = window.__iiv as unknown as Probe;
    q.settings.set({ sound: false, camFollow: false, calm: true, bigText: true });
    q.clock.comp = 0;
    q.setT(time);
    q.stepSim(2, .05);
    const pose = speaker ? q.tideVillage.state().placed[speaker]! : { x: -260, z: -122 };
    q.play.mode = 'walk';
    Object.assign(q.play.pl, { x: pose.x, z: pose.z - (speaker ? 7 : 0), yaw: 0 });
    q.input.camYaw = 0;
    q.play.refresh();
    q.stepSim(2, .05);
    q.sync();
  }, { time, speaker });
}

async function step(page: Page, n: number, keys: string[] = [], comp = 0) {
  return page.evaluate(({ n, keys, comp }) => {
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = comp;
    q.stepSim(n, .05, keys);
    q.clock.comp = 0;
    q.sync();
    return q.tideVillage.state();
  }, { n, keys, comp });
}

const memory = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Probe).journal.villageMemory);

test('V01–04 · 썰물의 큰풀안, 말풍선 진입·종료와 실제 시간 건너뛰기', async ({ page }) => {
  await start(page, 5.7, 'haneul');
  const line = page.locator('#ijak-tide-line');
  await expect(line).toBeHidden();
  const near = await step(page, 12, ['KeyW']);
  expect(near.placed.haneul).toMatchObject({ visible: true, station: 'haneul', activity: 'binoculars' });
  await expect(line).toBeVisible();
  await expect(line).toContainText('쌍안경으로 보면');
  await expect(page.locator('#ijak-reply')).toBeHidden();
  await expect.poll(async () => (await memory(page)).heard).toContain('haneul-low');
  for (const [width, height] of [[320, 640], [412, 915], [915, 412], [863, 360]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => line.evaluate(el => {
      const a = el.getBoundingClientRect();
      if (a.top < 0 || a.left < 0 || a.right > innerWidth || a.bottom > innerHeight || el.scrollWidth > el.clientWidth) return false;
      return ['stick', 'ijak-context', 'acts'].every(id => {
        const b = document.getElementById(id)?.getBoundingClientRect();
        return !b?.height || b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top;
      });
    })).toBe(true);
  }
  await step(page, 81);
  await expect(line).toBeHidden();
  await step(page, 16, ['KeyS']);
  await step(page, 16, ['KeyW']);
  await expect(line).toBeHidden();
  const held = await step(page, 60, [], 3600);
  expect(held.placed.haneul).toMatchObject({ station: 'haneul', activity: 'binoculars' });
  expect(held.pending.haneul).toBeDefined();
  await page.locator('#skHigh').click();
  expect((await step(page, 10)).placed.haneul?.station).toBe('haneul');
  const returned = await step(page, 101);
  expect(returned.placed.haneul?.station).not.toBe('haneul');
  expect(returned.placed.sol?.activity).toBe('crouch');
  expect(returned.pending.haneul).toBeUndefined();
  await page.locator('#skLow').click();
  const night = await step(page, 110);
  expect(night.placed.haneul).toMatchObject({ station: 'haneul', visible: false });
  await expect(line).toBeHidden();
});

test('V01·03 · 밤에는 하늘을 언급하지 않고 짧게 들은 줄은 기록하지 않는다', async ({ page }) => {
  await start(page, 18.45, 'yeonok');
  const night = await step(page, 12, ['KeyW']);
  expect(night.placed.haneul?.visible).toBe(false);
  await expect(page.locator('#ijak-tide-line p')).toHaveText('지금이 썰물 무렵이에요.');
  expect((await memory(page)).heard).not.toContain('yeonok-low');
  await page.locator('#bSettings').click();
  await step(page, 1);
  await expect(page.locator('#ijak-tide-line')).toBeHidden();
  await page.keyboard.press('Escape');
  expect((await step(page, 80, [], 3600)).dawn).toBe(true);
  expect((await step(page, 60, [], 3600)).dawn).toBe(false);
});

test('T04 · 연속 두 저조가 높은 날에 걸어서 저조를 지나면 하루 한 번만 기록한다', async ({ page }) => {
  await start(page, 141.9);
  const lows = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    let t = q.clock.t;
    return Array.from({ length: 4 }, () => {
      t = q.nextExtreme(t + 1e-5, 'low');
      return { t, water: q.level(t), day: Math.floor((t + q.clock.clockOffset) / 24) };
    });
  });
  expect(lows.every(v => v.water > -2.4)).toBe(true);
  expect(lows.map(v => v.day)).toEqual([6, 6, 7, 7]);
  await step(page, 9, [], 3600);
  await expect.poll(async () => (await memory(page)).lastNeapDay).toBe(6);
  const first = await memory(page);
  await step(page, 253, [], 3600);
  expect((await memory(page)).version).toBe(first.version);
  await step(page, 254, [], 3600);
  await expect.poll(async () => (await memory(page)).lastNeapDay).toBe(7);
  await page.locator('#skLow').click();
  await step(page, 110);
  expect((await memory(page)).lastNeapDay).toBe(7);
});
