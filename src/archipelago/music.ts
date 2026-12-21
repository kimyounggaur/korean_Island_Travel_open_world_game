/** The four independent bars have a fixed real-time axis, regardless of tide speed.
 * A missing record contributes a wave, so every combination is exactly 12 seconds. */
export const RETURN_DURATION_MS = 12000;
export const RETURN_BAR_MS = 3000;
export const RETURN_BPM = 80;
export const RETURN_ISLANDS = ['deokjeok','soya','meok','mungap'] as const;
export type ReturnIsland = typeof RETURN_ISLANDS[number];
export type ReturnTimbre = 'wood'|'flute'|'strings'|'ceramic'|'wave';
export interface ReturnEvent {
  island:ReturnIsland;
  timbre:ReturnTimbre;
  startMs:number;
  durationMs:number;
  freq:number;
}
const parts = [
  ['wood', [60, 64, 67], [0,750,1500], [420,420,800]],
  ['flute',[69,67,64,62],[0,750,1500,2250],[580,580,580,540]],
  ['strings',[45,43],[0,1500],[1340,1340]],
  ['ceramic',[64,62,60],[0,750,1500],[540,540,1350]]
] as const;
const freq=(midi:number)=>440*Math.pow(2,(midi-69)/12);
export function returnEvents(mask:number): ReturnEvent[] {
  if(!Number.isInteger(mask)||mask<0||mask>15)return [];
  return RETURN_ISLANDS.flatMap((island,i):ReturnEvent[]=>{
    const offset=i*RETURN_BAR_MS;
    if(!(mask&(1<<i)))return [{island,timbre:'wave',startMs:offset,durationMs:i===3?2850:3000,freq:0}];
    const [timbre,notes,times,lengths]=parts[i];
    return Array.from(notes, (n,j)=>({island,timbre,startMs:offset+times[j],durationMs:lengths[j],freq:freq(n)}));
  });
}
export function returnVisual(mask:number,elapsedMs:number) {
  if(!Number.isInteger(mask)||mask<0||mask>15||!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>=RETURN_DURATION_MS)return null;
  const bar=Math.floor(elapsedMs/RETURN_BAR_MS);
  const local=elapsedMs-bar*RETURN_BAR_MS;
  const wave=!(mask&(1<<bar));
  const event=returnEvents(mask).filter(e=>e.island===RETURN_ISLANDS[bar]&&elapsedMs>=e.startMs).at(-1);
  return {bar,island:RETURN_ISLANDS[bar],wave,beat:Math.min(3,Math.floor(local/750)),progress:local/RETURN_BAR_MS,
    sounding:!!event&&elapsedMs<event.startMs+event.durationMs};
}
