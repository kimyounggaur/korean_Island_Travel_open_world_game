import { expect, test, type Page } from '@playwright/test';

// F-2-2: 방파제·대합실을 놀이에 붙인 결과를 시험 항구(?harbor=test, 개발 서버에서만)로 확인한다.
// 이 걸음에서는 방파제가 아직 화면에 그려지지 않는다. 막힘, 알림, 높이만 본다.
// 시험 방파제는 설계서 2-2와 같다: 선착장에서 오른쪽 20 m·뭍 쪽 4 m에서 시작해 28 m, 오른쪽으로 30도 꺾어 16 m. 테트라포드는 선착장 반대쪽(오른쪽).
type Pt = { x: number; z: number };
type Iiv = {
  ready: boolean;
  assetsReady: Promise<unknown>;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number };
  sync: () => void;
  heightAt: (x: number, z: number) => number;
  actors: { person: { position: { y: number } } };
  harbor: {
    empty: boolean;
    heightAt: (x: number, z: number) => number;
    raisedAt: (x: number, z: number) => number;
    walkGate: (x0: number, z0: number, x1: number, z1: number) => 'ok' | 'edge' | 'armor' | 'wall';
    keepOut: (x: number, z: number) => boolean;
    near: (x: number, z: number, r: number) => boolean;
  };
  places: { breakwaters?: { id: string; pts: [number, number][]; light?: { color: string; sec: number } }[] };
  scenery: Record<string, unknown[]>;
  info: () => { calls: number; triangles: number };
  testHarbor: { breakwater: { pts: [number, number][] } | null; shelter: Pt | null; check: { errors: string[] } | null } | null;
  play: {
    mode: 'boat' | 'walk';
    lv: number;
    warnOn: boolean;
    missedOpen: boolean;
    boat: { x: number; z: number; h: number; v: number; grounded: boolean; anchored: boolean; push: unknown };
    pl: { x: number; z: number; yaw: number };
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    evalAct: () => 'land' | 'board' | 'push' | null;
    displayAct: () => 'land' | 'board' | 'push' | null;
    doAct: () => 'land' | 'board' | 'push' | null;
    update: (dt: number, inp: { x: number; y: number }, camYaw: number) => void;
  };
};
/** 브라우저 안에 깔아 두는 길잡이: 방파제의 가운데선 위 한 점(along m, 뿌리에서 윗길을 따라)과 오른쪽 옆으로 off m 떨어진 점 */
type Geo = {
  at: (along: number, off?: number) => Pt & { dx: number; dz: number };
  total: number;
  walkTo: (tx: number, tz: number, maxSec: number) => boolean;
  raised: (x: number, z: number) => boolean;
};
declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
    __hg?: Geo;
  }
}

const TEXT = {
  breakwater: '방파제예요. 끝을 돌아서 가요.',
  edge: '방파제 가장자리예요. 뭍 쪽 끝에서 오르내려요.',
  armor: '테트라포드 쪽으로는 가지 않아요. 여기서 보기만 해요.',
  shallow: '너무 얕아요. 물이 들 때 다시 오거나 돌아가세요.',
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

async function openHarbor(page: Page, query = '?harbor=test'): Promise<void> {
  await page.goto('/' + query);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const bw = q.testHarbor?.breakwater;
    if (!bw) return;
    const [p0, p1, p2] = bw.pts;
    const legs = [
      [p0, p1],
      [p1, p2],
    ];
    const lens = legs.map(([s, e]) => Math.hypot(e[0] - s[0], e[1] - s[1]));
    const at = (along: number, off = 0) => {
      let a = along;
      let i = 0;
      if (a > lens[0]) {
        a -= lens[0];
        i = 1;
      }
      const [s, e] = legs[i];
      const dx = (e[0] - s[0]) / lens[i];
      const dz = (e[1] - s[1]) / lens[i];
      const x = s[0] + dx * a;
      const z = s[1] + dz * a;
      return { x: x - dz * off, z: z + dx * off, dx, dz }; // off > 0이면 오른쪽(진행 방향의 오른쪽 = (−dz, dx))
    };
    const walkTo = (tx: number, tz: number, maxSec: number): boolean => {
      const p = q.play;
      for (let i = 0; i < Math.round(maxSec / 0.05); i++) {
        const dx = tx - p.pl.x;
        const dz = tz - p.pl.z;
        if (Math.hypot(dx, dz) < 0.35) return true;
        p.pl.yaw = Math.atan2(dx, dz);
        p.update(0.05, { x: 0, y: 1 }, 0);
      }
      return Math.hypot(tx - p.pl.x, tz - p.pl.z) < 0.35;
    };
    window.__hg = { at, total: lens[0] + lens[1], walkTo, raised: (x, z) => q.harbor.raisedAt(x, z) > -1e6 };
  });
}

/** 물 높이를 높은 물('high')이나 낮은 물('low')에 멈춰 세운다 */
async function freeze(page: Page, kind: 'high' | 'low'): Promise<number> {
  return page.evaluate((k) => {
    const q = window.__iiv as unknown as Iiv;
    const t = q.nextExtreme(1.13, k)!;
    q.clock.comp = 0;
    q.setT(t);
    q.play.refresh();
    return q.play.lv;
  }, kind);
}

/** 사람을 (x, z)에 세우고 걷는 중으로 바꾼다(배는 그대로) */
const standAt = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([px, pz]) => {
      const q = window.__iiv as unknown as Iiv;
      q.play.mode = 'walk';
      q.play.pl.x = px;
      q.play.pl.z = pz;
      q.play.refresh();
    },
    [x, z] as const,
  );

test('시험 항구가 열리고 지형 검사에 오류가 없다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page);
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    return { empty: q.harbor.empty, bw: q.testHarbor?.breakwater?.pts.length ?? 0, shelter: !!q.testHarbor?.shelter, errors: q.testHarbor?.check?.errors ?? ['없음'] };
  });
  expect(r.empty).toBe(false);
  expect(r.bw).toBe(3);
  expect(r.shelter).toBe(true);
  expect(r.errors).toEqual([]);
  expect(errors).toEqual([]);
});

