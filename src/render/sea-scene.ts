import * as THREE from 'three';
import { gfxFlags, gfxQuery, type GfxFlags, type GfxTier } from './gfx/gfx-flags';
import { autoTier, gfxStorageKey, savedQuality, profiles, type GfxPreference, type GfxScale } from './gfx/quality';
import { Governor } from './gfx/governor';
import { PostChain, makePhotoOutput, type PostLook } from './gfx/post-chain';
import { waveGrid, type WaveInput } from './gfx/waves';
import { DetailTextures } from './gfx/detail-tex';
import { FoamField, type FoamBoat } from './gfx/foam-field';
import { Spray, type SprayInput } from './gfx/spray';
import { SkyLight } from './gfx/sky-light';
import { FrameBudget } from './gfx/frame-budget';
import { FarShadow } from './gfx/far-shadow';
import { SeaMirror } from './gfx/sea-mirror';
import { TerrainTiles } from './gfx/terrain-tiles';
import { FrameInfoMeter } from './gfx/frame-info';
import { coastalGrid } from './coastal-grid';
import { shoreMaterial } from './shore-light';
import { gfxShaderSources, SKY_FRAG, SKY_VERT, TERRAIN_FRAG, TERRAIN_VERT, WATER_FRAG, WATER_VERT } from './shaders';
import type { Heightfield } from '../world/heightfield';
import type { PierPlan, TreeSpec } from '../world/props-plan';
import { IslandProps } from './island-props';
import type { HarborPlan } from '../world/harbor-plan';
import type { Scenery } from '../world/coastal-plan';
import { hasMeokCoast, MeokBirds, planMeokRelief } from './meok-coast';
import { HorizonBand } from './horizon-band';
import type { HorizonData } from '../world/horizon-data';
import { SET_T } from '../ui/texts';
import { resolveSeaFogRange, seaFogSky, type FogRange, type SeaFogSample } from '../fog/weather';

const TAU = Math.PI * 2;
const sm = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
/** Same light sample for an instantaneous landing and the next rendered sky. */
const daylight = (se: number) => sm((se + 0.05) / 0.3);
export function lightAtHour(hour: number): number {
  const hr = ((hour % 24) + 24) % 24;
  return 0.35 + 0.65 * daylight(Math.sin((TAU * (hr - 6)) / 24));
}
type V3 = [number, number, number];
const mix3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const SKY: Record<string, V3> = { dH: [0.8, 0.9, 0.91], dZ: [0.31, 0.62, 0.77], sH: [0.96, 0.71, 0.52], sZ: [0.27, 0.44, 0.62], nH: [0.1, 0.17, 0.26], nZ: [0.03, 0.06, 0.12] };

/** 셰이더 세 개(지형·물·하늘)가 함께 쓰는 값. 이름은 0단계 시안과 같다. */
function makeUniforms() {
  return {
    uWater: { value: 0 },
    uWet: { value: 0 },
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Vector3(1, 1, 1) },
    uAmb: { value: new THREE.Vector3(0.4, 0.45, 0.5) },
    uFogC: { value: new THREE.Vector3(0.8, 0.9, 0.91) },
    uFogN: { value: 300 },
    uFogF: { value: 1100 },
    /** 바다의 연습 안개에 따라 하늘 색을 섞고 먼 섬 띠를 가린다. 기본은 기존과 같음. */
    uFogSky: { value: 0 },
    uFogHorizon: { value: 1 },
    uSkyH: { value: new THREE.Vector3(0.8, 0.9, 0.91) },
    uSkyZ: { value: new THREE.Vector3(0.3, 0.6, 0.77) },
    uLight: { value: 1 },
    /** 지형·물에 드리우는 그림자의 세기(0~1). 낮에는 1, 밤에는 0에 가깝다 */
    uShadow: { value: 1 },
    uCalm: { value: 0 },
    uH: { value: null as THREE.Texture | null },
    uL: { value: 2000 },
    uN: { value: 208 },
    uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uMoonI: { value: 0 },
    uLin: { value: 0 },
    uHdr:{value:0},uSea:{value:0},uRip:{value:null as THREE.Texture|null},uLand:{value:null as THREE.Texture|null},uRockK:{value:1},
    uFoam:{value:null as THREE.Texture|null},uFoamCenter:{value:new THREE.Vector2()},
    uMirror:{value:null as THREE.Texture|null},uMirrorMat:{value:new THREE.Matrix4()},uMirrorK:{value:0},

    // CSS viewport coordinates are converted to drawing-buffer pixels by setUnderseaLens.
    uLens: { value: new THREE.Vector3(0, 0, 0) },
    uLensOn: { value: 0 },
    /** 하늘 그림 속 가짜 먼 섬 무늬(1 켬, 0 끔). 진짜 먼 섬 띠(HorizonBand)가 있으면 끈다 */
    uRidge: { value: 1 },
    uMeokCoast: { value: 0 },
    uMeokCave: { value: new THREE.Vector4(0,0,0,0) },
    uMeokTangent: { value: new THREE.Vector2(1,0) },
  };
}
export type SeaUniforms = ReturnType<typeof makeUniforms>;

