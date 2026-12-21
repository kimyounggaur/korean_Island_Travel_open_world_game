import { expect, test, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { SettingsStore } from '../../src/settings/settings';
import type { PierSite, Side } from '../../src/world/pier-plan';
import type { MooringController } from '../../src/ui/mooring-controller';
import type { PierMooringVisual } from '../../src/render/pier-visual';

interface Probe {
  play: PlaySession;
  settings: SettingsStore;
  clock: GameClock;
  hands: MooringController;
  pierSites: PierSite[];
  pierVisual: PierMooringVisual;
  pause(): void;
  sync(): void;
  stepSim(n:number, dt:number, keys?:string[]): void;
  setT(t:number): void;
  nextExtreme(t:number,kind:'low'): number;
  level(t:number): number;
}

async function start(page:Page, bigText=false) {
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=mooring');
  await page.waitForFunction(()=>window.__iiv?.ready);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  expect(await page.evaluate(big=>{
    const q = window.__iiv as unknown as Probe;
    q.pause();
    const initial = q.settings.value.mooringEnabled;
    q.settings.set({calm:true, sound:false, bigText:big, mooringEnabled:true});
    return {initial, enabled:!!q.hands};
  },bigText)).toEqual({initial:false,enabled:true});
  return errors;
}

// Set only the approach pose and a valid tide. All transfers use the game action.
async function land(page: Page, pierId:string, side:Side, comp:number, mobile=false) {
  const at = await page.evaluate(({pierId,side,comp})=>{
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    if (p.mode !== 'boat' || p.mooring) throw Error('Still ashore');
    const b = q.pierSites.find(site=>site.id===pierId)?.berths.find(b=>b.side===side && b.enabled);
    if (!b) throw Error('No berth '+pierId+' '+side);
    q.clock.comp=comp;
    for (let i=0;i<16*24*60;i++) {
      const t = 1.13+i/60;
      if (q.level(t)<b.minWater || q.level(t)>b.maxWater) continue;
      q.setT(t);
      Object.assign(p.boat,b.boat,{v:0,grounded:false,anchored:false,push:null});
      p.refresh();
      if (p.evalAct() !== 'land' || p.pierAssessment()?.berth !== b) continue;
      q.sync();
      return t;
    }
    throw Error('No landing window');
  }, {pierId,side,comp});
  if (mobile) await page.locator('#act').tap();
  else await page.keyboard.press('KeyE');
  await expect(page.locator('#mooringPanel')).toBeVisible();
  return at;
}

async function state(page:Page, n=0, dt=.05) {
  return page.evaluate(({n,dt})=>{
    const q = window.__iiv as unknown as Probe;
    if (n) q.stepSim(n,dt,q.hands.isOpen ? ['KeyW','ShiftLeft'] : []);
    const p=q.play;
    return {t:q.clock.t,comp:q.clock.comp,mode:p.mode,locked:p.uiLock,open:q.hands.isOpen,
      water:p.lv,boat:[p.boat.x,p.boat.z,p.boat.h],foot:[p.pl.x,p.pl.z],berth:p.mooring?.berth.pierId,
      slack:q.hands.slack,loops:!!q.pierVisual.group.getObjectByName('pier-mooring-loops')?.visible};
  },{n,dt});
}

async function board(page:Page) {
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0;
    q.stepSim(6,.05);
    q.sync();
  });
  await expect(page.locator('#act')).toBeEnabled();
  await page.keyboard.press('KeyE');
  expect(await state(page,5)).toMatchObject({mode:'boat',slack:null,loops:false,open:false});
}

