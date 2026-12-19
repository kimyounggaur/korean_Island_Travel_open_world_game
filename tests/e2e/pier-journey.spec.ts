import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { PierSite, Berth } from '../../src/world/pier-plan';

type Pt = { x: number; z: number };
type Probe = {
  ready: boolean;
  pierSites: PierSite[];
  clock: { t: number; comp: number; skipping: boolean };
  level: (t: number) => number;
  nextExtreme: (t: number, kind: 'low' | 'high') => number;
  setT: (t: number) => void;
  sync: () => void;
  play: PlaySession;
  assetsReady: Promise<string[]>;
  scenery: Record<string, unknown[]>;
  sea: { scene: { getObjectByName: (name: string) => { visible: boolean; parent: unknown } | undefined } };
  actors: { person: { position: { y: number } } };
  lever: { step: number };
  input: { camYaw: number; lookMoves: number };
  camFollow: { base: number };
};
test.use({ actionTimeout: 30_000 });

const PROP_IDS = ['pier_fender', 'pier_ladder', 'pier_lifebuoy', 'pier_rope', 'pier_sign', 'pier_lamp', 'pier_tide_post', 'pier_ramp'];

async function openVoyage(page: Page, query = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto('/' + query);
  await page.waitForFunction(() => (window.__iiv as unknown as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  return errors;
}

/** 개발 통로로 접근 재현 위치와 조석만 정한다. 정렬, 하선, 걸음, 재승선은 실제 게임 판정을 사용한다. */
async function placeBoat(page: Page, id: string, side?: -1 | 1): Promise<{ site: PierSite; berth: Berth; time: number; lv: number }> {
  const result = await page.evaluate(([pierId, preferred]) => {
    const q = window.__iiv as unknown as Probe;
    const site = q.pierSites.find((s) => s.id === pierId);
    const plan = site?.berths.map((b) => ({ side: b.side, enabled: b.enabled, reason: b.blockedReason, minWater: b.minWater, maxWater: b.maxWater }));
    if (!site || !site.ramp) return { problem: '검증된 경사로 없음', pierId, plan };
    const candidates = site.berths.filter((b) => b.enabled && (preferred === undefined || b.side === preferred));
    if (!candidates.length) return { problem: '이용 가능한 접안 면 없음', pierId, plan };
    const p = q.play;
    q.clock.comp = 0;
    for (const berth of candidates) {
      // 앞으로 5분이 유효한 시각을 찾는다. 범위는 실제 계획에 기록된 수심 상·하한을 따른다.
      for (let n = 0; n < 16 * 24 * 60; n++) {
        const t = 1.13 + n / 60;
        const water = q.level(t);
        if (water < berth.minWater || water > berth.maxWater) continue;
        if (Array.from({ length: 6 }, (_, i) => q.level(t + i / 60)).some((v) => v < berth.minWater || v > berth.maxWater)) continue;
        q.setT(t);
        Object.assign(p.boat, berth.boat, { v: 0, grounded: false, anchored: false, push: null });
        p.mode = 'boat';
        p.refresh();
        if (p.evalAct() !== 'land' || p.pierAssessment()?.berth?.pierId !== pierId) continue;
        q.sync();
        return { site, berth, time: t, lv: p.lv };
      }
    }
    return { problem: '16일 내 실제 하선 판정 통과 시각 없음', pierId, plan };
  }, [id, side] as const);
  if ('problem' in result) throw Error(JSON.stringify(result));
  return result;
}

function pierPoint(site: PierSite, s: number, t = 0): Pt {
  return { x: site.root.x + s * site.forward.x + t * site.right.x, z: site.root.z + s * site.forward.z + t * site.right.z };
}

const inland = (site: PierSite) => site.ramp!.inlandPath.map(({ s, t }) => pierPoint(site, s, t));

type WalkReport = { reached: boolean; supports: string[]; missed: boolean; maxError: number; position: Pt; height: number };
/** 매 걸음은 세션의 실제 update를 사용하며 좌표를 순간 이동하지 않는다. */
async function walkTo(page: Page, points: Pt[]): Promise<WalkReport> {
  return page.evaluate((waypoints) => {
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const supports = new Set<string>([p.walkSupport.kind]);
    let reached = true;
    let missed = p.missedOpen;
    let maxError = 0;
    for (const dest of waypoints) {
      for (let i = 0; i < 900; i++) {
        const dx = dest.x - p.pl.x;
        const dz = dest.z - p.pl.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.06) break;
        p.pl.yaw = Math.atan2(dx, dz);
        p.update(Math.min(0.05, dist / 2.8), { x: 0, y: 1 }, 0);
        supports.add(p.walkSupport.kind);
        if (p.missedOpen) { missed = true; break; }
      }
      const err = Math.hypot(dest.x - p.pl.x, dest.z - p.pl.z);
      maxError = Math.max(maxError, err);
      if (err >= 0.13 || missed) { reached = false; break; }
    }
    q.sync();
    return { reached, supports: [...supports], missed, maxError, position: { x: p.pl.x, z: p.pl.z }, height: p.walkSupport.y };
  }, points);
}

const snapshot = (page: Page) => page.evaluate(() => {
  const p = (window.__iiv as unknown as Probe).play;
  return {
    mode: p.mode, lv: p.lv, support: p.walkSupport, missed: p.missedOpen,
    boat: { x: p.boat.x, z: p.boat.z, h: p.boat.h, v: p.boat.v, anchored: p.boat.anchored },
    foot: { x: p.pl.x, z: p.pl.z }, moored: p.mooring?.berth.pierId ?? null, side: p.mooring?.berth.side ?? null,
  };
});
/** Touch via the visible element's actual hit point. This avoids waiting for
 * two GPU-rendered frames on headless software WebGL, while keeping hit testing. */
async function hit(page: Page, element: Locator, mobile = false): Promise<void> {
  await expect(element).toBeVisible();
  await expect(element).toBeEnabled();
  await element.evaluate(el => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  const bounds = await element.boundingBox();
  expect(bounds).not.toBeNull();
  const x = bounds!.x + bounds!.width / 2;
  const y = bounds!.y + bounds!.height / 2;
  expect(await element.evaluate((el, point) => {
    const top = document.elementFromPoint(point.x, point.y);
    return top === el || el.contains(top);
  }, { x, y }), '조작 단추 중심이 다른 화면에 가려지지 않는다').toBe(true);
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
const act = (page: Page, mobile: boolean) => mobile ? hit(page, page.locator('#act'), true) : page.keyboard.press('KeyE');

test('레버 조종을 켠 채 선착장 하선과 재승선 시 중립으로 돌아간다', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  const errors = await openVoyage(page);
  await page.locator('#bSettings').click();
  await expect(page.locator('#settings')).toHaveClass(/open/);
  const toggle = page.locator('#tgLever');
  await toggle.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  if (await toggle.getAttribute('aria-checked') !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.locator('#settings [data-close]').click();
  await expect(page.locator('#helm')).toBeVisible();
  await hit(page, page.locator('#lever [data-v="1"]'), isMobile);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).lever.step)).toBe(1);

  const { site } = await placeBoat(page, 'ijak-pier', 1);
  await expect(page.locator('#pierHud')).toBeVisible();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.input.camYaw = .8;
    q.input.lookMoves++;
  });
  await act(page, isMobile);
  await expect.poll(async () => (await snapshot(page)).mode).toBe('walk');
  expect((await snapshot(page)).moored).toBe(site.id);
  const landedCamera = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    return { look: q.input.camYaw, base: q.camFollow.base, yaw: q.play.pl.yaw };
  });
  expect(landedCamera.look).toBe(0);
  expect(Math.abs(Math.atan2(Math.sin(landedCamera.base - landedCamera.yaw), Math.cos(landedCamera.base - landedCamera.yaw)))).toBeLessThan(.01);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).lever.step)).toBe(0);
  await expect(page.locator('#helm')).toBeHidden();

  await expect(page.locator('#act')).toHaveText('배에 오르기');
  await expect(page.locator('#act')).toBeEnabled();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.input.camYaw = .8;
    q.input.lookMoves++;
  });
  await act(page, isMobile);
  await expect.poll(async () => (await snapshot(page)).mode).toBe('boat');
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).input.camYaw)).toBe(0);
  await expect(page.locator('#helm')).toBeVisible();
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).lever.step)).toBe(0);
  expect(errors).toEqual([]);
});

