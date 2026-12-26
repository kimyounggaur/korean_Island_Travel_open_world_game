/** Pier walking surfaces are separate from the underwater heightfield. */
import { PIER, pierLocal, rampY, type HeightAt, type PierSite, type XZ } from './pier-plan';
import { promenadeStep, promenadeSurface, type PromenadePlan } from './promenade';
import type { BridgeSafety } from './deokjeok-bridge';

export type Support =
  | { kind: 'ground'; y: number; pierId?: undefined }
  | { kind: 'deck' | 'ramp'; y: number; pierId: string }
  | { kind: 'promenade'; y: number; pathId: string; pierId?: undefined }
  | { kind: 'bridge'; y: number; bridgeId: string; entry: 0 | 1; pierId?: undefined };

const EPS = 1e-6;

export function supportAt(
  sites: readonly PierSite[], terrain: HeightAt, x: number, z: number, preferred?: Support,
): Support {
  if (preferred && (preferred.kind === 'deck' || preferred.kind === 'ramp')) {
    const site = sites.find(p => p.id === preferred.pierId);
    if (site) {
      const p = pierLocal(site, x, z);
      return { kind: preferred.kind, pierId: site.id, y: preferred.kind === 'deck' ? PIER.DECK_Y : rampY(site, p.s, p.t) };
    }
  }
  return { kind: 'ground', y: terrain(x, z) };
}

/** Test the actual crossing point on each boundary, not the distant destination.
 * From ground, only the inward end of the ramp can change support. */
function singleStep(sites: readonly PierSite[], terrain: HeightAt, previous: Support, from: XZ, to: XZ): Support | null {
  if (previous.kind === 'ground') {
    for (const site of sites) {
      if (!site.ramp || !site.berths.some(b => b.enabled)) continue;
      const a = pierLocal(site, from.x, from.z), b = pierLocal(site, to.x, to.z);
      const end = -site.ramp.length;
      if (a.s <= end + EPS && b.s > end + EPS && b.s <= 0) {
        const t = a.t + (b.t - a.t) * ((end - a.s) / (b.s - a.s));
        if (Math.abs(t) > PIER.RAMP_HALF - PIER.PERSON_R || Math.abs(b.t) > PIER.RAMP_HALF - PIER.PERSON_R) continue;
        if (Math.abs(rampY(site, b.s, b.t) - terrain(from.x, from.z)) > PIER.RAMP_STEP + .03) continue;
        return { kind: 'ramp', pierId: site.id, y: rampY(site, b.s, b.t) };
      }
    }
    return { kind: 'ground', y: terrain(to.x, to.z) };
  }
  if (previous.kind === 'promenade' || previous.kind === 'bridge') return null;
  const site = sites.find(p => p.id === previous.pierId);
  if (!site) return null;
  const a = pierLocal(site, from.x, from.z), p = pierLocal(site, to.x, to.z);
  const halfWalk = PIER.DECK_HALF - PIER.PERSON_R;
  const rampWalk = PIER.RAMP_HALF - PIER.PERSON_R;
  if (previous.kind === 'deck' && p.s >= 0) {
    if (p.s > site.len - PIER.PERSON_R || Math.abs(p.t) > halfWalk) return null;
    // Bollards are fixed at L−1.15 and t=±1.07.
    if (Math.hypot(p.s - (site.len - 1.15), Math.abs(p.t) - 1.07) < .24 + PIER.PERSON_R) return null;
    return { kind: 'deck', pierId: site.id, y: PIER.DECK_Y };
  }
  if (!site.ramp) return null;
  if (previous.kind === 'ramp' && p.s >= 0) {
    const t = a.t + (p.t - a.t) * (-a.s / (p.s - a.s || EPS));
    if (Math.abs(t) > rampWalk || Math.abs(p.t) > halfWalk) return null;
    return { kind: 'deck', pierId: site.id, y: PIER.DECK_Y };
  }
  if (previous.kind === 'deck') {
    const t = a.t + (p.t - a.t) * (-a.s / (p.s - a.s || EPS));
    if (Math.abs(t) > rampWalk) return null;
  }
  if (Math.abs(p.t) > rampWalk) return null;
  if (p.s >= -site.ramp.length) return { kind: 'ramp', pierId: site.id, y: rampY(site, p.s, p.t) };
  const t = a.t + (p.t - a.t) * ((-site.ramp.length - a.s) / (p.s - a.s || EPS));
  if (Math.abs(t) > rampWalk) return null;
  const h = terrain(to.x, to.z);
  if (!Number.isFinite(h) || Math.abs(h - rampY(site, -site.ramp.length, t)) > PIER.RAMP_STEP + .1) return null;
  return { kind: 'ground', y: h };
}

