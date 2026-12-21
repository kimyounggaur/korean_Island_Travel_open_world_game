import { expect, test, type Page } from '@playwright/test';
import type { GameAudio } from '../../src/audio/audio';
import type { Journal } from '../../src/journal/journal';
import type { IslandId } from '../../src/journal/record-box';
import type { PlaySession } from '../../src/play/session';
import type { TunesController } from '../../src/village/tunes';

interface Probe {
  tunes: TunesController;
  journal: Journal;
  play: PlaySession;
  audio: GameAudio;
  clock: { comp: number; clockOffset: number };
  settings: { set(v: Record<string, boolean>): void };
  setT(t: number): void;
  pause(): void;
  stepSim(n: number, dt: number): void;
  sync(): void;
}

const islands: IslandId[] = ['daeijak', 'soijak', 'seungbong'];
// Independent score fixtures, including the long rest which must not consume a key.
const sheets = {
  daeijak: { place: '대이작도', name: '차양 가락', keys: [4,3,2,4], answer: '2 레, 3 미, 4 솔' },
  soijak: { place: '소이작도', name: '언덕 가락', keys: [1,2,3,5], answer: '5 라, 4 솔, 3 미' },
  seungbong: { place: '승봉도', name: '모랫길 가락', keys: [5,4,3,4,1], answer: '1 도, 2 레, 1 도' },
};
async function ready(page: Page) {
  await page.waitForFunction(() => {
    if (!window.__iiv?.ready) return false;
    (window.__iiv as unknown as Probe).pause();
    return true;
  });
  await page.locator('#go').click();
  await expect(page.locator('#start')).toBeHidden();
  const state = await page.evaluate(() => {
    const q=window.__iiv as unknown as Probe;
    q.clock.comp=0;
    q.settings.set({sound:false, calm:true, camFollow:false});
    return { ready:q.tunes.ready, audible:q.audio.enabled };
  });
  expect(state).toEqual({ready:true, audible:false});
}
async function openAt(page: Page, id: IslandId, hour=7) {
  // Only the starting position/time is staged. All music and progress use the player UI.
  await page.evaluate(({id,hour}) => {
    const q=window.__iiv as unknown as Probe, point=q.tunes.points[id]!;
    q.setT(hour-q.clock.clockOffset);
    q.play.mode='walk';
    Object.assign(q.play.pl, {x:point.x,z:point.z});
    q.stepSim(8,.05);q.sync();
  }, {id,hour});
  const action=page.locator('#village-tunes-action');
  await expect(action,id).toBeVisible({timeout:4000});
  await action.click();
  await page.evaluate(()=>(window.__iiv as unknown as Probe).stepSim(2,.05));
  await expect(page.locator('#village-tunes-dialog')).toHaveAccessibleName(sheets[id].place+' · 소리판');
}
const state = (page: Page) => page.evaluate(() => {
  const q=window.__iiv as unknown as Probe, m=q.journal.villageMemory;
  return { ...m.tunes,
    stamps:q.journal.stamps.all().map(s=>s.id).filter(id=>id.startsWith('village-tune-')).sort(),
    greeting:q.journal.ijakMemory.greeting,
    audible:q.audio.enabled,
  };
});

