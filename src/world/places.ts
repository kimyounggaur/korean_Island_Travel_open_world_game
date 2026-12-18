/**
 * 장소 파일(<권역>.places.json): 배 출발점, 선착장, 관측 지점, 섬 이름표, 섬 카드 구역.
 *
 * 약속
 * - 좌표(x, z)와 길이는 윤곽 파일과 같은 '실제 m'다(원점 = 권역 가운데, +x 동쪽, +z 남쪽).
 *   게임에서는 높이 지형의 scale(기본 1/4)을 곱해 쓴다. 높이(m)는 곱하지 않는다.
 * - 방향은 '나침반 방위각(도)'이다: 0 = 북(−z), 90 = 동(+x), 180 = 남(+z), 270 = 서.
 * - 실제 위도·경도는 어디에도 쓰지 않는다(AGENT_RULES 10).
 */

export interface PlaceStart {
  x: number;
  z: number;
  /** 배가 바라보는 방위각(도) */
  heading: number;
}

export interface Pier {
  id: string;
  name: string;
  /** 뭍 쪽 끝(뿌리) 자리 */
  x: number;
  z: number;
  /** 바다 쪽으로 뻗은 길이(실제 m) */
  len: number;
  /** 뿌리에서 바다 쪽으로 뻗는 방위각(도) */
  dirDeg: number;
}

export interface Viewpoint {
  id: string;
  name: string;
  x: number;
  z: number;
  /** 사진기가 바라볼 자리 */
  lookX: number;
  lookZ: number;
  /** (선택) 이 물 높이(m) 이하면 썰물 칸. 없으면 '풀등 꼭대기 − 0.4 m' */
  lowLevel?: number;
  /** (선택) 이 물 높이(m) 이상이면 밀물 칸. 없으면 +1.5 m */
  highLevel?: number;
}

export interface PlaceLabel {
  name: string;
  x: number;
  z: number;
  /** (선택) 이름표가 땅(또는 바다 0 m)에서 떠 있는 높이(게임 m). 없으면 12 */
  lift?: number;
  /** (선택) 'bar'면 모래톱 이름표(작고 모래색). 없으면 'island' */
  kind?: 'island' | 'bar';
}

/**
 * 섬 카드가 열리는 구역: 다각형(섬 윤곽, 모래톱 둘레)과 그 바깥으로 range(실제 m)까지.
 * 같은 id의 구역이 여러 개여도 된다(예: 목섬 바닷길 = 모래톱 + 목섬).
 * id는 src/data/island-facts.ts의 카드 id와 같아야 한다(그 검사는 카드 쪽 시험이 한다).
 */
export interface CardZone {
  id: string;
  /** 구역 둘레에서 이 거리(실제 m) 안이면 카드를 열 수 있다 */
  range: number;
  /** 구역 둘레(실제 m, 점 3개 이상) */
  poly: [number, number][];
}

/**
 * 내리지 않는 구역('④ 바다에서 보는 섬'): 둘레(poly)에서 margin(실제 m) 안에서는 마른 땅이 있어도 [내리기]가 나오지 않는다.
 * 보기만 하는 섬 둘레에 두고, margin은 썰물에 드러나는 얕은 비탈까지 덮도록 150 m 안팎으로 한다.
 * id는 윤곽 파일의 섬 id와 같게 적는다.
 */
export interface NoLandingZone {
  id: string;
  name: string;
  /** 구역 둘레에서 이 거리(실제 m) 안이 내리지 않는 자리다 */
  margin: number;
  /** 구역 둘레(실제 m, 점 3개 이상) */
  poly: [number, number][];
}

/**
 * 방파제: 뿌리(뭍 쪽)에서 머리(바다 쪽)까지의 꺾은선과, 테트라포드·등대 여부(docs/09_항구시설_상세설계서 3장).
 * 좌표는 다른 항목처럼 실제 m다. 모양은 harbor.ts가 계산한다.
 */
