import { describe, expect, it } from 'vitest';
import { StampBook } from './stamps';

const s = (id: string) => ({ id, title: `도장 ${id}`, clock: '07:00', level: -2.1 });

describe('도장 책', () => {
  it('같은 id는 한 번만 찍힌다', () => {
    const b = new StampBook();
    expect(b.add(s('a'))).toBe(true);
    expect(b.add(s('a'))).toBe(false);
    expect(b.all()).toHaveLength(1);
    expect(b.has('a')).toBe(true);
    expect(b.has('b')).toBe(false);
  });

  it('새로 찍힐 때만 알린다', () => {
    const b = new StampBook();
    const seen: string[] = [];
    b.onAdd((x) => seen.push(x.id));
    b.add(s('a'));
    b.add(s('a'));
    b.add(s('b'));
    expect(seen).toEqual(['a', 'b']);
  });

  it('불러오기는 알림 없이 목록을 바꾸고, 지우기는 비운다', () => {
    const b = new StampBook();
    const seen: string[] = [];
    b.onAdd((x) => seen.push(x.id));
    b.load([s('x'), s('y')]);
    expect(seen).toEqual([]);
    expect(b.all().map((x) => x.id)).toEqual(['x', 'y']);
    b.clear();
    expect(b.all()).toHaveLength(0);
  });
});
