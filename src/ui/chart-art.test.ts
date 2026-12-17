import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it, afterEach, vi } from 'vitest';
import { ChartArt, type ReliefKind, type MarkerKind } from './chart-art';
import { MAP_T } from './texts';

type SpriteEntry = { file: string; rect: [number, number, number, number]; anchor: string };
type Dims = { width: number; height: number };
const folder = 'public/chart/';
const manifest = JSON.parse(readFileSync(folder + 'manifest.json', 'utf8')) as {
  files: Record<string, Dims>; sprites: Record<string, SpriteEntry>;
};
const reliefKinds: ReliefKind[] = ['pine', 'ridge', 'village', 'rocks', 'pier'];
const markerKinds: MarkerKind[] = ['boat', 'walker', 'pin', 'buoy', 'stamp'];

function webpDims(bytes: Buffer): Dims & { alpha: boolean } {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
  expect(bytes.readUInt32LE(4) + 8).toBe(bytes.length);
  const fourCC = bytes.toString('ascii', 12, 16);
  if (fourCC === 'VP8X') {
    return {
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1,
      alpha: Boolean(bytes[20] & 0x10),
    };
  }
  if (fourCC === 'VP8L') {
    expect(bytes[20]).toBe(0x2f);
    const size = bytes.readUInt32LE(21);
    return { width: (size & 0x3fff) + 1, height: ((size >>> 14) & 0x3fff) + 1, alpha: Boolean(size & (1 << 28)) };
  }
  expect(fourCC).toBe('VP8 ');
  expect(bytes.subarray(23, 26).toString('hex')).toBe('9d012a');
  return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff, alpha: false };
}

function fakeCanvas() {
  const mock = {
    globalAlpha: 1,
    save: vi.fn(), restore: vi.fn(), drawImage: vi.fn(),
    fillRect: vi.fn(), strokeRect: vi.fn(), createPattern: vi.fn(() => ({})),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(), arc: vi.fn(), ellipse: vi.fn(),
    translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(), strokeText: vi.fn(), fillText: vi.fn(),
  };
  return { mock, ctx: mock as unknown as CanvasRenderingContext2D };
}