/** G04, G10–G12, G15, U01, U05: 실제 선착장 왕복. 터치 프로젝트에서도 같은 흐름을 실행한다. */
test('대이작 선착장: 접안 → 상판 → 경사로 → 육지 → 같은 사다리 → 출항', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  const errors = await openVoyage(page);
  const { site, berth } = await placeBoat(page, 'ijak-pier', 1);
  await expect(page.locator('#pierHud')).toBeVisible();
  await expect(page.locator('#act')).toBeEnabled();
  await act(page, isMobile);
  await expect.poll(async () => (await snapshot(page)).mode).toBe('walk');
  const landed = await snapshot(page);
  expect(landed.moored).toBe(site.id);
  expect(landed.side).toBe(berth.side);
  expect(landed.boat.anchored).toBe(true);
  expect(landed.boat.v).toBe(0);
  expect(landed.support.kind).toBe('deck');
  expect(landed.support.y).toBeCloseTo(5.10, 3);
  expect(Math.hypot(landed.foot.x - berth.foot.x, landed.foot.z - berth.foot.z)).toBeLessThan(0.05);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).actors.person.position.y), { timeout: 60_000 }).toBeCloseTo(5.10, 1);

  // 같은 잔교의 반대쪽에서는 배를 원격으로 부를 수 없다.
  const other = await walkTo(page, [pierPoint(site, site.len - 3, -berth.side * 0.6)]);
  expect(other.reached, JSON.stringify(other)).toBe(true);
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).play.evalAct())).toBeNull();

  const toLand = await walkTo(page, [
    pierPoint(site, site.len - 3),
    pierPoint(site, 0),
    pierPoint(site, -site.ramp!.length / 2),
    ...inland(site),
  ]);
  expect(toLand.reached, JSON.stringify(toLand)).toBe(true);
  expect(toLand.supports).toEqual(expect.arrayContaining(['deck', 'ramp', 'ground']));
  expect(toLand.missed).toBe(false);
  expect((await snapshot(page)).moored).toBe(site.id);
  expect(await page.evaluate(() => (window.__iiv as unknown as Probe).play.evalAct())).toBeNull();

  const back = await walkTo(page, [...inland(site).reverse(), pierPoint(site, 0), pierPoint(site, site.len - 3), berth.foot]);
  expect(back.reached, JSON.stringify(back)).toBe(true);
  expect(back.supports).toEqual(expect.arrayContaining(['ground', 'ramp', 'deck']));
  const standing = await snapshot(page);
  expect(standing.boat.x).toBeCloseTo(landed.boat.x, 3);
  expect(standing.boat.z).toBeCloseTo(landed.boat.z, 3);
  await expect(page.locator('#act')).toBeEnabled();
  await act(page, isMobile);
  await expect.poll(async () => (await snapshot(page)).mode).toBe('boat');
  const boarded = await snapshot(page);
  expect(boarded.moored).toBeNull();
  expect(boarded.boat.anchored).toBe(false);
  expect(boarded.boat.x).toBeCloseTo(landed.boat.x, 2);
  expect(boarded.boat.z).toBeCloseTo(landed.boat.z, 2);
  const sailed = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const before = { x: p.boat.x, z: p.boat.z };
    for (let i = 0; i < 240; i++) {
      p.update(0.05, { x: 0, y: 1 }, 0);
      if (Math.hypot(p.boat.x - before.x, p.boat.z - before.z) >= 12.05) break;
    }
    return { distance: Math.hypot(p.boat.x - before.x, p.boat.z - before.z), grounded: p.boat.grounded };
  });
  expect(sailed.distance).toBeGreaterThanOrEqual(12);
  expect(sailed.grounded).toBe(false);
  expect(errors).toEqual([]);
});

