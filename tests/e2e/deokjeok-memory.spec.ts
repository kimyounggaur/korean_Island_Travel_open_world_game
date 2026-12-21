import { expect, test } from '@playwright/test';

// These exercise the real Chromium IndexedDB API through Vite's development modules;
// the WebGL rendering, physical port approach and human UX validation are separate tests.
test('덕적도 저장: 실제 IndexedDB 버전 충돌·전체 삭제 세대·기존 항해록 보존', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '기기별 화면 크기와 관계없는 저장소 검증');
  await page.route('**/deokjeok-memory-probe', route => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>덕적도 기록 시험</title>' }));
  await page.goto('/deokjeok-memory-probe');
  const result = await page.evaluate(async () => {
    const storePath = '/src/journal/store.ts', memPath = '/src/deokjeok/memory.ts';
    const { openJournalStore } = await import(storePath) as typeof import('../../src/journal/store');
    const { defaultDeokjeok, decodeDeokjeok, DEFAULT_FLAG } = await import(memPath) as typeof import('../../src/deokjeok/memory');
    const a = await openJournalStore(), b = await openJournalStore();
    await a.setQuiz({ok:true,pick:'기존 물때 답'});
    const photo = {id:'p1',seq:1,vp:'',slot:'free' as const,clock:'14:00',level:2,t:1,blob:new Blob(['photo fixture'],{type:'image/jpeg'}),displayTag:'fixture-one-1234567890'};
    await a.putPhoto(photo);
    const update = await a.saveDeokjeok(defaultDeokjeok(), {type:'saveFlag',design:DEFAULT_FLAG,pair:true});
    const prior = update.memory;
    // Separate simultaneous connections: only the first nonidentical CAS can commit.
    const branches = await Promise.all([
      a.saveDeokjeok(prior,{type:'season',season:'spring'}),
      b.saveDeokjeok(prior,{type:'season',season:'summer'}),
    ]);
    const persisted = await b.load(), current = decodeDeokjeok(persisted.deokjeok).memory;
    const generation = (await a.clear()).generation;
    const late = await b.saveDeokjeok(current,{type:'unpair'});
    const after = await a.load();
    return {
      kind:a.kind, initial:update.ok, currentVersion:current.version,
      currentSeason:current.season, successes:branches.filter(x=>x.ok).length,
      losers:branches.filter(x=>!x.ok).map(x=>x.reason),
      before:{photos:persisted.photos.length,photoTag:persisted.photos[0]?.displayTag,quiz:persisted.quiz?.pick,pair:current.pairId},
      after:{photoCount:after.photos.length,generation,hadDeokjeok:!!after.deokjeok},
      staleWasRejected:!late.ok, staleReason:late.reason,
    };
  });
  expect(result.kind).toBe('idb');
  expect(result.initial).toBe(true);
  expect(result.currentVersion).toBe(2);
  expect(['spring','summer']).toContain(result.currentSeason);
  expect(result.successes).toBe(1);
  expect(result.losers).toEqual(['conflict']);
  expect(result.before).toEqual({photos:1,photoTag:'fixture-one-1234567890',quiz:'기존 물때 답',pair:'dj1'});
  expect(result.after).toEqual({photoCount:0,generation:1,hadDeokjeok:false});
  expect(result.staleWasRejected).toBe(true);
  expect(result.staleReason).toBe('conflict');
});

test('덕적도 선실: 고정 사진을 지우고 같은 ID를 다시 쓰면 원래 그림으로 인정하지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '기기별 화면 크기와 관계없는 저장소 검증');
  await page.route('**/deokjeok-memory-probe', route => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>덕적도 기록 시험</title>' }));
  await page.goto('/deokjeok-memory-probe');
  const result = await page.evaluate(async () => {
    const storePath='/src/journal/store.ts', memoryPath='/src/deokjeok/memory.ts', linkPath='/src/deokjeok/links.ts';
    const {openJournalStore}=await import(storePath) as typeof import('../../src/journal/store');
    const {defaultDeokjeok}=await import(memoryPath) as typeof import('../../src/deokjeok/memory');
    const {resolveCabinLink}=await import(linkPath) as typeof import('../../src/deokjeok/links');
    const store=await openJournalStore();
    const p={id:'p1',seq:1,vp:'',slot:'free' as const,clock:'15:00',level:2,t:1,blob:new Blob(['original'],{type:'image/jpeg'}),displayTag:'fixture-old-1234567890'};
    await store.putPhoto(p);
    const original={kind:'pinned',id:'p1',tag:'fixture-old-1234567890',generation:0,angle:0} as const;
    const snapshot=defaultDeokjeok();
    const cabin={...snapshot.cabin,wallA:original};
    const first=await store.saveDeokjeok(snapshot,{type:'cabin',cabin});
    const firstStatus=resolveCabinLink(original,await store.load(),0).status;
    await store.deletePhoto('p1');
    await store.putPhoto({...p,seq:2,displayTag:'fixture-new-1234567890',blob:new Blob(['other'],{type:'image/jpeg'})});
    const nextStatus=resolveCabinLink(original,await store.load(),0).status;
    // An unchanged missing ref does not prevent choosing a seasonal theme.
    const theme=await store.saveDeokjeok(first.memory,{type:'season',season:'autumn'});
    const removed=await store.saveDeokjeok(theme.memory,{type:'cabin',cabin:{...theme.memory.cabin,wallA:null}});
    const saved=await store.load();
    return {first:first.ok,status:[firstStatus,nextStatus],theme:theme.ok,removed:removed.ok,unaffected:removed.memory.cabin.shelfL,savedTag:saved.photos[0]?.displayTag};
  });
  expect(result).toEqual({first:true,status:['ready','missing'],theme:true,removed:true,unaffected:{kind:'builtin',item:'glassBottle',angle:0},savedTag:'fixture-new-1234567890'});
});
