import { expect, test } from '@playwright/test';

test('대이작도 원본 IndexedDB에서 구버전 기록, 원자적 답례, 삭제 세대를 확인한다', async ({ page }) => {
  // 그래픽 환경과 무관하게 실제 브라우저 저장소만 시험한다.
  await page.route('**/ijak-memory-probe', route => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>기기 기록 시험</title>' }));
  await page.goto('/ijak-memory-probe');
  const state = await page.evaluate(async () => {
    // Vite의 DEV 모듈을 브라우저에서 읽는다. 배포물에 시험 전용 통로를 추가하지 않는다.
    const p = '/src/journal/store.ts', j = '/src/journal/journal.ts', s = '/src/journal/stamps.ts', e = '/src/ijak/exhibit.ts';
    const { openJournalStore } = await import(p) as typeof import('../../src/journal/store');
    const { Journal } = await import(j) as typeof import('../../src/journal/journal');
    const { StampBook } = await import(s) as typeof import('../../src/journal/stamps');
    const { makeDisplay, resolveDisplay } = await import(e) as typeof import('../../src/ijak/exhibit');
    const store = await openJournalStore();
    const storeOther = await openJournalStore();
    await store.setQuiz({ ok: true, pick: '기존 답' });
    await store.putPhoto({
      id: 'p1', seq: 1, vp: '', slot: 'free', clock: '12:00', level: 1, t: 1,
      blob: new Blob(['jpeg fixture'], { type: 'image/jpeg' }),
    });
    const create = async (source = store) => {
      const result = new Journal(source, new StampBook(), () => {});
      await result.init();
      return result;
    };
    const a = await create();
    const melody = { revision: 1, phase: 'away' as const, keys: [1, 4] as [1, 4], gapsMs: [0, 425] };
    const initial = await a.updateIjak({ greeting: melody, display: makeDisplay(a.album[0]) });
    const b = await create(storeOther);
    const first = a.ijakMemory, second = b.ijakMemory;
    const answer = { greeting: { ...melody, phase: 'answered' as const } };
    const both = await Promise.all([a.updateIjak(answer, first), b.updateIjak(answer, second)]);
    const stored = await store.load();
    const originalPreserved = stored.photos.length === 1 && !!stored.photos[0].displayTag && resolveDisplay(a).left.kind === 'photo';
    const bBefore = b.ijakMemory;
    const cleared = await a.clearAll();
    const late = await b.updateIjak({ greeting: melody }, bBefore);
    const after = await create(storeOther);
    return {
      kind: store.kind, initial: initial.ok && initial.persisted,
      answerCount: both.filter(r => r.ok && r.persisted).length,
      originalPreserved, quiz: stored.quiz?.pick,
      cleared, staleRejected: !late.ok, remaining: after.count(), greeting: after.ijakMemory.greeting,
      defaultDisplay: resolveDisplay(after).left.kind,
    };
  });
  expect(state).toEqual({
    kind: 'idb', initial: true, answerCount: 1, originalPreserved: true, quiz: '기존 답',
    cleared: true, staleRejected: true, remaining: 0, greeting: null, defaultDisplay: 'sketch',
  });
});

test('기록 지우기 확인 후에는 3D 기억을 즉시 무효화하고 항해록 완료 화면은 저장 완료까지 기다린다', async ({ page }) => {
  await page.route('**/ijak-memory-probe', route => route.fulfill({
    contentType: 'text/html',
    body: '<!DOCTYPE html><title>기기 기록 시험</title><section class="sheet open"><div id="body"></div></section>',
  }));
  await page.goto('/ijak-memory-probe');
  const state = await page.evaluate(async () => {
    const p = '/src/journal/store.ts', j = '/src/journal/journal.ts', s = '/src/journal/stamps.ts', u = '/src/ui/journal-ui.ts';
    const { MemoryStore } = await import(p) as typeof import('../../src/journal/store');
    const { Journal } = await import(j) as typeof import('../../src/journal/journal');
    const { StampBook } = await import(s) as typeof import('../../src/journal/stamps');
    const { JournalUi } = await import(u) as typeof import('../../src/ui/journal-ui');
    let release!: () => void, entered!: () => void, finish!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const enteredClear = new Promise<void>(r => { entered = r; });
    const completed = new Promise<void>(r => { finish = r; });
    class SlowClear extends MemoryStore {
      override async clear() {
        entered();
        await gate;
        return super.clear();
      }
    }
    const store = new SlowClear();
    const jr = new Journal(store, new StampBook(), () => {});
    await jr.init();
    jr.stamps.add({ id: 'first', title: '첫 방문', clock: '09:00', level: 0 });
    await jr.addPhoto({ vp: '', slot: 'free', clock: '09:00', level: 0, t: 1, blob: new Blob(['fixture'], { type: 'image/jpeg' }) });
    await jr.updateIjak({ greeting: { revision: 1, phase: 'away', keys: [1], gapsMs: [0] } });
    const body = document.querySelector<HTMLElement>('#body')!;
    const ui = new JournalUi(jr, () => [], body, finish);
    ui.render();
    const button = body.querySelector<HTMLButtonElement>('#jClear')!;
    button.click();
    button.click();
    await enteredClear;
    ui.render(); // 메인 화면에서 수동으로 렌더링해도 완료 상태를 앞당기지 않는다.
    const pending = {
      stamps: body.querySelectorAll('.stamp').length, busy: body.getAttribute('aria-busy'),
      disabled: body.querySelector<HTMLButtonElement>('#jClear')?.disabled,
      greeting: jr.ijakMemory.greeting, photos: jr.count(),
      storedStamps: (await store.load()).stamps.length,
    };
    release();
    await completed;
    const persisted = await store.load();
    return { pending, finished: { stamps: body.querySelectorAll('.stamp').length, storedStamps: persisted.stamps.length, photos: persisted.photos.length } };
  });
  expect(state).toEqual({
    pending: { stamps: 1, busy: 'true', disabled: true, greeting: null, photos: 0, storedStamps: 1 },
    finished: { stamps: 0, storedStamps: 0, photos: 0 },
  });
});
