import { expect, test, type Page } from '@playwright/test';

// 새 선착장 소품은 실제 설치 수에 따라 조건부로 받는다. 기존 모델 로딩 회귀와 분리해서 검사한다.
const PIER_MODELS = new Set(['pier_fender', 'pier_ladder', 'pier_lifebuoy', 'pier_rope', 'pier_sign', 'pier_lamp', 'pier_tide_post', 'pier_ramp']);
const existingModels = (names: string[]) => names.filter((name) => !PIER_MODELS.has(name));

// F-3: 항구 모델 4종(윗길 판, 테트라포드 더미, 방파제 등대, 간이 대합실)이 게임에 들어온 모습을 본다.
// - 시험 항구(?harbor=test, 개발 서버에서만)에서는 4개를 모두 받고 단순 도형 넷이 감춰지며 모델이 그려진다.
// - 모델 파일 받기가 끊어지면 단순 도형으로 열린다.
// - 방파제도 대합실도 없는 바다(연습 바다, 덕적도 권역)는 4개를 받지 않는다.
// - 대이작도 권역(F-4-1~F-4-3: 방파제 셋, 테트라포드 없음, 등대 하나, 대합실 셋)은 윗길 판, 등대, 대합실을 받아 15개이고, 더미는 받지 않는다.
// - /tools/model-viewer.html에서 4종이 열리고 세 단계가 바뀐다.
const HARBOR_MODELS = ['breakwater_cap', 'breakwater_armor', 'harbor_light', 'waiting_shelter'] as const;
const SHAPE_OF: Record<(typeof HARBOR_MODELS)[number], string> = {
  breakwater_cap: 'breakwater-caps',
  breakwater_armor: 'breakwater-armor',
  harbor_light: 'harbor-lights',
  waiting_shelter: 'shelters',
};

type Obj = { visible: boolean; count?: number; parent: unknown; layers: { set: (channel: number) => void } } | null;
type Iiv = {
  ready: boolean;
  assetsReady: Promise<string[]>;
  nextExtreme: (t: number, k: 'low' | 'high') => number | null;
  setT: (t: number) => void;
  clock: { comp: number };
  scenery: Record<string, unknown[]>;
  info: () => { calls: number; triangles: number };
  sea: { scene: { getObjectByName: (n: string) => Obj } };
  testHarbor: { breakwater: { pts: [number, number][] } | null; shelter: { x: number; z: number } | null } | null;
  play: { mode: 'boat' | 'walk'; pl: { x: number; z: number; yaw: number }; refresh: () => void };
};

declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

test.beforeEach(async ({ page }) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
});

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
  });
  return errors;
}

/** 받은 모델 파일 이름(확장자 없이)을 차례로 적는다. goto 전에 불러야 한다 */
function trackModels(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r) => {
    const m = /\/models\/([a-z_]+)\.glb(?:\?|$)/.exec(r.url());
    if (m) seen.push(m[1]);
  });
  return seen;
}

async function open(page: Page, query: string): Promise<string[]> {
  await page.goto('/' + query);
  await page.waitForFunction(() => (window.__iiv as Iiv | undefined)?.ready === true);
  return page.evaluate(() => (window.__iiv as unknown as Iiv).assetsReady);
}

/** 시험 항구에서 방파제 가운데 옆에 서서 방파제를 바라본다(F-2-3-1과 같은 자리) */
async function standNearBreakwater(page: Page): Promise<void> {
  await page.locator('#go').click();
  await page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const pts = q.testHarbor!.breakwater!.pts;
    const [a, b] = pts;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    // 첫 구간의 20 m 지점에서 오른쪽 26 m
    const cx = a[0] + dx * 20;
    const cz = a[1] + dz * 20;
    const fx = cx - dz * 26;
    const fz = cz + dx * 26;
    q.clock.comp = 0;
    q.setT(q.nextExtreme(1.13, 'low')!);
    q.play.mode = 'walk';
    q.play.pl.x = fx;
    q.play.pl.z = fz;
    q.play.pl.yaw = Math.atan2(cx - fx, cz - fz);
    q.play.refresh();
  });
  await page.waitForTimeout(1500);
}

/** 한 모델의 세 단계 인스턴스 묶음에서 지금 그려지는 인스턴스 수의 합 */
const drawn = (page: Page) =>
  page.evaluate((ids) => {
    const q = window.__iiv as unknown as Iiv;
    const out: Record<string, number> = {};
    for (const id of ids) {
      out[id] = [0, 1, 2].reduce((sum, i) => {
        const o = q.sea.scene.getObjectByName(`${id}-${i}`);
        return sum + (o && o.visible ? (o.count ?? 0) : 0);
      }, 0);
    }
    return out;
  }, [...HARBOR_MODELS]);

