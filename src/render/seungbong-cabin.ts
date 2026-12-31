/** Independent, original 3D ship cutaway. No collision, boat pose, tide or
 * navigation state is created here. Owned resources are released on close. */
import * as THREE from 'three';
import { ProductionLayer } from './seungbong-production-layer';

type Owned={dispose():void};
export type CabinView='helm'|'desk';
const palette={cream:0xf4e9d4,panel:0xe3dcc8,navy:0x233f4b,sea:0x7ea9a8,dark:0x604c39,
  teak:0xba8b63,trim:0x8f6746,metal:0xb79f72,paper:0xfff2db,black:0x303d41};
export function buildSeungbongCabinScene(onAssetChange?:()=>void){
  const production=new ProductionLayer();
  const root=new THREE.Group();root.name='SB_CabinInterior';
  const resources=new Set<Owned>();
  const own=<T extends Owned>(o:T):T=>{resources.add(o);return o;};
  const material=(color:number,params:THREE.MeshStandardMaterialParameters={})=>own(new THREE.MeshStandardMaterial({color,roughness:.82,...params}));
  const mats=Object.fromEntries(Object.entries(palette).map(([k,v])=>[k,material(v)])) as Record<keyof typeof palette,THREE.MeshStandardMaterial>;
  const meshes=(name:string,geometry:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=root)=>{
    const m=new THREE.Mesh(own(geometry),mat);m.name=name;m.position.set(x,y,z);parent.add(m);return m;
  };
  const box=(name:string,w:number,h:number,d:number,mat:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=root)=>
    meshes(name,new THREE.BoxGeometry(w,h,d),mat,x,y,z,parent);
  const cylinder=(name:string,r:number,h:number,mat:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=root)=>
    meshes(name,new THREE.CylinderGeometry(r,r,h,16),mat,x,y,z,parent);
  const torus=(name:string,r:number,t:number,mat:THREE.Material,x:number,y:number,z:number,parent:THREE.Object3D=root)=>
    meshes(name,new THREE.TorusGeometry(r,t,8,28),mat,x,y,z,parent);
  // Cutaway hull with intact bow-facing windows. No exhibit in front of glass.
  box('HullDeck',3.6,.18,5.55,mats.navy,0,-.105,0);
  box('TimberDeck',3.42,.095,5.32,mats.teak,0,.025,0);
  const plankMaterial=material(0xa57e58);
  for(let i=0;i<11;i++)box('DeckSeam',.013,.007,5.32,plankMaterial,(i-5)*.285,.077,0);
  box('PortHullLining',.13,1.02,5.3,mats.cream,-1.67,.59,0);
  box('StarboardCutawayRail',.11,.46,5.3,mats.cream,1.68,.30,0);
  box('PortCap',.20,.065,5.3,mats.trim,-1.67,1.12,0);
  box('StarboardCap',.18,.055,5.3,mats.trim,1.68,.56,0);
  box('BowBulkhead',3.4,1.10,.14,mats.cream,0,.61,-2.62);
  // Pane material is independent of the card textures.
  const glass=material(0x9ac5c7,{transparent:true,opacity:.47,metalness:.05,roughness:.17,depthWrite:false,side:THREE.DoubleSide});
  for(const x of [-1.11,0,1.11])
    box('HelmWindow',1.02,.83,.025,glass,x,1.65,-2.59);
  for(const x of [-1.65,-.555,.555,1.65])box('WindscreenFrame',.085,1.01,.12,mats.cream,x,1.65,-2.59);
  for(const y of [1.18,2.11])box('WindscreenBeam',3.4,.09,.15,mats.cream,0,y,-2.59);
  box('BowUnderside',3.55,.10,.56,mats.navy,0,2.16,-2.36);
  for(const z of [-1.80,-.69,.42,1.54]){
    box('SideWindow',.025,.76,1.0,glass,-1.64,1.56,z);
    box('SideFrame',.095,.86,.065,mats.cream,-1.64,1.56,z-.54);
  }
  box('SideHeader',.11,.09,5.15,mats.cream,-1.64,2.00,-.04);
  // Helm: console + standalone wheel, dials and side picture bracket.
  const helm=new THREE.Group();helm.name='Helm';root.add(helm);
  box('ConsoleBase',2.32,.74,.53,mats.navy,.15,.46,-2.15,helm);
  box('ConsoleFront',2.30,.54,.08,mats.panel,.15,.68,-1.84,helm);
  const consoleTop=box('ConsoleTop',2.46,.105,.78,mats.dark,.15,.88,-2.14,helm);
  consoleTop.rotation.x=-.12;
  const gaugeFace=material(0x223a44);
  for(let i=0;i<3;i++){
    const x=(i-1)*.29;
    const dial=cylinder('GaugeRim',.115,.036,mats.metal,x,.96,-2.12,helm);dial.rotation.x=.16;
    cylinder('GaugeFace',.093,.041,gaugeFace,x,.967,-2.12,helm);
    const needle=box('GaugeNeedle',.011,.007,.13,mats.cream,x,.994,-2.13,helm);needle.rotation.y=(i-1)*.6;
  }
  box('InstrumentScreen',.57,.045,.29,mats.black,.75,.96,-2.08,helm);
  box('InstrumentDisplay',.49,.008,.23,mats.sea,.75,.99,-2.08,helm);
  const wheel=new THREE.Group();wheel.name='Wheel';wheel.position.set(.11,1.02,-1.64);wheel.rotation.x=-.27;helm.add(wheel);
  torus('WheelRim',.29,.033,mats.dark,0,0,0,wheel);
  for(let i=0;i<5;i++){
    const a=i*2*Math.PI/5,spoke=box('WheelSpoke',.042,.26,.04,mats.metal,Math.sin(a)*.134,Math.cos(a)*.134,0,wheel);
    spoke.rotation.z=-a;
  }
  const hub=cylinder('WheelHub',.079,.065,mats.navy,0,0,.02,wheel);hub.rotation.x=Math.PI/2;
  const throttle=box('ThrottleBase',.17,.10,.20,mats.black,1.07,1.035,-1.87,helm);
  throttle.rotation.x=.08;
  cylinder('ThrottleHandle',.022,.14,mats.metal,1.07,1.14,-1.87,helm);
  box('ThrottleKnob',.09,.035,.05,mats.dark,1.07,1.22,-1.87,helm);
  // Steering seat and supported frame offset from wheel/windows.
  cylinder('HelmSeatPedestal',.095,.46,mats.metal,.18,.32,-.99,helm);
  box('HelmSeat',.59,.12,.5,mats.sea,.18,.56,-.99,helm);
  box('HelmSeatBack',.59,.47,.10,mats.navy,.18,.84,-.74,helm);
  const frame=new THREE.Group();frame.name='HelmPostcardFrame';frame.position.set(-1.18,.92,-1.86);frame.rotation.y=.25;helm.add(frame);
  box('FrameShelf',.55,.055,.30,mats.trim,0,-.015,.015,frame);
  box('WoodenPictureFrame',.51,.40,.045,mats.dark,0,.21,0,frame);
  box('FrameMat',.461,.35,.017,mats.paper,0,.21,.029,frame);
  const frontMat=material(palette.paper,{roughness:.92,side:THREE.FrontSide});
  const backMat=material(palette.paper,{roughness:.92,side:THREE.FrontSide});
  meshes('HelmCoverFace',new THREE.PlaneGeometry(.425,.319),frontMat,0,.21,.040,frame);
  // Cabin desk sits at aft side, below the windows. The same selected cover is
  // printed once as an ephemeral texture, shared between frame and fold.
  const desk=new THREE.Group();desk.name='CabinDesk';root.add(desk);
  box('DeskTop',1.62,.105,.84,mats.teak,-.70,.88,1.47,desk);
  for(const x of [-1.37,-.04])for(const z of [1.14,1.79])
    box('DeskLeg',.11,.78,.11,mats.dark,x,.45,z,desk);
  box('DeskDrawer',1.40,.17,.62,mats.trim,-.70,.74,1.47,desk);
  for(let i=0;i<2;i++){
    box('DrawerFront',.66,.125,.035,mats.teak,-1.06+i*.70,.745,1.80,desk);
    box('DrawerGrip',.11,.024,.045,mats.metal,-1.06+i*.70,.745,1.828,desk);
  }
  box('CardStandFoot',1.04,.05,.30,mats.dark,-.95,.95,1.45,desk);
  const postcardHinge=new THREE.Group();postcardHinge.name='PostcardHinge';postcardHinge.position.set(-.95,.98,1.46);desk.add(postcardHinge);
  const hingeBar=cylinder('FoldSpine',.012,.38,mats.trim,0,.19,0,postcardHinge);hingeBar.name='FoldSpine';
  const folding=new THREE.Group();folding.name='FoldablePostcard';postcardHinge.add(folding);
  box('PostcardPaper',.50,.375,.016,mats.paper,.25,.188,0,folding);
  meshes('DeskCoverFace',new THREE.PlaneGeometry(.48,.36),frontMat,.25,.188,.009,folding);
  const reverse=meshes('DeskReverseFace',new THREE.PlaneGeometry(.48,.36),backMat,.25,.188,-.009,folding);
  reverse.rotation.y=Math.PI;reverse.visible=false;
  // A radio model includes the speaker, tuning face, knobs and working
  // playback indicator. Buttons in the accessible controls drive the audio.
  const radio=new THREE.Group();radio.name='CabinRadio';radio.position.set(-.19,.94,1.49);desk.add(radio);
  box('RadioCase',.53,.34,.26,mats.navy,0,.17,0,radio);
  box('RadioFace',.49,.30,.024,mats.trim,0,.17,.14,radio);
  box('SpeakerCloth',.24,.225,.014,mats.black,-.11,.17,.158,radio);
  for(let i=0;i<6;i++)box('SpeakerGrille',.20,.008,.013,mats.metal,-.11,.09+i*.032,.17,radio);
  box('TuningDisplay',.175,.075,.017,mats.black,.13,.24,.164,radio);
  const liveMat=material(0x71817a,{emissive:0x000000});
  const signal=box('RadioSignal',.12,.024,.010,liveMat,.13,.245,.176,radio);
  for(const x of [.07,.18]){const n=cylinder('RadioDial',.037,.039,mats.metal,x,.12,.17,radio);n.rotation.x=Math.PI/2;}
  const aerial=cylinder('RadioAntenna',.011,.33,mats.metal,.20,.47,-.08,radio);aerial.rotation.z=-.22;
  const radioFallback=radio.children.filter(child=>child!==signal);
  const syncRadioSignal=()=>{
    // Keep the emissive, event-driven signal layered over the authored GLB's
    // frequency panel or its original fallback without changing the controls.
    const fallback=radioFallback[0].visible;
    signal.position.set(fallback?.13:.135*.91,fallback?.245:.27*.91,fallback?.176:.146*.91);
  };
  production.addBatch(radio,'cabin-radio',[{id:'SB52',position:[0,0,0],anchor:'native',scale:[.91,.91,.91]}],
    {fallback:radioFallback,range:10,onChange:()=>{syncRadioSignal();onAssetChange?.();}});
  // A small stool, bench and shelves give the cabin an interior rather than
  // a 3D card floating in isolation.
  for(const x of [-.99,-.60])for(const z of [2.06,2.47])box('StoolLeg',.065,.42,.065,mats.dark,x,.28,z);
  box('StoolSeat',.52,.095,.48,mats.sea,-.795,.515,2.265);
  box('CabinBench',1.10,.48,.48,mats.navy,1.02,.30,.75);
  box('BenchCushion',1.10,.095,.49,mats.sea,1.02,.59,.75);
  box('BenchBack',1.10,.35,.10,mats.sea,1.02,.76,.50);
  box('ChartShelf',.25,.07,1.36,mats.teak,-1.45,1.11,.08);
  for(let i=0;i<5;i++)box('LogbookSpine',.14,.17,.16,i%2?mats.navy:mats.cream,-1.46,1.23,-.40+i*.20);
  let frontTexture:THREE.CanvasTexture|null=null,backTexture:THREE.CanvasTexture|null=null,dead=false;
  const tex=(canvas:HTMLCanvasElement|null)=>{
    if(!canvas)return null;
    const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;return t;
  };
  return {root,
    productionState:()=>production.snapshot(),
    updateProduction(camera:THREE.Vector3){if(dead)return;production.update(camera);syncRadioSignal();},
    setFaces(front:HTMLCanvasElement|null,back:HTMLCanvasElement|null){
      if(dead)return;
      frontTexture?.dispose();backTexture?.dispose();
      frontTexture=tex(front);backTexture=tex(back);
      frontMat.map=frontTexture;frontMat.color.setHex(frontTexture?0xffffff:palette.paper);frontMat.needsUpdate=true;
      backMat.map=backTexture;backMat.color.setHex(backTexture?0xffffff:palette.paper);backMat.needsUpdate=true;
      reverse.visible=!!backTexture;if(!backTexture)folding.rotation.y=0;
    },
    setFolded(open:boolean){folding.rotation.y=open&&backTexture?-Math.PI*.95:0;},
    setPlaying(playing:boolean){
      liveMat.color.setHex(playing?0xb8d997:0x71817a);liveMat.emissive.setHex(playing?0x709b57:0);liveMat.emissiveIntensity=playing?.55:0;
    },
    dispose(){if(dead)return;dead=true;production.dispose();frontTexture?.dispose();backTexture?.dispose();resources.forEach(r=>r.dispose());root.clear();}
  };
}

