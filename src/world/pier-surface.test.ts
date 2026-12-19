import { describe, it, expect } from 'vitest';
import { buildPierSites, pierPoint, PIER } from './pier-plan';
import { walkSupport, supportAt, type Support } from './pier-surface';
const terrain = (_x: number, z: number) => z < 0 ? -5 : z <= 3 ? 3.5 + 1.6 * z / 3 : 5.1;
const sites = buildPierSites([{ id: 'site', name: '연습', len: 30, x: 0, z: 0, dirDeg: 0 }], terrain, terrain);
const p = sites[0], sample = (s: number, t = 0) => pierPoint(p, s, t);

describe('잔교의 보행 지지면', () => {
  it('상판에서 뭍으로 갔다가 같은 연결로 돌아올 때만 높이가 바뀐다', () => {
    expect(p.ramp).not.toBeNull();
    let support: Support = { kind: 'deck', pierId: p.id, y: PIER.DECK_Y };
    let a = sample(27, .6);
    const seq = [sample(26), sample(0), sample(-1), sample(-p.ramp!.length - .25), sample(-p.ramp!.length - 1)];
    const states: string[] = [];
    for (const to of seq) {
      support = walkSupport(sites, terrain, support, a, to)!;
      states.push(support.kind);
      a = to;
    }
    expect(states).toEqual(['deck', 'deck', 'ramp', 'ground', 'ground']);
    for (const to of [sample(-1), sample(1), sample(27, .6)]) {
      support = walkSupport(sites, terrain, support, a, to)!;
      a = to;
    }
    expect(support).toEqual({ kind: 'deck', pierId: p.id, y: PIER.DECK_Y });
  });

  it('옆·끝에서 갑자기 높아지거나 떨어지지 않는다', () => {
    const deck: Support = { kind: 'deck', pierId: p.id, y: PIER.DECK_Y };
    expect(walkSupport(sites, terrain, deck, sample(10), sample(10, 3))).toBeNull();
    expect(walkSupport(sites, terrain, deck, sample(29), sample(31))).toBeNull();
    const ground: Support = { kind: 'ground', y: terrain(0, -10) };
    expect(walkSupport(sites, terrain, ground, sample(10, 3), sample(10))?.kind).toBe('ground');
    const q = sample(10);
    expect(supportAt(sites, terrain, q.x, q.z).kind).toBe('ground');
  });
});
