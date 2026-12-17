/**
 * 알림·경고 묶음(#msgs)의 자리. 물때 카드(#tide)와 오른쪽 위 단추(#tools) 사이가 240 px 이상일 때만
 * 위쪽 가운데에 두고, 그보다 좁으면(폰 세로, 좁은 태블릿·창, 가로 폰 등) 물때 카드 바로 아래로 내린다.
 */
export function computeMsgsLayout(
  w: number,
  tide: { top: number; right: number; bottom: number },
  tools: { left: number; bottom?: number },
): { top: number; width: number } {
  const avail = 2 * (Math.min(w / 2 - tide.right, tools.left - w / 2) - 12);
  if (w < 620 || avail < 240) {
    return {
      top: Math.round(Math.max(tide.bottom, tools.bottom ?? 0) + 8),
      width: Math.round(Math.min(460, Math.max(200, w - 24))),
    };
  }
  return {
    top: Math.round(tide.top),
    width: Math.round(Math.min(460, avail)),
  };
}

export function layoutMsgs(): void {
  const m = document.getElementById('msgs');
  const tide = document.getElementById('tide');
  const tools = document.getElementById('tools');
  if (!m || !tide || !tools) return;
  const r = computeMsgsLayout(innerWidth, tide.getBoundingClientRect(), tools.getBoundingClientRect());
  m.style.top = `${r.top}px`;
  m.style.width = `${r.width}px`;
}

/** 물때 카드(#tide)와 도구 모음(#tools) 크기가 바뀔 때마다 #msgs 자리를 다시 맞춘다. */
export function watchMsgsLayout(): () => void {
  if (typeof ResizeObserver === 'undefined' || typeof document === 'undefined') return () => undefined;
  const tide = document.getElementById('tide');
  const tools = document.getElementById('tools');
  if (!tide && !tools) return () => undefined;
  const ro = new ResizeObserver(() => layoutMsgs());
  if (tide) ro.observe(tide);
  if (tools) ro.observe(tools);
  return () => ro.disconnect();
}