export interface Breakwater {
  id: string;
  /** 화면에 나오지 않는다(자료와 시험에서만 쓴다) */
  name: string;
  /** 뿌리에서 머리까지의 꺾은선. 점 2~6개 */
  pts: [number, number][];
  /** 테트라포드와 난간벽이 놓이는 쪽(뿌리에서 머리를 볼 때) */
  armor: 'left' | 'right' | 'both' | 'none';
  /** (선택) 머리에 등대. 색은 지금 'green'만 받는다. sec는 몇 초에 한 번 켜지는지 */
  light?: { color: 'green'; sec: number };
  /** (선택) true면 사람이 확인하기 전인 제안 자리 */
  p?: boolean;
}

/** 간이 대합실: 발자국의 가운데와, 열린 앞면이 바라보는 방위각 */
export interface Shelter {
  id: string;
  /** 화면 이름표에 쓰는 글. '대합실' */
  name: string;
  x: number;
  z: number;
  /** 열린 앞면이 바라보는 방위각(도) */
  dirDeg: number;
  p?: boolean;
}

export interface Places {
  format: 'iiv-places';
  version: 1;
  /** 이 파일을 어떻게 만들었는지 사람이 읽는 메모(게임은 쓰지 않는다) */
  notes?: string;
  start: PlaceStart;
  piers: Pier[];
  viewpoints: Viewpoint[];
  labels: PlaceLabel[];
  /** (선택) 섬 카드 구역. 없으면 카드는 열리지 않는다 */
  cards?: CardZone[];
  /** (선택) 내리지 않는 구역. 없으면 마른 땅 어디서든 내릴 수 있다 */
  noLanding?: NoLandingZone[];
  /** (선택) 방파제. 없으면 방파제가 없는 바다 */
  breakwaters?: Breakwater[];
  /** (선택) 간이 대합실 */
  shelters?: Shelter[];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** 방위각(도) → 지도 위 단위 방향 [dx, dz]. 0 = 북(−z), 90 = 동(+x). */
export function bearingDir(deg: number): [number, number] {
  const r = (deg * Math.PI) / 180;
  return [Math.sin(r), -Math.cos(r)];
}

/** 두 자리 사이의 방위각(도, 0~360). */
export function bearingTo(x0: number, z0: number, x1: number, z1: number): number {
  const d = (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI;
  return (d + 360) % 360;
}

/**
 * 방위각(도) → 배 방향(라디안). 배는 앞이 (sin h, cos h)이므로 h = 0이 남쪽(+z)이다(0단계 시안과 같다).
 */
export function headingFromBearing(deg: number): number {
  return Math.PI - (deg * Math.PI) / 180;
}

/** 선착장의 두 끝 자리: 뿌리와 바다 쪽 끝(같은 단위). */
export function pierEnds(p: Pier): { x0: number; z0: number; x1: number; z1: number } {
  const [dx, dz] = bearingDir(p.dirDeg);
  return { x0: p.x, z0: p.z, x1: p.x + dx * p.len, z1: p.z + dz * p.len };
}

/** 점 (x, z)에서 가장 가까운 선착장 뿌리와, 그 뿌리에서 본 방위(도, 북 0·동 90)와 거리(같은 단위). 선착장이 없으면 null. */
export function nearestPierRoot(piers: readonly Pier[], x: number, z: number): { name: string; deg: number; dist: number } | null {
  let best: { name: string; deg: number; dist: number } | null = null;
  for (const p of piers) {
    const dist = Math.hypot(x - p.x, z - p.z);
    if (!best || dist < best.dist) best = { name: p.name, deg: dist === 0 ? 0 : bearingTo(p.x, p.z, x, z), dist };
  }
  return best;
}

/** 점(px, pz)에서 선분 (ax, az)–(bx, bz)까지의 거리 */
export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax;
  const ez = bz - az;
  const len2 = ex * ex + ez * ez;
  const u = len2 ? Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / len2)) : 0;
  return Math.hypot(px - (ax + ex * u), pz - (az + ez * u));
}

/** 두 선분이 만나는가(끝이 닿거나 겹쳐도 만난 것) */
export function segmentsTouch(a0: readonly [number, number], a1: readonly [number, number], b0: readonly [number, number], b1: readonly [number, number]): boolean {
  const cross = (o: readonly [number, number], p: readonly [number, number], q: readonly [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const onSeg = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number]) =>
    Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const d1 = cross(b0, b1, a0);
  const d2 = cross(b0, b1, a1);
  const d3 = cross(a0, a1, b0);
  const d4 = cross(a0, a1, b1);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (d1 === 0 && onSeg(b0, b1, a0)) || (d2 === 0 && onSeg(b0, b1, a1)) || (d3 === 0 && onSeg(a0, a1, b0)) || (d4 === 0 && onSeg(a0, a1, b1));
}

