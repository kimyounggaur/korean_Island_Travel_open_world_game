import { describe, expect, it } from 'vitest';
import { SeamarkGuess } from './seamark-guess';

const sample = { x: 0, z: 0, voyageId: 2, regionId: 'ijak', clock: '17:20' };

describe('내 자리 짚어 보기', () => {
  it('기록이 없는 동안은 짚기를 시작해도 표본을 숨기고 첫 직접 확인으로 복구한다', () => {
    const game = new SeamarkGuess();
    game.begin(sample);
    expect(game.overlay.confirmed).toBeNull();
    expect(game.choose({ x: 72, z: 20 }, sample)).toBe(true);
    expect(game.overlay.confirmed).toBeNull();
    game.cancel();
    expect(game.overlay.confirmed).toBeNull();
    expect(game.reveal(sample)).toBe(true);
    expect(game.overlay.confirmed).toEqual(sample);
  });

  it.each([[60, 'near'], [60.1, 'middle'], [200, 'middle'], [200.1, 'far']] as const)(
    '배가 움직인 뒤에도 시작 위치로 %d m를 판정한다', (distance, result) => {
      const game = new SeamarkGuess();
      game.reset({ ...sample, x: 150 });
      const boat = { ...sample };
      game.begin(boat);
      boat.x += 900;
      boat.clock = '17:59';
      expect(game.overlay.confirmed?.x).toBe(150);
      expect(game.compare(boat)).toBeNull();
      expect(game.choose({ x: distance, z: 0 }, boat)).toBe(true);
      expect(game.compare(boat)).toBe(result);
      expect(game.overlay.confirmed).toEqual(sample);
      expect(game.overlay.result).toBe(result);
      expect(game.compare(boat)).toBeNull();
      game.cancel();
      expect(game.overlay).toEqual({ confirmed: sample, candidate: null, picking: false, result: null });
    },
  );

  it('후보를 바꾸거나 자료 밖을 짚어도 비공개 표본은 새지 않는다', () => {
    const game = new SeamarkGuess();
    game.reset(sample);
    const hidden = { ...sample, x: 871, clock: '18:36' };
    game.begin(hidden);
    expect(game.choose(null, hidden)).toBe(false);
    expect(game.choose({ x: NaN, z: 1 }, hidden)).toBe(false);
    expect(game.overlay.candidate).toBeNull();
    game.choose({ x: 60, z: 60 }, hidden);
    game.choose({ x: -1, z: -2 }, hidden);
    expect(game.overlay).toEqual({ confirmed: sample, candidate: { x: -1, z: -2 }, picking: true, result: null });
    game.cancel();
    expect(game.compare(hidden)).toBeNull();
    expect(game.overlay.confirmed).toEqual(sample);
  });

  it('직접 공개할 때마다 새 표본만 남기고 이전 대조를 지운다', () => {
    const game = new SeamarkGuess();
    game.begin(sample);
    game.choose({ x: 1, z: 0 }, sample);
    const later = { ...sample, clock: '17:40' };
    expect(game.reveal(later)).toBe(true);
    later.x = 300;
    expect(game.overlay.confirmed?.x).toBe(0);
    expect(game.reveal(later)).toBe(true);
    expect(game.overlay).toEqual({ confirmed: later, candidate: null, picking: false, result: 'direct' });
    expect(game.compare(later)).toBeNull();
  });

  it.each([{ ...sample, voyageId: 3 }, { ...sample, regionId: 'other' }, null])(
    '항해·권역이 바뀌거나 표본을 잃으면 남아 있던 요청을 무시한다', next => {
      const game = new SeamarkGuess();
      game.begin(sample);
      game.choose({ x: 1, z: -2 }, sample);
      expect(game.compare(next)).toBeNull();
      expect(game.overlay).toEqual({ confirmed: next, candidate: null, picking: false, result: null });
      expect(game.choose({ x: 2, z: 2 }, next)).toBe(false);
    },
  );

  it('직접 공개는 항해·권역이 바뀐 뒤에도 새 표본을 확정한다', () => {
    const game = new SeamarkGuess();
    game.begin(sample);
    const next = { ...sample, voyageId: 3, x: 42, clock: '18:05' };
    expect(game.reveal(next)).toBe(true);
    expect(game.overlay).toEqual({ confirmed: next, candidate: null, picking: false, result: 'direct' });
  });
});
