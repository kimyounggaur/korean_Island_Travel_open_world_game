/**
 * 항구 시설의 단순 도형(항구 상세 설계서 6-1, 6-4). `planHarbor`가 계산한 배치를 한 덩어리 모양 다섯 개로 합친다.
 * 코드로 만든 도형은 움직이지 않으므로 바다마다 한 번만 합쳐서 그리기가 모양마다 한 번으로 끝난다.
 *
 * 장면 안의 이름과 그리기 횟수
 * - `harbor-solid`: 몸통, 난간벽, 둥근 기둥, 대합실 받침(물에 젖는 띠를 입는다. 모델이 와도 그대로 쓴다)
 * - `breakwater-caps`: 윗길 판(모델 `breakwater_cap`이 오면 감춘다)
 * - `breakwater-armor`: 테트라포드 쐐기(모델 `breakwater_armor`가 오면 감춘다, 물에 젖는 띠)
 * - `harbor-lights`: 등대의 흰 원기둥(모델 `harbor_light`가 오면 감춘다)
 * - `shelters`: 대합실의 벽과 지붕(모델 `waiting_shelter`가 오면 감춘다)
 * 방향의 약속: 상자의 앞쪽은 (sin yaw, cos yaw)이고 가로는 (cos yaw, −sin yaw)다(three.js의 Y축 회전과 같다).
 */
import * as THREE from 'three';
import { HARBOR } from '../world/harbor';
import { SHELTER_BASE, type HarborPlan } from '../world/harbor-plan';
import { tideMaterial } from './model-library';
import type { SeaUniforms } from './sea-scene';

/** 색(sRGB 16진수). 꼭짓점 색으로 칠해서 한 덩어리가 여러 색을 갖는다 */
export const HARBOR_COLORS = {
  body: 0xa6a59c,
  parapet: 0xb7b5ab,
  cap: 0xc6c4ba,
  armor: 0x8c8e8a,
  tower: 0xf3f2ec,
  towerTop: 0xd9d8d0,
  shelterWall: 0xd8c9a3,
  shelterRoof: 0x4e6a74,
  shelterBase: 0x9d9c94,
} as const;

/** 삼각형을 모아 한 덩어리 모양으로 만드는 도구(평평한 면 색칠) */
class Mesher {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  triangles = 0;
  /**
   * 지금 그리는 볼록한 덩어리 안쪽의 한 점. 삼각형의 바깥쪽이 이 점에서 멀어지는 쪽이 되도록 꼭짓점 순서를 맞춘다
   * (면마다 감는 방향을 손으로 맞추다 틀리는 일을 없앤다).
   */
  private inside: readonly number[] | null = null;

  /** 세 점으로 삼각형 하나. 바깥쪽(시계 반대 방향으로 보이는 쪽)은 inside에서 멀어지는 쪽으로 맞춘다 */
  tri(a: readonly number[], b0: readonly number[], c0: readonly number[], color: THREE.Color): void {
    let b = b0;
    let c = c0;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    if (this.inside) {
      const ox = (a[0] + b[0] + c[0]) / 3 - this.inside[0];
      const oy = (a[1] + b[1] + c[1]) / 3 - this.inside[1];
      const oz = (a[2] + b[2] + c[2]) / 3 - this.inside[2];
      if (nx * ox + ny * oy + nz * oz < 0) {
        [b, c] = [c, b];
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
    }
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(color.r, color.g, color.b);
    }
    this.triangles++;
  }

