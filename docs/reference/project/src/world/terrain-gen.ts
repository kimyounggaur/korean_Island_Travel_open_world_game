import { fbm, smoothstep01 } from './noise';
import type { Island, Outline, Sandbar, Vec2 } from './outline';

/** 다각형까지의 부호 있는 거리(m). 안쪽이면 +, 바깥이면 −. */
export function signedDistance(poly: Vec2[], x: number, z: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const ex = xi - xj;
    const ez = zi - zj;
    const len2 = ex * ex + ez * ez;
    let u = len2 > 0 ? ((x - xj) * ex + (z - zj) * ez) / len2 : 0;
    u = Math.max(0, Math.min(1, u));
    const dx = x - (xj + ex * u);
    const dz = z - (zj + ez * u);
    best = Math.min(best, dx * dx + dz * dz);
  }
  const d = Math.sqrt(best);
  return inside ? d : -d;
}

export function seabedHeight(o: Outline, x: number, z: number): number {
  const s = o.seabed;
  const [ox, oz] = s.noiseOffset ?? [0, 0];
  return s.depth + s.noise * fbm(x / s.noiseScale + ox, z / s.noiseScale + oz);
}

export function sandbarHeight(sb: Sandbar, x: number, z: number): number {
  const a = (sb.rotDeg * Math.PI) / 180;
  const dx = x - sb.cx;
  const dz = z - sb.cz;
  const lx = dx * Math.cos(a) + dz * Math.sin(a);
  const lz = -dx * Math.sin(a) + dz * Math.cos(a);
  const r = Math.hypot(lx / sb.rx, lz / sb.rz);
  let h = r < 1 ? sb.crest - (sb.crest - sb.edge) * r * r : sb.edge - (sb.edge - sb.outer) * smoothstep01((r - 1) / sb.falloff);
  if (r < 1.15) h += (sb.noise ?? 0.1) * fbm(x / 80, z / 80);
  return h;
}

export function islandHeight(isl: Island, x: number, z: number, seabedDepth: number): number {
  const top = isl.beachTop ?? 2.2;
  const d = signedDistance(isl.outline, x, z);
  if (d < 0) {
    const w = isl.beachWidth ?? 420;
    return top - (top - seabedDepth) * smoothstep01(-d / w);
  }
  let bump = 0;
  for (const p of isl.peaks) {
    const r = Math.hypot(x - p.x, z - p.z);
    if (r < p.radius) bump = Math.max(bump, p.height * Math.pow(1 - r / p.radius, p.power ?? 1.5));
  }
  const rough = isl.roughness ?? 0.18;
  const k = 1 - rough + rough * fbm(x / 240, z / 240);
  const rise = smoothstep01(d / Math.max(1, isl.coastRise ?? 60));
  return top + bump * k * rise;
}

/** 실제 크기 좌표(m)에서의 높이(m). 바닥, 모래톱, 섬 가운데 가장 높은 값. */
export function heightAt(o: Outline, x: number, z: number): number {
  let h = seabedHeight(o, x, z);
  for (const sb of o.sandbars) h = Math.max(h, sandbarHeight(sb, x, z));
  for (const isl of o.islands) h = Math.max(h, islandHeight(isl, x, z, o.seabed.depth));
  return h;
}

/**
 * 게임용 높이 격자. n×n 꼭짓점, 게임 좌표 한 변 = size × scale.
 * 꼭짓점 (i, j)의 게임 좌표는 x = −L/2 + i·L/(n−1), z = −L/2 + j·L/(n−1). 행(j)이 z 방향.
 */
export function buildGrid(o: Outline, n: number, scale: number): Float32Array {
  const L = o.size * scale;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const zg = -L / 2 + (j * L) / (n - 1);
    for (let i = 0; i < n; i++) {
      const xg = -L / 2 + (i * L) / (n - 1);
      out[j * n + i] = heightAt(o, xg / scale, zg / scale);
    }
  }
  return out;
}
