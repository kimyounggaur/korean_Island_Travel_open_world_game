import { expect, test, type Page } from '@playwright/test';

// 작은 해도(미니맵, 구상 08의 M-1): 컴퓨터·폰 세로·폰 가로 화면에서
// 보임·크기·자리, 가운데가 몸을 따라가는 것, 배 방향 쐐기, 물때에 따라 모래톱이 나타났다 사라지는 것,
// 눌러서 해도 열기, 가려지는 때(시작 화면·관측 사진기·시트), 설정 끄기와 기억, 연습 바다, 그리기·삼각형 수 불변을 본다.
// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 자리와 시간을 정해 놓고, 작은 해도의 캔버스 픽셀을 직접 읽는다.
type Spot = { id: string; name: string; x: number; z: number };
type Iiv = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { t: number; comp: number };
  bar: { x: number; z: number; crest: number } | null;
  obsSpots: Spot[];
  info: () => { calls: number; triangles: number };
  sync: () => void;
  mini: {
    size: number;
    draws: number;
    repaints: number;
    center: { x: number; z: number };
    toPx: (x: number, z: number) => [number, number] | null;
  };
  miniRefresh: () => void;
  settings: { value: { miniMap: boolean } };
  play: {
    mode: 'boat' | 'walk';
    lv: number;
    boat: { x: number; z: number; h: number; v: number; push: unknown };
    pl: { x: number; z: number };
    refresh: () => void;
  };
};

/** 화면마다 작은 해도의 바깥 한 변(CSS px): 컴퓨터 160, 폰 세로 100, 폰 가로 104(테두리 포함) */
const OUTER: Record<string, number> = { desktop: 160, phone: 100, 'phone-landscape': 104 };

/** 화면 높이 480 px 이하(가로 폰)에서는 작은 해도가 숨는다(styles.css). 보이는 것을 재는 시험은 그 화면에서 건너뛴다 */
const isShort = (page: Page): boolean => (page.viewportSize()?.height ?? 0) <= 480;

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

async function openGame(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

/** 작은 해도가 한 번 이상 그려질 때까지 기다린다 */
async function waitDrawn(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).mini.draws),
    { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeGreaterThan(0);
}

/** 시간을 멈추고 t로 옮긴다 */
async function freezeAt(page: Page, t: number): Promise<void> {
  await page.evaluate((tt) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.setT(tt);
    q.play.refresh();
  }, t);
}

/** 배를 (x, z)에 멈춰 세우고 방향을 h로 하고, 작은 해도를 바로 다시 그린다 */
async function putBoat(page: Page, x: number, z: number, h: number): Promise<void> {
  await page.evaluate(
    ([bx, bz, bh]) => {
      const q = window.__iiv as unknown as Iiv;
      q.play.boat.x = bx;
      q.play.boat.z = bz;
      q.play.boat.h = bh;
      q.play.boat.v = 0;
      q.play.boat.push = null;
      q.sync();
      q.miniRefresh();
    },
    [x, z, h],
  );
}

/** 작은 해도 캔버스에서 주황(내 모양)이 있는 가장 바깥 자리를 그림 가운데에서부터 재서(CSS px) 돌려준다. 없으면 null */
async function orangeExtent(page: Page): Promise<{ left: number; right: number; up: number; down: number; n: number } | null> {
  return page.evaluate(() => {
    const cv = document.getElementById('miniCv') as HTMLCanvasElement;
    const k = cv.width / cv.clientWidth;
    const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
    const cx = cv.width / 2;
    const cy = cv.height / 2;
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    let n = 0;
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (d[i] > 235 && Math.abs(d[i + 1] - 106) < 25 && Math.abs(d[i + 2] - 61) < 25) {
          n++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (n === 0) return null;
    return { left: (cx - minX) / k, right: (maxX + 1 - cx) / k, up: (cy - minY) / k, down: (maxY + 1 - cy) / k, n };
  });
}

/**
 * 주황(내 모양) 픽셀을 그림 가운데에서 진행 방향(sin h, cos h)으로 얼마나 멀리까지 뻗었나(front)와
 * 그 반대쪽으로 얼마나 멀리까지 뻗었나(rear)를 CSS px로 잰다. 뾰족한 끝이 앞이라 front가 rear보다 길다.
 */
async function orangeReach(page: Page, h: number): Promise<{ front: number; rear: number; n: number }> {
  return page.evaluate((hh) => {
    const cv = document.getElementById('miniCv') as HTMLCanvasElement;
    const k = cv.width / cv.clientWidth;
    const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
    const cx = cv.width / 2;
    const cy = cv.height / 2;
    const dx = Math.sin(hh);
    const dy = Math.cos(hh);
    let front = -1e9;
    let rear = -1e9;
    let n = 0;
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (d[i] > 235 && Math.abs(d[i + 1] - 106) < 25 && Math.abs(d[i + 2] - 61) < 25) {
          n++;
          const p = ((x + 0.5 - cx) * dx + (y + 0.5 - cy) * dy) / k;
          if (p > front) front = p;
          if (-p > rear) rear = -p;
        }
      }
    }
    return { front, rear, n };
  }, h);
}

/** 작은 해도에서 게임 좌표 (x, z) 둘레(CSS px 반지름 r)의 '드러난 모래' 색(238·216·152) 픽셀 수 */
async function sandAround(page: Page, x: number, z: number, r: number): Promise<number> {
  return page.evaluate(
    ([gx, gz, rad]) => {
      const q = window.__iiv as unknown as Iiv;
      const cv = document.getElementById('miniCv') as HTMLCanvasElement;
      const p = q.mini.toPx(gx, gz);
      if (!p) return -1;
      const k = cv.width / cv.clientWidth;
      const x0 = Math.max(0, Math.floor((p[0] - rad) * k));
      const y0 = Math.max(0, Math.floor((p[1] - rad) * k));
      const w = Math.min(cv.width - x0, Math.ceil(rad * 2 * k));
      const h = Math.min(cv.height - y0, Math.ceil(rad * 2 * k));
      if (w <= 0 || h <= 0) return 0;
      const d = cv.getContext('2d')!.getImageData(x0, y0, w, h).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) // 모래 색(고지도 리마스터 뒤의 칠 색 225,188,114; 공통 칠 규칙을 따른다)
      if (Math.abs(d[i] - 225) < 7 && Math.abs(d[i + 1] - 188) < 7 && Math.abs(d[i + 2] - 114) < 7) n++;
      return n;
    },
    [x, z, r],
  );
}

