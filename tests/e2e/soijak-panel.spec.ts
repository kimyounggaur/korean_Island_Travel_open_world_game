import { test,expect,type Page } from '@playwright/test';
import type { SoijakPanel } from '../../src/ui/soijak-panel';
import type { SoijakMemory } from '../../src/soijak/memory';
interface Fixture { panel:SoijakPanel;memory:SoijakMemory;introCount:number }
type Host=Window & {panelFixture:Fixture};
const panel=(page:Page)=>page.locator('#soijak-panel');
const action=(page:Page,name:string)=>panel(page).getByRole('button',{name,exact:true});
async function fixture(page:Page){
  // Use the real UI and document functions on their own; game integration and actual
  // studio approach are exercised by soijak-remaster.spec.ts, not faked here.
  await page.route('**/soijak-panel-probe',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>엽서 조작 독립 시험</title></head><body><button id="open">작업대 열기</button></body></html>'}));
  await page.goto('/soijak-panel-probe');
  await page.evaluate(async()=>{
    const style='/src/styles.css',p='/src/ui/soijak-panel.ts',m='/src/soijak/memory.ts',c='/src/soijak/cards.ts',l='/src/soijak/letters.ts';
    await import(style);
    const {SoijakPanel}=await import(p) as typeof import('../../src/ui/soijak-panel');
    const {emptySoijak}=await import(m) as typeof import('../../src/soijak/memory');
    const {saveCard,placeCard,deleteCard}=await import(c) as typeof import('../../src/soijak/cards');
    const {claimIntro,readLetter,removeReadLetter}=await import(l) as typeof import('../../src/soijak/letters');
    const memory=emptySoijak();
    const state:Fixture={memory,introCount:0,panel:null!};
    state.panel=new SoijakPanel({
      memory:()=>structuredClone(state.memory),photos:()=>[],
      save:async(draft,expected,generation)=>saveCard(state.memory,draft,expected,generation),
      place:async(target,value)=>placeCard(state.memory,target,value),deleteCard:async(id)=>deleteCard(state.memory,id),
      markRead:async(id)=>{const next=readLetter(state.memory,id);if(next)state.memory=next;return !!next;},
      removeLetters:async(ids)=>{for(const id of ids){const next=removeReadLetter(state.memory,id);if(!next)return false;state.memory=next;}return true;},
      onOpenChange:()=>{},map:()=>{},onLetterOpen:letter=>{const next=claimIntro(state.memory,letter.id);if(next){state.memory=next;state.introCount++;}},
      motionReduced:()=>true,toast:()=>{},
    });
    (window as unknown as Host).panelFixture=state;
    document.getElementById('open')!.addEventListener('click',()=>state.panel.openEditor());
  });
}
const sizes=[[320,568],[360,640],[390,844],[667,375],[844,390],[768,1024],[1024,768],[1440,900]] as const;
for(const [width,height] of sizes)for(const big of [false,true])test(`엽서 6단계 · ${width}×${height} · ${big?'큰 글씨':'기본 글씨'}`,async({page},info)=>{
  test.skip(info.project.name!=='desktop','Viewport matrix is explicit; do not multiply it by device projects.');
  await page.setViewportSize({width,height});
  await fixture(page);
  if(big)await page.evaluate(()=>document.documentElement.dataset.big='1');
  await page.locator('#open').click();await expect(panel(page)).toBeVisible();
  const bounds=async()=>{
    const b=await panel(page).evaluate(el=>{
      const r=el.getBoundingClientRect();
      const buttons=[...el.querySelectorAll<HTMLElement>('button')].filter(n=>n.getClientRects().length);
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,client:el.clientWidth,scroll:el.scrollWidth,
        minWidth:Math.min(...buttons.map(n=>n.getBoundingClientRect().width)),minHeight:Math.min(...buttons.map(n=>n.getBoundingClientRect().height))};
    });
    expect(b.left).toBeGreaterThanOrEqual(0);expect(b.right).toBeLessThanOrEqual(width+1);
    expect(b.top).toBeGreaterThanOrEqual(0);expect(b.bottom).toBeLessThanOrEqual(height+1);
    expect(b.scroll).toBeLessThanOrEqual(b.client+2);
    expect(b.minWidth).toBeGreaterThanOrEqual(44);expect(b.minHeight).toBeGreaterThanOrEqual(44);
  };
  await bounds();await action(page,'솔잎').focus();await page.keyboard.press('Enter');await expect(action(page,'솔잎')).toHaveAttribute('aria-pressed','true');
  await action(page,'다음').focus();await page.keyboard.press('Enter');await bounds();
  await action(page,'두 물때').click();await action(page,'다음').click();await bounds();
  await action(page,'다음').click();await bounds();
  await panel(page).locator('textarea').fill('오늘은 바람이 먼저 왔다');
  await action(page,'다음').click();await bounds();
  await action(page,'B면').click();await action(page,'접기').click();await action(page,'펼치기').click();
  await action(page,'다음').click();await bounds();
  await action(page,'엽서 저장').click();await expect(panel(page).getByText('엽서를 저장했어요. 전시를 하지 않아도 보관함에 남아요.')).toBeVisible();
  await action(page,'선실에 두기').click();await bounds();
  await action(page,'A면').click();await action(page,'선실에 두기').click();await expect(panel(page)).toBeHidden();
  const stored=await page.evaluate(()=>(window as unknown as Host).panelFixture.memory);
  expect(stored.cards).toHaveLength(1);expect(stored.cards[0].bookmark).toBe('pine');expect(stored.cards[0].caption).toBe('오늘은 바람이 먼저 왔다');
  expect(stored.cards[0].cover).toBe('B');expect(stored.placements.cabin).toEqual({cardId:'s1',face:'A'});
  await expect(page.locator('#open')).toBeFocused();
});

test('그리기 취소, 회전, 되돌리기와 탭 초안 재개',async({page},info)=>{
  test.skip(info.project.name!=='desktop','Desktop pointer path; layout matrix is above.');
  await fixture(page);await page.locator('#open').click();await action(page,'다음').click();await action(page,'다음').click();
  const canvas=panel(page).locator('canvas.soijak-edit-canvas');
  await canvas.scrollIntoViewIfNeeded();let box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+box.width*.2,box.y+box.height*.2);await page.mouse.down();await page.mouse.move(box.x+box.width*.6,box.y+box.height*.45,{steps:10});await page.mouse.up();
  await expect(action(page,'되돌리기')).toBeEnabled();
  await action(page,'되돌리기').click();await expect(action(page,'다시 하기')).toBeEnabled();await action(page,'다시 하기').click();
  box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+box.width*.2,box.y+box.height*.6);await page.mouse.down();await page.mouse.move(box.x+box.width*.6,box.y+box.height*.8,{steps:8});
  await page.setViewportSize({width:768,height:1024});await page.mouse.up();
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await action(page,'초안 남기고 나가기').click();await expect(panel(page)).toBeHidden();
  await page.locator('#open').click();await action(page,'이어서 만들기').click();
  for(let i=0;i<5;i++)await action(page,'다음').click();await action(page,'엽서 저장').click();
  await expect(action(page,'그냥 간직하기')).toBeVisible();
  const stored=await page.evaluate(()=>(window as unknown as Host).panelFixture.memory);
  expect(stored.cards[0].A.strokes).toHaveLength(1);expect(stored.cards[0].B.strokes).toHaveLength(0);
});
