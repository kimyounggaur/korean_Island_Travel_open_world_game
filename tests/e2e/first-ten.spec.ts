import { expect, test, type Page } from '@playwright/test';

// 10단계: 처음 10분의 흐름(안내 말풍선 순서, 도장 4개, 물때 짝 사진, 다음 목표)과 해도(바다 지도).
// 개발 서버에서만 생기는 시험 통로(window.__iiv)로 시간과 자리를 정해 놓고 흐름을 차례로 따라간다.
type Spot = { id: string; name: string; x: number; z: number };
type Iiv = {
  ready: boolean;
  level: (t: number) => number;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  heightAt: (x: number, z: number) => number;
  clock: { t: number; comp: number; skipping: boolean };
  bar: { x: number; z: number; crest: number } | null;
  road: { x: number; z: number; crest: number } | null;
  obsSpots: Spot[];
  sync: () => void;
  stamps: { all: () => { id: string; title: string }[] };
  toaster: { clear: () => void };
  setGuideElapsed: (s: number) => void;
  guide: { has: (id: string) => boolean };
  mapSheet: { toPx: (x: number, z: number) => [number, number]; ui: { cellAt: (x: number, z: number) => number | undefined } };
  startShiftH: number;
  play: {
    mode: 'boat' | 'walk';
    lv: number;
    rt: number;
    boat: { x: number; z: number; h: number; v: number; push: unknown };
    pl: { x: number; z: number };
    depthAt: (x: number, z: number) => number;
    refresh: () => void;
    evalAct: () => 'land' | 'board' | 'push' | null;
    doAct: () => unknown;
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
const stampIds = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Iiv).stamps.all().map((s) => s.id));

/** 시간을 멈추고 t로 옮긴다 */
async function freezeAt(page: Page, t: number): Promise<void> {
  await page.evaluate((tt) => {
    const q = window.__iiv as unknown as Iiv;
    q.clock.comp = 0;
    q.setT(tt);
    q.play.refresh();
  }, t);
}

/** 물이 내려가는 중 처음으로 level이 (풀등 꼭대기 + off) 아래가 되는 때(시작에서부터) */
async function tideAt(page: Page, off: number): Promise<number> {
  return page.evaluate((o) => {
    const q = window.__iiv as unknown as Iiv;
    const c = q.bar!.crest + o;
    let t = q.clock.t;
    while (q.level(t) > c) t += 1 / 600;
    return t;
  }, off);
}

/** 안내 말풍선에 text가 뜰 때까지 기다린다. 다른 알림이 떠 있으면 거둬서 안내가 나올 자리를 만든다. */
async function expectGuide(page: Page, text: string, timeout = process.env.PW_SWIFTSHADER === '1' ? 60_000 : 15_000): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((t) => {
          const q = window.__iiv as unknown as Iiv;
          const el = document.getElementById('toast')!;
          const on = el.classList.contains('on');
          if (on && (el.textContent ?? '').includes(t)) return true;
          if (on) q.toaster.clear();
          return false;
        }, text),
      { timeout, intervals: [200, 300, 500] },
    )
    .toBe(true);
}

/** 풀등 둘레에서 배가 뜨고 '내리기'가 되는 자리에 배를 놓는다(시간은 이미 정해져 있어야 한다) */
function findLanding(): boolean {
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
      if (p.evalAct() === 'land') return true;
    }
  }
  return false;
}

/** 배를 i번째 관측 지점 위로 옮기고 멈춘다 */
async function toSpot(page: Page, i: number): Promise<Spot> {
  return page.evaluate((k) => {
    const q = window.__iiv as unknown as Iiv;
    const s = q.obsSpots[k];
    q.play.boat.x = s.x;
    q.play.boat.z = s.z;
    q.play.boat.v = 0;
    q.play.boat.push = null;
    q.sync();
    return s;
  }, i);
}

