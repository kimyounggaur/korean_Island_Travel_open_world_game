/**
 * 알림·경고 묶음(#msgs)의 자리, 그리고 작은 해도(#miniMap)의 세로 자리.
 * #msgs는 물때 카드(#tide)와 오른쪽 위 단추(#tools) 사이가 240 px 이상일 때만 위쪽 가운데에 두고,
 * 그보다 좁으면(폰 세로, 좁은 태블릿·창, 가로 폰 등) 물때 카드와 단추 줄 중 더 아래쪽 바로 아래로 내린다.
 * 작은 해도가 켜져 있으면 #msgs는 작은 해도와도 겹치지 않는다: 위쪽 가운데에서는 작은 해도의 왼쪽 가장자리를 넘지 않고,
 * 물때 카드 아래로 내릴 때 작은 해도와 가로로 겹치면 작은 해도 바로 아래로 더 내린다. 작은 해도가 없으면 예전과 똑같다.
 */

/** 화면 위의 네모(getBoundingClientRect의 일부) */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A short landscape screen needs the borrowed compass alongside the
 * tool buttons. Put a button-width gap between the tide card and the tools. */
export function landscapeCompassPosition(w: number, h: number, tide: Box, tools: Box, size: number): { left: number; top: number } | null {
  if (h > 480 || w < 480 || w < h) return null;
  const left = tools.left - size - 8;
  return left >= tide.right + 8 ? { left: Math.round(left), top: Math.round(tools.top) } : null;
}

export function computeMsgsLayout(
  w: number,
  tide: { top: number; right: number; bottom: number },
  tools: { left: number; bottom?: number },
  mini: Box | null = null,
): { top: number; width: number } {
  const stop = mini ? Math.min(tools.left, mini.left) : tools.left;
  const avail = 2 * (Math.min(w / 2 - tide.right, stop - w / 2) - 12);
  if (w < 620 || avail < 240) {
    const width = Math.round(Math.min(460, Math.max(200, w - 24)));
    let top = Math.round(Math.max(tide.bottom, tools.bottom ?? 0) + 8);
    if (mini) {
      const left = w / 2 - width / 2;
      const right = w / 2 + width / 2;
      if (left < mini.right && right > mini.left && top < mini.bottom + 8) top = Math.round(mini.bottom + 8);
    }
    return { top, width };
  }
  return {
    top: Math.round(tide.top),
    width: Math.round(Math.min(460, avail)),
  };
}

export interface ObservationLayout { left: number; top: number; width: number; maxHeight: number }

/** The observation diagram's old fixed 86px position covered the changing tide
 * card (including its tide-skip buttons and new route strip). Find an unobstructed
 * vertical interval at one of the HUD edges instead. A short landscape screen
 * naturally chooses the space beside the tide card rather than beneath it. */
export function computeObservationLayout(w: number, h: number, tide: Box, obstacles: readonly Box[]): ObservationLayout {
  const gap = 8;
  const left = Math.max(gap, Math.ceil(tide.left));
  const right = Math.max(left + 1, w - left);
  const top = Math.max(gap, Math.ceil(tide.top));
  const bottom = Math.max(top + 1, h - gap);
  const minWidth = Math.min(144, right - left);
  const width = Math.round(Math.min(h <= 480 ? 176 : 288, Math.max(minWidth, w * .2), right - left));
  const desiredHeight = Math.ceil(width * .75 + 150);
  const blocks = [tide, ...obstacles];
  const xPositions = [...new Set([left, ...blocks.flatMap(b => [Math.ceil(b.right + gap), Math.floor(b.left - gap - width)])])]
    .filter(x => x >= left && x + width <= right).sort((a,b)=>a-b);
  const slots: ObservationLayout[] = [];
  for (const x of xPositions) {
    let cursor = top;
    const column = blocks.filter(b => x < b.right + gap && x + width > b.left - gap)
      .sort((a,b)=>a.top-b.top);
    for (const b of column) {
      const end = Math.min(bottom, Math.floor(b.top-gap));
      if (end > cursor) slots.push({left:x,top:cursor,width,maxHeight:end-cursor});
      cursor = Math.max(cursor, Math.ceil(b.bottom + gap));
    }
    if (bottom > cursor) slots.push({left:x,top:cursor,width,maxHeight:bottom-cursor});
  }
  slots.sort((a,b)=>Math.min(desiredHeight,b.maxHeight)-Math.min(desiredHeight,a.maxHeight) || a.left-b.left || a.top-b.top);
  // In a physically constrained window, keep the critical tide buttons clear.
  // The observation area is independently scrollable, never a screen-sized trap.
  const below = Math.min(bottom, Math.ceil(tide.bottom + gap));
  return slots[0] ?? {left,top:below,width,maxHeight:Math.max(1,bottom-below)};
}

