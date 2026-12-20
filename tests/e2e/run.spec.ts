import { expect, test, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PlayInput } from '../../src/play/input';

// 달리기 상세 설계 v0.1 E01~E05. 현재 선착장 행동 캐시와 카메라 계산도 실제 경로로 통과한다.
type Iiv = {
  ready: boolean;
  assetsReady: Promise<unknown>;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number };
  bar: { x: number; z: number; crest: number } | null;
  input: PlayInput;
  sync: () => void;
  camFollow: { reset: (yaw: number) => void };
  personClip: () => string;
  pause: () => void;
  stepSim: (n: number, dt: number, keys?: string[]) => void;
  play: PlaySession;
};

const DT = 1 / 30;
const WET_MESSAGE = '물이 찬 곳에서는 달릴 수 없어요.';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => {
    if (r.url().startsWith('http://127.0.0.1:') && !r.failure()?.errorText.includes('ERR_ABORTED')) errors.push(r.url() + ': ' + r.failure()?.errorText);
  });
  page.on('response', (r) => {
    if (r.url().startsWith('http://127.0.0.1:') && r.status() >= 400) errors.push(r.url() + ': ' + r.status());
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '') || /Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

async function openGame(page: Page): Promise<void> {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window.__iiv as unknown as Iiv | undefined)?.ready === true);
  await page.evaluate(async () => {
    const q = window.__iiv as unknown as Iiv;
    q.pause(); // 실제 게임 계산은 stepSim, 불필요한 자동 WebGL 그리기만 멈춘다
    await q.assetsReady;
  });
  await expect(page.locator('#run')).toBeHidden();
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

/** 실제 썰물/지형에서 내리기 가능한 위치를 선택한다. 실제 버튼이 승하선까지 처리한다. */
async function atBar(page: Page, land: boolean): Promise<void> {
  const found = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const bar = q.bar;
    const low = q.nextExtreme(q.clock.t, 'low');
    if (!bar || low === null) throw new Error('풀등 또는 썰물 시각 없음');
    q.pause();
    q.clock.comp = 0;
    q.setT(low);
    p.refresh();
    for (let r = 40; r <= 500; r += 2) {
      for (let a = 0; a < 360; a += 15) {
        const x = bar.x + Math.cos(a * Math.PI / 180) * r;
        const z = bar.z + Math.sin(a * Math.PI / 180) * r;
        if (p.depthAt(x, z) < 0.8) continue;
        Object.assign(p.boat, { x, z, v: 0, h: Math.atan2(bar.x - x, bar.z - z), push: null, grounded: false, anchored: false });
        if (p.evalAct() === 'land') {
          q.sync(); // doAct는 화면에 표시한 행동과 실제 대상을 대조한다
          return true;
        }
      }
    }
    return false;
  });
  expect(found, '풀등 둘레에서 내리기 가능한 자리를 찾았다').toBe(true);
  if (land) await disembark(page);
  else expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('boat');
}

async function disembark(page: Page): Promise<void> {
  await expect(page.locator('#act')).toBeEnabled();
  await page.locator('#act').click();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.stepSim(6, 1 / 30); // 구조물 하선 후에도 0.18초 전환을 마친 뒤 시험
    q.sync();
  });
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('walk');
}

/** 해변 하선 직후 승선 안내가 남아 있을 수 있으므로 조금 더 안쪽으로 정상 보행한다. */
async function walkInland(page: Page): Promise<void> {
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const bar = q.bar!;
    p.pl.yaw = Math.atan2(bar.x - p.pl.x, bar.z - p.pl.z);
    q.input.camYaw = 0;
    q.camFollow.reset(p.pl.yaw);
    // 수심·실제 보행과 현재 행동 대상 확인. 좌표로 보행 모드를 강제로 설정하지 않는다.
    for (let i = 0; i < 8; i++) {
      if (p.evalAct() === null && Array.from({length: 21}, (_, d) =>
        p.walkDepthAt(p.pl.x + Math.sin(p.pl.yaw) * d, p.pl.z + Math.cos(p.pl.yaw) * d) <= 0.15).every(Boolean)) {
        q.sync();
        return true;
      }
      q.stepSim(30, 1 / 30, ['KeyW']);
    }
    q.sync();
    return false;
  });
  expect(r, '승선 행동 대상 밖에 20m 마른 동선을 확보했다').toBe(true);
}

