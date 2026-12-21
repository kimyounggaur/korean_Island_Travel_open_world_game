import { describe,expect,it } from 'vitest';
import { BUOY,LOOKOUT,comparisonMode,latestFirst,sheetTurn,twoTides,twoViews } from './comparison';
import type { PhotoView } from '../journal/journal';
function photo(vp:string,slot:PhotoView['slot'],seq:number,poseVersion?:PhotoView['poseVersion']):PhotoView{
  return {id:'p'+seq,seq,vp,slot,clock:'08:05',level:slot==='low'?-2.5:1.8,t:8,blob:new Blob(),url:'blob:'+seq,...(poseVersion?{poseVersion}: {})};
}
describe('Soijak observation comparison',()=>{
  it('picks only the verified lookout pair for overlay; legacy and different viewpoints are alongside',()=>{
    const A=photo(LOOKOUT,'low',1,'soijak-v1'),B=photo(LOOKOUT,'high',2,'soijak-v1'),legacy=photo(LOOKOUT,'high',3),buoy=photo(BUOY,'high',4,'soijak-v1');
    expect(comparisonMode(twoTides([A,B]))).toBe('overlay');
    expect(comparisonMode(twoTides([A,legacy]))).toBe('alongside');
    expect(comparisonMode({A,B:buoy})).toBe('alongside');
    expect(comparisonMode(twoTides([A]))).toBe('practice');
    expect(comparisonMode(twoTides([]))).toBe('practice');
    expect(latestFirst({A,B})).toEqual([B,A]);
  });
  it('ranks same-tide pairs by older member sequence and ties to low',()=>{
    const lowA=photo(BUOY,'low',12),lowB=photo(LOOKOUT,'low',90);
    const highA=photo(BUOY,'high',25),highB=photo(LOOKOUT,'high',31);
    expect(twoViews([lowA,lowB,highA,highB])).toEqual({A:highA,B:highB});
    expect(twoViews([lowA,lowB,{...highA,seq:12},highB])).toEqual({A:lowA,B:lowB});
    expect(twoViews([lowA,highB])).toEqual({A:lowA,B:highB});
    expect(twoViews([lowA,lowB,highA,highB],'low','high')).toEqual({A:lowA,B:highB});
    expect(twoViews([lowA])).toEqual({A:lowA,B:null});
  });
  it('turns a sheet only after strictly half-width, never on cancellation',()=>{
    expect(sheetTurn(300,150,300)).toBe(false);
    expect(sheetTurn(300,149.99,300)).toBe(true);
    expect(sheetTurn(300,100,300,true)).toBe(false);
    expect(sheetTurn(100,300,300)).toBe(false);
  });
});
