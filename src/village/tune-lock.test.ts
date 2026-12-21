import {afterEach, expect, it, vi} from 'vitest';
import {Scene} from 'three';
import type {GameAudio} from '../audio/audio';
import type {IjakLayout} from '../ijak/layout';
import {Journal} from '../journal/journal';
import {StampBook} from '../journal/stamps';
import {MemoryStore} from '../journal/store';
import type {PlaySession} from '../play/session';
import {SoijakController} from '../soijak/controller';
import {VILLAGE_COPY} from '../ui/texts';
import {TunesController} from './tunes';

// Capture the actual callbacks handed to each panel. The game clocks, controllers,
// playback state and journal run normally. Terrain and rendering are covered separately.
const ui=vi.hoisted(()=>({
  letter:()=>{}, open:()=>{}, buttons:new Map<string,()=>void>(),
  action:{hidden:true,textContent:'',remove(){}},
}));
vi.mock('../ui/soijak-panel',()=>({
  SoijakPanel:class {
    constructor(d:{playLetter:()=>void}){ui.letter=d.playLetter;}
    refresh(){} dispose(){}
  },
}));
vi.mock('./story-places',()=>({
  soijakPaper:()=>null,
  soijakTune:()=>({x:10,y:3,z:0,yaw:0}),
  seungTune:()=>({x:20,y:3,z:0,yaw:0}),
}));
vi.mock('./story-panel',()=>({
  storyAction:(_id:string,_label:string,onClick:()=>void)=>{ui.open=onClick;return ui.action;},
  positionStoryAction:()=>{},
  storyDialog:()=>({
    open:false,showModal(){this.open=true;},close(){this.open=false;},
    addEventListener(){},setAttribute(){},replaceChildren(){},querySelector(){return null;},append(){},remove(){},
  }),
  button:(label:string,run:()=>void)=>{ui.buttons.set(label,run);return {dataset:{}};},
  heading:(textContent:string)=>({textContent}),paragraph:()=>({setAttribute(){}}),
}));

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();ui.buttons.clear();});

async function setup(){
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']});
  vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>setTimeout(()=>cb(performance.now()),10));
  vi.stubGlobal('cancelAnimationFrame',clearTimeout);
  vi.stubGlobal('document',{hidden:false,addEventListener(){},removeEventListener(){},
    createElement:()=>({append(){},setAttribute(){}})});
  const store=new MemoryStore(), journal=new Journal(store,new StampBook(),()=>{});
  await journal.init();
  for(const type of ['hearTune','learnTune'] as const)
    expect((await journal.updateVillage({type,id:'daeijak'})).ok).toBe(true);
  const audio={playSoijakPhrase:vi.fn(()=>true),cancelSoijak:vi.fn(),playGreeting:vi.fn(()=>true),cancelGreeting:vi.fn()};
  const soijak=new SoijakController({
    journal,audio,features:{mail:true,music:true},otherMusic:():boolean=>tunes.isOpen,
    scene:{setMailbox(){},setExhibit(){},group:{removeFromParent(){}},dispose(){}},
  } as unknown as ConstructorParameters<typeof SoijakController>[0]);
  const tunes=new TunesController({
    journal,scene:new Scene(),enabled:true,audio:audio as unknown as GameAudio,
    layout:{zones:{music:{x:0,y:3,z:0}}} as IjakLayout,soijak:null,
    sites:[],viewpoints:[],ground:()=>3,waterGround:()=>3,highWater:1,blockedGround:()=>false,gate:()=>true,
    busyMusic:()=>soijak.busyMusic,clock:()=>'12:00',hour:()=>12,release(){},toast(){},syncLocks(){},
  });
  const player={mode:'walk',at:{x:10,z:0},walkSupport:{kind:'ground',y:3},lv:1,evalAct:()=>null};
  function tick(){tunes.tick(player as unknown as PlaySession,.1,false);}
  function switchRegion(){
    // Same order as resetLoop() then SoijakController.reset() at a region change.
    tunes.reset();soijak.reset();
    expect(ui.action.hidden).toBe(true);
    player.at.x=1000;tick();
  }
  async function revisit(){
    await vi.advanceTimersByTimeAsync(12000);
    player.at.x=10;tick();
    expect(tunes.isOpen).toBe(false);
    expect(tunes.isPlaying).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const saved=new Journal(store,new StampBook(),()=>{});await saved.init();
    for(const j of [journal,saved]){
      expect(j.villageMemory.tunes).toEqual({heard:['daeijak'],learned:['daeijak'],carried:[]});
      expect(j.stamps.all().filter(s=>s.id.startsWith('village-tune-'))).toEqual([]);
    }
  }
  tick();expect(ui.action.hidden).toBe(false);
  ui.letter();expect(audio.playSoijakPhrase).toHaveBeenCalledWith('reply');
  expect(soijak.busyMusic).toBe(true);
  ui.open();ui.open();
  await vi.advanceTimersByTimeAsync(5999);tick();
  expect(tunes.isOpen).toBe(false);
  expect(audio.playGreeting).not.toHaveBeenCalled();
  return {tunes,soijak,audio,tick,switchRegion,revisit};
}

it('M04 · 편지 음악이 끝나기 직전에 권역을 바꾸면 대기 중인 전하기가 돌아와도 열리지 않는다',async()=>{
  const {tunes,soijak,audio,switchRegion,revisit}=await setup();
  try{
    switchRegion();
    expect(audio.cancelSoijak).toHaveBeenCalled();
    expect(soijak.busyMusic).toBe(false);
    await revisit();
    expect(audio.playSoijakPhrase).toHaveBeenCalledTimes(1);
    expect(audio.playGreeting).not.toHaveBeenCalled();
  }finally{tunes.dispose();soijak.dispose();}
});

it('M04 · 같은 자리에서 편지가 끝나면 전하기를 열고 답곡 중 권역 변경 시 재생과 수여를 취소한다',async()=>{
  const {tunes,soijak,audio,tick,switchRegion,revisit}=await setup();
  try{
    await vi.advanceTimersByTimeAsync(1);tick();
    expect(soijak.busyMusic).toBe(false);
    expect(tunes.isOpen).toBe(true);
    const copy=VILLAGE_COPY.tunes;
    ui.buttons.get(copy.text31)!();
    ui.buttons.get(copy.text02+copy.text25)!();
    ui.letter();
    expect(audio.playSoijakPhrase).toHaveBeenCalledTimes(1);
    // Cha-yang ends at 1980 ms. The answer starts after the 350 ms rest.
    await vi.advanceTimersByTimeAsync(2329);
    expect(audio.playGreeting).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(audio.playGreeting).toHaveBeenLastCalledWith(expect.any(Array),'accordion',0);
    expect(tunes.isPlaying).toBe(true);
    switchRegion();
    expect(audio.cancelGreeting).toHaveBeenCalledTimes(1);
    await revisit();
    expect(audio.playGreeting).toHaveBeenCalledTimes(2);
  }finally{tunes.dispose();soijak.dispose();}
});
