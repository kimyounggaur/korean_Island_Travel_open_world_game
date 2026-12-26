import { SEUNGBONG_RENDER_SCENE_T } from "../ui/texts";
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PromenadePoint, PromenadeTriangle } from '../world/promenade';
import type { LongTrail } from '../seungbong/long-trail';
import { seatSurface,type SeatId } from '../seungbong/seat';
import { ProductionLayer } from './seungbong-production-layer';
import { registerSeatProduction } from './seungbong-production-seats';
import { petRestPlacements,registerTrailProduction } from './seungbong-production-trail';
import { registerFixtureProduction } from './seungbong-production-fixtures';
import type { SeungbongLayout, SeungbongFixture, SeungbongRoute } from '../seungbong/layout';

type Ground = (x:number,z:number)=>number;
const color={navy:0x244554,sea:0x7fc9c0,pine:0x597356,wood:0xc89861,cream:0xfff0cf,return:0xee754a,
  darkWood:0x856748,iron:0x475b5e,stone:0xaea99a,clothLight:0x355d65,olive:0x6b795e};
const NOTE_MIDIS=[48,53,55,59,60,62,64,67,69] as const;

function paint(geometry:THREE.BufferGeometry,c:number):THREE.BufferGeometry {
  const g=geometry.index?geometry.toNonIndexed():geometry;
  if(g!==geometry)geometry.dispose();
  const col=new THREE.Color(c),n=g.attributes.position.count,cs=new Float32Array(n*3);
  for(let i=0;i<n;i++){cs[i*3]=col.r;cs[i*3+1]=col.g;cs[i*3+2]=col.b;}
  for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='normal')g.deleteAttribute(k);
  g.setAttribute('color',new THREE.BufferAttribute(cs,3));
  return g;
}
class ShapeBatch {
  private parts:THREE.BufferGeometry[]=[];
  put(g:THREE.BufferGeometry,c:number,x=0,y=0,z=0,rx=0,ry=0,rz=0):void {
    this.parts.push(paint(g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z),c));
  }
  box(w:number,h:number,d:number,x:number,y:number,z:number,c:number):void {
    this.put(new THREE.BoxGeometry(w,h,d),c,x,y,z);
  }
  tube(radius:number,height:number,x:number,y:number,z:number,c:number,rx=0,rz=0):void {
    this.put(new THREE.CylinderGeometry(radius,radius,height,8),c,x,y,z,rx,0,rz);
  }
  ring(radius:number,tube:number,x:number,y:number,z:number,c:number,ry=0):void {
    this.put(new THREE.TorusGeometry(radius,tube,6,20),c,x,y,z,0,ry,0);
  }
  blob(w:number,h:number,d:number,x:number,y:number,z:number,c:number):void {
    this.put(new THREE.SphereGeometry(1,10,6).scale(w,h,d),c,x,y,z);
  }
  finish(material:THREE.Material):THREE.Mesh {
    const all=this.parts.length?mergeGeometries(this.parts,false):null;
    this.parts.forEach(g=>g.dispose());this.parts=[];
    const mesh=new THREE.Mesh(all??new THREE.BufferGeometry(),material);
    mesh.receiveShadow=true;mesh.castShadow=false;
    return mesh;
  }
}

