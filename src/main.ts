import {SM_SCOPE_T} from './ui/texts';
import { seawayFlags } from './seaway/flags';
import { resolveCourses, isSpatialStop, type ActivityId, type Course, type Stop } from './seaway/courses';
import { SeawayRun } from './seaway/run';
import type { ReachFrame } from './seaway/reach';
import { barToday, compassToday } from './seaway/today';
import { SeawayRecords } from './seaway/records';
import { SeawayUi, type SeawayCard, type SeawayEnd, type SeawayPhoto } from './seaway/ui';
import { SEAWAY_T, ROUTE_T, FOG_T } from './ui/texts';
import { sampleSeaFog, dawnFogClearTarget } from './fog/weather';
import { makeFogRoutePlan, readFogRoute, type FogRoutePlan } from './fog/route';
import { FogHud, FogAudio, FOG_NOTICE } from './fog/ui';
import { berthReady } from './play/berthing';
import { fmtLevel } from './ui/tide-card';
import type { PhotoInput } from './journal/journal';
import { SEUNGBONG_MAIN_T } from "./ui/texts";
import { createMappedRoad } from './render/archipelago-mapped-road';
import { createMappedLandArt, planMappedLandDecor, type MappedLandArt } from './render/mapped-land-assets';
import { DJ_MAP_T, UNDERSEA_T } from './ui/texts';
import { MAP_PIERS, mappedBridge, mappedWalks, mappedSoyaPractice, mappedGate, mappedWalkable, MAP_BRIDGE_ID, type MappedBridge, type MappedWalk } from './world/archipelago-mapped';
import { DJ_LAND_T } from './ui/texts';
import { DJ_ARCH_T } from './ui/texts';
import { VILLAGE_COPY } from "./ui/texts";
import { DEOKJEOK_COPY } from "./ui/deokjeok-controller-copy";
import { SOYA_T_TEXT } from './ui/texts';
import { IJAK_CORE_T } from './ui/texts';
import './styles.css';
import './ui/neighbor.css';
import './ui/neighbor-map.css';
import './ui/neighbor-journal.css';
import type { Voyage } from './play/voyage';
import type { MooringController } from './ui/mooring-controller';
import type { RouteHints } from './ijak/route-hints';
import type { SailingFeedback } from './ui/sailing-feedback';
import { nightFade, nightOf } from './render/harbor-lamp';
import { SeaScene, lightAtHour } from './render/sea-scene';
import { loadHeightfield } from './world/heightfield';
import { loadHorizon } from './world/horizon-data';
import { PROTOTYPE_MODEL, level, maxOver, nextExtreme, nextSpringNeap, type TideModel } from './tide';
import { GameClock } from './play/clock';
import { PORT, PortTravel, portsOf, type PortPlan, type TripState } from './play/port-travel';
import { PortTransition } from './play/port-transition';
import { portArrivalText } from './ui/port-card-text';
import { TideCard, compText } from './ui/tide-card';
import type { TideFile } from './tide/tide-file';
import { layoutMsgs, watchMsgsLayout } from './ui/layout';
import { IslandLabels, shelterLabelSpecs, type LabelSpec } from './ui/labels';
import { headingFromBearing, isNoLanding, distToSegment, loadPlaces, nearestCard, toGamePlaces, type CardZone, type Places } from './world/places';
import { planPier, planTrees } from './world/props-plan';
import { Actors, type BoatVisualState, type MarkerSpec } from './render/actors';
import { loadModels, type ModelId } from './render/model-library';
import { coastalPlan, pierModelsSkipped } from './world/coastal-plan';
import { PIER, buildPierSites, pierLocal, pierPoint, rampY, pierBoatCollision, harborHullBlocked, type PierSite, type Berth } from './world/pier-plan';
import { HARBOR, makeHarbor } from './world/harbor';
import { harborModelsSkipped, planHarbor } from './world/harbor-plan';
import { CoastalBatches } from './render/coastal-batches';
import { HarborLamp } from './render/harbor-lamp';
import { PierMooringVisual } from './render/pier-visual';
import { surfaceHeight } from './render/coastal-grid';
import { Trails } from './render/trails';
import { BOAT_LIMIT_FRAC, PlaySession, type Start } from './play/session';
import { PlayInput } from './play/input';
import { CamFollow } from './play/cam-follow';
import { Lever, formatKnots } from './play/lever';
import { LeverNotice } from './play/lever-notice';
import { CameraRig, boatFov, camFloor, followPose } from './play/camera';
import { findDeep } from './play/boat';
import { Track } from './play/track';
import { StampBook } from './journal/stamps';
import { Journal } from './journal/journal';
import { ChartVisits, chartRecordState } from './journal/chart-records';
import { openJournalStore, dataUrlToBlob } from './journal/store';
import { JournalUi, JT } from './ui/journal-ui';
import { PhotoFlow, type ObsSpot } from './photo/flow';
import { FACTS, isCardId, type CardId } from './data/island-facts';
import { loadIslands } from './data/islands';
import { loadPortal } from './data/island-portal';
import { loadChart } from './data/incheon-chart';
import { loadRegistry } from './data/island-registry';
import { neighbors, getNeighbor } from './data/neighbors';
import { aboutHtml } from './ui/about';
import { CT, IslandCardUi } from './ui/island-card';
import { Toaster } from './ui/toast';
import { PlayHud } from './ui/play-hud';
import { PierHud } from './ui/pier-hud';
import { Guide, guideTextOf } from './play/guide';
import { DEFAULT_REGION, pickTidePlaces, regionForTerrain } from './data/regions';
import { DJ_TEST_PIER_ID, TRAVEL_IDS, TRAVEL_NAMES, TRAVEL_STORAGE, decodeTravelState, departureAllowed, prepareArrival, withDeokjeokTestPier, testWalkBounds, verifyArrival, tideEnvelope, departureWait, type TravelRegion, type TravelState } from './play/region-travel';
import { MapSheet, buildMapSpec, MAPT } from './ui/map-sheet';
import { IncheonChart } from './ui/incheon-chart';
import { buildItems } from './ui/incheon-view';
import { MapTabs } from './ui/map-tabs';
import { MiniMapUi } from './ui/mini-map';
import { MINI } from './ui/mini-map-view';
import { GameAudio, onFirstGesture } from './audio/audio';
import { shoreDistance, waveGain } from './audio/synth';
import { sailingFeatures } from './play/sailing-features';
import { underseaFeatures, underseaReason, depthSample, isPuldeungPair } from './play/undersea';
import type { UnderseaPanel } from './ui/undersea-panel';
import type { UnderseaLook, UnderseaLookState } from './ui/undersea-look';
import type { ChartDepths, DepthMark } from './ui/chart-depths';
import type { DeedId } from './journal/seamanship';
import { canCaptureUnderseaPair, canCaptureExposedPair, underseaPairCamera, underseaPhotoInput, commitUnderseaPhoto } from './photo/undersea-pair';
import './ui/undersea-hud.css';
import { SailingSight } from './ui/sailing-sight';
import { SAILING_T } from './ui/texts';
import { SettingsStore, deviceStore, effectiveCalm, watchReducedMotion } from './settings/settings';
import { FORM_T, HELM_T, HUD_T, INC_T, SET_T, SYS_T, PIER_T, NEIGHBOR_UNAVAILABLE_T, PORT_T } from './ui/texts';
import { gfxFlags, gfxQuery, isTier } from './render/gfx/gfx-flags';
import { sampleSeaWave, boatWavePose } from './render/gfx/waves';
import { FpsMeter } from './ui/perf-meter';
import { Rollbook } from './ui/rollbook';
import { UnifiedSearch } from './ui/search';
import { puldeungSlowZone } from './play/slow-zone';
import type { FormReason } from './play/form';
import {loopFlags} from './ijak/loop-flags';
import type {LoopSpots} from './ijak/spots';
import type {RestController} from './ijak/rest-controller';
import type {RewindController} from './ijak/rewind-controller';
import {drawComparison,restoreComparison} from './ijak/rewind-render';
import {ACTIVE_VILLAGE_ROUTE} from './village/routes';
import type {ChainController} from './village/chain';
import type {TunesController} from './village/tunes';
import type {LookController,LookTarget} from './village/look';
import type {BookController} from './village/book';
import type {TideVillage} from './ijak/tide-village';
import type {VillageController} from './village/board';
import type {VillageAsks} from './village/asks';
import {TideReader,forecastAt,phaseAt} from './tide/reading';
import {rate} from './tide/model';
import {noteText,hintName} from './village/notes';
import {VILLAGE_T, REST_T, LOOP_ACTION_T} from './ui/texts';
import type { IjakController, IjakFeatures } from './ijak/controller';
import type { IjakLayout } from './ijak/layout';
import type { SoijakLayout } from './soijak/layout';
import type { SoijakController } from './soijak/controller';
import type { SoijakScene } from './render/soijak-scene';
import { SOIJAK_FEATURES } from './data/soijak-content';
import { islandWeather, weatherFog } from './ijak/ambience';
import type { DeokjeokController } from './deokjeok/controller';
import type { DeokjeokLayout } from './deokjeok/layout';
import type { BoatDecoration } from './render/boat-decoration';
import { activeFlag } from './deokjeok/memory';
import type { MungapAboard } from './mungap/aboard';
import './archipelago/archipelago.css';
import { archipelagoGuideSpots, resolveArchipelagoEntry, archipelagoStart } from './archipelago/entry';
import { trainingPlaces, trainingGroundBlocked, trainingBerthsValid, deokjeokTrainingWalkable, guardedTrainingWalk, buildMungapTrainingLayout, mungapTrainingWalkable, mungapTrainingNode, GAME_MUNGAP_PIER, GAME_SOYA_PIER, type MungapTrainingLayout } from './archipelago/landing';
import { minMungapHullDepth } from './mungap/layout';
import { gardenBlocksPoint } from './mungap/garden';
import type { MeokPanel } from './archipelago/meok-panel';
import type { BoatShorePanel } from './archipelago/shore-panel';
import type { ArchipelagoCabin } from './archipelago/cabin';
import { encodeU16 } from './world/heightfield';
import { MUNGAP_ABOARD_T } from './ui/texts';
import { SOIJAK_MAIN_T } from './ui/texts';
import { isMungapOptIn, isDeokjeokTestEnabled } from './data/rollbook-content';
import type { SoyaLayout } from './soya/layout';
import { soyaTidalStatus, inSoyaTidalSpur } from './soya/layout';
import { buildArchipelagoTrainingBridge, trainingBridgeWalkGate, TRAINING_BRIDGE_PASS,TRAINING_BRIDGE_LABEL } from './world/archipelago-training-bridge';
import { createDeokjeokBridgeVisual } from './render/deokjeok-bridge-scene';
import type { DeokjeokBicycle } from './deokjeok/bicycle';
import type { SoyaController,SoyaCameraPose } from './soya/controller';
import type { SoyaScene } from './soya/scene';
import type { SoyaEcology } from './soya/ecology';
import { CanvasTexture, SRGBColorSpace, Vector3, type Texture } from 'three';
import {SEONMI_START, SEONMI_SITE, SeonmiStopGate, seonmiDistance} from './seonmi/navigation';
import {SeonmiVisitTracker, type SeonmiMemory} from './seonmi/model';
import type {SeonmiLight} from './render/seonmi-light';
import type {SeonmiScope} from './ui/seonmi-scope';
import type {SeonmiPanel} from './ui/seonmi-panel';
import { tidePhase } from './soya/shoreline';

import type { SeungbongController } from './seungbong/controller';
import { resolveSeungbongFeatures } from './seungbong/features';
import type { SeungbongLayout } from './seungbong/layout';
import { SeungbongTrailGuide } from './seungbong/trail-guide';
import './ui/seungbong-trail-guide.css';

/** 운영에서 쾌속정 변신을 켠다. 필요할 때 빌드 설정으로 끌 수 있고 시험 통로는 DEV에서만 남는다. */
const FORM_ENABLED = import.meta.env.DEV || import.meta.env.VITE_SPEEDBOAT !== '0';

/** 단계 2에서 만드는 물때 파일(src/data/tide.json). 없으면 0단계 시안의 2성분 모형을 쓴다. */
const tideFiles = import.meta.glob<TideFile>('./data/tide.json', { eager: true, import: 'default' });
const tideFile: TideFile | undefined = Object.values(tideFiles)[0];
const model: TideModel = tideFile?.model ?? PROTOTYPE_MODEL;
function modelFingerprint():string {
  if (!tideFile) return 'prototype-m2-s2-v1';
  let h=2166136261;
  for(const c of JSON.stringify(model)) h=Math.imul(h^c.charCodeAt(0),16777619);
  return 'tide-'+(h>>>0).toString(16).padStart(8,'0');
}
/**
 * 이 화면이 여는 바다: 주소의 ?terrain=<지형 이름>, 없으면 대이작도 권역.
 * 카드 목록, 물때 장소의 역할, 안내 말풍선, 시작 물때 어긋남은 권역 설명(src/data/regions.ts)에서 읽는다.
 * 권역 설명이 없는 지형(실험용)이면 region이 null이고, 첫 모래톱만 쓰는 기본 동작이다.
 */
const terrainName = new URLSearchParams(location.search).get('terrain') ?? DEFAULT_REGION.terrain;
const region = regionForTerrain(terrainName);
const DJ_BUILD=import.meta.env.VITE_DJ_ARCHIPELAGO==='1';
const entryParams=new URLSearchParams(location.search);
const rawMungap=isMungapOptIn(location.search)&&entryParams.getAll('mungap').length===1;
const rawSoya=terrainName==='deokjeok'&&!rawMungap&&import.meta.env.DEV&&import.meta.env.VITE_SOYA_CORE!=='0'&&entryParams.getAll('soya').length===1&&entryParams.get('soya')==='1';
let travelState: TravelState | null = null;
if (DJ_BUILD||(!rawMungap&&!rawSoya)) {
  try { travelState = decodeTravelState(sessionStorage.getItem(TRAVEL_STORAGE), terrainName); } catch { /* private browser */ }
}
const djEntry=resolveArchipelagoEntry({ terrain:terrainName,search:location.search,enabled:DJ_BUILD,
  mungapOnly:rawMungap,soyaTrial:rawSoya,deokTrial:isDeokjeokTestEnabled(location.search),handoff:travelState });
const DJ_INTEGRATED=djEntry.integrated;
const MUNGAP_ONLY=djEntry.kind==='mungapOnly';
const MUNGAP_ENABLED=djEntry.boatWorkshop;
const DEOKJEOK_TEST_ENABLED = !DJ_INTEGRATED&&isDeokjeokTestEnabled(location.search);
const SOYA_ENABLED = terrainName === 'deokjeok' && !MUNGAP_ONLY && import.meta.env.VITE_SOYA_CORE !== '0' &&
  !(import.meta.env.DEV && entryParams.get('soya') === '0');
const SOYA_TRIAL = rawSoya&&!DJ_INTEGRATED;
const DJ_MEOK=DJ_INTEGRATED&&import.meta.env.VITE_DJ_MEOK!=='0';
const DJ_SHORE=DJ_INTEGRATED&&import.meta.env.VITE_DJ_SHORE!=='0';
const DJ_POT=DJ_INTEGRATED&&import.meta.env.VITE_DJ_POT_DECORATION!=='0';
const DJ_MUSIC=DJ_INTEGRATED&&import.meta.env.VITE_DJ_DRAWER_MUSIC!=='0';
const DJ_LAND=DJ_INTEGRATED&&import.meta.env.VITE_DJ_LAND!=='0';
const DJ_MAP_LAND=DJ_LAND&&new URLSearchParams(location.search).get('land')==='map';
const SM_BUILD=import.meta.env.VITE_SEONMI==='1'||(import.meta.env.DEV&&import.meta.env.VITE_SEONMI!=='0');
const SM_ENABLED=DJ_INTEGRATED&&SM_BUILD;
let seonmiLight:SeonmiLight|undefined, seonmiScope:SeonmiScope|undefined,seonmiTheatre:SeonmiPanel|undefined;
let smButton:HTMLButtonElement|undefined,smMemory:SeonmiMemory|undefined,smReady=false,smPending=false,smEpoch=0,smTransition=false;
const smGate=new SeonmiStopGate(),smTracker=new SeonmiVisitTracker();
let smPerformance:HTMLAudioElement|undefined,smUnfold:HTMLAudioElement|undefined;
let smPerformanceUrl:string|null=null,smUnfoldUrl:string|null=null,smAudioEpoch=0;
function stopSmAudio(){smAudioEpoch++;for(const a of [smPerformance,smUnfold])if(a){a.pause();a.currentTime=0;}}
function revokeSmAudioUrls(){if(smPerformanceUrl){URL.revokeObjectURL(smPerformanceUrl);smPerformanceUrl=null;}if(smUnfoldUrl){URL.revokeObjectURL(smUnfoldUrl);smUnfoldUrl=null;}}
function playSmClip(kind:'performance'|'unfold',target:HTMLAudioElement|undefined,offsetSec:number):void{
  if(!target||!settings.value.sound||document.hidden)return;
  const start=()=>{try{target.currentTime=Math.max(0,offsetSec);void target.play().catch(()=>{});}catch{}};
  if(import.meta.env.MODE==='offline'){
    const existing=kind==='performance'?smPerformanceUrl:smUnfoldUrl;
    if(existing){if(!target.src)target.src=existing;start();return;}
    const epoch=smAudioEpoch;
    void fetch(import.meta.env.BASE_URL+'audio/seonmi/'+kind+'.mp3')
      .then(r=>{if(!r.ok)throw Error('Missing seonmi clip');return r.blob();})
      .then(blob=>{
        const url=URL.createObjectURL(blob);
        if(kind==='performance'){if(smPerformanceUrl)URL.revokeObjectURL(smPerformanceUrl);smPerformanceUrl=url;}
        else{if(smUnfoldUrl)URL.revokeObjectURL(smUnfoldUrl);smUnfoldUrl=url;}
        if(epoch!==smAudioEpoch||!settings.value.sound||document.hidden)return;
        target.src=url;start();
      }).catch(()=>{});
    return;
  }
  start();
}
function interruptSm(){seonmiScope?.close();seonmiTheatre?.interrupt();smGate.reset();smTracker.reset();smReady=false;smTransition=false;smEpoch++;stopSmAudio();}
let mungap: MungapAboard | undefined;
let bike:DeokjeokBicycle|undefined;
let meokPanel:MeokPanel|undefined;
let boatShore:BoatShorePanel|undefined;
let cabin:ArchipelagoCabin|undefined;
let discardMungapFrame = false;
let cabinButton:HTMLButtonElement|undefined;
let cabinStopped=0;
function archOpen(){return !!(meokPanel?.isOpen||boatShore?.isOpen||cabin?.isOpen||seonmiScope?.isOpen||seonmiTheatre?.isOpen);}
let travelBusy = false;
let travelSerial = 0;
// Island activities are scoped to this region; the old world remains available by build switch.
const IJAK_ENABLED = region?.id === 'ijak' && import.meta.env.VITE_IJAK_REMASTER !== '0' &&
  !(import.meta.env.DEV && new URLSearchParams(location.search).get('ijak') === '0');
const ijakFeatures: IjakFeatures = {
  walks: import.meta.env.VITE_IJAK_WALKS !== '0',
  music: import.meta.env.VITE_IJAK_MUSIC !== '0',
  residents: import.meta.env.VITE_IJAK_RESIDENTS !== '0',
  exhibit: import.meta.env.VITE_IJAK_EXHIBIT !== '0',
  ambience: import.meta.env.VITE_IJAK_AMBIENCE !== '0',
};
// DA-1: keep the feature off by default pending the wind-reading integration.
const fogPreview=import.meta.env.DEV && entryParams.getAll('preview').length===1 && entryParams.get('preview')==='fog';
const FOG_AVAILABLE=(fogPreview || import.meta.env.VITE_FOG_READING==='1') && !MUNGAP_ONLY;
const fogEnv=fogPreview?{...import.meta.env,VITE_SEAMARK:'1',VITE_SEAMANSHIP:'1',VITE_SEAWAY_PICK:'1',VITE_SEAWAY_GUIDE:'1',VITE_SEAWAY_CLOSE:'1',VITE_LOOP1_REST:'1',VITE_LOOP1_BOARD:'1',VITE_JOURNAL_TABS:'1'}:import.meta.env;
const loop=loopFlags(fogEnv,location.search,IJAK_ENABLED,ijakFeatures.walks,ijakFeatures.residents,ijakFeatures.music);
let fogPlan:FogRoutePlan|null=null;
let currentFog=sampleSeaFog({enabled:false,time:0,clockOffset:0,boating:false});
let fogHud:FogHud|undefined;
const fogAudio=new FogAudio();
const fogEnabled=()=>FOG_AVAILABLE&&settings.value.fogEnabled;
function fogReading(){
  const p=play;
  return readFogRoute(fogEnabled()?fogPlan:null,seawayRun,{x:p?.boat.x??0,z:p?.boat.z??0,h:p?.boat.h??0,aboard:p?.mode==='boat'});
}
const sailing = {
  ...sailingFeatures(fogEnv,location.search,MUNGAP_ONLY ? '' : region?.id ?? ''),
  residentsAvailable: IJAK_ENABLED && ijakFeatures.residents,
};
const seaway = seawayFlags(fogEnv, location.search, MUNGAP_ONLY ? '' : region?.id ?? '');
const seawayRun = new SeawayRun();
const seawayRecords = new SeawayRecords();
let seawayCourses: Course[] = [];
let seawayUi: SeawayUi | undefined;
let voyage: Voyage | undefined;
let hands: MooringController | undefined;
let routeHints: RouteHints | undefined;
let feedback: SailingFeedback | undefined;
let sight: SailingSight | undefined;

function updateLabels():void {
  const visible=sight?.update(sea.camera,innerWidth,innerHeight,play?.lv ?? 0,
    started && compassOn() && !play?.uiLock, !!feedback?.knows('nav'),
    nightFade(nightOf(sea.U.uLight.value))>0);
  labels.update(sea.camera,innerWidth,innerHeight,visible,{...sea.fogRange(),strength:currentFog.strength});
}
let stayId = 0;
let lessonGeneration = -1;
let informed = false;
let spots:LoopSpots|undefined;
let village:VillageController|undefined;
let asks:VillageAsks|undefined;
let tideVillage:TideVillage|undefined;
let tideReader:TideReader|undefined;
let rest:RestController|undefined;
let rewind:RewindController|undefined;
let chain:ChainController|undefined;
let tunes:TunesController|undefined;
let look:LookController|undefined;
let book:BookController|undefined;
let lookTargets:LookTarget[]=[];
let notebookHtml=()=>'';
let chainPeopleHtml=()=>'';
let tunesPeopleHtml=()=>'';
let loopEpoch=0;
let restFrame=false;
let suppressArrival=false;
let ijak: IjakController | undefined;
let deokjeok: DeokjeokController | undefined;
let boatDecoration: BoatDecoration | undefined;
let waitArrivalButton: HTMLButtonElement | undefined;
let worldLimit = 0;
let soijak: SoijakController | undefined;
let soijakSurface: (x:number,z:number)=>number|null = ()=>null;
let seungbongSurface: (x:number,z:number)=>number|null = ()=>null;
let soya: SoyaController | undefined;
let soyaScene: SoyaScene | undefined;
let soyaEcology: SoyaEcology | undefined;
let soyaCameraActive = false;
let soyaQuiet = false;
let soyaQuietButton: HTMLButtonElement | null = null;
let soyaSavedFov = 55;
function restoreSoyaCamera(): void {
  if (!soyaCameraActive) return;
  soyaCameraActive = false;
  sea.camera.clearViewOffset();
  sea.camera.aspect = innerWidth / innerHeight;
  sea.camera.fov = soyaSavedFov;
  sea.camera.updateProjectionMatrix();
  rig.snap();
}
function applySoyaCamera(pose:SoyaCameraPose):void {
  if(!soyaCameraActive){soyaCameraActive=true;soyaSavedFov=sea.camera.fov;}
  const camera=sea.camera;
  camera.position.set(pose.x,pose.y,pose.z);
  camera.fov=pose.fov;
  const {frame:aperture}=pose;
  if(aperture&&aperture.width>0&&aperture.height>0){
    camera.setViewOffset(aperture.width,aperture.height,-aperture.left,-aperture.top,innerWidth,innerHeight);
  }else{
    camera.clearViewOffset();
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
  }
  camera.lookAt(pose.x+Math.sin(pose.yaw)*Math.cos(pose.pitch),
    pose.y+Math.sin(pose.pitch),pose.z+Math.cos(pose.yaw)*Math.cos(pose.pitch));
  sea.setShadowFocus(null);
}

const seungbongFeatures = resolveSeungbongFeatures(import.meta.env,location.search,import.meta.env.DEV,region?.id??'');
let seungbong: SeungbongController | undefined;
let seungbongTrailGuide: SeungbongTrailGuide | undefined;
/**
 * 시작 시각 이동(시간). 놀이를 시작하고 풀등이 드러나기까지 실제 3분 안팎이 되도록 시작을 앞뒤로 옮기는 설정값이다.
 * 물때 파일을 새로 맞춘 뒤 `npm run tide:start`를 돌려 보고, 안내하는 값을 권역 설명(src/data/regions.ts)의 startShiftH에 넣는다. 기본 모형은 0으로 3.0분이다.
 * 시작을 옮기면 화면 시계도 같은 만큼 옮겨진다(물때와 시각의 관계는 그대로).
 */
const START_SHIFT_H = region?.startShiftH ?? 0;
const START = (tideFile?.start ?? 1.13) + START_SHIFT_H;
const clock = new GameClock(travelState?.t ?? START, travelState?.comp ?? 60, travelState?.clockOffset ?? tideFile?.clockOffset ?? 7 - 1.13);
/** 설정(시간 압축·소리·흔들림 줄이기·성능 보기·글자 크게)은 이 기기 안에만 저장된다. 소리는 첫 누름 뒤에 켠다. */
const settings = new SettingsStore(deviceStore());
const audio = new GameAudio(settings.value.sound);
let osReduceMotion = false;
clock.comp = travelState?.comp ?? settings.value.comp;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// 3D 렌더러를 만들기 전에도 선택한 체험과 도움말을 표시한다.
if (MUNGAP_ONLY) {
  const intro=$('start').querySelector('p');
  if(intro) intro.textContent=MUNGAP_ABOARD_T.intro;
  $('stMungap').hidden=true;
}
// 롤북은 3D 렌더러 초기화 전에도 열 수 있는 독립적인 도움말이다.
if(DJ_BUILD&&!MUNGAP_ONLY&&!SOYA_TRIAL){
  const links=document.createElement('nav');links.className='dj-journey-links';links.setAttribute('aria-label',DJ_ARCH_T.main01);
  for(const [title,query] of [[DJ_ARCH_T.main02,'?terrain=deokjeok&deokjeok=0'],[DJ_ARCH_T.main03,'?terrain=deokjeok&deokjeok=0&entry=meok'],...(SM_BUILD?[[SM_SCOPE_T.text01,'?terrain=deokjeok&deokjeok=0&entry=seonmi']]:[]),...(import.meta.env.VITE_DJ_LAND!=='0'?[[DJ_MAP_T.link,'?terrain=deokjeok&deokjeok=0&land=map']]:[])]){
    const link=document.createElement('a');link.href=query;link.textContent=title;links.append(link);
  }
  if(!travelState)$('stMungap').before(links);
}
const archipelagoGuidance={enabled:DJ_INTEGRATED,meok:DJ_MEOK,shore:DJ_SHORE,pottery:DJ_POT,cabin:DJ_INTEGRATED,music:DJ_MUSIC,landDeokjeok:false,landSoya:false,landMungap:false,bridgeNavigation:false,bridgeWalk:false,tidalWalk:false,mappedDowu:false,mappedSoya:false,mappedSoyaLinked:false,mappedMungap:false,mappedBridge:false,seonmi:false};
const undersea = underseaFeatures(import.meta.env, location.search, MUNGAP_ONLY ? '' : region?.id ?? '');
if(undersea.depth||undersea.look)sailing.craftAvailable=true;
const rollbook = new Rollbook({mungap:MUNGAP_ENABLED,sailing,undersea,archipelago:archipelagoGuidance,seaway:seaway.guide&&(region?.id==='ijak'||DJ_INTEGRATED&&DJ_MEOK&&MUNGAP_ENABLED),seawayInk:seaway.ink&&(region?.id==='ijak'||DJ_INTEGRATED&&DJ_MEOK&&MUNGAP_ENABLED),seawayFog:FOG_AVAILABLE&&seaway.close&&region?.id==='ijak'},loop);
const search = new UnifiedSearch();
search.getMungapContext=()=>({enabled:MUNGAP_ENABLED,archipelago:archipelagoGuidance});
// 그래픽 장치가 없어도 롤북과 섬 명부를 검색할 수 있다.
search.getData = () => ({ sailing, registry: loadRegistry(), chart: loadChart(), islands: loadIslands(), journal: null, spots: [], neighbors, undersea });
search.canSelect = (item) => item.kind === 'rollbook';
search.onSelect = (item) => {
  if (item.kind === 'rollbook' && item.section) rollbook.openChapter($('stRollbook'), item.section, item.id);
};
const canvas = $<HTMLCanvasElement>('view');
const sea = new SeaScene(canvas, undefined, gfxFlags(import.meta.env,location.search), gfxQuery(location.search,import.meta.env.DEV), settings.value.gfx);
const card = new TideCard(model, { crest: terrainName === 'deokjeok' ? null : -2.0 });
const labels = new IslandLabels($('labels'));
const toaster = new Toaster($('toast'));
const stamps = new StampBook();
const actors = new Actors();
sea.setBoat(actors.boat);
const trails = new Trails(sea.U.uLight);
/** 지나온 길(구상 08, M-2): 15 m마다 점 하나, 400개까지. 3D 물결·발자국(trails)과는 따로이고 기기에 저장하지 않는다 */
const track = new Track();
const loadedModels: ModelId[] = [];
let coast: CoastalBatches | undefined;
let mappedLandArt: MappedLandArt | undefined;
/** 등대 불빛(항구 설계서 6-5). 불빛이 있는 항구가 없으면 만들어지지 않는다 */
let lamp: HarborLamp | undefined;
let pierVisual: PierMooringVisual | undefined;
let activePierTarget: Berth | null = null;
let pierSignPositions: {pierId: string; x: number; z: number}[] = [];
sea.scene.add(actors.group, trails.group);
const input = new PlayInput(canvas, $('stick'), $('knob'), $('run'));
const hud = new PlayHud();
const pierHud = new PierHud();
const rig = new CameraRig();
const camFollow = new CamFollow();
let lookSeen = 0;
/** 배·사람·걷기·경고를 맡는 놀이 상태. 지형을 불러온 뒤(init)에 만든다. */
let play: PlaySession | null = null;
const lever = new Lever();
const leverNotice = new LeverNotice();
let shownLeverStep = lever.step;
input.leverHooks = {
  active: leverMode,
  step(direction) {
    if (canOperateLever() && (direction === 1 ? lever.up() : lever.down())) syncHelm();
  },
  neutral: neutralLeverIfNeeded,
};
let journal: Journal | null = null;
let journalUi: JournalUi | null = null;
let photo: PhotoFlow | null = null;
let depths: ChartDepths | undefined;
let underseaPanel: UnderseaPanel | undefined;
let underseaLook: UnderseaLook | undefined;
let pairBusy = false;
let pairConfirm: HTMLDialogElement | undefined;
let underseaGuideShown = false;
const exposedNotices = new Set<string>();
let obsSpots: ObsSpot[] = [];
/** 섬 카드(9단계): 관광공사 자료와 카드 화면, 카드가 열리는 구역, 지금 열 수 있는 카드 */
const islands = loadIslands();
const registry = loadRegistry();
const portal = loadPortal();
let cardUi: IslandCardUi | null = null;
let cardZones: CardZone[] = [];
let nearCard: CardId | null = null;
const noticedCards = new Set<CardId>();
/** 이번 놀이에서 안내를 이미 띄운 대합실(항구 상세 설계서 8-3) */
const noticedShelters = new Set<string>();
const openedCards = new Set<CardId>();
/** 처음 10분 안내(10단계): 흐름 순서대로 말풍선을 한 번씩. 놀이를 시작한 뒤 흐른 실제 초와 풀등 꼭대기 높이 */
const guide = new Guide();
let guideT = 0;
let barCrest: number | null = null;
/** 해도 시트(10단계) */
let mapSheet: MapSheet | null = null;
let incheon: IncheonChart | null = null;
let mapTabs: MapTabs | null = null;
let portTravel: PortTravel | null = null;
const portLevelAt = (t: number): number => level(model, t);
const portTransition = new PortTransition({
  syncLocks: () => { syncLocks(); syncButtons(); },
  setCurtain: (phase) => {
    const fade = $('portFade');
    if (phase === 'hidden') {
      fade.classList.remove('on', 'out');
      fade.hidden = true;
    } else if (phase === 'cover') {
      fade.hidden = false;
      fade.classList.remove('on', 'out');
      void fade.offsetWidth;
      fade.classList.add('on');
    } else {
      fade.classList.add('out');
      fade.classList.remove('on');
    }
  },
});

