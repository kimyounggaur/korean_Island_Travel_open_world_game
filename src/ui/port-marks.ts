/**
 * 항구 바로 가기의 닻 표시(docs/11_항구바로가기_v1.0.md 4장): 해도('이 바다', '인천 전체')의 선착장마다 닻 그림이 든 둥근 표를 그리고,
 * 누르기 판정을 한다. 표는 선착장 바다 쪽 끝(꽂힌 자리)에서 선착장 방향으로 조금 떨어진 곳에 두고 가는 선으로 잇는다.
 * 캔버스 2D만 쓰고 DOM을 만지지 않는다. 화면 글은 texts.ts의 PORT_T에 있다. 크기는 어떤 배율에서도 같다(CSS px).
 */
import type { XZ } from './chart-view';
import type { PortSpec } from '../play/port-travel';

/** 닻 표 치수(CSS px): 원·누름·인출선, 전체 해도 표시·지역 묶음의 간격, 고리까지 들어갈 화면 여백 */
export const PORT_PX = { r: 13, hit: 20, lead: 22, gap: 30, group: 26, pad: 20 } as const;

/** 닻 표 색: 종이색 바탕, 선착장과 같은 갈색 테두리, 먹색 닻 */
const LOOK = { paper: '#fbf3df', halo: 'rgba(249,237,207,.95)', edge: '#745032', ink: '#3b2a0b', shadow: 'rgba(59,42,11,.30)' } as const;
/** 묶은 표의 닻 수 동그라미([이 항구로 가기] 단추와 같은 짙은 청록) */
const COUNT = '#14515b';

/** 화면에 놓인 닻 하나 */
export interface PortMark {
  id: string;
  /** 표 가운데(CSS px) */
  x: number;
  y: number;
  /** 꽂힌 자리 = 선착장 바다 쪽 끝(CSS px) */
  ax: number;
  ay: number;
}

/** 이미 배치한 배·핀·선착장 등의 중심과 점유 반지름(CSS px). */
export interface PortObstacle {
  x: number;
  y: number;
  r: number;
}

/** 게임 좌표 → CSS px. 권역 원점·확대율은 해도의 실제 투영 함수가 한 번만 적용한다. */
export type PortProject = (x: number, z: number) => XZ;

/** 꽂힌 자리 (ax, ay)에서 선착장 방향(뿌리 (rx, ry) → 끝)으로 PORT_PX.lead만큼 나간 자리. 방향을 모르면 위쪽 */
export function badgeSpot(ax: number, ay: number, rx: number, ry: number): XZ {
  const dx = ax - rx;
  const dy = ay - ry;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return [ax, ay - PORT_PX.lead];
  return [ax + (dx / d) * PORT_PX.lead, ay + (dy / d) * PORT_PX.lead];
}

/** 한 항구의 실제 두 끝점을 투영해 기본 닻 위치를 얻는다. */
export function projectPortMark(port: PortSpec, project: PortProject): PortMark | null {
  if (typeof port.id !== 'string' || !port.id.trim() ||
      ![...port.root, ...port.end].every(Number.isFinite) ||
      Math.hypot(port.end[0] - port.root[0], port.end[1] - port.root[1]) === 0) return null;
  const [rx, ry] = project(...port.root);
  const [ax, ay] = project(...port.end);
  const [x, y] = badgeSpot(ax, ay, rx, ry);
  return [rx, ry, ax, ay, x, y].every(Number.isFinite) ? { id: port.id, ax, ay, x, y } : null;
}

const anchorVisible = (m: PortMark, w: number, h: number): boolean =>
  m.ax >= 0 && m.ax <= w && m.ay >= 0 && m.ay <= h;

/**
 * 기본 표 자리에서 양옆·반대 방향 등의 대체 자리를 검사한다.
 * 꽂힌 자리와 id는 보존한다. 기존 표식과 겹치지 않는 자리 중 다른 닻과도 겹치지 않는 자리를 우선한다.
 * 다른 닻만 비키지 못했다면 groupPorts로 묶을 수 있다. 화면이 작거나 기존 표식을 비킬 수 없는 경우 null.
 * 호출자는 지도를 그릴 때마다 새로 나온 표로 누름 영역을 갱신한다.
 */
