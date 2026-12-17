/**
 * 수평선의 먼 섬(설계 05의 A-3): 권역 밖의 섬을 '방위마다 얼마나 높게 보이는가'로 줄인 목록.
 * 도구(scripts/geo-horizon.ts)가 지형 타일에서 만들고, 게임은 이 목록으로 멀리 낮은 띠(실루엣)를 그린다.
 *
 * 파일에는 게임 값만 있다: 방위 간격(도), 기준 반지름(게임 m), 방위마다의 높이(게임 m).
 * 실제 위도·경도와 실제 거리는 적지 않는다(AGENT_RULES 10). 그래서 허용하는 항목이 아래 몇 개뿐이다.
 * 방위 0도는 북쪽(게임 −z), 90도는 동쪽(게임 +x), 시계 방향으로 커진다.
 */
export const HORIZON_FORMAT = 'iiv-horizon' as const;

export interface HorizonLayer {
  /** 층의 이름(예: '먼 섬', '가까운 섬'). 화면에는 쓰지 않는다 */
  name: string;
  /** 방위마다의 높이(게임 m, 기준 반지름 위). 길이는 360 ÷ step. 0은 그 방위에 섬이 없다는 뜻 */
  h: number[];
}

export interface HorizonData {
  format: typeof HORIZON_FORMAT;
  version: 1;
  /** 만든 방법과 출처(사람이 읽는 글). 코페르니쿠스 지형이 원본이면 그 표기가 들어 있어야 한다 */
  notes: string;
  /** 높이를 잰 기준 반지름(게임 m). 그림 반지름이 다르면 높이를 같은 비율로 키우거나 줄인다 */
  ring: number;
  /** 방위 간격(도). 360을 나누어 떨어뜨린다 */
  step: number;
  /** 뒤(먼 것)에서 앞(가까운 것) 순서. 앞 층이 뒤 층 위에 그려진다 */
  layers: HorizonLayer[];
}

/** 한 층에 들 수 있는 높이의 위쪽 한계(기준 반지름의 비율). 이보다 높으면 파일이 잘못된 것이다 */
export const MAX_HEIGHT_RATIO = 0.25;
export const MAX_LAYERS = 3;
const ALLOWED_TOP = new Set(['format', 'version', 'notes', 'ring', 'step', 'layers']);
const ALLOWED_LAYER = new Set(['name', 'h']);

/** 문제 목록을 돌려준다(빈 목록이면 정상). 허용하지 않은 항목(위도·경도처럼 실제 값이 될 수 있는 것)은 거절한다. */
export function validateHorizon(j: unknown): string[] {
  if (typeof j !== 'object' || j === null || Array.isArray(j)) return ['먼 섬 파일이 JSON 객체가 아닙니다'];
  const o = j as Record<string, unknown>;
  const e: string[] = [];
  for (const k of Object.keys(o)) if (!ALLOWED_TOP.has(k)) e.push(`허용하지 않는 항목입니다: ${k}(게임 값만 적을 수 있습니다)`);
  if (o.format !== HORIZON_FORMAT) e.push(`format은 '${HORIZON_FORMAT}'이어야 합니다`);
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  if (typeof o.notes !== 'string' || o.notes.trim() === '') e.push('notes(만든 방법과 출처)가 없습니다');
  const ring = o.ring;
  const ringOk = typeof ring === 'number' && Number.isFinite(ring) && ring >= 100 && ring <= 20000;
  if (!ringOk) e.push('ring은 100~20000 사이의 숫자(게임 m)여야 합니다');
  const step = o.step;
  const stepOk = typeof step === 'number' && Number.isFinite(step) && step > 0 && step <= 10 && Math.abs(360 / step - Math.round(360 / step)) < 1e-9;
  if (!stepOk) e.push('step(도)은 0보다 크고 10 이하이며 360을 나누어 떨어뜨리는 숫자여야 합니다');
  if (!Array.isArray(o.layers) || o.layers.length < 1 || o.layers.length > MAX_LAYERS) {
    e.push(`layers는 1~${MAX_LAYERS}개의 층 목록이어야 합니다`);
    return e;
  }
  const count = stepOk ? Math.round(360 / (step as number)) : -1;
  o.layers.forEach((l: unknown, k: number) => {
    const tag = `layers[${k}]`;
    if (typeof l !== 'object' || l === null || Array.isArray(l)) {
      e.push(`${tag}가 객체가 아닙니다`);
      return;
    }
    const lo = l as Record<string, unknown>;
    for (const key of Object.keys(lo)) if (!ALLOWED_LAYER.has(key)) e.push(`${tag}에 허용하지 않는 항목이 있습니다: ${key}`);
    if (typeof lo.name !== 'string' || lo.name.trim() === '') e.push(`${tag}.name이 없습니다`);
    if (!Array.isArray(lo.h)) {
      e.push(`${tag}.h가 목록이 아닙니다`);
      return;
    }
    if (count > 0 && lo.h.length !== count) e.push(`${tag}.h의 길이는 ${count}(=360÷step)이어야 합니다(지금 ${lo.h.length})`);
    const cap = ringOk ? (ring as number) * MAX_HEIGHT_RATIO : Infinity;
    let bad = 0;
    for (const v of lo.h) if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > cap) bad++;
    if (bad) e.push(`${tag}.h에 0 이상 ${ringOk ? cap : '(한계)'} 이하가 아닌 값이 ${bad}개 있습니다`);
  });
  return e;
}

