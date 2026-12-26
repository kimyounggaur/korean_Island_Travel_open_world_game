import { expect, test, type Page } from '@playwright/test';

// 5·6단계: 배 조종, 얕은 곳, 내리기·걷기, 물이 돌아온다는 경고, 물때 놓침.
// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 자리와 시간을 정해 놓고 흐름을 따라간다.
type Act = 'land' | 'board' | 'push' | null;
type Iiv = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  heightAt: (x: number, z: number) => number;
  clock: { t: number; comp: number; skipping: boolean };
  bar: { x: number; z: number; crest: number } | null;
  startPose: { x: number; z: number; h: number };
  sync: () => void;
  stamps: { all: () => { id: string; title: string }[] };
  input: { camYaw: number; camPitch: number };
  play: {
    mode: 'boat' | 'walk';
    missedOpen: boolean;
    lv: number;
    boat: { x: number; z: number; h: number; v: number; grounded: boolean; anchored: boolean; push: unknown };
    pl: { x: number; z: number; yaw: number };
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    evalAct: () => Act;
    doAct: () => Act;
  };
};

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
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

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

/** 시간을 멈추고 t로 옮긴다 */
async function freezeAt(page: Page, t: number): Promise<void> {
  await page.evaluate((tt) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.setT(tt);
    q.play.refresh();
  }, t);
}

/** 풀등 둘레에서 배가 뜨고(깊이 0.8 m 이상) '내리기'가 되는 자리를 찾는다. 시간은 이미 정해져 있어야 한다. */
function findLanding(): { x: number; z: number; h: number } | null {
  const q = window.__iiv as unknown as Iiv;
  const p = q.play;
  const bar = q.bar!;
  p.refresh();
  for (let r = 40; r <= 500; r += 2) {
    for (let a = 0; a < 360; a += 15) {
      const rad = (a * Math.PI) / 180;
      const x = bar.x + Math.cos(rad) * r;
      const z = bar.z + Math.sin(rad) * r;
      if (p.depthAt(x, z) < 0.8) continue;
      p.boat.x = x;
      p.boat.z = z;
      p.boat.v = 0;
      p.boat.h = Math.atan2(bar.x - x, bar.z - z);
      p.boat.push = null;
      if (p.evalAct() === 'land') return { x, z, h: p.boat.h };
    }
  }
  return null;
}

test('시작하면 배가 시작 자리에 있고, 조작 버튼이 보인다', async ({ page, isMobile }, info) => {
  const errors = watchErrors(page);
  await openGame(page);
  await expect(page.locator('#act')).toBeVisible();
  await expect(page.locator('#act')).toBeDisabled();
  await expect(page.locator('#act')).toHaveText('배 타는 중');
  await expect(page.locator('#viewl')).toHaveText('높이 보기');
  const s = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { mode: q.play.mode, x: q.play.boat.x, z: q.play.boat.z, start: q.startPose, grounded: q.play.boat.grounded };
  });
  expect(s.mode).toBe('boat');
  expect(Math.hypot(s.x - s.start.x, s.z - s.start.z)).toBeLessThan(1);
  expect(s.grounded).toBe(false);
  await page.waitForTimeout(800);
  await shot(page, `play-start-${info.project.name}`);
  if (isMobile) {
    // 폰 세로·폰 가로: 손가락 조이스틱이 보이고 키보드 안내는 감춘다
    await expect(page.locator('#stick')).toBeVisible();
    await expect(page.locator('#keys')).toBeHidden();
  } else {
    await expect(page.locator('#keys')).toBeVisible();
    await expect(page.locator('#stick')).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('W를 누르면 배가 나아가고, 화면을 끌면 둘러본다 (컴퓨터)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '키보드와 마우스 시험');
  await openGame(page);
  await freezeAt(page, 1.13);
  const before = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { x: q.play.boat.x, z: q.play.boat.z };
  });
  await page.keyboard.down('KeyW');
  try {
    await page.waitForTimeout(2500);
    // A software-rendered frame can take longer than the fixed key hold.
    // Keep real input active until actual movement is observed, as in the phone test.
    // Hardware timing, distance and velocity acceptance criteria stay unchanged.
    if (process.env.PW_SWIFTSHADER === '1') {
      await expect.poll(async () => {
        const at = await page.evaluate(() => {
          const b = (window.__iiv as unknown as Iiv).play.boat;
          return { x: b.x, z: b.z };
        });
        return Math.hypot(at.x - before.x, at.z - before.z);
      }, { timeout: 120_000 }).toBeGreaterThan(0.2);
    }
  } finally {
    await page.keyboard.up('KeyW');
  }
  const after = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { x: q.play.boat.x, z: q.play.boat.z, v: q.play.boat.v };
  });
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.2);
  expect(after.v).toBeGreaterThan(0);

  // 화면 끌기: 오른쪽으로 끌면 둘러보는 각도가 바뀐다
  await page.mouse.move(400, 300);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(400 + i * 12, 300 + i * 4);
  await page.mouse.up();
  const cam = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { yaw: q.input.camYaw, pitch: q.input.camPitch };
  });
  expect(cam.yaw).toBeGreaterThan(0.3);
  expect(cam.pitch).toBeGreaterThan(0);

  // V: 시점 바꾸기
  await page.keyboard.press('KeyV');
  await expect(page.locator('#viewl')).toHaveText('가까이 보기');
  await page.locator('#viewb').click();
  await expect(page.locator('#viewl')).toHaveText('높이 보기');
});