export function placePortMark(
  mark: PortMark, w: number, h: number,
  reserved: readonly PortObstacle[] = [], ports: readonly PortMark[] = [],
  mode: 'local' | 'global' = 'local',
): PortMark | null {
  const { x, y, ax, ay } = mark;
  const { pad, lead, group, hit } = PORT_PX;
  if (![x, y, ax, ay, w, h].every(Number.isFinite) || w < pad * 2 || h < pad * 2) return null;
  if (!anchorVisible(mark, w, h)) return null;
  const dx = x - ax, dy = y - ay;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-6 ? dx / len : 0;
  const uy = len > 1e-6 ? dy / len : -1;
  const directions: XZ[] = [[-uy, ux], [uy, -ux], [-ux, -uy]];
  const candidates: XZ[] = [[x, y]];
  for (const [vx, vy] of directions) candidates.push([ax + vx * lead, ay + vy * lead]);
  // 같은 선착장 주변에서 기본 자리부터 가깝게 찾는다.
  const offsets: XZ[] = [[0, -1], [-1, 0], [1, 0], [0, 1], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]];
  for (const d of [20, 28, 36]) {
    for (const [vx, vy] of offsets) candidates.push([x + vx * d, y + vy * d]);
  }
  const bounded = ([cx, cy]: XZ): XZ => [Math.max(pad, Math.min(w - pad, cx)), Math.max(pad, Math.min(h - pad, cy))];
  let fallback: PortMark | null = null;
  const probe = (pt: XZ): PortMark | null => {
    const [cx, cy] = bounded(pt);
    if (reserved.some((o) => Math.hypot(cx - o.x, cy - o.y) < hit + o.r)) return null;
    const next = { ...mark, x: cx, y: cy };
    if (ports.every((p) => {
      const d = Math.hypot(cx - p.x, cy - p.y);
      return mode === 'global' ? d > PORT_PX.gap : d >= group;
    })) return next;
    // 기존 표식은 보호했지만 다른 닻과 겹치는 자리라면 묶음 후보.
    fallback ??= next;
    return null;
  };
  for (const pt of candidates) {
    const placed = probe(pt);
    if (placed) return placed;
  }
  if (mode !== 'local') return null;
  // 좁은 해도에서 가까운 후보가 모두 막힌 때만 더 넓은 방향을 살핀다.
  // 후보 수는 화면 크기와 관계없이 제한하며, 꽂힌 자리는 유지해 인출선을 그린다.
  for (const d of [48, 64, 80, 112, 160, 224]) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const placed = probe([ax + Math.cos(a) * d, ay + Math.sin(a) * d]);
      if (placed) return placed;
    }
  }
  if (fallback) return fallback;
  // 둘 이상의 항구를 펼 자리가 없더라도 이미 안전하게 둔 닻과 묶어 목록에서 고를 수 있게 한다.
  const grouped = ports
    .filter(p => p.x >= pad && p.x <= w - pad && p.y >= pad && p.y <= h - pad &&
      !reserved.some(o => Math.hypot(p.x - o.x, p.y - o.y) < hit + o.r))
    .sort((a, b) => Math.hypot(a.x - ax, a.y - ay) - Math.hypot(b.x - ax, b.y - ay))[0];
  return grouped ? { ...mark, x: grouped.x, y: grouped.y } : null;
}

/** 표끼리 모두 PORT_PX.gap 넘게 떨어져 있나('인천 전체'에서는 이럴 때만 닻을 보인다, W-5) */
export function spaced(marks: readonly { x: number; y: number }[], gap: number = PORT_PX.gap): boolean {
  for (let i = 0; i < marks.length; i++)
    for (let j = i + 1; j < marks.length; j++) if (Math.hypot(marks[i].x - marks[j].x, marks[i].y - marks[j].y) <= gap) return false;
  return true;
}

/** 누른 자리에서 가장 가까운 닻(표 가운데가 r 안). 나중에 그린 표를 같은 거리에서 먼저 */
export function portAt(marks: readonly PortMark[], px: number, py: number, r: number = PORT_PX.hit): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (let i = marks.length - 1; i >= 0; i--) {
    const d = Math.hypot(px - marks[i].x, py - marks[i].y);
    if (d <= r && d < bestD) {
      best = marks[i].id;
      bestD = d;
    }
  }
  return best;
}

