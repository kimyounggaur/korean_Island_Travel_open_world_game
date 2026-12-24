import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Journal } from '../journal/journal';
import { StampBook } from '../journal/stamps';
import { MemoryStore } from '../journal/store';
import { PHOTO_T } from '../ui/texts';
import { PhotoFlow, type ObsSpot } from './flow';
import { TEXT } from './kind';

class FakeClassList {
  private readonly s = new Set<string>();
  add(...tokens: string[]) {
    for (const t of tokens) this.s.add(t);
  }
  remove(...tokens: string[]) {
    for (const t of tokens) this.s.delete(t);
  }
  toggle(t: string, force?: boolean) {
    if (force === undefined) {
      if (this.s.has(t)) this.s.delete(t);
      else this.s.add(t);
    } else if (force) {
      this.s.add(t);
    } else {
      this.s.delete(t);
    }
  }
  contains(t: string) {
    return this.s.has(t);
  }
}

class FakeEl {
  classList = new FakeClassList();
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  textContent = '';
  src = '';
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<() => void>>();
  focused = false;

  addEventListener(ev: string, fn: () => void) {
    const arr = this.listeners.get(ev) ?? [];
    arr.push(fn);
    this.listeners.set(ev, arr);
  }
  click() {
    for (const fn of this.listeners.get('click') ?? []) fn();
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
    if (k === 'src') this.src = '';
  }
  focus() {
    this.focused = true;
  }
}

function setupFakeDom() {
  const ids = new Map<string, FakeEl>();
  for (const id of ['finder', 'frame', 'ghost', 'ghostT', 'fName', 'fMsg', 'snap', 'fClose', 'photoFull', 'pfMsg', 'pfYes', 'pfNo']) {
    ids.set(id, new FakeEl());
  }
  const body = new FakeEl();
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevAdd = (globalThis as Record<string, unknown>).addEventListener;
  const prevW = (globalThis as Record<string, unknown>).innerWidth;
  const prevH = (globalThis as Record<string, unknown>).innerHeight;

  (globalThis as Record<string, unknown>).document = {
    body,
    getElementById: (id: string) => ids.get(id) ?? null,
  };
  (globalThis as Record<string, unknown>).addEventListener = () => undefined;
  (globalThis as Record<string, unknown>).innerWidth = 1280;
  (globalThis as Record<string, unknown>).innerHeight = 720;

  return {
    ids,
    body,
    restore() {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).addEventListener = prevAdd;
      (globalThis as Record<string, unknown>).innerWidth = prevW;
      (globalThis as Record<string, unknown>).innerHeight = prevH;
    },
  };
}

const VALID_JPEG_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const SPOT: ObsSpot = { id: 'buoy-1', name: '관측 부표', x: 0, z: 0, lookX: 0, lookZ: 50, type: 'buoy' };

