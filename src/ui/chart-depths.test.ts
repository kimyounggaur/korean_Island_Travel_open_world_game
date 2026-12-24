import { describe,expect,it,vi } from 'vitest';
import { ChartDepths } from './chart-depths';
import { SeaMapUi,type MapSpec } from './sea-map';
import { chartChoices,drawChartAnnotations,type ChartHit } from './chart-annotations';
import { buildSearchIndex,searchEntries } from '../data/search-index';
import { loadRegistry } from '../data/island-registry';
import { loadChart } from '../data/incheon-chart';
import { loadIslands } from '../data/islands';
const memory=():Storage=>{
  const m=new Map<string,string>();
  return {get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);},clear:()=>m.clear()};
};
const sample=(x=0,z=0)=>({x,z,bottom:-2.07,water:3.38,heading:0,clock:'07:00'});
describe('개인 깊이 표시',()=>{
  it('두 탭에 다른 위치 저장, 6m 이내 같은 ID 갱신, 지역별 분리와 한 곳만 삭제',()=>{
    const d=memory(),a=new ChartDepths('ijak',d),b=new ChartDepths('ijak',d),c=new ChartDepths('other',d);
    const first=a.add(sample()).mark!,second=b.add(sample(20)).mark!;
    expect(new Set([first.id,second.id]).size).toBe(2);
    expect(b.add({...sample(6),heading:1,bottom:-3,clock:'12:01'})).toEqual({status:'updated',mark:{...first,x:6,heading:1,bottom:-3,clock:'12:01'}});
    c.add(sample(0));a.refresh();expect(a.list()).toHaveLength(2);
    expect(a.remove(first.id)).toBe(true);b.refresh();expect(b.list()).toEqual([second]);expect(c.list()).toHaveLength(1);
    expect(new ChartDepths('ijak',d).list()).toEqual([second]);
    expect([...Array(d.length)].map((_,i)=>d.getItem(d.key(i)!)).join('')).not.toMatch(/"water"|"exposure"/);
  });
  it('20개 한도에서 21번째는 거부하고 같은 표시 갱신을 허용',()=>{
    const d=memory(),store=new ChartDepths('ijak',d);
    for(let i=0;i<20;i++)expect(store.add(sample(i*20)).status).toBe('added');
    expect(store.add(sample(500)).status).toBe('full');
    expect(store.add(sample(5)).status).toBe('updated');expect(store.list()).toHaveLength(20);
  });
  it('손상된 기록, 다른 지역 위장 키, 잘못된 시각, 저장소 거부는 정상 기록을 바꾸지 않는다',()=>{
    const d=memory(),s=new ChartDepths('ijak',d);const first=s.add(sample()).mark!;
    d.setItem(s.prefix+'depth-broken','{'); d.setItem(s.prefix+'depth-id',JSON.stringify({...first,id:'depth-id',region:'other'}));
    d.setItem(s.prefix+'depth-clock',JSON.stringify({...first,id:'depth-clock',clock:'2026-12-22'}));
    expect(new ChartDepths('ijak',d).list()).toEqual([first]);
    expect(s.add({...sample(),water:-5}).status).toBe('unavailable');
    expect(s.add({...sample(),x:NaN}).status).toBe('unavailable');
    d.setItem=d.removeItem=()=>{throw Error('denied');};
    expect(s.add(sample(40)).status).toBe('unavailable');expect(s.remove(first.id)).toBe(false);
    expect(s.list()).toEqual([first]);
  });
  it('파도 높이에 따라 표식의 숫자만 바뀌고 같은 지점·ID를 누른다',()=>{
    const s=new ChartDepths('ijak',memory()),mark=s.add(sample()).mark!;
    const ctx={save:vi.fn(),restore:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),arc:vi.fn(),fill:vi.fn(),strokeText:vi.fn(),fillText:vi.fn(),measureText:()=>({width:32})};
    for(const [lv,expected] of [[3.38,'5.4'],[-4.03,'드러남']] as const){
      const hits:ChartHit[]=[];ctx.fillText.mockClear();
      drawChartAnnotations(ctx as unknown as CanvasRenderingContext2D,320,240,(x,z)=>[x+160,z+120],[],[],hits,[],()=>false,[mark],lv);
      expect(ctx.fillText.mock.calls.map(a=>a[0])).toContain(expected);
      expect(chartChoices(hits,160,120)).toContainEqual({kind:'depth',id:mark.id});
    }
    const spec:MapSpec={bounds:{x0:-100,x1:100,z0:-100,z1:100},labels:[],piers:[],spots:[],bars:[]};
    const ui=new SeaMapUi({} as HTMLCanvasElement,spec,()=>0);ui.setDepths([mark]);
    expect(ui.select('depth',mark.id)).toBe(true);ui.setDepths([]);expect(ui.selected).toBeNull();
  });
  it('해도에서 실제 잰 곳만 검색한다',()=>{
    const mark=new ChartDepths('ijak',memory()).add(sample()).mark!;
    const rows=buildSearchIndex(loadRegistry(),loadChart(),loadIslands(),null,[],null,[],[],undefined,undefined,undefined,[],[],undefined,[mark],{depth:true,look:false,pair:false});
    expect(searchEntries(rows,'깊이','observation')).toContainEqual(expect.objectContaining({id:mark.id,depthMark:true}));
    expect(rows.filter(r=>r.depthMark)).toHaveLength(1);
    const hidden=buildSearchIndex(loadRegistry(),loadChart(),loadIslands(),null,[],null,[],[],undefined,undefined,undefined,[],[],undefined,[mark],{depth:false,look:false,pair:false});
    expect(hidden.some(r=>r.depthMark)).toBe(false);
  });
});
