import { MUNGAP_LIFE_T as LIFE_T } from '../data/mungap-life-copy';
/**
 * MG-9: 게임 안 개인 정원 배치를 검증하는 독립 편집 모델.
 * 위치는 전부 게임 좌표이며, 지형·장식·통행 검증이 성공한 경우에만
 * 상위 저장 거래가 초안을 채택할 수 있다. 장식을 물리 해저면에 반영하지 않는다.
 */
import type { HeightAt, XZ } from '../world/pier-plan';
import { MUNGAP_LAYOUT_T } from '../data/mungap-layout';

export const MUNGAP_GARDEN = {
  center: { x: -499, z: 1215 },
  minX: -503, maxX: -495, minZ: 1212, maxZ: 1218,
  columns: 16, rows: 12, step: .5,
  path: { firstColumn: 7, lastColumn: 10, minX: -500, maxX: -498 },
  entry: { x: -499, z: 1218 },
  reservedCells: 48, usableCells: 144,
  maxRise: .12, minClearance: .05, personRadius: .28,
  sampleStep: .25, navStep: .2,
  maxActivePlacements: 40, historyLimit: 30,
  flowerbeds: [
    { c: 2, r: 5, w: 4, d: 2, x: -501.5, z: 1214.5 },
    { c: 12, r: 5, w: 4, d: 2, x: -496.5, z: 1214.5 },
  ],
} as const;

type PlacementBase = {
  id: string;
  /** 동일 배치 ID의 이동·회전은 ID를 유지한다. */
  kind: string;
  /** 지면, 탁자 또는 전용 정원 벽·처마 앵커. */
  surface?: 'ground' | 'table' | 'wall' | 'hook';
  parentId?: string;
  /** 실제 충돌 외곽이 예약 영역보다 좁으면 한 변의 여유를 cm로 기록. */
  insetCm?: number;
  color?: string;
  /** 사용자 소유 도안은 배치/보관 모두 같은 ID로 보존한다. */
  variant?: string;
  revision?: number;
  stored?: true;
};
export type GardenGridPlacement = PlacementBase & {
  mode: 'grid'; c: number; r: number; w: number; d: number;
  /** 회전 뒤 저장한 w,d 는 이미 회전한 칸 점유 폭·깊이다. */
  rotation: number;
};
export type GardenFreePlacement = PlacementBase & {
  mode: 'free'; xCm: number; zCm: number;
  /** 원점 기준 중심(cm). 회전 전 실제 점유 크기(cm). */
  widthCm: number; depthCm: number; rotation: number;
};
export type GardenPlacement = GardenGridPlacement | GardenFreePlacement;
export interface GardenFootprint {
  center: XZ;
  width: number;
  depth: number;
  angleRad: number;
  corners: readonly XZ[];
}
export type GardenFailure = 'invalid' | 'limit' | 'path' | 'bounds' | 'slope' | 'wet' | 'overlap' | 'access' | 'parent';
export type GardenCheck = { ok: true } | { ok: false; reason: GardenFailure; id?: string; relatedId?: string; message: string };
const MESSAGES: Record<GardenFailure, string> = MUNGAP_LAYOUT_T.gardenFailure;
const EPS = 1e-8;
const G = MUNGAP_GARDEN;
const failure = (reason: GardenFailure, id?: string, relatedId?: string): GardenCheck => ({ ok: false, reason, id, relatedId, message: MESSAGES[reason] });
const finite = (v: number) => Number.isFinite(v);
const validInt = (v: number, min: number, max: number): boolean => Number.isInteger(v) && v >= min && v <= max;
const normalize = (rotation: number) => ((rotation % 360) + 360) % 360;

export function gardenCellCenter(c: number, r: number, w = 1, d = 1): XZ {
  return { x: G.minX + (c - 1 + w / 2) * G.step, z: G.minZ + (r - 1 + d / 2) * G.step };
}

export function gardenGridIndex(x: number, z: number): { c: number; r: number } | null {
  if (!finite(x) || !finite(z) || x < G.minX || x >= G.maxX || z < G.minZ || z >= G.maxZ) return null;
  return { c: Math.floor((x - G.minX) / G.step) + 1, r: Math.floor((z - G.minZ) / G.step) + 1 };
}

