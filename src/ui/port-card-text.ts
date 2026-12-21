import type { PortPlan } from '../play/port-travel';
import { PORT_T } from './texts';

/** 거리 표시는 10 게임 m 단위로 반올림한다. 판정과 계산에는 원래 값을 사용한다. */
export const round10 = (m: number): number => Math.max(10, Math.round(m / 10) * 10);

export interface PortCardText {
  dist: string;
  where: string;
  note: string;
  ok: boolean;
}

/** 항구 카드의 거리, 닿을 곳, 시간/거부 사유. 화면을 변경하거나 배를 이동하지 않는다. */
export function portCardText(plan: PortPlan | null): PortCardText {
  if (!plan) return { dist: '', where: '', note: '', ok: false };
  if (!Number.isFinite(plan.dist) || plan.dist < 0) {
    return { dist: '', where: '', note: PORT_T.failed, ok: false };
  }
  const dist = PORT_T.dist(round10(plan.dist));
  if (plan.ok) {
    if (!Number.isFinite(plan.fromPier) || plan.fromPier < 0 ||
        ![plan.x, plan.z, plan.h].every(Number.isFinite)) {
      return { dist, where: '', note: PORT_T.failed, ok: false };
    }
    const where = plan.kind === 'beside' ? PORT_T.beside
      : plan.kind === 'off' ? PORT_T.off(round10(plan.fromPier))
      : PORT_T.outside(round10(plan.fromPier));
    return { dist, where, note: PORT_T.same, ok: true };
  }
  let note: string;
  if (plan.why === 'pool' || plan.why === 'cut') {
    const { reopenMin } = plan;
    const when = typeof reopenMin === 'number' && Number.isFinite(reopenMin) && reopenMin >= 0
      ? PORT_T.wait(reopenMin) : null;
    note = plan.why === 'pool' ? PORT_T.pool(when) : PORT_T.cut(when);
  } else {
    note = PORT_T.why[plan.why];
  }
  // 거절 시 이전 성공 판정의 도착 설명도 지워야 한다.
  return { dist, where: '', note, ok: false };
}

/** 이동 성공 후 위치에 맞춰 알린다. 선착장까지의 거리는 선분 기준이다. */
export function portArrivalText(name: string, plan: Extract<PortPlan, { ok: true }>): string {
  if (plan.kind === 'beside') return PORT_T.arrived(name);
  const m = round10(plan.fromPier);
  return plan.kind === 'off' ? PORT_T.arrivedOff(name, m) : PORT_T.arrivedOutside(name, m);
}
