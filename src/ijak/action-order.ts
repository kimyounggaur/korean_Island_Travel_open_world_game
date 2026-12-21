import type { IjakAction, IjakActionView } from '../ui/ijak-panel';

export interface Candidate extends IjakActionView { distance:number; target:string }
const nearby:IjakAction[]=['music','board','exhibit','buoy','map','ask-haneul','ask-doyun','ask-yeonok','ask-chorong','ask-lamp'];
export function orderActions(input:readonly Candidate[],previous?:string):IjakActionView[] {
  const unique=new Map<string,Candidate>();
  for(const c of input) {
    const key=c.id+'/'+c.target;
    if(!unique.has(key)||unique.get(key)!.distance>c.distance) unique.set(key,c);
  }
  const list=[...unique.values()].sort((a,b)=>a.distance-b.distance || a.id.localeCompare(b.id) || a.target.localeCompare(b.target));
  const front=list.filter(x=>nearby.includes(x.id));
  const first=front.find(x=>x.target===previous && x.distance<=front[0].distance+.25)??front[0];
  const seat=list.find(x=>x.id==='sit'||x.id==='stand');
  const extra=list.find(x=>x.id==='rest')??list.find(x=>x.id==='talk');
  const rewind=list.find(x=>x.id==='rewind');
  const fixed=rewind?[seat,list.find(x=>x.id==='rest'),rewind].filter(Boolean):[first,seat,extra];
  const others=list.filter(x=>!fixed.includes(x));
  return [...fixed.map(x=>x??others.shift()),...others].filter((x):x is Candidate=>!!x)
    .map(({id,target,label,disabled})=>({id,target,label,disabled}));
}

export type NavigatorId = 'doyun' | 'yeonok';
export interface TalkCandidate { speaker: NavigatorId; distance: number }
/** Observe the 3 / 3.8 m hysteresis of one real, visible resident. Never switch the speaker mid-dialog. */
export function nearestNavigator(people: readonly TalkCandidate[], previous?: NavigatorId): TalkCandidate | undefined {
  const last = people.find(p => p.speaker === previous && p.distance <= 3.8);
  const nearest = people.filter(p => p.distance <= 3)
    .sort((a, b) => a.distance - b.distance || a.speaker.localeCompare(b.speaker))[0];
  return last && (!nearest || last.distance <= nearest.distance + .25) ? last : nearest;
}
