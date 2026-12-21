import { readFileSync } from 'node:fs';
import { describe,expect,it,vi } from 'vitest';
import type { ChainRecord } from '../journal/record-box';
import { chainHistory, chainLowReady, chainText } from './chain';
import { carryingTimeline, ISLAND_TUNES, tuneIds, tuneMatch } from './tunes';
import { validateDraft } from '../ijak/greeting';
import { Heightfield,decodeU16,type HeightfieldMeta } from '../world/heightfield';
import { type Places,toGamePlaces,isNoLanding } from '../world/places';
import { makeHarbor } from '../world/harbor';
import { surfaceHeight } from '../render/coastal-grid';
import { buildPierSites } from '../world/pier-plan';
import { buildIjakLayout } from '../ijak/layout';
import { buildSoijakLayout } from '../soijak/layout';
import { buildLoopSpots } from '../ijak/spots';
import { SoijakScene } from '../render/soijak-scene';
import { PROTOTYPE_MODEL } from '../tide/model';
import { soijakPaper, soijakTune, seungPaper, seungTune, type StoryPlacement } from './story-places';
import type { ObsSpot } from '../photo/flow';

describe('세 섬 이야기',()=>{
  it('두 번째 쪽지를 먼저 만난 사람과 높은 물, 배 위에서는 끝나지 않는다',()=>{
    for(const state of ['hidden','first','second','awaitDaeijak','returned'] as ChainRecord['state'][])
      expect(chainLowReady(state,true,9,-1,-.9,false)).toBe(false);
    expect(chainLowReady('observe',true,9,-.89,-.9,false)).toBe(false);
    expect(chainLowReady('observe',true,12,-.9,-.9,false)).toBe(true);
    expect(chainLowReady('observe',true,12.001,-.9,-.9,false)).toBe(false);
    expect(chainLowReady('observe',false,8,-1,-.9,false)).toBe(false);
    expect(chainLowReady('observe',true,8,-1,-.9,true)).toBe(false);
    expect(chainText('first')).toContain('민트빛 지붕');
  });
  it('세 원곡과 답곡의 간격·음판·여섯 방향을 검사한다',()=>{
    for(const from of tuneIds){
      const a=ISLAND_TUNES[from];
      expect(validateDraft(a.song)).not.toBeNull();expect(validateDraft(a.reply)).not.toBeNull();
      expect(tuneMatch(a.song,a.song.keys.slice(0,2))).toBe('partial');
      expect(tuneMatch(a.song,a.song.keys)).toBe('complete');
      expect(tuneMatch(a.song,[5,5,5])).toBe('wrong');
      for(const to of tuneIds.filter(x=>x!==from)){
        const t=carryingTimeline(from,to);expect(t.reply[0].freq).toBeLessThan(500);expect(t.replyAt).toBeGreaterThan(t.song.at(-1)!.startMs);
      }
    }
    expect(carryingTimeline('soijak','daeijak').replyAt).toBe(1810);
    expect(carryingTimeline('soijak','daeijak').end).toBe(2950);
  });
  it('현재 지형에서 화실, 승봉 내륙 말뚝, 소리판 자리를 검사한다',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
    const raw=readFileSync('public/terrain/ijak.u16');
    const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2),meta.hmin,meta.hmax));
    const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
    const h=(x:number,z:number)=>hf.heightAt(x,z),harbor=makeHarbor(gp,h);
    const ground=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
    const highWater=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((s,t)=>s+Math.abs(t.amp),0);
    const blockedGround=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
    const sites=buildPierSites(gp.piers,ground,harbor.heightAt,{limit:meta.size*.47,highWater,blockedGround,harborPathBlocked:harbor.boatPathBlocked});
    const layout=buildIjakLayout(sites.find(s=>s.id==='ijak-pier')!,ground,highWater,blockedGround,harbor.walkGate,harbor.heightAt)!;
    const soijak=buildSoijakLayout(sites.find(s=>s.id==='soijak-pier')!,ground,highWater,blockedGround,harbor.walkGate,harbor.heightAt)!;
    const ink={fillRect(){},strokeRect(){},beginPath(){},lineTo(){},moveTo(){},closePath(){},fill(){},stroke(){},quadraticCurveTo(){},fillText(){}};
    vi.stubGlobal('document',{createElement:()=>({getContext:()=>ink})});
    const scene=new SoijakScene(soijak,ground,{highWater,blocked:blockedGround,gate:harbor.walkGate,waterGround:harbor.heightAt});vi.unstubAllGlobals();
    try{
      const vp={...gp.viewpoints!.find(s=>s.id==='seungbong-beach')!,type:'post'} as ObsSpot;
      const d:StoryPlacement={layout,soijak,studio:scene.spots.studio,viewpoints:[vp],ground,waterGround:harbor.heightAt,highWater,blockedGround,gate:(x,z,a,b)=>harbor.walkGate(x,z,a,b)==='ok'&&scene.walkGate(x,z,a,b)!=='wall',sites,boards:buildLoopSpots(layout,sites,ground,highWater,blockedGround,harbor.heightAt).boards,seungShelter:gp.shelters?.find(s=>s.id==='seungbong-sh')};
      const first=soijakPaper(d),second=seungPaper(d,vp),so=soijakTune(d,first),se=seungTune(d);
      console.log('village verified candidates',JSON.stringify({first,second,so,se}));
      expect(first).not.toBeNull();expect(second).not.toBeNull();expect(so).not.toBeNull();expect(se).not.toBeNull();
      expect(Math.hypot(second!.x-vp.x,second!.z-vp.z)+2.5).toBeLessThanOrEqual(12.01);
      for(const p of [first!,second!,so!,se!])expect(p.y).toBeGreaterThan(highWater);
      expect(seungPaper({...d,highWater:1000},vp)).toBeNull();
    }finally{scene.dispose();}
  },30000);
});

it('keeps prior clues without revealing the last note or an unread high-water variant',()=>{
  expect(chainHistory({state:'hidden'},false)).toBe('');
  const first=chainHistory({state:'first'},false);
  expect(first).toContain(chainText('first'));
  expect(first).not.toContain(chainText('second'));
  const low=chainHistory({state:'returned'},false);
  expect(low).not.toContain(chainText('observe'));
  expect(low).not.toContain('다음 자리는 제가 더 찾아볼게요');
  const both=chainHistory({state:'returned',readHigh:true},true);
  expect(both).toContain(chainText('observe'));
  expect(both).toContain('다음 자리는 제가 더 찾아볼게요');
});
