import * as THREE from 'three';
import { describe,expect,it } from 'vitest';
import { linearChannel,lookStrengths,makePhotoOutput,srgbChannel,targetModes } from './post-chain';

describe('post color path and fallback policy',()=>{
  it('encodes sRGB once and round-trips common display values',()=>{
    expect(srgbChannel(-1)).toBe(0);
    expect(srgbChannel(.0031308)).toBeCloseTo(.04045,6);
    expect(srgbChannel(.18)).toBeCloseTo(.4613561295,8);
    for(const byte of [0,1,8,27,127,240,255])expect(srgbChannel(linearChannel(byte/255))).toBeCloseTo(byte/255,7);
  });
  it('neutral and grade-off are true zero effects, including photography',()=>{
    for(const o of [{look:0 as const,grade:true},{look:2 as const,grade:false},{look:'aces' as const,grade:false}])
      expect(lookStrengths(o)).toEqual({film:0,bloom:0,vignette:0,grain:0});
    expect(lookStrengths({grade:true})).toEqual({film:.6,bloom:.5,vignette:.18,grain:.012});
    expect(lookStrengths({grade:true,look:2,photo:true})).toEqual({film:1,bloom:.9,vignette:0,grain:0});
  });
  it('uses the supported MSAA limit, then unsampled HDR, then SRGB8 fallback',()=>{
    expect(targetModes(true,2,4)).toEqual([{hdr:true,samples:2},{hdr:true,samples:0},{hdr:false,samples:0}]);
    expect(targetModes(true,0,2)).toEqual([{hdr:true,samples:0},{hdr:false,samples:0}]);
    expect(targetModes(false,4,4)).toEqual([{hdr:false,samples:0}]);
  });
  it('uses raw encoded bytes for final photo output; no second conversion',()=>{
    const t=makePhotoOutput(960,720);
    expect([t.width,t.height,t.texture.colorSpace,t.texture.type,t.depthBuffer])
      .toEqual([960,720,THREE.NoColorSpace,THREE.UnsignedByteType,false]);
    t.dispose();
  });
});
