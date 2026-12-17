import { expect, test, type Page } from '@playwright/test';

// 권역 설명(src/data/regions.ts)을 코드가 읽는지 본다. 개발 서버에서만 생기는 시험 통로(window.__iiv)를 쓴다.
type Probe = {
  ready: boolean;
  region: string | null;
  startShiftH: number;
  bar: { name: string; crest: number } | null;
  road: { name: string } | null;
  crest: number | null;
  cardZones: { id: string }[];
  info: () => { calls: number; triangles: number };
};
declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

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

const probe = (page: Page) =>
  page.evaluate(() => {
    const q = window.__iiv as unknown as Probe;
    // 목섬 바닷길은 카드 구역이 두 개(모래톱, 목섬)라 같은 번호가 두 번 나온다. 번호만 모은다.
    const zones = [...new Set(q.cardZones.map((c) => c.id))].sort();
    return { region: q.region, shift: q.startShiftH, bar: q.bar?.name ?? null, road: q.road?.name ?? null, crest: q.crest, zones, calls: q.info().calls, tri: q.info().triangles };
  });

test('주소에 지형을 안 적으면 대이작도 권역: 풀등과 목섬 바닷길, 카드 구역 다섯 곳', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const p = await probe(page);
  expect(p.region).toBe('ijak');
  expect(p.shift).toBe(0);
  expect(p.bar).toBe('풀등');
  expect(p.road).toBe('목섬 바닷길');
  expect(p.zones).toEqual(['daeijak', 'mokseom-road', 'pul-deung', 'seungbong', 'soijak']);
  expect(p.calls).toBeLessThanOrEqual(150);
  expect(p.tri).toBeLessThanOrEqual(300_000);
  expect(errors).toEqual([]);
});

test('?terrain=practice-sea 는 연습 바다 권역: 연습 모래톱만, 카드 구역 없음', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?terrain=practice-sea');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const p = await probe(page);
  expect(p.region).toBe('practice');
  expect(p.shift).toBe(0);
  expect(p.bar).toBe('연습 모래톱');
  expect(p.road).toBeNull();
  expect(p.crest).toBe(-2);
  expect(p.zones).toEqual([]);
  expect(p.calls).toBeLessThanOrEqual(150);
  expect(errors).toEqual([]);
});

// 설계 07의 R-3: 덕적도 권역은 아직 권역 설명(regions.ts)과 장소 파일이 없다(R-4·R-6에서 더한다). 주소에 ?terrain=deokjeok 을 붙이면 윤곽·높이 지형만으로 열린다.
// 권역·모래톱·바닷길·카드 구역·선착장·이름표·수평선 띠는 없고, 시작 자리는 깊은 바다이며, 그리기 150번·삼각형 30만 개 안이다.
type DeokProbe = {
  startPose: { x: number; z: number; h: number };
  play: { depthAt: (x: number, z: number) => number };
  places: unknown;
  pierCount: number;
  labelCount: number;
  sea: { horizonStats: () => unknown };
};

test('?terrain=deokjeok 은 윤곽·지형만으로 오류 없이 열리고, 깊은 바다에서 시작하며 성능 목표 안이다', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?terrain=deokjeok');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const p = await probe(page);
  expect(p.region).toBeNull();
  expect(p.bar).toBeNull();
  expect(p.road).toBeNull();
  expect(p.zones).toEqual([]);
  expect(p.calls).toBeLessThanOrEqual(150);
  expect(p.tri).toBeLessThanOrEqual(300_000);
  const q = await page.evaluate(() => {
    const w = window.__iiv as unknown as DeokProbe;
    return { places: w.places ?? null, piers: w.pierCount, labels: w.labelCount, horizon: w.sea.horizonStats() ?? null, depth: w.play.depthAt(w.startPose.x, w.startPose.z) };
  });
  expect(q.places).toBeNull();
  expect(q.piers).toBe(0);
  expect(q.labels).toBe(0);
  expect(q.horizon).toBeNull();
  expect(q.depth).toBeGreaterThan(2); // 배가 뜨고도 남는 깊이(배 흘수 0.7 m)
  expect(errors).toEqual([]);
});

