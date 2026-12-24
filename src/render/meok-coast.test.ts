import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MEOK_COAST,hasMeokCoast,meokCoastFactor,MeokBirds,planMeokRelief } from './meok-coast';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { TERRAIN_VERT,TERRAIN_FRAG,WATER_FRAG } from './shaders';
describe('Meokdo visual coast',()=>{
  it('selects only the matching terrain and fades beyond the protected island',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8'));
    expect(hasMeokCoast(meta)).toBe(true);
    expect(hasMeokCoast({...meta,source:'assets/terrain/ijak.outline.json'})).toBe(false);
    expect(meokCoastFactor(MEOK_COAST.x,MEOK_COAST.z)).toBe(1);
    for(const [x,z] of [[450,595],[380,1090],[620,112],[-499,1188],[-1022,-378]])expect(meokCoastFactor(x,z)).toBe(0);
    expect(TERRAIN_FRAG).toContain('darkRock');
    expect(TERRAIN_FRAG).toContain('stratum');
    expect(TERRAIN_FRAG).toContain('fissure');
    expect(WATER_FRAG).toContain('meokCoast(vW.xz)');
  });
  it('plans a deterministic decorative arch from the original heightfield with no geometry edits',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/deokjeok.json','utf8')) as HeightfieldMeta;
    const file=readFileSync('public/terrain/deokjeok.u16');
    const shorts=new Uint16Array(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
    const data=decodeU16(shorts,meta.hmin,meta.hmax),before=data.slice(),hf=new Heightfield(meta,data);
    const relief=planMeokRelief(hf);
    expect(relief).not.toBeNull();
    expect(planMeokRelief(hf)).toEqual(relief);
    expect(meokCoastFactor(relief!.x,relief!.z)).toBeGreaterThan(.9);
    expect(relief!.y).toBeGreaterThanOrEqual(3);
    expect(relief!.y).toBeLessThanOrEqual(8);
    expect(hf.heightAt(relief!.x,relief!.z)).toBeCloseTo(relief!.y,5);
    expect(Math.hypot(relief!.tx,relief!.tz)).toBeCloseTo(1,8);
    expect(planMeokRelief(new Heightfield({...meta,source:'assets/terrain/ijak.outline.json'},data))).toBeNull();
    expect(Buffer.from(data.buffer).equals(Buffer.from(before.buffer))).toBe(true);
    expect(TERRAIN_VERT).not.toContain('meok');
    expect(TERRAIN_FRAG).toContain('meokArch');
    expect(TERRAIN_FRAG).toContain('roundRock');
    expect(WATER_FRAG).not.toContain('meokArch');
  });
  it('creates one bounded cosmetic instanced flock, hides it at distance and disposes it',()=>{
    const birds=new MeokBirds();
    expect(birds.mesh.count).toBe(5);
    expect(birds.mesh.geometry.getAttribute('position').count).toBe(42);
    expect(birds.mesh.geometry.getAttribute('color').count).toBe(42);
    birds.update(20,4,{x:450,z:595});
    expect(birds.mesh.visible).toBe(true);
    birds.update(21,4,{x:-1000,z:-1100});
    expect(birds.mesh.visible).toBe(false);
    birds.dispose();
  });
});
