import type { PhotoPlan } from '../journal/store';
/**
 * 사진 흐름: 사진 단추를 누르면 관측 지점 14 m 안에서는 '관측 사진기'(자리와 방향이 늘 같다)가 열리고,
 * 그 밖에서는 지금 보이는 장면이 앨범에 들어간다. 썰물·밀물 사진 두 장이 모이면 '물때 짝 사진 완성' 도장과 물음 카드가 열린다.
 * 화면 그리기(three)와 저장은 바깥에서 받는다. 이 파일은 흐름과 화면 글자만 맡는다.
 */
import * as THREE from 'three';
import type { Journal, PhotoInput } from '../journal/journal';
import { dataUrlToBlob } from '../journal/store';
import type { StampBook } from '../journal/stamps';
import { fovForFrame, frameRect } from './frame';
import { PHOTO, TEXT, ghostSlot, nearViewpoint, photoKind, thresholds, type PhotoKind } from './kind';
import { obsPose, type MarkerType, type ObsPose, type ObsViewpoint } from './pose';
import { PHOTO_T } from '../ui/texts';
import { SOIJAK_PHOTO_T } from '../ui/texts';


export interface ObsSpot extends ObsViewpoint {
  id: string;
  name: string;
  type: MarkerType;
  lowLevel?: number;
  highLevel?: number;
}

/** A free frame held only in the active voyage. It is not a journal record. */
export interface SeawayCapture {
  input: PhotoInput;
  url: string;
}

export interface FlowDeps {
  camera: THREE.PerspectiveCamera;
  /** 주어진 카메라로 960×720 JPEG data URL을 만든다 */
  capture: (cam: THREE.Camera) => string;
  journal: Journal;
  stamps: StampBook;
  /** 풀등 꼭대기 높이(m). 썰물 칸의 기본 기준(꼭대기 −0.4 m)을 정한다 */
  crest: number;
  spots: () => ObsSpot[];
  heightAt: (x: number, z: number) => number;
  /** Enabled only after the mapped, walkable new lookout and its ground-based pose are validated. */
  soijakPoseVerified?: (sp: ObsSpot) => boolean;
  /** 지금 놀이하는 몸(배 또는 사람)의 자리 */
  who: () => { x: number; z: number };
  /** Keep free photography at the inclusive visit boundary. */
  buoyHint?: () => string | null;
  /** 지금 물 높이(m), 게임 시간(시), 게임 시각 'HH:MM' */
  now: () => { lv: number; t: number; clock: string };
  /** 사진을 찍어도 되는 때인가(놀이 중, 시간 건너뛰기 아님, 놓침 화면 아님, 경고 중 아님) */
  canShoot: () => boolean;
  toast: (msg: string, sec?: number) => void;
  tone: (freqs: number[], dur?: number, type?: 'sine' | 'square' | 'triangle') => void;
  /** 찰칵 소리(없으면 짧은 알림음으로 대신) */
  shutter?: () => void;
  /** 사진기가 열리고 닫힐 때(배와 사람을 감추고 HUD를 정리하는 일은 바깥에서) */
  /** 관측 사진기를 처음 배치하기 전에 모양·일반 시야각을 되돌린다. */
  beforeOpen?: () => void;
  onOpen: (open: boolean) => void;
  /** 60장 가득 참 확인 창이 열리고 닫힐 때 */
  onFull?: (open: boolean) => void;
  onPairCommitted?: (id:string, generation:number) => void;
  openJournal: (spotId:string, generation:number) => void;
}

const FULL_ASK = PHOTO_T.fullAsk;

