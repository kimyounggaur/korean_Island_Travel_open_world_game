import { expect, test, type Page } from '@playwright/test';

// 몸 방향을 따라 도는 카메라(설계서 10).
// 개발 서버의 시험 통로로 그리기 고리를 멈추고(pause) 프레임을 정해진 길이로 하나씩 돌려(stepSim),
// 느린 시험 기계(소프트웨어 그리기)에서도 결과가 매번 같게 한다.
type Iiv = {
  ready: boolean;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number; skipping: boolean; skipTo: (t: number) => void; cancelSkip: () => void };
  bar: { x: number; z: number; crest: number } | null;
  sea: { camera: { position: { x: number; y: number; z: number } } };
  settings: { value: { lever: boolean; calm: boolean; camFollow: boolean }; set: (v: Partial<{ lever: boolean; calm: boolean; camFollow: boolean }>) => void };
  calmState: () => { actors: boolean };
  sync: () => void;
  rig: { snap: () => void };
  photo: { isOpen: boolean; fullAsking: boolean };
  obsSpots: { x: number; z: number }[];
  journal: { addPhoto: (p: unknown) => Promise<unknown> };
  lever: { step: number };
  input: { camYaw: number; camPitch: number; lookMoves: number; read: () => { x: number; y: number }; keys: Set<string> };
  camFollow: { base: number; turning: boolean; locked: boolean; lookPending: boolean };
  pause: () => void;
  stepSim: (n: number, dt: number, keys?: string[]) => void;
  play: {
    mode: 'boat' | 'walk';
    boat: { x: number; z: number; h: number; v: number; push: unknown; grounded: boolean; anchored: boolean };
    reset: (p: { x: number; z: number; h: number }) => void;
    pl: { x: number; z: number; yaw: number };
    plAngle: number;
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    evalAct: () => 'land' | 'board' | 'push' | null;
    doAct: () => unknown;
  };
};

const DEG = Math.PI / 180;
/** 두 각도의 차이(0~180°, 도) */
const diff = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) / DEG;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('requestfailed', (r) => {
    if (r.url().startsWith('http://127.0.0.1:') && !r.failure()?.errorText.includes('ERR_ABORTED')) errors.push(r.url() + ': ' + r.failure()?.errorText);
  });
  page.on('response', (r) => {
    if (r.url().startsWith('http://127.0.0.1:') && r.status() >= 400) errors.push(r.url() + ': ' + r.status());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url ?? '';
    if (/fonts\.(googleapis|gstatic)\.com/.test(loc) || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

/** 썰물 때 풀등 둘레에서 '내리기'가 되는 자리에 배를 대고 내린 뒤, 그리기 고리를 멈춘다 */
async function landAndPause(page: Page): Promise<{ x: number; z: number; yaw: number }> {
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    q.pause();
    const bar = q.bar;
    const low = q.nextExtreme(q.clock.t, 'low');
    if (!bar || low === null) throw new Error('풀등 또는 썰물 시각 없음');
    q.clock.comp = 0;
    q.setT(low);
    p.refresh();
    for (let rr = 40; rr <= 500; rr += 2) {
      for (let a = 0; a < 360; a += 15) {
        const x = bar.x + Math.cos(a * (Math.PI / 180)) * rr;
        const z = bar.z + Math.sin(a * (Math.PI / 180)) * rr;
        if (p.depthAt(x, z) < 0.8) continue;
        Object.assign(p.boat, { x, z, v: 0, h: Math.atan2(bar.x - x, bar.z - z), push: null, grounded: false, anchored: false });
        if (p.evalAct() === 'land') {
          // 선착장 추가 후에는 화면에 표시한 행동과 현재 대상을 비교한다.
          // 실제 행동 단추처럼 현재 위치의 동작을 먼저 화면에 동기화한다.
          q.sync();
          if (p.doAct() !== 'land') continue;
          q.sync();
          q.stepSim(2, 1 / 30); // 내린 다음 프레임: 걷기 카메라가 내릴 때 방향에서 시작한다
          return { x: p.pl.x, z: p.pl.z, yaw: p.pl.yaw, mode: p.mode };
        }
      }
    }
    return null;
  });
  expect(r, '풀등 둘레에서 내릴 자리를 찾았다').not.toBeNull();
  expect(r!.mode).toBe('walk');
  return r!;
}

/** 앞으로 1.5초 걷고 오른쪽으로 3초 걸은 뒤 2초 멈춰 있는다(모두 1/30초 프레임) */
async function walkForwardThenRight(page: Page) {
  return page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    q.stepSim(45, 1 / 30, ['KeyW']);
    const mid = { x: p.pl.x, z: p.pl.z, base: q.camFollow.base };
    q.stepSim(90, 1 / 30, ['KeyD']);
    const end = { x: p.pl.x, z: p.pl.z, base: q.camFollow.base, angle: p.plAngle };
    q.stepSim(60, 1 / 30);
    const cam = q.sea.camera.position;
    return { mid, end, base: q.camFollow.base, view: Math.atan2(p.pl.x - cam.x, p.pl.z - cam.z), look: q.input.camYaw, mode: p.mode };
  });
}

