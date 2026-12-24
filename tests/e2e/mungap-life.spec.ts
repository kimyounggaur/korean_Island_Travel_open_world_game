import {test,expect,type Page} from '@playwright/test';
import type {MungapMemory} from '../../src/mungap/memory';

const control=(page:Page,id:string)=>page.locator('#mungapLifePanel [data-mgl-action="'+id+'"]');
async function start(page:Page,mode='garden'){
  await page.route('**/mungap-life-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>문갑도 생활 시험</title><button id="launch">열기</button>'}));
  await page.goto('/mungap-life-probe');
  const kind=await page.evaluate(async(mode)=>{
    const jp='/src/journal/store.ts',up='/src/ui/mungap-life.ts';
    const {openJournalStore}=await import(jp) as typeof import('../../src/journal/store');
    const {MungapLifePanel}=await import(up) as typeof import('../../src/ui/mungap-life');
    const ap='/src/audio/audio.ts', {GameAudio}=await import(ap) as typeof import('../../src/audio/audio');
    const store=await openJournalStore();
    const options={read:()=>store.loadMungap(),apply:(m:MungapMemory,op:Parameters<typeof store.saveMungap>[1])=>store.saveMungap(m,op),
      // Test fixture deliberately provides an isolated dry garden. Actual scene checks its real game terrain.
      terrain:()=>({ground:()=>6,waterGround:()=>6,highWater:4.03}),travel:()=>store.load(),walkableVillage:true,greetingAudio:new GameAudio()};
    const panel=new MungapLifePanel(options);
    document.getElementById('launch')?.addEventListener('click',()=>void panel.open('garden'));
    await panel.open(mode as 'garden'|'secret'|'festival'|'memory');
    return store.kind;
  },mode);
  expect(kind).toBe('idb');
}
async function saved(page:Page):Promise<MungapMemory>{
  return page.evaluate(async()=>{
    const path='/src/journal/store.ts', {openJournalStore}=await import(path) as typeof import('../../src/journal/store');
    return (await (await openJournalStore()).loadMungap()).memory;
  });
}
test('정원 배치 검증, 이력, 저장/재시작과 세 잎·계절 축제 완료',async({page})=>{
  await start(page);
  await expect(page.locator('#mungapLifePanel .mgl-cell')).toHaveCount(192);
  await control(page,'column').selectOption('7');
  await control(page,'add').click();
  await expect(page.locator('#mungapLifePanel .mgl-status')).toContainText('길');
  expect((await saved(page)).placements).toHaveLength(0);
  await control(page,'column').selectOption('1');
  await control(page,'add').click();
  await expect(control(page,'save-garden')).toBeEnabled();
  await control(page,'undo').click();
  await expect(control(page,'redo')).toBeEnabled();
  await control(page,'redo').click();
  await control(page,'save-garden').click();
  await expect.poll(async()=> (await saved(page)).placements.length).toBe(1);
  await expect(control(page,'save-garden')).toBeDisabled();
  await control(page,'mode-secret').click();
  await control(page,'leaf-stone').click();
  await expect(page.locator('#mungapLifePanel .mgl-status')).toContainText('다시');
  await control(page,'leaf-pine').click();
  await control(page,'leaf-water').click();
  await control(page,'leaf-three').click();
  await control(page,'secret-save').click();
  await expect.poll(async()=> (await saved(page)).patternsUnlocked).toContain('three-leaves');
  await control(page,'mode-festival').click();
  await control(page,'season-winter').click();
  expect((await saved(page)).season).toBe('summer');
  await control(page,'apply-season').click();
  await expect.poll(async()=> (await saved(page)).season).toBe('winter');
  await control(page,'festival-open').click();
  for(const name of ['입구','나무 곁','정원 안쪽'])await control(page,'festival-'+name).click();
  await control(page,'festival-complete').click();
  await expect.poll(async()=> (await saved(page)).festivalSeen).toEqual(['winter']);
  const before=await saved(page);
  expect(before.placements).toHaveLength(1);expect(before.discoveredSlots).toEqual([]);
  await start(page,'garden');
  await expect(page.locator('#mungapLifePanel .mgl-cell.occupied')).not.toHaveCount(0);
  expect((await saved(page)).patternsUnlocked).toEqual(['three-leaves','star-shade']);
  await control(page,'mode-festival').click();
  await control(page,'festival-open').click();
  for(const name of ['입구','나무 곁','정원 안쪽'])await control(page,'festival-'+name).click();
  await control(page,'festival-complete').click();
  await expect(control(page,'festival-open')).toBeVisible();
  expect((await saved(page)).festivalSeen).toEqual(['winter']);
  expect((await saved(page)).placements).toEqual(before.placements);
});

