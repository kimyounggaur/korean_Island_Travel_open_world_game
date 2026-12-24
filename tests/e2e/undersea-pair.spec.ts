import {expect,test,type Page} from '@playwright/test';
import type {Journal} from '../../src/journal/journal';
import type {PlaySession} from '../../src/play/session';
import type {GameClock} from '../../src/play/clock';
import type {ChartDepths} from '../../src/ui/chart-depths';
import type {SettingsStore} from '../../src/settings/settings';
test.use({deviceScaleFactor:1});

type Probe={ready:boolean;play:PlaySession;clock:GameClock;journal:Journal;settings:SettingsStore;
  undersea:{depths?:ChartDepths};heightAt(x:number,z:number):number;level(t:number):number;
  nextExtreme(t:number,k:'low'):number|null;setT(t:number):void;sync():void;stepSim(n:number,dt:number):void;pause():void};

async function boot(page:Page,preview='undersea-all'){
  if(page.url()!=='about:blank')await page.goto('about:blank');
  await page.goto(preview?'/?preview='+preview:'/');
  await page.waitForFunction(()=>window.__iiv?.ready===true);
  await page.locator('#go').click();await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.clock.comp=0;q.settings.set({calm:true,sound:false});});
}

const inspect=async(page:Page)=>page.evaluate(()=>{
  const q=window.__iiv as unknown as Probe,j=q.journal;
  return {pairs:j.underseaPairs.map(({id,submerged,exposed})=>({id,
    submerged:submerged&&{id:submerged.id,url:submerged.url,mark:submerged.undersea!.mark},
    exposed:exposed&&{id:exposed.id,url:exposed.url,mark:exposed.undersea!.mark}})),
    normal:j.album.length,oldPairs:j.pairedIds,quiz:j.quiz,stamps:j.stamps.all().map(s=>s.id),deeds:j.seamanship.deeds,book:j.villageMemory.book.b09};
});

test('풀등의 잠긴 그림과 드러난 그림이 별도의 한 짝이 되고, 두 시각과 수첩을 새로고침 뒤에도 보존한다',async({page,isMobile})=>{
  test.setTimeout(process.env.PW_SWIFTSHADER==='1'?480_000:150_000);
  if(!isMobile)await page.setViewportSize({width:800,height:600});
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await boot(page);
  const location=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe,x=-425,z=378,bottom=q.heightAt(x,z);
    let t=q.clock.t;
    for(let i=0;i<48*60;i++,t+=1/60){
      const hour=((t+q.clock.clockOffset)%24+24)%24,depth=q.level(t)-bottom;
      if(hour>=9&&hour<=15&&depth>=2.5&&depth<=7.5)break;
    }
    q.setT(t);q.play.mode='boat';Object.assign(q.play.boat,{x,z,h:0,v:0,grounded:false,anchored:false,push:null});
    q.play.resetForm();q.play.refresh();q.sync();q.stepSim(4,.05);
    return {x,z,t,bottom,depth:q.play.lv-bottom};
  });
  expect(location.bottom).toBeGreaterThanOrEqual(-3.7);expect(location.depth).toBeGreaterThanOrEqual(1.5);
  await page.locator('#underseaAction').click();
  const panel=page.locator('#underseaPanel');
  await panel.locator('[data-undersea-action="measure"]').click();
  await panel.locator('[data-undersea-action="save"]').click();
  await expect(panel.locator('[data-undersea-action="capture"]')).toBeVisible();
  // Both the depth window and the glass offer the same fixed-pose capture.
  await panel.locator('[data-undersea-action="look"]').click();
  await expect(page.locator('#underseaLook')).toBeVisible();
  await expect.poll(async()=>(await inspect(page)).deeds).toContain('depth.look');
  await expect.poll(async()=>(await inspect(page)).book?.seen).toBe('undersea:look');
  await page.locator('#underseaLook .undersea-look-pair').click();
  await expect.poll(async()=>(await inspect(page)).pairs.length).toBe(1);
  let state=await inspect(page);
  expect(state.pairs[0].exposed).toBeNull();expect(state.stamps.filter(id=>id==='undersea-first')).toHaveLength(1);
  expect(state.normal).toBe(0);expect(state.oldPairs).toEqual([]);expect(state.quiz).toBeNull();

  const low=await page.evaluate(({x,z,t})=>{
    const q=window.__iiv as unknown as Probe,low=q.nextExtreme(t,'low')!;
    q.setT(low);q.play.refresh();q.play.mode='walk';Object.assign(q.play.pl,{x:x+18,z});
    Object.assign(q.play.boat,{x:x+95,z:z+20,h:0,v:0});q.sync();q.stepSim(4,.05);
    return q.level(low);
  },location);
  expect(low).toBeLessThanOrEqual(location.bottom-.3);
  await expect(page.locator('#underseaVisit')).toContainText('18 m');
  await expect(page.locator('#underseaExposed')).toBeHidden();
  await page.evaluate(({x,z})=>{const q=window.__iiv as unknown as Probe;Object.assign(q.play.pl,{x,z});q.sync();q.stepSim(3,.05);},location);
  await expect(page.locator('#underseaExposed')).toBeVisible();await page.locator('#underseaExposed').click();
  await expect.poll(async()=>(await inspect(page)).pairs[0].exposed?.id).toBeTruthy();
  await expect.poll(async()=>(await inspect(page)).deeds).toEqual(expect.arrayContaining(['depth.measure','depth.bar','depth.mark','depth.look','depth.visit','depth.pair']));
  await expect.poll(async()=>(await inspect(page)).book?.sure).toBe('undersea:pair');
  state=await inspect(page);
  const pair=state.pairs[0];expect(pair.submerged!.mark).toEqual(pair.exposed!.mark);
  expect(state.stamps.filter(id=>id==='undersea-pair')).toHaveLength(1);
  expect(state.normal).toBe(0);expect(state.oldPairs).toEqual([]);expect(state.quiz).toBeNull();
  const dimensions=await page.evaluate(async urls=>Promise.all(urls.map(async src=>{
    const image=new Image();image.src=src;await image.decode();return [image.naturalWidth,image.naturalHeight];
  })),[pair.submerged!.url,pair.exposed!.url]);
  expect(dimensions).toEqual([[960,720],[960,720]]);

  // The remaining views are ordinary DOM. Free the software renderer from
  // drawing further frames while we inspect the already committed evidence.
  await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());
  await page.locator('#bJournal').click();await page.locator('#j-tab-photos').click();
  const photos=page.locator('.undersea-journal-pair');await expect(photos).toContainText('물 밑으로 본 모습');
  await expect(photos).toContainText('바닥까지');await expect(photos).toContainText('드러난 모습');await expect(photos.locator('img')).toHaveCount(2);
  await page.locator('#j-tab-notebook').click();await expect(page.locator('[data-book-id="b09"]')).toContainText('물 밑의 풀등');
  await page.locator('#j-tab-boat').click();await expect(page.locator('[data-j-skill="depth"]')).toContainText('깊이 읽기');
  // Removing a mark does not revoke the photographs. Turning the whole feature
  // off hides its controls and journal pages, but does not erase their originals.
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;const d=q.undersea.depths!;d.remove(d.list()[0].id);});
  await boot(page,'');await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());await expect(page.locator('#underseaAction')).toBeHidden();
  await page.locator('#bJournal').click();await expect(page.locator('.undersea-journal-pair')).toHaveCount(0);
  const off=await inspect(page);expect(off.pairs[0].submerged!.id).toBe(pair.submerged!.id);expect(off.pairs[0].exposed!.id).toBe(pair.exposed!.id);
  await boot(page);await page.evaluate(()=>(window.__iiv as unknown as Probe).pause());expect((await inspect(page)).pairs[0].exposed!.id).toBe(pair.exposed!.id);
  await page.locator('#bJournal').click();await page.locator('#j-tab-photos').click();await expect(page.locator('.undersea-journal-pair img')).toHaveCount(2);
  expect(errors).toEqual([]);
});

