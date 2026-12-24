import type { MungapMemory } from './memory';
import { MUNGAP_PIER_GEOMETRY } from './layout';
export interface VoyageSample { x: number; z: number; dt: number; moving: boolean; eligible: boolean }
export type VoyageEvent = 'leave' | 'return';
const W = { x: -499, z: 1018 };

/** 연속된 직접 조종만 항해로 인정. 강제 위치 변경과 정지 시간은 절대 누적하지 않는다. */
export class MungapVisitTracker {
  private previous: VoyageSample | null = null;
  private outsideSeconds = 0;
  private departureArmed = false;
  private arrivalArmed = false;
  private identity = '';
  /** The second origin is only supplied for the validated, fictional playable pier. */
  constructor(private readonly integratedLanding=false,private readonly harborPoint:{x:number;z:number}=MUNGAP_PIER_GEOMETRY.end){}
  reset(): void { this.previous = null; this.outsideSeconds = 0; this.departureArmed = false; this.arrivalArmed = false; }
  update(sample: VoyageSample, memory: MungapMemory): VoyageEvent | null {
    const identity = `${memory.generation}:${memory.epoch}`;
    if (identity !== this.identity) { this.identity = identity; this.reset(); }
    if (!sample.eligible || !Number.isFinite(sample.x) || !Number.isFinite(sample.z) || !Number.isFinite(sample.dt) || sample.dt <= 0 || sample.dt > .25) {
      this.reset(); return null;
    }
    const radius = Math.hypot(sample.x-W.x, sample.z-W.z);
    const harbor=this.harborPoint;
    const harborRadius=this.integratedLanding?Math.hypot(sample.x-harbor.x,sample.z-harbor.z):Infinity;
    const harborNear=this.integratedLanding&&harborRadius<=15;
    const outside=this.integratedLanding?radius>=80&&harborRadius>=80:radius>=80&&sample.z<=938;
    const old = this.previous;
    this.previous = {...sample};
    const distance = old ? Math.hypot(sample.x-old.x,sample.z-old.z) : 0;
    if (old && distance > 24*sample.dt + 1e-5) {
      this.reset(); this.previous = {...sample}; return null;
    }
    const continuous = !!old && sample.moving && distance > 1e-5;
    // W에 정상 접근한 세션에서만 떠남을 셈: 다른 해역/사다리/새 시작점에서 나온 첫 이동은 제외한다.
    if (radius <= 10 || harborNear) this.departureArmed = true;
    const nowAway = memory.voyageAway;
    if (!nowAway) {
      this.arrivalArmed = false;
      const needsVoyage = memory.gifts.some(g=>g.state==='sent') || memory.plants.some(p=>p.watered && p.growthMs<120_000 && memory.pots.some(pot=>pot.plantId===p.id && pot.location!=='storage'));
      if (!this.departureArmed || !needsVoyage || !outside || !continuous) { this.outsideSeconds = 0; return null; }
      this.outsideSeconds += sample.dt;
      if (this.outsideSeconds + 1e-8 >= 2) { this.outsideSeconds = 0; this.departureArmed = false; return 'leave'; }
      return null;
    }
    this.outsideSeconds = 0;
    // 저장된 away 상태는 새로고침을 견디지만 강제 리셋 뒤에는 바깥 35m에서 실제 조종해야 한다.
    if (radius >= 35 && harborRadius>=35 && continuous) this.arrivalArmed = true;
    if ((radius <= 25 || harborNear) && this.arrivalArmed && continuous) { this.arrivalArmed = false; return 'return'; }
    return null;
  }
}
