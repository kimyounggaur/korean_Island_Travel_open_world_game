import { expect,it } from 'vitest';
import { FrameBudget } from './frame-budget';
it('한 프레임에서 하나만 고르며 하위 요청을 생산자가 유지한다',()=>{
  const b=new FrameBudget();
  const pending={ibl:true,shadow:true,mirror:true};
  expect(b.choose(pending)).toEqual({task:'ibl',skipFoam:true,skipBloom:true,skipRays:true});
  expect(pending).toEqual({ibl:true,shadow:true,mirror:true});
  pending.ibl=false;
  expect(b.choose(pending)).toEqual({task:'shadow',skipFoam:false,skipBloom:false,skipRays:false});
  pending.shadow=false;
  expect(b.choose(pending).task).toBe('mirror');
  pending.mirror=false;
  expect(b.choose(pending).task).toBe('none');
});