export class PhotoFlow {
  private readonly el = {
    finder: document.getElementById('finder') as HTMLElement,
    frame: document.getElementById('frame') as HTMLElement,
    ghost: document.getElementById('ghost') as HTMLImageElement,
    ghostT: document.getElementById('ghostT') as HTMLButtonElement,
    name: document.getElementById('fName') as HTMLElement,
    msg: document.getElementById('fMsg') as HTMLElement,
    snap: document.getElementById('snap') as HTMLButtonElement,
    close: document.getElementById('fClose') as HTMLButtonElement,
    full: document.getElementById('photoFull') as HTMLElement,
    fullMsg: document.getElementById('pfMsg') as HTMLElement,
    fullYes: document.getElementById('pfYes') as HTMLButtonElement,
    fullNo: document.getElementById('pfNo') as HTMLButtonElement,
  };
  private spot: ObsSpot | null = null;
  private kind: PhotoKind = 'mid';
  private ghostOn = true;
  private busy = false;
  private pending: { inp: PhotoInput; msg: string; sp?: ObsSpot; plan: PhotoPlan } | null = null;
  private journalTimer: ReturnType<typeof setTimeout> | null = null;
  private gen = 0;
  private readonly baseFov: number;

  constructor(private readonly d: FlowDeps) {
    this.baseFov = d.camera.fov;
    this.el.snap.addEventListener('click', () => void this.snap());
    this.el.close.addEventListener('click', () => this.close());
    this.el.ghostT.addEventListener('click', () => {
      this.ghostOn = !this.ghostOn;
      this.refresh(true);
    });
    this.el.fullYes.addEventListener('click', () => void this.resolveFull(true));
    this.el.fullNo.addEventListener('click', () => void this.resolveFull(false));
    this.d.journal.onChange(()=>{ if(this.isOpen && !this.busy)this.refresh(true); });
    addEventListener('resize', () => {
      if (this.isOpen) this.layout();
    });
  }

  get isOpen(): boolean {
    return this.spot !== null;
  }

  get fullAsking(): boolean {
    return this.pending !== null;
  }

  /** 지금 서 있는 자리에서 사진 단추가 '관측 사진'이 되는 지점 */
  near(): ObsSpot | null {
    const w = this.d.who();
    return nearViewpoint(this.d.spots(), w.x, w.z);
  }

  /** 사진 단추(또는 F키). 사진기가 열려 있으면 찍는다. */
  doShot(): void {
    if (this.busy || this.fullAsking || !this.d.canShoot()) return;
    if (this.isOpen) {
      void this.snap();
      return;
    }
    const sp = this.near();
    if (sp) this.open(sp);
    else void this.freePhoto();
  }

  cancelPendingJournal(): void {
    if (this.journalTimer === null) return;
    clearTimeout(this.journalTimer);
    this.journalTimer = null;
  }

  dismissFull(): void {
    if (!this.pending) return;
    this.pending = null;
    this.el.full.classList.remove('on');
    this.gen++;
    this.d.onFull?.(false);
  }

  private open(sp: ObsSpot): void {
    this.cancelPendingJournal();
    this.d.beforeOpen?.();
    this.d.camera.fov = this.baseFov;
    this.d.camera.updateProjectionMatrix();
    this.spot = sp;
    this.ghostOn = true;
    this.kind = this.kindNow();
    document.body.classList.add('finding');
    this.el.finder.classList.add('on');
    this.layout();
    this.refresh(true);
    this.d.onOpen(true);
  }

  close(): void {
    this.cancelPendingJournal();
    this.dismissFull();
    this.gen++;
    if (!this.spot) return;
    this.spot = null;
    this.el.finder.classList.remove('on');
    this.el.ghost.classList.remove('on');
    this.el.ghost.removeAttribute('src');
    document.body.classList.remove('finding');
    const c = this.d.camera;
    c.fov = this.baseFov;
    c.clearViewOffset();
    c.updateProjectionMatrix();
    this.d.onOpen(false);
  }

  private kindNow(): PhotoKind {
    const sp = this.spot;
    return sp ? photoKind(this.d.now().lv, thresholds(sp, this.d.crest)) : 'mid';
  }

