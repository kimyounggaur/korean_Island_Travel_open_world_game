import type * as THREE from 'three';
export const LIMITS: readonly [number, number, number];
/** Static parked bicycle; +X front, +Y up, ground at y=0. */
export function makeGameBicycle(detail?: number, material?: THREE.Material): THREE.Mesh;
