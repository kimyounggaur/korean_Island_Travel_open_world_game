import { afterEach, describe, expect, it, vi } from 'vitest';
import { Journal } from '../journal/journal';
import { BASE_SEAMANSHIP } from '../journal/seamanship';
import { StampBook } from '../journal/stamps';
import { MemoryStore } from '../journal/store';
import { JournalUi } from './journal-ui';
import { JOURNAL_BOAT_T as B, JOURNAL_T, SEAMANSHIP_TEXT as T } from './texts';

const all = { seamarkAvailable: true, craftAvailable: true, mooringAvailable: true };
const loop = { tabs: true, board: false, tides: false, noteText: () => '', sailing: all };
const opts = { rest: true, nav: true, rope: true, lesson: true };

async function setup(tabs = true) {
  const journal = new Journal(new MemoryStore(), new StampBook(), () => {});
  await journal.init();
  await journal.reconcileSeamanship(opts);
  const events = new Map<string, (event: unknown) => void>();
  const heading = { focus: vi.fn(), scrollIntoView: vi.fn() };
  const summary = { focus: vi.fn(), scrollIntoView: vi.fn() };
  const detail = { dataset: { jSkill: 'dock' }, open: false, querySelector: () => summary };
  const tabButtons = ['found', 'photos', 'boat'].map(jTab => ({
    dataset: { jTab }, focus: vi.fn(), setAttribute: vi.fn(), tabIndex: -1,
  }));
  let details: (typeof detail)[] = [];
  const body = {
    innerHTML: '',
    addEventListener: (name: string, handler: (event: unknown) => void) => events.set(name, handler),
    querySelectorAll: (selector: string) => selector === '[data-j-skill]' ? details :
      selector === '[data-j-tab]' ? tabButtons : [],
    querySelector: (selector: string) => selector === '#jBoat' ? heading : null,
    closest: () => null,
  };
  const ui = new JournalUi(journal, () => [], body as unknown as HTMLElement, () => {});
  await ui.configureLoop({ ...loop, tabs });
  const press = (index: number, key: string) => {
    events.get('keydown')!({ key, target: { closest: () => tabButtons[index] },
      preventDefault: vi.fn(), stopPropagation: vi.fn() });
    return tabButtons.find(b => b.tabIndex === 0)?.dataset.jTab;
  };
  return { journal, ui, body, press, heading, detail, summary, events, mount: () => { details = [detail]; } };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('뱃사람 수첩의 두 보기', () => {
  it.each([true, false])('빈 갈래를 숨기고 내 배를 한 번만 그린다 (책갈피 %s)', async tabs => {
    const { journal, ui, body } = await setup(tabs);
    ui.open();
    expect(body.innerHTML).toContain(B.empty);
    expect(body.innerHTML).toContain(B.temporary);
    expect(body.innerHTML).not.toContain('data-j-skill');
    expect(body.innerHTML.includes('id="jBoatJump"')).toBe(!tabs);
    expect(body.innerHTML.includes('data-j-tab="boat"')).toBe(tabs);
    expect(body.innerHTML.match(/id="jBoat"/g)).toHaveLength(1);
    await journal.updateSeamanship({ generation: 0, deeds: ['dock.first', 'tide.pair'] });
    await journal.updateSeamanship({ generation: 0, deeds: ['dock.first'] });
    ui.open({ spotId: 'buoy-keunpulan' });
    expect(body.innerHTML.split(T.deeds['dock.first'])).toHaveLength(2);
    expect(body.innerHTML).toContain(T.deeds['tide.pair']);
    expect(body.innerHTML).toContain(B.fresh);
    expect(journal.unseen).toBe(0);
    expect(body.innerHTML).not.toMatch(/길 찾기|줄 다루기|목표|점수|달성률|등수|progress|미완료/);
    if (tabs) {
      expect([...body.innerHTML.matchAll(/data-j-tab="(.*?)"/g)].map(m => m[1])).toEqual(['found','photos','boat']);
      expect(body.innerHTML).toMatch(/id="j-tab-photos"[^>]+aria-selected="true"/);
    } else {
      expect(body.innerHTML.indexOf(JOURNAL_T.albumH)).toBeLessThan(body.innerHTML.indexOf('id="jBoat"'));
    }
  });

  it('활성 책갈피만 순환하고, 비활성화하면 두 책갈피로 돌아간다', async () => {
    const { ui, body, press } = await setup();
    ui.open();
    expect(press(0, 'ArrowLeft')).toBe('boat');
    expect(press(2, 'ArrowRight')).toBe('found');
    expect(press(0, 'End')).toBe('boat');
    expect(press(2, 'Home')).toBe('found');
    await ui.configureLoop({ ...loop, sailing: { ...all, craftAvailable: false } });
    ui.open();
    expect(press(0, 'ArrowLeft')).toBe('photos');
    expect(press(1, 'ArrowRight')).toBe('found');
    expect(ui.focusBoat()).toBe(false);
    expect(body.innerHTML).not.toContain(B.title);
  });

  it('최근 갈래로 초점을 옮기고 사라진 경우 수첩 제목으로 돌아간다', async () => {
    const { ui, body, journal, summary, heading, mount, detail } = await setup(false);
    await journal.updateSeamanship({ generation: 0, deeds: ['dock.first'] });
    ui.open();
    mount();
    expect(ui.focusBoat()).toBe(true);
    expect(detail.open).toBe(true);
    expect(summary.focus).toHaveBeenCalledWith({ preventScroll: true });
    ui.render();
    expect(body.innerHTML).toContain('data-j-skill="dock" open');
    expect(body.innerHTML).not.toContain(B.fresh);
    ui.focusBoat('rope');
    expect(heading.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('열린 중 기록을 갱신하고 비운 뒤 새 글과 단계가 남지 않는다', async () => {
    const { ui, body, journal } = await setup();
    ui.open();
    const sheet = { scrollTop: 35, classList: { contains: () => true } };
    vi.stubGlobal('document', { activeElement: null });
    vi.stubGlobal('HTMLElement', class {});
    Object.assign(body, { closest: () => sheet });
    await journal.updateSeamanship({ generation: 0, deeds: ['dock.first'] });
    expect(body.innerHTML).toContain(T.levels.learning);
    expect(body.innerHTML).toContain(B.fresh);
    expect(sheet.scrollTop).toBe(35);
    await journal.clearAll();
    expect(body.innerHTML).toContain(B.empty);
    expect(body.innerHTML).not.toContain(T.levels.learning);
    expect(body.innerHTML).not.toContain(B.fresh);
  });

  it('몸에 익은 갈래에는 그림과 인사를, 익히는 동안에는 가능한 귀띔 하나만 보인다', async () => {
    const { ui, body, journal } = await setup();
    await journal.updateSeamanship({ generation: 0, deeds: ['rope.first', 'rope.night'] });
    ui.open();
    expect(body.innerHTML).toContain(T.levels.learning);
    expect(body.innerHTML.match(/class="boat-tip"/g)).toHaveLength(1);
    expect(body.innerHTML).not.toContain('도윤');
    await journal.updateSeamanship({ generation: 0, deeds: ['rope.ebb'] });
    ui.open();
    expect(body.innerHTML).toContain(T.levels.familiar);
    await journal.updateSeamanship({ generation: 0, facts: { tied: ['ijak-pier', 'soijak-pier', 'seungbong-pier'] } });
    ui.open();
    expect(body.innerHTML).toContain(T.levels.fluent);
    expect(body.innerHTML).toContain(B.greetings.rope);
    expect(body.innerHTML).toContain('class="boat-sketch"><svg');
    expect(body.innerHTML).not.toContain('class="boat-tip"');
  });

  it('도움이 다른 건너가기 문장을 함께 읽되 제공하지 않는 갈래와 귀띔을 숨긴다', async () => {
    const { ui, body, journal } = await setup();
    await journal.updateSeamanship({ generation: 0, deeds: ['nav.cross', 'rope.first', 'tide.bar', 'tide.pair', 'tide.road'],
      notes: { solo: { target: 'soijak-pier' }, position: { target: 'soijak-pier' } } });
    ui.open();
    expect(body.innerHTML).toContain('물표만 보고 소이작');
    expect(body.innerHTML).toContain('내 자리를 확인하며 소이작');
    expect(body.innerHTML).toContain(B.tips['tide.rest']);
    await journal.reconcileSeamanship(BASE_SEAMANSHIP);
    await ui.configureLoop({ ...loop, sailing: { craftAvailable: true, mooringAvailable: false, seamarkAvailable: false } });
    ui.open();
    expect(body.innerHTML).not.toMatch(/길 찾기|줄 다루기|쉬어 가며/);
    expect(body.innerHTML).toContain(B.branch.tide);
    expect(journal.seamanship.deeds).toContain('nav.cross');
  });

  it('기능을 껐어도 지우기 전에 기록 범위와 남는 핀을 알려 준다', async () => {
    const { ui, journal, events } = await setup();
    await journal.updateSeamanship({ generation: 0, deeds: ['dock.first'] });
    await ui.configureLoop({ ...loop, sailing: undefined });
    ui.open();
    const button = { id: 'jClear', textContent: '', dataset: {}, classList: { add: vi.fn() } };
    events.get('click')!({ target: { closest: () => button } });
    expect(button.textContent).toContain('뱃사람 수첩에 적은 일과 익힌 솜씨');
    expect(button.textContent).toContain('개인 해도 핀은 남아요');
    expect(button.textContent).toContain('전시와 남긴 인사');
    ui.render();
    expect(journal.seamanship.deeds).toContain('dock.first');
  });

  it('저장 실패 상태에도 사진·도장을 함께 읽을 수 있다', async () => {
    const { journal, ui, body } = await setup();
    vi.spyOn(journal, 'seamanshipWritable', 'get').mockReturnValue(false);
    ui.open();
    expect(body.innerHTML).toContain(B.unavailable);
    vi.spyOn(journal, 'seamanshipTemporary', 'get').mockReturnValue(false);
    ui.render();
    expect(body.innerHTML).toContain(B.readOnly);
    expect(body.innerHTML).toContain(JOURNAL_T.albumH);
    expect(body.innerHTML).toContain(JOURNAL_T.stampsH);
  });
});
