/** Rebuild the game A010 board in metres, +Y up and +Z reading side. */
import { writeFile } from 'node:fs/promises';
const limits = [1200,320,72];
const clamp = (value) => Math.max(0, Math.min(1, value));
const toLinear = (v) => v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
const subtract = (a, b) => a.map((n, i) => n - b[i]);

class Model {
  position = [];
  normal = [];
  colors = [];
  indices = [];
  vertexIds = new Map();

  triangle(points, tint, normal) {
    if (!normal) {
      const n = cross(subtract(points[1], points[0]), subtract(points[2], points[0]));
      const magnitude = Math.hypot(...n);
      if (magnitude < 1e-8) throw new Error('Degenerate triangle');
      normal = n.map((component) => component / magnitude);
    }
    for (const position of points) {
      const multiplier = typeof tint.scale === 'function' ? tint.scale(position, normal) : (tint.scale ?? 1);
      const color = [16, 8, 0].map((n) => Math.round(clamp(multiplier * toLinear((tint.hex >> n & 255) / 255)) * 255));
      const key = [...position, ...normal].map((x) => Math.round(x * 1e6)).concat(color).join(',');
      let index = this.vertexIds.get(key);
      if (index === undefined) {
        index = this.position.length / 3;
        this.vertexIds.set(key, index);
        this.position.push(...position);
        this.normal.push(...normal);
        this.colors.push(...color, 255);
      }
      this.indices.push(index);
    }
  }

  quad(a, b, c, d, tint) {
    this.triangle([a, b, c], tint);
    this.triangle([a, c, d], tint);
  }
}

function outline(y, z, h, d, r) {
  const low = y - h / 2;
  const high = y + h / 2;
  const back = z - d / 2;
  const front = z + d / 2;
  if (r === 0) return [[low, back], [high, back], [high, front], [low, front]];
  return [
    [low, back+r], [low+r, back], [high-r, back], [high, back+r],
    [high, front-r], [high-r, front], [low+r, front], [low, front-r],
  ];
}

function wall(model, loops, tint, skip = -1) {
  for (let k = 1; k < loops.length; k++) {
    const previous = loops[k-1];
    const current = loops[k];
    for (let i = 0; i < current.length; i++) {
      if (i === skip) continue;
      const j = (i + 1) % current.length;
      model.quad(previous[i], previous[j], current[j], current[i], tint);
    }
  }
}

function cap(model, loop, triangles, left, tint) {
  for (const [a, b, c] of triangles) {
    model.triangle((left ? [a, c, b] : [a, b, c]).map(i => loop[i]), tint);
  }
}

function loft(model, at, sections, tint, capTriangles) {
  const loops = sections.map(([x, contour]) => contour.map(([y, z]) => [x+at, y, z]));
  wall(model, loops, tint);
  const triangles = capTriangles ?? Array.from({length: loops[0].length - 2}, (_, i) => [0, i+1, i+2]);
  cap(model, loops[0], triangles, true, tint);
  cap(model, loops.at(-1), triangles, false, tint);
}

function box(model, x, y, z, w, h, d, hex) {
  const profile = outline(y,z,h,d,0);
  loft(model, x, [[-w/2,profile],[w/2,profile]], {hex});
}

// Coloured paper faces remain separate in the source geometry but share one GPU material.
const colors = [0xffdf8b,0x91d0be,0xffefe1,0xfa9f82];
function sheet(m, n, level) {
  const x = (n - 1.5) * .364, y = 1.416 + (n % 2 ? -.048 : .035);
  const angle = [.08,-.05,-.11,.05][n], c = Math.cos(angle), s = Math.sin(angle);
  const at = (u,v,z=.067) => [x+u*c-v*s,y+u*s+v*c,z];
  const tint = {hex:colors[n]};
  if (level===0 && n===2) {
    // Lower right corner curves away from the board across a 50 mm patch.
    const x0=-.148,x1=.098,x2=.148, y0=-.224,y1=-.174,y2=.224;
    m.quad(at(x0,y0),at(x1,y0),at(x1,y1),at(x0,y1),tint);
    m.quad(at(x1,y0),at(x2,y0,.082),at(x2,y1),at(x1,y1),tint);
    m.quad(at(x0,y1),at(x1,y1),at(x1,y2),at(x0,y2),tint);
    m.quad(at(x1,y1),at(x2,y1),at(x2,y2),at(x1,y2),tint);
  } else m.quad(at(-.148,-.224),at(.148,-.224),at(.148,.224),at(-.148,.224),tint);
  if(level===0) {
    // Quiet marks and rounded pushpins are decorative, not game text.
    const mark={hex:0x886a53};
    for(const [yy,ww] of [[-.025,.10],[-.096,.067]]) m.quad(at(-.10,yy,.068),at(-.10+ww,yy,.068),at(-.10+ww,yy+.008,.068),at(-.10,yy+.008,.068),mark);
    const center=at(0,.173,.075), ring=[];
    for(let i=0;i<8;i++){const a=2*Math.PI*i/8;ring.push(at(Math.cos(a)*.011,.173+Math.sin(a)*.011,.074));}
    for(let i=0;i<8;i++)m.triangle([ring[i],ring[(i+1)%8],center],{hex:i<4?0x985940:0x663926});
  }
}
function build(level) {
 const m=new Model();
 for(const x of [-.62,.62])box(m,x,.80,-.095,.095,2.1,.095,0x6c4935);
 box(m,0,1.4,0,1.56,.87,.12,0xbb8557);
 box(m,0,1.86,0,1.68,.085,.34,0x34645b);
 if(level<2) {
   box(m,0,.99,.067,1.56,.075,.06,0x795436);
   for(let n=0;n<4;n++)sheet(m,n,level);
 }
 if(level===0) {
   // Slim frame edges, lip highlights and restrained grain.
   box(m,-.752,1.405,.063,.032,.79,.018,0x875739);
   box(m,.752,1.405,.063,.032,.79,.018,0x875739);
   box(m,0,1.789,.063,1.47,.025,.018,0x91603c);
   box(m,0,1.9024,.006,1.64,.001,.30,0x477a6c);
   box(m,0,1.819,.169,1.67,.009,.005,0x274e47);
   for(const yy of [1.08,1.74]) for(const [left,right] of [[-.70,-.57],[-.30,-.21],[.29,.39],[.56,.68]]) {
     m.quad([left,yy,.061],[right,yy+.002,.061],[right,yy+.004,.061],[left,yy+.002,.061],{hex:0xa7774d});
   }
 }
 return m;
}

