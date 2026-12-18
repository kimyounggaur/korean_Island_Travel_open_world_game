/**
 * 지나온 길(구상 08, M-2)을 점선으로 그린다. 작은 해도(mini-map.ts)와 '이 바다' 해도(sea-map.ts)가 함께 쓴다.
 * 점의 자리는 게임 m이고, P가 그림 안의 CSS px로 옮겨 준다. 점선은 화면에서 일정한 굵기·간격이라 확대해도 같은 모양이다.
 * 이 파일은 화면 시험(tests/e2e/minimap.spec.ts, 해도 시험)으로 확인한다.
 */
import type { TrackView } from '../play/track';

export interface TrackStyle {
  /** 점 색 */
  color: string;
  /** 점 지름(CSS px) */
  width: number;
  /** 점과 점 사이 빈 길이(CSS px) */
  gap: number;
}

/**
 * 선(점 목록)마다 이어 그린다. live(지금 몸의 자리)를 주면, 이어지고 있는 선의 끝점에서 거기까지 한 줄 더 그려
 * 몸 모양에 선이 붙어 있게 한다. 그린 것이 있으면 true.
 */
export function strokeTrack(
  ctx: CanvasRenderingContext2D,
  track: TrackView | null | undefined,
  live: { x: number; z: number } | null,
  P: (x: number, z: number) => [number, number],
  style: TrackStyle,
): boolean {
  if (!track || track.segments.length === 0) return false;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  // 길이 0.1 px의 짧은 선에 둥근 끝을 달아 동그란 점으로 만든다
  ctx.setLineDash([0.1, style.gap]);
  ctx.beginPath();
  for (const seg of track.segments) {
    for (let i = 0; i < seg.length; i++) {
      const [x, y] = P(seg[i].x, seg[i].z);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  if (live && track.tail) {
    const [x, y] = P(live.x, live.z);
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
  return true;
}