  /** 틀 자리와 화면 카메라 시야각. 틀 안이 정확히 사진 한 장(세로 50°)이 되게 한다. */
  private layout(): void {
    const W = innerWidth;
    const H = innerHeight;
    const r = frameRect(W, H);
    const s = this.el.frame.style;
    s.left = `${r.x}px`;
    s.top = `${r.y}px`;
    s.width = `${r.w}px`;
    s.height = `${r.h}px`;
    const c = this.d.camera;
    c.fov = fovForFrame(H, r.h);
    // 틀의 가운데가 카메라가 바라보는 가운데가 되도록 화면을 옮긴다(틀은 화면 가운데보다 조금 위에 있다)
    c.setViewOffset(W, H, 0, H / 2 - (r.y + r.h / 2), W, H);
    c.updateProjectionMatrix();
  }

  /** 사진기가 열린 동안 화면 카메라를 관측 자리에 놓는다. 열려 있지 않으면 false */
  applyCamera(cam: THREE.PerspectiveCamera, lv: number): boolean {
    const sp = this.spot;
    if (!sp) return false;
    const p: ObsPose = obsPose(sp, sp.type, lv, this.d.heightAt(sp.x, sp.z));
    cam.position.set(p.px, p.py, p.pz);
    cam.lookAt(p.lx, p.ly, p.lz);
    return true;
  }

  /** 물때 칸이 바뀌면 안내 글과 겹칠 지난 사진을 갱신한다(0.25초마다) */
  tick(): void {
    if (!this.spot) return;
    const k = this.kindNow();
    if (k !== this.kind) {
      this.kind = k;
      this.refresh(true);
    }
  }

  private refresh(_force: boolean): void {
    const sp = this.spot;
    if (!sp) return;
    const pair = this.d.journal.pair(sp.id);
    const other = ghostSlot(this.kind, pair);
    const th = thresholds(sp, this.d.crest);
    this.el.name.textContent = PHOTO_T.spot(sp.name);
    this.el.msg.textContent = this.kind === 'mid' ? TEXT.mid(th.low, th.high) : other ? TEXT.ghost : TEXT.freeFrame;
    const show = !!other && this.ghostOn;
    if (other) this.el.ghost.src = other.url;
    else this.el.ghost.removeAttribute('src');
    this.el.ghost.classList.toggle('on', show);
    this.el.ghostT.style.display = other ? '' : 'none';
    this.el.ghostT.setAttribute('aria-pressed', String(this.ghostOn));
    this.el.snap.dataset.kind = this.kind;
  }

  private cameraForPhoto(): THREE.PerspectiveCamera {
    const src = this.d.camera;
    const cam = new THREE.PerspectiveCamera(Math.max(src.fov, PHOTO.fov), PHOTO.width / PHOTO.height, src.near, src.far);
    cam.position.copy(src.position);
    cam.quaternion.copy(src.quaternion);
    cam.updateMatrixWorld(true);
    return cam;
  }

  /** Same 960×720 composition as a free photo, without opening the finder,
   * sound, album writes, or record notices. The caller may retry when busy. */
  captureSeaway(): SeawayCapture | null {
    if (this.busy || this.fullAsking || this.isOpen || !this.d.canShoot()) return null;
    const n = this.d.now();
    try {
      const url = this.d.capture(this.cameraForPhoto());
      return { url, input: { vp: '', slot: 'free', blob: dataUrlToBlob(url), clock: n.clock, level: n.lv, t: n.t } };
    } catch {
      return null;
    }
  }

  /** Closing sheet writes are append-only, even if the album filled after
   * capturing. Never ask to evict or replace, nor invoke the normal shutter. */
  async saveSeawayPhoto(input: PhotoInput): Promise<'saved' | 'full' | 'error'> {
    if (this.busy || this.fullAsking || this.isOpen || input.slot !== 'free' || input.vp !== '') return 'error';
    this.busy = true;
    try {
      const plan = this.d.journal.photoPlan(input);
      if (plan.mode !== 'add' || plan.remove.length > 0) return 'full';
      const result = await this.d.journal.addPhoto(input, { plan });
      if (result.status === 'added' && !result.replaced) return 'saved';
      // A competing window may have filled the album between plan and write.
      return result.status === 'full' || this.d.journal.photoPlan(input).mode !== 'add' ? 'full' : 'error';
    } catch {
      return 'error';
    } finally {
      this.busy = false;
    }
  }

