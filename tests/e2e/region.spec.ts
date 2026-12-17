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
