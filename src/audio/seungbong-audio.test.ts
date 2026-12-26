import {describe,it,expect} from 'vitest';
import {GameAudio,type CtxLike,type SrcLike,type GainLike} from './audio';
import {makeRecipe} from '../seungbong/listen';
import {MARIMBA_SCORE,bellNote} from '../seungbong/score';
function fake(){
  let state='running',time=1;
  const log:{sources:(SrcLike&{stopped:boolean;detached:boolean;when?:number})[];gains: GainLike[]}={sources:[],gains:[]};
  const gain=():GainLike => {
    const g:GainLike={gain:{value:0,setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;},linearRampToValueAtTime(v){this.value=v;},exponentialRampToValueAtTime(v){this.value=v;}},connect(){},disconnect(){}};
    log.gains.push(g);return g;
  };
  const ctx:CtxLike={
    get state(){return state},get currentTime(){return time},sampleRate:8000,destination:{},
    createGain:gain,createOscillator:()=>{throw new Error('SB must not need oscillators')},
    createBuffer:(ch,len)=> {const a=new Float32Array(len);return {getChannelData(){expect(ch).toBe(1);return a}}},
    createBufferSource:()=>{
      const src:SrcLike&{stopped:boolean;detached:boolean;when?:number}={buffer:null,loop:false,stopped:false,detached:false,connect(){},start(t){this.when=t},stop(){this.stopped=true;},disconnect(){this.detached=true;}};
      log.sources.push(src);return src;
    },
    createBiquadFilter:()=>({type:'',frequency:{value:0},connect(){}}),
    async resume(){state='running'},async suspend(){state='suspended'},
  };
  return {ctx,log,advance(t:number){time+=t}};
}
const recipe=makeRecipe({site:'N',focus:'pebble',seaPct:63,level:2.67,minuteOfDay:1005,seed:3713,weather:'clear'})!;
describe('shared GameAudio Seungbong channel',()=>{
  it('Q23: no gesture or muted startup creates no Seungbong audio buffer; once unlocked one owner',()=>{
    const {ctx,log}=fake(); const a=new GameAudio(true,()=>ctx);
    expect(a.playSeungbongRecipe(recipe)).toBe(false);
    expect(log.sources).toHaveLength(0);
    a.unlock(); expect(log.sources).toHaveLength(1);
    expect(a.setSeungbongAmbience(65,1)).toBe(true);
    expect(a.seungbongVoiceCount).toBe(2);
    expect(log.sources).toHaveLength(3);
    expect(a.playSeungbongRecipe(recipe,true)).toBe(true);
    expect(log.sources[1].stopped&&log.sources[1].detached).toBe(true);
    expect(log.sources[2].stopped&&log.sources[2].detached).toBe(true);
    expect(a.seungbongVoiceCount).toBe(1);
    expect(log.sources).toHaveLength(4);
    a.setSeungbongAmbience(0,1);
    expect(a.seungbongVoiceCount).toBe(1);
    a.setEnabled(false);
    expect(a.seungbongVoiceCount).toBe(0);
    expect(a.playSeungbongRecipe(recipe)).toBe(false);
    expect(log.sources).toHaveLength(4);
  });
  it('Q25/40: cancelling a reserved bell detaches it without disturbing marimba; hidden clears all',()=>{
    const {ctx,log,advance}=fake();const a=new GameAudio(true,()=>ctx);a.unlock();
    a.playSeungbongRecipe(recipe,true);
    expect(a.playSeungbongNotes([{...MARIMBA_SCORE[0],delay:0}])).toBe(true);
    advance(8.09);
    expect(a.playSeungbongNotes([bellNote(13,.035)])).toBe(true);
    const pending=log.sources.at(-1)!;
    expect(pending.when).toBeCloseTo(9.125);
    a.cancelSeungbongBell();
    expect(pending.stopped).toBe(true);
    expect(pending.detached).toBe(true);
    expect(a.seungbongVoiceCount).toBe(1);
    a.setHidden(true);
    expect(a.seungbongVoiceCount).toBe(0);
    a.setHidden(false);
    expect(a.seungbongVoiceCount).toBe(0);
  });
});
