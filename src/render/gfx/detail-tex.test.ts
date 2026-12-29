import { describe,it,expect } from 'vitest';
import { DETAIL_WAVES, DetailTextures, RIPPLE_LAYERS,rippleSample,landSample } from './detail-tex';
import * as THREE from 'three';
describe('G06/G10 tileable generated detail data',()=>{
  it('uses fourteen integer frequency vectors from 3 to 19 and three noninteger-multiple layer sizes',()=>{
    expect(DETAIL_WAVES).toHaveLength(14);
    for(const w of DETAIL_WAVES){
      expect(Number.isInteger(w.x)&&Number.isInteger(w.z)).toBe(true);
      expect(w.k).toBeGreaterThanOrEqual(3);expect(w.k).toBeLessThanOrEqual(19);
    }
    for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)expect(Number.isInteger(RIPPLE_LAYERS[i].scale/RIPPLE_LAYERS[j].scale)).toBe(false);
  });
  it('values and derivatives repeat at both borders and all corners',()=>{
    for(const sample of [rippleSample,landSample])for(const a of [0,.17,.37,.87,1]){
      const v=sample(0,a),w=sample(1,a),x=sample(a,0),y=sample(a,1);
      for(let i=0;i<4;i++){expect(v[i]).toBeCloseTo(w[i],8);expect(x[i]).toBeCloseTo(y[i],8);}
    }
  });
  it('generates two reproducible raw RGBA data textures and constrains anisotropy',()=>{
    const a=new DetailTextures(6),b=new DetailTextures(6);
    expect(a.rip.image.data).toEqual(b.rip.image.data);expect(a.land.image.data).toEqual(b.land.image.data);
    expect(a.rip.colorSpace).toBe(THREE.NoColorSpace);expect(a.rip.image.width).toBe(256);
    expect(a.land.generateMipmaps).toBe(true);a.setTier('mid');expect(a.rip.anisotropy).toBe(4);
    a.setTier('high');expect(a.land.anisotropy).toBe(6);a.dispose();b.dispose();
  });
});
