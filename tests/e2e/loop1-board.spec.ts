import { test, expect, type Page } from '@playwright/test';
import type { Scene } from 'three';
import type { PlaySession } from '../../src/play/session';
import type { VillageController } from '../../src/village/board';
import type { BoardId } from '../../src/village/notes';
import type { Journal } from '../../src/journal/journal';

type Probe = {
  ready: boolean;
  play: PlaySession;
  journal: Journal;
  village: VillageController;
  clock: {comp:number};
  settings: {set(v: Record<string,boolean>):void};
  pause(): void;
  stepSim(n:number,dt:number,keys?:string[]):void;
  sync():void;
  sea: {scene: Scene};
};
const board = '#villageBoard';
const note = (page:Page, id:number) => page.locator(board+' [data-note="'+id+'"]');
const read = (page:Page) => page.evaluate(() => (window.__iiv as unknown as Probe).journal.villageMemory);
async function start(page:Page, preview:string) {
  await page.goto('/?preview='+preview);
  // Use stepSim as the sole simulation clock before the first input.
  await page.waitForFunction(() => {
    if (!window.__iiv?.ready) return false;
    (window.__iiv as unknown as Probe).pause();
    return true;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = 0;
    q.settings.set({bigText:true,calm:true,camFollow:false,sound:false});
  });
}
async function enter(page:Page,id:BoardId) {
  const action = await page.evaluate(key => {
    const q = window.__iiv as unknown as Probe;
    const site = q.village.boards[key];
    q.play.mode = 'walk';
    q.play.pl.x = site.x + Math.sin(site.yaw)*1.8;
    q.play.pl.z = site.z + Math.cos(site.yaw)*1.8;
    q.stepSim(3,.05);
    q.sync();
    return q.village.action?.target;
  },id);
  expect(action).toBe(id);
  const open = page.locator('[data-action="board"]:visible');
  if (!(await open.count())) await page.locator('[data-action="more"]').click();
  await open.click();
  await expect(page.locator(board)).toBeVisible();
}
async function expand(page:Page,n:number) {
  await note(page,n).click();
  await expect(page.locator('#vb-detail-'+n+' .vb-map')).toBeEnabled();
}
async function card(page: Page,n:number,title:string) {
  await page.locator('#vb-detail-'+n+' .vb-card').click();
  await expect(page.locator('#islandCard')).toHaveAttribute('aria-hidden','false');
  await expect(page.locator('#cardT')).toContainText(title);
}
async function closeCard(page:Page) {
  await page.locator('#islandCard [data-close]').click();
  await expect(page.locator('#islandCard')).toHaveAttribute('aria-hidden','true');
}
async function checkFit(page:Page) {
  const ok = await page.locator(board).evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth+1 && r.bottom <= innerHeight+1 && r.top >= 0 && el.scrollWidth <= el.clientWidth+1;
  });
  expect(ok).toBe(true);
}