test('승봉도와 소이작의 공개 접안 면마다 육지에 도착하고 같은 배로 돌아온다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '섬별 지형과 양측 판정은 한 환경에서 검증');
  test.setTimeout(240_000);
  const errors = await openVoyage(page);
  const plans = await page.evaluate(() => (window.__iiv as unknown as Probe).pierSites.map((site) => ({
    id: site.id,
    berths: site.berths.map((b) => ({ side: b.side, enabled: b.enabled, reason: b.blockedReason })),
  })));
  for (const id of ['seungbong-pier', 'soijak-pier']) {
    const plan = plans.find((p) => p.id === id);
    expect(plan, id).toBeDefined();
    for (const side of [-1, 1] as const) {
      const entry = plan!.berths.find(b => b.side === side)!;
      expect(entry.enabled, id + ':' + side + ' ' + JSON.stringify(entry)).toBe(true);
      const { site, berth } = await placeBoat(page, id, side);
      await expect(page.locator('#act')).toBeEnabled();
      await page.keyboard.press('KeyE');
      await expect.poll(async () => (await snapshot(page)).mode).toBe('walk');
      const landed = await snapshot(page);
      const journey = await walkTo(page, [pierPoint(site, site.len - 3), pierPoint(site, 0), ...inland(site), ...inland(site).reverse(), pierPoint(site, 0), pierPoint(site, site.len - 3), berth.foot]);
      expect(journey.reached, id + ':' + side + ' ' + JSON.stringify(journey)).toBe(true);
      expect(journey.supports).toEqual(expect.arrayContaining(['deck', 'ramp', 'ground']));
      await expect(page.locator('#act')).toBeEnabled();
      await page.keyboard.press('KeyE');
      await expect.poll(async () => (await snapshot(page)).mode).toBe('boat');
      const returned = await snapshot(page);
      expect(returned.moored).toBeNull();
      expect(returned.boat.x).toBeCloseTo(landed.boat.x, 3);
      expect(returned.boat.z).toBeCloseTo(landed.boat.z, 3);
      // 다음 면 시험은 전환 애니메이션이 끝난 뒤 시작한다.
      await page.evaluate(() => (window.__iiv as unknown as Probe).play.update(0.25, { x: 0, y: 0 }, 0));
    }
  }
  expect(errors).toEqual([]);
});

