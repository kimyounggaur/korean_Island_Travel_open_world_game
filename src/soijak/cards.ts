import { MAX_CARDS, sameCardContent, sameSoijak, type Card, type Display, type SoijakMemory } from './memory';
import type { CardDraft } from './postcard';

/** Mutations operate on an isolated transaction draft; all validation and conflict checks are repeated by Journal. */
export function saveCard(m: SoijakMemory, content: CardDraft, expected: Card | null, generation: number): Card | null {
  if (m.generation !== generation) return null;
  const current = expected && m.cards.find(c => c.id === expected.id);
  if (expected && (!current || !sameSoijak(current, expected))) return null;
  if (!current && m.cards.length >= MAX_CARDS) return null;
  const next: Card = {
    ...structuredClone(content),
    id: current?.id ?? 's' + m.nextCard,
    revision: current ? current.revision + 1 : 1,
    answeredRevision: current?.answeredRevision ?? null,
  };
  if (current && sameCardContent(current, next)) return current;
  if (current) m.cards[m.cards.indexOf(current)] = next;
  else { m.nextCard++; m.cards.push(next); }
  m.reply = { cardId: next.id, revision: next.revision, phase: 'waiting' };
  return next;
}
export function deleteCard(m: SoijakMemory,id:string):boolean {
  if (!m.cards.some(c=>c.id===id)) return false;
  m.cards = m.cards.filter(c=>c.id!==id);
  if(m.placements.rack?.cardId===id)m.placements.rack=null;
  if(m.placements.cabin?.cardId===id)m.placements.cabin=null;
  if(m.reply?.cardId===id)m.reply=null;
  return true;
}
export function placeCard(m:SoijakMemory,target:'rack'|'cabin',value:Display & {clip?:'left'|'right'} | null):boolean {
  if(value && !m.cards.some(c=>c.id===value.cardId))return false;
  if(target==='rack')m.placements.rack=value?{cardId:value.cardId,face:value.face,clip:value.clip??'left'}:null;
  else m.placements.cabin=value?{cardId:value.cardId,face:value.face}:null;
  return true;
}
