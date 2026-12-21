import { describe, expect, it, vi } from 'vitest';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { MemoryStore } from '../journal/store';
import { esc, hoursText, isNeighborPair, JournalUi, JT } from './journal-ui';
import * as NeighborData from '../data/neighbors';
import { JOURNAL_NEIGHBOR_T } from './texts';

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
    expect([...body.innerHTML.matchAll(/data-j-tab="([^"]+)"/g)].map(m=>m[1])).toEqual(['found','people','notebook','photos']);
    expect(body.innerHTML.match(/id="quiz"/g)).toHaveLength(1);
    expect(body.innerHTML.indexOf('id="quiz"')).toBeLessThan(body.innerHTML.indexOf('data-spot-id="b"'));
    ui.open({spotId:'b'});
    expect(body.innerHTML.indexOf('id="quiz"')).toBeGreaterThan(body.innerHTML.indexOf('data-spot-id="b"'));
    ui.configureLoop({...options,asks:false,book:false});
    ui.open();
    expect([...body.innerHTML.matchAll(/data-j-tab="([^"]+)"/g)].map(m=>m[1])).toEqual(['found','photos']);
  });
});