/** 두 선분 사이의 거리(만나면 0) */
export function segmentsDistance(a0: readonly [number, number], a1: readonly [number, number], b0: readonly [number, number], b1: readonly [number, number]): number {
  if (segmentsTouch(a0, a1, b0, b1)) return 0;
  return Math.min(
    distToSegment(a0[0], a0[1], b0[0], b0[1], b1[0], b1[1]),
    distToSegment(a1[0], a1[1], b0[0], b0[1], b1[0], b1[1]),
    distToSegment(b0[0], b0[1], a0[0], a0[1], a1[0], a1[1]),
    distToSegment(b1[0], b1[1], a0[0], a0[1], a1[0], a1[1]),
  );
}

/** 꺾은선 둘 사이의 거리 */
export function polylineDistance(a: readonly [number, number][], b: readonly [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < a.length; i++) for (let j = 0; j + 1 < b.length; j++) best = Math.min(best, segmentsDistance(a[i], a[i + 1], b[j], b[j + 1]));
  return best;
}

/** 점에서 꺾은선까지의 거리 */
export function distToPolyline(pts: readonly [number, number][], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) best = Math.min(best, distToSegment(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return best;
}

/**
 * 서는 자리에서 바라볼 자리가 지형에 가리지 않는지. 눈은 땅(바다는 0 m) 위 eye m, 바라볼 곳은 땅 위 targetUp m.
 * 둘 사이를 spacing 간격으로 훑어 땅 높이 + margin이 시선보다 높은 곳이 있으면 가린 것으로 본다.
 * hAt은 좌표와 같은 단위의 땅 높이 함수다.
 */
export function canSee(
  hAt: (x: number, z: number) => number,
  x: number,
  z: number,
  eye: number,
  tx: number,
  tz: number,
  targetUp = 1,
  margin = 0.5,
  spacing = 20,
): boolean {
  const y0 = Math.max(hAt(x, z), 0) + eye;
  const y1 = Math.max(hAt(tx, tz), -2) + targetUp;
  const n = Math.max(8, Math.ceil(Math.hypot(tx - x, tz - z) / spacing));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    if (hAt(x + (tx - x) * t, z + (tz - z) * t) + margin > y0 + (y1 - y0) * t) return false;
  }
  return true;
}

/**
 * 장소 파일 검사. 문제 문장 목록을 돌려준다(비어 있으면 통과).
 * size를 주면 좌표가 권역 안(±size/2)인지도 본다(실제 m).
 */
