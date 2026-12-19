import { expect, test, type Page } from '@playwright/test';

// T-1~T-5: 기존 개발 전용 통로로 깊은 시작점만 정하고 실제 입력/버튼과 제품 세션으로 검증한다.
type Boat = { x: number; z: number; h: number; v: number; grounded: boolean; anchored: boolean; push: unknown };
type Form = { p: number; dir: number; cooldown: number; autoReturning: boolean };
type Game = {
  ready: boolean; assetsReady: Promise<unknown>;
  clock: { t: number; comp: number; skipping: boolean };
  play: { boat: Boat; form: Form; formMix: number; mode: string; lv: number;
    depthAt(x: number, z: number): number; refresh(): void; resetForm(): void;
    canTransform(): {ok: boolean; reason?: string}; requestForm(): {ok: boolean};
    update(dt: number, command: {x: number; y: number}, yaw: number): void;
    evalAct(): string | null; doAct(): string | null;
  };
  sync(): void;
  obsSpots: {x: number; z: number}[];
  bar: {x: number; z: number} | null;
  photo: {isOpen: boolean; doShot(): void; close(): void};
  sea: {camera: {fov: number}};
  settings: {set(value: {calm?: boolean; sound?: boolean}): void};
};

async function open(page: Page, query = '') {
  await page.goto('/' + query);
  await page.waitForFunction(() => (window.__iiv as unknown as Game)?.ready);
  await page.locator('#go').click();
  await expect(page.locator('#form')).toBeVisible();
}
async function toDeep(page: Page) {
  const found = await page.evaluate(() => {
    const q = window.__iiv as unknown as Game, p = q.play;
    q.clock.comp = 0; p.refresh(); p.resetForm();
    for (let z = -900; z <= 900; z += 75) for (let x = -900; x <= 900; x += 75) {
      if (q.obsSpots.some(s => Math.hypot(s.x - x, s.z - z) < 60)) continue;
      if (p.depthAt(x,z) < 4) continue;
      Object.assign(p.boat, {x,z,h:0,v:0,grounded:false,anchored:false,push:null});
      // Force a fresh sampling via the existing product update.
      for (let i=0;i<3;i++) p.update(.05,{x:0,y:0},0);
      if (p.canTransform().ok) { q.sync(); return true; }
    }
    return false;
  });
  expect(found).toBe(true);
}
const progress = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Game).play.form.p);
async function step(page: Page, seconds: number, throttle = 0) {
  return page.evaluate(({seconds,throttle}) => {
    const p = (window.__iiv as unknown as Game).play;
    for(let i=0;i<Math.round(seconds/.05);i++) p.update(.05,{x:0,y:throttle},0);
    return {p:p.form.p, dir:p.form.dir, v:p.boat.v, mix:p.formMix};
  }, {seconds,throttle});
}

test('T·변신 단추·도중 반전·원래 형태 복귀', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await toDeep(page);
  await expect(page.locator('#form')).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('t');
  const mid = await step(page,.7,1);
  expect(mid.p).toBeGreaterThan(0);
  expect(mid.p).toBeLessThan(1);
  expect(mid.v).toBeGreaterThan(0);
  await page.locator('#form').click();
  expect((await step(page,1.8)).p).toBe(0);
  await toDeep(page);
  await page.locator('#form').click();
  expect((await step(page,2.65)).p).toBe(1);
  await expect(page.locator('#form')).toContainText('탐사선');
  await page.screenshot({path: 'test-results/screens/boat-form-' + test.info().project.name + '.png'});
  await page.keyboard.press('t');
  expect((await step(page,1.85)).p).toBe(0);
  expect(errors).toEqual([]);
});