test('조이스틱을 위로 밀면 배가 나아간다 (폰)', async ({ page, isMobile }) => {
  test.skip(!isMobile, '손가락 화면 시험(폰 세로·폰 가로)');
  await openGame(page);
  await freezeAt(page, 1.13);
  const before = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { x: q.play.boat.x, z: q.play.boat.z };
  });
  const box = (await page.locator('#stick').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - 40, { steps: 4 });
  await page.waitForTimeout(2500);
  await expect.poll(async () => {
    const at = await page.evaluate(() => {
      const b = (window.__iiv as unknown as Iiv).play.boat;
      return { x: b.x, z: b.z };
    });
    return Math.hypot(at.x - before.x, at.z - before.z);
  }, { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 15_000 }).toBeGreaterThan(0.2);
  const knob = await page.locator('#knob').evaluate((el) => (el as HTMLElement).style.transform);
  expect(knob).toContain('translate(');
  await page.mouse.up();
  const after = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { x: q.play.boat.x, z: q.play.boat.z, v: q.play.boat.v };
  });
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.2);
});

test('얕은 곳으로 달리면 튕기고 안내가 뜬다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openGame(page);
  await freezeAt(page, 1.13);
  // 깊은 곳에서 10 m 안에 얕은 곳이 시작되는 자리를 찾아, 그쪽으로 앞으로 가기를 누른 채 한 걸음씩(0.05초) 돌려 본다.
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    p.refresh();
    const L = 1250;
    for (let x = -L; x <= L; x += 20) {
      for (let z = -L; z <= L; z += 20) {
        if (p.depthAt(x, z) < 2) continue;
        for (let a = 0; a < 360; a += 10) {
          const rad = (a * Math.PI) / 180;
          const dx = Math.sin(rad);
          const dz = Math.cos(rad);
          let edge = 0;
          for (let s = 1; s <= 10; s++) {
            if (p.depthAt(x + dx * s, z + dz * s) < 0.69) {
              edge = s;
              break;
            }
          }
          if (!edge) continue;
          p.boat.x = x;
          p.boat.z = z;
          p.boat.h = rad;
          p.boat.v = 0;
          p.boat.push = null;
          const update = (p as unknown as { update: (dt: number, i: { x: number; y: number }, yaw: number) => void }).update.bind(p);
          let minDepth = 99;
          let bounced = false;
          for (let i = 0; i < 400; i++) {
            update(0.05, { x: 0, y: 1 }, 0);
            minDepth = Math.min(minDepth, p.depthAt(p.boat.x, p.boat.z));
            if (document.getElementById('toast')?.textContent?.includes('너무 얕아요')) bounced = true;
          }
          return { edge, bounced, minDepth, toast: document.getElementById('toast')?.textContent ?? '' };
        }
      }
    }
    return null;
  });
  expect(r).not.toBeNull();
  expect(r!.bounced).toBe(true);
  expect(r!.toast).toBe('너무 얕아요. 물이 들 때 다시 오거나 돌아가세요.');
  expect(r!.minDepth).toBeGreaterThanOrEqual(0.6); // 얕은 곳 안으로는 들어가지 않았다
});

