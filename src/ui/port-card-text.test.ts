import { describe, expect, it } from 'vitest';
import type { PortPlan } from '../play/port-travel';
import { portArrivalText, portCardText, round10 } from './port-card-text';
import { MAP_T, PORT_T } from './texts';

const base = { ok: true, dist: 247, fromPier: 6, x: 12, z: 30, h: 0 } as const;
type PortRefusal = Exclude<Extract<PortPlan, { ok: false }>['why'], 'pool' | 'cut'>;

describe('항구 카드 문구와 거리(항구 바로가기 설계 부록 B)', () => {
  it.each([[0, 10], [4, 10], [31, 30], [146, 150], [254, 250], [255, 260]])(
    '%s 게임 m를 %s로 표시한다', (m, displayed) => expect(round10(m)).toBe(displayed),
  );

  it('장소 목록, 범례, 실행/복귀 문구', () => {
    expect(PORT_T.listH).toBe('항구');
    expect(PORT_T.symbol).toBe('배로 바로 갈 수 있는 항구');
    expect(PORT_T.go).toBe('이 항구로 가기');
    expect(MAP_T.detail.game).toBe('게임으로 돌아가기');
  });

  it('바로 옆에 닿는 경우', () => {
    expect(portCardText({ ...base, kind: 'beside' })).toEqual({
      dist: '지금 배 자리에서 곧게 약 250 게임 m',
      where: '닿으면 선착장 바로 옆에 배를 대요.',
      note: '바로 옮겨 가므로 바다 시간은 그대로예요.',
      ok: true,
    });
  });
  it('물이 빠져 떨어진 곳에 닿는 경우', () => {
    expect(portCardText({ ...base, kind: 'off', fromPier: 31 }).where)
      .toBe('물이 빠져 선착장에서 약 30 m 떨어진 곳에 닿아요.');
  });
  it('앞바다가 끊겨 바깥에 닿는 경우에는 배에서 잰 거리와 선착장에서 잰 거리를 구분한다', () => {
    expect(portCardText({ ...base, kind: 'outside', fromPier: 146 })).toEqual({
      dist: '지금 배 자리에서 곧게 약 250 게임 m',
      where: '물이 많이 빠져 선착장 앞바다가 지금 배가 있는 물길과 끊겼어요. 선착장에서 약 150 m 떨어진 바깥 바다에 닿아요.',
      note: '바로 옮겨 가므로 바다 시간은 그대로예요.',
      ok: true,
    });
  });

  const refusals: [PortRefusal, string][] = [
    ['walking', '걷는 동안에는 갈 수 없어요. 배에 오른 뒤 가세요.'],
    ['grounded', '배가 얹혀 있어요. [밀어내기]로 띄운 뒤 갈 수 있어요.'],
    ['pushing', '배를 밀어내는 중이에요. 끝난 뒤 갈 수 있어요.'],
    ['skipping', '시간을 건너뛰는 중이에요. 끝난 뒤 갈 수 있어요.'],
    ['here', '배가 이미 이 항구 앞에 있어요.'],
    ['berth', '현재 물때에는 안전한 선착장 하선 자리가 없어요. 물때가 바뀐 뒤 다시 확인해 주세요.'],
    ['missed', '물때를 놓쳤어요. [배에서 다시 시작]을 누른 뒤 갈 수 있어요.'],
  ];
  it.each(refusals)('%s 거절 사유와 실행 불가, 빈 도착 설명', (why, note) => {
    expect(portCardText({ ok: false, why, dist: 400 })).toEqual({
      dist: '지금 배 자리에서 곧게 약 400 게임 m', where: '', note, ok: false,
    });
  });

  it.each([[0, '5분'], [2, '5분'], [42, '40분'], [60, '1시간'], [83, '1시간 25분'],
    [118, '2시간'], [131, '2시간 10분'], [1500, '25시간']] as const)(
    '%s분 대기를 %s으로 표시한다', (min, text) => expect(PORT_T.wait(min)).toBe(text),
  );
  it('끊긴 웅덩이에서 다시 이어질 때를 알린다', () => {
    expect(portCardText({ ok: false, why: 'pool', dist: 800, reopenMin: 83 })).toEqual({
      dist: '지금 배 자리에서 곧게 약 800 게임 m',
      where: '',
      note: '지금 배가 있는 물길이 큰 바다와 끊겨 있어요. 물이 차오르면(바다 시간 약 1시간 25분 뒤) 갈 수 있어요.',
      ok: false,
    });
  });
  it('항구 가까이에 자리가 없을 때도 대기 시각을 알린다', () => {
    expect(portCardText({ ok: false, why: 'cut', dist: 800, reopenMin: 42 }).note).toBe(
      '물이 많이 빠져 이 항구 가까이에 배를 댈 곳이 없어요. 물이 차오르면(바다 시간 약 40분 뒤) 갈 수 있어요.',
    );
  });
  it.each(['cut', 'pool'] as const)('다시 이어지는 시각을 찾지 못한 %s', (why) => {
    for (const reopenMin of [null, undefined, NaN, Infinity, -1]) {
      const view = portCardText({ ok: false, why, dist: 800, reopenMin });
      expect(view.note).toContain('물이 차오를 때까지 기다리세요.');
      expect(view.where).toBe('');
      expect(view.ok).toBe(false);
    }
  });
  it('권역 자료나 계획이 없을 때는 빈 카드이며 실행 불가다', () => {
    expect(portCardText(null)).toEqual({ dist: '', where: '', note: '', ok: false });
  });
  it('잘못된 좌표/거리의 계획은 버튼 활성화에 쓰지 않는다', () => {
    const invalid: Extract<PortPlan, { ok: true }>[] = [
      { ...base, kind: 'beside', dist: NaN }, { ...base, kind: 'off', fromPier: -1 },
      { ...base, kind: 'off', h: Infinity },
    ];
    for (const plan of invalid) {
      const view = portCardText(plan);
      expect(view.ok).toBe(false);
      expect(view.where).toBe('');
      expect(view.note).toBe(PORT_T.failed);
      expect(view.dist).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe('항구 이동 성공의 도착 알림', () => {
  it('세 종류에서 도착과 선분 거리를 올바르게 표현한다', () => {
    expect(portArrivalText('대이작 선착장', { ...base, kind: 'beside' }))
      .toBe('대이작 선착장에 닿았어요.');
    expect(portArrivalText('대이작 선착장', { ...base, kind: 'off', fromPier: 48 }))
      .toBe('물이 빠져 대이작 선착장에서 약 50 m 떨어진 곳에 닿았어요.');
    expect(portArrivalText('대이작 선착장', { ...base, kind: 'outside', fromPier: 176 }))
      .toBe('물이 많이 빠져 대이작 선착장 바깥 바다에 닿았어요. 선착장까지 약 180 m예요.');
  });
  it('사용자에게 재선택이 필요한 이유를 알린다', () => {
    expect(PORT_T.failed).toBe('지금은 갈 수 없어요. 해도의 항구 카드를 다시 열어 보세요.');
  });
});
