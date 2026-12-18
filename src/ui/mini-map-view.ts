/**
 * 작은 해도(미니맵)의 계산. 그리는 일(src/ui/mini-map.ts)과 나눠, 화면 없이 시험할 수 있는 순수 함수로 둔다.
 * 좌표는 모두 게임 m(동쪽 +x, 남쪽 +z)이고, 그림은 북쪽이 위로 고정이다(구상 08의 2-1). 내 자리가 늘 한가운데다.
 * 실제 위도·경도와 기기의 위치(GPS)는 쓰지 않는다(AGENT_RULES 10).
 */

/** 작은 해도의 출발값. 폰에서 보고 조정한다(구상 08의 2-1, M-4) */
export const MINI = {
  /** 배를 탈 때 그림 가운데에서 가장자리까지의 거리(게임 m). 가장자리는 위·아래·왼쪽·오른쪽 모두 같다 */
  range: 250,
  /** 걸을 때(M-2): 사람은 느려서 더 가까이 본다. 배를 세워 둔 곳(가장 멀어도 약 110 m)이 대개 가장자리 가까이에 걸린다 */
  rangeWalk: 90,
  /** 범위가 바뀌는 데 걸리는 시간(초, M-2). 흔들림 줄이기(기기의 동작 줄이기 포함)에서는 바로 바뀐다 */
  zoomSec: 0.4,
  /** 바탕 칸 한 개의 화면 크기(CSS px). 해도(sea-map.ts)와 같아서 같은 색칠을 그대로 쓴다 */
  cellPx: 2,
  /** 물높이가 이 값(m)보다 많이 바뀌면 바탕을 다시 칠한다(해도와 같음) */
  levelStep: 0.05,
  /** 그림을 다시 그리는 간격(초). 0.05초면 1초에 20번 이하 */
  interval: 0.05,
  /** 이름표는 가까운 것부터 이만큼까지 */
  maxLabels: 2,
} as const;

/** 지금 놀고 있는 몸에 맞는 범위(게임 m): 배는 250, 걸을 때는 90 */
export const rangeFor = (walking: boolean): number => (walking ? MINI.rangeWalk : MINI.range);

/**
 * 범위가 from에서 to로 바뀌는 중, 시작한 지 elapsed초가 지났을 때의 값.
 * 처음과 끝이 느린 곡선(smoothstep)이고, 확대와 축소가 같은 빠르기로 보이도록 로그 눈금에서 섞는다.
 * sec 이상 지났거나 sec이 0 이하이면 to다.
 */
export function easeRange(from: number, to: number, elapsed: number, sec: number = MINI.zoomSec): number {
  if (!(sec > 0) || !(elapsed < sec) || from === to) return to;
  if (!(elapsed > 0)) return from;
  const u = elapsed / sec;
  const e = u * u * (3 - 2 * u);
  return Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * e);
}

/**
 * 범위(그림 가운데에서 가장자리까지)가 목표로 부드럽게 바뀌는 것을 돌본다. 시간(초)은 바깥에서 준다.
 * 바뀌는 도중에 목표가 또 바뀌면 지금 값에서 새 목표로 다시 출발하므로 값이 튀지 않는다.
 */
export class RangeEase {
  private from: number;
  private to: number;
  private t0 = 0;
  private cur: number;

  constructor(start: number = MINI.range) {
    this.from = this.to = this.cur = start;
  }

  /** 시각 t에서의 범위. immediate이면 바로 target이다(흔들림 줄이기) */
  update(t: number, target: number, immediate = false): number {
    if (immediate || target === this.to) {
      if (immediate) this.from = this.to = this.cur = target;
    } else {
      this.from = this.cur;
      this.to = target;
      this.t0 = t;
    }
    this.cur = easeRange(this.from, this.to, t - this.t0);
    return this.cur;
  }

  /** 가장 최근에 돌려준 값 */
  get value(): number {
    return this.cur;
  }

  /** 아직 목표에 닿지 않았나 */
  get moving(): boolean {
    return this.cur !== this.to;
  }
}

/** 한 변이 size px인 정사각형 그림의 보는 틀 */
export interface MiniFrame {
  /** 그림 한 변(CSS px) */
  size: number;
  /** 가운데에서 가장자리까지(게임 m) */
  range: number;
  /** 게임 1 m의 화면 길이(px) */
  k: number;
  /** 바탕 칸 한 개의 길이(게임 m) */
  cell: number;
}

export function miniFrame(size: number, range: number = MINI.range): MiniFrame {
  const k = size / 2 / range;
  return { size, range, k, cell: MINI.cellPx / k };
}

/** 게임 좌표 (x, z) → 그림 안의 CSS px. 가운데(cx, cz)가 그림의 한가운데에 온다 */
export function miniToPx(f: MiniFrame, cx: number, cz: number, x: number, z: number): [number, number] {
  return [f.size / 2 + (x - cx) * f.k, f.size / 2 + (z - cz) * f.k];
}

