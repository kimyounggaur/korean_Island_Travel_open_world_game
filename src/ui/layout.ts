/**
 * 알림·경고 묶음(#msgs)의 자리. 폰 세로 화면(폭 620 미만)에서는 물때 카드 바로 아래,
 * 넓은 화면에서는 물때 카드와 오른쪽 위 단추 사이 가운데에 둔다(0단계 시안에서 고친 방식).
 */
export function layoutMsgs(): void {
  const m = document.getElementById('msgs');
  const tide = document.getElementById('tide');
  const tools = document.getElementById('tools');
  if (!m || !tide || !tools) return;
  const t = tide.getBoundingClientRect();
  const tl = tools.getBoundingClientRect();
  const w = innerWidth;
  if (w < 620) {
    m.style.top = Math.round(t.bottom + 8) + 'px';
    m.style.width = w - 24 + 'px';
  } else {
    const half = Math.min(w / 2 - t.right, tl.left - w / 2) - 12;
    m.style.top = Math.round(t.top) + 'px';
    m.style.width = Math.round(Math.min(460, Math.max(240, 2 * half))) + 'px';
  }
}
