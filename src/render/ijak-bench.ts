import { BufferGeometry, Vector3 } from 'three';

const FOOTBED = 0.002;
const RIGID_HEIGHT = 0.28;
const SAMPLE_STEP = 0.01;

/** Keep the seat and the upper castings level. Adapt the lower legs and
 *  feet to the same terrain triangles the player walks on. */
export function fitBench(geometry: BufferGeometry, height: (x: number, z: number) => number): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const adjusted = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y >= RIGID_HEIGHT) continue;
    const x = position.getX(i), z = position.getZ(i);
    const t = Math.max(0, y / RIGID_HEIGHT);
    const weight = (1 - t) ** 2 * (1 + 2 * t);
    const offset = height(x, z) - FOOTBED;
    position.setY(i, y + weight * offset);

    // Transform the original normal so the hard edges and bevels stay intact.
    const dx = (height(x + SAMPLE_STEP, z) - height(x - SAMPLE_STEP, z)) / (2 * SAMPLE_STEP);
    const dz = (height(x, z + SAMPLE_STEP) - height(x, z - SAMPLE_STEP)) / (2 * SAMPLE_STEP);
    const dy = 1 - 6 * t * (1 - t) * offset / RIGID_HEIGHT;
    const ny = normal.getY(i) / dy;
    adjusted.set(normal.getX(i) - weight * dx * ny, ny, normal.getZ(i) - weight * dz * ny).normalize();
    normal.setXYZ(i, adjusted.x, adjusted.y, adjusted.z);
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
