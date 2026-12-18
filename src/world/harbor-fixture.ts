/**
 * 시험 항구(항구 상세 설계서 10장 F-2-2).
 * 개발 서버에서 주소에 `?harbor=test`를 붙였을 때만 쓰는, 지어낸 방파제 하나와 대합실 하나다.
 * 이 파일은 `src/main.ts`의 `import.meta.env.DEV` 가지 안에서만 불러서 배포 빌드에는 들어가지 않는다
 * (시험 통로 `window.__iiv`와 같은 약속. AGENT_RULES 23). 새어 들어가면 배포 점검이 아래 id의 `__iiv` 글자를 찾아 실패한다.
 * 좌표는 모두 게임 m(`toGamePlaces`를 거친 장소)다.
 */
import { checkHarborOnTerrain, findShelterSpot, type GroundFn, type HarborCheck } from './harbor';
import { bearingDir, type Breakwater, type Pier, type Places, type Shelter } from './places';

export const TEST_BW_ID = '__iiv-test-bw';
export const TEST_SHELTER_ID = '__iiv-test-shelter';

/** 선착장에서 방파제 뿌리까지: 오른쪽으로 20 m, 뭍 쪽으로 4 m */
export const TEST_BW_SIDE = 20;
export const TEST_BW_INLAND = 4;
/** 첫 구간 28 m, 오른쪽으로 30도 꺾어 둘째 구간 16 m */
export const TEST_BW_LEGS = [28, 16] as const;
export const TEST_BW_TURN_DEG = 30;

/**
 * 선착장 기준으로 놓은 시험 방파제. 선착장과 같은 방향(바다 쪽)으로 뻗고, 테트라포드는 선착장의 반대쪽(오른쪽)에 있으며
 * 머리에 등대가 있다. 설계서 2-2의 시제품과 같은 놓임이다.
 */
export function testBreakwater(pier: Pier): Breakwater {
  const [dx, dz] = bearingDir(pier.dirDeg);
  const px = -dz; // 선착장에서 오른쪽
  const pz = dx;
  const r0: [number, number] = [pier.x + px * TEST_BW_SIDE - dx * TEST_BW_INLAND, pier.z + pz * TEST_BW_SIDE - dz * TEST_BW_INLAND];
  const p1: [number, number] = [r0[0] + dx * TEST_BW_LEGS[0], r0[1] + dz * TEST_BW_LEGS[0]];
  const a = (TEST_BW_TURN_DEG * Math.PI) / 180;
  const ex = dx * Math.cos(a) - dz * Math.sin(a);
  const ez = dx * Math.sin(a) + dz * Math.cos(a);
  const p2: [number, number] = [p1[0] + ex * TEST_BW_LEGS[1], p1[1] + ez * TEST_BW_LEGS[1]];
  return { id: TEST_BW_ID, name: TEST_BW_ID, pts: [r0, p1, p2], armor: 'right', light: { color: 'green', sec: 5 } };
}

export interface TestHarbor {
  /** 시험 항구가 더해진 장소(게임 좌표). 선착장이 없으면 원래 장소 그대로 */
  places: Places | null;
  breakwater: Breakwater | null;
  shelter: Shelter | null;
  /** 지형과 맞는지 검사한 결과(3-3). 시험 항구가 지형에 어긋나면 오류가 나온다. 검사할 수 없으면 null */
  check: HarborCheck | null;
}

/**
 * 장소(게임 좌표)의 첫 선착장 기준으로 시험 방파제와 대합실 하나를 더한다.
 * 대합실은 `findShelterSpot`으로 찾은 자리이고, 맞는 자리가 없으면 없다.
 */
export function withTestHarbor(gp: Places | null, terrain: GroundFn, opts: { highWater?: number } = {}): TestHarbor {
  const pier = gp?.piers[0];
  if (!gp || !pier) return { places: gp, breakwater: null, shelter: null, check: null };
  const breakwater = testBreakwater(pier);
  const spot = findShelterSpot(pier, terrain, { highWater: opts.highWater, breakwaters: [breakwater] });
  const shelter: Shelter | null = spot ? { id: TEST_SHELTER_ID, name: TEST_SHELTER_ID, x: spot.x, z: spot.z, dirDeg: spot.dirDeg } : null;
  const places: Places = { ...gp, breakwaters: [breakwater], shelters: shelter ? [shelter] : [] };
  const check = checkHarborOnTerrain(places, terrain, { highWater: opts.highWater ?? 4.03 });
  return { places, breakwater, shelter, check };
}
