import { expect, test, type Page } from '@playwright/test';
import type { Scene } from 'three';
import type { IjakLayout } from '../../src/ijak/layout';
import type { GameClock } from '../../src/play/clock';
import type { PlaySession } from '../../src/play/session';
import type { SettingsStore } from '../../src/settings/settings';
import type { PierSite } from '../../src/world/pier-plan';

interface Probe {
  settings: SettingsStore;
  clock: GameClock;
  play: PlaySession;
  sea: { scene: Scene };
  pierSites: PierSite[];
  ijak: { layout: IjakLayout } | null;
  pause(): void;
  renderNow(): void;
  sync(): void;
  stepSim(n: number, dt: number): void;
  setT(t: number): void;
  miniRefresh(): void;
}

async function start(page: Page, query: string) {
  const errors: string[] = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=' + query);
  await page.waitForFunction(()=>window.__iiv?.ready);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    q.pause();
    q.settings.set({calm:true,sound:false,camFollow:false,bigText:true});
    return q.settings.value.seamarkEnabled;
  })).toBe(false);
  return errors;
}

async function meetDoyun(page: Page) {
  // Put the boat in a valid initial approach. The user-facing command must do all transfers.
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const berth = q.pierSites.find(s=>s.id==='ijak-pier')!.berths.find(b=>b.enabled)!;
    q.clock.comp = 0;
    q.setT(1.13);
    Object.assign(p.boat,berth.boat,{v:0,grounded:false,anchored:false,push:null});
    p.refresh();
    q.sync();
    return p.evalAct();
  })).toBe('land');
  await page.locator('#act').click();
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    q.stepSim(8,.05);
    const p = q.play;
    if (!p.mooring || !q.ijak) throw Error('Missing landing or island');
    const site = q.pierSites.find(s=>s.id==='ijak-pier')!;
    const local = (s:number,t=0) => ({
      x:site.root.x + s*site.forward.x + t*site.right.x,
      z:site.root.z + s*site.forward.z + t*site.right.z,
    });
    function walkTo(target: {x:number;z:number}) {
      for (let i=0; i<1200; i++) {
        const dx = target.x-p.pl.x, dz = target.z-p.pl.z, d = Math.hypot(dx,dz);
        if (d < .06) return;
        p.pl.yaw = Math.atan2(dx,dz);
        p.update(Math.min(.05,d/2.8),{x:0,y:1},0);
      }
      throw Error('Walk blocked');
    }
    const ramp = site.ramp!;
    const plaza = q.ijak.layout.routes.find(r=>r.id==='ramp-plaza')!;
    for (const target of [local(site.len-3),local(0),local(-ramp.length/2),
      ...ramp.inlandPath.map(v=>local(v.s,v.t)),...plaza.points]) walkTo(target);
    // Pausing the renderer also pauses the real character visibility updates.
    q.stepSim(30,.05);
    q.renderNow();
    const character = q.sea.scene.getObjectByName('resident-doyun')!;
    if (!character.visible) throw Error('Doyun is absent');
    walkTo(character.position);
    q.stepSim(2,.05);
    q.sync();
    return p.walkSupport.kind;
  })).toBe('ground');
  await page.locator('#ijak-context [data-action="talk"][data-target="doyun"]').click();
}

async function selectPlace(page: Page, kind: string, id: string) {
  await page.locator('#mapListPanel summary').click();
  await page.locator('#mapListPanel [data-map-kind="'+kind+'"][data-map-id="'+id+'"]').click();
  // Run one of the normal chart refresh paths even though the drawing loop is paused.
  await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
  const expand = page.locator('#mapSelectionExpand[aria-expanded="false"]');
  if (await expand.isVisible()) await expand.click();
  await expect(page.locator('#sailing-route')).toBeVisible();
}
async function press(page: Page, id: string) {
  const button = page.locator(id);
  await button.evaluate(node=>node.scrollIntoView({block:'center'}));
  await button.click();
}

