import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACK, Track, trackSignature } from './track';

/** 같은 줄 위를 dx(m)씩 가며 n번 알린다 */
function walkLine(t: Track, from: number, n: number, dx: number, z = 0): void {
  for (let i = 0; i <= n; i++) t.record(from + i * dx, z);
}

describe('지나온 길: 점 찍는 간격', () => {
  it('처음 알린 자리는 곧바로 첫 점이 된다', () => {
    const t = new Track();
    expect(t.record(10, 20)).toBe(true);
    expect(t.size).toBe(1);
    expect(t.segments).toEqual([[{ x: 10, z: 20 }]]);
  });

  it('15 m보다 가깝게 움직인 동안에는 점을 더 찍지 않고, 15 m가 되면 하나 찍는다', () => {
    const t = new Track();
    t.record(0, 0);
    // 한 걸음 0.5 m씩 가는 배: 14.5 m까지는 점이 늘지 않는다
    for (let x = 0.5; x < TRACK.step; x += 0.5) expect(t.record(x, 0)).toBe(false);
    expect(t.size).toBe(1);
    expect(t.record(TRACK.step, 0)).toBe(true);
    expect(t.size).toBe(2);
    expect(t.segments[0][1]).toEqual({ x: TRACK.step, z: 0 });
  });

  it('간격은 마지막으로 찍은 점에서 잰다(대각선도 거리로 잰다)', () => {
    const t = new Track();
    t.record(0, 0);
    expect(t.record(10, 10)).toBe(false); // 14.14 m
    expect(t.record(11, 11)).toBe(true); // 15.56 m
    expect(t.size).toBe(2);
  });

  it('제자리에 서 있으면(같은 자리를 계속 알려도) 점은 하나뿐이다', () => {
    const t = new Track();
    for (let i = 0; i < 1000; i++) t.record(5, 5);
    expect(t.size).toBe(1);
  });

  it('숫자가 아닌 자리는 받지 않는다', () => {
    const t = new Track();
    expect(t.record(Number.NaN, 0)).toBe(false);
    expect(t.record(0, Number.POSITIVE_INFINITY)).toBe(false);
    expect(t.size).toBe(0);
    expect(t.segments).toEqual([]);
  });
});

describe('지나온 길: 점의 개수 한도', () => {
  it('400개까지는 모두 남고, 넘으면 가장 오래된 것부터 버린다', () => {
    const t = new Track();
    walkLine(t, 0, TRACK.max - 1, TRACK.step); // 400개
    expect(t.size).toBe(TRACK.max);
    expect(t.segments[0][0]).toEqual({ x: 0, z: 0 });
    t.record(TRACK.max * TRACK.step, 0); // 401번째
    expect(t.size).toBe(TRACK.max);
    expect(t.segments[0][0]).toEqual({ x: TRACK.step, z: 0 });
    expect(t.segments[0][TRACK.max - 1]).toEqual({ x: TRACK.max * TRACK.step, z: 0 });
  });

  it('한도를 한참 넘겨도 400개를 넘지 않는다', () => {
    const t = new Track();
    walkLine(t, 0, 3000, TRACK.step);
    expect(t.size).toBe(TRACK.max);
    const total = t.segments.reduce((n, s) => n + s.length, 0);
    expect(total).toBe(TRACK.max);
  });

  it('선이 여러 개일 때는 가장 오래된 선부터 줄어들고, 비어 버린 선은 없어진다', () => {
    const t = new Track();
    t.record(0, 0);
    t.record(15, 0);
    t.cut();
    t.record(1000, 0);
    expect(t.segments.map((s) => s.length)).toEqual([2, 1]);
    // 첫 선(2개)이 다 밀려나도록 이어서 찍는다: 새 선이 400개가 될 때까지
    walkLine(t, 1000 + TRACK.step, TRACK.max, TRACK.step);
    expect(t.size).toBe(TRACK.max);
    expect(t.segments.length).toBe(1);
    expect(t.segments.every((s) => s.length > 0)).toBe(true);
  });
});

