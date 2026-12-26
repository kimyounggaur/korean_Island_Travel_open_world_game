import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {SeungbongFixture} from '../seungbong/layout';
import type {ProductionLayer,ProductionPlacement} from './seungbong-production-layer';

type Vec=[number,number,number];
interface FixtureExtras {
  hems?:readonly THREE.Object3D[];
  flags:ReadonlyMap<string,THREE.Group>;
  ground:(x:number,z:number)=>number;
}

/**
 * Authored assets attach to already checked fixture coordinates, not to a
 * second world layout. The layout/gates, seating coordinates, note positions,
 * and on-screen postcard/sign/stitch/embroidery retain their existing owners.
 */
export const FIXTURE_PRODUCTION_IDS=[
  'SB01','SB02','SB03','SB04','SB05','SB06','SB07','SB08','SB09','SB10','SB11','SB12',
  'SB13','SB14','SB15','SB16','SB17','SB18','SB21','SB22','SB23','SB24','SB50','SB51',
  'SB61','SB62','SB63','SB64',
] as const;

const facingWest:Vec=[0,-Math.PI/2,0];

/** Retain terrain datum/structural bracing which is not a reusable art asset. */
function supplement(root:THREE.Group,staticMesh:THREE.Object3D):{
  box:(w:number,h:number,d:number,x:number,y:number,z:number,color:number)=>void;
  finish:(name:string)=>THREE.Mesh|undefined;
} {
  const parts:THREE.BufferGeometry[]=[];
  return {
    box(w,h,d,x,y,z,color){
      if(!Number.isFinite(h)||h<=0)return;
      const original=new THREE.BoxGeometry(w,h,d);
      const g=original.toNonIndexed().translate(x,y,z);original.dispose();
      const c=new THREE.Color(color),n=g.attributes.position.count,cs=new Float32Array(n*3);
      for(let i=0;i<n;i++){cs[3*i]=c.r;cs[3*i+1]=c.g;cs[3*i+2]=c.b;}
      g.deleteAttribute('uv');g.setAttribute('color',new THREE.BufferAttribute(cs,3));parts.push(g);
    },
    finish(name){
      if(!parts.length)return;
      const geometry=mergeGeometries(parts,false);parts.forEach(g=>g.dispose());
      if(!geometry||!(staticMesh instanceof THREE.Mesh)){geometry?.dispose();return;}
      const mesh=new THREE.Mesh(geometry,staticMesh.material);
      mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=false;mesh.visible=false;
      root.add(mesh);return mesh;
    },
  };
}
const near=27;
const supplements=(mesh:THREE.Mesh|undefined)=>mesh?[mesh]:[];

/**
 * Batches switch atomically against the original low-cost fixture. Seasonal
 * art is subordinate to the existing visibility-controlled flag groups.
 */
