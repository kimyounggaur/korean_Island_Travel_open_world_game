import { describe, expect, it, vi } from 'vitest';
import { GameClock } from '../play/clock';
import type { PlaySession } from '../play/session';
import { PROTOTYPE_MODEL } from '../tide';
import { nearestNavigator } from './action-order';
import { RouteHints, routeKey } from './route-hints';

describe('주민에게 길 묻기', () => {
  it('3m에서 처음 제안하고 3.8m를 벗어나거나 사라지면 해제한다', () => {
    const who = (distance:number) => ({speaker:'doyun' as const,distance});
    expect(nearestNavigator([who(3)])?.speaker).toBe('doyun');
    expect(nearestNavigator([who(3.01)])).toBeUndefined();
    expect(nearestNavigator([who(3.8)],'doyun')?.speaker).toBe('doyun');
    expect(nearestNavigator([who(3.81)],'doyun')).toBeUndefined();
    expect(nearestNavigator([who(Infinity)],'doyun')).toBeUndefined();
  });

  it('연옥이 더 가까워도 25cm 이내에서는 이전 대상이 유지된다', () => {
    const choose = (distance: number) => nearestNavigator(
      [{speaker:'yeonok',distance:2},{speaker:'doyun',distance}], 'doyun')?.speaker;
    expect(choose(2.25)).toBe('doyun');
    expect(choose(2.26)).toBe('yeonok');
    expect(choose(Infinity)).toBe('yeonok');
  });

  it('M07 · 읽은 대사의 화자를 목적지별로 이번 접속에서만 기억한다', () => {
    const onRead = vi.fn();
    const create = () => new RouteHints({play:{} as PlaySession,model:PROTOTYPE_MODEL,
      clock:new GameClock(0),sites:[],onRead});
    const hints = create();
    expect(hints.choices.map(p=>p.id)).toEqual(['soijak-pier','seungbong-pier','buoy-keunpulan','pul-deung']);
    expect(hints.heard('soijak-pier')).toBe('guide');
    expect(onRead).not.toHaveBeenCalled();
    hints.read('soijak-pier','doyun');
    hints.read('pul-deung','yeonok');
    hints.read('buoy-keunpulan','guide');
    expect(onRead.mock.calls).toEqual([['soijak-pier','doyun'],['pul-deung','yeonok'],['buoy-keunpulan','guide']]);
    hints.refresh(null);
    expect(hints.heard('soijak-pier')).toBe('doyun');
    expect(hints.heard('pul-deung')).toBe('yeonok');
    expect(hints.heard('buoy-keunpulan')).toBe('guide');
    expect(create().heard('soijak-pier')).toBe('guide');
    hints.clear();
    expect(hints.heard('soijak-pier')).toBe('guide');
  });

  it('지명, 잔교, 관측 장소를 같은 길에 연결하고 개인 핀과 추천점은 제외한다', () => {
    for (const kind of ['pier','port'] as const) expect(routeKey({kind,id:'soijak-pier'})).toBe('soijak-pier');
    expect(routeKey({kind:'label',id:'daeijak'})).toBe('ijak-pier');
    expect(routeKey({kind:'label',id:'soijak'})).toBe('soijak-pier');
    expect(routeKey({kind:'label',id:'seungbong'})).toBe('seungbong-pier');
    expect(routeKey({kind:'spot',id:'buoy-keunpulan'})).toBe('buoy-keunpulan');
    for (const kind of ['bar','label'] as const) expect(routeKey({kind,id:'pul-deung'})).toBe('pul-deung');
    for (const kind of ['pin','hint'] as const) expect(routeKey({kind,id:'pul-deung'})).toBeNull();
    expect(routeKey(null)).toBeNull();
  });
});