test.describe('처음 10분의 흐름', () => {
  test('안내 순서와 도장 4개, 물때 짝 사진, 다음 목표(목섬 바닷길)', async ({ page }, info) => {
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 240_000);
    const errors = watchErrors(page);
    await openGame(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0; // 시간은 시험이 정한다
    });

    // 0:00 큰풀안 앞바다: 물이 높고 빠지는 중 — 조종 안내
    const start = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return { lv: q.play.lv, t: q.clock.t, bar: q.bar!, shift: q.startShiftH };
    });
    expect(start.lv).toBeGreaterThan(2.5);
    expect(start.shift).toBe(0);
    await expectGuide(page, '큰풀안 앞바다예요');
    await shot(page, `first-ten-drive-${info.project.name}`);

    // 0:30 물때 시계의 점선
    await page.evaluate(() => (window.__iiv as unknown as Iiv).setGuideElapsed(31));
    await expectGuide(page, '물때 시계의 점선');

    // 모래 빛: 물이 풀등 꼭대기 위 0.5 m쯤 — 아직 도장은 없다
    const tGlow = await tideAt(page, 0.5);
    await freezeAt(page, tGlow);
    await expectGuide(page, '모래 빛이 비쳐요');
    expect(await stampIds(page)).toEqual([]);

    // 3:00 풀등이 드러남 — 발견 도장, 그리고 '가까이 대 보세요'
    const tOut = await tideAt(page, -0.3);
    await freezeAt(page, tOut);
    await expect.poll(() => stampIds(page)).toEqual(['bar-found']);
    await expectGuide(page, '풀등 가까이 배를 천천히');

    // 내릴 수 있는 자리 — '[내리기]를 눌러'
    expect(await page.evaluate(findLanding)).toBe(true);
    await expectGuide(page, '[내리기]를 눌러');
    await expect(page.locator('#act')).toHaveText('내리기');
    await page.locator('#act').click();
    await expect(page.locator('#toast')).toContainText('내려섰어요');

    // 풀등 꼭대기에 서기 — 꼭대기 도장
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.play.pl.x = q.bar!.x;
      q.play.pl.z = q.bar!.z;
    });
    await expect.poll(() => stampIds(page)).toEqual(['bar-found', 'bar-top']);
    await shot(page, `first-ten-bar-top-${info.project.name}`);

    // 다시 배로: 배 가까이의 물가(물 깊이 0.1~0.4 m, 배에서 110 m 안)까지 걸어 와서 [배에 오르기]
    const shore = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const p = q.play;
      p.refresh();
      for (let r = 4; r <= 105; r += 2) {
        for (let a = 0; a < 360; a += 10) {
          const x = p.boat.x + Math.cos((a * Math.PI) / 180) * r;
          const z = p.boat.z + Math.sin((a * Math.PI) / 180) * r;
          const d = p.depthAt(x, z);
          if (d < 0.1 || d > 0.4) continue;
          p.pl.x = x;
          p.pl.z = z;
          if (p.evalAct() === 'board') {
            q.sync();
            return d;
          }
        }
      }
      return null;
    });
    expect(shore).not.toBeNull();
    await expect(page.locator('#act')).toHaveText('배에 오르기');
    await page.locator('#act').click();
    await expect(page.locator('#toast')).toHaveText('배에 올랐어요.');

    // 4:00 썰물 사진 — 물이 많이 빠지면 관측 부표 안내가 나오고, 사진을 남긴다
    const tLow = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    await freezeAt(page, tLow);
    const spot = await toSpot(page, 0);
    expect(spot.id).toBe('buoy-keunpulan');
    await expectGuide(page, '관측 부표(노란 표시)');
    await expect(page.locator('#shotl')).toHaveText('관측 사진');
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await page.waitForTimeout(500);
    await page.locator('#snap').click();
    await expect(page.locator('#toast')).toHaveText('썰물 사진을 남겼어요.');

    // 6:30 물이 돌아옴 — 밀물 사진 안내
    await freezeAt(page, tLow + 1.2);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).play.rt)).toBeGreaterThan(0);
    await expectGuide(page, '밀물 사진을 찍어 짝을 맞춰');

    // 8:00 밀물 사진 — 짝 완성, 항해록과 물음 카드. 항해록이 열려 있는 동안은 '다음 목표'가 나오지 않는다
    const tHigh = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'high')!;
    });
    await freezeAt(page, tHigh);
    await toSpot(page, 0);
    await page.locator('#shot').click();
    await expect(page.locator('#finder')).toHaveClass(/on/);
    await page.waitForTimeout(500);
    await page.locator('#snap').click();
    await expect(page.locator('#journal')).toHaveClass(/open/, { timeout: 10_000 });
    await expect(page.locator('#quiz')).toContainText('물음 카드');
    expect(await stampIds(page)).toEqual(['bar-found', 'bar-top', 'pair-buoy-keunpulan']);
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).guide.has('next'))).toBe(false);
    await shot(page, `first-ten-pair-${info.project.name}`);

    // 10:00 항해록을 닫으면 다음 목표 — 승봉도와 '다음 썰물에 목섬 바닷길이 열립니다'
    await page.locator('#journal .x').click();
    await expect(page.locator('#journal')).not.toHaveClass(/open/);
    await expectGuide(page, '다음 썰물에 목섬 바닷길이 열립니다');
    await shot(page, `first-ten-next-${info.project.name}`);

    // 다음 썰물: 승봉도 쪽 관측 지점(바닷길 곁)에서 '목섬 바닷길 발견' 도장
    const tNext = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    await freezeAt(page, tNext);
    const sb = await toSpot(page, 2);
    expect(sb.id).toBe('seungbong-beach');
    await expect.poll(() => stampIds(page)).toEqual(['bar-found', 'bar-top', 'pair-buoy-keunpulan', 'road-found']);
    await shot(page, `first-ten-road-${info.project.name}`);
    expect(errors).toEqual([]);
  });

  test('목섬 바닷길은 물이 높거나 멀리 있으면 도장이 찍히지 않는다', async ({ page }) => {
    const errors = watchErrors(page);
    await openGame(page);
    // 시작(물이 높음): 바닷길 곁이어도 물에 잠겨 있다
    await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      q.clock.comp = 0;
      const s = q.obsSpots[2];
      q.play.boat.x = s.x;
      q.play.boat.z = s.z;
      q.play.refresh();
    });
    await page.waitForTimeout(500);
    expect(await stampIds(page)).toEqual([]);
    // 썰물이어도 첫 관측 부표(멀리)에서는 바닷길 도장이 없다(배를 먼저 옮기고 나서 시간을 옮긴다)
    await toSpot(page, 0);
    const t = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    await freezeAt(page, t);
    await page.waitForTimeout(500);
    expect(await stampIds(page)).not.toContain('road-found');
    expect(errors).toEqual([]);
  });

  test('처음 한 번 본 안내는 다시 나오지 않고, 도장이 있는 사람은 조종·점선 안내를 건너뛴다', async ({ page }) => {
    const errors = watchErrors(page);
    await openGame(page);
    await expectGuide(page, '큰풀안 앞바다예요');
    expect(await page.evaluate(() => (window.__iiv as unknown as Iiv).guide.has('drive'))).toBe(true);
    // 새로고침: 아직 도장이 없으므로 처음부터 안내가 다시 나온다(항해록이 비어 있음)
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await page.locator('#go').click();
    await expectGuide(page, '큰풀안 앞바다예요');
    // 풀등을 발견해 도장이 생긴 뒤 새로고침하면 조종·점선 안내는 건너뛴다
    const t = await tideAt(page, -0.3);
    await freezeAt(page, t);
    await expect.poll(() => stampIds(page)).toEqual(['bar-found']);
    await page.waitForTimeout(1500); // 저장이 끝나도록
    await page.reload();
    await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
    await page.locator('#go').click();
    const has = await page.evaluate(() => {
      const g = (window.__iiv as unknown as Iiv).guide;
      return { drive: g.has('drive'), tideline: g.has('tideline') };
    });
    expect(has).toEqual({ drive: true, tideline: true });
    expect(errors).toEqual([]);
  });
});