// A real browser IDB test stays useful even on devices that cannot render the
// full terrain's WebGL scene, and exercises atomic pair/stamp writes directly.
test('기기 IndexedDB에서 세 짝의 교체 확인, 도장 중복 방지와 새로 읽기를 검사한다',async({page})=>{
  await page.route('**/undersea-pair-probe',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Journal storage probe</title>'}));
  await page.goto('/undersea-pair-probe');
  const state=await page.evaluate(async()=>{
    const s='/src/journal/store.ts',j='/src/journal/journal.ts',m='/src/journal/stamps.ts',p='/src/photo/undersea-pair.ts';
    const {openJournalStore}=await import(s) as typeof import('../../src/journal/store');
    const {Journal}=await import(j) as typeof import('../../src/journal/journal');
    const {StampBook}=await import(m) as typeof import('../../src/journal/stamps');
    const {underseaPhotoInput,commitUnderseaPhoto}=await import(p) as typeof import('../../src/photo/undersea-pair');
    const open=async()=>{const jr=new Journal(await openJournalStore(),new StampBook(),()=>{});await jr.init();return jr;};
    const a=await open(),blob=new Blob(['JPEG fixture'],{type:'image/jpeg'});
    const inp=(i:number,phase:'submerged'|'exposed')=>underseaPhotoInput({id:'m'+i,region:'ijak',x:-425+i*15,z:378,bottom:-2.07,heading:.4,clock:'07:00'},phase,blob,'07:00',phase==='submerged'?3.38:-4.03,7);
    for(let i=0;i<3;i++)for(const phase of ['submerged','exposed'] as const)await commitUnderseaPhoto(a,inp(i,phase),()=>true);
    const before=a.count();let confirmation='';
    const cancelled=await commitUnderseaPhoto(a,inp(3,'submerged'),text=>{confirmation=text;return false;});
    const kept=a.count();const accepted=await commitUnderseaPhoto(a,inp(3,'submerged'),()=>true);
    const r=await open();const result={kind:r.storageKind,before,kept,cancelled:cancelled.status,accepted:accepted.status,confirmation,
      ids:r.underseaPairs.map(p=>p.id),count:r.count(),album:r.album.length,oldPairs:r.pairedIds,stamps:r.stamps.all().map(s=>s.id).sort()};
    await r.clearAll();return {...result,cleared:(await open()).count()};
  });
  expect(state).toMatchObject({kind:'idb',before:6,kept:6,cancelled:'cancelled',accepted:'added',ids:['m1','m2','m3'],
    count:5,album:0,oldPairs:[],stamps:['undersea-first','undersea-pair'],cleared:0});
  expect(state.confirmation).toContain('세 곳까지예요');
});
