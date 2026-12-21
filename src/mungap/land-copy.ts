/** These are fictional playable village scenes, not real visitor locations. */
import type { MungapRouteNode } from './routes';

export type MungapPanelPlace = 'aboard' | 'workshop' | 'fork' | 'bench';
import { MUNGAP_LAND_T } from '../ui/texts';
export { MUNGAP_LAND_T };
export interface MungapLandActivity { title:string; hint:string; place:MungapPanelPlace|null }
export function mungapLandActivity(node:MungapRouteNode|null|undefined):MungapLandActivity|null {
  if(!node)return null;
  const t=MUNGAP_LAND_T;
  switch(node){
    case 'O': return {title:t.workshop,hint:t.workshopHint,place:'workshop'};
    case 'F': return {title:t.fork,hint:t.forkHint,place:'fork'};
    case 'B': return {title:t.bench,hint:t.benchHint,place:'bench'};
    case 'N': case 'P': case 'G': case 'A': case 'I':return {title:t.rest,hint:t.gardenHint,place:null};
    default:return null;
  }
}
export function fixedLandGiftSlot(place:MungapPanelPlace):'fork'|'bench'|null {
  return place==='fork'||place==='bench'?place:null;
}
