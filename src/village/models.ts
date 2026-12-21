import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

export class BoardModels {
  private readonly geometry = boardGeometry();
  private readonly material = new MeshStandardMaterial({vertexColors:true,roughness:.95});
  private readonly meshes: Mesh[] = [];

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
    }
  }
  tick(at: Point): void {
    for (const mesh of this.meshes) {
      mesh.visible = (mesh.position.x-at.x)**2 + (mesh.position.z-at.z)**2 <= 60**2;
    }
  }
  dispose(): void {
    for (const mesh of this.meshes) mesh.removeFromParent();
    this.meshes.length = 0;
    this.geometry.dispose();
    this.material.dispose();
  }
}
