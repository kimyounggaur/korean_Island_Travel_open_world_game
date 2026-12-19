/** 롤북의 정확한 조작 순서를 보여 주는 작은 도식. 외부 파일과 실제 위치 자료를 사용하지 않는다. */
import { PIER_T } from './texts';
const T = PIER_T.diagramText;
const deck = `<rect x="18" y="12" width="324" height="208" rx="10" fill="#cae4df"/>
<path d="M18 183H342V220H18Z" fill="#e9d5ac"/><rect x="148" y="38" width="54" height="147" rx="2" fill="#ac8354" stroke="#664a2c" stroke-width="2"/>
<path d="M152 52H198M152 66H198M152 80H198M152 94H198M152 108H198M152 122H198M152 136H198M152 150H198M152 164H198M152 178H198" stroke="#d3ad73" stroke-width="2"/>
<rect x="158" y="178" width="34" height="27" fill="#c6a671" stroke="#664a2c" stroke-width="2"/>
<path d="M205 72V98M212 72V98M205 78H212M205 85H212M205 92H212" fill="none" stroke="#264e51" stroke-width="3" stroke-linecap="round"/>
<path d="M225 72Q239 47 253 72V108Q253 112 249 112H229Q225 112 225 108Z" fill="#fff5dc" stroke="#315d60" stroke-width="2"/>
<rect x="231" y="82" width="16" height="26" rx="3" fill="#245e61"/>`;

interface PierDiagram { alt: string; caption: string; body: string }
export const PIER_DIAGRAMS: Readonly<Record<string,PierDiagram>> = {
  disembark: {
    ...PIER_T.diagrams.disembark,
    body: deck + `<path d="M239 42V22M233 28L239 22 245 28" stroke="#245e61" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M270 48V91M264 84L270 91 276 84" stroke="#ad5f32" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M237 94H212M215 88L208 94 215 100" stroke="#245e61" stroke-width="3" fill="none" stroke-linecap="round"/>
      <text x="277" y="43" font-size="12">${T.reverse}</text><text x="255" y="22" font-size="12">${T.sea}</text><text x="139" y="91" font-size="12" text-anchor="end">${T.ladder}</text><text x="175" y="214" text-anchor="middle" font-size="12">${T.land}</text>`,
  },
  'return-boat': {
    ...PIER_T.diagrams.return,
    body: deck + `<circle cx="175" cy="194" r="8" fill="#d26843" stroke="#fff5dc" stroke-width="2"/>
      <path d="M175 185V82H209" stroke="#245e61" stroke-width="4" stroke-dasharray="6 5" fill="none" stroke-linecap="round"/>
      <path d="M201 76L209 82 201 88" stroke="#245e61" stroke-width="3" fill="none" stroke-linecap="round"/>
      <text x="138" y="141" text-anchor="end" font-size="12">${T.deck}</text><text x="138" y="190" text-anchor="end" font-size="12">${T.ramp}</text><text x="265" y="95" font-size="12">${T.boat}</text><text x="175" y="214" text-anchor="middle" font-size="12">${T.land}</text>`,
  },
  'local-map': {
    ...PIER_T.diagrams.map,
    body: `<rect x="18" y="12" width="324" height="208" rx="10" fill="#f1e5c7"/>
      <path d="M24 36Q71 12 134 47T161 117Q138 169 31 174Z" fill="#82aaa0" stroke="#315e5d" stroke-width="2"/>
      <path d="M42 62Q87 28 120 67T96 136Q61 136 42 113Z" fill="#e1d1a2"/>
      <path d="M104 95L139 92" stroke="#775735" stroke-width="5" stroke-linecap="round"/>
      <circle cx="142" cy="92" r="17" fill="#fff5dc" stroke="#245e61" stroke-width="2"/>
      <path d="M142 82A3 3 0 1 0 142 88A3 3 0 1 0 142 82M142 88V101M136 92H148M133 95Q134 102 142 102Q150 102 151 95" fill="none" stroke="#245e61" stroke-width="2"/>
      <path d="M164 92H188M180 86L188 92 180 98" fill="none" stroke="#245e61" stroke-width="3" stroke-linecap="round"/>
      <rect x="193" y="36" width="135" height="161" rx="6" fill="#fff9e9" stroke="#8c7855" stroke-width="1.5"/>
      <text x="206" y="59" font-size="14" font-weight="bold">${PIER_T.label}</text><path d="M206 68H315" stroke="#b0aa8f"/>
      <text x="206" y="89" font-size="12">${T.left}</text><text x="206" y="113" font-size="12">${T.right}</text>
      <rect x="206" y="139" width="109" height="39" rx="5" fill="#245e61"/>
      <text x="260" y="162" text-anchor="middle" font-size="13" fill="#fff5dc">${T.card}</text>`,
  },
};

export function pierDiagram(id: string): HTMLElement | null {
  const d = PIER_DIAGRAMS[id];
  if (!d) return null;
  const figure = document.createElement('figure');
  figure.className = 'rb-pier-diagram';
  // body는 위의 정적 도형 코드만 사용한다. 사용자 입력 및 원격 자료는 결합하지 않는다.
  figure.innerHTML = `<svg viewBox="0 0 360 232" role="img" aria-label="${d.alt}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif" fill="#264e51">${d.body}</svg><figcaption>${d.caption}</figcaption>`;
  return figure;
}
