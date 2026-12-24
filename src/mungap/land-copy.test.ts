import { describe, it, expect } from 'vitest';
import { fixedLandGiftSlot,mungapLandActivity } from './land-copy';
describe('verified Mungap ground node activity',()=>{
  it('maps only explicit verified nodes to fictional village panels',()=>{
    expect(mungapLandActivity(null)).toBeNull();
    for(const [node,panel] of [['F','fork'],['B','bench'],['O','workshop'],['N','seeds'],['P','plaza'],['G','garden'],['A','garden']] as const)
      expect(mungapLandActivity(node)?.place).toBe(panel);
    expect(mungapLandActivity('I')?.place).toBeNull();
  });
  it('uses stable gift IDs rather than spatial side or inferred real places',()=>{
    for(const place of ['fork','bench','cafe','seat','light','birdhouse'] as const)expect(fixedLandGiftSlot(place)).toBe(place);
    for(const place of ['aboard','workshop','seeds','plaza','garden'] as const)expect(fixedLandGiftSlot(place)).toBeNull();
  });
});
