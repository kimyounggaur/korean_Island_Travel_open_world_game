import { expect,test } from '@playwright/test';

test('graphics post neutral conversion, optional passes, photo target and byte fallback on real WebGL',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error'&&/THREE|shader|WebGL/.test(msg.text())) errors.push(msg.text());});
  // Serve a minimal HTML origin so importing the fixture does not change or depend on gameplay.
  await page.route('**/gfx-post-harness',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
  await page.goto('/gfx-post-harness');
  const results=await page.evaluate(async()=>{
    const path='/tests/e2e/fixtures/gfx-post-browser.ts';
    const fixture=await import(/* @vite-ignore */path) as typeof import('./fixtures/gfx-post-browser');
    return [fixture.exercisePost(),fixture.exercisePost(true)];
  });
  for(const r of results){
    for(let i=0;i<3;i++){
      expect(Math.abs(r.direct[i]-r.neutral[i])).toBeLessThanOrEqual(2);
      expect(Math.abs(r.direct[i]-r.photograph[i])).toBeLessThanOrEqual(2);
    }
    expect(r.counts.calls).toBe(2);expect(r.counts.triangles).toBe(4);
    expect(r.lit.raysStrength).toBeGreaterThan(0);
    expect([r.lit.bright,r.lit.blur,r.lit.rays,r.lit.final]).toEqual([1,4,1,1]);
    expect([r.behind.raysStrength,r.behind.rays,r.behind.bright,r.behind.blur]).toEqual([0,0,0,0]);
    expect(r.resized).toEqual([33,19]);expect(r.error).toBe(0);
  }
  expect(results[1].hdr).toBe(false);
  expect(errors).toEqual([]);
});