/** 묶인 표의 누름 결과로 모든 항구의 id를 돌려준다. 지역 지도는 이 id들을 후보 목록에 쓴다. */
export function portGroupAt(groups: readonly (readonly PortMark[])[], px: number, py: number, r: number = PORT_PX.hit): string[] {
  let best: readonly PortMark[] = [];
  let bestD = Infinity;
  for (let i = groups.length - 1; i >= 0; i--) {
    const m = groups[i][0];
    if (!m) continue;
    const d = Math.hypot(px - m.x, py - m.y);
    if (d <= r && d < bestD) {
      best = groups[i];
      bestD = d;
    }
  }
  return best.map((m) => m.id);
}

/** 이름표가 비켜 가도록 비워 둘 상자 */
export function portBox(x: number, y: number): { x: number; y: number; w: number; h: number } {
  // 기본 원뿐 아니라 선택 고리와 닻 수 동그라미까지 보존한다.
  const r = PORT_PX.pad;
  return { x: x - r, y: y - r, w: r * 2, h: r * 2 };
}

/** 닻 그림(24 단위 칸, 카드 제목의 SVG와 같은 선). 칸의 가운데가 (cx, cy), 한 변이 s px */
function anchorGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  const k = s / 24;
  const P = (x: number, y: number): [number, number] => [cx + (x - 12) * k, cy + (y - 12) * k];
  const seg = (x0: number, y0: number, x1: number, y1: number): void => {
    ctx.moveTo(...P(x0, y0));
    ctx.lineTo(...P(x1, y1));
  };
  ctx.save();
  ctx.strokeStyle = LOOK.ink;
  ctx.lineWidth = 2.1 * k;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(...P(12, 4.6), 2.1 * k, 0, Math.PI * 2);
  seg(12, 6.7, 12, 20.9);
  seg(7.4, 10.2, 16.6, 10.2);
  ctx.moveTo(...P(4.2, 14.2));
  ctx.bezierCurveTo(...P(4.8, 18.1), ...P(7.9, 20.9), ...P(12, 20.9));
  ctx.bezierCurveTo(...P(16.1, 20.9), ...P(19.2, 18.1), ...P(19.8, 14.2));
  seg(4.2, 14.2, 3.1, 16.6);
  seg(4.2, 14.2, 6.7, 14.8);
  seg(19.8, 14.2, 20.9, 16.6);
  seg(19.8, 14.2, 17.3, 14.8);
  ctx.stroke();
  ctx.restore();
}

/**
 * 자리가 좁아 표끼리 겹치면(가운데 사이가 26 px보다 가까우면) 한 표로 묶는다. 묶은 표는 첫 닻의 자리에 그리고
 * 닻 수를 작은 동그라미로 적으며, 누르면 '가까운 장소' 목록에서 고른다(관측 지점·섬 이름이 겹칠 때와 같은 길).
 */
export function groupPorts(marks: readonly PortMark[]): PortMark[][] {
  const groups: PortMark[][] = [];
  for (const m of marks) {
    const g = groups.find((q) => Math.hypot(q[0].x - m.x, q[0].y - m.y) < PORT_PX.group);
    if (g) g.push({ ...m, x: g[0].x, y: g[0].y });
    else groups.push([m]);
  }
  return groups;
}

/** 지역 해도: 보이는 닻만 배치·묶는다. 목록의 원본 항구 자료는 그대로 두고 새 누름 영역만 반환한다. */
export function layoutLocalPortMarks(
  ports: readonly PortSpec[], project: PortProject, w: number, h: number, reserved: readonly PortObstacle[] = [],
): PortMark[][] {
  let groups: PortMark[][] = [];
  const ids = new Map<string, number>();
  for (const port of ports) ids.set(port.id, (ids.get(port.id) ?? 0) + 1);
  for (const port of ports) {
    if (ids.get(port.id) !== 1) continue;
    const mark = projectPortMark(port, project);
    if (!mark || !anchorVisible(mark, w, h)) continue;
    const placed = placePortMark(mark, w, h, reserved, groups.map((g) => g[0]));
    if (placed) groups = groupPorts([...groups.flat(), placed]);
  }
  return groups;
}

