import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import type {ActorSnapshot,SeungbongActorId} from '../seungbong/residents';
import {RESIDENT_MODEL,residentClip} from './seungbong-resident-rig';
const actor=(id:SeungbongActorId,extra:Partial<ActorSnapshot>={}):ActorSnapshot=>({id,name:id,pose:'welcome',phase:'idle',phaseTime:0,
  point:{x:0,y:0,z:0},visible:true,walking:false,yaw:0,earPulse:0,...extra});
describe('개별 주민 리그의 실제 런타임 파일',()=>{
  it('5개의 독립 GLB가 실제 스킨, 뼈와 모션 채널을 포함한다',()=>{
    for(const filename of Object.values(RESIDENT_MODEL)){
      const bytes=readFileSync('public/models/seungbong/'+filename);
      expect(bytes.toString('utf8',0,4)).toBe('glTF');
      const len=bytes.readUInt32LE(12),gltf=JSON.parse(bytes.subarray(20,20+len).toString());
      expect(gltf.skins).toHaveLength(1);expect(gltf.skins[0].joints.length).toBeGreaterThanOrEqual(15);
      expect(gltf.animations.find((a:{name:string})=>a.name==='idle').channels.length).toBeGreaterThan(10);
      expect(gltf.animations.find((a:{name:string})=>a.name==='walk').channels.length).toBeGreaterThan(10);
      expect(gltf.meshes.some((m:{primitives:{attributes:Record<string,unknown>}[]})=>m.primitives.some(p=>p.attributes.JOINTS_0!==undefined&&p.attributes.WEIGHTS_0!==undefined))).toBe(true);
    }
  });
  it('행동·교류·저동작에 맞는 독립 모션을 선택한다',()=>{
    expect(residentClip(actor('baram',{walking:true}))).toBe('walk');
    expect(residentClip(actor('baram',{pose:'practice'}))).toBe('play_alternating');
    expect(residentClip(actor('haesol',{pose:'carve'}))).toBe('hold_sample');
    expect(residentClip(actor('yeoul',{pose:'notebook'}))).toBe('open_notebook');
    expect(residentClip(actor('haesol',{phase:'notice'}))).toBe('greet');
    expect(residentClip(actor('yeoul',{phase:'interact'}))).toBe('speak');
    expect(residentClip(actor('gureum',{pose:'sleep'}))).toBe('curl');
    expect(residentClip(actor('morae',{pose:'sit'}))).toBe('yield');
  });
});
