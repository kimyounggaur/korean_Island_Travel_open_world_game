import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaySession } from '../play/session';
import { PROTOTYPE_MODEL } from '../tide/model';
import { MooringController, type MooringEvent } from './mooring-controller';
import type { mountHands } from './mooring-panel';
import { MOORING_T as T } from './texts';

const {mount} = vi.hoisted(()=>({mount:vi.fn<typeof mountHands>()}));
vi.mock('./mooring-panel',()=>({mountHands:mount}));

// Only the host dialog is needed for module races. Real focus and captured
// touch gestures are checked in tests/e2e/hand-mooring.spec.ts.
class Shell extends EventTarget {
  open=false;
  dataset:Record<string,string>={};
  onclick?:()=>void;
  setAttribute(){}
  append(){}
  focus(){}
  showModal(){this.open=true;}
  close(){this.open=false;}
  remove(){}
}
function setup(pierId='ijak-pier') {
  const nodes:Shell[]=[];
  vi.stubGlobal('HTMLElement',Shell);
  vi.stubGlobal('document',{
    body:new Shell(), activeElement:null, querySelector:()=>null, getElementById:()=>null,
    createElement:()=>{const node=new Shell(); nodes.push(node); return node;},
  });
  const berth={pierId,enabled:true};
  const play={
    mode:'walk',walkSupport:{kind:'deck',pierId},mooring:{berth,landedAt:1},
    uiLock:false,warnOn:false,missedOpen:false,reason:'ready',
    pierAssessment(){return {berth,reason:this.reason};},
  };
  const clock={t:1,skipping:false};
  const events:MooringEvent[]=[],toast=vi.fn(),dispose=vi.fn(),resume=vi.fn();
  const hands=new MooringController({
    clock, model:PROTOTYPE_MODEL, play:()=>play as unknown as PlaySession,
    calm:()=>true, quick:()=>true, doyunVisible:()=>true, toast,
    syncLocks:()=>{play.uiLock=hands.isOpen;},
    finish:event=>{events.push(event);},
  });
  mount.mockReturnValue(dispose);
  const dialog=()=>nodes.find(n=>n.open);
  return {hands,play,clock,events,toast,dispose,resume,dialog};
}
afterEach(()=>{vi.unstubAllGlobals();mount.mockReset();});

describe('손 화면의 잠금과 정박의 수명',()=>{
  it('R01 · 지원 선석, 같은 상판, 실제 하선과 다른 잠금을 다시 검사한다',()=>{
    const {hands,play,clock}=setup();
    for (const [field,value] of [
      ['uiLock',true],['warnOn',true],['missedOpen',true],['mode','boat'],
    ] as const) {
      const prior=play[field];
      Object.assign(play,{[field]:value});
      expect(hands.land()).toBe(false);
      Object.assign(play,{[field]:prior});
    }
    clock.skipping=true;
    expect(hands.land()).toBe(false);
    clock.skipping=false;
    play.walkSupport.pierId='other';
    expect(hands.land()).toBe(false);
    play.walkSupport.pierId='ijak-pier';
    play.mooring.berth.enabled=false;
    expect(hands.land()).toBe(false);
    expect(setup('unsupported').hands.land()).toBe(false);
    expect(mount).not.toHaveBeenCalled();
  });
  it('R02–03 · 그림이 늦게 도착하면 이미 닫힌 창의 콜백을 버리고 첫 복귀 프레임을 멈춘다',async()=>{
    const {hands,dialog,events,play}=setup();
    expect(hands.land()).toBe(true);
    const first=dialog()!;
    expect(first.dataset.step).toBe('loading');
    expect(hands.pauseFrame()).toBe(true);
    first.close();
    (first as unknown as HTMLDialogElement).onclose?.call(first as unknown as HTMLDialogElement,new Event('close'));
    expect(hands.pauseFrame()).toBe(true);
    expect(hands.pauseFrame()).toBe(false);
    expect(hands.land()).toBe(false);
    expect(events).toEqual([expect.objectContaining({mooringId:1,method:'default',slack:null})]);
    play.mooring={...play.mooring};
    expect(hands.land()).toBe(true);
    await vi.dynamicImportSettled();
    expect(mount).toHaveBeenCalledTimes(1);
    const {done}=mount.mock.calls[0][0];
    done('tight');done('generous');
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({mooringId:2,method:'manual',slack:'tight'});
    expect(hands.slack).toBe('tight');
    expect(play.uiLock).toBe(false);
  });
  it('R03 · 상세 그림 준비 실패 시에도 기본 계류만 한 번 적용하고 잠금을 푼다',async()=>{
    const {hands,events,play,dialog}=setup();
    mount.mockImplementationOnce(()=>{throw Error('unavailable');});
    hands.land();
    await vi.dynamicImportSettled();
    expect(events).toEqual([expect.objectContaining({method:'default',slack:null})]);
    expect(dialog()).toBeUndefined();
    expect(play.uiLock).toBe(false);
  });
  it('도윤의 연습을 마치면 원래 정박과 물때를 유지하고 반대편 사다리와 경고에서는 안내를 미룬다',async()=>{
    const {hands,events,play,clock,toast,resume}=setup();
    hands.land();
    await vi.dynamicImportSettled();
    const berth=mount.mock.calls[0][0];
    expect(berth.quick).toBe(true);
    berth.done('tight');
    expect(hands.lesson(resume)).toBe(true);
    await vi.dynamicImportSettled();
    const lesson=mount.mock.calls[1][0];
    expect(lesson).toMatchObject({lesson:true,quick:false});
    lesson.done('lesson');
    expect(events[1]).toEqual({type:'PRACTICE_FINISHED',mentor:'doyun'});
    expect(resume).toHaveBeenCalledTimes(1);
    expect(hands.slack).toBe('tight');
    toast.mockClear();
    clock.t=13;
    play.reason='align';hands.tick();
    expect(hands.slack).toBe('generous');
    play.reason='shallow';play.warnOn=true;hands.tick();
    expect(toast).not.toHaveBeenCalled();
    play.warnOn=false;hands.tick();hands.tick();
    expect(toast).toHaveBeenCalledExactlyOnceWith(T.doyun);
  });
  it('연습 선착장과 도윤 연습 취소는 본편 계류 기록을 남기지 않는다',async()=>{
    const {hands,events,resume,dispose,dialog}=setup('practice-pier');
    hands.land();
    await vi.dynamicImportSettled();
    const {quick,done}=mount.mock.calls[0][0];
    expect(quick).toBe(false);
    done('generous');
    expect(events).toEqual([{type:'PRACTICE_FINISHED',mentor:'training'}]);
    expect(hands.slack).toBe('generous');
    hands.lesson(resume);
    await vi.dynamicImportSettled();
    const lesson=mount.mock.calls[1][0];
    hands.reset();
    lesson.done('lesson');
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeUndefined();
    expect(hands.slack).toBeNull();
    expect(events).toHaveLength(1);
    expect(resume).not.toHaveBeenCalled();
  });
});
