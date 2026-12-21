import { describe, expect, it } from 'vitest';
import {
  CONCERT, CONCERT_MOTIFS, ConcertTimeline, STAMP_TIMES, SEASONS,
  SEASON_DETAILS, concertEvents, concertOffer, concertPermitted, isDeokjeokSeason,
  type ConcertContext,
} from './concert';

describe('D-10 / 두 장의 천', () => {
  it('Q55: five explicitly selected cosmetic themes; no date or weather lookup', () => {
    expect(SEASONS).toEqual(['base', 'spring', 'summer', 'autumn', 'winter']);
    expect(isDeokjeokSeason('spring')).toBe(true);
    expect(isDeokjeokSeason('2026-12-21')).toBe(false);
    expect(new Set(Object.values(SEASON_DETAILS).flatMap(info => [...info.keepsakes])).size).toBe(5);
  });

  it('Q56: starts from 19 inclusive until 21 exclusive, and daytime rehearsal', () => {
    expect(concertOffer(18 + 59 / 60)).toBe('rehearsal');
    expect(concertOffer(19)).toBe('evening');
    expect(concertOffer(20 + 59 / 60)).toBe('evening');
    expect(concertOffer(21)).toBeNull();
    expect(concertOffer(10)).toBe('rehearsal');
    expect(concertOffer(0)).toBeNull();
    expect(concertOffer(43)).toBe('evening'); // game clock can run for multiple days
    expect(concertOffer(NaN)).toBeNull();
  });

  it('Q57: quarter notes use 80 BPM/4/4; only measure 3 changes by motif', () => {
    const base = concertEvents('default').filter(e => e.kind === 'note');
    expect(CONCERT.durationMs).toBe(12000);
    expect(base.map(e => e.startMs)).toEqual([0, 750, 1500, 3000, 3750, 4500, 5250, 9000, 9750, 10500]);
    for (const motif of CONCERT_MOTIFS) {
      const events = concertEvents(motif);
      expect(events.filter(e => e.kind === 'note')).toEqual(base);
      expect(events.filter(e => e.kind === 'stamp').map(e => e.startMs)).toEqual(STAMP_TIMES[motif]);
      expect(events.every(e => e.startMs + e.durationMs <= CONCERT.durationMs)).toBe(true);
    }
  });

  it('Q58: independent real-time clock shows stamps even without audio', () => {
    const t = new ConcertTimeline();
    const now = 25000;
    expect(t.start(now, 'pebble')).toBe(true);
    expect(t.start(now + 1, 'reed')).toBe(false);
    const c = { distance: 4 };
    expect(t.update(now + 3000, c)).toMatchObject({ playing: true, measure: 2, beat: 1, motif: 'pebble' });
    expect(t.update(now + 6375, c)).toMatchObject({ measure: 3, beat: 1, hits: [0, 1] });
    expect(t.update(now + 7500, c)).toMatchObject({ measure: 3, beat: 3, hits: [0, 1, 2] });
    expect(t.update(now + 9000, c)).toMatchObject({ measure: 4, beat: 1, hits: [] });
    // Even if game time has passed 21:00, once started, song can finish.
    expect(t.update(now + 11999, c).playing).toBe(true);
    expect(t.update(now + 12000, c)).toMatchObject({ playing: false, elapsedMs: 12000 });
    expect(t.update(now + 20000, c).playing).toBe(false);
  });

  it('Q59: distance / competing scene owner / visibility / warning cancels immediately and never resumes', () => {
    const contexts: ConcertContext[] = [
      {distance: 12}, {distance: NaN}, {distance: -1},
      {distance: 2,blocked:true}, {distance: 2,hidden:true}, {distance: 2,radio:true},
      {distance: 2,shooting:true}, {distance: 2,travel:true}, {distance: 2,warning:true},
    ];
    for (const c of contexts) {
      const t = new ConcertTimeline();
      expect(concertPermitted(c)).toBe(false);
      expect(t.start(0, 'pine', c)).toBe(false);
      expect(t.start(0, 'pine', { distance: 1 })).toBe(true);
      expect(t.update(5500, c)).toMatchObject({ playing: false, elapsedMs: 0, hits: [] });
      expect(t.update(6000, {distance: 1}).playing).toBe(false);
      expect(t.start(10000, 'pine')).toBe(true);
      expect(t.update(10001, {distance: 1}).playing).toBe(true);
    }
  });

  it('invalid/backwards monotonic timestamp and explicit cancel fail quietly', () => {
    const t = new ConcertTimeline();
    expect(t.start(Infinity)).toBe(false);
    expect(t.start(100)).toBe(true);
    expect(t.snapshot(101).playing).toBe(true);
    expect(t.snapshot(99).playing).toBe(false);
    expect(t.start(200)).toBe(true);
    t.cancel();
    expect(t.snapshot(1000)).toMatchObject({playing: false, measure: 0, beat: 0});
  });
});
