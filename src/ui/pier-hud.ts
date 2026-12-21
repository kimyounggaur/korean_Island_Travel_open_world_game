/**
 * 선착장 접근·계류 안내를 그린다. 판정은 세션에 맡기며, 이 UI는 배나 시계를 직접 바꾸지 않는다.
 */
import { PIER_T as T, SAILING_T } from './texts';

export type PierReason = 'approach' | 'ready' | 'slow' | 'align' | 'shallow' | 'height' | 'blocked' | 'noPath' | 'wait' | 'locked';

export interface PierHudView {
  name: string;
  side: -1 | 1;
  mode: 'boat' | 'walk';
  reason: PierReason;
  /** 정박 지점의 선체 최소 수심 및 상판과 갑판의 높이 차 */
  depth: number | null;
  gap: number | null;
  showGap?: boolean;
  ready: boolean;
  ladder?: boolean;
  /** 계류 중에만 나타나는 실제 사다리 발 위치까지의 거리 */
  distance?: number;
  windowText?: string;
  canWait?: boolean;
  canRecover?: boolean;
  canInfo?: boolean;
}

export interface PierHudStatus {
  icon: string;
  tone: 'ready' | 'caution' | 'blocked' | 'neutral';
  message: string;
}

export const sideName = (side: -1 | 1): string => side === -1 ? T.left : T.right;
export const pierDepthText = (v: number | null): string => v === null || !Number.isFinite(v) ? T.unknown : `${Math.abs(v) < 0.05 ? '0.0' : v.toFixed(1)} m`;

export function pierHudStatus(view: PierHudView): PierHudStatus {
  if (view.mode === 'walk' && view.ready && view.reason === 'ready') return { icon: '✓', tone: 'ready', message: T.sailing };
  if (view.reason === 'locked') return { icon: '◷', tone: 'neutral', message: T.locked };
  if (view.mode === 'walk' && (view.distance ?? 0) > 1.25) return { icon: '↗', tone: 'neutral', message: T.returnSame };
  if (view.mode === 'walk' && (view.reason === 'shallow' || view.reason === 'height' || view.reason === 'wait')) return { icon: '◷', tone: 'caution', message: T.returnWait };
  switch (view.reason) {
    case 'ready': return view.ready
      ? { icon: '✓', tone: 'ready', message: view.ladder ? T.readyLadder : T.ready }
      : view.mode === 'walk'
        ? { icon: '↗', tone: 'neutral', message: T.returnSame }
        : { icon: '⚓', tone: 'neutral', message: T.approach(sideName(view.side)) };
    case 'approach': return { icon: '⚓', tone: 'neutral', message: T.approach(sideName(view.side)) };
    case 'slow': return { icon: '↓', tone: 'caution', message: T.slow };
    case 'align': return { icon: '↻', tone: 'caution', message: T.align };
    case 'shallow': return { icon: '↓', tone: 'blocked', message: T.shallow };
    case 'height': return { icon: '↕', tone: 'caution', message: T.height };
    case 'blocked': return { icon: '!', tone: 'blocked', message: T.blocked };
    case 'noPath': return { icon: '×', tone: 'neutral', message: T.noPath };
    case 'wait': return { icon: '◷', tone: 'caution', message: T.wait };
  }
}

const setText = (el: HTMLElement, value: string): void => {
  if (el.textContent !== value) el.textContent = value;
};
const btn = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;
const node = (id: string): HTMLElement => document.getElementById(id)!;

export class PierHud {
  private readonly root = node('pierHud');
  private readonly name = node('pierName');
  private readonly status = node('pierStatus');
  private readonly icon = node('pierIcon');
  private readonly metrics = node('pierMetrics');
  private readonly window = node('pierWindow');
  private readonly wait = btn('pierWait');
  private readonly recover = btn('pierRecover');
  private readonly info = btn('pierInfo');
  private readonly act = btn('act');
  onWait: () => void = () => {};
  onRecover: () => void = () => {};
  onInfo: () => void = () => {};

  constructor() {
    this.wait.addEventListener('click', () => this.onWait());
    this.recover.addEventListener('click', () => this.onRecover());
    this.info.addEventListener('click', () => this.onInfo());
  }

  render(view: PierHudView | null): void {
    this.root.hidden = !view;
    if (!view) {
      this.act.removeAttribute('aria-describedby');
      return;
    }
    const state = pierHudStatus(view);
    this.root.dataset.tone = state.tone;
    setText(this.name, `${view.name} · ${sideName(view.side)}`);
    setText(this.icon, state.icon);
    setText(this.status, state.message);
    // 수치만 바뀌어도 상태를 매번 낭독하지 않는다.
    const measure = view.mode === 'walk' && Number.isFinite(view.distance)
      ? T.distance(view.distance!)
      : T.depth(pierDepthText(view.depth));
    setText(this.metrics, view.showGap && view.mode === 'boat' && view.gap !== null && Number.isFinite(view.gap)
      ? measure + ' · ' + SAILING_T.deck(view.gap) : measure);
    this.window.hidden = !view.windowText;
    setText(this.window, view.windowText ?? '');
    this.wait.hidden = !view.canWait;
    this.recover.hidden = !view.canRecover;
    this.info.hidden = !view.canInfo;
    this.act.setAttribute('aria-describedby', 'pierStatus');
  }
}
