import * as THREE from 'three';
import type { PierPlan, TreeSpec } from '../world/props-plan';
import { DECK_W, DECK_Y } from '../world/props-plan';
import { isEmptyPlan, type HarborPlan } from '../world/harbor-plan';
import { makeHarborShapes, type HarborShapes } from './harbor-shapes';
import type { SeaUniforms } from './sea-scene';
import type { Scenery } from '../world/coastal-plan';
import { makePierShapes, PierWaterLights } from './pier-shapes';

const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });

/**
 * 섬 위의 꾸밈 묶음: 나무(그리기 1번), 선착장 널판(1번), 선착장 기둥(1번).
 * 선착장이 몇 개든 그리기 횟수는 늘지 않는다(InstancedMesh).
 * 항구 시설(방파제, 등대, 대합실)이 있으면 단순 도형 다섯 덩어리를 더한다(`harbor-shapes.ts`, 그리기 5번).
 */
export class IslandProps {
  readonly group = new THREE.Group();
  treeCount = 0;
  pierCount = 0;
  /** 항구 시설의 단순 도형. 방파제도 대합실도 없으면 null */
  harbor: HarborShapes | null = null;
  private pierEffects: PierWaterLights | null = null;

  /** harbor는 항구 배치(없거나 비어 있으면 아무것도 더하지 않는다), tide는 물에 젖는 띠에 쓰는 수위 값 */
  constructor(trees: TreeSpec[], piers: PierPlan[], harbor?: HarborPlan | null, tide?: SeaUniforms, scenery?: Scenery) {
    this.group.name = 'island-props';
    if (trees.length) this.group.add(this.makeTrees(trees));
    if (piers.length) this.makePiers(piers);
    if (harbor && !isEmptyPlan(harbor)) {
      this.harbor = makeHarborShapes(harbor, tide);
      this.group.add(this.harbor.group);
    }
    if(scenery){
      this.group.add(makePierShapes(scenery,tide));
      if(tide){
        this.pierEffects=new PierWaterLights(scenery,tide);
        this.group.add(this.pierEffects.group);
      }
    }
  }

  updatePierEffects(camera:THREE.Vector3){this.pierEffects?.update(camera);}

  private makeTrees(specs: TreeSpec[]): THREE.InstancedMesh {
    const g = new THREE.ConeGeometry(2.1, 6.5, 7);
    g.translate(0, 3.1, 0);
    const mesh = new THREE.InstancedMesh(g, lam(0xffffff), specs.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    specs.forEach((t, i) => {
      m.compose(p.set(t.x, t.y, t.z), q, s.set(t.sx, t.sy, t.sx));
      mesh.setMatrixAt(i, m);
      // 시안의 잎 색(0x2f5a32)을 바탕으로 나무마다 밝기를 조금 달리한다
      c.setHex(0x2f5a32).multiplyScalar(0.85 + t.shade * 0.3);
      mesh.setColorAt(i, c);
    });
    mesh.count = specs.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.name = 'trees';
    this.treeCount = specs.length;
    return mesh;
  }

  private makePiers(plans: PierPlan[]): void {
    const deck = new THREE.InstancedMesh(new THREE.BoxGeometry(DECK_W, 0.4, 1), lam(0x8a6a48), plans.length);
    const posts = plans.reduce((n, p) => n + p.posts.length, 0);
    const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.18, 1, 6), lam(0x5d4630), posts);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let k = 0;
    plans.forEach((pl, i) => {
      q.setFromAxisAngle(up, pl.yaw);
      m.compose(p.set(pl.cx, DECK_Y, pl.cz), q, s.set(1, 1, pl.len));
      deck.setMatrixAt(i, m);
      const none = new THREE.Quaternion();
      for (const b of pl.posts) {
        m.compose(p.set(b.x, b.base + b.height / 2, b.z), none, s.set(1, b.height, 1));
        post.setMatrixAt(k++, m);
      }
    });
    deck.instanceMatrix.needsUpdate = post.instanceMatrix.needsUpdate = true;
    deck.name = 'pier-decks';
    post.name = 'pier-posts';
    this.pierCount = plans.length;
    this.group.add(deck, post);
  }

  /** 모양과 재질을 모두 비운다(권역을 바꿀 때). */
  dispose(): void {
    this.pierEffects?.dispose();
    this.pierEffects=null;
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
        o.dispose();
      } else if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.group.clear();
    this.harbor = null;
  }
}