function makeFlow(opts: { lv?: number; canShoot?: () => boolean; capture?: () => string; beforeOpen?: (cam: THREE.PerspectiveCamera) => void; who?: () => { x: number; z: number }; onOpen?: (open: boolean) => void; onFull?: (open: boolean) => void; openJournal?: (spotId:string,generation:number) => void } = {}) {
  const dom = setupFakeDom();
  const stamps = new StampBook();
  const journal = new Journal(new MemoryStore(), stamps, () => undefined);
  const toasts: string[] = [];
  const events: string[] = [];
  let lv = opts.lv ?? -3;
  const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.3, 3000);
  const flow = new PhotoFlow({
    camera: cam,
    capture: opts.capture ?? (() => VALID_JPEG_URL),
    journal,
    stamps,
    crest: -2,
    spots: () => [SPOT],
    heightAt: () => -5,
    who: opts.who ?? (() => ({ x: 0, z: 0 })),
    now: () => ({ lv, t: 6, clock: '12:00' }),
    canShoot: opts.canShoot ?? (() => true),
    toast: (m) => toasts.push(m),
    tone: () => undefined,
    shutter: () => events.push('shutter'),
    beforeOpen: opts.beforeOpen ? () => opts.beforeOpen?.(cam) : undefined,
    onOpen: (open) => {
      events.push(`onOpen:${open}`);
      opts.onOpen?.(open);
    },
    onFull: (open) => {
      events.push(`onFull:${open}`);
      opts.onFull?.(open);
    },
    openJournal: opts.openJournal ?? (() => events.push('openJournal')),
  });
  return {
    dom,
    flow,
    cam,
    journal,
    toasts,
    events,
    setLv(next: number) {
      lv = next;
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('PhotoFlow 상태 기계와 오류 처리', () => {
  let cleanups: Array<() => void> = [];

  beforeEach(() => {
    cleanups = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const c of cleanups.reverse()) c();
  });

  it('뱃길 사진은 임시로만 담고, 고른 자유 사진만 앨범에 추가한다', async () => {
    let allowed = true;
    let shots = 0;
    const ctx = makeFlow({ canShoot: () => allowed, capture: () => { shots++; return VALID_JPEG_URL; } });
    cleanups.push(() => ctx.dom.restore());
    const capture = ctx.flow.captureSeaway()!;
    expect(capture.url).toBe(VALID_JPEG_URL);
    expect(capture.input).toMatchObject({ vp: '', slot: 'free', clock: '12:00', t: 6, level: -3 });
    expect(capture.input.blob.type).toBe('image/jpeg');
    expect(ctx.journal.count()).toBe(0);
    expect(ctx.flow.isOpen).toBe(false);
    expect(ctx.events).toEqual([]);
    expect(ctx.toasts).toEqual([]);
    allowed = false;
    expect(ctx.flow.captureSeaway()).toBeNull();
    expect(shots).toBe(1);
    // Saving from the closing sheet is not a new free-photo capture, so
    // canShoot may now be false while the sheet blocks normal movement.
    expect(await ctx.flow.saveSeawayPhoto(capture.input)).toBe('saved');
    expect(ctx.journal.count()).toBe(1);
    expect(ctx.flow.fullAsking).toBe(false);
    expect(ctx.events).toEqual([]);
  });

  it('뱃길 맺음에서 앨범이 가득 차면 기존 사진을 전혀 지우지 않는다', async () => {
    const ctx = makeFlow();
    cleanups.push(() => ctx.dom.restore());
    const capture = ctx.flow.captureSeaway()!;
    for (let i = 0; i < 59; i++) {
      await ctx.journal.addPhoto({ vp: '', slot: 'free', blob: new Blob(['old']), clock: '07:00', level: 0, t: 1 });
    }
    expect(await ctx.flow.saveSeawayPhoto(capture.input)).toBe('saved');
    const ids = ctx.journal.photos.map(p => p.id);
    expect(ids).toHaveLength(60);
    expect(await ctx.flow.saveSeawayPhoto(capture.input)).toBe('full');
    expect(ctx.journal.photos.map(p => p.id)).toEqual(ids);
    expect(ctx.flow.fullAsking).toBe(false);
    expect(ctx.dom.ids.get('photoFull')!.classList.contains('on')).toBe(false);
    expect(ctx.events).toEqual([]);
  });

  it('관측 사진을 찍으면 onOpen(false) 뒤에 shutter가 불려 사람 포즈가 재생될 수 있다', async () => {
    const ctx = makeFlow({ lv: -3 });
    cleanups.push(() => ctx.dom.restore());

    ctx.flow.doShot(); // open finder
    expect(ctx.flow.isOpen).toBe(true);
    expect(ctx.events).toEqual(['onOpen:true']);

    ctx.flow.doShot(); // snap
    await flush();

    expect(ctx.flow.isOpen).toBe(false);
    expect(ctx.events).toEqual(['onOpen:true', 'onOpen:false', 'shutter']);
    expect(ctx.toasts).toEqual([TEXT.low]);
  });

  it('60장이 가득 찬 상태에서 F(doShot)와 canShoot=false를 막고, close()가 #photoFull과 #ghost를 정리한다', async () => {
    let allowed = true;
    let captureCount = 0;
    const ctx = makeFlow({
      lv: 2,
      canShoot: () => allowed,
      capture: () => {
        captureCount++;
        return VALID_JPEG_URL;
      },
    });
    cleanups.push(() => ctx.dom.restore());

    await ctx.journal.addPhoto({ vp: SPOT.id, slot: 'low', blob: new Blob(['a']), clock: '08:00', level: -3, t: 2 });
    for (let i = 0; i < 59; i++) {
      await ctx.journal.addPhoto({ vp: '', slot: 'free', blob: new Blob(['b']), clock: '09:00', level: 0, t: 3 });
    }
    expect(ctx.journal.count()).toBe(60);

    ctx.flow.doShot(); // open finder (ghost img gets src)
    expect(ctx.dom.ids.get('ghost')!.src).toMatch(/^blob:/);

    // snap -> full asking
    ctx.flow.doShot();
    await flush();
    expect(captureCount).toBe(1);
    expect(ctx.flow.fullAsking).toBe(true);
    expect(ctx.dom.ids.get('photoFull')!.classList.contains('on')).toBe(true);

    // fullAsking 중 추가 doShot은 무시된다
    const countBefore = ctx.journal.count();
    ctx.flow.doShot();
    await flush();
    expect(ctx.journal.count()).toBe(countBefore);
    expect(captureCount).toBe(1);

    // canShoot=false 중에도 close()는 #photoFull, #finder, #ghost.src를 모두 정리한다
    allowed = false;
    ctx.flow.close();
    expect(ctx.flow.fullAsking).toBe(false);
    expect(ctx.flow.isOpen).toBe(false);
    expect(ctx.dom.ids.get('photoFull')!.classList.contains('on')).toBe(false);
    expect(ctx.dom.ids.get('ghost')!.src).toBe('');
  });

  it('중간 물때 관측 사진이 60장 가득 참 확인을 거쳐 저장되면 "중간 물때 사진" 안내를 지킨다', async () => {
    const ctx = makeFlow({ lv: 0 });
    cleanups.push(() => ctx.dom.restore());

    for (let i = 0; i < 60; i++) {
      await ctx.journal.addPhoto({ vp: '', slot: 'free', blob: new Blob(['x']), clock: '09:00', level: 0, t: i });
    }
    ctx.flow.doShot(); // open finder
    ctx.flow.doShot(); // snap at mid tide -> #photoFull
    await flush();
    expect(ctx.flow.fullAsking).toBe(true);

    ctx.dom.ids.get('pfYes')!.click();
    await flush();
    expect(ctx.flow.isOpen).toBe(false);
    expect(ctx.toasts).toContain(TEXT.albumMid);
  });

  it('새 짝이 저장되고 700ms 뒤 유효한 바로 그 관측 지점에 항해록을 연다',async()=>{
    vi.useFakeTimers();
    const openJournal=vi.fn();
    const ctx=makeFlow({lv:2,openJournal});
    cleanups.push(()=>ctx.dom.restore());
    await ctx.journal.addPhoto({vp:SPOT.id,slot:'low',blob:new Blob(['a']),clock:'08:00',level:-3,t:2});
    ctx.flow.doShot();ctx.flow.doShot();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.journal.pair(SPOT.id).high).not.toBeNull();
    await vi.advanceTimersByTimeAsync(699);expect(openJournal).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);expect(openJournal).toHaveBeenCalledExactlyOnceWith(SPOT.id,ctx.journal.seamanshipGeneration);
  });

  it('짝 사진 완성 뒤 700 ms 항해록 열기 타이머는 close()나 cancelPendingJournal()로 취소된다', async () => {
    vi.useFakeTimers();
    const openJournal = vi.fn();
    const ctx = makeFlow({ lv: 2, openJournal });
    cleanups.push(() => ctx.dom.restore());

    await ctx.journal.addPhoto({ vp: SPOT.id, slot: 'low', blob: new Blob(['a']), clock: '08:00', level: -3, t: 2 });
    ctx.flow.doShot(); // open finder
    ctx.flow.doShot(); // snap high -> pair completed
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.journal.pair(SPOT.id).high).not.toBeNull();
    ctx.flow.cancelPendingJournal();
    vi.advanceTimersByTime(1000);
    expect(openJournal).not.toHaveBeenCalled();
  });

  it('capture 실패나 addPhoto 거부 시 예외가 새지 않고 안내 토스트를 띄운다', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    cleanups.push(() => errSpy.mockRestore());

    const ctx = makeFlow({
      capture: () => {
        throw new Error('webgl lost');
      },
    });
    cleanups.push(() => ctx.dom.restore());

    ctx.flow.doShot(); // open finder
    ctx.flow.doShot(); // snap fails inside capture
    await flush();
    expect(ctx.toasts).toEqual([PHOTO_T.captureFail]);

    // 이후에도 사진기가 잠기지 않는다
    ctx.flow.close();
    const ctx2 = makeFlow();
    cleanups.push(() => ctx2.dom.restore());
    vi.spyOn(ctx2.journal, 'addPhoto').mockRejectedValueOnce(new Error('idb fail'));
    ctx2.flow.doShot();
    ctx2.flow.doShot();
    await flush();
    expect(ctx2.toasts).toEqual([PHOTO_T.captureFail]);
  });
});

