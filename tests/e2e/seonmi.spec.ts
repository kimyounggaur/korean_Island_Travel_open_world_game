import {expect,test} from '@playwright/test';
import type {PlaySession} from '../../src/play/session';
import type {Journal} from '../../src/journal/journal';
interface Probe {
  ready:boolean; startPose:{x:number;z:number;h:number};play:PlaySession;clock:{t:number;comp:number};
  input:{stick:{x:number;y:number}};journal:Journal;
  pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;
  settings:{set:(p:{lever?:boolean;calm?:boolean;sound?:boolean})=>void}
}
test('선미도: 실제 접근·중립 정지·밤 견본·기록 없는 복귀',async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_SEONMI==='0','통합 선미도 개발판 필요');
  test.setTimeout(180_000);await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?terrain=deokjeok&deokjeok=0&entry=seonmi');await page.waitForFunction(()=>!!window.__iiv?.ready);
  await page.locator('#go').click();
  const reached=await page.evaluate(()=>{
    const q=window.__iiv as unknown as Probe;q.pause();q.settings.set({lever:false,calm:true,sound:false});q.clock.comp=30;
    const start={...q.startPose},b=q.play.boat;
    q.input.stick={x:0,y:.7};let n=0;
    try{while(b.x< -1260&&n<2400&&!b.grounded&&!q.play.warnOn){q.stepSim(1,.05);n++;}}finally{q.input.stick={x:0,y:0};}
    q.stepSim(200,.05);q.sync();
    return {start,x:b.x,z:b.z,v:b.v,grounded:b.grounded,t:q.clock.t,mode:q.play.mode};
  });
  expect(reached.start).toMatchObject({x:-1450,z:-1300});expect(reached.mode).toBe('boat');expect(reached.grounded).toBe(false);
  expect(Math.hypot(reached.x+1250,reached.z+1300)).toBeLessThanOrEqual(10);expect(Math.abs(reached.v)).toBeLessThanOrEqual(.1);
  const entry=page.locator('#smObserve');await expect(entry).toBeEnabled();await entry.click();
  const scope=page.getByRole('dialog',{name:'선미도 바다 관측'});await expect(scope).toBeVisible();
  await scope.getByRole('button',{name:'밤바다 견본'}).click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(40,.05);q.sync();});
  await expect(scope.getByRole('button',{name:'등대 살펴보기'})).toBeDisabled();
  await scope.getByRole('button',{name:'뒤로',exact:true}).click();await scope.getByRole('button',{name:'배로 돌아가기'}).click();
  const restored=await page.evaluate(async()=>{const q=window.__iiv as unknown as Probe;return {t:q.clock.t,x:q.play.boat.x,z:q.play.boat.z,mode:q.play.mode,found:(await q.journal.loadSeonmi()).memory.ridgeObserved};});
  expect(restored).toEqual({t:reached.t,x:reached.x,z:reached.z,mode:'boat',found:false});
  await entry.click();await scope.getByRole('button',{name:'나루의 상자 열기'}).click();
  const theatre=page.getByRole('dialog',{name:'선미도 별빛 그림자극장'});
  await expect(theatre).toBeVisible();
  await theatre.getByRole('button',{name:'극장 상자 펼치기'}).click();
  await expect(theatre.getByRole('button',{name:'작품 보관'})).toBeEnabled();
  await theatre.getByRole('button',{name:'작품 보관'}).click();
  await expect.poll(async()=>page.evaluate(async()=>(await (window.__iiv as unknown as Probe).journal.loadSeonmi()).memory.works.length)).toBe(1);
  await theatre.getByRole('button',{name:'별자리 천장',exact:true}).click();
  await theatre.getByRole('button',{name:'연결 도움'}).click();
  await expect(theatre.getByRole('button',{name:'선택 별자리 전시'})).toBeEnabled();
  await theatre.getByRole('button',{name:'선택 별자리 전시'}).click();
  await expect.poll(async()=>page.evaluate(async()=>(await (window.__iiv as unknown as Probe).journal.loadSeonmi()).memory.ceiling[0]?.pattern)).toBe('orion');
  await theatre.getByRole('button',{name:'닫기',exact:true}).click();
  expect(errors).toEqual([]);
});
