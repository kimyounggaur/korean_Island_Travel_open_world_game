import * as THREE from 'three';
import { hidesBaseMark, potPatternStrokes, type PotTravelPattern, type PatternPoint, type PotPatternStroke } from './travel-pattern';

export const POTTERY_FORMS = ['round', 'square', 'onggi', 'jar', 'vase', 'plate', 'bell', 'succulent', 'wall', 'cup'] as const;
export type PotteryForm = typeof POTTERY_FORMS[number];
export const POTTERY_GLAZES = ['earth', 'honey', 'teal', 'milk'] as const;
export type PotteryGlaze = typeof POTTERY_GLAZES[number];
export type PotterySurface = 'boatStand'|'garden'|'shelf'|'window'|'display'|'table'|'stand'|'wall'|'eaves'|'gardenHook';
const FORM_SURFACES:Record<PotteryForm,readonly PotterySurface[]>={
  round:['boatStand','garden','shelf'],square:['boatStand','window','garden'],
  onggi:['garden','shelf'],jar:['display','garden'],vase:['table','shelf'],
  plate:['stand','wall'],bell:['eaves','gardenHook'],succulent:['window','shelf'],
  wall:['wall'],cup:['table','shelf'],
};
export function potteryAllowsSurface(form:PotteryForm,surface:PotterySurface):boolean {
  return FORM_SURFACES[form].includes(surface);
}
export type PotteryMark = { motif: string; u: number; v: number };
export type Profile = [number, number][];
export interface PotteryDesign {
  form: PotteryForm;
  profileVersion: 1;
  glaze: PotteryGlaze;
  outerYRmm: Profile;
  innerYRmm: Profile;
  marks: PotteryMark[];
}
// Alias used by the persistence contract.
export type PotDesign = PotteryDesign;
export type PotForm = PotteryForm;
export { POTTERY_FORM_NAMES, POTTERY_GLAZE_NAMES } from '../data/mungap-names';
export const POTTERY_MOTIFS = ['wave', 'stone', 'comb', 'pine', 'rose', 'bird', 'wind', 'pebble', 'leaf', 'petal', 'sprout', 'pink-garland', 'comb-border', 'star-shade', 'three-leaves'] as const;
const MOTIFS: Record<PotteryForm, string> = {
  round: 'wave', square: 'stone', onggi: 'comb', jar: 'pine', vase: 'rose', plate: 'bird', bell: 'wind',
  succulent: 'pebble', wall: 'leaf', cup: 'petal',
};
const PROFILES: Record<PotteryForm, Profile> = {
  round: [[0,46],[20,57],[60,72],[100,70],[134,62],[140,65]],
  square: [[0,48],[20,55],[60,65],[100,67],[134,68],[140,68]],
  onggi: [[0,66],[22,81],[80,103],[135,88],[164,58],[172,64]],
  jar: [[0,92],[38,114],[145,143],[250,124],[310,82],[321,87]],
  vase: [[0,48],[22,66],[70,76],[120,44],[184,33],[190,43]],
  plate: [[0,74],[8,83],[14,105],[22,113],[28,115],[34,118]],
  bell: [[0,49],[15,61],[45,68],[83,51],[103,41],[111,42]],
  succulent: [[0,61],[14,72],[30,82],[51,84],[62,85],[69,87]],
  wall: [[0,49],[17,56],[52,71],[81,72],[103,68],[110,69]],
  cup: [[0,43],[15,51],[35,57],[70,58],[93,64],[100,65]],
};
const GLAZE_COLORS: Record<PotteryGlaze, [string, string, number]> = {
  earth: ['#A77553','#694333', .78], honey: ['#B87938','#713B1D',.29],
  teal: ['#397F78','#C9CBA4',.34], milk: ['#E4D9B8','#95744E',.45],
};

function interpolateRadius(profile: Profile, y: number): number {
  if (y <= profile[0][0]) return profile[0][1];
  for (let i=1; i<profile.length; i++) {
    if (y <= profile[i][0]) {
      const [y0,r0] = profile[i-1], [y1,r1] = profile[i];
      return r0+(r1-r0)*(y-y0)/(y1-y0);
    }
  }
  return profile[profile.length-1][1];
}

function innerFor(outer: Profile): Profile {
  // All six rings retained; the cavity begins eight mm above the base.
  const floor = outer[0][0] + 8;
  return outer.map(([y, r], i) => i === 0
    ? [floor, Math.floor(interpolateRadius(outer, floor) - 6)]
    : [i === 1 ? Math.max(y, floor+1) : y, r-6]);
}