test('1. 배를 방파제 쪽으로 몰면 튕기고 "방파제예요" 알림이 뜬다(높은 물, 양쪽)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openHarbor(page);
  await freeze(page, 'high');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    const out: { side: number; along: number; bounced: boolean; toast: string; minDepth: number; onBody: boolean }[] = [];
    for (const side of [-1, 1]) {
      for (const along of [10, 20, 34]) {
        // 방파제 옆 14 m에서 방파제의 가운데선으로 곧게 나아간다. 배가 뜰 수 있는(0.9 m 이상) 깊이여야 시험이 된다
        const s = g.at(along, side * 14);
        if (p.depthAt(s.x, s.z) < 0.9) continue;
        const c = g.at(along);
        p.boat.x = s.x;
        p.boat.z = s.z;
        p.boat.h = Math.atan2(c.x - s.x, c.z - s.z);
        p.boat.v = 0;
        p.boat.push = null;
        p.boat.grounded = false;
        document.getElementById('toast')!.textContent = '';
        let toast = '';
        let minDepth = 99;
        let onBody = false;
        for (let i = 0; i < 400; i++) {
          p.update(0.05, { x: 0, y: 1 }, 0);
          minDepth = Math.min(minDepth, p.depthAt(p.boat.x, p.boat.z));
          // 물에 깊이 잠긴 더미 끝자락(물 깊이 0.7 m 이상) 위는 지나가도 된다. 물 위로 드러난 곳(깊이 0.6 m 미만)에 든 적이 있는지 본다
          if (q.harbor.raisedAt(p.boat.x, p.boat.z) > p.lv - 0.6) onBody = true;
          const t = document.getElementById('toast')?.textContent ?? '';
          if (t) toast = t;
        }
        out.push({ side, along, bounced: toast !== '', toast, minDepth, onBody });
      }
    }
    return out;
  });
  expect(r.length).toBeGreaterThanOrEqual(2);
  expect(r.some((x) => x.side === -1)).toBe(true);
  expect(r.some((x) => x.side === 1)).toBe(true);
  for (const x of r) {
    expect(x.bounced, JSON.stringify(x)).toBe(true);
    expect(x.toast, JSON.stringify(x)).toBe(TEXT.breakwater);
    expect(x.onBody, JSON.stringify(x)).toBe(false); // 물 위로 드러난 윗길·테트라포드에 들어간 적 없음
    expect(x.minDepth, JSON.stringify(x)).toBeGreaterThanOrEqual(0.6);
  }
});

test('2. 사람이 뿌리 뒤에서 머리까지 걸어가고, 윗길에서는 높이가 5.6 m이며 물때 경고가 없다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  const errors = watchErrors(page);
  await openHarbor(page);
  // 모델 로딩 중에는 소프트웨어 3D가 첫 프레임을 오래 기다릴 수 있다.
  await page.evaluate(() => (window.__iiv as unknown as Iiv).assetsReady);
  for (const kind of ['high', 'low'] as const) {
    await freeze(page, kind);
    const start = await page.evaluate(() => {
      const g = window.__hg!;
      const s = g.at(-6);
      return { x: s.x, z: s.z };
    });
    await standAt(page, start.x, start.z);
    const r = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const g = window.__hg!;
      const p = q.play;
      let warned = false;
      const step = (tx: number, tz: number) => {
        const ok = g.walkTo(tx, tz, 30);
        if (p.warnOn) warned = true;
        return ok;
      };
      const w = [g.at(0), g.at(28), g.at(g.total - 3.5)];
      const reached = w.map((a) => step(a.x, a.z));
      // 걸어가는 도중에도 경고가 없어야 하므로, 걸음마다 다시 확인한다
      const head = g.at(g.total - 3.5);
      return { reached, warned, missed: p.missedOpen, surface: q.harbor.heightAt(head.x, head.z), x: p.pl.x, z: p.pl.z, hx: head.x, hz: head.z };
    });
    expect(r.reached, `${kind} ${JSON.stringify(r)}`).toEqual([true, true, true]);
    expect(r.warned, kind).toBe(false);
    expect(r.missed, kind).toBe(false);
    expect(r.surface).toBeCloseTo(5.6, 2);
    // 실제 화면 객체에 도착 높이가 반영될 때까지 기다린다. 높이의 검증 정밀도는 그대로다.
    await expect.poll(
      () => page.evaluate(() => (window.__iiv as unknown as Iiv).actors.person.position.y),
      { message: kind, timeout: 30_000 },
    ).toBeCloseTo(5.6, 1);
    // 되돌아서 뭍으로 나온다(안에서 밖으로는 늘 열려 있다)
    const back = await page.evaluate(() => {
      const g = window.__hg!;
      // 갈 때의 길(꺾이는 곳 → 뿌리 → 뿌리 뒤)을 되짚어 뭍으로 나온다
      return [g.at(28), g.at(0), g.at(-6)].every((a) => g.walkTo(a.x, a.z, 40));
    });
    expect(back, kind).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('3. 윗길에서 옆으로 가면 제자리이고 "가장자리" 알림이 뜬다(드러난 바닥 쪽)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openHarbor(page);
  await freeze(page, 'low');
  const s = await page.evaluate(() => {
    const g = window.__hg!;
    const a = g.at(16);
    return { x: a.x, z: a.z };
  });
  await standAt(page, s.x, s.z);
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    const c = g.at(16);
    const left = g.at(16, -6); // 선착장 쪽(왼쪽)으로 6 m
    document.getElementById('toast')!.textContent = '';
    const yaw = Math.atan2(left.x - c.x, left.z - c.z);
    for (let i = 0; i < 60; i++) {
      p.pl.yaw = yaw;
      p.update(0.05, { x: 0, y: 1 }, 0);
    }
    const stop = { x: p.pl.x, z: p.pl.z };
    for (let i = 0; i < 40; i++) {
      p.pl.yaw = yaw;
      p.update(0.05, { x: 0, y: 1 }, 0);
    }
    // 가운데선에서 옆으로 얼마나 떨어졌나(같은 구간 안이라 한 줄 기준으로 잰다)
    const off = Math.abs((p.pl.x - c.x) * -c.dz + (p.pl.z - c.z) * c.dx);
    return { off, still: Math.hypot(p.pl.x - stop.x, p.pl.z - stop.z), toast: document.getElementById('toast')?.textContent ?? '', onCrest: g.raised(p.pl.x, p.pl.z), depth: p.depthAt(p.pl.x, p.pl.z) };
  });
  // 윗길 반 너비(1.5 m) 안쪽 끝까지는 걷고, 그 너머로는 못 간다. 멈춘 뒤로는 제자리다
  expect(r.off).toBeGreaterThan(1.2);
  expect(r.off).toBeLessThanOrEqual(1.5);
  expect(r.still).toBe(0);
  expect(r.toast).toBe(TEXT.edge);
  expect(r.onCrest).toBe(true);
});

