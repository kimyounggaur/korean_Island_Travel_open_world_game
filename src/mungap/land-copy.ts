/** These are fictional playable village scenes, not real visitor locations. */
import type { MungapRouteNode } from './routes';
import type { GiftSlot } from './gifts';
import { MUNGAP_VILLAGE_LIFE_T as LIFE_T } from '../data/mungap-layout';
export type MungapPanelPlace = 'aboard' | 'workshop' | 'fork' | 'bench' | 'seeds' | 'plaza' | 'garden' | 'cafe' | 'seat' | 'light' | 'birdhouse';
import { MUNGAP_LAND_T } from '../ui/texts';
export { MUNGAP_LAND_T };
export interface MungapLandActivity { title:string; hint:string; place:MungapPanelPlace|null }
export function mungapLandActivity(node:MungapRouteNode|null|undefined):MungapLandActivity|null {
  if(!node)return null;
  const t=MUNGAP_LAND_T;
  switch(node){
    case 'O': return {title:t.workshop,hint:t.workshopHint,place:'workshop'};
    case 'F': return {title:t.fork,hint:t.forkHint,place:'fork'};
    case 'B': return {title:t.bench,hint:t.benchHint+LIFE_T.land.benchHint,place:'bench'};
    case 'N': return {title:LIFE_T.land.seedsTitle,hint:LIFE_T.land.seedsHint,place:'seeds'};
    case 'P': return {title:LIFE_T.land.plazaTitle,hint:LIFE_T.land.plazaHint,place:'plaza'};
    case 'G': case 'A': return {title:LIFE_T.land.gardenTitle,hint:LIFE_T.land.gardenHint,place:'garden'};
    case 'I': return {title:t.rest,hint:t.gardenHint,place:null};
    default:return null;
  }
}
export function fixedLandGiftSlot(place:MungapPanelPlace):GiftSlot|null {
  switch(place){case 'fork':case 'bench':case 'cafe':case 'seat':case 'light':case 'birdhouse':return place;default:return null;}
}
