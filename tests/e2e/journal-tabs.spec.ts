import { expect, test, type Page } from '@playwright/test';
import type { Journal } from '../../src/journal/journal';
import type { JournalStore } from '../../src/journal/store';
import type { VillageMemory } from '../../src/journal/record-box';

type Probe = { journal: Journal; store: JournalStore; before: VillageMemory };
type ProbeWindow = Window & { villageProbe: Probe };
async function openProbe(page: Page) {
  await page.route('**/journal-tab-probe', route => route.fulfill({
    contentType: 'text/html', body: '<!DOCTYPE html><title>Village journal</title>',
  }));
  await page.goto('/journal-tab-probe');
  return page.evaluate(async () => {
    const s = '/src/journal/store.ts', j = '/src/journal/journal.ts', b = '/src/journal/stamps.ts';
    const { openJournalStore } = await import(s) as typeof import('../../src/journal/store');
    const { Journal } = await import(j) as typeof import('../../src/journal/journal');
    const { StampBook } = await import(b) as typeof import('../../src/journal/stamps');
    const store = await openJournalStore();
    const journal = new Journal(store, new StampBook(), () => {});
    await journal.init();
    (window as unknown as ProbeWindow).villageProbe = { store, journal, before: journal.villageMemory };
    return store.kind;
  });
}

test('two tabs converge on one stamp and reject writes from a deleted generation', async ({ page, context }) => {
  const second = await context.newPage();
  expect(await openProbe(page)).toBe('idb');
  await page.evaluate(async () => {
    const { journal } = (window as unknown as ProbeWindow).villageProbe;
    await journal.addPhoto({ slot: 'free', vp: '', blob: new Blob(['image']), level: 2, clock: '13:00', t: 13 });
    await journal.updateIjak({ greeting: { revision: 1, phase: 'away', keys: [1], gapsMs: [0] } });
    journal.markSeen();
  });
  expect(await openProbe(second)).toBe('idb');
  const read = (tab: Page, id: 1 | 6) => tab.evaluate(async id => {
    const { journal, before } = (window as unknown as ProbeWindow).villageProbe;
    return (await journal.updateVillage({ type: 'readNote', id }, before)).persisted;
  }, id);
  expect(await Promise.all([read(page, 1), read(second, 6)])).toEqual([true, true]);
  const visit = (tab: Page) => tab.evaluate(async () => {
    const { journal } = (window as unknown as ProbeWindow).villageProbe;
    const result = await journal.updateVillage({
      type: 'visitHint', id: 'soijak-lookout', stamp: { title: 'Lookout', clock: '17:00', level: 1 },
    });
    return { changed: result.changed, unseen: journal.unseen, read: result.memory.read };
  });
  const visits = await Promise.all([visit(page), visit(second)]);
  expect(visits.filter(v => v.changed)).toHaveLength(1);
  expect(visits[0].unseen + visits[1].unseen).toBe(1);
  expect(visits.map(v => v.read)).toEqual([[1, 6], [1, 6]]);
  const persisted = await second.evaluate(async () => {
    const { store } = (window as unknown as ProbeWindow).villageProbe;
    const saved = await store.load();
    return { stamps: saved.stamps.length, photos: saved.photos.length, ijak: saved.ijak, village: saved.village };
  });
  expect(persisted).toMatchObject({ stamps: 1, photos: 1, ijak: { greeting: { keys: [1] } },
    village: { read: [1, 6], version: 3, hints: { 'soijak-lookout': 'visited' } } });
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).villageProbe.journal.clearAll())).toBe(true);
  const after = await second.evaluate(async () => {
    const { journal, store, before } = (window as unknown as ProbeWindow).villageProbe;
    const stale = await store.saveVillage(before, { type: 'readNote', id: 9 });
    await journal.refreshIjak();
    const saved = await store.load();
    return { accepted: stale.ok, common: journal.ijakMemory.generation, village: journal.villageMemory,
      unseen: journal.unseen, stamps: saved.stamps.length, photos: journal.count() };
  });
  expect(after).toMatchObject({ accepted: false, common: 1, village: { generation: 1, read: [], hints: {} },
    unseen: 0, stamps: 0, photos: 0 });
  await second.close();
});

