import { expect, test, type Page } from '@playwright/test';
import type { Journal } from '../../src/journal/journal';
import type { SeungbongMemory } from '../../src/seungbong/memory';

declare global {
  interface Window {
    sbJournal?: Journal;
  }
}

async function openJournal(page: Page) {
  // No WebGL or audio hardware is needed for this real browser storage test.
  // Vite's DEV modules are only imported from a blank, intercepted test page.
  await page.route('**/seungbong-memory-probe', route => route.fulfill({
    contentType: 'text/html', body: '<!DOCTYPE html><meta charset="UTF-8"><title>승봉도 기록 시험</title>',
  }));
  await page.goto('/seungbong-memory-probe');
  return page.evaluate(async () => {
    const st = '/src/journal/store.ts';
    const j = '/src/journal/journal.ts';
    const s = '/src/journal/stamps.ts';
    const { openJournalStore } = await import(st) as typeof import('../../src/journal/store');
    const { Journal } = await import(j) as typeof import('../../src/journal/journal');
    const { StampBook } = await import(s) as typeof import('../../src/journal/stamps');
    const journal = new Journal(await openJournalStore(), new StampBook(), () => {});
    await journal.init();
    window.sbJournal = journal;
    return journal.storageKind;
  });
}

const RECIPE = {
  audioVersion: 1 as const, seed: 3713, site: 'N' as const,
  focus: 'pebble' as const, seaPct: 63, tide: 'high' as const,
  levelMm: 2670, minuteOfDay: 1005, weather: 'clear' as const,
};

async function read(page: Page): Promise<SeungbongMemory> {
  return page.evaluate(() => window.sbJournal!.seungbongMemory);
}

