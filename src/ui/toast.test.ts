import { describe, expect, it } from 'vitest';
import { Toaster } from './toast';

function fakeEl() {
  const cls = new Set<string>();
  return {
    textContent: '',
    classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) },
    has: (c: string) => cls.has(c),
  };
}

describe('알림', () => {
  it('보여 주고 정해진 시간이 지나면 사라진다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('안녕', 2);
    expect(el.textContent).toBe('안녕');
    expect(el.has('on')).toBe(true);
    t.tick(1);
    expect(el.has('on')).toBe(true);
    t.tick(1.1);
    expect(el.has('on')).toBe(false);
  });

  it('새 알림이 오면 시간을 다시 센다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('하나', 2);
    t.tick(1.5);
    t.show('둘', 2);
    t.tick(1.5);
    expect(el.has('on')).toBe(true);
    expect(el.textContent).toBe('둘');
  });

  it('바쁘지 않을 때만 보여 주는 알림은 다른 알림을 밀어내지 않는다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    expect(t.busy).toBe(false);
    expect(t.showIfIdle('첫째', 2)).toBe(true);
    expect(t.busy).toBe(true);
    expect(t.showIfIdle('둘째', 2)).toBe(false);
    expect(el.textContent).toBe('첫째');
    t.tick(2.1);
    expect(t.busy).toBe(false);
    expect(t.showIfIdle('셋째', 2)).toBe(true);
    expect(el.textContent).toBe('셋째');
  });

  it('바로 거두면 사라지고 비어 있게 된다', () => {
    const el = fakeEl();
    const t = new Toaster(el as unknown as HTMLElement);
    t.show('잠깐', 5);
    t.clear();
    expect(t.busy).toBe(false);
    expect(el.has('on')).toBe(false);
    expect(t.showIfIdle('다음', 2)).toBe(true);
  });
});

function clockToast(){
  let now=0;
  const el=fakeEl();
  const t=new Toaster(el as unknown as HTMLElement,()=>now);
  return {el,t,step:(s:number)=>{const dt=s-now;now=s;t.tick(dt);}};
}
it('뱃길 말은 대기 중인 기록이나 경고를 건너뛰지 않는다',()=>{
  const {el,t,step}=clockToast();
  t.queue('먼저 기록','record');
  expect(t.showIfQuiet('뱃길')).toBe(false);
  step(1);
  expect(el.textContent).toBe('먼저 기록');
  expect(t.showIfQuiet('뱃길')).toBe(false);
  step(4.3);
  t.canShow=()=>false;
  expect(t.showIfQuiet('뱃길')).toBe(false);
  t.canShow=()=>true;
  expect(t.showIfQuiet('뱃길')).toBe(true);
  expect(el.textContent).toBe('뱃길');
  expect(t.waiting).toBe(0);
});
it('collects for .6s from first, deduplicates and distinguishes hints',()=>{
  const {el,t,step}=clockToast();
  t.queue('one','a'); step(.599);expect(t.busy).toBe(false);
  t.queue('double','a');t.queue('two','b');t.queue('tide','c','neap');
  step(.601);expect(el.textContent).toContain('2개');expect(el.textContent).toContain('tide');
  t.queue('later','d');step(4.602);expect(t.busy).toBe(false);step(5.003);expect(el.textContent).toBe('later');
  step(8.204);expect(t.busy).toBe(false);
});
for(const delta of [1.499,1.5]) it('retries interruptions at most once '+delta,()=>{
  const {t,step}=clockToast(); t.queue('first','a');step(1);step(1+delta);
  t.show('urgent',.1);expect(t.waiting).toBe(delta<1.5?1:0);
  step(3);step(3.5);expect(t.busy).toBe(delta<1.5);t.show('urgent');expect(t.waiting).toBe(0);
});
it('packs oldest after six and respects expiry during suspension',()=>{
  const {t,step,el}=clockToast(); t.canShow=()=>false;
  for(let i=0;i<7;i++){step(i);t.queue(String(i),String(i));expect(t.waiting).toBe(Math.min(i+1,6));}
  t.canShow=()=>true;step(40);expect(el.textContent).toContain('2개');t.resetQueue();expect(t.busy).toBe(false);
  t.queue('expired','e');step(80.01);expect(t.busy).toBe(false);
});

it.each([true,false])('귀환과 수첩은 답례가 끝난 뒤 한 줄씩, 수첩 먼저 도착=%s',bookFirst=>{
  const {el,t,step}=clockToast();
  let playing=true;
  t.canShow=()=>!playing;
  if(bookFirst)t.queue('수첩','village-book','village');
  for(let i=0;i<3;i++)t.queue('귀환','village-return-changed','village');
  t.queue('수첩','village-book','village');
  t.queue('도장','a');
  t.queue('조금','b','neap');
  step(1);
  expect(t.waiting).toBe(3);
  expect(t.busy).toBe(false);
  playing=false;
  step(2);expect(el.textContent).toBe('귀환');
  step(5.21);step(5.62);expect(el.textContent).toBe('수첩');
  step(8.83);step(9.24);expect(el.textContent).toBe('도장 · 조금');
});
it('대기 중인 귀환과 수첩은 도장 여섯 묶음을 넘겨도 따로 보인다',()=>{
  const {el,t,step}=clockToast();
  t.canShow=()=>false;
  t.queue('귀환','village-return-changed','village');
  t.queue('수첩','village-book','village');
  for(let i=1;i<=7;i++){step(i);t.queue(String(i),String(i));}
  expect(t.waiting).toBe(6);
  t.canShow=()=>true;
  step(8);expect(el.textContent).toBe('귀환');
  step(11.21);step(11.62);expect(el.textContent).toBe('수첩');
  step(14.83);step(15.24);expect(el.textContent).toContain('4개');
});