test('stamp write failure rolls back meta and a future schema remains untouched', async ({ page }) => {
  await openProbe(page);
  const actual = await page.evaluate(async () => {
    const { journal, store } = (window as unknown as ProbeWindow).villageProbe;
    await journal.updateVillage({ type: 'readNote', id: 2 });
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (this.name === 'stamps') throw new DOMException('full', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    let failed;
    try {
      failed = await journal.updateVillage({ type: 'visitHint', id: 'lookout',
        stamp: { title: 'Hill', clock: '11:20', level: 2 } });
    } finally {
      IDBObjectStore.prototype.put = put;
    }
    const afterFailure = await store.load();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('iiv-journal');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'village:memory:v1', schema: 9, other: 'keep' });
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
    await journal.refreshIjak();
    const rejected = await journal.updateVillage({ type: 'readNote', id: 7 });
    const saved = await store.load();
    return {
      failed: failed.ok, stamps: afterFailure.stamps.length, village: afterFailure.village,
      unseen: journal.unseen, rejected: rejected.ok, untouched: saved.village,
    };
  });
  expect(actual).toMatchObject({ failed: false, stamps: 0, village: { version: 1, hints: { lookout: 'open' } },
    unseen: 0, rejected: false, untouched: { schema: 9, other: 'keep' } });
});

test('bookmarks support arrow keys, deep links, neighbor return and a single clear action', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('**/journal-ui-probe', route => route.fulfill({
    contentType: 'text/html',
    body: `<!DOCTYPE html><html data-big="1"><head><meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/src/styles.css"></head><body>
      <aside id="journal" class="sheet open"><header><h2>항해록</h2><button class="x">×</button></header>
      <div id="jBody"></div></aside></body></html>`,
  }));
  await page.goto('/journal-ui-probe');
  await page.evaluate(async () => {
    const s = '/src/journal/store.ts', j = '/src/journal/journal.ts', b = '/src/journal/stamps.ts', u = '/src/ui/journal-ui.ts';
    const { openJournalStore } = await import(s) as typeof import('../../src/journal/store');
    const { Journal } = await import(j) as typeof import('../../src/journal/journal');
    const { StampBook } = await import(b) as typeof import('../../src/journal/stamps');
    const { JournalUi } = await import(u) as typeof import('../../src/ui/journal-ui');
    const store = await openJournalStore();
    const journal = new Journal(store, new StampBook(), () => {});
    await journal.init();
    const body = document.querySelector<HTMLElement>('#jBody')!;
    const ui = new JournalUi(journal, () => [{ id: 'buoy-keunpulan', name: 'Buoy' }], body, () => {});
    const options = { tabs: true, board: true, tides: true, noteText: (id: number) => 'Note ' + id + '. Next.' };
    ui.configureLoop(options);
    await journal.updateVillage({ type: 'readNote', id: 6 });
    await journal.updateVillage({ type: 'readNote', id: 1 });
    await journal.updateVillage({ type: 'visitHint', id: 'soijak-lookout', stamp: { title: 'Lookout', clock: '07:00', level: 2 } });
    const canvas = document.createElement('canvas');
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)));
    for (const slot of ['low', 'high', 'free'] as const) await journal.addPhoto({
      slot, vp: slot === 'free' ? '' : 'buoy-keunpulan', blob, clock: '12:00', level: 1, t: 12,
    });
    ui.open();
    Object.assign(window, { back: () => ui.backNeighbor(), focusPhoto: () => ui.focusRecord('p3'),
      focusStamp: () => ui.focusRecord('village-hint-soijak-lookout'), focusSpot: () => ui.focusSpot('buoy-keunpulan'),
      off: () => { ui.configureLoop({ ...options, tabs: false, board: false }); ui.open(); } });
  });
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['찾은 것', '사진과 그림']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-visited-hint]')).toHaveCount(1);
  await expect(page.locator('[data-visited-hint]')).toHaveText('LookoutNote 1.');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  expect(await page.locator('#journal').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('#quiz button').first().click();
  await expect(page.locator('#qFb')).not.toBeEmpty();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  const link = page.locator('[data-neighbor-spot]');
  await link.click();
  await expect(page.locator('#jNeighborReading')).toBeVisible();
  await page.evaluate('window.back()');
  await expect(link).toBeFocused();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  await page.evaluate('window.focusStamp()');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.stamp')).toBeFocused();
  await page.evaluate('window.focusPhoto()');
  await expect(page.locator('[data-record-id="p3"]')).toBeFocused();
  await tabs.first().click();
  await page.evaluate('window.focusSpot()');
  await expect(page.locator('[data-spot-id]')).toBeFocused();
  await expect(page.locator('#jClear')).toHaveCount(1);
  await page.locator('#jClear').click();
  await page.locator('#jClear').click();
  await expect(page.locator('[data-record-id]')).toHaveCount(0);
  await page.evaluate('window.off()');
  await expect(tabs).toHaveCount(0);
  await expect(page.locator('#jClear')).toHaveCount(1);
});