// 검색으로 지역 해도에서 들어온 경우에만 정상적인 뒤로 동작에서 탭을 복원한다.
let neighborReturnToSea = false;

function neighborReading(): boolean {
  return Boolean(incheon?.neighborActive || journalUi?.neighborActive);
}
function canOpenNeighbor(): boolean {
  return started && !!play && !play.missedOpen && !play.warnOn && !clock.skipping && !archOpen() && !smTransition &&
    !photo?.isOpen && !photo?.fullAsking && !rollbook.isOpen && !soijak?.isOpen && !mungap?.isOpen && !soya?.isOpen && !seungbong?.isOpen &&
    !ijak?.isOpen && !deokjeok?.isOpen && !hands?.isOpen && !restBusy();
}
function neighborActivityChanged(active: boolean): void {
  if (active) {
    input.releaseAll();
    neutralLeverIfNeeded();
    mapSheet?.ui.cancelPointer();
    seungbong?.cancel();
  }
  syncLocks();
}
// 다시 열기·시트 전체 닫기에서 미뤄 놓은 선택과 정지 사유를 없앤다.
function clearNeighborReading(): void {
  neighborReturnToSea = false;
  incheon?.exitNeighbor(false);
  journalUi?.exitNeighbor();
}
/** 작은 해도(구상 08): 놀이 화면 오른쪽 위의 작은 지도와, 다시 그리는 때를 재는 시계 */
let miniUi: MiniMapUi | null = null;
let miniT = 0;
let chartVisits: ChartVisits | null = null;
/** 시작 화면이 떠 있는 동안 생긴 안내(저장소를 못 쓸 때): 놀이를 시작하면 한 번 보여 준다 */
let pendingNotice: string | null = null;
let startPose: Start = { x: 0, z: 0, h: 0 };
let surfaceAt: (x: number, z: number) => number = () => 0;
let pierSites: PierSite[] = [];
/** 카메라만 상판을 장애물로 쓴다. 선박의 수심은 원래 높이장으로 계산한다. */
function cameraGround(x: number, z: number): number {
  let y = Math.max(surfaceAt(x, z), soijakSurface(x,z) ?? -Infinity, seungbongSurface(x,z) ?? -Infinity);
  for (const site of pierSites) {
    const { s, t } = pierLocal(site, x, z);
    if (s >= 0 && s <= site.len && Math.abs(t) <= 1.5) y = Math.max(y, 5.1);
    else if (site.ramp && s >= -site.ramp.length && s < 0 && Math.abs(t) <= 1) y = Math.max(y, rampY(site, s, t));
  }
  return y;
}
let heightAtFn: (x: number, z: number) => number = () => 0;
/** 사람 자리 둘레 r m 안의 가장 가까운 대합실(장소가 열릴 때 항구에서 채운다) */
let shelterNearFn: (x: number, z: number, r: number) => { id: string } | null = () => null;
let high = false;
let simT = 0;
let started = travelState !== null;
let showPerf = settings.value.perf;
let uiT = 0;
/** 성능 보기용 fps 세기. 게임 쪽 dt는 0.05초로 잘라 쓰므로 실제로 흐른 시간을 따로 넣는다 */
const meter = new FpsMeter();

function moonBrightness(t: number): number {
  const s2 = model.terms.find((c) => c.name === 'S2');
  const m2 = model.terms.find((c) => c.name === 'M2');
  const beatH = s2 && m2 ? 360 / (s2.speed - m2.speed) : 354.37;
  return (1 + Math.cos((2 * Math.PI * t) / (2 * beatH))) / 2;
}

/** 시트를 연 단추(닫을 때 초점을 돌려 줄 자리) */
let sheetOpener: HTMLElement | null = null;
/** 해도에서 상세 카드나 항해록을 열었을 때 닫으면 원래 해도로 돌아간다. */
let journalSearchBack:(()=>void)|undefined;
let chartReturnFocus: HTMLElement | null = null;

/** 열린 시트를 모두 닫는다. 닫힌 시트는 inert로 두어 Tab 키가 들어가지 못하게 한다. */
function shutSheets(): void {
  clearNeighborReading();
  $('turnQuestion').hidden = true;
  mapSheet?.dismissSeamark();
  incheon?.cancelPointer();
  mapSheet?.ui.cancelPointer();
  document.querySelectorAll<HTMLElement>('.sheet.open').forEach((el) => {
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
  });
}
function closeSheets(): void {
  journalSearchBack=undefined;
  const wasOpen = !!document.querySelector('.sheet.open');
  const wasMap=$('seaMap').classList.contains('open');
  shutSheets();
  syncLocks();
  refreshMini();
  if(seawayRun.course?.id==='ink')syncSeawayStrip();
  if (wasOpen) sheetOpener?.focus({ preventScroll: true });
  sheetOpener = null;
  chartReturnFocus = null;
  if(wasMap && play) village?.resumeAfterMap(play,loopBlocked());
  else if(wasOpen) village?.cancelMapRestore();
}
function restBusy():boolean { return !!rest?.isOpen || !!rest?.active || !!rewind?.active; }
function loopLocked(excludeUndersea=false):boolean {return (!excludeUndersea && (!!underseaPanel?.isOpen || pairBusy)) || archOpen() || !!hands?.isOpen || restBusy() || !!chain?.isOpen || !!tunes?.isOpen || !!village?.isOpen || !!ijak?.panel.menuOpen;}
function closeLoop():void {
  closeUndersea();
  photo?.cancelPendingJournal();
  rest?.cancel();
  rewind?.cancel(false);
  chain?.close(); tunes?.close();
  look?.cancel(); book?.pause();
  asks?.pause();
  village?.close();
  ijak?.panel.closeMenu(false);
}
function resetLoop():void {
  loopEpoch++;
  closeLoop();
  village?.reset();
  asks?.reset();
  chain?.reset(); tunes?.reset();
  tideVillage?.reset();
  tideReader?.reset();
  toaster.resetQueue();
}
function loopSync():void {
  input.quarantineMovement();
  input.resetRun();
  input.releaseAll();
  syncLocks();
  syncButtons();
}
function loopBlocked():boolean {
  return archOpen() || smTransition || !started || document.hidden || !!hands?.isOpen || !!play?.warnOn || !!play?.missedOpen || travelBusy || portTransition.busy ||
    !!photo?.isOpen || !!photo?.fullAsking || !!soijak?.isOpen || !!soijak?.isTelescope || !!soijak?.isResting || !!seungbong?.isOpen ||
    rollbook.isOpen || search.isOpen || !!document.querySelector('.sheet.open');
}
function openSheet(id: string): void {
  if (archOpen() || smTransition || portTransition.busy || hands?.isOpen) return;
  if ((id==='seawayPick'||id==='seawayEnd') && started && (play?.warnOn || play?.missedOpen || clock.skipping || photo?.isOpen || photo?.fullAsking)) return;
  journalSearchBack=undefined;
  closeLoop(); ijak?.cancel(); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel();
  seungbong?.cancel(); meokPanel?.interrupt();
  photo?.cancelPendingJournal();
  const active = document.activeElement as HTMLElement | null;
  const fromChart = $('seaMap').classList.contains('open');
  chartReturnFocus = fromChart && (id === 'islandCard' || id === 'journal')
    ? (active && $('seaMap').contains(active) ? active : $('mapSearch')) : null;
  const opener = document.querySelector('.sheet.open') ? sheetOpener : active && active !== document.body ? active : null;
  shutSheets();
  const el = $(id);
  el.inert = false;
  el.classList.add('open');
  fogAudio.stop();
  if(id==='seawayPick')syncFogWait();
  el.setAttribute('aria-hidden', 'false');
  sheetOpener = opener;
  syncSettings();
  syncLocks();
  if(seawayRun.course?.id==='ink')syncSeawayStrip();
  // 열린 시트 안으로 초점을 옮긴다(키보드·화면 읽기 프로그램 사용자가 시트 밖을 헤매지 않게)
  el.querySelector<HTMLElement>('[data-close]')?.focus({ preventScroll: true });
}

function closeDetailOrSheets(): void {
  if ($('journal').classList.contains('open') && journalUi?.backNeighbor()) return;
  if (journalSearchBack && $('journal').classList.contains('open')) {
    const back=journalSearchBack;
    if(chartReturnFocus){openSheet('seaMap');refreshMap();}
    else closeSheets();
    back();return;
  }
  if (chartReturnFocus && ($('islandCard').classList.contains('open') || $('journal').classList.contains('open'))) {
    const focus = chartReturnFocus;
    openSheet('seaMap');
    refreshMap();
    if (focus.isConnected && focus.getClientRects().length) focus.focus({ preventScroll: true });
    else $('mapSearch').focus({ preventScroll: true });
    return;
  }
  closeSheets();
}
const miniNote = $('miniNote').textContent;
function syncSettings(): void {
  const v = settings.value;
  document.querySelectorAll<HTMLButtonElement>('#segComp button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === clock.comp)));
  $('compNote').textContent = SET_T.compNote(compText(clock.comp), (744.2 / clock.comp).toFixed(1));
  $('tgSound').setAttribute('aria-checked', String(v.sound));
  // 기기의 '동작 줄이기'가 켜져 있으면 흔들림 줄이기는 늘 켜진 모습이고, 이 화면에서는 바꿀 수 없다(기기 설정을 따른다).
  $('tgCalm').setAttribute('aria-checked', String(v.calm || osReduceMotion));
  ($('tgCalm') as HTMLButtonElement).disabled = osReduceMotion;
  $('tgBig').setAttribute('aria-checked', String(v.bigText));
  $('seamarkChoice').hidden = !sailing.seamarkAvailable;
  $('mooringChoice').hidden = !sailing.mooringAvailable;
  $('fogChoice').hidden = !FOG_AVAILABLE;
  $('tgFog').setAttribute('aria-checked',String(v.fogEnabled));
  $('tgSeamark').setAttribute('aria-checked', String(v.seamarkEnabled || seawayLent()));
  ($('tgSeamark') as HTMLButtonElement).disabled = seawayLent();
  $('tgMooring').setAttribute('aria-checked', String(v.mooringEnabled));
  $('seamarkNote').textContent = seawayLent() ? SEAWAY_T.lentNote : SAILING_T.clue;
  $('mooringNote').textContent = SAILING_T.hands;
  $('miniNote').textContent = seamarkOptedIn() ? SAILING_T.returnMap : miniNote;
  $('tgMini').setAttribute('aria-checked', String(v.miniMap));
  $('tgLever').setAttribute('aria-checked', String(v.lever));
  $('tgFollow').setAttribute('aria-checked', String(v.camFollow));
  $('tgRun').setAttribute('aria-checked', String(v.runToggle));
  $('tgPerf').setAttribute('aria-checked', String(showPerf));
  $('perf').classList.toggle('on', showPerf);
  $('gfxChoice').hidden=!sea.qualityEnabled;
  document.querySelectorAll<HTMLButtonElement>('#segGfx button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===v.gfx)));
  $('gfxNote').textContent=SET_T.gfxNote(sea.qualityNote);
  $('calmNote').textContent = osReduceMotion ? SET_T.calmNoteOs : SET_T.calmNote;
  const cabin=$('soijakCabin');cabin.hidden=!canOpenSoijakCabin();
  $('saveNote').textContent = settings.saved ? SET_T.saved : SET_T.notSaved;
}

let stopAudioGesture: (() => void) | null = null;
function armAudioGesture(): void {
  if (audio.settled || stopAudioGesture) return;
  stopAudioGesture = onFirstGesture(window, () => audio.unlock(), () => {
    if (audio.settled) {
      stopAudioGesture = null;
      return true;
    }
    return false;
  });
}

/** 설정이 바뀐 것(또는 처음 값)을 화면·소리·장면에 적용한다 */
function applySettings(syncComp = false): void {
  const v = settings.value;
  if (syncComp) clock.comp = v.comp;
  audio.setEnabled(v.sound);if(!v.sound)stopSmAudio();
  if(!v.sound||!v.fogEnabled)fogAudio.stop();
  armAudioGesture();
  const calm = effectiveCalm(v, osReduceMotion);
  sea.setCalm(calm);
  sea.setPreference(v.gfx);
  actors.calm = calm;
  document.documentElement.dataset.calm = calm ? '1' : '0';
  document.documentElement.dataset.big = v.bigText ? '1' : '0';
  if (v.perf && !showPerf) meter.reset();
  showPerf = v.perf;
  syncSailingMap();
  const leverWasEnabled = document.documentElement.dataset.lever === '1';
  if (v.lever) document.documentElement.dataset.lever = '1';
  else delete document.documentElement.dataset.lever;
  if (v.lever !== leverWasEnabled) input.releaseAll();
  if (!v.lever) neutralLeverIfNeeded();
  input.runToggle = v.runToggle;
  hud.setRunMode(v.runToggle);
  syncRun();
  syncSettings();
  syncHelm();
  layoutMsgs();
  refreshMini();
}

/** 항해록을 연다. 열면 새 기록 표시가 사라진다 */
function openJournal(target?: {recordId:string}|{spotId:string}): void {
  if (!journal || !journalUi) return;
  journalUi.exitNeighbor();
  photo?.close();
  // 열기 전에 먼저 '본 것'으로 하면(시트가 아직 닫혀 있어 다시 그리지 않는다) 화면을 한 번만 그린다
  journalUi.open(target);
  openSheet('journal');
  if(target && 'spotId' in target) journalUi.focusSpot(target.spotId);
}

/** 단추와 J키: 열려 있으면 닫고, 닫혀 있으면 연다 */
function toggleJournal(): void {
  if ($('journal').classList.contains('open') && journalUi?.neighborActive) {
    journalUi.exitNeighbor();
    return;
  }
  if ($('journal').classList.contains('open')) closeDetailOrSheets();
  else openJournal();
}

function openChartCard(id: string): void {
  if (!cardUi || !isCardId(id)) return;
  cardUi.render(id);
  openSheet('islandCard');
}

function openChartJournal(spotId: string): void {
  openJournal({spotId});
  if (!journalUi?.focusSpot(spotId)) toaster.show(JT.recordMissing);
}

/** 섬 카드를 연다(가까이 있는 섬·곳의 카드) */
function openCard(): void {
  if (!nearCard || !cardUi || photo?.isOpen) return;
  cardUi.render(nearCard);
  openedCards.add(nearCard);
  $('bCard').classList.remove('new');
  openSheet('islandCard');
}

/** 단추와 C키: 열려 있으면 닫고, 닫혀 있으면 연다 */
function toggleCard(): void {
  if ($('islandCard').classList.contains('open')) closeDetailOrSheets();
  else openCard();
}

/** 해도를 그린다(시트가 열려 있을 때만) */
function seawayLent(): boolean {
  return seaway.guide && (seawayRun.course?.id==='fog'?fogReading().compass:seawayRun.borrowCompass);
}
let seawayLendingShown=false;
function seamarkOptedIn(): boolean { return sailing.seamarkAvailable && (settings.value.seamarkEnabled || seawayLent()); }
function compassOn(): boolean {
  return seamarkOptedIn() && play?.mode === 'boat';
}

/** Never use the current pose as a fallback for a missing confirmation. */
function syncSailingMap(): void {
  const active = compassOn();
  const optedIn = seamarkOptedIn();
  voyage?.setSeamark(optedIn);
  $('miniMap').hidden = !active && !settings.value.miniMap;
  if (!active) miniUi?.clearCompass();
  if (!sailing.seamarkAvailable || !mapSheet || !play) return;
  incheon?.setPlayerHidden(active);
  mapSheet.setSeamark(active, () => play ? {
    regionId:region?.id ?? '', voyageId:voyage?.voyageId ?? 0,
    x:play.at.x, z:play.at.z, clock:clock.clockText(),
  } : null, (compared,close) => voyage?.reveal(compared,close));
  if (!optedIn && $('toast').textContent===SAILING_T.clue) toaster.clear();
}

function resetSailing(): void {
  if(seawayRun.course?.id==='fog')stopSeaway();
  closeUndersea();
  exposedNotices.clear();
  stayId = 0;
  lessonGeneration = -1;
  hands?.reset();
  voyage?.reset();
  feedback?.reset();
  syncSailingMap();
  if (compassOn()) mapSheet?.confirmSeamark();
  refreshMini();
}

function refreshMap(): void {
  if (!mapSheet || !play || !$('seaMap').classList.contains('open')) return;
  const at = play.at;
  if (mapTabs?.current === 'all' && incheon) {
    // 이 바다가 인천 전체 지도에 놓여 있으면(권역 설명에 chart가 있으면) 내 표시·지형·길을 그리고, 아니면 아무것도 그리지 않는다
    const placed = !!region?.chart;
    const nowText = MAPT.now(play.lv, play.rt) + (placed ? '' : ' · ' + INC_T.unaligned);
    if ($('incNow').textContent !== nowText) $('incNow').textContent = nowText;
    incheon.refresh(placed ? { x: at.x, z: at.z, h: play.boat.h, walking: play.mode === 'walk', lv: play.lv, track, hiddenPlayer:compassOn() } : null);
    return;
  }
  const walking = play.mode === 'walk';
  mapSheet.refresh(
    { x: at.x, z: at.z, h: play.boat.h, lv: play.lv, walking, boat: walking ? { x: play.boat.x, z: play.boat.z, h: play.boat.h } : null, track, pierMooring: play.mooring?.berth ?? null },
    play.rt,
  );
  routeHints?.refresh(mapSheet.selected);
  if (walking && track.segments.some(segment => segment.length > 1) && voyage?.takeSoijakQuestion()) {
    $('turnQuestion').textContent = SAILING_T.turn;
    $('turnQuestion').hidden = false;
  }
}

/**
 * 작은 해도를 한 번 그린다. 보이지 않을 때(시작 화면, 설정에서 끔, 시트가 열림, 관측 사진기)는 그리지 않는다.
 * 지금 놀고 있는 몸(배 또는 사람)이 그림 가운데에 온다.
 */
function refreshMini(): void {
  const p = play;
  if (!miniUi || !p || !started || input.sheetOpen || photo?.isOpen || hands?.isOpen) return;
  if (compassOn()) { miniUi.renderCompass(p.boat.h); return; }
  if (!settings.value.miniMap) return;
  const at = p.at;
  const walking = p.mode === 'walk';
  miniUi.render({
    x: at.x,
    z: at.z,
    h: p.boat.h,
    lv: p.lv,
    walking,
    // 범위가 바뀌는 시간은 실제 시계로 잰다(보기만 하는 일이라 게임 시간과 상관없다). 흔들림 줄이기에서는 바로 바뀐다
    t: performance.now() / 1000,
    calm: effectiveCalm(settings.value, osReduceMotion),
    boat: walking ? { x: p.boat.x, z: p.boat.z, h: p.boat.h } : null,
    track,
    selectedPierId: mapSheet?.selected?.kind === 'pier' ? mapSheet.selected.id : play?.mooring?.berth.pierId ?? activePierTarget?.pierId,
  });
}

/** Close one open global-map drawer or selection before closing the whole chart. */
function closeGlobalChartPanel(): boolean {
  for (const id of ['incListPanel', 'incLegendPanel']) {
    const panel = $<HTMLDetailsElement>(id);
    if (panel.open) {
      panel.open = false;
      panel.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      return true;
    }
  }
  if (incheon?.backNeighbor()) return true;
  if (!$('incSelection').hidden) {
    $('incSelectionClose').click();
    return true;
  }
  return false;
}

/** 단추와 M키: 열려 있으면 닫고, 닫혀 있으면 연다 */
function toggleMap(): void {
  if ($('seaMap').classList.contains('open')) {
    closeSheets();
    return;
  }
  if (!started || !mapSheet) return;
  photo?.close();
  play?.refresh();
  openSheet('seaMap');
  incheon?.reopen(); // '인천 전체'를 확대해 둔 채 닫았다면 열 때 내 자리를 가운데로 맞춘다(전체 보기면 그대로)
  refreshMap();
  const travel = portTravel;
  if (travel) {
    const warm = () => { if (portTravel === travel) travel.grid.warm(); };
    if ('requestIdleCallback' in window) window.requestIdleCallback(warm);
    else setTimeout(warm, 400);
  }
}

/** 현재 바다와 배에 대한 항구 이동 판정 입력. */
function tripState(): TripState | null {
  const p = play;
  if (!p) return null;
  return {
    mode: p.mode, grounded: p.boat.grounded, pushing: !!p.boat.push,
    missedOpen: p.missedOpen, skipping: clock.skipping,
    boat: { x: p.boat.x, z: p.boat.z }, t: clock.t, levelAt: portLevelAt,
  };
}

/** 선택한 항구의 최신 판정을 확인한 뒤 정지된 전환 중 한 번만 이동한다. */
function goPort(id: string): void {
  const p = play;
  const travel = portTravel;
  const sheet = mapSheet;
  if (!p || !travel || !sheet || travelBusy || portTransition.busy || !started ||
      !$('seaMap').classList.contains('open') || mapTabs?.current !== 'sea' ||
      sheet.selected?.kind !== 'port' || sheet.selected.id !== id ||
      p.warnOn || p.missedOpen || clock.skipping) return;
  const initial = tripState();
  const shown = initial && travel.plan(id, initial);
  const port = travel.port(id);
  if (!shown?.ok || !port) { refreshMap(); return; }
  let plan: PortPlan | null = null;
  const current = () => !travelBusy && play === p && portTravel === travel && mapSheet === sheet &&
    travel.port(id) === port && started;
  const recheck = () => {
    if (!current() || p.warnOn || p.missedOpen || clock.skipping) return false;
    const s = tripState();
    plan = s ? travel.plan(id, s, true) : null;
    return !!plan?.ok && plan.kind === shown.kind;
  };
  void portTransition.start({
    reducedMotion: effectiveCalm(settings.value, osReduceMotion),
    isCurrent: current,
    canDepart: () => recheck(),
    onStart: () => {
      interruptSm();seungbong?.cancel();photo?.cancelPendingJournal();
      input.releaseAll();
      neutralLeverIfNeeded();
      closeSheets();
    },
    canArrive: recheck,
    relocate: () => !!plan?.ok && p.relocate(plan.x, plan.z, plan.h),
    onArrive: () => {
      if (!plan?.ok) return;
      asks?.relocated(port.id);
      seungbong?.reset(); // A map relocation is never an actual departure/return.
      track.cut();
      resetSailing();
      trails.clear();
      activePierTarget = null;
      pierHud.render(null);
      input.releaseAll();
      neutralLeverIfNeeded();
      input.camYaw = 0;
      lookSeen = input.lookMoves;
      camFollow.reset(p.pl.yaw);
      rig.snap();
      updatePlay(0, level(model, clock.t));
      coast?.update(sea.camera.position, true);
      sea.render(0, true);
      updateLabels();
      toaster.show(portArrivalText(port.name, plan), 5);
    },
  }).then((result) => {
    if (!current()) return;
    if (result.status === 'refused' || result.status === 'error') {
      if ($('seaMap').classList.contains('open')) refreshMap();
      else toaster.show(PORT_T.failed, 4);
    }
  });
}

/** 처음 10분 안내를 처음부터. 이미 도장이 있는 사람(다시 온 사람)에게는 조종·점선 안내를 건너뛴다 */
function resetGuide(): void {
  guide.reset();
  guideT = 0;
  if (stamps.all().length > 0 && region?.id !== 'deokjeok') {
    guide.mark('drive');
    guide.mark('tideline');
  }
}

/** 지금 낼 안내가 있으면 다른 알림이 없을 때 보여 준다 */
function syncGuide(): void {
  const p = play;
  if (!started || !p || !photo || !journal) return;
  if (region?.id === 'deokjeok') {
    const busy = travelBusy || photo.isOpen || p.missedOpen || p.warnOn || clock.skipping || !!document.querySelector('.sheet.open');
    const id = !guide.has('drive') && guideT >= 1 ? 'drive'
      : DEOKJEOK_TEST_ENABLED && !guide.has('next') && p.mode === 'walk' ? 'next' : null;
    if (!busy && id && toaster.showIfIdle(guideTextOf(region.guide,id).msg, 5)) guide.mark(id);
    return;
  }
  const spot = obsSpots[0]?.id;
  const pr = spot ? journal.pair(spot) : { low: null, high: null };
  const busy = loopLocked() || photo.isOpen || p.missedOpen || p.warnOn || clock.skipping || !!document.querySelector('.sheet.open') || $('start').classList.contains('on');
  if (!busy && undersea.look && !underseaGuideShown && guide.has('glow') && p.mode==='boat' && p.barDist()<900 &&
      toaster.showIfIdle(UNDERSEA_T.guide,5)) {
    underseaGuideShown=true;
    return;
  }
  const canTrySpeedboat = p.formEnabled && !p.formUsed && guide.has('next') && !guide.has('speedboat') && p.canTransform().ok;
  const id = guide.next({
    elapsed: guideT,
    mode: p.mode,
    lv: p.lv,
    rt: p.rt,
    crest: barCrest,
    barDist: p.barDist(),
    canLand: p.canBeachLand(),
    lowShot: !!pr.low,
    highShot: !!pr.high,
    pairDone: stamps.all().some((x) => x.id.startsWith('pair-')),
    canTrySpeedboat,
    busy,
  });
  const line = id && terrainName === 'deokjeok'
    ? id === 'drive' ? {msg:SOYA_TRIAL ? SOYA_T_TEXT.main_001 : SOYA_T_TEXT.main_002,sec:5} : null
    : id ? guideTextOf(region?.guide, id) : null;
  if (id === 'next' && seaway.guide && seawayRun.course?.id === 'bar' && seawayRun.status !== 'idle') return;
  if (id && line && toaster.showIfIdle(id==='next' && compassOn() ? SAILING_T.next : line.msg, line.sec)) guide.mark(id);
}

/** 지금 자리에서 열 수 있는 카드를 찾아 단추를 보이고 감춘다. 처음 가까워진 카드는 한 번 알려 준다. */
function syncCard(): void {
  const at = started && play ? play.at : null;
  const n = at ? nearestCard(cardZones, at.x, at.z) : null;
  nearCard = n && isCardId(n.id) ? n.id : null;
  const b = $('bCard');
  const wasHidden = b.hidden;
  b.hidden = nearCard === null;
  if (b.hidden !== wasHidden) layoutMsgs();
  if (!nearCard) return;
  const name = FACTS[nearCard].name;
  b.setAttribute('aria-label', CT.open(name));
  b.classList.toggle('new', !openedCards.has(nearCard));
  if (!noticedCards.has(nearCard) && toaster.showIfIdle(CT.avail(name), 5)) noticedCards.add(nearCard);
  // 대합실 안내(8-3): 걷는 중에 12 m 안으로 처음 왔고 섬 카드 단추가 떠 있을 때만, 대합실마다 한 번. 다른 알림이 떠 있으면 다음 프레임에 다시 시도한다.
  if (play?.mode === 'walk') {
    const sh = shelterNearFn(at!.x, at!.z, HARBOR.SHELTER_NOTICE_R);
    if (sh && !noticedShelters.has(sh.id) && toaster.showIfIdle(CT.shelter(name)+(sh.id==='daeijak-sh'&&village?.hasBoard('daeijak')?' '+VILLAGE_T.shelter:''), 5)) noticedShelters.add(sh.id);
  }
}

function syncBadge(): void {
  const b = $('jBadge');
  const n = journal?.unseen ?? 0;
  b.textContent = String(n);
  b.classList.toggle('on', n > 0);
}

/** 알림음. 소리가 꺼져 있거나 아직 켜지 못했으면 조용히 넘어간다 */
function tone(freqs: number[], dur?: number, type?: 'sine' | 'square' | 'triangle'): void {
  audio.tone(freqs, dur, type);
}

/** 처음 자리(또는 다시 시작)에서 놀이를 되돌린다 */
function resetPlay(): void {
  bike?.cancel();
  portTransition.cancel();
  if (!play) return;
  clearNeighborReading();
  mungap?.forceClose();
  meokPanel?.interrupt(); boatShore?.reset(); cabin?.close();cabinStopped=0;interruptSm();
  if(smButton&&journal){const epoch=smEpoch;void journal.loadSeonmi().then(r=>{if(epoch===smEpoch)smMemory=r.memory;}).catch(()=>{});}
  resetLoop(); ijak?.reset(); deokjeok?.reset(); soijak?.reset(); soya?.reset();
  seungbong?.reset();
  leverNotice.reset();
  input.resetRun();
  if (settings.value.lever) input.releaseAll();
  neutralLeverIfNeeded();
  photo?.close();
  play.reset(startPose);
  resetSeaway();
  resetSailing();
  trails.clear();
  track.clear();
  input.camYaw = 0;
  lookSeen = input.lookMoves;
  camFollow.reset(play.pl.yaw);
  input.camPitch = 0;
  high = false;
  hud.setView(false);
  actors.setPersonVisible(false);
  syncLocks();
  rig.snap();
}

/** 실제 누름과 보행 상태만 가볍게 표시한다. 토글 선택은 잠금 중에도 보존한다. */
function syncRun(): void {
  if (soyaQuietButton) {
    const show = !!soyaScene && started && play?.mode==='walk' && play.mooring?.berth.pierId===GAME_SOYA_PIER && play.walkSupport.kind==='ground' &&
      !play.uiLock && !play.warnOn && !play.missedOpen && !clock.skipping;
    if(!show) soyaQuiet=false;
    soyaQuietButton.hidden=!show;
    soyaQuietButton.setAttribute('aria-pressed',String(soyaQuiet));
  }
  hud.setRun(started && play?.mode === 'walk', input.running, input.runLatched);
}

function archSync():void {
  input.quarantineMovement();input.resetRun();input.releaseAll();neutralLeverIfNeeded();
  discardMungapFrame=true;syncLocks();syncButtons();
}
function archHullDepth():number {
  if(!play||play.form.p!==0)return -Infinity;
  return minMungapHullDepth(play.boat,play.lv,heightAtFn,worldLimit);
}
function archSafeStopped(allowSheet=false):boolean {
  const p=play;
  return !!p&&started&&p.mode==='boat'&&p.form.p===0&&p.form.dir===0&&!p.boat.anchored&&!p.boat.grounded&&!p.boat.push&&!p.transferring&&!p.mooring&&
    !p.warnOn&&!p.missedOpen&&!clock.skipping&&!document.hidden&&!travelBusy&&!portTransition.busy&&
    !archOpen()&&!mungap?.isOpen&&!photo?.isOpen&&!photo?.fullAsking&&!rollbook.isOpen&&!search.isOpen&&
    (allowSheet||!p.uiLock)&&lever.step===0&&Math.hypot(input.read().x,input.read().y)<1e-6&&Math.abs(p.boat.v)<=.10&&archHullDepth()>=.95;
}
function underseaBlocked(): boolean {
  return loopBlocked() || loopLocked(true) || clock.skipping || restFrame || !!play?.transferring ||
    !!ijak?.isOpen || !!deokjeok?.isOpen || !!mungap?.isOpen || !!soya?.isOpen || !!seungbong?.isOpen || !!play?.boat.push;
}
function underseaModelState() {
  const p=play, bottom=p?heightAtFn(p.boat.x,p.boat.z):0;
  return {regionId:region?.id??'', boating:!!p&&p.mode==='boat', explorer:!!p&&p.form.p===0&&p.form.dir===0,
    blocked:underseaBlocked(), speed:Math.abs(p?.boat.v??0), night:nightFade(nightOf(lightAtHour(clock.hourOfDay())))>0,
    bottom, water:p?.lv??level(model,clock.t)};
}
function lookState(): UnderseaLookState {
  const a=underseaModelState();
  return {available:undersea.look,inBoat:a.boating,explorer:a.explorer,blocked:a.blocked||!!underseaPanel?.isOpen||pairBusy,
    night:a.night,speed:a.speed,depth:a.water-a.bottom,bottom:a.bottom,calm:effectiveCalm(settings.value,osReduceMotion)};
}
function pairMark(mark:DepthMark):DepthMark {
  return journal?.underseaPairs.find(p=>p.id===mark.id)?.submerged?.undersea?.mark??mark;
}
function captureAllowed(mark:DepthMark,phase:'submerged'|'exposed'):boolean{
  const p=play;
  if(!undersea.pair||!p||!journal||underseaBlocked()||pairBusy)return false;
  const saved=pairMark(mark);
  if(phase==='submerged')return p.mode==='boat'&&p.form.p===0&&p.form.dir===0&&
    canCaptureUnderseaPair(saved,p.boat.x,p.boat.z,p.boat.v,p.lv,!underseaModelState().night);
  return p.mode==='walk'&&p.walkSupport.kind==='ground'&&
    canCaptureExposedPair(saved,p.at.x,p.at.z,p.lv,!!journal.underseaPairs.find(a=>a.id===mark.id)?.submerged);
}
function nearestUnderseaMark(kind:'submerged'|'exposed'|'walk-guide'):DepthMark|undefined{
  if(!undersea.pair||!play||!journal||!depths||pairBusy||underseaBlocked())return;
  const p=play,at=p.at;
  if(kind==='walk-guide'&&p.mode!=='walk')return;
  return depths.list().filter(m=>{
    if(kind!=='walk-guide')return captureAllowed(m,kind);
    const saved=pairMark(m),pair=journal?.underseaPairs.find(a=>a.id===m.id);
    return p.lv<=saved.bottom-.3&&Math.hypot(at.x-saved.x,at.z-saved.z)<=60&&!!pair?.submerged&&!pair.exposed;
  }).sort((a,b)=>Math.hypot(at.x-pairMark(a).x,at.z-pairMark(a).z)-Math.hypot(at.x-pairMark(b).x,at.z-pairMark(b).z))[0];
}
function syncUnderseaControls():void {
  const button=$<HTMLButtonElement>('underseaAction');
  const visible=!!underseaPanel&&started&&play?.mode==='boat';
  button.hidden=!visible;
  if(visible){
    const open=!!underseaLook?.isOpen||!!underseaPanel?.isOpen;
    button.querySelector('span')!.textContent=underseaLook?.isOpen?UNDERSEA_T.stop:UNDERSEA_T.action;
    button.setAttribute('aria-expanded',String(open));
    button.setAttribute('aria-label',underseaLook?.isOpen?`${UNDERSEA_T.stop} (B)`:UNDERSEA_T.actionLabel);
    const a=underseaModelState();
    button.setAttribute('aria-disabled',String(!open&&(!undersea.depth||!!underseaReason(a,'depth'))&&(!undersea.look||!!underseaReason(a,'look'))));
  }
  $('underseaExposed').hidden=!nearestUnderseaMark('exposed');
  const mark=nearestUnderseaMark('walk-guide'),visit=$('underseaVisit');
  const text=mark&&play?UNDERSEA_T.visitDistance(Math.round(Math.hypot(play.at.x-pairMark(mark).x,play.at.z-pairMark(mark).z))):'';
  if(visit.textContent!==text)visit.textContent=text;
  visit.hidden=!text;
}
function closeUndersea():void {
  underseaPanel?.close();
  underseaLook?.close(undefined,true);
  if(pairConfirm?.open)pairConfirm.close('cancel');
}
function toggleUndersea():boolean {
  if(!underseaPanel||!started||play?.mode!=='boat')return false;
  if(underseaLook?.isOpen)underseaLook.close();
  else if(underseaPanel.isOpen)underseaPanel.close();
  else if(!underseaBlocked()&&!pairBusy)underseaPanel.toggle($('underseaAction'));
  syncUnderseaControls();
  return true;
}
function depthDeeds(...deeds:DeedId[]):void {
  if(!journal||(!undersea.depth&&!undersea.look)||!sailing.craftAvailable||!deeds.length)return;
  deeds=deeds.filter(d=>!journal!.seamanship.deeds.includes(d));
  if(!deeds.length)return;
  const delta={generation:journal.seamanshipGeneration,deeds};
  if(feedback)feedback.persist(delta);else void journal.updateSeamanship(delta);
}
function confirmUndersea(message:string):Promise<boolean>{
  const dialog=document.createElement('dialog');
  dialog.className='undersea-confirm';
  const title=document.createElement('h2');title.textContent=UNDERSEA_T.confirmTitle;title.id='underseaConfirmTitle';
  dialog.setAttribute('aria-labelledby',title.id);
  const p=document.createElement('p');p.textContent=message;
  const cancel=document.createElement('button'),yes=document.createElement('button');
  cancel.type=yes.type='button';cancel.className=yes.className='btn';
  cancel.textContent=UNDERSEA_T.cancel;yes.textContent=UNDERSEA_T.replace;
  cancel.onclick=()=>dialog.close('cancel');yes.onclick=()=>dialog.close('yes');
  dialog.append(title,p,cancel,yes);document.body.append(dialog);pairConfirm=dialog;
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{pairConfirm=undefined;dialog.remove();resolve(dialog.returnValue==='yes');},{once:true});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.showModal();cancel.focus();
  });
}
async function captureUnderseaPair(mark:DepthMark,phase:'submerged'|'exposed'):Promise<void>{
  if(!captureAllowed(mark,phase)||!journal||!play)return;
  const p=play,jr=journal,saved=pairMark(mark),time=clock.t,water=p.lv,gameClock=clock.clockText();
  const generation=jr.seamanshipGeneration;
  underseaPanel?.close(false);underseaLook?.close(undefined,true);
  pairBusy=true;loopSync();
  try{
    actors.poseForPhoto();
    const camera=underseaPairCamera(saved);
    const oldSea=sea.U.uSea.value;
    let blob:Blob;
    try{sea.U.uSea.value=0;blob=dataUrlToBlob(phase==='submerged'?sea.captureUndersea(camera):sea.capture(camera));}
    finally{sea.U.uSea.value=oldSea;}
    audio.shutter();
    const result=await commitUnderseaPhoto(jr,underseaPhotoInput(saved,phase,blob,gameClock,water,time),confirmUndersea);
    if(result.status==='added'){
      if(result.underseaPairCompleted&&jr.seamanshipGeneration===generation)depthDeeds('depth.pair');
      toaster.show(phase==='submerged'?UNDERSEA_T.submergedSaved:
        UNDERSEA_T.completed,5);
    }else if(result.status==='full')toaster.show(UNDERSEA_T.photosFull,4);
  }catch(error){console.warn('Undersea capture unavailable',error);toaster.show(UNDERSEA_T.captureError,4);}
  finally{pairBusy=false;loopSync();}
}
function tickUnderseaVisit():void{
  if(!undersea.depth||!depths||!play||underseaBlocked()||underseaPanel?.isOpen||pairBusy)return;
  const p=play,marks=depths.list();
  if(p.mode==='walk'&&p.walkSupport.kind==='ground'&&marks.some(m=>p.lv<m.bottom&&Math.hypot(p.at.x-m.x,p.at.z-m.z)<=12))
    depthDeeds('depth.visit');
  if(!undersea.pair||!journal)return;
  for(const m of marks){
    const pair=journal.underseaPairs.find(a=>a.id===m.id),saved=pairMark(m);
    if(pair?.submerged&&!pair.exposed&&p.lv<=saved.bottom-.3&&p.barDist()<420&&!exposedNotices.has(m.id)&&
      toaster.showIfIdle(UNDERSEA_T.exposedNotice,5))exposedNotices.add(m.id);
  }
  if(underseaLook?.isOpen&&p.mode==='boat'&&p.depthAt(p.boat.x,p.boat.z)<=8&&p.depthAt(p.boat.x,p.boat.z)>0&&
      isPuldeungPair({x:p.boat.x,z:p.boat.z,bottom:heightAtFn(p.boat.x,p.boat.z)})&&loop.book&&!journal.villageMemory.book.b09?.seen)
    book?.recordUnderseaLook();
}
async function initializeUndersea():Promise<void>{
  if(!undersea.depth&&!undersea.look)return;
  const [{UnderseaPanel},{UnderseaLook},{ChartDepths}]=await Promise.all([
    import('./ui/undersea-panel'),import('./ui/undersea-look'),import('./ui/chart-depths')
  ]);
  if(undersea.depth){
    depths=new ChartDepths('ijak');
    mapSheet?.setDepths(depths);
  }
  if(undersea.look)underseaLook=new UnderseaLook(sea,{
    toast:msg=>toaster.show(msg,4),onVisible:()=>depthDeeds('depth.look'),
    onPair:()=>{const mark=nearestUnderseaMark('submerged');if(mark)void captureUnderseaPair(mark,'submerged');},
  });
  underseaPanel=new UnderseaPanel({
    features:undersea,
    measure:()=>{
      const a=underseaModelState(),reason=underseaReason(a,'depth');
      if(reason||!play)return reason??UNDERSEA_T.measureBoat;
      return depthSample({x:play.boat.x,z:play.boat.z,heading:play.boat.h,bottom:a.bottom,water:a.water,
        clock:clock.clockText()},model,clock.t,t=>clock.clockText(t));
    },
    save:sample=>depths?.add(sample)??{status:'unavailable'},
    measured:sample=>{depthDeeds('depth.measure',...(isPuldeungPair(sample)?['depth.bar' as const]:[]));},
    onSaved:()=>{mapSheet?.refreshDepths();depthDeeds('depth.mark');},
    openLook:()=>{const ok=underseaLook?.open(lookState())??false;syncUnderseaControls();return ok;},
    lookReason:()=>underseaReason(underseaModelState(),'look'),
    onClose:()=>{},
    onChange:()=>{loopSync();},
    reduceMotion:()=>effectiveCalm(settings.value,osReduceMotion),
    toast:msg=>toaster.show(msg,4),
    sound:()=>audio.tone([660],.12,'sine'),
    canCapture:mark=>captureAllowed(mark,'submerged'),
    capture:mark=>captureUnderseaPair(mark,'submerged'),
  });
  $('underseaAction').addEventListener('click',toggleUndersea);
  $('underseaExposed').addEventListener('click',()=>{const mark=nearestUnderseaMark('exposed');if(mark)void captureUnderseaPair(mark,'exposed');});
  syncUnderseaControls();
}
function syncLocks(): void {
  // 시트가 열려 있으면 이동·시점·행동 키와 끌기는 받지 않는다(J·C·M·Esc만)
  input.sheetOpen = !!document.querySelector('.sheet.open');
  if (!play) return;
  const full = !!photo?.fullAsking;
  play.uiLock = loopLocked() || portTransition.busy || travelBusy || full || !!photo?.isOpen || input.sheetOpen || rollbook.isOpen || search.isOpen || !!ijak?.isOpen || !!deokjeok?.isOpen || !!soijak?.isOpen || !!mungap?.isOpen || !!soya?.isOpen || !!seungbong?.isOpen;
  if (play.uiLock && !photo?.isOpen) photo?.cancelPendingJournal();
  if(play.uiLock&&!meokPanel?.isOpen)meokPanel?.interrupt();
  if (play.uiLock) { activePierTarget = null; pierHud.render(null); }
  input.locked = loopLocked() || smTransition || portTransition.busy || travelBusy || play.missedOpen || full || !started || rollbook.isOpen || search.isOpen || !!ijak?.isOpen || !!deokjeok?.isOpen || !!soijak?.isOpen || !!mungap?.isOpen || !!soya?.isOpen || !!seungbong?.isOpen;
  if (soya?.isOpen || seungbong?.isOpen) {
    input.resetRun();
    input.releaseAll();
  }
  if (!soya?.cameraPose&&!boatShore?.cameraPose) restoreSoyaCamera();
  // 사진기에서는 F·Escape와 둘러보기를 유지하고 달리기 입력만 별도로 막는다.
  input.runBlocked = play.uiLock || clock.skipping || neighborReading();
  syncRun();
  if (!canOperateLever()) neutralLeverIfNeeded();
  syncHelm();
}

