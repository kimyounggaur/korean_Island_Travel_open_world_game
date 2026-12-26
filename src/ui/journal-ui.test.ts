import { describe, expect, it, vi } from 'vitest';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { MemoryStore } from '../journal/store';
import { esc, hoursText, isNeighborPair, JournalUi, JT } from './journal-ui';
import * as NeighborData from '../data/neighbors';
import { JOURNAL_NEIGHBOR_T, SEAWAY_T, FOG_T } from './texts';
import { saveCard, deleteCard, placeCard } from '../soijak/cards';
import { blankDraft } from '../soijak/postcard';
import { noteText } from '../village/notes';

describe('항해록 화면 글자', () => {
  it('시각 차이: 시간과 분으로(분이 60이 되면 올림)', () => {
    expect(hoursText(6.15)).toBe('6시간 9분');
    expect(hoursText(12.4167)).toBe('12시간 25분');
    expect(hoursText(0)).toBe('0시간 0분');
    expect(hoursText(-1.25)).toBe('1시간 15분');
    expect(hoursText(1.9999)).toBe('2시간 0분');
  });

  it('HTML에 쓰기 전에 이름을 걸러 낸다', () => {
    expect(esc('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
    expect(esc('큰풀안 앞 관측 부표')).toBe('큰풀안 앞 관측 부표');
  });

  it('시안의 문구가 그대로다', () => {
    expect(JT.quizYes).toBe('맞아요. 썰물이 하루에 대개 두 번 오기 때문입니다. 다만 조금 무렵에는 물이 덜 빠져 드러나지 않을 수도 있어요.');
    expect(JT.quizNo).toBe('정답은 ‘대개 두 번’입니다. 썰물이 하루에 대개 두 번 오기 때문이에요. 조금 무렵에는 드러나지 않을 수도 있어요.');
    expect(JT.storage).toBe('기록은 이 기기 안에만 저장됩니다.');
    expect(JT.quizOpts.filter(([, ok]) => ok).map(([l]) => l)).toEqual(['대개 두 번']);
  });
});

it('뱃길 선택은 켜진 때만 찾은 것에 표시하고, 완료한 번호만 설명한다', async () => {
  const journal = new Journal(new MemoryStore(), new StampBook(), () => {});
  await journal.init();
  const body = {innerHTML:'',addEventListener:vi.fn(),closest:()=>null};
  const ui = new JournalUi(journal,()=>[],body as unknown as HTMLElement,()=>{});
  const open=vi.fn();
  const clear=vi.fn();
  let ids: ('bar'|'compass')[] = ['bar'];
  ui.configureSeaway({enabled:false,done:()=>ids,open,clear});
  ui.render();
  expect(body.innerHTML).not.toContain('id="jSeaway"');
  expect(body.innerHTML).not.toContain(SEAWAY_T.doneH);
  ui.configureSeaway({enabled:true,done:()=>ids,open,clear});
  ui.render();
  expect(body.innerHTML).toContain('id="jSeaway"');
  expect(body.innerHTML).toContain(SEAWAY_T.doneH);
  expect(body.innerHTML).toContain(SEAWAY_T.done.bar);
  expect(body.innerHTML).not.toContain(SEAWAY_T.done.compass);
  ids=[];
  ui.render();
  expect(body.innerHTML).not.toContain(SEAWAY_T.doneH);
  expect(body.innerHTML).toContain('id="jSeaway"');
  expect(journal.unseen).toBe(0);
});

it('완주한 안개 뱃길 한 기록을 발견·일기·뱃사람 수첩에 함께 보이고 끄거나 지우면 없앤다', async () => {
  const journal = new Journal(new MemoryStore(), new StampBook(), () => {});
  await journal.init();
  const body = {innerHTML:'',addEventListener:vi.fn(),closest:()=>null};
  const ui = new JournalUi(journal,()=>[],body as unknown as HTMLElement,()=>{});
  const options = { enabled:true, done:()=>['fog','fog'] as const, open:vi.fn(), clear:vi.fn() };
  await ui.configureLoop({tabs:true,board:false,tides:false,noteText:()=>''});
  ui.configureSeaway(options);
  ui.render();
  expect(body.innerHTML.match(/data-seaway-done="fog"/g)).toHaveLength(1);
  expect(body.innerHTML).toContain('data-j-tab="diary"');
  expect(body.innerHTML).toContain('data-j-tab="boat"');
  expect(body.innerHTML).toContain(FOG_T.skill);
  expect(body.innerHTML).toContain(SEAWAY_T.done.fog);
  expect(journal.unseen).toBe(0);
  ui.configureSeaway({...options,enabled:false});
  ui.render();
  expect(body.innerHTML).not.toContain(FOG_T.skill);
  expect(body.innerHTML).not.toContain(SEAWAY_T.done.fog);
  ui.configureSeaway({...options,done:()=>[]});
  ui.render();
  expect(body.innerHTML).not.toContain('data-seaway-done="fog"');
  expect(body.innerHTML).not.toContain('data-j-tab="diary"');
  expect(body.innerHTML).not.toContain('data-j-tab="boat"');
});

it('항해록 기록 지우기를 확인하면 뱃길이 꺼져 있어도 완료 번호를 함께 지운다', async () => {
  const journal = new Journal(new MemoryStore(), new StampBook(), () => {});
  await journal.init();
  const handlers = new Map<string,(e:Event)=>void>();
  const b = {id:'jClear',dataset:{},textContent:'',disabled:false,classList:{add:vi.fn(),remove:vi.fn()},
    scrollIntoView:vi.fn(),closest:()=>b};
  const body = {innerHTML:'',addEventListener:(event:string,fn:(e:Event)=>void)=>handlers.set(event,fn),closest:()=>null,
    setAttribute:vi.fn(),removeAttribute:vi.fn(),contains:()=>true};
  const cleared = vi.fn();
  const clear = vi.fn();
  const ui = new JournalUi(journal,()=>[],body as unknown as HTMLElement,cleared);
  ui.configureSeaway({enabled:false,done:()=>['bar'],open:vi.fn(),clear});
  const click = () => handlers.get('click')!({target:b} as unknown as Event);
  click();
  expect(clear).not.toHaveBeenCalled();
  click();
  await new Promise(resolve=>setTimeout(resolve,0));
  expect(clear).toHaveBeenCalledOnce();
  expect(cleared).toHaveBeenCalledOnce();
});


describe('검색·해도에서 항해록 기록으로 이동', () => {
  it('사진, 도장, 관측 지점은 각각 안전한 식별자로 렌더링하고 삭제된 기록은 첫 제목을 선택한다', async () => {
    const stamps = new StampBook();
    const journal = new Journal(new MemoryStore(), stamps, () => {});
    await journal.init();
    const suspiciousId = `x'"]<`;
    stamps.add({ id: suspiciousId, title: '도장', clock: '12:00', level: 0 });
    const blob = new Blob(['x']);
    await journal.addPhoto({ vp: 'current', slot: 'low', blob, clock: '12:00', level: 0, t: 1 });
    await journal.addPhoto({ vp: 'other-region', slot: 'high', blob, clock: '12:00', level: 0, t: 1 });
    await journal.addPhoto({ vp: '', slot: 'free', blob, clock: '12:00', level: 0, t: 1 });
    const entry = (dataset: Record<string, string>) => ({ dataset, focus: vi.fn(), scrollIntoView: vi.fn() });
    const stamp = entry({ recordId: suspiciousId });
    const spot = entry({ spotId: 'current' });
    const fallback = entry({});
    const body = {
      innerHTML: '', addEventListener: vi.fn(),
      querySelectorAll: vi.fn((selector: string) => selector === '[data-record-id]' ? [stamp] : [spot]),
      querySelector: vi.fn(() => fallback),
    };
    const ui = new JournalUi(journal, () => [{ id: 'current', name: '관측부표' }], body as unknown as HTMLElement, () => {});
    ui.render();
    expect(body.innerHTML).toContain(`data-record-id="${esc(suspiciousId)}" tabindex="-1"`);
    expect(body.innerHTML).toContain('data-record-id="p1" tabindex="-1"');
    expect(body.innerHTML).toContain('data-record-id="p2" tabindex="-1"');
    expect(body.innerHTML).toContain('data-record-id="p3" tabindex="-1"');
    expect(body.innerHTML).toContain('data-spot-id="current" tabindex="-1"');
    expect(body.innerHTML).toContain('data-spot-id="other-region" tabindex="-1"');
    expect(ui.focusRecord(suspiciousId)).toBe(true);
    expect(body.querySelectorAll).toHaveBeenLastCalledWith('[data-record-id]');
    expect(stamp.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(stamp.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
    expect(ui.focusSpot('current')).toBe(true);
    expect(spot.focus).toHaveBeenCalled();
    expect(ui.focusRecord('deleted')).toBe(false);
    expect(fallback.focus).toHaveBeenCalled();
  });
});


describe('이웃 김포 독도 읽기 연결', () => {
  const first = 'buoy-keunpulan';
  const second = 'soijak-lookout';
  const spots = [{ id: first, name: '큰풀안 앞 관측 부표' }, { id: second, name: '소이작도 풀등전망대' }];

  async function setup() {
    const journal = new Journal(new MemoryStore(), new StampBook(), () => {});
    await journal.init();
    const body = { innerHTML: '', addEventListener: vi.fn(), closest: () => null };
    const ui = new JournalUi(journal, () => spots, body as unknown as HTMLElement, () => {});
    const add = (vp: string, slot: 'low' | 'high') => journal.addPhoto({
      vp, slot, blob: new Blob(['x']), clock: '12:00', level: slot === 'low' ? 0 : 1, t: slot === 'low' ? 1 : 2,
    });
    const render = () => {
      ui.render();
      return Array.from(body.innerHTML.matchAll(/data-neighbor-spot="([^"]+)"/g), (m) => m[1]);
    };
    return { journal, body, ui, add, render };
  }

  it('짝 없음, 한 장, 서로 다른 지점 사진은 연결을 만들지 않는다', async () => {
    const { add, render } = await setup();
    expect(render()).toEqual([]);
    await add(first, 'low');
    expect(render()).toEqual([]);
    await add(second, 'high');
    expect(render()).toEqual([]);
  });

  it('같은 지점의 썰물·밀물이 있어야 하나씩 연결하고 다른 지점은 제외한다', async () => {
    const { add, render, body } = await setup();
    await add(first, 'low');
    await add(first, 'high');
    expect(render()).toEqual([first]);
    await add(second, 'low');
    await add(second, 'high');
    await add('another-place', 'low');
    await add('another-place', 'high');
    expect(render()).toEqual([first, second]);
    expect(render()).toEqual([first, second]);
    expect(body.innerHTML.match(/id="quiz"/g)).toHaveLength(1);
    expect(body.innerHTML).toContain(JOURNAL_NEIGHBOR_T.open);
    expect(body.innerHTML).toContain(JOURNAL_NEIGHBOR_T.prompt);
  });

  it('짝의 지점, 슬롯과 사진 ID를 모두 확인한다', async () => {
    const { add, journal } = await setup();
    await add(first, 'low');
    await add(first, 'high');
    await add(second, 'high');
    const pair = journal.pair(first);
    expect(isNeighborPair(first, pair)).toBe(true);
    expect(isNeighborPair(second, pair)).toBe(false);
    expect(isNeighborPair(first, { low: pair.low, high: journal.pair(second).high })).toBe(false);
    expect(isNeighborPair(first, { low: pair.high, high: pair.low })).toBe(false);
    expect(isNeighborPair(first, { low: pair.low, high: pair.low })).toBe(false);
  });

  it('문안 보류나 기능 비활성화 상태에서는 기존 사진과 물음 카드만 제공한다', async () => {
    const { add, render, body } = await setup();
    await add(first, 'low');
    await add(first, 'high');
    const withheld = vi.spyOn(NeighborData, 'getNeighbor').mockReturnValue(undefined);
    try {
      expect(render()).toEqual([]);
      expect(body.innerHTML).toContain('id="quiz"');
      expect(body.innerHTML).toContain('data-record-id="p1"');
      expect(body.innerHTML).toContain('data-record-id="p2"');
    } finally {
      withheld.mockRestore();
    }
  });

  it('물음 답과 기록은 반복 렌더에서 바뀌지 않는다', async () => {
    const { add, render, journal, body, ui } = await setup();
    await add(first, 'low');
    await add(first, 'high');
    await journal.answerQuiz({ ok: true, pick: '대개 두 번' });
    const pair = { ...journal.pair(first) };
    const before = { count: journal.count(), unseen: journal.unseen, quiz: journal.quiz, stamps: journal.stamps.all() };
    render();
    render();
    expect(ui.backNeighbor()).toBe(false);
    ui.exitNeighbor();
    expect(journal.pair(first)).toEqual(pair);
    expect({ count: journal.count(), unseen: journal.unseen, quiz: journal.quiz, stamps: journal.stamps.all() }).toEqual(before);
    expect(body.innerHTML).toContain(JT.quizYes);
  });
});

describe('두 물때, 한 자리 통합 항해록', () => {
  it('활성 탭만 표시하고 요청한 짝 사진 아래에 물음 카드를 한 번만 표시한다', async () => {
    const journal=new Journal(new MemoryStore(),new StampBook(),()=>{});
    await journal.init();
    const body={innerHTML:'',addEventListener:vi.fn(),closest:()=>null};
    const ui=new JournalUi(journal,()=>[{id:'a',name:'A'},{id:'b',name:'B'}],body as unknown as HTMLElement,()=>{});
    const options={tabs:true,board:false,tides:false,noteText:()=>'',asks:true,book:true,peopleHtml:()=>'<h3>부탁</h3>',notebookHtml:()=>'<h3>바다 수첩</h3>'};
    ui.configureLoop(options);
    for(const vp of ['a','b']) for(const slot of ['low','high'] as const)
      await journal.addPhoto({vp,slot,blob:new Blob([vp]),clock:'12:00',level:slot==='low'?-3:2,t:1});
    ui.open({spotId:'a'});
    expect([...body.innerHTML.matchAll(/data-j-tab="([^"]+)"/g)].map(m=>m[1])).toEqual(['found','photos','people','notebook']);
    expect(body.innerHTML.match(/id="quiz"/g)).toHaveLength(1);
    expect(body.innerHTML.indexOf('id="quiz"')).toBeLessThan(body.innerHTML.indexOf('data-spot-id="b"'));
    ui.open({spotId:'b'});
    expect(body.innerHTML.indexOf('id="quiz"')).toBeGreaterThan(body.innerHTML.indexOf('data-spot-id="b"'));
    ui.configureLoop({...options,asks:false,book:false});
    ui.open();
    expect([...body.innerHTML.matchAll(/data-j-tab="([^"]+)"/g)].map(m=>m[1])).toEqual(['found','photos']);
  });
});


describe('항해 일기와 과거 쪽지 기록',()=>{
  it('실제로 저장된 엽서만 표시하고 사용자 글을 안전하게 보이며 새 일기가 먼저 열린다',async()=>{
    const store=new MemoryStore(),journal=new Journal(store,new StampBook(),()=>{});
    await journal.init();
    const body={innerHTML:'',addEventListener:vi.fn(),closest:()=>null};
    const ui=new JournalUi(journal,()=>[],body as unknown as HTMLElement,()=>{});
    await ui.configureLoop({tabs:true,board:false,tides:false,noteText:()=>''});
    const tabs=()=>[...body.innerHTML.matchAll(/data-j-tab="([^"]+)"/g)].map(m=>m[1]);
    ui.open();expect(tabs()).toEqual(['found','photos']);
    const draft={...blankDraft(),cover:'B' as const,caption:'<바다>\n여행'};
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!saveCard(m,draft,null,m.generation))return false;})).toBe(true);
    expect(journal.firstUnseenTab).toBe('diary');expect(journal.unseen).toBe(1);
    const card=journal.soijakMemory.cards[0];
    // Placement is not another diary entry and a no-op save does not produce one.
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!saveCard(m,draft,card,m.generation))return false;})).toBe(true);
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!placeCard(m,'rack',{cardId:card.id,face:'cover'}))return false;})).toBe(true);
    expect(journal.unseen).toBe(1);
    ui.open();expect(tabs()).toEqual(['diary','found','photos']);
    expect(body.innerHTML).toContain('data-j-tab="diary" aria-controls="j-panel-diary" aria-selected="true"');
    expect(body.innerHTML.match(/data-diary-face="[AB]"/g)).toEqual(['data-diary-face="B"','data-diary-face="A"']);
    expect(body.innerHTML).toContain('&lt;바다&gt;\n여행');
    expect(body.innerHTML).not.toContain('<바다>');
    expect(journal.unseen).toBe(0);
    ui.open();expect(body.innerHTML).toContain('data-j-tab="found" aria-controls="j-panel-found" aria-selected="true"');
    const loaded=new Journal(store,new StampBook(),()=>{});await loaded.init();
    expect(loaded.soijakMemory.cards).toEqual([card]);
    expect(loaded.firstUnseenTab).toBe('found');
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!deleteCard(m,card.id))return false;})).toBe(true);
    ui.render();expect(tabs()).toEqual(['found','photos']);
    expect(await journal.clearAll()).toBe(true);expect(journal.firstUnseenTab).toBe('found');
  });
  it('새 일기·도장·사진·수첩 우선순위와 읽기 전 엽서 삭제를 처리한다',async()=>{
    const journal=new Journal(new MemoryStore(),new StampBook(),()=>{});await journal.init();
    journal.noteNotebookEvidence();expect(journal.firstUnseenTab).toBe('notebook');
    await journal.addPhoto({slot:'free',vp:'',blob:new Blob(['x']),clock:'12:00',level:0,t:1});
    expect(journal.firstUnseenTab).toBe('photos');
    journal.stamps.add({id:'stamp',title:'바다',clock:'12:00',level:0});
    expect(journal.firstUnseenTab).toBe('found');
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!saveCard(m,blankDraft(),null,m.generation))return false;})).toBe(true);
    expect(journal.firstUnseenTab).toBe('diary');expect(journal.unseen).toBe(4);
    const card=journal.soijakMemory.cards[0];
    expect(await journal.updateSoijak(journal.soijakMemory,m=>{if(!deleteCard(m,card.id))return false;})).toBe(true);
    expect(journal.firstUnseenTab).toBe('found');expect(journal.unseen).toBe(3);
    journal.markSeen();expect(journal.unseen).toBe(0);
  });
  it('과거 전망대 방문에는 부표를 안내하는 새 문장이 아닌 당시 문장을 사용한다',async()=>{
    const journal=new Journal(new MemoryStore(),new StampBook(),()=>{});await journal.init();
    const body={innerHTML:'',addEventListener:vi.fn(),closest:()=>null};
    const ui=new JournalUi(journal,()=>[],body as unknown as HTMLElement,()=>{});
    await ui.configureLoop({tabs:true,board:true,tides:true,noteText:(id,route)=>noteText(id,route??'buoy')});
    await journal.updateVillage({type:'readNote',id:1,target:'soijak-lookout'});
    await journal.updateVillage({type:'visitHint',id:'soijak-lookout',stamp:{title:'쪽지 따라 전망대',clock:'12:00',level:1}});
    ui.render();expect(body.innerHTML).toContain('data-visited-hint="soijak-lookout"');
    const old=noteText(1,'lookout').match(/^[^.!?。！？]+[.!?。！？]/u)?.[0]??noteText(1,'lookout');
    const active=noteText(1,'buoy').match(/^[^.!?。！？]+[.!?。！？]/u)?.[0]??noteText(1,'buoy');
    expect(body.innerHTML).toContain(esc(old));expect(body.innerHTML).not.toContain(esc(active));
  });
});