const shapeState = (page: Page) =>
  page.evaluate(() => {
    const q = window.__iiv as unknown as Iiv;
    const names = ['harbor-solid', 'breakwater-caps', 'breakwater-armor', 'harbor-lights', 'shelters'];
    return Object.fromEntries(
      names.map((n) => {
        const o = q.sea.scene.getObjectByName(n);
        let shown = !!o;
        for (let p = o as Obj; p; p = p.parent as Obj) if (p.visible === false) shown = false;
        return [n, shown];
      }),
    );
  });

test('F-3-1. 시험 항구는 기존 모델 16종을 모두 받고, 단순 도형 넷은 감춰지며 모델이 그려지고 목표 안이다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '그리기 수는 컴퓨터 화면 기준으로 잰다');
  const errors = watchErrors(page);
  const seen = trackModels(page);
  const names = await open(page, '?harbor=test');
  expect(new Set(existingModels(names)).size).toBe(16);
  for (const id of HARBOR_MODELS) {
    expect(names, id).toContain(id);
    expect(seen.filter((s) => s === id), id + ' 요청 횟수').toHaveLength(1);
  }
  await standNearBreakwater(page);

  // 몸통은 남고, 모델이 대신하는 단순 도형 넷만 감춰진다
  const shapes = await shapeState(page);
  expect(shapes).toEqual({ 'harbor-solid': true, 'breakwater-caps': false, 'breakwater-armor': false, 'harbor-lights': false, shelters: false });

  // 모델이 실제로 그려진다: 인스턴스가 있고, 놓을 자리 수를 넘지 않는다
  const placed = await page.evaluate((ids) => {
    const q = window.__iiv as unknown as Iiv;
    return Object.fromEntries(ids.map((id) => [id, q.scenery[id].length]));
  }, [...HARBOR_MODELS]);
  const count = await drawn(page);
  for (const id of HARBOR_MODELS) {
    expect(placed[id], id + ' 놓을 자리').toBeGreaterThan(0);
    expect(count[id], id + ' 그려지는 수').toBeGreaterThan(0);
    expect(count[id], id + ' 그려지는 수').toBeLessThanOrEqual(placed[id]);
  }
  const r = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
  console.log(`F-3 시험 항구 앞(썰물, 걸음): 그리기 ${r.calls}번 · 삼각형 ${r.triangles}개 · 놓을 자리 ${JSON.stringify(placed)} · 그려지는 수 ${JSON.stringify(count)}`);
  expect(r.calls).toBeLessThanOrEqual(150);
  expect(r.triangles).toBeLessThanOrEqual(300_000);

  // 정말로 화면에 그려지는가: 모델 묶음을 껐다 켜며 삼각형 수를 비교한다
  const toggle = async (on: boolean) => {
    await page.evaluate(
      ([v, ids]) => {
        const q = window.__iiv as unknown as Iiv;
        for (const id of ids) for (let i = 0; i < 3; i++) {
          const o = q.sea.scene.getObjectByName(`${id}-${i}`);
          // LOD 갱신은 visible을 다시 쓰므로, 카메라 레이어로만 비교 대상을 숨긴다.
          if (o) o.layers.set(v ? 0 : 1);
        }
      },
      [on, [...HARBOR_MODELS]] as const,
    );
    await page.evaluate(() => new Promise<void>((d) => requestAnimationFrame(() => requestAnimationFrame(() => d()))));
    return page.evaluate(() => (window.__iiv as unknown as Iiv).info());
  };
  const off = await toggle(false);
  const on = await toggle(true);
  console.log(`F-3 항구 모델을 껐을 때: ${off.calls}번 · ${off.triangles}개, 켰을 때: ${on.calls}번 · ${on.triangles}개`);
  expect(on.triangles - off.triangles, '모델이 화면에 그려진다').toBeGreaterThan(100);
  expect(errors).toEqual([]);
});

test('F-3-2. 모델 파일 네 개를 받지 못하면 단순 도형 다섯 가지가 그대로 보이고 오류가 없다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '받기를 끊는 시험은 한 번이면 된다');
  const errors = watchErrors(page);
  await page.route(/\/models\/(breakwater_cap|breakwater_armor|harbor_light|waiting_shelter)\.glb/, (r) => r.abort());
  const names = await open(page, '?harbor=test');
  expect(existingModels(names)).toHaveLength(12);
  for (const id of HARBOR_MODELS) expect(names).not.toContain(id);
  await standNearBreakwater(page);
  expect(await shapeState(page)).toEqual({ 'harbor-solid': true, 'breakwater-caps': true, 'breakwater-armor': true, 'harbor-lights': true, shelters: true });
  expect(Object.values(await drawn(page))).toEqual([0, 0, 0, 0]);
  const r = await page.evaluate(() => (window.__iiv as unknown as Iiv).info());
  expect(r.calls).toBeLessThanOrEqual(150);
  expect(r.triangles).toBeLessThanOrEqual(300_000);
  expect(errors).toEqual([]);
});