test('4. 낮은 물의 드러난 바닥에서 테트라포드 쪽으로 가면 막히고 "테트라포드" 알림이 뜬다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openHarbor(page);
  await freeze(page, 'low');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    // 오른쪽(테트라포드 쪽) 옆의 드러난 바닥 가운데 가운데선에서 먼 곳부터 하나 고른다
    let off = 0;
    for (let o = 12; o >= 4; o -= 0.5) {
      const s = g.at(16, o);
      if (p.depthAt(s.x, s.z) < -0.2 && !g.raised(s.x, s.z)) {
        off = o;
        break;
      }
    }
    if (!off) return null;
    const s = g.at(16, off);
    const c = g.at(16);
    p.mode = 'walk';
    p.pl.x = s.x;
    p.pl.z = s.z;
    p.refresh();
    document.getElementById('toast')!.textContent = '';
    let inArmor = false;
    for (let i = 0; i < 400; i++) {
      p.pl.yaw = Math.atan2(c.x - p.pl.x, c.z - p.pl.z);
      p.update(0.05, { x: 0, y: 1 }, 0);
      if (g.raised(p.pl.x, p.pl.z)) inArmor = true;
    }
    const dist = Math.abs((p.pl.x - c.x) * -c.dz + (p.pl.z - c.z) * c.dx); // 가운데선까지(근사: 같은 구간 안)
    return { off, toast: document.getElementById('toast')?.textContent ?? '', inArmor, dist, moved: Math.hypot(p.pl.x - s.x, p.pl.z - s.z) };
  });
  expect(r, '드러난 바닥에서 시작할 자리를 찾지 못했다').not.toBeNull();
  expect(r!.moved).toBeGreaterThan(1); // 다가가긴 했다
  expect(r!.toast).toBe(TEXT.armor);
  expect(r!.inArmor).toBe(false);
  expect(r!.dist).toBeGreaterThan(1.5); // 윗길 발자국(1.5 m) 밖에서 멈춘다
});

test('5. 방파제 옆에서 [내리기]를 누르면 사람이 방파제 밖의 뭍에 선다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  const errors = watchErrors(page);
  await openHarbor(page);
  await freeze(page, 'high');
  const spot = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    for (const o of [-6, 6, -9, 9, -4, 4]) {
      const s = g.at(24, o);
      const c = g.at(24);
      p.boat.x = s.x;
      p.boat.z = s.z;
      p.boat.h = Math.atan2(c.x - s.x, c.z - s.z);
      p.boat.v = 0;
      p.boat.push = null;
      p.boat.grounded = false;
      p.mode = 'boat';
      p.refresh();
      if (p.depthAt(s.x, s.z) >= 0.9 && p.evalAct() === 'land') {
        q.sync();
        return { x: s.x, z: s.z };
      }
    }
    return null;
  });
  expect(spot, '방파제 옆에서 내릴 자리가 나오지 않았다').not.toBeNull();
  await expect(page.locator('#act')).toHaveText('내리기');
  await page.locator('#act').click();
  await expect(page.locator('#toast')).toContainText('내려섰어요');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    p.refresh();
    // 윗길 가운데선까지의 거리(두 구간 가운데 가까운 쪽)
    let dmin = 1e9;
    for (let a = -10; a <= g.total + 10; a += 0.25) {
      const c = g.at(a);
      dmin = Math.min(dmin, Math.hypot(p.pl.x - c.x, p.pl.z - c.z));
    }
    return { mode: p.mode, onBody: g.raised(p.pl.x, p.pl.z), keepOut: q.harbor.keepOut(p.pl.x, p.pl.z), depth: p.depthAt(p.pl.x, p.pl.z), dmin };
  });
  expect(r.mode).toBe('walk');
  expect(r.onBody).toBe(false);
  expect(r.keepOut).toBe(false);
  expect(r.depth).toBeLessThan(0); // 마른 땅
  expect(r.dmin).toBeGreaterThan(3.5); // 가운데선에서 3.5 m 밖
  expect(errors).toEqual([]);
});

test('6. 윗길에서 [배에 오르기]가 되고, 배는 방파제 몸 위가 아닌 물에 놓인다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openHarbor(page);
  await freeze(page, 'high');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    const out: { along: number; act: string | null; did: string | null; mode: string; depth: number; onBody: boolean; dist: number }[] = [];
    for (const along of [8, 16, 24, 34]) {
      const s = g.at(along);
      const far = g.at(along, -60); // 배는 선착장 쪽 바다 60 m 밖에 둔다
      p.boat.x = far.x;
      p.boat.z = far.z;
      p.boat.v = 0;
      p.boat.push = null;
      p.boat.grounded = false;
      p.boat.anchored = true;
      p.mode = 'walk';
      p.pl.x = s.x;
      p.pl.z = s.z;
      p.refresh();
      const act = p.displayAct(); // 시험 통로로 옮긴 뒤 표시된 행동을 갱신한다.
      const did = act ? p.doAct() : null;
      out.push({ along, act, did, mode: p.mode, depth: p.depthAt(p.boat.x, p.boat.z), onBody: g.raised(p.boat.x, p.boat.z), dist: Math.hypot(p.boat.x - s.x, p.boat.z - s.z) });
    }
    return out;
  });
  for (const x of r) {
    expect(x.act, JSON.stringify(x)).toBe('board');
    expect(x.did, JSON.stringify(x)).toBe('board');
    expect(x.mode, JSON.stringify(x)).toBe('boat');
    expect(x.onBody, JSON.stringify(x)).toBe(false); // 윗길·테트라포드 위에 배를 놓지 않는다
  }
  // 배 둘 곳을 찾은 자리가 하나는 있고, 그 배는 떠 있으며 사람 가까이(40 m 안)에 놓인다
  const found = r.filter((x) => x.dist < 40);
  expect(found.length, JSON.stringify(r)).toBeGreaterThanOrEqual(1);
  for (const x of found) expect(x.depth, JSON.stringify(x)).toBeGreaterThanOrEqual(0.7);
});

