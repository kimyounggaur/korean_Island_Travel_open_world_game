import type { GuessPoint, SeamarkOverlay } from '../play/seamark-guess';
import { centerOn, type Bounds, type Limits, type View, type XZ } from './chart-view';
import { CHART_FONT } from './chart-art';

/** 공개한 두 점이 자료의 양 끝이면 원래 전체 보기보다 더 멀리 볼 수 있도록 한다. */
export function compareView(a: GuessPoint, b: GuessPoint, bounds: Bounds, w: number, h: number, limits: Limits): View {
  const k = Math.min(
    limits.max,
    Math.max(w * .45, w - 128) / Math.max(1, Math.abs(a.x - b.x)),
    Math.max(h * .45, h - 104) / Math.max(1, Math.abs(a.z - b.z)),
  );
  return centerOn((a.x + b.x) / 2, (a.z + b.z) / 2, k, bounds, w, h, { min: k, max: limits.max });
}

/** 짚기 표시는 저장 핀과 구분하고 해도 선택 영역에는 포함하지 않는다. */
export function drawSeamark(
  ctx: CanvasRenderingContext2D, view: SeamarkOverlay, w: number, h: number, project: (x: number, z: number) => XZ,
): void {
  const { confirmed, candidate, picking, result } = view;
  const a = confirmed && project(confirmed.x, confirmed.z);
  const b = candidate && project(candidate.x, candidate.z);
  const together = a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 16;
  const paper = '#fff7dd', ink = '#163e43', rust = '#9b351c';
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const stroke = (color: string, width: number): void => {
    ctx.strokeStyle = paper;
    ctx.lineWidth = width + 2.5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (a && b && result && !together) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.setLineDash([4, 5]);
    stroke(ink, 1.5);
    ctx.setLineDash([]);
  }
  if (picking) {
    const x = w / 2, y = h / 2;
    ctx.beginPath();
    for (const sign of [-1, 1]) {
      ctx.moveTo(x + 5 * sign, y);
      ctx.lineTo(x + 13 * sign, y);
      ctx.moveTo(x, y + 5 * sign);
      ctx.lineTo(x, y + 13 * sign);
    }
    stroke(ink, 1.6);
  }
  if (a && confirmed && a[0] >= 0 && a[0] <= w && a[1] >= 0 && a[1] <= h) {
    const [x, y] = a;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fillStyle = paper;
    ctx.fill();
    stroke(ink, 2);
    // 작은 닻은 기기별 이모지 글꼴에 기대지 않고 그린다.
    ctx.beginPath();
    ctx.arc(x, y - 3, 1.6, 0, 2 * Math.PI);
    ctx.moveTo(x, y - 1.4);
    ctx.lineTo(x, y + 5);
    ctx.moveTo(x - 4.5, y + 1);
    ctx.quadraticCurveTo(x - 4, y + 4, x, y + 5);
    ctx.quadraticCurveTo(x + 4, y + 4, x + 4.5, y + 1);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const tx = Math.min(w - 22, Math.max(22, x));
    const ty = y < 35 || (b && b[1] < y && Math.abs(b[0] - x) < 32 && y + 35 < h) ? y + 24 : y - 24;
    ctx.font = `600 12px ${CHART_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = paper;
    ctx.lineWidth = 4;
    ctx.strokeText(confirmed.clock, tx, ty);
    ctx.fillStyle = ink;
    ctx.fillText(confirmed.clock, tx, ty);
  }
  if (b) {
    const [x, y] = together && result && a ? a : b;
    ctx.beginPath();
    if (together && result) ctx.arc(x, y, 14, 0, 2 * Math.PI);
    else {
      const r = together ? 18 : 10;
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    }
    stroke(rust, 2.4);
  }
  ctx.restore();
}
