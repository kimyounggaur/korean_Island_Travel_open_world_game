import { expect, test } from '@playwright/test';
import fixture from '../fixtures/gimpo/chart.json' with { type: 'json' };

// 3D 장면을 시작하지 않는 해도 컴포넌트 브라우저 시험.
// 운영 index와 실제 모듈을 사용하고 이 개별 시험의 브라우저 응답에서만 시작 진입점 및 위치 자료를 바꾼다.
// 실제 게임 시간·검색·항해록 통합 시험은 neighbor-chart.spec.ts, neighbor-journal.spec.ts가 담당한다.
const mount = `
import '/src/styles.css?import';
import '/src/ui/neighbor.css?import';
import '/src/ui/neighbor-map.css?import';
import { IncheonChart } from '/src/ui/incheon-chart.ts';
import { buildItems } from '/src/ui/incheon-view.ts';
import { loadChart } from '/src/data/incheon-chart.ts';
import { loadRegistry } from '/src/data/island-registry.ts';
import { MapTabs } from '/src/ui/map-tabs.ts';
import { neighbors } from '/src/data/neighbors.ts';
const $ = id => document.getElementById(id);
const reg = loadRegistry();
const c = new IncheonChart({
  wrap: $('incWrap'), canvas: $('incCv'), info: $('incInfo'),
  summary: $('incSummary'), legend: $('incLegend'), note: $('incNote'),
  listTitle: $('incListT'), listNote: $('incListNote'), list: $('incList'),
  zoomIn: $('incIn'), zoomOut: $('incOut'), fitAll: $('incAll'), fitHere: $('incHere'),
  fitPlayer: $('incPlayer'), localMap: $('incLocal')
}, buildItems(reg, loadChart(reg)), { areaHalf: 1250, asOf: reg.asOf, origin: [0, 0], neighbors });
window.chart = c;
$('start').classList.remove('on');
document.body.classList.add('playing');
$('seaMap').classList.add('open');
$('seaMap').inert = false;
$('seaMap').setAttribute('aria-hidden', 'false');
const refresh = () => c.refresh({ x: 0, z: 0, lv: 0 });
new MapTabs({ tabSea: $('mapTabSea'), tabAll: $('mapTabAll'), paneSea: $('mapSeaPane'), paneAll: $('mapAllPane') }, refresh).show('all');
window.addEventListener('resize', refresh);
refresh();
`;

type View = { k: number; ox: number; oz: number };
type Chart = {
  size: { w: number };
  view: View;
  at: (id: string) => [number, number] | null;
  selectNeighbor: (id: string) => boolean;
  backNeighbor: () => boolean;
  neighborActive: boolean;
};

test('시험용 점과 작은 화면의 해도 카드 경계·복귀 및 50회 반복 읽기', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  // 외부 웹 글꼴까지 내려받지 않는 오프라인 환경의 배치도 함께 확인한다.
  await page.route(/https:\/\/fonts\./, route => route.abort());
  await page.route(/\/src\/main\.ts(?:\?|$)/, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: mount }));
  await page.route(/\/src\/data\/neighbor-chart\.json(?:\?|$)/, route => route.fulfill({
    status: 200, contentType: 'application/javascript', body: 'export default ' + JSON.stringify(fixture) + ';',
  }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => ((window as unknown as { chart?: Chart }).chart?.size.w ?? 0) > 100);
  const initial = await page.evaluate((ids) => {
    const c = (window as unknown as { chart: Chart }).chart;
    return { view: { ...c.view }, positions: ids.map(id => c.at(id)) };
  }, fixture.islands.map(s => s.id));
  await expect(page.locator('#incList li')).toHaveCount(197);
  expect(initial.positions).toEqual(fixture.islands.map(s => [s.x, s.z]));
  const cluster = page.locator('#neighborLabels button[data-neighbor="@gimpo"]');
  if (await cluster.isVisible()) {
    await expect(cluster).toContainText('김포 4곳');
    await cluster.click();
  } else {
    await page.locator('#incListPanel summary').click();
    await page.locator('#neighborJump').click();
  }
  await page.locator('#neighborGroup button[data-neighbor="gp-buraedo"]').click();
  await expect(page.locator('.neighbor-title')).toHaveText('부래도');
  await page.locator('.neighbor-toggle').click();
  await expect(page.locator('.neighbor-card')).toHaveAttribute('data-layer', 'record');
  const bounds = (await page.locator('#incSelection').boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height + 1);
  await page.locator('#incSelectionClose').click();
  await page.locator('#incSelectionClose').click();
  expect(await page.evaluate(() => (window as unknown as { chart: Chart }).chart.view)).toEqual(initial.view);

  const result = await page.evaluate(() => {
    const chart = (window as unknown as { chart: Chart }).chart;
    const baseline = JSON.stringify(chart.view);
    let passed = 0;
    for (let i = 0; i < 50; i++) {
      if (!chart.selectNeighbor('gp-dokdo')) break;
      const card = document.querySelector<HTMLElement>('#incInfo .neighbor-card')!;
      card.querySelector<HTMLButtonElement>('.neighbor-toggle')!.click();
      if (card.dataset.layer !== 'record') break;
      chart.backNeighbor();
      chart.backNeighbor();
      if (chart.neighborActive || document.querySelector('#incInfo .neighbor-card')) break;
      if (JSON.stringify(chart.view) !== baseline) break;
      passed++;
    }
    return { passed, active: chart.neighborActive, panels: document.querySelectorAll('#incInfo .neighbor-card').length };
  });
  expect(result).toEqual({ passed: 50, active: false, panels: 0 });
  // 애니메이션 완주 시간이 아니라 클릭부터 실제 덧그림 불투명도의 첫 변화까지 잰다.
  const timings = await page.evaluate(async () => {
    const chart = (window as unknown as { chart: Chart }).chart;
    if (!chart.selectNeighbor('gp-buraedo')) throw new Error('benchmark start');
    const card = document.querySelector<HTMLElement>('#incInfo .neighbor-card')!;
    const layer = card.querySelector<SVGGElement>('.neighbor-art-record')!;
    const button = card.querySelector<HTMLButtonElement>('.neighbor-toggle')!;
    const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
    const opacity = () => Number(getComputedStyle(layer).opacity);
    const elapsed: number[] = [];
    for (let i = 0; i < 35; i++) {
      // 앞 전환이 끝난 상태에서 새 입력의 반응을 잰다.
      await new Promise(resolve => setTimeout(resolve, 220));
      const previous = opacity();
      const started = performance.now();
      button.click();
      let changed = false;
      while (performance.now() - started < 1000) {
        await nextFrame();
        if (Math.abs(opacity() - previous) > .001) { changed = true; break; }
      }
      if (!changed) throw new Error('benchmark opacity unchanged');
      if (i >= 5) elapsed.push(performance.now() - started);
    }
    chart.backNeighbor();
    chart.backNeighbor();
    elapsed.sort((a, b) => a - b);
    return { samples: elapsed.length, p95: elapsed[28], max: elapsed[29] };
  });
  expect(timings.samples).toBe(30);
  // 환경마다 렌더링 속도가 다르므로 측정값과 목표를 함께 기록한다.
  console.log(`[${info.project.name}] 첫 덧그림 변화: p95 ${timings.p95.toFixed(1)} ms, max ${timings.max.toFixed(1)} ms (5회 준비, 30회 측정)`);
  expect(errors).toEqual([]);
});
