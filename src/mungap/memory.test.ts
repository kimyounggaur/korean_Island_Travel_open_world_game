import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../journal/store';
import { defaultMungap, decodeMungap, applyMungapOperation, villageStage, type MungapMemory, type MungapOperation } from './memory';
import { defaultPotteryDesign } from './pottery';
import { growthStage } from './growth';
import type { GiftSlot } from './gifts';

const first: MungapOperation = {id:'op1',action:'firstWork',design:defaultPotteryDesign('round','honey','wave'),seed:17};
function apply(m:MungapMemory, op:MungapOperation): MungapMemory {
  const r=applyMungapOperation(m,m,op);expect(r.ok).toBe(true);return r.memory;
}
function gift(m:MungapMemory,slot:GiftSlot,id='op2'):MungapOperation {
  const p=m.plants[0]; return {id,action:'send',slot,sourceId:p.id,sourceRevision:m.pots.find(pot=>pot.plantId===p.id)!.revision,budId:p.availableBudId??''};
}
function inspect(m:MungapMemory,id='op5'):MungapOperation {
  const g=m.gifts[0];return {id,action:'inspect',slot:g.slot,giftId:g.giftId,revision:g.revision};
}

describe('Mungap first work and two replies (A.3)',()=> {
  for (const slot of ['fork','bench'] as const) it(`persists one flower, then separate reply for ${slot}`,async()=> {
    const store=new MemoryStore();let m=(await store.loadMungap()).memory;
    expect(m.version).toBe(0);expect(villageStage(m)).toBe('A');
    m=(await store.saveMungap(m,first)).memory;
    expect(m.version).toBe(1);expect(m.pots).toHaveLength(1);expect(m.plants).toHaveLength(1);expect(m.plants[0].availableBudId).toBeTruthy();
    const send=gift(m,slot); const before=m;
    m=(await store.saveMungap(m,send)).memory;
    expect(m.version).toBe(2);expect(villageStage(m)).toBe('B');expect(m.plants[0].availableBudId).toBeNull();
    expect(await store.saveMungap(before,send)).toMatchObject({ok:true,memory:m});
    expect((await store.saveMungap(before,gift(before,slot,'different'))).reason).toBe('conflict');
    expect(applyMungapOperation(m,m,{id:'wrong',action:'inspect',slot,giftId:m.gifts[0].giftId,revision:1}).ok).toBe(false);
    m=(await store.saveMungap(m,{id:'op3',action:'leave'})).memory;
    expect(m.version).toBe(3);expect(m.voyageAway).toBe(true);expect(m.gifts[0].state).toBe('away');
    m=(await store.loadMungap()).memory;
    expect(m.version).toBe(3);
    m=(await store.saveMungap(m,{id:'op4',action:'return'})).memory;
    expect(m.version).toBe(4);expect(villageStage(m)).toBe('C');expect(m.discoveredSlots).toEqual([slot]);expect(m.plants[0].availableBudId).toBeNull();
    const snapshot=structuredClone(m.gifts[0].snapshot); const p=m.pots[0];
    m=(await store.saveMungap(m,inspect(m))).memory;
    expect(m.version).toBe(5);expect(m.gifts[0].state).toBe('seen');expect(m.plants[0].availableBudId).toBeTruthy();expect(m.plants[0].budSerial).toBe(2);
    expect((await store.saveMungap(m,inspect(m,'again'))).memory.version).toBe(5);
    expect(m.pots[0].location).toBe('boatStand');
    m=(await store.saveMungap(m,{id:'glaze',action:'editPot',potId:p.id,revision:p.revision,design:defaultPotteryDesign('round','teal','wave')})).memory;
    expect(m.gifts[0].snapshot).toEqual(snapshot);
    expect((await store.loadMungap()).memory).toEqual(m);
  });
  it('rejects simultaneous consumption, reused operation ID with new content, stale own source revision',async()=>{
    const store=new MemoryStore();let m=apply(defaultMungap(),first); // store version is 0: cannot inject an existing state
    expect((await store.saveMungap(m,gift(m,'fork'))).ok).toBe(false);
    m=(await store.saveMungap((await store.loadMungap()).memory,first)).memory;
    const [a,b]=await Promise.all([store.saveMungap(m,gift(m,'fork','same')),store.saveMungap(m,gift(m,'bench','same'))]);
    expect([a.ok,b.ok]).toEqual([true,false]);expect(b.reason).toBe('operationReused');
    expect((await store.loadMungap()).memory.gifts).toHaveLength(1);
    const decoded=await store.loadMungap();expect(applyMungapOperation(decoded.memory,decoded.memory,{...gift(m,'bench','new'),sourceRevision:99} as MungapOperation).ok).toBe(false);
  });
  it('preserves old reply and discovered count during replacement, changes reply once on return',()=>{
    let m=apply(defaultMungap(),first);m=apply(m,gift(m,'fork'));m=apply(m,{id:'op3',action:'leave'});m=apply(m,{id:'op4',action:'return'});m=apply(m,inspect(m));
    const g=m.gifts[0]; m=apply(m,gift(m,'fork','op6'));expect(m.gifts[0].previousReply).toBe(g.reply);expect(m.gifts[0].reply).toBeNull();expect(villageStage(m)).toBe('C');expect(m.gifts[0].revision).toBe(2);
    expect(applyMungapOperation(m,m,{id:'old',action:'inspect',slot:'fork',giftId:g.giftId,revision:g.revision}).ok).toBe(false);
    m=apply(m,{id:'op7',action:'leave'});m=apply(m,{id:'op8',action:'return'});expect(m.gifts[0].previousReply).toBeNull();expect(m.discoveredSlots).toEqual(['fork']);
    m=apply(m,inspect(m,'op9'));expect(m.plants[0].budSerial).toBe(3);
    m=apply(m,{id:'hide',action:'hideSlot',slot:'fork',hidden:true});expect(m.discoveredSlots).toEqual(['fork']);expect(villageStage(m)).toBe('C');
  });
  it('counts distinct replies, not repeats; four design gifts do not consume buds',()=>{
    let m=apply(defaultMungap(),first);m=apply(m,gift(m,'fork'));m=apply(m,{id:'op3',action:'leave'});m=apply(m,{id:'op4',action:'return'});m=apply(m,inspect(m));
    m=apply(m,gift(m,'bench','next'));m=apply(m,{id:'nextLeave',action:'leave'});m=apply(m,{id:'nextReturn',action:'return'});const bench=m.gifts.find(g=>g.slot==='bench')!;
    m=apply(m,{id:'benchSeen',action:'inspect',slot:'bench',giftId:bench.giftId,revision:bench.revision});
    expect(villageStage(m)).toBe('C'); const bud=m.plants[0].availableBudId;
    m=apply(m,{id:'createVase',action:'createPot',location:'workshop',design:defaultPotteryDesign('vase')});
    const vase=m.pots.find(p=>p.design.form==='vase')!;
    // Garden editor's prospective valid owned designs; production API does not yet expose placement commits.
    m.placements=[{id:'bench-design',kind:'bench',revision:1,variant:'wood'},{id:'lantern-design',kind:'lantern',revision:1,variant:'earth'},{id:'birdhouse-design',kind:'birdhouse',revision:1,variant:'wood'}];
    m=apply(m,{id:'cafeGift',action:'send',slot:'cafe',sourceRevision:1,sourceId:vase.id});
    m=apply(m,{id:'seatGift',action:'send',slot:'seat',sourceRevision:1,sourceId:'bench-design'});
    m=apply(m,{id:'designLeave',action:'leave'});m=apply(m,{id:'designReturn',action:'return'});expect(villageStage(m)).toBe('D');
    m=apply(m,{id:'lightGift',action:'send',slot:'light',sourceRevision:1,sourceId:'lantern-design'});m=apply(m,{id:'birdhouseGift',action:'send',slot:'birdhouse',sourceRevision:1,sourceId:'birdhouse-design'});
    m=apply(m,{id:'lastLeave',action:'leave'});m=apply(m,{id:'lastReturn',action:'return'});expect(villageStage(m)).toBe('E');expect(m.discoveredSlots).toHaveLength(6);expect(m.plants[0].availableBudId).toBe(bud);
  });
  it('cannot permanently delete an original whose reply is pending; can store it',()=>{
    let m=apply(defaultMungap(),first); m=apply(m,gift(m,'bench'));
    const {id,revision}=m.pots[0]; expect(applyMungapOperation(m,m,{id:'delete',action:'deletePot',potId:id,revision}).reason).toBe('ineligible');
    m=apply(m,{id:'store',action:'movePot',potId:id,revision,location:'storage'});m=apply(m,{id:'leave',action:'leave'});m=apply(m,{id:'return',action:'return'});m=apply(m,inspect(m));
    const g=m.gifts[0];m=apply(m,{id:'delete2',action:'deletePot',potId:id,revision:revision+1});expect(m.plants).toHaveLength(0);expect(m.gifts[0]).toEqual(g);expect(m.firstWorkDone).toBe(true);
  });
});
describe('Mungap growth and read-only persistence guards',()=>{
  it('seedling stays at 30 seconds before water; growth threshold and single bud',()=> {
    let m=apply(defaultMungap(),{id:'p',action:'createPot',design:defaultPotteryDesign('square'),location:'garden'});let p=m.pots[0];
    m=apply(m,{id:'plant',action:'plant',potId:p.id,revision:p.revision,species:'daisy',color:'white',seed:9,starting:'seedling'});
    const plantId=m.plants[0].id;
    m=apply(m,{id:'dry',action:'grow',ms:120000});expect(m.plants[0].growthMs).toBe(30000);expect(growthStage(m.plants[0].growthMs)).toBe(3);
    m=apply(m,{id:'water',action:'water',plantId});
    const version=m.version; m=apply(m,{id:'anotherWater',action:'water',plantId});expect(m.version).toBe(version);
    for(const step of [4,5,6]){
      m=apply(m,{id:'growth'+step,action:'grow',ms:30000});expect(growthStage(m.plants[0].growthMs)).toBe(step);
    }
    const bud=m.plants[0].availableBudId;const done=m.version;m=apply(m,{id:'growthAgain',action:'grow',ms:120000});expect(m.version).toBe(done);expect(m.plants[0].availableBudId).toBe(bud);
    p=m.pots[0];m=apply(m,{id:'storage',action:'movePot',potId:p.id,revision:p.revision,location:'storage'});expect(m.plants[0].growthMs).toBe(120000);
  });
  it('future, corrupt, and stale-generation rows are not writable',()=>{
    const m=apply(defaultMungap(),first);expect(decodeMungap({...m,schema:2},0).writable).toBe(false);expect(decodeMungap({...m,plants:[]},0).writable).toBe(false);expect(decodeMungap(m,1).writable).toBe(false);
    expect(decodeMungap(m,0).memory).toEqual(m);
  });
  it('epoch reset and full journal clear reject stale drafts; identical IDs never recur',async()=>{
    const store=new MemoryStore();let m=(await store.saveMungap(defaultMungap(),first)).memory;const old=m;const oldId=m.pots[0].id;
    m=(await store.saveMungap(m,{id:'reset',action:'reset'})).memory;
    expect(m.epoch).toBe(1);expect(m.generation).toBe(0);expect(m.pots).toHaveLength(0);expect((await store.saveMungap(old,gift(old,'bench'))).reason).toBe('conflict');
    m=(await store.saveMungap(m,first)).memory;expect(m.pots[0].id).not.toBe(oldId);
    await store.clear();const cleared=(await store.loadMungap()).memory;expect(cleared.generation).toBe(1);expect(cleared.epoch).toBe(0);expect(cleared.version).toBe(0);expect((await store.saveMungap(m,gift(m,'fork'))).reason).toBe('conflict');
  });
  it('allows each seasonal festival once without modifying earlier plant state',()=>{
    let m=apply(defaultMungap(),first);const p=m.plants[0];for(const season of ['winter','autumn','summer','spring'] as const){m=apply(m,{id:season,action:'completeFestival',season});const v=m.version;m=apply(m,{id:season+'2',action:'completeFestival',season});expect(m.version).toBe(v);}
    expect(m.festivalSeen).toHaveLength(4);expect(m.patternsUnlocked).toHaveLength(4);expect(m.plants[0]).toEqual(p);
  });
});
