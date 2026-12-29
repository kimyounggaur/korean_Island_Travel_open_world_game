import {expect,it} from 'vitest';
import {Governor} from './governor';
import {autoTier,savedQuality} from './quality';
function feed(g:Governor,seconds:number,dt:number){for(let i=0;i<Math.ceil(seconds/dt);i++)g.add(dt);}
it('selects conservative mobile presets and validates learned data',()=>{expect(autoTier(true,4,8,true,4)).toBe('low');expect(autoTier(true,undefined,8,true,4)).toBe('mid');expect(autoTier(false,undefined,8,true,4)).toBe('high');expect(savedQuality('{"tier":"high","scale":0.1}')).toBeNull();});
it('steps resolution then tier and ignores long frames and grace time',()=>{const g=new Governor('high','high');feed(g,5.1,.03);feed(g,2.01,.03);expect(g.scale).toBe(.85);feed(g,6.1,.03);expect(g.scale).toBe(.7);feed(g,6.1,.03);expect(g.scale).toBe(.6);feed(g,10.2,.03);expect(g.tier).toBe('mid');expect(g.scale).toBe(.85);for(let i=0;i<50;i++)g.add(.3);expect(g.scale).toBe(.85);});
it('raises after 20 good seconds then restores and locks after a slow window',()=>{const g=new Governor('mid','mid','auto',.85);feed(g,25.1,.016);expect(g.scale).toBe(1);feed(g,6.2,.03);expect(g.scale).toBe(.85);feed(g,30,.016);expect(g.scale).toBe(.85);});
it('honors fixed profile and manual tier',()=>{const g=new Governor('high','high','high',.6);feed(g,15,.03);expect(g.tier).toBe('high');const fixed=new Governor('low','mid','low',1,true);feed(fixed,40,.03);expect(fixed.scale).toBe(1);});
it('holds the exact 25ms threshold, ignores hidden and long gaps, and breaks consecutive floor windows',()=>{
 const g=new Governor('mid','mid','auto',.6);
 feed(g,5.1,.025);feed(g,6.1,.025);expect(g.tier).toBe('mid');expect(g.scale).toBe(.6);
 feed(g,4.1,.03);expect(g.tier).toBe('mid');
 feed(g,2.1,.02);feed(g,2.1,.03);expect(g.tier).toBe('mid');
 for(let i=0;i<50;i++){g.add(.25);g.add(.03,false);}
 expect(g.tier).toBe('mid');expect(g.scale).toBe(.6);
});
