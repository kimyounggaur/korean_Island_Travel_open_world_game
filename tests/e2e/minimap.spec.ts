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
  await expect.poll(() => page.evaluate(() => (window.__iiv as unknown as Iiv).mini.draws), { timeout: 15_000 }).toBeGreaterThan(0);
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
    test.setTimeout(120_000);
    await openGame(page);
    await waitDrawn(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });
    const start = await page.evaluate(() => ({ ...(window.__iiv as unknown as Iiv).mini.center }));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(2500);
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
