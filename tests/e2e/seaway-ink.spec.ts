import { expect, test, type Page } from '@playwright/test';
import type { SeawayRun } from '../../src/seaway/run';
import type { PlaySession } from '../../src/play/session';

type Probe={ready:boolean;play:PlaySession;pause():void;stepSim(n:number,dt:number,keys?:string[]):void;sync():void;seaway:{run:SeawayRun;tick(dt:number):void};settings:{set(v:{lever?:boolean;bigText?:boolean;calm?:boolean;sound?:boolean}):void}};
const m6='?terrain=deokjeok&deokjeok=0&entry=meok&preview=seaway-ink';
async function open(page:Page,search:string){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/'+search);
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
}
const course='[data-course="ink"]';
const next=(page:Page)=>page.locator(page.viewportSize()!.height<=480?'#seawayLandscape':'#seawayStripNext');

// No fake DOM marker or fake activity; initial entry is the same real Meokdo start.
test('M-6 transfer from Ijak carries only the course choice, starts normally, and reload does not carry progress',async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 설정이 필요합니다');
  await open(page,'?preview=seaway-ink');
  await page.locator('#stSeaway').click();
  const link=page.locator(`${course} a`);
  await expect(link).toHaveAttribute('href',m6+'&seaway=ink');
  await link.click();
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  await expect(page.locator('#go')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('seaway')).toBeNull();
  expect(await page.evaluate(()=> (window.__iiv as unknown as Probe).seaway.run.course?.id)).toBe('ink');
  await page.locator('#go').click();
  await expect(next(page)).toContainText('먹선');
  await page.reload();
  await page.waitForFunction(()=>Boolean(window.__iiv?.ready));
  expect(await page.evaluate(()=> (window.__iiv as unknown as Probe).seaway.run.course)).toBeNull();
});

for(const big of [false,true]) test(`M-6 real observation leaves tide buttons, route strip and controls accessible (${big?'large':'normal'} text)`,async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1','통합 설정이 필요합니다');
  await open(page,m6);
  await page.evaluate(bigText=> {
    const q=window.__iiv as unknown as Probe;
    q.pause();q.settings.set({lever:false,bigText,calm:true,sound:false});
  },big);
  await page.locator('#stSeaway').click();
  await expect(page.locator(`${course} button.seaway-card-select`)).toBeEnabled();
  await page.locator(`${course} button.seaway-card-select`).click();
  await page.evaluate(()=>{const q=window.__iiv as unknown as Probe;q.stepSim(2,.05);q.sync();q.seaway.tick(.1);});
  await expect(next(page)).toBeVisible();
  const panel=page.locator('.dj-observe');
  await expect(panel).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>{
    const r=document.querySelector('.dj-observe')!.getBoundingClientRect();
    const ids=['tide','tools','miniMap','pierHud','stick','helm','acts','warn','toast'];
    const collisions=ids.filter(id=>{
      const el=document.getElementById(id)!;
      if((id==='warn'||id==='toast')&&!el.classList.contains('on'))return false;
      const s=getComputedStyle(el),b=el.getBoundingClientRect();
      return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&r.left<b.right-1&&r.right>b.left+1&&r.top<b.bottom-1&&r.bottom>b.top+1;
    });
    const tideBtn=document.getElementById('skLow')!;
    const b=tideBtn.getBoundingClientRect(),hit=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);
    return {collisions,fits:r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,hit:!!hit&&tideBtn.contains(hit)};
  })).toEqual({collisions:[],fits:true,hit:true});
  const fold=panel.locator('button').first();
  await fold.click();
  await expect(panel.locator('canvas')).toBeHidden();
  await fold.click();
  await expect(panel.locator('canvas')).toBeVisible();
  await expect(next(page)).toContainText('먹선');
  expect(await page.evaluate(()=> (window.__iiv as unknown as Probe).seaway.run.visited.size)).toBe(0);
});

test('M-6 disabled leaves ordinary Deokjeok entry and no route strip',async({page})=>{
  test.skip(process.env.VITE_DJ_ARCHIPELAGO!=='1'||process.env.VITE_SEAWAY_INK==='1','통합 설정 및 M-6 기본 꺼짐 상태가 필요합니다');
  await open(page,'?terrain=deokjeok&deokjeok=0&entry=meok&preview=seaway-all');
  await expect(page.locator('#stSeaway')).toBeHidden();
  await page.locator('#go').click();
  await expect(page.locator('#seawayStrip')).toBeHidden();
  await expect(page.locator('#seawayLandscape')).toBeHidden();
});