export function rotateGardenPlacement<T extends GardenPlacement>(p: T, turns = 1): T {
  if (!Number.isInteger(turns)) return { ...p };
  if (p.mode === 'grid') {
    const swapped = Math.abs(turns) % 2 === 1;
    return { ...p, w: swapped ? p.d : p.w, d: swapped ? p.w : p.d, rotation: normalize(p.rotation + turns * 90) };
  }
  return { ...p, rotation: normalize(p.rotation + turns * 15) };
}

function rect(center: XZ, width: number, depth: number, angleRad: number): GardenFootprint {
  const cos = Math.cos(angleRad), sin = Math.sin(angleRad);
  const corners = [
    { x: -width / 2, z: -depth / 2 }, { x: width / 2, z: -depth / 2 },
    { x: width / 2, z: depth / 2 }, { x: -width / 2, z: depth / 2 },
  ].map(p => ({ x: center.x + p.x * cos - p.z * sin, z: center.z + p.x * sin + p.z * cos }));
  return { center, width, depth, angleRad, corners };
}

export function gardenFootprint(p: GardenPlacement, actual = true): GardenFootprint | null {
  if (!p || !p.id || typeof p.id !== 'string' || !p.kind || typeof p.kind !== 'string') return null;
  if (!validInt(p.rotation, 0, 359)) return null;
  const surface = p.surface ?? 'ground';
  if (!['ground', 'table', 'wall', 'hook'].includes(surface)) return null;
  if (p.insetCm !== undefined && !validInt(p.insetCm, 0, 100)) return null;
  const inset = actual ? (p.insetCm ?? 0) / 100 : 0;
  if (p.mode === 'grid') {
    if (p.rotation % 90 || !validInt(p.c, 1, G.columns) || !validInt(p.r, 1, G.rows) ||
      !validInt(p.w, 1, G.columns) || !validInt(p.d, 1, G.rows) ||
      p.c + p.w - 1 > G.columns || p.r + p.d - 1 > G.rows) return null;
    const w = p.w * G.step - 2 * inset, d = p.d * G.step - 2 * inset;
    if (!(w > 0 && d > 0)) return null;
    return rect(gardenCellCenter(p.c, p.r, p.w, p.d), w, d, 0);
  }
  if (p.mode !== 'free' || p.rotation % 15 || !validInt(p.xCm, 0, 800) || !validInt(p.zCm, 0, 600) ||
    p.xCm % 5 || p.zCm % 5 || !validInt(p.widthCm, 5, 800) || !validInt(p.depthCm, 5, 600)) return null;
  const w = p.widthCm / 100 - inset * 2, d = p.depthCm / 100 - inset * 2;
  if (!(w > 0 && d > 0)) return null;
  return rect({ x: G.minX + p.xCm / 100, z: G.minZ + p.zCm / 100 }, w, d, p.rotation * Math.PI / 180);
}

function localPoint(box: GardenFootprint, x: number, z: number): [number, number] {
  const dx = x - box.center.x, dz = z - box.center.z;
  const c = Math.cos(box.angleRad), s = Math.sin(box.angleRad);
  return [dx * c + dz * s, -dx * s + dz * c];
}

function distanceToRect(p: XZ, box: GardenFootprint): number {
  const [u, v] = localPoint(box, p.x, p.z);
  return Math.hypot(Math.max(0, Math.abs(u) - box.width / 2), Math.max(0, Math.abs(v) - box.depth / 2));
}

function overlaps(a: GardenFootprint, b: GardenFootprint): boolean {
  for (const angle of [a.angleRad, a.angleRad + Math.PI / 2, b.angleRad, b.angleRad + Math.PI / 2]) {
    const axis = { x: Math.cos(angle), z: Math.sin(angle) };
    const ap = a.corners.map(p => p.x * axis.x + p.z * axis.z);
    const bp = b.corners.map(p => p.x * axis.x + p.z * axis.z);
    if (Math.max(...ap) <= Math.min(...bp) + EPS || Math.max(...bp) <= Math.min(...ap) + EPS) return false;
  }
  return true;
}