test.describe('몸 방향을 따라 도는 카메라', () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(({ page }) => { errors.set(page, watchErrors(page)); });
  test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

  test('E01 · 설정 화면에 「화면이 몸 따라 돌기」가 있고 처음엔 켜져 있다. 끄면 이 기기에 저장된다', async ({ page }) => {
    await openGame(page);
    await page.locator('#bSettings').click();
    await expect(page.locator('#settings')).toHaveClass(/open/);
    const tg = page.locator('#tgFollow');
    await expect(tg).toBeVisible();
    await expect(tg).toHaveAccessibleName('화면이 몸 따라 돌기');
    await expect(tg).toHaveRole('switch');
    await expect(tg).toHaveAttribute('aria-checked', 'true');
    await tg.click();
    await expect(tg).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1') ?? 'null')?.camFollow)).toBe(false);
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await page.locator('#go').click();
    await page.locator('#bSettings').click();
    await expect(page.locator('#tgFollow')).toHaveAttribute('aria-checked', 'false');
  });

  test('E02 · 걷다가 오른쪽으로 돌면 카메라가 몸 뒤로 따라 돌고, 누르는 동안은 곧게 걷는다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '계산은 화면 크기와 상관없으므로 한 환경에서 확인');
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openGame(page);
    const start = await landAndPause(page);
    const r = await walkForwardThenRight(page);
    expect(r.mode).toBe('walk');
    // 앞으로 걷는 동안에는 몸과 카메라가 같은 쪽이라 돌지 않는다
    expect(diff(r.mid.base, start.yaw)).toBeLessThan(1);
    // 오른쪽을 누른 3초 동안 처음 오른쪽(내릴 때 방향 − 90°)으로 곧게 갔다
    const dx = r.end.x - r.mid.x;
    const dz = r.end.z - r.mid.z;
    expect(Math.hypot(dx, dz), '3초 동안 걸은 거리(m)').toBeGreaterThan(7);
    expect(diff(Math.atan2(dx, dz), start.yaw - Math.PI / 2), '걸은 방향과 처음 오른쪽의 차이(도)').toBeLessThan(2);
    // 카메라는 몸 뒤로 돌아와 있다(몸 방향, 카메라 바탕 방향, 실제 카메라가 사람을 보는 방향이 모두 같다)
    expect(diff(r.base, r.end.angle)).toBeLessThan(1);
    expect(diff(r.view, r.end.angle), '카메라가 사람을 보는 방향(도)').toBeLessThan(3);
    expect(r.look).toBe(0);
    expect(errors).toEqual([]);
  });

  test('E03 · 화면 쪽(뒤)으로 걸으면 2.5초 안에 카메라가 등 뒤로 돌아온다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '계산은 화면 크기와 상관없으므로 한 환경에서 확인');
    test.setTimeout(150_000);
    await openGame(page);
    const start = await landAndPause(page);
    const r = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      q.stepSim(60, 1 / 30, ['KeyW']); // 2초 앞으로(풀등 안쪽으로)
      q.stepSim(75, 1 / 30, ['KeyS']); // 2.5초 화면 쪽으로
      const cam = q.sea.camera.position;
      return { base: q.camFollow.base, angle: p.plAngle, view: Math.atan2(p.pl.x - cam.x, p.pl.z - cam.z), mode: p.mode };
    });
    expect(r.mode).toBe('walk');
    expect(diff(r.angle, start.yaw + Math.PI), '몸은 처음과 반대쪽을 본다(도)').toBeLessThan(1);
    expect(diff(r.base, r.angle), '카메라 바탕 방향과 몸 방향의 차이(도)').toBeLessThan(2);
    expect(diff(r.view, r.angle), '카메라가 사람을 보는 방향과 몸 방향의 차이(도)').toBeLessThan(10);
  });

  test('E04 · 설정을 끄면 지금처럼: 걷기 카메라는 내릴 때 방향에 머문다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '계산은 화면 크기와 상관없으므로 한 환경에서 확인');
    test.setTimeout(150_000);
    await openGame(page);
    await page.locator('#bSettings').click();
    await page.locator('#tgFollow').click();
    await expect(page.locator('#tgFollow')).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings')).not.toHaveClass(/open/);
    const start = await landAndPause(page);
    const r = await walkForwardThenRight(page);
    expect(diff(r.base, start.yaw)).toBeLessThan(0.01);
    expect(diff(r.view, start.yaw), '카메라가 사람을 보는 방향(도)').toBeLessThan(3);
    expect(diff(r.end.angle, start.yaw - Math.PI / 2)).toBeLessThan(1); // 몸은 오른쪽을 보고 있다
  });

  test('E05 · 걷기: 화면을 끌어 돌려 본 쪽으로 걸으면 카메라는 그대로 있고, 그쪽으로 곧게 간다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '계산은 화면 크기와 상관없으므로 한 환경에서 확인');
    test.setTimeout(150_000);
    await openGame(page);
    const start = await landAndPause(page);
    const r = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      q.input.camYaw = 1.0; // 화면을 끈 것처럼(약 57°)
      q.input.lookMoves++;
      q.stepSim(1, 1 / 30);
      const dragged = { base: q.camFollow.base, look: q.input.camYaw };
      q.stepSim(60, 1 / 30); // 2초 서 있기
      const still = q.camFollow.base;
      const x0 = p.pl.x;
      const z0 = p.pl.z;
      q.stepSim(90, 1 / 30, ['KeyW']); // 3초 앞으로
      q.stepSim(30, 1 / 30);
      const cam = q.sea.camera.position;
      return { dragged, still, base: q.camFollow.base, dir: Math.atan2(p.pl.x - x0, p.pl.z - z0), dist: Math.hypot(p.pl.x - x0, p.pl.z - z0), view: Math.atan2(p.pl.x - cam.x, p.pl.z - cam.z) };
    });
    expect(diff(r.dragged.base, start.yaw + 1.0)).toBeLessThan(0.01);
    expect(r.dragged.look).toBe(0);
    expect(diff(r.still, r.dragged.base)).toBeLessThan(0.01);
    expect(r.dist).toBeGreaterThan(7);
    expect(diff(r.dir, r.dragged.base), '걸은 방향과 끌어서 본 방향의 차이(도)').toBeLessThan(1);
    expect(diff(r.base, r.dragged.base), '걸은 뒤 카메라 방향의 변화(도)').toBeLessThan(0.5);
    expect(diff(r.view, r.dragged.base), '카메라가 사람을 보는 방향(도)').toBeLessThan(3);
  });

  test('E06 · 둘러본 화면은 배가 움직이면 끈 뒤 1.5초가 지나 뒤로 돌아오고, 배가 멈춰 있으면 그대로다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '계산은 화면 크기와 상관없으므로 한 환경에서 확인');
    test.setTimeout(120_000);
    await openGame(page);
    const r = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      q.pause();
      q.setT(1.13);
      q.play.refresh();
      if (q.settings.value.lever) throw new Error('E06은 기본 조종 시험');
      // 바다 깊이가 충분한 직진 항로를 찾아 얕은 물 반동이 없는 조건을 만든다.
      let origin: { x: number; z: number; h: number } | undefined;
      outer: for (let x = -1000; x <= 1000; x += 50) for (let z = -1000; z <= 1000; z += 50) {
        let clear = true;
        for (let d = -50; d <= 210; d += 2) if (q.play.depthAt(x, z + d) < 2) { clear = false; break; }
        if (clear) { origin = { x, z, h: 0 }; break outer; }
      }
      if (!origin) throw new Error('깊은 시험 해역 없음');
      q.play.reset(origin);
      q.sync();
      q.stepSim(1, 1/30);
      // 화면을 끈 것처럼: 둘러본 각도 1.2(약 69°)
      q.input.camYaw = 1.2;
      q.input.lookMoves++;
      q.stepSim(150, 1 / 30); // 5초 멈춰 있기
      const still = q.input.camYaw;
      q.input.lookMoves++;
      q.stepSim(42, 1 / 30, ['KeyW']); // 1.4초
      const early = q.input.camYaw;
      q.stepSim(150, 1 / 30, ['KeyW']); // 5초 더
      const first = { still, early, end: q.input.camYaw, v: q.play.boat.v };
      q.play.reset(origin);
      q.input.camYaw = 1.2;
      q.input.lookMoves++;
      q.stepSim(150, 1 / 30);
      const still2 = q.input.camYaw;
      let firstMoving: { before: number; after: number; v: number } | undefined;
      for (let i = 0; i < 60; i++) {
        const before = q.input.camYaw;
        q.stepSim(1, 1 / 30, ['KeyW']);
        if (q.play.boat.v > 0.3) {
          firstMoving = { before, after: q.input.camYaw, v: q.play.boat.v };
          break;
        }
      }
      return { ...first, still2, firstMoving };
    });
    expect(r.still).toBe(1.2);
    expect(r.early).toBe(1.2);
    expect(r.v).toBeGreaterThan(0.3);
    expect(r.end).toBe(0);
    expect(r.still2).toBe(1.2);
    expect(r.firstMoving).toBeDefined();
    expect(r.firstMoving!.before).toBe(1.2);
    expect(r.firstMoving!.after).toBeLessThan(1.2);
  });
});

