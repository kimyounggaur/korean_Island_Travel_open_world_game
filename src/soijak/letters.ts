/** Fixed correspondence, not a generated reading of the player's art or words. */
import { MAX_LETTERS, type Card, type Letter, type PhotoSource, type SoijakMemory } from './memory';
import type { VisitRequest } from './visit';
import { SOIJAK_LETTER_T } from '../ui/texts';


export const LETTER_TEXT = {
  two_tides: {
    title: SOIJAK_LETTER_T.lETTER_TEXT_two_tides_title,
    body: SOIJAK_LETTER_T.lETTER_TEXT_two_tides_body,
    action: SOIJAK_LETTER_T.lETTER_TEXT_two_tides_action,
  },
  two_views: {
    title: SOIJAK_LETTER_T.lETTER_TEXT_two_views_title,
    body: SOIJAK_LETTER_T.lETTER_TEXT_two_views_body,
    action: SOIJAK_LETTER_T.lETTER_TEXT_two_views_action,
  },
  pine: {
    title: SOIJAK_LETTER_T.lETTER_TEXT_pine_title,
    body: SOIJAK_LETTER_T.lETTER_TEXT_pine_body,
    action: SOIJAK_LETTER_T.lETTER_TEXT_pine_action,
  },
  boat: {
    title: SOIJAK_LETTER_T.lETTER_TEXT_boat_title,
    body: SOIJAK_LETTER_T.lETTER_TEXT_boat_body,
    action: SOIJAK_LETTER_T.lETTER_TEXT_pine_action,
  },
} as const satisfies Record<Letter['template'], { title: string; body: string; action: string }>;

export const LETTER_CAPACITY = MAX_LETTERS;

/** Only actual observations classify a face; missing sources are drawings. */
export type PhotoEvidence = {
  id: string; seq: number; vp: string | null; slot: string;
  displayTag?: string; poseVersion?: string;
};
function resolve(ref: PhotoSource, photos: readonly PhotoEvidence[]): PhotoEvidence | undefined {
  if (ref.kind === 'sketch') return undefined;
  if (ref.kind === 'pinned') return photos.find(p => p.id === ref.id && p.displayTag === ref.tag);
  return photos.filter(p => p.vp === ref.vp && p.slot === ref.slot)
    .sort((a, b) => b.seq - a.seq)[0];
}

export function letterTemplate(card: Card, photos: readonly PhotoEvidence[] = []): Letter['template'] {
  const a = resolve(card.A.source, photos), b = resolve(card.B.source, photos);
  const tide = (p: PhotoEvidence) => p.slot === 'low' || p.slot === 'high';
  if (a && b && a.id !== b.id && tide(a) && tide(b)) {
    if (a.vp === 'soijak-lookout' && b.vp === 'soijak-lookout' && a.slot !== b.slot &&
      a.poseVersion === 'soijak-v1' && b.poseVersion === 'soijak-v1') return 'two_tides';
    if ((a.vp === 'soijak-lookout' && b.vp === 'buoy-keunpulan') ||
      (b.vp === 'soijak-lookout' && a.vp === 'buoy-keunpulan')) return 'two_views';
  }
  return card.bookmark === 'pine' ? 'pine' : 'boat';
}

function requestedCard(memory: SoijakMemory, req: VisitRequest, phase: 'waiting' | 'away'): Card | undefined {
  if (memory.generation !== req.generation || memory.reply?.phase !== phase ||
    memory.reply.cardId !== req.cardId || memory.reply.revision !== req.revision) return undefined;
  return memory.cards.find(c => c.id === req.cardId && c.revision === req.revision);
}

/** Returned values do not increment versions; the journal publishes a single CAS. */
export function markAway(memory: SoijakMemory, req: VisitRequest): SoijakMemory | null {
  if (req.kind !== 'away' || !requestedCard(memory, req, 'waiting')) return null;
  return { ...memory, reply: { cardId: req.cardId, revision: req.revision, phase: 'away' } };
}
export function deliverReply(memory: SoijakMemory, req: VisitRequest,
  photos: readonly PhotoEvidence[] = []): SoijakMemory | null {
  const card = req.kind === 'answer' ? requestedCard(memory, req, 'away') : undefined;
  if (!card || card.answeredRevision === card.revision || memory.pendingLetter) return null;
  const id = `${card.id}-r${card.revision}`;
  if (memory.letters.some(letter => letter.id === id ||
    (letter.cardId === card.id && letter.revision === card.revision))) return null;
  const letter: Letter = { id, cardId: card.id, revision: card.revision,
    template: letterTemplate(card, photos), bookmark: card.bookmark, read: false };
  return {
    ...memory,
    cards: memory.cards.map(c => c.id === card.id ? { ...c, answeredRevision: c.revision } : c),
    reply: { cardId: card.id, revision: card.revision, phase: 'delivered' },
    letters: memory.letters.length < LETTER_CAPACITY ? [...memory.letters, letter] : memory.letters,
    pendingLetter: memory.letters.length < LETTER_CAPACITY ? null : letter,
  };
}
export function readLetter(memory: SoijakMemory, id: string): SoijakMemory | null {
  const letter = memory.letters.find(l => l.id === id);
  if (!letter || letter.read) return null;
  return { ...memory, letters: memory.letters.map(l => l.id === id ? { ...l, read: true } : l) };
}
export function removeReadLetter(memory: SoijakMemory, id: string): SoijakMemory | null {
  if (!memory.letters.some(l => l.id === id && l.read)) return null;
  const letters = memory.letters.filter(l => l.id !== id);
  const pending = memory.pendingLetter;
  if (pending && letters.length < LETTER_CAPACITY) {
    letters.push(pending);
    return { ...memory, letters, pendingLetter: null };
  }
  return { ...memory, letters };
}
export function claimIntro(memory: SoijakMemory, id: string): SoijakMemory | null {
  const letter = memory.letters.find(l => l.id === id);
  if (!letter || letter.introSeen) return null;
  return { ...memory, letters: memory.letters.map(l => l.id === id ? { ...l, introSeen: true } : l) };
}
export function letterList(memory: SoijakMemory): Letter[] {
  return [...memory.letters].reverse().sort((a, b) => Number(a.read) - Number(b.read));
}
export function unreadLetterCount(memory: SoijakMemory): number {
  return memory.letters.filter(l => !l.read).length;
}
export function letterLink(memory: SoijakMemory, letter: Letter): { card: Card | null; label: string } {
  const card = memory.cards.find(c => c.id === letter.cardId) ?? null;
  return { card, label: !card ? SOIJAK_LETTER_T.letterLink_label : card.revision !== letter.revision ? SOIJAK_LETTER_T.letterLink_label_2 : LETTER_TEXT[letter.template].action };
}
