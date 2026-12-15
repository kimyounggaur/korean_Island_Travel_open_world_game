/**
 * 소리 만들기의 계산 부분(0단계 시안의 합성음을 그대로 옮김). 브라우저의 Web Audio를 모른다: 숫자와 파형만 돌려주므로 시험할 수 있다.
 * 파도 소리는 물가에 가까울수록 크고, 시작 화면에서는 작게 깔린다. 알림음은 음 높이(Hz) 목록을 0.1초 간격으로 울린다.
 */

/** 전체 소리 크기(켜져 있을 때). 꺼져 있으면 0 */
export const MASTER_GAIN = 0.55;

const sm = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** 자리 둘레(반지름 r m, n방향)의 물 깊이 중 '물가에 가장 가까운' 값(절댓값 m). 작을수록 물가 */
export function shoreDistance(depthAt: (x: number, z: number) => number, x: number, z: number, r = 25, n = 10): number {
  let md = Infinity;
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    md = Math.min(md, Math.abs(depthAt(x + Math.cos(a) * r, z + Math.sin(a) * r)));
  }
  return md;
}

/** 파도 소리 크기(0~약 0.62): 물가(깊이 0 근처)에서 크고 깊은 바다(4 m 이상)에서 작다. 시작 화면에서는 0.4배 */
export function waveGain(shoreDepth: number, started: boolean): number {
  return (0.12 + 0.5 * (1 - sm(shoreDepth / 4))) * (started ? 1 : 0.4);
}

export interface ToneNote {
  freq: number;
  /** 시작 시각(초, 첫 음 기준 0) */
  start: number;
  dur: number;
  vol: number;
}

/** 알림음: 음 높이 목록을 step초 간격으로 차례로 */
export function toneNotes(freqs: readonly number[], dur = 0.18, vol = 0.16, step = 0.1): ToneNote[] {
  return freqs.map((freq, i) => ({ freq, start: i * step, dur, vol }));
}

/** 파도 소리 바탕(분홍 잡음 비슷하게 걸러 낸 잡음). rng는 0~1 난수 */
export function seaNoise(len: number, rng: () => number = Math.random): Float32Array {
  const d = new Float32Array(len);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99 * b0 + w * 0.05;
    b1 = 0.96 * b1 + w * 0.08;
    b2 = 0.6 * b2 + w * 0.2;
    d[i] = (b0 + b1 + b2) * 0.33;
  }
  return d;
}

/** 찰칵 소리: 짧게 잦아드는 잡음 */
export function shutterNoise(len: number, rng: () => number = Math.random): Float32Array {
  const d = new Float32Array(len);
  for (let i = 0; i < len; i++) d[i] = (rng() * 2 - 1) * (1 - i / len);
  return d;
}
