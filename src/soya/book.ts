import { SOYA_T_TEXT } from '../ui/texts';
/** 소야도 그림도감. 현장 컷의 읽기/쓰기 규칙은 사진·시계와 독립적이다. */
export type { SoyaBook } from './memory';
export const SOYA_MEMORY_KEY = 'soya:memory:v1';
export const MAX_PAGES = 32, MAX_SAMPLES = 8;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = typeof SEASONS[number];
export type Evidence = 'direct' | 'track' | 'trace';
export type TidePhase = 'high' | 'falling' | 'low' | 'rising';
export type Subject = 'shorebird'|'gull'|'heron'|'crab'|'hermit'|'starfish'|'shoal'|'butterfly'|'dragonfly'|'wildflower';
export type SoyaTopic = 'shore'|Subject;
export type SoyaPoint = [number,number];
export type CampItem =
  | {id:'tent'|'chair'|'mat'|'table';kind:'floor';u4:number;v4:number;turn:number}
  | {id:'lantern'|'radio';kind:'socket';parent:'table';socket:'left'|'right'}
  | {id:'binoculars';kind:'gear';mount:'neck'|'tent'}
  | {id:'telescope';kind:'fixed';turn:number};
export interface CampMemory {revision:number;layoutRev:number;items:CampItem[]}
export type GearColor = 'sand'|'leaf'|'sky';
export interface GearMemory {bag:GearColor;cover:GearColor;binoculars:GearColor}
export interface StarMemory {id:'toes'|'boat'|'pine';sources: ('paper'|'sky')[]}
export interface SoyaSample {
  sampleId:string;
  subject:Subject; evidence:Evidence; action:string; spot:string|null; pointPx:SoyaPoint|null;
  season:Season; clockMinute:number; heightMm:number; rateMmH:number; phase:TidePhase;
  waterlineY:(number|null)[];
}
export interface SoyaFrame {topic:SoyaTopic;site:string;frameRev:number;terrainRev:string;modelRef:string}
export type SoyaSampleInput = Omit<SoyaSample,'sampleId'> & SoyaFrame;
export interface SoyaPage extends SoyaFrame {
  pageId:string; revision:number; title?:string; first:string; pair:[string,string]|null; pairManual?:boolean; samples:SoyaSample[];
}
export interface SoyaRef {pageId:string;sampleId:string}
export interface SoyaDisplayRef extends SoyaRef {kind:'soya-page';generation:number;epoch:number;frameRev:number}
export interface SoyaMemory {
  key:typeof SOYA_MEMORY_KEY;schema:1;generation:number;epoch:number;version:number;
  nextPage:number;nextSample:number;paper:boolean;season:Season;
  pages:SoyaPage[];board:SoyaRef|null;camp:CampMemory;gear:GearMemory;stars:StarMemory[];
}
export type SoyaSettings = Partial<Pick<SoyaMemory,'paper'|'season'|'camp'|'gear'|'stars'>>;
const clone = <T>(m:T):T => structuredClone(m);
const same = (a:unknown,b:unknown):boolean => JSON.stringify(a)===JSON.stringify(b);
const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v:unknown):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>=0;
const int = (v:unknown,min:number,max:number):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>=min && v<=max;
const key = (v:unknown):v is string => typeof v==='string' && /^[a-z][a-z\d-]{0,79}$/i.test(v);
const id = (v:unknown,prefix:string):v is string => typeof v==='string' && new RegExp('^'+prefix+'[1-9]\\d*$').test(v) && Number.isSafeInteger(Number(v.slice(prefix.length)));
const has = <T extends string>(a:readonly T[],v:unknown):v is T => a.includes(v as T);
const subjects:readonly Subject[]=['shorebird','gull','heron','crab','hermit','starfish','shoal','butterfly','dragonfly','wildflower'];
const directActions:Record<Subject,readonly string[]> = {
  shorebird:['idle','step3','look','peck','preen','retreat','lift','glide','land'],
  gull:['rock','spread','fly','preen','rest'],
  heron:['idle','stand','look','one-leg','lift','step','move','neck'],
  crab:['idle','sidewalk','side-step','sidestep','claw','hide'],
  hermit:['idle','crawl','walk','hide','shell','shell-sway'],
  starfish:['idle','bend','crawl','arm-bend','move'],
  shoal:['idle','swim','turn','school'],
  butterfly:['idle','flutter','land','perch','fold','fly'],
  dragonfly:['idle','hover','flight','fly','glide','dash'],
  wildflower:['idle','sway','bend','bloom'],
};
const trackActions:readonly string[]=['three-toes','sand-groove','groove','footprint','track'];
const traceActions:readonly string[]=['trace','trace-board','board','illustration','guide'];
function isFrame(f:unknown):f is SoyaFrame {
  return object(f) && has(['shore',...subjects],f.topic) && key(f.site) &&
    int(f.frameRev,1,Number.MAX_SAFE_INTEGER) && key(f.terrainRev) && key(f.modelRef);
}
export function validateWaterline(v:unknown):v is SoyaSample['waterlineY'] {
  return Array.isArray(v) && v.length===33 && Array.from(v).every(n=>n===null || int(n,0,719));
}
function validSampleFields(v:unknown, allowMalformedLine=false):v is Omit<SoyaSample,'sampleId'> {
  if (!object(v) || !has(subjects,v.subject) || !has(['direct','track','trace'],v.evidence) || !key(v.action)) return false;
  const actions = v.evidence==='direct' ? directActions[v.subject] : v.evidence==='track' ? trackActions : traceActions;
  if (!actions.includes(v.action)) return false;
  if (v.evidence==='trace') { if (v.spot!==null || v.pointPx!==null) return false; }
  else if (!key(v.spot) || !Array.isArray(v.pointPx) || v.pointPx.length!==2 || !int(v.pointPx[0],0,959) || !int(v.pointPx[1],0,719)) return false;
  return has(SEASONS,v.season) && int(v.clockMinute,0,1439) &&
    int(v.heightMm,-100000,100000) && int(v.rateMmH,-1000000,1000000) &&
    has(['high','falling','low','rising'],v.phase) && (allowMalformedLine || validateWaterline(v.waterlineY));
}
function validCampItem(v:unknown):v is CampItem {
  if (!object(v)) return false;
  switch(v.kind) {
    case 'floor': return has(['tent','chair','mat','table'],v.id) && int(v.u4,-16,16) && int(v.v4,-16,16) && int(v.turn,0,23);
    case 'socket': return (v.id==='lantern'&&v.socket==='left'||v.id==='radio'&&v.socket==='right') && v.parent==='table';
    case 'gear': return v.id==='binoculars'&&has(['neck','tent'],v.mount);
    case 'fixed': return v.id==='telescope'&&int(v.turn,0,23);
    default:return false;
  }
}
function validCamp(v:unknown):v is CampMemory {
  if (!object(v)||!count(v.revision)||!int(v.layoutRev,1,Number.MAX_SAFE_INTEGER)||!Array.isArray(v.items)||v.items.length>8||!v.items.every(validCampItem)) return false;
  const items=v.items as CampItem[];
  return new Set(items.map(i=>i.id)).size===items.length && items.every(i=>i.kind!=='socket'||items.some(p=>p.id===i.parent)) && items.every(i=>i.kind!=='gear'||i.mount!=='tent'||items.some(p=>p.id==='tent'));
}
function validGear(v:unknown):v is GearMemory {
  return object(v)&&['bag','cover','binoculars'].every(k=>has(['sand','leaf','sky'],v[k]));
}
function validStars(v:unknown):v is StarMemory[] {
  return Array.isArray(v)&&v.length<=3&&v.every(e=>object(e)&&has(['toes','boat','pine'],e.id)&&Array.isArray(e.sources)&&e.sources.length>=1&&e.sources.length<=2&&e.sources.every(s=>has(['paper','sky'],s))&&new Set(e.sources).size===e.sources.length)&&new Set(v.map(e=>e.id)).size===v.length;
}
export const WATERLINE_EXAMPLE_A=[358,357,356,353,349,345,341,338,336,330,328,325,323,320,315,310,307,304,300,297,295,290,285,283,279,276,267,261,258,249,242,236,null] as const;
export const WATERLINE_EXAMPLE_B=[436,435,435,434,433,432,431,430,429,429,428,425,422,418,413,407,401,384,365,356,355,354,354,353,352,351,352,352,352,null,null,null,null] as const;
export function examplePage(): SoyaPage {
  return {
    topic:'shore',site:'soya-west-deck',frameRev:1,terrainRev:'dj-test-1',modelRef:'prototype-m2-s2-v1',
    // 예시는 메모리/현장 기록으로 저장하지 않는다.
    pageId:'example',title:SOYA_T_TEXT.book_001,revision:0,first:'example-old',pair:['example-old','example-new'],
    samples:[
      {sampleId:'example-old',subject:'shorebird',evidence:'track',action:'three-toes',spot:'B',pointPx:[379,386],season:'summer',clockMinute:480,heightMm:1871,rateMmH:-1823,phase:'falling',waterlineY:[...WATERLINE_EXAMPLE_A]},
      {sampleId:'example-new',subject:'shorebird',evidence:'direct',action:'look',spot:'F',pointPx:[572,412],season:'summer',clockMinute:1020,heightMm:3316,rateMmH:1153,phase:'rising',waterlineY:[...WATERLINE_EXAMPLE_B]},
    ],
  };
}
export function defaultSoya(generation=0,epoch=0,version=0):SoyaMemory {
  return {key:SOYA_MEMORY_KEY,schema:1,generation,epoch,version,nextPage:1,nextSample:1,paper:false,season:'summer',pages:[],board:null,
    camp:{revision:0,layoutRev:1,items:[]},gear:{bag:'sand',cover:'leaf',binoculars:'sky'},stars:[]};
}
export interface DecodedSoya {memory:SoyaMemory;writable:boolean}
export function getSample(m:SoyaMemory,ref:SoyaRef):{page:SoyaPage;sample:SoyaSample}|null {
  const page=m.pages.find(p=>p.pageId===ref.pageId);const sample=page?.samples.find(s=>s.sampleId===ref.sampleId);
  return page&&sample?{page,sample}:null;
}
export function displayReference(m:SoyaMemory,ref:SoyaRef):SoyaDisplayRef|null {
  const found=getSample(m,ref);return found?{kind:'soya-page',generation:m.generation,epoch:m.epoch,...ref,frameRev:found.page.frameRev}:null;
}
export function resolveDisplay(m:SoyaMemory,ref:SoyaDisplayRef):{page:SoyaPage;sample:SoyaSample}|null {
  if(ref.kind!=='soya-page'||m.generation!==ref.generation||m.epoch!==ref.epoch)return null;
  const found=getSample(m,ref);return found&&found.page.frameRev===ref.frameRev?found:null;
}
export function decodeSoya(raw:unknown,generation=0):DecodedSoya {
  if (raw===undefined||raw===null) return {memory:defaultSoya(generation),writable:true};
  if (!object(raw)||raw.key!==SOYA_MEMORY_KEY||raw.schema!==1||!count(raw.generation)||!count(raw.epoch)||!count(raw.version)) return {memory:defaultSoya(generation),writable:false};
  // 이전 세대는 표시하지도, 새 값으로 덮지도 않는다. 전체 삭제는 meta.clear()에서 키가 없어진 상태로 처리한다.
  if(raw.generation!==generation)return {memory:defaultSoya(generation),writable:false};
  const memory=defaultSoya(raw.generation,raw.epoch,raw.version);
  let writable = raw.version<Number.MAX_SAFE_INTEGER&&raw.epoch<Number.MAX_SAFE_INTEGER;
  const pages=Array.isArray(raw.pages)?raw.pages:[]; if(!Array.isArray(raw.pages)||pages.length>MAX_PAGES)writable=false;
  const usedPages=new Set<string>(),usedSamples=new Set<string>();
  for(const p of pages.slice(0,MAX_PAGES)){
    if(!object(p)||!isFrame(p)||!id(p.pageId,'sy')||usedPages.has(p.pageId)||!count(p.revision)||!Array.isArray(p.samples)||!p.samples.length||p.samples.length>MAX_SAMPLES){writable=false;continue;}
    const samples:SoyaSample[]=[];
    for(const s of p.samples){
      if(!object(s)||!id(s.sampleId,'s')||usedSamples.has(s.sampleId)){writable=false;continue;}
      const sampleId=s.sampleId;
      if(!validSampleFields(s,true)){writable=false;continue;}
      usedSamples.add(sampleId);
      const lineOkay=validateWaterline(s.waterlineY);if(!lineOkay)writable=false;
      samples.push({...clone(s),sampleId,waterlineY:lineOkay?[...s.waterlineY as (number|null)[]]:Array(33).fill(null)} as SoyaSample);
    }
    if(!samples.length){writable=false;continue;}
    usedPages.add(p.pageId);
    const contains=(sid:unknown):sid is string => typeof sid==='string'&&samples.some(s=>s.sampleId===sid);
    const first=contains(p.first)?p.first:samples[0].sampleId;if(first!==p.first)writable=false;
    const pair=Array.isArray(p.pair)&&p.pair.length===2&&contains(p.pair[0])&&contains(p.pair[1])&&p.pair[0]!==p.pair[1]?[p.pair[0],p.pair[1]] as [string,string]:null;
    if(p.pair!==null&&!pair)writable=false;
    if(p.pairManual!==undefined&&typeof p.pairManual!=='boolean')writable=false;
    if(p.title!==undefined&&(typeof p.title!=='string'||p.title.length>100))writable=false;
    memory.pages.push({pageId:p.pageId,revision:p.revision,topic:p.topic,site:p.site,frameRev:p.frameRev,terrainRev:p.terrainRev,modelRef:p.modelRef,title:typeof p.title==='string'?p.title:undefined,first,pair,...(p.pairManual===true&&pair?{pairManual:true}:{}),samples});
  }
  const maxPage=Math.max(0,...Array.from(usedPages,p=>Number(p.slice(2)))),maxSample=Math.max(0,...Array.from(usedSamples,p=>Number(p.slice(1))));
  if(int(raw.nextPage,maxPage+1,Number.MAX_SAFE_INTEGER))memory.nextPage=raw.nextPage;else writable=false;
  if(int(raw.nextSample,maxSample+1,Number.MAX_SAFE_INTEGER))memory.nextSample=raw.nextSample;else writable=false;
  if (typeof raw.paper==='boolean')memory.paper=raw.paper;else writable=false;
  if (has(SEASONS,raw.season))memory.season=raw.season;else writable=false;
  if(raw.board!==null) {
    if(object(raw.board)&&id(raw.board.pageId,'sy')&&id(raw.board.sampleId,'s')&&getSample(memory,{pageId:raw.board.pageId,sampleId:raw.board.sampleId}))memory.board={pageId:raw.board.pageId,sampleId:raw.board.sampleId};
    else writable=false;
  }
  if(validCamp(raw.camp))memory.camp=clone(raw.camp);else writable=false;
  if(validGear(raw.gear))memory.gear=clone(raw.gear);else writable=false;
  if(validStars(raw.stars))memory.stars=clone(raw.stars);else writable=false;
  return {memory,writable};
}
export interface CompareResult {
  mode:'single'|'overlay'|'parallel';recommend:boolean;deltaMm:number;medianPx:number|null;commonColumns:number;spotChanged:boolean;
  sectionFirst:boolean;practice:boolean;
}
const compatible=(a:SoyaFrame,b:SoyaFrame):boolean=>a.site===b.site&&a.frameRev===b.frameRev&&a.terrainRev===b.terrainRev&&a.modelRef===b.modelRef;
/** F/B 실제 위치는 해설 기록에 없는 위치를 보충하지 않는다. */
const spotGroundMm:Record<string,number>={F:4762,B:2778};
export function compareSamples(pageA:SoyaPage,a:SoyaSample,pageB:SoyaPage,b:SoyaSample):CompareResult {
  const deltas:number[]=[];
  for(let i=0;i<33;i++){const y=a.waterlineY[i],z=b.waterlineY[i];if(y!=null&&z!=null)deltas.push(Math.abs(y-z));}
  deltas.sort((x,y)=>x-y);
  const n=deltas.length,medianPx=n<8?null:(deltas[(n-1)>>1]+deltas[n>>1])/2,deltaMm=Math.abs(b.heightMm-a.heightMm);
  const practice=pageA.pageId==='example'||pageB.pageId==='example';
  const mode=pageA.pageId===pageB.pageId&&a.sampleId===b.sampleId?'single':compatible(pageA,pageB)?'overlay':'parallel';
  const spotChanged=mode==='overlay'&&a.evidence!=='trace'&&b.evidence!=='trace'&&pageA.site==='soya-west-deck'&&pageA.terrainRev==='dj-test-1'&&Object.values(spotGroundMm).some(ground=>
    (ground-a.heightMm>=100&&ground-b.heightMm<=-50)||(ground-b.heightMm>=100&&ground-a.heightMm<=-50));
  return {mode,practice,deltaMm,medianPx,commonColumns:n,spotChanged,sectionFirst:n<8||visibleWaterlineWidth(a.waterlineY)<.2||visibleWaterlineWidth(b.waterlineY)<.2,recommend:mode==='overlay'&&(deltaMm>=600||(medianPx??0)>=24||spotChanged)};
}
/** 각각의 선분은 null/72px 초과 간격에서 끊긴다. */
export function splitWaterline(y:readonly(number|null)[]):SoyaPoint[][] {
  if(!validateWaterline(y))return [];
  const lines:SoyaPoint[][]=[];let current:SoyaPoint[]=[];
  for(let i=0;i<33;i++){
    const v=y[i];if(v===null){if(current.length>1)lines.push(current);current=[];continue;}
    if(current.length&&Math.abs(v-current[current.length-1][1])>72){if(current.length>1)lines.push(current);current=[];}
    current.push([i*959/32,v]);
  }if(current.length>1)lines.push(current);
  return lines;
}
export function visibleWaterlineWidth(y:readonly(number|null)[]):number{
  return splitWaterline(y).reduce((s,line)=>s+line[line.length-1][0]-line[0][0],0)/959;
}
const samePage=(p:SoyaFrame,q:SoyaFrame)=>p.topic===q.topic&&compatible(p,q);
const sampleTitle=(s:SoyaSampleInput):string=>s.evidence==='track'?SOYA_T_TEXT.book_002:s.subject==='crab'||s.subject==='hermit'?SOYA_T_TEXT.book_003:SOYA_T_TEXT.book_004;
export function pageCategories(page:SoyaPage):string[] {
  const categories=new Set<string>();
  for(const s of page.samples){
    if(s.evidence!=='direct'){categories.add(SOYA_T_TEXT.book_005);continue;}
    if(has(['shorebird','gull','heron'],s.subject))categories.add(SOYA_T_TEXT.book_006);
    else if(has(['crab','hermit'],s.subject))categories.add(SOYA_T_TEXT.book_007);
    else if(has(['starfish','shoal'],s.subject))categories.add(SOYA_T_TEXT.book_008);
    else if(has(['butterfly','dragonfly'],s.subject))categories.add(SOYA_T_TEXT.book_009);
    else if(s.subject==='wildflower')categories.add(SOYA_T_TEXT.book_010);
  }
  if(page.samples.length>=2)categories.add(SOYA_T_TEXT.book_011);
  return [...categories];
}
export type SoyaMutation =
  | {kind:'save';input:SoyaSampleInput;replace?:SoyaRef}
  | {kind:'board';ref:SoyaRef|null}
  | {kind:'pair';a:SoyaRef;b:SoyaRef}
  | {kind:'delete';ref:SoyaRef}
  | {kind:'settings';patch:SoyaSettings}
  | {kind:'reset'};
