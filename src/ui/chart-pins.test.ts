import { describe, expect, it, vi } from 'vitest';
import { ChartPins, PIN_COLORS, PIN_STYLE, type MapPin } from './chart-pins';
import { chartChoices, drawChartAnnotations, type ChartHit } from './chart-annotations';
import { SeaMapUi, type MapHint, type MapSpec } from './sea-map';
import { toPx } from './chart-view';

const storage = (): Storage => {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i] ?? null,
    getItem: k => entries.get(k) ?? null,
    setItem: (k, v) => { entries.set(k, v); },
    removeItem: k => { entries.delete(k); },
    clear: () => entries.clear(),
  };
};

describe('개인 핀의 기기 보관', () => {
  it('같은 지점과 다른 색, 다른 바다, 다른 탭의 핀 ID를 구별하고 선택한 하나만 지운다', () => {
    const device = storage();
    const a = new ChartPins('ijak', device), b = new ChartPins('ijak', device), c = new ChartPins('other', device);
    const red = a.add(1.125, 0, 'red'), blue = b.add(1.125, 0, 'blue'), green = c.add(1.125, 0, 'green');
    expect(new Set([red.id, blue.id, green.id]).size).toBe(3);
    expect(new Set(PIN_COLORS.map(k => PIN_STYLE[k].shape)).size).toBe(PIN_COLORS.length);
    const next = new ChartPins('ijak', device);
    expect(next.visible('all')).toHaveLength(2);
    expect(next.visible('blue')).toEqual([blue]);
    expect(next.visible('green')).toEqual([]);
    expect(next.remove(green.id)).toBe(false);
    expect(next.remove(red.id)).toBe(true);
    a.refresh();
    expect(a.visible('all')).toEqual([blue]);
    expect(new ChartPins('other', device).visible('all')).toEqual([green]);
  });

  it('손상·다른 버전·위장된 키와 권역을 덮어쓰지 않는다', () => {
    const device = storage(), store = new ChartPins('ijak', device);
    const pin = store.add(1, 2, 'blue');
    const prefix = store.prefix;
    device.setItem(prefix + 'pin-broken', '{');
    device.setItem(prefix + 'pin-wrong', JSON.stringify(pin));
    device.setItem(prefix + 'pin-other', JSON.stringify({...pin, id:'pin-other', region:'else'}));
    device.setItem(prefix + 'pin-number', JSON.stringify({...pin, id:'pin-number', z:null}));
    device.setItem(prefix + 'pin-color', JSON.stringify({...pin, id:'pin-color', color:'violet'}));
    device.setItem(prefix.replace('v1', 'v2') + pin.id, JSON.stringify(pin));
    expect(new ChartPins('ijak', device).visible('all')).toEqual([pin]);
    expect(device.length).toBe(7);
    expect(() => store.add(NaN, 0, 'red')).toThrow();
  });

  it('저장 거부는 임시 핀으로 알려 주고 삭제 실패로 원본을 잃지 않는다', () => {
    const device = storage(), store = new ChartPins('ijak', device);
    const saved = store.add(1, 2, 'green');
    device.setItem = device.removeItem = () => { throw Error('denied'); };
    const temporary = store.add(3, 4, 'red');
    expect(store.isTemporary(temporary.id)).toBe(true);
    store.refresh();
    expect(store.visible('all')).toHaveLength(2);
    expect(store.remove(saved.id)).toBe(false);
    expect(store.remove(temporary.id)).toBe(true);
    expect(new ChartPins('ijak', device).visible('all')).toEqual([saved]);
    expect(new ChartPins('ijak', null).visible('all')).toEqual([]);
  });
});

const pin: MapPin = {id:'same', x:0, z:0, color:'blue', region:'ijak'};
const hint: MapHint = {id:'same', x:0, z:0, spot:false, visited:false, name:'answer', clue:'clue', cardId:'daeijak', notes:[{author:'a',body:'b'}]};
const spec = (): MapSpec => ({bounds:{x0:-100,x1:100,z0:-100,z1:100}, bars:[], labels:[], piers:[], spots:[{...pin, name:'test'}]});
const hit = (kind: ChartHit['kind']): ChartHit => ({kind, id:'same', x:160, y:105, ax:160, ay:120, r:22});

