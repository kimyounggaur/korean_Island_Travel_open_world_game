import { describe,it,expect } from 'vitest';
import { ANIMAL_IDS,RESIDENT_IDS,mungapDayPart,mungapPathDistance,mungapRoutine,MungapVillageLife } from './village-life';
describe('MG-4 fictional resident life',()=>{
  it('switches the six sea-clock periods without duplicating people',()=>{
    const sim=new MungapVillageLife();
    for(const h of [6,9,12,15,18,21,23,0,5.999]){
      sim.update(h,.1,null,false);
      expect(sim.characters).toHaveLength(7);
      expect(new Set(sim.characters.map(c=>c.id)).size).toBe(7);
      expect(sim.characters.filter(c=>RESIDENT_IDS.includes(c.id as typeof RESIDENT_IDS[number])&&c.active)).toHaveLength(h>=21||h<6?0:5);
      expect(sim.characters.filter(c=>ANIMAL_IDS.includes(c.id as typeof ANIMAL_IDS[number])&&c.active)).toHaveLength(2);
    }
    expect([5.999,6,9,12,15,18,21].map(mungapDayPart)).toEqual([5,0,1,2,3,4,5]);
  });
  it('holds a schedule while a panel is open and switches once it closes',()=>{
    const sim=new MungapVillageLife();sim.update(8.99,.1,null,false);
    const before=sim.characters.map(c=>({...c}));sim.update(12,.1,null,true);
    expect(sim.characters).toEqual(before);
    sim.update(12,.1,null,false);
    expect(sim.characters.find(c=>c.id==='dodam')).not.toEqual(before.find(c=>c.id==='dodam'));
  });
  it('uses exactly one prompt after 0.3s, stays at 2.5m and clears outside 2.8m',()=>{
    const sim=new MungapVillageLife(),person=mungapRoutine('bomi',9);
    const p={x:person.x+1,z:person.z,moving:false};
    sim.update(9,.1,p,false);sim.update(9,.1,p,false);expect(sim.nearby).toBeNull();
    sim.update(9,.1,p,false);expect(sim.nearby?.id).toBe('bomi');
    sim.update(9,.1,{...p,x:person.x+2.5},false);expect(sim.nearby?.id).toBe('bomi');
    sim.update(9,.1,{...p,x:person.x+2.9},false);expect(sim.nearby?.id).not.toBe('bomi');
  });
  it('residents are immutable visuals and do not follow players into blocked water',()=>{
    const sim=new MungapVillageLife();
    sim.update(9,.1,{x:-511,z:1221,moving:true,reachable:()=>false},false);
    expect(sim.characters.find(c=>c.id==='duri')?.following).toBe(false);
    expect(mungapPathDistance(-499,1220)).toBe(0);
    sim.update(9,.1,null,false);expect(sim.nearby).toBeNull();
  });
});
describe('resident alcoves and animal follow boundaries',()=>{
  it('separates every daytime resident from the full walking strip and one another',()=>{
    for(const h of [6,9,12,15,18]){
      const states=RESIDENT_IDS.map(id=>mungapRoutine(id,h));
      for(const p of states)expect(mungapPathDistance(p.x,p.z)).toBeGreaterThan(1.48);
      for(let i=0;i<states.length;i++)for(let j=i+1;j<states.length;j++)
        expect(Math.hypot(states[i].x-states[j].x,states[i].z-states[j].z)).toBeGreaterThan(.9);
    }
  });
  it('follows only a reachable path, stops by eight seconds and never enters the pier or the editable garden',()=>{
    const sim=new MungapVillageLife();
    const p={x:-510.57,z:1222.5,moving:true,reachable:()=>true};
    sim.update(9,.1,p,false);
    expect(sim.characters.find(c=>c.id==='duri')?.following).toBe(true);
    for(let i=0;i<85;i++)sim.update(9,.1,p,false);
    expect(sim.characters.find(c=>c.id==='duri')?.following).toBe(false);
    sim.update(9,.1,{...p,x:-499,z:1215},false);
    expect(sim.characters.find(c=>c.id==='duri')?.following).toBe(false);
    sim.update(9,.1,{...p,x:-499,z:1204},false);
    expect(sim.characters.find(c=>c.id==='duri')?.following).toBe(false);
  });
});
