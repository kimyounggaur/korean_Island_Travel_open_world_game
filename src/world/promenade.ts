/** Elevated walking surface, independent of the water/boat heightfield. */
import { PIER, boatPoints, type HeightAt, type XZ } from './pier-plan';
import type { Support } from './pier-surface';

export type PromenadePoint = XZ & { y: number };
export type PromenadeTriangle = [PromenadePoint, PromenadePoint, PromenadePoint];
export interface PromenadeSection {
  left: PromenadePoint;
  center: PromenadePoint;
  right: PromenadePoint;
}
export interface PromenadePlan {
  id: string;
  width: number;
  railHeight: number;
  sections: PromenadeSection[];
  /** Use exactly these triangles to render the surface and test foot height. */
  triangles: PromenadeTriangle[];
  maxGrade: number;
  /** Optional observation deck ending in a transverse rail, not an exit. */
  closedEnd?: boolean;
}
export type PromenadeResult = { plan: PromenadePlan; reason: null } | { plan: null; reason: string };

export const PROMENADE = { WIDTH: 1.60, RAIL_HEIGHT: 1.05, MAX_GRADE: .12, SEAM_STEP: .05, SAMPLE: .1 } as const;
const EPS = 1e-7;
const dx = (a: XZ, b: XZ): XZ => ({ x: a.x - b.x, z: a.z - b.z });
const dot = (a: XZ, b: XZ): number => a.x * b.x + a.z * b.z;
const scale = (a: XZ, s: number): XZ => ({ x: a.x * s, z: a.z * s });
const add = (a: XZ, b: XZ): XZ => ({ x: a.x + b.x, z: a.z + b.z });
const dist = (a: XZ, b: XZ): number => Math.hypot(a.x - b.x, a.z - b.z);
const unit = (a: XZ): XZ => scale(a, 1 / Math.hypot(a.x, a.z));
const norm = (a: XZ): XZ => ({ x: -a.z, z: a.x });
const lerp = (a: XZ, b: XZ, t: number): XZ => add(a, scale(dx(b, a), t));
const distanceToSegment = (p: XZ, a: XZ, b: XZ): number => {
  const d = dx(b, a);
  const k = Math.min(1, Math.max(0, dot(dx(p, a), d) / (dot(d, d) || 1)));
  return dist(p, add(a, scale(d, k)));
};

function triangleHeight(t: PromenadeTriangle, p: XZ): number | null {
  const [a, b, c] = t;
  const ab = dx(b, a), ac = dx(c, a), ap = dx(p, a);
  const det = ab.x * ac.z - ab.z * ac.x;
  if (Math.abs(det) < EPS) return null;
  const u = (ap.x * ac.z - ap.z * ac.x) / det;
  const v = (ab.x * ap.z - ab.z * ap.x) / det;
  if (u < -EPS || v < -EPS || u + v > 1 + EPS) return null;
  return a.y + u * (b.y - a.y) + v * (c.y - a.y);
}

