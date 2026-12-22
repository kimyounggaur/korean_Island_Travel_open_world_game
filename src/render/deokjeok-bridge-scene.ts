/** Same reviewed plan drives the top walking triangles, underside and columns.
 * No plan = no object; no untested location is put in the public game. */
import { BufferGeometry, Float32BufferAttribute, BoxGeometry, Mesh, MeshStandardMaterial, Group, Vector3, Quaternion, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BridgeSafety } from '../world/deokjeok-bridge';

export interface BridgeVisual { group:Group; dispose():void }
type Point3={x:number;y:number;z:number};
function triangle(vertices:number[],a:Point3,b:Point3,c:Point3):void{for(const p of [a,b,c])vertices.push(p.x,p.y,p.z);}
function quad(vertices:number[],a:Point3,b:Point3,c:Point3,d:Point3):void{
 triangle(vertices,a,b,c);triangle(vertices,a,c,d);
 // Geometry winding must display either side, including reverse-authored plans.
 triangle(vertices,a,c,b);triangle(vertices,a,d,c);
}
function flat(vertices:number[],material:Material):Mesh{
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.computeVertexNormals();
 return new Mesh(g,material);
}
function box(parts:BufferGeometry[],w:number,h:number,d:number,p:Vector3,q?:Quaternion):void{
 const indexed=new BoxGeometry(w,h,d),g=indexed.toNonIndexed();indexed.dispose();
 if(q)g.applyQuaternion(q);g.translate(p.x,p.y,p.z);parts.push(g);
}
function batch(parts:BufferGeometry[],material:Material):Mesh|null{
 if(!parts.length)return null;
 const g=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());
 return g?new Mesh(g,material):null;
}
const Y=new Vector3(0,1,0);
/** Exact game elevation and plan dimensions, with no additional scaling.
 * Railings and piers use material batches: a long bridge adds at most five
 * calls, not one call per post on a low-power mobile device. */
export function createDeokjeokBridgeVisual(bridge:Pick<BridgeSafety,'plan'|'deck'>|null|undefined,columnBottom:number):BridgeVisual|null{
 if(!bridge||!Number.isFinite(columnBottom))return null;
 const sections=bridge.plan.sections;
 if(bridge.plan.obstacles.some(()=>columnBottom>=Math.min(...sections.map(r=>r.underside))))return null;
 const group=new Group();group.name=bridge.plan.id;
 const material=new MeshStandardMaterial({color:0xa6acaa,roughness:.9});
 const deckMaterial=new MeshStandardMaterial({color:0x929c9e,roughness:.92});
 const railing=new MeshStandardMaterial({color:0x749d9a,roughness:.72});
 const edgeMaterial=new MeshStandardMaterial({color:0xe2d8b5,roughness:.82});
 const top:number[]=[],shell:number[]=[],edge:number[]=[],railParts:BufferGeometry[]=[],columns:BufferGeometry[]=[];
 for(const [a,b,c] of bridge.deck.triangles){triangle(top,a,b,c);triangle(top,a,c,b);}
 for(let i=1;i<sections.length;i++){
  const a=sections[i-1],b=sections[i],al={...a.left,y:a.underside},ar={...a.right,y:a.underside},bl={...b.left,y:b.underside},br={...b.right,y:b.underside};
  // A creamy fascia on the slab edge reads clearly at long viewing range.
  // It is coplanar with (and replaces a strip of) the physical deck shell.
  const inset=(p:Point3,y:number)=>({...p,y:p.y-Math.min(.14,(p.y-y)*.24)});
  const aiL=inset(a.left,a.underside),aiR=inset(a.right,a.underside),biL=inset(b.left,b.underside),biR=inset(b.right,b.underside);
  quad(shell,al,ar,br,bl);quad(shell,aiL,biL,bl,al);quad(shell,biR,aiR,ar,br);
  quad(edge,a.left,b.left,biL,aiL);quad(edge,b.right,a.right,aiR,biR);
  if(i===1)quad(shell,a.right,a.left,al,ar);
  if(i===sections.length-1)quad(shell,b.left,b.right,br,bl);
  for(const side of ['left','right'] as const){
   const aa=a[side],bb=b[side];
   for(const fraction of [1,.5]){
    const from=new Vector3(aa.x,aa.y+bridge.deck.railHeight*fraction,aa.z),to=new Vector3(bb.x,bb.y+bridge.deck.railHeight*fraction,bb.z);
    const d=to.clone().sub(from),length=d.length(),middle=from.clone().add(to).multiplyScalar(.5);
    if(length>1e-8)box(railParts,.08,length,.08,middle,new Quaternion().setFromUnitVectors(Y,d.normalize()));
   }
   // Sample rail posts at <= 2m. A single merged geometry retains the
   // physical guardrail bounds without repeated scene-graph objects.
   const n=Math.max(1,Math.ceil(Math.hypot(bb.x-aa.x,bb.z-aa.z,bb.y-aa.y)/2));
   for(let k=0;k<=n;k++){
    if(i>1&&k===0)continue;
    const t=k/n;
    box(railParts,.08,bridge.deck.railHeight,.08,new Vector3(aa.x+(bb.x-aa.x)*t,aa.y+(bb.y-aa.y)*t+bridge.deck.railHeight/2,aa.z+(bb.z-aa.z)*t));
   }
  }
 }
 group.add(flat(top,deckMaterial),flat(shell,material),flat(edge,edgeMaterial));
 // Columns extend to the conservative underside at the closest authored
 // section and use the exact collision footprint.
 for(const o of bridge.plan.obstacles){
  const nearest=[...sections].sort((a,b)=>Math.hypot(a.center.x-o.center.x,a.center.z-o.center.z)-Math.hypot(b.center.x-o.center.x,b.center.z-o.center.z))[0];
  const height=nearest.underside-columnBottom;
  box(columns,o.width,height,o.length,new Vector3(o.center.x,columnBottom+height/2,o.center.z),new Quaternion().setFromAxisAngle(Y,o.heading));
 }
 const rails=batch(railParts,railing),supports=batch(columns,material);
 if(rails)group.add(rails);if(supports)group.add(supports);
 return {group,dispose(){group.traverse(o=>{if((o as Mesh).isMesh)(o as Mesh).geometry.dispose();});[material,deckMaterial,railing,edgeMaterial].forEach(m=>m.dispose());group.removeFromParent();}};
}
