import { HOLD_MS, MooringHands, type MooringSlack } from '../play/mooring-hands';
import { waterDirection } from '../play/mooring-water';
import { MOORING_T as T } from './texts';
import './mooring-panel.css';

interface HandPanel {
  dialog: HTMLDialogElement;
  body: HTMLElement;
  lesson: boolean;
  calm: boolean;
  quick: boolean;
  velocity: number;
  done: (value: MooringSlack | 'lesson') => void;
}

const art = {
  hook: '<g id="mhLoop">' + rope('M-42 66 C-29 42 -65 41 -65 -3 A65 57 0 1 1 65 -3 C65 41 29 42 42 66 L85 148') + '</g>',
  wrap: [62,77].map((r, i) =>
    '<circle r="'+r+'" fill="none" stroke="#6f471a" opacity=".53" stroke-width="2" stroke-dasharray="5 4"/>' +
    '<g id="mhTurn'+i+'" transform="rotate(-90)" stroke-linecap="round" fill="none">' +
    ['#72471f','#e7a84f','#fff3b3'].map((c,j) => '<circle r="'+r+'" pathLength="1" stroke="'+c+'" stroke-width="'+[13,9,3][j]+'" stroke-dasharray="0 2"/>').join('') +
    '</g>').join(''),
};
const knots = [
  { from:[-88,49], to:[82,-52], curve:'M-88 49 Q-26 56 9 1 T82 -52' },
  { from:[82,-52], to:[-84,-38], curve:'M82 -52 C104 110 -133 110 -84 -38' },
  { from:[-84,-38], to:[93,51], curve:'M-84 -38 Q-37 -57 4 0 T93 51' },
];
function rope(path: string): string {
  return '<g fill="none" stroke-linecap="round">' +
    ['#703914','#dc8d37','#ffdd91','#f5be56'].map((color,i) =>
      '<path d="'+path+'" stroke="'+color+'" stroke-width="'+[14,10,6,6][i]+'"'+
      (i===3?' stroke-dasharray="1 7"':'')+'/>').join('') + '</g>';
}
function bollard(): string {
  return '<ellipse cy="8" rx="51" ry="47" fill="#6f5735" opacity=".24"/>' +
    '<circle cy="4" r="47" fill="#123d42"/><circle r="46" fill="#327077" stroke="#173e42" stroke-width="3"/>' +
    '<circle r="39" fill="#174d53" stroke="#9ac7b2" stroke-width="2"/>' +
    '<path d="M-25 -18 A31 31 0 0 1 26 -17" stroke="#70a59a" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<g stroke="#f2d398" stroke-width="3.5" stroke-linecap="round" fill="none"><circle cy="-10" r="5"/>' +
    '<path d="M0 -5V19 M-9 0H9 M-17 5 Q-11 18 0 19 Q12 17 17 5 M-17 5L-17 12 M17 5V12"/></g>';
}
function knotArt(i: number): string {
  const {from:[x,y],to:[a,b],curve} = knots[i];
  return knots.slice(0,i).map(k=>rope(k.curve)).join('') +
    '<path d="'+curve+'" stroke="#fff9e6" stroke-width="7" fill="none"/>' +
    '<path d="'+curve+'" stroke="#974c1f" stroke-width="3" stroke-dasharray="4 5" fill="none"/>' +
    '<path id="mhLead" fill="none" stroke="#bc5424" stroke-linecap="round" stroke-width="9"/>' +
    '<circle id="mhEnd" cx="'+a+'" cy="'+b+'" r="17" fill="#fffaed" stroke="#144f50" stroke-width="4"/>' +
    '<circle id="mhStart" cx="'+x+'" cy="'+y+'" r="17" fill="#b64420" stroke="#fff5d3" stroke-width="4"/>';
}
function choiceArt(loose: boolean): string {
  return '<svg viewBox="0 0 164 80" aria-hidden="true">' +
    '<g fill="none" stroke="#46888a" stroke-width="1.6"><path d="M0 68 q10 3 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0"/>' +
    '<path d="M14 74 h15m23 0h9m50 0h24"/></g>' +
    '<rect x="12" y="16" width="9" height="50" rx="2" fill="#254e49"/><rect x="9" y="12" width="15" height="8" rx="2" fill="#1a615d"/>' +
    '<path d="M102 43H156L148 60H114Z" fill="#1e6464"/><path d="M120 43V32H140V43Z" fill="#d09b5e"/>' +
    '<path d="M17 24 Q66 '+(loose?'89':'35')+' 110 44" fill="none" stroke="#ac481e" stroke-linecap="round" stroke-width="5"/></svg>';
}

