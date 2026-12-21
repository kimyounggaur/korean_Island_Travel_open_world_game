import { describe, expect, it } from 'vitest';
import { defaultMungap, applyMungapOperation, type MungapMemory } from './memory';
import { MungapVisitTracker } from './visit';
import { defaultPotteryDesign } from './pottery';
function make(): MungapMemory {
  const empty=defaultMungap();const work=applyMungapOperation(empty,empty,{id:'a',action:'firstWork',design:defaultPotteryDesign()}).memory;
  const {id,availableBudId}=work.plants[0];return applyMungapOperation(work,work,{id:'b',action:'send',slot:'bench',sourceId:id,sourceRevision:1,budId:availableBudId!}).memory;
}
const tick=(tracker:MungapVisitTracker,m:MungapMemory,z:number,moving=true,eligible=true)=>tracker.update({x:-499,z,dt:.1,moving,eligible},m);

describe('Mungap continuous voyage tracking',()=>{
  it('requires continuous northern departure for two seconds, then real return across 35/25m',()=>{
    const tracker=new MungapVisitTracker();let m=make();
    tick(tracker,m,1018,false);
    for(let z=1017;z>938;z--)expect(tick(tracker,m,z)).toBeNull();
    for(let z=938;z>=920;z--)expect(tick(tracker,m,z)).toBeNull();
    expect(tick(tracker,m,919)).toBe('leave');
    m=applyMungapOperation(m,m,{id:'c',action:'leave'}).memory;
    for(let z=920;z<993;z++)expect(tick(tracker,m,z)).toBeNull();
    expect(tick(tracker,m,993)).toBe('return');
  });
  it('cannot count departure via pier, teleport, or hidden tab timer',()=>{
    const tracker=new MungapVisitTracker();const m=make();
    tick(tracker,m,1018,false);for(let z=1019;z<1104;z++)expect(tick(tracker,m,z)).toBeNull();
    tick(tracker,m,1018,false);tick(tracker,m,900,true);for(let z=899;z>850;z--)expect(tick(tracker,m,z)).toBeNull();
    tracker.reset();tick(tracker,m,1018,false);for(let z=1017;z>=925;z--)expect(tick(tracker,m,z)).toBeNull();
    tick(tracker,m,924,false,false);for(let z=923;z>850;z--)expect(tick(tracker,m,z)).toBeNull();
  });
  it('saved away cannot be completed after teleport until normal reapproach',()=>{
    const tracker=new MungapVisitTracker();let m=make();m=applyMungapOperation(m,m,{id:'c',action:'leave'}).memory;
    tick(tracker,m,1018,false);for(let z=1019;z<1023;z++)expect(tick(tracker,m,z)).toBeNull();
    tick(tracker,m,950,true);for(let z=951;z<993;z++)expect(tick(tracker,m,z)).toBeNull();expect(tick(tracker,m,993)).toBe('return');
  });
  it('disarms leave and return immediately so unchanged memory never loops per frame',()=>{
    const tracker=new MungapVisitTracker();let m=make();
    tick(tracker,m,1018,false);
    for(let z=1017;z>=920;z--)expect(tick(tracker,m,z)).toBeNull();
    expect(tick(tracker,m,919)).toBe('leave');
    for(let z=918;z>=910;z--)expect(tick(tracker,m,z)).toBeNull();
    m=applyMungapOperation(m,m,{id:'c',action:'leave'}).memory;
    for(let z=920;z<993;z++)expect(tick(tracker,m,z)).toBeNull();
    expect(tick(tracker,m,993)).toBe('return');
    for(let z=994;z<=1000;z++)expect(tick(tracker,m,z)).toBeNull();
  });
});

it('integrated fictional pier accepts a direct sea departure and return, while legacy mode does not',()=>{
  let m=make();
  const integrated=new MungapVisitTracker(true),legacy=new MungapVisitTracker();
  const run=(t:MungapVisitTracker,x:number,z:number)=>t.update({x,z,dt:.1,moving:true,eligible:true},m);
  // From the verified pier tip, move laterally out to sea for two seconds.
  const events:string[]=[];
  for(let x=-499;x>=-640;x--){
    const e=run(integrated,x,1098);if(e)events.push(e);
    expect(run(legacy,x,1098)).toBeNull();
  }
  expect(events).toEqual(['leave']);
  m=applyMungapOperation(m,m,{id:'land-leave',action:'leave'}).memory;
  const returns:string[]=[];
  for(let x=-639;x<=-499;x++){const e=run(integrated,x,1098);if(e)returns.push(e);}
  expect(returns).toEqual(['return']);
});
