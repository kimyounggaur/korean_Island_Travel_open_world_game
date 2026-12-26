import type { PlaySession } from '../play/session';

/** The cabin is a read-only view, not a relocation, berth or anchoring action.
 * Revalidate its physical conditions throughout the view, independent of UI lock. */
type CabinSession = Pick<PlaySession,'mode'|'boat'|'warnOn'|'missedOpen'|'form'|'transferring'|'stationaryBerthAssessment'|'stationaryHullSafe'>;
export function canInspectSeungbongCabin(p:CabinSession|null,neutral:boolean):boolean {
  if(!p||!neutral||p.mode!=='boat'||p.warnOn||p.missedOpen||p.transferring||
    p.boat.push||p.boat.grounded||p.form.dir!==0||p.form.p!==0||
    !Number.isFinite(p.boat.v)||Math.abs(p.boat.v)>.1)return false;
  return p.boat.anchored?p.stationaryHullSafe():p.stationaryBerthAssessment()?.action==='land'&&p.stationaryHullSafe();
}