/**
 * 바다 장면: 지형(높이 지형에서 만든 격자), 물(깊이를 픽셀마다 계산), 하늘, 해와 달.
 * 게임 놀이(배, 걷기)는 이 위에 따로 올린다.
 */
export class SeaScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 3000);
  readonly U = makeUniforms();
  private terrain: THREE.Mesh | null = null;
  private tiles: TerrainTiles | null = null;
  private useTiles = false;
  readonly flags: GfxFlags;
  private readonly query: ReturnType<typeof gfxQuery>;
  private readonly touch:boolean;
  private readonly initialTier:GfxTier;
  private readonly governor:Governor;
  private readonly baseDpr:number;
  private scale:GfxScale=1;
  tier:GfxTier='mid';
  private preference:GfxPreference='auto';
  private hf:Heightfield|null=null;
  private detail:DetailTextures|null=null;
  post:PostChain|null=null;
  foam:FoamField|null=null;
  spray:Spray|null=null;
  skyLight:SkyLight|null=null;
  farShadow:FarShadow|null=null;
  mirror:SeaMirror|null=null;
  private readonly frameBudget=new FrameBudget();
  private hour=12;
  private look:PostLook|undefined;
  private suppressLook=false;
  private boat:THREE.Object3D|undefined;
  private boatPoint:FoamBoat|null=null;
  private failures=new Set<string>();
  private lastFailureDetail:string|undefined;
  private profileApplied=false;
  private lastTask='none';
  private waveEnabled=false;
  private lensCircle:{x:number;y:number;diameter:number}|null=null;
  private lensAmount=0;

  private water: THREE.Mesh | null = null;
  private heightTex: THREE.DataTexture | null = null;
  private props: IslandProps | null = null;
  private horizon: HorizonBand | null = null;
  private meokBirds: MeokBirds | null = null;
  private readonly sky: THREE.Mesh;
  private readonly sunL = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight(0xdff1fa, 0x9c9986, 1);
  private readonly sunDir = new THREE.Vector3();
  private readonly terrainMat: THREE.ShaderMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private rt: THREE.WebGLRenderTarget | null = null;
  private contextLost = false;
  private readonly frameInfo = new FrameInfoMeter();
  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    if (this.heightTex) this.heightTex.needsUpdate = true;
    this.detail?.restore();
    if(this.profileApplied){this.clearGfxResources();this.failures.clear();
      if(this.flags.quality&&!this.query.fixed){this.governor.onContextRestored();this.tier=this.governor.tier;this.scale=this.governor.scale;}
      this.applyProfile();this.rememberQuality();}
    this.resize();
  };
  /** 그림자 영역의 가운데. null이면 카메라 자리 */
  private shadowFocus: THREE.Vector3 | null = null;
  size = 2000;

  constructor(canvas: HTMLCanvasElement, pixelRatio = Math.min(devicePixelRatio || 1, 2), flags=gfxFlags({},''), query=gfxQuery(''), preference:GfxPreference='auto') {
    this.flags=flags;this.query=query;this.baseDpr=pixelRatio;this.touch=typeof matchMedia!=='undefined'&&matchMedia('(pointer: coarse)').matches;
    this.preference=preference;this.look=query.look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    const hdr=this.renderer.extensions.has('EXT_color_buffer_float')||this.renderer.extensions.has('EXT_color_buffer_half_float');
    const nav=typeof navigator==='undefined'?undefined:navigator as Navigator&{deviceMemory?:number};
    this.initialTier=flags.quality?autoTier(this.touch,nav?.deviceMemory,nav?.hardwareConcurrency,hdr,this.renderer.capabilities.maxSamples):'mid';
    let learned:ReturnType<typeof savedQuality>=null;
    if(flags.quality&&preference==='auto'&&!query.tier){try{learned=savedQuality(localStorage.getItem(gfxStorageKey));}catch{/* private mode */}}
    const start=learned?.tier==='high'&&this.touch?'mid':learned?.tier;
    this.tier=query.tier??(flags.quality&&preference!=='auto'?preference:start??this.initialTier);
    this.scale=query.fixed?1:(learned?.scale??1);
    this.governor=new Governor(this.tier,this.touch?'mid':'high',query.tier??preference,this.scale,query.fixed);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.setPixelRatio(pixelRatio);
    this.scene.fog = new THREE.Fog(0xcfe7ea, 300, 1100);
    this.scene.add(this.hemi, this.sunL, this.sunL.target);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sunL.castShadow = true;
    this.sunL.shadow.mapSize.set(1024,1024);
    Object.assign(this.sunL.shadow.camera, {left:-27, right:27, bottom:-27, top:27, near:408, far:592});
    this.sunL.shadow.camera.updateProjectionMatrix();
    this.sunL.shadow.bias = -.00022;
    this.sunL.shadow.normalBias = .033;
    this.sunL.shadow.intensity = .65;
    this.terrainMat = shoreMaterial(this.U, TERRAIN_VERT, TERRAIN_FRAG);
    this.waterMat = shoreMaterial(this.U, WATER_VERT, WATER_FRAG, true);
    const skyMat = new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), skyMat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.camera.position.set(140, 110, -460);
    this.useTiles=flags.tiles;
    if(Object.values(flags).some(Boolean))this.applyProfile();
  }

  /** 물 깊이 텍스처와 같은 원본 해안선을 그린다. */
  setHeightfield(hf: Heightfield): void {
    this.disposeWorld();
    this.hf=hf;
    this.U.uLensOn.value = 0;
    const L = hf.size;
    this.size = L;
    this.U.uMeokCoast.value=Number(hasMeokCoast(hf.meta));
    if(this.U.uMeokCoast.value){this.meokBirds=new MeokBirds();this.scene.add(this.meokBirds.mesh);}
    const relief=planMeokRelief(hf);
    if(relief){this.U.uMeokCave.value.set(relief.x,relief.z,relief.y,1);this.U.uMeokTangent.value.set(relief.tx,relief.tz);}
    const g = coastalGrid(hf);
    this.terrain = new THREE.Mesh(g, this.terrainMat);
    this.scene.add(this.terrain);
    if(this.useTiles)this.setTiles(true);

    const half = new Uint16Array(hf.n * hf.n);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(hf.data[i]);
    this.heightTex = new THREE.DataTexture(half, hf.n, hf.n, THREE.RedFormat, THREE.HalfFloatType);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
    this.U.uH.value = this.heightTex;
    this.U.uL.value = L;
    this.U.uN.value = hf.n;

    const wg = new THREE.PlaneGeometry(L * 1.7, L * 1.7, 1, 1);
    wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.renderOrder = 2;
    this.scene.add(this.water);

    this.camera.far = L * 0.95;
    this.camera.updateProjectionMatrix();
    this.sky.scale.setScalar(L * 0.75);
    const fog = this.scene.fog as THREE.Fog;
    this.U.uFogN.value = fog.near = L * 0.15;
    this.U.uFogF.value = fog.far = L * 0.56;
    this.U.uFogSky.value = 0;
    this.U.uFogHorizon.value = 1;
    if(this.profileApplied)this.applyProfile();
  }

  get wavesActive(){return this.waveEnabled;}
  get foamActive(){return !!this.foam;}
  get sprayActive(){return !!this.spray;}
  get qualityNote(){return SET_T.gfxCurrent(SET_T.gfxTier[this.tier],Math.round(this.scale*100));}
  get qualityEnabled(){return this.flags.quality;}
  gfxState(){return {tier:this.tier,scale:this.scale,flags:{...this.flags},actual:{waves:this.wavesActive,foam:this.foamActive,spray:this.sprayActive,post:!!this.post,ibl:!!this.skyLight,shadow2:!!this.farShadow,mirror:!!this.mirror},task:this.lastTask,failures:[...this.failures],detail:import.meta.env.DEV?this.lastFailureDetail:undefined,draw:this.drawSize(),iblUpdates:this.skyLight?.updates??0,shadowUpdates:this.farShadow?.updates??0,mirrorUpdates:this.mirror?.updates??0,mirrorCost:this.mirror?.cost,mirrorNames:this.mirror?.selectedNames,postPasses:this.post?.last};}
  setBoat(boat:THREE.Object3D){this.boat=boat;}
  setLook(look:PostLook|undefined){this.look=look;}
  setInkLook(active:boolean){this.suppressLook=active;}
  setPreference(pref:GfxPreference){
    this.preference=pref;
    if(!this.flags.quality||this.query.tier)return;
    if(this.governor.setPreference(pref,this.initialTier)){this.syncQuality();}
  }
  observeFrame(raw:number,visible:boolean){
    if(this.flags.quality&&this.governor.add(raw,visible&&!this.contextLost)){this.syncQuality();this.rememberQuality();}
  }
  private syncQuality(){
    const changed=this.tier!==this.governor.tier;this.tier=this.governor.tier;this.scale=this.governor.scale;
    if(changed)this.applyProfile();else this.resize();
  }
  private rememberQuality(){
    if(!this.flags.quality||this.preference!=='auto'||this.query.tier||this.query.fixed)return;
    try{localStorage.setItem(gfxStorageKey,JSON.stringify({tier:this.tier,scale:this.scale}));}catch{/* private mode */}
  }
  drawSize(){return this.post?{width:this.post.target.width,height:this.post.target.height}:{width:this.renderer.domElement.width,height:this.renderer.domElement.height};}
  waveInput(time:number,water:number,heightAt:(x:number,z:number)=>number):WaveInput{
    return {time,water,heightAt,sea:this.U.uSea.value,calm:!!this.U.uCalm.value,cameraX:this.camera.position.x,cameraZ:this.camera.position.z};
  }
  advanceWaterEffects(time:number,dt:number,boat:FoamBoat|null,input:SprayInput|null){
    this.boatPoint=boat;
    this.foam?.stamps.update(time,dt,boat);
    if(input)this.spray?.update(input);else this.spray?.clear();
  }
  private clearGfxResources(){
    this.detail?.dispose();this.detail=null;this.U.uRip.value=this.U.uLand.value=null;
    this.foam?.dispose();this.foam=null;this.U.uFoam.value=null;
    if(this.spray){this.spray.points.removeFromParent();this.spray.dispose();this.spray=null;}
    this.post?.dispose();this.post=null;
    this.skyLight?.dispose();this.skyLight=null;
    this.farShadow?.dispose();this.farShadow=null;this.mirror?.dispose();this.mirror=null;this.U.uMirror.value=null;
  }
  private applyProfile(){
    this.profileApplied=true;
    const f=this.flags, high=this.tier==='high', rich=this.tier!=='low', p=profiles[this.tier];
    if(!rich&&this.post){this.post.dispose();this.post=null;}
    if(rich&&f.post&&!this.failures.has('post')&&(!this.post||this.post.quality!==this.tier)){
      this.post?.dispose();this.post=null;
      try{this.post=new PostChain(this.renderer,this.tier as 'mid'|'high');}catch{this.failures.add('post');}
    }
    const detail=rich&&(f.ripples||f.rock||f.foam)&&!this.failures.has('detail');
    if(detail){
      try{this.detail??=new DetailTextures(this.renderer.capabilities.getMaxAnisotropy());this.detail.setTier(this.tier);this.U.uRip.value=this.detail.rip;this.U.uLand.value=this.detail.land;}
      catch{this.detail?.dispose();this.detail=null;this.U.uRip.value=this.U.uLand.value=null;this.failures.add('detail');}
    }else if(this.detail){this.detail.dispose();this.detail=null;this.U.uRip.value=this.U.uLand.value=null;}
    if(f.foam&&p.foam&&!this.failures.has('foam')){
      try{if(!this.foam||this.foam.resolution!==p.foam){this.foam?.dispose();this.foam=new FoamField(p.foam as 512|1024);}
        this.U.uFoam.value=this.foam.texture;this.U.uFoamCenter.value=this.foam.center;}
      catch{this.foam?.dispose();this.foam=null;this.U.uFoam.value=null;this.failures.add('foam');}
    }else{this.foam?.dispose();this.foam=null;this.U.uFoam.value=null;}
    if(f.spray&&p.spray&&!this.failures.has('spray')){
      if(!this.spray||this.spray.particles.capacity!==p.spray){if(this.spray){this.spray.points.removeFromParent();this.spray.dispose();this.spray=null;}
        try{const gl=this.renderer.getContext();const range=gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as ArrayLike<number>|null;const max=(range&&typeof range[1]==='number'&&range[1]>0)?range[1]:64;
          this.spray=new Spray(p.spray as 128|384,this.U,max);this.scene.add(this.spray.points);}
        catch{this.spray=null;this.failures.add('spray');}}
    }else if(this.spray){this.spray.points.removeFromParent();this.spray.dispose();this.spray=null;}
    if(f.ibl&&rich&&!this.failures.has('ibl')){
      try{this.skyLight??=new SkyLight(this.renderer,this.scene,this.U,this.hemi);}
      catch{this.skyLight?.dispose();this.skyLight=null;this.failures.add('ibl');}
    }else{this.skyLight?.dispose();this.skyLight=null;}
    if(f.shadow2&&rich&&this.hf&&!this.failures.has('shadow2')){
      try{this.farShadow??=new FarShadow(this.renderer,this.hf);}
      catch{this.farShadow?.dispose();this.farShadow=null;this.failures.add('shadow2');}
    }else{this.farShadow?.dispose();this.farShadow=null;}
    if(!high||!f.mirror||!this.hf||this.failures.has('mirror')){this.mirror?.dispose();this.mirror=null;this.U.uMirror.value=null;this.U.uMirrorK.value=0;}
    const shadowSize=f.shadow2?p.nearShadow:1024;
    if(this.sunL.shadow.mapSize.x!==shadowSize){this.sunL.shadow.mapSize.set(shadowSize,shadowSize);this.sunL.shadow.map?.dispose();this.sunL.shadow.map=null;this.sunL.shadow.needsUpdate=true;}
    if(this.water&&(this.waveEnabled!==f.waves||f.waves)){
      this.water.geometry.dispose();
      if(f.waves)this.water.geometry=waveGrid(this.tier,this.size);
      else{const g=new THREE.PlaneGeometry(this.size*1.7,this.size*1.7,1,1);g.rotateX(-Math.PI/2);this.water.geometry=g;this.water.position.x=this.water.position.z=0;}
      this.water.frustumCulled=!f.waves;
    }
    if(f.waves&&!this.waveEnabled)this.U.uSea.value=1;
    else if(!f.waves)this.U.uSea.value=0;
    this.waveEnabled=f.waves;
    this.setTiles(f.tiles);
    if(high&&f.mirror&&this.hf&&!this.mirror&&!this.failures.has('mirror')){
      try{this.mirror=new SeaMirror(this.renderer,this.scene,this.hf,this.terrainMat,this.U);}
      catch{this.mirror?.dispose();this.mirror=null;this.U.uMirror.value=null;this.U.uMirrorK.value=0;this.failures.add('mirror');}
    }
    this.updateShaders();
    this.resize();
  }
  private updateShaders(){
    const f=this.flags,rich=this.tier!=='low',high=this.tier==='high';
    const src=gfxShaderSources({waves:f.waves,sss:f.sss,ripples:rich&&f.ripples&&!!this.detail,skyrefl:rich&&f.skyrefl,foam:!!this.foam,rock:rich&&f.rock&&!!this.detail,rockHigh:high,mirror:!!this.mirror,hdr:!!this.post});
    const update=(m:THREE.ShaderMaterial,v:string,frag:string,water:boolean)=>{
      const n=shoreMaterial(this.U,v,frag,water,{farShadow:this.farShadow?.uniforms,hdr:!!this.post});
      m.vertexShader=n.vertexShader;m.fragmentShader=n.fragmentShader;
      // Keep renderer-owned light uniform wrappers: unchanged program signatures may reuse cached lighting.
      Object.assign(m.uniforms,this.U,this.farShadow?.uniforms);
      if(!this.farShadow)for(const name of ['uFarMap','uFarMat','uFarK'])delete m.uniforms[name];
      m.needsUpdate=true;n.dispose();
    };
    update(this.terrainMat,src.terrainVert,src.terrainFrag,false);
    update(this.waterMat,src.waterVert,src.waterFrag,true);
    if(this.mirror)Object.assign(this.waterMat.uniforms,this.mirror.uniforms);
    const sky=this.sky.material as THREE.ShaderMaterial;sky.vertexShader=src.skyVert;sky.fragmentShader=src.skyFrag;sky.needsUpdate=true;
  }

  setTiles(on:boolean):void{
    this.useTiles=on;
    if(!this.terrain)return;
    if(on&&!this.tiles){this.tiles=new TerrainTiles(this.terrain.geometry,this.size,this.terrainMat);this.scene.add(this.tiles.group);}
    this.terrain.visible=!on;
    if(this.tiles)this.tiles.group.visible=on;
  }

  /**
   * 섬 위의 나무와 선착장을 놓는다. 지난 것은 치운다. 높이 지형을 먼저 넣은 뒤에 부른다.
   * harbor를 주면 방파제·등대·대합실의 단순 도형도 놓는다(없으면 지금과 똑같다).
   */
  setProps(trees: TreeSpec[], piers: PierPlan[], harbor?: HarborPlan | null, scenery?: Scenery): IslandProps {
    this.disposeProps();
    this.props = new IslandProps(trees, piers, harbor, this.U, scenery);
    this.scene.add(this.props.group);
    return this.props;
  }

  /**
   * 수평선의 먼 섬 띠를 놓는다(설계 05의 A-3). 높이 지형을 먼저 넣은 뒤에 부른다(권역 크기를 쓴다).
   * data가 null이면 띠를 치우고, 하늘에 그려 둔 가짜 먼 섬 무늬로 돌아간다.
   */
  setHorizon(data: HorizonData | null): void {
    this.disposeHorizon();
    if (data) {
      this.horizon = new HorizonBand(this.U, data, this.size);
      this.horizon.follow(this.camera.position);
      this.horizon.group.visible = this.U.uFogHorizon.value > 0;
      this.scene.add(this.horizon.group);
    }
    this.U.uRidge.value = data ? 0 : 1;
  }

  /** 먼 섬 띠의 층 수(= 그리기 횟수)와 삼각형 수. 띠가 없으면 null */
  horizonStats(): { layers: number; triangles: number; radius: number } | null {
    return this.horizon ? { layers: this.horizon.layers, triangles: this.horizon.triangles, radius: this.horizon.radius } : null;
  }

  /** 흔들림 줄이기: 물결이 4배 느리게 움직인다(uCalm). 배와 부표의 출렁임은 Actors가 맡는다. */
  setCalm(on: boolean): void {
    this.U.uCalm.value = on ? 1 : 0;
  }

  /** Convert a CSS screen-space circle (top-left origin) into drawing-buffer pixels. */
  setUnderseaLens(circle: { x: number; y: number; diameter: number } | null, amount = 1): void {
    this.lensCircle=circle;this.lensAmount=amount;
    if (!circle || !Number.isFinite(amount) || amount <= 0 || circle.diameter <= 0) {
      this.U.uLensOn.value = 0;
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.U.uLensOn.value = 0;
      return;
    }
    const size=this.drawSize();
    const sx = size.width / rect.width;
    const sy = size.height / rect.height;
    this.U.uLens.value.set(
      (circle.x - rect.left) * sx,
      (rect.bottom - circle.y) * sy,
      circle.diameter * .5 * Math.min(sx, sy)
    );
    this.U.uLensOn.value = Math.min(1, amount);
  }

  /** 물 높이와 젖은 모래 자국 높이(지난 1.5시간 가장 높은 물). */
  setTide(level: number, wetTop: number): void {
    this.U.uWater.value = level;
    this.U.uWet.value = wetTop;
    if (this.water) this.water.position.y = level;
  }

  /** 그림자가 그려지는 네모 영역(약 54 m)의 가운데를 정한다. null이면 카메라 밑을 따른다. */
  setShadowFocus(p: { x: number; y: number; z: number } | null): void {
    if (!p) this.shadowFocus = null;
    else (this.shadowFocus ??= new THREE.Vector3()).set(p.x, p.y, p.z);
  }

  /** 하루 중 시각(0~24시)과 달 밝기(0~1)로 해·달·하늘 색을 맞춘다. 0단계 시안과 같은 식. */
  setTimeOfDay(hour: number, moonI: number): void {
    const hr = ((hour % 24) + 24) % 24;
    this.hour=hr;
    const phi = ((hr - 6) / 12) * Math.PI;
    const se = Math.sin((TAU * (hr - 6)) / 24);
    const el = (se * 62 * Math.PI) / 180;
    this.sunDir.set(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)).normalize();
    const day = daylight(se);
    const dusk = sm(1 - Math.abs(se) / 0.35) * sm((se + 0.2) / 0.22);
    let H = mix3(SKY.nH, SKY.dH, day);
    let Z = mix3(SKY.nZ, SKY.dZ, day);
    H = mix3(H, SKY.sH, dusk * 0.75);
    Z = mix3(Z, SKY.sZ, dusk * 0.5);
    const U = this.U;
    U.uSkyH.value.set(...H);
    U.uSkyZ.value.set(...Z);
    U.uFogC.value.set(...H);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setRGB(H[0], H[1], H[2], THREE.SRGBColorSpace);
    this.scene.background = fog.color;
    U.uMoon.value.set(-this.sunDir.x, Math.abs(this.sunDir.y) * 0.8 + 0.25, -this.sunDir.z).normalize();
    U.uMoonI.value = moonI * (1 - day);
    const useSun = day > 0.02;
    const L0 = useSun ? this.sunDir : U.uMoon.value;
    U.uSun.value.copy(L0);
    const sc = mix3([1, 0.93, 0.8], [1, 0.98, 0.94], sm(se / 0.5));
    const si = useSun ? 0.18 + 0.62 * day : 0.16 * moonI + 0.05;
    U.uSunCol.value.set(sc[0] * si, sc[1] * si, sc[2] * si * (useSun ? 1 : 1.15));
    const am = 0.17 + 0.19 * day;
    U.uAmb.value.set(am * 0.9 + H[0] * 0.12, am * 0.95 + H[1] * 0.12, am + H[2] * 0.14);
    U.uLight.value = 0.35 + 0.65 * day;
    // 밤에는 해를 쓰지 않으므로 지형·물에 낙주하는 해 그림자도 없앤다(낮과 같은 세기로 어두워지지 않게)
    U.uShadow.value = day;
    const focus = this.shadowFocus ?? this.camera.position;
    this.sunL.position.copy(L0).multiplyScalar(500).add(focus);
    this.sunL.target.position.copy(focus);
    this.sunL.intensity = useSun ? 2.2 * day + 0.2 : 0.25 * moonI + 0.05;
    this.sunL.color.setRGB(sc[0], sc[1], sc[2], THREE.SRGBColorSpace);
    const baseHemi=0.45+1.33*day;
    if(this.skyLight)this.skyLight.apply(baseHemi);else this.hemi.intensity=baseHemi;
  }

  /** Compose the existing island mist and practice sea fog once per frame. */
  setIslandFog(factor = 1, practice?: SeaFogSample): void {
    const range = resolveSeaFogRange(this.size, factor, practice);
    const fog = this.scene.fog as THREE.Fog;
    this.U.uFogN.value = fog.near = range.near;
    this.U.uFogF.value = fog.far = range.far;
    const sky = practice ? seaFogSky(practice) : { haze: 0, horizon: 1 };
    this.U.uFogSky.value = sky.haze;
    this.U.uFogHorizon.value = sky.horizon;
    if (this.horizon) this.horizon.group.visible = sky.horizon > 0;
  }

  /** The same range can be read by world-label overlays (not HUD controls). */
  fogRange(): FogRange {
    return { near: this.U.uFogN.value, far: this.U.uFogF.value };
  }

  resize(): void {
    if (this.contextLost) return;
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(this.baseDpr*(this.post?1:this.scale));
    this.renderer.setSize(w, h, false);
    if(this.post){const dw=Math.max(1,Math.round(this.renderer.domElement.width*this.scale)),dh=Math.max(1,Math.round(this.renderer.domElement.height*this.scale));
      try{this.post.setSize(dw,dh);}catch{this.post.dispose();this.post=null;this.failures.add('post');this.renderer.setPixelRatio(this.baseDpr*this.scale);this.renderer.setSize(w,h,false);this.updateShaders();}}
    const draw=this.drawSize();this.mirror?.resize(draw.width,draw.height,this.touch);
    if(this.lensCircle)this.setUnderseaLens(this.lensCircle,this.lensAmount);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, draw = true): void {
    this.U.uTime.value += dt;
    // 불투명한 전체 해도가 열려 있을 때만 화면 밖 WebGL 그리기를 생략한다. 바다 시간은 유지한다.
    if (!draw || this.contextLost) return;
    this.frameInfo.begin(this.renderer.info);
    if(this.useTiles)this.tiles?.cull(this.camera);
    this.sky.position.copy(this.camera.position);
    this.horizon?.follow(this.camera.position);
    this.props?.updatePierEffects(this.camera.position);
    this.meokBirds?.update(this.U.uTime.value,this.U.uWater.value,this.camera.position);
    if(this.wavesActive&&this.water){this.water.position.x=this.camera.position.x;this.water.position.z=this.camera.position.z;}
    const now=performance.now(), focus=this.shadowFocus??this.camera.position;
    const sun=this.sunDir, fog=this.U.uFogSky.value;
    const iblSize=this.tier==='high'?128:64;
    this.farShadow?.setSun(sun);
    const plan=this.frameBudget.choose({ibl:this.skyLight?.needsUpdate(this.hour,fog,now,iblSize),shadow:this.U.uShadow.value>0&&this.farShadow?.needsUpdate(sun,focus),mirror:!!this.mirror&&!this.mirror.failed});
    this.lastTask=plan.task;
    if(plan.task==='ibl'){this.skyLight?.update(this.hour,fog,now,iblSize);if(this.skyLight?.failed){this.failures.add('ibl');this.skyLight.dispose();this.skyLight=null;}}
    else if(plan.task==='shadow'){this.farShadow?.update(sun,focus);if(this.farShadow?.failed){this.failures.add('shadow2');this.farShadow.dispose();this.farShadow=null;this.updateShaders();}}
    else if(plan.task==='mirror'){this.mirror?.update(this.camera,this.U.uWater.value,this.boat);if(this.mirror?.failed){this.failures.add('mirror');this.mirror.dispose();this.mirror=null;this.U.uMirror.value=null;this.U.uMirrorK.value=0;this.updateShaders();}}
    if(this.foam&&!plan.skipFoam){const b=this.boatPoint??this.boat?.position??this.camera.position;this.foam.render(this.renderer,this.U.uTime.value,b.x,b.z);}
    if(this.post){
      const r=this.renderer,post=this.post, former=r.getRenderTarget(),lin=this.U.uLin.value,hdr=this.U.uHdr.value;
      try{
        this.U.uLin.value=1;this.U.uHdr.value=Number(post.hdr);r.setRenderTarget(post.target);r.render(this.scene,this.camera);
        post.finish(this.postOptions(this.camera,plan.skipBloom));
      }catch(error){
        this.failures.add('post');if(import.meta.env.DEV)this.lastFailureDetail=String(error);post.dispose();this.post=null;this.U.uLin.value=lin;this.U.uHdr.value=hdr;r.setRenderTarget(former);this.updateShaders();this.resize();r.render(this.scene,this.camera);
      }finally{this.U.uLin.value=lin;this.U.uHdr.value=hdr;r.setRenderTarget(former);}
    }else this.renderer.render(this.scene, this.camera);
    this.frameInfo.end(this.renderer.info);
  }

  private postOptions(camera:THREE.Camera,reuse=false){
    return {look:this.suppressLook?0 as const:this.look,grade:this.flags.grade,rays:this.flags.rays,high:this.tier==='high',sun:this.sunDir,camera,daylight:this.U.uShadow.value,dusk:Math.max(0,Math.min(1,(this.U.uSkyH.value.x-this.U.uSkyH.value.z-.015)/.24)),time:this.U.uTime.value,calm:!!this.U.uCalm.value,reuse};
  }

  info(): { calls: number; triangles: number } {
    return this.frameInfo.read();
  }

  /**
   * 사진 찍기: 주어진 카메라로 960×720에 그려 JPEG 주소(data URL)를 돌려준다.
   * sRGB 렌더 타깃은 저장할 때 색을 한 번 더 바꾸므로, 그리는 동안만 uLin = 1로 둔다.
   */
  capture(cam: THREE.Camera, w = 960, h = 720, quality = 0.86): string {
    return this.captureFrame(cam, w, h, quality, false);
  }

  /** A fixed-pose underwater-pair photo fills the entire target, without a HUD ring. */
  captureUndersea(cam: THREE.Camera, w = 960, h = 720, quality = 0.86): string {
    return this.captureFrame(cam, w, h, quality, true);
  }

  private captureFrame(cam: THREE.Camera, w: number, h: number, quality: number, undersea: boolean): string {
    if (this.contextLost) throw new Error('WebGL context lost');
    const usePhotoPost = !!(this.post && this.tier !== 'low' && (this.flags.grade || (this.flags.rays && this.tier === 'high')));
    const sp = this.sky.position.clone();
    const formerTarget = this.renderer.getRenderTarget();
    const face=this.renderer.getActiveCubeFace(),mip=this.renderer.getActiveMipmapLevel();
    const viewport=this.renderer.getViewport(new THREE.Vector4()),scissor=this.renderer.getScissor(new THREE.Vector4()),scissorTest=this.renderer.getScissorTest();
    const formerLin = this.U.uLin.value;
    const formerLens = this.U.uLens.value.clone();
    const formerLensOn = this.U.uLensOn.value;
    const formerHdr=this.U.uHdr.value;
    const waterPosition=this.water?.position.clone();
    let photoPost:PostChain|null=null;let output:THREE.WebGLRenderTarget|null=null;
    let px: Uint8Array;
    try {
      if(this.useTiles)this.tiles?.cull(cam);
      if(this.wavesActive&&this.water){this.water.position.x=cam.position.x;this.water.position.z=cam.position.z;}
      this.sky.position.copy(cam.position);
      this.horizon?.follow(cam.position);
      this.U.uLin.value = 1;
      // Photo target pixels are independent of the current viewport and its device scale.
      this.U.uLensOn.value = undersea ? 1 : 0;
      if (undersea) this.U.uLens.value.set(w*.5, h*.5, Math.hypot(w,h));
      px = new Uint8Array(w*h*4);
      const drawPhoto=()=>{
        if(usePhotoPost){
          photoPost=new PostChain(this.renderer,this.tier as 'mid'|'high');
          photoPost.setSize(w,h);output=makePhotoOutput(w,h);
          this.U.uHdr.value=Number(photoPost.hdr);this.renderer.setRenderTarget(photoPost.target);this.renderer.render(this.scene,cam);
          photoPost.finish({...this.postOptions(cam),photo:true,output});
          this.renderer.readRenderTargetPixels(output,0,0,w,h,px);
        }else{
          if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
            this.rt?.dispose();
            this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
            this.rt.texture.colorSpace = THREE.SRGBColorSpace;
          }
          this.U.uHdr.value=0;this.renderer.setRenderTarget(this.rt);this.renderer.clear();this.renderer.render(this.scene,cam);
          this.renderer.readRenderTargetPixels(this.rt,0,0,w,h,px);
        }
      };
      if(this.mirror&&cam instanceof THREE.PerspectiveCamera)this.mirror.withPhoto(cam,this.U.uWater.value,w,h,this.touch,drawPhoto,this.boat);else drawPhoto();
    } finally {
      this.renderer.setRenderTarget(formerTarget,face,mip);
      this.renderer.setViewport(viewport);this.renderer.setScissor(scissor);this.renderer.setScissorTest(scissorTest);
      this.U.uLin.value = formerLin;this.U.uHdr.value=formerHdr;
      if(waterPosition)this.water?.position.copy(waterPosition);
      (photoPost as PostChain|null)?.dispose();(output as THREE.WebGLRenderTarget|null)?.dispose();
      this.U.uLens.value.copy(formerLens);
      this.U.uLensOn.value = formerLensOn;
      if(this.useTiles)this.tiles?.cull(this.camera);
      this.sky.position.copy(sp);
      this.horizon?.follow(this.camera.position);
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const id = g.createImageData(w, h);
    for (let y = 0; y < h; y++) id.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    g.putImageData(id, 0, 0);
    return c.toDataURL('image/jpeg', quality);
  }

  private disposeProps(): void {
    if (!this.props) return;
    this.scene.remove(this.props.group);
    this.props.dispose();
    this.props = null;
  }

  private disposeHorizon(): void {
    if (!this.horizon) return;
    this.scene.remove(this.horizon.group);
    this.horizon.dispose();
    this.horizon = null;
  }

  private disposeWorld(): void {
    this.disposeProps();
    this.meokBirds?.dispose();this.meokBirds=null;
    this.U.uMeokCoast.value=0;
    this.U.uMeokCave.value.set(0,0,0,0);
    this.setHorizon(null);
    this.tiles?.dispose();this.tiles=null;
    this.farShadow?.dispose();this.farShadow=null;this.mirror?.dispose();this.mirror=null;this.hf=null;this.foam?.stamps.clear();this.spray?.clear();
    if (this.terrain) {
      this.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
    }
    if (this.water) {
      this.scene.remove(this.water);
      this.water.geometry.dispose();
    }
    this.heightTex?.dispose();
    this.U.uH.value = null;
    this.terrain = this.water = this.heightTex = null;
  }

  dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.disposeWorld();
    this.clearGfxResources();
    this.terrainMat.dispose();
    this.waterMat.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.rt?.dispose();
    this.rt = null;
    this.renderer.dispose();
  }
}