test('M07 · 물표를 켜기 전 도윤에게 묻고, 떠난 뒤 소이작 카드에서 길과 왕복 물때를 확인한다',async({page})=>{
  const errors = await start(page,'seamark');
  await meetDoyun(page);
  if (await page.locator('#ijak-ask').isVisible()) await page.locator('#ijak-ask').click();
  await page.locator('#ijak-route-soijak-pier').click();
  const line = page.locator('#ijak-talk-line');
  await expect(line).toContainText('북쪽');
  await expect(line).toContainText('서쪽');
  const answer = await line.innerText();
  await page.locator('#ijak-talk-back').click();
  await expect(page.locator('#ijak-route-seungbong-pier')).toBeVisible();
  await page.locator('#ijak-close').click();
  const at = await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const zone = q.ijak!.layout.zones.music;
    p.pl.yaw = Math.atan2(zone.x-p.pl.x,zone.z-p.pl.z);
    for (let i=0; i<50; i++) p.update(.05,{x:0,y:1},0);
    q.stepSim(2,.05);
    q.clock.comp=60;
    q.setT(11.63);
    p.refresh();
    q.sync();
    return q.clock.t;
  });
  await expect(page.locator('#ijak-context [data-target=doyun]')).toBeHidden();
  await page.locator('#bMap').click();
  await selectPlace(page,'pier','soijak-pier');
  await expect(page.locator('#route-read')).toHaveText('들은 길');
  await press(page,'#route-read');
  await expect(page.locator('#route-words')).toContainText('도윤 · ' + answer);
  await press(page,'#route-forecast');
  const card = page.locator('#route-times');
  for (const text of ['17:30','60배속','여기서 출항','건너편 하선','18:35','18:55','둘러본 뒤 귀항','다시 탈 수 있어도']) {
    await expect(card).toContainText(text);
  }
  await expect(page.locator('#route-forecast')).toHaveText('지금 다시 보기');
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    q.clock.comp=120;
    window.dispatchEvent(new Event('resize'));
    return q.clock.t;
  })).toBe(at);
  await expect(card).toContainText('120배속');
  await expect(card).toContainText('19:40');
  expect(errors).toEqual([]);
});

test('M07 · 주민이 없는 판에서 네 장소의 길 설명과 승선 중 나침반, 물때를 확인한다',async({page}, info)=>{
  test.skip(info.project.name!=='desktop','동일한 장소 자료와 나침반 방위를 한 화면에서 확인한다.');
  const errors = await start(page,'seamark&ijak=0');
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    q.settings.set({seamarkEnabled:true});
    return !q.ijak;
  })).toBe(true);
  for (const [h,direction] of [[Math.PI,'북'],[Math.PI/2,'동'],[0,'남'],[-Math.PI/2,'서']] as const) {
    await page.evaluate(h=>{
      const q = window.__iiv as unknown as Probe;
      q.play.boat.h=h;
      q.miniRefresh();
    }, h);
    await expect(page.locator('#miniMap[data-compass]')).toHaveAttribute('aria-label',new RegExp(direction+'쪽'));
  }
  await page.locator('#bMap').click();
  for (const [kind,id,word] of [['port','soijak-pier','서쪽'],['pier','seungbong-pier','방파제'],
    ['spot','buoy-keunpulan','주황'],['bar','pul-deung','모래 띠']]) {
    await selectPlace(page,kind,id);
    await expect(page.locator('#route-read')).toHaveText('길 설명');
    await press(page,'#route-read');
    await expect(page.locator('#route-words')).toContainText(word);
    await expect(page.locator('#route-words')).not.toContainText(/도윤|연옥/);
    if (kind==='port') {
      await press(page,'#route-forecast');
      await expect(page.locator('#route-times')).toContainText('지금 배에 타고 있어요.');
      await expect(page.locator('#route-times')).not.toContainText('예상 도착');
      await expect(page.locator('#mapPortDist')).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});

test('F04 · 자동 열기를 끈 채 도윤과 매듭을 취소하고 다시 세 칸을 잇는다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','단일 주제와 통합판의 복귀 경로를 확인한다.');
  const errors = await start(page,'mooring');
  await meetDoyun(page);
  const multiple = await page.locator('#ijak-lesson').isVisible();
  if (multiple) await page.locator('#ijak-lesson').click();
  const panel = page.locator('#mooringPanel');
  await expect(panel).toBeVisible();
  const times = await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = 60;
    const t = q.clock.t;
    q.stepSim(30,.05);
    return [t,q.clock.t];
  });
  expect(times[1]).toBe(times[0]);
  await panel.locator('.mh-skip').click();
  await expect(panel).toHaveCount(0);
  if (multiple) await page.locator('#ijak-close').click();
  await expect(page.locator('#ijak-panel')).toBeHidden();
  await page.locator('#ijak-context [data-target=doyun]').click();
  if (multiple) await page.locator('#ijak-lesson').click();
  for (let i=0;i<3;i++) {
    await expect(panel).toHaveAttribute('data-step','knot');
    await panel.locator('.mh-main').click();
  }
  await expect(panel).toHaveCount(0);
  if (multiple) await page.locator('#ijak-close').click();
  await expect(page.locator('#ijak-context [data-target=doyun]')).toBeVisible();
  expect(await page.evaluate(()=>{
    const q = window.__iiv as unknown as Probe;
    return [q.settings.value.mooringEnabled,q.play.mooring?.berth.pierId,q.clock.t];
  })).toEqual([false,'ijak-pier',times[0]]);
  expect(errors).toEqual([]);
});