test.describe('해도', () => {
  /** 풀등 둘레의 실제 해도 픽셀과 지형 분류. 양피지 질감으로 RGB가 변하므로 고정색 기준은 쓰지 않는다. */
  async function sampleNearBar(page: Page, r: number): Promise<{ cell: number | undefined; px: number[] }> {
    return page.evaluate((rad) => {
      const q = window.__iiv as unknown as Iiv;
      const cv = document.getElementById('mapCv') as HTMLCanvasElement;
      const k = cv.width / cv.clientWidth;
      const [cx, cy] = q.mapSheet.toPx(q.bar!.x, q.bar!.z);
      const x0 = Math.max(0, Math.floor((cx - rad) * k));
      const y0 = Math.max(0, Math.floor((cy - rad) * k));
      const w = Math.min(cv.width - x0, Math.ceil(rad * 2 * k));
      const h = Math.min(cv.height - y0, Math.ceil(rad * 2 * k));
      const d = cv.getContext('2d')!.getImageData(x0, y0, w, h).data;
      return { cell: q.mapSheet.ui.cellAt(q.bar!.x, q.bar!.z), px: Array.from(d) };
    }, r);
  }

  test('단추와 M 키로 열고 닫고, 물이 빠지면 풀등이 드러나고, 배 위치가 보인다', async ({ page }, info) => {
    test.setTimeout(process.env.PW_SWIFTSHADER === '1' ? 600_000 : 90_000);
    const errors = watchErrors(page);
    await openGame(page);
    await page.evaluate(() => {
      (window.__iiv as unknown as Iiv).clock.comp = 0;
    });
    // 오른쪽 위 단추(섬 카드·해도·항해록·설정)가 물때 카드와 겹치지 않는다
    const overlap = await page.evaluate(() => {
      const t = document.getElementById('tide')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('#tools .ib')]
        .filter((b) => !b.hidden)
        .some((b) => {
          const q = b.getBoundingClientRect();
          return !(q.right <= t.left || q.left >= t.right || q.bottom <= t.top || q.top >= t.bottom);
        });
    });
    expect(overlap).toBe(false);
    await page.locator('#bMap').click();
    await expect(page.locator('#seaMap')).toHaveClass(/open/);
    await expect(page.locator('#mapNow')).toContainText('지금 물 높이 +3.');
    await expect(page.locator('#mapNow')).toContainText('물이 빠지는 중');
    await expect(page.locator('#mapLegend li')).toHaveCount(5);
    await expect(page.locator('#mapSpots li')).toHaveCount(3);
    await expect(page.locator('#mapNote')).toContainText('실제 해도가 아니');
    await expect(page.locator('#mapNote')).toContainText('게임 m');
    const size = await page.evaluate(() => {
      const cv = document.getElementById('mapCv') as HTMLCanvasElement;
      return { w: cv.clientWidth, h: cv.clientHeight, cw: cv.width };
    });
    expect(size.w).toBeGreaterThan(200);
    expect(size.h).toBeGreaterThan(100);
    expect(size.cw).toBeGreaterThanOrEqual(size.w);
    await page.waitForTimeout(400);

    // 물이 높을 때는 풀등 둘레에 드러난 모래가 없다
    const high = await sampleNearBar(page, 30);
    expect(high.cell).toBeLessThan(3); // 물에 잠긴 상태 (CELL.sand = 3)
    await shot(page, `map-high-${info.project.name}`);

    // 배의 주황 신호 표시가 지점과 겹치지 않도록 이동될 수 있다. 실제 배의 앵커 둘레에서 주황 픽셀을 확인한다.
    const boatPx = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      const cv = document.getElementById('mapCv') as HTMLCanvasElement;
      const k = cv.width / cv.clientWidth;
      const [cx, cy] = q.mapSheet.toPx(q.play.boat.x, q.play.boat.z);
      const x0 = Math.max(0, Math.floor((cx - 50) * k));
      const y0 = Math.max(0, Math.floor((cy - 50) * k));
      const d = cv.getContext('2d')!.getImageData(x0, y0, Math.min(cv.width-x0, Math.ceil(100*k)), Math.min(cv.height-y0, Math.ceil(100*k))).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && Math.abs(d[i + 1] - 106) < 25 && Math.abs(d[i + 2] - 61) < 25) n++;
      return n;
    });
    expect(boatPx).toBeGreaterThan(10);

    // 물이 많이 빠진 때(첫 썰물): 지도가 다시 그려져 풀등 둘레에 모래 색이 늘어난다
    const tLow = await page.evaluate(() => {
      const q = window.__iiv as unknown as Iiv;
      return q.nextExtreme(q.clock.t, 'low')!;
    });
    await freezeAt(page, tLow);
    await expect(page.locator('#mapNow')).toContainText('지금 물 높이 −');
    await expect.poll(async () => (await sampleNearBar(page, 30)).cell, { timeout: 10000 }).toBe(3);
    await expect.poll(async () => {
      const low = await sampleNearBar(page, 30);
      expect(low.px.length).toBe(high.px.length);
      let changed = 0;
      for (let i = 0; i < low.px.length; i += 4) if (Math.hypot(low.px[i] - high.px[i], low.px[i+1] - high.px[i+1], low.px[i+2] - high.px[i+2]) > 25) changed++;
      return changed / (low.px.length / 4);
    }, { timeout: 10000 }).toBeGreaterThan(.03);
    await shot(page, `map-low-${info.project.name}`);

    // M 키(컴퓨터)와 ✕로 닫는다
    if (info.project.name === 'desktop') {
      await page.keyboard.press('KeyM');
      await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
      await page.keyboard.press('KeyM');
      await expect(page.locator('#seaMap')).toHaveClass(/open/);
    }
    await page.locator('#seaMap [data-close]').click();
    await expect(page.locator('#seaMap')).not.toHaveClass(/open/);
    expect(errors).toEqual([]);
  });

  test('해도에 실제 좌표나 날짜가 없다', async ({ page }) => {
    await openGame(page);
    await page.locator('#bMap').click();
    const txt = await page.locator('#seaMap').innerText();
    expect(txt).not.toMatch(/위도|경도|°|\d{4}[-.년]\s?\d{1,2}[-.월]/);
    expect(txt).toContain('실제 항해에 사용할 수 없습니다');
  });
});