export function promenadeSurface(plan: PromenadePlan | null | undefined, x: number, z: number): number | null {
  if (!plan || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const p = { x, z };
  // Each span owns consecutive triangles between its two cross-sections.
  // Broad-phase exclusion keeps per-frame queries local even with dense
  // seam vertices. A nonstandard manually supplied triangulation falls
  // back to the direct exact test.
  const perSpan = plan.triangles.length / Math.max(1, plan.sections.length - 1);
  if (Number.isInteger(perSpan) && perSpan > 0 && plan.sections.length > 1) {
    for (let i = 1; i < plan.sections.length; i++) {
      const a = plan.sections[i - 1], b = plan.sections[i];
      if (x < Math.min(a.left.x, a.right.x, b.left.x, b.right.x) - EPS ||
          x > Math.max(a.left.x, a.right.x, b.left.x, b.right.x) + EPS ||
          z < Math.min(a.left.z, a.right.z, b.left.z, b.right.z) - EPS ||
          z > Math.max(a.left.z, a.right.z, b.left.z, b.right.z) + EPS) continue;
      for (let k = (i - 1) * perSpan; k < i * perSpan; k++) {
        const y = triangleHeight(plan.triangles[k], p);
        if (y !== null) return y;
      }
    }
    return null;
  }
  for (const t of plan.triangles) {
    const y = triangleHeight(t, p);
    if (y !== null) return y;
  }
  return null;
}

export function promenadeContains(plan: PromenadePlan | null | undefined, x: number, z: number): boolean {
  return promenadeSurface(plan, x, z) !== null;
}

function railDistance(plan: PromenadePlan, p: XZ): number {
  let best = Infinity;
  for (let i = 1; i < plan.sections.length; i++) {
    const a = plan.sections[i - 1], b = plan.sections[i];
    best = Math.min(best, distanceToSegment(p, a.left, b.left), distanceToSegment(p, a.right, b.right));
  }
  if(plan.closedEnd){const end=plan.sections.at(-1)!;best=Math.min(best,distanceToSegment(p,end.left,end.right));}
  return best;
}
function canOccupy(plan: PromenadePlan, p: XZ): boolean {
  return promenadeContains(plan, p.x, p.z) && railDistance(plan, p) >= PIER.PERSON_R - EPS;
}
function gateCross(plan: PromenadePlan, from: XZ, to: XZ, entering: boolean): XZ | null {
  // Only the transverse lines at the two ends have no railing.
  for (const end of plan.closedEnd ? [0] : [0, plan.sections.length - 1]) {
    const a = plan.sections[end], b = plan.sections[end === 0 ? 1 : end - 1];
    const transverse = dx(a.right, a.left);
    const normal = unit(norm(transverse));
    // A mitered opening may not be perpendicular to the center segment.
    // Intersect the actual transverse rail opening, then orient inward.
    const inside = dot(normal,dx(b.center,a.center))>0?normal:scale(normal,-1);
    const f = dot(dx(from, a.center), inside), t = dot(dx(to, a.center), inside);
    if (entering ? (f > EPS || t <= EPS) : (f < -EPS || t >= -EPS)) continue;
    const p = lerp(from, to, f / (f - t));
    if (distanceToSegment(p, a.left, a.right) > EPS ||
        dist(p, a.left) < PIER.PERSON_R - EPS || dist(p, a.right) < PIER.PERSON_R - EPS ||
        railDistance(plan, p) < PIER.PERSON_R - EPS) continue;
    return p;
  }
  return null;
}

/** A substep (<=0.10 m). undefined means the existing pier/ground resolver
 * stays responsible. null means a blocked edge. The retained support, not the
 * mere presence of a plank overhead, determines if the walker is on top. */
export function promenadeStep(plan: PromenadePlan, ground: HeightAt, previous: Support, from: XZ, to: XZ): Support | null | undefined {
  if (previous.kind === 'promenade') {
    if (previous.pathId !== plan.id) return null;
    if (canOccupy(plan, to)) return { kind: 'promenade', pathId: plan.id, y: promenadeSurface(plan, to.x, to.z)! };
    const seam = gateCross(plan, from, to, false);
    if (!seam || promenadeContains(plan, to.x, to.z)) return null;
    const h = ground(seam.x, seam.z), endY = promenadeSurface(plan, seam.x, seam.z);
    const y = ground(to.x, to.z);
    if (endY === null || !Number.isFinite(y) || !Number.isFinite(h) || Math.abs(h - endY) > PROMENADE.SEAM_STEP + EPS) return null;
    return { kind: 'ground', y };
  }
  if (previous.kind !== 'ground') return undefined;
  if (!promenadeContains(plan, to.x, to.z)) return undefined;
  // Ground is allowed to reach the exact entrance boundary, but never to
  // walk under/through a side rail or jump up to a high deck from the side.
  const seam = gateCross(plan, from, to, true);
  if (!seam || !canOccupy(plan, to)) {
    const atEnd = (plan.closedEnd?[plan.sections[0]]:[plan.sections[0], plan.sections.at(-1)!]).some(e =>
      distanceToSegment(to, e.left, e.right) <= EPS && railDistance(plan, to) >= PIER.PERSON_R - EPS);
    if (atEnd && Math.abs(ground(to.x, to.z) - promenadeSurface(plan, to.x, to.z)!) <= PROMENADE.SEAM_STEP + EPS)
      return { kind: 'ground', y: ground(to.x, to.z) };
    return null;
  }
  const y = promenadeSurface(plan, seam.x, seam.z);
  if (y === null || !Number.isFinite(ground(seam.x, seam.z)) || Math.abs(y - ground(seam.x, seam.z)) > PROMENADE.SEAM_STEP + EPS) return null;
  return { kind: 'promenade', pathId: plan.id, y: promenadeSurface(plan, to.x, to.z)! };
}

function makeTriangles(rows: readonly PromenadePoint[][]): PromenadeTriangle[] {
  const triangles: PromenadeTriangle[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    for (let k = 1; k < a.length; k++) triangles.push([a[k - 1], b[k - 1], a[k]], [a[k], b[k - 1], b[k]]);
  }
  return triangles;
}

/** Conservative whole-hull survey. If any sampled pose can overlap the
 * deck (including clearance) without a robustly dry/shallow sample, reject
 * the candidate rather than silently changing playH or a shipping route.
 * The expanded search radius includes all rotated hulls and the sample gap;
 * 0.20 m height margin protects the gaps between nearby pose samples. */
export function boatOverlapRisk(plan: PromenadePlan, waterGround: HeightAt, highWater: number): boolean {
  const vertices = plan.sections.flatMap(s => [s.left, s.right]);
  const radius = Math.hypot(PIER.BOAT_HALF_LEN, PIER.BOAT_HALF_WIDTH) + PIER.CLEARANCE + .20;
  const minX = Math.floor((Math.min(...vertices.map(p => p.x)) - radius) * 4) / 4;
  const maxX = Math.max(...vertices.map(p => p.x)) + radius;
  const minZ = Math.floor((Math.min(...vertices.map(p => p.z)) - radius) * 4) / 4;
  const maxZ = Math.max(...vertices.map(p => p.z)) + radius;
  const deepestAcceptableBottom = highWater - .63 + .20;
  for (let x = minX; x <= maxX; x += .25) for (let z = minZ; z <= maxZ; z += .25) {
    const centerBottom = waterGround(x, z);
    if (!Number.isFinite(centerBottom)) return true;
    if (centerBottom > deepestAcceptableBottom) continue;
    const p = { x, z };
    let near = false;
    for (let i = 1; i < plan.sections.length; i++) {
      if (distanceToSegment(p, plan.sections[i - 1].center, plan.sections[i].center) <= radius + plan.width) {
        near = true; break;
      }
    }
    if (!near) continue;
    for (let k = 0; k < 24; k++) {
      const pose = { x, z, h: k * Math.PI / 24 };
      const points = boatPoints(pose);
      const bottom = points.map(q => waterGround(q.x, q.z));
      if (bottom.some(y => !Number.isFinite(y))) return true;
      if (bottom.some(y => y > deepestAcceptableBottom)) continue;
      // Even when a coarse boat sample isn't directly on a narrow plank,
      // its full hull may overlap. Test all of the densely spaced deck
      // section points against an expanded oriented hull.
      const along = { x: Math.sin(pose.h), z: Math.cos(pose.h) }, across = norm(along);
      if (plan.sections.some(s => [s.left, s.center, s.right].some(q =>
        Math.abs(dot(dx(q, p), along)) <= PIER.BOAT_HALF_LEN + .75 &&
        Math.abs(dot(dx(q, p), across)) <= PIER.BOAT_HALF_WIDTH + .75)) ||
        points.some(q => promenadeContains(plan, q.x, q.z))) return true;
    }
  }
  return false;
}

/** Form a mitered deck on surveyed ground, then reject rather than flattening
 * the shore if even a single sampled section can't meet the constraints.
 * The optional interior heights correspond to the centre of each design knot. */
export function buildPromenade(
  knots: readonly XZ[], knotHeights: readonly (number | null)[], ground: HeightAt, highWater: number,
  blocked: (x: number, z: number) => boolean, gate: (x0: number, z0: number, x1: number, z1: number) => string,
  waterGround: HeightAt = ground, id = 'soijak-promenade',
): PromenadeResult {
  if (knots.length < 2 || knots.length !== knotHeights.length || !Number.isFinite(highWater) ||
      knots.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return { plan: null, reason: 'invalid-knots' };
  const fail = (reason: string): PromenadeResult => ({ plan: null, reason });
  const sections: PromenadeSection[] = [];
  const rows: PromenadePoint[][] = [];
  const edgeAt = (i: number): XZ => {
    const prev = i > 0 ? unit(dx(knots[i], knots[i - 1])) : unit(dx(knots[1], knots[0]));
    const next = i < knots.length - 1 ? unit(dx(knots[i + 1], knots[i])) : prev;
    const n = unit(add(norm(prev), norm(next)));
    return scale(n, PROMENADE.WIDTH / (2 * dot(n, norm(prev))));
  };
  const anchors: PromenadeSection[] = knots.map((p, i) => {
    const edge = edgeAt(i), l = add(p, edge), r = dx(p, edge);
    const h = knotHeights[i];
    return { left: { ...l, y: h ?? ground(l.x, l.z) }, center: { ...p, y: h ?? ground(p.x, p.z) },
      right: { ...r, y: h ?? ground(r.x, r.z) } };
  });
  if (anchors.some((a, i) => [a.left, a.center, a.right].some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) ||
      dist(a.left, a.right) > PROMENADE.WIDTH * 1.5 ||
      (i > 0 && dist(a.center, anchors[i - 1].center) < .01))) return fail('invalid-cross-section');
  // More than three vertices are necessary at a nonplanar shore seam.
  // The rail endpoints and centre remain explicit for scene alignment.
  const LANES = 16;
  const anchorRows = anchors.map((a, i) => Array.from({ length: LANES + 1 }, (_, lane): PromenadePoint => {
    const p = lerp(a.left, a.right, lane / LANES);
    return { ...p, y: knotHeights[i] ?? ground(p.x, p.z) };
  }));
  const append = (r: PromenadePoint[]): void => {
    rows.push(r);
    sections.push({ left: r[0], center: r[LANES / 2], right: r[LANES] });
  };
  for (let i = 1; i < anchorRows.length; i++) {
    const a = anchorRows[i - 1], b = anchorRows[i];
    const n = Math.max(1, Math.ceil(dist(anchors[i - 1].center, anchors[i].center) / .25));
    if (i === 1) append(a);
    for (let j = 1; j <= n; j++) append(a.map((u, lane) => {
      const v = b[lane], t = j / n;
      return { ...lerp(u, v, t), y: u.y + (v.y - u.y) * t };
    }));
  }
  for (const r of [rows[0], rows.at(-1)!]) {
    for (let lane = 1; lane < r.length; lane++) {
      const a = r[lane - 1], b = r[lane];
      for (let k = 0; k <= 3; k++) {
        const t = k / 3, p = lerp(a, b, t), y = a.y + (b.y - a.y) * t;
        const h = ground(p.x, p.z), w = waterGround(p.x, p.z);
        if (![h, w, y].every(Number.isFinite) || blocked(p.x, p.z) || Math.min(h, w) < highWater + .1) return fail('seam-undry-or-blocked');
        if (Math.abs(y - h) > PROMENADE.SEAM_STEP + EPS) return fail('seam-step');
      }
    }
  }
  let maxGrade = 0;
  for (let i = 1; i < rows.length; i++) for (let lane = 0; lane <= LANES; lane++) {
    const a = rows[i - 1][lane], b = rows[i][lane];
    maxGrade = Math.max(maxGrade, Math.abs(b.y - a.y) / dist(a, b));
  }
  if (!Number.isFinite(maxGrade) || maxGrade > PROMENADE.MAX_GRADE + EPS) return fail('deck-grade');
  const plan: PromenadePlan = { id, width: PROMENADE.WIDTH, railHeight: PROMENADE.RAIL_HEIGHT,
    sections, triangles: makeTriangles(rows), maxGrade };
  // Iterate each small triangle directly; no search through thousands of
  // unrelated triangles is needed for the initial surface survey.
  for (const tri of plan.triangles) {
    const [a, b, c] = tri;
    for (let u = 0; u <= 3; u++) for (let v = 0; v <= 3 - u; v++) {
      const p = add(a, add(scale(dx(b, a), u / 3), scale(dx(c, a), v / 3)));
      const y = triangleHeight(tri, p), h = ground(p.x, p.z);
      if (y === null || !Number.isFinite(h) || blocked(p.x, p.z) || y < highWater + .1 ||
          gate(a.x, a.z, p.x, p.z) !== 'ok' || gate(p.x, p.z, a.x, a.z) !== 'ok') return fail('deck-undry-or-blocked');
      if (h > y + .015) return fail('deck-ground-intersection');
    }
  }
  if (boatOverlapRisk(plan, waterGround, highWater)) return fail('deck-hull-overlap-risk');
  // Verify the full central corridor through the actual collision checks.
  let support: Support = { kind: 'ground', y: anchors[0].center.y };
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1].center, b = sections[i].center;
    const n = Math.ceil(dist(a, b) / PROMENADE.SAMPLE);
    for (let k = 1; k <= n; k++) {
      const next = promenadeStep(plan, ground, support, lerp(a, b, (k - 1) / n), lerp(a, b, k / n));
      if (!next || next.kind !== 'promenade') return fail('deck-walk-clearance');
      support = next;
    }
  }
  return { plan, reason: null };
}