/** G12/G13/U01: 보이던 행동도 수위가 바뀌면 거부되고, 조석 대기로 배를 잃지 않는다. */
test('썰물에는 오래된 하선 명령을 거부하고, 계류 배는 물때 대기 뒤 재승선한다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '세션·조석 회귀는 한 환경에서 검증');
  test.setTimeout(180_000);
  const errors = await openVoyage(page);
  const { site, berth, time } = await placeBoat(page, 'ijak-pier', -1);
  const stale = await page.evaluate((usableTime) => {
    const q = window.__iiv as unknown as Probe;
    const p = q.play;
    const before = { x: p.boat.x, z: p.boat.z };
    const shown = p.displayAct();
    q.setT(q.nextExtreme(usableTime, 'low'));
    const did = p.doAct();
    return { shown, did, mode: p.mode, moved: Math.hypot(p.boat.x - before.x, p.boat.z - before.z) };
  }, time);
  expect(stale).toEqual({ shown: 'land', did: null, mode: 'boat', moved: 0 });
  // 같은 안전한 시각으로 돌아와 정상 하선한다.
  await page.evaluate((t) => {
    const q = window.__iiv as unknown as Probe;
    q.setT(t);
    // 높이가 다시 올라오면 실제 세션 한 프레임으로 좌초 여부를 갱신한다.
    q.play.update(0.05, { x: 0, y: 0 }, 0);
    q.sync();
  }, time);
  await expect(page.locator('#act')).toHaveText('선착장에 내리기');
  await expect(page.locator('#act')).toBeEnabled();
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('walk');
  const initial = await snapshot(page);
  await page.evaluate((t) => {
    const q = window.__iiv as unknown as Probe;
    q.setT(q.nextExtreme(t, 'low'));
    q.play.refresh();
    q.sync();
  }, time);
  // 물이 빠진 상판에서는 경고나 물때 놓침 없이 배가 같은 위치를 유지한다.
  expect((await snapshot(page)).missed).toBe(false);
  await expect(page.locator('#pierWait')).toBeVisible();
  await expect(page.locator('#act')).toBeDisabled();
  const old = await page.evaluate(() => (window.__iiv as unknown as Probe).clock.t);
  await hit(page, page.locator('#pierWait'));
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).clock.t), { timeout: 60_000 }).toBeGreaterThan(old);
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Probe).clock.skipping), { timeout: 60_000 }).toBe(false);
  const waited = await snapshot(page);
  expect(waited.mode).toBe('walk');
  expect(waited.moored).toBe(site.id);
  expect(waited.side).toBe(berth.side);
  expect(waited.boat.x).toBeCloseTo(initial.boat.x, 4);
  expect(waited.boat.z).toBeCloseTo(initial.boat.z, 4);
  expect(waited.missed).toBe(false);
  await expect(page.locator('#act')).toBeEnabled();
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('boat');
  expect(errors).toEqual([]);
});

