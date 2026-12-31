import * as THREE from 'three';

/** Bow mooring points remain in the boat's own local coordinates. Near LOD's
 * modeled cleat already exists in the asset. Distant meshes and the fallback
 * get a simplified, small visible cleat at their own deck surface. */
export class BoatMooringCleats {
  private readonly meshes: THREE.BufferGeometry[] = [];
  private readonly steel = new THREE.MeshStandardMaterial({ color: 0xa59a83, metalness: .65, roughness: .43 });
  private readonly base = new THREE.CylinderGeometry(.042, .05, .08, 8);
  private readonly horn = new THREE.CapsuleGeometry(.03, .158, 3, 8);

  constructor() {
    this.horn.rotateX(Math.PI / 2);
    this.meshes.push(this.base, this.horn);
  }

  /** Install only on the boat-specific parent, preserving the loaded GLB's
   * existing near detail and not adding anything to non-boat assets. */
  install(root: THREE.Group, asset?: THREE.Group): void {
    if (!asset) {
      this.pair(root, .75, .755, .812, true);
      return;
    }
    const near = asset.getObjectByName('LOD0');
    const mid = asset.getObjectByName('LOD1');
    const far = asset.getObjectByName('LOD2');
    if (near) this.pair(near, 1.066, .807, .907, false);
    if (mid) this.pair(mid, 1.066, .855, .907, true);
    if (far) this.pair(far, .95, .900, .952, true);
  }

  private pair(parent: THREE.Object3D, x: number, deckY: number, anchorY: number, visual: boolean): void {
    for (const child of [...parent.children]) {
      if (child.name.startsWith('A007Cleat')) parent.remove(child);
    }
    for (const sign of [-1, 1]) {
      const anchor = new THREE.Object3D();
      anchor.name = sign < 0 ? 'A007CleatAnchorL' : 'A007CleatAnchorR';
      anchor.position.set(sign * (x + .02598081), anchorY, -1.49);
      parent.add(anchor);
      if (!visual) continue;
      const base = new THREE.Mesh(this.base, this.steel);
      base.name = sign < 0 ? 'A007CleatVisualL' : 'A007CleatVisualR';
      base.position.set(sign * x, deckY + .018, -1.44);
      const horn = new THREE.Mesh(this.horn, this.steel);
      horn.position.set(sign * x, anchorY - .015, -1.44);
      parent.add(base, horn);
    }
  }

  dispose(): void {
    for (const g of this.meshes) g.dispose();
    this.steel.dispose();
  }
}