test('F-3-3. 한 모델 파일만 깨져도 그 모델의 단순 도형만 남고 나머지 셋은 모델로 바뀐다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '깨진 파일 시험은 한 번이면 된다');
  const errors = watchErrors(page);
  await page.route('**/models/harbor_light.glb', (r) => r.fulfill({ body: 'Invalid GLB' }));
  const names = await open(page, '?harbor=test');
  expect(existingModels(names)).toHaveLength(15);
  expect(names).not.toContain('harbor_light');
  await standNearBreakwater(page);
  const shapes = await shapeState(page);
  for (const id of HARBOR_MODELS) expect(shapes[SHAPE_OF[id]], SHAPE_OF[id]).toBe(id === 'harbor_light');
  expect(shapes['harbor-solid']).toBe(true);
  const count = await drawn(page);
  expect(count.harbor_light).toBe(0);
  for (const id of HARBOR_MODELS) if (id !== 'harbor_light') expect(count[id], id).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test.describe('받는 규칙: 시설이 없는 바다는 항구 모델을 받지 않는다', () => {
  for (const [label, query] of [
    ['연습 바다', '?terrain=practice-sea'],
    ['덕적도 권역', '?terrain=deokjeok'],
  ] as const) {
    test(label, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', '받은 파일 목록은 한 번이면 된다');
      const errors = watchErrors(page);
      const seen = trackModels(page);
      const names = await open(page, query);
      await page.locator('#go').click();
      await page.waitForTimeout(800);
      expect(new Set(existingModels(names)).size).toBe(12);
      for (const id of HARBOR_MODELS) {
        expect(names, id).not.toContain(id);
        expect(seen, id + ' 요청').not.toContain(id);
      }
      expect(new Set(existingModels(seen)).size).toBe(12);
      // 놓을 자리도 없고 그려지는 것도 없다
      const r = await page.evaluate((ids) => {
        const q = window.__iiv as unknown as Iiv;
        return ids.map((id) => q.scenery[id].length);
      }, [...HARBOR_MODELS]);
      expect(r).toEqual([0, 0, 0, 0]);
      expect(Object.values(await drawn(page))).toEqual([0, 0, 0, 0]);
      expect(errors).toEqual([]);
    });
  }

  test('대이작도 권역(방파제 셋, 테트라포드 없음, 등대 하나, 대합실 셋)은 윗길 판, 등대, 대합실을 받아 15개다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '받은 파일 목록은 한 번이면 된다');
    const errors = watchErrors(page);
    const seen = trackModels(page);
    const names = await open(page, '');
    await page.locator('#go').click();
    await page.waitForTimeout(800);
    expect(new Set(existingModels(names)).size).toBe(15);
    expect(names).toContain('breakwater_cap');
    expect(names).toContain('harbor_light');
    expect(names).toContain('waiting_shelter');
    expect(names).not.toContain('breakwater_armor');
    expect(seen).not.toContain('breakwater_armor');
    expect(seen).toContain('waiting_shelter');
    expect(new Set(existingModels(seen)).size).toBe(15);
    const r = await page.evaluate((ids) => {
      const q = window.__iiv as unknown as Iiv;
      return ids.map((id) => q.scenery[id].length);
    }, [...HARBOR_MODELS]);
    expect(r[0]).toBeGreaterThan(5); // 윗길 판
    expect(r[1]).toBe(0); // 테트라포드 더미(어림표에서 '없음')
    expect(r[2]).toBe(1); // 등대
    expect(r[3]).toBe(3); // 대합실(선착장마다 하나)
    expect(errors).toEqual([]);
  });
});

test.describe('모형 도감(/tools/model-viewer.html)', () => {
  test('항구 모델 4종이 목록에 있고, 원본과 세 단계의 삼각형 수가 차례로 줄어든다', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '도감은 한 번이면 된다');
    test.setTimeout(120_000);
    const errors = watchErrors(page);
    await page.goto('/tools/model-viewer.html');
    const options = await page.locator('#item option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    for (const id of HARBOR_MODELS) expect(options, id).toContain(id);
    const output = page.locator('output');
    const tris = async (text: string) => Number(/삼각형 ([\d,]+)개/.exec(text)![1].replace(/,/g, ''));
    for (const id of HARBOR_MODELS) {
      const counts: number[] = [];
      let prev = '';
      for (const level of ['master', '0', '1', '2']) {
        await page.selectOption('#quality', level);
        await page.selectOption('#item', id);
        await expect
          .poll(async () => {
            const t = (await output.textContent()) ?? '';
            return t.startsWith(id + '.glb') && t !== prev ? t : '';
          }, { timeout: 30_000 })
          .not.toBe('');
        prev = (await output.textContent()) ?? '';
        counts.push(await tris(prev));
      }
      console.log(`F-3 도감 ${id}: 원본 ${counts[0]} · 근거리 ${counts[1]} · 중거리 ${counts[2]} · 원거리 ${counts[3]}`);
      expect(counts[0], id + ' 원본').toBeGreaterThan(counts[1]);
      expect(counts[1], id + ' 근거리').toBeGreaterThan(counts[2]);
      expect(counts[2], id + ' 중거리').toBeGreaterThan(counts[3]);
      expect(counts[3], id + ' 원거리').toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });
});