// 설계 05의 A-3: 대이작도 권역은 수평선에 '먼 섬 띠'가 두 겹으로 있다(그리기 2번, 삼각형 1만 개 안). 연습 바다에는 띠 파일이 없어 띠 없이 열리고
// 하늘에 그려 둔 가짜 먼 섬 무늬(uRidge)가 남는다. 띠를 껐다 켠 같은 장면의 차이로 '더해진 양'을 잰다(한 번의 계산 안에서 하므로 중간에 다른 그림이 끼지 않는다).
type HorizonProbe = {
  sea: {
    horizonStats: () => { layers: number; triangles: number; radius: number } | null;
    setHorizon: (d: unknown) => void;
    render: (dt: number) => void;
    info: () => { calls: number; triangles: number };
    U: { uRidge: { value: number } };
  };
};

test('대이작도 권역에는 수평선의 먼 섬 띠가 두 겹으로 있고(그리기 2번·삼각형 1만 개 안), 연습 바다에는 없다', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const a = await page.evaluate(async () => {
    const q = window.__iiv as unknown as HorizonProbe;
    const stats = q.sea.horizonStats();
    const ridgeOn = q.sea.U.uRidge.value;
    const data: unknown = await (await fetch('/terrain/ijak.horizon.json')).json();
    q.sea.render(0);
    const withBand = q.sea.info();
    q.sea.setHorizon(null);
    q.sea.render(0);
    const without = q.sea.info();
    const ridgeBack = q.sea.U.uRidge.value;
    q.sea.setHorizon(data);
    q.sea.render(0);
    const again = q.sea.info();
    return { stats, ridgeOn, withBand, without, ridgeBack, again };
  });
  expect(a.stats).not.toBeNull();
  expect(a.stats!.layers).toBe(2);
  expect(a.stats!.triangles).toBeLessThanOrEqual(10_000);
  expect(a.ridgeOn).toBe(0); // 진짜 띠가 있으면 하늘의 가짜 무늬는 끈다
  expect(a.withBand.calls - a.without.calls).toBe(2);
  expect(a.withBand.triangles - a.without.triangles).toBe(a.stats!.triangles);
  expect(a.ridgeBack).toBe(1); // 띠를 치우면 가짜 무늬로 돌아간다
  expect(a.again.calls).toBe(a.withBand.calls); // 다시 놓으면 그대로
  expect(a.withBand.calls).toBeLessThanOrEqual(150);
  expect(a.withBand.triangles).toBeLessThanOrEqual(300_000);
  expect(errors).toEqual([]);

  const b = await (async () => {
    await page.goto('/?terrain=practice-sea');
    await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
    return page.evaluate(() => {
      const q = window.__iiv as unknown as HorizonProbe;
      return { stats: q.sea.horizonStats(), ridge: q.sea.U.uRidge.value };
    });
  })();
  expect(b.stats).toBeNull();
  expect(b.ridge).toBe(1);
  expect(errors).toEqual([]);
});

// 설계 05의 A-2: 바다에서 보는 섬(사승봉도·상공경도·금도·하공경도·벌안(벌도))은 장소 파일의 '내리지 않는 구역'이라 [내리기]가 나오지 않는다.
// 가장 낮은 썰물 때 섬 둘레에서 배가 뜨는 자리를 훑는다. 구역을 끄면 내릴 수 있는 자리가 있고(시험이 헛돌지 않는다는 뜻),
// 구역을 켠 채 [내리기]가 나오는 자리는 내릴 마른 땅이 '내릴 수 있는 곳'(섬 카드 구역: 큰 세 섬·목섬·풀등·바닷길)의 것일 때만이어야 한다.
// 금도 바로 곁에는 목섬이, 훑는 범위 모서리에는 승봉도의 드러난 해변이 있어서 [내리기]가 나오는 것이 옳은 자리도 섞이기 때문이다.
// 마른 땅의 주인은 가장 가까운 윤곽(구역 다섯 섬 또는 섬 카드 구역)으로 정한다. 장소 파일의 실제 m를 게임 m로 바꾸는 길(main.ts)까지 이어서 보는 시험이다.
type LandProbe = {
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  scale: number;
  clock: { t: number; comp: number };
  play: {
    cfg: { noLanding?: (x: number, z: number) => boolean };
    boat: { x: number; z: number; v: number; grounded: boolean; push: unknown };
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    evalAct: () => 'land' | 'board' | 'push' | null;
  };
};