test('R01–03·05·07·08 · 여섯 선석에서 진행 중 시간 고정, 건너뛰기, 키보드와 썰물 뒤 승선', async ({page},info) => {
  test.skip(info.project.name!=='desktop','한 세션에서 여섯 선석을 돈다.');
  const errors = await start(page);
  const panel = page.locator('#mooringPanel');
  const stage = async (name:string)=>expect(panel).toHaveAttribute('data-step',name);
  // Keep the first import in flight through a cancellation and a second landing.
  let release!:()=>void;
  const waiting = new Promise<void>(resolve=>{release=resolve;});
  await page.route(/\/src\/ui\/mooring-panel\.ts(?:\?|$)/,async route=>{await waiting;await route.continue();},{times:1});
  const stops = ['loading','hook','wrap','knot','length','manual'];
  for (let i=0; i<stops.length; i++) {
    const stop = stops[i], comp = [30,60,120][i%3];
    const pier = ['ijak-pier','soijak-pier','seungbong-pier'][Math.floor(i/2)];
    const at = await land(page,pier,i%2 ? 1 : -1,comp);
    if (i===1) release();
    await stage(!i?'loading':'hook');
    const frozen=await state(page);
    expect(frozen).toMatchObject({mode:'walk',berth:pier,locked:true,open:true,t:at,comp});
    expect(await state(page,600)).toEqual(frozen);
    if (i>=2) {
      await expect(panel.getByRole('button',{name:'걸기',exact:true})).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(panel.locator('.mh-skip')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      await stage('wrap');
    }
    if (i>=3) {
      await page.keyboard.press('Space');
      await page.keyboard.press('Enter');
      await stage('knot');
    }
    if (i>=4) {
      for (let k=0;k<3;k++) await page.keyboard.press('Enter');
      await stage('length');
    }
    expect(await state(page)).toEqual(frozen);
    if (stop==='manual') {
      await expect(panel.getByRole('button',{name:'바짝'})).toBeFocused();
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    } else if (i===1) await page.keyboard.press('Escape');
    else if (i===2) await panel.locator('.mh-close').click();
    else await panel.locator('.mh-skip').click();
    await expect(panel).toHaveCount(0);
    expect(await state(page,1,.2)).toMatchObject({...frozen,locked:false,open:false,slack:i===5?'tight':null});
    if (stop==='manual') {
      expect(await state(page,6)).toMatchObject({loops:true,slack:'tight'});
      await page.evaluate(()=>{
        const q = window.__iiv as unknown as Probe;
        q.clock.comp=0;
        q.setT(q.nextExtreme(q.clock.t,'low'));
        q.stepSim(1,.05);
        q.sync();
      });
      expect(await state(page)).toMatchObject({mode:'walk',loops:true,slack:'generous'});
      await expect(page.locator('#act')).toBeDisabled();
      await page.locator('#pierWait').click();
      expect(await state(page,60,.1)).toMatchObject({mode:'walk',berth:pier,loops:true,slack:'generous'});
    }
    await board(page);
  }
  expect(errors).toEqual([]);
});

test('R04–05 · 큰 글씨에서 손가락으로 걸고 반 바퀴 감고 점을 이은 뒤 직접 길이를 고른다', async ({page,isMobile}) => {
  test.skip(!isMobile,'폰 세로와 가로로 확인한다.');
  const errors=await start(page,true);
  const panel=page.locator('#mooringPanel');
  await land(page,'ijak-pier',1,60,true);
  await expect(panel).toHaveAttribute('data-step','hook');
  const session=await page.context().newCDPSession(page);
  const svg=panel.locator('.mh-drawing svg');
  async function touch(path:number[][],cancel=false) {
    const points=await svg.evaluate((node,coords)=>{
      const m=(node as SVGSVGElement).getScreenCTM()!;
      return coords.map(([x,y])=>({x:m.a*x+m.e,y:m.d*y+m.f,id:4}));
    },path);
    for (const [i,p] of points.entries()) await session.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',touchPoints:[p],
    });
    await session.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
  }
  await touch([[-75,0],[0,0]],true);
  await expect(panel).toHaveAttribute('data-step','hook');
  await touch([[-75,0],[0,0]]);
  await expect(panel).toHaveAttribute('data-step','wrap');
  const half = Array.from({length:7},(_,i)=>[68*Math.cos(i*Math.PI/6),68*Math.sin(i*Math.PI/6)]);
  await touch(half);
  await expect(panel.locator('.mh-hint')).toHaveText('한 바퀴 반 남았어요.');
  await panel.locator('.mh-main').tap();
  await expect(panel.locator('.mh-hint')).toHaveText('반 바퀴 남았어요.');
  await touch(half.slice().reverse());
  await expect(panel).toHaveAttribute('data-step','knot');
  for (let i=0;i<3;i++) {
    const path=await svg.evaluate(node=>['#mhStart','#mhEnd'].map(id=>{
      const point=node.querySelector<SVGCircleElement>(id)!;
      return [point.cx.baseVal.value,point.cy.baseVal.value];
    }));
    await touch(path);
  }
  await expect(panel).toHaveAttribute('data-step','length');
  await panel.getByRole('button',{name:'넉넉히'}).tap();
  await expect(panel).toHaveCount(0);
  expect(await state(page,6)).toMatchObject({mode:'walk',loops:true,slack:'generous',open:false});
  expect(errors).toEqual([]);
});
