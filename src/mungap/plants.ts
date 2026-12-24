import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANT_NAMES } from '../data/mungap-names';

export const PLANT_SPECIES=['tulip','narcissus','daisy','rugosa','hydrangea','sunflower','cosmos','mum','gujeolcho','camellia','hellebore','pansy'] as const;
export type PlantSpecies=typeof PLANT_SPECIES[number];
export type PlantStage=1|2|3|4|5|6;
export type PlantDetail=0|1|2;
export type PlantSeason='spring'|'summer'|'autumn'|'winter';
export interface SpeciesInfo {name:string;season:PlantSeason;height:number;petals:number;flowerRadius:number;leafWidth:number;leafLength:number;color:string;center:string;leafColor:string;cup:number;}
export const PLANT_INFO:Record<PlantSpecies,SpeciesInfo>={
  tulip:{name:PLANT_NAMES.tulip,season:'spring',height:.38,petals:6,flowerRadius:.047,leafWidth:.027,leafLength:.14,color:'#E56879',center:'#E5BD55',leafColor:'#528564',cup:.90},
  narcissus:{name:PLANT_NAMES.narcissus,season:'spring',height:.32,petals:6,flowerRadius:.046,leafWidth:.011,leafLength:.16,color:'#F4D267',center:'#E9A227',leafColor:'#518052',cup:.18},
  daisy:{name:PLANT_NAMES.daisy,season:'spring',height:.22,petals:13,flowerRadius:.038,leafWidth:.012,leafLength:.07,color:'#F6F0DC',center:'#F4BD43',leafColor:'#689253',cup:.08},
  rugosa:{name:PLANT_NAMES.rugosa,season:'summer',height:.55,petals:5,flowerRadius:.067,leafWidth:.026,leafLength:.072,color:'#DF6683',center:'#F2C25A',leafColor:'#447450',cup:.22},
  hydrangea:{name:PLANT_NAMES.hydrangea,season:'summer',height:.68,petals:4,flowerRadius:.12,leafWidth:.049,leafLength:.13,color:'#88A5CF',center:'#C9DBB1',leafColor:'#4D7752',cup:.08},
  sunflower:{name:PLANT_NAMES.sunflower,season:'summer',height:1.10,petals:17,flowerRadius:.135,leafWidth:.056,leafLength:.17,color:'#EFC648',center:'#633A1F',leafColor:'#4F7C37',cup:.07},
  cosmos:{name:PLANT_NAMES.cosmos,season:'autumn',height:.72,petals:8,flowerRadius:.062,leafWidth:.006,leafLength:.11,color:'#E67F9E',center:'#ECAE42',leafColor:'#639253',cup:.06},
  mum:{name:PLANT_NAMES.mum,season:'autumn',height:.40,petals:16,flowerRadius:.053,leafWidth:.022,leafLength:.073,color:'#EDD383',center:'#D19A43',leafColor:'#4D7845',cup:.26},
  gujeolcho:{name:PLANT_NAMES.gujeolcho,season:'autumn',height:.44,petals:13,flowerRadius:.045,leafWidth:.017,leafLength:.06,color:'#FFF4E5',center:'#F0B63D',leafColor:'#648956',cup:.08},
  camellia:{name:PLANT_NAMES.camellia,season:'winter',height:.75,petals:9,flowerRadius:.071,leafWidth:.034,leafLength:.093,color:'#B93049',center:'#F0D070',leafColor:'#315E43',cup:.35},
  hellebore:{name:PLANT_NAMES.hellebore,season:'winter',height:.28,petals:5,flowerRadius:.052,leafWidth:.022,leafLength:.09,color:'#EBDDBF',center:'#B1B75B',leafColor:'#436A48',cup:.30},
  pansy:{name:PLANT_NAMES.pansy,season:'winter',height:.18,petals:5,flowerRadius:.043,leafWidth:.017,leafLength:.061,color:'#C1A2DB',center:'#EEBD46',leafColor:'#568451',cup:.15},
};
const namedColor:Record<string,string>={pink:'#DF6683',white:'#F8F0DF',yellow:'#F0C442',red:'#B63549',blue:'#8CA4CF',purple:'#A38BC9',orange:'#EA9352'};
export interface PlantOptions {stage?:PlantStage;color?:string;seed?:number;lod?:PlantDetail;miniatureWidth?:number;watered?:boolean;}
function rand(seed:number) {
  let s=seed>>>0;
  return ()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^(s>>>15),s|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
export function plantColor(species:PlantSpecies,color?:string):string {
  if(!color)return PLANT_INFO[species].color;
  return namedColor[color]??(/^#[\da-f]{6}$/i.test(color)?color:PLANT_INFO[species].color);
}
/** Screen-projected height LOD; 15% band avoids foliage flicker near either threshold. */
export function plantDetail(projectedPx:number,previous:PlantDetail|null=null):PlantDetail {
  const high=previous===0?85:previous===null?100:115;
  const low=previous===2?34.5:previous===null?30:25.5;
  if(projectedPx>=high)return 0;
  if(projectedPx>=low)return 1;
  return 2;
}

interface WindRecord {phase:number;weight:number;baseX:number;baseZ:number;}
function wind(node:THREE.Object3D,weight:number,phase:number) {
  node.userData.plantWind={phase,weight,baseX:node.rotation.x,baseZ:node.rotation.z} satisfies WindRecord;
}
/** Root/soil are excluded. Wind records operate at their own attachment pivots. */
export function updatePlantWind(root:THREE.Object3D,seconds:number,strength=1,reducedMotion=false) {
  const amp=Math.min(1,Math.max(0,strength))*(reducedMotion?.3:1);
  root.traverse(node=> {
    const w=node.userData.plantWind as WindRecord|undefined;
    if(w){node.rotation.x=w.baseX+Math.sin(seconds*1.6+w.phase)*.09*amp*w.weight;
      node.rotation.z=w.baseZ+Math.sin(seconds*2.1+w.phase*.7)*.11*amp*w.weight;}
  });
}

/** Folded ribbed leaf/petal strip. Shared perimeter and open surface use double-sided material. */
function blade(length:number,width:number,cup:number,lod:PlantDetail):THREE.BufferGeometry {
  const steps=lod===0?4:lod===1?2:1;
  const vertices:number[]=[0,0,0],i:number[]=[];
  // Near uses irregular ridge curvature rather than a flat ellipsoid.
  for(let k=1;k<=steps;k++) {
    const t=k/(steps+1), w=width*Math.sin(t*Math.PI)**.78, y=cup*length*t*t;
    vertices.push(length*t,y-w*.18,-w,length*t,y+w*.18,0,length*t,y-w*.18,w);
  }
  const tip=vertices.length/3;vertices.push(length,cup*length,0);
  i.push(0,1,2,0,2,3);
  for(let k=0;k<steps-1;k++){const a=1+k*3;i.push(a,a+3,a+1,a+1,a+3,a+4,a+1,a+4,a+2,a+2,a+4,a+5);}
  const b=1+(steps-1)*3;i.push(b,tip,b+1,b+1,tip,b+2);
  const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(i);g.computeVertexNormals();return g;
}
function mergeParts(parts:THREE.BufferGeometry[]):THREE.BufferGeometry {
  if(parts.length===1)return parts[0];
  const flat=parts.map(g=>{
    const q=g.index?g.toNonIndexed():g;if(q!==g)g.dispose();
    for(const k of Object.keys(q.attributes))if(k!=='position'&&k!=='normal')q.deleteAttribute(k);
    return q;
  });
  const merged=mergeGeometries(flat,false);
  if(!merged)throw new Error('Failed to merge plant geometries');
  for(const q of flat)q.dispose();
  return merged;
}
function mesh(parent:THREE.Object3D,geom:THREE.BufferGeometry,mat:THREE.Material,name:string) {
  const m=new THREE.Mesh(geom,mat);m.name=name;parent.add(m);return m;
}
function stem(parent:THREE.Object3D,h:number,r:number,lod:PlantDetail,mat:THREE.Material,lean=0) {
  const s=mesh(parent,new THREE.CylinderGeometry(r*.58,r,h,[8,5,3][lod],1,true),mat,'Stem');
  s.position.set(lean*.5,h*.5,0);s.rotation.z=-Math.atan2(lean,h);return s;
}
type MatKey='leaf'|'stem'|'petal'|'center'|'soil'|'blotch'|'seed';
interface Materials {get(key:MatKey):THREE.MeshStandardMaterial;}
function matFor(sp:PlantSpecies,opts:PlantOptions):Materials {
  const info=PLANT_INFO[sp];
  const cache:Partial<Record<MatKey,THREE.MeshStandardMaterial>>={};
  return {
    get(key){
      let m=cache[key];
      if(!m){
        if(key==='leaf')m=new THREE.MeshStandardMaterial({color:info.leafColor,roughness:sp==='camellia'?.42:.91,side:THREE.DoubleSide});
        else if(key==='stem')m=new THREE.MeshStandardMaterial({color:info.leafColor,roughness:.94});
        else if(key==='petal')m=new THREE.MeshStandardMaterial({color:plantColor(sp,opts.color),roughness:.75,side:THREE.DoubleSide});
        else if(key==='center')m=new THREE.MeshStandardMaterial({color:info.center,roughness:.92});
        else if(key==='seed')m=new THREE.MeshStandardMaterial({color:STARTING_SHAPES[sp].seedColor,roughness:.95});
        else if(key==='soil')m=new THREE.MeshStandardMaterial({color:opts.watered?'#634633':'#9A694C',roughness:.95});
        else m=new THREE.MeshStandardMaterial({color:'#624567',roughness:.83,side:THREE.DoubleSide});
        cache[key]=m;
      }
      return m;
    },
  };
}
function addLeaves(p:THREE.Group,sp:PlantSpecies,mat:Materials,h:number,count:number,lod:PlantDetail,phase:number,rng:()=>number,sc=1) {
  const info=PLANT_INFO[sp], leaflets=(sp==='rugosa'||sp==='gujeolcho'||sp==='cosmos')&&lod===0?3:1;
  for(let i=0;i<count;i++){
    const node=new THREE.Group();node.name=`LeafCluster${i+1}`;p.add(node);node.position.y=h*(.15+i*.65/Math.max(1,count-1));
    node.rotation.y=i*2.39996+phase;node.rotation.z=.08+rng()*.45;wind(node,.8,phase+i*.43);
    const parts:THREE.BufferGeometry[]=[];
    for(let j=0;j<leaflets;j++){
      const lead=leaflets===1?1:j===1?1:.73;
      const g=blade(info.leafLength*sc*lead,info.leafWidth*sc/Math.sqrt(leaflets),.15,lod);
      if(leaflets>1)g.rotateY((j-(leaflets-1)/2)*.83);
      parts.push(g);
    }
    mesh(node,mergeParts(parts),mat.get('leaf'),'Leaflet');
  }
}
function smallBud(p:THREE.Object3D,r:number,lod:PlantDetail,mat:THREE.Material) {
  const g=lod===2?new THREE.OctahedronGeometry(r):new THREE.SphereGeometry(r,lod===0?8:5,lod===0?5:3);
  const bud=mesh(p,g,mat,'ClosedBud');bud.scale.set(.78,1.22,.78);bud.position.y=r*.7;
}
function blossom(p:THREE.Group,sp:PlantSpecies,mat:Materials,lod:PlantDetail,scale=1) {
  const info=PLANT_INFO[sp], radius=info.flowerRadius*scale;
  const petalParts:THREE.BufferGeometry[]=[];
  const centerParts:THREE.BufferGeometry[]=[];
  const blotchParts:THREE.BufferGeometry[]=[];
  const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),pos=new THREE.Vector3(),scl=new THREE.Vector3(1,1,1);
  const pushFloret=(floretScale:number,floretMat?:THREE.Matrix4)=>{
    const fr=info.flowerRadius*floretScale;
    const count=lod===0?info.petals:lod===1?Math.min(info.petals,12):Math.min(info.petals,5);
    const layers=sp==='mum'||sp==='camellia'?lod===0?3:lod===1?2:1:1;
    const ratio=sp==='rugosa'||sp==='camellia'||sp==='pansy'||sp==='hellebore'?.55:sp==='tulip'?.48:sp==='sunflower'||sp==='daisy'||sp==='gujeolcho'?.21:.34;
    const coreRadius=fr*(sp==='sunflower'?.47:sp==='daisy'||sp==='gujeolcho'?.24:.19);
    for(let tier=0;tier<layers;tier++){
      const len=fr*(1-tier*.23)-coreRadius*.4;
      for(let j=0;j<count;j++){
        const a=(j+tier*.45)*Math.PI*2/count;
        const g=blade(len,len*ratio,info.cup+tier*.19,lod);
        e.set(0,-a,sp==='tulip'?.42:0,'XYZ');q.setFromEuler(e);
        pos.set(Math.cos(a)*coreRadius*.4,tier*fr*.07,Math.sin(a)*coreRadius*.4);
        scl.set(1,1,1);m4.compose(pos,q,scl);g.applyMatrix4(m4);
        if(floretMat)g.applyMatrix4(floretMat);
        petalParts.push(g);
      }
    }
    const cg=lod===2?new THREE.OctahedronGeometry(coreRadius):new THREE.SphereGeometry(coreRadius,lod===0?9:6,4);
    cg.scale(1,.42,1);cg.translate(0,fr*.07,0);
    if(floretMat)cg.applyMatrix4(floretMat);
    centerParts.push(cg);
    if(sp==='narcissus'&&lod!==2){
      const cup=new THREE.CylinderGeometry(coreRadius*1.16,coreRadius*.7,fr*.42,lod===0?10:6,1,true);
      cup.translate(0,fr*.22,0);if(floretMat)cup.applyMatrix4(floretMat);
      petalParts.push(cup);
    }
    if(sp==='pansy'&&lod!==2){
      for(let j=0;j<3;j++){
        const patch=blade(fr*.33,fr*.17,.16,lod);
        patch.rotateY(j*2.094);patch.translate(0,fr*.055,0);
        if(floretMat)patch.applyMatrix4(floretMat);
        blotchParts.push(patch);
      }
    }
  };
  if(sp==='hydrangea'){
    const n=lod===0?7:lod===1?3:1;
    const fm=new THREE.Matrix4(),fq=new THREE.Quaternion(),fe=new THREE.Euler(),fp=new THREE.Vector3(),fs=new THREE.Vector3(1,1,1);
    for(let j=0;j<n;j++){
      const a=j*2.39996, r=j===0?0:.5;
      fp.set(radius*Math.cos(a)*r,radius*(j===0?.43:.18),radius*Math.sin(a)*r);
      fe.set(.25*Math.cos(a),0,.35*Math.sin(a),'XYZ');fq.setFromEuler(fe);
      fm.compose(fp,fq,fs);
      pushFloret(.37*scale,fm);
    }
  }else{
    pushFloret(scale);
  }
  mesh(p,mergeParts(petalParts),mat.get('petal'),'Petal');
  mesh(p,mergeParts(centerParts),mat.get('center'),'FlowerHeart');
  if(blotchParts.length)mesh(p,mergeParts(blotchParts),mat.get('blotch'),'DarkBlotch');
}
function addOffshoot(parent:THREE.Group,info:SpeciesInfo,mat:Materials,h:number,lod:PlantDetail,theta:number){
  const g=new THREE.Group();g.name='OffsetBud';g.position.set(Math.cos(theta)*info.leafLength*.65,0,Math.sin(theta)*info.leafLength*.65);parent.add(g);
  const len=h*.24;stem(g,len,h*.012,lod,mat.get('stem'),.005);const leaf=mesh(g,blade(len*.48,len*.20,.24,lod),mat.get('leaf'),'OffsetLeaf');leaf.position.y=len*.46;leaf.rotation.z=.38;
  const top=new THREE.Group();top.position.y=len;g.add(top);smallBud(top,len*.15,lod,mat.get('leaf'));wind(g,.5,theta);
}

/** Deliberately stylised game representations, not a seed identification guide.
 * Each cultivar uses a different start shape and first-leaf proportion, rather
 * than recoloring an identical seed/cotyledon across all 12 species. */
const STARTING_SHAPES:Record<PlantSpecies,{seed:[number,number,number];seedColor:string;leafCount:number;leafLength:number;leafWidth:number;rise:number}>={
  tulip:{seed:[1.55,2.0,1.22],seedColor:'#ae7856',leafCount:1,leafLength:1.17,leafWidth:.21,rise:1.0},
  narcissus:{seed:[1.2,1.8,1.2],seedColor:'#c1a078',leafCount:2,leafLength:1.10,leafWidth:.095,rise:.72},
  daisy:{seed:[.48,1.12,.47],seedColor:'#b0967b',leafCount:2,leafLength:.69,leafWidth:.26,rise:.22},
  rugosa:{seed:[.83,1.04,.76],seedColor:'#986139',leafCount:2,leafLength:.83,leafWidth:.30,rise:.30},
  hydrangea:{seed:[.65,.57,.5],seedColor:'#a88462',leafCount:2,leafLength:.87,leafWidth:.39,rise:.22},
  sunflower:{seed:[.67,1.61,.48],seedColor:'#504738',leafCount:2,leafLength:.96,leafWidth:.35,rise:.19},
  cosmos:{seed:[.43,1.47,.35],seedColor:'#5d5040',leafCount:2,leafLength:.94,leafWidth:.14,rise:.26},
  mum:{seed:[.54,.88,.40],seedColor:'#c1a388',leafCount:2,leafLength:.79,leafWidth:.32,rise:.20},
  gujeolcho:{seed:[.45,1.28,.41],seedColor:'#ac9877',leafCount:2,leafLength:.71,leafWidth:.24,rise:.28},
  camellia:{seed:[1.35,1.19,1.3],seedColor:'#694338',leafCount:2,leafLength:.81,leafWidth:.26,rise:.37},
  hellebore:{seed:[.81,1.10,.63],seedColor:'#443e32',leafCount:2,leafLength:.73,leafWidth:.32,rise:.40},
  pansy:{seed:[.78,.89,.74],seedColor:'#a16b4e',leafCount:2,leafLength:.65,leafWidth:.42,rise:.25},
};
/** Deterministic growth model. Root is fixed at soil and miniatures retain the cultivar silhouette. */
export function createPlantModel(species:PlantSpecies,opts:PlantOptions={}):THREE.Group {
  if(!PLANT_SPECIES.includes(species))throw new Error('Unknown plant species');
  const stage=opts.stage??6,lod=opts.lod??0;
  if(![1,2,3,4,5,6].includes(stage)||![0,1,2].includes(lod))throw new Error('Unknown plant stage or detail');
  const info=PLANT_INFO[species],mat=matFor(species,opts),random=rand(opts.seed??17);
  const group=new THREE.Group();group.name=`${species}-stage${stage}-LOD${lod}`;
  const theta=random()*Math.PI*2;group.rotation.y=theta;
  const variation=.94+.12*random();
  const h=info.height*variation*[0,.018,.16,.53,.82,1,1][stage];
  const earth=mesh(group,lod===2?new THREE.OctahedronGeometry(.014):new THREE.SphereGeometry(.025,lod===0?8:5,4),mat.get('soil'),'RootMound');earth.scale.set(1.45,.22,1.2);earth.position.y=0;earth.visible=stage===1;
  if(stage===1){
    const starting=STARTING_SHAPES[species],r=.006;
    const seed=mesh(group,lod===0?new THREE.SphereGeometry(r,8,5):new THREE.OctahedronGeometry(r),mat.get('seed'),'Seed');
    seed.scale.set(...starting.seed);seed.position.y=r*starting.seed[1]*.65;seed.rotation.z=species==='tulip'||species==='narcissus'?.05:.38;
  }else{
    const shoot=new THREE.Group();shoot.name='LivingStem';group.add(shoot);wind(shoot,.35,theta);
    if(stage===2){
      stem(shoot,h,info.height*.008,lod,mat.get('stem'));
      const cotyledons:THREE.BufferGeometry[]=[],starting=STARTING_SHAPES[species];
      for(let j=0;j<starting.leafCount;j++){
        const l=blade(h*starting.leafLength,h*starting.leafWidth,starting.rise,lod);
        l.rotateY(j*Math.PI);l.translate(0,h*(species==='tulip'||species==='narcissus'?.22:.65),0);cotyledons.push(l);
      }
      mesh(shoot,mergeParts(cotyledons),mat.get('leaf'),'Cotyledon');
    }else{
      const r=info.height*(species==='sunflower'?.017:.009);
      const stemHeight=h-(stage>=4?info.flowerRadius*.40:0), lean=Math.min(.035,h*.05)*(species==='cosmos'?1.4:1);
      stem(shoot,stemHeight,r,lod,mat.get('stem'),lean);
      const leafCount=species==='rugosa'?lod===0?5:lod===1?3:1:lod===0?4:lod===1?2:1;
      addLeaves(shoot,species,mat,stemHeight,leafCount,lod,theta,random,stage===3?.75:1);
      if(species==='rugosa'&&lod===0){
        for(let j=0;j<2;j++){const branch=new THREE.Group();branch.rotation.y=j*Math.PI+1.4;shoot.add(branch);branch.rotation.z=(j===0?.20:-.23);
          stem(branch,h*.64,r*.65,lod,mat.get('stem'),.015);if(stage>=4&&j===0){const cap=new THREE.Group();cap.position.set(.015,h*.64,0);branch.add(cap);smallBud(cap,info.flowerRadius*.34,lod,mat.get('petal'));wind(cap,.5,theta);}}
      }
      if(stage>=4){
        const flower=new THREE.Group();flower.name='FlowerHead';flower.position.set(lean,stemHeight,0);
        flower.rotation.z=species==='hellebore'?1.7:species==='sunflower'||species==='narcissus'?.87:.30;shoot.add(flower);wind(flower,.6,theta+1);
        if(stage===4)smallBud(flower,info.flowerRadius*.43,lod,mat.get('petal'));else blossom(flower,species,mat,lod);
      }
      if(stage===6)addOffshoot(group,info,mat,h,lod,theta+1.5);
    }
  }
  if(opts.miniatureWidth!==undefined&&opts.miniatureWidth>0){
    const size=new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()),largest=Math.max(size.x,size.z);
    if(largest>opts.miniatureWidth)group.scale.setScalar(opts.miniatureWidth/largest);
  }
  group.userData={species,stage,seed:opts.seed??17,lod};return group;
}

/** Optional wildlife response; no state mutation or growth reward. */
export function butterflyResponse(distance:number,running:boolean,secondsSinceScare:number,blooming:boolean):'leave'|'attract'|'wait' {
  if(running&&distance<2.5)return 'leave';
  if(blooming&&distance>=1.8&&secondsSinceScare>=3)return 'attract';
  return 'wait';
}