test('바닥에 얹히면 [밀어내기]가 나오고, 누르면 깊은 쪽으로 밀려난다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openGame(page);
  // 썰물 바닥: 얕은 곳이 넓게 드러난다
  const tl = await page.evaluate(() => (window.__iiv as unknown as Iiv).nextExtreme(1.13, 'low')!);
  await freezeAt(page, tl);
  const spot = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    p.refresh();
    const L = 1200;
    for (let x = -L; x <= L; x += 25) {
      for (let z = -L; z <= L; z += 25) {
        const d = p.depthAt(x, z);
        if (d < 0.05 || d > 0.62) continue; // 물이 조금 있는 얕은 곳(배가 얹히는 깊이)
        p.boat.x = x;
        p.boat.z = z;
        p.boat.v = 0;
        p.boat.push = null;
        p.boat.grounded = d < 0.63; // 얹힘 표시는 다음 프레임에 갱신되므로 옮긴 자리에 맞춰 둔다
        if (p.evalAct() === 'push') return { x, z, d };
      }
    }
    return null;
  });
  expect(spot).not.toBeNull();
  await page.evaluate(() => (window.__iiv as unknown as Iiv).sync());
  await expect(page.locator('#act')).toHaveText('밀어내기');
  await expect(page.locator('#act')).toBeEnabled();
  await page.locator('#act').click();
  await expect(page.locator('#toast')).toHaveText(/깊은 쪽으로 밀어냈어요|주변이 모두 얕아요/);
  const pushed = (await page.locator('#toast').innerText()).includes('밀어냈어요');
  if (pushed) {
    // 1.4초에 걸쳐 옮겨 가고(느린 화면에서는 더 걸린다), 끝나면 풀려나 물이 1.3 m 이상 깊은 곳에 선다
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).play.boat.push), { timeout: 30_000 }).toBeNull();
    const after = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.play.refresh();
      return { d: q.play.depthAt(q.play.boat.x, q.play.boat.z), grounded: q.play.boat.grounded };
    });
    expect(after.d).toBeGreaterThanOrEqual(1.3);
    expect(after.grounded).toBe(false);
  }
});