test('7. 얹힌 배를 밀어낼 때 방파제를 건너뛰지 않는다(물 높이 여덟 가지, 양쪽)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '시간이 걸리는 흐름은 컴퓨터 화면에서만');
  await openHarbor(page);
  const tLow = await page.evaluate(() => (window.__iiv as unknown as Iiv).nextExtreme(1.13, 'low')!);
  const r = await page.evaluate((t0) => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const p = q.play;
    q.clock.comp = 0;
    let pushes = 0;
    let none = 0;
    let crossed = 0;
    const levels = new Set<string>();
    for (let k = 0; k < 8; k++) {
      q.setT(t0 + k * 1.5);
      p.refresh();
      levels.add(p.lv.toFixed(1));
      for (const along of [4, 10, 16, 22, 28, 34, 40]) {
        for (const side of [-1, 1]) {
          for (const off of [2.5, 3.5, 5]) {
            const s = g.at(along, side * off);
            if (q.harbor.raisedAt(s.x, s.z) > p.lv - 0.63) continue; // 이미 방파제 몸 위인 자리는 건너뛴다
            p.mode = 'boat';
            p.boat.x = s.x;
            p.boat.z = s.z;
            p.boat.v = 0;
            p.boat.push = null;
            p.boat.grounded = true; // 얹힌 배
            p.boat.anchored = false;
            if (p.displayAct() !== 'push') continue; // 시험에서 바꾼 위치와 물때로 행동을 다시 표시한다.
            p.doAct();
            const b = p.boat.push as { x0: number; z0: number; x1: number; z1: number } | null;
            if (!b) {
              none++;
              continue;
            }
            pushes++;
            const len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0);
            for (let d = 0; d <= len; d += 0.5) {
              const f = len ? d / len : 0;
              if (q.harbor.raisedAt(b.x0 + (b.x1 - b.x0) * f, b.z0 + (b.z1 - b.z0) * f) > p.lv - 0.63) {
                crossed++;
                break;
              }
            }
          }
        }
      }
    }
    return { pushes, none, crossed, levels: levels.size };
  }, tLow);
  expect(r.levels).toBeGreaterThanOrEqual(5); // 물 높이가 여러 가지
  expect(r.pushes).toBeGreaterThan(30);
  expect(r.crossed, JSON.stringify(r)).toBe(0);
});

test('시설이 없는 바다(연습 바다)는 항구가 비어 있고 높이는 지형 그대로다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '?terrain=practice-sea');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const pts: [number, number][] = [[-375, -258], [-355, -256], [0, 0], [500, -300], [-1100, -130]];
    return {
      empty: q.harbor.empty,
      test: q.testHarbor,
      same: pts.every(([x, z]) => q.harbor.heightAt(x, z) === q.heightAt(x, z)),
      raised: pts.some(([x, z]) => q.harbor.raisedAt(x, z) > -1e6),
      gate: pts.every(([x, z]) => q.harbor.walkGate(x, z, x + 1, z) === 'ok'),
      near: pts.some(([x, z]) => q.harbor.near(x, z, 50)),
    };
  });
  expect(r.empty).toBe(true);
  expect(r.test).toBeNull();
  expect(r.same).toBe(true);
  expect(r.raised).toBe(false);
  expect(r.gate).toBe(true);
  expect(r.near).toBe(false);
  expect(errors).toEqual([]);
});

// ===== F-2-3: 단순 도형, 해도 =====

type SceneProbe = {
  sea: {
    scene: {
      getObjectByName: (n: string) => { visible: boolean; parent: unknown; geometry?: { getAttribute: (n: string) => { count: number } } } | null;
    };
    info: () => { calls: number; triangles: number };
  };
  info: () => { calls: number; triangles: number };
};

const SHAPE_NAMES = ['harbor-solid', 'breakwater-caps', 'breakwater-armor', 'harbor-lights', 'shelters'] as const;

/** 그리기가 한 프레임 이상 지나가기를 기다린다 */
const frames = (page: Page, n = 3) =>
  page.evaluate(
    (k) =>
      new Promise<void>((done) => {
        let i = 0;
        const tick = () => (++i >= k ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    n,
  );

test('F-2-3-1. 시험 항구의 단순 도형 5가지가 장면에 있고 화면에 그려지며, 그리기와 삼각형이 목표 안이다(항구 모델 파일 없이)', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '그리기 수는 컴퓨터 화면 기준으로 잰다');
  const errors = watchErrors(page);
  // F-3부터 항구 모델 4종이 오면 단순 도형 넷은 감춰진다. 단순 도형 자체를 확인하려고 모델 파일 받기를 끊는다(F-3-2가 같은 길을 본다).
  await page.route(/\/models\/(breakwater_cap|breakwater_armor|harbor_light|waiting_shelter)\.glb/, (r) => r.abort());
  await openHarbor(page);
  await freeze(page, 'low');
  // 방파제 가운데 구간 옆 22 m, 대합실과 방파제가 함께 보이는 자리에서 방파제를 바라보게 선다(걸어서)
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const from = g.at(20, 26);
    const to = g.at(20, 0);
    q.play.mode = 'walk';
    q.play.pl.x = from.x;
    q.play.pl.z = from.z;
    q.play.pl.yaw = Math.atan2(to.x - from.x, to.z - from.z);
    q.play.refresh();
  });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as SceneProbe;
    const names = ['harbor-solid', 'breakwater-caps', 'breakwater-armor', 'harbor-lights', 'shelters'];
    const parts = names.map((n) => {
      const o = q.sea.scene.getObjectByName(n);
      let shown = !!o;
      for (let p = o as unknown as { visible: boolean; parent: unknown } | null; p; p = p.parent as typeof p) if (p.visible === false) shown = false;
      return { n, exists: !!o, shown, verts: o?.geometry?.getAttribute('position').count ?? 0 };
    });
    const group = q.sea.scene.getObjectByName('harbor-shapes') as unknown as { visible: boolean };
    return { parts, hasGroup: !!group };
  });
  expect(r.hasGroup).toBe(true);
  for (const p of r.parts) {
    expect(p.exists, p.n).toBe(true);
    expect(p.shown, p.n).toBe(true);
    expect(p.verts, p.n).toBeGreaterThan(0);
  }
  expect(r.parts.map((p) => p.n)).toEqual([...SHAPE_NAMES]);
  console.log(`F-2-3 도형 삼각형(점 3개가 한 삼각형): ${r.parts.map((p) => `${p.n} ${p.verts / 3}`).join(' · ')} · 합 ${r.parts.reduce((a, p) => a + p.verts / 3, 0)}`);

  // 정말로 그려지는가: 도형 묶음을 껐다 켜며 삼각형 수를 비교한다
  const count = async (on: boolean) => {
    await page.evaluate((v) => {
      const q = window.__iiv as unknown as SceneProbe;
      (q.sea.scene.getObjectByName('harbor-shapes') as unknown as { visible: boolean }).visible = v;
    }, on);
    await frames(page, 4);
    return page.evaluate(() => (window.__iiv as unknown as SceneProbe).info());
  };
  const off = await count(false);
  const on = await count(true);
  console.log(`F-2-3 시험 항구 앞(썰물, 걸음): 그리기 ${on.calls}번 · 삼각형 ${on.triangles}개 (도형 끔: ${off.calls}번 · ${off.triangles}개)`);
  expect(on.triangles - off.triangles, '도형이 화면에 그려진다').toBeGreaterThan(100);
  expect(on.calls).toBeLessThanOrEqual(150);
  expect(on.triangles).toBeLessThanOrEqual(300_000);
  expect(errors).toEqual([]);
});