test.describe('작은 해도', () => {
  test('시작 화면에서는 없고, 출항하면 오른쪽 위 단추 아래에 화면에 맞는 크기로 그려진다', async ({ page }, info) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await page.goto('/');
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await expect(page.locator('#miniMap')).toBeHidden(); // 시작 화면: 보이지 않는다
    await page.locator('#go').click();
    await expect(page.locator('#start')).toBeHidden();
    await expect(page.locator('#miniMap')).toBeVisible();
    await waitDrawn(page);

    const want = OUTER[info.project.name];
    const g = await page.evaluate(() => {
      const r = (sel: string) => {
        const b = document.querySelector(sel)!.getBoundingClientRect();
        return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom };
      };
      const q = window.__iiv as unknown as Iiv;
      const cv = document.getElementById('miniCv') as HTMLCanvasElement;
      const others = ['#tide', '#bMap', '#bJournal', '#bSettings', '#viewb', '#shot', '#act'].map((s) => ({ s, ...r(s) }));
      return {
        mini: r('#miniMap'),
        tools: r('#tools'),
        others,
        vw: innerWidth,
        vh: innerHeight,
        cv: { w: cv.width, h: cv.height, css: cv.clientWidth },
        size: q.mini.size,
        draws: q.mini.draws,
      };
    });
    expect(g.mini.w, '바깥 너비').toBeCloseTo(want, 0);
    expect(g.mini.h, '바깥 높이').toBeCloseTo(want, 0);
    expect(g.mini.right, '오른쪽 끝').toBeCloseTo(g.vw - 10, 0);
    expect(g.mini.y, '오른쪽 위 단추 줄 8 px 아래').toBeCloseTo(g.tools.bottom + 8, 0);
    expect(g.mini.bottom).toBeLessThanOrEqual(g.vh);
    // 그림 한 변은 테두리(1 px씩)를 뺀 값, 캔버스 픽셀은 그 값의 1~2배(고밀도 화면)
    expect(g.size).toBe(want - 2);
    expect(g.cv.css).toBe(want - 2);
    expect(g.cv.w).toBeGreaterThanOrEqual(g.cv.css);
    expect(g.cv.w).toBeLessThanOrEqual(g.cv.css * 2);
    expect(g.cv.h).toBe(g.cv.w);
    // 물때 카드·위쪽 단추·아래쪽 단추와 겹치지 않는다
    const hit = g.others.filter((o) => !(o.right <= g.mini.x + 0.5 || o.x >= g.mini.right - 0.5 || o.bottom <= g.mini.y + 0.5 || o.y >= g.mini.bottom - 0.5)).map((o) => o.s);
    expect(hit, '작은 해도와 겹친 것').toEqual([]);

    // 그려진 내용: 배 모양(주황)이 있고, 바다색 바탕이다
    const o = await orangeExtent(page);
    expect(o, '주황 배 모양').not.toBeNull();
    expect(o!.n).toBeGreaterThan(20);
    await shot(page, `mini-start-${info.project.name}`);
    expect(errors).toEqual([]);
  });

  test('가로 폰처럼 화면이 짧으면(높이 480 px 이하) 출항해도 작은 해도는 숨고, 사진 단추를 가리지 않는다', async ({ page }) => {
    test.setTimeout(120_000);
    test.skip(!isShort(page), '화면이 짧은 가로 폰에서만 본다');
    const errors = watchErrors(page);
    await openGame(page);
    await expect(page.locator('#miniMap')).toBeHidden();
    await expect(page.locator('#shot')).toBeVisible();
    // 사진 단추의 가운데에 다른 것이 있으면(작은 해도 등) 누를 수 없다
    const reachable = await page.locator('#shot').evaluate((el) => {
      const b = el.getBoundingClientRect();
      const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return e === el || el.contains(e);
    });
    expect(reachable, '사진 단추의 가운데가 가려지지 않았다').toBe(true);
    expect(errors).toEqual([]);
  });

  test('가운데가 배를 따라가고, 쐐기가 배가 향한 쪽을 가리킨다', async ({ page }, info) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });
    const p0 = await page.evaluate(() => {
      const b = (window.__iiv as unknown as Iiv).play.boat;
      return { x: b.x, z: b.z };
    });

    // 1) 배를 여러 자리로 옮기면 그림의 가운데도 그 자리다(북쪽 위 고정이라 그림 자체는 돌지 않는다)
    for (const [dx, dz] of [
      [0, 0],
      [60, -40],
      [-90, 70],
    ]) {
      await putBoat(page, p0.x + dx, p0.z + dz, 0);
      const c = await page.evaluate(() => (window.__iiv as unknown as Iiv).mini.center);
      expect(c.x).toBeCloseTo(p0.x + dx, 6);
      expect(c.z).toBeCloseTo(p0.z + dz, 6);
    }

    // 2) 쐐기의 뾰족한 끝이 향하는 쪽으로 더 길게 뻗는다: 여덟 방향(남·남동·동·북동·북·북서·서·남서)에서 앞 길이가 뒤 길이보다 길다
    const diffs: number[] = [];
    for (let i = 0; i < 8; i++) {
      const h = (i * Math.PI) / 4;
      await putBoat(page, p0.x, p0.z, h);
      const r = await orangeReach(page, h);
      expect(r.n, `방향 ${i}: 주황 픽셀`).toBeGreaterThan(20);
      diffs.push(r.front - r.rear);
    }
    const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
    expect(mean, `앞뒤 길이 차의 평균(방향별 ${diffs.map((d) => d.toFixed(2)).join(', ')})`).toBeGreaterThan(0.4);
    for (const d of diffs) expect(d, `방향별 앞뒤 길이 차(${diffs.map((x) => x.toFixed(2)).join(', ')})`).toBeGreaterThan(-0.3);

    // 3) 걷는 중에는 쐐기 대신 점이고, 가운데는 사람이다
    const walk = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const was = q.play.mode;
      const b = q.play.boat;
      q.play.mode = 'walk';
      q.play.pl.x = b.x + 30;
      q.play.pl.z = b.z - 20;
      q.miniRefresh();
      const c = q.mini.center;
      const want = { x: q.play.pl.x, z: q.play.pl.z };
      q.play.mode = was;
      return { c, want };
    });
    expect(walk.c.x).toBeCloseTo(walk.want.x, 6);
    expect(walk.c.z).toBeCloseTo(walk.want.z, 6);
    await shot(page, `mini-heading-${info.project.name}`);
    expect(errors).toEqual([]);
  });

  test('걷는 중에는 점으로 그려진다(모양이 방향 없이 둥글다)', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(120_000);
    await openGame(page);
    await waitDrawn(page);
    const ext = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      const was = q.play.mode;
      q.play.mode = 'walk';
      q.play.pl.x = q.play.boat.x;
      q.play.pl.z = q.play.boat.z;
      q.miniRefresh();
      const cv = document.getElementById('miniCv') as HTMLCanvasElement;
      const k = cv.width / cv.clientWidth;
      const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      const cx = cv.width / 2;
      const cy = cv.height / 2;
      let minX = 1e9;
      let maxX = -1e9;
      let minY = 1e9;
      let maxY = -1e9;
      let n = 0;
      for (let y = 0; y < cv.height; y++)
        for (let x = 0; x < cv.width; x++) {
          const i = (y * cv.width + x) * 4;
          if (d[i] > 235 && Math.abs(d[i + 1] - 106) < 25 && Math.abs(d[i + 2] - 61) < 25) {
            n++;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      q.play.mode = was;
      return n === 0 ? null : { left: (cx - minX) / k, right: (maxX + 1 - cx) / k, up: (cy - minY) / k, down: (maxY + 1 - cy) / k, n };
    });
    expect(ext).not.toBeNull();
    expect(Math.abs(ext!.right - ext!.left)).toBeLessThan(1.2);
    expect(Math.abs(ext!.down - ext!.up)).toBeLessThan(1.2);
    expect(ext!.n).toBeGreaterThan(10);
  });

  test('배가 움직이는 동안 가운데가 배를 따라온다(키를 누르고 가기)', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 300_000 : 120_000);
    await openGame(page);
    await waitDrawn(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });
    const start = await page.evaluate(() => ({ ...(window.__iiv as unknown as Iiv).mini.center }));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(2500);
    await expect.poll(async () => {
      const centre = await page.evaluate(() => ({ ...(window.__iiv as unknown as Iiv).mini.center }));
      return Math.hypot(centre.x - start.x, centre.z - start.z);
    }, { timeout: process.env.PW_SWIFTSHADER === '1' ? 120_000 : 15_000 }).toBeGreaterThan(0.5);
    const mid = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return { c: { ...q.mini.center }, b: { x: q.play.boat.x, z: q.play.boat.z, v: q.play.boat.v } };
    });
    await page.keyboard.up('KeyW');
    expect(mid.b.v, '배가 앞으로 가고 있다').toBeGreaterThan(0.3);
    const moved = Math.hypot(mid.c.x - start.x, mid.c.z - start.z);
    expect(moved, '작은 해도의 가운데가 움직였다').toBeGreaterThan(0.5);
    // 그림은 최대 한 번(프레임) 늦게 따라오므로 몇 m 안이면 배를 따라가는 것이다
    expect(Math.hypot(mid.c.x - mid.b.x, mid.c.z - mid.b.z), '가운데와 배의 거리').toBeLessThan(8);
  });

  test('물이 빠지면 모래톱이 나타나고 물이 차면 사라진다(큰 해도와 같은 색)', async ({ page }, info) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    const bar = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      return q.bar!;
    });
    // 배는 풀등 가운데에서 남쪽으로 150 m 떨어진 곳에 둔다. 풀등 가운데가 작은 해도 안(반지름 250 m)에 들고,
    // 가운데 쐐기가 풀등 둘레의 표본 자리를 가리지 않는다. 자리는 장소 파일이 바뀌어도 시험이 흔들리지 않도록 풀등에서 잡는다
    const sp = { x: bar.x, z: bar.z + 150 };
    const dist = Math.hypot(sp.x - bar.x, sp.z - bar.z);
    expect(dist, '배에서 풀등 가운데까지(작은 해도의 보이는 반지름 250 m 안)').toBeLessThan(230);
    const R = Math.max(10, Math.min(24, Math.round((OUTER[info.project.name] - 2) / 7)));

    // 밀물(풀등이 잠긴 때): 풀등 둘레에 드러난 모래가 거의 없다
    const tHigh = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'high')!;
    });
    await freezeAt(page, tHigh);
    await putBoat(page, sp.x, sp.z, 0);
    const high = await sandAround(page, bar.x, bar.z, R);
    expect(high, '밀물일 때 풀등 둘레의 모래 색').toBeLessThan(20);
    await shot(page, `mini-high-${info.project.name}`);

    // 썰물: 바탕이 다시 칠해져 풀등이 드러난다
    const tLow = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    const before = await page.evaluate(() => (window.__iiv as unknown as Iiv).mini.repaints);
    await freezeAt(page, tLow);
    await putBoat(page, sp.x, sp.z, 0);
    const low = await sandAround(page, bar.x, bar.z, R);
    const after = await page.evaluate(() => (window.__iiv as unknown as Iiv).mini.repaints);
    expect(after, '물높이가 많이 바뀌면 바탕을 다시 칠한다').toBeGreaterThan(before);
    expect(low, '썰물일 때 풀등 둘레의 모래 색').toBeGreaterThan(high + 40);
    await shot(page, `mini-low-${info.project.name}`);

    // 다시 밀물: 사라진다
    await freezeAt(page, tHigh);
    await putBoat(page, sp.x, sp.z, 0);
    expect(await sandAround(page, bar.x, bar.z, R), '다시 밀물이면 모래가 사라진다').toBeLessThan(20);
    expect(errors).toEqual([]);
  });

  test('작은 해도를 누르면 해도가 열리고, 해도 단추와 M 키는 그대로 된다', async ({ page }, info) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await page.locator('#miniMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await expect(page.locator('#miniMap')).toBeHidden(); // 시트가 열려 있는 동안은 가려진다
    await page.getByRole('button', { name: '해도 닫기' }).click();
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    await expect(page.locator('#miniMap')).toBeVisible();

    await page.locator('#bMap').click(); // 해도 단추는 그대로
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await page.getByRole('button', { name: '해도 닫기' }).click();
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);

    if (info.project.name === 'desktop') {
      await page.keyboard.press('KeyM'); // M 키도 그대로
      await expect(page.locator('#seaMap')).toHaveClass(/open/);
      await page.keyboard.press('KeyM');
      await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    }
    // 키보드: 단추에 초점을 두고 Enter로도 열린다
    await page.locator('#miniMap').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    expect(errors).toEqual([]);
  });

  test('열린 시트가 있는 동안과 관측 사진기가 열린 동안에는 보이지 않고, 닫으면 다시 보인다', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await expect(page.locator('#miniMap')).toBeVisible();

    for (const [open, sheet] of [
      ['#bSettings', '#settings'],
      ['#bJournal', '#journal'],
    ] as const) {
      await page.locator(open).click();
      await expect(page.locator(sheet)).toHaveClass(/open/);
      await expect(page.locator('#miniMap'), `${sheet}가 열린 동안`).toBeHidden();
      await page.locator(`${sheet} [data-close]`).click();
      await expect(page.locator(sheet)).not.toHaveClass(/open/);
      await expect(page.locator('#miniMap')).toBeVisible();
    }

    // 관측 사진기: 썰물에 관측 부표 옆에서 [관측 사진]을 눌러 연다
    const sp = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      return q.obsSpots[0];
    });
    const tLow = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    await freezeAt(page, tLow);
    await putBoat(page, sp.x, sp.z, 0);
    await expect(page.locator('#shotl')).toHaveText('관측 사진');
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await expect(page.locator('#miniMap')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#finder')).not.toHaveClass(/on/);
    await expect(page.locator('#miniMap')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('설정에서 끄면 감춰지고 알림 자리가 예전으로 돌아가며, 다시 열어도 기억하고, 다시 켤 수 있다', async ({ page }, info) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    // 알림이 가장 긴 글로 떠 있는 모습에서 알림 띠(#msgs)의 자리를 잰다
    const msgsTop = () =>
      page.evaluate(() => {
        (window.__iiv as unknown as { toaster: { show: (m: string, s?: number) => void } }).toaster.show('작은 해도 시험용 알림입니다. 알림 띠의 자리를 재는 중이에요.', 60);
        const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        return { msgs: r('#msgs').top, tideBottom: r('#tide').bottom, miniBottom: document.getElementById('miniMap')!.hidden ? 0 : r('#miniMap').bottom };
      });
    await page.waitForTimeout(300);
    const on = await msgsTop();

    await page.locator('#bSettings').click();
    await expect(page.locator('#tgMini')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#settings')).toContainText('작은 해도 보기');
    await page.locator('#tgMini').click();
    await expect(page.locator('#tgMini')).toHaveAttribute('aria-checked', 'false');
    await page.locator('#settings [data-close]').click();
    await expect(page.locator('#miniMap')).toBeHidden();
    await page.waitForTimeout(300);
    const off = await msgsTop();
    // 끄면 알림 띠는 작은 해도가 없던 때의 자리: 물때 카드 바로 아래(8 px)이거나 위쪽 가운데
    if (info.project.name === 'phone') {
      expect(off.msgs).toBeCloseTo(off.tideBottom + 8, 0);
      expect(on.msgs, '켜 두면 작은 해도 아래').toBeGreaterThanOrEqual(on.miniBottom + 8 - 1);
    } else {
      expect(off.msgs).toBeCloseTo(on.msgs, 0);
    }
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1')!).miniMap)).toBe(false);

    // 새로 열어도 꺼져 있다
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).settings.value.miniMap)).toBe(false);
    await page.locator('#go').click();
    await expect(page.locator('#start')).toBeHidden();
    await expect(page.locator('#miniMap')).toBeHidden();

    // 다시 켠다
    await page.locator('#bSettings').click();
    await expect(page.locator('#tgMini')).toHaveAttribute('aria-checked', 'false');
    await page.locator('#tgMini').click();
    await page.locator('#settings [data-close]').click();
    await expect(page.locator('#miniMap')).toBeVisible();
    await waitDrawn(page);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('iiv-settings-v1')!).miniMap)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('연습 바다(?terrain=practice-sea)에서도 오류 없이 그려진다', async ({ page }, info) => {
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await openGame(page, '/?terrain=practice-sea');
    // 가로 폰(높이 480 px 이하)에서는 작은 해도가 숨으므로 숨어 있는지만 본다(그리는 모습은 다른 화면에서 본다)
    if (isShort(page)) {
      await expect(page.locator('#miniMap')).toBeHidden();
    } else {
      await expect(page.locator('#miniMap')).toBeVisible();
      await waitDrawn(page);
      const o = await orangeExtent(page);
      expect(o, '주황 배 모양').not.toBeNull();
    }
    const i = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
    expect(i.calls).toBeLessThanOrEqual(150);
    expect(i.triangles).toBeLessThanOrEqual(300_000);
    await shot(page, `mini-practice-${info.project.name}`);
    expect(errors).toEqual([]);
  });

  test('작은 해도를 켜고 꺼도 그리기 횟수와 삼각형 수가 같다(3D 장면에 일을 더하지 않는다)', async ({ page }) => {
    test.setTimeout(150_000);
    await openGame(page);
    // 가로 폰(높이 480 px 이하)에서는 작은 해도가 늘 숨어 있어 켜고 끄는 비교가 의미가 없다. 그 화면에서는 성능 목표만 본다
    if (!isShort(page)) await waitDrawn(page);
    // 나무·소품 모델이 다 올라온 뒤에 잰다(올라오는 도중에는 그리기 수가 늘어난다)
    await page.evaluate(() => (window.__iiv as unknown as { assetsReady: Promise<unknown> }).assetsReady);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });
    // 프레임마다 조금씩 다를 수 있어(그림자 갱신 등) 열두 번 재서 가장 큰 값을 견준다
    const measure = async () => {
      await page.waitForTimeout(600);
      let calls = 0;
      let triangles = 0;
      for (let i = 0; i < 12; i++) {
        const v = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
        calls = Math.max(calls, v.calls);
        triangles = Math.max(triangles, v.triangles);
        await page.waitForTimeout(120);
      }
      return { calls, triangles };
    };
    const on = await measure();
    if (isShort(page)) {
      expect(on.calls).toBeLessThanOrEqual(150);
      expect(on.triangles).toBeLessThanOrEqual(300_000);
      return;
    }
    await page.locator('#bSettings').click();
    await page.locator('#tgMini').click();
    await page.locator('#settings [data-close]').click();
    await expect(page.locator('#miniMap')).toBeHidden();
    const off = await measure();
    expect(off.calls, `그리기 횟수(켬 ${on.calls}, 끔 ${off.calls})`).toBe(on.calls);
    expect(off.triangles, `삼각형 수(켬 ${on.triangles}, 끔 ${off.triangles})`).toBe(on.triangles);
    expect(on.calls).toBeLessThanOrEqual(150);
    expect(on.triangles).toBeLessThanOrEqual(300_000);
  });
});

