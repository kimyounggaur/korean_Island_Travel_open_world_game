/** Rebuild the A009 game asset with no dependencies outside Node.
 * Output uses metres, with +Y up and +Z toward the front edge of the seat.
 * Run node scripts/village-bench.mjs from the repository to update the GLB.
 */
import { writeFile } from 'node:fs/promises';

const limits = [1100, 300, 64];
const seatColors = [0xb47848, 0xbd8050, 0xc08853, 0xc58b50];
const backColors = [0x8b5033, 0x965437];
const iron = 0x385059;
const pads = 0x34464d;
const screw = 0xa5a398;
const grain = 0xa9764b;
const centers = [-0.57, 0.57];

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

function plank(model, y, z, h, d, radius, hex, near, seed = 0, worn = false) {
  const width = 1.55;
  const half = width / 2;
  const profile = outline(y, z, h, d, radius);
  const sections = [[-half, profile], [half, profile]];
  if (near) {
    const bevel = .014;
    const end = outline(y, z, h - .017, d - .017, radius * .53);
    sections.splice(0, 2,
      [-half, end], [-half+bevel, profile], [-.38, profile],
      [-.04 + seed * .033, profile], [.38, profile], [half-bevel, profile], [half, end]
    );
  }
  const scale = ([x, positionY], normal) => {
    const face = normal[1] > .9 ? 1.10 : normal[1] < -.5 ? .74 : 1;
    const edge = Math.abs(normal[0]) > .35 ? .78 : 1;
    const wave = .97 + .075*Math.sin(x * 12.8 + seed * 2.6) + .023*Math.cos(x * 22.7 - 3 * seed);
    const wornLip = worn && positionY > y && normal[2] > .25 ? 1.14 : 1;
    return face * edge * (near ? wave : 1) * wornLip;
  };
  loft(model, 0, sections, {hex, scale});
}

function signedEdge(a, b, c) {
  return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
}

// Ear clipping, used only for the small non-self-intersecting foundry profile.
function profileTriangles(profile) {
  const area = profile.reduce((sum, v, i) => {
    const w = profile[(i+1) % profile.length];
    return sum + v[0]*w[1] - v[1]*w[0];
  }, 0);
  if (area <= 0) throw new Error('Expected counterclockwise profile');
  const remaining = profile.map((_, i) => i);
  const triangles = [];
  while (remaining.length > 3) {
    let removed = false;
    for (let i = 0; i < remaining.length; i++) {
      const ear = [remaining.at(i-1), remaining[i], remaining[(i+1) % remaining.length]];
      const [a,b,c] = ear.map(index => profile[index]);
      if (signedEdge(a,b,c) <= 1e-9) continue;
      if (remaining.some(j => !ear.includes(j) &&
        signedEdge(a,b,profile[j]) >= -1e-9 &&
        signedEdge(b,c,profile[j]) >= -1e-9 &&
        signedEdge(c,a,profile[j]) >= -1e-9)) continue;
      triangles.push(ear);
      remaining.splice(i,1);
      removed = true;
      break;
    }
    if (!removed) throw new Error('Unable to triangulate profile');
  }
  return [...triangles, remaining];
}

function support(model, x, near) {
  const profile = [
    [.022, -.205], [.237, -.173], [.365, -.210], [.405, -.216],
    [.405, .211], [.365, .205], [.237, .172], [.022, .205],
    [.022, .126], [.225, .089], [.319, .059], [.319, -.059], [.225, -.089], [.022, -.126],
  ];
  if (near) {
    profile.splice(11, 0, [.329, 0]);
  }
  const contour = profileTriangles(profile);
  const tint = {
    hex: iron,
    scale: ([x,y,z], n) => (n[1] > .55 ? 1.22 : 1) * (.94 + .14*Math.sin(51*y-17*z+6*x)),
  };
  loft(model, x, [[-.039,profile],[.039,profile]], tint, contour);
  const upright = [
    [.349, -.198], [.415, -.266], [.905, -.304], [.905, -.248],
    [.469, -.241], [.398, -.180],
  ];
  loft(model, x, [[-.035,upright],[.035,upright]], {hex: iron}, profileTriangles(upright));
  for (const z of [-.165, .165]) {
    box(model, x, .014, z, .124, .028, .102, pads);
  }
  if (near) box(model, x, .115, 0, .054, .026, .269, pads);
}

