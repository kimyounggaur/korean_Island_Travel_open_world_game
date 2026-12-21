import {it,expect} from 'vitest';
import {loopFlags} from './loop-flags';
const keys=['VITE_JOURNAL_TABS','VITE_LOOP1_BOARD','VITE_LOOP1_TIDES','VITE_LOOP1_REST'];
for(let n=0;n<16;n++) it('independent build flags '+n,()=>{
  const env=Object.fromEntries(keys.map((k,i)=>[k,String((n>>i)&1)]));
  expect(Object.values(loopFlags(env,'?preview=unknown',true,true,true))).toEqual(keys.map(k=>env[k]==='1'));
  expect(loopFlags(env,'?terrain=ijak&preview=loop1',true,true,true)).toEqual({tabs:true,board:true,tides:true,rest:true});
  expect(loopFlags(env,'?preview=tides&preview=board',true,true,true)).toEqual(loopFlags(env,'',true,true,true));
});
it('no phantom locations, strict flags and no implicit dependencies',()=>{
  expect(loopFlags({VITE_LOOP1_BOARD:true},'?preview=rest',true,true,true)).toEqual({tabs:false,board:false,tides:false,rest:true});
  for (const [region,walk] of [[false,true],[true,false]]) expect(loopFlags({},'?preview=loop1',region,walk,true)).toEqual({tabs:true,board:false,tides:false,rest:false});
  expect(loopFlags({},'?preview=tides',true,true,false).tides).toBe(false);
});