// ───────────────────────────────────────────────────────────────────────────────
// M-2: 걷기·돌아갈 배·지나온 길(구상 08)
// 내려서 걸으면 작은 해도가 가까이(90 m) 당겨지고 세워 둔 배가 따로 그려지며(그림 밖이면 가장자리 화살표),
// 지나온 길이 점선으로 작은 해도와 '이 바다' 해도에 그려지고, 내리기·배에 오르기·배에서 다시 시작에서 끊기고, '처음 물때부터 다시'에서 지워진다.
// ───────────────────────────────────────────────────────────────────────────────
type P2 = { x: number; z: number };
type M2 = {
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  heightAt: (x: number, z: number) => number;
  startPose: { x: number; z: number; h: number };
  bar: { x: number; z: number; crest: number } | null;
  clock: { t: number; comp: number };
  sync: () => void;
  miniRefresh: () => void;
  mini: { size: number; range: number; zooming: boolean; toPx: (x: number, z: number) => [number, number] | null };
  settings: { set: (p: Record<string, unknown>) => void };
  track: { size: number; segments: P2[][]; tail: P2 | null };
  mapSheet: { refresh: (now: Record<string, unknown>, rt: number) => void; ui: { toPx: (x: number, z: number) => [number, number] } };
  play: {
    mode: 'boat' | 'walk';
    lv: number;
    rt: number;
    missedOpen: boolean;
    refresh: () => void;
    depthAt: (x: number, z: number) => number;
    evalAct: () => 'land' | 'board' | 'push' | null;
    boat: { x: number; z: number; h: number; v: number; anchored: boolean; grounded: boolean; push: unknown };
    pl: { x: number; z: number; yaw: number };
  };
};

