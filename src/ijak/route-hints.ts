import type { GameClock } from '../play/clock';
import type { PlaySession } from '../play/session';
import type { TideModel } from '../tide';
import type { PierSite } from '../world/pier-plan';
import type { SeaSelection } from '../ui/sea-map';
import { IJAK_CORE_T, ROUTE_T as T } from '../ui/texts';
import { forecastCopy } from '../ui/route-forecast';
import type { NavigatorId } from './action-order';
import '../ui/route-hints.css';

export type RouteHintId = keyof typeof T.directions;
type Voice = NavigatorId | 'guide';
export interface RouteDeps {
  play: PlaySession;
  model: TideModel;
  clock: GameClock;
  sites: readonly PierSite[];
  onRead(target: RouteHintId, speaker: Voice): void;
}

// All four descriptions are based on two-way in-game passages. Only the
// Daeijak/Soijak leg has measured short and long return examples.
export const directions: readonly { id: RouteHintId; checked: boolean }[] = [
  { id: 'soijak-pier', checked: true },
  { id: 'seungbong-pier', checked: true },
  { id: 'buoy-keunpulan', checked: true },
  { id: 'pul-deung', checked: true },
];

export function routeKey(s: SeaSelection | null): string | null {
  if (!s) return null;
  switch (s.kind) {
    case 'pier':
    case 'port': return s.id;
    case 'spot': return s.id === 'buoy-keunpulan' ? s.id : null;
    case 'label':
      if (s.id === 'daeijak') return 'ijak-pier';
      if (s.id === 'soijak' || s.id === 'seungbong') return s.id + '-pier';
      return s.id === 'pul-deung' ? s.id : null;
    case 'bar': return s.id === 'pul-deung' ? s.id : null;
    default: return null;
  }
}

/** Lifetime is one browsing session. No DOM state, coordinates or transcripts enter the journal. */
export class RouteHints {
  private readonly sources = new Map<RouteHintId, NavigatorId>();
  private box?: HTMLElement;
  private selection = '';
  private update?: () => void;
  private snapshot?: { t: number; comp: number; berth: unknown; skipping: boolean };
  readonly choices = directions.filter(h => h.checked).map(({id}) => ({ id, name: T.directions[id].name }));

  constructor(private readonly d: RouteDeps) {}

  clear(): void {
    this.sources.clear();
    this.removeCard();
  }

  /** Called only after the answer actually appears, never while browsing a list of destinations. */
  read(id: RouteHintId, voice: Voice): void {
    if (!this.choices.some(h => h.id === id)) return;
    if (voice !== 'guide' && this.sources.get(id) !== voice) {
      this.sources.set(id, voice);
      this.removeCard();
    }
    this.d.onRead(id, voice);
  }

  heard(id: RouteHintId): Voice { return this.sources.get(id) ?? 'guide'; }

  private removeCard(): void {
    this.box?.remove();
    this.box = undefined;
    this.selection = '';
    this.update = undefined;
    this.snapshot = undefined;
  }

  /** Refresh the snapshot only after an explicit request or a discontinuity, never on every tide tick. */
  refresh(s: SeaSelection | null): void {
    const key = routeKey(s);
    if (!s || !key) {
      if (this.box) this.removeCard();
      return;
    }
    const { clock, play, sites } = this.d;
    const identity = s.kind + '/' + s.id;
    if (this.selection === identity && this.box?.isConnected) {
      const last = this.snapshot;
      if (last && (clock.skipping !== last.skipping || clock.comp !== last.comp ||
        (play.mooring?.berth ?? play.mode) !== last.berth || clock.t < last.t ||
        (!clock.skipping && clock.t - last.t > .25))) this.update?.();
      // Compare elapsed time against the last frame, not the age of the displayed reading.
      if (this.snapshot) this.snapshot.t = clock.t;
      return;
    }
    this.removeCard();
    const info = document.getElementById('mapInfo');
    const actions = info?.querySelector(':scope > .chart-card-actions');
    if (!info || !actions) return; // Ambiguous markers, pin editors and hidden cards don't expose buttons.
    const id = this.choices.find(h => h.id === key)?.id;
    const site = sites.find(p => p.id === key);
    if (!id && !site) return;
    const section = document.createElement('section');
    section.id = 'sailing-route';
    section.setAttribute('aria-label', T.routeCard);
    const controls = document.createElement('div');
    controls.className = 'route-controls';
    section.append(controls);
    // Keep the reading in the card's own scroll area, below the sticky close button.
    const reveal = (reading: HTMLElement) => {
      const panel = info.closest<HTMLElement>('.chart-detail');
      if (!panel) return;
      const offset = reading.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      if (offset > panel.clientHeight - 100) panel.scrollTop += offset - 62;
    };
    const addButton = (key: string, label: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = key;
      b.className = 'btn';
      b.textContent = label;
      b.setAttribute('aria-expanded','false');
      controls.append(b);
      return b;
    };
    if (id) {
      const voice = this.heard(id);
      const b = addButton('route-read', voice === 'guide' ? T.guide : T.heard);
      const line = document.createElement('p');
      line.hidden = true;
      line.id = 'route-words';
      b.setAttribute('aria-controls',line.id);
      b.onclick = () => {
        if (this.box !== section || !section.isConnected) return;
        line.hidden = !line.hidden;
        b.setAttribute('aria-expanded',String(!line.hidden));
        if (line.hidden) return;
        const words = T.directions[id][voice];
        line.textContent = voice === 'guide' ? words : T.attribution(IJAK_CORE_T[voice], words);
        this.read(id, voice);
        reveal(line);
      };
      section.append(line);
    }
    if (site) {
      const b = addButton('route-forecast', T.forecast);
      const result = document.createElement('div');
      result.id = 'route-times';
      result.hidden = true;
      b.setAttribute('aria-controls',result.id);
      this.update = () => {
        if (this.box !== section || !section.isConnected) return;
        this.snapshot = { t: clock.t, comp: clock.comp, berth: play.mooring?.berth ?? play.mode, skipping:clock.skipping };
        b.textContent = T.update;
        b.setAttribute('aria-expanded','true');
        result.hidden = false;
        const lines = forecastCopy(this.d, site);
        result.replaceChildren(...lines.map(({label, text}) => {
          const line = document.createElement('p');
          if (label) {
            const title = document.createElement('strong');
            title.textContent = label;
            line.append(title);
          }
          line.append(text);
          return line;
        }));
      };
      b.onclick = () => {
        this.update?.();
        reveal(result);
      };
      section.append(result);
    }
    this.selection = identity;
    this.box = section;
    info.insertBefore(section, actions);
  }
}