/** 파일이 정상일 때만 쓸 수 있는 형으로 본다. 아니면 문제 목록을 던진다 */
export function parseHorizon(j: unknown): HorizonData {
  const errs = validateHorizon(j);
  if (errs.length) throw new Error(errs.join(' / '));
  return j as HorizonData;
}

/**
 * 브라우저에서 base(예: '/terrain/ijak')의 '.horizon.json'을 읽는다. 없거나 잘못됐으면 null이다(먼 섬 없이 열린다).
 */
export async function loadHorizon(base: string): Promise<HorizonData | null> {
  try {
    const r = await fetch(`${base}.horizon.json`);
    if (!r.ok) return null;
    const j: unknown = await r.json();
    const errs = validateHorizon(j);
    if (errs.length) {
      console.warn('먼 섬 파일에 문제가 있어 쓰지 않습니다:', errs);
      return null;
    }
    return j as HorizonData;
  } catch {
    return null;
  }
}

/** 띠 하나의 꼭짓점·삼각형(THREE 없이 계산한다: 시험하기 쉽게) */
export interface BandMesh {
  /** x, y, z 순서. 방위 칸마다 아래·위 꼭짓점 두 개 */
  positions: Float32Array;
  /** 꼭짓점마다 그 방위 칸의 꼭대기 높이(게임 m). 아래 꼭짓점도 같은 값 */
  tops: Float32Array;
  indices: Uint16Array;
  triangles: number;
}

/**
 * 방위 높이 목록 h → 원통 띠. 방위 j는 θ = j × step(도), 위치는 (r·sinθ, y, −r·cosθ)이다(북 = −z, 동 = +x).
 * radius는 그리는 반지름, heightScale은 파일의 ring에서 그리는 반지름으로 옮기는 비율(= radius ÷ ring), floor는 아래 꼭짓점의 높이(바다보다 낮게).
 */
export function bandMesh(h: readonly number[], step: number, radius: number, heightScale: number, floor: number): BandMesh {
  const n = h.length;
  if (n < 3 || Math.abs(n * step - 360) > 1e-6) throw new Error('방위 칸 수와 간격이 360도를 채우지 않습니다');
  const positions = new Float32Array(n * 2 * 3);
  const tops = new Float32Array(n * 2);
  const indices = new Uint16Array(n * 6);
  for (let j = 0; j < n; j++) {
    const th = (j * step * Math.PI) / 180;
    const x = radius * Math.sin(th);
    const z = -radius * Math.cos(th);
    const top = Math.max(0, h[j] * heightScale);
    positions.set([x, floor, z, x, top, z], j * 6);
    tops[j * 2] = tops[j * 2 + 1] = Math.max(top, 0.01);
    const b0 = j * 2;
    const t0 = b0 + 1;
    const b1 = ((j + 1) % n) * 2;
    const t1 = b1 + 1;
    indices.set([b0, b1, t0, t0, b1, t1], j * 6);
  }
  return { positions, tops, indices, triangles: n * 2 };
}
