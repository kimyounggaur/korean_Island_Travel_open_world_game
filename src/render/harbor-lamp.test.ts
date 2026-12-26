import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { LightSpec } from '../world/harbor-plan';
import { HarborLamp, LAMP, blinkLevel, lampDiameter, lampLevel, nightFade, nightOf } from './harbor-lamp';

/** sea.U.uLight는 0.35 + 0.65 × 낮(0~1)이다 */
const uLightOf = (day: number) => 0.35 + 0.65 * day;
const spec = (x = 0, z = 0): LightSpec => ({ x, z, y: 5.6, yaw: 0, lampY: 14.8, color: 'green', sec: 5, of: 'daeijak-bw' });

describe('밤의 정도와 켜짐(6-5)', () => {
  it('낮(uLight 1)은 밤 0, 한밤(uLight 0.35)은 밤 1', () => {
    expect(nightOf(1)).toBe(0);
    expect(nightOf(0.35)).toBeCloseTo(1, 12);
    expect(nightOf(uLightOf(0.5))).toBeCloseTo(0.5, 12);
  });

  it('밤이 0.15보다 작으면 끈다. 0.15 이상 0.35까지 서서히 켜고 그 뒤로는 모두 켠다', () => {
    expect(nightFade(0)).toBe(0);
    expect(nightFade(0.149)).toBe(0);
    expect(nightFade(0.15)).toBe(0);
    expect(nightFade(0.25)).toBeCloseTo(0.5, 12);
    expect(nightFade(0.35)).toBeCloseTo(1, 12);
    expect(nightFade(1)).toBe(1);
  });
});

describe('깜빡임(5초마다 한 번: 0.25초 밝아짐, 0.5초 머묾, 0.75초 어두워짐, 나머지 8%)', () => {
  it('모양: 0초 8%, 0.25초 100%, 0.75초까지 100%, 1.5초 8%, 5초 되돌이', () => {
    expect(blinkLevel(0, 5)).toBeCloseTo(0.08, 12);
    expect(blinkLevel(0.125, 5)).toBeCloseTo(0.54, 12);
    expect(blinkLevel(0.25, 5)).toBeCloseTo(1, 12);
    expect(blinkLevel(0.5, 5)).toBe(1);
    expect(blinkLevel(0.75, 5)).toBeCloseTo(1, 12);
    expect(blinkLevel(1.125, 5)).toBeCloseTo(0.54, 12);
    expect(blinkLevel(1.5, 5)).toBeCloseTo(0.08, 12);
    expect(blinkLevel(3, 5)).toBe(0.08);
    expect(blinkLevel(4.999, 5)).toBe(0.08);
    expect(blinkLevel(5, 5)).toBeCloseTo(blinkLevel(0, 5), 12);
    expect(blinkLevel(5.5, 5)).toBe(1);
    expect(blinkLevel(5 * 1000 + 0.5, 5)).toBe(1);
  });

  it('값은 늘 8%에서 100% 사이이고, 음수 시간에서도 같은 주기를 따른다', () => {
    for (let t = -12; t < 12; t += 0.037) {
      const v = blinkLevel(t, 5);
      expect(v).toBeGreaterThanOrEqual(0.08 - 1e-12);
      expect(v).toBeLessThanOrEqual(1 + 1e-12);
    }
    expect(blinkLevel(-4.5, 5)).toBeCloseTo(blinkLevel(0.5, 5), 12);
  });

  it('주기는 등대의 sec를 따른다(3초면 3초마다)', () => {
    expect(blinkLevel(3.5, 3)).toBe(1);
    expect(blinkLevel(2.9, 3)).toBe(0.08);
  });
});