function clearance(a: GardenFootprint, b: GardenFootprint): number {
  return overlaps(a, b) ? 0 : Math.min(
    ...a.corners.map(c => distanceToRect(c, b)),
    ...b.corners.map(c => distanceToRect(c, a)),
  );
}
function bounds(box: GardenFootprint): boolean {
  return box.corners.every(p => p.x >= G.minX - EPS && p.x <= G.maxX + EPS &&
    p.z >= G.minZ - EPS && p.z <= G.maxZ + EPS);
}
const path = rect({ x: (G.path.minX + G.path.maxX) / 2, z: G.center.z }, 2, 6, 0);
const inPath = (box: GardenFootprint) => overlaps(box, path);

export interface GardenTerrain { ground: HeightAt; waterGround: HeightAt; highWater: number; }

/** 외형과 예약 크기 전체를 검사하며 모서리·중심·변 사이 간격은 0.25m 이하이다. */
export function measureGardenFootprint(box: GardenFootprint, terrain: GardenTerrain): { rise: number; minGround: number } {
  const nx = Math.max(2, Math.ceil(box.width / (2 * G.sampleStep)) * 2);
  const nz = Math.max(2, Math.ceil(box.depth / (2 * G.sampleStep)) * 2);
  const c = Math.cos(box.angleRad), s = Math.sin(box.angleRad);
  let min = Infinity, max = -Infinity, minGround = Infinity;
  for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
    const u = box.width * (ix / nx - .5), v = box.depth * (iz / nz - .5);
    const x = box.center.x + u * c - v * s, z = box.center.z + u * s + v * c;
    const y = terrain.ground(x, z), py = terrain.waterGround(x, z);
    if (!finite(y) || !finite(py)) return { rise: Infinity, minGround: -Infinity };
    min = Math.min(min, y); max = Math.max(max, y); minGround = Math.min(minGround, y, py);
  }
  return { rise: max - min, minGround };
}

export interface GardenOptions extends GardenTerrain {
  /** 필수 접근 지점. 가구가 차지한 중심점이 아닌 이용할 자리 좌표를 전달한다. */
  requiredAccess?: readonly XZ[];
  blocked?: (x: number, z: number) => boolean;
}

type Checked = { p: GardenPlacement; box: GardenFootprint; reserved: GardenFootprint };
const isFloor = (p: GardenPlacement) => p.kind === 'floor' || p.kind === 'path' || p.kind === 'stepping-stone';
const isTable = (p: GardenPlacement) => p.kind === 'table' || p.kind === 'outdoor-table';
const canSit = (p: GardenPlacement) => ['bench', 'chair', 'rocker', 'rocking-chair', 'hammock'].includes(p.kind);
export function gardenAnchorKind(kind: string): 'wall' | 'hook' | undefined {
  if(kind==='wall-plate')return 'wall';
  if(kind==='hanging-chime')return 'hook';
  return undefined;
}
export function gardenAnchorSupports(kind: string, parent: GardenPlacement): boolean {
  const anchor=gardenAnchorKind(kind);
  return !parent.stored&&(parent.surface??'ground')==='ground'&&parent.mode==='grid'&&
    (anchor==='wall'&&parent.kind==='garden-wall'||anchor==='hook'&&parent.kind==='garden-eave');
}
/** An attachment has exactly one local mounting point and is stored as a child, not as a second ground prop. */
export function mountGardenItem<T extends GardenPlacement>(item:T,parent:GardenPlacement): (T & GardenFreePlacement)|null {
  const surface=gardenAnchorKind(item.kind);
  if(!surface||!gardenAnchorSupports(item.kind,parent)||item.id===parent.id)return null;
  const box=gardenFootprint(parent);if(!box)return null;
  const {center}=box;
  const next={...item,mode:'free' as const,surface,parentId:parent.id,rotation:parent.rotation,
    xCm:Math.round((center.x-G.minX)*100/5)*5,zCm:Math.round((center.z-G.minZ)*100/5)*5,
    widthCm:50,depthCm:50,insetCm:10} as T & GardenFreePlacement;
  return next;
}
/** The mount follows its parent's edit; saved children retain their ownership and storage flag. */
export function replaceGardenItem<T extends GardenPlacement>(items:readonly T[],replacement:T):T[] {
  return items.map(item=>item.id===replacement.id?replacement:
    item.parentId===replacement.id&&gardenAnchorKind(item.kind)?mountGardenItem(item,replacement)??item:item);
}
/** Three.js rotation by -angle agrees with the footprint coordinate convention. */
export function gardenMountPose(item:GardenPlacement,parent:GardenPlacement): {x:number;z:number;yOffset:number}|null {
  const p=mountGardenItem(item,parent);if(!p)return null;
  const center=gardenFootprint(p)?.center;if(!center)return null;
  const angle=p.rotation*Math.PI/180,offset=p.surface==='wall'?.09:0;
  return {x:center.x+offset*Math.sin(angle),z:center.z-offset*Math.cos(angle),yOffset:p.surface==='wall'?1.03:1.40};
}
const isGround = (p: GardenPlacement) => (p.surface ?? 'ground') === 'ground';
const isGroundObstacle = (o: Checked) => isGround(o.p) && !isFloor(o.p);