  private obsCamera(sp: ObsSpot, lv: number): THREE.PerspectiveCamera {
    const cam = new THREE.PerspectiveCamera(PHOTO.fov, PHOTO.width / PHOTO.height, this.d.camera.near, this.d.camera.far);
    const p = obsPose(sp, sp.type, lv, this.d.heightAt(sp.x, sp.z));
    cam.position.set(p.px, p.py, p.pz);
    cam.lookAt(p.lx, p.ly, p.lz);
    cam.updateMatrixWorld(true);
    return cam;
  }

  /** 관측 지점이 아닌 곳에서 지금 보이는 장면을 앨범에 넣는다 */
  private async freePhoto(): Promise<void> {
    const n = this.d.now();
    let blob: Blob;
    try {
      const url = this.d.capture(this.cameraForPhoto());
      blob = dataUrlToBlob(url);
    } catch (e) {
      console.error(e);
      this.d.toast(PHOTO_T.captureFail);
      return;
    }
    const hint=this.d.buoyHint?.();
    await this.store({ vp: '', slot: 'free', blob, clock: n.clock, level: n.lv, t: n.t }, hint ? TEXT.album+' '+hint : TEXT.album);
  }

  private async snap(): Promise<void> {
    const sp = this.spot;
    if (!sp || this.busy || this.fullAsking || !this.d.canShoot()) return;
    const n = this.d.now();
    const kind = photoKind(n.lv, thresholds(sp, this.d.crest));
    let blob: Blob;
    try {
      const url = this.d.capture(this.obsCamera(sp, n.lv));
      blob = dataUrlToBlob(url);
    } catch (e) {
      console.error(e);
      this.d.toast(PHOTO_T.captureFail);
      return;
    }
    const slot = kind === 'mid' ? 'free' : kind;
    const msg = kind === 'mid' ? TEXT.albumMid : kind === 'low' ? TEXT.low : TEXT.high;
    const inp: PhotoInput = { vp: slot === 'free' ? '' : sp.id, slot, blob, clock: n.clock, level: n.lv, t: n.t };
    // A post camera has a fixed ground-based pose while the water is below it. Compare every
    // camera/target component against the version's dry reference rather than guessing from image data.
    if (slot!=='free' && sp.id==='soijak-lookout' && sp.type==='post' && this.d.soijakPoseVerified?.(sp)) {
      const ground=this.d.heightAt(sp.x,sp.z);
      const actual=obsPose(sp,sp.type,n.lv,ground);
      const reference=obsPose(sp,sp.type,0,ground);
      if (Object.values(actual).every((v,i)=>Number.isFinite(v) && Math.abs(v-Object.values(reference)[i])<1e-9) &&
        ground>=thresholds(sp,this.d.crest).high && PHOTO.fov===50 && PHOTO.width===960 && PHOTO.height===720) inp.poseVersion='soijak-v1';
    }
    await this.store(inp, msg, sp);
  }