test('F-2-3-2. 시험 항구에서 높은 물에도 도형이 있고, 배를 타고 앞에서 봐도 목표 안이다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '그리기 수는 컴퓨터 화면 기준으로 잰다');
  const errors = watchErrors(page);
  await openHarbor(page);
  await freeze(page, 'high');
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const g = window.__hg!;
    const from = g.at(22, 22);
    const to = g.at(22, 0);
    q.play.mode = 'boat';
    q.play.boat.x = from.x;
    q.play.boat.z = from.z;
    q.play.boat.h = Math.atan2(to.x - from.x, to.z - from.z);
    q.play.boat.v = 0;
    q.play.refresh();
  });
  await page.waitForTimeout(1500);
  await frames(page, 3);
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as SceneProbe;
    const solid = q.sea.scene.getObjectByName('harbor-solid');
    return { solid: !!solid, ...q.info() };
  });
  console.log(`F-2-3 시험 항구 앞(밀물, 배): 그리기 ${r.calls}번 · 삼각형 ${r.triangles}개`);
  expect(r.solid).toBe(true);
  expect(r.calls).toBeLessThanOrEqual(150);
  expect(r.triangles).toBeLessThanOrEqual(300_000);
  expect(errors).toEqual([]);
});

/**
 * 해도에 시설이 그려지는지: 같은 보기에서 시설이 있을 때와 (자료에서 잠시 뺀) 없을 때의 그림을 비교해
 * 다르게 칠해진 점의 수를 센다. 색이나 화면 크기에 기대지 않는다. 시험이 끝나기 전에 자료를 되돌려 놓는다.
 */
const harborPixels = (page: Page) =>
  page.evaluate(() => {
    type Ui = { render: (n: unknown) => void; lastNow: unknown };
    const q = window.__iiv as unknown as { mapSheet: { spec: { harbor?: unknown }; ui: Ui } };
    const ui = q.mapSheet.ui;
    const spec = q.mapSheet.spec;
    const cv = document.getElementById('mapCv') as HTMLCanvasElement;
    const grab = () => new Uint8ClampedArray(cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data);
    ui.render(ui.lastNow);
    const withHarbor = grab();
    const saved = spec.harbor;
    delete spec.harbor;
    ui.render(ui.lastNow);
    const without = grab();
    if (saved !== undefined) spec.harbor = saved;
    ui.render(ui.lastNow);
    let n = 0;
    for (let i = 0; i < withHarbor.length; i += 4)
      if (Math.abs(withHarbor[i] - without[i]) > 8 || Math.abs(withHarbor[i + 1] - without[i + 1]) > 8 || Math.abs(withHarbor[i + 2] - without[i + 2]) > 8) n++;
    return { n, had: saved !== undefined };
  });

test('F-2-3-3. 해도에 방파제 선과 기호 설명 세 줄이 나온다(?harbor=test)', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page);
  // 배를 시험 방파제 곁(오른쪽 22 m)에 세우고 해도를 연다
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const s = window.__hg!.at(30, 22);
    q.play.boat.x = s.x;
    q.play.boat.z = s.z;
    q.play.boat.v = 0;
    q.play.refresh();
  });
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForTimeout(800);
  // '내 위치'로 가까이 당겨 선이 충분히 길게 보이게 한다
  await page.locator('#mapHere').click();
  for (let i = 0; i < 3; i++) await page.locator('#mapIn').click();
  await page.waitForTimeout(600);
  const r = await harborPixels(page);
  console.log(`F-2-3 해도에서 시설 때문에 달라진 점 수: ${r.n}`);
  expect(r.had).toBe(true);
  expect(r.n, '방파제 선과 등대 점이 해도에 그려진다').toBeGreaterThan(40);
  await page.locator('#mapLegendPanel summary').click();
  for (const id of ['symBreakwater', 'symLight', 'symShelter']) await expect(page.locator('#' + id), id).toBeVisible();
  await expect(page.locator('#symBreakwater')).toContainText('방파제');
  await expect(page.locator('#symLight')).toContainText('등대');
  await expect(page.locator('#symShelter')).toContainText('대합실');
  await expect(page.locator('#symProposed')).toBeHidden(); // 시험 시설은 자리 확인이 끝난 것이다
  expect(errors).toEqual([]);
});