test('썰물에 풀등에 내려 걷고, 물이 돌아온다는 경고를 받고, 놓치면 배에서 다시 시작한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await openGame(page);

  // 1) 썰물 바닥에서 시간을 멈추고, 풀등 곁 물 위에 배를 놓는다
  const tl = await page.evaluate(() => (window.__iiv as unknown as Iiv).nextExtreme(1.13, 'low')!);
  await freezeAt(page, tl);
  const landing = await page.evaluate(findLanding);
  expect(landing).not.toBeNull();
  await page.evaluate(() => (window.__iiv as unknown as Iiv).sync());
  await expect(page.locator('#act')).toHaveText('내리기');
  await expect(page.locator('#act')).toBeEnabled();

  // 2) 내리기: 걷는 중이 되고, 배는 닻을 내린다
  await page.locator('#act').click();
  await expect(page.locator('#toast')).toContainText('내려섰어요');
  const walk = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    p.refresh();
    return { mode: p.mode, anchored: p.boat.anchored, boatDepth: p.depthAt(p.boat.x, p.boat.z), plDepth: p.depthAt(p.pl.x, p.pl.z) };
  });
  expect(walk.mode).toBe('walk');
  expect(walk.anchored).toBe(true);
  expect(walk.boatDepth).toBeGreaterThanOrEqual(0.7); // 배는 떠 있다
  expect(walk.plDepth).toBeLessThan(0); // 사람은 마른 땅
  await page.waitForTimeout(1500);
  await shot(page, `play-landed-${info.project.name}`);

  // 3) 걷는 중에는 밀물 쪽으로 시간을 건너뛸 수 없다
  await page.locator('#skHigh').click();
  await expect(page.locator('#toast')).toContainText('건너뛸 수 없어요');
  expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).clock.skipping)).toBe(false);

  // 4) 풀등 꼭대기에 서면 발견·꼭대기 도장이 찍힌다
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.play.pl.x = q.bar!.x;
    q.play.pl.z = q.bar!.z;
  });
  await expect
    .poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).stamps.all().map((s) => s.id).sort()))
    .toEqual(['bar-found', 'bar-top']);
  await page.waitForTimeout(1500);
  await shot(page, `play-bar-top-${info.project.name}`);

  // 5) 전체화면 해도 위에서도 물이 돌아오는 경고가 묻히지 않는다.
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  // 물이 돌아오기 직전(바다 18분 전 = 실제 18초): 경고 띠
  const tr = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = q.heightAt(q.play.pl.x, q.play.pl.z) - 0.02;
    let t = q.nextExtreme(q.clock.t - 0.01, 'low')!;
    while (q.level(t) < g) t += 1 / 600;
    return t;
  });
  await page.evaluate((t) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 60;
    q.setT(t - 0.3);
  }, tr);
  await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
  await expect(page.locator('#warn')).toBeVisible();
  await expect(page.locator('#warn')).toContainText('물이 돌아옵니다');
  await expect(page.locator('#warn')).toContainText('배로 돌아가세요');
  await shot(page, `play-warn-${info.project.name}`);

  // 6) 놓치면: 구조가 필요한 상황이라는 안내와 [배에서 다시 시작]
  await page.evaluate((t) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.setT(t + 0.4);
  }, tr);
  await expect(page.locator('#missed')).toBeVisible();
  await expect(page.locator('#missed')).toContainText('실제 바다였다면 구조가 필요한 상황입니다');
  await expect(page.locator('#warn')).toBeHidden();
  await shot(page, `play-missed-${info.project.name}`);
  await page.locator('#miGo').click();
  await expect(page.locator('#missed')).toBeHidden();
  const back = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { mode: q.play.mode, anchored: q.play.boat.anchored, missed: q.play.missedOpen };
  });
  expect(back).toEqual({ mode: 'boat', anchored: false, missed: false });
  expect(errors).toEqual([]);
});

test('걷다가 물가에서 [배에 오르기]로 다시 배를 탄다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openGame(page);
  const tl = await page.evaluate(() => (window.__iiv as unknown as Iiv).nextExtreme(1.13, 'low')!);
  await freezeAt(page, tl);
  expect(await page.evaluate(findLanding)).not.toBeNull();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    q.sync(); // 시험 통로의 위치 변경 뒤 새 행동 표시를 반영한다.
    q.play.doAct(); // 내리기
  });
  // 물가(물 깊이 0.15 m쯤)까지 걸어 간다
  const shore = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const p = q.play;
    p.refresh();
    const bx = p.boat.x;
    const bz = p.boat.z;
    const dx = bx - p.pl.x;
    const dz = bz - p.pl.z;
    const n = Math.hypot(dx, dz) || 1;
    for (let s = 0; s <= n; s += 0.5) {
      const x = p.pl.x + (dx / n) * s;
      const z = p.pl.z + (dz / n) * s;
      if (p.depthAt(x, z) >= 0.15) {
        p.pl.x = x;
        p.pl.z = z;
        return p.depthAt(x, z);
      }
    }
    return null;
  });
  expect(shore).not.toBeNull();
  await page.evaluate(() => (window.__iiv as unknown as Iiv).sync());
  await expect(page.locator('#act')).toHaveText('배에 오르기');
  await page.locator('#act').click();
  await expect(page.locator('#toast')).toHaveText('배에 올랐어요.');
  const s = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { mode: q.play.mode, anchored: q.play.boat.anchored };
  });
  expect(s).toEqual({ mode: 'boat', anchored: false });
});