export interface SeungbongSceneOptions {
  elapsed?:number;
  calm?:boolean;
  seaPct?:number;
  replied?:boolean;
  note?:number|null;
  season?:'base'|'spring'|'summer'|'autumn'|'winter';
  night?:boolean;
  wind?:boolean;
  waterLevel?:number;
  seatAngles?:Readonly<Partial<Record<SeatId,number>>>;
}
interface Chunk {group:THREE.Object3D; center:THREE.Vector3; range:number}
/** Geometry is a deterministic, original lightweight fallback: no fake raised player supports or extra terrain. */
export class SeungbongScene {
  readonly group=new THREE.Group();
  private readonly production=new ProductionLayer();
  productionState(){return this.production.snapshot();}
  readonly catYieldPoint:{x:number;y:number;z:number}|undefined;
  private readonly updateShoreFoam:(water:number|undefined,cameraY:number)=>void;
  private readonly material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,side:THREE.DoubleSide});
  private readonly noteMaterial=new THREE.MeshStandardMaterial({color:color.cream,emissive:color.cream,emissiveIntensity:.35,roughness:.8});
  private readonly flags=new Map<NonNullable<SeungbongSceneOptions['season']>,THREE.Group>();
  private readonly chunks:Chunk[]=[];
  private readonly extra=new Set<{dispose():void}>();
  private readonly movingSeats=new Map<SeatId,THREE.Object3D>();
  private readonly hems:THREE.Object3D[]=[];
  private readonly stitch:THREE.Group|null;
  private readonly embroidery:THREE.Group|null;
  private readonly noteIndicator:THREE.Mesh|null;
  private postcardPlane: THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>|null=null;
  private postcardTexture: THREE.CanvasTexture|null=null;
  private dead=false;
  private elapsed=0;
  private lastSeaPct=-1;
  private lastReplied=false;
  private lastNote:number|null=null;
  private lastSeason:NonNullable<SeungbongSceneOptions['season']>='base';
  constructor(readonly layout:SeungbongLayout, private readonly ground:Ground){
    this.group.name='seungbong-remaster';
    this.extra.add(this.material);this.extra.add(this.noteMaterial);
    this.makePaths(layout.routes);
    if(layout.longTrail)this.makeLongTrail(layout.longTrail);
    const canopy=layout.fixtures.canopy;
    this.stitch=canopy?new THREE.Group():null;
    this.embroidery=canopy?new THREE.Group():null;
    this.noteIndicator=layout.fixtures.stage?new THREE.Mesh(new THREE.BoxGeometry(.36,.026,.14),this.noteMaterial):null;
    if(this.noteIndicator)this.extra.add(this.noteIndicator.geometry);
    for(const f of Object.values(layout.fixtures))if(f)this.makeFixture(f);
    this.makePaths(Object.values(layout.seatAccess??{}).map(a=>({id:'seat-'+a.id,from:'sunset',to:'sunset',points:a.path,width:.56,length:0,maxGrade:.17})));
    for(const a of Object.values(layout.seatAccess??{})){
      const marker=new ShapeBatch();
      // A low-contrast inlaid circle marks a surveyed entry, not a support.
      marker.put(new THREE.RingGeometry(.22,.27,28),color.sea,a.point.x,a.point.y+.036,a.point.z,-Math.PI/2);
      const m=marker.finish(this.material);this.addChunk(m,new THREE.Vector3(a.point.x,a.point.y,a.point.z),32);
    }
    const cushion=petRestPlacements(layout,this.ground).find(p=>p.id==='SB47');
    this.catYieldPoint=cushion?{x:cushion.position[0],y:this.ground(cushion.position[0],cushion.position[2]),z:cushion.position[2]}:undefined;
    this.updateShoreFoam=registerTrailProduction(this.production,this.group,layout,this.ground);
    this.setSeason('base');
    this.setSeaPct(50);
    this.setReplied(false);
    this.setNote(null);
  }
  private addChunk(obj:THREE.Object3D,center:THREE.Vector3,range=165):void{
    this.group.add(obj);this.chunks.push({group:obj,center,range});
  }
  private makePaths(routes:readonly SeungbongRoute[]):void{
    const pos:number[]=[],rgb:number[]=[];
    const swatch=[new THREE.Color(0xc7b7a0),new THREE.Color(0xbaac94),new THREE.Color(0xcfc1ac)];
    for(const route of routes)for(let n=1;n<route.points.length;n++){
      const a=route.points[n-1],b=route.points[n],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(len<.001)continue;
      const nx=-dz/len,nz=dx/len,num=Math.ceil(len/.5),lanes=Math.ceil(route.width/.5);
      const point=(p:number,lane:number)=>{
        const w=route.width*(lane/lanes-.5),x=a.x+dx*p+nx*w,z=a.z+dz*p+nz*w;
        return [x,this.ground(x,z)+.021,z];
      };
      for(let j=0;j<num;j++)for(let k=0;k<lanes;k++){
        const [aa,ab,ba,bb]=[point(j/num,k),point(j/num,k+1),point((j+1)/num,k),point((j+1)/num,k+1)];
        const c=swatch[(j+n+k)%3];
        for(const p of [aa,ab,ba,ba,ab,bb]){if(!p.every(Number.isFinite))continue;pos.push(...p);rgb.push(c.r,c.g,c.b);}
      }
    }
    if(!pos.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,this.material);mesh.name='seungbong-ground-trails';mesh.receiveShadow=true;
    this.addChunk(mesh,new THREE.Vector3(this.layout.zones.shelter.x,this.layout.zones.shelter.y,this.layout.zones.shelter.z),165);
  }
  /** Exact surveyed deck triangles are the rendered top surface and walking support. */
  private makeLongTrail(trail:LongTrail):void{
    const vec=(p:PromenadePoint,dy=0)=>new THREE.Vector3(p.x,p.y+dy,p.z);
    const top=(tris:readonly PromenadeTriangle[],ground:boolean,center:THREE.Vector3,name:string)=>{
      const pos:number[]=[],rgb:number[]=[];
      const cols=ground?[0xc2b49a,0xb9ac91,0xcbbda4]:[0xc19868,0xb78c5b,0xcda46e];
      for(let i=0;i<tris.length;i++){
        const c=new THREE.Color(cols[Math.floor(i/16)%3]);
        for(const p of tris[i]){
          pos.push(p.x-center.x,p.y-center.y+(ground?.021:0),p.z-center.z);
          rgb.push(c.r,c.g,c.b);
        }
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));geo.computeVertexNormals();
      const mesh=new THREE.Mesh(geo,this.material);mesh.position.copy(center);mesh.name=name;mesh.receiveShadow=true;
      this.addChunk(mesh,center,140);
    };
    const plankSize=64;
    for(const run of trail.groundRuns){
      const per=run.triangles.length/(run.points.length-1);
      for(let i=0;i<run.points.length-1;i+=plankSize){
        const end=Math.min(i+plankSize,run.points.length-1);
        const center=vec(run.points[Math.floor((i+end)/2)]);
        top(run.triangles.slice(i*per,end*per),true,center,'seungbong-forest-ground');
      }
    }
    for(const d of trail.decks){
      const sections=d.sections,per=d.triangles.length/(sections.length-1);
      for(let i=0;i<sections.length-1;i+=plankSize){
        const end=Math.min(i+plankSize,sections.length-1);
        const center=vec(sections[Math.floor((i+end)/2)].center);
        top(d.triangles.slice(i*per,end*per),false,center,d.id);
        const detail=new ShapeBatch();
        const beam=(a:THREE.Vector3,b:THREE.Vector3,r:number,c:number)=>{
          const local=a.clone().add(b).multiplyScalar(.5).sub(center),delta=b.clone().sub(a),length=delta.length();
          if(length<.001)return;
          const g=new THREE.CylinderGeometry(r,r,length,6);
          g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize()));
          detail.put(g,c,local.x,local.y,local.z);
        };
        for(let j=i;j<=end;j++){
          const row=sections[j];
          for(const side of ['left','right'] as const){
            const p=row[side];
            if(j%4===0||j===sections.length-1){
              const y=this.ground(p.x,p.z);
              if(p.y-y>.03)beam(new THREE.Vector3(p.x,y,p.z),vec(p),.07,color.darkWood);
              beam(vec(p),vec(p,d.railHeight),.04,color.darkWood);
            }
            if(j<end){
              const q=sections[j+1][side];
              beam(vec(p,d.railHeight),vec(q,d.railHeight),.035,color.wood);
              beam(vec(p,.56),vec(q,.56),.024,color.darkWood);
              beam(vec(p,-.045),vec(q,-.045),.044,color.darkWood);
            }
          }
          if(j%4===0||j===sections.length-1)beam(vec(row.left,-.06),vec(row.right,-.06),.045,color.darkWood);
        }
        if(d.closedEnd&&end===sections.length-1){
          const row=sections[end];
          for(const y of [.56,d.railHeight])beam(vec(row.left,y),vec(row.right,y),.035,color.wood);
        }
        const mesh=detail.finish(this.material);mesh.position.copy(center);mesh.name=d.id+'-rails';
        this.addChunk(mesh,center,140);
      }
    }
    for(const stop of trail.stops){
      // A marker attached to a rail would narrow the verified walking width;
      // the low marker is instead painted flush onto the approved surface.
      const s=new ShapeBatch();
      s.box(.9,.015,.13,0,.013,0,color.cream);
      const m=s.finish(this.material);m.position.set(stop.x,stop.y,stop.z);m.name='seungbong-rest-marker';
      this.addChunk(m,m.position.clone(),95);
    }
  }
  private bench(s:ShapeBatch):void{
    for(const x of [-.57,.57]){
      s.box(.09,.44,.36,x,.23,0,color.iron);
      s.box(.085,.52,.08,x,.58,-.21,color.darkWood);
    }
    for(let j=0;j<3;j++)s.box(1.5,.075,.14,0,.44,(j-1)*.145,color.wood);
    for(let j=0;j<2;j++)s.box(1.5,.12,.055,0,.67+j*.14,-.25,j?color.wood:color.darkWood);
  }
  private makeFixture(f:SeungbongFixture):void{
    const root=new THREE.Group();root.name='seungbong-'+f.id;
    root.position.set(f.x,f.y,f.z);
    const s=new ShapeBatch();
    switch(f.id){
      case 'canopy':{
        // Two supports outside the reserved walking strip. Roof bottom is 2.45m.
        for(const sign of [-1,1]){
          const px=sign*(f.width/2-.12),py=this.ground(f.x+px,f.z)-f.y;
          s.box(.13,2.45-py,.17,px,(2.45+py)/2,0,color.darkWood);
          s.box(.24,.12,.22,px,py+.06,0,color.stone);
          s.box(.12,.12,f.depth-.13,px,2.39,0,color.wood);
        }
        s.box(f.width,.085,f.depth,0,2.495,0,color.navy);
        for(let i=0;i<7;i++)s.box(f.width-.04,.008,.018,0,2.542,(i-3)*f.depth/7,color.clothLight);
        s.box(f.width,.32,.04,0,2.29,f.depth/2-.03,color.navy);
        const hem=new THREE.Group();hem.position.set(0,2.18,f.depth/2-.04);
        const h=new ShapeBatch();
        h.box(f.width,.08,.035,0,0,0,color.navy);
        hem.add(h.finish(this.material));root.add(hem);this.hems.push(hem);
        if(this.stitch){this.stitch.position.set(0,2.28,f.depth/2+.006);root.add(this.stitch);}
        if(this.embroidery){this.embroidery.position.set(0,2.16,f.depth/2+.007);root.add(this.embroidery);}
        // Lightweight clipped postcard, above the walking lane and outside the embroidery.
        const cardGeom=new THREE.PlaneGeometry(.78,.50);
        const cardMat=new THREE.MeshBasicMaterial({transparent:false,side:THREE.DoubleSide});
        this.postcardPlane=new THREE.Mesh(cardGeom,cardMat);
        this.postcardPlane.position.set(1.33,1.96,-f.depth/2+.10);
        this.postcardPlane.visible=false;root.add(this.postcardPlane);
        this.extra.add(cardGeom);this.extra.add(cardMat);
        s.box(.075,.04,.04,1.33,2.22,-f.depth/2+.12,color.wood);
        // Original wind chime, suspended over furniture side (not a passage).
        for(let i=0;i<3;i++)s.tube(.027,.31+i*.035,-1.0+(i-1)*.10,2.18-i*.015,-.9,color.cream);
        s.ring(.075,.012,-1,2.44,-.9,color.wood);
        const life=new ShapeBatch();life.ring(.28,.065,0,0,0,color.return,Math.PI/2);life.ring(.28,.029,0,0,0,color.cream,Math.PI/2);
        const buoy=life.finish(this.material);buoy.position.set(f.width/2-.13,1.21,0);root.add(buoy);
        break;
      }
      case 'stage':{
        // A low semicircular-shaped stage approximation. No additional player support.
        const deck=new THREE.Shape();
        const w=f.width/2,d=f.depth/2;
        deck.moveTo(-w,-d);deck.lineTo(.45,-d);
        deck.quadraticCurveTo(w,-d,w,0);deck.quadraticCurveTo(w,d,.45,d);
        deck.lineTo(-w,d);deck.closePath();
        const g=new THREE.ExtrudeGeometry(deck,{depth:.18,bevelEnabled:false,curveSegments:8});
        s.put(g,color.wood,0,-.02,0,-Math.PI/2);
        // Marimba geometry: performer west of x=.30; nine bars run along z.
        const base=.16;
        for(const x of [.03,.56])for(const z of [-.69,.69]){
          s.box(.07,.67,.07,x,base+.36,z,color.darkWood);
        }
        s.box(.69,.10,1.70,.30,base+.72,0,color.darkWood);
        s.box(.37,.035,1.68,.30,base+.80,0,color.iron);
        for(let i=0;i<9;i++){
          const z=(i-4)*.18;
          s.box(.48-i*.015,.04,.145,.30,base+.84,z,i%2===0?color.wood:0xd7aa75);
          s.tube(.028,.24+i*.018,.30,base+.55-i*.009,z,0xc49b66);
        }
        // Backdrop and a spare seat, separated from the marimba and walking center.
        for(const z of [-2.34,2.34])s.box(.09,1.88,.09,-1.75,1.10,z,color.darkWood);
        s.box(.055,.76,f.depth-.55,-1.75,1.72,0,color.navy);
        for(let j=0;j<9;j++)s.blob(.038,.038,.038,-1.72,2.04+Math.cos((j-4)*.35)*.06,(j-4)*.50,color.cream);
        const chair=new ShapeBatch();
        for(const x of [-.19,.19])for(const z of [-.18,.18])chair.box(.045,.43,.045,x,.22,z,color.darkWood);
        chair.box(.46,.07,.44,0,.44,0,color.wood);chair.box(.46,.35,.05,0,.72,-.22,color.wood);
        const seat=chair.finish(this.material);seat.position.set(.30,.16,1.95);root.add(seat);
        // Optional seasonal trim occupies only the stage's existing decorative backdrop.
        for(const season of ['spring','summer','autumn','winter'] as const){
          const trim=new ShapeBatch();
          for(let j=0;j<5;j++){
            const z=(j-2)*.64;
            if(season==='spring'){
              for(let k=0;k<5;k++)trim.blob(.024,.038,.038,-1.71,1.44+Math.cos(k*2*Math.PI/5)*.057,z+Math.sin(k*2*Math.PI/5)*.057,0xe8b9b8);
              trim.blob(.028,.024,.024,-1.68,1.44,z,0xe7c265);
            }else if(season==='summer'){
              trim.put(new THREE.ConeGeometry(.115,.23,3),j%2?color.sea:color.cream,-1.71,1.43,z,Math.PI);
            }else if(season==='autumn'){
              trim.put(new THREE.SphereGeometry(1,8,5).scale(.022,.095,.045),j%2?0xc18a50:0xc97c5b,-1.71,1.43,z,Math.PI/4);
            }else{
              for(let k=0;k<3;k++) trim.put(new THREE.BoxGeometry(.025,.18,.022),color.cream,-1.71,1.43,z,k*Math.PI/3);
            }
          }
          const flag=new THREE.Group();flag.name='seungbong-season-'+season;flag.add(trim.finish(this.material));
          flag.visible=false;root.add(flag);this.flags.set(season,flag);
        }
        if(this.noteIndicator){
          this.noteIndicator.position.set(.30,base+.875,0);this.noteIndicator.visible=false;root.add(this.noteIndicator);
        }
        break;
      }
      case 'workshop':{
        // Full eastern booth: west-facing, waist-height counter in W's reach.
        // The surveyed foundation is fitted to the existing slope; it is
        // explicitly a prop, not a new walking surface.
        const full=f.width===3.6&&f.depth===4.8,floor=full?.085:0;
        if(full){
          for(const x of [-f.width/2+.20,0,f.width/2-.20])for(const z of [-f.depth/2+.22,0,f.depth/2-.22]){
            const ground=this.ground(f.x+x,f.z+z)-f.y;
            const bottom=Math.min(-.02,ground-.07),height=-bottom;
            s.box(.23,height,.23,x,bottom+height/2,z,color.stone);
            s.box(.30,.09,.30,x,ground-.005,z,color.stone);
          }
          const planks=Math.ceil(f.depth/.24),plank=f.depth/planks;
          for(let i=0;i<planks;i++)s.box(f.width,.085,plank-.009,0,.0425,-f.depth/2+(i+.5)*plank,i%3?color.wood:0xb98d62);
        }
        for(const x of [-f.width/2+.15,f.width/2-.15])for(const sign of [-1,1])
          s.box(.14,2.37,.14,x,floor+1.185,sign*(f.depth/2-.16),color.darkWood);
        s.box(.10,2.25,f.depth-.31,f.width/2-.11,floor+1.15,0,color.wood);
        for(let z=-f.depth/2+.35;z<f.depth/2-.22;z+=.32)s.box(.018,2.07,.019,f.width/2-.18,floor+1.09,z,color.darkWood);
        // Deep blue standing-seam canopy, including west fascia and beam.
        s.box(f.width,.11,f.depth,0,floor+2.44,0,color.navy);
        for(const x of [-f.width/2+.06,f.width/2-.06])s.box(.12,.18,f.depth,x,floor+2.33,0,color.navy);
        for(const z of [-f.depth/2+.07,f.depth/2-.07])s.box(f.width-.15,.19,.08,0,floor+2.33,z,color.navy);
        for(let z=-f.depth/2+.18;z<f.depth/2-.12;z+=.36)s.box(f.width-.10,.024,.024,0,floor+2.508,z,color.clothLight);
        const cx=full?-f.width/2+.53:0,span=full?2.55:1.55,run=full?.86:1.6;
        for(const x of [cx-run/2+.12,cx+run/2-.12])for(const z of [-span/2+.12,span/2-.12])
          s.box(.09,.83,.09,x,floor+.415,z,color.darkWood);
        s.box(run,.09,span,cx,floor+.85,0,color.wood);
        s.box(run-.06,.15,span-.10,cx,floor+.745,0,color.darkWood);
        for(let i=0;i<3;i++){
          const z=(i-1)*(full?.67:.42),c=[color.wood,color.sea,color.pine][i];
          s.box(.38,.045,.30,cx,floor+.92,z,color.cream);
          s.put(new THREE.CylinderGeometry(.055,.085,.115,10),0xc5aa69,cx,floor+1.025,z);
          s.tube(.035,.16,cx,floor+1.15,z,c);
        }
        // The original low-detail counter-side chime remains available if
        // either production half fails or the camera is outside detail LOD.
        for(let i=0;i<3;i++)s.tube(.018,.21+i*.022,cx+(i-1)*.058,floor+2.065-i*.011,-span/2+.33,color.cream);
        s.ring(.063,.009,cx,floor+2.36,-span/2+.33,color.wood);
        for(let i=0;i<4;i++)s.box(.04,.27,.045,f.width/2-.19,floor+1.5+i%2*.15,(i-1.5)*.29,color.iron);
        if(full){
          const back=f.width/2-.42;
          s.box(.43,.09,f.depth-.52,back,floor+.75,0,color.darkWood);
          s.box(.43,.08,f.depth-.52,back,floor+1.35,0,color.wood);
          for(const z of [-1.55,1.55])s.box(.39,.69,.55,back,floor+.35,z,color.navy);
          for(let i=0;i<6;i++)s.box(.30,.11,.24,back,floor+1.45,(i-2.5)*.47,i%2?color.cream:color.sea);
        }
        break;
      }
      case 'bench':case 'forestBench':case 'sunsetBench':this.bench(s);break;
      case 'rockingChair':{
        const rocker=new THREE.Group();rocker.name='ChairPivot';rocker.position.set(0,seatSurface(f).pivotY,0);
        const chair=new ShapeBatch();
        for(const x of [-.31,.31]){
          for(let k=0;k<10;k++){const z=(k-4.5)*.075,y=.065+.05*(z/.36)**2;chair.box(.072,.07,.084,x,y,z,color.darkWood);}
          for(const z of [-.25,.25])chair.box(.065,.28,.065,x,.19,z,color.darkWood);
          chair.box(.07,.07,.58,x,.58,0,color.wood);
          chair.put(new THREE.BoxGeometry(.065,.58,.065),color.darkWood,x,.55,-.25,-.13);
        }
        for(let k=0;k<4;k++)chair.box(.67,.075,.12,0,.325,(k-1.5)*.12,color.wood);
        for(let k=0;k<4;k++)chair.box(.63,.115,.06,0,.50+k*.102,-.275-k*.012,color.wood);
        rocker.add(chair.finish(this.material));root.add(rocker);this.movingSeats.set('rockingChair',rocker);break;
      }
      case 'swing':{
        for(const x of [-1.20,1.20])for(const z of [-.93,.93]){
          s.put(new THREE.BoxGeometry(.11,2.38,.10),color.darkWood,x,1.13,z*.52,z>0?-.40:.40);
          s.box(.20,.11,.18,x,.055,z,color.stone);
        }
        for(const x of [-1.20,1.20])s.box(.10,.10,1.55,x,.47,0,color.darkWood);
        s.box(2.65,.13,.14,0,2.26,0,color.darkWood);
        const seat=new THREE.Group();seat.name='SwingPivot';seat.position.set(0,seatSurface(f).pivotY,0);
        const moving=new ShapeBatch();
        for(const x of [-.39,.39])moving.tube(.016,1.8,x,-.90,0,color.cream);
        moving.box(.91,.075,.37,0,-1.8,0,color.wood);
        moving.box(.82,.05,.34,0,-1.85,0,color.darkWood);
        seat.add(moving.finish(this.material));root.add(seat);this.movingSeats.set('swing',seat);break;
      }
      case 'returnSign':case 'waitingSign':{
        s.box(.10,1.18,.10,0,.59,0,color.darkWood);
        s.box(.80,.35,.12,0,1.32,0,color.navy);
        s.ring(.115,.028,-.24,1.32,.075,color.return);
        s.ring(.115,.01,-.24,1.32,.105,color.cream);
        // No hard-coded directional arrow; active berth information belongs to HUD.
        this.addSignText(root);
        break;
      }
    }
    const staticMesh=s.finish(this.material);if(staticMesh.geometry.attributes.position?.count)root.add(staticMesh);else staticMesh.geometry.dispose();
    registerFixtureProduction(this.production,root,f,staticMesh,{hems:this.hems,flags:this.flags,ground:this.ground});
    registerSeatProduction(this.production,root,f,staticMesh,this.movingSeats.get(f.id as SeatId),this.ground);
    this.addChunk(root,root.position.clone());
  }
  private addSignText(root:THREE.Group):void{
    if(typeof document==='undefined')return;
    const c=document.createElement('canvas');c.width=256;c.height=112;
    const g=c.getContext('2d');if(!g)return;
    g.fillStyle='#244554';g.fillRect(0,0,256,112);g.fillStyle='#fff0cf';
    g.font='bold 60px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(SEUNGBONG_RENDER_SCENE_T.render_scene_001,128,56);
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide});
    const geo=new THREE.PlaneGeometry(.48,.26),m=new THREE.Mesh(geo,mat);
    m.position.set(.10,1.32,.066);root.add(m);
    this.extra.add(tex);this.extra.add(mat);this.extra.add(geo);
  }
  /** Replace only the postcard texture; keep original weave and embroidery visible. */
  setPostcard(canvas:HTMLCanvasElement|null):void{
    if(this.dead||!this.postcardPlane)return;
    this.postcardTexture?.dispose();this.postcardTexture=null;
    if(canvas){
      this.postcardTexture=new THREE.CanvasTexture(canvas);
      this.postcardTexture.colorSpace=THREE.SRGBColorSpace;
      this.postcardTexture.minFilter=THREE.LinearFilter;
      this.postcardTexture.generateMipmaps=false;
    }
    this.postcardPlane.material.map=this.postcardTexture;
    this.postcardPlane.material.needsUpdate=true;
    this.postcardPlane.visible=!!canvas;
  }
  /** Numeric visual counterpart for silent playback. */
  setSeaPct(pct:number):void{
    if(!this.stitch)return;
    const p=Number.isFinite(pct)?Math.max(0,Math.min(100,Math.round(pct))):50;
    const count=Math.round(p/10);if(count===this.lastSeaPct)return;this.lastSeaPct=count;
    this.clearBatch(this.stitch);
    const s=new ShapeBatch();
    for(let i=0;i<10;i++){
      const x=(i-4.5)*.36;
      if(i<count){
        for(let j=0;j<5;j++)s.blob(.037,.012,.012,x+(j-2)*.047,Math.sin(j*1.48)*.022,0,color.cream);
      }else{
        s.box(.025,.10,.017,x,0,0,color.cream);
        for(const sign of [-1,1])s.put(new THREE.BoxGeometry(.018,.078,.016),color.cream,x+sign*.027,.008,0,0,0,-sign*.59);
      }
    }
    this.stitch.add(s.finish(this.material));
  }
  /** Completed reply's stitch persists as a static motif in reduced-motion mode. */
  setReplied(replied:boolean):void{
    if(!this.embroidery||this.lastReplied===replied)return;this.lastReplied=replied;
    this.clearBatch(this.embroidery);
    if(!replied)return;
    const s=new ShapeBatch();for(let i=0;i<40;i++)s.blob(.038,.011,.012,(i-19.5)*.075,Math.sin(i*.45)*.025,0,color.cream);
    this.embroidery.add(s.finish(this.material));
  }
  setNote(note:number|null):void{
    if(!this.noteIndicator)return;
    if(note===this.lastNote)return;
    this.lastNote=note;
    const idx=note===null?-1:NOTE_MIDIS.indexOf(note as typeof NOTE_MIDIS[number]);
    this.noteIndicator.visible=idx>=0;if(idx>=0)this.noteIndicator.position.z=(idx-4)*.18;
  }
  private clearBatch(g:THREE.Group):void{
    for(const ch of [...g.children]){ch.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});g.remove(ch);}
  }
  setSeason(season:NonNullable<SeungbongSceneOptions['season']>):void{
    if(this.lastSeason===season)return;this.lastSeason=season;
    for(const [key,flag] of this.flags)flag.visible=key===season;
  }
  /** Update does not mutate the clock, movement or accessibility settings. */
  update(camera:THREE.Vector3,opts:SeungbongSceneOptions={}):void{
    if(this.dead)return;
    if(Number.isFinite(opts.elapsed))this.elapsed=opts.elapsed!;
    for(const c of this.chunks){
      const distance=c.center.distanceTo(camera);
      c.group.visible=distance<c.range+(c.group.visible?5:0);
    }
    for(const h of this.hems)h.rotation.x=opts.calm?0:Math.sin(this.elapsed*1.6)*.12;
    for(const [id,seat] of this.movingSeats)seat.rotation.x=opts.calm?0:opts.seatAngles?.[id]??0;
    if(opts.season!==undefined)this.setSeason(opts.season);
    if(opts.seaPct!==undefined)this.setSeaPct(opts.seaPct);
    if(opts.replied!==undefined)this.setReplied(opts.replied);
    if(opts.note!==undefined)this.setNote(opts.note);
    this.updateShoreFoam(opts.waterLevel,camera.y);
    this.production.update(camera,{elapsed:this.elapsed,calm:!!opts.calm,wind:!!opts.wind});
  }
  dispose():void{
    if(this.dead)return;this.dead=true;
    this.production.dispose();
    this.postcardTexture?.dispose();this.postcardTexture=null;
    this.group.traverse(o=>{if(o instanceof THREE.Mesh)this.extra.add(o.geometry);});
    this.extra.forEach(r=>r.dispose());this.extra.clear();
    this.group.removeFromParent();this.group.clear();this.chunks.length=0;this.hems.length=0;this.movingSeats.clear();this.flags.clear();
  }
}
