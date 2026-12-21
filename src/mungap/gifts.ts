import type { PotteryDesign } from './pottery';
import type { PlantSpecies } from './growth';

export const GIFT_SLOTS = ['fork','bench','cafe','seat','light','birdhouse'] as const;
export type GiftSlot = typeof GIFT_SLOTS[number];
export type GiftState = 'sent' | 'away' | 'replied' | 'seen';
export const isSlot = (v: unknown): v is GiftSlot => typeof v === 'string' && (GIFT_SLOTS as readonly string[]).includes(v);
export const isBudSlot = (slot: GiftSlot): slot is 'fork'|'bench' => slot === 'fork' || slot === 'bench';
export const REPLY_IDS: Readonly<Record<GiftSlot,string>> = {
  fork: 'bomi-color-pots-v1', bench: 'yeoul-white-chair-v1', cafe: 'yeoul-bouquet-v1',
  seat: 'neighbors-seat-v1', light: 'neighbors-three-lanterns-v1', birdhouse: 'chorok-water-bowl-v1',
};
export interface PlantSnapshot {
  species: PlantSpecies;
  color: string;
  seed: number;
  potId: string;
  potRevision: number;
  design: PotteryDesign;
}
export interface FurnitureDesign {kind: 'bench' | 'lantern' | 'birdhouse'; variant: string}
export interface DesignSnapshot { design: PotteryDesign | FurnitureDesign; sourceRevision: number }
export type GiftSnapshot = PlantSnapshot | DesignSnapshot;
export interface MungapGift {
  giftId: string;
  revision: number;
  slot: GiftSlot;
  state: GiftState;
  sentGeneration: number;
  sourceId: string;
  consumedBudId: string | null;
  snapshot: GiftSnapshot;
  previousReply: string | null;
  reply: string | null;
  issuedBudId: string | null;
}
