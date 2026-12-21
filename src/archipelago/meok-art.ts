import type { MeokCapture, MeokMeasure } from './meok-geometry';

export interface ArtVertex { x: number; y: number; z: number }
export interface ArtEdge { a: ArtVertex; b: ArtVertex }
export interface MeokArt {
  /** 65 uniformly spaced angular-height values, bottom=0, top=255. */
  ridge: number[];
  baseline: number;
}
const RAD = Math.PI / 180;

/** Compute the maximum angular elevation along a ray through each triangle.
 * An affine height along a ray has monotonic (height-eye)/distance between
 * triangle-edge crossings. Therefore the maxima occur at the exact crossings.
 */
export function buildMeokArt(capture: MeokCapture, measure: MeokMeasure, edges: ArtEdge[]): MeokArt | null {
  const width = measure.meok.max - measure.meok.min;
  if (!Number.isFinite(width) || width <= .05 || width >= 180 || !edges.length) return null;
  const eye = capture.water + 3;
  const columns: number[] = [];
  for (let i = 0; i <= 128; i++) {
    const bearing = measure.origin + (measure.meok.min + width * i / 128) * RAD;
    const dx = Math.sin(bearing), dz = -Math.cos(bearing);
    let high = -Infinity;
    const sample = (distance: number, height: number) => {
      if (distance > 1e-6 && height >= capture.water - 1e-6) {
        high = Math.max(high, Math.atan2(Math.max(capture.water, height) - eye, distance));
      }
    };
    for (const { a, b } of edges) {
      const ax = a.x - capture.x, az = a.z - capture.z;
      const ex = b.x - a.x, ez = b.z - a.z;
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) {
        // A ray running exactly along an edge includes either endpoint.
        if (Math.abs(ax * dz - az * dx) < 1e-7) {
          sample(ax * dx + az * dz, a.y);
          sample((b.x - capture.x) * dx + (b.z - capture.z) * dz, b.y);
          if ((a.y < capture.water) !== (b.y < capture.water)) {
            const t = (capture.water - a.y) / (b.y - a.y);
            sample((ax + ex * t) * dx + (az + ez * t) * dz, capture.water);
          }
        }
        continue;
      }
      const t = (ax * ez - az * ex) / det;
      const u = (ax * dz - az * dx) / det;
      if (u >= -1e-9 && u <= 1 + 1e-9) {
        sample(t, a.y + Math.min(1, Math.max(0, u)) * (b.y - a.y));
      }
    }
    columns.push(high);
  }
  // A nearly invisible summit or an actual missing span is not a record.
  // Only a one- or two-column numerical gap between known rays is bridged.
  for (let i = 0; i < columns.length;) {
    if (Number.isFinite(columns[i])) { i++; continue; }
    const start = i;
    while (i < columns.length && !Number.isFinite(columns[i])) i++;
    if (i - start > 2 || start === 0 || i === columns.length) return null;
    const left = columns[start - 1], right = columns[i];
    for (let j = start; j < i; j++) columns[j] = left + (right - left) * (j - start + 1) / (i - start + 1);
  }
  // The baseline is water as viewed toward the fixed island reference point.
  const sea = Math.atan2(-3, Math.hypot(80 - capture.x, 744 - capture.z));
  const low = Math.min(sea, ...columns), high = Math.max(...columns);
  if (!Number.isFinite(high) || high - sea < .10 * RAD || high - low < .10 * RAD) return null;
  const norm = (a: number) => Math.min(255, Math.max(0, Math.round(255 * (a - low) / (high - low))));
  const ridge = columns.filter((_, i) => i % 2 === 0).map(norm);
  // Retain the endpoint anchors and local angular extremes in the uniform
  // 65-column representation, choosing the closest interior output column.
  for (let i = 1; i < 128; i += 2) {
    const a = columns[i - 1], b = columns[i], c = columns[i + 1];
    if ((b > a && b > c) || (b < a && b < c)) {
      const j = Math.min(63, Math.max(1, Math.abs(b - a) <= Math.abs(b - c) ? Math.floor(i / 2) : Math.ceil(i / 2)));
      ridge[j] = norm(b);
    }
  }
  // An adjacent pair of extrema can select the same output column. Preserve
  // global extrema as well, without changing the original end anchors.
  for (const val of [Math.min(...columns), Math.max(...columns)]) {
    const i = columns.indexOf(val), j = Math.min(63, Math.max(1, Math.round(i / 2)));
    if (i !== 0 && i !== 128) ridge[j] = norm(val);
  }
  return { ridge, baseline: norm(sea) };
}

/** Same normalized representation for paper, flags, pottery, and cabin.
 * Callers can scale this SVG path to the relevant placement region.
 */
export function meokRidgePath(art: MeokArt, width = 420, height = 200): string {
  if (art.ridge.length !== 65 || !art.ridge.every(v => Number.isInteger(v) && v >= 0 && v <= 255) ||
      !Number.isInteger(art.baseline) || art.baseline < 0 || art.baseline > 255 ||
      !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return '';
  const x = (i: number) => Math.round(i * width * 100 / 64) / 100;
  const y = (v: number) => Math.round((255 - v) * height * 100 / 255) / 100;
  return 'M 0 ' + y(art.baseline) + art.ridge.map((v, i) => ' L ' + x(i) + ' ' + y(v)).join('') +
    ' L ' + width + ' ' + y(art.baseline) + ' Z';
}