/** 시작 화면을 닫고 놀이를 연다(지형을 다 불러오기 전에 눌렀다면 불러온 뒤에 이어서 연다) */
function applyStart(): void {
  if (!started || !play) return;
  $('start').classList.remove('on');
  hud.setPlaying(true);
  syncSailingMap();
  refreshMini();
  sea.camera.clearViewOffset();
  syncLocks();
  syncButtons();
  rig.snap();
  if (pendingNotice) {
    toaster.show(pendingNotice, 6);
    pendingNotice = null;
  }
}

/** 조종대 표시 여부와 실제 조작 가능 여부는 따로 판단한다. */
function leverMode(): boolean {
  return settings.value.lever && play?.mode === 'boat';
}

function canOperateLever(): boolean {
  return !!play && started && leverMode() && !input.locked && !input.sheetOpen
    && !play.uiLock && !play.missedOpen && !photo?.isOpen && !photo?.fullAsking
    && !clock.skipping && !document.hidden;
}

function neutralLeverIfNeeded(): void {
  if (lever.neutral()) syncHelm();
}

function syncHelm(refreshSpeed = false): void {
  const helm = $('helm');
  const visible = started && leverMode();
  const showing = visible && !helm.classList.contains('on');
  const focused = helm.contains(document.activeElement);
  helm.classList.toggle('on', visible);
  const baseHelp = leverMode() ? HUD_T.keysLever : HUD_T.keys;
  const help = FORM_ENABLED ? `${baseHelp} · ${FORM_T.key}` : baseHelp;
  if ($('keys').textContent !== help) $('keys').textContent = help;
  helm.inert = !canOperateLever();
  // 바깥 시험 통로에서 직접 모드를 바꾼 경우도 중립을 지킨다.
  if (!leverMode()) lever.neutral();

  const speed = formatKnots(play?.boat.v ?? 0);
  if (shownLeverStep !== lever.step) {
    shownLeverStep = lever.step;
    document.querySelectorAll<HTMLButtonElement>('#lever button[data-v]').forEach((b) => {
      b.setAttribute('aria-checked', String(Number(b.dataset.v) === lever.step));
    });
    $('helmNow').textContent = HELM_T.now(HELM_T.step[lever.step].long, speed);
  }
  if (visible && (showing || refreshSpeed) && $('spdNum').textContent !== speed) $('spdNum').textContent = speed;
  if (focused && !visible && started && !input.locked && !input.sheetOpen && !photo?.isOpen) {
    $('viewb').focus({ preventScroll: true });
  }
}

/** 포인터가 눌릴 때 한 번, 키보드·보조 기술의 click일 때 한 번만 선택한다. */
function chooseLever(e: Event): void {
  if (!canOperateLever() || !(e.target instanceof Element)) return;
  const button = e.target.closest<HTMLButtonElement>('button[data-v]');
  if (!button || !$('lever').contains(button)) return;
  if (lever.set(Number(button.dataset.v))) syncHelm();
}

/** 기존 UI 주기에만 하선 안내를 평가한다. 다른 알림은 우선한다. */
function maybeShowSlower(nowSec: number): boolean {
  return leverNotice.update(nowSec, canOperateLever(), lever.step,
    () => play?.tooFastToLand() === true,
    () => toaster.showIfIdle(HELM_T.slower, 3));
}

function canOpenPierInfo(p: PlaySession, pierId: string): boolean {
  return p.mode === 'walk' && !p.missedOpen && !p.uiLock && p.mooring?.berth.pierId === pierId &&
    p.walkSupport.kind === 'ground' && pierSignPositions.some(sign => sign.pierId === pierId && Math.hypot(p.pl.x - sign.x, p.pl.z - sign.z) <= 2.5);
}

function syncPierHud(): void {
  const p = play;
  if (!p || !started || p.uiLock || p.missedOpen || p.warnOn || clock.skipping || photo?.isOpen) {
    activePierTarget = null;
    pierHud.render(null);
    return;
  }
  const a = p.pierAssessment() ?? p.approachAssessment();
  const b = a?.berth;
  const site = b && pierSites.find(s => s.id === b.pierId);
  if (!a || !b || !site) { activePierTarget = null; pierHud.render(null); return; }
  activePierTarget = b.enabled ? b : null;
  const distance = p.mode === 'walk' ? Math.hypot(p.pl.x - b.foot.x, p.pl.z - b.foot.z) : Math.hypot(p.boat.x - b.boat.x, p.boat.z - b.boat.z);
  const atLadder = p.mode === 'walk' && p.walkSupport.kind === 'deck' && p.walkSupport.pierId === site.id && distance <= 1.25;
  const waiting = atLadder && ['shallow', 'height', 'wait'].includes(a.reason);
  const window = waiting || (p.mode === 'boat' && ['shallow', 'height', 'wait'].includes(a.reason)) ? p.pierWindow(b) : null;
  const windowText = window ? PIER_T.windowText(clock.clockText(window[0]), clock.clockText(window[1]), Math.max(1, Math.ceil((window[0] - clock.t) * 60))) : undefined;
  pierHud.render({ name: site.name, side: b.side, mode: p.mode, reason: a.reason, depth: a.minDepth,
    gap: a.heightGap, showGap:feedback?.knows('dock'), ready: !!a.action, ladder: (a.heightGap ?? 0) > 1, distance, windowText,
    canWait: waiting && !!window, canRecover: !!p.mooring && (waiting || a.reason === 'noPath' || a.reason === 'blocked'),
    canInfo: canOpenPierInfo(p, site.id),
  });
}

let shownAct: ReturnType<PlaySession['displayAct']> = null;
function syncButtons(): void {
  if (!play) return;
  syncUnderseaControls();
  const k = shownAct = play.displayAct();
  const mungapAct=!k?mungap?.actionLabel:null;
  hud.setAct(mungapAct??play.actLabel(k), !!k||!!mungapAct);
  syncRun();
  syncPierHud();
  syncSeawayStrip();
  syncFogWait();
  hud.setShot(!!photo?.near());
  if (play.formEnabled) {
    const f = play.form;
    const toSpeedboat = !(f.dir === 1 || f.p >= 1 && f.dir === 0);
    const decision = toSpeedboat ? play.canTransform() : { ok: true as const };
    const reason = play.uiLock || play.missedOpen || clock.skipping ? FORM_T.reasons.locked
      : decision.ok ? null : FORM_T.reasons[decision.reason];
    hud.setForm(true, toSpeedboat, reason);
  }
  ($('skLow') as HTMLButtonElement).disabled = ($('skHigh') as HTMLButtonElement).disabled = clock.skipping;
  syncHelm(true);
}

// Progress and captures live only for this session.
let seawayPhotos: { input: PhotoInput; view: SeawayPhoto }[] = [];
let seawayPending: { stop: Stop; waited: number; deadline: number }[] = [];
let seawayEpoch = 0, seawaySafeTime = 0, seawayBoatTime = 0;
let seawayAutoOpened = false, seawayInkFinished = false;
const seawaySpoken = new Set<string>();
function seawayFrame(extraBlocked = false): ReachFrame | undefined {
  const p = play;
  if (!p) return;
  const w = p.walkSupport;
  return { mode:p.mode, x:p.at.x, z:p.at.z, ground:w.y, water:p.lv,
    grounded:p.mode==='walk' && (w.kind==='ground'||w.kind==='promenade'), mooredPierId:p.mooring?.berth.pierId??null,
    blocked:extraBlocked || loopBlocked() || loopLocked() || !!underseaLook?.isOpen || !!mungap?.isOpen || p.uiLock || p.transferring || clock.skipping || p.warnOn || p.missedOpen || suppressArrival || restFrame || !!rest?.active };
}
function clearSeawayTransient(): void {
  seawayEpoch++; seawayPhotos=[]; seawayPending=[]; seawaySafeTime=0; seawayAutoOpened=false; seawayInkFinished=false;
  seawayBoatTime=0; seawaySpoken.clear(); seawayUi?.resetRun();
}
function seawayFinishReady():boolean {
  return seawayRun.status==='complete' && (seawayRun.course?.id!=='ink'||seawayInkFinished);
}
function seawayNextLabel():string|null {
  const next=seawayRun.next;
  return next?SEAWAY_T.stops[next.id]:seawayRun.course?.id==='ink'&&!seawayInkFinished?SEAWAY_T.inkFinishWait:null;
}
function syncSeawayStrip(): void {
  const c=seawayRun.course, next=seawayRun.next;
  const active=seaway.guide && c && seawayRun.status!=='idle';
  const compactNext=next?.kind==='activity'?SEAWAY_T.inkShort[next.id]:c?.id==='ink'&&!seawayInkFinished&&!next?SEAWAY_T.inkFinishShort:undefined;
  seawayUi?.updateStrip(active ? {title:SEAWAY_T[c.id].title, next:seawayNextLabel(), compactNext, completed:seawayFinishReady()} : null,
    !!started && $('pierHud').hidden && !$('tide').classList.contains('sight-clear') && !restBusy() && !underseaLook?.isOpen && !archOpen() && (c?.id!=='ink'||!seawayFrame()?.blocked));
}
function syncSeawayState(wasLent:boolean):void {
  const now=seawayLent();
  if(wasLent!==now||seawayLendingShown!==now) {
    seawayLendingShown=now;
    applySettings(); if(compassOn()) mapSheet?.confirmSeamark();
  }
  syncSeawayStrip(); seawayUi?.refreshPick(); syncFogWait();
}
function stopSeaway():void {
  fogAudio.stop();
  const wasLent=seawayLent();
  clearSeawayTransient(); seawayRun.quit(); syncSeawayState(wasLent);
}
function resetSeaway():void {
  if(!seawayRun.course) return;
  if(seawayRun.course.id==='fog'){stopSeaway();return;}
  const wasLent=seawayLent(); clearSeawayTransient(); seawayRun.reset(); syncSeawayState(wasLent);
}
function seawayCards():SeawayCard[] {
  const bar=barToday(model,clock.t,barCrest);
  const from=pierSites.find(s=>s.id==='ijak-pier'), to=pierSites.find(s=>s.id==='soijak-pier');
  const cross=compassToday(model,clock.t,clock.comp,from,to);
  return seawayCourses.map(c=>{
    const going=seawayRun.course?.id===c.id && seawayRun.status!=='idle';
    const today=c.id==='bar' ? bar.kind==='now' ? SAILING_T.exposed : bar.kind==='later' ? SAILING_T.emerges(clock.clockText(bar.at)) : SEAWAY_T.barNone
      : c.id==='compass' ? cross.kind==='now' && cross.until!==undefined ? SEAWAY_T.crossNow(clock.clockText(cross.until)) : cross.kind==='later' ? SEAWAY_T.crossLater(clock.clockText(cross.at)) : SEAWAY_T.crossNone
      : c.id==='fog'?SEAWAY_T.fogToday:SEAWAY_T.otherSeaLine;
    const inkPlayable=c.id==='ink'&&c.stops.length>0;
    return {id:c.id,today:inkPlayable?SEAWAY_T.inkToday:today,now:c.id==='bar'?bar.kind==='now':c.id==='compass'?cross.kind==='now':false,
      going,done:(c.id!=='ink'||seaway.ink)&&seawayRecords.ids.has(c.id),inkPlayable,
      next:going?seawayNextLabel():null, completed:going&&seawayFinishReady(), finishReady:going&&seawayFinishReady(),
      mapAvailable:going&&started&&!!seawayRun.next?.map,
      href:c.id==='ink'&&!inkPlayable?(seaway.ink?'?terrain=deokjeok&deokjeok=0&entry=meok&preview=seaway-ink&seaway=ink':'?terrain=deokjeok&deokjeok=0&entry=meok'):undefined};
  });
}
function acceptSeawayStops(stops:Stop[]):void {
  if(!stops.length) return;
  if(seaway.close) for(const stop of stops) if(stop.photo && seawayPhotos.length+seawayPending.length<3) seawayPending.push({stop,waited:0,deadline:performance.now()+3000});
  if(seaway.close && seawayRun.status==='complete' && seawayRun.course && seawayRun.course.id!=='ink') {
    seawayRecords.add(seawayRun.course.id);
    if(!seawayRecords.persistent) toaster.showIfIdle(SEAWAY_T.temporary,5);
  }
}
function selectSeaway(id:Course['id']):void {
  const c=seawayCourses.find(x=>x.id===id);
  if(!c || !c.stops.length) return;
  if(id==='fog'&&!fogEnabled())settings.set({fogEnabled:true});
  const wasLent=seawayLent(); clearSeawayTransient();
  closeSheets();
  if(!started) $('go').click();
  acceptSeawayStops(seawayRun.select(c,seaway.guide?seawayFrame():undefined));
  syncSeawayState(wasLent);
  toaster.show(SEAWAY_T.started(SEAWAY_T[c.id].title)+(seaway.guide?' '+SEAWAY_T.startedHint:''),5);
}
function fogWaitTarget(): number | null {
  const p=play;
  if(!fogEnabled()||seawayRun.course?.id!=='fog'||seawayRun.status!=='going'||!p||!started||clock.skipping||
     p.warnOn||p.missedOpen||p.mode!=='boat'||p.transferring||p.boat.grounded||p.boat.push||Math.abs(p.boat.v)>.12||lever.step!==0)return null;
  return dawnFogClearTarget(clock.t,clock.clockOffset,true)??clock.t+.5;
}
function syncFogWait():void {
  const b=$<HTMLButtonElement>('fogWait'), target=fogWaitTarget();
  b.hidden=target===null;
  if(target!==null)b.textContent=FOG_T.waitAt(clock.clockText(target));
}
function waitForFog():void {
  const target=fogWaitTarget();
  if(target===null||!play?.trySkip(target,true))return;
  stopSeaway();closeSheets();input.releaseAll();neutralLeverIfNeeded();
  if(!play.trySkip(target))return;
  clock.skipTo(target);syncLocks();syncButtons();
  toaster.show(FOG_T.waiting,4);
}
/** Only a genuine activity completion in the same run may advance M-6. */
function beginSeawayActivity(id:ActivityId):(()=>void)|undefined {
  if(!started||!seaway.ink||seawayRun.course?.id!=='ink'||seawayRun.status!=='going')return;
  const epoch=seawayEpoch;
  return ()=>{
    if(epoch!==seawayEpoch||seawayRun.course?.id!=='ink')return;
    const wasLent=seawayLent(), stops=seawayRun.recordActivity(id);
    if(stops.length){acceptSeawayStops(stops);syncSeawayState(wasLent);}
  };
}
function openSeawayMap():void {
  const stop=seawayRun.next;
  if(!stop?.map||!started || !mapSheet || !mapTabs) return;
  openSheet('seaMap'); mapTabs.show('sea'); refreshMap();
  mapSheet.select(stop.map.kind,stop.map.id,true);
}
function seawayEnd():SeawayEnd|null {
  const c=seawayRun.course;
  if(!seaway.close || !c || !seawayFinishReady()) return null;
  return {id:c.id, visited:[...seawayRun.visited].map(id=>SEAWAY_T.stops[id]), photos:seawayPhotos.map(p=>p.view), temporary:!seawayRecords.persistent};
}
async function keepSeawayPhotos(ids:string[]):Promise<{saved:string[];full:boolean}> {
  const saved:string[]=[]; const epoch=seawayEpoch;
  for(const id of ids){
    if(epoch!==seawayEpoch)break;
    const item=seawayPhotos.find(p=>p.view.id===id);
    if(!item || !photo)continue;
    const result=await photo.saveSeawayPhoto(item.input);
    if(result==='full') return {saved,full:true};
    if(result!=='saved') break;
    saved.push(id);
    if(epoch===seawayEpoch)seawayPhotos=seawayPhotos.filter(p=>p!==item);
  }
  return {saved,full:false};
}
function tickSeaway(dt:number, forceBlocked=false):void {
  if(!seaway.guide||seawayRun.status==='idle')return;
  const f=seawayFrame(forceBlocked); if(!f)return;
  const before=seawayLent();
  if(before&&f.mode==='boat'&&!f.blocked) seawayBoatTime+=Math.max(0,dt);
  const stops=seawayRun.tick(f,dt);
  if(stops.length) { acceptSeawayStops(stops); syncSeawayState(before); }
  if(seaway.close && seawayPending.length){
    for(const item of seawayPending)item.waited+=Math.max(0,dt);
    seawayPending=seawayPending.filter(p=>p.waited<3&&performance.now()<p.deadline);
    const item=seawayPending[0];
    if(item&&!f.blocked){
      const capture=photo?.captureSeaway();
      if(capture){
        seawayPhotos.push({input:capture.input,view:{id:item.stop.id,src:capture.url,name:SEAWAY_T.stops[item.stop.id],clock:capture.input.clock,water:fmtLevel(capture.input.level)}});
        seawayPending.shift();
      }
    }
  }
  if(seaway.close&&seawayRun.course?.id==='ink'&&seawayRun.status==='complete'){
    // The existing safe-stop guard checks explorer form, hull depth, input and transfer state.
    if(!seawayInkFinished){
      const safe=!f.blocked&&archSafeStopped();
      seawaySafeTime=safe?seawaySafeTime+Math.max(0,Math.min(dt,.25)):0;
      if(seawaySafeTime>=.8){
        seawayInkFinished=true;
        seawayRecords.add('ink');
        if(!seawayRecords.persistent)toaster.showIfIdle(SEAWAY_T.temporary,5);
        syncSeawayState(before);
        toaster.showIfQuiet((innerHeight<=480?SEAWAY_T.allDoneLandscape:SEAWAY_T.allDone)(SEAWAY_T.ink.title),6);
      }
    }
    return; // M-6 summary opens only by user action.
  }
  if(seaway.close && seawayRun.status==='complete' && !seawayAutoOpened){
    const bar=seawayCourses.find(c=>c.id==='bar')?.stops.find(s=>s.id==='bar');
    const onBar=!!bar&&isSpatialStop(bar)&&f.grounded&&Math.hypot(f.x-bar.x,f.z-bar.z)<=350&&f.ground<=(bar.crest??-2)+.1;
    const safe=!f.blocked&&f.mode==='walk'&&f.ground>f.water&&!onBar;
    seawaySafeTime=safe?seawaySafeTime+dt:0;
    if(seawaySafeTime>=1.2&&!seawayPending.length){seawayAutoOpened=true;seawayUi?.openEnd();}
    else if(!f.blocked&&!safe&&!seawaySpoken.has('allDone')&&seawayRun.course&&toaster.showIfQuiet((innerHeight<=480?SEAWAY_T.allDoneLandscape:SEAWAY_T.allDone)(SEAWAY_T[seawayRun.course.id].title),6))seawaySpoken.add('allDone');
  }
}
function seawayGuide():void {
  const c=seawayRun.course,p=play;
  const f=seawayFrame();
  if(!seaway.guide || !c || !p || !f || f.blocked || seawayRun.status==='idle')return;
  const said=(key:string,line:string)=>{if(seawaySpoken.has(key)||!toaster.showIfQuiet(line,5))return false;seawaySpoken.add(key);return true;};
  if(c.id==='ink'){
    const next=seawayRun.next;
    if(next?.kind==='activity')said(next.id,SEAWAY_T.inkGuide[next.id]);
    else if(!seawayInkFinished)said('ink-return',SEAWAY_T.inkFinishWait);
    return;
  }
  if(c.id==='bar'){
    if(p.mode==='boat'&&((seawayRun.visited.has('bar')&&seawayRun.visited.has('buoy'))||(barCrest!==null&&p.lv>=barCrest&&seawayRun.visited.has('bar'))))said('barGuide',SEAWAY_T.barGuide);
    return;
  }
  if(c.id==='fog')return;
  const visited=seawayRun.visited;
  if(p.mode==='boat'&&!visited.has('ijak-pier')&&!pierSites.find(s=>s.id==='ijak-pier')?.berths.some(b=>berthReady(b,p.lv)))said('wait',SEAWAY_T.compassWait);
  const nearDoyun=!!ijak?.residentNear('doyun');
  if(p.mode==='walk'&&visited.has('plaza')&&!visited.has('soijak-pier')&&p.mooring?.berth.pierId==='ijak-pier'){
    const plaza=c.stops.find(s=>s.id==='plaza');
    const stillNear=!!plaza&&isSpatialStop(plaza)&&Math.hypot(f.x-plaza.x,f.z-plaza.z)<=12 || p.walkSupport.kind!=='ground';
    if(stillNear){
      if(!seawaySpoken.has('plaza'))said('plaza',nearDoyun?ROUTE_T.attribution(IJAK_CORE_T.doyun,SEAWAY_T.compassPlaza):SEAWAY_T.compassPlaza);
      else if(said('route',nearDoyun?ROUTE_T.attribution(IJAK_CORE_T.doyun,ROUTE_T.directions['soijak-pier'].doyun):ROUTE_T.directions['soijak-pier'].guide)) routeHints?.read('soijak-pier',nearDoyun?'doyun':'guide');
    }
  }
  if(seawayLent()&&p.mode==='boat'&&seawayBoatTime>=25)said('compare',SEAWAY_T.compassCompare);
  if(visited.has('soijak-pier')&&p.mode==='walk'&&p.mooring?.berth.pierId==='soijak-pier')said('arrived',c.stops.some(s=>s.id==='lookout')?SEAWAY_T.compassArrived:SEAWAY_T.compassArrivedNoLookout);
}