function farSupport(model, x, rear) {
  const centerZ = rear ? -.165 : .165;
  const topZ = rear ? -.246 : .141;
  const top = rear ? .895 : .420;
  const base = .051;
  const halfTop = rear ? .031 : .039;
  const contour = [
    [0, centerZ-base], [top, topZ-halfTop], [top, topZ+halfTop], [0, centerZ+base],
  ];
  const loops = [-.06,.06].map(offset => contour.map(([y,z]) => [x+offset,y,z]));
  // Open at the upper end, where the primitive enters a wooden slat.
  wall(model, loops, {hex: iron}, 1);
  for (const side of [0,1]) cap(model, loops[side], [[0,1,2],[0,2,3]], side === 0, {hex: iron});
}

function head(model, x, y, z, back) {
  const corners = [];
  for (let i = 0; i < 8; i++) {
    const a = i*Math.PI/4;
    const u = .012*Math.cos(a);
    const v = .012*Math.sin(a);
    corners.push(back ? [x+u,y+v,z+.00006] : [x+u,y+.00006,z-v]);
  }
  const peak = back ? [x, y, z+.0038] : [x,y+.0038,z];
  for (let i = 0; i < corners.length; i++) {
    const scale = i < 3 ? 1.19 : i < 6 ? .75 : 1;
    model.triangle([corners[i], corners[(i+1)%corners.length], peak], {hex: screw, scale});
  }
}

function ribbon(model, xyz, seed, exterior) {
  const turn = [-.62, -.46, -.21, .04, .27, .43, .63];
  const width = exterior ? .00155 : .00175;
  const offset = x => .004*Math.sin(x*7+seed) + .003*Math.cos(x*12+seed);
  const point = (x, side) => {
    const d = offset(x) + side*width;
    return exterior ? [x,xyz[1]+d,xyz[2]] : [x,xyz[1],xyz[2]+d];
  };
  for (let k = 1; k < turn.length; k++) {
    const a = turn[k-1], b = turn[k];
    if (exterior) model.quad(point(a,-1), point(b,-1), point(b,1), point(a,1), {hex: 0x81472e});
    else model.quad(point(a,1),point(b,1),point(b,-1),point(a,-1), {hex: grain, scale: 1.17});
  }
}

function build(level) {
  const model = new Model();
  if (level === 2) {
    plank(model, .44, 0, .085, .47, 0, seatColors[2], false);
    plank(model, .76, -.21, .34, .07, 0, backColors[1], false);
    for (const x of centers) for (const rear of [false,true]) farSupport(model, x, rear);
    return model;
  }
  const near = level === 0;
  for (let i = 0; i < 4; i++) {
    const z = (i-1.5)*.12;
    plank(model, .44, z, .085, .11, near ? .009 : 0, seatColors[i], near, i, i===3);
    if (!near) continue;
    for (const x of centers) head(model, x, .4825, z, false);
    ribbon(model, [0,.4830,z + .015], i+2, false);
  }
  for (let i = 0; i < 2; i++) {
    const y = .67 + i*.18;
    plank(model, y, -.21, .16, .07, near ? .012 : 0, backColors[i], near, i+4);
    if (!near) continue;
    for (const x of centers) head(model, x, y, -.175, true);
    ribbon(model, [0,y+.015,-.1745], i+1, true);
  }
  for (const x of centers) support(model,x,near);
  return model;
}

const doc = {
  asset: {version:'2.0', generator:'Incheon Island Voyage A009 asset builder'},
  scene:0, scenes:[{nodes:[0]}],
  extensionsUsed:['KHR_mesh_quantization'],
  extensionsRequired:['KHR_mesh_quantization'],
  nodes:[{name:'village_bench',children:[1,2,3]}],
  meshes:[], bufferViews:[], accessors:[], buffers:[],
  materials:[{name:'A009_VertexColor_Matte', pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.82}}],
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
if (result.length > 64 * 1024) throw new Error(`A009 asset exceeds 64 KiB (${result.length} bytes)`);
const file = new URL('../public/models/village_bench.glb',import.meta.url);
await writeFile(file,result);
console.log('village_bench.glb', result.length, 'bytes', counts, 'triangles');
