import {describe,it,expect} from 'vitest';
import {DeokjeokReturnMachine,type ReturnFrame} from './return';
import {defaultDeokjeok,mergeDeokjeok,type DeokjeokAction,type DeokjeokMemory} from './memory';
import {DEFAULT_FLAG} from './flag';
const mutate=(m:DeokjeokMemory,a:DeokjeokAction)=>{const n=mergeDeokjeok(m,m,a);expect(n.ok).toBe(true);return n.memory;};
const paired=()=>mutate(defaultDeokjeok(),{type:'saveFlag',design:DEFAULT_FLAG,pair:true});
const away=()=>mutate(paired(),{type:'phase',id:'dj1',revision:1,from:'paired',to:'away'});
const frame=(x:number,extras:Partial<ReturnFrame>={}):ReturnFrame=>({x,z:-378,dt:.1,mode:'boat',moving:true,blocked:false,ground:false,inWorkshop:false,pierId:null,region:'deokjeok',heading:Math.PI/2,flagVisible:true,...extras});
const berth={pierId:'deokjeok-pier',boat:{x:-1089,z:-378}};
describe('D-9 validated first and second arrival',()=>{
  it('requires actual boarding and continuous movement more than 180 m, no in-harbor circuits',()=>{
    const m=paired(),machine=new DeokjeokReturnMachine();
    for(let i=0;i<300;i++)expect(machine.tick(frame(-1089-i),m)).toBeNull();
    machine.act('board',berth,null,m);
    for(let i=0;i<=199;i++)expect(machine.tick(frame(-1089-i),m)).toBeNull();
    expect(machine.tick(frame(-1289),m)).toBeNull(); // 19 qualifying steps after crossing
    expect(machine.tick(frame(-1290),m)).toMatchObject({type:'phase',from:'paired',to:'away'});
  });
  it('rejects location hops and resets on another region',()=>{
    const m=paired(),machine=new DeokjeokReturnMachine();
    machine.act('board',berth,null,m);
    expect(machine.tick(frame(-1400),m)).toBeNull();
    for(let i=0;i<300;i++)expect(machine.tick(frame(-1400-i),m)).toBeNull();
    machine.act('board',berth,null,m);
    machine.tick(frame(-1090,{region:'ijak'}),m);
    for(let i=0;i<300;i++)expect(machine.tick(frame(-1091-i),m)).toBeNull();
  });
  it('requires facing plus real visibility and 0.4s uninterrupted approaching before raising',()=>{
    const m=away(),machine=new DeokjeokReturnMachine();
    for(let i=0;i<15;i++)expect(machine.tick(frame(-1194+i,{flagVisible:false}),m)).toBeNull();
    expect(machine.tick(frame(-1179),m)).toBeNull();
    const request=machine.tick(frame(-1178),m);expect(request?.to).toBe('raised');
    expect(machine.tick(frame(-1177),m)).toBeNull(); // write pending
    machine.settled(request!,false);
    for(let i=0;i<3;i++)expect(machine.tick(frame(-1176+i),m)).toBeNull();
    expect(machine.tick(frame(-1173),m)?.to).toBe('raised');
  });
  it('excludes legacy trial ids when an explicit reviewed pier list is supplied',()=>{
    const m=paired(),closed=new DeokjeokReturnMachine({x:-1092,z:-378},[]);
    closed.act('board',berth,null,m);
    for(let i=0;i<250;i++)expect(closed.tick(frame(-1089-i),m)).toBeNull();
    const open=new DeokjeokReturnMachine({x:-1092,z:-378},['reviewed-berth']);
    open.act('board',{...berth,pierId:'reviewed-berth'},null,m);
    for(let i=0;i<=200;i++)expect(open.tick(frame(-1089-i),m)).toBeNull();
    expect(open.tick(frame(-1290),m)?.to).toBe('away');
  });
  it('never completes on arbitrary beach landing; missed view recovers at dry workshop',()=>{
    let m=away();const machine=new DeokjeokReturnMachine();
    machine.act('land',null,'other-pier',m);
    const walk=frame(-1000,{mode:'walk',pierId:'deokjeok-pier',ground:true,inWorkshop:true});
    for(let i=0;i<10;i++)expect(machine.tick(walk,m)).toBeNull();
    machine.act('land',null,'deokjeok-pier',m);
    for(let i=0;i<3;i++)expect(machine.tick(walk,m)).toBeNull();
    const raise=machine.tick(walk,m)!;expect(raise.to).toBe('raised');
    m=mutate(m,raise);machine.settled(raise,true);
    for(let i=0;i<3;i++)expect(machine.tick(walk,m)).toBeNull();
    const greet=machine.tick(walk,m)!;expect(greet.to).toBe('greeted');
    m=mutate(m,greet);machine.settled(greet,true);
    for(let i=0;i<20;i++)expect(machine.tick(walk,m)).toBeNull();
    expect(m.greetings).toHaveLength(1);
  });
});