test('F-2-3-4. 시설이 없는 바다(연습 바다)는 해도 자료에 시설이 없고 기호 설명 줄도 숨어 있다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '?terrain=practice-sea');
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForTimeout(800);
  const r = await harborPixels(page);
  expect(r.had).toBe(false); // 해도 자료에 harbor 항목이 없다
  expect(r.n).toBe(0); // 그림도 달라질 것이 없다
  await page.locator('#mapLegendPanel summary').click();
  await expect(page.locator('#mapLegend')).toBeVisible(); // 서랍은 열렸다
  for (const id of ['symBreakwater', 'symLight', 'symShelter', 'symProposed']) await expect(page.locator('#' + id), id).toBeHidden();
  // 기존 기호 설명은 그대로 보인다
  await expect(page.locator('.chart-symbols', { hasText: '내 위치' }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

// ===== F-4-1: 대이작도 권역의 방파제(대이작항) =====

test('F-4-1-1. 대이작도 권역에는 방파제 셋(대이작항, 승봉리항, 벌안항)이 있고, 그 둘레만 높이가 바뀐다(?harbor=test 없이)', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const bws = q.places.breakwaters!;
    // 방파제 셋의 어디에서도 150 m(게임 m) 넘게 떨어진 자리들: 출발점 둘레와 바다 한가운데
    const far: [number, number][] = [[0, 0], [-1100, -130], [-376, -258], [-120, 300], [150, -60]];
    const farFromAll = far.filter(([x, z]) => bws.every((b) => b.pts.every(([px, pz]) => Math.hypot(px - x, pz - z) > 150)));
    return {
      empty: q.harbor.empty,
      test: q.testHarbor,
      ids: bws.map((b) => b.id),
      farUsed: farFromAll.length,
      far: farFromAll.every(([x, z]) => q.harbor.heightAt(x, z) === q.heightAt(x, z)),
      each: bws.map((b) => {
        const [root, head] = b.pts;
        const mid: [number, number] = [(root[0] + head[0]) / 2, (root[1] + head[1]) / 2];
        return {
          id: b.id,
          raised: q.harbor.raisedAt(mid[0], mid[1]) > -1e6,
          higher: q.harbor.heightAt(mid[0], mid[1]) > q.heightAt(mid[0], mid[1]) + 1,
          nearMid: q.harbor.near(mid[0], mid[1], 5),
        };
      }),
      nearFar: q.harbor.near(0, 0, 50),
      start: q.harbor.heightAt(q.play.boat.x, q.play.boat.z) === q.heightAt(q.play.boat.x, q.play.boat.z),
    };
  });
  expect(r.empty).toBe(false);
  expect(r.test).toBeNull();
  expect(r.ids).toEqual(['daeijak-bw', 'seungbong-bw', 'beoran-bw']);
  expect(r.farUsed).toBeGreaterThanOrEqual(3);
  expect(r.far).toBe(true);
  for (const e of r.each) {
    expect(e.raised, `${e.id} 가운데는 높아져 있다`).toBe(true);
    expect(e.higher, `${e.id} 가운데는 바닥보다 1 m 넘게 높다`).toBe(true);
    expect(e.nearMid, `${e.id} 가운데는 항구 시설 둘레다`).toBe(true);
  }
  expect(r.nearFar).toBe(false);
  expect(r.start).toBe(true);
  expect(errors).toEqual([]);
});

// ===== F-4-2: 승봉리항과 벌안항(AI 어림, 제안) =====

test('F-4-2-1. 승봉리항·벌안항 앞에서 방파제 윗길 판이 장면에 있고, 걸어서 보아도 오류 없이 그려지고 그리기 횟수와 삼각형이 목표 안이다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  const names: Record<string, string> = { 'seungbong-bw': '승봉리항', 'beoran-bw': '벌안항' };
  for (const id of Object.keys(names)) {
    const r = await page.evaluate((bid) => {
      const q = window.__iiv as unknown as Iiv;
      const bw = q.places.breakwaters!.find((b) => b.id === bid)!;
      const [root, head] = bw.pts;
      // 윗길 판 모델의 자리: 이 방파제의 선에서 12 m 안에 있는 것
      const caps = (q.scenery.breakwater_cap as { x: number; z: number }[]).filter((c) => {
        const dx = head[0] - root[0];
        const dz = head[1] - root[1];
        const t = Math.max(0, Math.min(1, ((c.x - root[0]) * dx + (c.z - root[1]) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(c.x - root[0] - t * dx, c.z - root[1] - t * dz) < 12;
      });
      const len = Math.hypot(head[0] - root[0], head[1] - root[1]);
      const ux = (head[0] - root[0]) / len;
      const uz = (head[1] - root[1]) / len;
      const mid: [number, number] = [root[0] + ux * len * 0.5, root[1] + uz * len * 0.5];
      // 걸어서 방파제 위에서 머리 쪽을 본다
      q.clock.comp = 0;
      q.setT(q.nextExtreme(1.13, 'low') ?? q.clock.t);
      q.play.refresh();
      q.play.mode = 'walk';
      q.play.pl.x = mid[0];
      q.play.pl.z = mid[1];
      q.play.pl.yaw = Math.atan2(head[0] - mid[0], head[1] - mid[1]);
      q.play.refresh();
      return { id: bid, caps: caps.length, len, light: bw.light ?? null };
    }, id);
    expect(r.caps, `${names[id]}: 윗길 판 모델이 이 방파제 선을 따라 놓였다`).toBeGreaterThan(3);
    expect(r.light, `${names[id]}에는 등대를 두지 않았다(설치·점등이 확인되기 전)`).toBeNull();
    expect(r.len).toBeGreaterThan(15); // 게임 m(실제 m의 1/4): 벌안항 81 m → 20, 승봉리항 127 m → 32
    await page.waitForTimeout(1800);
    const info = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
    expect(info.calls, `${names[id]} 앞 그리기 횟수`).toBeLessThan(150);
    expect(info.triangles, `${names[id]} 앞 삼각형 수`).toBeLessThan(300000);
  }
  expect(errors).toEqual([]);
});

test('F-4-1-2. 대이작도 권역의 해도에 방파제 선과 기호 설명이 나오고 위치는 제안(p)으로 표시된다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  await page.locator('#bMap').click();
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await page.waitForTimeout(800);
  const r = await harborPixels(page);
  expect(r.had).toBe(true);
  await page.locator('#mapLegendPanel summary').click();
  await expect(page.locator('#symBreakwater')).toBeVisible();
  await expect(page.locator('#symLight')).toBeVisible();
  await expect(page.locator('#symShelter')).toBeVisible(); // 대합실은 F-4-3부터 있다
  await expect(page.locator('#symProposed')).toBeVisible(); // 자리는 제안이다
  expect(errors).toEqual([]);
});

// ===== F-4-3: 대합실 셋, 이름표, 안내 알림, 정보 화면 글 =====

type Shelter = { id: string; name: string; x: number; z: number; dirDeg: number; p?: boolean };
type Iiv3 = Iiv & {
  labelCount: number;
  placeLabelCount: number;
  noticedShelters: Set<string>;
  nearCard: () => string | null;
  toaster: { clear: () => void };
  places: { shelters?: Shelter[] };
  harbor: Iiv['harbor'] & { shelterNear: (x: number, z: number, r: number) => { id: string } | null };
};


test('F-4-3-1. 대이작도 권역에는 대합실 셋이 있고, 장소 이름표(.placeLabel) 셋이 섬 이름표(.islandLabel) 열 개와 따로 있다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  const r = await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv3;
    return {
      ids: q.places.shelters!.map((x) => x.id),
      names: q.places.shelters!.map((x) => x.name),
      p: q.places.shelters!.map((x) => !!x.p),
      count: q.labelCount,
      placeCount: q.placeLabelCount,
      scenery: q.scenery.waiting_shelter.length,
    };
  });
  expect(r.ids).toEqual(['daeijak-sh', 'seungbong-sh', 'soijak-sh']);
  expect(r.names).toEqual(['대합실', '대합실', '대합실']);
  expect(r.p).toEqual([true, true, true]);
  expect(r.scenery).toBe(3);
  const start = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
  console.log(`F-4-3 시작 화면: 그리기 ${start.calls}번, 삼각형 ${start.triangles}개`);
  expect(r.count, '섬 이름표는 그대로 열 개').toBe(10);
  expect(r.placeCount, '장소 이름표는 대합실 수와 같다').toBe(3);
  await expect(page.locator('#labels .islandLabel')).toHaveCount(10);
  await expect(page.locator('#labels .placeLabel')).toHaveCount(3);
  await expect(page.locator('#labels .placeLabel').first()).toHaveText('대합실');
  expect(errors).toEqual([]);
});

