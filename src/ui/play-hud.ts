/**
 * 놀이 화면의 버튼과 띠(DOM): 행동 버튼(#act), 시점 버튼(#viewb), 사진 버튼(#shot),
 * 물이 돌아온다는 경고 띠(#warn), 물때 놓침 화면(#missed).
 * 계산은 하지 않는다. 글자와 켜고 끄기만 맡는다.
 */
import { FORM_T, HUD_T } from './texts';
export class PlayHud {
  private readonly act = document.getElementById('act') as HTMLButtonElement;
  private readonly run = document.getElementById('run') as HTMLButtonElement;
  private runToggle = false;
  private readonly viewl = document.getElementById('viewl') as HTMLElement;
  private readonly shot = document.getElementById('shot') as HTMLButtonElement;
  private readonly form = document.getElementById('form') as HTMLButtonElement;
  private readonly forml = document.getElementById('forml') as HTMLElement;
  private readonly formReason = document.getElementById('formReason') as HTMLElement;
  private readonly shotl = document.getElementById('shotl') as HTMLElement;
  private readonly warn = document.getElementById('warn') as HTMLElement;
  private readonly missed = document.getElementById('missed') as HTMLElement;
  private readonly miGo = document.getElementById('miGo') as HTMLButtonElement;

  constructor() {
    // 손가락으로 쓰는 기기(또는 처음 화면을 만지면)에서는 화면 조이스틱을 보이고 키 안내를 감춘다
    const root = document.documentElement;
    if (matchMedia('(pointer: coarse)').matches) root.classList.add('coarse');
    addEventListener('touchstart', () => root.classList.add('coarse'), { once: true, passive: true });
  }

  /** 시작 화면이 닫힌 뒤에만 조작 버튼을 보인다 */
  setPlaying(on: boolean): void {
    document.body.classList.toggle('playing', on);
    if (!on) this.setRun(false, false);
  }

  /** 요청 중에는 단추를 밝히고, 토글 방식의 눌림은 저장하지 않는 실제 켜 둔 상태를 나타낸다. */
  setRun(walking: boolean, on: boolean, latched = on): void {
    const body = document.body.classList;
    if (body.contains('walking') !== walking) body.toggle('walking', walking);
    const active = walking && on;
    if (this.run.classList.contains('on') !== active) this.run.classList.toggle('on', active);
    if (this.runToggle) {
      const pressed = String(latched);
      if (this.run.getAttribute('aria-pressed') !== pressed) this.run.setAttribute('aria-pressed', pressed);
    }
  }

  setRunMode(toggle: boolean): void {
    this.runToggle = toggle;
    const name = toggle ? HUD_T.runToggle : HUD_T.runHold;
    if (this.run.getAttribute('aria-label') !== name) this.run.setAttribute('aria-label', name);
    if (toggle && !this.run.hasAttribute('aria-pressed')) this.run.setAttribute('aria-pressed', 'false');
    else if (!toggle && this.run.hasAttribute('aria-pressed')) this.run.removeAttribute('aria-pressed');
  }

  setAct(label: string, enabled: boolean): void {
    if (this.act.textContent !== label) this.act.textContent = label;
    if (this.act.disabled === enabled) this.act.disabled = !enabled;
  }

  setView(high: boolean): void {
    this.viewl.textContent = high ? HUD_T.viewNear : HUD_T.viewHigh;
  }

  /** 관측 자리 가까이에서는 사진 버튼이 '관측 사진'이 된다(7단계) */
  setShot(obs: boolean): void {
    this.shot.classList.toggle('obs', obs);
    this.shotl.textContent = obs ? HUD_T.shotObs : HUD_T.shot;
  }

  /** 목적지 이름과 지금 누를 수 없는 까닭. aria-disabled여도 누르면 설명을 한다. */
  setForm(visible: boolean, toSpeedboat: boolean, reason: string | null): void {
    this.form.hidden = !visible;
    const label = toSpeedboat ? FORM_T.speedboat : FORM_T.survey;
    if (this.forml.textContent !== label) this.forml.textContent = label;
    const aria = toSpeedboat ? FORM_T.toSpeedboat : FORM_T.toSurvey;
    if (this.form.getAttribute('aria-label') !== aria) this.form.setAttribute('aria-label', aria);
    const disabled = String(reason !== null);
    if (this.form.getAttribute('aria-disabled') !== disabled) this.form.setAttribute('aria-disabled', disabled);
    if (this.formReason.textContent !== (reason ?? '')) this.formReason.textContent = reason ?? '';
  }

  onForm(f: () => void): void {
    this.form.addEventListener('click', f);
  }

  showWarn(html: string | null): void {
    if (html === null) {
      this.warn.classList.remove('on');
      return;
    }
    this.warn.innerHTML = html;
    this.warn.classList.add('on');
  }

  showMissed(open: boolean): void {
    this.missed.classList.toggle('on', open);
    if (open) this.miGo.focus({ preventScroll: true });
  }

  onRestartFromBoat(f: () => void): void {
    this.miGo.addEventListener('click', f);
  }

  onAct(f: () => void): void {
    this.act.addEventListener('click', f);
  }

  onView(f: () => void): void {
    document.getElementById('viewb')!.addEventListener('click', f);
  }

  onShot(f: () => void): void {
    this.shot.addEventListener('click', f);
  }
}
