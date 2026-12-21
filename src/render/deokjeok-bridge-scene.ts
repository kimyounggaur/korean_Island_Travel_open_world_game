/** Same reviewed plan drives the top walking triangles, underside and columns.
 * No plan = no object; no untested location is put in the public game. */
import { BufferGeometry, Float32BufferAttribute, BoxGeometry, Mesh, MeshStandardMaterial, Group, Vector3, type Material } from 'three';
import type { BridgeSafety } from '../world/deokjeok-bridge';

export interface BridgeVisual { group:Group; dispose():void }
type Point3={x:number;y:number;z:number};
function triangle(vertices:number[],a:Point3,b:Point3,c:Point3):void{for(const p of [a,b,c])vertices.push(p.x,p.y,p.z);}
function quad(vertices:number[],a:Point3,b:Point3,c:Point3,d:Point3):void{
 triangle(vertices,a,b,c);triangle(vertices,a,c,d);
 // The visual is solid, but geometry winding must still display either
 // side even when the source plan is digitized in the reverse direction.
 triangle(vertices,a,c,b);triangle(vertices,a,d,c);
}
function flat(vertices:number[],material:Material):Mesh{
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.computeVertexNormals();
 return new Mesh(g,material);
}
/** Renderer assumes BridgeSafety was created by reviewedBridge. Exact game
 * elevation and plan dimensions are used, with no additional scaling. */
export function createDeokjeokBridgeVisual(bridge:BridgeSafety|null|undefined,columnBottom:number):BridgeVisual|null{
 if(!bridge||!Number.isFinite(columnBottom))return null;
 const sections=bridge.plan.sections;
 if(bridge.plan.obstacles.some(()=>columnBottom>=Math.min(...sections.map(r=>r.underside))))return null;
 const group=new Group();group.name=bridge.plan.id;
 const material=new MeshStandardMaterial({color:0xa6acaa,roughness:.9});
 const railing=new MeshStandardMaterial({color:0x747e81,roughness:.72});
 const top:number[]=[],shell:number[]=[];
 for(const [a,b,c] of bridge.deck.triangles){triangle(top,a,b,c);triangle(top,a,c,b);}
 for(let i=1;i<sections.length;i++){
  const a=sections[i-1],b=sections[i],al={...a.left,y:a.underside},ar={...a.right,y:a.underside},bl={...b.left,y:b.underside},br={...b.right,y:b.underside};
  quad(shell,al,ar,br,bl);quad(shell,a.left,b.left,bl,al);quad(shell,b.right,a.right,ar,br);
  if(i===1)quad(shell,a.right,a.left,al,ar);
  if(i===sections.length-1)quad(shell,b.left,b.right,br,bl);
  for(const side of ['left','right'] as const){
   const aa=a[side],bb=b[side],from=new Vector3(aa.x,aa.y+bridge.deck.railHeight,aa.z),to=new Vector3(bb.x,bb.y+bridge.deck.railHeight,bb.z);
   const d=to.clone().sub(from),beam=new Mesh(new BoxGeometry(.08,d.length(),.08),railing);
   beam.position.copy(from).add(to).multiplyScalar(.5);beam.quaternion.setFromUnitVectors(new Vector3(0,1,0),d.normalize());group.add(beam);
   // Sample rail posts along the same edge. Their slight insets preserve
   // the walking radius used by the support gate.
   const n=Math.max(1,Math.ceil(from.distanceTo(to)/2));
   for(let k=0;k<=n;k++){
    if(i>1&&k===0)continue;
    const t=k/n,post=new Mesh(new BoxGeometry(.08,bridge.deck.railHeight,.08),railing);
    post.position.set(aa.x+(bb.x-aa.x)*t,aa.y+(bb.y-aa.y)*t+bridge.deck.railHeight/2,aa.z+(bb.z-aa.z)*t);group.add(post);
   }
  }
 }
 group.add(flat(top,material),flat(shell,material));
 // Columns extend to the conservative low underside at their closest
 // authored section. Shapes match the collision footprints.
 for(const o of bridge.plan.obstacles){
  const nearest=[...sections].sort((a,b)=>Math.hypot(a.center.x-o.center.x,a.center.z-o.center.z)-Math.hypot(b.center.x-o.center.x,b.center.z-o.center.z))[0];
  const height=nearest.underside-columnBottom;
  const m=new Mesh(new BoxGeometry(o.width,height,o.length),material);m.position.set(o.center.x,columnBottom+height/2,o.center.z);m.rotation.y=o.heading;group.add(m);
 }
 return {group,dispose(){group.traverse(o=>{if((o as Mesh).isMesh)(o as Mesh).geometry.dispose();});material.dispose();railing.dispose();group.removeFromParent();}};
}