describe('지나온 길: 선 끊기', () => {
  it('끊은 뒤의 첫 점은 거리와 상관없이 새 선의 시작이다(가까워도 찍는다)', () => {
    const t = new Track();
    t.record(0, 0);
    t.record(15, 0);
    t.cut();
    expect(t.tail).toBeNull();
    expect(t.record(16, 0)).toBe(true); // 마지막 점에서 1 m밖에 안 떨어져도 새 선이 열린다
    expect(t.segments.map((s) => s.length)).toEqual([2, 1]);
    expect(t.tail).toEqual({ x: 16, z: 0 });
  });

  it('끊은 뒤에 이어서 걸으면 새 선이 이어진다', () => {
    const t = new Track();
    t.record(0, 0);
    t.cut();
    t.record(100, 0);
    t.record(100 + TRACK.step, 0);
    expect(t.segments.map((s) => s.length)).toEqual([1, 2]);
  });

  it('두 번 연달아 끊어도 빈 선이 생기지 않는다', () => {
    const t = new Track();
    t.record(0, 0);
    t.cut();
    t.cut();
    t.record(500, 0);
    expect(t.segments.map((s) => s.length)).toEqual([1, 1]);
  });

  it('아무 점도 없을 때 끊어도 아무 일이 없다', () => {
    const t = new Track();
    t.cut();
    expect(t.segments).toEqual([]);
    expect(t.tail).toBeNull();
    t.record(3, 4);
    expect(t.segments.map((s) => s.length)).toEqual([1]);
  });

  it('게임 밖에서 단번에 멀리 옮겨 놓으면(60 m 초과) 저절로 새 선이 된다', () => {
    const t = new Track();
    t.record(0, 0);
    t.record(TRACK.step, 0);
    t.record(TRACK.step + TRACK.jump + 1, 0);
    expect(t.segments.map((s) => s.length)).toEqual([2, 1]);
  });

  it('60 m 안쪽으로 걸어간 것(예: 한 걸음에 40 m)은 이어 그린다', () => {
    const t = new Track();
    t.record(0, 0);
    t.record(TRACK.jump, 0);
    expect(t.segments.map((s) => s.length)).toEqual([2]);
  });

  it('끝점(tail)은 이어지는 선의 마지막 점이고, 비어 있으면 null이다', () => {
    const t = new Track();
    expect(t.tail).toBeNull();
    t.record(1, 2);
    expect(t.tail).toEqual({ x: 1, z: 2 });
    t.record(1 + TRACK.step, 2);
    expect(t.tail).toEqual({ x: 1 + TRACK.step, z: 2 });
    t.cut();
    expect(t.tail).toBeNull();
  });
});

describe('지나온 길: 지우기', () => {
  it('clear하면 점도 선도 끝점도 모두 사라지고, 새로 시작한다', () => {
    const t = new Track();
    walkLine(t, 0, 20, TRACK.step);
    t.cut();
    t.record(9999, 0);
    expect(t.size).toBeGreaterThan(0);
    t.clear();
    expect(t.size).toBe(0);
    expect(t.segments).toEqual([]);
    expect(t.tail).toBeNull();
    expect(t.record(7, 7)).toBe(true);
    expect(t.segments).toEqual([[{ x: 7, z: 7 }]]);
  });

  it('지운 뒤에는 끊긴 상태가 이어지지 않는다(처음 점은 곧바로 찍힌다)', () => {
    const t = new Track();
    t.record(0, 0);
    t.clear();
    expect(t.record(1, 0)).toBe(true);
    expect(t.size).toBe(1);
  });
});

describe('지나온 길: 저장하지 않는다', () => {
  it('기기에 저장하는 통로(localStorage 등)를 쓰지 않는다', () => {
    const src = readFileSync('src/play/track.ts', 'utf8');
    expect(src).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
  });
});

describe('길이 달라졌는지 알아보는 값(trackSignature): 해도 \'인천 전체\'가 다시 그릴지 정한다', () => {
  it('길이 없으면(없음·빈 길) 빈 글자다', () => {
    expect(trackSignature(null)).toBe('');
    expect(trackSignature(undefined)).toBe('');
    expect(trackSignature(new Track())).toBe('');
  });

  it('점이 하나 늘 때마다 값이 달라지고, 그대로면 같다', () => {
    const t = new Track();
    const seen = new Set<string>();
    t.record(0, 0);
    for (let i = 1; i <= 12; i++) {
      const before = trackSignature(t);
      expect(trackSignature(t), '같은 길을 두 번 읽으면 같다').toBe(before);
      expect(t.record(i * TRACK.step, 0)).toBe(true);
      const after = trackSignature(t);
      expect(after, `${i}번째 점`).not.toBe(before);
      expect(seen.has(after), `${i}번째 점의 값이 앞에 나온 값과 겹친다`).toBe(false);
      seen.add(after);
    }
  });

  it('점을 찍지 않은 짧은 움직임에는 값이 그대로다', () => {
    const t = new Track();
    t.record(0, 0);
    const v = trackSignature(t);
    expect(t.record(3, 0)).toBe(false);
    expect(trackSignature(t)).toBe(v);
  });

  it('선을 끊으면(내리기·오르기) 값이 달라진다: 끝점이 더는 이어지지 않기 때문', () => {
    const t = new Track();
    walkLine(t, 0, 3, TRACK.step);
    const joined = trackSignature(t);
    t.cut();
    expect(trackSignature(t)).not.toBe(joined);
    // 끊은 뒤 새 선이 시작되면 또 달라진다
    const cutSig = trackSignature(t);
    t.record(500, 500);
    expect(trackSignature(t)).not.toBe(cutSig);
  });

  it('한도(400점)를 넘어 오래된 점이 버려져도, 새 점이 찍히면 값이 달라진다(점 수는 같아도)', () => {
    const t = new Track();
    walkLine(t, 0, TRACK.max + 5, TRACK.step);
    expect(t.size).toBe(TRACK.max);
    const before = trackSignature(t);
    t.record((TRACK.max + 7) * TRACK.step, 0);
    expect(t.size).toBe(TRACK.max);
    expect(trackSignature(t)).not.toBe(before);
  });

  it('모두 지우면 빈 글자로 돌아간다', () => {
    const t = new Track();
    walkLine(t, 0, 5, TRACK.step);
    expect(trackSignature(t)).not.toBe('');
    t.clear();
    expect(trackSignature(t)).toBe('');
  });
});
