/** Fictional, self-contained exercise. No reads or writes to the live game session. */
import {
  createTrainingState, getTrainingConfig, stepTraining, trainingAction,
  trainingActionLabel, trainingCanAction, trainingDepart, type TrainingId, type TrainingInput,
} from './training';
import { TrainingScene } from './scene';
import { GIMPO_TRAINING_UI_T as T } from '../ui/texts';
import './training-ui.css';

type Direction = 'forward' | 'back' | 'left' | 'right' | 'brake';
const keys: Readonly<Record<string, Direction>> = {
  ArrowUp: 'forward', KeyW: 'forward',
  ArrowDown: 'back', KeyS: 'back',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyX: 'brake',
};
const labels: Readonly<Record<Direction, string>> = T.directions;

let active: { close: () => void } | null = null;
let nextId = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', content = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (css) node.className = css;
  if (content) node.textContent = content;
  return node;
}

function button(label: string, css = ''): HTMLButtonElement {
  const b = el('button', css, label);
  b.type = 'button';
  return b;
}

export function isGimpoTrainingOpen(): boolean { return active !== null; }
export function closeGimpoTraining(): void { active?.close(); }

/** The observation card remains open (and keeps its paused clock) throughout the exercise. */
export function openGimpoTraining(id: TrainingId, trigger: HTMLElement): void {
  if (!trigger.isConnected || active) return;
  const config = getTrainingConfig(id);
  if (!config) return;
  const state = createTrainingState(config);
  const serial = ++nextId;
  const modal = el('dialog', 'gimpo-training');
  modal.id = 'gimpoTraining';
  modal.dataset.trainingId = id;
  modal.setAttribute('aria-labelledby', `gt-title-${serial}`);
  modal.setAttribute('aria-describedby', `gt-notice-${serial}`);
  const header = el('header', 'gt-header');
  const titleGroup = el('div', 'gt-heading');
  const badge = el('span', 'gt-badge', T.badge);
  const title = el('h2', '', config.title);
  title.id = `gt-title-${serial}`;
  const disclaimer = el('p', 'gt-disclaimer', T.disclaimer);
  disclaimer.id = `gt-notice-${serial}`;
  titleGroup.append(badge, title, disclaimer);
  const close = button(T.close, 'gt-close');
  close.dataset.trainingClose = '';
  close.setAttribute('aria-label', T.closeLabel);
  header.append(titleGroup, close);

  const workspace = el('div', 'gt-workspace');
  const stage = el('div', 'gt-stage');
  const viewport = el('div', 'gt-viewport');
  viewport.dataset.trainingViewport = '';
  viewport.setAttribute('aria-label', T.viewport);
  const stageHud = el('div', 'gt-stage-hud');
  const modeTag = el('span', 'gt-mode');
  const metrics = el('span', 'gt-metrics');
  stageHud.append(modeTag, metrics);
  const fallback = el('div', 'gt-fallback');
  fallback.hidden = true;
  fallback.setAttribute('role', 'alert');
  stage.append(viewport, stageHud, fallback);

  const panel = el('section', 'gt-panel');
  panel.setAttribute('aria-label', T.panel);
  const instructions = el('p', 'gt-guide');
  const status = el('p', 'gt-status');
  status.dataset.trainingStatus = '';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  const dpad = el('div', 'gt-dpad');
  dpad.setAttribute('role', 'group');
  dpad.setAttribute('aria-label', T.pad);
  const buttons = new Map<Direction, HTMLButtonElement>();
  const makeDirection = (direction: Direction, icon: string) => {
    const b = button('', `gt-direction gt-${direction}`);
    const mark = el('span', 'gt-direction-mark', icon);
    mark.setAttribute('aria-hidden', 'true');
    b.append(mark, el('span', 'gt-direction-label', labels[direction]));
    b.dataset.trainingControl = direction;
    b.setAttribute('aria-label', labels[direction]);
    buttons.set(direction, b);
    dpad.append(b);
    return b;
  };
  makeDirection('forward', '↑');
  makeDirection('left', '←');
  makeDirection('brake', '■');
  makeDirection('right', '→');
  makeDirection('back', '↓');

  const actions = el('div', 'gt-actions');
  const action = button('', 'gt-action');
  action.dataset.trainingAction = '';
  const depart = button(T.depart, 'gt-depart');
  depart.dataset.trainingDepart = '';
  depart.hidden = true;
  actions.append(action, depart);
  const tips = el('p', 'gt-keytips', T.keyTips);
  panel.append(instructions, dpad, actions, status, tips);
  workspace.append(stage, panel);
  modal.append(header, workspace);
  document.body.append(modal);

  let scene: TrainingScene | null = null;
  let observer: ResizeObserver | null = null;
  let cardObserver: MutationObserver | null = null;
  let raf = 0;
  let last = performance.now();
  let closed = false;
  let failed = false;
  const pressed = new Set<string>();
  const pointers = new Map<number, Direction>();
  const pulses = new Map<Direction, number>();
  const controller = new AbortController();
  const signal = controller.signal;

  function held(direction: Direction): boolean {
    return [...pressed].some(code => keys[code] === direction) ||
      [...pointers.values()].includes(direction) || (pulses.get(direction) ?? 0) > performance.now();
  }

  function input(): TrainingInput {
    const steer = Number(held('right')) - Number(held('left'));
    const throttle = Number(held('forward')) - Number(held('back'));
    const brake = held('brake');
    return { steer: brake ? 0 : steer, throttle: brake ? 0 : throttle, brake };
  }

  function clearInput(): void {
    pressed.clear();
    pointers.clear();
    pulses.clear();
    buttons.forEach(b => b.classList.remove('gt-held'));
  }

  function updateHud(): void {
    if (failed) return;
    if (modal.dataset.mode !== state.mode) modal.dataset.mode = state.mode;
    const boat = state.mode === 'boat';
    const walk = state.mode === 'walk';
    const mode = T.mode[state.mode];
    const distance =
      walk ? Math.hypot(state.walker.x - config!.dock.gangway.x, state.walker.z - config!.dock.gangway.z) :
        Math.hypot(state.boat.x - config!.dock.berth.x, state.boat.z - config!.dock.berth.z);
    if (modeTag.textContent !== mode) modeTag.textContent = mode;
    const viewDistance = Math.round(Math.hypot(state.walker.x - config!.viewpoint.x, state.walker.z - config!.viewpoint.z));
    const values = walk ? T.walkMetrics(Math.round(distance), state.visitedViewpoint ? T.viewDone : T.viewDistance(viewDistance)) :
      boat ? T.boatMetrics(Math.round(distance), Math.abs(state.boat.v).toFixed(1)) : T.mooredMetrics;
    if (metrics.textContent !== values) metrics.textContent = values;
    const guide = boat ? T.boatGuide :
      walk ? (state.visitedViewpoint ? T.returnGuide : T.walkGuide) :
        T.mooredGuide;
    if (instructions.textContent !== guide) instructions.textContent = guide;
    const nextLabel = trainingActionLabel(state);
    if (action.textContent !== nextLabel) action.textContent = nextLabel;
    // Keep the reason readable/clickable even when action is not yet possible.
    const ready = String(trainingCanAction(state, config!));
    if (action.dataset.ready !== ready) action.dataset.ready = ready;
    depart.hidden = state.mode !== 'moored';
    let dropFocus = false;
    buttons.forEach((b, dir) => {
      const nextDisabled = state.mode === 'moored';
      if (nextDisabled && document.activeElement === b) dropFocus = true;
      b.disabled = nextDisabled;
      b.classList.toggle('gt-held', !b.disabled && held(dir));
    });
    if (dropFocus) action.focus({ preventScroll: true });
    if (status.textContent !== state.notice) status.textContent = state.notice;
  }

  function act(): void {
    if (failed) return;
    clearInput();
    trainingAction(state, config!);
    updateHud();
  }
  function leaveBerth(): void {
    if (failed) return;
    clearInput();
    trainingDepart(state, config!);
    updateHud();
  }

  function finish(): void {
    if (closed) return;
    closed = true;
    clearInput();
    cancelAnimationFrame(raf);
    observer?.disconnect();
    cardObserver?.disconnect();
    controller.abort();
    try { scene?.dispose(); } catch { /* Ensure UI always closes. */ }
    scene = null;
    if (modal.open) modal.close();
    modal.remove();
    if (active?.close === finish) active = null;
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]')) trigger.focus({ preventScroll: true });
  }

  function showFailure(): void {
    if (closed || failed) return;
    failed = true;
    clearInput();
    cancelAnimationFrame(raf);
    observer?.disconnect();
    try { scene?.dispose(); } catch { /* keep open to show the error */ }
    scene = null;
    stageHud.hidden = true;
    fallback.hidden = false;
    fallback.textContent = T.error;
    instructions.textContent = T.errorGuide;
    status.textContent = '';
    panel.querySelectorAll<HTMLButtonElement>('button').forEach(b => { b.disabled = true; });
    close.focus({ preventScroll: true });
  }

  function frame(now: number): void {
    if (!trigger.isConnected || !modal.open) { finish(); return; }
    if (failed) return;
    const dt = Math.min(0.08, Math.max(0, (now - last) / 1000));
    last = now;
    if (!document.hidden) {
      try {
        stepTraining(state, config!, input(), dt);
        scene?.render(state, dt);
        updateHud();
      } catch {
        showFailure();
        return;
      }
    }
    raf = requestAnimationFrame(frame);
  }

  close.addEventListener('click', finish, { signal });
  action.addEventListener('click', act, { signal });
  depart.addEventListener('click', leaveBerth, { signal });
  // Window capture catches Escape, controls, and game shortcuts even if focus dropped inside the modal.
  const GAME_SHORTCUT_CODES = new Set(['KeyJ', 'KeyM', 'KeyC', 'KeyF', 'KeyV', 'KeyR', 'KeyB', 'KeyQ']);
  window.addEventListener('keydown', e => {
    if (!modal.open) return;
    if (e.code === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation(); finish(); return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (!failed && keys[e.code]) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (state.mode !== 'moored') pressed.add(e.code);
      return;
    }
    if (!failed && e.code === 'KeyE') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) act();
      return;
    }
    if (!failed && e.code === 'KeyQ' && state.mode === 'moored') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) leaveBerth();
      return;
    }
    if (GAME_SHORTCUT_CODES.has(e.code)) {
      if (e.code === 'KeyJ' || e.code === 'KeyM' || e.code === 'KeyC') e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, { signal, capture: true });
  window.addEventListener('keyup', e => {
    if (!modal.open) return;
    pressed.delete(e.code);
    if (keys[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, { signal, capture: true });
  modal.addEventListener('cancel', e => { e.preventDefault(); finish(); }, { signal });
  modal.addEventListener('close', finish, { signal });
  modal.addEventListener('keydown', e => { e.stopPropagation(); }, { signal });
  modal.addEventListener('keyup', e => { e.stopPropagation(); }, { signal });

  for (const [direction, b] of buttons) {
    b.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (b.disabled || failed) return;
      pointers.set(e.pointerId, direction);
      b.focus({ preventScroll: true });
      try { b.setPointerCapture(e.pointerId); } catch { /* window release below */ }
    }, { signal });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      b.addEventListener(event, e => { pointers.delete(e.pointerId); }, { signal });
    }
    b.addEventListener('click', e => {
      // Keyboard/screen-reader activation provides a short, bounded movement.
      if (e.detail === 0 && !b.disabled && !failed) pulses.set(direction, performance.now() + 380);
    }, { signal });
  }
  for (const e of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(e, event => { pointers.delete(event.pointerId); }, { signal, capture: true });
  }
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', () => {
    clearInput();
    last = performance.now();
  }, { signal });
  modal.addEventListener('focusout', e => {
    if (!(e.relatedTarget instanceof Node) || !modal.contains(e.relatedTarget)) clearInput();
  }, { signal });

  // Explicit focus restoration and native modal inerting keep all game controls isolated.
  active = { close: finish };
  try {
    modal.showModal();
    // If the WebGL context is lost, don't touch the background game's context.
    viewport.addEventListener('webglcontextlost', e => { e.preventDefault(); showFailure(); }, { signal, capture: true });
    close.focus({ preventScroll: true });
    // Catch card replacement immediately even if the RAF is paused (hidden tab/error).
    cardObserver = new MutationObserver(() => { if (!trigger.isConnected) finish(); });
    for (let n = trigger.parentElement; n; n = n.parentElement) cardObserver.observe(n, { childList: true });
    scene = new TrainingScene(viewport, config);
    scene.resize();
    observer = new ResizeObserver(() => {
      if (!scene || failed) return;
      try { scene.resize(); } catch { showFailure(); }
    });
    observer.observe(viewport);
    updateHud();
    scene.render(state, 0);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  } catch {
    if (modal.open) showFailure();
    else finish();
  }
}