function visibleBox(el: HTMLElement | null): Box | null {
  if (!el || el.hidden) return null;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}

function layoutObservation(tide: HTMLElement): void {
  const panel = document.querySelector<HTMLElement>('.dj-observe');
  if (!panel || panel.hidden) return;
  const tideBox = visibleBox(tide);
  if (!tideBox) return;
  const ids = ['tools','miniMap','pierHud','stick','helm','acts','keys','perf'];
  // Toast / warning occupy their reserved space only while displayed.
  for (const id of ['toast','warn']) if (document.getElementById(id)?.classList.contains('on')) ids.push(id);
  const blocks = ids.map(id=>visibleBox(document.getElementById(id))).filter((b): b is Box=>b!==null);
  const layout = computeObservationLayout(innerWidth,innerHeight,tideBox,blocks);
  const vars = {'--observe-left':layout.left,'--observe-top':layout.top,'--observe-width':layout.width,'--observe-height':layout.maxHeight};
  for (const [name,value] of Object.entries(vars)) {
    const next = `${value}px`;
    if (panel.style.getPropertyValue(name) !== next) panel.style.setProperty(name,next);
  }
}

export function layoutMsgs(): void {
  const m = document.getElementById('msgs');
  const tide = document.getElementById('tide');
  const tools = document.getElementById('tools');
  if (!m || !tide || !tools) return;
  const toolsBox = tools.getBoundingClientRect();
  const tideBox = tide.getBoundingClientRect();
  // 작은 해도는 오른쪽 위 단추 줄 바로 아래(8 px). 단추 줄이 한 줄이든 2×2든 따라간다
  const mini = document.getElementById('miniMap');
  let miniBox: Box | null = null;
  if (mini && !mini.hidden) {
    const pos = mini.hasAttribute('data-compass') ? landscapeCompassPosition(innerWidth, innerHeight, tideBox, toolsBox, mini.offsetWidth) : null;
    mini.style.left = pos ? `${pos.left}px` : '';
    mini.style.right = pos ? 'auto' : '';
    mini.style.top = `${pos ? pos.top : Math.round(toolsBox.bottom + 8)}px`;
    const r = mini.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) miniBox = r;
  }
  const r = computeMsgsLayout(innerWidth, tideBox, toolsBox, miniBox);
  m.style.top = `${r.top}px`;
  m.style.width = `${r.width}px`;
  layoutObservation(tide);
}

/** 물때 카드(#tide)·도구 모음(#tools)·작은 해도(#miniMap) 크기가 바뀔 때마다 #msgs 자리를 다시 맞춘다. */
export function watchMsgsLayout(): () => void {
  if (typeof ResizeObserver === 'undefined' || typeof document === 'undefined') return () => undefined;
  const els = ['tide', 'tools', 'miniMap'].map((id) => document.getElementById(id)).filter((e): e is HTMLElement => e !== null);
  if (els.length === 0) return () => undefined;
  const panel = document.querySelector<HTMLElement>('.dj-observe');
  let frame = 0;
  const queue = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; layoutMsgs(); });
  };
  const ro = new ResizeObserver(() => panel ? queue() : layoutMsgs());
  for (const e of els) ro.observe(e);
  // Other seas retain their existing observer. Only the sea with the observation
  // panel needs to react to the lower controls and transient notices as well.
  let mo: MutationObserver | undefined;
  if (panel) {
    const extra = [panel, ...['pierHud','stick','helm','acts','keys','perf','toast','warn'].map(id=>document.getElementById(id))]
      .filter((e): e is HTMLElement => e !== null);
    for (const el of extra) ro.observe(el);
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(queue);
      // Opacity-only notice changes may not resize their boxes.
      for (const el of ['toast','warn'].map(id=>document.getElementById(id))) {
        if (el) mo.observe(el,{attributes:true,attributeFilter:['hidden','class']});
      }
    }
  }
  return () => { ro.disconnect(); mo?.disconnect(); if(frame) cancelAnimationFrame(frame); };
}