/** G07/G08: 선체의 긴 축도 잔교 충돌에 포함한다. */
test('선착장 측면으로 선박을 몰아도 선체가 잔교 아래로 들어가지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '선체 충돌은 한 환경에서 검증');
  await openVoyage(page);
  const { site, berth } = await placeBoat(page, 'ijak-pier');
  const start = pierPoint(site, site.len - 3, berth.side * 10);
  const result = await page.evaluate(({ s, b, start }) => {
    const p = (window.__iiv as unknown as Probe).play;
    Object.assign(p.boat, start, { h: Math.atan2(-b.side * s.right.x, -b.side * s.right.z), v: 0, grounded: false, anchored: false, push: null });
    let minOff = 100;
    for (let i = 0; i < 100; i++) {
      p.update(0.12, { x: 0, y: 1 }, 0);
      minOff = Math.min(minOff, b.side * ((p.boat.x - s.root.x) * s.right.x + (p.boat.z - s.root.z) * s.right.z));
    }
    return { minOff, mode: p.mode };
  }, { s: site, b: berth, start });
  expect(result.mode).toBe('boat');
  // 반폭 1.5 + 선수 쪽 반길이 3.2. 완충재가 있는 곳에서는 더 여유를 둔다.
  expect(result.minOff).toBeGreaterThanOrEqual(4.69);
});

