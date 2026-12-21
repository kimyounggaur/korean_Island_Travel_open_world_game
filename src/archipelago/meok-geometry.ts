import type { Heightfield } from '../world/heightfield';
import { buildMeokArt, type ArtEdge, type MeokArt } from './meok-art';

/** Game coordinates only. No real-world navigation is implied by this corridor. */
export const MEOK_A = Object.freeze({ x: 450, z: 595, h: Math.atan2(-70, 495) });
export const MEOK_B = Object.freeze({ x: 380, z: 1090 });
export const MEOK_LENGTH = Math.hypot(MEOK_B.x - MEOK_A.x, MEOK_B.z - MEOK_A.z);
const DX = (MEOK_B.x - MEOK_A.x) / MEOK_LENGTH;
const DZ = (MEOK_B.z - MEOK_A.z) / MEOK_LENGTH;
const FLOOR = -7.8; // below this, coastalGrid may coarsen the visible mesh
const DEG = 180 / Math.PI;
export interface MeokPoint { x: number; z: number }
export interface MeokBounds { min: number; max: number }
export interface MeokMeasure {
  /** Signed angular separation in degrees, not overlap area. */
  gap: number;
  meok: MeokBounds;
  deokjeok: MeokBounds;
  origin: number; // radians, clockwise from north
}
export interface MeokCapture extends MeokPoint {
  water: number;
  direction: 'join' | 'open';
}
export function meokCorridor(x: number, z: number) {
  const px = x - MEOK_A.x, pz = z - MEOK_A.z;
  return { s: px * DX + pz * DZ, u: px * DZ - pz * DX };
}
export function meokInRange(x: number, z: number, extra: number = 0): boolean {
  const { s, u } = meokCorridor(x, z);
  // The additional hint region is 45 m along the axis and 15 m across it.
  return Number.isFinite(s) && Number.isFinite(u) &&
    s >= -extra - 1e-9 && s <= MEOK_LENGTH + extra + 1e-9 &&
    Math.abs(u) <= 30 + extra / 3 + 1e-9;
}
export const meokHintInRange = (x: number, z: number) => meokInRange(x, z, 45);

interface Edge {
  a: number;
  b: number;
  lo: number;
  hi: number;
}
interface Island {
  seed: number;
  capacity: Float32Array;
  edges: Edge[];
  coastBuckets: Map<number, Edge[]>;
}
interface Coast extends MeokPoint {}

/** The maximin path height from the seed to a vertex.
 * In the strict land set h > w the vertex is connected iff capacity > w.
 * coastalGrid uses b--c, i.e. NE--SW diagonals. Flood this exact graph once;
 * thereafter water updates need only test edge thresholds, no mesh traversal.
 */
function flood(hf: Heightfield, seed: number): Float32Array {
  const { n, data } = hf;
  const cap = new Float32Array(data.length).fill(-Infinity);
  if (data[seed] <= FLOOR || !Number.isFinite(data[seed])) return cap;
  const heap = new Int32Array(data.length);
  let len = 0;
  function push(i: number) {
    let k = len++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (cap[heap[p]] >= cap[i]) break;
      heap[k] = heap[p]; k = p;
    }
    heap[k] = i;
  }
  function pop(): number {
    const hi = heap[0], tail = heap[--len];
    if (!len) return hi;
    let p = 0;
    while (2 * p + 1 < len) {
      let c = 2 * p + 1;
      if (c + 1 < len && cap[heap[c + 1]] > cap[heap[c]]) c++;
      if (cap[tail] >= cap[heap[c]]) break;
      heap[p] = heap[c]; p = c;
    }
    heap[p] = tail;
    return hi;
  }
  cap[seed] = data[seed]; push(seed);
  while (len) {
    const i = pop(), x = i % n, z = (i / n) | 0;
    const add = (j: number) => {
      if (cap[j] !== -Infinity || !(data[j] > FLOOR)) return;
      cap[j] = Math.min(cap[i], data[j]); push(j);
    };
    if (x > 0) add(i - 1);
    if (x < n - 1) add(i + 1);
    if (z > 0) {
      add(i - n);
      if (x < n - 1) add(i - n + 1);
    }
    if (z < n - 1) {
      add(i + n);
      if (x > 0) add(i + n - 1);
    }
  }
  return cap;
}

