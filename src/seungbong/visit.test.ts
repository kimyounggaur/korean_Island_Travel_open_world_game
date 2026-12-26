import { describe, expect, it } from 'vitest';
import { applySeungbong, defaultSeungbong, type SeungbongMemory } from './memory';
import { SeungbongVisitMachine, type SeungbongVisitFrame } from './visit';

function waiting(): SeungbongMemory {
  const m = defaultSeungbong();
  return applySeungbong(m, m, { type: 'save', recipe: {
    audioVersion: 1, seed: 1, site: 'N', focus: 'sea', seaPct: 50, tide: 'mid', levelMm: 0, minuteOfDay: 0, weather: 'clear',
  } }).memory;
}
const berth = { pierId: 'seungbong-pier', boat: { x: 0, z: 0 } };
const frame = (x: number, fields: Partial<SeungbongVisitFrame> = {}): SeungbongVisitFrame =>
  ({ x, z: 0, dt: .25, moving: true, blocked: false, ground: false, inReturnSite: false, pierId: null, mode: 'boat', ...fields });
function departed(): SeungbongMemory {
  const m = waiting();
  return applySeungbong(m, m, { type: 'phase', id:'sb1', soundRevision:1, phase:'away' }).memory;
}
describe('정상 승하선 뒤 연속 실제 이동', () => {
  it('65m와 마지막 한 프레임은 누적 대상이 아니며 2초를 채운 뒤 한 번만 요청한다', () => {
    const v = new SeungbongVisitMachine(), m = waiting();
    v.act('board', berth, null, m);
    for(let x = 5; x <= 65; x += 5) expect(v.tick(frame(x),m)).toBeNull();
    expect(v.tick(frame(70),m)).toBeNull();
    for(let x = 75; x <= 105; x += 5) expect(v.tick(frame(x),m)).toBeNull();
    expect(v.tick(frame(110),m)).toEqual({ type:'phase', id:'sb1', soundRevision:1, phase:'away' });
    expect(v.tick(frame(115),m)).toBeNull();
  });
  it('중단과 비정상 위치 이동으로 출항하지 못하며 잘못된 선석도 제외한다', () => {
    const m = waiting(), v = new SeungbongVisitMachine();
    v.act('board',{...berth,pierId:'ijak-pier'},null,m);
    for(let x=5;x<=150;x+=5) expect(v.tick(frame(x),m)).toBeNull();
    v.act('board',berth,null,m);
    expect(v.tick(frame(66),m)).toBeNull();
    for(let x=71;x<=150;x+=5) expect(v.tick(frame(x),m)).toBeNull();
    v.act('board',berth,null,m);
    for(let x=5;x<=100;x+=5) expect(v.tick(frame(x),m)).toBeNull();
    v.pause();
    for(let x=105;x<=135;x+=5) expect(v.tick(frame(x),m)).toBeNull();
    expect(v.tick(frame(140),m)).toMatchObject({phase:'away'});
  });
  it('돌아온 뒤 N/M의 마른 땅에서 0.40초 연속되어야 하며 다른 섬·물걷기는 인정하지 않는다', () => {
    const v = new SeungbongVisitMachine(), m = departed();
    const land = { mode:'walk', pierId:'seungbong-pier', ground:true, inReturnSite:true, moving:false } as const;
    v.act('land',null,'ijak-pier',m);
    expect(v.tick(frame(0,land),m)).toBeNull();
    expect(v.tick(frame(0,land),m)).toBeNull();
    v.act('land',null,'seungbong-pier',m);
    expect(v.tick(frame(0,{...land,ground:false}),m)).toBeNull();
    expect(v.tick(frame(0,{...land,dt:.20}),m)).toBeNull();
    expect(v.tick(frame(0,{...land,dt:.19}),m)).toBeNull();
    expect(v.tick(frame(0,{...land,dt:.01}),m)).toMatchObject({phase:'ready'});
    expect(v.tick(frame(0,land),m)).toBeNull();
  });
  it('활성 장·소리 개정·세대 전환은 이전 후보를 버린다', () => {
    const v = new SeungbongVisitMachine(), m = waiting();
    v.act('board',berth,null,m);
    for (let x=5;x<=100;x+=5) expect(v.tick(frame(x),m)).toBeNull();
    const newGeneration = {...m,generation:1};
    expect(v.tick(frame(105),newGeneration)).toBeNull();
    for (let x=110;x<=150;x+=5) expect(v.tick(frame(x),m)).toBeNull();
  });
});