function doAct(): void {
  if (!started || !play || travelBusy || archOpen() || smTransition || deokjeok?.isOpen || photo?.isOpen || neighborReading() || soijak?.isOpen || soya?.isOpen || seungbong?.isOpen || input.locked || input.sheetOpen) return;
  const beforeBerth = play.mooring?.berth ?? null;
  const k = play.doAct();
  // A pier/boarding/push action always wins over creative village actions.
  if(!k&&mungap?.interact()){syncButtons();return;}
  ijak?.act(k, beforeBerth, play.mooring?.berth.pierId ?? null);
  asks?.act(k,beforeBerth,play.mooring?.berth.pierId??null);
  chain?.act(k,play.mooring?.berth.pierId??null);
  deokjeok?.act(k,beforeBerth,play.mooring?.berth.pierId ?? null);
  soijak?.act(k, beforeBerth, play.mooring?.berth.pierId ?? null, play.at);
  soya?.act(k, beforeBerth, play.mooring?.berth.pierId ?? null);
  seungbong?.act(k, beforeBerth, play.mooring?.berth.pierId ?? null);
  if (k) {
    closeUndersea();
    if (settings.value.lever) input.releaseAll();
    neutralLeverIfNeeded();
  }
  if (k === 'land' || k === 'board') {
    input.resetRun();
    input.camYaw = 0;
    lookSeen = input.lookMoves;
    camFollow.reset(play.pl.yaw);
    if (actors.calm) rig.snap();
    track.cut(); // 자리가 단번에 바뀌었다: 지나온 길은 여기서 끊고 새 선으로 시작한다
    if (k === 'board') {
      void mungap?.flushLifeTime();
      hands?.reset();
      stayId = 0;
      feedback?.reset();
      voyage?.board(beforeBerth?.pierId ?? null);
    } else {
      const night = nightFade(nightOf(lightAtHour(clock.hourOfDay()))) > 0;
      stayId = voyage?.land(play, clock.t, night) ?? 0;
    }
    syncSailingMap();
    refreshMini();
    if (k === 'land' && settings.value.mooringEnabled && !loopBlocked() && !loopLocked()) hands?.land();
  }
  syncButtons();
}

function doForm(): void {
  if (!FORM_ENABLED || !started || !play || archOpen() || smTransition || input.locked || input.sheetOpen || photo?.isOpen || photo?.fullAsking || soya?.isOpen) return;
  closeUndersea();
  play.requestForm();
  syncButtons();
}

function formNotice(reason: FormReason, automatic: boolean): void {
  if (!play || play.warnOn || play.missedOpen) return;
  const returned = FORM_T.returned as Partial<Record<FormReason, string>>;
  toaster.show(automatic ? returned[reason] ?? FORM_T.returned.shallow : FORM_T.reasons[reason]);
}

/** 사진기가 열리기 전과 일반 시점에서만 게임 시야각을 정한다. */
function setGameFov(fov: number): void {
  if (sea.camera.fov === fov) return;
  sea.camera.fov = fov;
  sea.camera.updateProjectionMatrix();
}

function canOpenSoijakCabin():boolean{
  const p=play;
  if(!soijak||!p||p.mode!=='boat'||Math.abs(p.boat.v)>=.15||p.boat.push||p.boat.grounded||
      p.form.dir!==0||p.form.p!==0||leverMode()||p.warnOn||p.missedOpen||clock.skipping)return false;
  // Existing player anchor or an enabled, genuinely aligned berth; not simply neutral in open sea.
  if(p.boat.anchored)return true;
  const berth=p.pierAssessment()?.berth;
  return !!berth&&berth.enabled&&Math.hypot(p.boat.x-berth.boat.x,p.boat.z-berth.boat.z)<=1.2&&
    p.lv>=berth.minWater&&p.lv<=berth.maxWater;
}
function doPhoto():void {
  if(loopLocked() || archOpen() || smTransition) return;
  if(deokjeok?.isOpen || ijak?.isOpen || soya?.isOpen || soijak?.isOpen || mungap?.isOpen || seungbong?.isOpen)return;
  closeUndersea();
  if(soijak?.isTelescope||soijak?.isResting){soijak.leaveView();setGameFov(55);rig.snap();if(play)updatePlay(0,play.lv,0);}
  photo?.doShot();
}
function toggleView(): void {
  if (portTransition.busy || rewind?.active || archOpen() || smTransition || loopLocked()) return;
  if (!started || photo?.isOpen || neighborReading() || deokjeok?.isOpen || ijak?.isOpen || soijak?.isOpen || mungap?.isOpen || soya?.isOpen || seungbong?.isOpen) return;
  soijak?.leaveView();
  high = !high;
  hud.setView(high);
}

function skipTo(kind: 'low' | 'high'): void {
  if(loopLocked() || archOpen() || smTransition || hands?.isOpen || restBusy()) return;
  if (neighborReading() || deokjeok?.isOpen || ijak?.isOpen || mungap?.isOpen || soijak?.isOpen || soya?.isOpen || seungbong?.isOpen) return;
  interruptSm();meokPanel?.interrupt();boatShore?.reset();cabinStopped=0;mungap?.discontinuity();
  deokjeok?.cancel();ijak?.cancel();soijak?.cancel();
  const to = nextExtreme(model, clock.t, kind);
  if (to === null) return;
  if (play && !play.trySkip(to)) return;
  if(seawayRun.course?.id==='fog')stopSeaway();
  closeLoop();
  play?.resetForm();
  clock.skipTo(to);
  seungbong?.cancel();
  syncLocks();
  if (clock.skipping && leverMode()) {
    input.releaseAll();
    syncHelm();
  }
  syncButtons();
}

/** Explicit, cancelable travel staging. Current document is untouched until target preflight and journal flush pass. */
async function travelTo(target:TravelRegion):Promise<void> {
  if (!started || !play || !journal || travelBusy || archOpen() || smTransition || mungap?.isOpen || seungbong?.isOpen || photo?.isOpen || rollbook.isOpen || search.isOpen || neighborReading()) return;
  const source=region?.id;
  if(source!=='ijak' && source!=='deokjeok') { toaster.show(DEOKJEOK_COPY.main_01);return; }
  const denied=departureAllowed(play,clock.skipping);
  if(denied){toaster.show(denied,5);return;}
  if(!journal.ijakPersistent){toaster.show(DEOKJEOK_COPY.main_02,6);return;}
  const dialog=document.createElement('dialog');
  dialog.className='card pad';
  dialog.style.maxWidth='min(420px, 90vw)';
  const title=document.createElement('h2');
  title.textContent=TRAVEL_NAMES[target]+DEOKJEOK_COPY.main_03;
  const msg=document.createElement('p');
  msg.textContent=DEOKJEOK_COPY.main_04+(meokPanel?.pending?DJ_ARCH_T.main04:'');
  const panel=document.createElement('div');panel.className='two';
  const cancel=document.createElement('button');cancel.className='btn';cancel.textContent=DEOKJEOK_COPY.main_05;
  const go=document.createElement('button');go.className='btn';  go.textContent=meokPanel?.pending?DJ_ARCH_T.main05:DEOKJEOK_COPY.main_06;
  panel.append(cancel,go);dialog.append(title,msg,panel);document.body.append(dialog);
  const oldFocus=document.activeElement as HTMLElement|null;
  deokjeok?.cancel(); soya?.cancel(); mungap?.discontinuity(); photo?.cancelPendingJournal();
  travelBusy=true;seungbong?.cancel();syncLocks();input.releaseAll();neutralLeverIfNeeded();
  const serial=++travelSerial;
  const finish=()=>{travelSerial++;travelBusy=false;dialog.close();dialog.remove();input.releaseAll();neutralLeverIfNeeded();syncLocks();oldFocus?.focus({preventScroll:true});};
  cancel.addEventListener('click',finish);
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
  go.addEventListener('click',async()=>{
    if(go.disabled||serial!==travelSerial||!play||!journal)return;
    go.disabled=true;msg.textContent=DEOKJEOK_COPY.main_07;
    const departure=clock.t,sourcePose={x:play.boat.x,z:play.boat.z,h:play.boat.h};
    try{
      const checked=await prepareArrival(`${import.meta.env.BASE_URL}terrain/${target}`,target,model,departure+.5,DEOKJEOK_TEST_ENABLED);
      if(serial!==travelSerial)return;
      if((mungap&&!(await mungap.flush()))||!(await journal.flushForTravel())||!journal.ijakPersistent)throw new Error(DEOKJEOK_COPY.main_08);
      if(serial!==travelSerial)return;
      const handoff:TravelState={schema:1,target,source,sourcePose,sourceTime:departure,pose:checked.pose,t:departure+.5,comp:clock.comp,clockOffset:clock.clockOffset,test:DEOKJEOK_TEST_ENABLED,formWasSpeedboat:play.form.p===1};
      sessionStorage.setItem(TRAVEL_STORAGE,JSON.stringify(handoff));
      meokPanel?.discard();
      const url=new URL(location.href);url.searchParams.delete('mungap');url.searchParams.delete('soya');url.searchParams.delete('harbor');url.searchParams.delete('entry');if(DJ_BUILD&&target==='deokjeok')url.searchParams.set('deokjeok','0');url.searchParams.set('terrain',target);
      location.replace(url.href);
    }catch(e){
      if(serial!==travelSerial)return;
      try{sessionStorage.removeItem(TRAVEL_STORAGE)}catch{}
      msg.textContent=DEOKJEOK_COPY.main_09;
      go.textContent=DEOKJEOK_COPY.main_10;go.disabled=false;
      console.warn(DEOKJEOK_COPY.main_11,e);
    }
  });
  dialog.showModal();go.focus();
}

function wireUi(): void {
  if (DJ_INTEGRATED){const intro=$('start').querySelector('p');if(intro)intro.textContent=DJ_ARCH_T.main06;}
  else if (terrainName === 'deokjeok' && !MUNGAP_ENABLED) {
    const intro=$('start').querySelector('p');
    if(intro)intro.textContent=SOYA_TRIAL ? SOYA_T_TEXT.main_003 :
      SOYA_T_TEXT.main_004;
  }
  $('keys').textContent = FORM_ENABLED ? `${HUD_T.keys} · ${FORM_T.key}` : HUD_T.keys;
  if(loop.rest) {
    const swallowed=new Set<string>();
    window.addEventListener('keydown',e=>{
      if(e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if(swallowed.has(e.code) && !e.repeat) swallowed.delete(e.code);
      if(rest?.active && ['KeyJ','KeyC','KeyM'].includes(e.code)) {rest.cancel();return;}
      if(rest?.active && /^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(e.code)) {
        swallowed.add(e.code);
        rest.cancel();
      }
      if(swallowed.has(e.code)){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    window.addEventListener('keyup',e=>swallowed.delete(e.code),true);
    window.addEventListener('blur',()=>swallowed.clear());
    document.addEventListener('click',e=>{
      if(rest?.active && e.target instanceof Element &&
        e.target.closest('#bSettings,#bCard,#bSearch,#bMap,#bJournal,#bRollbook')) rest.cancel();
    },true);
  }
  search.getVillageContext=()=>village?.context;
  search.getTaskEntries=()=>asks?.taskRecords()??[];
  search.getVillageFeatures=()=>({asks:!!asks,chain:!!chain?.enabled,tunes:!!tunes,book:!!book});
  search.onVillageHint=id=>village?.openHint(id);
  search.beforeOpen = () => {
    closeLoop(); ijak?.cancel(); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel(); seungbong?.cancel();
    photo?.cancelPendingJournal(); photo?.close();
    // 지도에서 연 검색은 기존 지도 탭과 시야를 보존한다. dialog가 게임 입력을 차단하고 취소 시 포커스를 되돌린다.
    if (!$('seaMap').classList.contains('open') && !journalUi?.neighborActive) closeSheets();
  };
  $('mapSearch').addEventListener('click', () => search.open($('mapSearch')));
  search.onChange = () => { mungap?.discontinuity(); syncLocks(); };
  search.getData = () => ({ sailing, registry, chart: loadChart(registry), islands, journal, spots: obsSpots, portal, piers: mapSheet?.spec.piers ?? [], neighbors, undersea, depths: depths?.list() ?? [] });
  search.getMungapContext = () => ({
    enabled:MUNGAP_ENABLED,land:archipelagoGuidance.landMungap,archipelago:archipelagoGuidance,
    benchReplySeen:!!mungap?.state?.gifts.some(g=>g.slot==='bench'&&g.state==='seen'),
  });
  search.onMungapReply = () => {
    // Search is read-only: never acknowledge a gift or start a visit.
    if(mungap?.state?.gifts.some(g=>g.slot==='bench'&&g.state==='seen')) {
      toaster.show(MUNGAP_ABOARD_T.benchReply,6);
    }
  };
  search.canSelect = (item) => item.kind === 'rollbook' || (!!started && !!play && !!mapSheet && !!cardUi && !!journalUi && (item.kind !== 'neighbor' || canOpenNeighbor()));
  search.onSelect = (item,back) => {
    if (item.kind === 'rollbook' && item.section) {
      rollbook.openChapter($(started ? 'bRollbook' : 'stRollbook'), item.section, item.id);
      return;
    }
    if (!started || !play) return;
    if (item.kind === 'neighbor' && incheon && mapTabs) {
      if (!canOpenNeighbor()) return;
      const alreadyOpen = $('seaMap').classList.contains('open');
      const fromSea = alreadyOpen && mapTabs.current === 'sea';
      if (!alreadyOpen) openSheet('seaMap');
      if (fromSea) neighborReturnToSea = true;
      mapTabs.show('all');
      refreshMap();
      if (!getNeighbor(item.id) || !incheon.selectNeighbor(item.id)) {
        toaster.show(NEIGHBOR_UNAVAILABLE_T);
        const list = $<HTMLDetailsElement>('incListPanel');
        list.open = true;
        list.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      }
    } else if (item.kind === 'island' && incheon && mapTabs) {
      openSheet('seaMap');
      mapTabs.show('all');
      refreshMap();
      incheon.select(item.id, true);
    } else if (item.kind === 'card' && isCardId(item.id) && cardUi) {
      cardUi.render(item.id);
      openSheet('islandCard');
    } else if (item.kind === 'journal') {
      openJournal({recordId:item.id});
      if($('journal').classList.contains('open'))journalSearchBack=back;
      if (!journalUi?.focusRecord(item.id)) toaster.show(JT.recordMissing);
    } else if (item.kind === 'pier' && mapTabs) {
      openSheet('seaMap');
      mapTabs.show('sea');
      refreshMap();
      if (!mapSheet?.select('pier', item.id, true)) toaster.show(PIER_T.missing);
    } else if (item.kind === 'observation' && mapTabs) {
      openSheet('seaMap');
      mapTabs.show('sea');
      refreshMap();
      if(item.depthMark) { if(!mapSheet?.select('depth',item.id,true))toaster.show(UNDERSEA_T.missing); }
      else if(!mapSheet?.selectSpot(item.id)) toaster.show(SOIJAK_MAIN_T.wireUi);
    }
  };
  pierHud.onWait = () => {
    if (neighborReading()) return;
    if (play?.waitForPier()) syncButtons();
  };
  pierHud.onRecover = () => {
    if (neighborReading() || archOpen() || smTransition || soya?.isOpen || deokjeok?.isOpen || ijak?.isOpen || mungap?.isOpen || soijak?.isOpen || seungbong?.isOpen) return;
    if (play?.recoverPier()) {
      interruptSm();meokPanel?.interrupt();boatShore?.reset();cabin?.close();
      resetSailing();
      input.resetRun();
      syncLocks();
      resetLoop(); ijak?.reset(); deokjeok?.reset(); soijak?.reset(); soya?.reset(); seungbong?.reset();
      trails.clear(); track.cut(); input.camYaw = 0;
      lookSeen = input.lookMoves;
      camFollow.reset(play.pl.yaw);
      rig.snap(); syncButtons();
    }
  };
  pierHud.onInfo = () => {
    if (neighborReading()) return;
    const id = play?.pierAssessment()?.berth?.pierId;
    if (!play || !id || !mapSheet || !mapTabs || !canOpenPierInfo(play, id)) return;
    openSheet('seaMap'); mapTabs.show('sea'); refreshMap();
    mapSheet.select('pier', id, true);
  };
  rollbook.beforeOpen = () => { closeLoop(); ijak?.cancel(); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel(); seungbong?.cancel(); photo?.cancelPendingJournal(); closeSheets(); };
  rollbook.onChange = () => { mungap?.pauseReading(); syncLocks(); };
  $('go').addEventListener('click', () => {
    started = true;
    meter.reset();
    if (play) applyStart();
    else $('start').classList.remove('on');
  });
  $('skLow').addEventListener('click', () => skipTo('low'));
  $('skHigh').addEventListener('click', () => skipTo('high'));
  $('bSettings').addEventListener('click', () => openSheet('settings'));
  $('bJournal').addEventListener('click', toggleJournal);
  $('bCard').addEventListener('click', toggleCard);
  $('bMap').addEventListener('click', toggleMap);
  $('miniMap').addEventListener('click', toggleMap);
  $('bAbout').addEventListener('click', () => openSheet('about'));
  $('stAbout').addEventListener('click', () => openSheet('about'));
  $('stModel').hidden = !!tideFile; // 실제 예측 물때를 아직 반영하지 않았으면 시작 화면에도 밝힌다
  document.querySelectorAll<HTMLElement>('.sheet').forEach((el) => {
    el.inert = !el.classList.contains('open');
  });
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeDetailOrSheets));
  $('seaMap').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab' || search.isOpen) return;
    const els = [...$('seaMap').querySelectorAll<HTMLElement>('button:not([disabled]), summary, [href], [tabindex="0"]')]
      .filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[hidden], [inert]'));
    if (els.length && ev.shiftKey && document.activeElement === els[0]) { ev.preventDefault(); els.at(-1)?.focus(); }
    else if (els.length && !ev.shiftKey && document.activeElement === els.at(-1)) { ev.preventDefault(); els[0].focus(); }
  });
  document.querySelectorAll<HTMLButtonElement>('#segComp button').forEach((b) =>
    b.addEventListener('click', () => settings.set({ comp: Number(b.dataset.v) })),
  );
  $('tgSound').addEventListener('click', () => settings.set({ sound: !settings.value.sound }));
  $('tgCalm').addEventListener('click', () => {
    // 기기의 '동작 줄이기'가 켜져 있으면 화면에서는 늘 켜진 것으로 보인다. 누르면 설정 값만 바뀐다.
    settings.set({ calm: !settings.value.calm });
    syncSettings();
  });
  $('tgBig').addEventListener('click', () => settings.set({ bigText: !settings.value.bigText }));
  $('tgMini').addEventListener('click', () => settings.set({ miniMap: !settings.value.miniMap }));
  $('tgSeamark').addEventListener('click', () => {
    if (sailing.seamarkAvailable && !seawayLent()) settings.set({seamarkEnabled: !settings.value.seamarkEnabled});
  });
  $('tgMooring').addEventListener('click', () => {
    if (sailing.mooringAvailable) settings.set({mooringEnabled: !settings.value.mooringEnabled});
  });
  fogHud=new FogHud($('fogHud'),$('fogHudStatus'),$('fogSignals'));
  $('fogWait').addEventListener('click',waitForFog);
  $('tgFog').addEventListener('click',()=>settings.set({fogEnabled:!settings.value.fogEnabled}));
  $('tgLever').addEventListener('click', () => settings.set({ lever: !settings.value.lever }));
  $('tgFollow').addEventListener('click', () => settings.set({ camFollow: !settings.value.camFollow }));
  $('tgRun').addEventListener('click', () => settings.set({ runToggle: !settings.value.runToggle }));
  $('lever').addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    chooseLever(e);
  });
  $('lever').addEventListener('click', (e) => {
    // 실제 포인터는 pointerdown에서 처리했다. 클릭이 늦게 도착해도 지난 칸을 되살리지 않는다.
    if (e.detail === 0) chooseLever(e);
  });
  const jumpSpringNeap = (kind: 'spring' | 'neap') => {
    if (neighborReading() || archOpen() || smTransition || deokjeok?.isOpen || ijak?.isOpen || hands?.isOpen || restBusy() || photo?.isOpen || photo?.fullAsking || soijak?.isOpen || mungap?.isOpen || soya?.isOpen || seungbong?.isOpen) return;
    interruptSm();meokPanel?.interrupt();boatShore?.reset();cabinStopped=0;mungap?.discontinuity();
    deokjeok?.cancel();ijak?.cancel();soijak?.cancel(); seungbong?.cancel();
    const t = nextSpringNeap(model, clock.t, kind);
    if (t === null) return;
    if (play && !play.trySkip(t, true)) return;
    if(seawayRun.course?.id==='fog')stopSeaway();
    play?.resetForm();
    clock.t = t;
    tideReader?.reset();
    if (leverMode()) input.releaseAll();
    play?.refresh();
    card.update(clock);
    syncButtons();
  };
  $('toSpring').addEventListener('click', () => jumpSpringNeap('spring'));
  $('toNeap').addEventListener('click', () => jumpSpringNeap('neap'));
  document.querySelectorAll<HTMLButtonElement>('#segGfx button').forEach(b=>b.addEventListener('click',()=>{const v=b.dataset.v;if(v==='auto'||isTier(v))settings.set({gfx:v});}));
  $('tgPerf').addEventListener('click', () => settings.set({ perf: !settings.value.perf }));
  settings.onChange((_s, changed) => {
    if(changed.includes('fogEnabled')&&!fogEnabled()&&seawayRun.course?.id==='fog')stopSeaway();
    applySettings(changed.includes('comp'));
    seawayLendingShown=seawayLent();
  });
  // 소리는 첫 누름(터치·클릭·키) 뒤에만 켠다. 화면이 가려지면 멈춘다.
  // 아이폰 사파리는 첫 pointerdown으로는 소리가 풀리지 않을 수 있어, 실제로 소리가 나올 때까지 계속 듣는다
  audio.onInterrupted(() => armAudioGesture());
  armAudioGesture();
  let lastRefreshAt = 0;
  const refreshExternal = () => {
    const now = performance.now();
    if (now - lastRefreshAt < 500) return;
    lastRefreshAt = now;
    void journal?.refreshDeokjeok();
    void journal?.refreshSeungbong();
    if(smButton&&journal){const epoch=smEpoch;void journal.loadSeonmi().then(r=>{if(epoch===smEpoch)smMemory=r.memory;}).catch(()=>{});}
  };
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
    if(document.hidden)fogAudio.stop();
    if (document.hidden) { interruptSm();meokPanel?.interrupt();boatShore?.reset();cabin?.tick(true);closeLoop(); voyage?.pause(); mapSheet?.ui.cancelPointer(); tideVillage?.silence(); ijak?.cancel(restBusy()); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel(); seungbong?.cancel(); mungap?.discontinuity(); }
    else { armAudioGesture(); refreshExternal(); }
    if (document.hidden) {seungbongTrailGuide?.hide();input.releaseAll();tickSeaway(0,true);}
    syncRun();
    if (document.hidden && neighborReading()) {
      incheon?.cancelPointer();
      mapSheet?.ui.cancelPointer();
    }
    syncHelm();
  });
  canvas.addEventListener('webglcontextlost',()=>{
    if(seawayRun.course?.id==='fog')stopSeaway();
    interruptSm();meokPanel?.interrupt();boatShore?.reset();cabin?.tick(true);closeLoop();photo?.close();ijak?.cancel();deokjeok?.cancel();soijak?.cancel();soya?.cancel();mungap?.forceClose();seungbong?.cancel();tideVillage?.silence();
    input.releaseAll();neutralLeverIfNeeded();syncLocks();
  });
  canvas.addEventListener('webglcontextrestored',()=>{rig.snap();suppressArrival=true;syncLocks();syncButtons();});
  window.addEventListener('blur',()=>{deokjeok?.pause();seungbong?.cancel();input.releaseAll();});
  window.addEventListener('pagehide',event=>{
    seungbongTrailGuide?.hide();
    if(event.persisted){seungbong?.cancel();return;}
    stopSmAudio();revokeSmAudioUrls();
    seungbongTrailGuide?.dispose();seungbongTrailGuide=undefined;
    seungbong?.dispose();seungbong=undefined;
    mappedLandArt?.dispose();mappedLandArt=undefined;
    meokPanel?.dispose();meokPanel=undefined;
    seonmiScope?.dispose();seonmiScope=undefined;
    seonmiTheatre?.dispose();seonmiTheatre=undefined;
    seonmiLight?.dispose();seonmiLight=undefined;
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted){refreshExternal();}
  });
  const rm = watchReducedMotion(window, (r) => {
    osReduceMotion = r;
    applySettings();
  });
  osReduceMotion = rm.now;
  applySettings();
  $('soijakCabin').addEventListener('click',()=>{if(canOpenSoijakCabin()){closeSheets();soijak?.openCabin();}});
  $('restart').addEventListener('click', () => {
    clock.t = START;
    resetPlay();
    resetGuide();
    card.update(clock);
    syncButtons();
    closeSheets();
  });
  hud.onAct(doAct);
  hud.onView(toggleView);
  hud.onForm(doForm);
  hud.onShot(() => { if (!soya?.isOpen) doPhoto(); });
  hud.onRestartFromBoat(() => {
    if (neighborReading() || archOpen() || smTransition || mungap?.isOpen || soijak?.isOpen || seungbong?.isOpen || soya?.isOpen || deokjeok?.isOpen || ijak?.isOpen) return;
    interruptSm();meokPanel?.interrupt();boatShore?.reset();cabin?.close();mungap?.discontinuity();
    if (settings.value.lever) input.releaseAll();
    neutralLeverIfNeeded();
    resetLoop(); ijak?.reset(); deokjeok?.reset(); soijak?.reset(); soya?.reset(); seungbong?.reset();
    play?.restartFromBoat();
    resetSailing();
    if (play?.mode === 'boat') input.resetRun();
    syncLocks();
    track.cut();
    input.camYaw = 0;
    lookSeen = input.lookMoves;
    if (play) camFollow.reset(play.pl.yaw);
    rig.snap();
    syncButtons();
  });
  input.handlers = {
    act: doAct,
    garden: ()=>mungap?.useLandControl('garden'),
    bag: ()=>play?.mode==='boat' ? toggleUndersea() : mungap?.useLandControl('workshop'),
    view: toggleView,
    form: FORM_ENABLED ? doForm : undefined,
    shot: () => { if (!soya?.isOpen) doPhoto(); },
    journal: toggleJournal,
    card: toggleCard,
    map: toggleMap,
    escape: () => {
      if(smTransition)return;
      if(underseaLook?.isOpen){underseaLook.close();syncUnderseaControls();return;}
      if(underseaPanel?.isOpen){underseaPanel.close();return;}
      if (hands?.isOpen || travelBusy || document.getElementById('gimpoTraining')?.hasAttribute('open')) return;
      if (deokjeok?.isOpen) { deokjeok.escape(); return; }
      if (archOpen() || mungap?.isOpen || chain?.isOpen || tunes?.isOpen) return; // native dialogs own Escape
      if (soijak?.isOpen) { soijak.panel.escape(); return; }
      if (soijak?.isTelescope || soijak?.isResting) { soijak.leaveView(); return; }
      if (seungbong?.isOpen) { seungbong.escape(); return; }
      if (seungbong?.isResting) { seungbong.leaveSeat(); return; }
      if (ijak?.isOpen) { ijak.cancel(); return; }
      if (soya?.isOpen) { soya.cancel(); return; }
      if (rollbook.isOpen || search.isOpen) return; // dialog의 Esc 취소는 롤북 자체에서 처리한다
      if (photo?.fullAsking) photo.dismissFull();
      else if (photo?.isOpen) photo.close();
      else if ($('seaMap').classList.contains('open') && mapTabs?.current === 'sea' && mapSheet?.closePanel()) return;
      else if ($('seaMap').classList.contains('open') && mapTabs?.current === 'all' && closeGlobalChartPanel()) return;
      else closeDetailOrSheets();
    },
  };
}

