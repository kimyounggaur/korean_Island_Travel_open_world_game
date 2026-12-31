import {it,expect} from 'vitest';
import {loopFlags} from './loop-flags';
const inactive={rewind:false,asks:false,look:false,book:false,chain:false,tunes:false};
const keys=['VITE_JOURNAL_TABS','VITE_LOOP1_BOARD','VITE_LOOP1_TIDES','VITE_LOOP1_REST'];
for(let n=0;n<16;n++) it('independent build flags '+n,()=>{
  const env=Object.fromEntries(keys.map((k,i)=>[k,String((n>>i)&1)]));
  expect(Object.values(loopFlags(env,'?preview=unknown',true,true,true))).toEqual([...keys.map(k=>env[k]==='1'),...Object.values(inactive)]);
  expect(loopFlags(env,'?terrain=ijak&preview=loop1',true,true,true)).toEqual({tabs:true,board:true,tides:true,rest:true,...inactive});
  expect(loopFlags(env,'?preview=tides&preview=board',true,true,true)).toEqual(loopFlags(env,'',true,true,true));
});
it('no phantom locations, strict flags and no implicit dependencies',()=>{
  expect(loopFlags({VITE_LOOP1_BOARD:true},'?preview=rest',true,true,true)).toEqual({tabs:false,board:false,tides:false,rest:true,...inactive});
  for (const [region,walk] of [[false,true],[true,false]]) expect(loopFlags({},'?preview=loop1',region,walk,true)).toEqual({tabs:true,board:false,tides:false,rest:false,...inactive});
  expect(loopFlags({},'?preview=tides',true,true,false).tides).toBe(false);
});

it('recognizes new independent flags and explicit combinations only',()=>{
  expect(loopFlags({},'?preview=undersea-all',true,true,true)).toEqual({...inactive,book:true,tabs:true,tides:true,board:false,rest:false});
  expect(loopFlags({},'?preview=undersea-all',false,true,true)).toEqual(loopFlags({},'',false,true,true));
  const undersea={VITE_UNDERSEA_DEPTH:'1',VITE_UNDERSEA_LOOK:'1',VITE_UNDERSEA_PAIR:'1'};
  expect(loopFlags(undersea,'',true,true,true)).toEqual(loopFlags({},'?preview=undersea-all',true,true,true));
  expect(loopFlags(undersea,'',false,true,true)).toEqual(loopFlags({},'',false,true,true));
  expect(loopFlags({...undersea,VITE_UNDERSEA_PAIR:'0'},'?preview=twotides',true,true,true)).toEqual(loopFlags({},'?preview=undersea-all',true,true,true));
  expect(loopFlags({},'?preview=rest-rewind',true,true,true)).toMatchObject({rest:true,rewind:true,asks:false,board:false});
  expect(loopFlags({},'?preview=tide-story',true,true,true)).toMatchObject({board:true,asks:true,rewind:true,look:false,chain:false});
  expect(Object.values(loopFlags({},'?preview=village-all',true,true,true)).every(Boolean)).toBe(true);
  expect(loopFlags({},'?preview=village-all',true,true,true,false)).toMatchObject({tunes:false,board:true,asks:true});
  expect(loopFlags({},'?preview=chain',true,true,true)).toMatchObject({chain:true,board:true});
  expect(loopFlags({VITE_VILLAGE_CHAIN:'1'},'',true,true,true).chain).toBe(false);
  expect(loopFlags({VITE_VILLAGE_ASKS:'1',VITE_VILLAGE_LOOK:'1'},'?preview=rewind',true,false,true))
    .toMatchObject({asks:false,look:false,rewind:false});
  expect(loopFlags({},'?preview=asks&preview=look',true,true,true)).toEqual(loopFlags({},'',true,true,true));
  for(const value of ['constructor','__proto__','toString'])expect(loopFlags({},'?preview='+value,true,true,true)).toEqual(loopFlags({},'',true,true,true));
  expect(loopFlags({PROD:true},'?preview=village-all',true,true,true)).toEqual(loopFlags({},'',true,true,true));
  expect(loopFlags({PROD:true,VITE_ALLOW_PREVIEW:'1'},'?preview=loop1',true,true,true)).toEqual({tabs:true,board:true,tides:true,rest:true,...inactive});
});
