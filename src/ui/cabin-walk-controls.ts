import { DEOKJEOK_COPY as COPY } from './deokjeok-wardrobe-copy';
import type { CabinDirection } from '../deokjeok/cabin-walk';
import type { mountCabinPreview } from '../render/deokjeok-preview';
import './cabin-walk-controls.css';

type Handle=Pick<ReturnType<typeof mountCabinPreview>,'canWalk'|'isWalking'|'setWalking'|'step'>;
const keys:Record<string,CabinDirection>={
  ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',w:'up',s:'down',a:'left',d:'right'
};
export function cabinWalkControls(model:Handle,reducedMotion?:()=>boolean):HTMLElement{
  const root=document.createElement('div');root.className='cabin-walk-tools';
  const toggle=document.createElement('button');toggle.type='button';toggle.className='dj-btn';toggle.dataset.cabinWalk='toggle';
  const directions=document.createElement('div');directions.className='cabin-walk-grid';directions.tabIndex=0;
  directions.setAttribute('role','group');directions.setAttribute('aria-label',COPY.cabin_walk_keys);
  const status=document.createElement('p');status.className='cabin-walk-status';status.setAttribute('role','status');
  const refresh=()=>{
    toggle.disabled=!model.canWalk();toggle.setAttribute('aria-pressed',String(model.isWalking()));
    toggle.textContent=model.isWalking()?COPY.cabin_walk_finish:COPY.cabin_walk_start;
    directions.hidden=!model.isWalking();
    status.textContent=!model.canWalk()?COPY.deokjeok_preview_01:model.isWalking()?COPY.cabin_walk_keys:COPY.cabin_walk_safe;
    status.dataset.state=model.isWalking()?'active':'inactive';
  };
  const move=(direction:CabinDirection)=>{
    const reduced=reducedMotion?.()??false;
    const result=model.step(direction,reduced||window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if(result==='moved'){status.textContent=COPY.cabin_walk_moved;status.dataset.state='moved';}
    else if(result==='blocked'){status.textContent=COPY.cabin_walk_blocked;status.dataset.state='blocked';}
  };
  const choices=[['up','↑',COPY.cabin_walk_up],['left','←',COPY.cabin_walk_left],['down','↓',COPY.cabin_walk_down],['right','→',COPY.cabin_walk_right]] as const;
  for(const [direction,symbol,label] of choices){
    const b=document.createElement('button');b.type='button';b.className='dj-btn';b.dataset.cabinWalk=direction;
    b.setAttribute('aria-label',label);b.textContent=symbol;b.addEventListener('click',()=>move(direction));directions.append(b);
  }
  directions.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    const direction=keys[e.key]??keys[e.key.toLowerCase()];
    if(!direction)return;
    e.preventDefault();e.stopPropagation();move(direction);
  });
  directions.addEventListener('keyup',e=>{if(keys[e.key]??keys[e.key.toLowerCase()]){e.preventDefault();e.stopPropagation();}});
  toggle.addEventListener('click',()=>{
    model.setWalking(!model.isWalking());refresh();
    if(model.isWalking())directions.focus({preventScroll:true});
  });
  root.append(toggle,directions,status);refresh();return root;
}
