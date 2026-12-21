import { departureStep, inReturnPlaza, IJAK_PIER_ID, IJAK_VISIT, type VisitAct, type VisitBerth, type VisitFrame } from '../ijak/visit';
import { askIds, type AskId, type AskRecord } from '../journal/record-box';

type Records = Partial<Record<AskId, AskRecord>>;
export type ReturnChange = { id: AskId; revision: number; phase: 'away' | 'landed' | 'changed' };
type Point = { x: number; z: number };
const validPoint = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.z);
const matching = (a: AskRecord|undefined,revision:number,phase:AskRecord['returnPhase']) =>
  a?.state === 'told' && a.revision === revision && a.returnPhase === phase;

/** Independent from the music greeting. Only events produced by PlaySession are
 * accepted for embarkation/landing, and only continuous real control for departure. */
export class VillageReturn {
  private departing: { anchor: Point; previous: Point; seconds: number; ids: [AskId,number][] }|null = null;
  private readonly landing = new Map<AskId,{revision:number; seconds:number}>();
  private readonly settled = new Map<AskId,number>();
  private checkedRestore=false;

  pause(): void {
    if(this.departing) this.departing.seconds = 0;
    this.landing.clear();
  }
  reset(): void { this.departing=null; this.landing.clear(); this.settled.clear(); this.checkedRestore=false; }

  act(kind: VisitAct, before: VisitBerth|null, afterPierId:string|null, records:Records): ReturnChange[] {
    if(kind!=='land' && kind!=='board') return [];
    this.departing=null;
    this.landing.clear();
    this.settled.clear();
    if(kind==='board' && before?.pierId===IJAK_PIER_ID && validPoint(before.boat)) {
      const ids = (Object.entries(records) as [AskId,AskRecord][]).filter(([,a])=>a.state==='told' && a.returnPhase==='waiting').map(([id,a]):[AskId,number]=>[id,a.revision]);
      if(ids.length) this.departing={anchor:{...before.boat},previous:{...before.boat},seconds:0,ids};
    }
    if(kind==='board')return (Object.entries(records) as [AskId,AskRecord][]).filter(([,a])=>a.state==='told'&&a.returnPhase==='landed').map(([id,a])=>({id,revision:a.revision,phase:'away'}));
    if(kind==='land' && afterPierId===IJAK_PIER_ID) {
      return (Object.entries(records) as [AskId,AskRecord][]).filter(([,a])=>a.state==='told' && a.returnPhase==='away').map(([id,a])=>({id,revision:a.revision,phase:'landed'}));
    }
    return [];
  }

  /** A confirmed shortcut to a different port is a legitimate departure for
   * exactly those pending quests captured at embarkation. Chart selection,
   * cancellation, and the home port never establish a departure. */
  relocated(portId:string, records:Records): ReturnChange[] {
    if(portId===IJAK_PIER_ID)return [];
    const d=this.departing;
    this.departing=null;
    this.landing.clear();
    return d && portId!==IJAK_PIER_ID && !!portId
      ? d.ids.filter(([id,rev])=>matching(records[id],rev,'waiting')).map(([id,revision])=>({id,revision,phase:'away'}))
      : [];
  }

  tick(f:VisitFrame,records:Records): ReturnChange[] {
    const changes:ReturnChange[]=[];
    if(!this.checkedRestore) {
      this.checkedRestore=true;
      if(f.mode!=='walk'||f.pierId!==IJAK_PIER_ID)for(const [id,a] of Object.entries(records) as [AskId,AskRecord][])
        if(a.state==='told'&&a.returnPhase==='landed')changes.push({id,revision:a.revision,phase:'away'});
    }
    const d=this.departing;
    if(d){
      d.ids=d.ids.filter(([id,rev])=>matching(records[id],rev,'waiting'));
      const step=departureStep(f,d.anchor,d.previous);
      if(!d.ids.length||step==='cancel')this.departing=null;
      else {
        d.previous={x:f.x,z:f.z};
        d.seconds=step==='advance'?d.seconds+f.dt:0;
        if(d.seconds+1e-9>=IJAK_VISIT.departureSeconds){
          this.departing=null;
          changes.push(...d.ids.map(([id,revision]):ReturnChange=>({id,revision,phase:'away'})));
        }
      }
    }
    if(!inReturnPlaza(f)) {
      this.landing.clear();
      return changes;
    }
    // Landed phase is durable. Reload at the very same pier starts a fresh
    // uninterrupted plaza dwell, while restoring a bare position proves nothing.
    for(const id of askIds){
      const a=records[id];
      if(a?.state!=='told'||a.returnPhase!=='landed'||this.settled.get(id)===a.revision){
        this.landing.delete(id);
        continue;
      }
      const prev=this.landing.get(id);
      const seconds=(prev?.revision===a.revision?prev.seconds:0)+f.dt;
      if(seconds+1e-9>=IJAK_VISIT.plazaSeconds){
        this.settled.set(id,a.revision);
        this.landing.delete(id);
        changes.push({id,revision:a.revision,phase:'changed'});
      }else this.landing.set(id,{revision:a.revision,seconds});
    }
    return changes;
  }
}
