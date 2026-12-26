import type { PerspectiveCamera } from 'three';
import type { GameClock } from '../play/clock';
import type { PlaySession } from '../play/session';
import { level, rate, type TideModel } from '../tide/model';
import { describeReading, phaseAt } from '../tide/reading';
import { RestPanel } from '../ui/rest-panel';
import {FOG_T} from '../ui/texts';
import { REST_T } from '../ui/texts';
import type { Berth } from '../world/pier-plan';
import { bearingDir } from '../world/places';
import { boatReading, confirmedTarget, restMenu, restPlan, RestScene, type RestKind, type RestMenu, type RestSeat } from './rest';
import type { LoopSpots } from './spots';

interface RestDependencies {
  clock: GameClock;
  model: TideModel;
  crest: number;
  spots: LoopSpots;
  /** Compare the proposed framing only in the explicit rest preview. */
  previewFov?: boolean;
  play: () => PlaySession | undefined;
  seat: () => RestSeat | null;
  distance: (seat: RestSeat, berth: Berth) => number | null;
  ground: (x: number, z: number) => number;
  syncLocks: () => void;
  toast: (message: string) => void;
  tone: () => void;
  release: () => void;
  onEnd: () => void;
  /** No new wait option while practice fog is disabled or already cleared. */
  fogClearTarget?: () => number | null;
  /** Capture the generation before time advances. Cancelling must not grant the experience. */
  captureCompletion?: () => () => void;
}

export class RestController {
  private readonly panel: RestPanel;
  private current: RestSeat | null = null;
  private menu: RestMenu | null = null;
  private running: { onComplete?: () => void; scene: RestScene; kind: RestKind; berth: Berth | null } | null = null;
  private original: { camera: PerspectiveCamera; fov: number } | null = null;

  constructor(private readonly d: RestDependencies) {
    this.panel = new RestPanel(d.clock, kind => this.confirm(kind), () => this.cancel());
    window.addEventListener('keydown', this.escape, true);
  }
  get isOpen(): boolean { return this.menu !== null; }
  get active(): boolean { return this.running !== null; }

