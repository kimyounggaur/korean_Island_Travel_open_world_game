/** 인천 해도와 항해록에서 동일하게 쓰는 이웃 섬 읽기 카드. 기록을 저장하거나 게임을 진행시키지 않는다. */
import { NEIGHBOR_TOPICS, neighborSources, type NeighborItem, type NeighborId } from '../data/neighbors';
import { esc } from './html';
import { neighborArt, neighborArtLabels } from './neighbor-art';
import { NEIGHBOR_CARD_T as T } from './texts';
import { canEnterGimpoTraining } from '../gimpo/entry';

type Layer = 'base' | 'record';

interface Actions {
  onClose: () => void;
  onChange?: () => void;
  /** 해도는 기존 정보 카드의 닫기 단추를 사용한다. */
  externalClose?: boolean;
}

function labels(item: NeighborItem, layer: Layer): string {
  return neighborArtLabels(item.artKey, layer).map(esc).join(' · ');
}

function sourceRows(item: NeighborItem): string {
  return item.sourceIds.flatMap(id => {
    const source = neighborSources.find(it => it.id === id);
    if (!source) return [];
    const pub = source.publishedMonth ? `<span>${T.published} · ${esc(source.publishedMonth)}</span>` : '';
    return [`<li><strong>${esc(source.institution)}</strong><span>${esc(source.title)}</span>
      ${pub}<span>${T.reviewed} · ${esc(source.reviewedMonth)}</span>
      <span>${T.sourceNote} · ${T.evidence[source.evidence]}</span></li>`];
  }).join('');
}

/** 순수 렌더 함수. 섬 이름·원고·출처는 모두 이스케이프한 뒤 표시한다. */
export function neighborCardMarkup(item: NeighborItem, externalClose = false, suffix = '1', art = neighborArt(item.artKey)): string {
  const close = externalClose ? '' : `<button type="button" class="neighbor-close" aria-label="${T.close}">×</button>`;
  const sourceId = `neighbor-sources-${esc(suffix)}`;
  const training = canEnterGimpoTraining(item.id) ? `<button class="neighbor-training" type="button">${T.training}</button><p class="neighbor-notice">${T.trainingNotice}</p>` : `<p class="neighbor-notice">${T.observeOnly}</p>`;
  return `<section class="neighbor-card" data-neighbor-id="${esc(item.id)}" data-layer="base">
      ${close}
      <p class="neighbor-meta">${esc(item.regionLabel)} · ${esc(NEIGHBOR_TOPICS[item.topic])}</p>
      <h3 class="neighbor-title" tabindex="-1">${esc(item.label)}</h3>
      <p class="neighbor-question">${esc(item.question)}</p>
      <figure class="neighbor-figure${art ? '' : ' art-missing'}">
        <div class="neighbor-illustration">${art}</div>
        <div class="neighbor-art-labels" aria-hidden="true">
          <span data-art-labels="base">${labels(item, 'base')}</span>
          <span data-art-labels="record">${labels(item, 'record')}</span>
        </div>
        <p class="neighbor-art-error">${T.artError}</p>
        <figcaption class="neighbor-description">${esc(item.baseAlt)}</figcaption>
      </figure>
      <div class="neighbor-copy">
        <p data-layer-copy="base" aria-hidden="false">${esc(item.prompt)}</p>
        <p data-layer-copy="record" aria-hidden="true">${esc(item.answer)}</p>
      </div>
      <button class="neighbor-toggle" type="button" aria-pressed="false">${T.showRecord}</button>
      <p class="neighbor-live" role="status" aria-live="polite" aria-atomic="true"></p>
      <button class="neighbor-sources-toggle" type="button" aria-expanded="false" aria-controls="${sourceId}">${T.sources}</button>
      <ul class="neighbor-sources" id="${sourceId}" hidden>${sourceRows(item)}</ul>
      ${training}
      <p class="neighbor-notice">${T.notice}</p>
    </section>`;
}

let nextCardId = 0;

export class NeighborCard {
  private readonly instanceId = String(++nextCardId);
  private card: HTMLElement | null = null;
  private item: NeighborItem | null = null;
  private layer: Layer = 'base';
  private openedSources = false;
  private hostLive: string | null = null;
  private hadHostLive = false;

  constructor(private readonly root: HTMLElement, private readonly actions: Actions) {}

  get id(): NeighborId | null { return this.item?.id ?? null; }
  get recordVisible(): boolean { return this.layer === 'record'; }
  get sourcesOpen(): boolean { return this.openedSources; }