/** 풀등 둘레에서 배가 뜨고(깊이 0.8 m 이상) '내리기'가 되는 자리를 찾는다(play.spec.ts와 같은 방법). 시간은 이미 정해져 있어야 한다 */
function findLanding(): { x: number; z: number; h: number } | null {
  const q = window.__iiv as unknown as M2;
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

/** 썰물 바닥에서 시간을 멈추고 풀등 곁 물 위에 배를 놓아 '내리기'가 되게 한다 */
async function prepareLanding(page: Page): Promise<void> {
  const tl = await page.evaluate(() => (window.__iiv as unknown as M2).nextExtreme(1.13, 'low')!);
  await freezeAt(page, tl);
  expect(await page.evaluate(findLanding)).not.toBeNull();
  await page.evaluate(() => (window.__iiv as unknown as M2).sync());
  await expect(page.locator('#act')).toHaveText('내리기');
  await expect(page.locator('#act')).toBeEnabled();
}

/** 행동 단추(#act)를 누른다. 폰에서도 컴퓨터에서도 같은 클릭 길로 간다 */
const clickAct = (page: Page) => page.evaluate(() => (document.getElementById('act') as HTMLButtonElement).click());

/** 게임 프레임이 n번 이상 지나갈 때까지 기다린다 */
const frames = (page: Page, n: number) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let i = 0;
        const step = () => (++i >= count ? done() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );

/** 작은 해도에서 세워 둔 배·화살표의 색(짙은 청록 20·81·91) 픽셀 수와 그 한가운데(그림 안의 CSS px) */
function anchorStats(): { n: number; cx: number; cy: number } {
  const cv = document.getElementById('miniCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < cv.height; y++) {
    for (let x = 0; x < cv.width; x++) {
      const i = (y * cv.width + x) * 4;
      if (Math.abs(d[i] - 20) < 22 && Math.abs(d[i + 1] - 81) < 22 && Math.abs(d[i + 2] - 91) < 22) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
      }
    }
  }
  return n === 0 ? { n: 0, cx: -1, cy: -1 } : { n, cx: sx / n / k, cy: sy / n / k };
}

/** 사람(걷는 중)을 기준으로 세워 둔 배를 (dx, dz) m 곳에 놓고 작은 해도를 바로 다시 그린다 */
const placeBoatAround = (page: Page, dx: number, dz: number) =>
  page.evaluate(
    ([ax, az]) => {
      const q = window.__iiv as unknown as M2;
      q.play.boat.x = q.play.pl.x + ax;
      q.play.boat.z = q.play.pl.z + az;
      q.miniRefresh();
    },
    [dx, dz],
  );

/** 걸어서 물가(물 깊이 0.15 m쯤)까지 간다. 배에 오르기가 되는 자리다 */
function walkToShore(): number | null {
  const q = window.__iiv as unknown as M2;
  const p = q.play;
  p.refresh();
  const dx = p.boat.x - p.pl.x;
  const dz = p.boat.z - p.pl.z;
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
}