function containedBy(child: GardenFootprint, parent: GardenFootprint): boolean {
  return child.corners.every(p => {
    const [u, v] = localPoint(parent, p.x, p.z);
    return Math.abs(u) <= parent.width / 2 - G.minClearance + EPS &&
      Math.abs(v) <= parent.depth / 2 - G.minClearance + EPS;
  });
}

function standingPosition(o: Checked): GardenFootprint {
  const angle = o.p.rotation * Math.PI / 180;
  const depth = o.p.mode === 'grid' && o.p.rotation % 180 === 90 ? o.box.width : o.box.depth;
  const offset = depth / 2 + .4 + G.minClearance;
  return rect({ x: o.box.center.x - Math.sin(angle) * offset, z: o.box.center.z + Math.cos(angle) * offset }, .8, .8, angle);
}

/** 진입로의 안쪽에서 사용점까지 0.2m 격자와 사람 반경 0.28m로 보수적으로 탐색.
 * 대각선 모서리 끼임을 막기 위해 4방향으로만 연결한다.
 */
function reachableTargets(obstacles: readonly GardenFootprint[], required: readonly XZ[], opts: GardenOptions): boolean {
  if (!required.length) return true;
  const spacing = G.navStep;
  const w = Math.round((G.maxX - G.minX) / spacing), d = Math.round((G.maxZ - G.minZ) / spacing);
  const point = (c: number, r: number): XZ => ({ x: G.minX + (c + .5) * spacing, z: G.minZ + (r + .5) * spacing });
  const clear = (p: XZ): boolean => {
    const rr = G.personRadius;
    if (p.x < G.minX + rr - EPS || p.x > G.maxX - rr + EPS ||
        p.z < G.minZ + rr - EPS || p.z > G.maxZ - rr + EPS) return false;
    if (obstacles.some(o => distanceToRect(p, o) < rr - EPS)) return false;
    for (const [dx, dz] of [[0,0],[rr,0],[-rr,0],[0,rr],[0,-rr]]) {
      const x = p.x + dx, z = p.z + dz;
      const h = opts.ground(x,z), ph = opts.waterGround(x,z);
      if (!finite(h) || !finite(ph) || Math.min(h, ph) < opts.highWater + .06 ||
          opts.blocked?.(x,z)) return false;
    }
    return true;
  };
  const valid: boolean[] = [];
  for (let r = 0; r < d; r++) for (let c = 0; c < w; c++) valid.push(clear(point(c,r)));
  const reached = new Uint8Array(w * d), q: number[] = [];
  // 실제 입구 G는 경계 바깥이므로 0.3m 안쪽인 중앙 두 셀에서 시작한다.
  const r = d - 2;
  for (let c = Math.floor(w / 2) - 1; c <= Math.floor(w / 2); c++) {
    const k = r * w + c;
    if (valid[k]) { reached[k] = 1; q.push(k); }
  }
  for (let i = 0; i < q.length; i++) {
    const k = q[i], c = k % w, r = Math.floor(k / w), from = point(c,r);
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nc = c + dx, nr = r + dz, nk = nr * w + nc;
      if (nc < 0 || nc >= w || nr < 0 || nr >= d || reached[nk] || !valid[nk]) continue;
      const to = point(nc,nr), mid = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
      if (!clear(mid)) continue;
      reached[nk] = 1; q.push(nk);
    }
  }
  return required.every(target => {
    if (!finite(target.x) || !finite(target.z) || !clear(target)) return false;
    return q.some(k => {
      const p = point(k % w, Math.floor(k / w));
      if (Math.hypot(p.x - target.x, p.z - target.z) > spacing * Math.SQRT2 + EPS) return false;
      return clear({ x: (p.x + target.x) / 2, z: (p.z + target.z) / 2 });
    });
  });
}

