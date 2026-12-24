/** 개인 수심 표시. 항해록의 지우기와 별도이며 서로 다른 위치는 각 저장 키를 쓴다. */
import { UNDERSEA, type DepthSample } from '../play/undersea';
export interface DepthMark extends Omit<DepthSample,'water'|'exposure'> { id:string; region:string }
export interface DepthSaveResult { status:'added'|'updated'|'full'|'unavailable'; mark?:DepthMark }
function device(): Storage | null { try { return window.localStorage; } catch { return null; } }
const validID = /^depth-[a-z0-9-]{1,100}$/;
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function validFields(p: Pick<DepthMark,'x'|'z'|'heading'|'bottom'|'clock'>): boolean {
  return [p.x,p.z,p.heading,p.bottom].every(Number.isFinite) && typeof p.clock === 'string' && clockPattern.test(p.clock);
}
export class ChartDepths {
  readonly prefix: string;
  private records = new Map<string, DepthMark>();
  constructor(readonly region: string, private readonly storage = device()) {
    this.prefix = `iiv:chart-depth:v1:${encodeURIComponent(region)}:`;
    this.refresh();
  }
  refresh(): void {
    if (!this.storage) return;
    const incoming = new Map<string,DepthMark>();
    try {
      for (let i=0;i<this.storage.length;i++) {
        const key = this.storage.key(i);
        if (!key?.startsWith(this.prefix)) continue;
        const raw = this.storage.getItem(key);
        if (!raw) continue;
        try {
          const p = JSON.parse(raw) as DepthMark;
          if (p && p.region === this.region && typeof p.id === 'string' && validID.test(p.id) && key === this.prefix + p.id && validFields(p)) {
            const {id,region,x,z,heading,bottom,clock} = p;
            incoming.set(id,{id,region,x,z,heading,bottom,clock});
          }
        } catch { /* 손상된 한 항목만 제외 */ }
      }
    } catch { return; }
    this.records = incoming;
  }
  list(): DepthMark[] { return [...this.records.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(p=>({...p})); }
  add(sample: DepthSample): DepthSaveResult {
    if (!this.storage || !validFields(sample) || !Number.isFinite(sample.water) || sample.water <= sample.bottom) return {status:'unavailable'};
    this.refresh();
    const nearby = this.list().map(p=>({p,d:Math.hypot(sample.x-p.x,sample.z-p.z)})).filter(a=>a.d<=UNDERSEA.mergeRange).sort((a,b)=>a.d-b.d)[0]?.p;
    if (!nearby && this.records.size >= UNDERSEA.markLimit) return {status:'full'};
    const {x,z,bottom,clock,heading} = sample;
    const id = nearby?.id ?? `depth-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
    const mark = {id,region:this.region,x,z,bottom,clock,heading};
    try { this.storage.setItem(this.prefix+id,JSON.stringify(mark)); }
    catch { return {status:'unavailable'}; }
    this.records.set(id,mark);
    return {status:nearby?'updated':'added',mark:{...mark}};
  }
  remove(id:string):boolean {
    this.refresh();
    if (!this.storage || !this.records.has(id)) return false;
    try { this.storage.removeItem(this.prefix+id); } catch {return false;}
    this.records.delete(id);
    return true;
  }
}
