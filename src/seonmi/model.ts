import { SM_MODEL_T } from '../ui/texts';
/** Deterministic theatre geometry, in projected mm and integer ticks. */
export const END_TICK=5760, PPQ=480, BAR_TICKS=1920, MAX_TRACKS=8, MAX_KEYS=32, MAX_WORKS=24, MAX_DESIGNS=32;
export type Ending='star'|'nap'|'sail'|'bloom'|'free';
export const ENDINGS:readonly Ending[]=['star','nap','sail','bloom','free'];
export const ENDING_LABELS:Record<Ending,string>={star:SM_MODEL_T.endingStar,nap:SM_MODEL_T.endingNap,sail:SM_MODEL_T.endingSail,bloom:SM_MODEL_T.endingBloom,free:SM_MODEL_T.endingFree};
const ASSET_DATA={
 moka:{label:SM_MODEL_T.assetMoka,width:52,height:72,category:SM_MODEL_T.categoryAnimals},duri:{label:SM_MODEL_T.assetDuri,width:78,height:56,category:SM_MODEL_T.categoryAnimals},gull:{label:SM_MODEL_T.assetGull,width:84,height:32,category:SM_MODEL_T.categoryAnimals},rabbit:{label:SM_MODEL_T.assetRabbit,width:44,height:68,category:SM_MODEL_T.categoryAnimals},
 tower:{label:SM_MODEL_T.assetTower,width:32,height:78,category:SM_MODEL_T.categoryLandscape},island:{label:SM_MODEL_T.assetIsland,width:132,height:34,category:SM_MODEL_T.categoryLandscape},pine:{label:SM_MODEL_T.assetPine,width:61,height:82,category:SM_MODEL_T.categoryLandscape},cloud:{label:SM_MODEL_T.assetCloud,width:90,height:28,category:SM_MODEL_T.categoryLandscape},
 moon:{label:SM_MODEL_T.assetMoon,width:40,height:48,category:SM_MODEL_T.categoryNature},star:{label:SM_MODEL_T.assetStar,width:16,height:16,category:SM_MODEL_T.categoryNature},flower:{label:SM_MODEL_T.assetFlower,width:32,height:50,category:SM_MODEL_T.categoryNature},wave:{label:SM_MODEL_T.assetWave,width:144,height:18,category:SM_MODEL_T.categoryNature},
 chair:{label:SM_MODEL_T.assetChair,width:44,height:48,category:SM_MODEL_T.categoryLife},pot:{label:SM_MODEL_T.assetPot,width:32,height:28,category:SM_MODEL_T.categoryLife},blanket:{label:SM_MODEL_T.assetBlanket,width:60,height:30,category:SM_MODEL_T.categoryLife,reply:true},ladder:{label:SM_MODEL_T.assetLadder,width:28,height:82,category:SM_MODEL_T.categoryLife,reply:true},
 boat:{label:SM_MODEL_T.assetBoat,width:84,height:36,category:SM_MODEL_T.categoryBoats},sailboat:{label:SM_MODEL_T.assetSailboat,width:80,height:74,category:SM_MODEL_T.categoryBoats},paperboat:{label:SM_MODEL_T.assetPaperboat,width:64,height:28,category:SM_MODEL_T.categoryBoats},welcomeBoat:{label:SM_MODEL_T.assetWelcomeBoat,width:72,height:36,category:SM_MODEL_T.categoryBoats,reply:true},
 butterfly:{label:SM_MODEL_T.assetButterfly,width:32,height:24,category:SM_MODEL_T.categoryNature,reply:true},stool:{label:SM_MODEL_T.assetStool,width:48,height:16,category:SM_MODEL_T.categoryLife}
};
export type AssetId=keyof typeof ASSET_DATA;
export const ASSETS:Record<AssetId,{label:string;width:number;height:number;category:string;reply?:boolean}>=ASSET_DATA;
export const POSES=['still','sail0','sail2','walk','sit','look','reach','pawFull','curl','tilt','tilted8','closed','open','carry','placed','spread','fly','land','rise','flap'] as const;
export type Pose=typeof POSES[number];
export interface Keyframe {tick:number;x:number;y:number;d:number;pose:Pose;visible:boolean;ease:boolean;angle?:number;opening?:number}
export interface PaperDesign {id:string;asset:AssetId;name:string;paper:'ink'|'hanji'|'cutout';color:string;variants:number[]}
export interface Track {id:string;asset:AssetId;scale:[number,number];layer:number;keys:Keyframe[];design?:PaperDesign}
export type ExternalRef={kind:'greeting';generation:number;revision:number}|{kind:'photo';generation:number;id:string;tag:string}|{kind:'sound';generation:number;cardId:string;revision:number;audioVersion:number}|{kind:'soya';generation:number;epoch:number;pageId:string;sampleId:string;frameRev:number}|{kind:'pot';generation:number;epoch:number;id:string;revision:number};
export interface Draft {title:string;intent:Ending;tracks:Track[];parentWorkId:string|null;references:ExternalRef[];coverTick:number}
export interface Work extends Draft {workId:string;revision:number}
export const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export function magnification(d:number){if(!Number.isFinite(d)||d<60||d>150)throw new RangeError('depth');return 300/(300-d);}
export function paperPoint(x:number,y:number,d:number){const m=magnification(d);return {x:x/m,y:y/m,z:-d};}
export function screenPoint(px:number,py:number,rect:{left:number;top:number;width:number;height:number}){if(rect.width<=0||rect.height<=0)return null;return {x:384*(px-rect.left)/rect.width-192,y:108-216*(py-rect.top)/rect.height};}
export function poseAt(track:Track,tick:number):Keyframe|null{
 if(!Number.isFinite(tick))return null;
 const at=clamp(tick,0,END_TICK),before=track.keys.slice().reverse().find(k=>k.tick<=at);if(!before)return null;
 const after=track.keys.find(k=>k.tick>at),elapsed=at-before.tick,u=after&&before.ease?clamp(elapsed/(after.tick-before.tick),0,1):0,w=u*u*(3-2*u);
 const lerp=(a:number,b:number)=>a+(b-a)*w;
 const angle=before.angle??(before.pose==='pawFull'?105:before.pose==='reach'?105*clamp(elapsed/960,0,1):before.pose==='tilt'?8*clamp(elapsed/360,0,1):before.pose==='tilted8'?8:before.pose==='sail2'?2:0);
 const opening=before.opening===undefined?(before.pose==='closed'?0:before.pose==='open'?1:undefined):lerp(before.opening,after?.opening??before.opening);
 return {...before,tick:at,x:lerp(before.x,after?.x??before.x),y:lerp(before.y,after?.y??before.y),d:lerp(before.d,after?.d??before.d),angle,opening};
}
export function project(track:Track,key:Keyframe){
 const {width,height}=ASSETS[track.asset],m=magnification(key.d),s=m*track.scale[0]/track.scale[1];
 const u=clamp((key.angle??(key.pose==='pawFull'?105:0))/105,0,1);
 return {x:key.x,y:key.y,width:width*s,height:height*s,m,pawX:key.x+(12+20*u)*s,pawY:key.y+(34+34*u)*s};
}
const k=(tick:number,x:number,y:number,d:number,pose:Pose='still',visible=true,ease=false,opening?:number):Keyframe=>({tick,x,y,d,pose,visible,ease,...(opening===undefined?{}:{opening})});
const track=(id:string,asset:AssetId,layer:number,keys:Keyframe[],scale:[number,number]=[1,1]):Track=>({id,asset,layer,scale,keys});
export function emptyDraft():Draft{return {title:SM_MODEL_T.titleEmpty,intent:'free',tracks:[],parentWorkId:null,references:[],coverTick:5280};}
export function defaultDraft(intent:Ending='star'):Draft{
 const base:Draft={...emptyDraft(),title:SM_MODEL_T.titleDefault,intent:'star',tracks:[
 track('p1','boat',1,[k(0,-128,-82,100,'sail0',true,true),k(480,-88,-82,100,'sail2',true,true),k(960,-34,-82,100,'sail0',true,true),k(1440,22,-82,100,'sail0',true,true),k(1860,22,-82,60,'sail0'),k(1920,22,-82,60,'sail0',false)],[40,63]),
 track('p2','moka',3,[k(1920,-56,-72,100,'walk',true,true),k(2400,-32,-72,100,'walk',true,true),k(2880,-16,-72,100,'sit'),k(3360,-16,-72,100,'look'),k(3840,-16,-72,100,'reach',true,true),k(4800,-16,-72,150,'pawFull'),k(END_TICK,-16,-72,150,'pawFull')]),
 track('p3','star',2,[k(2880,48,64,60),k(4920,48,64,60,'tilt'),k(5280,48,64,60,'tilted8')],[4,5])
 ]};return intent==='star'?base:chooseEnding(base,intent);
}
export function copyDraft(work:Work):Draft{const {workId,revision:_,...d}=structuredClone(work);return {...d,parentWorkId:workId};}
export function chooseEnding(draft:Draft,ending:Ending):Draft{
 const d=structuredClone(draft);if(ending==='free'){d.intent='free';return d;}
 if(!d.tracks.length)d.tracks=defaultDraft().tracks;
 const keep=(a:AssetId)=>d.tracks.find(t=>t.asset===a);
 const final=(a:AssetId,keys:Keyframe[],scale:[number,number]=[1,1],layer=4)=>{
 let t=keep(a);if(!t){if(d.tracks.length>=MAX_TRACKS)return;let n=1;while(d.tracks.some(t=>t.id==='p'+n))n++;t=track('p'+n,a,layer,[],scale);d.tracks.push(t);}
 t.keys=[...t.keys.filter(v=>v.tick<3840),...keys].sort((a,b)=>a.tick-b.tick).slice(0,MAX_KEYS);
 };
 const hide=(a:AssetId)=>{const t=keep(a);if(t){const p=poseAt(t,3840);t.keys=t.keys.filter(v=>v.tick<3840);if(p)t.keys.push({...p,tick:3840,visible:false});}};
 if(ending==='star'){hide('pot');hide('flower');hide('boat');final('moka',[k(3840,-16,-72,100,'reach',true,true),k(4800,-16,-72,150,'pawFull'),k(END_TICK,-16,-72,150,'pawFull')],[1,1],3);final('star',[k(3840,48,64,60),k(4920,48,64,60,'tilt'),k(5280,48,64,60,'tilted8')],[4,5],2);}
 else if(ending==='nap'){hide('star');hide('boat');final('moka',[k(3840,-16,-72,100,'sit',true,true),k(4320,-4.5,-72,80,'look',true,true),k(4800,7,-72,60,'curl'),k(END_TICK,7,-72,60,'curl')],[1,1],3);final('pot',[k(3840,60,-72,60)],[4,5]);final('flower',[k(3840,60,-47,60,'open',true,false,1)],[4,5],3);}
 else if(ending==='sail'){hide('moka');hide('star');hide('pot');hide('flower');final('boat',[k(3840,-108,-82,100,'sail0',true,true),k(4320,-32,-82,100,'sail0',true,true),k(4800,52,-82,100,'sail2',true,true),k(5280,124,-82,100,'sail0'),k(END_TICK,124,-82,100,'sail0')],[40,63],1);}
 else{hide('star');hide('boat');final('moka',[k(3840,-16,-72,100,'look')],[1,1],3);final('pot',[k(3840,60,-72,60)],[4,5]);final('flower',[k(3840,60,-47,60,'closed',true,true,.05),k(4320,60,-47,60,'open',true,true,.525),k(4800,60,-47,60,'open',true,false,1),k(END_TICK,60,-47,60,'open',true,false,1)],[4,5],3);}
 d.tracks=d.tracks.filter(t=>t.keys.length);d.intent=ending;return d;
}
export function putKey(d:Draft,id:string,key:Keyframe):Draft{if(!validKey(key))return d;const t=d.tracks.find(t=>t.id===id);if(!t||(!t.keys.some(k=>k.tick===key.tick)&&t.keys.length>=MAX_KEYS))return d;return {...d,tracks:d.tracks.map(a=>a.id===id?{...a,keys:[...a.keys.filter(k=>k.tick!==key.tick),structuredClone(key)].sort((b,c)=>b.tick-c.tick)}:a)};}
export function addTrack(d:Draft,asset:AssetId,key?:Keyframe):Draft{if(!isAsset(asset)||d.tracks.length>=MAX_TRACKS)return d;let id=1;while(d.tracks.some(t=>t.id==='p'+id))id++;const base=key??k(0,0,-72,60);if(!validKey(base))return d;return {...d,tracks:[...d.tracks,track('p'+id,asset,Math.min(7,d.tracks.length),[structuredClone(base)],asset==='boat'?[40,63]:asset==='pot'||asset==='flower'||asset==='star'?[4,5]:[1,1])]};}
export function removeTrack(d:Draft,id:string):Draft{return {...d,tracks:d.tracks.filter(t=>t.id!==id)};}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>num(v,min,max)&&Number.isInteger(v);
const short=(v:unknown,max=100):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const isAsset=(v:unknown):v is AssetId=>typeof v==='string'&&Object.hasOwn(ASSETS,v);
const isEnding=(v:unknown):v is Ending=>typeof v==='string'&&ENDINGS.includes(v as Ending);
export function validKey(v:unknown):v is Keyframe{return object(v)&&integer(v.tick,0,END_TICK)&&num(v.x,-192,192)&&num(v.y,-108,108)&&num(v.d,60,150)&&typeof v.pose==='string'&&POSES.includes(v.pose as Pose)&&typeof v.visible==='boolean'&&typeof v.ease==='boolean'&&(v.angle===undefined||num(v.angle,-180,180))&&(v.opening===undefined||num(v.opening,0,1));}
function validDesign(v:unknown):v is PaperDesign{return object(v)&&short(v.id,80)&&isAsset(v.asset)&&short(v.name,64)&&Array.from(v.name).length<=16&&['ink','hanji','cutout'].includes(v.paper as string)&&typeof v.color==='string'&&/^#[0-9a-f]{6}$/i.test(v.color)&&Array.isArray(v.variants)&&v.variants.length<=2&&v.variants.every(x=>integer(x,0,10));}
function validRef(v:unknown):v is ExternalRef{if(!object(v)||!integer(v.generation))return false;switch(v.kind){case 'greeting':return integer(v.revision);case 'photo':return short(v.id)&&short(v.tag,100);case 'sound':return short(v.cardId)&&integer(v.revision)&&integer(v.audioVersion);case 'soya':return integer(v.epoch)&&short(v.pageId)&&short(v.sampleId)&&integer(v.frameRev);case 'pot':return integer(v.epoch)&&short(v.id)&&integer(v.revision);default:return false;}}
export function validDraft(v:unknown):v is Draft{
 if(!object(v)||!short(v.title,128)||Array.from(v.title).length>32||!isEnding(v.intent)||!(v.parentWorkId===null||short(v.parentWorkId,100))||!integer(v.coverTick,0,END_TICK)||!Array.isArray(v.references)||v.references.length>5||!v.references.every(validRef)||new Set(v.references.map(r=>r.kind)).size!==v.references.length||!Array.isArray(v.tracks)||v.tracks.length>MAX_TRACKS)return false;
 const ids=new Set<string>();for(const t of v.tracks){if(!object(t)||!short(t.id,80)||ids.has(t.id)||!isAsset(t.asset)||!integer(t.layer,0,15)||!Array.isArray(t.scale)||t.scale.length!==2||!t.scale.every(n=>integer(n,1,100))||t.scale[0]/t.scale[1]<.25||t.scale[0]/t.scale[1]>2||!Array.isArray(t.keys)||!t.keys.length||t.keys.length>MAX_KEYS||!t.keys.every(validKey)||(t.keys as Keyframe[]).some((k,i,keys)=>i>0&&k.tick<=keys[i-1].tick)||(t.design!==undefined&&(!validDesign(t.design)||t.design.asset!==t.asset)))return false;ids.add(t.id);}return true;
}
function visible(d:Draft,asset:AssetId,tick:number){const tr=d.tracks.find(t=>t.asset===asset&&poseAt(t,tick)?.visible);if(!tr)return null;const key=poseAt(tr,tick)!;return {tr,key,...project(tr,key)};}
export function evaluateEnding(d:Draft):{ok:boolean;reason:string}{
 const bad=(reason:string)=>({ok:false,reason});
 if(!validDraft(d))return bad(SM_MODEL_T.validateRange);
 if(d.intent==='free')return d.tracks.some(t=>t.keys.some(k=>k.visible))?{ok:true,reason:''}:bad(SM_MODEL_T.validateFree);
 if(d.intent==='star')for(let t=4800;t<=4920;t++){const a=visible(d,'moka',t),b=visible(d,'star',t);if(!a||!b||Math.hypot(a.pawX-b.x,a.pawY-b.y)>6||(a.key.angle??0)<104)return bad(SM_MODEL_T.validateStar);}
 if(d.intent==='nap')for(let t=4800;t<=5280;t++){const a=visible(d,'moka',t),b=visible(d,'pot',t),f=visible(d,'flower',t);if(!a||!b||!f||a.key.pose!=='curl'||Math.abs(a.y-b.y)>2)return bad(SM_MODEL_T.validateNapPose);const gap=b.x-b.width/2-(a.x+a.width/2);if(gap<2||gap>12)return bad(SM_MODEL_T.validateNapGap);}
 if(d.intent==='sail'){let last=-Infinity;for(let t=3840;t<=5280;t++){const a=visible(d,'boat',t);if(!a||a.x<last-1e-5||Math.abs(a.y+82)>4||(t===3840&&a.x> -80)||(t===5280&&a.x<120))return bad(SM_MODEL_T.validateSail);last=a.x;}}
 if(d.intent==='bloom')for(let t=3840;t<=5280;t++){const a=visible(d,'flower',t),b=visible(d,'pot',t);if(!a||!b||Math.abs(a.x-b.x)>2||Math.abs(a.y-(b.y+b.height-3))>2||(t===3840&&(a.key.opening??1)>.10)||(t>=4800&&(a.key.opening??0)<.95))return bad(SM_MODEL_T.validateBloom);}
 return {ok:true,reason:''};
}
export type SkyId='orion'|'triangle'|'dipper';
export const SKY_PATTERNS:Record<SkyId,{label:string;points:[number,number][];edges:string[]}>={
 orion:{label:SM_MODEL_T.skyOrion,points:[[.2,.34],[.5,.48],[.8,.65]],edges:['1-2','2-3']},
 triangle:{label:SM_MODEL_T.skyTriangle,points:[[.28,.18],[.77,.30],[.44,.82]],edges:['1-2','2-3','1-3']},
 dipper:{label:SM_MODEL_T.skyDipper,points:[[.10,.31],[.16,.65],[.40,.62],[.42,.34],[.57,.26],[.72,.29],[.89,.45]],edges:['1-2','2-3','3-4','1-4','4-5','5-6','6-7']}
};
export interface PatternProgress {id:SkyId;edges:string[];assisted:boolean}
export interface CeilingSlot {pattern:SkyId;rotation:number;brightness:number;lines:boolean}
const isSky=(v:unknown):v is SkyId=>typeof v==='string'&&Object.hasOwn(SKY_PATTERNS,v);
export const skyEdge=(a:number,b:number)=>Math.min(a,b)+'-'+Math.max(a,b);
export function patternComplete(progress:PatternProgress){return SKY_PATTERNS[progress.id].edges.every(e=>progress.edges.includes(e));}
export const SEONMI_MEMORY_KEY='seonmi:memory:v1',SEONMI_CHANNEL='iiv-journal:seonmi';
export const REPLIES:Record<Exclude<Ending,'free'>,AssetId>={star:'ladder',nap:'blanket',sail:'welcomeBoat',bloom:'butterfly'};
export interface Visit {workId:string;atRevision:number;ending:Exclude<Ending,'free'>;state:'pending'|'away'|'arrived'|'seen';trip:number|null;reply:AssetId;lastFrame:Track[]}
interface RecentOp {id:string;fingerprint:string;workId?:string}
export interface SeonmiStamp {generation:number;epoch:number;version:number}
export interface SeonmiMemory extends SeonmiStamp {key:typeof SEONMI_MEMORY_KEY;schema:1;tripSerial:number;nextWorkSerial:number;ridgeObserved:boolean;draft:Draft|null;works:Work[];visits:Visit[];unlocked:AssetId[];patterns:PatternProgress[];ceiling:(CeilingSlot|null)[];designs:PaperDesign[];recentOps:RecentOp[]}
export interface SeonmiSource {ref:ExternalRef;label:string;preview?:Blob;asset?:AssetId;color?:string}
export interface SeonmiRead {memory:SeonmiMemory;writable:boolean;persisted:boolean;sources?:SeonmiSource[]}
export interface SeonmiResult extends SeonmiRead {ok:boolean;changed:boolean;reason?:string;workId?:string}
export type SeonmiOperation={id:string}&({action:'observe'}|{action:'draft';draft:Draft|null}|{action:'publish';draft:Draft;workId?:string;revision?:number}|{action:'delete';workId:string;revision:number}|{action:'depart'|'arrive';workIds:string[]}|{action:'receive';workId:string}|({action:'pattern';pattern:SkyId}&({a:number;b:number;assist?:false}|{assist:true}))|{action:'ceiling';slot:number;value:CeilingSlot|null}|{action:'design';design:PaperDesign}|{action:'reset'});
export function emptySeonmi(generation=0,epoch=0,version=0):SeonmiMemory{return {key:SEONMI_MEMORY_KEY,schema:1,generation,epoch,version,tripSerial:0,nextWorkSerial:1,ridgeObserved:false,draft:null,works:[],visits:[],unlocked:[],patterns:[],ceiling:[null,null,null],designs:[],recentOps:[]};}
const unique=<T>(v:readonly T[])=>new Set(v).size===v.length;
const byteLength=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
const validPattern=(p:unknown):p is PatternProgress=>object(p)&&isSky(p.id)&&typeof p.assisted==='boolean'&&Array.isArray(p.edges)&&unique(p.edges)&&p.edges.every(e=>SKY_PATTERNS[p.id as SkyId].edges.includes(e));
function validCeiling(v:unknown):v is CeilingSlot{return object(v)&&isSky(v.pattern)&&integer(v.rotation,0,345)&&v.rotation%15===0&&[0,25,50,75,100].includes(v.brightness as number)&&typeof v.lines==='boolean';}
const workId=(g:number,e:number,s:number)=>'sm-'+g+'-'+e+'-'+s;
function workSerial(id:unknown,g:number,e:number):number{if(typeof id!=='string'||!id.startsWith('sm-'+g+'-'+e+'-'))return 0;const n=Number(id.split('-').at(-1));return integer(n,1)&&id===workId(g,e,n)?n:0;}
function validWork(v:unknown,g:number,e:number,next:number):v is Work{return object(v)&&validDraft(v)&&integer((v as unknown as Work).revision,1)&&workSerial((v as unknown as Work).workId,g,e)>0&&workSerial((v as unknown as Work).workId,g,e)<next;}
export function decodeSeonmi(raw:unknown,generation:number,persisted=true):SeonmiRead{
 const fail=(memory=emptySeonmi(generation)):SeonmiRead=>({memory,writable:false,persisted});const ok=(memory:SeonmiMemory):SeonmiRead=>({memory,writable:true,persisted});
 if(raw===undefined||raw===null)return ok(emptySeonmi(generation));
 if(!object(raw)||raw.key!==SEONMI_MEMORY_KEY||raw.schema!==1||!integer(raw.generation))return fail();
 if(raw.generation<generation)return ok(emptySeonmi(generation));
 if(raw.generation!==generation||!integer(raw.epoch)||!integer(raw.version)||!integer(raw.tripSerial)||!integer(raw.nextWorkSerial,1)||typeof raw.ridgeObserved!=='boolean'||!(raw.draft===null||validDraft(raw.draft)))return fail();
 const epoch=raw.epoch,next=raw.nextWorkSerial,trip=raw.tripSerial;
 if(!Array.isArray(raw.works)||raw.works.length>MAX_WORKS||!Array.isArray(raw.visits)||!Array.isArray(raw.designs)||!Array.isArray(raw.unlocked)||!Array.isArray(raw.patterns)||!Array.isArray(raw.ceiling)||!Array.isArray(raw.recentOps))return fail();
 const works=raw.works.filter(w=>validWork(w,generation,epoch,next)) as Work[];
 if(!unique(works.map(w=>w.workId)))return fail();
 if(works.length!==raw.works.length)return fail({...emptySeonmi(generation,epoch,raw.version),works});
 const seen=new Set<string>();for(const w of works){let at:Work|undefined=w;const ancestry=new Set<string>();while(at){if(ancestry.has(at.workId))return fail();ancestry.add(at.workId);at=works.find(w=>w.workId===at?.parentWorkId);}}
 for(const v of raw.visits){if(!object(v)||!short(v.workId)||seen.has(v.workId)||!works.some(w=>w.workId===v.workId&&integer(v.atRevision,1,w.revision))||!isEnding(v.ending)||v.ending==='free'||v.reply!==REPLIES[v.ending]||!['pending','away','arrived','seen'].includes(v.state as string)||(v.state==='pending'?v.trip!==null:!integer(v.trip,1,trip))||!Array.isArray(v.lastFrame)||!validDraft({...emptyDraft(),tracks:v.lastFrame}))return fail();seen.add(v.workId);}
 const patterns=raw.patterns;
 if(raw.designs.length>MAX_DESIGNS||!raw.designs.every(validDesign)||!unique(raw.designs.map(d=>d.id))||!raw.unlocked.every(a=>Object.values(REPLIES).includes(a))||!unique(raw.unlocked)||patterns.length>3||!patterns.every(validPattern)||!unique(patterns.map(p=>p.id))||raw.ceiling.length!==3||!raw.ceiling.every(s=>s===null||validCeiling(s)&&patterns.some(p=>p.id===s.pattern&&patternComplete(p)))||raw.recentOps.length>64||!raw.recentOps.every(o=>object(o)&&short(o.id,128)&&short(o.fingerprint,32)&&(o.workId===undefined||short(o.workId)))||!unique(raw.recentOps.map(o=>o.id)))return fail();
 if(byteLength(raw)>512*1024)return fail();
 return ok(structuredClone(raw) as unknown as SeonmiMemory);
}
// Two independent hashes bound per-op memory; normalized canonical request serialization.
function fingerprint(op:SeonmiOperation){const s=JSON.stringify(op,(_,v)=>object(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);let a=2166136261,b=0;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b^s.charCodeAt(i),2246822519);}return s.length.toString(16)+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);}
export function applySeonmi(read:SeonmiRead,expected:SeonmiStamp,op:SeonmiOperation):SeonmiResult{
 const m=read.memory,reject=(reason:string):SeonmiResult=>({...read,ok:false,changed:false,reason}),unchanged=(workId?:string):SeonmiResult=>({...read,ok:true,changed:false,workId});
 if(!read.writable)return reject('readOnly');
 if(!short(op.id,128)||expected.generation!==m.generation||expected.epoch!==m.epoch)return reject('conflict');
 const print=fingerprint(op),prior=m.recentOps.find(o=>o.id===op.id);
 if(prior)return prior.fingerprint===print?unchanged(prior.workId):reject('operationReused');
 if(op.action==='observe'&&m.ridgeObserved)return unchanged();
 if(op.action==='receive'&&m.visits.some(v=>v.workId===op.workId&&v.state==='seen'))return unchanged(op.workId);
 if(expected.version!==m.version||m.version===Number.MAX_SAFE_INTEGER)return reject('conflict');
 let n=structuredClone(m),out:string|undefined;const available=(d:Draft)=>d.tracks.every(t=>!Object.values(REPLIES).includes(t.asset)||m.unlocked.includes(t.asset));
 const refEq=(a:ExternalRef,b:ExternalRef)=>JSON.stringify(Object.entries(a).sort(([x],[y])=>x.localeCompare(y)))===JSON.stringify(Object.entries(b).sort(([x],[y])=>x.localeCompare(y)));
 const known=(d:Draft)=>d.references.every(r=>r.generation===m.generation&&(!read.sources||read.sources.some(s=>refEq(s.ref,r))||m.draft?.references.some(v=>refEq(v,r))||m.works.some(w=>w.references.some(v=>refEq(v,r)))));
 switch(op.action){
 case'observe':n.ridgeObserved=true;break;
 case'draft':if(op.draft!==null&&(!validDraft(op.draft)||!available(op.draft)||!known(op.draft)))return reject('invalid');n.draft=structuredClone(op.draft);break;
 case'publish':{
  const d=op.draft;if(!validDraft(d)||!evaluateEnding(d).ok||!available(d)||!known(d))return reject('invalid');
  let work:Work;
  if(op.workId){const at=n.works.findIndex(w=>w.workId===op.workId);if(at<0||n.works[at].revision!==op.revision||op.workId===d.parentWorkId)return reject('conflict');work={...structuredClone(d),workId:op.workId,revision:n.works[at].revision+1};n.works[at]=work;}
  else{if(n.works.length>=MAX_WORKS||n.nextWorkSerial===Number.MAX_SAFE_INTEGER)return reject('limit');work={...structuredClone(d),workId:workId(n.generation,n.epoch,n.nextWorkSerial++),revision:1};n.works.push(work);}
  out=work.workId;n.draft=null;
  if(d.intent!=='free'&&!n.visits.some(v=>v.workId===work.workId)){
   const lastFrame=d.tracks.map(t=>{const p=poseAt(t,END_TICK);return p?.visible?{...t,keys:[{...p,tick:0}]}:null;}).filter((t):t is Track=>t!==null);
   n.visits.push({workId:work.workId,atRevision:work.revision,ending:d.intent,state:'pending',trip:null,reply:REPLIES[d.intent],lastFrame});
  }break;
 }
 case'delete':{const at=n.works.findIndex(w=>w.workId===op.workId&&w.revision===op.revision);if(at<0)return reject('conflict');n.works.splice(at,1);n.visits=n.visits.filter(v=>v.workId!==op.workId);if(n.draft?.parentWorkId===op.workId)n.draft=null;break;}
 case'depart':case'arrive':{
  if(!Array.isArray(op.workIds)||!op.workIds.length||!unique(op.workIds)||op.workIds.length>MAX_WORKS)return reject('invalid');
  const matched=n.visits.filter(v=>op.workIds.includes(v.workId)&&v.state===(op.action==='depart'?'pending':'away'));if(matched.length!==op.workIds.length)return reject('conflict');
  if(op.action==='depart'){if(n.tripSerial===Number.MAX_SAFE_INTEGER)return reject('limit');n.tripSerial++;for(const v of matched){v.state='away';v.trip=n.tripSerial;}}
  else for(const v of matched)v.state='arrived';break;
 }
 case'receive':{const v=n.visits.find(v=>v.workId===op.workId&&v.state==='arrived');if(!v)return reject('invalid');v.state='seen';if(!n.unlocked.includes(v.reply))n.unlocked.push(v.reply);out=v.workId;break;}
 case'pattern':{
  if(!isSky(op.pattern))return reject('invalid');let p=n.patterns.find(p=>p.id===op.pattern);
  if(!p){p={id:op.pattern,edges:[],assisted:false};n.patterns.push(p);}
  if(op.assist){if(patternComplete(p))return unchanged();p.edges=[...SKY_PATTERNS[p.id].edges];p.assisted=true;}
  else{const edge=skyEdge(op.a,op.b);if(!SKY_PATTERNS[p.id].edges.includes(edge))return reject('invalid');if(p.edges.includes(edge))return unchanged();p.edges.push(edge);}break;
 }
 case'ceiling':if(!integer(op.slot,0,2)||!(op.value===null||validCeiling(op.value)&&n.patterns.some(p=>p.id===op.value?.pattern&&patternComplete(p))))return reject('invalid');n.ceiling[op.slot]=structuredClone(op.value);break;
 case'design':if(!validDesign(op.design)||Object.values(REPLIES).includes(op.design.asset)&&!n.unlocked.includes(op.design.asset))return reject('invalid');{const i=n.designs.findIndex(d=>d.id===op.design.id);if(i<0){if(n.designs.length>=MAX_DESIGNS)return reject('limit');n.designs.push(structuredClone(op.design));}else n.designs[i]=structuredClone(op.design);}break;
 case'reset':if(m.epoch===Number.MAX_SAFE_INTEGER)return reject('limit');n=emptySeonmi(m.generation,m.epoch+1,m.version);break;
 default:return reject('invalid');
 }
 n.version++;n.recentOps=[...n.recentOps,{id:op.id,fingerprint:print,workId:out}].slice(-64);
 if(byteLength(n)>512*1024)return reject('limit');
 if(!decodeSeonmi(n,n.generation).writable)return reject('invalid');
 return {...read,memory:n,ok:true,changed:true,workId:out};
}
export class SeonmiVisitTracker {
 private prepared=new Set<string>();private outside=0;private returnReady=false;private previous=Infinity;private stamp='';
 prepare(m:SeonmiMemory){this.prepared=new Set(m.visits.filter(v=>v.state==='pending').map(v=>v.workId));this.stamp=m.generation+':'+m.epoch;this.outside=0;this.previous=Infinity;this.returnReady=false;}
 reset(){this.prepared.clear();this.outside=0;this.returnReady=false;this.previous=Infinity;}
 update(sample:{distance:number;dt:number;speed:number;command:boolean;valid:boolean},m:SeonmiMemory):{action:'depart'|'arrive';workIds:string[]}|null{
  if(this.stamp!==m.generation+':'+m.epoch){this.reset();this.stamp=m.generation+':'+m.epoch;}
  const {distance,dt,speed,command,valid}=sample,prev=this.previous;this.previous=distance;
  if(!valid||!Number.isFinite(distance)||distance<0||!Number.isFinite(speed)||dt<=0||dt>.25){this.outside=0;this.returnReady=false;return null;}
  if(!Number.isFinite(prev))return null;
  if(Math.abs(distance-prev)>Math.max(2,Math.abs(speed)*dt+1)){this.outside=0;this.returnReady=false;this.prepared.clear();return null;}
  const moving=command&&Math.abs(speed)>=.5;
  this.outside=moving&&distance>=80?this.outside+dt:0;
  const pending=m.visits.filter(v=>v.state==='pending'&&this.prepared.has(v.workId)).map(v=>v.workId);
  if(this.outside>=2-1e-8&&pending.length)return {action:'depart',workIds:pending};
  if(moving&&distance>=35)this.returnReady=true;
  const away=m.visits.filter(v=>v.state==='away').map(v=>v.workId);
  if(this.returnReady&&moving&&prev>25&&distance<=25&&away.length)return {action:'arrive',workIds:away};
  return null;
 }
}