  private readonly escape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || (!this.active && !this.isOpen)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.cancel();
  };

  private validPlayer(): PlaySession | undefined {
    const p = this.d.play(), seat = this.current;
    if (!p || !seat || seat !== this.d.seat() || p.mode !== 'walk' || p.warnOn || p.missedOpen ||
        p.walkSupport.kind !== 'ground' || !Number.isFinite(this.d.ground(p.pl.x, p.pl.z))) return;
    const { seats, eyes } = this.d.spots;
    const center = seats[seat];
    if (!center.valid || !eyes[seat].valid || Math.hypot(center.x - p.pl.x, center.z - p.pl.z) > 5 ||
        !(Math.abs(center.y - p.walkSupport.y) <= 1.3)) return;
    return p;
  }

  private walkDistance(p: PlaySession, seat: RestSeat, berth: Berth): number | null {
    const distance = this.d.distance(seat, berth);
    if (distance === null) return null;
    const center = this.d.spots.seats[seat];
    const dx = center.x - p.pl.x, dz = center.z - p.pl.z;
    const connector = Math.hypot(dx, dz);
    // A player can sit several metres off the surveyed route. Only count a dry link to it.
    const steps = Math.max(1, Math.ceil(connector / .25));
    const high = this.d.model.terms.reduce((h,c) => h + Math.abs(c.amp), this.d.model.z0);
    for (let i = 0; i <= steps; i++) {
      const y = this.d.ground(p.pl.x + dx * i / steps, p.pl.z + dz * i / steps);
      if (!Number.isFinite(y) || y <= high + .1) return null;
    }
    return distance + connector;
  }

  private forecast(p: PlaySession): RestMenu {
    const { clock, model, crest } = this.d;
    const berth = p.mooring?.berth ?? null;
    const meters = berth?.pierId === 'ijak-pier' && this.current ? this.walkDistance(p, this.current, berth) : null;
    return restMenu({clock, model, crest, berth, meters, clear:(b,y) => p.clearDeparture(b,y), fogClearTarget: this.d.fogClearTarget?.()});
  }

  private describe() {
    const { clock, model, crest } = this.d;
    const v = rate(model, clock.t);
    return describeReading(clock.clockText(), phaseAt(level(model, clock.t), v, crest), v);
  }

  open(): boolean {
    if (this.isOpen || this.active || this.d.clock.skipping || document.hidden) return false;
    this.current = this.d.seat();
    const p = this.validPlayer();
    if (!p || p.uiLock) { this.current = null; return false; }
    this.menu = this.forecast(p);
    this.d.release();
    this.panel.show(this.menu, this.describe().now);
    this.d.syncLocks();
    return true;
  }

  private confirm(kind: RestKind): void {
    if (!this.menu || this.active) return;
    const p = this.validPlayer(), { clock, model } = this.d;
    if (!p || clock.skipping || document.hidden) { this.cancel(); return; }
    const fresh = this.forecast(p);
    const target = confirmedTarget(this.menu, fresh, kind);
    const plan = target === null ? null : restPlan(model, clock.t, target, kind);
    if (!plan) {
      this.menu = fresh;
      this.panel.show(fresh, this.describe().now);
      return;
    }
    // Relinquish only this panel's lock. Other owners still veto through trySkip.
    this.menu = null;
    this.panel.closeMenu();
    this.d.syncLocks();
    if (p !== this.validPlayer() || p.uiLock || clock.skipping) {
      this.finish(false);
      this.d.toast(REST_T.changed);
      return;
    }
    if (!p.trySkip(plan.target)) { this.finish(false); return; }
    this.d.release();
    this.running = { onComplete: this.d.captureCompletion?.(), scene: new RestScene(clock, plan), kind, berth: fresh.berth };
    this.d.syncLocks();
    this.panel.frame(this.describe().direction, 0, null);
  }

  advance(dt: number): void {
    if (!this.running || document.hidden) return;
    if (!this.validPlayer()) { this.cancel(); return; }
    const { scene } = this.running;
    scene.advance(dt);
    if (scene.done) this.finish(true);
    else this.panel.frame(this.describe().direction, scene.opacity, scene.cycles);
  }

  applyCamera(camera: PerspectiveCamera, calm: boolean): boolean {
    if (!this.running || !this.current) return false;
    if (!this.original) this.original = { camera, fov: camera.fov };
    const eye = this.d.spots.eyes[this.current];
    const plaza = this.current === 'plaza', landscape = camera.aspect > 1;
    const yaw = plaza ? 11 : landscape ? 196 : calm ? 200 : 184 + 22 * this.running.scene.progress;
    const pitch = (plaza ? 11 : 2.5) * Math.PI / 180;
    const [dx, dz] = bearingDir(yaw);
    const fov = landscape && this.d.previewFov ? 40 : 55;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.position.set(eye.x, eye.y + 1.25, eye.z);
    camera.lookAt(eye.x + dx * Math.cos(pitch), camera.position.y - Math.sin(pitch), eye.z + dz * Math.cos(pitch));
    return true;
  }

  cancel(): void {
    if (this.active || this.isOpen) this.finish(false);
  }

  private finish(completed: boolean): void {
    const running = this.running;
    if (!completed) running?.scene.cancel();
    this.running = null;
    this.menu = null;
    this.current = null;
    if (this.original) {
      const { camera, fov } = this.original;
      camera.fov = fov;
      camera.updateProjectionMatrix();
      this.original = null;
    }
    this.d.release();
    this.d.syncLocks();
    this.panel.hide();
    if (!running) return;
    this.d.onEnd();
    if (!completed) return;
    if (running.kind === 'board') {
      const p = this.d.play(), { berth } = running;
      const water = level(this.d.model, this.d.clock.t);
      if (!p || !berth || berth !== p.mooring?.berth ||
          boatReading(berth, water, false, (b,y) => p.clearDeparture(b,y)) !== 'ready') {
        this.d.toast(REST_T.changed);
        return;
      }
    }
    running.onComplete?.();
    this.d.toast(running.kind === 'fog' ? FOG_T.cleared : REST_T.finished[running.kind]);
    try { this.d.tone(); } catch { /* optional audio */ }
  }

  dispose(): void {
    this.cancel();
    window.removeEventListener('keydown', this.escape, true);
    this.panel.dispose();
  }
}