test('F-4-3-2. 대합실 이름표는 멀리서는 보이지 않고, 가까이(9~60 m)서 지붕 위에 뜨며, 그리기 횟수와 삼각형이 목표 안이다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  // 출발 자리에서는 세 대합실이 모두 90 m(게임 m) 밖이라 이름표가 없다
  await page.waitForTimeout(600);
  const far = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#labels .placeLabel')].map((e) => Number(e.style.opacity || 0)));
  expect(far).toEqual([0, 0, 0]);
  const names: Record<string, string> = { 'daeijak-sh': '대이작항', 'seungbong-sh': '승봉리항', 'soijak-sh': '소이작 선착장' };
  for (const id of Object.keys(names)) {
    const info = await page.evaluate((sid) => {
      const q = window.__iiv as unknown as Iiv3;
      const sh = q.places.shelters!.find((x) => x.id === sid)!;
      const d = 20;
      const fx = Math.sin((sh.dirDeg * Math.PI) / 180);
      const fz = -Math.cos((sh.dirDeg * Math.PI) / 180);
      q.clock.comp = 0;
      q.setT(q.nextExtreme(1.13, 'low') ?? q.clock.t);
      q.play.refresh();
      q.play.mode = 'walk';
      q.play.pl.x = sh.x + fx * d;
      q.play.pl.z = sh.z + fz * d;
      q.play.pl.yaw = Math.atan2(sh.x - q.play.pl.x, sh.z - q.play.pl.z);
      q.play.refresh();
      return { sid, index: q.places.shelters!.findIndex(x => x.id === sid) };
    }, id);
    expect(info.sid).toBe(id);
    // 해당 대합실 이름표가 실제로 선명해질 때까지 기다린다.
    await expect.poll(() => page.evaluate((index) => {
      const label = document.querySelectorAll<HTMLElement>('#labels .placeLabel')[index];
      return Number(label?.style.opacity || 0);
    }, info.index), { timeout: 60_000 }).toBeGreaterThan(0.5);
    const seen = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#labels .placeLabel')].map((e) => Number(e.style.opacity || 0)));
    expect(Math.max(...seen), `${names[id]}: 20 m 앞에서 이름표 하나는 또렷하다(${seen.join(', ')})`).toBeGreaterThan(0.5);
    expect(seen.filter((o) => o > 0.05).length, `${names[id]}: 가까운 하나만 보인다`).toBe(1);
    const perf = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
    console.log(`F-4-3 ${names[id]} 대합실 앞 20 m: 그리기 ${perf.calls}번, 삼각형 ${perf.triangles}개`);
    expect(perf.calls, `${names[id]} 앞 그리기 횟수`).toBeLessThan(150);
    expect(perf.triangles, `${names[id]} 앞 삼각형 수`).toBeLessThan(300000);
  }
  expect(errors).toEqual([]);
});

