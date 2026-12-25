import { expect, test, type Page } from '@playwright/test';
import type { MungapMemory } from '../../src/mungap/memory';
import type { PlaySession } from '../../src/play/session';

type Probe = {
  ready: boolean;
  mungap: {state:()=>MungapMemory;open:()=>boolean} | null;
  play: PlaySession;
  clock: {t:number;comp:number};
  pause:()=>void;
  stepSim:(n:number,dt:number,keys?:string[])=>void;
  renderNow:()=>void;
};

const action = (page: Page, id:string) => page.locator(`#mungapPanel [data-mg-action="${id}"]`);
const record = (page:Page) => page.evaluate(()=> (window.__iiv as unknown as Probe).mungap?.state());
const sim = (page:Page,n:number,dt:number,keys:string[]=[])=>page.evaluate(({n,dt,keys})=>{
  const q=window.__iiv as unknown as Probe;
  q.stepSim(n,dt,keys);
}, {n,dt,keys});
async function start(page:Page) {
  await page.goto('/?terrain=deokjeok&mungap=1');
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  await page.locator('#go').click();
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause(); q.stepSim(20,.05);
  });
  await expect(page.locator('#mungapWorkshop')).toBeEnabled();
}
async function firstWork(page:Page) {
  await page.locator('#mungapWorkshop').click();
  await action(page,'start').click();
  for(const id of ['next-glaze','next-motif','next-plant','plant','water','skip','save']) await action(page,id).click();
  await expect.poll(async()=> (await record(page))?.firstWorkDone).toBe(true);
}
for(const slot of ['fork','bench'] as const) test(`선상 화분 ${slot} 실제 항해·재방문과 바다 시계 정지`,async({page},info)=>{
  test.skip(info.project.name!=='desktop','실제 물리 적분은 데스크톱에서 시험');
  await start(page);
  const before=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {t:q.clock.t,x:q.play.boat.x,z:q.play.boat.z};
  });
  await firstWork(page);
  await sim(page,40,.05,['ArrowUp']);
  const during=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return {t:q.clock.t,x:q.play.boat.x,z:q.play.boat.z,anchored:q.play.boat.anchored,mode:q.play.mode};
  });
  expect(during).toEqual({...before,anchored:false,mode:'boat'});
  await action(page,'village').click();
  await action(page,`slot-${slot}`).click();
  await action(page,'choose-slot').click();
  await action(page,'send').click();
  await expect.poll(async()=> (await record(page))?.gifts[0]?.state).toBe('sent');
  await action(page,'close').click();
  await expect(page.locator('#mungapPanel')).not.toBeVisible();
  // No warp: reverse into the verified northern water, then steer y+ back to W.
  await sim(page,310,.1,['ArrowDown']);
  await expect.poll(async()=> (await record(page))?.gifts[0]?.state).toBe('away');
  for(let i=0;i<20;i++){
    const z=await page.evaluate(()=> (window.__iiv as unknown as Probe).play.boat.z);
    if(z>=1014) break;
    await sim(page,z>990?2:10,.1,['ArrowUp']);
  }
  await expect.poll(async()=> (await record(page))?.gifts[0]?.state).toBe('replied');
  // Stop safely in the worksite with no teleportation; the boat continues to coast.
  // (Save state and scene are independent of the subsequent exact stop gate.)
  const end=await record(page);
  expect(end?.discoveredSlots).toEqual([slot]);
  expect(end?.pots[0]?.location).toBe('boatStand');
  expect(end?.plants[0]?.availableBudId).toBeNull();
  // Reload preserves replied and presents the same gift, then inspection issues one bud.
  await start(page);
  expect((await record(page))?.gifts[0]?.state).toBe('replied');
  await page.locator('#mungapWorkshop').click();
  await action(page,'village').click();
  await action(page,`slot-${slot}`).click();
  await action(page,'inspect').click();
  await expect.poll(async()=> (await record(page))?.gifts[0]?.state).toBe('seen');
  expect((await record(page))?.plants[0]?.availableBudId).toBeTruthy();
});
test('시작 화면에서 문갑도 선상 체험으로 들어간다',async({page},info)=>{
  test.skip(info.project.name!=='desktop');
  await page.goto('/');
  const entry=page.locator('#stMungap');
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(/terrain=deokjeok&mungap=1/);
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  await expect(entry).toBeHidden();
  await expect(page.locator('#start')).toContainText('문갑도 앞');
  await page.locator('#go').click();
  await expect(page.locator('#mungapWorkshop')).toBeVisible();
  // Keep the real worksite gate and boat physics; advance steady frames rather
  // than relying on a software renderer to consistently stay above 4 FPS.
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.pause(); q.stepSim(20,.05);
  });
  await expect(page.locator('#mungapWorkshop')).toBeEnabled();
});
test('명시적 시험 주소가 아니면 선상 작업대가 없다',async({page},info)=>{
  test.skip(info.project.name!=='desktop');
  await page.goto('/');
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  expect(await page.evaluate(()=> (window.__iiv as unknown as Probe).mungap)).toBeNull();
  await expect(page.locator('#mungapWorkshop')).toHaveCount(0);
});