/** 이번 프레임의 배·사람 자리와 카메라를 정한다. */
let telescopeActive = false;
let telescopeEntryBase = 0;
function updatePlay(dt: number, lv: number, rawDt=dt): void {
  const p = play;
  if (!p) return;
  p.restActive=restFrame || !!rest?.active;
  const discardArrival = suppressArrival;
  const held = Boolean(loopLocked() || p.restActive || photo?.isOpen || photo?.fullAsking || clock.skipping || soya?.isOpen || seungbong?.isOpen);
  input.runBlocked = p.uiLock || clock.skipping || neighborReading();
  const raw = held ? { x: 0, y: 0 } : input.read();
  const useLever = leverMode();
  const canOperate = canOperateLever();
  if (!canOperate) neutralLeverIfNeeded();
  let command = useLever ? (canOperate ? { x: raw.x, y: lever.y() } : { x: 0, y: 0 }) : raw;
  if(soyaQuiet && p.mode==='walk') {
    const k=(1.1/2.8)/Math.max(1,Math.hypot(command.x,command.y));
    command={x:command.x*k,y:command.y*k};
    p.runMix=0;
  }
  let seungbongDistance = 0;
  if (started) {
    // 낮은 프레임률에서도 얕은 물을 건너뛰지 않도록 판정은 최대 50 ms씩 나눈다.
    const steps = Math.max(1, Math.ceil(dt / .05));
    const wasDir = p.form.dir;
    // 입력의 둘러보기와 저절로 도는 각도를 구분한다. 분할 물리 계산에는 같은 조작 기준을 쓴다.
    const enabled = settings.value.camFollow && !held;
    const dragged = input.lookMoves !== lookSeen;
    lookSeen = input.lookMoves;
    const f = camFollow.before({
      dt, enabled, walking: p.mode === 'walk', walkStart: p.pl.yaw,
      look: input.camYaw, dragged, inp: command,
    });
    input.camYaw = f.look;
    const x0 = p.pl.x;
    const z0 = p.pl.z;
    const at0 = { ...p.at };
    const requestRun = !held && !p.uiLock && !soyaQuiet && input.running;
    const direct=Math.hypot(command.x,command.y)>1e-5;
    const normal=p.mode==='boat'&&p.form.p===0&&p.form.dir===0;
    const archEligible=started&&!held&&!p.uiLock&&p.mode==='boat'&&!p.transferring&&!p.warnOn&&!p.missedOpen&&!p.boat.anchored&&!p.boat.grounded&&!p.boat.push&&!p.mooring&&!document.hidden&&!clock.skipping&&!suppressArrival&&!photo?.isOpen&&!photo?.fullAsking;
    const stopInput=lever.step===0&&!direct;
    const nearY=Math.hypot(p.boat.x-460,p.boat.z-180)<=50;
    const depth=(meokPanel||boatShore&&nearY||cabinButton)&&stopInput&&normal&&Math.abs(p.boat.v)<=.12?archHullDepth():-Infinity;
    for (let i = 0; i < steps; i++) {
      const prevX=p.boat.x, prevZ=p.boat.z;
      const blocked = held || p.transferring || !!p.boat.push || document.hidden || rawDt > .25;
      p.update(dt / steps, bike?.mounted?{x:0,y:0}:command, f.move, requestRun&&!bike?.mounted);
      bike?.tick(p,dt/steps,command);
      if(meokPanel){
        const eligible=archEligible&&!blocked&&!p.boat.grounded&&!p.boat.push&&!p.warnOn&&!p.missedOpen&&!p.transferring&&p.form.dir===0&&(p.form.p===0||p.form.p===1);
        meokPanel.update({x:p.boat.x,z:p.boat.z,water:lv,dt:dt/steps,rawDt,
          moving:Math.abs(command.y)>1e-5,eligible,stationary:normal&&stopInput&&Math.abs(p.boat.v)<=.10&&depth>=.95});
      }
      voyage?.sample(p, dt / steps, clock.t, prevX, prevZ, command.y, useLever, blocked);
    }
    syncRun();
    // 행동 대상 탐색은 기존 주기를 지키고 기본 보행 글만 바로 갱신한다.
    if (!shownAct) {const local=mungap?.actionLabel;hud.setAct(local??p.actLabel(null),!!local);}
    input.camYaw = camFollow.after({
      dt, enabled, calm: actors.calm, walking: p.mode === 'walk',
      facing: p.plAngle, moved: Math.hypot(p.pl.x - x0, p.pl.z - z0) > 1e-4,
      boatSpeed: p.boat.v, steer: command.x, look: input.camYaw,
    });
    track.record(p.at.x, p.at.z);
    const moved = Math.hypot(p.at.x-at0.x,p.at.z-at0.z)>1e-5;
    const manual = Math.hypot(command.x,command.y)>1e-5;
    if(manual)photo?.cancelPendingJournal();
    const inScene=!!rest?.active;
    const phase=tideReader?.update(clock.t,inScene||clock.skipping);
    if((loop.tides||loop.rest) && phase?.neapCrossed && !suppressArrival && !restFrame && p.mode==='walk' && journal) {
      const day=Math.floor((clock.t+clock.clockOffset)/24);
      const epoch=loopEpoch;
      const jr=journal;
      void jr.updateVillage({type:'markNeapDay',day}).then(r=>{
        if(epoch===loopEpoch && r.changed && r.ok && r.memory.generation===jr.villageMemory.generation)
          toaster.queue(REST_T.neap,'day-'+day,'neap');
      });
    }
    village?.tick(p,restFrame || suppressArrival || rawDt>.25?0:dt,loopBlocked() || clock.skipping ||
      restBusy() || !!chain?.isOpen || !!tunes?.isOpen || !!ijak?.isOpen || !!ijak?.state().playing);
    ijak?.tick(p, rawDt, moved, manual);
    if(phase) tideVillage?.tick(p,rawDt,actors.calm,inScene,phase.phase);
    asks?.tick(p,rawDt,moved,manual);
    const storyBlocked=loopBlocked()||clock.skipping||restBusy()||!!village?.isOpen||!!ijak?.isOpen||!!ijak?.panel.menuOpen||!!ijak?.seat||!!asks?.active||!!ijak?.state().playing||!!seungbong?.isOpen||!!seungbong?.isPlaying||suppressArrival;
    chain?.tick(p,rawDt,storyBlocked||!!tunes?.isOpen);
    tunes?.tick(p,rawDt,storyBlocked||!!chain?.isOpen);
    const observeBlocked=storyBlocked||!!chain?.isOpen||!!tunes?.isOpen;
    const placed=tideVillage?.state().placed;
    look?.tick(p,rawDt,observeBlocked,{phase:phase?.phase??phaseAt(p.lv,rate(model,clock.t),barCrest??-2),calm:actors.calm,night:sea.U.uLight.value<.5,placed,wind:islandWeather(clock.hourOfDay(),clock.t)==='wind',chainPoint:chain?.activePoint});
    book?.tick(p,rawDt,observeBlocked,placed);
    if(smButton){
      const distance=seonmiDistance(p.boat);
      const valid=archEligible&&normal&&!p.boat.grounded&&!p.boat.push&&!p.warnOn&&!p.missedOpen&&!p.transferring&&rawDt<=.25;
      const gate=smGate.update(distance,valid&&distance<=10&&archSafeStopped(),rawDt);
      smReady=gate.ready;smButton.hidden=!gate.near||!archEligible;smButton.disabled=!gate.ready;
      smButton.textContent=!normal?SM_SCOPE_T.text02:gate.ready?SM_SCOPE_T.text03:SM_SCOPE_T.text04;
      if(smMemory&&!smPending&&journal){
        const trip=smTracker.update({distance,dt:rawDt,speed:p.boat.v,command:manual&&moved,valid},smMemory);
        if(trip){
          const jr=journal,expected=smMemory,epoch=smEpoch;smPending=true;
          void jr.saveSeonmi(expected,{id:crypto.randomUUID(),...trip}).then(r=>{
            if(epoch!==smEpoch)return;smMemory=r.memory;
            if(r.ok&&r.changed&&trip.action==='arrive')toaster.show(SM_SCOPE_T.text05,4);
          }).catch(()=>{}).finally(()=>{smPending=false;});
        }
      }
    }
    suppressArrival=false;
    deokjeok?.tick(p,dt,moved,manual);
    mungap?.tick(rawDt>.25?rawDt:dt,moved,manual);
    if(boatShore)boatShore.update({active:started&&p.mode==='boat',x:p.boat.x,z:p.boat.z,speed:p.boat.v,normalBoat:normal,
      leverNeutral:lever.step===0,directionActive:direct,minHullDepth:nearY?depth:-Infinity,grounded:p.boat.grounded,pushing:!!p.boat.push,
      transforming:!!p.form.dir||p.transferring,timeSkipping:clock.skipping,warning:p.warnOn||p.missedOpen,panelOpen:!archEligible,berthing:!!p.mooring||p.boat.anchored},rawDt>.25?rawDt:dt);
    if(cabinButton){cabinStopped=archSafeStopped(true)&&rawDt<=.25?Math.min(.8,cabinStopped+dt):0;cabinButton.disabled=cabinStopped<.8;}
    soijak?.tick(p, dt, rawDt, moved, manual);
    const speed = dt > 0 ? Math.hypot(p.at.x-at0.x,p.at.z-at0.z)/dt : 0;
    soya?.tick(p, dt, {
      tide: lv, clockText: clock.clockText(), hour: clock.hourOfDay(), timeSec: simT,
      actualSpeed: speed, running: p.runMix > 0 && speed > 3.4, physicalInput: Math.hypot(command.x,command.y)>1e-5,
      phase: tidePhase(p.rt,level(model,clock.t-1/60)+level(model,clock.t+1/60)-2*lv),
    });
    seungbongDistance = Math.hypot(p.at.x-at0.x,p.at.z-at0.z);
    if (p.formEnabled && p.form.dir !== wasDir) syncButtons();
  }
  seungbongTrailGuide?.update({x:p.pl.x,z:p.pl.z,walking:started&&p.mode==='walk',blocked:held||p.uiLock,skipping:clock.skipping,warn:p.warnOn||p.missedOpen,dt,t:clock.t,comp:clock.comp,clockOffset:clock.clockOffset,level:t=>level(model,t)});
  const b = p.boat;
  const visual: BoatVisualState | undefined = p.formEnabled
    ? { p: p.form.p, mix: p.formMix, v: b.v, steer: command.x }
    : undefined;
  const waveIn=sea.waveInput(sea.U.uTime.value+dt,lv,heightAtFn);
  const wave=sea.wavesActive?sampleSeaWave(b.x,b.z,waveIn):undefined;
  const wavePose=wave?boatWavePose(wave,b.h,actors.calm):undefined;
  const by = actors.placeBoat(b.x, b.z, b.h, p.boatWaterY, heightAtFn(b.x, b.z), simT, visual,wavePose);
  mungap?.followBoat();
  hands?.tick();
  pierVisual?.update({ slack:hands?.slack, target: activePierTarget, mooring: p.mooring?.berth ?? null, boat: actors.boat,
    hidden: !started || p.uiLock || p.missedOpen || !!photo?.isOpen, water: lv });
  seungbong?.updateSeat(p,dt,Math.hypot(command.x,command.y)>1e-5,held || rawDt>.25 || discardArrival || !started || p.uiLock);
  const seatPose=seungbong?.seatedPose;
  actors.setPersonVisible(p.mode === 'walk' && !rest?.active && !bike?.mounted);
  const py = actors.placePerson(p.pl.x, p.pl.z, p.plAngle, lv, p.walkSupport.kind === 'ground' ? surfaceAt(p.pl.x, p.pl.z) : p.walkSupport.y, seatPose);
  actors.floatMarkers(lv, simT, sea.wavesActive?(x,z)=>sampleSeaWave(x,z,waveIn):undefined);
  const waterFx=started&&p.mode==='boat'&&!held&&!p.uiLock&&!p.boat.grounded;
  trails.setWaveUniforms(sea.wavesActive?sea.U:null);
  sea.advanceWaterEffects(waveIn.time,dt,waterFx?b:null,waterFx&&sea.sprayActive?{time:waveIn.time,dt,x:b.x,z:b.z,y:by,heading:b.h,speed:Math.abs(b.v),slope:wave?(wave.sx*Math.sin(b.h)+wave.sz*Math.cos(b.h)):0,aboard:waterFx,calm:actors.calm,lowEffects:!!visual?.lowEffects,fast:(visual?.mix??0)>.5,drawHeight:sea.drawSize().height}:null);
  if (!started) {
    // 첫 장면은 실제 출항 위치에서 조타실과 큰풀안 해변이 함께 보이는 구도다.
    const aspect = innerWidth / innerHeight;
    const stacked = aspect < 1.18;
    const k = stacked ? Math.max(1.24, .86 / aspect) : Math.max(.92, 1.57 / aspect);
    sea.camera.setViewOffset(innerWidth,innerHeight,stacked ? 0 : -.213*innerWidth,
      (stacked ? .243 : -.06)*innerHeight,innerWidth,innerHeight);
    sea.camera.position.set(b.x - 3.5*k, lv + 3.38*k, b.z + 7.65*k);
    sea.camera.lookAt(b.x,lv + 1.28,b.z);
    sea.setShadowFocus(null);
    return;
  }
  trails.update(dt, simT, lv, actors.calm, b, p.pl, p.mode === 'walk', heightAtFn, visual, p.walkSupport.kind !== 'ground',{foam:sea.foamActive,spray:sea.sprayActive});
  const soyaPose = boatShore?.cameraPose??soya?.cameraPose;
  if (soyaPose) {seungbong?.cancel();applySoyaCamera(soyaPose);return;}
  restoreSoyaCamera();
  if (photo?.applyCamera(sea.camera, lv) || rest?.applyCamera(sea.camera,actors.calm)) {
    seungbong?.cancel();
    sea.setShadowFocus(null);
    return;
  }
  const walking = p.mode === 'walk';
  const mix = visual?.mix ?? 0;
  const calm = effectiveCalm(settings.value, osReduceMotion);
  const cameraMix = walking || high || calm ? 0 : mix;
  const visualY=by-(wavePose?.h??0);
  const cameraY = high || calm ? visualY - 0.35 * mix : visualY;
  const inTelescope = Boolean(walking && soijak?.isTelescope && soijak.telescopeSpot);
  if (!photo?.isOpen && !inTelescope) setGameFov(walking ? 55 : p.formEnabled ? boatFov(mix, b.v, high, calm) : 55);
  if (inTelescope && soijak?.telescopeSpot) {
    seungbong?.cancel();
    if (!telescopeActive) { telescopeActive = true; telescopeEntryBase = camFollow.base; }
    const sp=soijak.telescopeSpot;
    const vp=obsSpots.find(s=>s.id==='soijak-lookout');
    const bearing=vp?Math.atan2(vp.lookX-sp.x,vp.lookZ-sp.z):0;
    const rawDelta=Math.atan2(Math.sin(camFollow.base-telescopeEntryBase),Math.cos(camFollow.base-telescopeEntryBase));
    const clamped=Math.max(-Math.PI/6,Math.min(Math.PI/6,rawDelta));
    if(clamped!==rawDelta) camFollow.reset(telescopeEntryBase+clamped);
    const yaw=bearing+clamped;
    sea.camera.position.set(sp.x,sp.y+1.5,sp.z);
    sea.camera.lookAt(sp.x+Math.sin(yaw)*50,sp.y+1.5+Math.max(-.3,Math.min(.3,input.camPitch))*50,sp.z+Math.cos(yaw)*50);
    setGameFov(32);sea.setShadowFocus(null);return;
  }
  telescopeActive = false;
  const target = walking ? { x: seatPose?.pelvis.x??p.pl.x, z: seatPose?.pelvis.z??p.pl.z, y: seatPose?.cameraY??(py - (ijak?.isResting || soijak?.isResting ? 0.35 : 0)), yaw: camFollow.base + input.camYaw } : { x: b.x, z: b.z, y: cameraY, yaw: b.h + input.camYaw };
  const pose = rig.update(
    dt,
    followPose(target, walking, high, input.camPitch, cameraGround, lv, innerWidth / innerHeight, cameraMix),
    camFloor(cameraGround, lv),
  );
  // 그림자는 카메라가 아니라 지금 놀고 있는 몸 둘레에 드리운다(높이 보기에서도 배와 사람 그림자가 보이게)
  sea.setShadowFocus({ x: target.x, y: walking ? (seatPose?.pelvis.y??py) : by, z: target.z });
  sea.camera.position.set(pose.px, pose.py, pose.pz);
  sea.camera.lookAt(pose.lx, pose.ly, pose.lz);
  if(started) {
    if(rawDt>.25 || discardArrival || clock.skipping || restFrame) seungbong?.cancel();
    else seungbong?.tick(p,dt,seungbongDistance,Math.hypot(command.x,command.y)>1e-5,sea.camera);
  }
}

/** 파도 소리 크기: 물가에 가까울수록 크게, 깊은 바다 한가운데는 작게(시작 화면에서는 더 작게) */
function syncWaves(): void {
  if (!play) return;
  const at = play.at;
  const local = ijak && ijakFeatures.ambience && play.mode==='walk' &&
    Object.values(ijak.layout.zones).some(z=>z && Math.hypot(at.x-z.x,at.z-z.z)<55);
  const wind = (local || soijak?.local || seungbong?.local) && islandWeather(clock.hourOfDay(),clock.t)==='wind' ? 1.12 : 1;
  audio.setWave(Math.min(1,waveGain(shoreDistance(play.depthAt, at.x, at.z), started)*wind));
}

function arrivalWindow():[number,number]|null {
  const p=play;
  if(!p||region?.id!=='deokjeok'||!DEOKJEOK_TEST_ENABLED||!started||p.mode!=='boat'||p.uiLock||p.warnOn||p.missedOpen||p.boat.grounded||p.boat.push||clock.skipping||travelBusy||lever.step!==0)return null;
  return departureWait(p.boat,p.boat.v,p.form.p,pierSites,heightAtFn,model,clock.t,clock.comp,worldLimit);
}
function syncDepartureWait():void {
  if(!waitArrivalButton)return;
  waitArrivalButton.hidden=!arrivalWindow();
}
function advancePlayFrame(dt: number,rawDt=dt,draw=true): { t: number; lv: number } | null {
  if(loopBlocked()||loopLocked()||portTransition.busy||travelBusy||clock.skipping||document.hidden)seungbongTrailGuide?.hide();
  if (underseaPanel?.isOpen || pairBusy) {
    seungbong?.cancel(); voyage?.pause();tideVillage?.silence();audio.setSpeedboat(0,0);
    return null;
  }
  if(rewind?.active){
    restFrame=false;
    const p=play;
    if(p)p.restActive=true;
    if(seungbong?.isPlaying || seungbong?.local || audio.seungbongVoiceCount>0) seungbong?.cancel();
    rewind.advance(rawDt);
    const view=rewind.view;
    if(view&&p){drawComparison(view,rewind,p,sea,actors,trails,heightAtFn,simT,dt,coast??undefined,draw);}
    else if(draw)sea.render(0,true);
    return null;
  }
  if (seungbong?.isOpen) {
    voyage?.pause(); tideVillage?.silence();
    // Creating an independent WebGL view can briefly stall an idle cabin.
    // Keep it paused only with fresh physical/visibility checks and no audio.
    if(rawDt>.25) {
      if(seungbong.cabin.isOpen&&!seungbong.isPlaying)seungbong.tickPaused(0);
      else seungbong.cancel();
    }else seungbong.tickPaused(dt);
    if (FORM_ENABLED) audio.setSpeedboat(0,0);
    return null;
  }
  // 읽는 사이에 물때가 바뀌거나 배가 표류하지 않도록 게임 전체를 잠시 멈춘다.
  if (hands?.pauseFrame()) {
    if(seungbong?.isPlaying || seungbong?.local || audio.seungbongVoiceCount>0) seungbong?.cancel();
    meokPanel?.interrupt();
    voyage?.pause();
    tideVillage?.silence();
    if (FORM_ENABLED) audio.setSpeedboat(0,0);
    return null;
  }
  if (discardMungapFrame) { discardMungapFrame = false; return null; }
  // The storage read between the observation and stage must not advance tide or drift.
  if(smTransition){seungbong?.cancel();voyage?.pause();audio.setSpeedboat(0,0);return null;}
  if(archOpen()){
    if((seonmiScope?.isOpen||seonmiTheatre?.isOpen)&&(!play||play.warnOn||play.missedOpen||document.hidden||clock.skipping))interruptSm();
    if(seungbong?.isPlaying || seungbong?.local || audio.seungbongVoiceCount>0) seungbong?.cancel();
    voyage?.pause(); tideVillage?.silence();audio.setSpeedboat(0,0);
    cabin?.tick(document.hidden||!!play?.warnOn||!!play?.missedOpen);
    if(seonmiScope?.isOpen&&play){
      seonmiScope.update(rawDt);sea.setTide(play.lv,maxOver(model,clock.t));
      sea.setTimeOfDay(seonmiScope.previewNight?0:clock.hourOfDay(),moonBrightness(clock.t));
      seonmiLight?.update(sea.camera,sea.U.uLight.value,seonmiScope.phase,actors.calm,play.lv);
      if(draw){coast?.update(sea.camera.position);sea.render(0,true);}
      return null;
    }
    const shorePose=boatShore?.cameraPose;
    if(shorePose&&play){
      applySoyaCamera(shorePose);
      // Static observation uses the captured water/time. No movement or other game ticks.
      sea.setTide(play.lv,maxOver(model,clock.t));sea.setTimeOfDay(clock.hourOfDay(),moonBrightness(clock.t));
      if(draw){coast?.update(sea.camera.position);sea.render(0,true);}
    }

    return null;
  }
  if (portTransition.busy || travelBusy || rollbook.isOpen || search.isOpen || neighborReading() || deokjeok?.isOpen || mungap?.freezesClock || soijak?.paused || soya?.freezeClock) {
    if(seungbong?.isPlaying || seungbong?.local || audio.seungbongVoiceCount>0) seungbong?.cancel();
    voyage?.pause(); deokjeok?.pause(); soijak?.pause(); tideVillage?.silence(); asks?.pause(); look?.cancel(); book?.pause();
    if (FORM_ENABLED) audio.setSpeedboat(0, 0);
    // 정지 중에도 화면 회전과 카드 크기 변경은 반영한다. 해도 draw는 dirty일 때만 실행된다.
    if (incheon?.neighborActive) refreshMap();
    return null;
  }
  if (started) {
    restFrame=!!rest?.active;
    if(restFrame) rest?.advance(rawDt);
    else {
      if(clock.skipping) tideReader?.update(clock.t,true);
      clock.advance(dt);
    }
    guideT += dt;
  }
  simT += dt;
  const t = clock.t;
  const lv = level(model, t);
  updatePlay(dt, lv, rawDt);
  return { t, lv };
}

function frame(dt: number,rawDt=dt): void {
  if(underseaLook?.isOpen && (underseaBlocked()||pairBusy))underseaLook.close(undefined,true);
  const state = advancePlayFrame(dt,rawDt);
  if (!state) { fogAudio.stop(); tickSeaway(dt, true); return; }
  const { t, lv } = state;
  if (FORM_ENABLED) {
    const speedSound = started && play?.mode === 'boat' && !clock.skipping && !photo?.isOpen && !photo?.fullAsking && !play.missedOpen;
    audio.setSpeedboat(speedSound ? play!.formMix : 0, speedSound ? Math.max(0, Math.min(1, play!.boat.v / 16.8)) : 0);
  }
  if (started && play && chartVisits && (play.mode === 'boat' || play.walkSupport.kind === 'ground')) {
    const at = play.at;
    chartVisits.update({ mode: play.mode, x: at.x, z: at.z, lv: play.lv, clock: clock.clockText(), blocked: restFrame || !!rest?.active || clock.skipping || play.missedOpen });
  }
  toaster.tick(dt);
  sea.setTide(lv, maxOver(model, t));
  sea.setTimeOfDay(clock.hourOfDay(), moonBrightness(t));
  {
    const local = ijak && ijakFeatures.ambience && play?.mode==='walk' &&
      Object.values(ijak.layout.zones).some(z=>z && Math.hypot(play!.at.x-z.x,play!.at.z-z.z)<55);
    const reading=fogReading();
    currentFog=sampleSeaFog({enabled:fogEnabled(),time:t,clockOffset:clock.clockOffset,
      boating:play?.mode==='boat'||!started,routeVisibility:reading.visibility,routeStrength:reading.strength});
    sea.setIslandFog((local||soijak?.local||seungbong?.local)?weatherFog(islandWeather(clock.hourOfDay(),t)):1,currentFog);
    const show=started&&currentFog.active&&!play?.uiLock&&!play?.warnOn&&!play?.missedOpen&&!underseaLook?.isOpen;
    const routeCues=reading.compass&&reading.signals.length>0;
    fogHud?.update(show,routeCues?FOG_T.practiceSignal:FOG_NOTICE,routeCues?reading.signals:[]);
    fogAudio.update(show&&settings.value.sound&&!document.hidden&&!clock.skipping&&!loopBlocked()&&routeCues,reading.signals,simT);
    if(seawayLendingShown!==seawayLent())syncSeawayState(seawayLendingShown);
  }
  actors.animate(sea.camera.position, dt, simT, play?.mode === 'walk' ? play.walkDepthAt(play.pl.x, play.pl.z) : 0);
  coast?.update(sea.camera.position);
  mappedLandArt?.update(sea.camera.position);
  ijak?.render(sea.camera, dt, clock.hourOfDay(), actors.calm, sea.U.uLight.value);
  deokjeok?.render(dt);
  if (boatDecoration && journal && play) { const memory = journal.deokjeokMemory; boatDecoration.update(memory.appearance,activeFlag(memory),play.form.p,actors.calm,simT,cabin?.boatFlagPattern); }
  soijak?.render(sea.camera, dt, clock.hourOfDay(), actors.calm, sea.U.uLight.value);
  if (soyaScene && soyaEcology) soyaScene.update(soyaEcology, clock.hourOfDay(), actors.calm, dt, journal?.soyaBook.season ?? 'summer');
  seungbong?.render(sea.camera, dt, clock.hourOfDay(), actors.calm);
  // 불빛은 화면 시간(simT, 실제 초)으로 깜빡인다. 바다 시간은 압축돼 있어 쓰지 않는다.
  seonmiLight?.update(sea.camera,sea.U.uLight.value,simT,actors.calm,lv);
  lamp?.update(sea.camera, simT, sea.U.uLight.value, actors.calm, sea.drawSize().height,currentFog.strength);
  if(underseaLook){
    underseaLook.update(lookState(),dt);
    underseaLook.setPairAvailable(!!nearestUnderseaMark('submerged'));
  }
  const chartOpen = $('seaMap').classList.contains('open');
  sea.setInkLook(seawayRun.course?.id==='ink'&&seawayRun.status==='going');
  sea.observeFrame(rawDt,!document.hidden&&!chartOpen);
  sea.render(dt, !chartOpen);
  if (!chartOpen) updateLabels();
  tickSeaway(dt,seawayRun.course?.id==='ink'&&rawDt>.25);
  miniT -= dt;
  if (miniT <= 0) {
    miniT = MINI.interval;
    refreshMini();
  }
  uiT -= dt;
  if (uiT <= 0) {
    uiT = 0.25;
    card.update(clock);
    tickUnderseaVisit();
    syncButtons();
    syncDepartureWait();
    // Retry once the settings sheet and any active warnings have cleared.
    if (!informed && seamarkOptedIn() &&
        !loopBlocked() && !loopLocked() && !clock.skipping && !play?.uiLock && !toaster.waiting) {
      informed = toaster.showIfIdle(SAILING_T.clue,5);
    }
    syncCard();
    syncGuide();
    maybeShowSlower(simT);
    feedback?.tick();
    seawayGuide();
    refreshMap();
    syncWaves();
    photo?.tick();
    if(sea.qualityEnabled)$('gfxNote').textContent=SET_T.gfxNote(sea.qualityNote);
    if (showPerf) {
      const i = sea.info();
      $('perf').textContent = SYS_T.perf(
        { now: Math.round(meter.current), avg: Math.round(meter.average), low: Math.round(meter.lowest), seconds: Math.floor(meter.seconds) },
        i.calls,
        Math.round(i.triangles / 1000),
      )+(sea.qualityEnabled?' · '+sea.qualityNote:'');
    }
  }
}

/** 장소 파일의 이름표를 화면 위 글자 자리로 바꾼다. 높이는 땅(바다는 0 m) 위로 lift만큼 띄운다. */
function labelSpecs(gp: Places | null, hAt: (x: number, z: number) => number): LabelSpec[] {
  return (gp?.labels ?? []).map((l) => ({
    name: l.name,
    x: l.x,
    y: Math.max(hAt(l.x, l.z), 0) + (l.lift ?? 12),
    z: l.z,
    kind: l.kind ?? 'island',
  }));
}

/** 관측 자리 표시: 물 위(바닥이 0.5 m보다 깊은 곳)는 부표, 땅 위는 말뚝 */
const markerKind = (hAt: (x: number, z: number) => number, v: { x: number; z: number }): 'buoy' | 'post' => (hAt(v.x, v.z) < -0.5 ? 'buoy' : 'post');