export function validateGarden(items: readonly GardenPlacement[], opts: GardenOptions): GardenCheck {
  if (!Array.isArray(items) || !finite(opts.highWater)) return failure('invalid');
  if (items.length > G.maxActivePlacements) return failure('limit');
  const checked: Checked[] = [];
  const ids = new Set<string>();
  for (const p of items) {
    if (!p || ids.has(p.id)) return failure('invalid', p?.id);
    const box = gardenFootprint(p), reserved = gardenFootprint(p, false);
    if (!box || !reserved) return failure('invalid', p.id);
    ids.add(p.id);
    if (!bounds(reserved) || !bounds(box)) return failure('bounds', p.id);
    if (inPath(reserved) || inPath(box)) return failure('path', p.id);
    const anchor=gardenAnchorKind(p.kind);
    if((anchor&&p.surface!==anchor)||(!anchor&&(p.surface==='wall'||p.surface==='hook')))return failure('parent',p.id);
    if (isGround(p)) {
      if (p.parentId !== undefined) return failure('parent', p.id);
      const m = measureGardenFootprint(reserved, opts);
      if (m.minGround < opts.highWater + .06) return failure('wet', p.id);
      if (m.rise > G.maxRise + EPS) return failure('slope', p.id);
    }
    checked.push({ p, box, reserved });
  }
  const occupiedAnchors=new Set<string>();
  for(const o of checked) if(o.p.surface==='wall'||o.p.surface==='hook') {
    const parent=checked.find(a=>a.p.id===o.p.parentId);
    const expected=parent?mountGardenItem(o.p,parent.p):null;
    if(!parent||!expected||o.p.mode!=='free'||o.p.surface!==expected.surface||o.p.xCm!==expected.xCm||o.p.zCm!==expected.zCm||
       o.p.rotation!==expected.rotation||o.p.widthCm!==expected.widthCm||o.p.depthCm!==expected.depthCm||o.p.insetCm!==expected.insetCm||
       !containedBy(o.box,parent.box)||occupiedAnchors.has(parent.p.id))return failure('parent',o.p.id,o.p.parentId);
    occupiedAnchors.add(parent.p.id);
  }
  for (const o of checked) if (o.p.surface === 'table') {
    const parent = checked.find(a => a.p.id === o.p.parentId);
    if (!parent || parent === o || !isGround(parent.p) || !isTable(parent.p) ||
      !containedBy(o.box, parent.box)) return failure('parent', o.p.id, o.p.parentId);
  }
  for (let a = 0; a < checked.length; a++) for (let b = a + 1; b < checked.length; b++) {
    const x = checked[a], y = checked[b];
    if (!isGround(x.p) || !isGround(y.p)) {
      if (x.p.surface !== 'table' || y.p.surface !== 'table' || x.p.parentId !== y.p.parentId) continue;
    } else if (isFloor(x.p) !== isFloor(y.p)) continue; // 바닥 장식은 다른 높이
    if (clearance(x.box,y.box) < G.minClearance - EPS) return failure('overlap', x.p.id,y.p.id);
  }
  const obstacles = checked.filter(isGroundObstacle);
  const seats = obstacles.filter(o => canSit(o.p));
  const required = [...(opts.requiredAccess ?? [])];
  // 입구에서 정원 중앙까지는 고정 동선이며 그 지점은 항상 접근 가능해야 한다.
  required.push(G.center, { x: G.entry.x, z: G.entry.z - .3 });
  for (const seat of seats) {
    const stand = standingPosition(seat);
    if (!bounds(stand) || obstacles.some(o => clearance(stand,o.box) < G.minClearance - EPS))
      return failure('access',seat.p.id);
    required.push(stand.center);
  }
  if (!reachableTargets(obstacles.map(o => o.box), required, opts)) return failure('access');
  return { ok: true };
}

