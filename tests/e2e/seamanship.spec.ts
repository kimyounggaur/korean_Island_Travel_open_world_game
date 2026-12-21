import { expect, test } from '@playwright/test';
import type { RouteHints } from '../../src/ijak/route-hints';
import type { Journal } from '../../src/journal/journal';
import type { GameClock } from '../../src/play/clock';
import type { SailingFeatures } from '../../src/play/sailing-features';
import type { PlaySession } from '../../src/play/session';
import type { Voyage } from '../../src/play/voyage';
import type { SettingsStore } from '../../src/settings/settings';
import type { PierSite } from '../../src/world/pier-plan';

interface Probe {
  pause(): void;
  stepSim(n: number, dt: number): void;
  sync(): void;
  setT(t: number): void;
  sailing: SailingFeatures;
  voyage: Voyage;
  routeHints?: RouteHints;
  settings: SettingsStore;
  clock: GameClock;
  play: PlaySession;
  journal: Journal;
  pierSites: PierSite[];
  input: {stick: {x: number; y: number}};
}

test('K-4/5 대이작 실제 접안, 삭제 취소 복원, 소이작 직접 항해와 기기 기록', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/?preview=craft', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__iiv?.ready === true);
  const features = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.pause();
    q.settings.set({sound:false, camFollow:false, calm:true, lever:false, comp:30,
      seamarkEnabled:q.sailing.seamarkAvailable, mooringEnabled:false});
    return q.sailing;
  });
  expect(features.craftAvailable).toBe(true);
  await page.locator('#go').click();

  // Initial test placement only. All transfers and all further movement use game input.
  const docking = await page.evaluate(async () => {
    const q = window.__iiv as unknown as Probe;
    const start = q.pierSites.find(s => s.id === 'ijak-pier')!.berths[0];
    q.setT(17.5 - q.clock.clockOffset);
    q.clock.comp = 30;
    Object.assign(q.play.boat, start.boat, {v:0, grounded:false, anchored:false, push:null});
    q.play.refresh();
    q.sync();
    document.querySelector<HTMLButtonElement>('#act')!.click();
    q.stepSim(8,.05);
    q.sync();
    await q.journal.flushForTravel();
    return {pier:q.play.mooring?.berth.pierId, support:q.play.walkSupport.kind,
      memory:q.journal.seamanship, temporary:q.journal.seamanshipTemporary};
  });
  expect(docking.pier).toBe('ijak-pier');
  expect(docking.support).toBe('deck');
  expect(docking.temporary).toBe(false);
  expect(docking.memory.facts.landed).toEqual(['ijak-pier']);
  expect(docking.memory.deeds).toContain('dock.first');
  expect(docking.memory.deeds).not.toContain('dock.clear');
  expect(docking.memory.facts.linked).toEqual([]);

  // Interrupt the real transaction after clearing the first two stores. The following
  // crossing must still use the restored deletion generation, not the provisional one.
  const rollback = await page.evaluate(async () => {
    const q = window.__iiv as unknown as Probe;
    const original = IDBObjectStore.prototype.clear;
    IDBObjectStore.prototype.clear = function() {
      if (this.name === 'meta') throw new DOMException('Test interruption', 'AbortError');
      return original.call(this);
    };
    try {
      const ok = await q.journal.clearAll();
      return {ok, memory:q.journal.seamanship, pier:q.play.mooring?.berth.pierId};
    } finally { IDBObjectStore.prototype.clear = original; }
  });
  expect(rollback).toEqual({ok:false, memory:docking.memory, pier:'ijak-pier'});

  const depart = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    if (q.sailing.seamarkAvailable) q.routeHints!.read('soijak-pier', 'guide');
    q.sync();
    document.querySelector<HTMLButtonElement>('#act')!.click();
    q.stepSim(8,.05);
    q.sync();
    return {mode:q.play.mode, voyage:q.voyage.voyageId};
  });
  expect(depart.mode).toBe('boat');
  if (features.seamarkAvailable) {
    await page.locator('#bMap').click();
    await page.locator('#mapReveal').click();
    await page.locator('#seaMap [data-close]').first().click();
  }

  // The same test pilot as §12.2. No further writes to the boat, pose, tide or journal.
  const arrival = await page.evaluate(async () => {
    const q = window.__iiv as unknown as Probe;
    const a = q.pierSites.find(s => s.id === 'ijak-pier')!.berths[0];
    const b = q.pierSites.find(s => s.id === 'soijak-pier')!.berths[1];
    const route = [a.exit.at(-1)!, {x:-388.5,z:-346}, {x:-594,z:-346}, b.exit.at(-1)!, b.boat];
    const boat = q.play.boat;
    const clip = (n:number) => Math.max(-1,Math.min(1,n));
    const wrap = (r:number) => Math.atan2(Math.sin(r),Math.cos(r));
    let collisions = 0, distance = 0;
    function steer(heading:number, speed:number) {
      const force = (speed - boat.v) * 3 + boat.v * .55;
      q.input.stick = {
        x:clip(-7 * wrap(heading - boat.h)) * (boat.v < -.2 ? -1 : 1),
        y:clip(force / (force > 0 ? 4.6 : 3.4)),
      };
      const x = boat.x, z = boat.z;
      q.stepSim(1,.05);
      distance += Math.hypot(boat.x - x, boat.z - z);
      if (q.play.lastApproachSpeed !== null) collisions++;
    }
    try {
      for (const [index, point] of route.entries()) {
        const last = index === route.length - 1;
        let step = 0;
        for (; step < 1100; step++) {
          const dx = point.x - boat.x, dz = point.z - boat.z, d = Math.hypot(dx,dz);
          if (last && Math.abs(boat.v) < .44 && d < .3) {
            for (let n=0;n<22;n++) steer(b.boat.h,0);
            break;
          }
          if (!last && d < (index === route.length-2 ? .12 : 1.7)) break;
          const bearing = Math.atan2(dx,dz);
          const heading = last ? (d > 5.5 ? bearing + Math.PI : b.boat.h) : bearing;
          const target = Math.min(last ? 1.35 : 8.1, d*1.4, Math.sqrt(d*4.6)) * (last ? -1 : 1);
          steer(heading, target * Math.max(0, 1 - Math.abs(wrap(heading - boat.h)) * .98));
        }
        if (step === 1100) throw Error(JSON.stringify({index, distance, collisions, boat}));
      }
    } finally { q.input.stick = {x:0,y:0}; }
    q.sync();
    document.querySelector<HTMLButtonElement>('#act')!.click();
    q.stepSim(8,.05);
    q.sync();
    await q.journal.flushForTravel();
    return {distance, collisions, pier:q.play.mooring?.berth.pierId, voyage:q.voyage.voyageId,
      memory:q.journal.seamanship, question:q.voyage.soijakArrival};
  });
  expect(arrival.distance).toBeGreaterThan(300);
  expect(arrival.collisions).toBe(0);
  expect(arrival.pier).toBe('soijak-pier');
  expect(arrival.voyage).toBeGreaterThan(depart.voyage);
  expect(arrival.memory.generation).toBe(docking.memory.generation);
  expect(arrival.memory.facts.landed).toEqual(['ijak-pier','soijak-pier']);
  expect(arrival.memory.deeds).toContain('dock.clear');
  expect(arrival.memory.facts.tied).toEqual([]);
  expect(arrival.question).toBe(features.seamarkAvailable);
  if (features.seamarkAvailable) {
    expect(arrival.memory.facts.linked).toEqual(['ijak-pier','soijak-pier']);
    expect(arrival.memory.notes.guidePosition).toEqual({target:'soijak-pier'});
    expect(arrival.memory.notes.solo).toBeUndefined();
    expect(arrival.memory.deeds.filter(id=>id.startsWith('nav.'))).toEqual(['nav.cross']);
  } else {
    expect(arrival.memory.deeds.some(id=>id.startsWith('nav.'))).toBe(false);
    expect(arrival.memory.facts.linked).toEqual([]);
  }

  await page.locator('#bJournal').click();
  await page.locator('#jBoatJump, #j-tab-boat').click();
  await expect(page.locator('#jBoat')).toContainText('뱃사람 수첩');
  await expect(page.locator('#j-skill-dock')).toBeVisible();
  await expect(page.locator('#j-skill-nav')).toHaveCount(features.seamarkAvailable ? 1 : 0);
  await expect(page.locator('#j-skill-rope')).toHaveCount(0);
  await page.locator('#jClear').click();
  await expect(page.locator('#jClear')).toContainText('익힌 솜씨');
  await page.locator('#jClear').click();
  await page.waitForFunction((generation) => {
    const q = window.__iiv as unknown as Probe;
    return !q.journal.isClearing && q.journal.seamanshipGeneration > generation;
  }, docking.memory.generation);
  const cleared = await page.evaluate(async generation => {
    const q = window.__iiv as unknown as Probe;
    const late = await q.journal.updateSeamanship({generation, deeds:['dock.first']});
    await q.journal.refreshIjak();
    return {accepted:late.ok, memory:q.journal.seamanship, pier:q.play.mooring?.berth.pierId};
  }, docking.memory.generation);
  expect(cleared).toMatchObject({accepted:false, memory:{deeds:[], facts:{landed:[],linked:[],tied:[]},
    notes:{},best:{},delivered:[]}, pier:'soijak-pier'});
  expect(errors).toEqual([]);
});