test('승봉도 IndexedDB: 두 탭의 경쟁 편집·답례와 전체 삭제 세대가 원자적이다', async ({ page, context }) => {
  test.skip(test.info().project.name !== 'desktop', '저장소 경쟁은 화면 크기 독립');
  expect(await openJournal(page)).toBe('idb');
  // Preserve an unrelated original island record and the old quiz.
  await page.evaluate(async () => {
    await window.sbJournal!.answerQuiz({ok:true,pick:'기존 답'});
    await window.sbJournal!.updateIjak({ greeting: { revision: 1, phase: 'waiting', keys: [1, 4], gapsMs: [0, 425] } });
    await window.sbJournal!.addPhoto({
      vp: '', slot: 'free', clock: '10:00', level: 1, t: 1,
      blob: new Blob(['fixture'], { type: 'image/jpeg' }),
    });
  });
  const save = await page.evaluate(async recipe => window.sbJournal!.updateSeungbong({type:'save',recipe}), RECIPE);
  expect(save.ok && save.persisted).toBe(true);
  const initial = await read(page);
  expect(initial.cards).toHaveLength(1);
  expect(initial.discovered).toEqual(['pebble']);
  expect(initial.cards[0].recipe).toEqual(RECIPE);

  const other = await context.newPage();
  try {
    expect(await openJournal(other)).toBe('idb');
    const baselineA = await read(page), baselineB = await read(other);
    expect(baselineA).toEqual(baselineB);
    const first = initial.cards[0];
    const editA = page.evaluate(({baseline,id,revision}) => window.sbJournal!.updateSeungbong({
      type:'edit',id,revision,handle:'wave',
    }, baseline), {baseline:baselineA,id:first.id,revision:first.revision});
    const editB = other.evaluate(({baseline,id,revision}) => window.sbJournal!.updateSeungbong({
      type:'edit',id,revision,handle:'needle',
    }, baseline), {baseline:baselineB,id:first.id,revision:first.revision});
    const edits = await Promise.all([editA,editB]);
    expect(edits.filter(v=>v.ok && v.persisted)).toHaveLength(1);

    await page.evaluate(() => window.sbJournal!.refreshSeungbong());
    const edited = (await read(page)).cards[0];
    expect(edited.revision).toBe(first.revision + 1);
    expect(edited.soundRevision).toBe(first.soundRevision);
    expect(edited.phase).toBe('waiting');
    expect(['wave','needle']).toContain(edited.handle);
    expect(edited.recipe).toEqual(first.recipe);
    const params = {id:edited.id,soundRevision:edited.soundRevision};
    const depart = await page.evaluate(p=>window.sbJournal!.updateSeungbong({type:'phase',...p,phase:'away'}),params);
    expect(depart.ok).toBe(true);
    const ready = await page.evaluate(p=>window.sbJournal!.updateSeungbong({type:'phase',...p,phase:'ready'}),params);
    expect(ready.ok).toBe(true);

    // Both tabs saw ready. Exactly one may consume the bell.
    await other.evaluate(() => window.sbJournal!.refreshSeungbong());
    const readyA = await read(page), readyB = await read(other);
    const answers = await Promise.all([
      page.evaluate(({p,expected}) => window.sbJournal!.updateSeungbong({type:'phase',...p,phase:'answered',bellBeat:13},expected),
        {p:params,expected:readyA}),
      other.evaluate(({p,expected}) => window.sbJournal!.updateSeungbong({type:'phase',...p,phase:'answered',bellBeat:14},expected),
        {p:params,expected:readyB}),
    ]);
    expect(answers.filter(v=>v.ok && v.persisted)).toHaveLength(1);
    await page.evaluate(() => window.sbJournal!.refreshSeungbong());
    const answered = await read(page);
    expect(answered.cards[0].phase).toBe('answered');
    expect([13,14]).toContain(answered.cards[0].bellBeat);
    expect(await page.evaluate(() => ({
      photos: window.sbJournal!.count(),
      greeting: window.sbJournal!.ijakMemory.greeting?.phase, quiz:window.sbJournal!.quiz?.pick,
    }))).toEqual({photos:1,greeting:'waiting',quiz:'기존 답'});

    // A deleted generation must never be recreated by a delayed edit or save.
    const stale = await read(other);
    expect(await page.evaluate(() => window.sbJournal!.clearAll())).toBe(true);
    const late = await other.evaluate(({expected,recipe}) =>
      window.sbJournal!.updateSeungbong({type:'save',recipe},expected), {expected:stale,recipe:RECIPE});
    expect(late.ok).toBe(false);
    await page.evaluate(() => window.sbJournal!.refreshSeungbong());
    const cleared = await read(page);
    expect(cleared.cards).toHaveLength(0);
    expect(cleared.generation).toBeGreaterThan(stale.generation);
    expect(cleared.generation).toBe(await page.evaluate(()=>window.sbJournal!.ijakMemory.generation));
    expect(cleared.activeCardId).toBeNull();
    expect(cleared.displayCardId).toBeNull();
    // A fresh browser load checks persistent data, not just view state.
    await openJournal(page);
    expect((await read(page)).cards).toHaveLength(0);
  } finally { await other.close(); }
});

test('알 수 없는 승봉도 저장 형식은 원본을 건드리지 않고 읽기 전용으로 연다', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', '저장 구조는 화면 크기 독립');
  expect(await openJournal(page)).toBe('idb');
  const raw = {key:'seungbong:memory:v1',schema:999,version:123,generation:0,example:['새 형식 원본',1,2,3]};
  await page.evaluate(async value => {
    const db = await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open('iiv-journal',1);
      req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('meta','readwrite');
        tx.objectStore('meta').put(value);
        tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error);
      });
    } finally { db.close(); }
  },raw);
  await page.evaluate(() => window.sbJournal!.refreshSeungbong());
  expect(await page.evaluate(()=>window.sbJournal!.seungbongWritable)).toBe(false);
  const outcome = await page.evaluate(recipe=>window.sbJournal!.updateSeungbong({type:'save',recipe}),RECIPE);
  expect(outcome.ok).toBe(false);
  const after = await page.evaluate(async () => {
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open('iiv-journal',1);
      req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    });
    try {
      return await new Promise<unknown>((resolve,reject)=>{
        const req=db.transaction('meta','readonly').objectStore('meta').get('seungbong:memory:v1');
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
    } finally { db.close(); }
  });
  expect(after).toEqual(raw);
});