/** A01: 필수 모형이 없더라도 판정과 보행면, 조작은 남는다. */
test('연습 바다의 필수 모형 세 개를 받지 못해도 잔교를 왕복할 수 있다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '파일 실패 검사는 한 번 수행');
  const seen: string[] = [];
  page.on('request', (r) => {
    const match = /\/models\/([a-z_]+)\.glb(?:\?|$)/.exec(r.url());
    if (match) seen.push(match[1]);
  });
  await page.route(/\/models\/(pier_fender|pier_ladder|pier_ramp)\.glb/, (r) => r.abort());
  const errors = await openVoyage(page, '?terrain=practice-sea');
  const { site, berth } = await placeBoat(page, 'practice-pier');
  const modelState = await page.evaluate(async (ids) => {
    const q = window.__iiv as unknown as Probe;
    const loaded = await q.assetsReady;
    const fallback = Object.fromEntries(ids.map((id) => {
      let node = q.sea.scene.getObjectByName(id);
      let visible = !!node;
      while (node) {
        if (node.visible === false) visible = false;
        node = node.parent as typeof node;
      }
      return [id, visible];
    }));
    return { loaded, planned: Object.fromEntries(ids.map((id) => [id, q.scenery[id]?.length ?? 0])), fallback };
  }, PROP_IDS);
  for (const id of ['pier_fender', 'pier_ladder', 'pier_ramp']) {
    expect(seen, id).toContain(id);
    expect(modelState.loaded, id).not.toContain(id);
    expect(modelState.fallback[id], id + ' 대체 도형').toBe(true);
  }
  for (const id of PROP_IDS) {
    expect(seen.filter((s) => s === id).length, id).toBeLessThanOrEqual(1);
    if (!modelState.planned[id]) expect(seen, id).not.toContain(id);
  }
  await expect(page.locator('#act')).toBeEnabled();
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('walk');
  const journey = await walkTo(page, [pierPoint(site, site.len - 3), pierPoint(site, 0), ...inland(site), ...inland(site).reverse(), pierPoint(site, 0), pierPoint(site, site.len - 3), berth.foot]);
  expect(journey.reached, JSON.stringify(journey)).toBe(true);
  expect(journey.supports).toEqual(expect.arrayContaining(['deck', 'ramp', 'ground']));
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('boat');
  expect(errors).toEqual([]);
});

/** U02/U03: 해도 목록과 검색이 같은 선착장을 열고 실제 플레이어는 이동하지 않는다. */
test('해도 선착장 목록과 검색에서 같은 정보와 양쪽 조석 상태를 읽는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '검색과 해도 연동은 공통 데이터에서 확인');
  test.setTimeout(180_000);
  const errors = await openVoyage(page);
  const time = await page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    q.clock.comp = 0;
    return q.clock.t;
  });
  const initial = await snapshot(page);
  await hit(page, page.locator('#bMap'));
  const item = page.locator("#mapPlaces button[data-map-kind='pier'][data-map-id='ijak-pier']");
  const list = page.locator('#mapListPanel');
  if (!(await item.isVisible())) await hit(page, list.locator('summary'));
  await expect(item).toBeVisible();
  await hit(page, item);
  await expect(page.locator('#mapInfo')).toContainText('선착장');
  await expect(page.locator('#mapPierLeft')).toBeVisible();
  await expect(page.locator('#mapPierRight')).toBeVisible();
  const high = await page.locator('#mapPierTide').innerText();
  await page.evaluate((t) => {
    const q = window.__iiv as unknown as Probe;
    q.setT(q.nextExtreme(t, 'low'));
    q.play.refresh();
  }, time);
  await expect.poll(() => page.locator('#mapPierTide').innerText(), { timeout: 60_000 }).not.toBe(high);
  await hit(page, page.locator('#mapSelectionClose'));
  await hit(page, page.locator('#seaMap [data-close]'));
  await hit(page, page.locator('#bSearch'));
  await page.locator('#searchInput').fill('대이작 선착장');
  await hit(page, page.locator("#searchResults button[data-kind='pier']").first());
  await expect(page.locator('#seaMap')).toHaveClass(/open/);
  await expect(page.locator('#mapInfo')).toContainText('선착장');
  await expect(page.locator('#mapPierLeft')).toBeVisible();
  await expect(page.locator('#mapPierRight')).toBeVisible();
  const after = await snapshot(page);
  expect(after.mode).toBe('boat');
  expect(after.boat.x).toBeCloseTo(initial.boat.x, 4);
  expect(after.boat.z).toBeCloseTo(initial.boat.z, 4);
  expect(errors).toEqual([]);
});