export type SoyaStatus='added'|'duplicate'|'full'|'conflict'|'invalid'|'readonly'|'updated';
export interface SoyaChangeResult {status:SoyaStatus;memory:SoyaMemory;ref?:SoyaRef;changed:boolean}
export interface SoyaWriteResult extends SoyaChangeResult {persisted:boolean}
export function deletionImpact(m:SoyaMemory,ref:SoyaRef):{board:boolean;pair:boolean;first:boolean;last:boolean} {
  const p=getSample(m,ref)?.page;
  return {board:same(m.board,ref),pair:!!p?.pair?.includes(ref.sampleId),first:p?.first===ref.sampleId,last:p?.samples.length===1};
}
function bestPair(page:SoyaPage):[string,string]|null{
  const first=page.samples.find(s=>s.sampleId===page.first);
  if(!first)return null;
  const ranked=page.samples.filter(s=>s!==first).map(s=>({s,c:compareSamples(page,first,page,s)})).filter(({c})=>c.recommend).
    sort((a,b)=>Number(b.c.spotChanged)-Number(a.c.spotChanged)||b.c.deltaMm-a.c.deltaMm||Number(b.s.sampleId.slice(1))-Number(a.s.sampleId.slice(1)));
  return ranked.length?[first.sampleId,ranked[0].s.sampleId]:null;
}
function removeSample(m:SoyaMemory,ref:SoyaRef):void{
  const found=getSample(m,ref);if(!found)return;
  const p=found.page;p.samples=p.samples.filter(s=>s.sampleId!==ref.sampleId);p.revision++;
  if(same(m.board,ref))m.board=null;
  if(!p.samples.length){m.pages=m.pages.filter(q=>q!==p);return;}
  if(p.first===ref.sampleId)p.first=p.samples[0].sampleId;
  if(p.pair?.includes(ref.sampleId)){p.pair=null;delete p.pairManual;}
}
/** 예상 판을 이용해 같은 객체의 충돌은 거절하고, 다른 장 추가는 최신판에 재적용한다. */
export function applySoya(current:SoyaMemory,expected:SoyaMemory,change:SoyaMutation):SoyaChangeResult {
  const answer=(status:SoyaStatus,memory=current,ref?:SoyaRef,changed=false):SoyaChangeResult=>({status,memory:clone(memory),ref,changed});
  if(current.generation!==expected.generation||current.epoch!==expected.epoch||current.version<expected.version)return answer('conflict');
  if(current.version>=Number.MAX_SAFE_INTEGER)return answer('readonly');
  const next=clone(current);
  switch(change.kind){
    case 'save': {
      const input=change.input;
      if(!isFrame(input)||!validSampleFields(input)||input.site==='example'||!has(subjects,input.subject))return answer('invalid');
      if(current.nextPage>=Number.MAX_SAFE_INTEGER||current.nextSample>=Number.MAX_SAFE_INTEGER)return answer('readonly');
      const {topic,site,frameRev,terrainRev,modelRef,...fields}=input;
      const frame={topic,site,frameRev,terrainRev,modelRef};let page=next.pages.find(p=>samePage(p,frame));
      if(page){
        const probe:SoyaSample={...fields,sampleId:'probe'};
        const dup=page.samples.find(s=>s.subject===input.subject&&s.action===input.action&&s.evidence===input.evidence&&s.season===input.season&&s.spot===input.spot&&!compareSamples(page!,s,page!,probe).recommend);
        if(dup)return answer('duplicate',current,{pageId:page.pageId,sampleId:dup.sampleId});
      }
      if(change.replace){
        const actual=getSample(next,change.replace),prior=getSample(expected,change.replace);
        if(!actual||!prior||!same(actual.page,prior.page)||!same(current.board,expected.board))return answer('conflict');
        if(actual.page.revision>=Number.MAX_SAFE_INTEGER)return answer('readonly');
        const impact=deletionImpact(next,change.replace);
        if(impact.board||impact.first&&!impact.last||impact.pair)return answer('invalid');
        // A replacement is only permitted for a full page or a full book, and should actually make room.
        if(page && (actual.page!==page||page.samples.length<MAX_SAMPLES)||!page&&(next.pages.length<MAX_PAGES||actual.page.samples.length!==1))return answer('invalid');
        removeSample(next,change.replace);page=next.pages.find(p=>samePage(p,frame));
      }
      if(page&&page.samples.length>=MAX_SAMPLES||!page&&next.pages.length>=MAX_PAGES)return answer('full');
      const sample:SoyaSample={...clone(fields),sampleId:'s'+next.nextSample++};
      if(!page){page={...frame,pageId:'sy'+next.nextPage++,revision:0,title:sampleTitle(input),first:sample.sampleId,pair:null,samples:[]};next.pages.push(page);}
      if(page.revision>=Number.MAX_SAFE_INTEGER)return answer('readonly');
      page.samples.push(sample);page.revision++;
      if(!page.pairManual)page.pair=bestPair(page);
      next.version++;
      return answer('added',next,{pageId:page.pageId,sampleId:sample.sampleId},true);
    }
    case 'board':
      if(!same(current.board,expected.board))return answer('conflict');
      if(change.ref&&!getSample(next,change.ref))return answer('invalid');
      next.board=change.ref?clone(change.ref):null;break;
    case 'pair':{
      if(change.a.pageId!==change.b.pageId||change.a.sampleId===change.b.sampleId)return answer('invalid');
      const a=getSample(next,change.a),b=getSample(next,change.b),prior=getSample(expected,change.a);
      if(!a||!b||!prior||!same(a.page.pair,prior.page.pair)||!getSample(expected,change.b))return answer('conflict');
      if(a.page.revision>=Number.MAX_SAFE_INTEGER)return answer('readonly');
      a.page.pair=[a.sample.sampleId,b.sample.sampleId];a.page.pairManual=true;a.page.revision++;break;
    }
    case 'delete':{
      const actual=getSample(next,change.ref),prior=getSample(expected,change.ref);
      if(!actual||!prior||!same(actual.page,prior.page)||!same(current.board,expected.board))return answer('conflict');
      if(actual.page.revision>=Number.MAX_SAFE_INTEGER)return answer('readonly');
      removeSample(next,change.ref);break;
    }
    case 'settings':{
      const p=change.patch;
      if(Object.keys(p).some(k=>!has(['paper','season','camp','gear','stars'],k)))return answer('invalid');
      for(const k of ['paper','season','camp','gear','stars'] as const)if(p[k]!==undefined&&!same(current[k],expected[k]))return answer('conflict');
      if(p.paper!==undefined){if(typeof p.paper!=='boolean')return answer('invalid');next.paper=p.paper;}
      if(p.season!==undefined){if(!has(SEASONS,p.season))return answer('invalid');next.season=p.season;}
      if(p.camp!==undefined){if(!validCamp(p.camp)||p.camp.revision<=current.camp.revision)return answer('invalid');next.camp=clone(p.camp);}
      if(p.gear!==undefined){if(!validGear(p.gear))return answer('invalid');next.gear=clone(p.gear);}
      if(p.stars!==undefined){if(!validStars(p.stars))return answer('invalid');next.stars=clone(p.stars);}
      break;
    }
    case 'reset':
      if(current.version!==expected.version)return answer('conflict');
      if(current.epoch>=Number.MAX_SAFE_INTEGER)return answer('readonly');
      return answer('updated',defaultSoya(current.generation,current.epoch+1,current.version+1),undefined,true);
  }
  if(same(next,current))return answer('updated',current);
  next.version++;
  return answer('updated',next,undefined,true);
}