test('F-4-3-3. 걸어서 대합실 12 m 안에 오면 안내가 한 번 뜨고(대합실마다), 배를 탄 채로는 뜨지 않는다', async ({ page }) => {
  test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 300_000 : 120_000);
  const errors = watchErrors(page);
  await openHarbor(page, '');
  // 거두어진 알림은 글자가 남아 있어도 보이지 않는다: 떠 있을 때(on)의 글만 읽는다
  const shown = () => page.evaluate(() => (document.querySelector('#toast')?.classList.contains('on') ? document.querySelector('#toast')!.textContent ?? '' : ''));
  const place = (sid: string, mode: 'walk' | 'boat', d: number) =>
    page.evaluate(
      ([id, m, dist]) => {
        const q = window.__iiv as unknown as Iiv3;
        const sh = q.places.shelters!.find((x) => x.id === id)!;
        const fx = Math.sin((sh.dirDeg * Math.PI) / 180);
        const fz = -Math.cos((sh.dirDeg * Math.PI) / 180);
        const x = sh.x + fx * (dist as number);
        const z = sh.z + fz * (dist as number);
        q.clock.comp = 0;
        q.setT(q.nextExtreme(1.13, 'low') ?? q.clock.t);
        q.play.refresh();
        if (m === 'walk') {
          q.play.mode = 'walk';
          q.play.pl.x = x;
          q.play.pl.z = z;
        } else {
          q.play.mode = 'boat';
          q.play.boat.x = x;
          q.play.boat.z = z;
          q.play.boat.v = 0;
        }
        q.toaster.clear();
        q.play.refresh();
        return { near: q.harbor.shelterNear(x, z, 12)?.id ?? null };
      },
      [sid, mode, d] as const,
    );
  const noticed = () => page.evaluate(() => [...(window.__iiv as unknown as Iiv3).noticedShelters].sort());

  // 1) 배를 탄 채로 12 m 안에 와도 안내는 없다
  expect((await place('daeijak-sh', 'boat', 8)).near).toBe('daeijak-sh');
  // 다른 알림(길잡이 말풍선 등)이 5초쯤 떠 있다가 거두어진 뒤에도 안내가 없어야 시험이 뜻이 있다: 섬 카드 단추는 떠 있고(카드 가까이), 9초를 기다린다
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv3).nearCard()),
    { timeout: 60_000, message: '배를 탄 자리에서도 섬 카드 단추는 떠 있다' }).not.toBeNull();
  await page.waitForTimeout(9000);
  expect(await noticed()).toEqual([]);
  expect(await shown()).not.toContain('대합실 안내판');

  // 2) 걸어서 오면 한 번 뜬다. 처음 가까워진 섬 카드 알림이 먼저 5초쯤 뜰 수 있어 기다린다
  expect((await place('daeijak-sh', 'walk', 8)).near).toBe('daeijak-sh');
  await expect.poll(shown, { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 20_000 }).toContain('대합실 안내판이에요');
  const card = await page.evaluate(() => (window.__iiv as unknown as Iiv3).nearCard());
  expect(card, '섬 카드 단추가 떠 있을 때만 안내한다').not.toBeNull();
  const msg = await shown();
  expect(msg).toContain('위쪽의 카드 단추로');
  expect(msg).toContain('카드를 볼 수 있어요');
  expect(await noticed()).toEqual(['daeijak-sh']);

  // 3) 같은 대합실에서는 다시 뜨지 않는다(벗어났다가 돌아와도)
  await page.evaluate(() => (window.__iiv as unknown as Iiv3).toaster.clear());
  await place('daeijak-sh', 'walk', 40);
  await page.waitForTimeout(800);
  await place('daeijak-sh', 'walk', 8);
  await page.waitForTimeout(9000);
  expect(await shown()).not.toContain('대합실 안내판');
  expect(await noticed()).toEqual(['daeijak-sh']);

  // 4) 다른 대합실은 따로 한 번 뜬다
  expect((await place('seungbong-sh', 'walk', 8)).near).toBe('seungbong-sh');
  await expect.poll(shown, { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 20_000 }).toContain('대합실 안내판이에요');
  expect(await noticed()).toEqual(['daeijak-sh', 'seungbong-sh']);
  expect(errors).toEqual([]);
});

test('F-4-3-4. 대합실 안으로는 걸어 들어갈 수 없고, 발자국 곁 1 m 안에는 배를 내릴 수 없다', async ({ page }) => {
  const errors = watchErrors(page);
  await openHarbor(page, '');
  for (const id of ['daeijak-sh', 'seungbong-sh', 'soijak-sh']) {
    const r = await page.evaluate((sid) => {
      const q = window.__iiv as unknown as Iiv3;
      const sh = q.places.shelters!.find((x) => x.id === sid)!;
      const fx = Math.sin((sh.dirDeg * Math.PI) / 180);
      const fz = -Math.cos((sh.dirDeg * Math.PI) / 180);
      const at = (u: number, v = 0) => ({ x: sh.x + u * fx - v * fz, z: sh.z + u * fz + v * fx });
      // 앞에서 가운데로 한 걸음
      const a = at(3.5);
      const gate = q.harbor.walkGate(a.x, a.z, sh.x, sh.z);
      const edge = at(1.75 + 0.8); // 앞 모서리 곁 0.8 m
      // 실제로 걸어 본다: 앞 5 m에서 가운데를 향해 4초 걷는다
      q.clock.comp = 0;
      q.setT(q.nextExtreme(1.13, 'low') ?? q.clock.t);
      q.play.refresh();
      q.play.mode = 'walk';
      const s0 = at(5);
      q.play.pl.x = s0.x;
      q.play.pl.z = s0.z;
      for (let i = 0; i < 80; i++) {
        q.play.pl.yaw = Math.atan2(sh.x - q.play.pl.x, sh.z - q.play.pl.z);
        q.play.update(0.05, { x: 0, y: 1 }, 0);
      }
      const dx = q.play.pl.x - sh.x;
      const dz = q.play.pl.z - sh.z;
      const u = dx * fx + dz * fz;
      const v = -dx * fz + dz * fx;
      return { gate, keepCenter: q.harbor.keepOut(sh.x, sh.z), keepEdge: q.harbor.keepOut(edge.x, edge.z), keepFar: q.harbor.keepOut(at(1.75 + 4).x, at(1.75 + 4).z), u, v };
    }, id);
    expect(r.gate, `${id} 앞에서 가운데로`).toBe('wall');
    expect(r.keepCenter, `${id} 가운데는 내리지 않는 자리`).toBe(true);
    expect(r.keepEdge, `${id} 발자국 곁 0.8 m는 내리지 않는 자리`).toBe(true);
    expect(r.keepFar, `${id} 발자국에서 4 m 떨어지면 내릴 수 있다`).toBe(false);
    const inside = Math.abs(r.u) <= 1.75 && Math.abs(r.v) <= 3.0;
    expect(inside, `${id} 걸어서 발자국 안에 들어갔다(u ${r.u.toFixed(2)}, v ${r.v.toFixed(2)})`).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('F-4-3-5. 정보 화면의 \'실제와 다릅니다\' 문단에 방파제, 등대, 대합실 문구가 있다', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.locator('#bSettings').click();
  await expect(page.locator('#settings')).toHaveClass(/open/);
  await page.locator('#bAbout').click();
  await expect(page.locator('#about')).toHaveClass(/open/);
  await expect(page.locator('#aboutBody')).toContainText('방파제, 등대, 대합실은 모양과 자리를 줄여 넣은 것이라 실제 시설과 다릅니다.');
  expect(errors).toEqual([]);
});
