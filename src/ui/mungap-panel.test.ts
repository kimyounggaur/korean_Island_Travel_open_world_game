import { describe, expect, it } from 'vitest';
import { boatGiftState, firstGrowthStage } from './mungap-panel';
import { applyMungapOperation, defaultMungap } from '../mungap/memory';
import { defaultPotteryDesign } from '../mungap/pottery';

describe('문갑도 선상 패널',()=>{
  it('성장 4.5초의 각 시각 경계를 보존한다',()=>{
    expect([0,1499,1500,2999,3000,4499,4500,10000].map(firstGrowthStage)).toEqual([3,3,4,4,5,5,6,6]);
  });
  it('마을의 두 자리는 별개이며 빈 미리보기에서 수정 번호가 증가하지 않는다',()=>{
    const base=defaultMungap();
    expect([boatGiftState(base,'fork'),boatGiftState(base,'bench')]).toEqual(['empty','empty']);
    const made=applyMungapOperation(base,base,{id:'first',action:'firstWork',design:defaultPotteryDesign(),seed:17});
    expect(made.ok).toBe(true);
    const plant=made.memory.plants[0],pot=made.memory.pots[0];
    expect(plant.availableBudId).not.toBeNull();
    const sent=applyMungapOperation(made.memory,made.memory,{id:'send',action:'send',slot:'bench',sourceId:plant.id,sourceRevision:pot.revision,budId:plant.availableBudId!});
    expect(sent.ok).toBe(true);
    expect(boatGiftState(sent.memory,'bench')).toBe('sent');
    expect(boatGiftState(sent.memory,'fork')).toBe('empty');
    expect(sent.memory.version).toBe(made.memory.version+1);
    const revision=sent.memory.version;boatGiftState(sent.memory,'bench');boatGiftState(sent.memory,'fork');expect(sent.memory.version).toBe(revision);
  });
});
