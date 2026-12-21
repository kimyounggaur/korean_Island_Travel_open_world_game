import { describe, expect, it, vi } from 'vitest';
import { defaultSoya } from './book';
import { cancelExchangeAudio, canUseFootprint, CURRENT_EXCHANGE_SUPPORT, decodeSoyaRef,
  exchangeActions, greetingOffer, photoPin, playGreetingOffer, resolvePinnedPhoto, resolveSoyaRef } from './exchange';

const ijak = (generation = 0, revision = 1) => ({
  schema: 1, generation, version: 2,
  greeting: { revision, phase: 'waiting', keys: [1, 5], gapsMs: [0, 90] },
});
const ref = { kind: 'soya-page' as const, generation: 0, epoch: 0, pageId: 'sy1', sampleId: 's1', frameRev: 1 };
const soya = () => ({
  ...defaultSoya(),version:1,nextPage:2,nextSample:2,pages: [
    { pageId: 'sy1', revision:1,topic:'shore',site:'soya-west-deck',frameRev:1,terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',
      first:'s1',pair:null,samples:[{sampleId:'s1',subject:'shorebird',evidence:'track',
      action:'three-toes',spot:'B', pointPx:[379,386],season:'summer',clockMinute:480,heightMm:1871,
      rateMmH:-1823,phase:'falling',waterlineY:Array<number|null>(33).fill(null)}] },
  ],
});

describe('SY-12 exchange contracts', () => {
  it('baseline advertises only actual greeting reader; all 16 support combinations are isolated', () => {
    expect(exchangeActions(CURRENT_EXCHANGE_SUPPORT)).toEqual(['greeting']);
    for (let i = 0; i < 16; i++) {
      const support = { daeijak: !!(i & 1), soijak: !!(i & 2), seungbong: !!(i & 4), deokjeok: !!(i & 8) };
      const actions = exchangeActions(support);
      expect(actions.includes('greeting')).toBe(support.daeijak);
      expect(actions.includes('postcard')).toBe(support.soijak);
      expect(actions.includes('nature')).toBe(support.seungbong);
      expect(actions.includes('desk')).toBe(support.deokjeok);
      expect(actions.includes('footprint')).toBe(support.deokjeok);
    }
  });
  it('accepts only validated greeting and reads it without changing the original phase, notes or revision', () => {
    const original = ijak();
    const before = structuredClone(original);
    const audio = { playGreeting: vi.fn(() => true), cancelGreeting: vi.fn() };
    const offer = greetingOffer(original)!;
    expect(offer.generation).toBe(0);
    expect(offer.revision).toBe(1);
    expect(playGreetingOffer(offer, original, audio)).toBe('played');
    expect(audio.playGreeting).toHaveBeenCalledTimes(1);
    expect(audio.playGreeting.mock.calls).toHaveLength(1);
    expect(original).toEqual(before);
    for (const invalid of [[1,90], [0,89], [0,1501], [0,NaN]]) {
      const raw = ijak();
      raw.greeting.gapsMs = invalid;
      expect(greetingOffer(raw)).toBeNull();
    }
    expect(greetingOffer({...original, schema:2})).toBeNull();
    expect(greetingOffer({...original, generation:-1})).toBeNull();
  });
  it('requires review after a generation/revision change and cancels pending voices', () => {
    const audio = { playGreeting: vi.fn(() => true), cancelGreeting: vi.fn() };
    const offer = greetingOffer(ijak())!;
    expect(playGreetingOffer(offer, ijak(0, 2), audio)).toBe('changed');
    expect(playGreetingOffer(offer, ijak(1, 1), audio)).toBe('changed');
    expect(playGreetingOffer(offer, {...ijak(), greeting:null}, audio)).toBe('missing');
    expect(audio.playGreeting).not.toHaveBeenCalled();
    cancelExchangeAudio(audio);
    expect(audio.cancelGreeting).toHaveBeenCalledTimes(4);
    const muted = { playGreeting: vi.fn(() => false), cancelGreeting: vi.fn() };
    expect(playGreetingOffer(offer, ijak(), muted)).toBe('silent');
  });
  it('never matches a newly photographed image reusing the old sequence; no untagged photos are pinned', () => {
    const old = { id:'p1', displayTag:'aaaaaaaaaaaaaaaa', caption:'old' };
    const newPhoto = { id:'p1', displayTag:'bbbbbbbbbbbbbbbb', caption:'new' };
    expect(photoPin({ id:'p2'})).toBeNull();
    const pin = photoPin(old)!;
    expect(resolvePinnedPhoto([old], pin)).toBe(old);
    expect(resolvePinnedPhoto([newPhoto], pin)).toBeNull();
    expect(resolvePinnedPhoto([old, old], pin)).toBeNull();
  });
  it('never matches a cleared book generation/epoch; unsupported or unread source is reported', () => {
    expect(decodeSoyaRef(ref)).toEqual(ref);
    expect(resolveSoyaRef({status:'unread'}, ref)).toEqual({status:'unread'});
    expect(resolveSoyaRef({status:'loaded', raw:null}, ref)).toEqual({status:'missing'});
    expect(resolveSoyaRef({status:'loaded',raw:{...soya(),schema:2}}, ref)).toEqual({status:'unsupported'});
    expect(resolveSoyaRef({status:'loaded',raw:{...soya(),generation:1}}, ref)).toEqual({status:'missing'});
    expect(resolveSoyaRef({status:'loaded',raw:{...soya(),epoch:1}}, ref)).toEqual({status:'missing'});
    expect(resolveSoyaRef({status:'loaded',raw:{...soya(),pages:[]}}, ref)).toEqual({status:'missing'});
    expect(resolveSoyaRef({status:'loaded',raw:soya()}, {...ref,frameRev:2})).toEqual({status:'changed'});
  });
  it('a footprint stamp requires a real track and read-only display values', () => {
    const raw = soya();
    const result = resolveSoyaRef({status:'loaded', raw},ref);
    expect(canUseFootprint(result)).toBe(true);
    if (result.status==='found') result.sample.evidence = 'trace';
    expect(canUseFootprint(result)).toBe(false);
    expect(raw.pages[0].samples[0].evidence).toBe('track');
    raw.pages[0].samples[0].pointPx = [-1,386];
    expect(canUseFootprint(resolveSoyaRef({status:'loaded', raw},ref))).toBe(false);
  });
});