const overlaps = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }): boolean =>
  a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * 작은 해도의 길(점선) 확인. 같은 자리에서 길을 잠시 빼고 다시 그린 그림(B)과 길이 있는 그림(A)을 견주어,
 * 달라진 픽셀 수(changed), 첫 선의 첫 점→끝점 직선 위에서 달라진 곳과 같은 곳이 바뀌는 횟수(transitions)와 달라진 곳의 비율(fraction)을 돌려준다.
 * 끝점 둘레 12 px는 내 쐐기가 덮으므로 뺀다.
 */
function miniTrackProbe(): { changed: number; transitions: number; fraction: number } {
  const q = window.__iiv as unknown as M2;
  const track = q.track as unknown as { segs: P2[][] };
  q.miniRefresh();
  const cv = document.getElementById('miniCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const grab = (): Uint8ClampedArray => cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  const A = grab();
  const saved = track.segs;
  track.segs = [];
  q.miniRefresh();
  const B = grab();
  track.segs = saved;
  q.miniRefresh();
  const differs = (x: number, y: number): boolean => {
    const i = (Math.floor(y * k) * cv.width + Math.floor(x * k)) * 4;
    return Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 40;
  };
  let changed = 0;
  for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 40) changed++;
  const seg = saved[0];
  if (!seg || seg.length < 2) return { changed, transitions: 0, fraction: 0 };
  const p0 = q.mini.toPx(seg[0].x, seg[0].z)!;
  const p1 = q.mini.toPx(seg[seg.length - 1].x, seg[seg.length - 1].z)!;
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) - 12;
  let transitions = 0;
  let on = 0;
  let n = 0;
  let prev: boolean | null = null;
  for (let s = 0; s <= len; s += 0.5) {
    const x = p0[0] + ((p1[0] - p0[0]) * s) / (len + 12);
    const y = p0[1] + ((p1[1] - p0[1]) * s) / (len + 12);
    if (x < 0 || y < 0 || x >= cv.clientWidth || y >= cv.clientHeight) continue;
    const d = differs(x, y);
    if (d) on++;
    n++;
    if (prev !== null && d !== prev) transitions++;
    prev = d;
  }
  return { changed, transitions, fraction: n ? on / n : 0 };
}

/**
 * '이 바다' 해도 확인. 지금(main이 그린) 그림 S1을 잡고, 같은 입력으로 다시 그린 그림 S3(control)과 달라진 픽셀 수,
 * 그리고 길(또는 세워 둔 배)을 뺀 입력으로 다시 그린 그림 S2와 달라진 픽셀 수(changed)를 돌려준다.
 * 'boat'는 세워 둔 배의 자리 둘레(±16 px)에서만 센다. 마지막에 원래 입력으로 한 번 더 그려 둔다.
 */
function chartProbe(what: string): { control: number; changed: number } {
  const q = window.__iiv as unknown as M2;
  const cv = document.getElementById('mapCv') as HTMLCanvasElement;
  const k = cv.width / cv.clientWidth;
  const grab = (): Uint8ClampedArray => cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
  const p = q.play;
  const walking = p.mode === 'walk';
  const at = walking ? p.pl : p.boat;
  const mk = (track: unknown, boat: boolean) => ({
    x: at.x,
    z: at.z,
    h: p.boat.h,
    lv: p.lv,
    walking,
    boat: walking && boat ? { x: p.boat.x, z: p.boat.z, h: p.boat.h } : null,
    track,
  });
  const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray, box?: { x0: number; y0: number; x1: number; y1: number }): number => {
    let n = 0;
    for (let y = box ? box.y0 : 0; y < (box ? box.y1 : cv.height); y++) {
      for (let x = box ? box.x0 : 0; x < (box ? box.x1 : cv.width); x++) {
        const i = (y * cv.width + x) * 4;
        if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 40) n++;
      }
    }
    return n;
  };
  const S1 = grab();
  q.mapSheet.refresh(mk(q.track, true), p.rt);
  const S3 = grab();
  const control = diff(S1, S3);
  let changed: number;
  if (what === 'track') {
    q.mapSheet.refresh(mk(null, true), p.rt);
    changed = diff(S3, grab());
  } else {
    q.mapSheet.refresh(mk(q.track, false), p.rt);
    const [bx, by] = q.mapSheet.ui.toPx(p.boat.x, p.boat.z);
    const box = {
      x0: Math.max(0, Math.floor((bx - 16) * k)),
      y0: Math.max(0, Math.floor((by - 16) * k)),
      x1: Math.min(cv.width, Math.ceil((bx + 16) * k)),
      y1: Math.min(cv.height, Math.ceil((by + 16) * k)),
    };
    changed = diff(S3, grab(), box);
  }
  q.mapSheet.refresh(mk(q.track, true), p.rt);
  return { control, changed };
}

/** 해도를 연 뒤 게임 루프가 실제로 새 그림을 냈는지 확인한다. */
async function watchMapDraw(page: Page): Promise<void> {
  await page.evaluate(() => {
    const q = window.__iiv as unknown as M2;
    const w = window as unknown as { __mapRefreshes: number };
    const refresh = q.mapSheet.refresh.bind(q.mapSheet);
    w.__mapRefreshes = 0;
    q.mapSheet.refresh = (now, rt) => { w.__mapRefreshes++; refresh(now, rt); };
  });
}

async function waitMapDraw(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { __mapRefreshes: number }).__mapRefreshes = 0; });
  await page.waitForFunction(() => (window as unknown as { __mapRefreshes: number }).__mapRefreshes > 0);
}

