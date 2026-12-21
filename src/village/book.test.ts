import { describe,expect,it } from 'vitest';
import { emptyVillage,mergeVillage, type VillageMemory, type VillageAction } from '../journal/record-box';
import type { Pair, PhotoView } from '../journal/journal';
import { BOOK_ITEMS, bookHtml, bookSlots, deriveBookEvidence } from './book';
const all={book:true,board:true,tides:true,look:true,asks:true,tunes:true};
const none:Pair={low:null,high:null};
const pic=(vp:string,slot:'low'|'high',id=vp+'-'+slot)=>({id,vp,slot} as PhotoView);
const get=(memory:VillageMemory,pairs:Record<string,Pair>={},quiz=false,flags=all,stamps:string[]=[])=>deriveBookEvidence({memory,pair:id=>pairs[id]??none,stamp:id=>stamps.includes(id),quiz},flags);
const accept=(m:VillageMemory,items:VillageAction[])=>items.reduce((v,a)=>mergeVillage(v,v,a).memory,m);
describe('바다 수첩 관찰 증거',()=>{
 it('N01 쪽지 먼저나 사진 먼저나 실제로 같은 풀등의 짝 사진에서만 채운다',()=>{
   const a=emptyVillage();a.read=[1];
   const vp='buoy-keunpulan',pairs={[vp]:{low:pic(vp,'low'),high:pic(vp,'high')}};
   expect(get(a,pairs).filter(x=>x.id==='b01').map(x=>x.kind)).toEqual(['heard','seen','sure']);
   const empty=emptyVillage(),before=accept(empty,get(empty,pairs));before.read=[1];
   expect(accept(before,get(before,pairs)).book.b01).toEqual(accept(a,get(a,pairs)).book.b01);
   const other='seungbong-beach';expect(get(a,{[other]:{low:pic(other,'low'),high:pic(other,'high')}}).filter(x=>x.id==='b01').map(x=>x.kind)).toEqual(['heard']);
   expect(get(a,{[vp]:{low:pic(vp,'low'),high:pic('soijak-lookout','high')}}).some(x=>x.id==='b01'&&x.kind==='sure')).toBe(false);
 });
 it('N02 기둥과 다른 사다리의 물때를 혼합하지 않는다',()=>{
   const m=emptyVillage();m.looked={k01:{any:true,low:true},'k11:left':{any:true,high:true},'k11:right':{any:true,low:true}};
   expect(get(m).some(a=>a.id==='b03'&&a.kind==='sure')).toBe(false);
   m.looked['k11:right']!.high=true;
   expect(get(m).find(a=>a.id==='b03'&&a.kind==='sure')?.source).toBe('compare:k11:right');
 });
 it('N03 네 주민의 독립 증거로만 확인을 채운다',()=>{
   const m=emptyVillage();m.residents=['haneul','chorong','doyun'];m.read=[4];
   expect(get(m).filter(a=>a.id==='b07').map(a=>a.kind)).toEqual(['heard','seen']);
   m.residents.push('sol');
   expect(get(m).filter(a=>a.id==='b07').map(a=>a.kind)).toEqual(['heard','seen','sure']);
 });
 it('N04 끈 기능의 칸을 숨기고 저장한 증거는 다시 켰을 때 보존한다',()=>{
   const m=emptyVillage();m.book.b08={heard:'tune:soijak',seen:'learn:soijak',sure:'carry:soijak>daeijak'};
   expect(bookHtml(m,{...all,tunes:false})).not.toContain(BOOK_ITEMS.b08.title);
   expect(bookHtml(m,all)).toContain('다 채움');
   expect(bookHtml(m,{...all,book:false})).toBe('');
   expect(bookHtml(emptyVillage(),all)).not.toContain('다 채움');
   expect(bookSlots('b01',{book:true,asks:true})).toEqual(['seen','sure']);
   expect(bookSlots('b02',{...all,asks:false})).not.toContain('heard');
   expect(bookSlots('b02',{...all,doyun:false})).toContain('heard');
   expect(bookSlots('b02',{...all,doyun:false,haneul:false})).not.toContain('heard');
   expect(bookSlots('b04',{book:true,board:true})).toEqual([]);
   expect(bookSlots('b04',{book:true,asks:true})).toEqual(['seen','sure']);
   expect(bookSlots('b04',{...all,doyun:false})).toEqual(['heard']);
   expect(bookSlots('b05',{book:true,board:true,musicAvailable:false})).toEqual([]);
   expect(bookSlots('b07',{...all,tides:false})).toEqual([]);
   expect(bookSlots('b07',{...all,residentComparison:false})).toEqual(['heard','seen']);
   expect(bookSlots('b03',all,[])).toEqual(['heard']);

 });
 it('등대 관찰, 오답, 가락 전달은 독립해 인정하고 음악 구역 바깥의 힌트 도장은 제외한다',()=>{
   const m=emptyVillage();m.lamp={observed:true,method:'color'};m.asks.haneul={state:'accepted',revision:1};
   m.tunes={heard:['soijak'],learned:['soijak'],carried:['soijak>daeijak']};
   const q=get(m,{},true,all,['village-hint-music']);
   expect(q.find(a=>a.id==='b04'&&a.kind==='sure')?.source).toBe('lamp:color');
   expect(q.find(a=>a.id==='b05'&&a.kind==='seen')).toBeUndefined();
   expect(q.find(a=>a.id==='b02'&&a.kind==='sure')?.source).toBe('quiz');
   expect(q.find(a=>a.id==='b08'&&a.kind==='sure')?.source).toBe('carry:soijak>daeijak');
   expect(q.find(a=>a.id==='b01'&&a.kind==='sure')).toBeUndefined();
 });
});
