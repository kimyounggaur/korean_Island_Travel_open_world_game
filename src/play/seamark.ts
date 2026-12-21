/** 위치는 감춰도 물높이는 그대로 전달한다. 가짜 원점이나 빈 항적을 만들지 않는다. */
export function chartFrame<T extends { lv?: number }>(now: T | null, hiddenPlayer: boolean) {
  return { player: hiddenPlayer ? null : now, level: now?.lv };
}

/** 배의 +z가 남쪽이다. 북쪽을 0으로 하는 시계 방향 8방위로 바꾼다. */
export function compassIndex(h: number): number {
  const octant = Math.round((Math.PI - h) * 4 / Math.PI);
  return (octant % 8 + 8) % 8;
}
