import { SOYA_T_TEXT, SOYA_LAND_T as T } from '../ui/texts';
import { SEASONS, SEASON_IDS, STAR_CARDS, STAR_IDS, SeasonSelection, StarDrawing, starLighting, type Season, type StarId, type StarMemory, type StarSource } from './life';
import './life.css';

type Save<T>=(value:T)=>boolean|void|Promise<boolean|void>;
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''):HTMLElementTagNameMap[K]{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;}
function button(label:string,action:()=>void){const b=el('button','btn sy-life-btn',label);b.type='button';b.addEventListener('click',action);return b;}
function live(text=''){const p=el('p','sy-life-status',text);p.setAttribute('aria-live','polite');p.setAttribute('role','status');return p;}
export interface SeasonPanelOptions {initial:Season;canApply:()=>boolean;apply:Save<Season>;close:()=>void}
export function createSeasonPanel(options:SeasonPanelOptions):HTMLElement{
  const state=new SeasonSelection(options.initial),root=el('section','sy-life sy-season-panel'),h=el('h3','',SOYA_T_TEXT.life_ui_001);
  const choices=el('div','sy-life-options'),preview=el('div','sy-season-preview'),art=el('div','sy-season-art');
  art.setAttribute('aria-hidden','true');const grass=el('div','sy-season-grass'),water=el('div','sy-season-water');art.append(water,grass);
  const name=el('h4'),detail=el('p'),suggestion=el('p'),quote=el('p','sy-life-quote');preview.append(art,name,detail,suggestion,quote);
  const status=live(),actions=el('div','sy-life-actions');
  const apply=button(SOYA_T_TEXT.life_ui_002,()=>{void commit();}),cancel=button(SOYA_T_TEXT.life_ui_003,()=>{state.cancel();options.close();});
  actions.append(cancel,apply);root.append(h,choices,preview,status,actions);
  const pick=SEASON_IDS.map(id=>{const b=button(SEASONS[id].name,()=>{state.preview(id);render();});choices.append(b);return [id,b] as const;});
  function render(){const season=state.previewSeason,look=SEASONS[season];for(const [id,b] of pick){b.setAttribute('aria-pressed',String(id===season));b.disabled=state.isPending;}
    art.style.setProperty('--sy-plants',look.plants);art.style.setProperty('--sy-water',look.cloth);art.style.setProperty('--sy-paper',look.paper);
    name.textContent=look.name;detail.textContent=look.detail;suggestion.textContent=look.suggestion;quote.textContent=`“${look.note}”`;
    apply.disabled=state.isPending;cancel.disabled=state.isPending;
  }
  async function commit(){if(state.isPending)return;const allowed=options.canApply();if(!allowed){status.textContent=SOYA_T_TEXT.life_ui_004;return;}
    const promise=state.applyAsync(options.apply,allowed);render();status.textContent=SOYA_T_TEXT.life_ui_005;
    const ok=await promise;render();if(ok){options.close();}else status.textContent=SOYA_T_TEXT.life_ui_006;
  }
  render();return root;
}

