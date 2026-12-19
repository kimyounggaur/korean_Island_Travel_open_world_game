import { expect, test } from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { Actors } from '../../src/render/actors';
import type { Journal } from '../../src/journal/journal';
import type { ObsSpot } from '../../src/photo/flow';

// 새 선착장 소품은 실제 설치 수에 따라 조건부로 받는다. 기존 모델 로딩 회귀와 분리해서 검사한다.
const PIER_MODELS = new Set(['pier_fender', 'pier_ladder', 'pier_lifebuoy', 'pier_rope', 'pier_sign', 'pier_lamp', 'pier_tide_post', 'pier_ramp']);
const existingModels = (names: string[]) => names.filter((name) => !PIER_MODELS.has(name));

interface Probe {
  ready: boolean;
  assetsReady: Promise<string[]>;
  actors: Actors;
  play: PlaySession;
  journal: Journal;
  obsSpots: ObsSpot[];
  info(): { calls:number; triangles:number };
  sync():void;
  clock:{comp:number};
  setT(t:number):void;
  nextExtreme(t:number,kind:'low'|'high'):number;
}

test.beforeEach(async ({page}) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r=>r.abort());
});

test('기본 권역은 기존 15종 로딩(기본 12종 + 방파제 윗길 판·등대 + 대합실, 더미는 받지 않음), 거리별 선체, 관측 사진과 항해록',async({page},info)=>{
  test.setTimeout(180_000);
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error' && !m.text().includes('Failed to load resource'))errors.push(m.text()); });
  await page.goto('/');
  await page.waitForFunction(()=>window.__iiv?.ready);
  const assets=await page.evaluate(()=>(window.__iiv as unknown as Probe).assetsReady);
  expect(new Set(existingModels(assets)).size).toBe(15);
  await page.locator('#go').click();
  const inspect = () => page.evaluate(async()=>{
    const q=window.__iiv as unknown as Probe;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return { ...q.info(), levels:[0,1,2].filter(i=>q.actors.boat.getObjectByName('LOD'+i)?.visible) };
  });
  const near=await inspect();
  expect(near.levels).toEqual([0]);
  await page.locator('#viewb').click();
  await page.waitForFunction(()=> (window.__iiv as unknown as Probe).actors.boat.getObjectByName('LOD1')?.visible);
  const far=await inspect();
  expect(far.levels).toEqual([1]);
  for(const s of [near,far]){
    expect(s.calls).toBeGreaterThan(0);
    expect(s.calls).toBeLessThanOrEqual(150);
    expect(s.triangles).toBeLessThanOrEqual(300_000);
  }
  console.log(info.project.name, {near,far});
  await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0; q.setT(q.nextExtreme(1.13,'low')); q.play.refresh();
    const sp=q.obsSpots[0];
    Object.assign(q.play.boat,{x:sp.x,z:sp.z,v:0,push:null});
    q.sync();
  });
  await page.locator('#shot').click();
  await expect(page.locator('#finder')).toHaveClass(/on/);
  expect(await page.evaluate(()=>{
    const a=(window.__iiv as unknown as Probe).actors;
    return a.boat.visible || a.person.visible;
  })).toBe(false);
  await page.locator('#snap').click();
  await expect(page.locator('#finder')).not.toHaveClass(/on/);
  await page.locator('#bJournal').click();
  const img=page.locator('#jBody .slot img').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate(async el=>{
    const shot=el as HTMLImageElement;
    await shot.decode();
    return [shot.naturalWidth,shot.naturalHeight];
  })).toEqual([960,720]);
  expect(errors).toEqual([]);
});

test('선체 파일 하나가 깨져도 간이 선박으로 출항할 수 있다',async({page},info)=>{
  test.skip(info.project.name!=='desktop','공통 로더');
  await page.route('**/models/coastal_boat.glb',r=>r.fulfill({body:'Invalid GLB'}));
  await page.goto('/');
  await page.waitForFunction(()=>window.__iiv?.ready);
  const names=await page.evaluate(()=>(window.__iiv as unknown as Probe).assetsReady);
  expect(existingModels(names)).toHaveLength(14);
  expect(names).not.toContain('coastal_boat');
  await page.locator('#go').click();
  await expect(page.locator('#act')).toBeVisible();
  const count=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;
    return q.actors.boat.visible && q.play.mode==='boat' ? q.actors.boat.children.length : 0;
  });
  expect(count).toBeGreaterThan(0);
});
