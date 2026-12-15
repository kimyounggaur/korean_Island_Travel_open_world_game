import { describe, expect, it } from 'vitest';
import { Toaster } from './toast';

function fakeEl() {
  const cls = new Set<string>();
  return {
    textContent: '',
    classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) },
    has: (c: string) => cls.has(c),
  };
}

describe('알림', () => {
  it('보여 주고 정해진 시간이 지나면 사라진다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('안녕', 2);
    expect(el.textContent).toBe('안녕');
    expect(el.has('on')).toBe(true);
    t.tick(1);
    expect(el.has('on')).toBe(true);
    t.tick(1.1);
    expect(el.has('on')).toBe(false);
  });

  it('새 알림이 오면 시간을 다시 센다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('하나', 2);
    t.tick(1.5);
    t.show('둘', 2);
    t.tick(1.5);
    expect(el.has('on')).toBe(true);
    expect(el.textContent).toBe('둘');
  });

  it('바쁘지 않을 때만 보여 주는 알림은 다른 알림을 밀어내지 않는다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    expect(t.busy).toBe(false);
    expect(t.showIfIdle('첫째', 2)).toBe(true);
    expect(t.busy).toBe(true);
    expect(t.showIfIdle('둘째', 2)).toBe(false);
    expect(el.textContent).toBe('첫째');
    t.tick(2.1);
    expect(t.busy).toBe(false);
    expect(t.showIfIdle('셋째', 2)).toBe(true);
    expect(el.textContent).toBe('셋째');
  });

  it('바로 거두면 사라지고 비어 있게 된다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('잠깐', 5);
    t.clear();
    expect(t.busy).toBe(false);
    expect(el.has('on')).toBe(false);
    expect(t.showIfIdle('다음', 2)).toBe(true);
  });
});
