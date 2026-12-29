import {describe,it,expect} from 'vitest';
import {gfxShaderSources,WATER_VERT,WATER_FRAG,TERRAIN_VERT,TERRAIN_FRAG,SKY_VERT,SKY_FRAG,SKY_REFLECTION_GLSL} from '../shaders';
describe('G04–G10 shader variant independence',()=>{
  it('returns exact original sources if all switches are disabled',()=>{
    expect(gfxShaderSources()).toEqual({waterVert:WATER_VERT,waterFrag:WATER_FRAG,terrainVert:TERRAIN_VERT,terrainFrag:TERRAIN_FRAG,skyVert:SKY_VERT,skyFrag:SKY_FRAG});
  });
  it('can enable foam without wave or SSS source; waves expose crest independent of SSS',()=>{
    const foam=gfxShaderSources({foam:true,ripples:true}).waterFrag;
    expect(foam).toContain('float crestFoam=0.');expect(foam).not.toContain('vec3 seaWaveG');
    const wave=gfxShaderSources({waves:true,foam:true}).waterFrag;
    expect(wave).toContain('float crestN=');expect(wave).not.toContain('float thru=');
    expect(gfxShaderSources({waves:true,sss:true}).waterFrag).toContain('float thru=');
  });
  it('shares original sky cloud constants and uses fog reflection independently',()=>{
    for(const constant of ['1.48','.137','vec2(.016,.006)','mat2(1.6,1.2,-1.2,1.6)','smoothstep(.498,.605,cloud)','.06*nz(rot*q)']){
      expect(SKY_FRAG).toContain(constant);expect(SKY_REFLECTION_GLSL).toContain(constant);
    }
    const s=gfxShaderSources({skyrefl:true}).waterFrag;
    expect(s).toContain('uFogC,uFogSky');expect(s).not.toContain('uMirrorMat');
    expect(gfxShaderSources({mirror:true}).waterFrag).toContain('uMirrorMat*vec4(vW.x,uWater,vW.z,1.)');
  });
  it('retains feature-independent terrain geometry and output hooks',()=>{
    const s=gfxShaderSources({waves:true,rock:true,rockHigh:true,hdr:true,ripples:true,mirror:true,foam:true,sss:true});
    expect(s.terrainVert).toBe(TERRAIN_VERT);expect(s.terrainFrag).toContain('vW.zy/7.');
    expect(s.waterVert).toContain('vW=w.xyz;');expect(s.waterVert).toContain('w.xyz+=waveOffsetAt(w.xz)');
    for(const f of [s.waterFrag,s.terrainFrag,s.skyFrag]){
      expect(f).toContain('#ifdef GFX_HDR');expect(f).toContain('vec3 outc(vec3 c){');
    }
    expect(s.waterFrag.match(/uniform sampler2D uRip;/g)).toHaveLength(1);
  });
});
