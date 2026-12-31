/**
 * 항해 한 구간에서 직접 확인한 사실만 모은다. 위치·시각·조작 기록은 저장하지 않는다.
 * 하선/승선은 반드시 PlaySession.doAct가 성공한 뒤에 호출한다.
 */
import type { DeedId, SeamanshipDelta } from '../journal/seamanship';
import { rate, springNeap, type TideModel } from '../tide/model';
import { PHASE_T } from '../ui/texts';
import { PIER, type XZ } from '../world/pier-plan';
import { berthHeightGap } from './berthing';
import { ROAD_NEAR, STAMP_AREA, type PlaySession } from './session';
import { TRACK } from './track';

const PIERS = new Set(['ijak-pier', 'soijak-pier', 'seungbong-pier']);
const VIEWPOINTS = new Set(['buoy-keunpulan', 'soijak-lookout', 'seungbong-beach']);
const BUOY_RADIUS = 14;
type Hint = 'doyun' | 'yeonok' | 'resident' | 'guide';
type Notes = NonNullable<SeamanshipDelta['notes']>;
interface Approach { pier: string; bounced: boolean; moved: boolean; lever: boolean }
interface Arrival { id: number; pier: string; night: boolean; velocity: number }
interface VoyageConfig {
  regionId: string | null;
  model: TideModel;
  size: number;
  bar?: XZ | null;
  road?: XZ | null;
  buoy?: XZ | null;
  generation: number;
}

function resident(hint?: Hint): { speaker?: string } | undefined {
  if (!hint || hint === 'guide') return undefined;
  return hint === 'resident' ? {} : { speaker: hint };
}

export class Voyage {
  private generation: number;
  private readonly local: boolean;
  private sequence = 1;
  private onBoat = true;
  private seamark = false;
  private from: string | null = null;
  private moved = false;
  private lastX = NaN;
  private lastZ = NaN;
  private revealed = false;
  private readonly hints = new Map<string, Hint>();
  private approach: Approach | null = null;
  private arrival: Arrival | null = null;
  private question = false;
  private beach = false;
  private reachedTop = false;
  private areas = 0;
  private blockBar = false;
  private blockRoad = false;
  private blockBuoy = false;
  private buoyEntry = false;
  private buoyTime = 0;
  private buoyFound = false;
  private readonly cycles = new Set<'spring' | 'neap'>();

  /** 물표만 켠 판은 저장 콜백 없이도 소이작 도착 질문을 사용할 수 있다. */
  constructor(private readonly cfg: VoyageConfig, private readonly save?: (d: SeamanshipDelta) => void) {
    this.local = cfg.regionId === 'ijak';
    this.generation = cfg.generation;
  }

  get voyageId(): number { return this.sequence; }
  get soijakArrival(): boolean { return this.question; }

  takeSoijakQuestion(): boolean {
    const ask = this.question;
    this.question = false;
    return ask;
  }

  private endLeg(): void {
    this.sequence++;
    this.approach = null;
    this.arrival = null;
    this.from = null;
    this.moved = this.revealed = this.question = false;
    this.lastX = this.lastZ = NaN;
    this.buoyEntry = this.buoyFound = false;
    this.buoyTime = 0;
    this.beach = this.reachedTop = false;
  }

  /** 실제 항구 이동·복구·처음부터 다시 시작에만 사용. 취소한 이동을 끊지 않는다. */
  reset(): void {
    this.endLeg();
    this.hints.clear();
    this.areas = 0;
    this.onBoat = true;
  }

  /** 비우기 직후 구역 안에 남아 있는 동안 같은 관찰을 자동 재획득하지 않는다. */
  changeGeneration(generation: number, p: PlaySession): void {
    if (generation === this.generation || generation < 0 || !Number.isSafeInteger(generation)) return;
    this.generation = generation;
    this.cycles.clear();
    this.reset();
    this.onBoat = p.mode === 'boat';
    const areas = p.stampEvidence();
    this.blockBar = !!(areas & (STAMP_AREA.bar | STAMP_AREA.crest));
    this.blockRoad = !!(areas & STAMP_AREA.road);
    this.blockBuoy = this.atBuoy(p.at.x, p.at.z);
  }

  setSeamark(enabled: boolean): void {
    this.seamark = enabled;
    if (!enabled) {
      // 같은 항해에서 다시 켜도 처음 출발지를 되살리지 않는다.
      this.from = null;
      this.buoyEntry = false;
      this.pause();
    }
  }