test('항해 일기는 저장 엽서 양면만 보여 주고 320px에서도 다른 책갈피와 삭제가 동작한다',async({page})=>{
  await page.setViewportSize({width:320,height:640});
  await page.route('**/diary-ui-probe',route=>route.fulfill({contentType:'text/html',body:
    `<!DOCTYPE html><html data-big="1"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/styles.css"></head><body><aside id="journal" class="sheet open"><header><h2>항해록</h2></header><div id="jBody"></div></aside></body></html>`}));
  await page.goto('/diary-ui-probe');
  await page.evaluate(async()=>{
    const j='/src/journal/journal.ts',s='/src/journal/store.ts',b='/src/journal/stamps.ts',u='/src/ui/journal-ui.ts',c='/src/soijak/cards.ts',p='/src/soijak/postcard.ts';
    const {Journal}=await import(j) as typeof import('../../src/journal/journal');
    const {MemoryStore}=await import(s) as typeof import('../../src/journal/store');
    const {StampBook}=await import(b) as typeof import('../../src/journal/stamps');
    const {JournalUi}=await import(u) as typeof import('../../src/ui/journal-ui');
    const {saveCard}=await import(c) as typeof import('../../src/soijak/cards');
    const {blankDraft}=await import(p) as typeof import('../../src/soijak/postcard');
    const journal=new Journal(new MemoryStore(),new StampBook(),()=>{});await journal.init();
    const ui=new JournalUi(journal,()=>[],document.querySelector<HTMLElement>('#jBody')!,()=>{});
    await ui.configureLoop({tabs:true,board:false,tides:false,noteText:()=>''});
    ui.open();
    Object.assign(window,{addDiary:async()=>{
      const draft={...blankDraft(),cover:'B' as const,caption:'바다에서\n한 장'};
      await journal.updateSoijak(journal.soijakMemory,m=>{if(!saveCard(m,draft,null,m.generation))return false;});
      ui.open();
    }, reopen:()=>ui.open()});
  });
  await expect(page.getByRole('tab')).toHaveText(['찾은 것','사진과 그림']);
  await page.evaluate('window.addDiary()');
  await expect(page.getByRole('tab')).toHaveText(['항해 일기','찾은 것','사진과 그림']);
  await expect(page.locator('#j-tab-diary')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#j-panel-diary canvas')).toHaveCount(2);
  await expect(page.locator('#j-panel-diary [data-diary-face="B"] canvas')).toHaveAttribute('aria-label','표지');
  await expect(page.locator('#j-panel-diary [data-diary-face="A"] canvas')).toHaveAttribute('aria-label','뒷면');
  await expect(page.locator('.journal-diary-caption')).toHaveText('바다에서 한 장');
  expect(await page.locator('#journal').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.locator('#j-tab-diary').focus();await page.keyboard.press('ArrowRight');
  await expect(page.locator('#j-tab-found')).toBeFocused();
  await page.evaluate('window.reopen()');await expect(page.locator('#j-tab-found')).toHaveAttribute('aria-selected','true');
  await page.locator('#jClear').click();await expect(page.locator('#jClear')).toContainText('항해 일기의 엽서도 함께 지워져요.');
  await page.locator('#jClear').click();await expect(page.getByRole('tab')).toHaveText(['찾은 것','사진과 그림']);
  await expect(page.locator('#j-panel-diary')).toHaveCount(0);
});
