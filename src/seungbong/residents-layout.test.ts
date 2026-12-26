import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {surfaceHeight} from '../render/coastal-grid';
import {buildPierSites} from '../world/pier-plan';
import {decodeU16,Heightfield,type HeightfieldMeta} from '../world/heightfield';
import {isNoLanding,toGamePlaces,type Places} from '../world/places';
import {makeHarbor} from '../world/harbor';
import {PROTOTYPE_MODEL} from '../tide';
import {buildSeungbongLayout,isSeungbongActorPoint} from './layout';
import {makeSeungbongActorAnchors} from './residents';
describe('승봉도 실제 지형의 주민 배치',()=>{
  it('every character has dry fallback and verified stage or terrain anchoring',()=>{
    const meta=JSON.parse(readFileSync('public/terrain/ijak.json','utf8')) as HeightfieldMeta;
    const raw=readFileSync('public/terrain/ijak.u16');
    const hf=new Heightfield(meta,decodeU16(new Uint16Array(raw.buffer,raw.byteOffset,raw.byteLength/2),meta.hmin,meta.hmax));
    const gp=toGamePlaces(JSON.parse(readFileSync('public/terrain/ijak.places.json','utf8')) as Places,meta.scale);
    const h=(x:number,z:number)=>hf.heightAt(x,z);
    const harbor=makeHarbor(gp,h);
    const ground=(x:number,z:number)=>Math.max(surfaceHeight(h,hf.size,hf.size/(hf.n-1),x,z),harbor.raisedAt(x,z));
    const high=PROTOTYPE_MODEL.z0+PROTOTYPE_MODEL.terms.reduce((sum,t)=>sum+Math.abs(t.amp),0);
    const blocked=(x:number,z:number)=>isNoLanding(gp.noLanding,x,z)||harbor.keepOut(x,z);
    const site=buildPierSites(gp.piers,ground,harbor.heightAt,{limit:meta.size*.47,highWater:high,blockedGround:blocked,harborPathBlocked:harbor.boatPathBlocked}).find(s=>s.id==='seungbong-pier')!;
    const layout=buildSeungbongLayout(site,ground,high,blocked,harbor.walkGate,harbor.heightAt)!;
    const anchors=makeSeungbongActorAnchors(layout,ground);
    for(const id of ['baram','haesol','yeoul','morae','gureum'] as const){
      expect(Object.keys(anchors[id]??{}).length).toBeGreaterThan(0);
      for(const[zone,pt]of Object.entries(anchors[id]??{})){
        expect(pt.y).toBeGreaterThanOrEqual(layout.dryFloor);
        if(zone==='stage'&&layout.fixtures.stage){
          const f=layout.fixtures.stage;
          expect(pt.y).toBeCloseTo(f.y+.16);
          expect(Math.abs(pt.x-f.x)).toBeLessThan(f.width/2);
          expect(Math.abs(pt.z-f.z)).toBeLessThan(f.depth/2);
        }else expect(isSeungbongActorPoint(layout,pt.x,pt.z)).toBe(true);
      }
    }
  },30000);
});