class IslandMesh {
  readonly islands: readonly [Island, Island];
  constructor(private hf: Heightfield) {
    const seed = (x: number, z: number) => {
      const { n, size } = hf;
      return Math.round((z / size + .5) * (n - 1)) * n + Math.round((x / size + .5) * (n - 1));
    };
    const build = (id: number): Island => {
      const capacity = flood(hf, id);
      const { data, n } = hf;
      const edges: Edge[] = [];
      const add = (i: number, j: number) => {
        if (capacity[i] <= FLOOR && capacity[j] <= FLOOR) return;
        const a = data[i] <= data[j] ? i : j, b = a === i ? j : i;
        edges.push({ a, b, lo: data[a], hi: data[b] });
      };
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const i = z * n + x;
        if (x + 1 < n) add(i, i + 1);
        if (z + 1 < n) {
          add(i, i + n);
          if (x > 0) add(i, i + n - 1);
        }
      }
      return { seed: id, capacity, edges, coastBuckets: new Map() };
    };
    this.islands = [build(seed(80, 745)), build(seed(-379, -316))];
  }
  point(i: number): MeokPoint {
    const { n, size } = this.hf;
    return { x: ((i % n) / (n - 1) - .5) * size, z: (((i / n) | 0) / (n - 1) - .5) * size };
  }
  valid(water: number): boolean {
    const [meok, deokjeok] = this.islands;
    return Number.isFinite(water) && water >= FLOOR && meok.capacity[meok.seed] > water &&
      deokjeok.capacity[deokjeok.seed] > water && meok.capacity[deokjeok.seed] <= water;
  }
  coast(island: Island, w: number): Coast[] {
    // Bins only limit the edge search. Each intersection uses the exact water value.
    const bin = Math.floor(w * 2);
    let edges = island.coastBuckets.get(bin);
    if (!edges) {
      edges = island.edges.filter(e => e.hi > bin / 2 && e.lo < (bin + 1) / 2 && e.hi > e.lo);
      if (island.coastBuckets.size >= 40) {
        const oldest = island.coastBuckets.keys().next().value;
        if (oldest !== undefined) island.coastBuckets.delete(oldest);
      }
      island.coastBuckets.set(bin, edges);
    }
    const points: Coast[] = [];
    const exact = new Set<number>();
    for (const e of edges) {
      if (e.lo > w || e.hi <= w || island.capacity[e.b] <= w) continue;
      const a = this.point(e.a);
      if (e.lo === w) {
        if (!exact.has(e.a)) { points.push(a); exact.add(e.a); }
        continue;
      }
      const b = this.point(e.b), t = (w - e.lo) / (e.hi - e.lo);
      points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
    return points;
  }
  artEdges(w: number): ArtEdge[] {
    const meok = this.islands[0];
    return meok.edges.filter(e => meok.capacity[e.a] > w || meok.capacity[e.b] > w)
      .map(e => ({ a: { ...this.point(e.a), y: e.lo }, b: { ...this.point(e.b), y: e.hi } }));
  }
}
function wrapDeg(deg: number): number { return ((deg + 180) % 360 + 360) % 360 - 180; }
function angles(coast: Coast[], x: number, z: number, origin: number): MeokBounds {
  let min = Infinity, max = -Infinity;
  for (const p of coast) {
    const theta = wrapDeg((Math.atan2(p.x - x, z - p.z) - origin) * DEG);
    if (theta < min) min = theta;
    if (theta > max) max = theta;
  }
  return { min, max };
}

/** The mesh is prepared only when the integrated mode is installed.
 * Call prepare() before entering the route to avoid the first observation hitch.
 */
export class MeokGeometry {
  private mesh?: IslandMesh;
  private water = NaN;
  private coasts: [Coast[], Coast[]] = [[], []];
  constructor(private readonly heightfield: Heightfield) {}
  prepare(): void {
    if (!this.mesh) this.mesh = new IslandMesh(this.heightfield);
  }
  measure(x: number, z: number, water: number): MeokMeasure | null {
    if (![x, z, water].every(Number.isFinite) || !meokHintInRange(x, z)) return null;
    this.prepare();
    const mesh = this.mesh!;
    if (!mesh.valid(water)) return null;
    if (this.water !== water) {
      this.coasts = [mesh.coast(mesh.islands[0], water), mesh.coast(mesh.islands[1], water)];
      this.water = water;
    }
    if (!this.coasts[0].length || !this.coasts[1].length) return null;
    const origin = Math.atan2(80 - x, z - 744);
    const meok = angles(this.coasts[0], x, z, origin);
    const deokjeok = angles(this.coasts[1], x, z, origin);
    const gap = deokjeok.min - meok.max;
    return Number.isFinite(gap) ? { gap, meok, deokjeok, origin } : null;
  }
  art(candidate: MeokCapture): MeokArt | null {
    const { x, z, water } = candidate;
    if (!meokInRange(x, z)) return null;
    const measure = this.measure(x, z, water);
    if (!measure) return null;
    return buildMeokArt(candidate, measure, this.mesh!.artEdges(water));
  }
}
