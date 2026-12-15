/**
 * 게임이 읽는 높이 지형. 빌드 스크립트(scripts/build-terrain.ts)가
 * public/terrain/<이름>.json(설명)과 <이름>.u16(높이, 16비트 정수, 리틀 엔디언)을 만든다.
 */
export interface HeightfieldMeta {
  format: 'iiv-heightfield';
  version: 1;
  name: string;
  /** 한 변의 꼭짓점 수 */
  n: number;
  /** 게임 좌표 한 변(m) = realSize × scale */
  size: number;
  realSize: number;
  scale: number;
  /** 16비트 값 0과 65535가 뜻하는 높이(m) */
  hmin: number;
  hmax: number;
  /** (쓰지 않음) 예전 파일과의 호환용. 배포 파일에는 실제 날짜를 넣지 않는다(AGENT_RULES 10). */
  builtAt?: string;
  source: string;
  /** 윤곽 파일의 모래톱(게임 좌표). 물때 카드의 '모래톱 꼭대기' 선 등에 쓴다 */
  sandbars?: { id: string; name: string; crest: number; x: number; z: number }[];
}

export const HEIGHT_RANGE = { hmin: -40, hmax: 210 } as const;

export function encodeU16(h: ArrayLike<number>, hmin: number, hmax: number): Uint16Array {
  const out = new Uint16Array(h.length);
  const k = 65535 / (hmax - hmin);
  for (let i = 0; i < h.length; i++) {
    const v = Math.round((h[i] - hmin) * k);
    if (v < 0 || v > 65535) throw new Error(`높이 ${h[i]} m가 저장 범위(${hmin}~${hmax} m) 밖입니다`);
    out[i] = v;
  }
  return out;
}

export function decodeU16(u: Uint16Array, hmin: number, hmax: number): Float32Array {
  const out = new Float32Array(u.length);
  const k = (hmax - hmin) / 65535;
  for (let i = 0; i < u.length; i++) out[i] = hmin + u[i] * k;
  return out;
}

export class Heightfield {
  readonly n: number;
  readonly size: number;
  readonly data: Float32Array;
  readonly meta: HeightfieldMeta;

  constructor(meta: HeightfieldMeta, data: Float32Array) {
    if (data.length !== meta.n * meta.n) throw new Error('높이 자료의 개수가 n×n이 아닙니다');
    this.meta = meta;
    this.n = meta.n;
    this.size = meta.size;
    this.data = data;
  }

  /** 게임 좌표(m)의 높이. 권역 밖이면 가장자리 값을 쓴다. 이웃 네 점을 선형 보간한다. */
  heightAt(x: number, z: number): number {
    const n = this.n;
    const fx = Math.min(n - 1, Math.max(0, ((x + this.size / 2) / this.size) * (n - 1)));
    const fz = Math.min(n - 1, Math.max(0, ((z + this.size / 2) / this.size) * (n - 1)));
    const ix = Math.min(n - 2, Math.floor(fx));
    const iz = Math.min(n - 2, Math.floor(fz));
    const u = fx - ix;
    const v = fz - iz;
    const d = this.data;
    const a = d[iz * n + ix];
    const b = d[iz * n + ix + 1];
    const c = d[(iz + 1) * n + ix];
    const e = d[(iz + 1) * n + ix + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
  }

  /** 물 높이 waterLevel일 때 그 자리의 물 깊이(m). 음수면 물 밖. */
  depthAt(x: number, z: number, waterLevel: number): number {
    return waterLevel - this.heightAt(x, z);
  }
}

/** 브라우저에서 base(예: '/terrain/practice-sea')의 .json과 .u16을 읽는다. */
export async function loadHeightfield(base: string): Promise<Heightfield> {
  const [mr, dr] = await Promise.all([fetch(`${base}.json`), fetch(`${base}.u16`)]);
  if (!mr.ok || !dr.ok) throw new Error(`높이 지형 파일을 읽지 못했습니다: ${base}`);
  const meta = (await mr.json()) as HeightfieldMeta;
  const raw = new Uint16Array(await dr.arrayBuffer());
  return new Heightfield(meta, decodeU16(raw, meta.hmin, meta.hmax));
}
