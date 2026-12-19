/**
 * 이웃 섬의 320×132 교육용 개념 그림.
 * 지형이나 실측 현황을 가져오는 그림이 아니며 모든 표식은 카드 내부의 개념 좌표다.
 * 원그림은 바뀌지 않고 기록 층만 전환한다.
 */
import type { Topic } from '../data/neighbors';
import { esc } from './html';
import { NEIGHBOR_CARD_T as T } from './texts';

type ArtLayers = { base: string; record: string };

/** 각 도형의 글씨는 보이는 설명이다. 읽기용 문구는 관찰 카드 DOM이 제공한다. */
function caption(x: number, y: number, text: string, anchor = 'middle', color = '#3c2a1c'): string {
  return `<text class="neighbor-art-label" x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-size="15.5" font-weight="600">${esc(text)}</text>`;
}

function waterlines(parts: string): string {
  return `<path d="${parts}" fill="none" stroke="#417e7b" stroke-opacity=".56" stroke-width="1.25" stroke-linecap="round"/>`;
}

function bridge(): ArtLayers {
  return {
    base: `
      <path d="M0 91 H320 V132 H0Z" fill="#aacfc7"/>
      <path d="M0 53 22 54 33 67 53 77V91H0Z M320 53 299 54 288 66 267 77V91H320Z" fill="#b9b18b" stroke="#8b856b" stroke-width="1.4"/>
      <path d="M0 50 22 54 33 67 53 77 M320 50 299 54 288 66 267 77" fill="none" stroke="#627c5b" stroke-width="5" stroke-linecap="round"/>
      ${waterlines('M70 100h28 M184 113h36 M215 96h27 M103 124h22 M8 110h18 M268 122h34')}
      <g stroke="#68543d" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M53 87V36 M267 87V36" stroke="#ad8b57" stroke-width="8"/>
        <path d="M53 34V87 M267 34V87" stroke-width="1.8"/>
        <path d="M4 63 53 38 Q160 86 267 38 L316 63" stroke-width="2.1"/>
        <path d="M77 48v17 M104 57v8 M132 62v3 M188 62v3 M216 57v8 M243 48v17" stroke-width="1.4"/>
        <path d="M20 65H300" stroke="#876540" stroke-width="7"/>
        <path d="M20 62H300" stroke="#e3c98b" stroke-width="1.6"/>
      </g>
      ${caption(160, 23, T.bridgePlan)}`,
    record: `
      <path d="M0 91H53L74 98 59 103 38 108H0Z M267 91H320V108H284L243 102 247 97Z" fill="#bfa382" stroke="#927653" stroke-width="1.5"/>
      <path d="M5 97h26 M26 104h23 M279 97h18 M273 104h36" stroke="#927653" stroke-opacity=".8" stroke-width="1.25" stroke-linecap="round"/>
      <g stroke="#795b38" stroke-linejoin="round" stroke-linecap="round">
        <path d="M112 82h46l-7 10h-29Z" fill="#aa663e" stroke-width="1.5"/>
        <path d="M127 82V74h14l6 8Z" fill="#faf3d9" stroke-width="1.2"/>
        <path d="M130 77h7" stroke="#245e61" stroke-width="2"/>
      </g>
      ${waterlines('M118 96h36 M125 100h22 M162 94h26 M101 90h10')}
      ${caption(269, 121, T.bridgeMudflat, 'middle')}
      ${caption(148, 121, T.bridgeChannel, 'middle', '#245e61')}
      <path d="M268 109v-4 M148 108v-7" stroke="#245e61" stroke-width="1.2" fill="none"/>
      `,
  };
}

function bird(): ArtLayers {
  return {
    base: `
      <path d="M0 93 Q48 83 88 94T160 94T231 92T320 91V132H0Z" fill="#c9ddcf"/>
      <path d="M0 105Q34 98 65 103L89 112 75 132H0Z" fill="#c3bd8e"/>
      ${waterlines('M96 118h24 M157 109h30 M237 117h35 M280 93h34 M23 111h24')}
      <g stroke="#4f4b3b" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M125 91 129 110 123 119h-9 M148 91l4 19-3 6h-9"/>
      </g>
      <path d="M82 80 Q97 85 95 97 Q113 105 138 99 Q159 96 163 81 Q165 67 176 58 Q183 56 185 48 Q178 34 169 37 Q155 38 154 56 Q149 68 141 73 Q109 61 93 76 Z" fill="#fffdf2" stroke="#8c9789" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M101 85 Q122 72 145 83 Q137 94 109 96" fill="#e8e9db" stroke="#b4bead" stroke-width="1.15"/>
      <path d="M173 44q5-2 8 2" fill="none" stroke="#34382d" stroke-width="1.5"/>
      <circle cx="175" cy="45" r="2.15" fill="#30372d"/>
      <path d="M182 46 Q194 48 217 65 Q225 65 236 68 Q244 70 248 76 Q245 82 237 82 Q226 79 222 75 L181 52Z" fill="#292e29" stroke="#222720" stroke-width="1.25"/>
      <path d="M192 52Q214 67 236 73" fill="none" stroke="#515c4b" stroke-width="1.25" stroke-linecap="round"/>`,
    record: `
      <circle cx="237" cy="75" r="18" fill="none" stroke="#554393" stroke-width="2"/>
      <path d="M250 63l17-26M136 34v18" fill="none" stroke="#554393" stroke-width="1.3" stroke-linecap="round"/>
      ${caption(136, 28, T.birdName, 'middle', '#554393')}
      ${caption(270, 30, T.birdBill, 'middle', '#554393')}`,
  };
}