const doc = {
  asset: {version:'2.0', generator:'Incheon Island Voyage A010 asset builder'},
  scene:0, scenes:[{nodes:[0]}],
  extensionsUsed:['KHR_mesh_quantization'],
  extensionsRequired:['KHR_mesh_quantization'],
  nodes:[{name:'village_board',children:[1,2,3]}],
  meshes:[], bufferViews:[], accessors:[], buffers:[],
  materials:[{name:'A010_VertexColor_Matte', pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.82}}],
};
const bufferChunks = [];

function pad(buffer, byte = 0) {
  return Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4,byte)]);
}

function accessor(bytes, type, componentType, count, target, normalized, bounds, byteStride) {
  const byteOffset = bufferChunks.reduce((sum,chunk) => sum+chunk.length,0);
  const bufferView = doc.bufferViews.push({buffer:0,byteOffset,byteLength:bytes.byteLength,target,...(byteStride && {byteStride})}) - 1;
  bufferChunks.push(pad(bytes));
  return doc.accessors.push({bufferView,componentType,count,type,
    ...(normalized && {normalized:true}), ...bounds}) - 1;
}

function floatArray(array) {
  const b = Buffer.alloc(array.length * 4);
  for (const [i,v] of array.entries()) b.writeFloatLE(v,i*4);
  return b;
}

function normalArray(array) {
  // A normalized signed byte per component preserves the bevel normals
  // without spending twelve bytes per vertex. Vertex records are 4-byte aligned.
  const bytes = Buffer.alloc(array.length/3*4);
  for (let i = 0; i < array.length; i++) {
    bytes.writeInt8(Math.round(array[i]*127),4*Math.floor(i/3)+i%3);
  }
  return bytes;
}

function indexArray(array) {
  const b = Buffer.alloc(array.length * 2);
  for (const [i,v] of array.entries()) b.writeUInt16LE(v,i*2);
  return b;
}

const counts = [];
for (let level=0; level<limits.length; level++) {
  const model = build(level);
  const triangles = model.indices.length / 3;
  if (triangles > limits[level]) throw new Error(`LOD${level} uses ${triangles} triangles, limit ${limits[level]}`);
  const n = model.position.length / 3;
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let i=0;i<model.position.length;i++) {
    min[i%3] = Math.min(min[i%3],model.position[i]);
    max[i%3] = Math.max(max[i%3],model.position[i]);
  }
  const position = accessor(floatArray(model.position), 'VEC3', 5126, n, 34962, false, {min,max});
  const normal = accessor(normalArray(model.normal), 'VEC3', 5120, n, 34962, true, undefined, 4);
  const color = accessor(Buffer.from(model.colors), 'VEC4', 5121, n, 34962, true);
  const indices = accessor(indexArray(model.indices), 'SCALAR', 5123, model.indices.length, 34963);
  const name = `LOD${level}`;
  doc.nodes.push({name,mesh:level});
  doc.meshes.push({name,primitives:[{attributes:{POSITION:position,NORMAL:normal,COLOR_0:color},indices,material:0}]});
  counts.push(triangles);
}

const binary = Buffer.concat(bufferChunks);
doc.buffers.push({byteLength:binary.length});
const json = pad(Buffer.from(JSON.stringify(doc)),0x20);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67,0);
header.writeUInt32LE(2,4);
header.writeUInt32LE(12 + json.length + 8 + binary.length + 8,8);
const chunk = (bytes,type) => {
  const h = Buffer.alloc(8);
  h.writeUInt32LE(bytes.length,0);
  h.writeUInt32LE(type,4);
  return Buffer.concat([h,bytes]);
};
const result = Buffer.concat([header,chunk(json,0x4e4f534a),chunk(binary,0x004e4942)]);
if (result.length > 80 * 1024) throw new Error(`A010 asset exceeds 80 KiB (${result.length} bytes)`);
const file = new URL('../public/models/village_board.glb',import.meta.url);
await writeFile(file,result);
console.log('village_board.glb', result.length, 'bytes', counts, 'triangles');