export function validatePlaces(p: unknown, opts: { size?: number } = {}): string[] {
  const e: string[] = [];
  const o = p as Partial<Places> | null;
  if (!o || typeof o !== 'object') return ['장소 파일이 객체가 아닙니다'];
  if (o.format !== 'iiv-places') e.push('format은 "iiv-places"여야 합니다');
  if (o.version !== 1) e.push('version은 1이어야 합니다');
  const half = opts.size ? opts.size / 2 : Infinity;
  const inside = (x: number, z: number) => Math.abs(x) <= half && Math.abs(z) <= half;
  const dirOk = (d: unknown) => isNum(d) && d >= 0 && d < 360;

  const s = o.start;
  if (!s || !isNum(s.x) || !isNum(s.z) || !dirOk(s.heading)) e.push('start는 {x, z, heading(0~360 미만)}이어야 합니다');
  else if (!inside(s.x, s.z)) e.push('start가 권역 밖입니다');

  const ids = new Set<string>();
  const uniq = (kind: string, id: unknown): boolean => {
    if (!isStr(id)) {
      e.push(`${kind}의 id가 비어 있습니다`);
      return false;
    }
    const key = `${kind}:${id}`;
    if (ids.has(key)) e.push(`${kind} id가 겹칩니다: ${id}`);
    ids.add(key);
    return true;
  };

  if (!Array.isArray(o.piers)) e.push('piers가 목록이 아닙니다');
  else
    o.piers.forEach((q, i) => {
      const tag = `piers[${i}]`;
      if (!uniq('pier', q?.id)) return;
      if (!isStr(q.name)) e.push(`${tag}.name이 비어 있습니다`);
      if (!isNum(q.x) || !isNum(q.z)) e.push(`${tag}의 x, z가 숫자가 아닙니다`);
      else if (!inside(q.x, q.z)) e.push(`${tag}가 권역 밖입니다`);
      if (!isNum(q.len) || q.len < 20 || q.len > 400) e.push(`${tag}.len은 20~400 m여야 합니다`);
      if (!dirOk(q.dirDeg)) e.push(`${tag}.dirDeg는 0 이상 360 미만이어야 합니다`);
    });

  if (!Array.isArray(o.viewpoints)) e.push('viewpoints가 목록이 아닙니다');
  else
    o.viewpoints.forEach((q, i) => {
      const tag = `viewpoints[${i}]`;
      if (!uniq('viewpoint', q?.id)) return;
      if (!isStr(q.name)) e.push(`${tag}.name이 비어 있습니다`);
      if (![q.x, q.z, q.lookX, q.lookZ].every(isNum)) e.push(`${tag}의 x, z, lookX, lookZ가 숫자가 아닙니다`);
      else {
        if (!inside(q.x, q.z) || !inside(q.lookX, q.lookZ)) e.push(`${tag}가 권역 밖입니다`);
        if (Math.hypot(q.lookX - q.x, q.lookZ - q.z) < 20) e.push(`${tag}: 바라볼 자리가 서는 자리와 너무 가깝습니다(20 m 이상)`);
      }
      if (q.lowLevel !== undefined && !isNum(q.lowLevel)) e.push(`${tag}.lowLevel이 숫자가 아닙니다`);
      if (q.highLevel !== undefined && !isNum(q.highLevel)) e.push(`${tag}.highLevel이 숫자가 아닙니다`);
      if (isNum(q.lowLevel) && isNum(q.highLevel) && q.lowLevel >= q.highLevel) e.push(`${tag}: lowLevel은 highLevel보다 낮아야 합니다`);
    });

  if (!Array.isArray(o.labels)) e.push('labels가 목록이 아닙니다');
  else
    o.labels.forEach((q, i) => {
      const tag = `labels[${i}]`;
      if (!isStr(q?.name)) e.push(`${tag}.name이 비어 있습니다`);
      if (!isNum(q?.x) || !isNum(q?.z)) e.push(`${tag}의 x, z가 숫자가 아닙니다`);
      else if (!inside(q.x, q.z)) e.push(`${tag}가 권역 밖입니다`);
      if (q?.lift !== undefined && (!isNum(q.lift) || q.lift < 0 || q.lift > 200)) e.push(`${tag}.lift는 0~200이어야 합니다`);
      if (q?.kind !== undefined && q.kind !== 'island' && q.kind !== 'bar') e.push(`${tag}.kind는 "island" 또는 "bar"여야 합니다`);
    });

  if (o.cards !== undefined) {
    if (!Array.isArray(o.cards)) e.push('cards가 목록이 아닙니다');
    else
      o.cards.forEach((q, i) => {
        const tag = `cards[${i}]`;
        if (!isStr(q?.id)) e.push(`${tag}.id가 비어 있습니다`);
        if (!isNum(q?.range) || q.range < 20 || q.range > 2000) e.push(`${tag}.range는 20~2000 m여야 합니다`);
        if (!Array.isArray(q?.poly) || q.poly.length < 3) {
          e.push(`${tag}.poly는 점 3개 이상이어야 합니다`);
          return;
        }
        if (!q.poly.every((v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]))) e.push(`${tag}.poly의 점은 [x, z] 숫자 쌍이어야 합니다`);
        else if (!q.poly.every((v) => inside(v[0], v[1]))) e.push(`${tag}가 권역 밖입니다`);
      });
  }

  if (o.noLanding !== undefined) {
    if (!Array.isArray(o.noLanding)) e.push('noLanding이 목록이 아닙니다');
    else
      o.noLanding.forEach((q, i) => {
        const tag = `noLanding[${i}]`;
        uniq('noLanding', q?.id);
        if (!isStr(q?.name)) e.push(`${tag}.name이 비어 있습니다`);
        if (!isNum(q?.margin) || q.margin < 20 || q.margin > 1000) e.push(`${tag}.margin은 20~1000 m여야 합니다`);
        if (!Array.isArray(q?.poly) || q.poly.length < 3) {
          e.push(`${tag}.poly는 점 3개 이상이어야 합니다`);
          return;
        }
        if (!q.poly.every((v) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]))) e.push(`${tag}.poly의 점은 [x, z] 숫자 쌍이어야 합니다`);
        else if (!q.poly.every((v) => inside(v[0], v[1]))) e.push(`${tag}가 권역 밖입니다`);
      });
  }

  // 선착장 선(뿌리 → 끝): 방파제·대합실과의 거리 검사에 쓴다. 숫자가 틀린 선착장은 위에서 이미 잡았으므로 여기서는 뺀다.
  const pierLines: { id: string; a: [number, number]; b: [number, number] }[] = [];
  if (Array.isArray(o.piers))
    for (const q of o.piers)
      if (q && isStr(q.id) && isNum(q.x) && isNum(q.z) && isNum(q.len) && dirOk(q.dirDeg)) {
        const { x0, z0, x1, z1 } = pierEnds(q);
        pierLines.push({ id: q.id, a: [x0, z0], b: [x1, z1] });
      }
  const ptsPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);

  // 방파제 선(모양이 맞는 것만): 뒤에 오는 방파제·대합실과의 거리 검사에 쓴다
  const bwLines: { id: string; pts: [number, number][] }[] = [];
  if (o.breakwaters !== undefined) {
    if (!Array.isArray(o.breakwaters)) e.push('breakwaters가 목록이 아닙니다');
    else
      o.breakwaters.forEach((q, i) => {
        const tag = `breakwaters[${i}]`;
        if (!uniq('breakwater', q?.id)) return;
        if (!isStr(q.name)) e.push(`${tag}.name이 비어 있습니다`);
        const pts = q.pts as unknown;
        if (!Array.isArray(pts) || pts.length < 2 || pts.length > 6) e.push(`${tag}.pts는 점 2~6개여야 합니다`);
        else if (!pts.every(ptsPair)) e.push(`${tag}.pts의 점은 [x, z] 숫자 쌍이어야 합니다`);
        else {
          const line = pts as [number, number][];
          if (!line.every(([x, z]) => inside(x, z))) e.push(`${tag}가 권역 밖입니다`);
          const lens: number[] = [];
          for (let k = 0; k + 1 < line.length; k++) lens.push(Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]));
          if (lens.some((l) => l < 16 || l > 400)) e.push(`${tag}: 구간 길이는 16~400 m여야 합니다`);
          let sharp = false;
          for (let k = 0; k + 2 < line.length; k++) {
            if (!lens[k] || !lens[k + 1]) continue;
            const dot = ((line[k + 1][0] - line[k][0]) * (line[k + 2][0] - line[k + 1][0]) + (line[k + 1][1] - line[k][1]) * (line[k + 2][1] - line[k + 1][1])) / (lens[k] * lens[k + 1]);
            if ((Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI > 60 + 1e-9) sharp = true;
          }
          if (sharp) e.push(`${tag}: 꺾임은 60도 이하여야 합니다`);
          let selfTouch = false;
          for (let a = 0; a + 1 < line.length && !selfTouch; a++)
            for (let b = a + 2; b + 1 < line.length; b++)
              if (segmentsTouch(line[a], line[a + 1], line[b], line[b + 1])) {
                selfTouch = true;
                break;
              }
          if (selfTouch) e.push(`${tag}: 선이 스스로 만납니다`);
          for (const pl of pierLines) if (polylineDistance(line, [pl.a, pl.b]) < 16) e.push(`${tag}: 선착장 ${pl.id}와 너무 가깝습니다(16 m 이상)`);
          for (const other of bwLines) if (polylineDistance(line, other.pts) < 16) e.push(`${tag}: 방파제 ${other.id}와 너무 가깝습니다(16 m 이상)`);
          bwLines.push({ id: q.id, pts: line });
        }
        if (q.armor !== 'left' && q.armor !== 'right' && q.armor !== 'both' && q.armor !== 'none') e.push(`${tag}.armor는 "left", "right", "both", "none" 중 하나여야 합니다`);
        if (q.light !== undefined) {
          const l = q.light as unknown as { color?: unknown; sec?: unknown } | null;
          if (!l || typeof l !== 'object' || l.color !== 'green' || !isNum(l.sec) || l.sec < 2 || l.sec > 30) e.push(`${tag}.light는 {color: "green", sec: 2~30}이어야 합니다`);
        }
        if (q.p !== undefined && typeof q.p !== 'boolean') e.push(`${tag}.p는 true 또는 false여야 합니다`);
      });
  }

  if (o.shelters !== undefined) {
    if (!Array.isArray(o.shelters)) e.push('shelters가 목록이 아닙니다');
    else {
      const placed: { id: string; x: number; z: number }[] = [];
      o.shelters.forEach((q, i) => {
        const tag = `shelters[${i}]`;
        if (!uniq('shelter', q?.id)) return;
        if (!isStr(q.name)) e.push(`${tag}.name이 비어 있습니다`);
        if (!dirOk(q.dirDeg)) e.push(`${tag}.dirDeg는 0 이상 360 미만이어야 합니다`);
        if (q.p !== undefined && typeof q.p !== 'boolean') e.push(`${tag}.p는 true 또는 false여야 합니다`);
        if (!isNum(q.x) || !isNum(q.z)) {
          e.push(`${tag}의 x, z가 숫자가 아닙니다`);
          return;
        }
        if (!inside(q.x, q.z)) e.push(`${tag}가 권역 밖입니다`);
        for (const pl of pierLines) if (distToSegment(q.x, q.z, pl.a[0], pl.a[1], pl.b[0], pl.b[1]) < 20) e.push(`${tag}: 선착장 ${pl.id}와 너무 가깝습니다(20 m 이상)`);
        for (const bl of bwLines) if (distToPolyline(bl.pts, q.x, q.z) < 24) e.push(`${tag}: 방파제 ${bl.id}와 너무 가깝습니다(24 m 이상)`);
        for (const other of placed) if (Math.hypot(q.x - other.x, q.z - other.z) < 40) e.push(`${tag}: 대합실 ${other.id}와 겹칩니다(40 m 이상)`);
        placed.push({ id: q.id, x: q.x, z: q.z });
      });
    }
  }
  return e;
}

