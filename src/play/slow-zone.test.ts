import { describe, expect, it } from 'vitest';
import { puldeungSlowZone } from './slow-zone';

describe('풀등 천천히 구역', () => {
  const bar = { x: 100, z: 200, name: '풀등' };
  it('풀등 중심에서 520m까지 포함, 바닥 높이 -5m 위만 포함', () => {
    for (const r of [519.9, 520, 520.1]) {
      for (const h of [-5.01, -5, -4.99]) {
        const zone = puldeungSlowZone('ijak', bar, () => h)!;
        expect(zone(bar.x + r, bar.z)).toBe(r <= 520 && h > -5);
      }
    }
  });
  it('연습 바다·다른 모래톱에는 적용하지 않는다', () => {
    expect(puldeungSlowZone('practice', bar, () => -3)).toBeUndefined();
    expect(puldeungSlowZone('ijak', { ...bar, name: '목섬 바닷길' }, () => -3)).toBeUndefined();
    expect(puldeungSlowZone(null, bar, () => -3)).toBeUndefined();
    expect(puldeungSlowZone('ijak', null, () => -3)).toBeUndefined();
  });
});