function mockAssets(failed: string[] = []) {
  const fetchMock = vi.fn(async (url: string) => {
    const name = url.split('/').at(-1) ?? '';
    if (failed.includes(name)) return new Response(null, { status: 404 });
    return new Response(name, { headers: { 'Content-Type': 'image/webp' } });
  });
  const decodeMock = vi.fn(async (blob: Blob) => ({ name: await blob.text() }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('createImageBitmap', decodeMock);
  return { fetchMock, decodeMock };
}

afterEach(() => vi.unstubAllGlobals());

describe('chart art manifest and WebP (UT-07)', () => {
  it('all packed atlases have matching valid WebP headers, dimensions, alpha metadata and byte budget', () => {
    const expectedFiles = ['paper-grain.webp', 'ijak-relief.webp', 'voyage-markers.webp', 'chart-ornaments.webp'];
    expect(Object.keys(manifest.files).sort()).toEqual([...expectedFiles].sort());
    expect(readdirSync(folder).sort()).toEqual(['manifest.json', ...expectedFiles].sort());
    const budgets: Record<string, number> = {
      'paper-grain.webp': 64 * 1024,
      'ijak-relief.webp': 256 * 1024,
      'voyage-markers.webp': 128 * 1024,
      'chart-ornaments.webp': 144 * 1024,
    };
    let total = statSync(folder + 'manifest.json').size;
    for (const [file, dims] of Object.entries(manifest.files)) {
      const data = readFileSync(folder + file);
      expect(webpDims(data)).toEqual({ ...dims, alpha: file !== 'paper-grain.webp' });
      expect(data.length, file).toBeLessThanOrEqual(budgets[file]);
      total += data.length;
    }
    expect(total).toBeLessThanOrEqual(720 * 1024);
  });

  it('manifest has all expected sprites, anchors, in-bounds rects and at least 4px separation', () => {
    expect(Object.keys(manifest.sprites).sort()).toEqual([...reliefKinds, ...markerKinds, 'compass', 'corner'].sort());
    for (const [kind, entry] of Object.entries(manifest.sprites)) {
      const { width, height } = manifest.files[entry.file];
      const [x, y, w, h] = entry.rect;
      expect([x, y, w, h].every(Number.isInteger)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(4);
      expect(y).toBeGreaterThanOrEqual(4);
      expect(w).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
      expect(x + w + 4).toBeLessThanOrEqual(width);
      expect(y + h + 4).toBeLessThanOrEqual(height);
      const anchor = reliefKinds.includes(kind as ReliefKind) ? 'bottom-center' : kind === 'pin' ? 'tip-center' : 'center';
      expect(entry.anchor).toBe(anchor);
      for (const [otherKind, other] of Object.entries(manifest.sprites)) {
        if (kind === otherKind || other.file !== entry.file) continue;
        const [ox, oy, ow, oh] = other.rect;
        expect(x + w + 4 <= ox || ox + ow + 4 <= x || y + h + 4 <= oy || oy + oh + 4 <= y,
          kind + ' / ' + otherKind).toBe(true);
      }
    }
  });

  it('the runtime uses exactly the manifest rects for every sprite and the stated marker anchors', async () => {
    const art = new ChartArt();
    const { fetchMock } = mockAssets();
    art.load();
    await vi.waitFor(() => expect(art.loaded).toBe(true));
    const { mock, ctx } = fakeCanvas();
    for (const kind of reliefKinds) {
      art.relief(ctx, kind, 100, 140, 50);
      const s = manifest.sprites[kind];
      const h = 50 * s.rect[3] / s.rect[2];
      expect(mock.drawImage).toHaveBeenLastCalledWith({ name: s.file }, ...s.rect, 75, 140 - h, 50, h);
    }
    for (const kind of markerKinds) {
      art.marker(ctx, kind, 100, 140, 32);
      const s = manifest.sprites[kind];
      const max = Math.max(s.rect[2], s.rect[3]);
      const w = 32 * s.rect[2] / max, h = 32 * s.rect[3] / max;
      expect(mock.drawImage).toHaveBeenLastCalledWith({ name: s.file }, ...s.rect, -w / 2, kind === 'pin' ? -h : -h / 2, w, h);
    }
    art.ornaments(ctx, 640, 480);
    const compass = manifest.sprites.compass, corner = manifest.sprites.corner;
    expect(mock.drawImage).toHaveBeenCalledWith({ name: compass.file }, ...compass.rect,
      expect.any(Number), expect.any(Number), 66, 66);
    expect(mock.drawImage).toHaveBeenCalledWith({ name: corner.file }, ...corner.rect,
      expect.any(Number), expect.any(Number), 21, 20);
    art.paperTexture(ctx, 640, 480);
    expect(mock.createPattern).toHaveBeenCalledWith({ name: 'paper-grain.webp' }, 'repeat');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('chart art loader and fallback (UT-07)', () => {
  it('starts lazily, de-duplicates loads/listeners, redraws once even after a partial failure', async () => {
    const art = new ChartArt();
    const { fetchMock, decodeMock } = mockAssets(['voyage-markers.webp']);
    const ready = vi.fn(), secondReady = vi.fn(), failingListener = vi.fn(() => { throw new Error('test listener'); });
    expect(art.loaded).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    art.load(ready); art.load(ready); art.load(failingListener); art.load(secondReady);
    await vi.waitFor(() => expect(art.loaded).toBe(true));
    expect(ready).toHaveBeenCalledTimes(1);
    expect(secondReady).toHaveBeenCalledTimes(1);
    expect(failingListener).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(decodeMock).toHaveBeenCalledTimes(3);
    const { mock, ctx } = fakeCanvas();
    art.relief(ctx, 'ridge', 20, 40, 32);
    expect(mock.drawImage).toHaveBeenCalledWith({ name: 'ijak-relief.webp' }, ...manifest.sprites.ridge.rect,
      expect.any(Number), expect.any(Number), 32, expect.any(Number));
    mock.drawImage.mockClear();
    art.marker(ctx, 'pin', 25, 35, 24);
    // Failed marker atlas does not blank essential map symbols.
    expect(mock.drawImage).not.toHaveBeenCalled();
    expect(mock.bezierCurveTo).toHaveBeenCalled();
    expect(mock.fill).toHaveBeenCalled();
    art.paperTexture(ctx, 320, 480);
    expect(mock.createPattern).toHaveBeenCalledWith({ name: 'paper-grain.webp' }, 'repeat');
    art.load(ready); art.load(secondReady);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(secondReady).toHaveBeenCalledTimes(1);
  });

  it('before load or when every atlas fails, paper, compass and all five essential markers still render without network dependency', async () => {
    const art = new ChartArt();
    const { fetchMock } = mockAssets(Object.keys(manifest.files));
    const { mock, ctx } = fakeCanvas();
    art.paper(ctx, 320, 480);
    expect(mock.fillRect).toHaveBeenCalledWith(0, 0, 320, 480);
    expect(mock.createPattern).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    art.load();
    await vi.waitFor(() => expect(art.loaded).toBe(true));
    art.ornaments(ctx, 320, 480);
    expect(mock.fillText).toHaveBeenCalledWith(MAP_T.north, expect.any(Number), expect.any(Number));
    expect(mock.arc).toHaveBeenCalled();
    for (const kind of markerKinds) {
      mock.fill.mockClear(); mock.stroke.mockClear();
      art.marker(ctx, kind, 20, 30, 24);
      expect(mock.fill, kind).toHaveBeenCalled();
      expect(mock.stroke, kind).toHaveBeenCalled();
    }
    art.relief(ctx, 'pine', 50, 60, 48);
    expect(mock.drawImage).not.toHaveBeenCalled();
    expect(mock.save).toHaveBeenCalledTimes(mock.restore.mock.calls.length);
  });
});
