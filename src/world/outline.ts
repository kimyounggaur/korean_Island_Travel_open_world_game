/**
 * 권역 윤곽 파일(assets/terrain/*.outline.json)의 형식.
 * 좌표와 길이는 '실제 크기 미터'다. 게임은 가로세로를 scale(기본 1/4)배로 줄이고 높이는 그대로 둔다.
 * 원점(0, 0)은 권역 한가운데, x는 동쪽, z는 남쪽이 +다(화면 위쪽이 북쪽).
 * 실제 위도·경도는 이 파일에 넣지 않는다(설계 원칙: 화면과 배포물에 실제 좌표를 두지 않음).
 */
export type Vec2 = [number, number];

export interface Peak {
  x: number;
  z: number;
  /** 해변 높이 위로 더해지는 높이(m) */
  height: number;
  /** 봉우리가 퍼지는 반지름(m) */
  radius: number;
  /** 산자락 모양. 1보다 크면 봉우리가 뾰족하고, 작으면 둥글다. 기본 1.5 */
  power?: number;
}

export interface Island {
  id: string;
  name: string;
  /** 해안선 다각형(시계·반시계 상관없음). 점 3개 이상 */
  outline: Vec2[];
  /** 해안선 높이(m). 기본 2.2 */
  beachTop?: number;
  /** 해안선에서 바다 바닥까지 내려가는 너비(m). 기본 420 */
  beachWidth?: number;
  /** 해안선에서 안쪽으로 산이 솟기 시작하는 너비(m). 기본 60 */
  coastRise?: number;
  /** 산 높이의 울퉁불퉁함(0~0.5). 기본 0.18 */
  roughness?: number;
  /**
   * 섬 안쪽 평지의 높이(m, 해변 높이 위로 더해짐). 0이면 봉우리가 없는 곳은 해변 높이 그대로라서 사리 만조에 잠길 수 있다.
   * 낮은 섬이나 긴 섬의 안쪽이 물에 잠기지 않게 하려면 3~5를 쓴다. 기본 0
   */
  inland?: number;
  peaks: Peak[];
}

export interface Sandbar {
  id: string;
  name: string;
  cx: number;
  cz: number;
  /** 타원의 반지름(m) */
  rx: number;
  rz: number;
  /** 회전(도, 시계 방향) */
  rotDeg: number;
  /** 꼭대기 높이(m). 물때가 이보다 낮아야 드러난다 */
  crest: number;
  /** 타원 가장자리 높이(m) */
  edge: number;
  /** 바깥 바닥 높이(m) */
  outer: number;
  /** 가장자리에서 바깥 바닥까지 걸리는 거리(반지름의 배수) */
  falloff: number;
  /** 모래 물결 높이(m). 기본 0.1 */
  noise?: number;
  /** 가장자리 모양의 울퉁불퉁함(반지름에 대한 비율, 0~0.3). 0이면 매끈한 타원. 기본 0 */
  edgeNoise?: number;
}

export interface Outline {
  format: 'iiv-outline';
  version: 1;
  name: string;
  /** 권역 한 변의 길이(실제 m). 원점 중심의 정사각형 */
  size: number;
  seabed: { depth: number; noise: number; noiseScale: number; noiseOffset?: Vec2 };
  islands: Island[];
  sandbars: Sandbar[];
  /** 만든 사람과 참고 자료(출처 장부와 같게) */
  notes?: string;
}

/** 형식 검사. 문제가 있으면 한국어 설명 목록, 없으면 빈 목록. */
export function validateOutline(o: unknown): string[] {
  const e: string[] = [];
  const x = o as Partial<Outline>;
  if (!x || typeof x !== 'object') return ['윤곽 파일이 객체가 아닙니다'];
  if (x.format !== 'iiv-outline') e.push("format이 'iiv-outline'이 아닙니다");
  if (x.version !== 1) e.push('version이 1이 아닙니다');
  if (typeof x.size !== 'number' || !(x.size > 500 && x.size <= 40000)) e.push('size는 500~40000 m 사이의 숫자여야 합니다');
  if (!x.seabed || typeof x.seabed.depth !== 'number') e.push('seabed.depth가 없습니다');
  if (!Array.isArray(x.islands)) e.push('islands가 목록이 아닙니다');
  if (!Array.isArray(x.sandbars)) e.push('sandbars가 목록이 아닙니다');
  const ids = new Set<string>();
  const half = (x.size ?? 0) / 2;
  for (const isl of x.islands ?? []) {
    if (!isl.id || ids.has(isl.id)) e.push(`섬 id가 비었거나 겹칩니다: ${isl.id}`);
    ids.add(isl.id);
    if (!Array.isArray(isl.outline) || isl.outline.length < 3) e.push(`섬 ${isl.id}: 윤곽 점이 3개보다 적습니다`);
    for (const p of isl.outline ?? []) {
      if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) {
        e.push(`섬 ${isl.id}: 윤곽 점의 형식이 틀렸습니다`);
        break;
      }
      if (Math.abs(p[0]) > half || Math.abs(p[1]) > half) {
        e.push(`섬 ${isl.id}: 윤곽 점이 권역 밖에 있습니다`);
        break;
      }
    }
    if (isl.inland !== undefined && !(isl.inland >= 0 && isl.inland <= 30)) e.push(`섬 ${isl.id}: 안쪽 평지 높이(inland)는 0~30 m`);
    for (const pk of isl.peaks ?? []) {
      if (!(pk.height >= 0 && pk.height < 200)) e.push(`섬 ${isl.id}: 봉우리 높이는 0~200 m`);
      if (!(pk.radius > 0)) e.push(`섬 ${isl.id}: 봉우리 반지름이 0보다 커야 합니다`);
    }
  }
  for (const sb of x.sandbars ?? []) {
    if (!sb.id || ids.has(sb.id)) e.push(`모래톱 id가 비었거나 겹칩니다: ${sb.id}`);
    ids.add(sb.id);
    if (!(sb.rx > 0 && sb.rz > 0)) e.push(`모래톱 ${sb.id}: 반지름이 0보다 커야 합니다`);
    if (!(sb.crest > sb.edge && sb.edge >= sb.outer)) e.push(`모래톱 ${sb.id}: 꼭대기 > 가장자리 ≥ 바깥 바닥 순이어야 합니다`);
    if (sb.edgeNoise !== undefined && !(sb.edgeNoise >= 0 && sb.edgeNoise <= 0.3)) e.push(`모래톱 ${sb.id}: 가장자리 울퉁불퉁함(edgeNoise)은 0~0.3`);
  }
  return e;
}