/** At most one extra context; no frame animation/render loop. Context loss
 * switches to the accessible DOM picture/radio rather than blocking the game. */
export function mountSeungbongCabinScene(container:HTMLElement,label:string,onFallback:()=>void){
  let renderer:THREE.WebGLRenderer|null=null,resize:ResizeObserver|null=null,dead=false,lost=false,lastW=0,lastH=0;
  let redraw=()=>{};
  const model=buildSeungbongCabinScene(()=>{redraw();}),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,1,.05,35);
  let view:CabinView='helm';
  scene.background=new THREE.Color(0xd8e3dc);scene.add(model.root,new THREE.HemisphereLight(0xfff5df,0x8aacae,2.4));
  const light=new THREE.DirectionalLight(0xffefe0,2.25);light.position.set(3,6,5);scene.add(light);
  const render=()=>{
    if(dead||lost||!renderer)return;
    const w=Math.max(180,container.clientWidth),h=Math.max(150,container.clientHeight);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    // Both angles show actual shared geometry, not separate mockup images.
    if(view==='helm'){camera.position.set(3.55,3.18,2.33);camera.lookAt(-.14,.95,-1.48);}
    else {camera.position.set(2.95,2.50,4.60);camera.lookAt(-.63,.86,1.48);}
    model.updateProduction(camera.position);if(w!==lastW||h!==lastH){lastW=w;lastH=h;renderer.setSize(w,h,false);}renderer.render(scene,camera);
  };
  redraw=render;
  const contextLost=(e:Event)=>{e.preventDefault();lost=true;resize?.disconnect();resize=null;onFallback();};
  const disposeRenderer=()=>{
    resize?.disconnect();resize=null;
    if(renderer){
      const c=renderer.domElement;c.removeEventListener('webglcontextlost',contextLost);renderer.dispose();renderer.forceContextLoss();c.remove();renderer=null;
    }
  };
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
    renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    const canvas=renderer.domElement;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',label);
    canvas.addEventListener('webglcontextlost',contextLost);container.replaceChildren(canvas);
    if(typeof ResizeObserver!=='undefined'){resize=new ResizeObserver(render);resize.observe(container);}
    render();
  }catch{disposeRenderer();onFallback();}
  return {
    get available(){return !!renderer&&!lost&&!dead;},
    productionState:()=>model.productionState(),
    setView(v:CabinView){view=v;render();},
    setFaces(front:HTMLCanvasElement|null,back:HTMLCanvasElement|null){model.setFaces(front,back);render();},
    setFolded(open:boolean){model.setFolded(open);render();},
    setPlaying(playing:boolean){model.setPlaying(playing);render();},
    dispose(){if(dead)return;dead=true;disposeRenderer();model.dispose();}
  };
}