/**
 * 인천 전체: 권역 전체의 원래 닻 중심 간격부터 검사한다(W-5).
 * 화면 밖 닻은 간격 검사에는 포함하고 그림·누름 영역에서는 제외한다.
 * 충분한 확대 뒤에도 실제 배치에서 30 px를 넘기지 못하면 그리지 않는다.
 * 권역 원점이 없는 경우 해도가 project=null을 넘긴다.
 */
export function layoutGlobalPortMarks(
  ports: readonly PortSpec[], project: PortProject | null, w: number, h: number, reserved: readonly PortObstacle[] = [],
): PortMark[] {
  if (!project || !ports.length) return [];
  const projected: PortMark[] = [];
  for (const port of ports) {
    const mark = projectPortMark(port, project);
    if (!mark || projected.some((p) => p.id === mark.id)) return [];
    projected.push(mark);
  }
  if (!spaced(projected)) return [];
  const drawn: PortMark[] = [];
  for (const mark of projected) {
    if (!anchorVisible(mark, w, h)) continue;
    const placed = placePortMark(mark, w, h, reserved, drawn, 'global');
    if (!placed) return [];
    drawn.push(placed);
  }
  return spaced(drawn) ? drawn : [];
}

/** 닻 표 하나: 꽂힌 자리에서 표까지 가는 선과 점, 그림자, 종이색 테두리, 갈색 테두리, 닻. 고른 표는 둘레에 고리 */
export function drawPort(ctx: CanvasRenderingContext2D, m: PortMark, selected = false, ring = '#a33d24'): void {
  drawPortGroup(ctx, [m], selected, ring);
}

/** 묶은 닻 표: 닻마다 가는 선과 점, 표는 하나(첫 닻의 자리), 둘 이상이면 닻 수 */
export function drawPortGroup(ctx: CanvasRenderingContext2D, group: readonly PortMark[], selected = false, ring = '#a33d24'): void {
  if (!group.length) return;
  const { r } = PORT_PX;
  const m = group[0];
  ctx.save();
  for (const g of group) {
    if (Math.hypot(m.x - g.ax, m.y - g.ay) <= 2) continue;
    ctx.lineCap = 'round';
    ctx.strokeStyle = LOOK.halo;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(g.ax, g.ay);
    ctx.lineTo(m.x, m.y);
    ctx.stroke();
    ctx.strokeStyle = LOOK.edge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = LOOK.ink;
    ctx.beginPath();
    ctx.arc(g.ax, g.ay, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = LOOK.shadow;
  ctx.beginPath();
  ctx.arc(m.x + 0.6, m.y + 1.4, r + 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = LOOK.halo;
  ctx.beginPath();
  ctx.arc(m.x, m.y, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = LOOK.paper;
  ctx.beginPath();
  ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = LOOK.edge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(m.x, m.y, r - 1, 0, Math.PI * 2);
  ctx.stroke();
  anchorGlyph(ctx, m.x, m.y, 17);
  if (selected) {
    ctx.strokeStyle = LOOK.halo;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.arc(m.x, m.y, r + 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // 닻 수는 고른 고리 위에(가려지지 않게)
  if (group.length > 1) {
    const cx = m.x + r * 0.78;
    const cy = m.y - r * 0.78;
    ctx.fillStyle = LOOK.halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 8.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COUNT;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10.5px "IBM Plex Sans KR",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(group.length), cx, cy + 0.5);
  }
  ctx.restore();
}

/** 카드 제목과 범례에 쓰는 같은 닻 그림(SVG). 글이 없어 화면 읽기는 건너뛴다 */
export const ANCHOR_SVG =
  '<svg class="anchor-glyph" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4.6" r="2.1"/><path d="M12 6.7v14.2"/><path d="M7.4 10.2h9.2"/><path d="M4.2 14.2c.6 3.9 3.7 6.7 7.8 6.7s7.2-2.8 7.8-6.7"/><path d="M4.2 14.2l-1.1 2.4M4.2 14.2l2.5.6M19.8 14.2l1.1 2.4M19.8 14.2l-2.5.6"/></g></svg>';