type Point = {x:number; y:number};
interface Gesture { id:number; start:Point; grab:Point; moved:boolean }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function mountHands(opts: HandPanel): () => void {
  const {dialog,body,lesson,quick,done} = opts;
  const calm = opts.calm || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = new MooringHands(lesson, quick);
  const abort = new AbortController(), {signal} = abort;
  const caption = el('div','mh-caption');
  const paper = el('div','mh-paper');
  const label = el('h3','mh-label');
  const hint = el('p','mh-hint');
  const action = el('div','mh-actions');
  const drawing = el('div','mh-drawing');
  const tag = el('small','mh-tag');
  const status = el('div','mh-status');
  status.setAttribute('role','status');
  status.setAttribute('aria-atomic','true');
  drawing.setAttribute('aria-hidden','true');
  drawing.innerHTML = '<svg viewBox="-165 -100 330 200" aria-hidden="true">' +
    '<g class="mh-screws" fill="#e4c297" stroke="#9e7744" stroke-width="1.3">' +
    [[-150,-85],[150,-85],[-150,85],[150,85]].map(([x,y]) => '<circle r="4" cx="'+x+'" cy="'+y+'"/>').join('')+'</g>' +
    bollard() + '<g id="mhArt"></g></svg>';
  const svg = drawing.querySelector('svg')!;
  const stage = svg.querySelector<SVGGElement>('#mhArt')!;
  const hold = el('span','mh-hold',T.hold);
  if (!calm) hold.style.setProperty('--mh-hold-time',HOLD_MS+'ms');
  drawing.append(hold);
  caption.append(tag,label,hint);
  paper.append(caption,drawing);
  body.replaceChildren(paper,action,status);
  let gesture: Gesture | null = null;
  let holdTimer = 0, holdId: number | null = null;
  let loop: SVGGElement | null = null;
  let loopPos: Point = {x:0,y:0};
  let frame = 0, visibleTime = 0, previous = 0;

  function showLoop(position: Point) {
    loopPos = position;
    loop?.setAttribute('transform','translate('+position.x+' '+position.y+')');
  }
  function sway(time: number) {
    if (document.hidden || state.step !== 'hook' || signal.aborted) return;
    if (previous) visibleTime += Math.min(50,time-previous);
    previous = time;
    if (!gesture) showLoop({x:78*Math.sin(visibleTime/680),y:0});
    frame = requestAnimationFrame(sway);
  }
  function showTurns() {
    for (let i=0;i<2;i++) {
      const amount = Math.min(1,Math.max(0,state.turns-i));
      const g = stage.querySelector<SVGGElement>('#mhTurn'+i)!;
      g.style.visibility = amount ? 'visible' : 'hidden';
      g.querySelectorAll('circle').forEach(c=>c.setAttribute('stroke-dasharray',amount+' 2'));
    }
  }
  function button(text: string, handler: () => void, name = 'main') {
    const b = el('button','mh-'+name,text);
    b.type = 'button';
    b.onclick = () => { if (b.isConnected && !signal.aborted && !gesture && holdId === null) handler(); };
    action.append(b);
    return b;
  }
  function render() {
    cancelAnimationFrame(frame);
    const step = state.step;
    if (step === 'closing') { done('lesson'); return; }
    const changed = step !== dialog.dataset.step;
    dialog.dataset.step = step;
    paper.scrollTop = caption.scrollTop = 0;
    action.replaceChildren();
    loop = null;
    hold.hidden = !(step === 'wrap' && quick);
    drawing.hidden = step === 'length';
    tag.textContent = step === 'knot' ? T.name : '';
    label.textContent = T[step];
    if (step === 'hook') {
      hint.textContent = state.hookMisses ? T.hookRetry : calm ? T.hookCalm : T.hookHint;
      stage.innerHTML = art.hook;
      loop = stage.querySelector<SVGGElement>('#mhLoop');
      showLoop({x:calm ? -75 : 0,y:0});
      if (!calm && !document.hidden) frame = requestAnimationFrame(sway);
      button(T.steps.hook,()=>{state.hook();render();});
    } else if (step === 'wrap') {
      stage.innerHTML = art.wrap;
      showTurns();
      hint.textContent = state.halfTurns ? T.wraps[state.halfTurns] : T.wrapHint;
      button(T.steps.wrap,()=>{state.wind();render();});
      if (quick) button(T.quick,()=>{state.shortcut();render();},'quick');
    } else if (step === 'knot') {
      stage.innerHTML = knotArt(state.knotIndex);
      hint.textContent = state.knotMisses ? T.retry : T.joins[state.knotIndex];
      button(T.steps.knot,()=>{state.join();render();});
    } else {
      hint.textContent = T.tide[waterDirection(opts.velocity)];
      for (const length of ['tight','generous'] as const) {
        const b = button(T[length],()=>{if (state.choose()) done(length);},'choice');
        b.insertAdjacentHTML('afterbegin',choiceArt(length === 'generous'));
      }
    }
    if (changed) status.textContent = label.textContent+' '+hint.textContent;
    else status.textContent = hint.textContent;
    action.querySelector('button')?.focus({preventScroll:true});
  }