export function registerFixtureProduction(
  layer:ProductionLayer,root:THREE.Group,f:SeungbongFixture,staticMesh:THREE.Object3D,extras:FixtureExtras,
):void{
  const support=supplement(root,staticMesh);
  const existing=[...root.children];
  switch(f.id){
    case 'canopy': {
      const placements:ProductionPlacement[]=[
        {id:'SB01',name:'shelter-canvas',position:[0,-.02,0],anchor:'native',
          scale:[f.width/4.404,1,(f.depth-.115)/3.2356],hideNodes:['wave_stitch']},
        // Buoy is fixed to the existing right-hand support, with no new obstacle.
        {id:'SB04',name:'shelter-buoy',position:[f.width/2-.13,1.21,0],rotation:[0,Math.PI/2,0],anchor:'center',size:[.68,.68,.12]},
        {id:'SB05',name:'shelter-shell',position:[1.72,2.45,.91],anchor:'top'},
        {id:'SB06',name:'shelter-chime',position:[-1,2.03,-.9],anchor:'native'},
        {id:'SB07',name:'shelter-clapper',position:[-1,2.02,-.9],anchor:'native'},
        // Suspend the postcard display line from the transverse braces; don't
        // place a second pair of posts in the existing walking corridor.
        {id:'SB51',name:'shelter-display-line',position:[0,.12,-f.depth/2+.10],anchor:'native',
          scale:[(f.width-.28)/2.2,1,1],hideNodes:['line_post']},
        {id:'SB50',name:'shelter-postcard-clip',position:[1.33,2.20,-f.depth/2+.12],anchor:'floor'},
      ];
      for(const sign of [-1,1]){
        const x=sign*(f.width/2-.12),y=extras.ground(f.x+x,f.z)-f.y;
        placements.push({id:'SB02',name:sign<0?'shelter-post-left':'shelter-post-right',
          position:[x,y,0],anchor:'floor',size:[.24,2.45-y,.22]});
        // Existing canopy bracing remains compatible with surveyed post bases.
        support.box(.12,.12,f.depth-.13,x,2.39,0,0xc89861);
      }
      // Match the old buoy by its exact anchor. Neither the canvas card nor
      // the dynamic embroidery/hem/stitch group is included in this fallback.
      const buoy=existing.find(o=>o instanceof THREE.Mesh&&o!==staticMesh&&
        Math.abs(o.position.x-(f.width/2-.13))<.001&&Math.abs(o.position.y-1.21)<.001);
      const fallback=buoy?[staticMesh,buoy]:[staticMesh];
      layer.addBatch(root,'fixture-canopy',placements,{range:near,fallback,
        supplemental:supplements(support.finish('seungbong-canopy-crossbraces'))});
      break;
    }
    case 'bench':
      // Original pelvis contact is .4775m, authored SeatSurface is .444m.
      // Keep the center and forward-facing seat at z=0; no collider expansion.
      layer.addBatch(root,'fixture-bench',[{id:'SB03',name:'shelter-bench',position:[0,0,0],
        anchor:'native',scale:[Math.min(f.width,1.5)/1.6,.4775/.444,.42/.46]}],
      {range:near,fallback:[staticMesh]});
      break;
    case 'returnSign':
    case 'waitingSign': {
      // SB08's static arrow is not valid navigation in this tide-dependent
      // game. Use its wooden sign/paint plate and keep the localized
      // canvas sign. Board center is exactly at the existing y=1.32.
      // Fit x to checked footprint and thin z so no face obscures the canvas.
      layer.addBatch(root,'fixture-'+f.id,[{id:'SB08',name:f.id+'-board',position:[0,0,0],
        anchor:'native',scale:[f.width/.8,1.32,.80],hideNodes:['left_arrow','arrowhead']}],
      {range:near,fallback:[staticMesh]});
      break;
    }
    case 'workshop': {
      const full=f.width===3.6&&f.depth===4.8,floor=full?.085:0;
      const cx=full?-f.width/2+.53:0,span=full?2.55:1.55,run=full?.86:1.6;
      const spacing=full?.67:.42,top=floor+.895;
      // Native scene has a single open +X end. Rotate it toward west;
      // original raised floor datum is .1725m, align it to the existing .085m.
      const ys=(2.52)/(2.7677-.1725);
      const placements:ProductionPlacement[]=[
        {id:'SB09',name:'workshop-envelope',position:[0,floor-.1725*ys,0],
          anchor:'native',rotation:[0,Math.PI,0],scale:[f.width/4.8,ys,f.depth/3.5]},
        {id:'SB10',name:'workshop-counter',position:[cx,floor,0],rotation:facingWest,
          anchor:'native',scale:[span/2.15,.895/.85,run/.713]},
        {id:'SB11',name:'workshop-tools',position:[f.width/2-.19,floor+.95,0],rotation:facingWest,
          anchor:'floor',size:[Math.min(1.36,f.depth-.45),1.14,.125]},
        {id:'SB12',name:'workshop-sample-rack',position:[cx,top,0],rotation:facingWest,
          anchor:'native',scale:[spacing/.24,1,1]},
        // A single chime above the checked counter, outside the approach.
        // Top hanger is under the roof. Body/striker pivots both at floor+2.23m.
        {id:'SB06',name:'workshop-chime',position:[cx,floor+1.93,-span/2+.33],anchor:'native'},
        {id:'SB07',name:'workshop-clapper',position:[cx,floor+1.92,-span/2+.33],anchor:'native'},
      ];
      for(const [i,id] of (['SB22','SB23','SB24'] as const).entries()){
        const z=(i-1)*spacing;
        placements.push(
          {id:'SB21',name:'workshop-bell-'+(i+1),position:[cx,top+.115,z],anchor:'native'},
          {id,name:'workshop-handle-'+(i+1),position:[cx,top+.115+.105,z],anchor:'native'},
        );
      }
      // Full booth is not a new support plane. Preserve each of the nine
      // original terrain-fitted footing pairs on the surveyed 3x3 grid.
      if(full){
        for(const x of [-f.width/2+.20,0,f.width/2-.20])for(const z of [-f.depth/2+.22,0,f.depth/2-.22]){
          const ground=extras.ground(f.x+x,f.z+z)-f.y;
          const bottom=Math.min(-.02,ground-.07),height=-bottom;
          support.box(.23,height,.23,x,bottom+height/2,z,0xaea99a);
          support.box(.30,.09,.30,x,ground-.005,z,0xaea99a);
        }
        // Original cabinet at the back remains underneath the toolboard; it
        // is an intentional structural furnishing, not the new worktable.
        const back=f.width/2-.42;
        support.box(.43,.09,f.depth-.52,back,floor+.75,0,0x856748);
        support.box(.43,.08,f.depth-.52,back,floor+1.35,0,0xc89861);
        for(const z of [-1.55,1.55])support.box(.39,.69,.55,back,floor+.35,z,0x244554);
      }
      layer.addBatch(root,'fixture-workshop',placements,{range:near,fallback:[staticMesh],
        supplemental:supplements(support.finish('seungbong-workshop-foundation'))});
      break;
    }
    case 'stage': {
      // Exact nine note pitches: native spacing .16 -> game spacing .18m.
      // The bar center y remains 1.00; its top is 1.02 and the existing
      // indicator stays at 1.035. The local low notes remain negative z.
      const barY=.04/.063,barOrigin=1-.829*barY;
      const placements:ProductionPlacement[]=[
        // Native deck bulges toward -Z, so rotate to the checked east-facing
        // half-round footprint. Match the wooden deck face at y=.16m.
        {id:'SB13',name:'stage-platform',position:[0,.172,0],rotation:facingWest,
          anchor:'top',size:[f.depth,.192,f.width]},
        {id:'SB14',name:'stage-backdrop',position:[-1.75,.16,0],rotation:[0,Math.PI/2,0],
          anchor:'floor',size:[f.depth-.35,1.94,.135]},
        {id:'SB15',name:'stage-lightline',position:[-1.65,2.10,0],rotation:[0,Math.PI/2,0],
          anchor:'top',size:[f.depth-.45,.342,.075]},
        // Spare chair sits wholly on the new semicircle's narrower curve.
        {id:'SB16',name:'stage-spare-chair',position:[.10,.16,1.78],anchor:'native',
          scale:[.46/.65,.4775/.444,.44/.46]},
        {id:'SB17',name:'stage-marimba-frame',position:[.30,.16,0],rotation:facingWest,
          anchor:'native',scale:[.18/.16,.82/.785,.69/.7]},
        {id:'SB18',name:'stage-nine-tonebars',position:[.30,barOrigin,0],rotation:facingWest,
          anchor:'native',scale:[.18/.16,barY,.48/.7]},
      ];
      const chair=existing.find(o=>o instanceof THREE.Mesh&&o!==staticMesh&&
        Math.abs(o.position.x-.30)<.001&&Math.abs(o.position.y-.16)<.001&&Math.abs(o.position.z-1.95)<.001);
      layer.addBatch(root,'fixture-stage',placements,{range:near,fallback:chair?[staticMesh,chair]:[staticMesh]});
      const trims:Readonly<Record<string,readonly ProductionPlacement[]>>={
        spring:[{id:'SB61',name:'stage-spring-flowers',position:[-1.53,.16,1.24],
          anchor:'floor',size:[.40,.29,.66]}],
        summer:[{id:'SB62',name:'stage-summer-bunting',position:[-1.58,.16,0],
          rotation:[0,Math.PI/2,0],anchor:'floor',size:[2.22,1.84,.078]}],
        autumn:[{id:'SB63',name:'stage-autumn-leaves',position:[-1.50,.16,-1.24],
          anchor:'floor',size:[.44,.016,.69]}],
        winter:[{id:'SB64',name:'stage-winter-star',position:[-1.59,2.10,0],
          rotation:[0,Math.PI/2,0],anchor:'top'}],
      };
      for(const [season,placements] of Object.entries(trims)){
        const flag=extras.flags.get(season);if(!flag)continue;
        layer.addBatch(flag,'fixture-season-'+season,placements,{
          range:near,enabled:()=>flag.visible,fallback:[...flag.children],
        });
      }
      break;
    }
    // These seats are handled by the dedicated moving-seat integration.
    case 'forestBench':case 'sunsetBench':case 'rockingChair':case 'swing':break;
  }
}
