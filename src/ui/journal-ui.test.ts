import { describe, expect, it, vi } from 'vitest';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { MemoryStore } from '../journal/store';
import { esc, hoursText, JournalUi, JT } from './journal-ui';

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