function nameTag(x: number, text: string): string {
  return `<rect x="${x - 58}" y="27" width="116" height="32" rx="7" fill="#f7eaca" stroke="#554393" stroke-width="1.5"/>${caption(x, 48, text, 'middle', '#554393')}`;
}

function sameName(): ArtLayers {
  return {
    base: `
      <path d="M0 75 Q62 64 123 79T229 80T320 73V132H0Z" fill="#c2d7cd"/>
      ${waterlines('M14 90h30 M238 97h40 M59 119h39 M201 120h21 M271 110h38')}
      ${caption(160, 19, T.nameRiver, 'middle', '#245e61')}
      <path d="M80 59 L160 100" fill="none" stroke="#554393" stroke-width="1.7"/>
      ${nameTag(80, T.nameOld)}
      <path data-art-anchor="island" d="M160 91 169 100 160 109 151 100Z" fill="#554393" stroke="#f9f0d8" stroke-width="1.6" stroke-linejoin="round"/>`,
    record: `
      <path d="M239 59 L160 100" fill="none" stroke="#554393" stroke-width="1.7"/>
      ${nameTag(239, T.nameNew)}
      <circle cx="160" cy="100" r="15" stroke="#554393" stroke-width="2" fill="none"/>`,
  };
}

function future(): ArtLayers {
  const tree = (x: number): string => `<path d="M${x} 73V49m0 17-7-6m7 2 6-5 M${x - 15} 48q4-17 15-19 11 2 15 19 0 14-15 14t-15-14Z"/>`;
  return {
    base: `
      <path d="M0 69 Q56 54 106 72T201 69T320 68V132H0Z" fill="#bad1a0" stroke="#9eb88b" stroke-width="1.3"/>
      <path d="M0 92 Q66 79 126 89T222 91T320 90V132H0Z" fill="#b4d0c8" stroke="#90b7af" stroke-width="1.2"/>
      ${waterlines('M13 112h27 M74 104h25 M149 119h38 M214 107h21 M265 121h31')}
      <path d="M24 77l4-5m0 5 4-4 M119 78l4-5m0 5 5-4 M280 78l4-6m0 6 4-3" stroke="#58784e" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
    record: `
      <g stroke="#554393" fill="none" stroke-width="1.75" stroke-dasharray="5 3" stroke-linejoin="round" stroke-linecap="round">
        ${tree(58)}${tree(94)}${tree(258)}
        <path d="M138 56h54v12h-54Z M138 69h54v6h-54Z M145 75v5m40-5v5"/>
      </g>
      <rect x="100" y="5" width="120" height="26" rx="6" fill="#f7eaca" stroke="#554393" stroke-width="1.5" stroke-dasharray="5 3"/>
      ${caption(160, 23, T.futureLabel, 'middle', '#554393')}`,
  };
}

const layers: Record<Topic, () => ArtLayers> = { bridge, bird, name: sameName, future };

/** 삽화는 인라인 SVG 한 장이다. 외부 요청·캔버스·비동기 파일 로딩이 필요 없다. */
export function neighborArt(topic: Topic): string {
  const make = layers[topic];
  if (!make) return '';
  const { base, record } = make();
  return `<svg viewBox="0 0 320 132" class="neighbor-art" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <rect width="320" height="132" fill="#faf1d8"/>
    <g class="neighbor-art-base">${base}</g>
    <g class="neighbor-art-record" opacity="0">${record}</g>
  </svg>`;
}

/** 좁은 그림에서는 작은 SVG 글자를 숨기고 실제 크기의 설명을 그림 아래에 둔다. */
export function neighborArtLabels(topic: Topic, layer: 'base' | 'record'): string[] {
  if (topic === 'bridge') return layer === 'base' ? [T.bridgePlan] : [T.bridgePlan, T.bridgeMudflat, T.bridgeChannel];
  if (topic === 'bird') return layer === 'base' ? [] : [T.birdName, T.birdBill];
  if (topic === 'name') return layer === 'base' ? [T.nameRiver, T.nameOld] : [T.nameRiver, T.nameOld, T.nameNew];
  if (topic === 'future') return layer === 'base' ? [] : [T.futureLabel];
  return [];
}