it('관측을 실제로 열 때만 일반 시야각을 복구하고, 배치보다 먼저 복귀 처리를 요청한다', async () => {
  const hooks = vi.fn();
  const { flow, dom, cam } = makeFlow({
    who: () => ({ x: 13.9, z: 0 }),
    beforeOpen: (camera) => hooks(camera.fov),
  });
  try {
    cam.fov = 60;
    flow.doShot();
    expect(flow.isOpen).toBe(true);
    expect(hooks).toHaveBeenCalledTimes(1);
    expect(hooks).toHaveBeenLastCalledWith(60); // 첫 관측 배치가 시야각을 바꾸기 전
    flow.close();
    expect(cam.fov).toBe(55);
  } finally {
    flow.close();
    dom.restore();
  }
  const far = makeFlow({ who: () => ({ x: 14, z: 0 }), beforeOpen: () => hooks() });
  try {
    far.cam.fov = 60;
    far.flow.doShot();
    await flush();
    expect(far.flow.isOpen).toBe(false);
    expect(hooks).toHaveBeenCalledTimes(1);
    expect(far.cam.fov).toBe(60);
  } finally {
    far.flow.close();
    far.dom.restore();
  }
  const blocked = makeFlow({ canShoot: () => false, beforeOpen: () => hooks() });
  try {
    blocked.flow.doShot();
    expect(blocked.flow.isOpen).toBe(false);
    expect(hooks).toHaveBeenCalledTimes(1);
  } finally {
    blocked.flow.close();
    blocked.dom.restore();
  }
});