/**
 * 미리 칠해 두는 바탕 그림(칸마다 한 픽셀)의 자리.
 * 바탕의 칸은 게임 좌표에 붙어 있다(칸 (i, j)는 x가 i·cell 이상, z가 j·cell 이상인 칸). 가운데가 칸 하나 안에서 움직이는 동안에는
 * 같은 바탕을 dx, dy만큼 밀어 붙이기만 하면 되고, 칸 하나를 넘을 때만 다시 칠한다. 그래서 움직임이 칸 단위로 끊기지 않는다.
 * 바탕은 보이는 범위보다 사방으로 한 칸 이상 넓게 칠해, 해안선 판정이 가장자리에서 틀리지 않게 한다.
 */
export interface MiniBase {
  /** 바탕 맨 왼쪽 위 칸의 번호 */
  i0: number;
  j0: number;
  /** 바탕 한 변의 칸 수 */
  cells: number;
  /** 바탕의 왼쪽 위를 그림에 붙일 자리(CSS px). 칸 하나 안쪽의 나머지만큼 밀려 있어 −2칸 초과 −1칸 이하다 */
  dx: number;
  dy: number;
  /** classify()에 줄 보는 틀: 바탕의 칸 (i, j) 가운데가 게임 좌표 ((i0+i+0.5)·cell, (j0+j+0.5)·cell)를 가리킨다 */
  view: { k: number; ox: number; oz: number };
}

export function miniBase(f: MiniFrame, cx: number, cz: number): MiniBase {
  const u = (cx - f.range) / f.cell;
  const v = (cz - f.range) / f.cell;
  const i0 = Math.floor(u) - 1;
  const j0 = Math.floor(v) - 1;
  return {
    i0,
    j0,
    cells: Math.ceil(f.size / MINI.cellPx) + 3,
    dx: (i0 - u) * MINI.cellPx,
    dy: (j0 - v) * MINI.cellPx,
    view: { k: f.k, ox: -i0 * MINI.cellPx, oz: -j0 * MINI.cellPx },
  };
}

/** 바탕을 다시 칠해야 하는 때를 알려 주는 열쇠: 열쇠가 달라졌을 때만 칠한다 */
export function miniKey(f: MiniFrame, b: MiniBase, lv: number): string {
  return `${f.size}|${f.range}|${b.i0},${b.j0}|${Math.round(lv / MINI.levelStep)}`;
}

/** 보이는 범위 안(가장자리 10%는 뺌)에 있는 이름표를 가까운 순으로 max개 */
export function pickLabels<T extends { x: number; z: number }>(labels: readonly T[], cx: number, cz: number, range: number, max: number = MINI.maxLabels): T[] {
  const lim = range * 0.9;
  return labels
    .map((l) => ({ l, d: Math.hypot(l.x - cx, l.z - cz) }))
    .filter((e) => Math.abs(e.l.x - cx) <= lim && Math.abs(e.l.z - cz) <= lim)
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(0, max))
    .map((e) => e.l);
}

/** 가운데 정렬로 쓰는 글자(너비 width)가 그림 가장자리(size)에서 잘리지 않도록 가운데 x를 고른다 */
export function fitLabelX(x: number, width: number, size: number, pad = 3): number {
  const half = width / 2;
  if (width >= size - 2 * pad) return size / 2;
  return Math.min(size - pad - half, Math.max(pad + half, x));
}

/** 화면 위의 네모(그림 안의 CSS px) */
export interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export const rectsOverlap = (a: Rect, b: Rect): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** 북쪽 표시(화살표와 '북' 글자)가 놓이는 자리: 화살표 위쪽 끝의 점과, 이름표가 피해야 할 네모 */
export function northMark(size: number): { x: number; y: number; box: Rect } {
  return { x: size - 13, y: 6, box: { l: size - 22, t: 3, r: size - 3, b: 35 } };
}

/** 돌아갈 배를 가리키는 가장자리 화살표(M-2): 그림 가장자리에서 pad만큼 안쪽 줄에 놓고, half는 화살표가 차지하는 반지름(비키기 계산용) */
export const ARROW = { pad: 12, half: 11 } as const;

export interface EdgeArrow {
  /** 화살표 가운데의 자리(그림 안의 CSS px) */
  x: number;
  y: number;
  /** 향하는 쪽(라디안, 화면 좌표: 0은 오른쪽(동), π/2는 아래쪽(남), −π/2는 위쪽(북)) */
  angle: number;
}

/**
 * 가운데에서 본 (dx, dz)(게임 m, 동쪽 +x, 남쪽 +z)의 자리가 그림 안쪽(가장자리에서 ARROW.pad를 뺀 네모)에 들어오면 null(그 자리에 배를 직접 그린다).
 * 밖이면 가운데에서 그 쪽으로 쏜 선이 안쪽 네모와 만나는 자리에 놓을 화살표의 자리와 방향을 돌려준다.
 * avoid(북쪽 표시의 네모)와 겹치면 방향은 그대로 두고 자리만 그 줄을 따라 비킨다. 거리 숫자는 만들지 않는다.
 */
