import { describe, expect, it } from 'vitest';
import {
  GreetingRecorder, greetingEvents, greetingDuration, greetingActiveIndex,
  greetingCaption, validateDraft, validateGreeting, NOTE_FREQS, type GreetingDraft,
} from './greeting';

const example: GreetingDraft = { keys: [1, 3, 4, 5, 4], gapsMs: [0, 425, 425, 1070, 440] };

describe('대이작도 다섯 음의 입력과 재생', () => {
  it('첫 음은 0ms, 한 음 및 같은 음 다섯 번도 유효하다', () => {
    const r = new GreetingRecorder();
    expect(validateDraft(r.draft)).toBeNull();
    expect(r.hit(4, 1000)).toBe(true);
    expect(validateDraft(r.draft)).toEqual({ keys: [4], gapsMs: [0] });
    for (let i = 1; i < 5; i++) expect(r.hit(4, 1000 + i * 300)).toBe(true);
    expect(r.hit(3, 3000)).toBe(false);
    expect(r.draft.keys).toEqual([4, 4, 4, 4, 4]);
    expect(r.draft.gapsMs).toEqual([0, 300, 300, 300, 300]);
  });

  it.each([[89, false, undefined, false], [90, true, 90, false], [1500, true, 1500, false], [1501, true, 1500, true]] as const)(
    '%ims gap boundary', (gap, accepted, kept, clipped) => {
      const r = new GreetingRecorder();
      r.hit(1, 0);
      expect(r.hit(2, gap)).toBe(accepted);
      expect(r.draft.gapsMs[1]).toBe(kept);
      expect(r.longGap).toBe(clipped);
    },
  );

  it('무효 입력·시간 역행은 기록하지 않고 무시한 타격이 쉼을 바꾸지 않는다', () => {
    const r = new GreetingRecorder();
    expect(r.hit(NaN, 0)).toBe(false);
    expect(r.hit(1, NaN)).toBe(false);
    r.hit(1, 100);
    expect(r.hit(2, 189.9)).toBe(false);
    expect(r.hit(2, 90)).toBe(false);
    expect(r.hit(2, 190.4)).toBe(true);
    expect(r.draft.gapsMs).toEqual([0, 90]);
    expect(r.hit(7, 400)).toBe(false);
    expect(r.hit(5, 300)).toBe(true);
    expect(r.draft.gapsMs).toEqual([0, 90, 110]);
  });

  it('다시 치기는 이전에 확정할 수 있었던 스냅샷을 바꾸지 않는다', () => {
    const r = new GreetingRecorder();
    r.hit(1, 0);
    r.hit(4, 1700);
    const former = r.draft;
    r.clear();
    expect(r.draft).toEqual({ keys: [], gapsMs: [] });
    expect(r.longGap).toBe(false);
    expect(former).toEqual({ keys: [1, 4], gapsMs: [0, 1500] });
  });

  it('시연 순서의 1.07초 쉼과 옥타브, 시각적 무음 표시를 보존한다', () => {
    const wood = greetingEvents(example, 'wood');
    const accordion = greetingEvents(example, 'accordion');
    expect(wood.map(n => n.startMs)).toEqual([0, 425, 850, 1920, 2360]);
    expect(accordion.map(n => n.startMs)).toEqual([0, 425, 850, 1920, 2360]);
    expect(wood.map(n => n.freq)).toEqual(example.keys.map(k => NOTE_FREQS[k]));
    expect(accordion.map(n => n.freq)).toEqual(wood.map(n => n.freq / 2));
    expect(greetingDuration(accordion)).toBe(2660);
    expect(greetingActiveIndex(accordion, -1)).toBeNull();
    expect(greetingActiveIndex(accordion, 425)).toBe(1);
    expect(greetingActiveIndex(accordion, 1700)).toBeNull();
    expect(greetingActiveIndex(accordion, 1920)).toBe(3);
    expect(greetingActiveIndex(accordion, 2660)).toBeNull();
    expect(greetingCaption(example)).toBe('도, 미, 솔, 길게 쉬고, 라, 솔');
  });

  it('최대 6.3초 이내이고 다음 음 전 잦아든다', () => {
    const long = greetingEvents({ keys: [1, 2, 3, 4, 5], gapsMs: [0, 1500, 1500, 1500, 1500] }, 'accordion');
    expect(greetingDuration(long)).toBe(6300);
    const close = greetingEvents({ keys: [2, 2, 2, 2, 2], gapsMs: [0, 90, 90, 90, 90] }, 'wood');
    expect(close.every((n, i) => i === 4 || n.startMs + n.durationMs < close[i + 1].startMs)).toBe(true);
  });

  it.each([
    { keys: [], gapsMs: [] },
    { keys: [6], gapsMs: [0] },
    { keys: [1.5], gapsMs: [0] },
    { keys: [1, 2], gapsMs: [0] },
    { keys: [1, 2], gapsMs: [0, 0] },
    { keys: [1, 2], gapsMs: [0, 1501] },
    { keys: [1], gapsMs: [NaN] },
    { keys: [1], gapsMs: [10] },
    { keys: [1, 2], gapsMs: [0, 99.5] },
    { keys: new Array(1), gapsMs: [0] },
  ])('깨진 자료는 재생하지 않는다: %j', (raw) => {
    expect(validateDraft(raw)).toBeNull();
    expect(validateGreeting({ ...raw, revision: 1, phase: 'waiting' })).toBeNull();
  });

  it('저장 스냅샷에서 자동 답례 상태는 세 상태만 허용한다', () => {
    const raw = { ...example, revision: 3, phase: 'away' };
    const g = validateGreeting(raw);
    expect(g).toEqual(raw);
    expect(g?.keys).not.toBe(raw.keys);
    expect(validateGreeting({ ...raw, revision: 0 })).toBeNull();
    expect(validateGreeting({ ...raw, revision: 1.5 })).toBeNull();
    expect(validateGreeting({ ...raw, phase: 'landing' })).toBeNull();
  });
});
