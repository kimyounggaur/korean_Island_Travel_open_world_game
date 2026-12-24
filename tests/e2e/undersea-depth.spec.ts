import {expect,test,type Page} from '@playwright/test';
import type { PlaySession } from '../../src/play/session';
import type { GameClock } from '../../src/play/clock';
import type { MapSheet } from '../../src/ui/map-sheet';
import type { SettingsStore } from '../../src/settings/settings';
import type { ChartDepths } from '../../src/ui/chart-depths';

type Game={ready:boolean;play:PlaySession;clock:GameClock;mapSheet:MapSheet;settings:SettingsStore;
  undersea:{depths?:ChartDepths}; heightAt(x:number,z:number):number;level(t:number):number;nextExtreme(t:number,kind:'low'):number;
  setT(t:number):void;sync():void;pause():void;};
async function start(page:Page,preview='depth'){
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  if(page.url()!=='about:blank')await page.goto('about:blank');
  await page.goto('/'+(preview?'?preview='+preview:''));
  await page.waitForFunction(()=>(window.__iiv as unknown as Game)?.ready);
  await page.evaluate(()=>(window.__iiv as unknown as Game).pause());
  await page.locator('#go').click();await expect(page.locator('#start')).toBeHidden();
}
async function locate(page:Page, x=-425,z=378){
  return page.evaluate(({x,z})=>{
    const q=window.__iiv as unknown as Game;
    q.pause();q.settings.set({calm:true,sound:false,bigText:true});
    const t=1.13;q.setT(t);
    Object.assign(q.play.boat,{x,z,v:0,h:0,grounded:false});q.play.resetForm();q.play.refresh();q.sync();
    return {depth:(q.level(t)-q.heightAt(x,z)).toFixed(1),t};
  },{x,z});
}
const saved=async(page:Page)=>page.evaluate(()=>(window.__iiv as unknown as Game).undersea.depths?.list()??[]);

test('깊이를 재고 다시 적고, 해도에서는 현재 물때로 다시 계산하며 검색과 새로고침 뒤 하나만 지운다',async({page,isMobile})=>{
  if(!isMobile)await page.setViewportSize({width:800,height:600});
  await start(page);
  const {depth,t}=await locate(page);
  await page.locator('#underseaAction').click();
  const panel=page.locator('#underseaPanel');
  await expect(panel).toBeVisible();await expect(panel).toContainText(`바닥까지 ${depth} m`);await expect(panel).toContainText('모래');
  await panel.locator('[data-undersea-action="save"]').click();await expect(panel).toContainText('해도에 적었어요.');
  const first=(await saved(page))[0];expect(first).toBeTruthy();
  await panel.locator('[data-undersea-action="again"]').click();
  await panel.locator('[data-undersea-action="save"]').click();await expect(panel).toContainText('적어 둔 깊이를 새로 고쳤어요.');
  expect((await saved(page)).map(p=>p.id)).toEqual([first.id]);
  await panel.locator('[data-undersea-action="close"]').click();await expect(panel).toBeHidden();
  await page.locator('#bMap').click();await expect(page.locator('#seaMap')).toBeVisible();
  await page.locator('#mapPinPanel summary').click();
  const marker=page.locator('#mapDepths [data-map-kind="depth"]');await expect(marker).toHaveCount(1);
  await marker.click();await expect(page.locator('#mapDepthNow')).toHaveText(`지금 바닥까지 ${depth} m`);
  await page.evaluate(t=>{const q=window.__iiv as unknown as Game;q.setT(q.nextExtreme(t,'low'));q.play.refresh();q.mapSheet.refresh({x:q.play.boat.x,z:q.play.boat.z,h:0,lv:q.play.lv,walking:false},q.play.rt);},t);
  await expect(page.locator('#mapDepthNow')).toContainText('드러나 있어요');
  await page.locator('#mapSearch').click();await page.locator('#searchInput').fill('깊이');
  const result=page.locator('#searchResults button[data-id="'+first.id+'"]');await expect(result).toBeVisible();await result.click();
  await expect(page.locator('#mapDepthNow')).toContainText('드러나 있어요');
  await start(page);expect((await saved(page)).map(p=>p.id)).toEqual([first.id]);
  await page.locator('#bMap').click();await page.locator('#mapPinPanel summary').click();await page.locator('#mapDepths [data-map-kind="depth"]').click();
  await page.locator('[data-map-action="depth-delete"]').click();await expect(page.locator('#mapDepthNotice')).toHaveText('깊이 표시를 지웠어요.');expect(await saved(page)).toEqual([]);
});

test('320px 큰 글씨에서도 깊이 재기 창이 넘치지 않고, 기능을 끄면 표시가 숨겨진다',async({page})=>{
  await page.setViewportSize({width:320,height:568});await start(page);
  await locate(page);await page.locator('#underseaAction').click();const panel=page.locator('#underseaPanel');
  await expect(panel.locator('[data-undersea-action="save"]')).toBeVisible();
  const layout=await panel.evaluate(node=>{const box=node.getBoundingClientRect();return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,scroll:node.scrollWidth,client:node.clientWidth};});
  expect(layout.left).toBeGreaterThanOrEqual(0);expect(layout.right).toBeLessThanOrEqual(320);expect(layout.bottom).toBeLessThanOrEqual(568);expect(layout.scroll).toBeLessThanOrEqual(layout.client+1);
  await panel.locator('[data-undersea-action="save"]').click();const mark=(await saved(page))[0];expect(mark).toBeTruthy();
  await start(page,'');await expect(page.locator('#underseaAction')).toBeHidden();
  await page.locator('#bMap').click();await expect(page.locator('#symDepthMark')).toBeHidden();
  await start(page);expect((await saved(page))[0].id).toBe(mark.id);
});
