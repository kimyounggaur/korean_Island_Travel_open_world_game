import { describe, expect, it } from 'vitest';
import { adjustCraftProfile, availableGiftSources } from './mungap-panel';
import { applyMungapOperation, defaultMungap, type MungapMemory, type MungapOperation } from '../mungap/memory';
import { addPotteryMark, defaultPotteryDesign, POTTERY_FORMS, validatePotDesign } from '../mungap/pottery';
import { PLANT_SPECIES } from '../mungap/plants';

const apply=(m:MungapMemory,op:MungapOperation)=>{
  const result=applyMungapOperation(m,m,op);
  expect(result.ok,result.reason).toBe(true);
  return result.memory;
};

describe('MG-8 공방 편집 입력',()=>{
  it('all ten forms preserve a valid design while changing dimensions by keyboard amounts',()=>{
    for(const shape of POTTERY_FORMS){
      const previous=defaultPotteryDesign(shape);
      for(const kind of ['height','body','mouth'] as const){
        for(const delta of [-5,5,-1000,1000]){
          const changed=adjustCraftProfile(previous,kind,delta);
          expect(validatePotDesign(changed),`${shape} ${kind} ${delta}`).toBe(true);
          if(Math.abs(delta)===1000)expect(changed).toBe(previous);
        }
      }
    }
  });
  it('round proportions, base width, and earned stamp limits remain valid',()=>{
    const start=defaultPotteryDesign('round'),wide=adjustCraftProfile(start,'body',13);
    expect(wide.outerYRmm[2][1]).toBe(85);
    expect(wide.outerYRmm[0][1]).toBeGreaterThanOrEqual(47);
    const marked=addPotteryMark(addPotteryMark(wide,{motif:'three-leaves',u:1.02,v:.4}),{motif:'star-shade',u:.7,v:.2});
    expect(marked.marks).toHaveLength(3);
    expect(marked.marks[1].u).toBeCloseTo(.02);
    expect(addPotteryMark(marked,{motif:'sprout',u:.5,v:.5})).toBe(marked);
  });
});
describe('MG-5/6/10 정원 소유권과 여섯 선물',()=>{
  it('all 12 species can be owned, watered, matured, and selected as eligible gift sources',()=>{
    let m=defaultMungap();
    for(const [i,species] of PLANT_SPECIES.entries()){
      m=apply(m,{id:'craft'+i,action:'createPot',location:'workshop',design:defaultPotteryDesign()});
      const p=m.pots.at(-1)!;
      m=apply(m,{id:'plant'+i,action:'plant',potId:p.id,revision:p.revision,species,color:'pink',starting:'seedling',seed:17+i});
      m=apply(m,{id:'water'+i,action:'water',plantId:m.plants.at(-1)!.id});
    }
    m=apply(m,{id:'grow',action:'grow',ms:90_000});
    const plants=availableGiftSources(m,'fork');
    expect(plants.map(p=>p.plant?.species)).toEqual(PLANT_SPECIES);
    expect(availableGiftSources(m,'bench')).toHaveLength(12);
    const first=plants[0];
    m=apply(m,{id:'send',action:'send',slot:'fork',sourceId:first.id,sourceRevision:first.revision,budId:first.budId});
    expect(availableGiftSources(m,'bench')).toHaveLength(11);
    expect(m.pots).toHaveLength(12);
  });
  it('requires owned matching designs for four non-bud gifts, with exact current revisions',()=>{
    let m=defaultMungap();
    m=apply(m,{id:'vase',action:'createPot',location:'workshop',design:defaultPotteryDesign('vase')});
    m=apply(m,{id:'jar',action:'createPot',location:'workshop',design:defaultPotteryDesign('jar')});
    m.placements=[{id:'bench-owned',kind:'bench',revision:2,variant:'wood'},{id:'lamp-owned',kind:'lantern',revision:3,variant:'cream'},{id:'nest-owned',kind:'birdhouse',revision:4,variant:'reed'},{id:'unvalidated',kind:'bench'}];
    expect(availableGiftSources(m,'cafe').map(x=>x.pot?.design.form)).toEqual(['vase']);
    expect(availableGiftSources(m,'seat').map(x=>[x.id,x.revision])).toEqual([['bench-owned',2]]);
    expect(availableGiftSources(m,'light').map(x=>[x.id,x.revision])).toEqual([['lamp-owned',3]]);
    expect(availableGiftSources(m,'birdhouse').map(x=>[x.id,x.revision])).toEqual([['nest-owned',4]]);
    for(const slot of ['cafe','seat','light','birdhouse'] as const){
      const source=availableGiftSources(m,slot)[0];
      m=apply(m,{id:slot,action:'send',slot,sourceId:source.id,sourceRevision:source.revision});
    }
    expect(m.gifts).toHaveLength(4);
    expect(m.pots).toHaveLength(2);expect(m.placements).toHaveLength(4);
  });
});
