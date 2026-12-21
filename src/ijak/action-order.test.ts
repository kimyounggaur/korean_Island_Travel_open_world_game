import {expect,it} from 'vitest';
import {orderActions,type Candidate} from './action-order';
const rows:Candidate[]=(['exhibit','stand','rest','board','talk','replay'] as const).map((id,i)=>({id,target:id,label:id,distance:i}));
for(let n=0;n<=6;n++) it('preserves all '+n+' actions with stable seating',()=>{
  const slice=rows.slice(0,n);
  const result=orderActions([...slice,...slice]);
  expect(result).toHaveLength(n);
  expect(result.map(x=>x.id)).toEqual(slice.map(x=>x.id));
  if(n>=2) expect(result[1].id).toBe('stand');
});
it('prevents target flicker but honors a clear distance change',()=>{
  expect(orderActions([...rows,{...rows[3],distance:.2}],'board')[0].id).toBe('board');
  expect(orderActions([...rows,{...rows[3],distance:.3}],'board')[0].id).toBe('exhibit');
});