export function defaultPotteryDesign(form: PotteryForm = 'round', glaze: PotteryGlaze = 'honey', motif: string | null = MOTIFS[form]): PotteryDesign {
  const outer = PROFILES[form].map(([y,r]) => [y,r] as [number,number]);
  const inner: Profile = form === 'round' ? [[8,44],[20,51],[60,66],[100,64],[134,56],[140,59]] : innerFor(outer);
  return { form, profileVersion: 1, glaze, outerYRmm: outer, innerYRmm: inner,
    marks: motif ? [{motif, u:.5, v:.61}] : [] };
}
export const defaultPotDesign = defaultPotteryDesign;

const inRange = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
function validProfile(p: unknown): p is Profile {
  return Array.isArray(p) && p.length === 6 && p.every((row,i) =>
    Array.isArray(row) && row.length===2 && inRange(row[0],0,500) && Number.isInteger(row[0]) &&
    inRange(row[1],1,500) && Number.isInteger(row[1]) && (i===0 || row[0]>p[i-1][0]));
}
/** The linear-wall minimum occurs at one of the unioned inner/outer ring heights. */
export function validatePotDesign(value: unknown): value is PotteryDesign {
  if (!value || typeof value !== 'object') return false;
  const d = value as Partial<PotteryDesign>;
  if (!POTTERY_FORMS.includes(d.form as PotteryForm) || d.profileVersion !== 1 || !POTTERY_GLAZES.includes(d.glaze as PotteryGlaze)) return false;
  if (!validProfile(d.outerYRmm) || !validProfile(d.innerYRmm)) return false;
  const out=d.outerYRmm, inside=d.innerYRmm;
  const maxR=Math.max(...out.map(p=>p[1]));
  if (out[0][0]!==0 || inside[0][0]<8 || out.at(-1)![0]!==inside.at(-1)![0] || out[0][1]<Math.ceil(.55*maxR)) return false;
  if (d.form==='round' && (!inRange(out[5][0],110,180)||!inRange(out[2][1],56,85)||!inRange(out[5][1],45,78))) return false;
  const ys=[...inside.map(p=>p[0]),...out.filter(p=>p[0]>=inside[0][0]).map(p=>p[0])];
  if (ys.some(y => interpolateRadius(out,y)-interpolateRadius(inside,y) < 5-1e-7)) return false;
  if (d.marks === undefined || !Array.isArray(d.marks) || d.marks.length > 3 || !d.marks.every(m =>
    !!m && typeof m === 'object' && typeof m.motif==='string' && POTTERY_MOTIFS.includes(m.motif as typeof POTTERY_MOTIFS[number]) && inRange(m.u,0,1) && inRange(m.v,0,1))) return false;
  return true;
}

/** Round wheel edit in mm; keep prior valid shape if not within editor bounds. */
export function adjustRoundPottery(previous: PotteryDesign, height: number, body: number, mouth: number): PotteryDesign {
  if (previous.form!=='round'||![height,body,mouth].every(Number.isFinite)) return previous;
  height=Math.round(height); body=Math.round(body); mouth=Math.round(mouth);
  if (!inRange(height,110,180)||!inRange(body,56,85)||!inRange(mouth,45,78)) return previous;
  const f=height/140;
  const outer: Profile = [[0,Math.max(46,Math.ceil(.55*Math.max(body,mouth)))],[Math.round(20*f),Math.round(57*body/72)],
    [Math.round(60*f),body],[Math.round(100*f),Math.round(70*body/72)],[Math.round(134*f),mouth-3],[height,mouth]];
  const design={...previous,outerYRmm:outer,innerYRmm:innerFor(outer)};
  return validatePotDesign(design)?design:previous;
}

/** Maps 120px of gesture on a 360px preview to the design's specified millimetres. */
export function potteryDragDelta(dx: number, dy: number, previewWidth=360) {
  const ratio=360/Math.max(1,previewWidth);
  return {radiusMm:Math.round(dx*ratio*24/120),heightMm:Math.round(-dy*ratio*40/120)};
}

export function addPotteryMark(design: PotteryDesign, mark: PotteryMark): PotteryDesign {
  if (design.marks.length>=3) return design;
  const next={...design, marks:[...design.marks,{...mark,u:((mark.u%1)+1)%1,v:Math.min(1,Math.max(0,mark.v))}]};
  return validatePotDesign(next)?next:design;
}

function contour(theta: number, radius: number, form: PotteryForm): [number,number] {
  const x=Math.cos(theta), z=Math.sin(theta);
  if (form==='square') return [radius*Math.sign(x)*Math.pow(Math.abs(x),.44),radius*Math.sign(z)*Math.pow(Math.abs(z),.44)];
  if (form==='wall') return [radius*x,radius*(z>0?z:z*.18)];
  return [radius*x,radius*z];
}