test('바다에서 보는 섬 다섯 곳 둘레에서는 [내리기]가 나오지 않는다', async ({ page }, info) => {
  test.setTimeout(300_000);
  test.skip(info.project.name !== 'desktop', '화면 크기와 상관없는 계산이라 컴퓨터 화면에서만');
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready === true);
  const r = await page.evaluate(async () => {
    const q = window.__iiv as unknown as LandProbe;
    const p = q.play;
    // 앞으로의 썰물 가운데 가장 낮은 때로 시간을 멈춘다
    let t = q.clock.t;
    let low = { t, lv: 99 };
    for (let i = 0; i < 40; i++) {
      const n = q.nextExtreme(t, 'low');
      if (n == null) break;
      const lv = q.level(n);
      if (lv < low.lv) low = { t: n, lv };
      t = n + 1;
    }
    q.clock.comp = 0;
    q.setT(low.t);
    p.refresh();
    const places = (await (await fetch('/terrain/ijak.places.json')).json()) as {
      cards?: { poly: [number, number][] }[];
      labels?: { name: string; x: number; z: number }[];
      noLanding?: { id: string; name: string; poly: [number, number][] }[];
    };
    const sc = q.scale;
    const zone = p.cfg.noLanding;
    // 윤곽을 게임 m로: 내릴 수 있는 곳(섬 카드 구역)과 내리지 않는 구역(바다에서 보는 섬)
    const toGame = (poly: [number, number][]) => poly.map((v) => [v[0] * sc, v[1] * sc] as [number, number]);
    const walk = (places.cards ?? []).map((c) => toGame(c.poly));
    const sea = (places.noLanding ?? []).map((z) => toGame(z.poly));
    const distTo = (poly: [number, number][], x: number, y: number): number => {
      let inside = false;
      let best = Infinity;
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const [ax, az] = poly[a];
        const [bx, bz] = poly[b];
        if (az > y !== bz > y && x < ((bx - ax) * (y - az)) / (bz - az) + ax) inside = !inside;
        const ex = ax - bx;
        const ez = az - bz;
        const l2 = ex * ex + ez * ez;
        const u = l2 ? Math.max(0, Math.min(1, ((x - bx) * ex + (y - bz) * ez) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - (bx + ex * u), y - (bz + ez * u)));
      }
      return inside ? 0 : best;
    };
    // 마른 땅 한 자리의 주인이 바다에서 보는 섬인가(가장 가까운 윤곽이 구역 쪽이면 그렇다)
    const seaOwned = (x: number, y: number): boolean => Math.min(...sea.map((w) => distTo(w, x, y))) < Math.min(...walk.map((w) => distTo(w, x, y)));
    const rows: { name: string; floating: number; landOff: number; landOn: number; landWalk: number; leaks: number }[] = [];
    for (const z of places.noLanding ?? []) {
      const xs = z.poly.map((v) => v[0] * sc);
      const zs = z.poly.map((v) => v[1] * sc);
      const pad = 70; // 게임 m. 구역 폭(실제 200 m = 게임 50)과 드러난 해변(실제 약 130 m)보다 넉넉히
      let floating = 0;
      let landOff = 0;
      let landOn = 0; // 구역을 켠 채 [내리기]가 나오는 자리 가운데 마른 땅의 주인이 바다에서 보는 섬이거나 이유를 알 수 없는 것
      let landWalk = 0; // 구역을 켠 채 [내리기]가 나오지만 내릴 땅이 내릴 수 있는 곳의 것인 자리(옳은 결과)
      let leaks = 0; // 위 landOn 자리에서 구역에 막히지 않은 마른 땅 가운데 바다에서 보는 섬의 것
      for (let x = Math.min(...xs) - pad; x <= Math.max(...xs) + pad; x += 8) {
        for (let y = Math.min(...zs) - pad; y <= Math.max(...zs) + pad; y += 8) {
          if (p.depthAt(x, y) < 0.8) continue; // 배가 뜨지 않는 자리
          floating++;
          p.boat.x = x;
          p.boat.z = y;
          p.boat.v = 0;
          p.boat.grounded = false;
          p.boat.push = null;
          p.cfg.noLanding = undefined; // 구역을 끈 채로: 내릴 수 있는가
          const off = p.evalAct() === 'land';
          p.cfg.noLanding = zone; // 구역을 켠 채로(구역은 땅을 더 적게 보이게만 하므로, 끈 채 못 내리면 켠 채로도 못 내린다)
          if (!off) continue;
          landOff++;
          if (p.evalAct() !== 'land') continue;
          // 내릴 수 있다고 나왔다: 내릴 거리(게임 40 m)보다 조금 넓게, 구역에 막히지 않은 마른 땅이 누구의 것인지 본다
          let own = 0;
          let other = 0;
          for (let dx = -44; dx <= 44; dx += 2) {
            for (let dy = -44; dy <= 44; dy += 2) {
              if (dx * dx + dy * dy > 44 * 44) continue;
              const hx = x + dx;
              const hy = y + dy;
              if (p.depthAt(hx, hy) >= -0.06 || zone?.(hx, hy)) continue; // 마른 땅이 아니거나, 구역에 막힌 땅
              if (seaOwned(hx, hy)) own++;
              else other++;
            }
          }
          leaks += own;
          if (own > 0 || other === 0) landOn++;
          else landWalk++;
        }
      }
      rows.push({ name: z.name, floating, landOff, landOn, landWalk, leaks });
    }
    // 대조: 목섬 둘레에서는 구역을 켠 채로도 내릴 수 있는 자리가 있다(금도 구역이 목섬을 막지 않는다)
    const mok = (places.labels ?? []).find((l) => l.name === '목섬');
    let mokLand = 0;
    let mokTried = 0;
    if (mok) {
      for (let x = mok.x * sc - 70; x <= mok.x * sc + 70; x += 4) {
        for (let y = mok.z * sc - 70; y <= mok.z * sc + 70; y += 4) {
          if (p.depthAt(x, y) < 0.8) continue;
          mokTried++;
          p.boat.x = x;
          p.boat.z = y;
          p.boat.v = 0;
          p.boat.grounded = false;
          p.boat.push = null;
          if (p.evalAct() === 'land') mokLand++;
        }
      }
    }
    p.cfg.noLanding = zone;
    return { low: low.lv, rows, mokTried, mokLand };
  });
  console.log(`가장 낮은 물높이 ${r.low.toFixed(2)} m, 구역별 결과 ${JSON.stringify(r.rows)}, 목섬 둘레 ${r.mokLand}/${r.mokTried}`);
  expect(r.low).toBeLessThan(-2);
  expect(r.rows.map((z) => z.name).sort()).toEqual(['금도', '벌안(벌도)', '사승봉도', '상공경도', '하공경도']);
  for (const z of r.rows) {
    expect(z.floating, `${z.name}: 배가 뜨는 자리`).toBeGreaterThan(20);
    expect(z.landOff, `${z.name}: 구역을 끄면 내릴 수 있는 자리`).toBeGreaterThan(0);
    expect(z.landOn, `${z.name}: 구역을 켜도 이 섬의 땅에 내릴 수 있다고 나오는 자리`).toBe(0);
    expect(z.leaks, `${z.name}: 구역에 막히지 않은 이 섬의 마른 땅`).toBe(0);
  }
  expect(r.mokTried, '목섬 둘레에서 배가 뜨는 자리').toBeGreaterThan(20);
  expect(r.mokLand, '목섬 둘레에서 구역을 켠 채 내릴 수 있는 자리').toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