  // Use the SVG transform rather than the outer box so letterboxing and rotation
  // never change the hit radius in CSS pixels.
  function local(e: PointerEvent): Point | null {
    const m=svg.getScreenCTM();
    if (!m || !m.a || !m.d) return null;
    return {x:(e.clientX-m.e)/m.a,y:(e.clientY-m.f)/m.d};
  }
  const scale = () => svg.getScreenCTM()?.a ?? 1;
  function releaseHold() {
    if (holdTimer) window.clearTimeout(holdTimer);
    if (holdId !== null && hold.hasPointerCapture(holdId)) hold.releasePointerCapture(holdId);
    holdId = null;
    holdTimer = 0;
    hold.classList.remove('holding');
  }
  function release() {
    const old = gesture;
    gesture = null;
    if (old && drawing.hasPointerCapture(old.id)) drawing.releasePointerCapture(old.id);
    state.release();
    releaseHold();
  }
  function cancelGesture() {
    const active = !!gesture;
    release();
    if (active && !signal.aborted) render();
  }
  hold.onpointerdown = e => {
    e.stopPropagation();
    if (e.button !== 0 || !e.isPrimary || gesture || holdId !== null) return;
    e.preventDefault();
    holdId = e.pointerId;
    hold.setPointerCapture(holdId);
    hold.classList.add('holding');
    holdTimer = window.setTimeout(()=>{
      releaseHold();
      if (signal.aborted || document.hidden) return;
      state.shortcut(); render();
    },HOLD_MS);
  };
  hold.onpointermove = e => {
    if (e.pointerId !== holdId) return;
    const b = hold.getBoundingClientRect();
    if (e.clientX < b.left || e.clientY < b.top || e.clientX > b.right || e.clientY > b.bottom) releaseHold();
  };
  hold.onpointerup = hold.onpointercancel = hold.onlostpointercapture = e => {if(e.pointerId === holdId) releaseHold();};
  drawing.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || gesture || holdId !== null || e.target === hold) return;
    const p = local(e);
    if (!p) return;
    e.preventDefault();
    const {x,y} = p;
    const k = knots[state.knotIndex];
    if (state.step === 'knot' && (!k || Math.hypot(x-k.from[0],y-k.from[1])*scale()>27)) return;
    const grab = Math.hypot(x-loopPos.x,y-loopPos.y) <= 86 ? {x:x-loopPos.x,y:y-loopPos.y} : {x:0,y:0};
    gesture = {id:e.pointerId,start:p,grab,moved:false};
    drawing.setPointerCapture(e.pointerId);
    if (state.step === 'wrap') state.move(x*scale(),y*scale());
  };
  function drag(e: PointerEvent) {
    const g=gesture;
    if (!g || g.id !== e.pointerId) return;
    const p = local(e);
    if (!p) return;
    const s=scale();
    if (Math.hypot(g.start.x-p.x,g.start.y-p.y)*s>3) g.moved=true;
    if (state.step === 'hook' && g.moved) {
      showLoop({x:p.x-g.grab.x,y:p.y-g.grab.y});
    } else if (state.step === 'wrap') {
      state.move(p.x*s,p.y*s);
      if (state.step === 'wrap') showTurns();
      // Finish this gesture before accepting touches on the next illustration.
      else { release(); render(); }
    } else if (state.step === 'knot') {
      const {from:[x,y]}=knots[state.knotIndex];
      stage.querySelector('#mhLead')?.setAttribute('d','M'+x+' '+y+' L'+p.x+' '+p.y);
    }
  }
  drawing.onpointermove = drag;
  drawing.onpointerup = e => {
    if (gesture?.id !== e.pointerId) return;
    drag(e);
    if (!gesture) return;
    const p=local(e);
    release();
    if (!p) return;
    if (state.step === 'hook') state.hook(Math.hypot(loopPos.x,loopPos.y)*scale());
    else if (state.step === 'knot') {
      const {to:[x,y]} = knots[state.knotIndex];
      state.join(Math.hypot(p.x-x,p.y-y)*scale()<=27);
    }
    render();
  };
  drawing.onpointercancel = drawing.onlostpointercapture = e => {
    if (e.pointerId === gesture?.id) cancelGesture();
  };
  const visibility = () => {
    cancelAnimationFrame(frame);
    previous = 0;
    if (document.hidden) cancelGesture();
    else if (state.step === 'hook' && !calm) frame = requestAnimationFrame(sway);
  };
  window.addEventListener('blur',cancelGesture,{signal});
  window.addEventListener('resize',cancelGesture,{signal});
  document.addEventListener('visibilitychange',visibility,{signal});
  function dispose() {
    abort.abort();
    cancelAnimationFrame(frame);
    release();
  }
  try { render(); } catch (error) { dispose(); throw error; }
  return dispose;
}