export function recoverGarden(items: readonly GardenPlacement[], opts: GardenOptions): { active: GardenPlacement[]; unplaced: GardenPlacement[] } {
  const active: GardenPlacement[] = [];
  const unplaced: GardenPlacement[] = [];
  // 부모(바닥)가 자식(탁자 위)보다 먼저 와야 하며 무효 자료는 원본으로 보존한다.
  const sorted = [...items].sort((a,b) => Number(!isGround(a)) - Number(!isGround(b)));
  for (const p of sorted) {
    if (validateGarden([...active, p], opts).ok) active.push({ ...p });
    else unplaced.push({ ...p });
  }
  return { active, unplaced };
}

export function putAwayGardenItem(items: readonly GardenPlacement[], id: string): { active: GardenPlacement[]; stored: GardenPlacement[] } {
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of items) if (p.parentId && ids.has(p.parentId) && !ids.has(p.id)) { ids.add(p.id); changed = true; }
  }
  return { active: items.filter(p => !ids.has(p.id)).map(p => ({ ...p })),
    stored: items.filter(p => ids.has(p.id)).map(p => ({ ...p })) };
}

/** 편집 전 복사본과 최대 30회 이력을 화면 상태와 독립적으로 관리한다. */
export class GardenEditHistory {
  private readonly original: GardenPlacement[];
  private current: GardenPlacement[];
  private undoStates: GardenPlacement[][] = [];
  private redoStates: GardenPlacement[][] = [];
  constructor(items: readonly GardenPlacement[]) {
    this.original = items.map(p => ({ ...p }));
    this.current = this.original.map(p => ({ ...p }));
  }
  snapshot(): GardenPlacement[] { return this.current.map(p => ({ ...p })); }
  get canUndo(): boolean { return this.undoStates.length > 0; }
  get canRedo(): boolean { return this.redoStates.length > 0; }
  edit(next: readonly GardenPlacement[]): void {
    this.undoStates.push(this.snapshot());
    if (this.undoStates.length > G.historyLimit) this.undoStates.shift();
    this.current = next.map(p => ({ ...p }));
    this.redoStates = [];
  }
  undo(): GardenPlacement[] {
    const prior = this.undoStates.pop();
    if (prior) { this.redoStates.push(this.snapshot()); this.current = prior; }
    return this.snapshot();
  }
  redo(): GardenPlacement[] {
    const next = this.redoStates.pop();
    if (next) { this.undoStates.push(this.snapshot()); this.current = next; }
    return this.snapshot();
  }
  cancel(): GardenPlacement[] {
    this.current = this.original.map(p => ({ ...p }));
    this.undoStates = [];
    this.redoStates = [];
    return this.snapshot();
  }
}

