/**
 * 배·사람을 따라가는 카메라 자리 계산. 화면(three)을 모르는 순수 계산이다.
 * 가까이 보기와 높이 보기, 위아래 둘러보기(pitch)는 0단계 시안과 같다.
 */
export interface FollowTarget {
  x: number;
  z: number;
  /** 바라보는 높이의 바탕(배나 사람의 높이) */
  y: number;
  /** 카메라가 바라보는 방향(라디안, 앞이 (sin, cos)) */
  yaw: number;
}

export interface CamPose {
  px: number;
  py: number;
  pz: number;
  lx: number;
  ly: number;
  lz: number;
}

export const CAM = {
  boat: { near: { dist: 13, hgt: 5.2, look: 4, lift: 1.2 }, high: { dist: 40, hgt: 44, look: 10, lift: 1.2 } },
  walk: { near: { dist: 6.4, hgt: 2.6, look: 4, lift: 1.3 }, high: { dist: 24, hgt: 26, look: 10, lift: 1.3 } },
  /** 땅과 물에서 카메라가 떨어져야 하는 높이(m) */
  aboveGround: 1.6,
  aboveWater: 0.8,
  /** 따라붙는 빠르기(1/s) */
  follow: 5,
  pitchMin: -0.5,
  pitchMax: 0.6,
} as const;

/**
 * 세로로 긴 화면(폰 세로)에서는 같은 거리에서 배가 화면 가득 차 보이므로 조금 더 물러난다.
 * aspect(가로÷세로)가 1 이상이면 그대로, 0.46 같은 폰 세로에서는 약 1.3배.
 */
export const widen = (aspect: number): number => (aspect < 1 ? 1 + (1 - aspect) * 0.55 : 1);

/** 가까이 보기의 쾌속정 시야각. 관측 화면은 별도로 시야각을 관리한다. */
export function boatFov(mix: number, v: number, high: boolean, calm: boolean): number {
  if (high || calm) return 55;
  return 55 + 5 * Math.max(0, Math.min(1, mix)) * Math.max(0, Math.min(1, v / 16.8));
}

/** 목표를 따라가는 카메라가 있어야 할 자리와 바라볼 자리 */
export function followPose(
  t: FollowTarget,
  walking: boolean,
  high: boolean,
  pitch: number,
  heightAt: (x: number, z: number) => number,
  level: number,
  aspect = 16 / 9,
  mix = 0,
): CamPose {
  const c = (walking ? CAM.walk : CAM.boat)[high ? 'high' : 'near'];
  const blend = walking || high ? 0 : Math.max(0, Math.min(1, mix));
  const w = widen(aspect);
  const dist = (c.dist + 3.8 * blend) * w;
  const ty = t.y + c.lift;
  const hgt = (c.hgt + .6 * blend) * w + pitch * dist * 0.9;
  const sx = Math.sin(t.yaw);
  const cz0 = Math.cos(t.yaw);
  const px = t.x - sx * dist;
  const pz = t.z - cz0 * dist;
  const py = Math.max(ty + hgt, heightAt(px, pz) + CAM.aboveGround, level + CAM.aboveWater);
  const look = c.look + 2 * blend;
  return { px, py, pz, lx: t.x + sx * look, ly: ty, lz: t.z + cz0 * look };
}

/** 위아래 둘러보기 각도를 한도 안에 둔다 */
export const clampPitch = (p: number): number => Math.max(CAM.pitchMin, Math.min(CAM.pitchMax, p));

/** (x, z) 자리에서 카메라가 내려갈 수 있는 가장 낮은 높이: 땅 위 1.6 m, 물 위 0.8 m 중 높은 쪽 */
export const camFloor =
  (heightAt: (x: number, z: number) => number, level: number) =>
  (x: number, z: number): number =>
    Math.max(heightAt(x, z) + CAM.aboveGround, level + CAM.aboveWater);

/** 카메라 자리를 부드럽게 따라붙게 하는 상태. 처음(또는 snap 뒤)에는 한 번에 간다. */
export class CameraRig {
  x = 0;
  y = 0;
  z = 0;
  private snapNext = true;

  snap(): void {
    this.snapNext = true;
  }

  /**
   * dt초 뒤의 카메라 자리를 돌려준다(look은 그대로).
   * floor를 주면 따라붙는 도중의 자리도 땅·물속으로 들어가지 않게 높이를 끌어올린다(빠른 밀물 건너뛰기, 언덕 둘레 돌기).
   */
  update(dt: number, pose: CamPose, floor?: (x: number, z: number) => number): CamPose {
    const k = this.snapNext ? 1 : 1 - Math.exp(-dt * CAM.follow);
    this.snapNext = false;
    this.x += (pose.px - this.x) * k;
    this.y += (pose.py - this.y) * k;
    this.z += (pose.pz - this.z) * k;
    if (floor) this.y = Math.max(this.y, floor(this.x, this.z));
    return { ...pose, px: this.x, py: this.y, pz: this.z };
  }
}