test('시간 건너뛰기·관측 촬영은 복귀, 일반 촬영과 동작 줄이기는 형태 유지', async ({page}) => {
  await open(page);
  await toDeep(page);
  await page.locator('#form').click();
  expect((await step(page,2.65)).p).toBe(1);
  // 관측점에서 멀리 떨어진 일반 사진. 기존 저장 경로를 사용한다.
  await page.evaluate(() => (window.__iiv as unknown as Game).photo.doShot());
  expect(await progress(page)).toBe(1);
  await page.evaluate(() => {
    const q=window.__iiv as unknown as Game;
    q.settings.set({calm:true,sound:false});
  });
  expect(await progress(page)).toBe(1);
  await expect.poll(() => page.evaluate(()=> (window.__iiv as unknown as Game).sea.camera.fov)).toBe(55);
  await page.evaluate(() => {
    const q=window.__iiv as unknown as Game, s=q.obsSpots[0];
    if (!s) throw new Error('관측 지점이 없음');
    Object.assign(q.play.boat,{x:s.x,z:s.z,v:0});
    q.photo.doShot(); // 같은 프레임 내 관측 진입
  });
  expect(await page.evaluate(() => (window.__iiv as unknown as Game).photo.isOpen)).toBe(true);
  expect(await progress(page)).toBe(0);
  await page.evaluate(() => (window.__iiv as unknown as Game).photo.close());
  await toDeep(page);
  await page.locator('#form').click();
  expect((await step(page,2.65)).p).toBe(1);
  await page.locator('#bSettings').click();
  await page.locator('#toSpring').click();
  expect(await progress(page)).toBe(0);
});

test('실제 풀등에서 깊은 수심이어도 전개하지 않는다', async ({page}) => {
  await open(page);
  const reason = await page.evaluate(() => {
    const q=window.__iiv as unknown as Game, p=q.play, bar=q.bar;
    if (!bar) throw new Error('풀등 없음');
    q.clock.comp=0;
    // 설계의 구역에 해당하고 3m 이상인 실제 지점·시간을 찾는다.
    for(let i=0;i<160;i++){
      q.clock.t=i*.5; p.refresh();
      for(let r=10;r<510;r+=15) for(let a=0;a<Math.PI*2;a+=Math.PI/6) {
        const x=bar.x+r*Math.sin(a), z=bar.z+r*Math.cos(a);
        if(p.depthAt(x,z)<3.01 || p.lv-p.depthAt(x,z)<=-5) continue;
        Object.assign(p.boat,{x,z,h:a,v:0,grounded:false,anchored:false,push:null});
        for(let k=0;k<3;k++)p.update(.05,{x:0,y:0},0);
        const d=p.canTransform();
        if (!d.ok && d.reason==='sandbar') {q.sync(); return d.reason}
      }
    }
    return null;
  });
  expect(reason).toBe('sandbar');
  await page.locator('#form').dispatchEvent('click');
  expect(await progress(page)).toBe(0);
  await expect(page.locator('#toast')).toContainText('풀등 둘레');
});

test('레버 전속과 쾌속정 변신을 함께 사용하고 탐사선으로 돌아온다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('iiv-settings-v1', JSON.stringify({
    comp: 60, sound: false, calm: false, perf: false, bigText: false, lever: true,
  })));
  await open(page);
  await toDeep(page);
  await expect(page.locator('#helm')).toBeVisible();
  await page.locator('#lever button[data-v="3"]').click();
  await expect(page.locator('#lever button[data-v="3"]')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('t');
  const result = await page.evaluate(() => {
    const q = window.__iiv as unknown as Game & {lever: {y(): number}};
    const p = q.play;
    for (let i = 0; i < 65; i++) p.update(.05, {x: 0, y: q.lever.y()}, 0);
    return {p:p.form.p, speed:p.boat.v, throttle:q.lever.y()};
  });
  expect(result.throttle).toBeGreaterThan(0);
  expect(result.p).toBe(1);
  expect(result.speed).toBeGreaterThan(7);
  await page.keyboard.press('t');
  const back = await page.evaluate(() => {
    const q = window.__iiv as unknown as Game & {lever: {y(): number}};
    for (let i=0; i<37; i++) q.play.update(.05,{x:0,y:q.lever.y()},0);
    return q.play.form.p;
  });
  expect(back).toBe(0);
});
