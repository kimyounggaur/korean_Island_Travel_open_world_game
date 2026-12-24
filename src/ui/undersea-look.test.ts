import {describe,expect,it} from 'vitest';
import {glassOpacity,lensCircle,lookLabel,lookReason,LOOK_TEXT,type UnderseaLookState} from './undersea-look';

const ready:UnderseaLookState={available:true,inBoat:true,explorer:true,blocked:false,night:false,speed:0,depth:5.4,bottom:-2.07,calm:false};
describe('undersea look',()=>{
  it('respects speed, explorer/region, modal and daylight',()=>{
    expect(lookReason(ready)).toBeNull();
    expect(lookReason({...ready,speed:2.19})).toBeNull();
    expect(lookReason({...ready,speed:2.2})).toBe(LOOK_TEXT.wait);
    expect(lookReason({...ready,explorer:false})).toBe(LOOK_TEXT.boat);
    expect(lookReason({...ready,night:true})).toBe(LOOK_TEXT.dark);
    expect(lookReason({...ready,blocked:true})).toBe(LOOK_TEXT.blocked);
    expect(lookReason({...ready,available:false})).toBe(LOOK_TEXT.unavailable);
    expect(lookReason({...ready,inBoat:false})).toBe(LOOK_TEXT.unavailable);
  });
  it('uses the boat depth, sea model bottom and 8m visibility boundary',()=>{
    expect(lookLabel(5.4,-2.07)).toBe('물 밑 · 바닥까지 5.4 m · 모래');
    expect(lookLabel(5.4,-3.9)).toContain('모래');
    expect(lookLabel(6.9,-4)).toContain('펄');
    expect(lookLabel(8,-5)).toContain('바닥까지');
    expect(lookLabel(8.01,-5)).toContain('깊어서');
    expect(lookLabel(0,-2)).toBe(LOOK_TEXT.exposed);
    expect(glassOpacity(0,0)).toBeCloseTo(.06);
    expect(glassOpacity(6,0)).toBeCloseTo(.22);
    expect(glassOpacity(7,0)).toBeGreaterThan(glassOpacity(6,0));
    expect(glassOpacity(8,0)).toBe(1);
    expect(glassOpacity(12,0)).toBe(1);
  });
  it('positions a circle between measured controls on portrait and landscape devices',()=>{
    const portrait=lensCircle(412,915,[{left:10,right:288,top:10,bottom:270,kind:'tide'},{left:275,right:398,top:590,bottom:899,kind:'acts'}])!;
    expect(portrait).not.toBeNull();
    expect(portrait.x).toBe(206);
    expect(portrait.y-portrait.diameter/2).toBeGreaterThanOrEqual(278);
    expect(portrait.y+portrait.diameter/2).toBeLessThanOrEqual(582);
    expect(lensCircle(915,412,[{left:10,right:222,top:10,bottom:150,kind:'tide'},{left:710,right:901,top:200,bottom:396,kind:'acts'}])).toEqual({x:457.5,y:206,diameter:300.76});
    expect(lensCircle(360,640,[{left:10,right:216,top:10,bottom:280,kind:'tide'},{left:242,right:346,top:450,bottom:624,kind:'acts'}])).toBeNull();
  });
});