/** Closed, consistently wound ceramic wall with shared seam positions: 12n+2 vertices, 24n triangles. */
export function createPotteryGeometry(design: PotteryDesign, segments=48): THREE.BufferGeometry {
  if (!validatePotDesign(design)) throw new Error('Invalid pottery profile');
  if (!Number.isInteger(segments)||segments<8||segments>96) throw new Error('Invalid pottery segment count');
  const p: number[]=[], indices:number[]=[];
  const rings=[...design.outerYRmm,...[...design.innerYRmm].reverse()];
  for (const [y,r] of rings) for(let k=0;k<segments;k++) {
    const [x,z]=contour(k*2*Math.PI/segments,r/1000,design.form);
    p.push(x,y/1000,z);
  }
  const row=(ring:number,k:number)=>ring*segments+(k%segments);
  for(let i=0;i<rings.length-1;i++) for(let k=0;k<segments;k++) {
    const a=row(i,k), b=row(i,k+1), c=row(i+1,k), d=row(i+1,k+1);
    indices.push(a,c,b,b,c,d);
  }
  const outerCenter=p.length/3; p.push(0,rings[0][0]/1000,0);
  const innerCenter=p.length/3; p.push(0,rings.at(-1)![0]/1000,0);
  for (let k=0;k<segments;k++) indices.push(outerCenter,row(0,k),row(0,k+1),innerCenter,row(rings.length-1,k+1),row(rings.length-1,k));
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}

export function potterySoilHeight(design:PotteryDesign):number {
  return (design.outerYRmm.at(-1)![0]*.89)/1000;
}

export interface PotteryModelOptions {lod?:0|1|2;soil?:boolean;watered?:boolean;pattern?:PotTravelPattern|null;}
function renderMark(design:PotteryDesign, mark:PotteryMark, detail:number, color:string) {
  const points: THREE.Vector3[]=[];
  const yMax=design.outerYRmm.at(-1)![0];
  const n=detail===0?36:detail===1?16:8;
  for(let k=0;k<=n;k++) {
    const t=k/n, angle=(mark.u+(t-.5)*.16)*Math.PI*2;
    const motif=mark.motif;
    const ripple=motif==='wave' || motif==='wind' ? Math.sin(t*4*Math.PI)*.023 :
      motif==='comb'||motif==='pine'||motif==='stone' ? (Math.abs((t*4)%2-1)-.5)*.05 : Math.sin(t*Math.PI*2)*.044;
    const y=Math.max(.003,Math.min(yMax-2,(mark.v+ripple)*yMax));
    const r=interpolateRadius(design.outerYRmm,y)/1000+.0015;
    const [x,z]=contour(angle,r,design.form);
    points.push(new THREE.Vector3(x,y/1000,z));
  }
  const geom=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),n,Math.max(.00065,yMax/1000*.0045),detail===0?5:3,false);
  return new THREE.Mesh(geom,new THREE.MeshStandardMaterial({color,roughness:.85}));
}
/** Project a travel diagram back to its ceramic profile. Interpolate actual
 * rendered panel edges (including the rounded square corners) before offsetting
 * the mark, so it does not float off the shoulder or intersect the pottery. */
