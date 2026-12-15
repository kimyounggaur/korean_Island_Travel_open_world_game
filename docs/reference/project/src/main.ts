import './styles.css';
import { SeaScene } from './render/sea-scene';
import { loadHeightfield } from './world/heightfield';
import { PROTOTYPE_MODEL, level, maxOver, nextExtreme, nextSpringNeap, type TideModel } from './tide';
import { GameClock } from './play/clock';
import { TideCard, compText } from './ui/tide-card';
import type { TideFile } from './tide/tide-file';
import { layoutMsgs } from './ui/layout';

/** 단계 2에서 만드는 물때 파일(src/data/tide.json). 없으면 0단계 시안의 2성분 모형을 쓴다. */
const tideFiles = import.meta.glob<TideFile>('./data/tide.json', { eager: true, import: 'default' });
const tideFile: TideFile | undefined = Object.values(tideFiles)[0];
const model: TideModel = tideFile?.model ?? PROTOTYPE_MODEL;
const START = tideFile?.start ?? 1.13;
const clock = new GameClock(START, 60, tideFile?.clockOffset ?? 7 - 1.13);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const sea = new SeaScene(canvas);
const card = new TideCard(model, { crest: -2.0 });
let started = false;
let showPerf = false;
let uiT = 0;
let fpsAcc = 0;
let fpsN = 0;
let fps = 0;

function moonBrightness(t: number): number {
  const s2 = model.terms.find((c) => c.name === 'S2');
  const m2 = model.terms.find((c) => c.name === 'M2');
  const beatH = s2 && m2 ? 360 / (s2.speed - m2.speed) : 354.37;
  return (1 + Math.cos((2 * Math.PI * t) / (2 * beatH))) / 2;
}

function closeSheets(): void {
  document.querySelectorAll('.sheet.open').forEach((el) => {
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
  });
}
function openSheet(id: string): void {
  closeSheets();
  const el = $(id);
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  syncSettings();
}
function syncSettings(): void {
  document.querySelectorAll<HTMLButtonElement>('#segComp button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === clock.comp));
  $('compNote').textContent = `게임의 ${compText(clock.comp)}. 물때 한 바퀴(약 12.4시간)가 실제 ${(744.2 / clock.comp).toFixed(1)}분입니다.`;
  $('tgPerf').setAttribute('aria-checked', String(showPerf));
  $('perf').classList.toggle('on', showPerf);
}

function wireUi(): void {
  $('go').addEventListener('click', () => {
    started = true;
    $('start').classList.remove('on');
  });
  $('skLow').addEventListener('click', () => {
    const to = nextExtreme(model, clock.t, 'low');
    if (to !== null) clock.skipTo(to);
  });
  $('skHigh').addEventListener('click', () => {
    const to = nextExtreme(model, clock.t, 'high');
    if (to !== null) clock.skipTo(to);
  });
  $('bSettings').addEventListener('click', () => openSheet('settings'));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheets));
  document.querySelectorAll<HTMLButtonElement>('#segComp button').forEach((b) =>
    b.addEventListener('click', () => {
      clock.comp = Number(b.dataset.v);
      syncSettings();
    }),
  );
  $('toSpring').addEventListener('click', () => {
    const t = nextSpringNeap(model, clock.t, 'spring');
    if (t !== null) clock.t = t;
  });
  $('toNeap').addEventListener('click', () => {
    const t = nextSpringNeap(model, clock.t, 'neap');
    if (t !== null) clock.t = t;
  });
  $('tgPerf').addEventListener('click', () => {
    showPerf = !showPerf;
    syncSettings();
  });
  $('restart').addEventListener('click', () => {
    clock.t = START;
    closeSheets();
  });
}

function frame(dt: number): void {
  if (started) clock.advance(dt);
  const t = clock.t;
  sea.setTide(level(model, t), maxOver(model, t));
  sea.setTimeOfDay(clock.hourOfDay(), moonBrightness(t));
  sea.render(dt);
  fpsAcc += dt;
  fpsN++;
  uiT -= dt;
  if (uiT <= 0) {
    uiT = 0.25;
    card.update(clock);
    if (fpsAcc > 0.5) {
      fps = fpsN / fpsAcc;
      fpsAcc = 0;
      fpsN = 0;
    }
    if (showPerf) {
      const i = sea.info();
      $('perf').textContent = `fps ${fps.toFixed(0)} · 그리기 ${i.calls} · 삼각형 ${(i.triangles / 1000).toFixed(0)}천`;
    }
  }
}

async function init(): Promise<void> {
  wireUi();
  const name = new URLSearchParams(location.search).get('terrain') ?? 'practice-sea';
  const hf = await loadHeightfield(`${import.meta.env.BASE_URL}terrain/${name}`);
  sea.setHeightfield(hf);
  const bar = hf.meta.sandbars?.[0];
  if (bar) {
    card.crest = bar.crest;
    sea.controls.target.set(bar.x, bar.crest, bar.z);
  }
  const onResize = () => {
    sea.resize();
    layoutMsgs();
  };
  onResize();
  addEventListener('resize', onResize);
  document.fonts?.ready.then(layoutMsgs).catch(() => undefined);
  card.update(clock);
  let last = performance.now();
  sea.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!document.hidden) frame(dt);
  });
  if (import.meta.env.DEV) {
    // 흐름 시험용 통로(개발 서버에서만). 배포 빌드에는 들어가지 않는다.
    window.__iiv = {
      ready: true,
      model,
      clock,
      level: (tt: number) => level(model, tt),
      nextExtreme: (tt: number, k: 'low' | 'high') => nextExtreme(model, tt, k),
      setT: (tt: number) => {
        clock.t = tt;
        card.update(clock);
      },
      info: () => sea.info(),
      heightAt: (x: number, z: number) => hf.heightAt(x, z),
    };
  }
}

declare global {
  interface Window {
    __iiv?: Record<string, unknown>;
  }
}

init().catch((e) => {
  console.error(e);
  $('toast').textContent = '바다를 불러오지 못했습니다. 새로고침해 보세요.';
  $('toast').classList.add('on');
});