function markerSpecs(gp: Places | null, hAt: (x: number, z: number) => number): MarkerSpec[] {
  return (gp?.viewpoints ?? []).map((v) => ({ id: v.id, x: v.x, z: v.z, kind: markerKind(hAt, v) }));
}

/** 관측 사진기 지점(게임 좌표). 지점 값이 없으면 사진 칸 기준은 기본값을 쓴다 */
function obsSpotList(gp: Places | null, hAt: (x: number, z: number) => number): ObsSpot[] {
  return (gp?.viewpoints ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    x: v.x,
    z: v.z,
    lookX: v.lookX,
    lookZ: v.lookZ,
    lowLevel: v.lowLevel,
    highLevel: v.highLevel,
    type: markerKind(hAt, v),
  }));
}

async function init(): Promise<void> {
  wireUi();
  if(region?.id === 'deokjeok' && !DJ_INTEGRATED && !MUNGAP_ENABLED && !SOYA_TRIAL) {
    const intro = document.querySelector<HTMLElement>('#start .in > p:not([id])');
    if(intro) intro.textContent = DEOKJEOK_TEST_ENABLED ? DEOKJEOK_COPY.main_12 : DEOKJEOK_COPY.main_13;
  }
  const storeP = openJournalStore();
  const base = `${import.meta.env.BASE_URL}terrain/${terrainName}`;
  // 수평선의 먼 섬 파일(.horizon.json)은 없어도 된다(없으면 먼 섬 띠 없이 열린다). 높이 지형과 함께 받는다.
  const [hf, horizon] = await Promise.all([loadHeightfield(base), loadHorizon(base)]);
  worldLimit = hf.size * BOAT_LIMIT_FRAC;
  sea.setHeightfield(hf);
  sea.setHorizon(horizon);
  trails.setGroundGrid(hf.size, hf.n);
  const hAt = (x: number, z: number) => hf.heightAt(x, z);
  heightAtFn = hAt;
  const terrainSurface = (x: number, z: number) => surfaceHeight(hAt, hf.size, hf.size / (hf.n - 1), x, z);
  surfaceAt = terrainSurface;

  // 장소 파일(실제 m) → 게임 좌표. 없으면 선착장·이름표 없이 바다만 연다.
  const places = await loadPlaces(base, hf.meta.realSize);
  if (terrainName === 'deokjeok' && !places) throw new Error(DEOKJEOK_COPY.main_14);
  if (travelState && !travelState.rollback && places) verifyArrival(travelState.target, hf, places, model, clock.t, DEOKJEOK_TEST_ENABLED);
  const testPlaces = terrainName === 'deokjeok' && DEOKJEOK_TEST_ENABLED && places ? withDeokjeokTestPier(places) : places;
  let gp = testPlaces ? toGamePlaces(testPlaces, hf.meta.scale) : null;
  const normalPlaces = gp;
  const terrainRev='dj-hf-efd4d5be';
  let verified=false;
  if(DJ_INTEGRATED){
    try{
      const bytes=encodeU16(hf.data,hf.meta.hmin,hf.meta.hmax);
      const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes.buffer as ArrayBuffer));
      verified=hf.n===512&&hf.size===4000&&Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')==='efd4d5becaf3e22135c463396551d170036769f001e11444e3f54cd759e0ef71';
    }catch{}
  }
  const trainingLand=DJ_LAND&&verified&&!DJ_MAP_LAND;
  const mapLand=DJ_MAP_LAND&&verified;
  if(DJ_MAP_LAND&&!verified){const intro=$('start').querySelector('p');if(intro)intro.textContent=DJ_MAP_T.partial;}
  if(trainingLand&&gp)gp=trainingPlaces(gp);
  if(mapLand&&gp)gp={...gp,piers:[...gp.piers,...MAP_PIERS.map(p=>({...p}))]};
  const groundExcluded=(x:number,z:number)=>trainingLand||mapLand?trainingGroundBlocked(gp,x,z):isNoLanding(gp?.noLanding,x,z);
  const trial = SOYA_TRIAL ? await import('./soya/trial') : null;
  if (trial) { try { gp = trial.makeSoyaTrialPlaces(hf.meta.scale, hf.meta.realSize); } catch(e) { console.warn('[soya trial]', e); gp=normalPlaces; } }

  // 항구 시설(방파제·대합실, 항구 설계서 5장). 장소 파일에 없으면 비어 있고 놀이는 지금과 똑같이 움직인다.
  // 개발 서버에서 주소에 ?harbor=test를 붙이면 시험 항구를 더한다(배포 빌드에는 이 가지와 시험 항구 파일이 들어가지 않는다).
  let harborPlaces = gp;
  let testHarbor: { breakwater: unknown; shelter: unknown; check: unknown } | null = null;
  if (terrainName !== 'deokjeok' && import.meta.env.DEV && !SOYA_TRIAL && new URLSearchParams(location.search).get('harbor') === 'test') {
    const { withTestHarbor } = await import('./world/harbor-fixture');
    const highWater = model.z0 + model.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0);
    const t = withTestHarbor(gp, hAt, { highWater });
    harborPlaces = t.places;
    testHarbor = { breakwater: t.breakwater, shelter: t.shelter, check: t.check };
    if (t.check?.errors.length) console.warn('[harbor=test]', t.check.errors);
  }
  const harbor = makeHarbor(harborPlaces, hAt);
  // 5-6의 표: 놀이·배 놓기·발자국·카메라·사진·방문 도장은 덧씌운 높이, 사람 놓기는 지형 면과 올려놓은 높이 가운데 큰 값
  // 나무·선착장·이름표·관측 표식·해도는 지형 그대로. 시험 통로 __iiv.heightAt도 지형 그대로.
  const playH = harbor.heightAt;
  heightAtFn = playH;
  shelterNearFn = harbor.shelterNear;
  surfaceAt = (x, z) => Math.max(terrainSurface(x, z), harbor.raisedAt(x, z));
  const inMungapVillage = (x:number,z:number) => MUNGAP_ENABLED && x>=-526&&x<=-472&&z>=1189&&z<=1252;
  let trees = planTrees(hAt, { size: hf.size, scale: hf.meta.scale }).filter(p=>!inMungapVillage(p.x,p.z));
  let piers = (gp?.piers ?? []).map((p) => planPier(p, hAt));
  const harborPlan = planHarbor(harborPlaces, hAt);
  pierSites = buildPierSites(gp?.piers ?? [], surfaceAt, playH, {
    limit: hf.size * BOAT_LIMIT_FRAC,
    highWater: model.z0 + model.terms.reduce((sum, c) => sum + Math.abs(c.amp), 0),
    blockedGround: (x, z) => (trial ? trial.soyaTrialRampBlocked(x,z) : groundExcluded(x,z)) || harbor.keepOut(x, z),
    harborPathBlocked: (x0, z0, x1, z1, lv) => harbor.boatPathBlocked(x0, z0, x1, z1, lv),
  });
  let soyaLayout: SoyaLayout | null = null;
  let soyaWalkGate: typeof import('./soya/layout').soyaWalkGate|undefined;
  let soyaSite: PierSite | undefined;
  if(trainingLand){
    pierSites=pierSites.filter(site=>trainingBerthsValid(site,pierSites,playH,tideEnvelope(model),worldLimit,harbor.boatPathBlocked));
  }
  if ((trial || trainingLand) && gp) {
    soyaSite = pierSites.find(p=>p.id===GAME_SOYA_PIER);
    if (soyaSite) {
      try {
        const layoutModule = await import('./soya/layout');
        soyaWalkGate = layoutModule.soyaWalkGate;
        soyaLayout = layoutModule.buildSoyaLayout(soyaSite, surfaceAt, model.z0 + model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
          (x,z)=>(trainingLand&&groundExcluded(x,z))||harbor.keepOut(x,z), (x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1), playH,{gameOnlyExtensions:trainingLand});
      } catch(e) { console.warn(SOYA_T_TEXT.main_005, e); }
    }
    if (!soyaLayout) {
      // A failed validation must not leave an actionable trial ladder or a trial spawn.
      pierSites = pierSites.filter(p=>p.id!=='soya-test-pier');
      if(trial){
        gp = normalPlaces;
        harborPlaces = normalPlaces;
        piers = (gp?.piers ?? []).map(p=>planPier(p,hAt));
      }
      soyaSite = undefined;
      console.warn(SOYA_T_TEXT.main_006);
    }
  }
  let ijakLayout: IjakLayout | null = null;
  if (IJAK_ENABLED && ijakFeatures.walks) {
    const site = pierSites.find(p=>p.id==='ijak-pier');
    if (site) {
      try {
        const {buildIjakLayout} = await import('./ijak/layout');
        ijakLayout = buildIjakLayout(site, surfaceAt, model.z0 + model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
          (x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),
          (x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1),playH);
      } catch(e) { console.warn(IJAK_CORE_T.layoutError,e); }
    }
  }
  // Fictional harbor temporarily omits unvalidated structures. Do not open its pier if either side or the ramp fails.
  if (terrainName === 'deokjeok' && DEOKJEOK_TEST_ENABLED && !pierSites.some(s=>s.id===DJ_TEST_PIER_ID && s.ramp && s.berths.every(b=>b.enabled))) {
    if (travelState) throw new Error(DEOKJEOK_COPY.main_15);
    if (gp) gp.piers.length = 0;
    pierSites = [];
    piers.length = 0;
  }
  let djLayout: DeokjeokLayout|null=null;
  let djLayoutApi: typeof import('./deokjeok/layout')|null=null;
  let djPier = pierSites.find(p=>p.id===DJ_TEST_PIER_ID);
  if(region?.id==='deokjeok' && (DEOKJEOK_TEST_ENABLED||trainingLand) && djPier){
    try{
      djLayoutApi=await import('./deokjeok/layout');
      djLayout=djLayoutApi.buildDeokjeokLayout(djPier,surfaceAt,tideEnvelope(model)[1],
        (x,z)=>groundExcluded(x,z)||harbor.keepOut(x,z),
        (x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1),playH);
    } catch(e){console.warn('deokjeok training layout unavailable',e);}
  }
  const baseMungapGround=surfaceAt;
  let mungapLand:MungapTrainingLayout|null=null;
  let mungapSite=pierSites.find(p=>p.id===GAME_MUNGAP_PIER);
  if(trainingLand&&mungapSite){
    try{
      mungapLand=buildMungapTrainingLayout(mungapSite,surfaceAt,playH,tideEnvelope(model)[1],
        (x,z)=>groundExcluded(x,z)||harbor.keepOut(x,z),(x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1));
    }catch(e){console.warn('mungap training layout unavailable',e);}
  }
  if(mungapLand)surfaceAt=mungapLand.walkSurface; // visual boards and foot support match; playH remains original navigation height
  if(trainingLand&&gp){
    // Only successfully connected sites are exposed by rendering, maps and physics.
    if(!djLayout){pierSites=pierSites.filter(s=>s.id!==DJ_TEST_PIER_ID);djPier=undefined;}
    if(!soyaLayout){pierSites=pierSites.filter(s=>s.id!==GAME_SOYA_PIER);soyaSite=undefined;}
    if(!mungapLand){pierSites=pierSites.filter(s=>s.id!==GAME_MUNGAP_PIER);mungapSite=undefined;}
    const active=new Set(pierSites.map(s=>s.id));
    gp={...gp,piers:gp.piers.filter(p=>active.has(p.id))};
    harborPlaces=gp;
    piers=gp.piers.map(p=>planPier(p,hAt));
    djEntry.activePierIds=pierSites.map(s=>s.id);
  }
  archipelagoGuidance.landDeokjeok=trainingLand&&!!djLayout;
  archipelagoGuidance.landSoya=trainingLand&&!!soyaLayout;
  archipelagoGuidance.landMungap=trainingLand&&!!mungapLand;
  if(trainingLand&&DJ_INTEGRATED){
    const intro=$('start').querySelector('p');
    if(intro&&djEntry.activePierIds.length)intro.textContent=DJ_LAND_T.intro;
  }
  const mappedCtx={terrainRev,ground:surfaceAt,waterGround:playH,highWater:tideEnvelope(model)[1],limit:worldLimit,blockedGround:(x:number,z:number)=>groundExcluded(x,z)||harbor.keepOut(x,z)};
  let mapLink:MappedBridge|null=mapLand?mappedBridge(mappedCtx):null;
  let realWalks:MappedWalk[]=mapLand?mappedWalks(pierSites,mapLink,mappedCtx,tideEnvelope(model)[0]):[];
  // The mapped link must connect to a physical return berth on the west.
  if(mapLand&&mapLink&&!realWalks.some(w=>w.site.id==='dj-map-dowu'&&w.road.length>1)){
    mapLink=null;realWalks=mappedWalks(pierSites,null,mappedCtx,tideEnvelope(model)[0]);
  }
  if(mapLand&&gp){
    const ids=new Set(realWalks.map(w=>w.site.id));
    pierSites=pierSites.filter(p=>ids.has(p.id));gp={...gp,piers:gp.piers.filter(p=>ids.has(p.id))};
    harborPlaces=gp;piers=gp.piers.map(p=>planPier(p,hAt));djEntry.activePierIds=pierSites.map(s=>s.id);
    const intro=$('start').querySelector('p');
    if(intro)intro.textContent=mapLink?(realWalks.some(w=>w.site.id==='dj-map-soya')?(realWalks.some(w=>w.soyaLinked)?DJ_MAP_T.introSoyaLinked:DJ_MAP_T.introSoya):DJ_MAP_T.intro):DJ_MAP_T.partial;
  }
  const bridge=mapLand?mapLink?.bridge??null:trainingLand&&soyaLayout?buildArchipelagoTrainingBridge({terrainRev,ground:surfaceAt,waterGround:playH,
    lowWater:tideEnvelope(model)[0],highWater:tideEnvelope(model)[1],limit:worldLimit,blockedGround:groundExcluded}):null;
  const bridgeVisual=createDeokjeokBridgeVisual(bridge,-40);

  if(bridgeVisual)sea.scene.add(bridgeVisual.group);
  if(mapLand){
    const road=createMappedRoad([...realWalks.map(w=>w.road),...(mapLink?[mapLink.west,mapLink.east]:[])],surfaceAt);if(road)sea.scene.add(road);
    // The separate game-only pier connection uses the exact verified support
    // geometry. Its visual remains present even if optional GLB art fails.
    for(const walk of realWalks)if(walk.site.access?.walkOpen){
      const visual=createDeokjeokBridgeVisual(walk.site.access,-40);
      if(visual)sea.scene.add(visual.group);
    }
  }
  archipelagoGuidance.bridgeNavigation=trainingLand&&!!bridge&&!!bridgeVisual;
  archipelagoGuidance.bridgeWalk=trainingLand&&!!bridge?.walkOpen&&!!bridgeVisual;
  archipelagoGuidance.tidalWalk=trainingLand&&!!soyaLayout?.tidalSpur;
  archipelagoGuidance.mappedDowu=realWalks.some(w=>w.site.id==='dj-map-dowu');
  archipelagoGuidance.mappedSoya=realWalks.some(w=>w.site.id==='dj-map-soya');
  archipelagoGuidance.mappedSoyaLinked=realWalks.some(w=>w.soyaLinked);
  archipelagoGuidance.mappedMungap=realWalks.some(w=>w.site.id==='dj-map-mungap');
  archipelagoGuidance.mappedBridge=!!mapLink&&!!bridgeVisual;
  archipelagoGuidance.seonmi=SM_ENABLED&&verified;
  rollbook.updateArchipelago(archipelagoGuidance);
  let soijakLayout: SoijakLayout | null=null;
  let soijakScene: SoijakScene | null=null;
  if (region?.id==='ijak'&&SOIJAK_FEATURES.remaster&&!(import.meta.env.DEV&&new URLSearchParams(location.search).get('soijak')==='0')) {
    const site=pierSites.find(p=>p.id==='soijak-pier');
    if(site)try{
      const [{buildSoijakLayout},{promenadeSurface},{SoijakScene}]=await Promise.all([import('./soijak/layout'),import('./world/promenade'),import('./render/soijak-scene')]);
      soijakLayout=buildSoijakLayout(site,surfaceAt,model.z0+model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
        (x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),
        (x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1),playH,SOIJAK_FEATURES.promenade);
      if(soijakLayout){
        soijakScene=new SoijakScene(soijakLayout,surfaceAt,{highWater:model.z0+model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
          blocked:(x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),gate:(x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1),waterGround:playH});
        sea.scene.add(soijakScene.group);
        const plan=soijakLayout.promenade;if(plan)soijakSurface=(x,z)=>promenadeSurface(plan,x,z);
      }
    }catch(e){soijakScene?.dispose();soijakScene?.group.removeFromParent();soijakScene=null;soijakLayout=null;soijakSurface=()=>null;console.warn(SOIJAK_MAIN_T.init,e);}
  }
  const accessPaths=realWalks.filter(w=>w.accessPath).flatMap(w=>[w.accessPath!,w.road]);
  const clearSoyaAccess=(x:number,z:number)=>!accessPaths.some(path=>path.slice(1).some((b,i)=>distToSegment(x,z,path[i].x,path[i].z,b.x,b.z)<3.5));
  if(mapLand)trees=trees.filter(p=>clearSoyaAccess(p.x,p.z));
  let seungbongLayout: SeungbongLayout | null = null;
  // Keep a detachable support list so scene/controller initialization failure
  // cannot leave invisible walk surfaces in a playable world.
  const seungbongDecks: NonNullable<SeungbongLayout['longTrail']>['decks'] = [];
  let seungbongTools: typeof import('./seungbong/layout') | undefined;
  if (seungbongFeatures.harbor) {
    const site = pierSites.find(p=>p.id==='seungbong-pier');
    if (site) {
      try {
        seungbongTools=await import('./seungbong/layout');
        seungbongLayout=seungbongTools.buildSeungbongLayout(site,surfaceAt,
          model.z0+model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
          (x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),
          (x0,z0,x1,z1)=>harbor.walkGate(x0,z0,x1,z1),playH,seungbongFeatures.walkway);
        if(seungbongLayout){
          seungbongSurface=(x,z)=>seungbongTools!.seungbongTrailSurface(seungbongLayout,x,z);
          seungbongDecks.push(...(seungbongLayout.longTrail?.decks??[]));
        }
      } catch(e) {console.warn(SEUNGBONG_MAIN_T.main_001,e);}
    }
  }
  const scenery = coastalPlan(trees, piers, gp, terrainSurface, harborPlan, pierSites,
    (x, z) => groundExcluded(x,z) || harbor.keepOut(x, z));
  const mappedDecor=mapLand?planMappedLandDecor(realWalks,mapLink,mappedCtx):{};
  if(mapLand){
    const chosen=Object.values(mappedDecor).flat();
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const)
      scenery[key]=scenery[key].filter(p=>clearSoyaAccess(p.x,p.z)&&chosen.every(v=>Math.hypot(p.x-v.p.x,p.z-v.p.z)>4));
  }
  // Keep existing harbor fixtures, but remove decorative vegetation in validated walk corridors.
  for(const layout of [ijakLayout,soijakLayout]) if(layout) {
    const clearWalk = (x:number,z:number) => Object.values(layout.zones).some(zone=>zone && Math.hypot(x-zone.x,z-zone.z)<zone.radius+1) ||
      layout.routes.some(route => route.points.slice(1).some((b,i) => {
        const a=route.points[i], dx=b.x-a.x,dz=b.z-a.z, len=dx*dx+dz*dz;
        const k=len?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/len)):0;
        return Math.hypot(x-a.x-k*dx,z-a.z-k*dz)<route.width/2+1.2;
      }));
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const) {
      scenery[key]=scenery[key].filter(p=>!clearWalk(p.x,p.z));
    }
  }
  if(djLayout && djLayoutApi){
    const layout=djLayout,api=djLayoutApi;
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const){
      scenery[key]=scenery[key].filter(p=>!api.deokjeokClearScenery(layout,p.x,p.z));
    }
  }
  if(MUNGAP_ENABLED) {
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const) {
      scenery[key]=scenery[key].filter(p=>!inMungapVillage(p.x,p.z));
    }
  }
  if (soyaLayout) {
    // Decorations cannot obstruct the validated central corridor.
    const route = soyaLayout;
    const clear = (x:number,z:number) => Object.values(route.points).some(p=>p && Math.hypot(p.x-x,p.z-z)<4) ||
      route.routes.some(r=>r.points.slice(1).some((b,i)=>{
        const a=r.points[i],dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
        const k=len?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/len)):0;
        return Math.hypot(x-a.x-k*dx,z-a.z-k*dz)<r.width/2+1.2;
      }));
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const) scenery[key]=scenery[key].filter(p=>!clear(p.x,p.z));
  }
  if(seungbongLayout && seungbongTools){
    const sl=seungbongLayout, tools=seungbongTools;
    for(const key of ['pine_round','pine_windswept','shore_rock','pebble_patch'] as const)
      scenery[key]=scenery[key].filter(p=>!tools.clearSeungbongWalk(sl,p.x,p.z));
  }
  pierSignPositions = scenery.pier_sign.flatMap(p => p.pierId ? [{pierId: p.pierId, x: p.x, z: p.z}] : []);
  pierVisual = new PierMooringVisual(pierSites);
  sea.scene.add(pierVisual.group);
  const fallback = sea.setProps(trees, piers, harborPlan, scenery);
  if (lamp?.points) sea.scene.remove(lamp.points);
  lamp?.dispose();
  lamp = harborPlan.lights.length ? new HarborLamp(harborPlan.lights) : undefined;
  if (lamp?.points) sea.scene.add(lamp.points);
  labels.set([...labelSpecs(gp, hAt), ...shelterLabelSpecs(harborPlan.shelters)]);
  actors.setMarkers(markerSpecs(gp, hAt), hAt);
  obsSpots = obsSpotList(gp, hAt);
  fogPlan=makeFogRoutePlan(region?.id,gp,obsSpots,harborPlan.lights);
  if (sailing.seamarkAvailable) sight = new SailingSight(harborPlan,
    obsSpots.find(v=>v.id==='buoy-keunpulan'),surfaceAt,$('labels'),$('tide'));
  const verifiedLookout=soijakLayout?.zones.lookout;
  const oldLookout=obsSpots.find(sp=>sp.id==='soijak-lookout');
  if(verifiedLookout&&oldLookout){oldLookout.x=verifiedLookout.x;oldLookout.z=verifiedLookout.z;oldLookout.type='post';}
  // 방파제·등대·대합실이 없는 바다는 항구 모델 파일을 받지 않는다(항구 상세 설계서 7-4의 '받는 규칙')
  const assetsReady = loadModels(sea.U, (id, model) => {
    actors.attach(id, model);
    loadedModels.push(id);
  }, new Set<ModelId>([...harborModelsSkipped(harborPlan), ...pierModelsSkipped(scenery)])).then(models => {
    coast = new CoastalBatches(scenery, models, fallback.group,sea.flags.tiles);
    coast.update(sea.camera.position);
    sea.scene.add(coast.group);
    return loadedModels;
  }).catch(e=>{console.warn('[IIV] Model assets unavailable',e);return loadedModels;});
  // The mapped art is visual-only and loads after the existing fallback.
  // The bridge and ramp physics remain driven by their original checked plans.
  const mappedArtReady=mapLand?assetsReady.then(async()=>{
    try{
      const art=await createMappedLandArt({walks:realWalks,link:mapLink,ground:surfaceAt,decor:mappedDecor,
        bridgeFallback:bridgeVisual?.group,fallback:fallback.group,coast});
      sea.scene.add(art.group);mappedLandArt=art;art.update(sea.camera.position);
      return art;
    }catch(e){console.warn('[IIV] Mapped artwork unavailable; original scenery kept',e);return undefined;}
  }):Promise.resolve(undefined);
  cardZones = (gp?.cards ?? []).filter((c) => isCardId(c.id));
  cardUi = new IslandCardUi(islands, $('cardT'), $('cardBody'), { registry, portal }, {
    village:()=>village?.context, openHint:id=>village?.openHint(id),
    soijakExhibited:()=>journal?.soijakExhibited,
    openSoijakGuide:()=>rollbook.openChapter($('bRollbook'),'soijak-remaster','soijak-yard'),
  });
  $('aboutBody').innerHTML = aboutHtml({ tideReal: !!tideFile, tour: islands, portal: !!portal, registry: registry.islands.length > 0, neighborPoints: neighbors.some((n) => !!n.at) });

  // 물때 카드의 점선은 권역 설명이 '큰 모래톱'으로 정한 모래톱의 꼭대기를 쓴다(설명이 없는 지형은 첫 모래톱).
  const { bar, road } = pickTidePlaces(hf.meta.sandbars, region);
  if(region?.id === 'deokjeok') card.crest = null;
  barCrest = bar?.crest ?? null;
  mapSheet = new MapSheet(
    { canvas: $<HTMLCanvasElement>('mapCv'), now: $('mapNow'), legend: $('mapLegend'), spots: $('mapSpots'), note: $('mapNote') },
    buildMapSpec(verifiedLookout&&harborPlaces?{...harborPlaces,viewpoints:harborPlaces.viewpoints?.map(sp=>sp.id==='soijak-lookout'?{...sp,x:verifiedLookout.x,z:verifiedLookout.z}:sp)}:harborPlaces, hf.meta.sandbars ?? [], hf.size, pierSites,DJ_INTEGRATED?[...archipelagoGuideSpots(DJ_MEOK,DJ_SHORE), ...(SM_ENABLED&&verified?[{id:'sm-observe',name:SM_SCOPE_T.text06,...SEONMI_SITE,guide:SM_SCOPE_T.text07}]:[]), ...(bridgeVisual?(mapLink?[{id:MAP_BRIDGE_ID,name:DJ_MAP_T.bridgeName,x:485,z:20,guide:DJ_MAP_T.bridgeGuide}]:[{id:'dj-training-bridge',name:TRAINING_BRIDGE_LABEL,x:TRAINING_BRIDGE_PASS.x,z:TRAINING_BRIDGE_PASS.z,guide:DJ_LAND_T.bridgeGuide}]):[]), ...realWalks.filter(w=>w.site.id==='dj-map-soya'&&w.site.access?.walkOpen).map(w=>({id:'dj-map-soya-game-access',name:DJ_MAP_T.soyaAccess,x:w.road[0].x,z:w.road[0].z,guide:w.soyaLinked?DJ_MAP_T.soyaAccessGuideLinked:DJ_MAP_T.soyaAccessGuide}))]:[]),
    hAt,
  );
  mapSheet.setPinRegion(terrainName);
  mapSheet.onOpenCard = openChartCard;
  mapSheet.onOpenJournal = openChartJournal;
  mapSheet.onBackToGame = closeSheets;
  // 작은 해도: 큰 해도와 같은 자료·같은 색칠. 점선은 배가 갈 수 있는 끝
  miniUi = new MiniMapUi($<HTMLCanvasElement>('miniCv'), mapSheet.spec, hAt, hf.size * BOAT_LIMIT_FRAC);
  // 인천 전체 해도: 명부 197곳과 해도 자리 165곳을 합쳐 점과 목록을 만든다(좌표는 게임 m, 지금 바다 가운데가 원점)
  incheon = new IncheonChart(
    {
      wrap: $('incWrap'),
      canvas: $<HTMLCanvasElement>('incCv'),
      info: $('incInfo'),
      summary: $('incSummary'),
      legend: $('incLegend'),
      note: $('incNote'),
      listTitle: $('incListT'),
      listNote: $('incListNote'),
      list: $('incList'),
      zoomIn: $('incIn'),
      zoomOut: $('incOut'),
      fitAll: $('incAll'),
      fitHere: $('incHere'),
      fitPlayer: $('incPlayer'),
      localMap: $('incLocal'),
    },
    buildItems(registry, loadChart(registry)),
    { areaHalf: hf.size / 2, asOf: registry.asOf, origin: region?.chart ? [region.chart.x, region.chart.z] : null, terrain: { heightAt: hAt },
      onCard: openChartCard, onLocalMap: () => { mapTabs?.show('sea'); refreshMap(); },
      onPortPick: id => {
        if (!mapSheet?.spec.ports?.some(port => port.id === id)) return;
        mapTabs?.show('sea');
        mapSheet.select('port', id, true);
        refreshMap();
      },
      travelLabel: id => TRAVEL_IDS[id]
        ? TRAVEL_IDS[id]===region?.id ? DEOKJEOK_COPY.main_16
          : TRAVEL_IDS[id]==='deokjeok' ? DEOKJEOK_COPY.main_17 : DEOKJEOK_COPY.main_18
        : null,
      onTravel: id => { const target=TRAVEL_IDS[id]; if(target===region?.id){mapTabs?.show('sea');refreshMap();return;} if(target)void travelTo(target); },
      neighbors, canOpenNeighbor, onNeighborActive: neighborActivityChanged,
      onNeighborExit: () => { neighborReturnToSea = false; },
      onNeighborBack: () => {
        if (neighborReturnToSea) {
          neighborReturnToSea = false;
          mapTabs?.show('sea', true);
        }
      } },
  );
  incheon.setPorts(mapSheet.spec.ports);
  mapTabs = new MapTabs({ tabSea: $('mapTabSea'), tabAll: $('mapTabAll'), paneSea: $('mapSeaPane'), paneAll: $('mapAllPane') }, (tab) => {
    mapSheet?.dismissSeamark();
    if (tab === 'sea') {
      neighborReturnToSea = false;
      incheon?.exitNeighbor(false);
    }
    incheon?.cancelPointer();
    mapSheet?.ui.cancelPointer();
    refreshMap();
  });
  if (bar) {
    card.crest = bar.crest;
    // 처음 보는 자리: 모래톱 남쪽 위에서 섬 쪽(북)을 본다. 바다가 크고 섬이 뒤에 서는 그림.
    const k = hf.size / 2500;
    sea.camera.position.set(bar.x - 80 * k, 85, bar.z + 330 * k);
  }

  // 항해록: 저장된 도장·사진을 먼저 불러온 뒤에 놀이를 만든다(이미 받은 도장은 다시 주지 않는다).
  const store = await storeP;
  const jr = new Journal(store, stamps, (m) => {
    if (started) toaster.show(m, 6);
    else pendingNotice = m;
  }, !!ijakLayout, !!soijakLayout);
  journal = jr;
  journalUi = new JournalUi(
    jr,
    () => obsSpots.map((v) => ({ id: v.id, name: v.name })),
    $('jBody'),
    () => toaster.show(JT.cleared),
    neighborActivityChanged, canOpenNeighbor,
  );
  journalUi.configureSeaway({ enabled: seaway.pick&&(region?.id==='ijak'||DJ_INTEGRATED&&DJ_MEOK&&MUNGAP_ENABLED), done: () => seaway.close ? [...seawayRecords.ids].filter(id=>(id!=='ink'||seaway.ink)&&(id!=='fog'||FOG_AVAILABLE)) : [], clear: () => { seawayRecords.clear(); stopSeaway(); }, open: () => seawayUi?.openPick() });
  mapSheet.setJournal(jr, bar?.crest);
  const syncChartRecords = () => {
    const state = chartRecordState(jr, region, obsSpots);
    mapSheet?.setRecordState(state);
    incheon?.setVisited(state.registryVisited);
  };
  jr.onChange(() => { syncBadge(); syncChartRecords(); if(asks||book)search.refreshVillage(); });
  await jr.init();
  if(loop.board||loop.rest||loop.tides||loop.rewind||loop.asks||loop.look||loop.book||loop.chain||loop.tunes) {
    let generation=jr.villageMemory.generation;
    jr.onChange(()=>{
      if(generation!==jr.villageMemory.generation) {
        generation=jr.villageMemory.generation;
        resetLoop();
      }
    });
    toaster.canShow=()=>!loopBlocked() && !loopLocked() && !clock.skipping && !ijak?.isOpen && !ijak?.state().playing;
  }
  syncBadge();
  syncChartRecords();
  chartVisits = new ChartVisits(region, gp, playH, stamps);

  // 놀이: 배는 장소 파일의 시작 자리에서 출발한다.
  play = new PlaySession({
    model,
    clock,
    heightAt: playH,
    size: hf.size,
    dryGroundOnlyRun: !!soyaLayout || trainingLand || mapLand,
    bridge: bridgeVisual?bridge:null,
    blockWalkSkip:trainingLand?(x,z)=>inSoyaTidalSpur(soyaLayout,x,z):undefined,
    formEnabled: FORM_ENABLED,
    slowZone: FORM_ENABLED ? puldeungSlowZone(region?.id ?? null, bar, hAt) : undefined,
    pier: { sites: terrainName === 'deokjeok' && !DEOKJEOK_TEST_ENABLED && !soyaLayout && !trainingLand && !mapLand ? [] : pierSites, terrainSurface: surfaceAt, promenade: soijakLayout?.promenade ?? undefined, walkPromenades:seungbongDecks },
    bar: bar ? { x: bar.x, z: bar.z, crest: bar.crest } : null,
    road: road ? { x: road.x, z: road.z, crest: road.crest } : null,
    noLanding: terrainName === 'deokjeok' ? () => true : harbor.empty ? (x, z) => isNoLanding(gp?.noLanding, x, z) : (x, z) => isNoLanding(gp?.noLanding, x, z) || harbor.keepOut(x, z),
    gate: harbor.empty && !seungbongLayout && !soijakLayout && !soyaLayout && !trainingLand && !mapLand && !(terrainName === 'deokjeok' && DEOKJEOK_TEST_ENABLED) ? undefined : (x0, z0, x1, z1) => {
      if(terrainName === 'deokjeok' && DEOKJEOK_TEST_ENABLED && !testWalkBounds(x1,z1))return 'wall';
      if(seungbongLayout&&seungbongTools&&seungbongTools.seungbongFixtureGate(seungbongLayout,x0,z0,x1,z1)==='wall')return 'wall';
      const gate=harbor.walkGate(x0,z0,x1,z1);
      if(gate!=='ok')return gate;
      if(mapLand)return mappedGate(realWalks,bridgeVisual?mapLink:null,x0,z0,x1,z1);
      if(trainingLand){
        if(djLayout&&djPier&&guardedTrainingWalk((x,z)=>deokjeokTrainingWalkable(djLayout!,djPier!,x,z),x0,z0,x1,z1)==='ok')return 'ok';
        if(bridgeVisual&&trainingBridgeWalkGate(bridge,x0,z0,x1,z1))return 'ok';
        if(soyaLayout&&soyaSite&&soyaWalkGate&&soyaWalkGate(soyaLayout,soyaSite,x0,z0,x1,z1,{model,now:clock.t,comp:clock.comp,camp:journal?.soyaBook.memory.camp,ground:surfaceAt})==='ok')return 'ok';
        if(mungapLand&&mungapSite&&guardedTrainingWalk((x,z)=>mungapTrainingWalkable(mungapLand!,mungapSite!,x,z)&&(!mungap?.state||!gardenBlocksPoint(mungap.state,x,z)),x0,z0,x1,z1)==='ok')return 'ok';
        return 'wall';
      }
      if(soijakScene?.walkGate(x0,z0,x1,z1)==='wall')return 'wall';
      if(soyaLayout && soyaSite && soyaWalkGate)return soyaWalkGate(soyaLayout,soyaSite,x0,z0,x1,z1);
      return djLayout && djLayoutApi ? djLayoutApi.deokjeokWalkGate(djLayout,x0,z0,x1,z1) : gate;
    },
    pathBlocked: harbor.empty ? undefined : (x0, z0, x1, z1, lv) => harbor.boatPathBlocked(x0, z0, x1, z1, lv),
    structureNear: harbor.empty ? undefined : (x, z, r) => harbor.near(x, z, r),
    stamps,
    events: {
      toast: (msg, sec) => toaster.show(msg, sec),
      tone,
      formNotice,
      formBeat: (kind) => audio.formBeat(kind),
      warn: (html) => {
        hud.showWarn(html);
        if (html) {
          if(seawayRun.course?.id==='fog')stopSeaway();
          interruptSm();closeLoop(); ijak?.cancel(); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel(); seungbong?.cancel();
          mungap?.forceClose();meokPanel?.interrupt();boatShore?.reset();cabin?.tick(true);
          photo?.close(); // 물이 돌아온다는 경고가 뜨면 사진기를 닫는다
          closeSheets();
        }
      },
      missed: (open) => {
        hud.showMissed(open);
        if (open) {
          if(seawayRun.course?.id==='fog')stopSeaway();
          interruptSm();resetLoop(); ijak?.reset(); deokjeok?.reset(); soijak?.reset(); soya?.reset(); seungbong?.reset();
          mungap?.forceClose();meokPanel?.interrupt();boatShore?.reset();cabin?.tick(true);
          photo?.close();
          closeSheets();
        }
        syncLocks();
      },
    },
  });
  const pl = play;
  jr.underseaPairsEnabled=undersea.pair;
  try { await initializeUndersea(); } catch (e) { console.warn('Undersea initialization unavailable', e); }
  if (sailing.craftAvailable || sailing.seamarkAvailable) {
    try {
      const {Voyage} = await import('./play/voyage');
      if (sailing.craftAvailable) {
        const {SailingFeedback} = await import('./ui/sailing-feedback');
        await jr.reconcileSeamanship({
          rest:loop.rest, lesson:sailing.mooringAvailable && sailing.residentsAvailable && !!ijakLayout,
          nav:sailing.seamarkAvailable, rope:sailing.mooringAvailable, depth:undersea.depth, underseaLook:undersea.look, underseaPair:undersea.pair,
        });
        feedback = new SailingFeedback(jr, toaster, sailing,
          () => !loopBlocked() && !loopLocked() && !pl.uiLock && !clock.skipping && !ijak?.state().playing,
          () => ijak);
      }
      voyage = new Voyage({regionId:region?.id ?? null, model, size:hf.size, bar, road,
        buoy:obsSpots.find(v => v.id==='buoy-keunpulan'), generation:jr.seamanshipGeneration}, feedback?.persist);
      let generation = jr.seamanshipGeneration;
      const syncSailingJournal = () => {
        if (generation !== jr.seamanshipGeneration) {
          generation = jr.seamanshipGeneration;
          voyage?.changeGeneration(generation,pl);
          stayId = 0;
          lessonGeneration = -1;
          routeHints?.clear();
          mapSheet?.dismissSeamark();
          $('turnQuestion').hidden = true;
        }
        card.showExposure = !!feedback?.knows('tide');
      };
      jr.onChange(syncSailingJournal);
      syncSailingJournal();
    } catch (error) { console.warn(error); pendingNotice = SAILING_T.unavailable; }
  }
  if (sailing.seamarkAvailable) {
    try {
      const {RouteHints} = await import('./ijak/route-hints');
      routeHints = new RouteHints({play:pl, model, clock, sites:pierSites,
        onRead:(target,speaker) => voyage?.hint(target,speaker)});
      if (mapSheet) mapSheet.onSelection = () => queueMicrotask(() => routeHints?.refresh(mapSheet?.selected ?? null));
    } catch (error) { console.warn(error); pendingNotice = SAILING_T.unavailable; }
  }
  if (sailing.mooringAvailable) {
    try {
      const {MooringController} = await import('./ui/mooring-controller');
      hands = new MooringController({
        model, clock, play:()=>play, calm:()=>actors.calm, quick:()=>!!feedback?.knows('rope'),
        doyunVisible:()=>!!ijak?.residentVisible('doyun'),
        syncLocks:loopSync, toast:text=>toaster.show(text,4),
        finish:e=>{
          if (e.type==='MOORING_FINISHED') voyage?.moored(stayId,e.slack);
          else if (e.mentor==='doyun') voyage?.lesson(lessonGeneration);
        },
      });
    } catch (error) { console.warn(error); pendingNotice = SAILING_T.unavailable; }
  }
  const portSpecs = portsOf(harborPlaces);
  if (portSpecs.length) {
    const travel = new PortTravel(portSpecs, playH, hf.size * BOAT_LIMIT_FRAC,
      harbor.empty ? undefined : (x0, z0, x1, z1, lv) => harbor.boatPathBlocked(x0, z0, x1, z1, lv),
      (x, z, h, lv, lvLater, t) => pl.canRelocateTo(x, z, h, lv, lvLater, t),
      id=>{
        if(id!=='ijak-pier'||(!chain?.enabled&&!asks))return;
        const memory=jr.villageMemory;
        const returning=(chain?.enabled&&memory.chain.state==='awaitDaeijak') ||
          (asks&&Object.values(memory.asks).some(a=>a.state==='told'&&a.returnPhase==='away'));
        if(!returning)return;
        const site=pierSites.find(p=>p.id===id);
        if(!site?.ramp)return;
        // Stay outside the shortcut clearance, inside the actual berth alignment tolerance.
        const offset=Math.max(0,PORT.clear+.1-PIER.BERTH_OFFSET);
        if(offset>PIER.ACROSS_TOL)return;
        return site.berths.filter(b=>b.enabled).map(({boat,side})=>({
          x:boat.x+side*site.right.x*offset,z:boat.z+side*site.right.z*offset,h:boat.h,
        }));
      },
      // These islands intentionally forbid beach landings. The approved
      // pier's ladder and actual boarding alignment are the only candidates.
      id => {
        if (!trainingLand && !mapLand) return undefined;
        const site = pierSites.find(p => p.id === id);
        if (!site || (!site.ramp && !site.access?.walkOpen)) return [];
        const offset = Math.max(0, PORT.clear + .1 - PIER.BERTH_OFFSET);
        if (offset > PIER.ACROSS_TOL) return [];
        return site.berths.filter(b => b.enabled).map(({boat,side}) => ({
          x:boat.x+side*site.right.x*offset,z:boat.z+side*site.right.z*offset,h:boat.h,
        }));
      });
    portTravel = travel;
    mapSheet.portPlan = (id) => {
      const state = tripState();
      return state ? travel.plan(id, state) : null;
    };
    mapSheet.onGoPort = goPort;
  }
  photo = new PhotoFlow({
    camera: sea.camera,
    capture: (cam) => {
      coast?.update(cam.position, true);
      ijak?.render(cam, 0, clock.hourOfDay(), actors.calm, sea.U.uLight.value);
      deokjeok?.render(0);
      soijak?.render(cam,0,clock.hourOfDay(),actors.calm,sea.U.uLight.value);
      seungbong?.render(cam,0,clock.hourOfDay(),actors.calm);
      pierVisual?.update({ slack:hands?.slack, target: null, mooring: pl.mooring?.berth ?? null, boat: actors.boat, hidden: true, water: pl.lv });
      return sea.capture(cam);
    },
    journal: jr,
    stamps,
    crest: bar?.crest ?? -2,
    spots: () => obsSpots,
    onPairCommitted:(id, generation)=>{
      if (!sailing.craftAvailable || jr.seamanshipGeneration !== generation) return;
      const pair = jr.pair(id);
      if (pair.low && pair.high && pair.low.id !== pair.high.id) voyage?.pair(id,generation);
    },
    heightAt: playH,
    who: () => pl.at,
    buoyHint: () => {
      const buoy=compassOn() && obsSpots.find(s=>s.id==='buoy-keunpulan');
      if (!buoy) return null;
      const d=Math.hypot(pl.at.x-buoy.x,pl.at.z-buoy.z);
      return Math.abs(d-14)<1e-8 ? SAILING_T.buoyHint : null;
    },
    now: () => ({ lv: level(model, clock.t), t: clock.t, clock: clock.clockText() }),
    soijakPoseVerified: sp => {
      const v=soijakLayout?.zones.lookout;
      return !!v&&!!soijak&&Math.hypot(sp.x-v.x,sp.z-v.z)<.05&&pl.mode==='walk'&&pl.walkSupport.kind==='ground'&&Math.hypot(pl.at.x-v.x,pl.at.z-v.z)<3;
    },
    canShoot: () => started && !loopLocked() && !archOpen() && !smTransition && !restFrame && !portTransition.busy && !travelBusy && !input.sheetOpen && !rollbook.isOpen && !search.isOpen && !ijak?.isOpen && !deokjeok?.isOpen && !mungap?.isOpen && !neighborReading() && !clock.skipping && !pl.missedOpen && !pl.warnOn && !soijak?.isOpen && !soya?.isOpen && !seungbong?.isOpen,
    toast: (msg, sec) => toaster.show(msg, sec),
    tone,
    shutter: () => {
      actors.poseForPhoto();
      audio.shutter();
    },
    beforeOpen: () => {
      closeLoop(); ijak?.cancel(); deokjeok?.cancel(); soijak?.cancel(); soya?.cancel(); seungbong?.cancel();
      mungap?.discontinuity();
      pl.resetForm();
      setGameFov(55);
    },
    onOpen: (open) => {
      if (open && leverMode()) input.releaseAll();
      actors.setPhotoMode(open);
      trails.group.visible = !open;
      if (!open) rig.snap();
      syncLocks();
      syncButtons();
    },
    onFull: () => {
      syncLocks();
      syncButtons();
    },
    openJournal:(spotId,generation) => {
      const pair=jr.pair(spotId);
      if (generation !== jr.seamanshipGeneration || !pair.low || !pair.high) return;
      if (loop.tabs || sailing.craftAvailable) openChartJournal(spotId);
      else openJournal();
    },
  });
  if (ijakLayout) {
    try {
      const [{IjakScene},{IjakController}] = await Promise.all([import('./render/ijak-scene'),import('./ijak/controller')]);
      const islandScene = new IjakScene(ijakLayout,surfaceAt,harborPlan.shelters.find(s=>s.id==='daeijak-sh'),{...ijakFeatures,villageAsks:loop.asks});
      sea.scene.add(islandScene.group);
      if(loop.board || loop.tides || loop.rest || loop.rewind || loop.asks || loop.look || loop.book || loop.chain || loop.tunes) {
        try {
          const {buildLoopSpots}=await import('./ijak/spots');
          spots=buildLoopSpots(ijakLayout,pierSites,surfaceAt,model.z0+model.terms.reduce((sum,c)=>sum+Math.abs(c.amp),0),
            (x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),playH);
        } catch(e) { console.warn(LOOP_ACTION_T.init,e); }
      }
      try {
        ijak = new IjakController({
          layout: ijakLayout, scene: islandScene, journal: jr, audio, features: ijakFeatures,
          routeHints,
          practice:hands ? (resume:()=>void) => {
            lessonGeneration = jr.seamanshipGeneration;
            if (!hands?.lesson(resume)) resume();
          } : undefined,
          loop:!!spots && (loop.board || loop.rest || loop.rewind || loop.asks),
          askActions:loop.asks?()=>asks?.actions()??[]:undefined, askAction:loop.asks?id=>asks?.action(id)??false:undefined,
          boardAction:()=>village?.action??null, openBoard:()=>village?.openBoard(),
          restEnabled:seat=>!!rest && !!spots?.seats[seat].valid && !!spots.eyes[seat].valid,
          openRest:()=>rest?.open(),restBusy,
          rewindEnabled:seat=>!!rewind&&!!spots?.seats[seat].valid&&!!spots.eyes[seat].valid,openRewind:()=>{if(rewind?.open()){look?.cancel();asks?.pause();tideVillage?.silence();}},
          playing: ()=> started,
          blocked: ()=> archOpen() || smTransition || loopLocked() || travelBusy || portTransition.busy || !!deokjeok?.isOpen || !!soya?.isOpen || !!mungap?.isOpen || !!soijak?.isOpen || !!seungbong?.isOpen || !!seungbong?.isPlaying || !started || !!play?.warnOn || !!play?.missedOpen || clock.skipping || document.hidden ||
            !!photo?.isOpen || !!photo?.fullAsking || rollbook.isOpen || search.isOpen || !!document.querySelector('.sheet.open'),
          syncLocks: loopSync,
          toast: msg=>toaster.show(msg,4),
          map: buoy=>{
            if(!mapSheet || !mapTabs) return;
            openSheet('seaMap');mapTabs.show('sea');refreshMap();
            if(buoy && !mapSheet.selectSpot('buoy-keunpulan')) toaster.show(IJAK_CORE_T.buoyError);
          },
          motionReduced: ()=>actors.calm,
        });
      } catch(e) { islandScene.group.removeFromParent(); islandScene.dispose(); throw e; }
      const local=spots;
      const crest=barCrest??-2;
      if(loop.asks) {
        try {
          const {VillageAsks}=await import('./village/asks');
          asks=new VillageAsks({journal:jr,scene:islandScene,layout:ijakLayout,
            light:harborPlan.lights.find(l=>l.of==='daeijak-bw'),camera:sea.camera,ground:surfaceAt,
            walkGate:(x,z,tx,tz)=>harbor.walkGate(x,z,tx,tz),
            blocked:()=>loopBlocked()||clock.skipping||restBusy()||!!ijak?.isOpen||!!ijak?.panel.menuOpen||!!ijak?.state().playing||!!ijak?.seat||!!village?.isOpen||!!chain?.isOpen||!!tunes?.isOpen,
            calm:()=>actors.calm,simTime:()=>simT,lightLevel:()=>sea.U.uLight.value,clockLabel:()=>clock.clockText(),
            toast:m=>toaster.show(m,4),notify:(m,id)=>toaster.queue(m,id,'village'),openJournal,
            openExhibit:p=>ijak?.openAskExhibit(p),neap:()=>forecastAt(model,clock.t,crest).neapHint,
            route:ACTIVE_VILLAGE_ROUTE.photo,exhibitEnabled:ijakFeatures.exhibit});
        }catch(e){console.warn(LOOP_ACTION_T.init,e);}
      }
      if(loop.chain) {
        try {
          const {ChainController,chainHistory}=await import('./village/chain');
          chain=new ChainController({scene:sea.scene,journal:jr,layout:ijakLayout,soijak:soijakLayout,
            studio:soijakScene?.spots.studio,viewpoints:obsSpots,enabled:loop.chain,
            ground:surfaceAt,waterGround:playH,highWater:model.z0+model.terms.reduce((s,c)=>s+Math.abs(c.amp),0),
            blockedGround:(x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),
            gate:(x,z,a,b)=>harbor.walkGate(x,z,a,b)==='ok'&&soijakScene?.walkGate(x,z,a,b)!=='wall',
            sites:pierSites,boards:local?.boards,seungShelter:harborPlan.shelters.find(s=>s.id==='seungbong-sh'),clock:()=>clock.clockText(),toast:m=>toaster.show(m,4),syncLocks:loopSync});
          chainPeopleHtml=()=>{
            if(!chain?.enabled||!village)return '';
            const memory=jr.villageMemory;
            return chainHistory(memory.chain,memory.read.includes(12));
          };
        }catch(e){console.warn(LOOP_ACTION_T.init,e);}
      }
      if(loop.tunes) {
        try {
          const {TunesController,tuneSummary}=await import('./village/tunes');
          tunes=new TunesController({scene:sea.scene,journal:jr,layout:ijakLayout,soijak:soijakLayout,
            studio:soijakScene?.spots.studio,viewpoints:obsSpots,enabled:loop.tunes,
            ground:surfaceAt,waterGround:playH,highWater:model.z0+model.terms.reduce((s,c)=>s+Math.abs(c.amp),0),
            blockedGround:(x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),
            gate:(x,z,a,b)=>harbor.walkGate(x,z,a,b)==='ok'&&soijakScene?.walkGate(x,z,a,b)!=='wall',
            sites:pierSites,boards:local?.boards,seungShelter:harborPlan.shelters.find(s=>s.id==='seungbong-sh'),
            clock:()=>clock.clockText(),hour:()=>clock.hourOfDay(),minseo:()=>soijakScene?.minseoPosition,toast:m=>toaster.show(m,4),
            syncLocks:loopSync,audio,busyMusic:()=>!!ijak?.state().playing||!!soijak?.busyMusic||!!seungbong?.isPlaying,release:()=>input.releaseAll()});
          if(!tunes.ready){tunes.dispose();tunes=undefined;}
          tunesPeopleHtml=()=>{if(!tunes)return '';const lines=tuneSummary(jr.villageMemory.tunes);
            return lines.length?VILLAGE_COPY.main.text03+lines.map(l=>'<p>'+l+'</p>').join('')+'</section>':'';};
        }catch(e){console.warn(LOOP_ACTION_T.init,e);}
      }
      if(loop.look) {
        try {
          const {buildLookTargets,LookController}=await import('./village/look');
          const gate=(x:number,z:number,tx:number,tz:number)=>harbor.walkGate(x,z,tx,tz)==='ok'?(soijakScene?.walkGate(x,z,tx,tz)??'ok'):'wall';
          lookTargets=buildLookTargets({layout:ijakLayout,soijak:soijakLayout,studio:soijakScene?.spots.studio,
            scenery,harbor:harborPlan,sites:pierSites,viewpoints:obsSpots,ground:surfaceAt,waterGround:playH,
            chainSites:chain?{first:chain.first,second:chain.second}:undefined,studioFallback:soijakScene?.fallbackStudio,
            high:model.z0+model.terms.reduce((s,c)=>s+Math.abs(c.amp),0),
            blocked:(x,z)=>isNoLanding(gp?.noLanding,x,z)||harbor.keepOut(x,z),gate});
          look=new LookController({targets:lookTargets,scene:sea.scene,journal:jr,enabled:loop.look,gate});
        }catch(e){console.warn(LOOP_ACTION_T.init,e);}
      }
      if(local && loop.board) {
        try {
          const {VillageController}=await import('./village/board');
          village=new VillageController({
            journal:jr,scene:sea.scene,layout:ijakLayout,viewpoints:obsSpots,boards:local.boards,tides:loop.tides,asks:!!asks,
            doyun:asks?.enabled('doyun'),yeonok:asks?.enabled('yeonok'),chain:!!chain?.enabled,route:ACTIVE_VILLAGE_ROUTE.profile,
            syncLocks:loopSync,walkGate:(x,z,tx,tz)=>harbor.walkGate(x,z,tx,tz),
            fogNote:fogEnabled,neap:()=>forecastAt(model,clock.t,crest).neapHint,label:()=>clock.clockText(),
            map:id=>{openSheet('seaMap');mapTabs?.show('sea');refreshMap();mapSheet?.select('hint',id,true);},
            card:openChartCard,notify:(message,id)=>toaster.queue(message,id),
            onChange:()=>{mapSheet?.setHints(village?.hints??[]);search.refreshVillage();cardUi?.refreshVillage();},
          });
          mapSheet.setHints(village.hints);
        } catch(e) { console.warn(LOOP_ACTION_T.init,e); }
      }
      if(local && (loop.tides||loop.rest||loop.asks||loop.look||loop.book)) tideReader=new TideReader(model,crest);
      if(local && loop.rest) {
        try {
          const {RestController}=await import('./ijak/rest-controller');
          const previews=new URLSearchParams(location.search).getAll('preview');
          rest=new RestController({spots:local,clock,model,crest,previewFov:previews.length===1 && ['rest','loop1'].includes(previews[0]),play:()=>play??undefined,seat:()=>ijak?.seat??null,
            distance:local.distance,ground:surfaceAt,fogClearTarget:()=>dawnFogClearTarget(clock.t,clock.clockOffset,fogEnabled()),syncLocks:loopSync,toast:m=>toaster.show(m,4),
            tone:()=>tone([523],.22),release:()=>input.releaseAll(),
            captureCompletion:()=>{
              const generation = jr.seamanshipGeneration;
              return () => voyage?.rest(generation);
            },
            onEnd:()=>{rig.snap();suppressArrival=true;card.update(clock);syncButtons();},
          });
        } catch(e) { console.warn(LOOP_ACTION_T.init,e); }
      }
      if(local && loop.rewind) {
        try {
          const {RewindController}=await import('./ijak/rewind-controller');
          rewind=new RewindController({spots:local,clock,model,crest,play:()=>play??undefined,seat:()=>ijak?.seat??null,
            ground:surfaceAt,blocked:()=>loopBlocked()||!!rest?.isOpen||!!rest?.active||!!village?.isOpen||!!ijak?.isOpen||!!ijak?.state().playing||!!chain?.isOpen||!!tunes?.isOpen,
            calm:()=>actors.calm,restEnabled:()=>!!rest,canvas:sea.renderer.domElement,syncLocks:loopSync,release:()=>input.releaseAll(),
            onShortcut:k=>k==='KeyJ'?toggleJournal():k==='KeyC'?toggleCard():toggleMap(),
            onEnd:()=>{const t=clock.t;restoreComparison(level(model,t),maxOver(model,t),play??undefined,sea,actors,trails,heightAtFn,simT);
              if(play)play.restActive=false;suppressArrival=true;card.update(clock);}});
        }catch(e){console.warn(LOOP_ACTION_T.init,e);}
      }
      if(local && loop.tides) {
        try {
          const {TideVillage}=await import('./ijak/tide-village');
          tideVillage=new TideVillage({spots:local,layout:ijakLayout,scene:islandScene,ground:surfaceAt,
            journal:jr,clock,model,crest,camera:sea.camera,
            blocked:()=>suppressArrival||loopBlocked()||!!asks?.active||!!ijak?.isOpen||!!ijak?.panel.menuOpen||!!ijak?.state().playing||!!rest?.isOpen||!!village?.isOpen||!!chain?.isOpen||!!tunes?.isOpen,
          });
        } catch(e) { console.warn(LOOP_ACTION_T.init,e); }
      }
    } catch(e) { console.warn(IJAK_CORE_T.sceneError,e); }
  }
  if(loop.book) {
    try {
      const {BookController,bookHtml,bookEntries}=await import('./village/book');
      const r=spots?.residents;
      const bookFlags={...loop,undersea:undersea.pair,board:!!village,tides:!!tideVillage,look:!!look,tunes:!!tunes,asks:!!asks,
        doyun:asks?.enabled('doyun'),haneul:asks?.enabled('haneul'),musicAvailable:!!ijakLayout?.zones.music,
        residentComparison:!!(r?.doyun.valid&&r.chorong.valid&&r.sol.valid&&(r.haneul.valid||r.haneulFallback.valid))};
      book=new BookController({journal:jr,flags:bookFlags,layout:ijakLayout??null,targets:lookTargets,
        notify:()=>toaster.queue(VILLAGE_COPY.main.text04,'village-book','village')});
      notebookHtml=()=>bookHtml(jr.villageMemory,bookFlags,lookTargets);
      search.getBookEntries=()=>bookEntries(jr.villageMemory,bookFlags,lookTargets);
    }catch(e){console.warn(LOOP_ACTION_T.init,e);}
  }
  await journalUi.configureLoop({...loop,sailing,board:!!village,tides:!!tideVillage,asks:!!asks,chain:!!chain?.enabled&&!!village,
    tunes:!!tunes,book:!!book,noteText:(id,route)=>noteText(id,route??ACTIVE_VILLAGE_ROUTE.profile),hintName,
    peopleHtml:()=>(asks?.peopleHtml()??'')+chainPeopleHtml()+tunesPeopleHtml(),
    notebookHtml:()=>notebookHtml(),
    peopleClick:b=>asks?.peopleClick(b),
  });
  if(djLayout&&djPier){
    try{
      const [{DeokjeokScene},{DeokjeokController}]=await Promise.all([import('./render/deokjeok-scene'),import('./deokjeok/controller')]);
      const islandScene=new DeokjeokScene(djLayout,surfaceAt);
      sea.scene.add(islandScene.group);
      try{
        deokjeok=new DeokjeokController({layout:djLayout,scene:islandScene,pier:djPier,journal:jr,audio,camera:sea.camera,surface:surfaceAt,
          playing:()=>started,
          blocked:()=>archOpen()||smTransition||loopLocked()||portTransition.busy||!started||!play||play.warnOn||play.missedOpen||travelBusy||clock.skipping||document.hidden||
            !!photo?.isOpen||!!photo?.fullAsking||rollbook.isOpen||search.isOpen||!!ijak?.isOpen||!!soijak?.isOpen||!!mungap?.isOpen||!!soya?.isOpen||!!seungbong?.isOpen||!!document.querySelector('.sheet.open'),
          hour:()=>clock.hourOfDay(),calm:()=>actors.calm,
          syncLocks:()=>{input.releaseAll();neutralLeverIfNeeded();syncLocks();syncButtons();},
          toast:msg=>toaster.show(msg,5)});
      }catch(e){islandScene.group.removeFromParent();islandScene.dispose();throw e;}
    }catch(e){console.warn('deokjeok activity scene unavailable',e);}
  }
  if(trainingLand&&djLayout){
    try{
      const {DeokjeokBicycle}=await import('./deokjeok/bicycle');
      bike=new DeokjeokBicycle({layout:djLayout,scene:sea.scene,ground:surfaceAt,waterGround:playH,
        highWater:tideEnvelope(model)[1],playing:()=>started,
        blocked:()=>!started||!!play?.uiLock||clock.skipping||document.hidden,
        neutral:()=>{input.releaseAll();input.resetRun();},notify:msg=>toaster.show(msg,4)});
    }catch(e){console.warn('fictional bicycle practice unavailable',e);}
  }
  let decorationLoading=false;
  const maybeDecoration=()=>{
    const m=jr.deokjeokMemory;
    if(boatDecoration||decorationLoading||(!DJ_INTEGRATED&&!deokjeok&&!m.pairId&&!Object.values(m.appearance).some(v=>v!=='original'&&v!=='')))return;
    decorationLoading=true;
    void import('./render/boat-decoration').then(({BoatDecoration})=>{boatDecoration=new BoatDecoration(actors.boat);}).catch(e=>console.warn('boat decoration unavailable',e)).finally(()=>{decorationLoading=false;});
  };
  jr.onChange(maybeDecoration);maybeDecoration();
  if(region?.id==='deokjeok'&&DEOKJEOK_TEST_ENABLED){
    waitArrivalButton=document.createElement('button');waitArrivalButton.type='button';waitArrivalButton.id='dj-arrival-wait';waitArrivalButton.className='btn';
    waitArrivalButton.textContent=DEOKJEOK_COPY.main_19;waitArrivalButton.hidden=true;
    Object.assign(waitArrivalButton.style,{position:'fixed',left:'50%',bottom:'max(160px, 20vh)',transform:'translateX(-50%)',zIndex:'12',minHeight:'48px'});
    waitArrivalButton.addEventListener('click',()=>{const w=arrivalWindow();if(!w||!play?.trySkip(w[0]))return;input.releaseAll();neutralLeverIfNeeded();deokjeok?.pause();clock.skipTo(w[0]);syncLocks();syncDepartureWait();});
    document.body.append(waitArrivalButton);
  }
  if (MUNGAP_ENABLED) {
    try {
      const [{MungapAboard},{minMungapHullDepth}] = await Promise.all([import('./mungap/aboard'),import('./mungap/layout')]);
      const testStart={x:-499,z:1018,h:0};
      // An opt-in test starts at W only if the actual hull is safe at starting tide.
      const mappedMungap=realWalks.find(w=>w.site.id==='dj-map-mungap'&&w.road.length>1);
      const mappedEnd=mappedMungap?.road.at(-1);
      const trainingArea=(x:number,z:number)=>!!mungapLand&&!!mungapSite&&pl.mooring?.berth.pierId===GAME_MUNGAP_PIER&&mungapTrainingWalkable(mungapLand,mungapSite,x,z);
      const mappedArea=(x:number,z:number)=>!!mappedMungap&&pl.mooring?.berth.pierId===mappedMungap.site.id&&mappedWalkable([mappedMungap],null,x,z);
      if(DJ_INTEGRATED||minMungapHullDepth(testStart,level(model,START),playH,hf.size*BOAT_LIMIT_FRAC)>=.95) {
        mungap = new MungapAboard({
          beginPotConfirm:()=>beginSeawayActivity('pot-confirm'),
          store,scene:sea.scene,boat:actors.boat,terrainSurface:baseMungapGround,navHeight:playH,
          archipelago:DJ_POT,shoreDecoration:DJ_SHORE,openCabin:DJ_INTEGRATED?()=>{void cabin?.open();}:undefined,
          villageRoutes:!!mungapLand&&!!mungapSite,mappedWorkshop:!!mappedMungap,
          routeSurface:mungapLand?.walkSurface,
          hour:()=>clock.hourOfDay(),greetingAudio:audio,
          gardenTerrain:mungapLand?()=>({ground:baseMungapGround,waterGround:playH,highWater:tideEnvelope(model)[1],blocked:(x,z)=>groundExcluded(x,z)||harbor.keepOut(x,z)}):undefined,
          harborPoint:mappedMungap?pierPoint(mappedMungap.site,mappedMungap.site.len,0):undefined,
          landArea:mungapLand&&mungapSite?trainingArea:mappedMungap?mappedArea:undefined,
          landHere:mungapLand&&mungapSite?()=>trainingArea(pl.pl.x,pl.pl.z)?mungapTrainingNode(mungapLand!,pl.pl.x,pl.pl.z):null:
            mappedEnd?()=>mappedArea(pl.pl.x,pl.pl.z)&&Math.hypot(pl.pl.x-mappedEnd.x,pl.pl.z-mappedEnd.z)<=2?'O':null:undefined,
          limit:hf.size*BOAT_LIMIT_FRAC,play:pl,
          active:()=>started,
          blocked:()=>!!pl.uiLock || !started || !!photo?.isOpen || !!photo?.fullAsking || neighborReading() || rollbook.isOpen || search.isOpen,
          timeSkipping:()=>clock.skipping,
          reading:()=>rollbook.isOpen || search.isOpen,
          direction:()=>input.read(),
          leverNeutral:()=>lever.step===0,
          lock:()=>{syncLocks();syncButtons();},
          neutral:()=>{input.quarantineMovement();input.resetRun();input.releaseAll();neutralLeverIfNeeded();},
          onClose:()=>{discardMungapFrame=true;syncLocks();syncButtons();},
          rollbook:trigger=>rollbook.openChapter(trigger,'mungap-garden','mungap-first-pot'),
          notify:(msg)=>toaster.show(msg,4),
        });
        await mungap.refresh();
      } else {
        pendingNotice=MUNGAP_ABOARD_T.unsafe;
      }
    } catch(e) {
      mungap?.dispose();
      mungap=undefined;
      console.warn(MUNGAP_ABOARD_T.initFailed, e);
    }
  }
  if(soijakLayout&&soijakScene) {
    const scene=soijakScene;
    try{
      const {SoijakController}=await import('./soijak/controller');
        soijak=new SoijakController({layout:soijakLayout,scene,journal:jr,audio,features:SOIJAK_FEATURES,camera:sea.camera,
          playing:()=>started,blocked:()=>archOpen()||smTransition||travelBusy||portTransition.busy||!started||!!play?.warnOn||!!play?.missedOpen||clock.skipping||document.hidden||
            !!photo?.isOpen||!!photo?.fullAsking||rollbook.isOpen||search.isOpen||!!document.querySelector('.sheet.open')||!!ijak?.isOpen||!!deokjeok?.isOpen||!!mungap?.isOpen||!!soya?.isOpen||!!seungbong?.isOpen||loopLocked(),
          otherMusic:()=>!!ijak?.state().playing||!!tunes?.isOpen||!!seungbong?.isPlaying,canOpenCabin:canOpenSoijakCabin,weather:()=>islandWeather(clock.hourOfDay(),clock.t),viewpointLabel:id=>obsSpots.find(sp=>sp.id===id)?.name,quarantine:()=>{input.quarantineMovement();input.resetRun();},
          syncLocks:()=>{syncLocks();syncButtons();},toast:msg=>toaster.show(msg,4),motionReduced:()=>actors.calm,
          map:vp=>{openSheet('seaMap');mapTabs?.show('sea');refreshMap();if(vp==='soijak')mapSheet?.select('pier','soijak-pier',true);else mapSheet?.selectSpot(vp);},
        });
    }catch(e){console.warn(SOIJAK_MAIN_T.init_2,e);}
  }
  if (SOYA_ENABLED) {
    try {
      const {SoyaController} = await import('./soya/controller');
      if (soyaLayout) {
        const [{SoyaEcology},{SoyaScene}] = await Promise.all([import('./soya/ecology'),import('./soya/scene')]);
        soyaEcology = new SoyaEcology(surfaceAt);
        soyaScene = new SoyaScene(surfaceAt, soyaLayout);
        sea.scene.add(soyaScene.root);
      }
      soya = new SoyaController({
        layout: soyaLayout, ecology: soyaEcology ?? null, book: jr.soyaBook, ground: surfaceAt,
        playing: ()=>started,
        mappedPractice:()=>!!play&&mappedSoyaPractice(realWalks,play,mapLink),
        blocked: ()=>archOpen() || smTransition || loopLocked() || travelBusy || portTransition.busy || !started || !!play?.warnOn || !!play?.missedOpen || clock.skipping || document.hidden ||
          !!photo?.isOpen || !!photo?.fullAsking || rollbook.isOpen || search.isOpen || !!ijak?.isOpen || !!deokjeok?.isOpen || !!soijak?.isOpen || !!mungap?.isOpen || !!seungbong?.isOpen || !!document.querySelector('.sheet.open'),
        syncLocks: ()=>{syncLocks();syncButtons();},
        toast: msg=>toaster.show(msg,4),
        map: ()=>{openSheet('seaMap');mapTabs?.show('sea');refreshMap();},
        motionReduced: ()=>actors.calm,
        modelRef: ()=>modelFingerprint(),
        tidalStatus:()=>soyaTidalStatus(soyaLayout,model,clock.t,clock.comp),
      });
      if (soyaScene) {
        let boardTexture:Texture|null=null,boardKey='';
        const updateExhibit=()=>{
          const memory=jr.soyaBook.memory;
          if(trainingLand)soyaScene?.setCamp(memory.camp);
          const page=memory.pages.find(p=>p.pageId===memory.board?.pageId);
          const sample=page?.samples.find(v=>v.sampleId===memory.board?.sampleId);
          const key=sample?memory.generation+':'+memory.epoch+':'+sample.sampleId:'';
          if(key===boardKey)return;
          boardKey=key;
          const previous=boardTexture;boardTexture=null;
          if(sample){
            const paper=document.createElement('canvas');paper.width=480;paper.height=360;
            const c=paper.getContext('2d');
            if(c){
              c.fillStyle='#fff5da';c.fillRect(0,0,480,360);
              c.strokeStyle='#183e44';c.lineWidth=2.8;c.beginPath();
              let prev:number|null=null;
              sample.waterlineY.forEach((y,i)=>{
                if(y===null){prev=null;return;}
                const x=i*15;
                if(prev===null||Math.abs(y-prev)>72)c.moveTo(x,y/2);else c.lineTo(x,y/2);
                prev=y;
              });c.stroke();
              if(sample.pointPx){const [x,y]=sample.pointPx.map(n=>n/2);c.strokeStyle='#956344';c.beginPath();c.moveTo(x,y);c.lineTo(x-8,y-8);c.moveTo(x,y);c.lineTo(x,y-12);c.moveTo(x,y);c.lineTo(x+8,y-8);c.stroke();}
              boardTexture=new CanvasTexture(paper);boardTexture.colorSpace=SRGBColorSpace;
            }
          }
          soyaScene?.setBoard(boardTexture);previous?.dispose();
        };
        jr.soyaBook.onChange(updateExhibit);updateExhibit();
        soyaQuietButton=document.createElement('button');
        soyaQuietButton.className='btn';soyaQuietButton.type='button';soyaQuietButton.hidden=true;
        soyaQuietButton.textContent=SOYA_T_TEXT.main_007;soyaQuietButton.setAttribute('aria-pressed','false');
        soyaQuietButton.addEventListener('click',()=>{
          if(!play||play.mode!=='walk'||play.uiLock||play.warnOn||play.missedOpen)return;
          soyaQuiet=!soyaQuiet;input.resetRun();syncRun();
        });
        $('acts').prepend(soyaQuietButton);
      }
      const bookButton=document.createElement('button');
      bookButton.className='btn';
      bookButton.type='button';
      bookButton.textContent=SOYA_T_TEXT.controller_095;
      bookButton.addEventListener('click',()=>{closeSheets();soya?.openBook();});
      $('journal').querySelector('header')?.insertBefore(bookButton,$('journal').querySelector('[data-close]'));
    } catch(e) {
      soyaScene?.root.removeFromParent();soyaScene?.dispose();soyaScene=undefined;soyaEcology=undefined;
      if (soyaSite) {const i=pierSites.indexOf(soyaSite);if(i>=0)pierSites.splice(i,1);}
      soyaQuietButton?.remove();soyaQuietButton=null;
      console.warn(SOYA_T_TEXT.main_008,e);
    }
  }
  if(seungbongLayout?.longTrailOpen&&seungbongLayout.longTrail){
    seungbongTrailGuide=new SeungbongTrailGuide(seungbongLayout.longTrail,$('tide'));
  }
  if (seungbongLayout) {
    try {
      const [{SeungbongController},{SeungbongScene}] = await Promise.all([import('./seungbong/controller'),import('./render/seungbong-scene')]);
      const scene = new SeungbongScene(seungbongLayout,surfaceAt);
      sea.scene.add(scene.group);
      try {
        seungbong=new SeungbongController({layout:seungbongLayout,scene,journal:jr,audio,features:seungbongFeatures,
          playing:()=>started,seatReady:()=>actors.hasSeatedRig,
          cabinInputNeutral:()=>lever.step===0&&Math.hypot(input.read().x,input.read().y)<1e-6,
          blocked:()=>!started||!!play?.warnOn||!!play?.missedOpen||clock.skipping||document.hidden||
            !!photo?.isOpen||!!photo?.fullAsking||rollbook.isOpen||search.isOpen||!!document.querySelector('.sheet.open')||
            !!ijak?.isOpen||!!ijak?.state().playing||!!ijak?.panel.menuOpen||!!deokjeok?.isOpen||!!soijak?.isOpen||!!soijak?.isResting||!!soijak?.isTelescope||!!soijak?.busyMusic||
            !!mungap?.isOpen||!!soya?.isOpen||!!hands?.isOpen||!!chain?.isOpen||!!tunes?.isOpen||!!village?.isOpen||
            archOpen()||!!smTransition||pairBusy||!!underseaPanel?.isOpen||!!underseaLook?.isOpen||travelBusy||portTransition.busy||restBusy(),
          syncLocks:()=>{syncLocks();syncButtons();},closeSheets,toast:msg=>toaster.show(msg,4),
          clock:()=>({hour:clock.hourOfDay(),t:clock.t}),reducedMotion:()=>actors.calm,ground:surfaceAt});
      }catch(e){scene.group.removeFromParent();scene.dispose();throw e;}
    }catch(e){
      seungbongTrailGuide?.dispose();seungbongTrailGuide=undefined;
      seungbongDecks.length=0;seungbongLayout=null;seungbongSurface=()=>null;
      console.warn(SEUNGBONG_MAIN_T.main_002,e);
    }
  }
  play.refresh();
  resetGuide();
  if (mungap&&MUNGAP_ONLY) startPose={x:-499,z:1018,h:0};
  else if (gp) startPose = { x: gp.start.x, z: gp.start.z, h: headingFromBearing(gp.start.heading) };
  else {
    const a = findDeep(play.depthAt, 0, 0, 3, hf.size * 0.4);
    startPose = { x: a?.x ?? 0, z: a?.z ?? 0, h: 0 };
  }
  if (travelState) startPose = travelState.pose;
  if(DJ_INTEGRATED){
    const checked=archipelagoStart(djEntry,startPose,p=>minMungapHullDepth(p,level(model,clock.t),playH,worldLimit)>=.95,travelState?.pose);
    startPose=checked.pose;if(checked.introDenied)pendingNotice=DJ_ARCH_T.main07;
    if(SM_ENABLED&&verified&&!travelState&&!DJ_MAP_LAND&&entryParams.getAll('entry').length===1&&entryParams.get('entry')==='seonmi'){
      const water=level(model,clock.t),pose=SEONMI_START;
      if(minMungapHullDepth(pose,water,playH,worldLimit)>=.95&&!pierBoatCollision(pierSites,pose)&&!harborHullBlocked(pose,pose,water,(x0,z0,x1,z1,lv)=>harbor.boatPathBlocked(x0,z0,x1,z1,lv)))startPose={...pose};
      else pendingNotice=SM_SCOPE_T.text08;
    }
    if(mapLand&&djEntry.kind==='free'&&!travelState){
      const site=realWalks.find(w=>w.site.id==='dj-map-dowu')?.site;
      if(site)for(const berth of site.berths.filter(b=>b.enabled)){
        const pose={...pierPoint(site,site.len+16,berth.side*PIER.BERTH_OFFSET),h:site.heading};
        const water=level(model,clock.t);
        if(minMungapHullDepth(pose,water,playH,worldLimit)>=PIER.MIN_DEPTH&&play.canRelocateTo(pose.x,pose.z,pose.h,water,water,clock.t)){
          startPose=pose;break;
        }
      }
    }
  }
  resetPlay();
  if(DJ_INTEGRATED){
    const read=()=>jr.loadArchipelago();
    const save:typeof jr.saveArchipelago=(expected,op)=>jr.saveArchipelago(expected,op);
    const minute=()=>Math.min(1439,Math.floor(clock.hourOfDay()*60));
    const changed=()=>{void cabin?.refresh();void mungap?.refresh();};
    try{
      const {ArchipelagoCabin}=await import('./archipelago/cabin');
      cabin=new ArchipelagoCabin({beginCabinOpen:()=>beginSeawayActivity('cabin-open'),journal:jr,audio,musicEnabled:DJ_MUSIC,canOpen:()=>archSafeStopped()&&cabinStopped>=.8,onChange:archSync,reducedMotion:()=>actors.calm,canUseFlag:()=>!!play&&Math.hypot(play.boat.x+1750,play.boat.z+375)<=45});
      await cabin.refresh();
      cabinButton=document.createElement('button');cabinButton.type='button';cabinButton.className='btn';cabinButton.textContent=DJ_ARCH_T.cabin27;cabinButton.disabled=true;
      cabinButton.addEventListener('click',()=>{if(!archSafeStopped(true)||cabinStopped<.8)return;closeSheets();void cabin?.open();});
      $('journal').querySelector('header')?.insertBefore(cabinButton,$('journal').querySelector('[data-close]'));
      const directCabin=document.createElement('button');directCabin.type='button';directCabin.id='djCabin';directCabin.className='btn';directCabin.textContent=DJ_ARCH_T.cabin27;
      directCabin.addEventListener('click',()=>{if(archSafeStopped()&&cabinStopped>=.8)void cabin?.open();else toaster.show(DJ_ARCH_T.main08,3);});
      $('acts').append(directCabin);
    }catch(e){console.warn(DJ_ARCH_T.main09,e);}
    if(verified&&DJ_MEOK){
      try{
        const [{MeokGeometry},{MeokObservation},{MeokPanel}]=await Promise.all([import('./archipelago/meok-geometry'),import('./archipelago/meok-observation'),import('./archipelago/meok-panel')]);
        const geometry=new MeokGeometry(hf);geometry.prepare();meokPanel=new MeokPanel({beginInkRecord:()=>beginSeawayActivity('ink-record'),geometry,observation:new MeokObservation(geometry),read,save,gameMinute:minute,modelRef:modelFingerprint,terrainRev,canOpen:()=>archSafeStopped(),lock:archSync,changed,notify:msg=>toaster.show(msg,4)});
      }catch(e){console.warn(DJ_ARCH_T.main10,e);}
    }
    if(verified&&DJ_SHORE){
      try{
        const {BoatShorePanel}=await import('./archipelago/shore-panel');
        boatShore=new BoatShorePanel({read,save:async(expected,op)=>{const r=await save(expected,op);if(r.ok)changed();return r;},
          snapshot:()=>archSafeStopped()?{surface:surfaceAt,water:play!.lv,gameMinute:minute(),phase:tidePhase(play!.rt,level(model,clock.t-1/60)+level(model,clock.t+1/60)-2*play!.lv),terrainRev,modelRef:modelFingerprint()}:null,
          onLock:archSync,persistent:()=>jr.ijakPersistent,liveCamera:true});
      }catch(e){console.warn(DJ_ARCH_T.main11,e);}
    }
    if(SM_ENABLED&&verified){
      try{
        const [{SeonmiLight},{SeonmiScope},{SeonmiPanel}]=await Promise.all([import('./render/seonmi-light'),import('./ui/seonmi-scope'),import('./ui/seonmi-panel')]);
        smMemory=(await jr.loadSeonmi()).memory;
        jr.onChange(()=>{if(!smButton)return;const epoch=smEpoch;void jr.loadSeonmi().then(r=>{if(epoch===smEpoch)smMemory=r.memory;}).catch(()=>{});});
        seonmiLight=new SeonmiLight(surfaceAt);sea.scene.add(seonmiLight.group);
        smPerformance=import.meta.env.MODE==='offline'?new Audio():new Audio(import.meta.env.BASE_URL+'audio/seonmi/performance.mp3');smPerformance.preload='none';smPerformance.volume=.5;
        smUnfold=import.meta.env.MODE==='offline'?new Audio():new Audio(import.meta.env.BASE_URL+'audio/seonmi/unfold.mp3');smUnfold.preload='none';smUnfold.volume=.35;
        const canOpen=()=>smReady&&!!play&&seonmiDistance(play.boat)<=10&&archSafeStopped();
        seonmiTheatre=new SeonmiPanel({journal:jr,canOpen,onChange:archSync,
          onClose:()=>{stopSmAudio();const epoch=smEpoch;void jr.loadSeonmi().then(r=>{if(epoch===smEpoch){smMemory=r.memory;smTracker.prepare(r.memory);}}).catch(()=>{});},
          reducedMotion:()=>actors.calm,muted:()=>!settings.value.sound||document.hidden,
          playPerformance:(offsetMs:number)=>playSmClip('performance',smPerformance,offsetMs/1000),
          stopPerformance:stopSmAudio,
          playUnfold:()=>playSmClip('unfold',smUnfold,0)});
        seonmiScope=new SeonmiScope({camera:sea.camera,ground:surfaceAt,target:seonmiLight.target,
          eye:()=>new Vector3(play!.boat.x,play!.lv+3,play!.boat.z),water:()=>play!.lv,now:()=>simT,canOpen,lock:archSync,
          restore:()=>{sea.setTimeOfDay(clock.hourOfDay(),moonBrightness(clock.t));rig.snap();},
          stage:()=>{if(canOpen()&&seonmiTheatre){smTransition=true;syncLocks();void seonmiTheatre.open().catch(()=>false).finally(()=>{smTransition=false;discardMungapFrame=true;syncLocks();syncButtons();});}},
          observe:async()=>{const r=await jr.loadSeonmi();const result=await jr.saveSeonmi(r.memory,{id:crypto.randomUUID(),action:'observe'});smMemory=result.memory;return result.ok;},
          reducedMotion:()=>actors.calm});
        smButton=document.createElement('button');smButton.id='smObserve';smButton.type='button';smButton.className='btn';smButton.hidden=true;smButton.disabled=true;
        smButton.textContent=SM_SCOPE_T.text03;smButton.addEventListener('click',()=>{if(canOpen()&&play){play.boat.v=0;seonmiScope?.open();}});$('acts').prepend(smButton);
      }catch(e){seonmiLight?.dispose();seonmiLight=undefined;seonmiScope?.dispose();seonmiScope=undefined;seonmiTheatre?.dispose();seonmiTheatre=undefined;smButton?.remove();smButton=undefined;console.warn(SM_SCOPE_T.text09,e);}
    }
    if(!verified)pendingNotice=DJ_ARCH_T.main12;
  }
  if (travelState) {
    const handoff = travelState;
    pendingNotice = handoff.rollback ? DEOKJEOK_COPY.main_20
      : DEOKJEOK_COPY.main_21(TRAVEL_NAMES[handoff.target], handoff.formWasSpeedboat ? DEOKJEOK_COPY.arrivalExplorer : DEOKJEOK_COPY.arrivalSteer);
  }
  if (seaway.pick) {
    seawayCourses = resolveCourses({regionId:region?.id??null, inkActive:seaway.ink&&DJ_INTEGRATED&&DJ_MEOK&&MUNGAP_ENABLED&&!!meokPanel&&!!mungap&&!!cabin, bar, buoy: obsSpots.find(s=>s.id==='buoy-keunpulan'), plaza: ijak?.layout.zones.plaza,
      lookout: soijak?.layout.zones.lookout, piers:pierSites, seamarkAvailable:sailing.seamarkAvailable, inkAvailable:DJ_BUILD&&import.meta.env.VITE_DJ_MEOK!=='0',fogAvailable:FOG_AVAILABLE&&seaway.close&&!!fogPlan});
    // Carry only the selection across regions, never partial progress.
    const handoff=new URLSearchParams(location.search);
    const wantsInk=seaway.ink&&DJ_INTEGRATED&&djEntry.kind==='meokIntro'&&handoff.getAll('seaway').length===1&&handoff.get('seaway')==='ink';
    if(wantsInk){
      handoff.delete('seaway');
      history.replaceState(history.state,'',location.pathname+'?'+handoff.toString()+location.hash);
    }
    if(seawayCourses.length) {
    seawayUi = new SeawayUi({openSheet, closeSheets, getCards: seawayCards, onSelect: selectSeaway, onQuit: () => { stopSeaway(); closeSheets(); toaster.show(SEAWAY_T.quitDone); },
      onMap: openSeawayMap, onFinish: () => { stopSeaway(); closeSheets(); }, onKeep: keepSeawayPhotos,
      getEnd: seawayEnd, onEndOpened:()=>{seawayAutoOpened=true;}, onNotice: msg => toaster.show(msg,5), isStarted: () => started });
    seawayUi.enable();
    const ink=wantsInk?seawayCourses.find(c=>c.id==='ink'&&c.stops.length):undefined;
    if(ink){
      clearSeawayTransient();
      seawayRun.select(ink);
      syncSeawayState(false);
      pendingNotice=SEAWAY_T.started(SEAWAY_T.ink.title)+' '+SEAWAY_T.startedHint;
    }
    } else {
      journalUi.configureSeaway({enabled:false,done:()=>[],clear:()=>{seawayRecords.clear();stopSeaway();},open:()=>{}});
    }
  }
  applyStart();

  // 물때 카드의 글이 채워진 뒤에 알림 자리를 잡는다(카드·단추의 크기가 바뀌면 자리를 다시 잡는다)
  card.update(clock);
  const onResize = () => {
    sea.resize();
    const observation=boatShore?.cameraPose??soya?.cameraPose;
    if(observation)applySoyaCamera(observation);
    layoutMsgs();
    if (neighborReading() || sailing.seamarkAvailable) refreshMap();
  };
  onResize();
  addEventListener('resize', onResize);
  watchMsgsLayout();
  document.fonts?.ready.then(layoutMsgs).catch(() => undefined);
  let last = performance.now();
  document.addEventListener('visibilitychange',()=>{last=performance.now();});
  sea.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    const dt = Math.min(0.2, raw);
    last = now;
    if (!document.hidden) {
      meter.add(raw);
      frame(dt,raw);
      // Commit the navigation only after a normal frame. Never add travel time a second time.
      if (travelState) {
        try { sessionStorage.removeItem(TRAVEL_STORAGE); } catch { /* this document is already ready */ }
        travelState = null;
      }
    }
  });
  if (import.meta.env.DEV) {
    // 흐름 시험용 통로(개발 서버에서만). 배포 빌드에는 들어가지 않는다.
    window.__iiv = {
      ready: true,
      gfx:()=>sea.gfxState(),
      fog:{enabled:fogEnabled,reading:fogReading,sample:()=>currentFog,plan:()=>fogPlan,refresh:()=>frame(0,0)},
      seaway: { flags:seaway, courses:()=>seawayCourses, run:seawayRun, records:seawayRecords, tick:(dt:number)=>tickSeaway(dt), cards:seawayCards, photos:()=>seawayPhotos.map(p=>p.view), },
      renderNow: () => {
        ijak?.render(sea.camera,0,clock.hourOfDay(),actors.calm,sea.U.uLight.value);
        deokjeok?.render(0);
        soijak?.render(sea.camera,0,clock.hourOfDay(),actors.calm,sea.U.uLight.value);
        seungbong?.render(sea.camera,0,clock.hourOfDay(),actors.calm);
        coast?.update(sea.camera.position,true);
        mappedLandArt?.update(sea.camera.position);
        sea.render(0,true);
      },
      ijak: ijak ? { layout: ijak.layout, spots, state: ()=>ijak?.state() } : null,
      undersea:{features:undersea,depths,panel:underseaPanel,look:underseaLook},
      village:village??null, asks:asks??null, chain:chain??null,tunes:tunes??null, rewind:rewind??null, look:look??null,lookTargets,book:book??null,loop, sailing, voyage, hands, routeHints,
      tideVillage:tideVillage?{state:()=>tideVillage?.state()}:null,
      deokjeok: deokjeok ? { layout:deokjeok.layout,state:()=>deokjeok?.state() } : null,
      mungap: mungap ? {state:()=>mungap?.state,open:()=>mungap?.isOpen} : null,
      archipelago:DJ_INTEGRATED?{entry:djEntry,land:{mungap:mungapLand,training:trainingLand,mapped:mapLand,mapLink,realWalks,bridge:bridgeVisual?bridge:null,bike},read:()=>jr.loadArchipelago(),state:()=>({meok:!!meokPanel,shore:!!boatShore,cabin:!!cabin,open:archOpen()})}:null,
      soijak:soijak?{layout:soijak.layout,state:()=>soijak?.state()}:null,
      soya: soya ? {controller:soya,layout:soyaLayout,ecology:soyaEcology,scene:soyaScene} : null,
      seungbong: seungbong ? {layout:seungbong.layout,state:()=>seungbong?.state(),production:()=>seungbong?.productionState()} : null,
      assetsReady, mappedArtReady, mappedLandArt:()=>mappedLandArt, actors, trails, sea, rig, scenery,
      model,
      clock,
      level: (tt: number) => level(model, tt),
      nextExtreme: (tt: number, k: 'low' | 'high') => nextExtreme(model, tt, k),
      setT: (tt: number) => {
        clock.t = tt;
        tideReader?.reset();
        card.update(clock);
      },
      info: () => sea.info(),
      heightAt: (x: number, z: number) => hf.heightAt(x, z),
      places: gp,
      pierSites,
      pierVisual,
      harbor,
      testHarbor,
      scale: hf.meta.scale,
      treeCount: trees.length,
      pierCount: piers.length,
      labelCount: labels.count,
      placeLabelCount: labels.placeCount,
      noticedShelters,
      crest: bar?.crest ?? null,
      bar: bar ?? null,
      play,
      stamps,
      journal: jr,
      photo,
      obsSpots,
      cardZones,
      nearCard: () => nearCard,
      pierHud,
      guide,
      toaster,
      setGuideElapsed: (sec: number) => {
        guideT = sec;
      },
      mapSheet, refreshMap,
      mini: miniUi,
      track,
      miniRefresh: () => {
        play?.refresh();
        refreshMini();
      },
      incheon,
      mapTabs,
      portTravel, tripState, goPort, portTransition,
      journalUi,
      neighborReading,
      audio,
      settings,
      calmState: () => ({ uCalm: sea.U.uCalm.value, actors: actors.calm }),
      lamp: () => lamp?.state() ?? null,
      boatRot: () => actors.boat.rotation.toArray(),
      road: road ?? null,
      region: region?.id ?? null,
      startShiftH: START_SHIFT_H,
      input,
      lever,
      maybeShowSlower,
      startPose,
      sync: syncButtons,
      personClip: () => actors.personClip,
      markerCount: actors.meshCount,
      camFollow,
      pause: () => sea.renderer.setAnimationLoop(null),
      // 같은 프레임 시작·시계·물리·카메라를 쓰고 그리기만 건너뛴다.
      stepSim: (n: number, dt: number, keys: string[] = []) => {
        input.keys.clear();
        try {
          for (const key of keys) input.keys.add(key);
          for (let i = 0; i < n; i++) {
            const state = advancePlayFrame(dt,dt,false);
            if (!state) { tickSeaway(dt,true); continue; }
            tickSeaway(dt);
            sea.setTide(state.lv, maxOver(model, state.t));
            actors.animate(sea.camera.position, dt, simT, play?.mode === 'walk' ? play.walkDepthAt(play.pl.x, play.pl.z) : 0);
          }
        } finally {
          input.keys.clear();
        }
      },
    };
  }
}

declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

init().catch((e) => {
  console.error(e);
  if (travelState && !travelState.rollback) {
    const failed=travelState;
    const restore:TravelState={...failed,target:failed.source,source:failed.target,pose:failed.sourcePose,sourcePose:failed.pose,t:failed.sourceTime,rollback:true};
    try {
      sessionStorage.setItem(TRAVEL_STORAGE,JSON.stringify(restore));
      const url=new URL(location.href);url.searchParams.set('terrain',restore.target);
      location.replace(url.href);return;
    } catch { /* report failed recovery rather than retry indefinitely */ }
  }
  if(travelState){try{sessionStorage.removeItem(TRAVEL_STORAGE)}catch{} travelState=null;}

  $('toast').textContent = SYS_T.loadFail;
  $('toast').classList.add('on');
});
