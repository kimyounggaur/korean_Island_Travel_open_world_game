import { describe,expect,it } from 'vitest';
import { DECK, SPOTS, Footprints, SoyaEcology, visibleFromDeck } from './ecology';

function tick(e:SoyaEcology,s:number,tide:number,player:{x:number;z:number;speed:number;running:boolean}|null=null){
  for(let i=0;i<Math.round(s*10);i++)e.tick({dt:.1,tide,player});
}
const flat=()=>5;
const slope=(x:number)=>x>=588?4.78:2.78;

describe('Soya ecology: real motion + current tide',()=>{
  it('does not respond to a Shift key without movement or unobserved kinematic input',()=>{
    const e=new SoyaEcology(flat);
    tick(e,.6,3,{x:SPOTS.B.x+3,z:SPOTS.B.z,speed:0,running:true});
    expect(e.bird.state).toBe('search');
    expect(e.bird.visible).toBe(true);
  });
  it('reacts to actual fast movement, safely retreats, and never pursues endlessly',()=>{
    const e=new SoyaEcology(flat);
    tick(e,.1,3);
    const player={x:e.bird.x+7,z:e.bird.z,speed:5.6,running:true};
    tick(e,.3,3,player);
    expect(e.bird.state).toBe('retreat');
    const start={x:e.bird.x,z:e.bird.z};
    tick(e,1.2,3,player);
    expect(e.bird.state).toBe('recover');
    expect(Math.hypot(start.x-e.bird.x,start.z-e.bird.z)).toBeGreaterThan(1.5);
    expect(Math.hypot(e.bird.x-SPOTS.B.x,e.bird.z-SPOTS.B.z)).toBeLessThan(2.65);
    tick(e,2,3,{...player,running:false,speed:0});
    expect(e.bird.visible).toBe(true);
  });
  it('keeps footprint count bounded, merges duplicate contacts and erases flooded prints irreversibly',()=>{
    const p=new Footprints(flat);
    expect(p.add(0,0,0,-1,4)).not.toBeNull();
    expect(p.add(.03,0,0,1,4)).toBeNull();
    for(let i=1;i<=30;i++)p.add(i*.2,0,0,i%2?1:-1,4);
    expect(p.tracks.length).toBe(24);
    expect(p.tracks.every(t=>Math.abs(t.y-5.003)<1e-6)).toBe(true);
    p.tick(.2,5);
    expect(p.tracks[0].opacity).toBeCloseTo(.5);
    p.tick(.2,0);
    expect(p.tracks).toHaveLength(0);
  });
  it('alternates distinct dry contacts and high-tide relocation does not resurrect old tracks',()=>{
    const e=new SoyaEcology(slope);
    tick(e,.85,2);
    expect(e.bird.x).toBeLessThan(588);
    const old=e.tracks.map(p=>p.id);expect(old.length).toBeGreaterThan(0);
    tick(e,4,4.03);
    expect(e.bird.x).toBeGreaterThan(588);
    expect(e.tracks.every(t=>!old.includes(t.id))).toBe(true);
    tick(e,2,0);
    expect(e.tracks.every(t=>!old.includes(t.id))).toBe(true);
    expect(e.tracks.some(t=>t.side===1)).toBe(true);
    expect(e.tracks.some(t=>t.side===-1)).toBe(true);
  });
  it('separates real candidates from fallback trace when terrain occludes the view',()=>{
    const e=new SoyaEcology((x)=>x>593&&x<596?100:5);
    tick(e,1,4);
    expect(visibleFromDeck((x)=>x>593&&x<596?100:5,{x:590,z:86,y:5.05})).toBe(false);
    const fallback=e.candidates().find(c=>c.evidence==='trace');
    expect(fallback?.action).toBe('trace-board');
    expect(fallback?.spot).toBeNull();
    expect(fallback?.x).toBe(DECK.x);
  });
  it('shows no fish above exposed sand nor false group-rest action for one gull',()=>{
    const e=new SoyaEcology(flat);
    tick(e,.1,4.03);
    expect(e.life.find(c=>c.subject==='shoal')?.visible).toBe(false);
    const actions=new Set<string>();
    for(let i=0;i<45;i++){tick(e,.4,4.03);actions.add(e.life.find(c=>c.subject==='gull')!.action);}
    expect(actions).toEqual(new Set(['rock','spread','fly','preen']));
    expect(e.life.find(c=>c.subject==='gull')?.groupSize).toBe(1);
  });
  it('does not move ecology during inactive frame',()=>{
    const e=new SoyaEcology(flat);tick(e,1,3);
    const before={...e.bird};e.tick({dt:90,tide:8,player:null,active:false});
    expect(e.bird).toEqual(before);
  });
});
