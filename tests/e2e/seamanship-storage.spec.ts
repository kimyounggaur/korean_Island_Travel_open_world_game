import { expect, test, type Page } from '@playwright/test';
import type { Journal } from '../../src/journal/journal';
import type { SeamanshipDelta } from '../../src/journal/seamanship';

type Probe = { pause(): void; journal: Journal };

async function preview(page: Page) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  await page.goto('/?preview=craft', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => {
    if (!window.__iiv?.ready) return false;
    (window.__iiv as unknown as Probe).pause();
    return true;
  });
  expect(await page.evaluate(() => {
    const { journal } = window.__iiv as unknown as Probe;
    return [journal.storageKind, journal.seamanshipActive, journal.seamanshipWritable, journal.seamanshipTemporary];
  })).toEqual(['idb', true, true, false]);
}

const snapshot = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Probe).journal.seamanship);
const update = (page: Page, delta: SeamanshipDelta) =>
  page.evaluate(d => (window.__iiv as unknown as Probe).journal.updateSeamanship(d), delta);

test('S02 S04–S06 · two craft previews share one durable diary and reject stale generation writes', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'Storage semantics do not depend on viewport size.');
  // Seed the previous release on the same origin without starting the game first.
  await page.route('**/craft-history', route => route.fulfill({
    contentType: 'text/html', body: '<!DOCTYPE html><title>Previous journal</title>',
  }));
  await page.goto('/craft-history');
  await page.evaluate(async () => {
    const path = '/src/journal/store.ts';
    const { openJournalStore } = await import(path) as typeof import('../../src/journal/store');
    const store = await openJournalStore();
    for (const id of ['road-found', 'bar-found', 'bar-top']) {
      await store.putStamp({ id, title: id, level: 1, clock: '08:00' });
    }
    for (const slot of ['low', 'high'] as const) {
      await store.putPhoto({ vp: 'soijak-lookout', id: slot, seq: slot === 'low' ? 1 : 2, slot,
        t: 4, clock: '04:00', level: 2, blob: new Blob(['photo'], { type: 'image/jpeg' }) });
    }
  });
  await preview(page);
  const initial = await snapshot(page);
  expect(initial).toMatchObject({reconciled:true, version:1, deeds:['tide.pair','tide.road'], best:{tide:'learning'}});
  const { generation } = initial;
  const second = await context.newPage();
  await preview(second);
  expect(await snapshot(second)).toEqual(initial);

  const writes = await Promise.all([
    update(page, {generation, deeds:['dock.clear'], facts:{landed:['ijak-pier'], cycles:['spring']}}),
    update(second, {generation, deeds:['dock.ladder'], facts:{landed:['soijak-pier'], cycles:['neap']}}),
  ]);
  expect(writes.every(r => r.ok && r.changed && !r.temporary)).toBe(true);
  expect(writes.flatMap(r => r.added).filter(id => id === 'tide.cycle')).toHaveLength(1);
  const last = {generation, facts:{landed:['seungbong-pier']}};
  const same = await Promise.all([update(page,last), update(second,last)]);
  expect(same.filter(r => r.changed)).toHaveLength(1);
  expect(same.flatMap(r => r.added)).toEqual(['dock.all']);
  const committed = same[0].memory;
  expect(committed).toMatchObject({version:4, best:{dock:'familiar', tide:'familiar'},
    facts:{landed:['ijak-pier','seungbong-pier','soijak-pier'],cycles:['neap','spring']}});
  await expect.poll(() => snapshot(page)).toEqual(committed);
  await expect.poll(() => snapshot(second)).toEqual(committed);

  // This time the other tab does not write. It must receive the meta-only update.
  const oneSide = await update(page,{generation, deeds:['dock.night']});
  expect(oneSide.promoted).toEqual(['dock']);
  await expect.poll(() => snapshot(second)).toEqual(oneSide.memory);

  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).journal.clearAll())).toBe(true);
  // No explicit refresh here. BroadcastChannel must invalidate the second tab.
  await expect.poll(() => snapshot(second)).toMatchObject({generation:generation+1, version:0, reconciled:true,
    deeds:[], facts:{landed:[], tied:[], linked:[], cycles:[]}, delivered:[]});
  expect((await update(second, {generation, deeds:['dock.night']})).ok).toBe(false);
  // Independently exercise the transaction's own generation guard and read back
  // the actual records, without relying on either tab's in-process snapshot.
  const persisted = await second.evaluate(async old => {
    const path = '/src/journal/store.ts';
    const { openJournalStore } = await import(path) as typeof import('../../src/journal/store');
    const store = await openJournalStore();
    const { journal } = window.__iiv as unknown as Probe;
    const stale = await store.saveSeamanship({generation:old, deeds:['tide.bar']}, journal.seamanshipOptions);
    const saved = await store.load();
    return {ok:stale.ok, memory:saved.seamanship, ijak:saved.ijak, photos:saved.photos.length, stamps:saved.stamps.length};
  }, generation);
  expect(persisted).toEqual({ok:false, memory:{key:'seamanship:memory:v1', ...await snapshot(page)},
    ijak:expect.objectContaining({generation:generation + 1}), photos:0, stamps:0});
  await second.close();
});