/** 실제 m 좌표를 게임 좌표로 바꾼다(가로세로만 scale배, 방향·높이 기준은 그대로). 방파제의 점과 대합실의 자리도 scale배, 방향·테트라포드 쪽·불빛은 그대로. */
export function toGamePlaces(p: Places, scale: number): Places {
  const k = (v: number) => v * scale;
  return {
    ...p,
    start: { x: k(p.start.x), z: k(p.start.z), heading: p.start.heading },
    piers: p.piers.map((q) => ({ ...q, x: k(q.x), z: k(q.z), len: k(q.len) })),
    viewpoints: p.viewpoints.map((q) => ({ ...q, x: k(q.x), z: k(q.z), lookX: k(q.lookX), lookZ: k(q.lookZ) })),
    labels: p.labels.map((q) => ({ ...q, x: k(q.x), z: k(q.z) })),
    ...(p.cards ? { cards: p.cards.map((q) => ({ ...q, range: k(q.range), poly: q.poly.map(([x, z]): [number, number] => [k(x), k(z)]) })) } : {}),
    ...(p.noLanding ? { noLanding: p.noLanding.map((q) => ({ ...q, margin: k(q.margin), poly: q.poly.map(([x, z]): [number, number] => [k(x), k(z)]) })) } : {}),
    ...(p.breakwaters ? { breakwaters: p.breakwaters.map((q) => ({ ...q, pts: q.pts.map(([x, z]): [number, number] => [k(x), k(z)]) })) } : {}),
    ...(p.shelters ? { shelters: p.shelters.map((q) => ({ ...q, x: k(q.x), z: k(q.z) })) } : {}),
  };
}

