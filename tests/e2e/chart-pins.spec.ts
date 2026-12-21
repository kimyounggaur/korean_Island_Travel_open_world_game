import { expect, test, type Page } from '@playwright/test';
import type { MapSheet } from '../../src/ui/map-sheet';
import type { MapHint } from '../../src/ui/sea-map';

type Probe = {
  ready: boolean;
  mapSheet: MapSheet;
  clock: { comp: number; t: number };
  play: { boat: {x:number; z:number} };
  portTransition: { busy: boolean };
  journal: { stamps: { all(): unknown[] } };
};

async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as Probe | undefined)?.ready);
  await page.locator('#go').click();
  await page.evaluate(() => { (window.__iiv as unknown as Probe).clock.comp = 0; });
  await page.locator('#bMap').click();
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).mapSheet.ui.size.w > 100);
  await expect(page.locator('#mapPinPanel > summary')).toBeInViewport();
}

async function startPin(page: Page, color: string) {
  const drawer = page.locator('#mapPinPanel');
  if (!await drawer.evaluate(d => (d as HTMLDetailsElement).open)) await drawer.locator('summary').click();
  await drawer.locator(`[data-pin-color="${color}"]`).click();
  await drawer.locator('#mapPinAdd').click();
  await expect(page.locator('#mapPinPlacing')).toBeVisible();
}

const pins = (page: Page) => page.evaluate(() => (window.__iiv as unknown as Probe).mapSheet.spec.pins ?? []);
const canvasTap = async (page:Page, touch:boolean, x:number, y:number) => {
  const b = (await page.locator('#mapCv').boundingBox())!;
  if (touch) await page.touchscreen.tap(b.x + x, b.y + y);
  else await page.mouse.click(b.x + x, b.y + y);
};

test('개인 핀 모드에서만 꽂기, 색별 보기, 새로고침과 한 핀 삭제', async ({ page }, info) => {
  await open(page);
  const canvas = page.locator('#mapCv');
  const summary = page.locator('#mapPinPanel summary');
  await startPin(page, 'blue');
  // 끌기, 두 손 확대, 취소는 핀을 만들지 않는다.
  await canvas.evaluate(cv => {
    const b = cv.getBoundingClientRect();
    const send = (type:string, id:number, dx:number) => cv.dispatchEvent(new PointerEvent(type, {
      pointerId:id, pointerType:'touch', bubbles:true, cancelable:true,
      clientX:b.left + b.width/2 + dx, clientY:b.top + b.height/2,
    }));
    send('pointerdown',11,0); send('pointermove',11,25); send('pointerup',11,25);
    send('pointerdown',12,-20); send('pointerdown',13,20);
    send('pointermove',12,-35); send('pointermove',13,35);
    send('pointerup',12,-35); send('pointerup',13,35);
    send('pointerdown',14,0); send('pointercancel',14,0); send('pointerup',14,0);
  });
  await page.locator('#mapPinPlacing button').click();
  expect(await pins(page)).toEqual([]);
  await page.locator('#mapAll').click();
  await startPin(page, 'blue');
  const box = (await canvas.boundingBox())!;
  await canvasTap(page, info.project.name !== 'desktop', box.width / 2, box.height / 2);
  await expect(page.locator('#mapInfo')).toContainText('파랑');
  await startPin(page, 'red');
  await canvas.press('Enter');
  await expect(page.locator('#mapInfo')).toContainText('빨강');
  const added = await pins(page);
  expect(added.map(p => p.color).sort()).toEqual(['blue','red']);
  const blue = added.find(p => p.color === 'blue')!;
  await summary.click();
  await page.locator('[data-pin-filter="blue"]').click();
  expect(await pins(page)).toEqual([blue]);
  await expect(page.locator('#mapSelection')).toBeHidden();
  await page.locator('[data-pin-filter="all"]').click();
  await expect(page.locator('#mapPins button')).toHaveCount(2);
  await open(page);
  expect(await pins(page)).toEqual(added);
  await summary.click();
  await page.locator('#mapPins button').filter({hasText:'빨강'}).press('Enter');
  await page.locator('#mapPinDelete').click();
  await page.locator('#mapPinKeep').click();
  expect(await pins(page)).toEqual(added);
  await page.locator('#mapPinDelete').click();
  await page.locator('#mapPinDelete').click();
  await expect(page.locator('#mapSelection')).toBeHidden();
  expect(await pins(page)).toEqual([blue]);
  await open(page);
  expect(await pins(page)).toEqual([blue]);
});

