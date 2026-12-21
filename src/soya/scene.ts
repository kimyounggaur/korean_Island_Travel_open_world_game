import { SOYA_T_TEXT } from '../ui/texts';
import * as THREE from 'three';
import type { SoyaLayout, SoyaPoint } from './layout';
import { type SoyaGround, type SoyaEcology, type Bird, type Track, type Subject, type Creature } from './ecology';

const C={wood:0x98765b,beam:0x634832,cream:0xfff5da,sky:0x81c9d8,ink:0x183e44,green:0x547565,teal:0x57928b,gray:0x8c958b,sand:0xd8bd8a};
type Group=THREE.Group;
type V=[number,number,number];
const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
interface BirdRig { root:Group; body:Group; head:Group; wings:[Group,Group]; feet:[Group,Group]; legs:[THREE.Mesh,THREE.Mesh]; }
interface ResidentRig {root:Group;head:Group;arms:[Group,Group];id:string;position:SoyaPoint;target:SoyaPoint;path:SoyaPoint[];index:number;}
interface LifeRig {root:Group; parts:Group[]; subject:Subject; bird?:BirdRig;}

export class SoyaScene {
  readonly root=new THREE.Group();
  private readonly staticThings=new THREE.Group();
  private readonly mat=new Map<number,THREE.MeshStandardMaterial>();
  private readonly trackMat=new Map<number,THREE.MeshBasicMaterial>();
  private readonly geos=new Set<THREE.BufferGeometry>();
  private readonly textures=new Set<THREE.Texture>();
  private readonly bird:BirdRig;
  private readonly life=new Map<string,LifeRig>();
  private readonly trackRigs=new Map<string,Group>();
  private residents:ResidentRig[]=[];
  private time=0;
  private lastSeason:string|undefined;
  private pineNeedles:THREE.Mesh[]=[];
  private boardSheets:THREE.Mesh[]=[];
  private boardTexture:THREE.Texture|null=null;
  constructor(private readonly ground:SoyaGround, private readonly layout:SoyaLayout){
    this.root.name='sy-remaster';this.root.add(this.staticThings);
    this.buildPaths();this.buildFacilities();
    this.bird=this.makeBird('shorebird');this.root.add(this.bird.root);
    this.buildResidents();
  }
  private material(color:number):THREE.MeshStandardMaterial{
    let m=this.mat.get(color);
    if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.86,metalness:0,flatShading:true});this.mat.set(color,m);}return m;
  }
  private mesh(parent:THREE.Object3D,g:THREE.BufferGeometry,c:number,position:V):THREE.Mesh{
    this.geos.add(g);const mesh=new THREE.Mesh(g,this.material(c));mesh.position.set(...position);mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  private box(parent:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,c:number):THREE.Mesh{
    return this.mesh(parent,new THREE.BoxGeometry(w,h,d),c,[x,y,z]);
  }
  private sphere(parent:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,c:number,segments=12):THREE.Mesh{
    const m=this.mesh(parent,new THREE.SphereGeometry(1,segments,Math.max(4,Math.round(segments/2))),c,[x,y,z]);m.scale.set(w,h,d);return m;
  }
  private cone(parent:THREE.Object3D,r1:number,r2:number,h:number,x:number,y:number,z:number,c:number,n=8):THREE.Mesh{
    return this.mesh(parent,new THREE.CylinderGeometry(r1,r2,h,n),c,[x,y,z]);
  }
  private group(parent:THREE.Object3D,x=0,y=0,z=0):Group{
    const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  private beam(parent:THREE.Object3D,a:V,b:V,radius:number,c:number):THREE.Mesh{
    const aa=v(...a),bb=v(...b),d=bb.clone().sub(aa);const m=this.cone(parent,radius,radius,Math.max(.001,d.length()),0,0,0,c,6);
    m.position.copy(aa.add(bb).multiplyScalar(.5));m.quaternion.setFromUnitVectors(v(0,1,0),d.normalize());return m;
  }
  private place(x:number,z:number,margin=.1):Group|null{
    const y=this.ground(x,z);
    if(!Number.isFinite(y)||y<4.03+margin)return null;
    return this.group(this.staticThings,x,y,z);
  }
  /** Terrain-conforming surfaces. No extra support or collision is implied. */
  private buildPaths():void{
    for(const route of this.layout.routes){
      for(let k=1;k<route.points.length;k++){
        const a=route.points[k-1],b=route.points[k],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
        if(!len)continue;
        const n=Math.ceil(len/.45),w=Math.min(route.width,2.4)/2;
        const nx=-dz/len*w,nz=dx/len*w;
        const pos:number[]=[],idx:number[]=[];
        for(let i=0;i<=n;i++){
          const t=i/n;
          for(const s of [-1,1]){
            const x=a.x+dx*t+nx*s,z=a.z+dz*t+nz*s;
            pos.push(x,this.ground(x,z)+.025,z);
          }
          if(i>0){const a=(i-1)*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
        const m=this.mesh(this.staticThings,g,route.surface==='wood'?0xb69a72:route.surface==='trail'?0xa8a387:route.surface==='sand'?0xd8c5a0:0xb4b8aa,[0,0,0]);m.material=this.material(route.surface==='trail'?0xa8a387:route.surface==='sand'?0xd8c5a0:0xb4a795);
        (m.material as THREE.Material).side=THREE.DoubleSide;
      }
    }
  }
  private sign(g:Group,label:string,x=0,z=0,yaw=0):void{
    const s=this.group(g,x,0,z);s.rotation.y=yaw;
    this.box(s,.12,1.35,.12,0,.675,0,C.beam);
    const p=this.box(s,1.20,.42,.09,0,1.16,0,C.cream);
    if(typeof document!=='undefined'){
      const c=document.createElement('canvas');c.width=512;c.height=180;const ctx=c.getContext('2d');
      if(ctx){ctx.fillStyle='#fff5da';ctx.fillRect(0,0,512,180);ctx.strokeStyle='#98765b';ctx.lineWidth=8;ctx.strokeRect(10,10,492,160);ctx.font='bold 44px sans-serif';ctx.fillStyle='#183e44';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,90,455);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;this.textures.add(t);
        p.material=new THREE.MeshStandardMaterial({map:t,roughness:.9});}
    }
  }
  private bench(g:Group,x=0,z=0):void{
    const p=this.group(g,x,0,z);
    for(const a of [-.58,.58]){this.box(p,.12,.48,.36,a,.24,0,C.beam);this.box(p,.1,.55,.1,a,.64,-.19,C.beam);}
    for(let i=0;i<4;i++)this.box(p,1.6,.075,.102,0,.47,(i-1.5)*.11,C.wood);
    for(let i=0;i<2;i++)this.box(p,1.6,.14,.08,0,.76+i*.18,-.2,C.wood);
  }
  private board(g:Group,x:number,z:number):void{
    const p=this.group(g,x,0,z);
    for(const a of [-.64,.64])this.box(p,.12,1.7,.13,a,.85,0,C.beam);
    this.box(p,1.45,.95,.12,0,1.15,0,C.wood);
    this.box(p,1.28,.76,.055,0,1.15,.085,C.cream);
    for(const a of [-.42,0,.42]){
      const m=this.box(p,.34,.47,.025,a,1.15,.13,0xf6edd4);
      this.boardSheets.push(m);
      for(let i=0;i<3;i++)this.beam(p,[a,.99,.151],[a+(i-1)*.075,1.10,.151],.009,C.ink);
    }
  }
  private awning(g:Group):void{
    for(const x of [-1.46,1.46]) for(const z of [-.9,.9])this.box(g,.11,2.25,.11,x,1.125,z,C.wood);
    for(let i=0;i<8;i++){
      const x=(i-3.5)*.4;
      const a=this.box(g,.42,.065,2.23,x,2.25,0,i%2?0xabdce3:C.sky); a.rotation.x=-.11;
      this.box(g,.405,.22,.045,x,2.20,1.1,i%2?0xabdce3:C.sky);
    }
    this.bench(g,0,-.48);
    this.beam(g,[1.45,2.30,-.90],[1.45,3.14,-.90],.024,C.beam);
    const flag=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([1.45,3.14,-.90,2.1,2.98,-.90,1.45,2.82,-.90],3));flag.computeVertexNormals();(this.mesh(g,flag,C.cream,[0,0,0]).material as THREE.Material).side=THREE.DoubleSide;
  }
  private research(g:Group):void{
    // Small exterior window / research shelf first, not an unverified walkable interior.
    this.box(g,2.95,2.45,.24,0,1.225,0,C.wood);
    this.box(g,2.75,1.85,.25,0,1.22,.12,C.cream);
    this.box(g,1.82,1.10,.075,0,1.57,.272,0x82b5b9);
    for(const a of [-.94,0,.94])this.box(g,.055,1.18,.065,a,1.55,.33,C.wood);
    this.box(g,2.25,.14,.58,0,.97,.34,C.beam);
    this.box(g,3.25,.13,1.22,0,2.48,.04,C.green);
    for(let i=0;i<3;i++)this.box(g,.23,.04,.33,-.68+i*.3,1.065,.40,C.cream);
    this.sign(g,SOYA_T_TEXT.controller_049,0,.38,Math.PI);
    this.board(g,2.2,.25);
  }
  private pine(g:Group,h:number):void{
    this.cone(g,.10,.21,h*.84,0,h*.42,0,C.beam,7);
    for(let i=0;i<3;i++){
      const b=this.mesh(g,new THREE.ConeGeometry(.8-i*.16,h*.43,8),C.green,[0,h*(.56+i*.16),0]);
      b.scale.z=1.2;this.pineNeedles.push(b);
    }
  }
  private buildFacilities():void{
    const p=this.layout.points;
    // Keep the two fixed D→F/B sightlines west of D and the 1.6 m main loop clear.
    const awning=this.place(p.T.x-3.4,p.T.z+.2);if(awning){this.awning(awning);this.sign(awning,SOYA_T_TEXT.scene_001,0,-1.3);}
    const junction=this.place(p.V.x,p.V.z-3.2);if(junction){this.sign(junction,SOYA_T_TEXT.scene_002);this.sign(junction,SOYA_T_TEXT.scene_003,1.65,0,.2);}
    const shop=this.place(p.V.x+1,p.V.z+4);if(shop){this.box(shop,2.4,1.02,1.25,0,.51,0,C.wood);this.box(shop,2.54,.10,1.39,0,1.05,0,C.cream);this.sign(shop,SOYA_T_TEXT.scene_004,0,-.65);for(let i=0;i<3;i++)this.box(shop,.24,.23,.27,-.6+i*.6,1.22,0,[C.sky,C.green,C.cream][i]);}
    const lab=this.place(p.L.x+1.0,p.L.z-4.0);if(lab)this.research(lab);
    const deck=this.place(p.D.x+2.3,p.D.z-1.0);if(deck){this.sign(deck,SOYA_T_TEXT.scene_005,.6,-.6);this.board(deck,1.15,.28);this.bench(deck,.4,-1.45);}
    const telescope=this.place(p.D.x+1.8,p.D.z+1.1);
    if(telescope){this.cone(telescope,.12,.16,1.05,0,.525,0,C.ink);for(const z of [-.23,.23])this.box(telescope,.18,.13,.68,0,1.12,z,C.sky);this.cone(telescope,.13,.13,.49,0,1.13,0,C.ink).rotation.x=Math.PI/2;}
    const marker=this.place(p.P.x-2.4,p.P.z+.4);if(marker){this.sign(marker,SOYA_T_TEXT.scene_006);this.box(marker,.14,.90,.19,.79,.45,0,C.wood);for(let j=0;j<6;j++)this.box(marker,.3,.025,.03,.88,.12+j*.13,.1,C.cream);}
    if(p.A){const a=this.place(p.A.x+1.7,p.A.z);if(a){this.sign(a,SOYA_T_TEXT.scene_007);for(let j=0;j<3;j++)this.sphere(a,.08,.02,.08,-.5+j*.32,0,-.4,0x988064,8);}}
    if(p.W){const w=this.place(p.W.x+2.4,p.W.z);if(w){this.sign(w,SOYA_T_TEXT.scene_008);for(let i=0;i<3;i++){const tree=this.place(p.W.x+3.5+i*1.9,p.W.z+1.8+i*.8);if(tree)this.pine(tree,2.9+i*.25);}}}
    if(p.K){const k=this.place(p.K.x+2.4,p.K.z);if(k){this.sign(k,SOYA_T_TEXT.scene_009);this.bench(k,0,-1.1);}}
    if(p.C){const c=this.place(p.C.x+3.2,p.C.z);if(c)this.sign(c,SOYA_T_TEXT.scene_010);}
    if(p.S){const s=this.place(p.S.x+2.2,p.S.z);if(s){this.sign(s,SOYA_T_TEXT.scene_011);this.beam(s,[-.5,0,.3],[0,.9,0],.028,C.ink);this.beam(s,[.5,0,.3],[0,.9,0],.028,C.ink);this.beam(s,[0,0,-.4],[0,.9,0],.028,C.ink);}}
  }
  private makeBird(subject:'shorebird'|'gull'|'heron'):BirdRig{
    const root=new THREE.Group(),body=this.group(root), head=this.group(body,0,.23,.072);
    const shore=subject==='shorebird',heron=subject==='heron';
    const feather=shore?0xe6e2d5:heron?0x9caeb1:0xf1f0e7,back=shore?0x847969:heron?0x738b92:0xa4aeb3;
    this.sphere(body,.079,.091,.142,0,.159,-.018,feather);
    this.sphere(body,.075,.048,.12,0,.203,-.03,back);
    const tail=this.mesh(body,new THREE.ConeGeometry(.045,.13,5),back,[0,.162,-.14]);tail.rotation.x=-Math.PI/2;
    this.sphere(head,.057,.052,.055,0,.018,.018,feather);
    this.sphere(head,.055,.033,.052,0,.038,.013,back);
    for(const s of [-1,1]){
      this.sphere(head,.012,.014,.014,s*.045,.025,.036,0xfff5da,10);
      this.sphere(head,.009,.010,.010,s*.052,.025,.037,0x182b2b,8);
    }
    const beak=this.mesh(head,new THREE.ConeGeometry(.016,heron?.12:.064,5),shore?0x433c30:0xd5a24b,[0,.006,.093]);beak.rotation.x=Math.PI/2;
    const wings=([-1,1] as const).map(s=>{
      const w=this.group(body,s*.065,.18,.01);
      this.sphere(w,.045,.035,.128,s*.022,.005,-.028,back);
      this.sphere(w,.06,.022,.089,s*.037,-.008,-.04,back);
      this.sphere(w,.025,.02,.054,s*.068,-.006,-.087,0x4e6469);
      return w;
    }) as [Group,Group];
    const feet=([-1,1] as const).map(s=>{
      const f=this.group(root,s*.04,.008,0);
      for(const n of [-1,0,1])this.beam(f,[0,0,0],[n*.022,0,.045],.004,0x856c43);
      this.beam(f,[0,0,0],[0,0,-.018],.0035,0x856c43);return f;
    }) as [Group,Group];
    const legs=([-1,1] as const).map(s=>this.beam(root,[s*.04,.11,0],[s*.04,.01,0],.006,0x88734b)) as [THREE.Mesh,THREE.Mesh];
    const scale=shore?1:heron?2.65:1.65;root.scale.setScalar(scale);return {root,body,head,wings,feet,legs};
  }
  private setLeg(m:THREE.Mesh,a:THREE.Vector3,b:THREE.Vector3):void{
    const d=b.clone().sub(a);m.position.copy(a.clone().add(b).multiplyScalar(.5));m.quaternion.setFromUnitVectors(v(0,1,0),d.clone().normalize());
    const h=(m.geometry as THREE.CylinderGeometry).parameters.height;m.scale.y=Math.max(.001,d.length()/h);
  }
  private poseBird(r:BirdRig,b:Readonly<Bird>|Creature,tracks:readonly Track[],reduced:boolean):void{
    r.root.visible=b.visible;
    if(!b.visible)return;
    r.root.position.set(b.x,b.y,b.z);r.root.rotation.y=b.yaw;
    const phase=b.phase,fly=['glide','fly','spread'].includes(b.action);
    r.body.position.y=fly?.045:reduced?0:Math.sin(phase*8)*.006;
    r.head.rotation.x=b.action==='peck'?.56:b.action==='preen'?.65:b.action==='look'?-.19:0;
    r.head.rotation.y=b.action==='preen'?.85:b.action==='look'?Math.sin(phase*1.8)*.25:0;
    for(let i=0;i<2;i++){
      const s=i===0?-1:1;
      r.wings[i].rotation.z=fly?s*(.85+(reduced?0:Math.sin(phase*10)*.45)):s*.08;
      const foot=r.feet[i];const walk=['step3','retreat'].includes(b.action);
      const contact=tracks.slice().reverse().find(p=>!p.flooded&&p.side===s&&Math.hypot(p.x-b.x,p.z-b.z)<.33);
      let fx=s*.04,fz=0,fy=.008;
      if(contact&&walk){
        const dx=contact.x-b.x,dz=contact.z-b.z;
        fx=Math.cos(b.yaw)*dx-Math.sin(b.yaw)*dz;fz=Math.sin(b.yaw)*dx+Math.cos(b.yaw)*dz;fy=contact.y-b.y+.005;
      }
      if(walk&&!reduced&&'support' in b&&b.support!==s){fz+=Math.sin(phase*10)*.034;fy+=.028*Math.abs(Math.sin(phase*10));}
      if((b.action==='lift'&&s===1)||fly){fy+=.048;fz-=.025;}
      foot.position.set(fx,fy,fz);this.setLeg(r.legs[i],v(s*.042,.111,0),foot.position);
    }
  }
  private makeLife(c:Creature):LifeRig{
    if(c.subject==='gull'||c.subject==='heron'){const bird=this.makeBird(c.subject);return {root:bird.root,bird,subject:c.subject,parts:[]};}
    const root=new THREE.Group(),parts:Group[]=[],subject=c.subject;
    if(subject==='crab'||subject==='hermit'){
      const crab=subject==='crab';
      this.sphere(root,.115,.041,.084,0,.067,0,crab?0xbb664b:0xb3855f);
      for(const s of [-1,1])for(let i=0;i<4;i++){const leg=this.group(root,s*.08,.05,-.07+i*.045);this.beam(leg,[0,0,0],[s*.095,-.025,.033],.009,0x8f6246);parts.push(leg);}
      for(const s of [-1,1])this.sphere(root,.04,.023,.035,s*.135,.056,.073,0xd17e50,8);
      if(!crab){const shell=this.group(root,0,.10,-.035);this.sphere(shell,.10,.09,.098,0,0,0,0xe9c99b);for(let i=0;i<4;i++)this.sphere(shell,.10-i*.021,.076-i*.014,.08-i*.014,0,.015+i*.014,-.017-i*.006,0xc89f75,10);parts.push(shell);}
    }else if(subject==='starfish'){
      this.sphere(root,.075,.024,.075,0,.025,0,0xcb875c);
      for(let i=0;i<5;i++){
        const arm=this.group(root,0,.025,0);arm.rotation.y=i*Math.PI*2/5;
        const a=this.mesh(arm,new THREE.ConeGeometry(.041,.14,5),0xcc835b,[0,0,.105]);a.rotation.x=Math.PI/2;parts.push(arm);
      }
    }else if(subject==='shoal'){
      for(let i=0;i<5;i++){const f=this.group(root,(i%3-1)*.13,0,Math.floor(i/3)*.15-.075);this.sphere(f,.033,.039,.105,0,0,0,0x8faeb3);const tail=this.group(f,0,0,-.10);this.mesh(tail,new THREE.ConeGeometry(.035,.085,4),0x6d9196,[0,0,-.03]).rotation.x=Math.PI/2;parts.push(f);}
    }else if(subject==='butterfly'||subject==='dragonfly'){
      this.sphere(root,.015,.018,subject==='butterfly'?.06:.12,0,0,0,C.ink,8);
      for(const s of [-1,1]){
        const w=this.group(root,s*.014,0,0);this.sphere(w,.075,.006,.056,s*.056,0,-.005,subject==='butterfly'?0xd8a85b:0xc4e3df,8);
        if(subject==='dragonfly')this.sphere(w,.080,.005,.026,s*.068,0,-.060,0xbad4d3,8);parts.push(w);
      }
    }else if(subject==='wildflower'){
      const stem=this.group(root);this.beam(stem,[0,0,0],[0,.29,0],.009,0x637f51);
      for(let i=0;i<3;i++){const leaf=this.sphere(stem,.076,.01,.035,(i%2?1:-1)*.045,.10+i*.04,0,0x789f62,8);leaf.rotation.z=(i%2?1:-1)*.25;}
      for(let i=0;i<5;i++){const angle=i*2*Math.PI/5;this.sphere(stem,.026,.011,.027,Math.cos(angle)*.037,.30,Math.sin(angle)*.037,0xd7b7dd,8);}
      this.sphere(stem,.024,.018,.024,0,.303,0,0xe6ba64,8);parts.push(stem);
    }
    return {root,parts,subject};
  }
  private poseLife(r:LifeRig,c:Creature,reduced:boolean):void{
    if(r.bird){this.poseBird(r.bird,c,[],reduced);return;}
    r.root.visible=c.visible;r.root.position.set(c.x,c.y,c.z);r.root.rotation.y=c.yaw;
    if(!c.visible)return;
    const p=c.phase;
    if(r.subject==='butterfly'||r.subject==='dragonfly'){
      const f=r.subject==='butterfly'?14:34;r.parts.forEach((w,i)=>w.rotation.z=(i===0?-1:1)*(reduced?.16:Math.sin(p*f)*.85));
    }else if(r.subject==='wildflower')r.parts[0].rotation.z=reduced?0:Math.sin(p*1.7)*.09;
    else if(r.subject==='starfish')r.parts.forEach((a,i)=>a.rotation.x=reduced?0:Math.sin(p*.8+i)*.06);
    else if(r.subject==='shoal')r.parts.forEach((a,i)=>{
      a.rotation.y=reduced?0:Math.sin(p*2+i*.4)*.35;
      const pt=r.root.localToWorld(a.position.clone());a.visible=c.y-this.ground(pt.x,pt.z)>.1;
      const tail=a.children[1];if(tail)tail.rotation.y=reduced?0:Math.sin(p*10+i)*.35;
    });
    else {
      const shell=r.subject==='hermit';
      r.parts.forEach((a,i)=>{
        if(shell&&i===8){a.rotation.z=reduced?0:Math.sin(p*1.3)*.08;return;}
        a.rotation.y=c.action==='shell'?(.6*(i<4?1:-1)):reduced?0:Math.sin(p*8+i*Math.PI)*.22;
      });
    }
  }
  private buildResidents():void{
    const p=this.layout.points;
    const specs:[string,SoyaPoint|undefined,number][]=[['haneul',p.L,0x579b93],['iseul',p.W,0x769456],['sandeul',p.C,0x89a8ac],['byeolha',p.S,0x355a70]];
    for(const [id,point,color] of specs){
      if(!point)continue;
      const pos=this.validNear(point,1.9);if(!pos)continue;
      const root=new THREE.Group(),head=this.group(root,0,1.38,0);
      this.sphere(root,.24,.34,.14,0,.96,0,color);this.sphere(head,.16,.20,.16,0,0,0,0xe2b790);
      this.sphere(head,.175,.11,.169,0,.11,-.018,0x4c4139);
      for(const s of [-1,1])this.sphere(head,.017,.022,.013,s*.062,.022,.14,0x263a38,8);
      const arms=([-1,1] as const).map(s=>{const arm=this.group(root,s*.24,1.13,0);this.beam(arm,[0,0,0],[s*.05,-.32,.018],.075,color);this.sphere(arm,.064,.067,.063,s*.05,-.33,.018,0xe2b790);return arm;}) as [Group,Group];
      for(const s of [-1,1]){this.box(root,.125,.62,.14,s*.11,.40,0,0x586770);this.box(root,.145,.12,.24,s*.11,.06,.043,C.beam);}
      this.box(root,.18,.13,.035,0,.98,.148,C.cream);
      if(id==='iseul'){this.sphere(head,.25,.033,.25,0,.12,0,0x77945b);this.sphere(head,.17,.115,.17,0,.17,0,0x77945b);}
      if(id==='sandeul')this.box(root,.38,.42,.045,0,.82,.145,0xd6c8b3);
      root.position.set(pos.x,pos.y,pos.z);this.root.add(root);
      this.residents.push({root,head,arms,id,position:pos,target:pos,path:[],index:0});
    }
    // A single cat near the window, distinct from the butterfly entity.
    const cat=this.place(p.L.x+1.7,p.L.z-2.85);
    if(cat){cat.position.y+=.04;this.pet(cat,true);}
    if(p.C){const dog=this.place(p.C.x+2.1,p.C.z+.9);if(dog)this.pet(dog,false);}
  }
  private pet(g:Group,cat:boolean):void{
    this.sphere(g,.13,.15,.25,0,.18,0,cat?0xf1e6d1:0xc89963);
    this.sphere(g,.13,.12,.13,0,.27,.20,cat?0xeab97d:0xc89963);
    for(const s of [-1,1]){
      this.mesh(g,new THREE.ConeGeometry(.05,.12,3),cat?0x51463f:0x9e744a,[s*.09,.37,.2]);
      this.sphere(g,.015,.017,.014,s*.05,.29,.31,C.ink,8);
      for(const z of [-.13,.13])this.sphere(g,.045,.080,.055,s*.085,.08,z,0xfff5da,8);
    }
    const tail=this.beam(g,[0,.19,-.19],[.11,.30,-.40],.031,cat?0x4d4842:0xc99b63);tail.rotation.y=.2;
    if(cat)this.sphere(g,.086,.056,.11,.088,.24,-.015,0x504a43);
    else this.box(g,.16,.055,.025,0,.22,.30,C.sky);
  }
  private validNear(p:SoyaPoint,offset:number):SoyaPoint|null{
    for(const [dx,dz] of [[offset,0],[-offset,0],[0,-offset],[0,offset]]){
      const x=p.x+dx,z=p.z+dz,y=this.ground(x,z);
      if(y>4.15&&Number.isFinite(y))return {x,y,z};
    }
    return null;
  }
  private updateResidents(hour:number,dt:number,reduced:boolean):void{
    for(const r of this.residents){
      if(r.id==='haneul'){
        const want=hour>=10&&hour<17?'D':'L';
        const route=this.layout.routes.find(a=>a.from==='L'&&a.to==='D'||a.from==='D'&&a.to==='L');
        const dest=this.validNear(this.layout.points[want],2.0);
        if(dest&&Math.hypot(dest.x-r.target.x,dest.z-r.target.z)>.5&&route){
          const path=route.from===want?[...route.points].reverse():[...route.points];
          r.target=dest;r.path=[...path,dest].filter(p=>this.ground(p.x,p.z)>4.1);r.index=0;
        }
      }
      const dest=r.path[r.index];
      let walking=false;
      if(dest){
        const dx=dest.x-r.position.x,dz=dest.z-r.position.z,d=Math.hypot(dx,dz);
        if(d<=.06)r.index++;
        else{
          const step=Math.min(d,dt*.8);const x=r.position.x+dx/d*step,z=r.position.z+dz/d*step,y=this.ground(x,z);
          if(Number.isFinite(y)&&y>4.1){r.position={x,z,y};r.root.rotation.y=Math.atan2(dx,dz);walking=true;}
        }
      }
      r.root.position.set(r.position.x,r.position.y,r.position.z);
      const swing=reduced?0:walking?Math.sin(this.time*7)*.18:Math.sin(this.time*.9)*.035;
      r.arms[0].rotation.x=swing;r.arms[1].rotation.x=-swing;r.head.rotation.y=reduced?0:Math.sin(this.time*.8)*.04;
    }
  }
  /** Same displayed artifact on both physical boards. Null restores neutral paper. */
  setBoard(texture:THREE.Texture|null):void{
    this.boardTexture=texture;
    for(const sheet of this.boardSheets){
      if(sheet.material!==this.material(0xf6edd4))(sheet.material as THREE.Material).dispose();
      sheet.material=texture?new THREE.MeshStandardMaterial({map:texture,roughness:.9}):this.material(0xf6edd4);
    }
  }
  private makeTrack(p:Track):Group{
    const g=this.group(this.root,p.x,p.y,p.z);g.rotation.y=p.yaw;
    const n=new THREE.Vector3(this.ground(p.x-.035,p.z)-this.ground(p.x+.035,p.z),.07,this.ground(p.x,p.z-.035)-this.ground(p.x,p.z+.035)).normalize();
    g.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(v(0,1,0),n));
    for(const s of [-1,0,1]){
      const line=this.box(g,.009,.0025,.061,s*.012,0,.018,0x8d7053);line.rotation.y=s*.48;
    }
    const m=new THREE.MeshBasicMaterial({color:0x816c59,transparent:true,opacity:p.opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    this.trackMat.set(Number(p.id.split('-')[1]),m);
    g.traverse(ch=>{if(ch instanceof THREE.Mesh)ch.material=m;});
    return g;
  }
  get exhibitionTexture():THREE.Texture|null{return this.boardTexture;}
  update(ecology:SoyaEcology,hour:number,reducedMotion=false,dt=0,season='summer'):void{
    this.time+=Math.min(.25,Math.max(0,dt));
    this.poseBird(this.bird,ecology.bird,ecology.tracks,reducedMotion);
    const alive=new Set<string>();
    for(const c of ecology.life){
      alive.add(c.id);
      let r=this.life.get(c.id);if(!r){r=this.makeLife(c);this.root.add(r.root);this.life.set(c.id,r);}
      this.poseLife(r,c,reducedMotion);
    }
    for(const [id,r] of this.life)if(!alive.has(id))r.root.visible=false;
    const traces=new Set(ecology.tracks.map(p=>p.id));
    for(const p of ecology.tracks){
      let r=this.trackRigs.get(p.id);
      if(!r){r=this.makeTrack(p);this.trackRigs.set(p.id,r);}
      const m=this.trackMat.get(Number(p.id.split('-')[1]));if(m)m.opacity=p.opacity;
    }
    for(const [id,r] of this.trackRigs)if(!traces.has(id)){
      r.removeFromParent();r.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();this.geos.delete(o.geometry);}});
      const key=Number(id.split('-')[1]);this.trackMat.get(key)?.dispose();this.trackMat.delete(key);this.trackRigs.delete(id);
    }
    this.updateResidents(hour,Math.min(.25,dt),reducedMotion);
    if(season!==this.lastSeason){
      const colors:Record<string,number>={spring:0x71916e,summer:C.green,autumn:0xa79963,winter:0x678279};
      this.pineNeedles.forEach(m=>m.material=this.material(colors[season]??C.green));this.lastSeason=season;
    }
  }
  dispose():void{
    this.root.removeFromParent();
    const all=new Set<THREE.Material>();this.root.traverse(o=>{if(o instanceof THREE.Mesh){
      for(const m of Array.isArray(o.material)?o.material:[o.material])all.add(m);
    }});
    for(const m of this.mat.values())all.add(m);for(const m of this.trackMat.values())all.add(m);
    for(const g of this.geos)g.dispose();for(const m of all)m.dispose();for(const t of this.textures)t.dispose();
    this.root.clear();this.mat.clear();this.geos.clear();this.textures.clear();this.trackRigs.clear();this.trackMat.clear();this.life.clear();this.residents=[];
  }
}