/** 점(x, z)에서 다각형까지의 거리. 안쪽이면 0. */
export function distToPoly(poly: [number, number][], x: number, z: number): number {
  let inside = false;
  let best = Infinity;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const [ax, az] = poly[a];
    const [bx, bz] = poly[b];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const ex = ax - bx;
    const ez = az - bz;
    const len2 = ex * ex + ez * ez;
    const u = len2 ? Math.max(0, Math.min(1, ((x - bx) * ex + (z - bz) * ez) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (bx + ex * u), z - (bz + ez * u)));
  }
  return inside ? 0 : best;
}

/** 다각형의 네모 테두리(minX, minZ, maxX, maxZ). 다각형은 바뀌지 않는 값이라 한 번만 구해 둔다 */
const polyBox = new WeakMap<object, readonly [number, number, number, number]>();
function boxOf(poly: [number, number][]): readonly [number, number, number, number] {
  let b = polyBox.get(poly);
  if (!b) {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const [px, pz] of poly) {
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (pz < z0) z0 = pz;
      if (pz > z1) z1 = pz;
    }
    b = [x0, z0, x1, z1];
    polyBox.set(poly, b);
  }
  return b;
}

/** distToPoly(poly, x, z) <= margin 과 같은 답을, 제곱 거리로 비교하고 가까운 변을 찾으면 바로 멈춰 빠르게 구한다 */
function withinMargin(poly: [number, number][], x: number, z: number, margin: number): boolean {
  const m2 = margin * margin;
  let inside = false;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const [ax, az] = poly[a];
    const [bx, bz] = poly[b];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const ex = ax - bx;
    const ez = az - bz;
    const len2 = ex * ex + ez * ez;
    const u = len2 ? Math.max(0, Math.min(1, ((x - bx) * ex + (z - bz) * ez) / len2)) : 0;
    const dx = x - (bx + ex * u);
    const dz = z - (bz + ez * u);
    if (dx * dx + dz * dz <= m2) return true;
  }
  return inside;
}

