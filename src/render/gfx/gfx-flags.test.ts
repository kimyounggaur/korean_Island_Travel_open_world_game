import {describe,it,expect} from 'vitest';
import {gfxFlags,gfxKeys,gfxQuery} from './gfx-flags';
describe('graphics preview and switches',()=>{
 it('defaults off and ignores duplicate or unknown query',()=>{
  for(const q of ['', '?gfx=high&look=1','?preview=gfx-all&preview=undersea','?preview=__proto__','?preview=gfx-unknown','?preview=gfx-mblur'])expect(Object.values(gfxFlags({},q)).some(Boolean)).toBe(false);
 });
 it('resolves transitive dependencies and production flags',()=>{
  expect(gfxFlags({},'?preview=gfx-sss')).toMatchObject({sss:true,waves:true,tiles:true,quality:false,post:false});
  expect(gfxFlags({VITE_GFX_GRADE:'1'},'')).toMatchObject({grade:true,post:true,quality:true});
  expect(gfxFlags({VITE_GFX_POST:1},'').post).toBe(false);
 });
 it('keeps blocks and unrelated previews independent',()=>{
  expect(gfxFlags({VITE_GFX_TILES:'0'},'?preview=gfx-waves').waves).toBe(false);
  expect(gfxFlags({},'?preview=gfx-light')).toMatchObject({rock:true,ripples:true,foam:false,post:true});
  expect(gfxFlags({},'?preview=gfx-sea').post).toBe(false);
  expect(gfxKeys.filter(k=>gfxFlags({},'?preview=gfx-all')[k])).toEqual(gfxKeys.filter(k=>k!=='mblur'));
  expect(gfxFlags({VITE_GFX_WAVES:'1'},'?preview=x&preview=y').waves).toBe(true);
 });
 it('parses tier separately and never exposes ACES in production',()=>{
  expect(gfxQuery('?gfx=high&gfxfix=1&look=aces')).toEqual({tier:'high',fixed:true,look:undefined});
  expect(gfxQuery('?gfx=low&look=0')).toMatchObject({tier:'low',look:0});
 });
 it('blocks preview queries in production unless VITE_ALLOW_PREVIEW is 1',()=>{
  expect(Object.values(gfxFlags({PROD:true},'?preview=gfx-all')).some(Boolean)).toBe(false);
  expect(gfxFlags({PROD:true,VITE_ALLOW_PREVIEW:'1'},'?preview=gfx-waves')).toMatchObject({waves:true,tiles:true});
 });
});