/** 게임용 정원 도안 목록: 크기와 접점은 편집기의 기본값이며 실제 지형에서 검증한다. */
export type GardenCategory = 'fence'|'floor'|'rest'|'light'|'decor'|'nature'|'tool'|'pottery';
export const GARDEN_CATEGORIES:Record<GardenCategory,string>={fence:LIFE_T.copy001,floor:LIFE_T.copy002,rest:LIFE_T.copy003,light:LIFE_T.copy004,decor:LIFE_T.copy005,nature:LIFE_T.copy006,tool:LIFE_T.copy007,pottery:LIFE_T.copy008};
export interface GardenCatalogItem {
  kind:string;label:string;category:GardenCategory;w:number;d:number;mark:string;
  variants:readonly {id:string;label:string}[];small?:boolean;surface?:'ground'|'table'|'wall'|'hook';
}
const wood=[{id:'wood',label:LIFE_T.copy009},{id:'white',label:LIFE_T.copy010},{id:'stone',label:LIFE_T.copy011}] as const;
const clay=[{id:'earth',label:LIFE_T.copy012},{id:'honey',label:LIFE_T.copy013},{id:'teal',label:LIFE_T.copy014},{id:'milk',label:LIFE_T.copy015}] as const;
export const GARDEN_CATALOG:readonly GardenCatalogItem[]=[
 {kind:'fence',label:LIFE_T.copy016,category:'fence',w:2,d:1,mark:'▥',variants:wood},
 {kind:'garden-wall',label:LIFE_T.gardenWall,category:'fence',w:3,d:1,mark:'▥',variants:wood},
 {kind:'garden-eave',label:LIFE_T.gardenEave,category:'fence',w:2,d:2,mark:'⌂',variants:wood},
 {kind:'floor',label:LIFE_T.copy002,category:'floor',w:2,d:2,mark:'▦',variants:[{id:'grass',label:LIFE_T.copy017},{id:'gravel',label:LIFE_T.copy018},{id:'stone',label:LIFE_T.copy019},{id:'wood',label:LIFE_T.copy020}]},
 {kind:'bench',label:LIFE_T.copy021,category:'rest',w:4,d:2,mark:'━',variants:wood},
 {kind:'rocker',label:LIFE_T.copy022,category:'rest',w:2,d:2,mark:'▱',variants:wood},
 {kind:'hammock',label:LIFE_T.copy023,category:'rest',w:4,d:2,mark:'⌣',variants:wood},
 {kind:'table',label:LIFE_T.copy024,category:'rest',w:3,d:3,mark:'▣',variants:wood},
 {kind:'lantern',label:LIFE_T.copy025,category:'light',w:1,d:1,mark:'✧',variants:clay,small:true},
 {kind:'stringlight',label:LIFE_T.copy026,category:'light',w:3,d:1,mark:'⋰',variants:wood},
 {kind:'windmill',label:LIFE_T.copy027,category:'decor',w:1,d:1,mark:'✺',variants:wood,small:true},
 {kind:'birdhouse',label:LIFE_T.copy028,category:'decor',w:1,d:1,mark:'⌂',variants:wood,small:true},
 {kind:'mailbox',label:LIFE_T.copy029,category:'decor',w:1,d:1,mark:'▤',variants:wood,small:true},
 {kind:'cart',label:LIFE_T.copy030,category:'decor',w:2,d:1,mark:'▰',variants:wood},
 {kind:'flowerbed',label:LIFE_T.copy031,category:'nature',w:4,d:2,mark:'❀',variants:[{id:'pink',label:LIFE_T.copy032},{id:'white',label:LIFE_T.copy033},{id:'mixed',label:LIFE_T.copy034}]},
 {kind:'flower-tree',label:LIFE_T.copy035,category:'nature',w:2,d:2,mark:'✿',variants:wood},
 {kind:'shrub',label:LIFE_T.copy036,category:'nature',w:1,d:1,mark:'♣',variants:wood,small:true},
 {kind:'rock',label:LIFE_T.copy037,category:'nature',w:1,d:1,mark:'◆',variants:wood,small:true},
 {kind:'pond',label:LIFE_T.copy038,category:'nature',w:3,d:2,mark:'≈',variants:wood},
 {kind:'shovel',label:LIFE_T.copy039,category:'tool',w:1,d:1,mark:'♠',variants:wood,small:true},
 {kind:'rake',label:LIFE_T.copy040,category:'tool',w:1,d:1,mark:'≋',variants:wood,small:true},
 {kind:'wateringcan',label:LIFE_T.copy041,category:'tool',w:1,d:1,mark:'◒',variants:clay,small:true},
 {kind:'wheelbarrow',label:LIFE_T.copy042,category:'tool',w:2,d:1,mark:'▱',variants:wood},
 {kind:'pot',label:LIFE_T.copy043,category:'pottery',w:1,d:1,mark:'❀',variants:clay,small:true,surface:'table'},
 {kind:'vase',label:LIFE_T.copy044,category:'pottery',w:1,d:1,mark:'♧',variants:clay,small:true,surface:'table'},
 {kind:'onggi',label:LIFE_T.copy045,category:'pottery',w:1,d:1,mark:'◕',variants:clay,small:true},
 {kind:'plate',label:LIFE_T.copy046,category:'pottery',w:1,d:1,mark:'◉',variants:clay,small:true,surface:'table'},
 {kind:'chime',label:LIFE_T.copy047,category:'pottery',w:1,d:1,mark:'♢',variants:clay,small:true},
 {kind:'wall-plate',label:LIFE_T.wallPlate,category:'pottery',w:1,d:1,mark:'◉',variants:clay,small:true,surface:'wall'},
 {kind:'hanging-chime',label:LIFE_T.hangingChime,category:'pottery',w:1,d:1,mark:'♢',variants:clay,small:true,surface:'hook'},
];
export const catalogGardenItem = (kind:string):GardenCatalogItem|undefined=>GARDEN_CATALOG.find(a=>a.kind===kind);
export type SavedGardenItem = GardenPlacement & {variant:string;revision:number};
export function isSavedGardenItem(value:unknown):value is SavedGardenItem {
  if(!value||typeof value!=='object')return false;
  const p=value as SavedGardenItem,catalog=catalogGardenItem(p.kind);
  if(typeof p.id!=='string'||!/^[-a-z0-9:]{1,100}$/i.test(p.id)||!catalog||!catalog.variants.some(v=>v.id===p.variant)||
    !Number.isSafeInteger(p.revision)||p.revision<1||p.revision>=Number.MAX_SAFE_INTEGER||
    (p.stored!==undefined&&p.stored!==true)||(p.color!==undefined&&(typeof p.color!=='string'||p.color.length>32)))return false;
  if(p.rotation===undefined||p.insetCm!==undefined&&typeof p.insetCm!=='number')return false;
  const anchor=gardenAnchorKind(p.kind);
  if(anchor){
    if(p.surface!==anchor||typeof p.parentId!=='string'||p.mode!=='free'||p.insetCm!==10)return false;
  }else if(p.surface==='table'&&catalog.surface!=='table'||p.surface==='wall'||p.surface==='hook')return false;
  if(p.mode==='grid'&&!((p.w===catalog.w&&p.d===catalog.d)||(p.w===catalog.d&&p.d===catalog.w)))return false;
  if(p.mode==='free'&&(!catalog.small||p.widthCm!==catalog.w*50||p.depthCm!==catalog.d*50))return false;
  return !!gardenFootprint(p,false)&&!!gardenFootprint(p,true);
}
export function activeGardenItems(memory:{placements:readonly unknown[]}):SavedGardenItem[]{
 return memory.placements.filter(isSavedGardenItem).filter(p=>!p.stored);
}
export function storedGardenItems(memory:{placements:readonly unknown[]}):SavedGardenItem[]{
 return memory.placements.filter(isSavedGardenItem).filter(p=>p.stored);
}
/** Pure persisted shape check only; the editor must additionally call validateGarden with loaded terrain. */
export function validateSavedGarden(items:readonly SavedGardenItem[]):boolean {
 if(items.length>G.maxActivePlacements||!items.every(isSavedGardenItem)||new Set(items.map(p=>p.id)).size!==items.length)return false;
 const active=items.filter(p=>!p.stored);
 return validateGarden(active,{ground:()=>6,waterGround:()=>6,highWater:4.03}).ok;
}

/** Current player-center test, matching the editor's obstacle-radius check. Does not block floors or table-top items. */
export function gardenBlocksPoint(memory:{placements:readonly unknown[]},x:number,z:number,radius=G.personRadius):boolean{
 if(!finite(x)||!finite(z)||!finite(radius)||radius<0)return true;
 if(x<G.minX-radius||x>G.maxX+radius||z<G.minZ-radius||z>G.maxZ+radius)return false;
 return activeGardenItems(memory).filter(p=>isGround(p)&&!isFloor(p)).some(p=>{
   const box=gardenFootprint(p);
   return !!box&&distanceToRect({x,z},box)<radius-EPS;
 });
}