test('관측점과 같은 자리의 쪽지 두 장·개인 핀, 항구와 겹친 핀은 각각 선택만 한다', async ({ page }, info) => {
  await open(page);
  const touch = info.project.name !== 'desktop';
  // 지도 계층 시험용으로 실제 관측점에 읽은 두 장을 넘긴다. 게시판 쓰기·방문은 별도 시험이다.
  const point = await page.evaluate(() => {
    const { mapSheet } = window.__iiv as unknown as Probe;
    const spot = mapSheet.spec.spots.find(s => s.id === 'soijak-lookout')!;
    const hint: MapHint = { ...spot, cardId:'soijak', clue:'', visited:false, spot:true,
      notes:[{author:'연옥', body:'첫 쪽지'}, {author:'먼저 다녀간 여행자', body:'다음 쪽지'}] };
    mapSheet.setHints([hint]);
    mapSheet.select('hint', hint.id, true);
    return mapSheet.toPx(spot.x, spot.z);
  });
  await expect(page.locator('#mapInfo .chart-note')).toHaveCount(2);
  await expect(page.locator('#mapInfo [data-map-action="card"]')).toHaveAttribute('data-map-id','soijak');
  await page.locator('#mapListPanel summary').click();
  await expect(page.locator('#mapHints button')).toHaveCount(1);
  await expect(page.locator('#mapHints .chart-note')).toHaveCount(2);
  await page.locator('#mapHints button').click();
  await startPin(page, 'green');
  await canvasTap(page,touch,...point);
  await expect(page.locator('#mapInfo')).toContainText('초록');
  await page.locator('#mapSelectionClose').click();
  await canvasTap(page,touch,...point);
  const choices = page.locator('#mapInfo button[data-map-kind]');
  await expect(choices.nth(0)).toHaveAttribute('data-map-kind','pin');
  await expect(choices.nth(1)).toHaveAttribute('data-map-kind','hint');
  await expect(page.locator('#mapInfo [data-map-kind="spot"]')).toBeVisible();
  await choices.nth(1).click();
  await expect(page.locator('#mapInfo .chart-note')).toHaveCount(2);
  await page.evaluate(() => (window.__iiv as unknown as Probe).mapSheet.setHints([]));
  await expect(page.locator('#mapSelection')).toBeHidden();
  await expect(page.locator('#mapHints button')).toHaveCount(0);

  await page.locator('#mapAll').click();
  await startPin(page,'red');
  await page.waitForFunction(() => (window.__iiv as unknown as Probe).mapSheet.ui.portMarks.length === 3);
  const port = await page.evaluate(() => {
    const { mapSheet } = window.__iiv as unknown as Probe;
    return [...mapSheet.ui.portMarks].sort((a,b) => b.y - a.y)[0];
  });
  const state = () => page.evaluate(() => {
    const p = window.__iiv as unknown as Probe;
    return {t:p.clock.t, stamps:p.journal.stamps.all().length, busy:p.portTransition.busy};
  });
  const before = await state();
  await canvasTap(page,touch,port.x,port.y);
  await expect(page.locator('#mapInfo')).toContainText('빨강');
  await expect(page.locator('#mapPortGo')).toHaveCount(0);
  await page.locator('#mapSelectionClose').click();
  await canvasTap(page,touch,port.x,port.y);
  await expect(choices.nth(0)).toHaveAttribute('data-map-kind','pin');
  await page.locator('#mapInfo [data-map-kind="port"]').first().click();
  await expect(page.locator('#mapPortGo')).toBeVisible();
  expect(await state()).toEqual(before);
});
