import { CHART_FONT } from './chart-art';
import { PIN_STYLE, type MapPin } from './chart-pins';
import type { DepthMark } from './chart-depths';
import { markDepthText } from '../play/undersea';
import { placeLabels, type LabelBox, type XZ } from './chart-view';
import type { MapHint, SeaSelection } from './sea-map';

export interface ChartHit extends SeaSelection {
  x: number; y: number; ax: number; ay: number; r: number; box?: LabelBox;
}
const priority = (s: SeaSelection): number => s.kind === 'pin' || s.kind === 'depth' ? 2 : s.kind === 'hint' ? 1 : 0;

/** 인출선의 시작과 끝, 귀띔 글을 같은 표식으로 취급한다. 겹친 무리는 바깥쪽부터 모두 고를 수 있다. */
export function chartChoices(hits: readonly ChartHit[], x: number, y: number): SeaSelection[] {
  const choices = hits.flatMap(hit => {
    const box = hit.box;
    const inBox = box && x >= box.x - 3 && x <= box.x + box.w + 3 && y >= box.y - 3 && y <= box.y + box.h + 3;
    const visual = Math.hypot(x - hit.x, y - hit.y);
    const d = inBox ? 0 : Math.min(visual, Math.hypot(x - hit.ax, y - hit.ay));
    return d <= hit.r ? [{ kind: hit.kind, id: hit.id, d, visual }] : [];
  }).sort((a, b) => priority(b) - priority(a) || a.d - b.d || a.visual - b.visual);
  const seen = new Set<string>();
  const unique = choices.filter(c => {
    const key = (c.kind === 'label' ? 'bar' : c.kind) + ':' + c.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length > 1 && !priority(unique[0]) && unique[0].visual <= 9 && unique[1].visual > 18) unique.length = 1;
  return unique.map(({kind, id}) => ({kind, id}));
}

/** 이미 놓인 표식과 글자를 피해 몸체만 옮긴다. 실제 좌표와 히트 영역은 항상 같은 게임 좌표에서 다시 투영한다. */
function body(x: number, y: number, w: number, h: number, reserved: LabelBox[]): XZ {
  const room = (cx: number, cy: number): boolean =>
    cx > 14 && cy > 14 && cx < w - 14 && cy < h - 14 &&
    !reserved.some(b => cx + 13 > b.x && cy + 13 > b.y && cx - 13 < b.x + b.w && cy - 13 < b.y + b.h);
  if (room(x, y)) return [x, y];
  for (const radius of [16, 30, 44, 58]) {
    for (const [dx, dy] of [[1,0],[-1,0],[0,-1],[0,1],[.71,-.71],[-.71,-.71],[.71,.71],[-.71,.71]]) {
      const cx = x + radius * dx, cy = y + radius * dy;
      if (room(cx, cy)) return [cx, cy];
    }
  }
  return [Math.min(w - 14, Math.max(14, x)), Math.min(h - 14, Math.max(14, y))];
}

export function drawChartAnnotations(
  ctx: CanvasRenderingContext2D, w: number, h: number, project: (x:number, z:number) => XZ,
  hints: readonly MapHint[], pins: readonly MapPin[], hits: ChartHit[], reserved: LabelBox[],
  selected: (kind: SeaSelection['kind'], id:string) => boolean,
  depths: readonly DepthMark[] = [], water = 0,
): void {
  if (!hints.length && !pins.length && !depths.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const marker = (kind: 'hint' | 'pin' | 'depth', data: MapPin | MapHint | DepthMark, besideSpot = false): ChartHit | null => {
    const [ax, ay] = project(data.x, data.z);
    if (!(ax >= 0 && ay >= 0 && ax < w && ay < h)) return null;
    const spot = besideSpot && hits.find(t => t.kind === 'spot' && t.ax === ax && t.ay === ay);
    const [x, y] = body(spot ? spot.x + 34 : ax, spot ? spot.y - 5 : ay - (kind === 'pin' ? 15 : 0), w, h, reserved);
    const hit: ChartHit = { kind, id: data.id, x, y, ax, ay, r: 22 };
    hits.push(hit);
    reserved.push({ x: x - 14, y: y - 14, w: 28, h: 28 });
    if (x !== ax || y !== ay) {
      ctx.strokeStyle = '#503d28'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (spot) {
        const angle = Math.atan2(y - spot.y, x - spot.x);
        ctx.moveTo(spot.x + Math.cos(angle) * 15, spot.y + Math.sin(angle) * 15);
      } else ctx.moveTo(ax, ay);
      ctx.lineTo(x, y); ctx.stroke();
      if (!spot) {
        ctx.fillStyle = '#503d28';
        ctx.beginPath(); ctx.arc(ax, ay, 2, 0, 2 * Math.PI); ctx.fill();
      }
    }
    if (selected(kind, data.id)) {
      ctx.strokeStyle = '#a33d24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 15, 0, 2 * Math.PI); ctx.stroke();
    }
    return hit;
  };
  const paper = '#fff4d2';
  for (const hint of hints) {
    const hit = marker('hint', hint, hint.spot);
    if (!hit) continue;
    const {x, y} = hit;
    const ink = hint.visited ? '#176449' : '#734117';
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.fillStyle = paper;
    ctx.beginPath();
    if (hint.spot) {
      ctx.moveTo(x - 8, y - 10); ctx.lineTo(x + 3, y - 10); ctx.lineTo(x + 8, y - 5);
      ctx.lineTo(x + 8, y + 10); ctx.lineTo(x - 8, y + 10); ctx.closePath();
      ctx.moveTo(x + 3, y - 10); ctx.lineTo(x + 3, y - 5); ctx.lineTo(x + 8, y - 5);
      if (!hint.visited) for (const dy of [-2, 3]) { ctx.moveTo(x - 4, y + dy); ctx.lineTo(x + 4, y + dy); }
    } else ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (hint.visited || !hint.spot) {
      ctx.fillStyle = ink;
      ctx.font = 'bold 16px sans-serif'; ctx.fillText(hint.visited ? '✓' : '?', x, y + 1);
    }
    if (hint.spot) continue;
    const text = hint.visited ? hint.name : hint.clue;
    ctx.font = `600 13px ${CHART_FONT}`;
    const width = Math.ceil(ctx.measureText(text).width) + 6;
    // 귀띔은 아래가 우선이고, 자리가 없을 때만 나머지 후보로 옮긴다.
    const request = {id: hint.id, x, y: y + 26, w: width, h: 18, r: 0, centered: true, wide: true, prio: 0};
    const pos = placeLabels([request], w, h, 3, reserved)[0] ??
      placeLabels([{...request, y, r: 15, centered: false}], w, h, 3, reserved)[0];
    if (pos) {
      const tx = pos.x + width / 2, ty = pos.y + 9;
      ctx.strokeStyle = paper; ctx.lineWidth = 4; ctx.strokeText(text, tx, ty);
      ctx.fillStyle = ink; ctx.fillText(text, tx, ty);
      hit.box = {x: pos.x, y: pos.y, w: width, h: 18}; reserved.push(hit.box);
    }
  }
  for (const pin of pins) {
    const hit = marker('pin', pin);
    if (!hit) continue;
    const { x, y } = hit, { hex, shape } = PIN_STYLE[pin.color];
    ctx.lineWidth = 2; ctx.strokeStyle = paper; ctx.fillStyle = hex;
    ctx.beginPath(); ctx.arc(x, y, 10.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = paper;
    ctx.fillText(shape, x, y + .5);
  }
  for (const mark of depths) {
    const hit=marker('depth',mark);
    if(!hit)continue;
    const {x,y}=hit, ink='#226d71', text=markDepthText(mark.bottom,water);
    ctx.fillStyle=ink;ctx.strokeStyle=paper;ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,5.5,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.font=`600 13px ${CHART_FONT}`;
    const width=Math.ceil(ctx.measureText(text).width)+8;
    const pos=placeLabels([{id:mark.id,x,y,w:width,h:18,r:10,centered:false,wide:true,prio:0}],w,h,3,reserved)[0];
    if(pos){
      const tx=pos.x+width/2,ty=pos.y+9;
      ctx.strokeStyle=paper;ctx.lineWidth=4;ctx.strokeText(text,tx,ty);
      ctx.fillStyle=ink;ctx.fillText(text,tx,ty);
      hit.box={x:pos.x,y:pos.y,w:width,h:18};reserved.push(hit.box);
    }
  }
  ctx.restore();
}