  /** 승선 전에 들은 말은 다음 하선까지 유지한다. 여러 화자를 임의로 한 명에게 돌리지 않는다. */
  hint(target: string, speaker?: string | null): void {
    if (!this.local || (!PIERS.has(target) && target !== 'buoy-keunpulan' && target !== 'pul-deung')) return;
    const next = speaker === 'doyun' || speaker === 'yeonok' ? speaker : 'guide';
    const old = this.hints.get(target);
    if (!old || old === 'guide') this.hints.set(target, next);
    else if (next !== 'guide' && next !== old) this.hints.set(target, 'resident');
  }

  reveal(compared: boolean, close: boolean): void {
    if (!this.local || !this.seamark || !this.onBoat) return;
    this.revealed = true;
    if (compared) this.save?.({ generation: this.generation, deeds: ['nav.guess'], notes: close ? { near: true } : {} });
  }

  private crossNote(target: string): Notes {
    const hint = this.hints.get(target);
    const via = resident(hint);
    if (via) return { [this.revealed ? 'residentPosition' : 'resident']: { target, ...via } };
    if (hint === 'guide') return { [this.revealed ? 'guidePosition' : 'guide']: { target } };
    if (this.revealed) return { position: { target } };
    return this.hints.size ? { plain: { target } } : { solo: { target } };
  }

  board(beforePier: string | null): void {
    const returned = this.local && this.beach && this.reachedTop && beforePier === null;
    this.endLeg();
    this.onBoat = true;
    if (this.seamark && beforePier && PIERS.has(beforePier)) this.from = beforePier;
    if (returned) this.save?.({ generation: this.generation, deeds: ['tide.back'] });
  }

  /** 화면을 닫아도 접근 반동·출항·길 안내를 그대로 둔다. 머문 시간만 다시 잰다. */
  pause(): void { this.buoyTime = 0; }

  private atBuoy(x: number, z: number): boolean {
    const b = this.cfg.buoy;
    return !!b && Math.hypot(x - b.x, z - b.z) <= BUOY_RADIUS;
  }

  private visitBuoy(p: PlaySession, dt: number, direct: boolean): void {
    if (!this.atBuoy(p.boat.x, p.boat.z)) {
      this.blockBuoy = this.buoyEntry = false;
      this.pause();
      return;
    }
    if (!this.seamark || this.blockBuoy || this.buoyFound) return;
    if (direct) this.buoyEntry = true;
    if (!this.buoyEntry) return;
    this.buoyTime += dt;
    if (this.buoyTime + 1e-9 < .4) return;
    this.buoyFound = true;
    const help = resident(this.hints.get('buoy-keunpulan'));
    this.save?.({ generation: this.generation, deeds: ['nav.buoy'], notes: help ? { buoy: help } : {} });
  }

  private observe(p: PlaySession): void {
    if (this.blockBar && p.barDist() >= this.cfg.size * .32) this.blockBar = false;
    if (this.blockRoad && p.roadDist() >= this.cfg.size * ROAD_NEAR) this.blockRoad = false;
    const areas = p.stampEvidence();
    const entered = areas & ~this.areas;
    this.areas = areas;
    if (!entered) return;
    if (this.beach && !this.blockBar && (entered & STAMP_AREA.crest)) this.reachedTop = true;
    const deeds: DeedId[] = [];
    const notes: Notes = {};
    if (!this.blockBar && (entered & STAMP_AREA.bar)) {
      deeds.push('tide.bar');
      const help = resident(this.hints.get('pul-deung'));
      if (help) notes.bar = help;
    }
    if (!this.blockRoad && (entered & STAMP_AREA.road)) deeds.push('tide.road');
    if (deeds.length) this.save?.({ generation: this.generation, deeds, notes });
  }

  private observeCycle(t: number): void {
    if (this.cycles.size === 2 || !Number.isFinite(t)) return;
    const name = springNeap(this.cfg.model, t)?.name;
    const cycle = name === PHASE_T.spring ? 'spring' : name === PHASE_T.neap ? 'neap' : null;
    if (!cycle || this.cycles.has(cycle)) return;
    this.cycles.add(cycle);
    this.save?.({ generation: this.generation, facts: { cycles: [cycle] } });
  }

  /** 계산 사이에 배가 재배치된 경우도 항적과 같은 경계에서 끊는다. */
  private checkRelocation(x: number, z: number): void {
    if (Math.hypot(this.lastX - x, this.lastZ - z) > TRACK.jump) this.reset();
  }