/** 브라우저 안의 실제 해역·세션·물리 계산을 공유한다. 보조 통로의 시계/모드만 고정한다. */
async function boatAndPause(page: Page): Promise<void> {
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.pause();
    q.clock.comp = 0;
    q.play.refresh();
    for (let x = -1000; x <= 1000; x += 50) for (let z = -1000; z <= 1000; z += 50) {
      let clear = true;
      for (let d = -50; d <= 210; d += 2) if (q.play.depthAt(x, z + d) < 2) { clear = false; break; }
      if (!clear) continue;
      q.play.reset({ x, z, h: 0 });
      q.sync();
      q.stepSim(1, 1/30);
      return;
    }
    throw new Error('깊은 시험 해역 없음');
  });
}

type Snapshot = {
  x: number; z: number; angle: number; base: number; turning: boolean; locked: boolean;
  pending: boolean; look: number; pitch: number; t: number; view: number; y: number; v: number;
  input: { x: number; y: number }; calm: boolean; lookMoves: number; mode: string; lever: number;
};

async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play, c = q.sea.camera.position;
    const a = p.mode === 'walk' ? p.pl : p.boat;
    return {
      x: a.x, z: a.z, angle: p.mode === 'walk' ? p.plAngle : p.boat.h,
      base: q.camFollow.base, turning: q.camFollow.turning, locked: q.camFollow.locked,
      pending: q.camFollow.lookPending, look: q.input.camYaw, pitch: q.input.camPitch, t: q.clock.t,
      view: Math.atan2(a.x - c.x, a.z - c.z), y: c.y, v: p.boat.v, input: q.input.read(),
      calm: q.calmState().actors, lookMoves: q.input.lookMoves, mode: p.mode, lever: q.lever.step,
    };
  });
}