/** Elevated access is a distinct support, entered only at its two ends.
 * At the inboard end the connector's surveyed-in-game seam is on a pier
 * deck, not on the submerged terrain under the pier. */
function accessStep(sites: readonly PierSite[], terrain: HeightAt, previous: Support, from: XZ, to: XZ): Support | null | undefined {
  for (const site of sites) {
    const access = site.access;
    if (!access?.walkOpen || !site.berths.some(b=>b.enabled)) continue;
    const plan = access.deck;
    const deckAt = (x:number,z:number) => {
      const {s,t}=pierLocal(site,x,z);
      return s>=-EPS && s<=site.len+EPS && Math.abs(t)<=PIER.DECK_HALF+EPS;
    };
    const seamGround = (x:number,z:number)=>deckAt(x,z)?PIER.DECK_Y:terrain(x,z);
    if (previous.kind==='promenade' && previous.pathId===plan.id) {
      const next=promenadeStep(plan,seamGround,previous,from,to);
      if(next?.kind==='ground' && deckAt(to.x,to.z)){
        const {s,t}=pierLocal(site,to.x,to.z);
        if(s<0 || s>site.len-PIER.PERSON_R || Math.abs(t)>PIER.DECK_HALF-PIER.PERSON_R+EPS)return null;
        return {kind:'deck',pierId:site.id,y:PIER.DECK_Y};
      }
      return next ?? null;
    }
    if (previous.kind==='deck' && previous.pierId===site.id) {
      // Approaching the designated opening from inside the deck. Ordinary
      // deck walking still works where it overlaps the first few planks.
      if(promenadeSurface(plan,to.x,to.z)===null)continue;
      const next=promenadeStep(plan,seamGround,{kind:'ground',y:previous.y},from,to);
      if(next?.kind==='promenade')return next;
      continue;
    }
    if(previous.kind==='ground' && promenadeSurface(plan,to.x,to.z)!==null)
      return promenadeStep(plan,terrain,previous,from,to);
  }
  return undefined;
}

/** Check small pieces of the movement so a large frame cannot skip an edge. */
export function walkSupport(
  sites: readonly PierSite[], terrain: HeightAt, previous: Support, from: XZ, to: XZ,
  promenade?: PromenadePlan | null, bridge?: BridgeSafety | null, walkPromenades?:readonly PromenadePlan[],
): Support | null {
  const plans=walkPromenades?.length?(promenade?[promenade,...walkPromenades]:walkPromenades):promenade?[promenade]:[];
  const elevatedStep=(prior:Support,a:XZ,p:XZ):Support|null|undefined=>{
    if(prior.kind==='promenade'){
      const retained=plans.find(plan=>plan.id===prior.pathId);
      return retained?promenadeStep(retained,terrain,prior,a,p):undefined;
    }
    for(const plan of plans){const next=promenadeStep(plan,terrain,prior,a,p);if(next!==undefined)return next;}
    return undefined;
  };
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / .10));
  let prior: Support = previous;
  let a = from;
  for (let i = 1; i <= n; i++) {
    const p = { x: from.x + (to.x - from.x) * i / n, z: from.z + (to.z - from.z) * i / n };
    const connector = accessStep(sites,terrain,prior,a,p);
    const bridgeStep = connector === undefined ? bridge?.walkStep(terrain, prior, a, p) : connector;
    const elevated = bridgeStep !== undefined ? bridgeStep : elevatedStep(prior,a,p);
    const next = elevated === undefined ? singleStep(sites, terrain, prior, a, p) : elevated;
    if (!next) return null;
    prior = next;
    a = p;
  }
  return prior;
}