function travelSurface(design:PotteryDesign,point:PatternPoint,segments:number):THREE.Vector3 {
  const y=design.outerYRmm.at(-1)![0]*point.v;
  const r=interpolateRadius(design.outerYRmm,y)/1000+.0012;
  const f=(((1-point.u)%1)+1)%1*segments;
  const i=Math.floor(f),t=f-i;
  const a=contour(i*2*Math.PI/segments,r,design.form),b=contour((i+1)*2*Math.PI/segments,r,design.form);
  return new THREE.Vector3(a[0]+t*(b[0]-a[0]),y/1000,a[1]+t*(b[1]-a[1]));
}
function renderTravelStroke(design:PotteryDesign,stroke:PotPatternStroke,segments:number,detail:number,color:string):THREE.Mesh {
  const points:THREE.Vector3[]=[];
  // Insert points along each exact diagram segment. This approximates curved
  // ceramic surface without smoothing or changing the captured ridge peaks.
  for(let k=1;k<stroke.points.length;k++){
    const a=stroke.points[k-1],b=stroke.points[k],n=Math.max(1,Math.ceil(Math.max(Math.abs(a.u-b.u),Math.abs(a.v-b.v))*segments*2));
    for(let j=0;j<n;j++){
      const t=j/n;points.push(travelSurface(design,{u:a.u+t*(b.u-a.u),v:a.v+t*(b.v-a.v)},segments));
    }
  }
  points.push(travelSurface(design,stroke.points.at(-1)!,segments));
  // Rings are placed at every exact point (no spline resampling). The
  // front-facing centreline follows the rendered ceramic face.
  const rings=detail===0?5:3,positions:number[]=[],indices:number[]=[];
  const clean=points.filter((p,i)=>i===0||p.distanceToSquared(points[i-1])>1e-14);
  const radius=.0008;
  for(let i=0;i<clean.length;i++){
    const p=clean[i],tangent=new THREE.Vector3().subVectors(clean[Math.min(clean.length-1,i+1)],clean[Math.max(0,i-1)]).normalize();
    if(tangent.lengthSq()<1e-10)tangent.set(0,1,0);
    const radial=new THREE.Vector3(p.x,0,p.z).normalize();
    const side=new THREE.Vector3().crossVectors(radial,tangent).normalize();
    if(!side.lengthSq())side.set(-Math.sin(2*Math.PI*stroke.points[0].u),0,Math.cos(2*Math.PI*stroke.points[0].u));
    const up=new THREE.Vector3().crossVectors(tangent,side).normalize();
    for(let j=0;j<rings;j++){
      const a=j*2*Math.PI/rings,v=p.clone().addScaledVector(side,radius*Math.cos(a)).addScaledVector(up,radius*Math.sin(a));
      positions.push(v.x,v.y,v.z);
      if(i>0){const k=(j+1)%rings,prev=(i-1)*rings,curr=i*rings;indices.push(prev+j,curr+j,prev+k,curr+j,curr+k,prev+k);}
    }
  }
  const geom=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geom.setIndex(indices);geom.computeVertexNormals();
  const mesh=new THREE.Mesh(geom,new THREE.MeshStandardMaterial({color,roughness:.83,side:THREE.DoubleSide}));
  mesh.name='TravelPattern-'+stroke.kind;
  mesh.userData.diagram=stroke.points.map(p=>[p.u,p.v]);
  return mesh;
}
function soilDisk(design:PotteryDesign,segments:number,watered:boolean) {
  const y=potterySoilHeight(design), r=interpolateRadius(design.innerYRmm,y*1000)/1000;
  const p:number[]=[0,y,0], ix:number[]=[];
  for(let k=0;k<segments;k++) {
    const [x,z]=contour(2*Math.PI*k/segments,r,design.form); p.push(x,y,z);
    ix.push(0,1+((k+1)%segments),1+k);
  }
  const g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setIndex(ix);g.computeVertexNormals();
  const soil=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:watered?'#634633':'#9A694C',roughness:watered?.78:.97}));
  soil.name='Soil';return soil;
}

/** Model units are metres; root at the contact base. Persist the design, not this transient mesh. */
export function createPotteryModel(design:PotteryDesign=defaultPotteryDesign(),options:PotteryModelOptions={}):THREE.Group {
  if(!validatePotDesign(design)) throw new Error('Pottery sample cannot be rendered');
  const lod=options.lod??0, segments=[48,24,12][lod];
  const [glaze,mark,roughness]=GLAZE_COLORS[design.glaze];
  const mat=new THREE.MeshStandardMaterial({color:glaze,roughness,metalness:.025});
  const group=new THREE.Group();group.name=`Pottery-${design.form}`;
  const ceramic=new THREE.Mesh(createPotteryGeometry(design,segments),mat);ceramic.name='Ceramic'; ceramic.castShadow=lod===0;ceramic.receiveShadow=true;group.add(ceramic);
  if(options.soil)group.add(soilDisk(design,segments,options.watered===true));
  if(lod!==2){
    const strokes=potPatternStrokes(options.pattern);
    for(const imprint of design.marks)if(!hidesBaseMark(strokes,imprint))group.add(renderMark(design,imprint,lod,mark));
    for(const stroke of strokes)group.add(renderTravelStroke(design,stroke,segments,lod,mark));
  }
  if(design.form==='jar'&&!options.soil) {
    const top=design.outerYRmm.at(-1)!, lid=new THREE.Mesh(new THREE.CylinderGeometry(top[1]/1000*1.05,top[1]/1000*.9,.014,segments),mat);
    lid.position.y=top[0]/1000+.008;group.add(lid);
    const grip=new THREE.Mesh(new THREE.SphereGeometry(.02,Math.max(8,segments/2),5),mat);grip.position.y=lid.position.y+.016;grip.scale.y=.65;group.add(grip);
  }
  if(design.form==='cup') {
    const h=design.outerYRmm.at(-1)![0]/1000, r=design.outerYRmm[3][1]/1000;
    const handle=new THREE.Mesh(new THREE.TorusGeometry(h*.27,h*.055,6,12),mat);handle.position.set(r+h*.12,h*.55,0);group.add(handle);
  }
  if(design.form==='bell') {
    const clapper=new THREE.Mesh(new THREE.SphereGeometry(.010,8,4),mat);clapper.position.y=.015;group.add(clapper);
  }
  group.userData.soilHeight=potterySoilHeight(design);
  return group;
}