/**
 * 이 자리가 내리지 않는 구역 안인가(둘레에서 margin 이내). zones와 x, z는 같은 단위.
 * 내릴 곳을 찾을 때(배 한 척 둘레 수백 곳)마다 불리므로 빨라야 한다: 구역의 네모 테두리(margin만큼 넓힌 것) 밖이면 바로 건너뛴다.
 */
export function isNoLanding(zones: readonly NoLandingZone[] | undefined, x: number, z: number): boolean {
  for (const q of zones ?? []) {
    const [x0, z0, x1, z1] = boxOf(q.poly);
    const m = q.margin;
    if (x < x0 - m || x > x1 + m || z < z0 - m || z > z1 + m) continue;
    if (withinMargin(q.poly, x, z, m)) return true;
  }
  return false;
}

/**
 * 지금 자리에서 열 수 있는 섬 카드: 구역 둘레까지의 거리가 range 이하인 것 중 가장 가까운 것.
 * 거리가 같으면 목록에서 앞선 것. (cards와 x, z는 같은 단위)
 */
export function nearestCard(cards: readonly CardZone[] | undefined, x: number, z: number): { id: string; dist: number } | null {
  let best: { id: string; dist: number } | null = null;
  for (const c of cards ?? []) {
    const d = distToPoly(c.poly, x, z);
    if (d <= c.range && (!best || d < best.dist)) best = { id: c.id, dist: d };
  }
  return best;
}

/** 타원(윤곽 파일의 모래톱 모양과 같은 회전 규칙)을 n각형으로 바꾼다. 카드 구역을 만들 때 쓴다. */
export function ellipsePoly(cx: number, cz: number, rx: number, rz: number, rotDeg: number, n = 40): [number, number][] {
  const a = (rotDeg * Math.PI) / 180;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const lx = rx * Math.cos(t);
    const lz = rz * Math.sin(t);
    out.push([Math.round(cx + lx * Math.cos(a) - lz * Math.sin(a)), Math.round(cz + lx * Math.sin(a) + lz * Math.cos(a))]);
  }
  return out;
}

/**
 * 브라우저에서 base(예: '/terrain/ijak')의 .places.json을 읽는다.
 * 파일이 없거나 틀리면 null을 돌려준다(장소가 없어도 바다는 보여야 한다).
 */
export async function loadPlaces(base: string, size?: number): Promise<Places | null> {
  try {
    const r = await fetch(`${base}.places.json`);
    if (!r.ok) return null;
    const j: unknown = await r.json();
    const errs = validatePlaces(j, { size });
    if (errs.length) {
      console.warn('장소 파일에 문제가 있어 쓰지 않습니다:', errs);
      return null;
    }
    return j as Places;
  } catch {
    return null;
  }
}
