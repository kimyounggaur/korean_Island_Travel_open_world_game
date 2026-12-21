import { describe, expect, it } from 'vitest';
import { RESIDENTS,residentDialogue,residentSchedule } from './residents';
describe('덕적도 주민 및 동물',()=>{
 it('네 주민과 두 동물의 바다 시각 일과를 구분한다',()=>{
  expect(RESIDENTS.filter(r=>!r.animal)).toHaveLength(4);
  expect(RESIDENTS.filter(r=>r.animal)).toHaveLength(2);
  expect(residentSchedule('doyun',8).task).toBe('rope');
  expect(residentSchedule('eunha',20).task).toBe('music');
  expect(residentSchedule('eunha',22).task).toBe('lamp');
  expect(residentSchedule('bori',2).task).toBe('sleep');
  expect(residentSchedule('bori',26)).toEqual(residentSchedule('bori',2));
 });
 it('실제 작품이 있을 때만 해당 무늬나 하얀 실을 이야기한다',()=>{
  expect(residentDialogue('doyun',true,null)).not.toContain('솔가지');
  expect(residentDialogue('doyun',true,{motif:'pine',ink:'light'})).toContain('하얀');
  expect(residentDialogue('doyun',true,{motif:'pine',ink:'dark'})).not.toContain('하얀');
  expect(residentDialogue('doyun',false,{motif:'pine',ink:'light'})).not.toContain('솔가지');
 });
});