export function edgeArrow(f: MiniFrame, dx: number, dz: number, avoid?: Rect): EdgeArrow | null {
  const px = dx * f.k;
  const py = dz * f.k;
  const half = f.size / 2 - ARROW.pad;
  const m = Math.max(Math.abs(px), Math.abs(py));
  if (!(m > half)) return null;
  const s = half / m;
  let x = f.size / 2 + px * s;
  let y = f.size / 2 + py * s;
  if (avoid) {
    const h = ARROW.half;
    if (rectsOverlap({ l: x - h, r: x + h, t: y - h, b: y + h }, avoid)) {
      if (y <= ARROW.pad + 0.5) x = Math.min(x, avoid.l - h - 1);
      else if (x >= f.size - ARROW.pad - 0.5) y = Math.max(y, avoid.b + h + 1);
    }
  }
  return { x, y, angle: Math.atan2(dz, dx) };
}

/** 이름표 한 줄의 높이(11 px 글자 + 테두리) */
const LABEL_H = 14;

export interface LabelIn {
  name: string;
  /** 그림 안의 자리(CSS px) */
  x: number;
  y: number;
  /** 글자 너비(CSS px) */
  w: number;
}

/** 가운데가 (cx, y)이고 글자 너비가 w인 이름표가 차지하는 네모(그림 안의 CSS px) */
export const labelBox = (cx: number, y: number, w: number): Rect => ({ l: cx - w / 2 - 2, r: cx + w / 2 + 2, t: y - LABEL_H / 2, b: y + LABEL_H / 2 });

/**
 * 이름표 자리를 정한다. 가까운 것부터 차례로 보며: 그림 가장자리 안쪽으로 당기고, 북쪽 표시와 겹치면 그 왼쪽으로 밀고,
 * 그래도 겹치거나 이미 놓은 이름표와 겹치면 건너뛴다. max개를 채우면 멈춘다.
 * reserved: 이름표가 덮으면 안 되는 자리들(걷는 사람 점, 세워 둔 배 같은 것). 겹치면 위나 아래로 비켜 보고, 그래도 안 되면 건너뛴다.
 * 비어 있으면(기본) 위의 규칙만 쓴다.
 */
export function placeLabels(
  items: readonly LabelIn[],
  size: number,
  avoid: Rect,
  max: number = MINI.maxLabels,
  pad = 3,
  reserved: readonly Rect[] = [],
): { name: string; x: number; y: number }[] {
  const out: { name: string; x: number; y: number }[] = [];
  const placed: Rect[] = [];
  const lo = LABEL_H / 2 + 1;
  const hi = size - LABEL_H / 2 - 1;
  const hitsReserved = (b: Rect): boolean => reserved.some((r) => rectsOverlap(b, r));
  for (const it of items) {
    if (out.length >= max) break;
    let y = Math.min(hi, Math.max(lo, it.y));
    let x = fitLabelX(it.x, it.w, size, pad);
    let box = labelBox(x, y, it.w);
    if (rectsOverlap(box, avoid)) {
      x = avoid.l - 2 - it.w / 2 - 2;
      box = labelBox(x, y, it.w);
      if (box.l < pad || rectsOverlap(box, avoid)) continue;
    }
    if (hitsReserved(box)) {
      // 겹치는 자리의 바로 위나 아래로 비킨다(원래 자리에서 가까운 쪽부터)
      const tries: number[] = [];
      for (const r of reserved) if (rectsOverlap(box, r)) tries.push(r.b + LABEL_H / 2 + 1, r.t - LABEL_H / 2 - 1);
      tries.sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
      const moved = tries.find((ty) => ty >= lo && ty <= hi && !hitsReserved(labelBox(x, ty, it.w)) && !rectsOverlap(labelBox(x, ty, it.w), avoid));
      if (moved === undefined) continue;
      y = moved;
      box = labelBox(x, y, it.w);
    }
    if (placed.some((p) => rectsOverlap(box, p))) continue;
    placed.push(box);
    out.push({ name: it.name, x, y });
  }
  return out;
}

/**
 * 배 모양(쐐기)의 꼭짓점 넷. 북쪽이 위인 그림에서 진행 방향 (sin h, cos h)로 앞(뾰족한 끝)이 향하게 돌려 놓았다.
 * 첫 점이 뾰족한 끝이다. 값은 가운데를 (0, 0)으로 한 화면 px이며 scale로 키운다.
 */
export function wedgePoints(h: number, scale = 1): [number, number][] {
  const th = Math.PI - h;
  const c = Math.cos(th);
  const s = Math.sin(th);
  return (
    [
      [0, -11],
      [7, 8],
      [0, 4],
      [-7, 8],
    ] as const
  ).map(([x, y]) => [(x * c - y * s) * scale, (x * s + y * c) * scale]);
}
