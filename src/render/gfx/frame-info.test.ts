import {it,expect} from 'vitest';
import {FrameInfoMeter} from './frame-info';
it('counts all passes and does not overwrite the last visible frame with a capture',()=>{
 const info={autoReset:true,render:{calls:0,triangles:0},reset(){this.render={calls:0,triangles:0};}};
 const m=new FrameInfoMeter();m.begin(info);
 info.render.calls+=12;info.render.triangles+=120;
 info.render.calls+=1;info.render.triangles+=2;m.end(info);
 expect(m.read()).toEqual({calls:13,triangles:122});
 info.reset();expect(m.read().calls).toBe(13);
});