  /** p.update 직후 한 번씩 실행한다. 반동은 화면 갱신 내 여러 물리 계산 중 한 번이라도 있으면 유지한다. */
  sample(p: PlaySession, dt: number, t: number, prevX: number, prevZ: number,
    throttle: number, lever: boolean, blocked = false): void {
    if (!this.local) return;
    if (p.missedOpen) {
      this.reachedTop = false;
      this.pause();
      return;
    }
    const active = !blocked && !p.uiLock && !p.restActive && !p.transferring && dt > 0 && dt <= .25;
    if (!active) this.pause();
    if (p.mode === 'boat') {
      this.checkRelocation(prevX, prevZ);
      const distance = Math.hypot(p.boat.x - prevX, p.boat.z - prevZ);
      if (!Number.isFinite(distance) || distance > TRACK.jump) {
        this.reset();
        return;
      }
      this.lastX = p.boat.x;
      this.lastZ = p.boat.z;
      const direct = active && !p.boat.push && distance > 0 && Number.isFinite(throttle) && throttle !== 0;
      if (direct) this.moved = true;
      if (!this.save) return;
      const pier = p.approachAssessment()?.berth.pierId;
      if (!pier || !PIERS.has(pier)) this.approach = null;
      else {
        if (this.approach?.pier !== pier) this.approach = { pier, bounced: false, moved: false, lever: false };
        this.approach.bounced ||= p.lastApproachSpeed !== null;
        this.approach.moved ||= direct;
        this.approach.lever ||= direct && lever;
      }
      if (direct) this.observeCycle(t);
      if (active) this.visitBuoy(p, dt, direct);
    }
    if (this.save && active) this.observe(p);
  }

  /** 선석 하선에서 배 대기·길 찾기를 함께 저장한다. 해변 하선에 정박 번호를 주지 않는다. */
  land(p: PlaySession, t: number, night: boolean): number {
    if (!this.local || !this.onBoat || p.mode !== 'walk') return 0;
    this.checkRelocation(p.boat.x, p.boat.z);
    const support = p.walkSupport;
    const pier = p.mooring?.berth.pierId;
    const from = this.from;
    const approach = this.approach;
    const direct = !!from && this.seamark && this.moved && from !== pier;
    const note = direct && pier ? this.crossNote(pier) : undefined;
    this.endLeg();
    this.hints.clear();
    this.onBoat = false;
    this.beach = !p.mooring && support.kind === 'ground';
    if (!pier || !PIERS.has(pier) || support.kind !== 'deck' || support.pierId !== pier) return 0;
    this.question = direct && pier === 'soijak-pier';
    this.arrival = { id: this.sequence, pier, night, velocity: rate(this.cfg.model, t) };
    const deeds: DeedId[] = ['dock.first'];
    if (berthHeightGap(p.lv) > PIER.MAX_DIRECT_GAP) deeds.push('dock.ladder');
    if (night) deeds.push('dock.night');
    if (approach?.pier === pier && approach.moved) {
      if (!approach.bounced) deeds.push('dock.clear');
      if (approach.lever) deeds.push('dock.lever');
    }
    const facts: SeamanshipDelta['facts'] = { landed: [pier] };
    if (direct && from) {
      deeds.push('nav.cross');
      if (night && pier === 'ijak-pier') deeds.push('nav.home');
      facts.linked = [from, pier];
    }
    this.save?.({ generation: this.generation, deeds, facts, ...(note ? { notes: note } : {}) });
    return this.sequence;
  }

  moored(mooringId: number, slack: 'generous' | 'tight' | null): void {
    const visit = this.arrival;
    if (!visit || visit.id !== mooringId) return;
    this.arrival = null;
    if (!slack) return;
    const deeds: DeedId[] = ['rope.first'];
    if (visit.night) deeds.push('rope.night');
    if (slack === 'generous' && visit.velocity < -1e-9) deeds.push('rope.ebb');
    this.save?.({ generation: this.generation, deeds, facts: { tied: [visit.pier] } });
  }

  /** 비동기 요청을 시작했을 때의 세대를 받아, 비우기 이전의 응답을 무시한다. */
  pair(vp: string, generation: number): void {
    if (this.local && this.generation === generation && VIEWPOINTS.has(vp)) this.save?.({ generation, deeds: ['tide.pair'] });
  }

  lesson(generation: number): void {
    if (this.local && this.generation === generation) this.save?.({ generation, deeds: ['rope.lesson'] });
  }

  rest(generation: number): void {
    if (this.local && this.generation === generation) this.save?.({ generation, deeds: ['tide.rest'] });
  }
}