describe('큰 해도의 겹친 표시와 선택', () => {
  it('핀 → 쪽지 → 원래 표시로 고르고, 원래 이름표와 모래톱의 중복만 합친다', () => {
    const choices = chartChoices([hit('label'),hit('spot'),hit('pier'),hit('bar'),hit('port'),hit('hint'),hit('pin')],160,120);
    expect(choices.map(v => v.kind)).toEqual(['pin','hint','label','spot','pier','port']);
  });

  it('귀띔, 방문 이름, 관측점 옆 쪽지, 개인 핀의 그리기와 누르기가 같은 투영을 쓴다', () => {
    const ctx = {
      save:vi.fn(), restore:vi.fn(), beginPath:vi.fn(), moveTo:vi.fn(), lineTo:vi.fn(), stroke:vi.fn(), closePath:vi.fn(),
      arc:vi.fn(), fill:vi.fn(), strokeText:vi.fn(), fillText:vi.fn(), measureText:() => ({width:32}),
    };
    for (const spot of [true,false]) for (const visited of [true,false]) {
      ctx.fillText.mockClear();
      const hits = [hit('spot')];
      drawChartAnnotations(ctx as unknown as CanvasRenderingContext2D, 320, 240, (x,z) => [x + 160, z + 120],
        [{...hint,spot,visited}], [pin], hits, [{x:145,y:90,w:30,h:30}], () => false);
      expect(chartChoices(hits,160,120).map(s => s.kind)).toEqual(['pin','hint','spot']);
      expect(hits[1].x !== hits[2].x || hits[1].y !== hits[2].y).toBe(true);
      const drawn = ctx.fillText.mock.calls.map(a => a[0]);
      expect(drawn.at(-1)).toBe(PIN_STYLE.blue.shape);
      expect(drawn.includes('?')).toBe(!spot && !visited);
      expect(drawn.includes('✓')).toBe(visited);
      expect(drawn.includes('answer')).toBe(visited && !spot);
      expect(drawn.includes('clue')).toBe(!visited && !spot);
      if (!spot) {
        const box = hits[1].box!;
        expect(chartChoices(hits,box.x,box.y)).toContainEqual({kind:'hint',id:hint.id});
      }
    }
  });

  it('겹쳐 있어도 종류와 ID를 같이 비교하며 사라진 쪽지와 필터로 숨겨진 핀을 해제한다', () => {
    const ui = new SeaMapUi({} as HTMLCanvasElement, spec(), () => 0);
    ui.setAnnotations([hint],[pin]);
    expect(ui.select('spot','same')).toBe(true);
    expect(ui.select('pin','same')).toBe(true);
    ui.setAnnotations([hint],[]);
    expect(ui.selected).toBeNull();
    expect(ui.select('hint','same')).toBe(true);
    ui.setAnnotations([],[]);
    expect(ui.selected).toBeNull();
    expect(ui.select('hint','same')).toBe(false);
    expect(ui.select('spot','same')).toBe(true);
  });

  it('해도 CSS 픽셀만 역투영하고 화면·지형 밖, 자료 없는 곳과 모드 밖은 꽂지 않는다', () => {
    const ui = new SeaMapUi({} as HTMLCanvasElement, spec(), x => x === 0 ? NaN : 1);
    const probe = ui as unknown as { v:typeof ui.view; css: typeof ui.size; click(x:number,y:number):void };
    probe.css = {w:800,h:440};
    probe.v = {k:2.5,ox:300,oz:100};
    const place = vi.fn();
    probe.click(...toPx(probe.v,15,-4));
    ui.onPlacePin = place;
    probe.click(-1,0);
    probe.click(800,10);
    probe.click(...toPx(probe.v,15,-4));
    probe.click(...toPx(probe.v,0,0));
    probe.click(...toPx(probe.v,120,0));
    expect(place.mock.calls).toEqual([[[15,-4]],[null],[null]]);
  });
});
