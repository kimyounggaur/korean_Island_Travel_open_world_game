/**
 * 해도 시트의 두 보기('이 바다', '인천 전체')를 바꾸는 탭. 단추를 누르거나 ←/→ 키(Home/End)로 옮긴다.
 * 접근성: 탭 단추의 aria-selected, 보이는 탭만 Tab 키로 닿게 하는 tabindex, 가려진 칸의 hidden을 함께 맞춘다.
 */
export type MapView = 'sea' | 'all';

export interface MapTabEls {
  tabSea: HTMLElement;
  tabAll: HTMLElement;
  paneSea: HTMLElement;
  paneAll: HTMLElement;
}

export class MapTabs {
  private cur: MapView = 'sea';

  constructor(
    private readonly els: MapTabEls,
    private readonly onChange: (v: MapView) => void,
  ) {
    els.tabSea.addEventListener('click', () => this.show('sea'));
    els.tabAll.addEventListener('click', () => this.show('all'));
    for (const t of [els.tabSea, els.tabAll]) {
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        // 게임의 조종 키(방향키)로 새어 나가면 탭을 옮기는 동안 배가 돌아 버린다
        e.stopPropagation();
        const next: MapView =
          e.key === 'Home' ? 'sea' : e.key === 'End' ? 'all' : this.cur === 'sea' ? 'all' : 'sea';
        this.show(next, true);
      });
    }
  }

  get current(): MapView {
    return this.cur;
  }

  /** 보기를 바꾼다. focus가 참이면 그 탭 단추로 키보드 초점도 옮긴다 */
  show(v: MapView, focus = false): void {
    this.cur = v;
    const all = v === 'all';
    const { tabSea, tabAll, paneSea, paneAll } = this.els;
    tabSea.setAttribute('aria-selected', String(!all));
    tabAll.setAttribute('aria-selected', String(all));
    tabSea.tabIndex = all ? -1 : 0;
    tabAll.tabIndex = all ? 0 : -1;
    paneSea.hidden = all;
    paneAll.hidden = !all;
    if (focus) (all ? tabAll : tabSea).focus();
    this.onChange(v);
  }
}