describe('지금 밝기: 밤낮, 깜빡임, 흔들림 줄이기를 합친 값', () => {
  it('낮에는 어떤 시각에도 0이다', () => {
    for (const t of [0, 0.5, 1, 2.2, 4.7]) expect(lampLevel(1, t, 5, false)).toBe(0);
    expect(lampLevel(1, 0.5, 5, true)).toBe(0);
  });

  it('한밤에는 깜빡임 곡선을 그대로 따른다', () => {
    expect(lampLevel(0.35, 0.5, 5, false)).toBe(1);
    expect(lampLevel(0.35, 3, 5, false)).toBe(0.08);
  });

  it('흔들림 줄이기가 켜지면 깜빡이지 않고 60%로 늘 켜 둔다(밤에만)', () => {
    for (const t of [0, 0.5, 1, 2.2, 4.7, 5.5]) expect(lampLevel(0.35, t, 5, true)).toBe(LAMP.calm);
    expect(LAMP.calm).toBe(0.6);
    expect(lampLevel(1, 0.5, 5, true)).toBe(0);
  });

  it('해 질 녘(밤 0.25)에는 켜짐 정도의 절반으로 깜빡인다', () => {
    const u = uLightOf(0.75); // 밤 0.25
    expect(nightOf(u)).toBeCloseTo(0.25, 12);
    expect(lampLevel(u, 0.5, 5, false)).toBeCloseTo(0.5, 12);
    expect(lampLevel(u, 3, 5, false)).toBeCloseTo(0.04, 12);
  });
});

describe('거리에 따른 지름: 가까이 1.6 m, 120 m 밖은 점으로 보이게 키우고, 1400 m 밖은 끈다', () => {
  it('120 m 안은 1.6 m', () => {
    expect(lampDiameter(0)).toBe(1.6);
    expect(lampDiameter(30)).toBe(1.6);
    expect(lampDiameter(120)).toBe(1.6);
  });

  it('120 m 밖은 거리에 비례해 키워 화면에서 같은 크기로 보이게 한다', () => {
    expect(lampDiameter(240)).toBeCloseTo(3.2, 12);
    expect(lampDiameter(1400)).toBeCloseTo((1.6 * 1400) / 120, 12);
    // 지름 ÷ 거리가 같으면 화면에서 같은 크기다
    expect(lampDiameter(600) / 600).toBeCloseTo(lampDiameter(300) / 300, 12);
  });

  it('1400 m 밖은 0(끔)', () => {
    expect(lampDiameter(1400.01)).toBe(0);
    expect(lampDiameter(5000)).toBe(0);
  });
});

