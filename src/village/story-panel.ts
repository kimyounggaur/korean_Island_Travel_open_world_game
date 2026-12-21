import './story-panel.css';
/** Short nearby actions and keyboard-accessible dialogs, sharing the existing HUD. */
export function storyAction(id:string,label:string,run:()=>void):HTMLButtonElement{
  const b=document.createElement('button');b.type='button';b.id=id;b.className='village-story-action';b.textContent=label;b.hidden=true;
  b.addEventListener('click',run);
  // The root HUD disables itself during full-screen overlays.
  (document.querySelector('#hud')??document.body).append(b);return b;
}
export function positionStoryAction(b:HTMLButtonElement):void{
  if(b.hidden)return;
  let bottom=64;
  // Keep above the contextual and movement rows, without replacing their actions.
  const own=b.getBoundingClientRect();
  for(const id of ['ijak-context','soijak-context','village-ask-panel','acts','stick','keys']){
    const e=document.getElementById(id);if(!e||e.hidden||!e.getClientRects().length)continue;
    const r=e.getBoundingClientRect();
    if(r.width&&r.height&&r.right>own.left&&r.left<own.right)
      bottom=Math.max(bottom,innerHeight-r.top+8);
  }
  b.style.bottom=Math.min(bottom,Math.max(0,innerHeight-80))+'px';
}
export function storyDialog(id:string,onClose:()=>void):HTMLDialogElement{
  const d=document.createElement('dialog');d.id=id;d.className='village-story-dialog';
  d.addEventListener('cancel',e=>{e.preventDefault();onClose();});
  // Controllers synchronously release locks when calling dialog.close().
  // Its queued close event can arrive after the next island's action is visible.
  // Escape goes through cancel above; there is no form-driven dismissal here.
  document.body.append(d);return d;
}
export function button(t:string,f:()=>void){const b=document.createElement('button');b.type='button';b.textContent=t;b.addEventListener('click',f);return b;}
export function paragraph(t:string){const p=document.createElement('p');p.textContent=t;return p;}
export function heading(t:string){const h=document.createElement('h2');h.textContent=t;return h;}