export interface StarPanelOptions {existing:StarMemory[];hour:number;skyAvailable?:boolean;apply:Save<StarMemory[]>;close:()=>void}
const SVG='http://www.w3.org/2000/svg';
export function createStarPanel(options:StarPanelOptions):HTMLElement{
  const root=el('section','sy-life sy-star-panel'),head=el('h3','',SOYA_T_TEXT.life_ui_007);
  const select=el('div','sy-life-options'),modes=el('div','sy-life-options'),hint=el('p','sy-star-hint');
  const graph=el('div','sy-star-graph');graph.setAttribute('aria-label',SOYA_T_TEXT.life_ui_008);
  const lines=document.createElementNS(SVG,'svg');lines.setAttribute('viewBox','0 0 100 100');lines.setAttribute('preserveAspectRatio','none');lines.setAttribute('aria-hidden','true');
  graph.append(lines);const points=el('div','sy-star-points');graph.append(points);
  const status=live(),controls=el('div','sy-life-actions'),actions=el('div','sy-life-actions');
  let existing=options.existing.map(s=>({id:s.id,sources:[...s.sources]})),id:StarId='toes',source:StarSource='paper',busy=false;
  const drafts=new Map<StarId,StarDrawing>();let drawing=new StarDrawing(id,source);drafts.set(id,drawing);
  const labels=new Map<StarId,HTMLButtonElement>();let dots:HTMLButtonElement[]=[];
  let hintEdge:readonly [number,number]|null=null;
  const skyAllowed=Boolean(options.skyAvailable&&starLighting(options.hour).skyAllowed);
  function selectCard(next:StarId){if(busy)return;id=next;drawing=drafts.get(next)??new StarDrawing(next,source);drafts.set(next,drawing);hintEdge=null;updateGraph(true);status.textContent=SOYA_T_TEXT.life_ui_009;}
  for(const card of STAR_IDS){const b=button(STAR_CARDS[card].name,()=>selectCard(card));labels.set(card,b);select.append(b);}
  const paper=button(SOYA_T_TEXT.life_ui_010,()=>{if(busy)return;source='paper';drawing.fallbackToPaper();updateGraph(false);});
  modes.append(paper);
  // Never label a paper-only exercise as a live sky observation. A verified sky caller may opt in.
  if(skyAllowed){root.append(el('p','sy-muted',T.skyNote));const sky=button(T.skyButton,()=>{if(busy)return;source='sky';const previous=drawing;drawing=new StarDrawing(id,'sky');for(const [a,b] of previous.edges){drawing.selectPoint(a);drawing.selectPoint(b);}drafts.set(id,drawing);updateGraph(false);});modes.append(sky);}
  const undo=button(SOYA_T_TEXT.life_ui_012,()=>{if(!busy){drawing.undo();hintEdge=null;updateGraph(false);status.textContent=SOYA_T_TEXT.life_ui_013;}});
  const showHint=button(SOYA_T_TEXT.life_ui_014,()=>{if(!busy){hintEdge=drawing.hint();updateGraph(false);status.textContent=hintEdge?`${hintEdge[0]+1}${SOYA_T_TEXT.life_ui_015}${hintEdge[1]+1}${SOYA_T_TEXT.life_ui_016}`:SOYA_T_TEXT.life_ui_017;}});
  const trace=button(SOYA_T_TEXT.life_ui_018,()=>{if(!busy){drawing.trace();hintEdge=null;updateGraph(false);describeProgress(SOYA_T_TEXT.life_ui_019);}});
  controls.append(undo,showHint,trace);
  const save=button(SOYA_T_TEXT.life_ui_020,()=>{void finish();}),close=button(SOYA_T_TEXT.controller_039,()=>{if(!busy)options.close();});
  actions.append(close,save);root.append(head,select,modes,hint,graph,status,controls,actions);
  function describeProgress(text:string){status.textContent=drawing.complete?`${STAR_CARDS[id].result}${SOYA_T_TEXT.life_ui_021}`:text;}
  function choose(index:number){if(busy)return;const step=drawing.selectPoint(index);hintEdge=null;updateGraph(false);
    describeProgress({selected:`${index+1}${SOYA_T_TEXT.life_ui_022}`,added:SOYA_T_TEXT.life_ui_019,duplicate:SOYA_T_TEXT.life_ui_023,wrong:SOYA_T_TEXT.life_ui_024,cancelled:SOYA_T_TEXT.life_ui_025,complete:SOYA_T_TEXT.life_ui_026}[step]);
  }
  function updateGraph(rebuild:boolean){
    for(const [key,b] of labels){const memories=existing.find(s=>s.id===key);b.textContent=STAR_CARDS[key].name+(memories?.sources.length?' ✓':'');b.setAttribute('aria-pressed',String(key===id));b.disabled=busy;}
    paper.setAttribute('aria-pressed',String(drawing.source==='paper'));paper.disabled=busy;
    if(skyAllowed&&modes.children[1] instanceof HTMLButtonElement){modes.children[1].setAttribute('aria-pressed',String(drawing.source==='sky'));modes.children[1].disabled=busy;}
    hint.textContent=STAR_CARDS[id].hint;graph.classList.toggle('sky',drawing.source==='sky');
    lines.replaceChildren();
    const addLine=(edge:readonly [number,number],cl:string)=>{const [p1,p2]=edge.map(index=>STAR_CARDS[id].points[index]);const line=document.createElementNS(SVG,'line');line.setAttribute('x1',String(p1[0]*100));line.setAttribute('y1',String(p1[1]*100));line.setAttribute('x2',String(p2[0]*100));line.setAttribute('y2',String(p2[1]*100));line.setAttribute('class',cl);lines.append(line);};
    drawing.edges.forEach(e=>addLine(e,'solved'));if(hintEdge)addLine(hintEdge,'hint');
    if(rebuild){points.replaceChildren();dots=STAR_CARDS[id].points.map(([x,y],i)=>{const b=button(`${i+1}`,()=>choose(i));b.className='sy-star-dot';b.dataset.point=String(i);b.style.left=`${x*100}%`;b.style.top=`${y*100}%`;b.setAttribute('aria-label',`${i+1}${SOYA_T_TEXT.life_ui_027}`);points.append(b);return b;});}
    dots.forEach((b,i)=>{b.setAttribute('aria-pressed',String(drawing.selected===i));b.disabled=busy;});
    undo.disabled=busy||!drawing.edges.length;showHint.disabled=busy||drawing.complete;trace.disabled=busy||drawing.complete;
    save.disabled=busy||!drawing.complete;close.disabled=busy;
  }
  // Two-button taps and native keyboard input use choose(); pointer drags connect from one point to another.
  let pointerStart:{id:number;index:number}|null=null,suppressClick=false;
  graph.addEventListener('pointerdown',e=>{const b=(e.target as Element).closest('[data-point]') as HTMLElement|null;if(b)pointerStart={id:e.pointerId,index:Number(b.dataset.point)};});
  graph.addEventListener('pointercancel',()=>{pointerStart=null;});
  graph.addEventListener('pointerup',e=>{const start=pointerStart;pointerStart=null;if(!start||start.id!==e.pointerId||busy)return;const endpoint=(document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-point]') as HTMLElement|null);if(!endpoint||!graph.contains(endpoint))return;const end=Number(endpoint.dataset.point);if(end!==start.index){drawing.cancelPoint();choose(start.index);choose(end);suppressClick=true;window.setTimeout(()=>{suppressClick=false;},0);}});
  graph.addEventListener('click',e=>{if(suppressClick){e.stopImmediatePropagation();e.preventDefault();suppressClick=false;}},true);
  async function finish(){if(busy||!drawing.complete)return;busy=true;updateGraph(false);status.textContent=SOYA_T_TEXT.life_ui_028;
    try{const result=drawing.finish(existing);if(await options.apply(result)===false){status.textContent=SOYA_T_TEXT.life_ui_029;return;}existing=result;status.textContent=`${STAR_CARDS[id].result}${SOYA_T_TEXT.life_ui_030}`;}
    catch{status.textContent=SOYA_T_TEXT.life_ui_029;}
    finally{busy=false;updateGraph(false);}
  }
  updateGraph(true);status.textContent=SOYA_T_TEXT.life_ui_009;return root;
}
