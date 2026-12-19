import { describe, expect, it } from 'vitest';
import { PROTOTYPE_MODEL, level } from '../tide';
import { buildPierSites, pierPoint, PIER } from '../world/pier-plan';
import { assessBerth, assessReturn, approachBerth, berthReady, nextBerthWindow, sweptBoat } from './berthing';

const terrain = (_x: number, z: number) => z < 0 ? -5 : z <= 3 ? 3.5 + 1.6 * z / 3 : 5.1;
const sites = buildPierSites([{ id: 'test', name: '연습', len: 30, x: 0, z: 0, dirDeg: 0 }], terrain, terrain);
const site = sites[0], right = site.berths[1];
const check = (v = 0, w = 4, h = right.boat.h) => assessBerth(sites, { ...right.boat, h, v }, w, terrain);

describe('접안 판정 · 선체 · 시간', () => {
  it('속력·정렬·사다리 높이와 수심 조건을 분리 판정한다', () => {
    expect(right.enabled).toBe(true);
    expect(check(.8)?.action).toBe('land');
    expect(check(.8001)?.reason).toBe('slow');
    expect(check(0, 4, right.boat.h + Math.PI / 14)?.reason).toBe('align');
    expect(check(0, 4, right.boat.h + Math.PI / 15)?.reason).toBe('blocked');
    expect(check(0, 2)?.reason).toBe('height');
    expect(check(0, 4)?.heightGap).toBeCloseTo(.577, 4);
    expect(berthReady(right, 2.077)).toBe(true);
    expect(berthReady(right, 2.076)).toBe(false);
    expect(berthReady(right, 4.677)).toBe(true);
    expect(berthReady(right, 4.678)).toBe(false);
  });

  it('보행 복귀는 계류한 같은 사다리와 같은 상판이어야 한다', () => {
    const support = { kind: 'deck', pierId: site.id, y: PIER.DECK_Y } as const;
    expect(assessReturn(site, right, right.foot, support, 4).action).toBe('board');
    expect(assessReturn(site, right, site.berths[0].foot, support, 4).action).toBeNull();
    expect(assessReturn(site, right, right.foot, { kind: 'ground', y: -5 }, 4).action).toBeNull();
    expect(assessReturn(site, right, right.foot, support, 2).action).toBeNull();
  });

  it('높은 속력과 제자리 회전이 선착장 외곽을 관통하지 않는다', () => {
    const from = { ...pierPoint(site, 15, 9), h: site.heading };
    const to = { ...pierPoint(site, 15, -9), h: site.heading };
    const cut = sweptBoat(sites, from, to, 4, terrain);
    expect(cut.blocked).toBe(true);
    expect(cut.pose.x).toBeGreaterThan(2.9);
    const turn = sweptBoat(sites, right.boat, { ...right.boat, h: right.boat.h + Math.PI / 2 }, 4, terrain);
    expect(turn.blocked).toBe(true);
    const exit = sweptBoat(sites, right.boat, right.exit.at(-1)!, 4, terrain);
    expect(exit.blocked).toBe(false);
  });

  it('표시의 55m 시작/65m 해제는 접안 행동 8m 범위와 독립된다', () => {
    const near = { ...pierPoint(site, 15, 54), h: site.heading, v: 0 };
    const middle = { ...pierPoint(site, 15, 60), h: site.heading, v: 0 };
    const far = { ...pierPoint(site, 15, 66), h: site.heading, v: 0 };
    expect(assessBerth(sites, near, 4, terrain)).toBeNull();
    const a = approachBerth(sites, near, 4)!;
    expect(a.reason).toBe('approach');
    expect(a.action).toBeNull();
    expect(approachBerth(sites, middle, 4, a.berth)).not.toBeNull();
    expect(approachBerth(sites, far, 4, a.berth)).toBeNull();
  });

  it('다음 가능한 승선 시간을 분 경계 안으로 안전하게 제한한다', () => {
    const w = nextBerthWindow(right, PROTOTYPE_MODEL, 6);
    expect(w).not.toBeNull();
    expect(w![0]).toBeGreaterThan(6);
    for (const t of w!) {
      expect(t * 60).toBeCloseTo(Math.round(t * 60), 6);
      expect(berthReady(right, level(PROTOTYPE_MODEL, t))).toBe(true);
    }
    expect(nextBerthWindow(right, { z0: 0, terms: [] }, 0)).toBeNull();
  });
});