  /** 사진을 항해록에 넣는다. 가득 찼으면 묻고, 짝이 완성되면 도장을 찍는다. 넣었으면 true */
  private async store(inp: PhotoInput, msg: string, sp?: ObsSpot): Promise<boolean> {
    const myGen = this.gen;
    this.busy = true;
    try {
      const plan=this.d.journal.photoPlan(inp);
      if (plan.mode==='blocked') {
        this.d.toast(plan.blockedReason==='schema'?SOIJAK_PHOTO_T.store:PHOTO_T.noRoom);
        return false;
      }
      if (plan.mode==='evict' || (plan.mode==='replace' && plan.dependencies.length>0)) {
        this.pending = { inp, msg, sp, plan };
        const affects:string[]=[];
        if(plan.cards) affects.push(SOIJAK_PHOTO_T.store_2+plan.cards+SOIJAK_PHOTO_T.store_3);
        if(plan.ijak) affects.push(SOIJAK_PHOTO_T.store_4);
        if(plan.rack) affects.push(SOIJAK_PHOTO_T.store_5);
        if(plan.cabin) affects.push(SOIJAK_PHOTO_T.store_6);
        const info=affects.length ? ' '+affects.join(', ')+SOIJAK_PHOTO_T.store_info : '';
        this.el.fullMsg.textContent = (plan.mode==='evict' ? FULL_ASK : SOIJAK_PHOTO_T.store_7)+info;
        this.el.fullYes.textContent=plan.mode==='evict'?SOIJAK_PHOTO_T.store_8:SOIJAK_PHOTO_T.store_9;
        this.el.fullNo.textContent=SOIJAK_PHOTO_T.store_10;
        this.el.full.classList.add('on');
        this.el.fullYes.focus({ preventScroll: true });
        this.d.onFull?.(true);
        return false;
      }
      const r = await this.d.journal.addPhoto(inp,{plan});
      if (myGen !== this.gen) return false;
      if (r.status === 'cancelled') { if(this.isOpen)this.refresh(true); return false; }
      if (r.status === 'full') { this.d.toast(PHOTO_T.noRoom); return false; }
      if (this.isOpen) this.close();
      this.after(r.pairCompleted, msg, inp, plan.generation, sp);
      return true;
    } catch (e) {
      console.error(e);
      this.d.toast(PHOTO_T.captureFail);
      return false;
    } finally {
      this.busy = false;
    }
  }

  private after(pairCompleted: boolean, msg: string, inp: PhotoInput, generation: number, sp?: ObsSpot): void {
    if (this.d.shutter) this.d.shutter();
    else this.d.tone([880, 1320], 0.06, 'square'); // 찰칵
    this.d.toast(msg);
    if (pairCompleted && sp) {
      this.d.onPairCommitted?.(sp.id,generation);
      this.d.stamps.add({ id: `pair-${sp.id}`, title: `${TEXT.pairStamp} · ${sp.name}`, clock: inp.clock, level: inp.level });
      this.d.tone([523, 659, 784], 0.22);
      this.cancelPendingJournal();
      const ijGeneration = this.d.journal.ijakMemory.generation;
      const spotId=sp.id, token=this.gen;
      this.journalTimer = setTimeout(() => {
        this.journalTimer = null;
        const pair=this.d.journal.pair(spotId);
        if (token===this.gen && ijGeneration===this.d.journal.ijakMemory.generation && !document.hidden &&
            !this.busy && !this.isOpen && !this.fullAsking && pair.low && pair.high &&
            this.d.spots().some(s=>s.id===spotId) && this.d.canShoot()) this.d.openJournal(spotId,generation);
      }, 700);
    }
  }

  private async resolveFull(drop: boolean): Promise<void> {
    if (this.busy) return;
    const pending = this.pending;
    this.pending = null;
    this.el.full.classList.remove('on');
    this.d.onFull?.(false);
    if (!pending) return;
    if (!drop) {
      this.d.toast(PHOTO_T.notAdded);
      return;
    }
    const myGen = this.gen;
    this.busy = true;
    try {
      const r = await this.d.journal.addPhoto(pending.inp, { dropOldest: pending.plan.mode==='evict', plan:pending.plan });
      if (myGen !== this.gen) return;
      if (r.status === 'cancelled') { if(this.isOpen)this.refresh(true); return; }
      if (r.status === 'full') {
        this.d.toast(PHOTO_T.noRoom);
        return;
      }
      if (this.isOpen) this.close();
      this.after(r.pairCompleted, pending.msg, pending.inp, pending.plan.generation, pending.sp);
    } catch (e) {
      console.error(e);
      this.d.toast(PHOTO_T.captureFail);
    } finally {
      this.busy = false;
    }
  }
}
