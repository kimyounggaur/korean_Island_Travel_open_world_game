import { expect, test } from '@playwright/test';

// Isolated DOM test: the voyage itself is verified independently in the journey suite.
// No WebGL/audio permission is needed to verify accessible controls and modal layout.
test('승봉도 무음 비율·엽서 확인·복구 및 초점', async ({page}) => {
  await page.route('**/seungbong-ui-probe', route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1" /><link rel="stylesheet" href="/src/styles.css"></head><body class="playing walking"><canvas id="view" tabindex="-1"></canvas><aside id="journal"><header><h2>항해록</h2><button data-close>닫기</button></header></aside><script type="module">
    import {SeungbongPanel} from '/src/ui/seungbong-panel.ts';import {defaultSeungbong} from '/src/seungbong/memory.ts';
    let m=defaultSeungbong(), pct=50,focus='pebble',manual=false;
    const makeRecipe=()=>({audioVersion:1,seed:3713,site:'N',focus,seaPct:pct,tide:'high',levelMm:2670,minuteOfDay:1005,weather:'clear'});
    const view=()=>panel.setContext({action:'listen',label:'잠깐 귀 기울이기',focus,seaPct:pct,manual,available:['sea','pine','pebble'],still:true});
    const state=window.sbState={saved:false,calls:0,opens:0,closed:0};
    const panel=new SeungbongPanel({
      onOpenChange(open){ if(open)state.opens++;else state.closed++; },
      onAction(a){if(a==='capture')panel.openCapture(makeRecipe(),m);if(a==='cards')panel.openCards(m);},
      onManual(p){pct=p??50;manual=p!==null;view();},onFocus(f){focus=f;view();},
      onSave(){state.calls++; if(state.calls===1){panel.setNotice('아직 저장하지 못했어요. 다시 시도해 주세요.');return false;}state.saved=true;state.recipe=makeRecipe();return true;},
      onEdit(){return false;},onPlay(){},onStop(){panel.setPlaying(false)},onPreview(){panel.setPlaying(true,'10초 미리 듣기')},
    });view();window.sbPanel=panel;
    </script></body></html>`}));
  await page.goto('/seungbong-ui-probe');
  await expect(page.locator('#seungbong-action')).toBeVisible();
  await page.locator('#seungbong-action').click();
  await page.getByRole('button',{name:'바다 쪽',exact:true}).click();
  await expect(page.locator('#seungbong-sea-pct')).toHaveText('물결 100 · 솔잎 0');
  await expect(page.locator('#seungbong-use-view')).toBeVisible();
  await page.locator('#seungbong-capture').click();
  const modal=page.locator('#seungbong-panel');
  await expect(modal).toBeVisible();
  await expect(page.locator('#seungbong-cancel')).toBeFocused();
  await expect(modal.getByText('이대로 담기')).toHaveCount(0);
  const box=await modal.boundingBox(),viewport=page.viewportSize();
  expect(box).toBeTruthy();expect(viewport).toBeTruthy();
  expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(viewport!.width+1);
  expect(box!.y).toBeGreaterThanOrEqual(0);expect(box!.y+box!.height).toBeLessThanOrEqual(viewport!.height+1);
  const save=page.locator('#seungbong-save');await expect(save).toBeEnabled();
  const target=await save.boundingBox();expect(target!.height).toBeGreaterThanOrEqual(48);
  await save.click();await expect(page.locator('#seungbong-notice')).toContainText('다시 시도');await expect(modal).toBeVisible();
  await save.click();await expect(modal).toBeHidden();
  await expect(page.locator('#seungbong-capture')).toBeFocused();
  const state=await page.evaluate(()=> (window as unknown as {sbState: {saved:boolean;calls:number;recipe:{seaPct:number;focus:string}}}).sbState);
  expect(state.saved).toBe(true);expect(state.calls).toBe(2);
  expect(state.recipe.seaPct).toBe(100);expect(state.recipe.focus).toBe('pebble');
});

test('소이작도 표지 개정 검사·대이작도 인사 선택·전시 미리보기', async ({page}) => {
  await page.route('**/seungbong-links-probe',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/styles.css"></head><body class="playing walking"><canvas id="view" tabindex="-1"></canvas><aside id="journal"><header><h2>항해록</h2><button data-close>닫기</button></header></aside><script type="module">
    import {SeungbongPanel} from '/src/ui/seungbong-panel.ts';
    import {Journal} from '/src/journal/journal.ts';
    import {MemoryStore} from '/src/journal/store.ts';
    import {StampBook} from '/src/journal/stamps.ts';
    import {saveCard,deleteCard} from '/src/soijak/cards.ts';
    import {blankDraft,draftOf} from '/src/soijak/postcard.ts';
    import {renderBasicCover} from '/src/seungbong/cover.ts';
    const j=new Journal(new MemoryStore(),new StampBook(),()=>{});
    await j.init();
    const recipe={audioVersion:1,seed:3713,site:'N',focus:'pebble',seaPct:63,tide:'high',levelMm:2670,minuteOfDay:1005,weather:'clear'};
    const d=blankDraft();d.cover='B';d.B.border='wave';
    await j.updateSoijak(j.soijakMemory,m=>{saveCard(m,d,null,m.generation)});
    await j.updateIjak({greeting:{revision:1,phase:'waiting',keys:[1,4],gapsMs:[0,425]}});
    await j.updateSeungbong({type:'save',recipe});
    window.linkState={preview:null};
    const panel=new SeungbongPanel({
      onOpenChange(){},onAction(){},onManual(){},onFocus(){},onSave(){return false;},
      async onEdit(a,expected){return (await j.updateSeungbong(a,expected)).ok;},
      onPlay(){},onStop(){panel.setPlaying(false)},onPreview(){},
      onHearGreeting(ref){window.linkState.preview=ref;panel.setPlaying(true,'대이작도 인사 미리 듣기')}
    });
    j.onChange(()=>panel.updateMemory(j.seungbongMemory));
    window.links={j,panel,async basicPixels(){const c=await renderBasicCover(320);return c?[c.width,c.height,...c.getContext('2d').getImageData(18,18,1,1).data]:null;},async changeSource(){
      const current=j.soijakMemory.cards[0],next=draftOf(current);next.cover='A';
      await j.updateSoijak(j.soijakMemory,m=>{saveCard(m,next,current,m.generation);});
      await j.updateIjak({greeting:{revision:2,phase:'waiting',keys:[1,5],gapsMs:[0,600]}});
    },async removeSource(){await j.updateSoijak(j.soijakMemory,m=>{if(!deleteCard(m,'s1'))return false;});}};
    panel.openCards(j.seungbongMemory,j);
    </script></body></html>`}));
  await page.goto('/seungbong-links-probe');
  const modal=page.locator('#seungbong-panel');
  await expect(modal.getByText('기본 그림',{exact:true})).toBeVisible();
  await modal.getByRole('button',{name:'꾸미기',exact:true}).click();
  await modal.getByRole('button',{name:/s1.*뒷면/}).click();
  await expect(modal.locator('.sb-decor-preview canvas')).toBeVisible();
  await modal.getByRole('button',{name:'현재 인사 미리 듣기',exact:true}).click();
  expect(await page.evaluate(()=> (window as unknown as {linkState:{preview:unknown}}).linkState.preview)).toEqual({generation:0,revision:1});
  await modal.getByRole('button',{name:'대이작도 인사 연결',exact:true}).click();
  await modal.locator('#seungbong-edit-apply').click();
  await expect(modal.locator('.sb-content > .sb-cover canvas')).toBeVisible();
  await expect(modal.getByText(/10.725초/)).toBeVisible();

  type Probe = { links: { basicPixels():Promise<number[]|null>;changeSource():Promise<void>;removeSource():Promise<void>;j:import('../../src/journal/journal').Journal } };
  expect(await page.evaluate(()=> (window as unknown as Probe).links.basicPixels())).toEqual([320,240,36,69,84,255]);
  await page.evaluate(()=> (window as unknown as Probe).links.changeSource());
  await expect(modal.getByText(/연결한 소이작도 그림이 바뀌었어요/)).toBeVisible();
  await expect(modal.getByText(/연결된 인사가 없어/)).toBeVisible();
  await expect(modal.locator('.sb-cover canvas')).toHaveCount(0);
  await modal.getByRole('button',{name:'꾸미기',exact:true}).click();
  await expect(modal.getByRole('button',{name:/바뀐 그림 선택.*s1/})).toBeVisible();
  await modal.getByRole('button',{name:/바뀐 그림 선택.*s1/}).click();
  await expect(modal.locator('.sb-decor-preview canvas')).toBeVisible();
  await modal.getByRole('button',{name:'바뀐 대이작도 인사 연결',exact:true}).click();
  await modal.locator('#seungbong-edit-apply').click();
  await expect(modal.locator('.sb-content > .sb-cover canvas')).toBeVisible();
  await expect(modal.getByText(/10.9초/)).toBeVisible();

  await page.evaluate(()=> (window as unknown as Probe).links.removeSource());
  await expect(modal.getByText(/연결 원본 없음/)).toBeVisible();
  const link=await page.evaluate(()=> (window as unknown as Probe).links.j.seungbongMemory.cards[0]);
  expect(link.cover).toMatchObject({kind:'soijak',cardId:'s1',revision:2});
  expect(link.greetingRef).toEqual({generation:0,revision:2});
});