describe('HarborLamp(장면 객체, 화면 없이)', () => {
  const cam = (x: number, z: number) => {
    const c = new THREE.PerspectiveCamera(55, 1, 0.3, 3000);
    c.position.set(x, 8, z);
    return c;
  };

  it('불빛이 없으면 장면 객체를 만들지 않고 상태는 0개다', () => {
    const lamp = new HarborLamp([]);
    expect(lamp.points).toBeNull();
    lamp.update(cam(0, 0), 0.5, 0.35, false, 800);
    expect(lamp.state()).toMatchObject({ count: 0, level: 0, drawn: false });
    lamp.dispose();
  });

  it('불빛 하나당 점 하나, 그리기 한 번이고 낮에는 그리지 않는다', () => {
    const lamp = new HarborLamp([spec(10, 0)]);
    expect(lamp.points).not.toBeNull();
    expect(lamp.points!.geometry.getAttribute('position').count).toBe(1);
    lamp.update(cam(0, 0), 0.5, 1, false, 800);
    expect(lamp.points!.visible).toBe(false);
    expect(lamp.state()).toMatchObject({ count: 1, night: 0, level: 0, drawn: false, px: 0 });
  });

  it('밤에는 그리고, 깜빡임에 따라 밝기가 바뀐다. 주기 사이 8%에서도 완전히 꺼지지는 않는다', () => {
    const lamp = new HarborLamp([spec(10, 0)]);
    lamp.update(cam(0, 0), 0.5, 0.35, false, 800);
    expect(lamp.points!.visible).toBe(true);
    expect(lamp.state()).toMatchObject({ drawn: true, level: 1 });
    lamp.update(cam(0, 0), 3, 0.35, false, 800);
    expect(lamp.points!.visible).toBe(true);
    expect(lamp.state().level).toBe(0.08);
  });

  it('흔들림 줄이기가 켜지면 어느 시각에도 같은 밝기다', () => {
    const lamp = new HarborLamp([spec(10, 0)]);
    const seen = new Set<number>();
    for (let t = 0; t < 10; t += 0.1) {
      lamp.update(cam(0, 0), t, 0.35, true, 800);
      seen.add(lamp.state().level);
    }
    expect([...seen]).toEqual([0.6]);
  });

  it('1400 m 밖에서는 밤에도 그리지 않는다. 안으로 들어오면 다시 그린다', () => {
    const lamp = new HarborLamp([spec(0, 0)]);
    lamp.update(cam(2000, 0), 0.5, 0.35, false, 800);
    expect(lamp.points!.visible).toBe(false);
    lamp.update(cam(1300, 0), 0.5, 0.35, false, 800);
    expect(lamp.points!.visible).toBe(true);
  });

  it('가까이서는 지름이 가까울수록 크게, 120 m 밖에서는 거리에 상관없이 화면 크기가 같다(너무 크지 않게 잘림)', () => {
    const lamp = new HarborLamp([spec(0, 0)]);
    const px = (d: number) => {
      lamp.update(cam(d, 0), 0.5, 0.35, false, 800);
      return lamp.state().px;
    };
    expect(px(30)).toBeGreaterThan(px(60));
    // 120 m 밖: 지름 ÷ 거리가 같으므로 (높이 차이 때문에 거리가 조금 다르지만) 거의 같다
    expect(Math.abs(px(300) - px(900))).toBeLessThan(0.25);
    expect(px(300)).toBeGreaterThan(2);
    // 아주 가까워도 가장자리(64 px)를 넘지 않는다
    expect(px(1)).toBeLessThanOrEqual(LAMP.maxPx);
  });

  it('쓴 뒤에 치울 수 있다', () => {
    const lamp = new HarborLamp([spec(10, 0)]);
    expect(() => lamp.dispose()).not.toThrow();
  });
});

describe('연습 안개 속 등대', () => {
  it('낮에 안개가 끼면 순서대로 밝혀지고, 걷히면 기존 그림으로 돌아간다', () => {
    expect(lampLevel(1, 0.5, 5, false, 0)).toBe(0);
    expect(lampLevel(1, 0.5, 5, false, 0.5)).toBeCloseTo(0.4375);
    expect(lampLevel(1, 0.5, 5, false, 1)).toBeCloseTo(0.75);
    expect(lampLevel(1, 3, 5, false, 1)).toBeCloseTo(0.75 * LAMP.idle);
    expect(lampLevel(1, 5.5, 5, false, 1)).toBeCloseTo(lampLevel(1, 0.5, 5, false, 1));
    expect(lampLevel(1, 3, 5, true, 1)).toBeCloseTo(0.75 * LAMP.calm);
  });

  it('불빛 번짐은 커져도 같은 점·그리기 횟수이며 기존 최대 거리는 준수한다', () => {
    const lamp = new HarborLamp([spec(0, 0)]);
    const c = new THREE.PerspectiveCamera(55, 1, 0.3, 3000);
    c.position.set(140, 8, 0);
    // 밤과 짙은 연습 안개를 같은 거리에서 비교
    lamp.update(c, .5, .35, false, 720, 0);
    const before = lamp.state().px;
    lamp.update(c, .5, 1, false, 720, 1);
    expect(lamp.points?.geometry.getAttribute('position').count).toBe(1);
    expect(lamp.state().px).toBeCloseTo(before * 3);
    expect(lamp.state().drawn).toBe(true);
    lamp.update(c, .5, 1, false, 720, 0);
    expect(lamp.state().drawn).toBe(false);
    expect(lampDiameter(1400.01, 1)).toBe(0);
    lamp.dispose();
  });
});
