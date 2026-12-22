import { expect, test, type Page } from '@playwright/test';
import type { Mesh } from 'three';
import type { SeaScene } from '../../src/render/sea-scene';

type Probe = {
  ready: boolean; sea: SeaScene; pause: () => void; renderNow: () => void;
  settings: { set: (values: {sound: boolean; calm: boolean}) => void };
};

async function openGame(page: Page) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  await page.goto('/');
  await page.waitForFunction(() => (window.__iiv as unknown as Probe | undefined)?.ready === true);
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  await page.evaluate(() => {
    const probe = window.__iiv as unknown as Probe;
    probe.pause();
    probe.settings.set({sound: false, calm: true});
  });
}

async function inspectBench(page: Page, distance: number, screenshot = false) {
  return page.evaluate(({distance, screenshot}) => {
    const {sea, renderNow} = window.__iiv as unknown as Probe;
    const root = sea.scene.getObjectByName('accent-village_bench');
    if (!root) throw Error('마당 벤치가 없습니다');
    const camera = sea.camera;
    const at = root.getWorldPosition(camera.position.clone());
    camera.clearViewOffset();
    camera.position.copy(root.localToWorld(at.clone().set(distance * .23, distance * .26, distance)));
    camera.lookAt(root.localToWorld(at.clone().set(0, .50, 0)));
    renderNow();
    const fallback = root.getObjectByName('village-bench-fallback') as Mesh;
    const levels = [0, 1, 2].map(level => root.getObjectByName('LOD' + level) as Mesh | undefined);
    return {
      at: root.position.toArray(),
      up: root.localToWorld(at.clone().set(0, 1, 0)).sub(at).toArray(),
      old: fallback.visible,
      visible: root.visible,
      levels: levels.map(mesh => mesh?.visible ?? null),
      frame: screenshot ? sea.renderer.domElement.toDataURL('image/png').split(',')[1] : '',
      otherPlazaProp: !!sea.scene.getObjectByName('accent-ijak_bicycle'),
    };
  }, {distance, screenshot});
}

test('대이작도 마당에서 수평 벤치와 거리별 모델을 표시한다', async ({page}, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await openGame(page);
  await expect.poll(async () => (await inspectBench(page, 4)).levels).toEqual([true, false, false]);
  const near = await inspectBench(page, 2.7, true);
  expect(near.at[0]).toBeCloseTo(3.5);
  expect(near.at[2]).toBeCloseTo(-.3);
  expect(near.up).toEqual([0, 1, 0]);
  expect(near.old).toBe(false);
  expect(near.otherPlazaProp).toBe(true);
  await info.attach('A009-in-game', {body: Buffer.from(near.frame, 'base64'), contentType: 'image/png'});
  expect((await inspectBench(page, 36)).levels).toEqual([false, true, false]);
  expect((await inspectBench(page, 91)).levels).toEqual([false, false, true]);
  expect((await inspectBench(page, 145)).visible).toBe(false);
  expect((await inspectBench(page, 4)).visible).toBe(true);
  expect(errors).toEqual([]);
});

test('벤치 파일을 불러올 수 없을 때 기존 마당 벤치가 보인다', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop', '데스크톱에서 파일 수신 실패를 확인한다');
  let requests = 0;
  await page.route('**/models/village_bench.glb', route => {
    requests++;
    return route.abort();
  });
  await openGame(page);
  await inspectBench(page, 5);
  await expect.poll(() => requests).toBe(1);
  const state = await inspectBench(page, 5);
  expect(state.old).toBe(true);
  expect(state.visible).toBe(true);
  expect(state.levels).toEqual([null, null, null]);
});