  show(item: NeighborItem): void {
    // 화면의 다른 값이 다시 그려져도 이미 읽고 있는 답과 자료 상태를 보존한다.
    if (item.id === this.id && this.card && this.root.contains(this.card)) return;
    this.hide();
    this.item = item;
    this.layer = 'base';
    this.openedSources = false;
    this.hadHostLive = this.root.hasAttribute('aria-live');
    this.hostLive = this.root.getAttribute('aria-live');
    if (this.hadHostLive) this.root.setAttribute('aria-live', 'off');

    let markup: string;
    try {
      markup = neighborCardMarkup(item, this.actions.externalClose, this.instanceId);
    } catch {
      markup = neighborCardMarkup(item, this.actions.externalClose, this.instanceId, '');
    }
    this.root.innerHTML = markup;
    this.card = this.root.querySelector('.neighbor-card');
    if (!this.card) return;
    const find = <T extends HTMLElement>(sel: string): T | null => this.card!.querySelector<T>(sel);
    // SVG 자체를 그릴 수 없어도 카드 텍스트와 기록 전환은 남긴다.
    if (!find('.neighbor-art')) find('.neighbor-figure')?.classList.add('art-missing');
    find<HTMLButtonElement>('.neighbor-toggle')?.addEventListener('click', () => this.toggle());
    find<HTMLButtonElement>('.neighbor-sources-toggle')?.addEventListener('click', () => this.setSources(!this.openedSources));
    const training = find<HTMLButtonElement>('.neighbor-training');
    if (training && canEnterGimpoTraining(item.id)) {
      const id = item.id;
      training.addEventListener('click', async () => {
        training.disabled = true;
        training.textContent = T.trainingLoading;
        try {
          const { openGimpoTraining } = await import('../gimpo/training-ui');
          // A later card selection/close invalidates this pending load.
          if (this.item?.id === id && this.card?.contains(training) && training.isConnected) {
            training.disabled = false;
            training.textContent = T.training;
            openGimpoTraining(id, training);
          }
        } catch {
          if (training.isConnected) training.textContent = T.trainingRetry;
        } finally {
          training.disabled = false;
          if (training.textContent === T.trainingLoading) training.textContent = T.training;
        }
      });
    }
    find<HTMLButtonElement>('.neighbor-close')?.addEventListener('click', () => this.actions.onClose());
  }

  /** 같은 DOM에서 단추를 계속 사용해 키보드 초점과 그림 기준점을 유지한다. */
  private toggle(): void {
    if (!this.card || !this.item) return;
    this.layer = this.layer === 'base' ? 'record' : 'base';
    const show = this.recordVisible;
    this.card.dataset.layer = this.layer;
    const toggle = this.card.querySelector<HTMLButtonElement>('.neighbor-toggle');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(show));
      toggle.textContent = show ? T.showBase : T.showRecord;
    }
    this.card.querySelectorAll<HTMLElement>('[data-layer-copy]').forEach(p => {
      p.setAttribute('aria-hidden', String(p.dataset.layerCopy !== this.layer));
    });
    const alt = this.card.querySelector<HTMLElement>('.neighbor-description');
    if (alt) alt.textContent = show ? this.item.recordAlt : this.item.baseAlt;
    const live = this.card.querySelector<HTMLElement>('.neighbor-live');
    if (live) live.textContent = show ? this.item.answer : this.item.prompt;
    this.actions.onChange?.();
  }

  private setSources(open: boolean): boolean {
    if (!this.card || open === this.openedSources) return false;
    this.openedSources = open;
    const button = this.card.querySelector<HTMLButtonElement>('.neighbor-sources-toggle');
    const sources = this.card.querySelector<HTMLElement>('.neighbor-sources');
    button?.setAttribute('aria-expanded', String(open));
    if (sources) sources.hidden = !open;
    if (!open) button?.focus({ preventScroll: true });
    this.actions.onChange?.();
    return true;
  }

  /** Esc 등으로 자료 보기만 먼저 닫을 때 true를 돌려준다. */
  back(): boolean { return this.setSources(false); }

  focus(): void {
    this.card?.querySelector<HTMLElement>('.neighbor-title')?.focus({ preventScroll: true });
  }

  hide(): void {
    if (this.card) {
      this.card.remove();
      if (this.hadHostLive) {
        this.root.setAttribute('aria-live', this.hostLive ?? 'polite');
      }
    }
    this.card = null;
    this.item = null;
    this.layer = 'base';
    this.openedSources = false;
    this.hadHostLive = false;
    this.hostLive = null;
  }
}