async function sim(page: Page, n: number, keys: string[] = []): Promise<Snapshot> {
  await page.evaluate(({ n, keys }) => {
    const q = window.__iiv as unknown as Iiv;
    q.stepSim(n, 1 / 30, keys);
  }, { n, keys });
  return snapshot(page);
}

test.describe('카메라 통합 회귀', () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(({ page }) => { errors.set(page, watchErrors(page)); });
  test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });

  test('G02·G03 레버 조종, 하선·승선, 중립과 걷기 입력 및 카메라 복귀', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '실제 키보드와 계산 결합');
    test.setTimeout(150_000);
    await openGame(page);
    await page.locator('#bSettings').click();
    await page.locator('#tgLever').click();
    await page.locator('#settings [data-close]').click();
    await boatAndPause(page);
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.input.camYaw = 1.2;
      q.input.lookMoves++;
    });
    // stepSim 키 집합 주입이 아니라 실제 키 이벤트로 레버를 제어한다.
    await page.keyboard.down('KeyW');
    expect((await snapshot(page)).lever).toBe(1);
    await page.keyboard.down('KeyW');
    expect((await snapshot(page)).lever).toBe(1);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyW');
    expect((await snapshot(page)).lever).toBe(2);
    const early = await sim(page, 42);
    expect(early.v).toBeGreaterThan(.3);
    expect(early.look).toBe(1.2);
    await page.keyboard.press('KeyX');
    expect((await snapshot(page)).lever).toBe(0);
    const coasting = await sim(page, 15);
    expect(coasting.v).toBeGreaterThan(.3);
    expect(coasting.look).toBeLessThan(1.2); // 중립 관성으로 움직여도 복귀한다.
    await page.locator('#lever [data-v="2"]').click();
    const moving = await sim(page, 150);
    expect(moving.look).toBe(0);
    expect(moving.v).toBeGreaterThan(.3);
    await page.keyboard.press('KeyX');

    // 실제 하선 판정 경로. 레버 모드가 켜져 있어도 걷기의 W 입력을 가리지 않는다.
    await landAndPause(page);
    const start = await snapshot(page);
    await page.keyboard.down('KeyW');
    expect((await snapshot(page)).input.y).toBe(1);
    await page.keyboard.up('KeyW');
    const end = await sim(page, 45, ['KeyW']);
    expect(Math.hypot(end.x-start.x, end.z-start.z)).toBeGreaterThan(2);
    expect(diff(end.angle, end.base)).toBeLessThan(1);

    const board = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      const old = { x: p.pl.x, z: p.pl.z };
      const dx = p.boat.x-old.x, dz = p.boat.z-old.z, d = Math.hypot(dx,dz) || 1;
      for (let s=0; s<d; s+=.25) {
        const x=old.x+dx*s/d, z=old.z+dz*s/d;
        if (p.depthAt(x,z)>0.32) break;
        p.pl.x=x; p.pl.z=z;
        if (p.evalAct()==='board') { q.sync(); return true; }
      }
      Object.assign(p.pl,old);
      return false;
    });
    expect(board).toBe(true);
    await page.locator('#act').click();
    await sim(page, 2);
    const back = await snapshot(page);
    expect(back.mode).toBe('boat');
    expect(back.lever).toBe(0);
    expect(back.locked).toBe(false);
    expect(back.look).toBe(0);
  });

  test('G04·G06·G07·G08 시작 방향 재설정, 롤북·검색 정지, 시트, 끄기, 높이 보기와 피치', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '시계·카메라 결정적 프레임 시험');
    // GPU가 없는 시험 환경에서는 장면 초기화와 실제 클릭이 오래 걸릴 수 있다.
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 360_000 : 150_000);
    await openGame(page);
    await landAndPause(page);
    await sim(page, 60, ['KeyW']);
    const mid = await sim(page, 18, ['KeyD']);
    expect(mid.turning).toBe(true);

    for (const [open, close] of [['#bRollbook','#rbClose'], ['#bSearch','#searchClose']]) {
      await page.locator(open).click();
      await expect(page.locator(close)).toBeVisible();
      await page.evaluate(() => { (window.__iiv as unknown as Iiv).clock.comp = 60; });
      const prior = await snapshot(page);
      expect(await sim(page, 120, ['KeyA'])).toEqual(prior);
      await page.locator(close).click();
      await page.evaluate(() => { (window.__iiv as unknown as Iiv).clock.comp = 0; });
    }
    // 해도는 기존 규칙대로 게임 전체를 중단하지 않고 입력만 가린다.
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    const finished = await sim(page, 90, ['KeyA']);
    expect(finished.x).toBe(mid.x);
    expect(finished.z).toBe(mid.z);
    expect(finished.turning).toBe(false);
    expect(finished.locked).toBe(false);
    expect(diff(finished.base, mid.angle)).toBeLessThan(1);
    await page.locator('#seaMap [data-close]').click();

    const second = await sim(page, 18, ['KeyA']);
    expect(second.turning).toBe(true);
    await page.locator('#bSettings').click();
    await page.locator('#tgFollow').click();
    const stopped = await sim(page, 90);
    expect(stopped.base).toBe(second.base);
    expect(stopped.turning).toBe(false);
    await page.locator('#tgFollow').click();
    await page.locator('#settings [data-close]').click();
    const direct = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.play.pl.yaw += .7;
      q.play.plAngle = q.play.pl.yaw;
      q.stepSim(1,1/30);
      return { base:q.camFollow.base, yaw:q.play.pl.yaw };
    });
    expect(diff(direct.base,direct.yaw)).toBeLessThan(.001);
    await page.evaluate(() => { (window.__iiv as unknown as Iiv).input.camPitch = .2; });
    const near = await sim(page,60);
    await page.keyboard.press('KeyV');
    const high = await sim(page,60);
    expect(high.y).toBeGreaterThan(near.y+5);
    expect(high.pitch).toBe(.2);
    expect(diff(high.base, near.base)).toBeLessThan(.001);
    await page.keyboard.press('KeyV');
    const near2 = await sim(page,60);
    expect(near2.y).toBeLessThan(high.y-5);
    expect(near2.pitch).toBe(.2);
  });

  test('G05 관측 사진, 가득 참 확인창, 시간 건너뛰기 중 자동 회전 정지', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '실제 사진 흐름·시계와 계산 결합');
    test.setTimeout(180_000);
    await openGame(page);
    await boatAndPause(page);

    // 관측 사진을 열기 직전에는 이미 되돌아올 준비가 끝난 상태.
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const spot = q.obsSpots[0];
      const t = q.nextExtreme(q.clock.t, 'low');
      if (!spot || t === null) throw new Error('관측 지점 또는 썰물 없음');
      q.setT(t);
      Object.assign(q.play.boat, {x:spot.x,z:spot.z,v:0,grounded:false,anchored:false,push:null});
      q.play.refresh();
      q.input.camYaw = 1.2;
      q.input.lookMoves++;
      q.stepSim(90, 1/30);
      q.sync();
    });
    await expect(page.locator('#shotl')).toHaveText('관측 사진');
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      // 시야를 돌릴 수 있는 관성 상태를 재현하되 실제 사진기의 잠금을 사용한다.
      q.play.boat.v = 4;
    });
    expect((await sim(page, 15, ['KeyA'])).look).toBe(1.2);
    await page.locator('#fClose').click();

    // 실제 Journal API로 60장 한도 준비. 테스트 브라우저의 독립 저장소만 사용한다.
    await page.evaluate(async () => {
      const q = window.__iiv as unknown as Iiv;
      for(let i=0;i<60;i++) await q.journal.addPhoto({
        vp:'',slot:'free',blob:new Blob([new Uint8Array(8)],{type:'image/jpeg'}),clock:'12:00',level:0,t:i,
      });
    });
    await boatAndPause(page);
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.input.camYaw=1.2; q.input.lookMoves++;
      q.stepSim(90,1/30); q.sync();
    });
    await expect(page.locator('#shotl')).toHaveText('사진');
    await page.locator('#shot').click();
    await expect(page.locator('#photoFull')).toHaveClass(/on/);
    await page.evaluate(() => { (window.__iiv as unknown as Iiv).play.boat.v=4; });
    expect((await sim(page,15,['KeyA'])).look).toBe(1.2);
    await page.locator('#pfNo').click();
    await expect(page.locator('#photoFull')).not.toHaveClass(/on/);

    await boatAndPause(page);
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.input.camYaw=1.2; q.input.lookMoves++;
      q.stepSim(90,1/30);
      q.play.boat.v=4;
      q.clock.skipTo(q.clock.t+.5);
    });
    expect((await sim(page,15,['KeyA'])).look).toBe(1.2);
  });

  test('G09·G12 OS 동작 줄이기 회전 속도, 독립 설정 저장 네 조합', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '감속 수치와 저장 네 조합');
    // 소프트웨어 3D 환경에서는 네 번의 전체 장면 초기화가 오래 걸릴 수 있다.
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 900_000 : 180_000);
    await page.emulateMedia({ reducedMotion:'reduce' });
    await openGame(page);
    await page.locator('#bSettings').click();
    await expect(page.locator('#tgCalm')).toBeDisabled();
    await expect(page.locator('#tgFollow')).toBeEnabled();
    await page.locator('#settings [data-close]').click();
    await landAndPause(page);
    await sim(page,60,['KeyW']);
    const early = await sim(page,15,['KeyD']);
    expect(early.calm).toBe(true);
    expect(early.turning).toBe(false); // 0.5초에는 정상 0.3초 모드였다면 이미 시작
    const late = await sim(page,9,['KeyD']);
    expect(late.turning).toBe(true);
    expect(diff(late.base,early.base)).toBeLessThanOrEqual(75 * .3 + 1e-6);
    // 사용자 설정과 OS 설정 둘 다 켜져도 느려지는 효과를 중첩하지 않는다.
    await page.evaluate(() => { (window.__iiv as unknown as Iiv).settings.set({calm:true}); });
    expect((await snapshot(page)).calm).toBe(true);
    await page.locator('#bSettings').click();
    for (const [lever,camFollow] of [[true,true],[true,false],[false,false],[false,true]]) {
      for (const [selector,on] of [['#tgLever',lever],['#tgFollow',camFollow]] as const) {
        const tg=page.locator(selector);
        if ((await tg.getAttribute('aria-checked'))!==String(on)) await tg.click();
        await expect(tg).toHaveAttribute('aria-checked',String(on));
      }
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1') ?? '{}'));
      expect({lever:saved.lever,camFollow:saved.camFollow}).toEqual({lever,camFollow});
      // 글꼴 같은 외부 리소스의 load 대신 게임 준비 신호로 실제 초기화 완료를 판정한다.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready===true);
      await page.locator('#go').click();
      await page.locator('#bSettings').click();
      await expect(page.locator('#tgLever')).toHaveAttribute('aria-checked',String(lever));
      await expect(page.locator('#tgFollow')).toHaveAttribute('aria-checked',String(camFollow));
    }
  });

  test('G10 두 포인터로 걷고 끌 때 조작 방향도 함께 돌며 한 손의 해제·취소에 고착되지 않음', async ({ page, isMobile }) => {
    test.skip(!isMobile, '두 포인터 터치 시험');
    test.setTimeout(150_000);
    await openGame(page);
    await landAndPause(page);
    await sim(page, 60, ['KeyW']);
    const box=(await page.locator('#stick').boundingBox())!;
    // HUD를 피한 화면 중앙의 실제 캔버스와 스틱으로 터치 이벤트를 보낸다.
    const cx=box.x+box.width/2, cy=box.y+box.height/2;
    const canvas = (await page.locator('#view').boundingBox())!;
    // CSS safe area와 HUD 크기 차이를 피하고 실제 캔버스에 닿는 50px 드래그 구간을 찾는다.
    const candidate = await page.evaluate(({ x,y,width,height }) => {
      for (const ry of [.5,.6,.4,.7,.3]) for (const rx of [.45,.52,.35,.25,.6]) {
        const px=x+width*rx, py=y+height*ry;
        if (document.elementFromPoint(px,py)?.id === 'view' &&
            document.elementFromPoint(px+50,py+15)?.id === 'view') return { x:px,y:py };
      }
      return null;
    }, canvas);
    expect(candidate, 'HUD를 피한 캔버스 드래그 구간').not.toBeNull();
    const dragX=candidate!.x, dragY=candidate!.y;
    await page.evaluate(() => {
      const trace: unknown[] = [];
      (window as unknown as { __touchTrace: unknown[] }).__touchTrace = trace;
      for (const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture']) window.addEventListener(type,(e) => {
        const p=e as PointerEvent;
        trace.push([e.type,p.pointerId,p.clientX,p.clientY,(p.target as Element).id]);
      },true);
    });
    const cdp=await page.context().newCDPSession(page);
    const send=(type:'touchStart'|'touchMove'|'touchEnd'|'touchCancel',touchPoints:{x:number;y:number;id:number}[]) =>
      cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const stick = {x:cx,y:cy-32,id:11};
    const finger = {x:dragX,y:dragY,id:22};
    await send('touchStart', [{x:cx,y:cy,id:11}]);
    await send('touchMove', [stick]);
    await expect.poll(async () => (await snapshot(page)).input.y).toBeGreaterThan(.3);
    const before = await sim(page,15);
    await send('touchStart',[stick,finger]);
    const movedFinger={x:finger.x+50,y:finger.y+15,id:22};
    await send('touchMove',[stick,movedFinger]);
    // CDP 응답 직후에는 포인터 이벤트가 브라우저의 다음 합성 프레임에 대기할 수 있다.
    try {
      await expect.poll(async () => (await snapshot(page)).lookMoves).toBeGreaterThan(before.lookMoves);
    } catch(e) {
      console.log('TOUCH TRACE',JSON.stringify(await page.evaluate(() => (window as unknown as {__touchTrace: unknown[]}).__touchTrace)));
      throw e;
    }
    const manual=await snapshot(page);
    expect(manual.look).toBeCloseTo(.3,4);
    const after=await sim(page,15);
    expect(diff(after.angle,before.angle+.3)).toBeLessThan(1);
    expect(diff(after.base,before.base+.3)).toBeLessThan(.01);
    expect(after.pitch).toBeCloseTo(.06,4);
    await send('touchEnd',[movedFinger]);
    expect((await snapshot(page)).input.y).toBeGreaterThan(.3);
    await sim(page,10);
    await send('touchCancel',[]);
    await expect.poll(async () => (await snapshot(page)).input).toEqual({x:0,y:0});
    const stop=await snapshot(page);
    const still=await sim(page,30);
    expect(still.x).toBe(stop.x);
    expect(still.z).toBe(stop.z);
    await cdp.detach();
  });
});