  /** 네 점(시계 반대 방향) 하나의 면 */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], color: THREE.Color): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /**
   * 방향이 있는 상자. 가운데 (cx, cz), 높이 y0~y1, 앞쪽 길이 len, 가로 wid, 방향 yaw.
   * 아래 면은 그리지 않는다(아래에서 보이지 않는다).
   */
  box(cx: number, cz: number, y0: number, y1: number, len: number, wid: number, yaw: number, color: THREE.Color): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const hl = len / 2;
    const hw = wid / 2;
    const P = (u: number, v: number, y: number): number[] => [cx + fx * u + rx * v, y, cz + fz * u + rz * v];
    // 앞(+u), 뒤(−u), 오른쪽(+v), 왼쪽(−v), 위
    this.inside = [cx, (y0 + y1) / 2, cz];
    const fl0 = P(hl, -hw, y0);
    const fr0 = P(hl, hw, y0);
    const bl0 = P(-hl, -hw, y0);
    const br0 = P(-hl, hw, y0);
    const fl1 = P(hl, -hw, y1);
    const fr1 = P(hl, hw, y1);
    const bl1 = P(-hl, -hw, y1);
    const br1 = P(-hl, hw, y1);
    this.quad(fr0, fl0, fl1, fr1, color); // 앞
    this.quad(bl0, br0, br1, bl1, color); // 뒤
    this.quad(br0, fr0, fr1, br1, color); // 오른쪽
    this.quad(fl0, bl0, bl1, fl1, color); // 왼쪽
    this.quad(fl1, bl1, br1, fr1, color); // 위
  }

  /** 곧은 기둥(n각). 위 면과 옆 면만 그린다 */
  drum(x: number, z: number, r: number, y0: number, y1: number, color: THREE.Color, sides = 12, topColor: THREE.Color = color): void {
    this.inside = [x, (y0 + y1) / 2, z];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, 0, z + Math.sin(a0) * r];
      const p1 = [x + Math.cos(a1) * r, 0, z + Math.sin(a1) * r];
      this.quad([p0[0], y0, p0[2]], [p1[0], y0, p1[2]], [p1[0], y1, p1[2]], [p0[0], y1, p0[2]], color);
      this.tri([x, y1, z], [p1[0], y1, p1[2]], [p0[0], y1, p0[2]], topColor);
    }
  }

  /**
   * 쐐기: 안쪽 가장자리(높이 yIn)에서 바깥(방향 n)으로 wid만큼 가며 yOut으로 내려간다. 길이 len은 n에 수직으로 잰다.
   * 아래, 안쪽 면은 그리지 않는다.
   */
  wedge(cx: number, cz: number, nx: number, nz: number, len: number, wid: number, yIn: number, yOut: number, yBot: number, color: THREE.Color): void {
    const tx = -nz;
    const tz = nx;
    const ix = cx - nx * (wid / 2);
    const iz = cz - nz * (wid / 2);
    const ox = cx + nx * (wid / 2);
    const oz = cz + nz * (wid / 2);
    const h = len / 2;
    this.inside = [cx, (Math.min(yIn, yOut) + yBot) / 2, cz];
    const A = (px: number, pz: number, o: number, y: number): number[] => [px + tx * o, y, pz + tz * o];
    // t 방향의 −h 끝(l)과 +h 끝(r), 안쪽(i)과 바깥(o)
    const il1 = A(ix, iz, -h, yIn);
    const ir1 = A(ix, iz, h, yIn);
    const ol1 = A(ox, oz, -h, yOut);
    const or1 = A(ox, oz, h, yOut);
    const ol0 = A(ox, oz, -h, yBot);
    const or0 = A(ox, oz, h, yBot);
    const il0 = A(ix, iz, -h, yBot);
    const ir0 = A(ix, iz, h, yBot);
    this.tri(ol1, or1, ir1, color); // 위
    this.tri(ol1, ir1, il1, color);
    this.quad(ol0, or0, or1, ol1, color); // 바깥 끝
    this.quad(or0, ir0, ir1, or1, color); // +t쪽 옆
    this.quad(il0, ol0, ol1, il1, color); // −t쪽 옆
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const col = (hex: number): THREE.Color => new THREE.Color(hex);

export interface HarborShapes {
  group: THREE.Group;
  /** 합친 모양마다의 삼각형 수(시험과 측정에 쓴다) */
  triangles: Record<'solid' | 'caps' | 'armor' | 'lights' | 'shelters', number>;
}

/**
 * 배치(plan)에서 단순 도형 다섯 덩어리를 만든다. 비어 있는 덩어리는 만들지 않는다.
 * tide를 주면 몸통과 더미가 물에 젖는 띠를 입는다(지금 암반과 선착장 기둥이 쓰는 재질과 같다).
 */
export function makeHarborShapes(plan: HarborPlan, tide?: SeaUniforms): HarborShapes {
  const group = new THREE.Group();
  group.name = 'harbor-shapes';
  const triangles = { solid: 0, caps: 0, armor: 0, lights: 0, shelters: 0 };

  const add = (name: string, m: Mesher, key: keyof typeof triangles, wet: boolean, shadow: boolean): void => {
    if (!m.triangles) return;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    if (wet && tide) tideMaterial(mat, tide);
    const mesh = new THREE.Mesh(m.build(), mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    triangles[key] = m.triangles;
    group.add(mesh);
  };

  // 몸통, 난간벽, 둥근 기둥, 대합실 받침
  const solid = new Mesher();
  for (const b of plan.boxes) solid.box(b.cx, b.cz, b.y0, b.y1, b.len, b.wid, b.yaw, col(b.role === 'body' ? HARBOR_COLORS.body : HARBOR_COLORS.parapet));
  for (const d of plan.drums) solid.drum(d.x, d.z, d.r, d.y0, d.y1, col(HARBOR_COLORS.body), 12, col(HARBOR_COLORS.cap));
  for (const s of plan.shelters) {
    if (s.baseY0 !== null) solid.box(s.x, s.z, s.baseY0, s.floorY, SHELTER_BASE.D, SHELTER_BASE.W, s.yaw, col(HARBOR_COLORS.shelterBase));
  }
  add('harbor-solid', solid, 'solid', true, true);

  // 윗길 판
  const caps = new Mesher();
  for (const c of plan.caps) caps.box(c.cx, c.cz, c.y - HARBOR.CAP_T, c.y, c.len, c.wid, c.yaw, col(HARBOR_COLORS.cap));
  add('breakwater-caps', caps, 'caps', false, true);

  // 테트라포드 더미(쐐기)
  const armor = new Mesher();
  for (const a of plan.armor) armor.wedge(a.cx, a.cz, a.nx, a.nz, a.len, a.wid, a.yIn, a.yOut, a.yBot, col(HARBOR_COLORS.armor));
  add('breakwater-armor', armor, 'armor', true, false);

  // 등대: 흰 원기둥(반지름 1.25, 높이 10.8)
  const lights = new Mesher();
  for (const l of plan.lights) lights.drum(l.x, l.z, 1.25, l.y, l.y + HARBOR.LIGHT_H, col(HARBOR_COLORS.tower), 12, col(HARBOR_COLORS.towerTop));
  add('harbor-lights', lights, 'lights', false, true);

  // 대합실: 뒤와 양옆의 벽, 지붕 판. 열린 앞면이 yaw 방향을 본다
  const shelters = new Mesher();
  const W = HARBOR.SHELTER_W;
  const D = HARBOR.SHELTER_D;
  const H = HARBOR.SHELTER_H;
  const T = 0.2;
  for (const s of plan.shelters) {
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const rx = Math.cos(s.yaw);
    const rz = -Math.sin(s.yaw);
    const at = (u: number, v: number): [number, number] => [s.x + fx * u + rx * v, s.z + fz * u + rz * v];
    const y0 = s.floorY - 0.15;
    const y1 = s.floorY + H;
    const wall = col(HARBOR_COLORS.shelterWall);
    let [cx, cz] = at(-D / 2 + T / 2, 0);
    shelters.box(cx, cz, y0, y1, T, W, s.yaw, wall);
    [cx, cz] = at(0, -W / 2 + T / 2);
    shelters.box(cx, cz, y0, y1, D, T, s.yaw, wall);
    [cx, cz] = at(0, W / 2 - T / 2);
    shelters.box(cx, cz, y0, y1, D, T, s.yaw, wall);
    [cx, cz] = at(0.1, 0);
    shelters.box(cx, cz, y1, y1 + 0.25, D + 0.5, W + 0.5, s.yaw, col(HARBOR_COLORS.shelterRoof));
  }
  add('shelters', shelters, 'shelters', false, true);

  return { group, triangles };
}
