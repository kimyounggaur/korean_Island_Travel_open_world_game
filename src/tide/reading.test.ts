import { describe, expect, it } from 'vitest';
import { photoKind, thresholds } from '../photo/kind';
import { GameClock } from '../play/clock';
import { PROTOTYPE_MODEL as model } from './model';
import { TideReader, extremeAfter, forecastAt, gameDay, phaseAt } from './reading';

describe('shared tide readings', () => {
  it('T01 enters on the threshold and leaves only at a full 10 cm, in both directions', () => {
    expect(phaseAt(-2.41, -1)).toBe('low');
    expect(phaseAt(-2.40, -1)).toBe('low');
    expect(phaseAt(-2.31, 1, -2, 'low')).toBe('low');
    expect(phaseAt(-2.30, 1, -2, 'low')).toBe('flood');
    expect(phaseAt(1.50, 1)).toBe('high');
    expect(phaseAt(1.41, -1, -2, 'high')).toBe('high');
    expect(phaseAt(1.40, -1, -2, 'high')).toBe('ebb');
    expect(phaseAt(0, 1e-12, -2, 'ebb')).toBe('ebb');
  });

  it('T02 separates crest exposure, direction and photo criteria', () => {
    const fixed = {z0:0, terms:[{name:'M2',amp:2.2,phase:0,speed:30}]};
    expect(forecastAt(fixed, 1)).toMatchObject({exposed:true, reachesLow:false, neapHint:true});
    expect(phaseAt(-2.2, -1)).toBe('ebb');
    expect(phaseAt(-2.2, 1)).toBe('flood');
    expect(photoKind(-2.2, thresholds({}, -2))).toBe('mid');
    expect(photoKind(-2.2, thresholds({lowLevel:-.9}, -2))).toBe('low');
  });

  it('T03 requires two distinct lows above the photo threshold and handles missing extremes', () => {
    expect(forecastAt(model, 152).neapHint).toBe(true);
    const firstOnly = forecastAt(model, 209);
    expect(firstOnly.low!.water).toBeGreaterThan(-2.4);
    expect(firstOnly.secondLow!.water).toBeLessThan(-2.4);
    expect(firstOnly.neapHint).toBe(false);
    expect(forecastAt({z0:1,terms:[]}, 50)).toMatchObject({low:null, secondLow:null, high:null, neapHint:false});
    expect(extremeAfter(model, NaN, 'low')).toBeNull();
  });

  it('T04 captures the previous forecast once, clears it after time jumps and measures game days', () => {
    const reader = new TideReader(model);
    const arrival = forecastAt(model, 194).low!.t;
    reader.update(arrival - .1, false);
    expect(reader.update(arrival, false).neapCrossed).toBe(true);
    expect(reader.update(arrival + .01, false).neapCrossed).toBe(false);
    const before = reader.update(1.13, false);
    expect(before.phase).toBe('high');
    expect(reader.update(arrival, true)).toMatchObject({phase:'high', neapCrossed:false});
    expect(reader.update(arrival + .01, false)).toMatchObject({phase:'flood', neapCrossed:false});
    expect(gameDay(1.13, 5.87)).toBe(0);
    expect(gameDay(18.13, 5.87)).toBe(1);
    expect(gameDay(-6, 5.87)).toBe(-1);
  });

  it('preserves the 07:00 model and keeps both lows in chronological order past midnight', () => {
    const clock = new GameClock(1.13, 60, 7 - 1.13);
    const {low, high, secondLow} = forecastAt(model, clock.t);
    const nextHigh = extremeAfter(model, high!.t, 'high');
    expect([low, high, secondLow, nextHigh].map(e => clock.clockText(e!.t)))
      .toEqual(['12:01', '18:10', '00:19', '06:28']);
    expect(low!.water).toBeCloseTo(-4.025, 3);
    expect(high!.water).toBeCloseTo(4.011, 3);
  });
});
