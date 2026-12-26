import { describe, expect, it } from 'vitest';
import { applySeungbong, defaultSeungbong, type SeungbongMemory, type SoundRecipe } from './memory';
import { replyStatus, stageSeconds, visitStatus, type PendingReply, type PendingVisit } from './pending';

const recipe: SoundRecipe = { audioVersion: 1, seed: 1, site: 'N', focus: 'sea', seaPct: 50, tide: 'mid', levelMm: 0, minuteOfDay: 0, weather: 'clear' };
function waiting() {
  const m = defaultSeungbong();
  return applySeungbong(m, m, {type:'save', recipe}).memory;
}
function phase(m:SeungbongMemory,next:'away'|'ready'|'answered',bellBeat?:13|14|15) {
  const result=applySeungbong(m,m,{type:'phase',phase:next,id:'sb1',soundRevision:1,bellBeat});
  expect(result.status).toBe('saved');return result.memory;
}
const away:PendingVisit={generation:0, action:{type:'phase',phase:'away',id:'sb1',soundRevision:1}};
const ready:PendingVisit={...away, action:{...away.action,phase:'ready'}};
const reply:PendingReply={generation:0,id:'sb1',soundRevision:1,beat:14};
describe('실제 여행·답례 결과의 안전한 재저장',()=>{
  it('출항 실패는 waiting, 귀항 실패는 away인 원본 카드에서 독립 재시도한다',()=>{
    const w=waiting(),a=phase(w,'away'),r=phase(a,'ready');
    expect(visitStatus(away,w)).toBe('waiting');
    expect(visitStatus(away,a)).toBe('applied');
    expect(visitStatus(away,r)).toBe('applied');
    expect(visitStatus(ready,w)).toBe('obsolete');
    expect(visitStatus(ready,a)).toBe('waiting');
    expect(visitStatus(ready,r)).toBe('applied');
  });
  it('활성 카드 변경, 소리 개정 또는 세대가 바뀌면 같은 ID도 재시도하지 않는다',()=>{
    const m=waiting();
    const two=applySeungbong(m,m,{type:'save',recipe}).memory;
    const other=applySeungbong(two,two,{type:'activate',id:'sb2'}).memory;
    expect(other.activeCardId).toBe('sb2');
    expect(visitStatus(away,other)).toBe('obsolete');
    expect(visitStatus(away,{...m,generation:1})).toBe('obsolete');
    expect(visitStatus(away,{...m,cards:m.cards.map(c=>({...c,soundRevision:2}))})).toBe('obsolete');
    const cosmetic=applySeungbong(m,m,{type:'edit',id:'sb1',revision:1,handle:'wave'}).memory;
    expect(visitStatus(away,cosmetic)).toBe('waiting');
  });
  it('답례는 ready 원본에만 재시도하고 실제 박 일치 여부를 확인한다',()=>{
    const w=waiting(),r=phase(phase(w,'away'),'ready');
    expect(replyStatus(reply,w)).toBe('obsolete');
    expect(replyStatus(reply,r)).toBe('waiting');
    expect(replyStatus(reply,phase(r,'answered',14))).toBe('applied');
    expect(replyStatus(reply,phase(r,'answered',15))).toBe('obsolete');
    expect(replyStatus(reply,{...r,generation:1})).toBe('obsolete');
    expect(replyStatus(reply,{...r,activeCardId:null})).toBe('obsolete');
  });
  it('무대 0.40초 누적 중 정지, 가림, 비정상 프레임은 초기화한다',()=>{
    let n=0;
    for(let i=0;i<8;i++)n=stageSeconds(n,.05,true);
    expect(n).toBeCloseTo(.4);
    for(const dt of [0,-.1,.251,NaN,Infinity])expect(stageSeconds(n,dt,true)).toBe(0);
    expect(stageSeconds(n,.1,false)).toBe(0);
    expect(stageSeconds(.95,.2,true)).toBe(1);
  });
});
