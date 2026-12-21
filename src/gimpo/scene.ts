import { GIMPO_TRAINING_T as T } from '../ui/texts';
/** Entirely invented learning terrain — not a geographic model or real navigation guide. */
import * as THREE from 'three';
import { trainingCanAction, trainingHeight, trainingWalkHeight, type TrainingConfig, type TrainingState } from './training';

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const color = (hex: number) => new THREE.Color(hex);
const rand = (x: number, z: number) => {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
function material(hex: number, roughness = 0.8): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness, flatShading: true });
}
function box(g: THREE.Group | THREE.Scene, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function addMesh(g: THREE.Group | THREE.Scene, geom: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function repeated(scene: THREE.Scene, geom: THREE.BufferGeometry, mat: THREE.Material, items: { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw?: number; shade?: number }[]) {
  if (!items.length) { geom.dispose(); mat.dispose(); return; }
  const mesh = new THREE.InstancedMesh(geom, mat, items.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const { x, y, z, sx, sy, sz, yaw = 0, shade = 1 } = items[i];
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (shade !== 1) mesh.setColorAt(i, new THREE.Color(shade, shade, shade));
    else mesh.setColorAt(i, new THREE.Color(1, 1, 1));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

/** Terrain color variation is authored, not a raster map. Height comes from the gameplay model. */
function makeIsland(c: TrainingConfig): THREE.Mesh {
  const { x, z, rx, rz } = c.island;
  // A real heightfield sampled only near the imaginary island, not the entire deep sea.
  const extentX = rx * 2.7;
  const extentZ = rz * 2.7;
  const grid = new THREE.PlaneGeometry(extentX, extentZ, 104, 104);
  grid.rotateX(-Math.PI / 2);
  const p = grid.getAttribute('position');
  const rgb = new Float32Array(p.count * 3);
  const sand = color(0xd6be8a), grass = color(c.id === 'gp-buraedo' ? 0x83a365 : 0x94b378);
  const shore = color(0xbaa781), hill = color(c.id === 'gp-buraedo' ? 0x487b54 : 0x68955c);
  const stone = color(0x9b9a80), painted = color(0x000000);
  for (let i = 0; i < p.count; i++) {
    const gx = p.getX(i) + x, gz = p.getZ(i) + z, h = trainingHeight(c, gx, gz);
    p.setXYZ(i, gx, h, gz);
    const a = trainingHeight(c, gx + .4, gz) - trainingHeight(c, gx - .4, gz);
    const b = trainingHeight(c, gx, gz + .4) - trainingHeight(c, gx, gz - .4);
    const slope = Math.hypot(a, b) / .8;
    if (h < .4) painted.copy(shore).lerp(sand, clamp((h + .7) / 1.1, 0, 1));
    else painted.copy(sand).lerp(grass, clamp((h - .4) / .9, 0, 1))
      .lerp(hill, clamp((h - 1.6) / Math.max(1, c.island.peak - 1.6), 0, .85))
      .lerp(stone, clamp((slope - .58) / 1.8, 0, .35));
    painted.multiplyScalar(.92 + rand(gx, gz) * .14);
    painted.toArray(rgb, i * 3);
  }
  grid.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  grid.computeVertexNormals();
  return new THREE.Mesh(grid, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
}

function addNature(scene: THREE.Scene, c: TrainingConfig): void {
  const trees: Parameters<typeof repeated>[3] = [], crowns: Parameters<typeof repeated>[3] = [];
  const grasses: Parameters<typeof repeated>[3] = [], rocks: Parameters<typeof repeated>[3] = [];
  const { x, z, rx, rz } = c.island;
  const routeDistance = (px: number, pz: number) => Math.min(...c.route.slice(0, -1).map((a, i) => {
    const b = c.route[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    const u = clamp(((px - a.x) * dx + (pz - a.z) * dz) / Math.max(.0001, dx * dx + dz * dz), 0, 1);
    return Math.hypot(px - a.x - dx * u, pz - a.z - dz * u);
  }), Math.hypot(px-c.viewpoint.x,pz-c.viewpoint.z));
  const burae = c.id === 'gp-buraedo';
  for (let i = 0; i < 260; i++) {
    const gx = x + (rand(i + 11, 21) * 2 - 1) * rx, gz = z + (rand(i + 31, 9) * 2 - 1) * rz;
    const h = trainingHeight(c, gx, gz), route = routeDistance(gx, gz);
    if (h < .6 || route < 2.9 || Math.abs(gx - c.dock.land.x) < 4 && Math.abs(gz - c.dock.land.z) < 5) continue;
    // Small irregular clusters; deliberately leave a wide, clear practice route.
    const tree = i < (burae ? 104 : 62) && h > 1.1 && route > 4 && rand(i, 52) > .36;
    if (tree) {
      const scale = .65 + rand(31, i) * .65;
      const trunk = 1.6 * scale, crown = (burae ? 3.7 : 2.7) * scale;
      trees.push({ x: gx, y: h + trunk * .5, z: gz, sx: .16 * scale, sy: trunk, sz: .16 * scale });
      crowns.push({ x: gx, y: h + trunk + crown * .25, z: gz, sx: 1.25 * scale, sy: crown, sz: 1.25 * scale, yaw: rand(i, 5) * TAU, shade: .84 + rand(i, 3) * .3 });
      if (burae) crowns.push({ x: gx, y: h + trunk + crown * .72, z: gz, sx: .9 * scale, sy: crown * .65, sz: .9 * scale, yaw: rand(i, 1) * TAU, shade: 1.12 });
    } else if (h > .7) {
      const s = .2 + .45 * rand(i, 0);
      grasses.push({ x: gx, y: h + s * .5, z: gz, sx: s * .65, sy: s, sz: s * .65, yaw: rand(i, 5) * TAU, shade: .85 + rand(i, 9) * .35 });
    } else {
      rocks.push({ x: gx, y: h, z: gz, sx: .45, sy: .3, sz: .55, yaw: rand(i, 4) * TAU });
    }
  }
  repeated(scene, new THREE.CylinderGeometry(.65, 1, 1, 5), material(0x79583c), trees);
  repeated(scene, burae ? new THREE.ConeGeometry(1, 1, 7) : new THREE.IcosahedronGeometry(.78, 0), material(burae ? 0x295a48 : 0x578454), crowns);
  repeated(scene, new THREE.ConeGeometry(1, 1, 4), material(0x8b9e56), grasses);
  repeated(scene, new THREE.DodecahedronGeometry(1, 0), material(0xa3a290), rocks);

  // A continuous pale trail samples the same walking surface height as the player.
  const v: number[] = [], indices: number[] = [];
  for (let i = 0; i < c.route.length - 1; i++) {
    const a = c.route[i], b = c.route[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < .01) continue;
    const nx = -dz / length * .62, nz = dx / length * .62;
    const count = Math.ceil(length / .45);
    let previous = -1;
    for (let j = 0; j <= count; j++) {
      const px = a.x + dx * j / count, pz = a.z + dz * j / count;
      const h = trainingWalkHeight(c, px, pz);
      if (h === null || h <= 0) { previous = -1; continue; }
      const l = trainingWalkHeight(c, px + nx, pz + nz) ?? h, r = trainingWalkHeight(c, px - nx, pz - nz) ?? h;
      if (l <= 0 || r <= 0) { previous = -1; continue; }
      const k = v.length / 3;
      v.push(px + nx, l + .065, pz + nz, px - nx, r + .065, pz - nz);
      if (previous !== -1) indices.push(previous, k, previous + 1, previous + 1, k, k + 1);
      previous = k;
    }
  }
  if (v.length) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    scene.add(new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0xd7c39a, side: THREE.DoubleSide, roughness: 1 })));
  }
}

function makeWater(limit: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const geom = new THREE.PlaneGeometry(limit * 7, limit * 7);
  geom.rotateX(-Math.PI / 2);
  // Distant fog, fine stylised wave highlights and long blue-green bands.
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, sea: { value: color(0x428e9c) }, mist: { value: color(0xd2e8e6) }, range: { value: limit } },
    vertexShader: `
      varying vec3 w;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      uniform float time, range; uniform vec3 sea, mist; varying vec3 w;
      void main() {
        float a = sin(w.x*.23+w.z*.25+time*.65);
        float b = sin(w.z*1.4-w.x*.14-time*.76+.45*sin(w.x*.39+w.z*.13));
        float c = sin(w.x*.56+w.z*.43+time*.35);
        float foam = smoothstep(.96,1.,b) * smoothstep(.16,.8,c) * (.55+.45*a);
        float detail = 1.0-smoothstep(range*.24,range*.9,length(w-cameraPosition));
        vec3 col = sea*(.91+.07*a+.035*c)+vec3(.11,.17,.18)*foam*detail;
        col = mix(col, mist, smoothstep(range*.68,range*2.8,length(w-cameraPosition))*.83);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geom, mat);
}

function makeSky(): THREE.Mesh {
  const geom = new THREE.SphereGeometry(960, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { blue: {value:color(0x8cbbc8)}, haze:{value:color(0xd9e9e7)}, cloud:{value:color(0xf5f3de)} },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 direction; uniform vec3 blue,haze,cloud;
      void main() {
        vec3 d=normalize(direction);
        vec3 col=mix(haze,blue,smoothstep(.01,.65,d.y));
        float c=sin(d.x*24.+d.z*7.)*.25+sin(d.x*11.-d.z*4.+2.)*.35+.4;
        float band=smoothstep(.49,.80,c)*smoothstep(.04,.13,d.y)*(1.-smoothstep(.21,.29,d.y));
        col=mix(col,cloud,band*.52);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geom, mat);
  sky.renderOrder = -10;
  return sky;
}

function makeBoat(): THREE.Group {
  const g = new THREE.Group();
  // +Z is bow in the training coordinate system.
  const hull = new THREE.BoxGeometry(1.9, .8, 4.6, 1, 1, 7);
  const p = hull.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const zz = p.getZ(i), bow = clamp((zz - .8) / 1.5, 0, 1);
    p.setX(i, p.getX(i) * (1 - .86 * bow) * (p.getY(i) < 0 ? .68 : 1));
    p.setY(i, p.getY(i) + bow * .25);
  }
  hull.computeVertexNormals();
  addMesh(g, hull, material(0xf2eee0), 0, .25, 0);
  box(g, material(0x215f68), 1.72, .13, 3.3, 0, .12, -.1);
  box(g, material(0xc18449), 1.48, .11, 1.52, 0, .71, .12);
  const cabin = material(0xfff5da), glazing = material(0x204e5d, .4);
  box(g, cabin, 1.28, .77, 1.48, 0, 1.04, -.62);
  box(g, glazing, 1.22, .46, .08, 0, 1.17, .14);
  box(g, glazing, 1.04, .37, .08, 0, 1.19, -1.39);
  for (const sign of [-1, 1]) box(g, glazing, .075, .4, .97, sign * .654, 1.19, -.57);
  box(g, material(0xdc9e49), 1.55, .15, 1.65, 0, 1.5, -.60);
  addMesh(g, new THREE.CylinderGeometry(.035, .04, .92, 8), cabin, 0, 1.97, -.65);
  box(g, material(0xe39349), .58, .30, .04, .26, 2.28, -.65);
  box(g, material(0x3e555a), .39, .6, .35, 0, .42, -2.4);
  const ring = addMesh(g,new THREE.TorusGeometry(.24,.06,6,16),material(0xe7964e),.49,.98,-1.44);
  ring.rotation.z=.4;
  for(const side of [-1,1]) box(g,material(0x52888d),.04,.14,2.35,side*.94,.31,-.45);
  return g;
}

function makeWalker() {
  const g = new THREE.Group();
  const jacket = material(0xe9a64b), skin = material(0xf1c8a1), trousers = material(0x405357), shoe = material(0x253638);
  addMesh(g, new THREE.CapsuleGeometry(.29, .50, 3, 8), jacket, 0, 1.00, 0);
  addMesh(g, new THREE.SphereGeometry(.23, 10, 8), skin, 0, 1.62, 0);
  addMesh(g, new THREE.SphereGeometry(.26, 10, 5, 0, TAU, 0, Math.PI * .54), material(0x526c75), 0, 1.71, 0);
  box(g, material(0x587f84), .36, .4, .23, 0, 1.1, -.30);
  const legs: THREE.Group[] = [], arms: THREE.Group[] = [];
  for (const sign of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sign * .13, .69, 0);
    box(leg, trousers, .20, .52, .21, 0, -.26, 0);
    box(leg, shoe, .23, .15, .31, 0, -.58, .07); legs.push(leg); g.add(leg);
    const arm = new THREE.Group(); arm.position.set(sign * .31, 1.20, 0); arm.rotation.z = sign * .1;
    addMesh(arm, new THREE.CapsuleGeometry(.10, .28, 3, 6), jacket, 0, -.20, 0);
    addMesh(arm, new THREE.SphereGeometry(.11, 8, 6), skin, 0, -.43, 0); arms.push(arm); g.add(arm);
  }
  return { g, legs, arms };
}

/** Dock and painted game-only mooring marker align with the physics, not real facilities. */
function addDock(scene: THREE.Scene, c: TrainingConfig) {
  const d = c.dock, length = Math.abs(d.x2-d.x1), center = (d.x1+d.x2)/2;
  const deck = material(0xad8459), ledge = material(0x715d48), post = material(0xb5b6a1);
  box(scene, ledge, length, .23, d.width + .12, center, d.height - .16, d.z);
  const planks: Parameters<typeof repeated>[3] = [], piles: Parameters<typeof repeated>[3] = [];
  const n = Math.max(4, Math.ceil(length / .65));
  for (let i = 0; i < n; i++) {
    const x = Math.min(d.x1, d.x2) + (i+.5)*length/n;
    planks.push({ x, y: d.height - .035, z: d.z, sx: length / n * .975, sy: .07, sz: d.width, shade: .9 + rand(i, 41)*.2 });
  }
  repeated(scene, new THREE.BoxGeometry(1, 1, 1), deck, planks);
  const pileN = Math.max(3, Math.ceil(length / 3.2));
  for (let i = 0; i < pileN; i++) {
    const x = Math.min(d.x1, d.x2) + Math.min(length-.25,(i+.25)*length/pileN);
    for (const sign of [-1, 1]) piles.push({ x, y: (d.height - 2.6)/2, z: d.z + sign*(d.width/2-.15), sx: .28, sy: d.height+2.6, sz: .28 });
  }
  repeated(scene, new THREE.CylinderGeometry(1, 1.1, 1, 8), post, piles);
  for (const x of [Math.min(d.x1,d.x2)+.35, Math.max(d.x1,d.x2)-.35]) {
    // Deck corner bollards do not create an obstruction at the berth.
    addMesh(scene, new THREE.CylinderGeometry(.15,.18,.45,8), material(0x2d545b), x, d.height+.23, d.z+d.width/2-.22);
  }
  const marker = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffdf77, transparent: true, opacity: .88 });
  addMesh(marker, new THREE.TorusGeometry(2.7, .075, 5, 64), ringMat, 0, 0, 0).rotation.x = -Math.PI/2;
  // A heading pointer visible against the water.
  const chevron = new THREE.Shape();
  chevron.moveTo(-.64,-.9); chevron.lineTo(0,.96); chevron.lineTo(.64,-.9); chevron.lineTo(0,-.42); chevron.closePath();
  const pointer = addMesh(marker, new THREE.ShapeGeometry(chevron), ringMat, 0, .004, 0);
  pointer.rotation.x = -Math.PI / 2;
  // Shape's +Y becomes -Z after rotate; turn by pi to indicate +Z.
  marker.rotation.y = d.berth.h + Math.PI;
  marker.position.set(d.berth.x, .055, d.berth.z);
  scene.add(marker);
  // A temporary, invented boarding gangway connects the boat side to the deck
  // during the model's explicit board/disembark transition, not during steering.
  const gangway = new THREE.Group();
  const a = new THREE.Vector3(d.berth.x, .73, d.berth.z + .75);
  const b = new THREE.Vector3(d.gangway.x, d.height + .06, d.gangway.z - d.width / 2 + .05);
  const axis = b.clone().sub(a), gangwayLength = axis.length();
  const plank = box(gangway, material(0xc9a87a), 1.0, .12, gangwayLength, 0,0,0);
  plank.position.copy(a).lerp(b,.5);
  plank.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), axis.normalize());
  const rail = material(0x655e48);
  for (const side of [-1,1]) {
    const edge = box(gangway,rail,.085,.12, gangwayLength,0,0,0);
    edge.position.copy(plank.position).add(new THREE.Vector3(side*.51,.095,0));
    edge.quaternion.copy(plank.quaternion);
  }
  gangway.visible = false; scene.add(gangway);
  // Game-only waypoint post at the view site, not a real marker.
  const viewY = trainingWalkHeight(c,c.viewpoint.x,c.viewpoint.z) ?? trainingHeight(c,c.viewpoint.x,c.viewpoint.z);
  addMesh(scene, new THREE.CylinderGeometry(.065,.075,1.8,7), ledge, c.viewpoint.x, viewY+.9, c.viewpoint.z);
  addMesh(scene, new THREE.OctahedronGeometry(.31), material(0xeac36e), c.viewpoint.x, viewY+1.9, c.viewpoint.z);
  return { marker, ringMat, gangway };
}

/** The caller owns the clock; this renderer owns only visual resources and its canvas. */
export class TrainingScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52,1,.12,1200);
  private readonly clockWater: ReturnType<typeof makeWater>;
  private readonly boat = makeBoat();
  private readonly walker = makeWalker();
  private readonly walkerShade = new THREE.Mesh(new THREE.CircleGeometry(.48,16),new THREE.MeshBasicMaterial({color:0x2c493c,transparent:true,opacity:.19,depthWrite:false}));
  private readonly mooring: ReturnType<typeof addDock>;
  private readonly target = new THREE.Vector3();
  private readonly cameraPosition = new THREE.Vector3();
  private readonly wake = new THREE.Group();
  private readonly wakeMat = new THREE.MeshBasicMaterial({color:0xf3fbef,transparent:true,opacity:0});
  private readonly calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private time = 0;
  private gait = 0;
  private prevWalk: { x:number; z:number } | null = null;
  private oldMode: TrainingState['mode'] | null = null;
  private disposed = false;

  constructor(private readonly container: HTMLElement, config: TrainingConfig) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    try {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      const canvas = this.renderer.domElement;
      canvas.setAttribute('aria-label', T.canvasLabel);
      canvas.setAttribute('role', 'img');
      Object.assign(canvas.style, { width:'100%', height:'100%', display:'block', touchAction:'none' });
      this.scene.background = color(0xd4e9e7);
      this.scene.add(makeSky());
      this.scene.fog = new THREE.Fog(0xd4e9e7,config.limit*.7,config.limit*2.7);
      this.scene.add(new THREE.HemisphereLight(0xf3f7ee,0x799486,2.0));
      const sun = new THREE.DirectionalLight(0xffedc8,2.4);
      sun.position.set(-60,90,-35); this.scene.add(sun);
      this.scene.add(makeIsland(config));
      this.clockWater = makeWater(config.limit); this.scene.add(this.clockWater);
      addNature(this.scene,config);
      this.mooring = addDock(this.scene,config);
      this.scene.add(this.boat,this.walker.g);
      this.walkerShade.rotation.x = -Math.PI/2;
      this.scene.add(this.walkerShade);
      for(const side of [-1,1]){
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position',new THREE.Float32BufferAttribute([side*.35,.035,-1.5,side*1.0,.035,-2.2,side*3.4,.035,-9.0,side*3.0,.035,-8.6],3));
        geom.setIndex([0,1,2,0,2,3]); geom.computeVertexNormals();
        const mesh = new THREE.Mesh(geom,this.wakeMat); mesh.material.side = THREE.DoubleSide;
        this.wake.add(mesh);
      }
      this.scene.add(this.wake);
      // Distant, abstract hills complete the little practice-world horizon; not other mapped islands.
      const silhouette = material(0x98b7ae);
      for(let i=0;i<4;i++) {
        const angle = .55 + i*1.6, r=config.limit*2.2;
        const island = addMesh(this.scene,new THREE.SphereGeometry(1,12,6),silhouette,Math.cos(angle)*r,-2,Math.sin(angle)*r);
        island.scale.set(config.limit*.45,config.limit*.08,config.limit*.26);
      }
      this.container.appendChild(canvas);
      this.resize();
      this.config = config;
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  private readonly config: TrainingConfig;

  render(s: TrainingState, dt: number): void {
    if(this.disposed)return;
    const d=clamp(Number.isFinite(dt)?dt:0,0,.05);
    this.time += d;
    this.clockWater.material.uniforms.time.value = this.time * (this.calm ? .18 : 1);
    const boating = s.mode !== 'walk';
    const moving = s.mode === 'boat' && Math.abs(s.boat.v)>.13;
    this.boat.position.set(s.boat.x, moving&&!this.calm?Math.sin(this.time*3.0)*.055:0,s.boat.z);
    this.boat.rotation.set(0,s.boat.h,moving&&!this.calm?Math.sin(this.time*2.1)*.022:0);
    this.wake.position.set(s.boat.x,0,s.boat.z);
    this.wake.rotation.y=s.boat.h + (s.boat.v<0?Math.PI:0);
    this.wake.visible=moving;
    this.wakeMat.opacity=clamp(Math.abs(s.boat.v)*.09,0,.5);
    this.walker.g.visible=!boating;
    const y=trainingWalkHeight(this.config,s.walker.x,s.walker.z) ?? trainingHeight(this.config,s.walker.x,s.walker.z);
    this.walker.g.position.set(s.walker.x,y,s.walker.z);
    this.walkerShade.visible=!boating;
    this.walkerShade.position.set(s.walker.x,y+.04,s.walker.z);
    this.walker.g.rotation.y=s.walker.yaw;
    const walking=!boating&&!!this.prevWalk&&Math.hypot(s.walker.x-this.prevWalk.x,s.walker.z-this.prevWalk.z)>.005;
    this.prevWalk={x:s.walker.x,z:s.walker.z};
    if(walking)this.gait+=d*9;
    const swing=walking&&!this.calm?Math.sin(this.gait)*.46:0;
    this.walker.legs.forEach((leg,i)=>{leg.rotation.x=(i?1:-1)*swing;});
    this.walker.arms.forEach((arm,i)=>{arm.rotation.x=(i?-1:1)*swing*.7;});
    this.mooring.marker.visible=s.mode==='boat';
    this.mooring.gangway.visible=s.mode!=='boat';
    this.mooring.ringMat.color.setHex(s.mode==='boat'&&trainingCanAction(s,this.config)?0x90f2b4:0xffdf77);
    this.mooring.ringMat.opacity=this.calm?.87:.75+.14*Math.sin(this.time*2.3);
    const x=boating?s.boat.x:s.walker.x,z=boating?s.boat.z:s.walker.z,h=boating?s.boat.h:s.walker.yaw,baseY=boating?0:y;
    const behind=boating?11.7:5.2, up=boating?5.5:3.2, ahead=boating?4.2:2.3;
    this.cameraPosition.set(x-Math.sin(h)*behind,baseY+up,z-Math.cos(h)*behind);
    this.cameraPosition.y=Math.max(this.cameraPosition.y,trainingHeight(this.config,this.cameraPosition.x,this.cameraPosition.z)+2.5);
    this.target.set(x+Math.sin(h)*ahead,baseY+(boating?1.25:1.35),z+Math.cos(h)*ahead);
    if(this.oldMode===null || this.oldMode!==s.mode || this.calm)this.camera.position.copy(this.cameraPosition);
    else this.camera.position.lerp(this.cameraPosition,1-Math.exp(-d*7.5));
    this.camera.lookAt(this.target);
    this.oldMode=s.mode;
    this.renderer.render(this.scene,this.camera);
  }

  resize(): void {
    if(this.disposed)return;
    const rect=this.container.getBoundingClientRect();
    const w=Math.max(1,Math.round(rect.width)),h=Math.max(1,Math.round(rect.height));
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if(this.disposed)return;
    this.disposed=true;
    const geoms=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>();
    this.scene.traverse(obj=>{
      if(obj instanceof THREE.InstancedMesh)obj.dispose();
      if(obj instanceof THREE.Mesh){geoms.add(obj.geometry);for(const m of Array.isArray(obj.material)?obj.material:[obj.material])mats.add(m);}
    });
    geoms.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
