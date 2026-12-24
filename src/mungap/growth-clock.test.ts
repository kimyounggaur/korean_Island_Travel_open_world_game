import {describe,it,expect} from 'vitest';
import {MungapGrowthClock} from './growth-clock';
describe('문갑도 활성 성장 시계',()=>{
  it('10초씩 묶고 탭/도움말/건너뛰기/큰 프레임은 누적하지 않는다',()=>{
    const c=new MungapGrowthClock();
    for(let i=0;i<39;i++)c.sample(.25,true,'0:0');
    expect(c.take()).toBe(0);c.sample(20,true,'0:0');c.sample(.25,false,'0:0');expect(c.take()).toBe(0);
    c.sample(.25,true,'0:0');expect(c.take()).toBe(10000);expect(c.take(true)).toBe(0);
  });
  it('종료 시 잔여량만 내보내고 세대가 바뀌면 오래된 잔여량을 폐기한다',()=>{
    const c=new MungapGrowthClock();c.sample(.15,true,'0:0');expect(c.take(true)).toBe(150);
    c.sample(.25,true,'0:0');c.sample(.25,true,'0:1');expect(c.take(true)).toBe(250);
    c.reset();expect(c.take(true)).toBe(0);
  });
});
