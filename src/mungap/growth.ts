/** 문갑도의 성장 시간은 활성 플레이 시간만 소비한다. 실제/바다 날짜와 분리. */
export const PLANT_SPECIES = ['tulip','narcissus','daisy','rugosa','hydrangea','sunflower','cosmos','mum','gujeolcho','camellia','hellebore','pansy'] as const;
export type PlantSpecies = typeof PLANT_SPECIES[number];
export type GrowthStage = 1 | 2 | 3 | 4 | 5 | 6;
export const MAX_GROWTH_MS = 120_000;
export const isSpecies = (v: unknown): v is PlantSpecies => typeof v === 'string' && (PLANT_SPECIES as readonly string[]).includes(v);
export function growthStage(ms: number): GrowthStage {
  if (ms >= MAX_GROWTH_MS) return 6;
  if (ms >= 90_000) return 5;
  if (ms >= 60_000) return 4;
  if (ms >= 30_000) return 3;
  if (ms >= 10_000) return 2;
  return 1;
}
export interface MungapPlant {
  id: string;
  species: PlantSpecies;
  color: string;
  seed: number;
  watered: boolean;
  growthMs: number;
  firstMatured: boolean;
  budSerial: number;
  availableBudId: string | null;
  pendingGiftId: string | null;
}
export const budId = (plantId: string, serial: number) => `${plantId}:bud:${serial}`;
/** 나눔권은 처음 번식 또는 이전 답례를 처음 보는 두 경우에만 만든다. */
export function issueBud(plant: MungapPlant): string | null {
  if (plant.availableBudId || plant.pendingGiftId || plant.budSerial >= Number.MAX_SAFE_INTEGER) return null;
  plant.budSerial++;
  return plant.availableBudId = budId(plant.id, plant.budSerial);
}
export function addGrowth(plant: MungapPlant, ms: number): boolean {
  if (!plant.watered || !Number.isSafeInteger(ms) || ms <= 0) return false;
  const old = plant.growthMs;
  plant.growthMs = Math.min(MAX_GROWTH_MS, old + ms);
  if (!plant.firstMatured && plant.growthMs === MAX_GROWTH_MS) {
    plant.firstMatured = true;
    issueBud(plant);
  }
  return old !== plant.growthMs;
}