test('N01–N05 · U02–U03 세 게시판의 독립적인 읽음, 해도와 섬 카드, 실제 진입 후 도장과 복원', async ({page}) => {
  test.setTimeout(300_000);
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await start(page,'loop1');
  const ring = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const site = q.village.boards.daeijak;
    q.play.mode = 'walk';
    const positions = [{x:-390,z:-236},...[3.51,3.50,4.9,5].map(d=>({x:site.x-d,z:site.z})),
      {x:-390,z:-236},{x:site.x-5.01,z:site.z}];
    return positions.map(at => {
      Object.assign(q.play.pl,at);
      q.stepSim(2,.05);
      return [!!q.village.action,q.sea.scene.getObjectByName('board-daeijak')?.visible];
    });
  });
  expect(ring).toEqual([false,false,true,true,true,true,false].map(v=>[v,true]));
  await enter(page,'daeijak');
  // Preview adds features without overriding a production build that already
  // enables later loops. Assert the exact note identities for the observed
  // configuration, not a permissive count. The three Loop-1 notes are always
  // present here; only their explicitly enabled successors may join them.
  const enabled=await page.evaluate(()=>{
    const c=(window.__iiv as unknown as Probe).village.context;
    return {asks:c.asks===true&&c.doyun!==false,chain:c.chain===true};
  });
  const expected=[1,2,...(enabled.asks?[3]:[]),4,...(enabled.chain?[11]:[])];
  expect(await page.locator(board+' [data-note]').evaluateAll(nodes=>nodes.map(n=>Number((n as HTMLElement).dataset.note)))).toEqual(expected);
  expect((await read(page)).read).toEqual([]);
  await expand(page,1);
  await expect(note(page,1)).toContainText('읽음');
  expect((await read(page)).read).toEqual([1]);
  await checkFit(page);
  await card(page,1,'대이작도');
  await closeCard(page);
  await enter(page,'daeijak');
  await expand(page,2);
  await expand(page,4);
  const original = page.viewportSize()!;
  if (original.width >= 1000) {
    for (const viewport of [{width:320,height:568},{width:915,height:412}]) {
      await page.setViewportSize(viewport);
      await checkFit(page);
    }
    await page.setViewportSize(original);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator(board)).toBeHidden();
  await enter(page,'soijak');
  await expect(page.locator(board+' [data-note]')).toHaveCount(2);
  await expect(note(page,6)).toContainText('새 쪽지');
  await expand(page,6);
  await expand(page,7);
  await card(page,7,'대이작도');
  await closeCard(page);
  await enter(page,'seungbong');
  await expand(page,8);
  await expand(page,9);
  await card(page,9,'대이작도');
  await closeCard(page);
  expect((await read(page)).read).toEqual([1,2,4,6,7,8,9]);

  await enter(page,'daeijak');
  await expand(page,1);
  const location = () => page.evaluate(() => {
    const {play,journal} = window.__iiv as unknown as Probe;
    return [play.at.x,play.at.z,journal.stamps.all().length];
  });
  const before = await location();
  await page.locator('#vb-detail-1 .vb-map').click();
  await expect(page.locator('#mapSelection .chart-note')).toHaveCount(3);
  await expect(page.locator('#mapHints [data-map-kind=hint]')).toHaveCount(5);
  expect(await location()).toEqual(before);
  await page.locator('#seaMap [data-close]').click();
  await expect(page.locator(board)).toBeVisible();
  await expect(page.locator('#vb-detail-1')).toBeVisible();
  await page.locator('#villageBoardClose').click();

  // A jump right into the music circle cannot issue a stamp. Walk in from outside it.
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const {x,z} = q.village.hints.find(h => h.id === 'music')!;
    Object.assign(q.play.pl,{x,z});
    q.stepSim(14,.05);
  });
  expect((await read(page)).hints.music).toBe('open');
  const distance = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const {x,z} = q.village.hints.find(h => h.id === 'music')!;
    Object.assign(q.play.pl,{x:x+6.4,z,yaw:-Math.PI/2});
    q.stepSim(3,.05);
    q.stepSim(16,.05,['KeyW']);
    return Math.hypot(x-q.play.pl.x,z-q.play.pl.z);
  });
  expect(distance).toBeLessThan(6);
  await expect.poll(async()=>(await read(page)).hints.music).toBe('visited');
  await enter(page,'soijak');
  await expect(note(page,7)).toContainText('다녀옴');
  await expand(page,7);
  await card(page,7,'대이작도');
  await page.locator('#cardBody [data-visit="music"]').click();
  await expect(page.locator('#mapSelection')).toContainText('오형제바위 음악 전망대');
  await page.locator('#seaMap [data-close]').click();
  await page.locator('#bSearch').click();
  await page.locator('#searchInput').fill('쪽지 7');
  await page.locator('#searchResults [data-id="village-note-7"]').click();
  await expect(page.locator('#mapSelection')).toContainText('오형제바위 음악 전망대');

  await start(page,'board');
  await enter(page,'daeijak');
  const tidesStillOn=await page.evaluate(()=>(window.__iiv as unknown as Probe).village.context.tides);
  await expect(note(page,4)).toHaveCount(tidesStillOn?1:0);
  await expect(note(page,1)).toContainText('읽음');
  const restored = await read(page);
  expect(restored.read).toContain(4);
  expect(restored.hints.music).toBe('visited');
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).village.hints.some(h=>h.id==='largeBeach'))).toBe(tidesStillOn);
  await page.locator('#villageBoardClose').click();
  await expect(page.locator(board)).toBeHidden();
  expect(errors).toEqual([]);
});
