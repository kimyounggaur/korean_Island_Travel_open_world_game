import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MEOK_COAST,hasMeokCoast,meokCoastFactor,MeokBirds } from './meok-coast';
import { TERRAIN_FRAG,WATER_FRAG } from './shaders';
describe('Meokdo visual coast',()=>{
  it('selects only the matching terrain and fades beyond the protected island',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8'));
    expect(hasMeokCoast(meta)).toBe(true);
    expect(hasMeokCoast({...meta,source:'assets/terrain/ijak.outline.json'})).toBe(false);
    expect(meokCoastFactor(MEOK_COAST.x,MEOK_COAST.z)).toBe(1);
    for(const [x,z] of [[450,595],[380,1090],[620,112],[-499,1188],[-1022,-378]])expect(meokCoastFactor(x,z)).toBe(0);
    expect(TERRAIN_FRAG).toContain('darkRock');
    expect(WATER_FRAG).toContain('meokCoast(vW.xz)');
  });
  it('creates one bounded cosmetic instanced flock, hides it at distance and disposes it',()=>{
    const birds=new MeokBirds();
    expect(birds.mesh.count).toBe(5);
    birds.update(20,4,{x:450,z:595});
    expect(birds.mesh.visible).toBe(true);
    birds.update(21,4,{x:-1000,z:-1100});
    expect(birds.mesh.visible).toBe(false);
    birds.dispose();
  });
});
