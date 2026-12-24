import { SOYA_LAND_T as T } from '../ui/texts';
import { CampEditor, CAMP_DEFAULT, CAMP_NAMES, CAMP_FLOOR_SIZES, type CampGround, type CampId, type CampCheck } from './life';
import type { CampMemory } from './book';
import './life.css';
type Options={rehearsal?:boolean;initial:CampMemory;ground:CampGround;apply:(memory:CampMemory)=>Promise<boolean>;close:()=>void};
const make=<T extends keyof HTMLElementTagNameMap>(tag:T,cls='',text=''):HTMLElementTagNameMap[T]=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
const svg=(name:string,attrs:Record<string,string|number>)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
export function createCampPanel(o:Options):HTMLElement{
  const edit=new CampEditor(o.initial,o.ground),root=make('section','sy-life sy-camp-panel');
  const chooser=make('div','sy-life-options'),preview=svg('svg',{viewBox:'-4.25 -4.25 8.5 8.5',role:'img','aria-label':T.campPreview});
  preview.classList.add('sy-camp-preview');
  const details=make('p','sy-life-status'),status=make('p','sy-life-status');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  let selected:CampId='tent',busy=false;
  const buttons:HTMLButtonElement[]=[];
  const button=(text:string,fn:()=>void)=>{const b=make('button','btn sy-life-btn',text);b.type='button';b.addEventListener('click',fn);buttons.push(b);return b;};
  const choiceButtons=new Map<CampId,HTMLButtonElement>();
  for(const i of CAMP_DEFAULT){const b=button(CAMP_NAMES[i.id],()=>{selected=i.id;render();});chooser.append(b);choiceButtons.set(i.id,b);}
  const controls=make('div','sy-life-options');
  const attempt=(r:CampCheck)=>{status.textContent=r.ok?T.campChanged:r.reason;render();};
  const add=button(T.campPut,()=>{const def=CAMP_DEFAULT.find(i=>i.id===selected);if(def)attempt(edit.put({...def}));});
  const remove=button(T.campRemove,()=>attempt(edit.remove(selected)));
  const moves=([[0,-1,T.campUp],[-1,0,T.campLeft],[1,0,T.campRight],[0,1,T.campDown]] as const).map(([u,v,label])=>button(label,()=>attempt(edit.move(selected,u,v))));
  const turns=[button(T.campRotateLeft,()=>attempt(edit.rotate(selected,-1))),button(T.campRotateRight,()=>attempt(edit.rotate(selected,1)))];
  controls.append(add,remove,...moves,...turns);
  const common=make('div','sy-life-options');
  const defaults=button(T.campDefaults,()=>attempt(edit.defaults())),undo=button(T.campUndo,()=>{if(edit.undo()){status.textContent=T.campPrevious;render();}});
  const cancel=button(T.campCancel,o.close),save=button(o.rehearsal?T.mappedCampDone:T.campSave,async()=>{
    if(o.rehearsal){o.close();return;}
    const candidate=edit.confirm();if(!candidate)return;busy=true;render();status.textContent=T.campSaving;
    try{if(await o.apply(candidate)){o.close();return;}status.textContent=T.campSaveConflict;}
    catch{status.textContent=T.campSaveError;}finally{busy=false;render();}
  });
  common.append(defaults,undo,cancel,save);
  root.append(make('h3','',o.rehearsal?T.mappedCampHeading:T.campHeading),make('p','sy-muted',o.rehearsal?T.mappedCampInstruction:T.campInstruction),preview,chooser,details,controls,common,status);
  // Pointer motion selects and moves a draft item; only pointer-up mutates the
  // editor transaction. Accessible directional controls remain available.
  let drag:{id:number;item:CampId;x:number;y:number}|null=null;
  const toLocal=(e:PointerEvent)=>{
    const own=preview as SVGSVGElement,m=own.getScreenCTM();
    return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()):null;
  };
  const endDrag=(e:PointerEvent,commit:boolean)=>{
    if(!drag||drag.id!==e.pointerId)return;
    const start=drag;drag=null;const p=toLocal(e);
    if(preview.hasPointerCapture(e.pointerId))preview.releasePointerCapture(e.pointerId);
    if(commit&&!busy&&p){
      const dx=Math.round((p.x-start.x)*4),dy=Math.round((p.y-start.y)*4);
      if(dx||dy){attempt(edit.move(start.item,dx,dy));return;}
    }
    render();
  };
  preview.addEventListener('pointerdown',event=>{
    const e=event as PointerEvent;if(busy||drag||e.button!==0||!e.isPrimary)return;
    const group=e.target instanceof Element?e.target.closest('[data-camp-id]'):null;
    const id=group?.getAttribute('data-camp-id') as CampId|null,p=toLocal(e);
    if(!id||!p||!edit.items.some(i=>i.id===id&&i.kind==='floor'))return;
    e.preventDefault();selected=id;drag={id:e.pointerId,item:id,x:p.x,y:p.y};
    preview.setPointerCapture(e.pointerId);render();
  });
  preview.addEventListener('pointermove',event=>{
    const e=event as PointerEvent;if(busy||!drag||drag.id!==e.pointerId)return;
    const p=toLocal(e),item=edit.items.find(i=>i.id===drag!.item);
    if(!p||item?.kind!=='floor')return;
    const g=preview.querySelector(`[data-camp-id="${drag.item}"]`);
    if(g)g.setAttribute('transform',`translate(${(item.u4+Math.round((p.x-drag.x)*4))/4} ${(item.v4+Math.round((p.y-drag.y)*4))/4}) rotate(${item.turn*15})`);
  });
  preview.addEventListener('pointerup',e=>endDrag(e as PointerEvent,true));
  preview.addEventListener('pointercancel',e=>endDrag(e as PointerEvent,false));
  preview.addEventListener('lostpointercapture',e=>endDrag(e as PointerEvent,false));
  if(edit.items.length!==o.initial.items.length)status.textContent=T.campInventory;
  function render(){
    preview.replaceChildren(svg('circle',{cx:0,cy:0,r:4,fill:'#dce6c7',stroke:'#526e5e','stroke-width':'.06'}),svg('rect',{x:-4,y:-.8,width:8,height:1.6,fill:'#f9e6b8','fill-opacity':'.85'}),svg('path',{d:'M -4 0 H 4',stroke:'#9b8757','stroke-width':'.05','stroke-dasharray':'.25 .16'}));
    for (const p of edit.items){
      if(p.kind!=='floor')continue;
      const [w,d]=CAMP_FLOOR_SIZES[p.id],color={tent:'#75956c',chair:'#6daba9',mat:'#d8a765',table:'#a07858'}[p.id];
      const g=svg('g',{'data-camp-id':p.id,transform:`translate(${p.u4/4} ${p.v4/4}) rotate(${p.turn*15})`});
      g.append(svg('rect',{x:-w/2,y:-d/2,width:w,height:d,rx:'.10',fill:color,stroke:p.id===selected?'#173f43':'#fff5da','stroke-width':p.id===selected?'.13':'.05'}));
      const label=svg('text',{'text-anchor':'middle',x:0,y:0,'dominant-baseline':'middle','font-size':'.32',fill:'#152f30'});label.textContent=CAMP_NAMES[p.id];g.append(label);preview.append(g);
    }
    const item=edit.items.find(i=>i.id===selected);
    details.textContent=`${CAMP_NAMES[selected]} · ${item?.kind==='floor'?T.campCoordinates(item.u4,item.v4,item.turn):item?T.campPlaced:T.campStored}`;
    for(const b of buttons)b.disabled=busy;
    for(const [id,b] of choiceButtons){b.setAttribute('aria-pressed',String(id===selected));b.textContent=CAMP_NAMES[id]+(edit.items.some(i=>i.id===id)?' ✓':'');}
    add.disabled=busy||!!item;remove.disabled=busy||!item;for(const b of moves)b.disabled=busy||item?.kind!=='floor';for(const b of turns)b.disabled=busy||!(item?.kind==='floor'||item?.kind==='fixed');
    undo.disabled=busy||!edit.canUndo;
  }
  render();return root;
}