function walkFor(page: Page, n: number, keys: string[]): Promise<number> {
  return page.evaluate(([frames, codes, dt]) => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    const { x, z } = p.pl;
    q.stepSim(frames, dt, codes);
    q.sync();
    return Math.hypot(p.pl.x - x, p.pl.z - z);
  }, [n, keys, DT] as const);
}

function inputState(page: Page) {
  return page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { running: q.input.running, axes: q.input.read(), keys: [...q.input.keys] };
  });
}

function assertWalkingDistance(distance: number) {
  expect(distance).toBeGreaterThan(2.7);
  expect(distance).toBeLessThan(2.9);
}
function assertRunDistance(distance: number) {
  expect(distance).toBeGreaterThan(5.1);
  expect(distance).toBeLessThan(5.6);
}

test.describe('달리기', () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(({ page }) => { errors.set(page, watchErrors(page)); });
  test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });
  test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 300_000 : 150_000);

  test('E01 · 컴퓨터: 양쪽 Shift, 실제 키 해제, 두 배 속도와 Run·Walk 동작', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '키보드 시험');
    await openGame(page);
    await expect(page.locator('#keys')).toContainText('Shift 달리기');
    await atBar(page, true);
    await walkInland(page);
    await expect(page.locator('#run')).toBeHidden();
    // stepSim은 keys를 직접 채운 뒤 비우므로, 실제 keydown·keyup 시험은 별도로 한다.
    try {
      await page.keyboard.down('ArrowUp');
      await page.keyboard.down('ShiftLeft');
      await page.keyboard.down('ShiftRight');
      expect(await inputState(page)).toMatchObject({ running: true, axes: { x: 0, y: 1 } });
      await page.keyboard.up('ShiftLeft');
      expect(await inputState(page)).toMatchObject({ running: true, axes: { x: 0, y: 1 } });
      await page.keyboard.up('ShiftRight');
      const released = await inputState(page);
      expect(released.running).toBe(false);
      expect(released.axes).toEqual({ x: 0, y: 1 });
      expect(released.keys).toContain('ArrowUp');
    } finally {
      await page.keyboard.up('ShiftLeft');
      await page.keyboard.up('ShiftRight');
      await page.keyboard.up('ArrowUp');
    }
    assertWalkingDistance(await walkFor(page, 30, ['KeyW']));
    assertRunDistance(await walkFor(page, 30, ['ShiftLeft', 'KeyW']));
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).personClip())).toBe('Run');
    await expect(page.locator('#act')).toHaveText('달리는 중');
    const again = await walkFor(page, 30, ['KeyW']);
    expect(again).toBeGreaterThan(2.7);
    expect(again).toBeLessThan(3.3);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).personClip())).toBe('Walk');
    await expect(page.locator('#act')).toHaveText('걷는 중');
    assertWalkingDistance(await walkFor(page, 30, ['KeyW']));
  });

  test('E02 · 물 0.2~0.24m에서 달리기 대신 물 건너기, 첫 안내', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '키보드 시험');
    await openGame(page);
    await atBar(page, true);
    const r = await page.evaluate((D) => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      const bar = q.bar!;
      for (let a = 0; a < 360; a += 10) {
        const c = Math.cos(a * Math.PI / 180);
        const s = Math.sin(a * Math.PI / 180);
        for (let rr = 20; rr < 800; rr += 0.5) {
          const x = bar.x + c * rr, z = bar.z + s * rr;
          const d = p.depthAt(x, z);
          if (d > 0.24) break;
          if (d >= 0.2 && p.depthAt(x - c * 0.3, z - s * 0.3) > 0.15) {
            Object.assign(p.pl, { x, z, yaw: Math.atan2(-c, -s) });
            q.input.camYaw = 0;
            q.camFollow.reset(p.pl.yaw);
            q.stepSim(1, D);
            if (p.walkSupport.kind !== 'ground' || p.walkDepthAt(x, z) <= 0.15) continue;
            q.stepSim(6, D, ['ShiftLeft', 'KeyW']);
            q.sync();
            return { depth: d, dist: Math.hypot(p.pl.x - x, p.pl.z - z), clip: q.personClip() };
          }
        }
      }
      return null;
    }, DT);
    expect(r, '0.2~0.24 m의 젖은 지면').not.toBeNull();
    expect(r!.dist, '0.2초 동안 이동한 거리').toBeGreaterThan(0.23);
    expect(r!.dist).toBeLessThan(0.3);
    expect(r!.clip).toBe('Wade');
    await expect(page.locator('#toast')).toContainText(WET_MESSAGE);
  });

  test('E03 · 설정 저장, 실제 Shift를 한 번씩 눌러 켜고 끄기', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '키보드 시험');
    await openGame(page);
    await page.locator('#bSettings').click();
    await page.locator('#tgRun').click();
    await expect(page.locator('#tgRun')).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1') ?? 'null')?.runToggle)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings')).not.toHaveClass(/open/);
    // 배에서 선택해 둔 토글도 실제 하선하면 풀려야 한다.
    await atBar(page, false);
    await page.keyboard.press('Shift');
    expect((await inputState(page)).running).toBe(true);
    await disembark(page);
    expect((await inputState(page)).running).toBe(false);
    await walkInland(page);
    await page.keyboard.press('Shift');
    expect((await inputState(page)).running).toBe(true);
    assertRunDistance(await walkFor(page, 30, ['KeyW']));
    await page.keyboard.press('Shift');
    expect((await inputState(page)).running).toBe(false);
    await walkFor(page, 15, ['KeyW']);
    assertWalkingDistance(await walkFor(page, 30, ['KeyW']));
    await page.keyboard.press('Shift');
    expect((await inputState(page)).running).toBe(true);
    // reload는 조작 방식만 복원하고 세션에서 켜 둔 선택은 복원하지 않는다.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window.__iiv as unknown as Iiv | undefined)?.ready === true);
    await page.evaluate(() => (window.__iiv as unknown as Iiv).pause());
    expect((await inputState(page)).running).toBe(false);
    await page.locator('#go').click();
    await page.locator('#bSettings').click();
    await expect(page.locator('#tgRun')).toHaveAttribute('aria-checked', 'true');
  });

  test('E04 · 폰: 걷기에서만 보이고 두 손가락 입력이 독립적이며 취소와 토글이 정상', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', '손가락 기기 시험');
    await openGame(page);
    await atBar(page, false);
    const run = page.locator('#run');
    const stick = page.locator('#stick');
    await expect(run).toBeHidden();
    await disembark(page);
    const landed = await page.evaluate(() => {
      const { play } = window.__iiv as unknown as Iiv;
      return { x: play.pl.x, z: play.pl.z, yaw: play.pl.yaw };
    });
    await walkInland(page);
    await expect(run).toBeVisible();
    await expect(run).toHaveAccessibleName('달리기(누르는 동안)');
    expect(await run.getAttribute('aria-pressed')).toBeNull();
    const b = (await stick.boundingBox())!;
    const joystick = { pointerId: 3, pointerType: 'touch', isPrimary: true, bubbles: true, button: 0, clientX: b.x + b.width / 2, clientY: b.y };
    const finger = { pointerId: 7, pointerType: 'touch', isPrimary: false, bubbles: true, button: 0 };
    await stick.dispatchEvent('pointerdown', joystick);
    expect((await inputState(page)).axes.y).toBeCloseTo(1);
    await run.dispatchEvent('pointerdown', finger);
    expect((await inputState(page)).running).toBe(true);
    await run.dispatchEvent('pointerup', { ...finger, pointerId: 9 });
    expect((await inputState(page)).running).toBe(true);
    assertRunDistance(await walkFor(page, 30, []));
    await expect(run).toHaveClass(/\bon\b/);
    await run.dispatchEvent('pointerup', finger);
    expect(await inputState(page)).toMatchObject({ running: false, axes: { x: 0, y: 1 } });
    await walkFor(page, 15, []);
    assertWalkingDistance(await walkFor(page, 30, []));
    await expect(run).not.toHaveClass(/\bon\b/);

    // 달리기 단추만 남으면 제자리에 서고, 포획 상실·취소는 자기 id만 해제한다.
    await run.dispatchEvent('pointerdown', finger);
    await stick.dispatchEvent('pointerup', joystick);
    expect(await inputState(page)).toMatchObject({ running: true, axes: { x: 0, y: 0 } });
    expect(await walkFor(page, 10, [])).toBeCloseTo(0, 8);
    await run.dispatchEvent('lostpointercapture', finger);
    expect((await inputState(page)).running).toBe(false);
    await run.dispatchEvent('pointerdown', finger);
    await run.dispatchEvent('pointercancel', finger);
    expect((await inputState(page)).running).toBe(false);
    await run.dispatchEvent('pointerdown', finger);
    await page.locator('#bSettings').click();
    expect((await inputState(page)).running).toBe(false);
    await page.locator('#tgRun').click();
    await page.keyboard.press('Escape');
    await expect(run).toHaveAccessibleName('달리기(누르면 켜고 끄기)');
    await expect(run).toHaveAttribute('aria-pressed', 'false');
    await run.dispatchEvent('pointerdown', finger);
    await run.dispatchEvent('pointerup', finger);
    // 실제 포인터 click은 두 번째 전환을 만들지 않는다.
    await run.dispatchEvent('click', { detail: 1, bubbles: true });
    expect((await inputState(page)).running).toBe(true);
    await walkFor(page, 1, []);
    await expect(run).toHaveAttribute('aria-pressed', 'true');
    await run.dispatchEvent('pointerdown', finger);
    await run.dispatchEvent('pointerup', finger);
    expect((await inputState(page)).running).toBe(false);
    await walkFor(page, 1, []);
    await expect(run).toHaveAttribute('aria-pressed', 'false');
    // 키보드 보조 조작: 기존 사진 단추에서 실제 Tab으로 달리기 단추에 접근한다.
    // Enter와 Space의 native click.detail=0 활성화가 각각 한 번만 전환되는지 확인한다.
    await page.locator('#shot').focus();
    for (let tab = 0; tab < 4; tab++) {
      await page.keyboard.press('Tab');
      if (await run.evaluate(el => el === document.activeElement)) break;
    }
    await expect(run).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await inputState(page)).running).toBe(true);
    await walkFor(page, 1, []);
    await expect(run).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    expect((await inputState(page)).running).toBe(false);
    await walkFor(page, 1, []);
    await expect(run).toHaveAttribute('aria-pressed', 'false');

    // 하선 좌표가 계류 이동 후에도 승선 조건을 충족한다는 보장은 없다.
    // 배 쪽 물가에서 실제 승선 판정에 맞는 재현 위치를 찾은 뒤 실제 버튼으로 처리한다.
    const canBoard = await page.evaluate((land) => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      const old = { ...p.pl };
      for (const origin of [old, land]) {
        const dx = p.boat.x - origin.x, dz = p.boat.z - origin.z;
        const distance = Math.hypot(dx, dz) || 1;
        for (let s = 0; s < distance; s += 0.25) {
          const x = origin.x + dx * s / distance, z = origin.z + dz * s / distance;
          if (p.depthAt(x, z) >= 0.32) break;
          Object.assign(p.pl, { x, z, yaw: Math.atan2(dx, dz) });
          if (p.evalAct() === 'board') {
            q.camFollow.reset(p.pl.yaw);
            q.sync();
            return true;
          }
        }
      }
      Object.assign(p.pl, old);
      q.sync();
      return false;
    }, landed);
    expect(canBoard, '배 쪽 물가의 실제 승선 가능 지점').toBe(true);
    await run.dispatchEvent('pointerdown', finger);
    await run.dispatchEvent('pointerup', finger);
    expect((await inputState(page)).running).toBe(true);
    await page.locator('#act').click();
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.stepSim(6, 1 / 30);
      q.sync();
    });
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.mode)).toBe('boat');
    expect((await inputState(page)).running).toBe(false);
    await expect(run).toBeHidden();
    await atBar(page, true);
    expect((await inputState(page)).running).toBe(false);
    await expect(run).toBeVisible();
    await expect(run).toHaveAttribute('aria-pressed', 'false');
  });

  test('E05 · 폰: 세로·가로·400px 경계·큰 글자에서 단추와 실제 클릭 영역이 겹치지 않음', async ({ page }, info) => {
    test.skip(!info.project.name.startsWith('phone'), '손가락 기기 시험');
    await openGame(page);
    await atBar(page, true);
    // phone-landscape에서도 기본 기기 크기를 먼저 확인한다.
    const sizes = info.project.name === 'phone'
      ? [null, { width: 360, height: 740 }, { width: 320, height: 640 }, { width: 390, height: 844 }, { width: 400, height: 740 }, { width: 401, height: 740 }]
      : [null];
    for (const big of [false, true]) {
      if (big) {
        await page.locator('#bSettings').click();
        await page.locator('#tgBig').click();
        await page.keyboard.press('Escape');
      }
      for (const size of sizes) {
        if (size) await page.setViewportSize(size);
        await page.evaluate(() => {
          const q = window.__iiv as unknown as Iiv;
          q.stepSim(1, 1 / 30);
          q.sync();
        });
        await expect(page.locator('#run')).toBeVisible();
        const geometry = await page.evaluate(() => {
          const visible = (e: Element) => {
            const style = getComputedStyle(e), r = e.getBoundingClientRect();
            return style.display !== 'none' && style.visibility === 'visible' && r.width > 0 && r.height > 0;
          };
          const boxes = Array.from(document.querySelectorAll('#run, #stick, #act, #shot, #viewb, #form, #lever, #pierHud, .ijak-context')).filter(visible).map(e => {
            const r = e.getBoundingClientRect();
            return { id: e.id || e.className, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
          });
          const btn = document.querySelector('#run')!;
          const r = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { boxes, hit: !!hit && btn.contains(hit), width: innerWidth, height: innerHeight };
        });
        const btn = geometry.boxes.find(b => b.id === 'run')!;
        const act = geometry.boxes.find(b => b.id === 'act')!;
        const label = geometry.width + '×' + geometry.height + (big ? ' 큰 글자' : '');
        for (const o of geometry.boxes.filter(b => b.id !== 'run')) {
          const hit = btn.l < o.r && o.l < btn.r && btn.t < o.b && o.t < btn.b;
          expect(hit, label + ' · run과 ' + o.id + ' 겹치지 않음').toBe(false);
        }
        expect(btn.w).toBeGreaterThanOrEqual(64);
        expect(btn.h).toBeGreaterThanOrEqual(64);
        expect(btn.l).toBeGreaterThanOrEqual(0);
        expect(btn.t).toBeGreaterThanOrEqual(0);
        expect(btn.r).toBeLessThanOrEqual(geometry.width);
        expect(btn.b).toBeLessThanOrEqual(geometry.height);
        if (geometry.width <= 400 && geometry.height > geometry.width) expect(btn.b).toBeLessThanOrEqual(act.t);
        else expect(btn.r).toBeLessThanOrEqual(act.l);
        expect(geometry.hit, label + ' 실제 히트 영역').toBe(true);
        // 실제 클릭 가능 여부. 눌렀다 놓으면 기본 달리기는 해제되어야 한다.
        await page.locator('#run').tap();
        expect((await inputState(page)).running).toBe(false);
      }
    }
  });
});