test('사진 원본의 태그를 IDB 거래에서 확인하고 삭제 시 표시만 해제',async({page})=>{
  await start(page,'memory');
  const result=await page.evaluate(async()=>{
    const path='/src/journal/store.ts', {openJournalStore}=await import(path) as typeof import('../../src/journal/store');
    const store=await openJournalStore(),m=(await store.loadMungap()).memory;
    const missing=await store.saveMungap(m,{id:'missing-img',action:'setGardenPhoto',photo:{kind:'garden-photo',id:'p1',tag:'0123456789abcdef'}});
    const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;canvas.getContext('2d')!.fillRect(0,0,8,8);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('fixture')),'image/png'));
    await store.putPhoto({id:'p1',slot:'free',vp:'',clock:'00:00',seq:1,level:0,t:0,blob,displayTag:'0123456789abcdef'});
    const wrong=await store.saveMungap(m,{id:'wrong-img',action:'setGardenPhoto',photo:{kind:'garden-photo',id:'p1',tag:'deffed0123456789'}});
    return [missing.reason,wrong.reason];
  });
  expect(result).toEqual(['ineligible','ineligible']);
  await control(page,'travel-refresh').click();
  await expect(control(page,'photo-choice').locator('option[value="p1"]')).toHaveCount(1);
  await control(page,'photo-choice').selectOption('p1');
  await control(page,'photo-pin').click();
  await expect(page.locator('#mungapLifePanel .mgl-photo')).toBeVisible();
  await expect.poll(async()=> (await saved(page)).references).toEqual([{kind:'garden-photo',id:'p1',tag:'0123456789abcdef'}]);
  await page.evaluate(async()=>{
    const path='/src/journal/store.ts', {openJournalStore}=await import(path) as typeof import('../../src/journal/store');
    const store=await openJournalStore();await store.deletePhoto('p1');
  });
  await control(page,'travel-refresh').click();
  await expect(page.locator('#mungapLifePanel .mgl-photo')).toHaveCount(0);
  await expect(page.locator('#mungapLifePanel .mgl-empty-frame')).toBeVisible();
  await control(page,'photo-clear').click();
  await expect.poll(async()=> (await saved(page)).references).toEqual([]);
});

test('새 음악회·솔바람 파일의 재생과 중단은 저장에 영향 없음',async({page,request})=>{
  await start(page,'festival');
  const before=await saved(page);
  for(const name of ['festival','wind','soil']){
    const response=await request.get('/audio/mungap/'+name+'.mp3');
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).length).toBeGreaterThan(10000);
  }
  await control(page,'festival-open').click();
  await control(page,'festival-play').click();
  await expect(page.locator('#mungapLifePanel .mgl-status')).toContainText('소리 재생을 시작');
  await control(page,'festival-stop').click();
  await expect(page.locator('#mungapLifePanel .mgl-status')).toContainText('소리를 멈췄');
  await control(page,'mode-memory').click();
  await control(page,'wind-play').click();
  await expect(page.locator('#mungapLifePanel .mgl-status')).toContainText('소리 재생을 시작');
  await control(page,'wind-stop').click();
  expect(await saved(page)).toEqual(before);
});
