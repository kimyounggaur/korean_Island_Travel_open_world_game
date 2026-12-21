import { describe, it, expect } from 'vitest';
import { fixedLandGiftSlot,mungapLandActivity } from './land-copy';
describe('verified Mungap ground node activity',()=>{
  it('separates on-site gift slots and pottery workshop, and leaves resting nodes non-mutating',()=>{
    expect(mungapLandActivity(null)).toBeNull();
    expect(mungapLandActivity('F')?.place).toBe('fork');
    expect(mungapLandActivity('B')?.place).toBe('bench');
    expect(mungapLandActivity('O')?.place).toBe('workshop');
    for(const n of ['N','P','G','A','I'] as const)expect(mungapLandActivity(n)?.place).toBeNull();
    expect(fixedLandGiftSlot('fork')).toBe('fork');
    expect(fixedLandGiftSlot('bench')).toBe('bench');
    expect(fixedLandGiftSlot('aboard')).toBeNull();
    expect(fixedLandGiftSlot('workshop')).toBeNull();
  });
});
