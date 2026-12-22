import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshStandardMaterial, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Point } from './hints';
import type { BoardSpot } from '../ijak/spots';

/** Local +z is the reading side, y=0 is the validated terrain height. */
function boardGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  function block(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,tilt=0): void {
    const g = new BoxGeometry(w,h,d).rotateZ(tilt).translate(x,y,z);
    const color = new Color(hex), vertices = g.getAttribute('position').count;
    const rgb = new BufferAttribute(new Float32Array(vertices*3),3);
    for (let i=0;i<vertices;i++) rgb.setXYZ(i,color.r,color.g,color.b);
    g.setAttribute('color',rgb);
    parts.push(g);
  }
  for (const x of [-.62,.62]) block(x,.8,-.095,.095,2.1,.095,0x6c4935);
  block(0,1.4,0,1.56,.87,.12,0xbb8557);
  block(0,1.86,0,1.68,.085,.34,0x34645b);
  block(0,.99,.067,1.56,.075,.06,0x795436);
  for (const [index,tint] of [0xffdf8b,0x91d0be,0xffefe1,0xfa9f82].entries()) {
    const x = (index-1.5)*.364, y = 1.416 + (index%2 ? -.048 : .035);
    const angle = [.08,-.05,-.11,.05][index];
    block(x,y,.072,.296,.448,.012,tint,angle);
    block(x-.173*Math.sin(angle),y+.173,.087,.037,.035,.019,0x83452f);
    for (const offset of [-.02,-.095]) {
      block(x-offset*Math.sin(angle),y+offset,.081,offset < -.05 ? .133 : .199,.015,.005,0x715b50,angle);
    }
  }
  const geometry = mergeGeometries(parts,false);
  for (const g of parts) g.dispose();
  return geometry;
}

const BOARD_RANGE = 60;
const BOARD_NEAR = 28;
const BOARD_MAX_BYTES = 80 * 1024;
const BOARD_BUDGET = [1200, 320, 72];

interface BoardAsset {
  levels: readonly Mesh<BufferGeometry, MeshStandardMaterial>[];
  dispose: () => void;
}

/** A010은 자체 포함된 정적 모델이다. 읽을 쪽지와 접근 상태는 계속 VillageController가 관리한다. */
async function parseBoard(bytes: ArrayBuffer): Promise<BoardAsset> {
  if (bytes.byteLength < 20 || bytes.byteLength > BOARD_MAX_BYTES) throw new Error('Invalid board size');
  const data = new DataView(bytes);
  if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2 ||
      data.getUint32(8, true) !== bytes.byteLength ||
      data.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid board GLB');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, data.getUint32(12, true))));
  // Accept only the bundled, vertex-colored prop. No external files may be requested by this model.
  if (json.buffers?.length !== 1 || json.buffers[0].uri !== undefined || json.images?.length ||
      json.animations?.length || json.skins?.length) throw new Error('Unexpected board resources');
  const root = (await new GLTFLoader().parseAsync(bytes, '')).scene;
  const resources = new Set<{dispose(): void}>();
  const meshes: Mesh[] = [];
  root.traverse(o => {
    if (!(o instanceof Mesh)) return;
    meshes.push(o);
    resources.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) resources.add(m);
  });
  const dispose = () => { for (const r of resources) r.dispose(); resources.clear(); };
  try {
    root.updateMatrixWorld(true);
    const identity = new Matrix4();
    const levels = BOARD_BUDGET.map((limit, i) => {
      const mesh = root.getObjectByName('LOD' + i);
      if (!(mesh instanceof Mesh) || !mesh.matrixWorld.equals(identity) ||
          !(mesh.material instanceof MeshStandardMaterial) || !mesh.material.vertexColors ||
          !mesh.geometry.hasAttribute('color') || !mesh.geometry.hasAttribute('normal') ||
          !mesh.geometry.hasAttribute('position') || !mesh.geometry.index ||
          mesh.geometry.groups.length || mesh.geometry.index.count % 3 !== 0 ||
          mesh.geometry.index.count === 0 || mesh.geometry.index.count / 3 > limit) {
        throw new Error('Invalid board LOD' + i);
      }
      return mesh as Mesh<BufferGeometry, MeshStandardMaterial>;
    });
    if (meshes.length !== 3 || new Set(levels).size !== 3) throw new Error('Unexpected board meshes');
    return { levels, dispose };
  } catch (e) {
    dispose();
    throw e;
  }
}

export class BoardModels {
  private readonly geometry = boardGeometry();
  private readonly material = new MeshStandardMaterial({vertexColors:true,roughness:.95});
  private readonly meshes: Mesh[] = [];
  private readonly abort = new AbortController();
  private daeijak?: Mesh;
  private asset?: BoardAsset;
  private requested = false;
  private disposed = false;
  private distance2 = Infinity;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(scene: Scene, sites: readonly BoardSpot[]) {
    for (const site of sites) {
      if (!site.valid) continue;
      const mesh = new Mesh(this.geometry,this.material);
      mesh.name = 'board-'+site.id;
      mesh.position.set(site.x,site.y,site.z);
      mesh.rotation.y = site.yaw;
      mesh.visible = false;
      scene.add(mesh);
      this.meshes.push(mesh);
      if (site.id === 'daeijak') this.daeijak = mesh;
    }
  }
  private async request(): Promise<void> {
    this.requested = true;
    this.timer = setTimeout(() => this.abort.abort(), 18000);
    try {
      const r = await fetch(import.meta.env.BASE_URL + 'models/village_board.glb', {signal:this.abort.signal});
      if (!r.ok) return;
      const bytes = await r.arrayBuffer();
      if (this.disposed || this.abort.signal.aborted) return;
      const asset = await parseBoard(bytes);
      if (this.disposed || this.abort.signal.aborted) {
        asset.dispose();
        return;
      }
      this.asset = asset;
      this.updateDetail();
    } catch {
      // Keep the original board fully usable on a missing, slow or broken model.
    } finally {
      clearTimeout(this.timer);
    }
  }
  private updateDetail(): void {
    if (!this.asset || !this.daeijak) return;
    // Preserve the existing 60 m culling range. LOD2 is included for asset review
    // and future use but is never drawn beyond that range in the current game.
    const desired = this.distance2 <= BOARD_NEAR**2 ? 0 : 1;
    if (this.daeijak.userData.modelDetail === desired) return;
    // Use the same world mesh: a geometry/material swap never overlays two boards.
    const level = this.asset.levels[desired];
    this.daeijak.geometry = level.geometry;
    this.daeijak.material = level.material;
    this.daeijak.userData.modelDetail = desired;
  }
  tick(at: Point): void {
    if (this.disposed) return;
    for (const mesh of this.meshes) {
      const distance2 = (mesh.position.x-at.x)**2 + (mesh.position.z-at.z)**2;
      mesh.visible = distance2 <= BOARD_RANGE**2;
      if (mesh === this.daeijak) {
        this.distance2 = distance2;
        if (mesh.visible && !this.requested) void this.request();
        this.updateDetail();
      }
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    clearTimeout(this.timer);
    for (const mesh of this.meshes) mesh.removeFromParent();
    this.meshes.length = 0;
    this.daeijak = undefined;
    this.asset?.dispose();
    this.asset = undefined;
    this.geometry.dispose();
    this.material.dispose();
  }
}
