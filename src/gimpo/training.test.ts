import { describe, expect, it } from 'vitest';
import {
  TRAINING_CONFIGS, getTrainingConfig, trainingHeight, trainingBoatDepth,
  trainingDeckHeight, trainingWalkHeight, createTrainingState, stepTraining,
  trainingAction, trainingCanAction, trainingDepart, trainingActionLabel,
  TRAINING_DOCK_RANGE, type TrainingState, type TrainingConfig,
} from './training';
import { DRAFT } from '../play/boat';

const noInput = { steer: 0, throttle: 0 };
const run = (s: TrainingState, c: TrainingConfig, input: Parameters<typeof stepTraining>[2], seconds: number) => {
  for (let i = 0; i < Math.ceil(seconds / .05); i++) stepTraining(s, c, input, .05);
};
const mooredState = (c: TrainingConfig) => {
  const s = createTrainingState(c);
  Object.assign(s.boat, c.dock.berth, {v: 0});
  expect(trainingAction(s, c)).toBe(true);
  return s;
};

describe('김포 가상 연습 지형', () => {
  it('부래도와 백마도만 별도 연습을 제공한다', () => {
    expect(Object.keys(TRAINING_CONFIGS)).toEqual(['gp-buraedo', 'gp-baengmado']);
    expect(getTrainingConfig('gp-yudo')).toBeUndefined();
    expect(getTrainingConfig('gp-dokdo')).toBeUndefined();
    expect(getTrainingConfig('__proto__')).toBeUndefined();
  });

  for (const c of Object.values(TRAINING_CONFIGS)) {
    describe(c.id, () => {
      it('공유 높이 함수로 깊은 출항점, 가상 부두, 마른 땅, 전망 지점을 검증한다', () => {
        expect(trainingHeight(c, c.island.x, c.island.z)).toBeGreaterThan(2);
        expect(trainingBoatDepth(c, c.spawn.x, c.spawn.z)).toBeGreaterThan(DRAFT + 1);
        expect(trainingBoatDepth(c, c.dock.berth.x, c.dock.berth.z)).toBeGreaterThan(DRAFT + 1);
        expect(trainingDeckHeight(c, c.dock.gangway.x, c.dock.gangway.z)).toEqual(c.dock.height);
        expect(trainingWalkHeight(c, c.spawn.x, c.spawn.z)).toBeNull();
        expect(trainingWalkHeight(c, c.viewpoint.x, c.viewpoint.z)).not.toBeNull();
        expect(trainingBoatDepth(c, c.dock.gangway.x, c.dock.gangway.z)).toBe(0);
        // Every sampled point on the marked route is walkable.
        for (let k = 1; k < c.route.length; k++) {
          for (let j = 0; j <= 50; j++) {
            const u = j / 50;
            const a = c.route[k-1], b = c.route[k];
            expect(trainingWalkHeight(c, a.x + (b.x-a.x)*u, a.z + (b.z-a.z)*u)).not.toBeNull();
          }
        }
      });

      it('조종, 감속, 정박, 하선, 왕복 이동, 재승선과 출항을 실제 상태로 연결한다', () => {
        const s = createTrainingState(c);
        expect(trainingAction(s, c)).toBe(false);
        expect(s.mode).toBe('boat');
        expect(trainingActionLabel(s)).toBe('정박하기');
        // Travel to the designated side berth while holding straight.
        for (let i = 0; i < 200; i++) {
          stepTraining(s, c, { steer: 0, throttle: 1 }, .05);
          if (s.boat.x > c.dock.berth.x - 5) break;
        }
        expect(s.boat.x).toBeGreaterThan(c.spawn.x + 20);
        expect(trainingCanAction(s, c)).toBe(false); // moving too fast
        run(s, c, {...noInput, brake:true}, 1.5);
        expect(Math.abs(s.boat.v)).toBeLessThan(.1);
        expect(Math.abs(s.boat.x-c.dock.berth.x)).toBeLessThan(TRAINING_DOCK_RANGE);
        expect(trainingAction(s, c)).toBe(true);
        expect(s.mode).toBe('moored');
        const berth = { x:s.boat.x, z:s.boat.z };
        run(s,c,{steer:1,throttle:1},1);
        expect({ x:s.boat.x,z:s.boat.z }).toEqual(berth);
        expect(trainingActionLabel(s)).toBe('하선하기');
        expect(trainingAction(s,c)).toBe(true);
        expect(s.mode).toBe('walk');
        expect(trainingActionLabel(s)).toBe('승선하기');
        run(s,c,{steer:0,throttle:1},4);
        expect(s.walker.x).toBeGreaterThan(c.dock.gangway.x + 10);
        expect(trainingAction(s,c)).toBe(false);
        expect(trainingDepart(s,c)).toBe(false);
        run(s,c,{steer:0,throttle:-1},4);
        expect(trainingAction(s,c)).toBe(true);
        expect(s.mode).toBe('moored');
        expect(trainingDepart(s,c)).toBe(true);
        expect(s.mode).toBe('boat');
        run(s,c,{steer:0,throttle:-1},2);
        expect(s.boat.x).toBeLessThan(berth.x);
      });

      it('정박 조건의 방향, 속도와 부두를 가로지르는 접근을 차단한다', () => {
        const s = createTrainingState(c);
        Object.assign(s.boat,c.dock.berth,{h:c.dock.berth.h + Math.PI,v:0});
        expect(trainingAction(s,c)).toBe(false);
        Object.assign(s.boat,c.dock.berth,{v:3});
        expect(trainingAction(s,c)).toBe(false);
        Object.assign(s.boat,c.dock.gangway,{h:c.dock.berth.h,v:0});
        expect(trainingAction(s,c)).toBe(false);
      });

      it('뭍이나 바다, 경계에 들어가지 못하고 큰 시간 간격에서도 위치를 건너뛰지 않는다', () => {
        const s = createTrainingState(c);
        run(s,c,{steer:0,throttle:1},35);
        expect(trainingBoatDepth(c,s.boat.x,s.boat.z)).toBeGreaterThanOrEqual(DRAFT);
        expect(s.boat.x).toBeLessThan(c.island.x);
        const before = s.boat.x;
        stepTraining(s,c,{steer:0,throttle:1},10000);
        expect(Math.abs(s.boat.x-before)).toBeLessThan(2);

        const w = mooredState(c);
        expect(trainingAction(w,c)).toBe(true);
        w.walker.yaw = 0;
        run(w,c,{steer:0,throttle:1},15);
        expect(trainingWalkHeight(c,w.walker.x,w.walker.z)).not.toBeNull();
        expect(w.walker.z).toBeLessThan(c.dock.z + c.dock.width);
      });

      it('전망 지점은 가상 섬의 보행 상태로만 도달하며 돌아온 배를 유지한다', () => {
        const s=mooredState(c);
        trainingAction(s,c);
        // Use the same continuous movement used for route walking, towards each route vertex.
        for (let i=1; i<c.route.length; i++) {
          const p=c.route[i];
          for (let j=0; j<500 && Math.hypot(p.x-s.walker.x,p.z-s.walker.z)>.25; j++) {
            s.walker.yaw=Math.atan2(p.x-s.walker.x,p.z-s.walker.z);
            stepTraining(s,c,{steer:0,throttle:1},.05);
          }
          expect(Math.hypot(p.x-s.walker.x,p.z-s.walker.z)).toBeLessThan(.5);
        }
        expect(s.visitedViewpoint).toBe(true);
        expect(s.boat.x).toBe(c.dock.berth.x);
        expect(s.boat.z).toBe(c.dock.berth.z);
      });
    });
  }
});
