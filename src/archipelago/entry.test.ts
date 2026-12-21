import {describe,it,expect} from 'vitest';
import {resolveArchipelagoEntry,archipelagoStart,MEOK_START} from './entry';
const entry=(o:Partial<Parameters<typeof resolveArchipelagoEntry>[0]>={})=>resolveArchipelagoEntry({terrain:'deokjeok',search:'?terrain=deokjeok&deokjeok=0',enabled:true,mungapOnly:false,soyaTrial:false,deokTrial:false,...o});
describe('Q05–Q09 archipelago entry',()=>{
 it('does not activate another terrain or the disabled build',()=>{
  expect(entry({enabled:false}).integrated).toBe(false);expect(entry({terrain:'ijak'}).boatWorkshop).toBe(false);
  expect(entry({enabled:false,mungapOnly:true}).boatWorkshop).toBe(true);
 });
 it('separates existing trial and dedicated start from integration',()=>{
  expect(entry({mungapOnly:true}).kind).toBe('mungapOnly');expect(entry({soyaTrial:true}).integrated).toBe(false);
  expect(entry({search:'?terrain=deokjeok&deokjeok=1&entry=meok',deokTrial:true}).kind).toBe('deokTrial');
  expect(entry({search:'?terrain=deokjeok&deokjeok=0&entry=meok&entry=meok'}).kind).toBe('free');
 });
 it('uses handoff even with conflicting start request',()=>{
  const e=entry({search:'?entry=meok',handoff:{rollback:true},mungapOnly:true});expect(e.kind).toBe('rollback');
  expect(archipelagoStart(e,{x:1,z:2,h:0},()=>true,{x:3,z:4,h:1}).pose.x).toBe(3);
 });
 it('starts free at S and intro only at validated A',()=>{
  const fallback={x:0,z:0,h:0};
  expect(archipelagoStart(entry(),fallback,()=>true).pose).toMatchObject({x:-1750,z:-375});
  const e=entry({search:'?entry=meok&deokjeok=0'});expect(archipelagoStart(e,fallback,()=>true).pose).toEqual(MEOK_START);
  expect(archipelagoStart(e,fallback,p=>p.x<0)).toMatchObject({introDenied:true,pose:{x:-1750,z:-375}});
 });
});