test.describe('작은 해도: 걷기·돌아갈 배·지나온 길(M-2)', () => {
  test('내려서 걸으면 가까이(90 m) 당겨지고 세워 둔 배는 따로 그려지며, 배에 오르면 되돌아온다. 흔들림 줄이기에서는 바로 바뀐다', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await prepareLanding(page);
    expect(await page.evaluate(() => (window.__iiv as unknown as M2).mini.range), '배를 탈 때의 범위').toBe(250);

    // 내리기 단추로 걷기가 되고, 250 m에서 90 m로 부드럽게 바뀌는 중이다
    const spot = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      (document.getElementById('act') as HTMLButtonElement).click();
      q.miniRefresh();
      return { mode: q.play.mode, range: q.mini.range, zooming: q.mini.zooming };
    });
    expect(spot.mode).toBe('walk');
    expect(spot.zooming).toBe(true);
    // click() already triggers refreshMini(), and the explicit miniRefresh()
    // renders again using performance.now(). Even within one evaluate callback
    // real time advances, so the second frame can be slightly below 250.
    expect(spot.range).toBeGreaterThan(90);
    expect(spot.range).toBeLessThanOrEqual(250);
    // 곧 90 m에 닿고 멈춘다(범위가 줄어드는 동안 값은 늘지 않는다)
    const seen = await page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const q = window.__iiv as unknown as M2;
          const out: number[] = [];
          const t0 = performance.now();
          const tick = () => {
            out.push(q.mini.range);
            if (performance.now() - t0 > 2500 || (!q.mini.zooming && out.length > 3)) done(out);
            else requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    for (let i = 1; i < seen.length; i++) expect(seen[i], `${i}번째 표본`).toBeLessThanOrEqual(seen[i - 1] + 1e-9);
    expect(seen[seen.length - 1]).toBeCloseTo(90, 6);
    expect(await page.evaluate(() => (window.__iiv as unknown as M2).mini.zooming)).toBe(false);

    // 세워 둔 배: 그림 안(사람에서 30 m)이면 제 자리에 청록 쐐기
    const landed = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { boat: { x: q.play.boat.x, z: q.play.boat.z }, anchored: q.play.boat.anchored, size: q.mini.size };
    });
    expect(landed.anchored).toBe(true);
    const size = landed.size;
    await placeBoatAround(page, 30, 0);
    const inside = await page.evaluate(anchorStats);
    const want = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return q.mini.toPx(q.play.boat.x, q.play.boat.z)!;
    });
    expect(inside.n, '세워 둔 배의 청록 픽셀').toBeGreaterThan(15);
    expect(Math.hypot(inside.cx - want[0], inside.cy - want[1]), '쐐기의 가운데가 배의 자리').toBeLessThan(4.5);
    expect(inside.cx, '동쪽 30 m는 가운데보다 오른쪽').toBeGreaterThan(size / 2 + 6);

    // 그림 밖(150 m)이면 가장자리에서 배 쪽을 가리키는 화살표: 동·남·서·북이 각각 그 쪽 가장자리에
    const half = size / 2;
    const sides: [string, number, number, (s: { cx: number; cy: number }) => boolean][] = [
      ['동', 150, 0, (s) => s.cx > size * 0.75 && Math.abs(s.cy - half) < size * 0.15],
      ['남', 0, 150, (s) => s.cy > size * 0.75 && Math.abs(s.cx - half) < size * 0.15],
      ['서', -150, 0, (s) => s.cx < size * 0.25 && Math.abs(s.cy - half) < size * 0.15],
      ['북', 0, -150, (s) => s.cy < size * 0.25 && Math.abs(s.cx - half) < size * 0.15],
      ['남동', 130, 130, (s) => s.cx > size * 0.7 && s.cy > size * 0.7],
      ['남서', -130, 130, (s) => s.cx < size * 0.3 && s.cy > size * 0.7],
      ['북서', -130, -130, (s) => s.cx < size * 0.3 && s.cy < size * 0.3],
    ];
    for (const [name, dx, dz, ok] of sides) {
      await placeBoatAround(page, dx, dz);
      const s = await page.evaluate(anchorStats);
      expect(s.n, `${name}쪽 화살표의 픽셀`).toBeGreaterThan(30);
      expect(ok(s), `${name}쪽 화살표 자리 (${s.cx.toFixed(1)}, ${s.cy.toFixed(1)}) / 그림 ${size}`).toBe(true);
    }
    // 북동쪽은 북쪽 표시와 겹치므로 그 왼쪽으로 비키되 위쪽 줄에 있다
    await placeBoatAround(page, 130, -130);
    const ne = await page.evaluate(anchorStats);
    expect(ne.n).toBeGreaterThan(30);
    expect(ne.cy, '북동쪽 화살표는 위쪽').toBeLessThan(size * 0.25);
    expect(ne.cx, '북동쪽 화살표는 가운데보다 오른쪽').toBeGreaterThan(size * 0.5);
    // 방향: 가운데에서 본 화살표 자리의 각도가 배의 방향과 같다(동쪽에서 남쪽으로 약 21.8도)
    await placeBoatAround(page, 150, 60);
    const ang = await page.evaluate(anchorStats);
    const deg = (Math.atan2(ang.cy - half, ang.cx - half) * 180) / Math.PI;
    expect(Math.abs(deg - 21.8), `화살표 방향 ${deg.toFixed(1)}도`).toBeLessThan(8);
    await shot(page, 'mini-arrow');

    // 화살표에는 거리 숫자가 없다: 그림에 쓴 글자는 이름표·북쪽 표시뿐이고 숫자가 없다
    const texts = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      q.play.boat.x = q.play.pl.x + 150;
      q.play.boat.z = q.play.pl.z + 40;
      const out: string[] = [];
      const proto = CanvasRenderingContext2D.prototype;
      const fill = proto.fillText;
      const stroke = proto.strokeText;
      proto.fillText = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof fill>) {
        if (this.canvas.id === 'miniCv') out.push(String(a[0]));
        return fill.apply(this, a);
      };
      proto.strokeText = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof stroke>) {
        if (this.canvas.id === 'miniCv') out.push(String(a[0]));
        return stroke.apply(this, a);
      };
      try {
        q.miniRefresh();
      } finally {
        proto.fillText = fill;
        proto.strokeText = stroke;
      }
      return out;
    });
    expect(texts, '그림에 쓴 글자(북쪽 표시는 늘 있다)').toContain('북');
    for (const t of texts) expect(t, `글자 "${t}"`).not.toMatch(/[0-9]|미터|킬로|\bm\b|\bkm\b/);

    // 배를 세워 둔 자리로 되돌려 놓고 물가까지 걸어가 배에 오른다: 범위가 다시 250으로 돌아온다
    await page.evaluate((b) => {
      const q = window.__iiv as unknown as M2;
      q.play.boat.x = b.x;
      q.play.boat.z = b.z;
    }, landed.boat);
    expect(await page.evaluate(walkToShore)).not.toBeNull();
    await page.evaluate(() => (window.__iiv as unknown as M2).sync());
    await expect(page.locator('#act')).toHaveText('배에 오르기');
    const boarded = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      (document.getElementById('act') as HTMLButtonElement).click();
      q.miniRefresh();
      return { mode: q.play.mode, range: q.mini.range, zooming: q.mini.zooming };
    });
    expect(boarded.mode).toBe('boat');
    expect(boarded.zooming, '바뀌는 중').toBe(true);
    // As above, the click and the explicit refresh can advance the real-time easing.
    expect(boarded.range, '전환 중에는 90–250 m 안에 있다').toBeGreaterThanOrEqual(90);
    expect(boarded.range).toBeLessThan(250);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as M2).mini.range),
      { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeCloseTo(250, 0);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as M2).mini.zooming)).toBe(false);
    // 배에 오르면 세워 둔 배·화살표는 사라진다(내 쐐기는 주황이다)
    expect((await page.evaluate(anchorStats)).n, '배를 타면 청록 배·화살표는 없다').toBe(0);

    // 흔들림 줄이기: 내리면 바로 90 m
    await page.evaluate(() => (window.__iiv as unknown as M2).settings.set({ calm: true }));
    await prepareLanding(page);
    const fast = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      (document.getElementById('act') as HTMLButtonElement).click();
      q.miniRefresh();
      return { mode: q.play.mode, range: q.mini.range, zooming: q.mini.zooming };
    });
    expect(fast).toEqual({ mode: 'walk', range: 90, zooming: false });
    // 그리고 배에 오르면 바로 250
    await page.evaluate((b) => {
      const q = window.__iiv as unknown as M2;
      q.play.boat.x = b.x;
      q.play.boat.z = b.z;
    }, await page.evaluate(() => ({ x: (window.__iiv as unknown as M2).play.boat.x, z: (window.__iiv as unknown as M2).play.boat.z })));
    expect(await page.evaluate(walkToShore)).not.toBeNull();
    await page.evaluate(() => (window.__iiv as unknown as M2).sync());
    await expect(page.locator('#act')).toHaveText('배에 오르기');
    const back = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      (document.getElementById('act') as HTMLButtonElement).click();
      q.miniRefresh();
      return { mode: q.play.mode, range: q.mini.range, zooming: q.mini.zooming };
    });
    expect(back).toEqual({ mode: 'boat', range: 250, zooming: false });
    expect(errors).toEqual([]);
  });

  test('지나온 길: 15 m마다 점이 찍혀 작은 해도와 해도에 점선으로 그려지고, 내리기·배에 오르기에서 끊기며, 처음 물때부터 다시에서 지워진다', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await watchMapDraw(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as M2).clock.comp = 0;
    });

    // 1) 시작 자리에서 트인 바다 쪽으로 16 m씩 열한 번 옮겨 놓는다. 게임 프레임이 돌면서 점이 찍힌다
    const line = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      const s = q.startPose;
      q.play.refresh();
      for (let a = 0; a < 360; a += 10) {
        const ux = Math.sin((a * Math.PI) / 180);
        const uz = Math.cos((a * Math.PI) / 180);
        let ok = true;
        for (let d = 0; d <= 200 && ok; d += 4) if (q.play.depthAt(s.x + ux * d, s.z + uz * d) < 1.5) ok = false;
        if (ok) return { ux, uz };
      }
      return null;
    });
    expect(line, '시작 자리에서 200 m 곧게 갈 수 있는 깊은 바다').not.toBeNull();
    const hop = await page.evaluate(async (ln) => {
      const q = window.__iiv as unknown as M2;
      const s = q.startPose;
      const next = (n: number) =>
        new Promise<void>((done) => {
          let i = 0;
          const step = () => (++i >= n ? done() : requestAnimationFrame(step));
          requestAnimationFrame(step);
        });
      for (let i = 0; i <= 11; i++) {
        q.play.boat.x = s.x + ln.ux * i * 16;
        q.play.boat.z = s.z + ln.uz * i * 16;
        q.play.boat.v = 0;
        await next(2);
      }
      return { size: q.track.size, segs: q.track.segments.map((g) => g.map((pt) => ({ x: pt.x, z: pt.z }))) };
    }, line!);
    expect(hop.size, '점의 수').toBeGreaterThanOrEqual(11);
    expect(hop.segs.length, '끊김 없이 한 줄').toBe(1);
    for (let i = 1; i < hop.segs[0].length; i++) {
      const d = Math.hypot(hop.segs[0][i].x - hop.segs[0][i - 1].x, hop.segs[0][i].z - hop.segs[0][i - 1].z);
      expect(d, `${i}번째 점 사이 거리`).toBeGreaterThanOrEqual(15);
      expect(d).toBeLessThanOrEqual(33);
    }

    // 2) 작은 해도: 길 위에서 점선(점과 빈 곳이 번갈아 나온다). 같은 자리에서 길을 잠시 빼고 그린 그림과 견준다
    const probe = await page.evaluate(miniTrackProbe);
    expect(probe.changed, '길 때문에 달라진 픽셀').toBeGreaterThan(30);
    expect(probe.transitions, '길 위의 점과 빈 곳이 바뀌는 횟수').toBeGreaterThanOrEqual(4);
    expect(probe.fraction, '길 위에서 점이 차지하는 비율(이어진 줄이 아니라 점선)').toBeGreaterThan(0.1);
    expect(probe.fraction).toBeLessThan(0.8);
    await shot(page, 'mini-track');

    // 3) '이 바다' 해도: 해도를 열면 main이 그린 그림에 길이 들어 있다(길을 뺀 그림과 견준다). 같은 입력으로 다시 그린 그림은 같다
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await expect.poll(() => page.evaluate(() => (document.getElementById('mapCv') as HTMLCanvasElement).width)).toBeGreaterThan(100);
    await waitMapDraw(page);
    const chart = await page.evaluate(chartProbe, 'track');
    expect(chart.control, '같은 입력으로 다시 그린 그림과 달라진 픽셀').toBeLessThan(10);
    expect(chart.changed, '길을 빼면 달라지는 픽셀').toBeGreaterThan(20);
    await shot(page, 'sea-track');
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);

    // 4) 내리기: 선이 끊기고 새 선이 사람의 자리에서 시작한다
    await prepareLanding(page);
    await frames(page, 3);
    const beforeLand = await page.evaluate(() => (window.__iiv as unknown as M2).track.segments.length);
    await clickAct(page);
    await frames(page, 3);
    const afterLand = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { n: q.track.segments.length, tail: q.track.tail, mode: q.play.mode, pl: { x: q.play.pl.x, z: q.play.pl.z } };
    });
    expect(afterLand.mode).toBe('walk');
    expect(afterLand.n, '내리면 선이 하나 늘어난다(끊김)').toBe(beforeLand + 1);
    expect(afterLand.tail).not.toBeNull();
    expect(Math.hypot(afterLand.tail!.x - afterLand.pl.x, afterLand.tail!.z - afterLand.pl.z), '새 선은 사람의 자리에서 시작').toBeLessThan(2);

    // 5) 걷는 중에는 '이 바다' 해도에 세워 둔 배도 그려진다(없애고 그린 그림과 배 둘레가 다르다)
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await waitMapDraw(page);
    const boatChart = await page.evaluate(chartProbe, 'boat');
    expect(boatChart.control, '같은 입력으로 다시 그린 그림과 달라진 픽셀').toBeLessThan(10);
    expect(boatChart.changed, '세워 둔 배를 빼면 배 둘레가 달라진다').toBeGreaterThan(60);
    await shot(page, 'sea-walk-boat');
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);

    // 6) 물가까지 걸어가 배에 오르기: 선이 끊기고 새 선이 시작한다
    expect(await page.evaluate(walkToShore)).not.toBeNull();
    await page.evaluate(() => (window.__iiv as unknown as M2).sync());
    await expect(page.locator('#act')).toHaveText('배에 오르기');
    await frames(page, 3);
    const beforeBoard = await page.evaluate(() => (window.__iiv as unknown as M2).track.segments.length);
    await clickAct(page);
    await frames(page, 3);
    const afterBoard = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { n: q.track.segments.length, mode: q.play.mode };
    });
    expect(afterBoard.mode).toBe('boat');
    expect(afterBoard.n, '배에 오르면 선이 하나 늘어난다(끊김)').toBe(beforeBoard + 1);

    // 7) 처음 물때부터 다시: 지나온 길이 모두 지워지고(처음 자리의 점 하나만), 작은 해도에도 남지 않는다
    expect(await page.evaluate(() => (window.__iiv as unknown as M2).track.size)).toBeGreaterThan(11);
    await page.locator('#bSettings').click();
    await page.locator('#restart').click();
    await frames(page, 4);
    const restarted = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { size: q.track.size, segs: q.track.segments.length, mode: q.play.mode, range: q.mini.range };
    });
    expect(restarted.mode).toBe('boat');
    expect(restarted.size, '처음 자리의 점 하나만').toBe(1);
    expect(restarted.segs).toBe(1);
    const gone = await page.evaluate(miniTrackProbe);
    expect(gone.changed, '지운 뒤에는 길 때문에 달라지는 픽셀이 거의 없다').toBeLessThanOrEqual(6);
    expect(errors).toEqual([]);
  });

  test('물이 돌아온다는 경고 띠는 작은 해도와 겹치지 않고, 놓쳐서 배에서 다시 시작하면 길이 끊기고 범위가 되돌아온다', async ({ page }) => {
    test.skip(isShort(page), '가로 폰: 작은 해도가 숨는다');
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    await openGame(page);
    await waitDrawn(page);
    await prepareLanding(page);
    await clickAct(page);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as M2).play.mode)).toBe('walk');
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as M2).mini.range),
      { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeCloseTo(90, 0);
    // 풀등 꼭대기로 걸어간다(물이 빨리 차오르는 자리). 세워 둔 배에서 멀어져 있으니 가장자리 화살표도 함께 뜬다
    await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      q.play.pl.x = q.bar!.x;
      q.play.pl.z = q.bar!.z;
    });
    await frames(page, 3);

    // 사람이 선 자리에 물이 닿는 때(play.spec.ts와 같은 방법)를 구해, 그 18분 전으로 시계를 옮긴다
    const tr = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      const g = q.heightAt(q.play.pl.x, q.play.pl.z) - 0.02;
      let t = q.nextExtreme(q.clock.t - 0.01, 'low')!;
      while (q.level(t) < g) t += 1 / 600;
      return t;
    });
    await page.evaluate((t) => {
      const q = window.__iiv as unknown as M2;
      q.clock.comp = 60;
      q.setT(t - 0.3);
    }, tr);
    await expect(page.locator('#warn')).toBeVisible();
    await expect(page.locator('#warn')).toContainText('물이 돌아옵니다');
    // 띠가 떠 있는 동안 곧바로 자리를 잰다(시간이 멈추면 경고 띠도 들어간다)
    const rects = await page.evaluate(() => {
      const box = (id: string) => {
        const r = document.getElementById(id)!.getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      };
      return { warn: box('warn'), mini: box('miniMap'), miniShown: !document.getElementById('miniMap')!.hidden, vw: innerWidth };
    });
    expect(rects.miniShown, '경고 띠가 떠도 작은 해도는 그대로 보인다').toBe(true);
    expect(overlaps(rects.warn, rects.mini), `경고 띠 ${JSON.stringify(rects.warn)}와 작은 해도 ${JSON.stringify(rects.mini)}가 겹친다`).toBe(false);
    expect(rects.warn.l).toBeGreaterThanOrEqual(0);
    expect(rects.warn.r).toBeLessThanOrEqual(rects.vw);
    // 풀등 꼭대기에 서 있으면 '풀등' 이름표가 가운데(내 점) 자리에 놓이려 한다: 이름표는 점을 덮지 않고 비켜 놓인다
    const drawn = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      const out: { text: string; x: number; y: number; w: number }[] = [];
      const proto = CanvasRenderingContext2D.prototype;
      const fill = proto.fillText;
      proto.fillText = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof fill>) {
        if (this.canvas.id === 'miniCv') out.push({ text: String(a[0]), x: Number(a[1]), y: Number(a[2]), w: this.measureText(String(a[0])).width });
        return fill.apply(this, a);
      };
      try {
        q.miniRefresh();
      } finally {
        proto.fillText = fill;
      }
      return { out, size: q.mini.size };
    });
    const names = drawn.out.filter((l) => l.text !== '북');
    expect(names.length, '이름표가 하나 이상 그려진다').toBeGreaterThan(0);
    const c = drawn.size / 2;
    for (const l of names) {
      const hit = l.x - l.w / 2 < c + 8 && c - 8 < l.x + l.w / 2 && l.y - 6 < c + 8 && c - 8 < l.y + 6;
      expect(hit, `이름표 "${l.text}"(${l.x.toFixed(0)}, ${l.y.toFixed(0)})가 내 점(${c.toFixed(0)}, ${c.toFixed(0)})을 덮는다`).toBe(false);
    }
    // 경고 띠가 떠 있는 바로 이 순간의 화면(시간을 멈추면 띠가 들어가므로 멈추기 전에 찍는다)
    await shot(page, 'mini-warn');
    await page.evaluate(() => {
      (window.__iiv as unknown as M2).clock.comp = 0;
    });

    // 놓치면: 구조가 필요한 상황이라는 안내와 [배에서 다시 시작](점수·벌칙 없음)
    await page.evaluate((t) => {
      const q = window.__iiv as unknown as M2;
      q.clock.comp = 0;
      q.setT(t + 0.4);
    }, tr);
    await expect(page.locator('#missed')).toBeVisible();
    await expect(page.locator('#missed')).toContainText('실제 바다였다면 구조가 필요한 상황입니다');
    const segsBefore = await page.evaluate(() => (window.__iiv as unknown as M2).track.segments.length);
    await page.locator('#miGo').click();
    await expect(page.locator('#missed')).toBeHidden();
    await frames(page, 3);
    const after = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { mode: q.play.mode, anchored: q.play.boat.anchored, segs: q.track.segments.length };
    });
    expect(after.mode).toBe('boat');
    expect(after.anchored).toBe(false);
    expect(after.segs, '배에서 다시 시작하면 선이 하나 늘어난다(끊김)').toBe(segsBefore + 1);
    await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as M2).mini.range),
      { timeout: process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000 }).toBeCloseTo(250, 0);
    expect(errors).toEqual([]);
  });

  test("가로 폰(작은 해도가 숨는 화면)에서도 '이 바다' 해도에 지나온 길과 세워 둔 배가 그려지고, 내리기에서 선이 끊긴다", async ({ page }) => {
    test.skip(!isShort(page), '컴퓨터·폰 세로에서는 위의 시험이 같은 것을 함께 본다');
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await openGame(page);
    await expect(page.locator('#miniMap')).toBeHidden();
    await page.evaluate(() => {
      (window.__iiv as unknown as M2).clock.comp = 0;
    });
    await watchMapDraw(page);

    // 시작 자리에서 트인 바다 쪽으로 16 m씩 열한 번 옮겨 놓는다. 작은 해도가 없어도 게임 프레임이 돌면서 점이 찍힌다
    const line = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      const s = q.startPose;
      q.play.refresh();
      for (let a = 0; a < 360; a += 10) {
        const ux = Math.sin((a * Math.PI) / 180);
        const uz = Math.cos((a * Math.PI) / 180);
        let ok = true;
        for (let d = 0; d <= 200 && ok; d += 4) if (q.play.depthAt(s.x + ux * d, s.z + uz * d) < 1.5) ok = false;
        if (ok) return { ux, uz };
      }
      return null;
    });
    expect(line, '시작 자리에서 200 m 곧게 갈 수 있는 깊은 바다').not.toBeNull();
    const size = await page.evaluate(async (ln) => {
      const q = window.__iiv as unknown as M2;
      const s = q.startPose;
      const next = (n: number) =>
        new Promise<void>((done) => {
          let i = 0;
          const step = () => (++i >= n ? done() : requestAnimationFrame(step));
          requestAnimationFrame(step);
        });
      for (let i = 0; i <= 11; i++) {
        q.play.boat.x = s.x + ln.ux * i * 16;
        q.play.boat.z = s.z + ln.uz * i * 16;
        q.play.boat.v = 0;
        await next(2);
      }
      return q.track.size;
    }, line!);
    expect(size, '점의 수').toBeGreaterThanOrEqual(11);

    // 해도를 열면 main이 그린 그림에 길이 들어 있다(길을 뺀 그림과 견준다). 같은 입력으로 다시 그린 그림은 같다
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await expect.poll(() => page.evaluate(() => (document.getElementById('mapCv') as HTMLCanvasElement).width)).toBeGreaterThan(100);
    await waitMapDraw(page);
    const chart = await page.evaluate(chartProbe, 'track');
    expect(chart.control, '같은 입력으로 다시 그린 그림과 달라진 픽셀').toBeLessThan(10);
    expect(chart.changed, '길을 빼면 달라지는 픽셀').toBeGreaterThan(20);
    await shot(page, 'sea-track-landscape');
    await page.keyboard.press('Escape');
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);

    // 내리기: 선이 끊기고, 걷는 중에는 세워 둔 배도 그려진다
    await prepareLanding(page);
    await frames(page, 3);
    const beforeLand = await page.evaluate(() => (window.__iiv as unknown as M2).track.segments.length);
    await clickAct(page);
    await frames(page, 3);
    const afterLand = await page.evaluate(() => {
      const q = window.__iiv as unknown as M2;
      return { n: q.track.segments.length, mode: q.play.mode };
    });
    expect(afterLand.mode).toBe('walk');
    expect(afterLand.n, '내리면 선이 하나 늘어난다(끊김)').toBe(beforeLand + 1);
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await waitMapDraw(page);
    const boatChart = await page.evaluate(chartProbe, 'boat');
    expect(boatChart.control, '같은 입력으로 다시 그린 그림과 달라진 픽셀').toBeLessThan(10);
    expect(boatChart.changed, '세워 둔 배를 빼면 배 둘레가 달라진다').toBeGreaterThan(60);
    await shot(page, 'sea-walk-boat-landscape');
    expect(errors).toEqual([]);
  });
});

