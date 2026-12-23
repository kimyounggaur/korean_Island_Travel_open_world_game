import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { neighbors } from '../data/neighbors';
import { neighborArt, neighborArtLabels } from './neighbor-art';
import { neighborCardMarkup } from './neighbor-card';
import { canEnterGimpoTraining, enableGimpoTraining } from '../gimpo/entry';
import { NEIGHBOR_CARD_T as T } from './texts';

const css = readFileSync('src/ui/neighbor.css', 'utf8');
// 해도의 점은 승인 장부에서 위치까지 승인한 섬에만 있다
const placed = (JSON.parse(readFileSync('data/geo/gimpo-review.json', 'utf8')) as { id: string; story: string; point: string }[])
  .filter((r) => r.story === 'approved' && r.point === 'approved').map((r) => r.id);

describe('공용 김포 관찰 삽화', () => {
  it('네 장은 같은 논리 좌표와 고정 원그림, 기록 층 하나를 갖는다', () => {
    expect(neighbors).toHaveLength(4);
    for (const item of neighbors) {
      const svg = neighborArt(item.artKey);
      expect(svg).toContain('viewBox="0 0 320 132"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg.match(/class="neighbor-art-base"/g)).toHaveLength(1);
      expect(svg.match(/class="neighbor-art-record"/g)).toHaveLength(1);
      expect(svg).toContain('class="neighbor-art-record" opacity="0"');
      expect(svg).not.toMatch(/<(?:image|script)\b|\bhref=/);
    }
  });

  it('부래도는 다리 계획을 원그림에 표시하고 물길과 갯벌은 기록에서만 표시한다', () => {
    const [base, record] = neighborArt('bridge').split('class="neighbor-art-record"');
    expect(base).toContain(T.bridgePlan);
    expect(base).not.toContain(T.bridgeChannel);
    expect(record).toContain(T.bridgeChannel);
    expect(record).toContain(T.bridgeMudflat);
    expect(base).toContain('M53 87V36 M267 87V36');
    expect(record).toContain('M112 82h46l-7 10h-29Z');
  });

  it('유도는 처음 그림에서 이름을 아직 적지 않고 덧그림으로 넓적한 부리만 안내한다', () => {
    const [base, record] = neighborArt('bird').split('class="neighbor-art-record"');
    expect(base).not.toContain(T.birdName);
    expect(base).not.toContain(T.birdBill);
    expect(record).toContain('cx="237" cy="75" r="18" fill="none"');
    expect(record).toContain(T.birdName);
    expect(record).toContain(T.birdBill);
    expect(neighborArtLabels('bird', 'base')).toEqual([]);
    expect(neighborArtLabels('bird', 'record')).toEqual([T.birdName,T.birdBill]);
  });

  it('김포 독도는 같은 점에 두 이름의 선이 닿는다', () => {
    const svg = neighborArt('name');
    const [base, record] = svg.split('class="neighbor-art-record"');
    expect(svg.match(/data-art-anchor="island"/g)).toHaveLength(1);
    expect(base).toContain(T.nameOld);
    expect(base).not.toContain(T.nameNew);
    expect(base).toContain('M80 59 L160 100');
    expect(record).toContain('M239 59 L160 100');
    expect(record).toContain(T.nameNew);
  });

  it('백마도의 나무와 벤치는 실제 시설이 아닌 점선과 상상 표기로 보인다', () => {
    const [base, record] = neighborArt('future').split('class="neighbor-art-record"');
    expect(base).not.toContain(T.futureLabel);
    expect(record).toContain('stroke-dasharray="5 3"');
    expect(record).toContain(T.futureLabel);
    expect(neighborArtLabels('future', 'record')).toEqual([T.futureLabel]);
  });

  it('기록만 불투명도로 전환하며 움직임 줄이기와 큰 글자 대응이 있다', () => {
    expect(css).toContain('transition:opacity 180ms');
    expect(css).toContain('.neighbor-card[data-layer="record"] .neighbor-art-record { opacity:1 }');
    expect(css).not.toMatch(/neighbor-art-base[^{}]*\{[^{}]*transform/);
    expect(css).toContain('prefers-reduced-motion:reduce');
    expect(css).toContain('html[data-calm="1"]');
    expect(css).toContain('@container (max-width:248px)');
    expect(css).toContain('html[data-big="1"]');
  });
});

describe('김포 관찰 카드 원고', () => {
  it('첫 질문·기록·자료·출처 시점·대체 문구와 닫기 버튼이 모두 있다', () => {
    for (const item of neighbors) {
      const markup = neighborCardMarkup(item);
      for (const text of [item.label,item.question,item.prompt,item.answer,item.baseAlt,T.notice,T.sources,T.published,T.reviewed,T.close].filter(t => t !== T.published || item.topic !== 'name')) {
        expect(markup).toContain(text);
      }
      expect(markup).toContain('data-layer="base"');
      expect(markup).toContain('data-layer-copy="record" aria-hidden="true"');
      expect(markup).toContain('aria-pressed="false"');
      expect(markup).toContain('aria-expanded="false"');
      expect(markup).toContain('role="status"');
      expect(markup).not.toMatch(/<a\s|data-visit|data-travel|[\d]{4}-\d{1,2}-\d{1,2}/);
    }
  });

  it('G-4 후보 두 섬의 별도 가상 연습만 노출하고 실제 입도나 지도 데이터를 약속하지 않는다', () => {
    for (const item of neighbors) {
      const allowed = item.id === 'gp-buraedo' || item.id === 'gp-baengmado';
      const markup = neighborCardMarkup(item);
      expect(canEnterGimpoTraining(item.id, true)).toBe(allowed);
      expect(canEnterGimpoTraining(item.id, false)).toBe(false);
      expect(markup.includes('neighbor-training')).toBe(allowed && enableGimpoTraining);
      expect(markup).toContain(allowed && enableGimpoTraining ? T.trainingNotice : T.observeOnly);
      expect(item.at !== null).toBe(placed.includes(item.id));
      expect(item.action).toBe('observe');
    }
    expect(canEnterGimpoTraining('not-an-island', true)).toBe(false);
  });

  it('해도 카드에서는 기존 닫기와 정보 더 보기 단추를 사용한다', () => {
    const markup = neighborCardMarkup(neighbors[0], true);
    expect(markup).not.toContain('neighbor-close');
  });

  it('그림 오류가 생겨도 대체 문구와 기록 전환을 유지한다', () => {
    const item = neighbors[0];
    const markup = neighborCardMarkup(item, false,'err','');
    expect(markup).toContain('neighbor-figure art-missing');
    expect(markup).toContain(item.baseAlt);
    expect(markup).toContain(T.artError);
    expect(markup).toContain(T.showRecord);
  });
});