test('M01–M03, M05 · 세 가락을 무음으로 배워 여섯 방향으로 전하고 세 도장만 보존한다',async({page,hasTouch})=>{
  test.setTimeout(240_000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto('/?preview=village-all');
  await ready(page);
  const d=page.locator('#village-tunes-dialog');
  const status=d.locator('.village-tune-status');
  const click=(name:string)=>d.getByRole('button',{name,exact:true}).click();
  const play=async(keys:number[],keyboard:boolean)=>{
    for(const key of keys){
      if(keyboard) await page.keyboard.press(String(key));
      else {
        const pad=d.locator('[data-key="'+key+'"]');
        if(hasTouch)await pad.tap();else await pad.click();
      }
    }
  };
  const initial=await state(page);
  for(const id of islands) {
    await openAt(page,id);
    const score=sheets[id];
    await play(score.keys,false);
    expect((await state(page)).learned).not.toContain(id);
    await click('이 섬의 가락 듣기');
    await expect(d.locator('.village-tune-step')).toContainText('/ '+score.keys.length,{timeout:3000});
    await expect.poll(async()=>(await state(page)).heard).toContain(id);
    await expect(d.getByRole('button',{name:'다시 듣기'})).toBeVisible();
    await click('따라 치기');
    if(id==='daeijak') {
      await expect(d).toContainText('4 솔, 3 미, 2 레, 쉬고, 4 솔');
      await page.keyboard.press('5');
      await expect(status).toHaveText('처음부터 천천히 눌러 보세요.',{timeout:8000});
      expect((await state(page)).learned).toHaveLength(0);
      // Holding Enter on the first pad must not produce a second, wrong 4.
      await d.locator('[data-key="4"]').focus();
      await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');
      await expect(status).toContainText('1 / 4');
      // Deliberately wait longer than the score's longest gap. Practice only grades order.
      await page.waitForTimeout(1650);
      await play(score.keys.slice(1),true);
    } else {
      await play(score.keys,id==='soijak');
    }
    await expect.poll(async()=>(await state(page)).learned).toContain(id);
    await click('닫기');
  }
  const learned=await state(page);
  expect(learned.learned.slice().sort()).toEqual(islands.slice().sort());
  expect(learned.heard.slice().sort()).toEqual(islands.slice().sort());
  expect(learned.stamps).toEqual([]);
  expect(learned.greeting).toEqual(initial.greeting);

  await openAt(page,'daeijak');
  await click('가락 수첩');
  await page.keyboard.press('Escape');
  await expect(d).toBeVisible();
  await click('가락 수첩');
  await click('차양 가락 직접 치기');
  await play(sheets.daeijak.keys,true);
  await expect(status).toContainText('우리 섬의 가락');
  expect((await state(page)).carried).toEqual([]);
  await click('가락 수첩');
  await click('언덕 가락 들려주기');
  await expect(status).toContainText('연옥의 답');
  await click('멈춤');
  // The next successful playback lasts longer than the cancelled reply.
  await click('가락 수첩');
  await click('차양 가락 들려주기');
  await expect(status).toContainText('우리 섬의 가락');
  expect((await state(page)).carried).toEqual([]);
  expect((await state(page)).stamps).toEqual([]);
  await click('닫기');

  const expected:string[]=[];
  const stamps=new Set<string>();
  for(const to of islands) {
    await openAt(page,to,to==='seungbong'?22:7);
    for(const from of islands.filter(id=>id!==to)) {
      const direct=expected.length%2===0;
      await click('가락 수첩');
      await click(sheets[from].name+(direct?' 직접 치기':' 들려주기'));
      if(direct) await play(sheets[from].keys,to!=='soijak');
      await expect(status).toContainText('전했어요.');
      await expect(status).toContainText(sheets[to].answer);
      await expect(status).toContainText(sheets[from].name);
      await expect(status).toContainText(sheets[to].place);
      await expect(status).toContainText(to==='seungbong'?/대합실/:to==='daeijak'?/연옥/:/민서|화실/);
      expected.push(from+'>'+to);
      stamps.add('village-tune-'+to);
      const received=await state(page);
      expect(received.carried.slice().sort()).toEqual(expected.slice().sort());
      expect(received.stamps).toEqual([...stamps].sort());
      expect(received.audible).toBe(false);
    }
    await click('닫기');
  }
  await openAt(page,'daeijak');
  await click('가락 수첩');
  await click('언덕 가락 들려주기');
  await expect(status).toContainText('전했어요.');
  const final=await state(page);
  expect(final.carried.slice().sort()).toEqual(expected.slice().sort());
  expect(final.stamps).toEqual([...stamps].sort());
  expect(final.greeting).toEqual(initial.greeting);
  await click('닫기');
  await page.reload();
  await ready(page);
  expect(await state(page)).toEqual(final);
  expect(errors).toEqual([]);
});
