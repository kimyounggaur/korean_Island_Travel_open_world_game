import { puldeungSlowZone as terrainSlowZone } from './form';

/** 풀등의 게임 안 천천히 구역. 원 지형의 높이는 순간 물때 및 항구 시설과 독립적이다. */
export function puldeungSlowZone(
  regionId: string | null,
  bar: { x: number; z: number; name: string } | null,
  heightAt: (x: number, z: number) => number,
): ((x: number, z: number) => boolean) | undefined {
  if (regionId !== 'ijak' || bar?.name !== '풀등') return undefined;
  return terrainSlowZone(bar, heightAt);
}
