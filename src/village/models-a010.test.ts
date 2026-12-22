import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Mesh, Scene } from 'three';
import { BoardModels } from './models';
import type { BoardSpot } from '../ijak/spots';

const sites: BoardSpot[] = [
  {id:'daeijak', x:0, y:3, z:0, yaw:.4, valid:true},
  {id:'soijak', x:4, y:3, z:0, yaw:.2, valid:true},
  {id:'seungbong', x:8, y:3, z:0, yaw:.1, valid:true},
];
const readAsset = (): ArrayBuffer => {
  const source = readFileSync('public/models/village_board.glb');
  return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) as ArrayBuffer;
};
afterEach(() => vi.unstubAllGlobals());

describe('A010 board asset', () => {
  it('keeps fallback until loaded, applies the current distance and preserves the other boards', async () => {
    let finish!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const scene = new Scene();
    const renderer = new BoardModels(scene, sites);
    const board = scene.getObjectByName('board-daeijak') as Mesh;
    const soijak = scene.getObjectByName('board-soijak') as Mesh;
    const original = board.geometry;
    renderer.tick({x:61,z:0});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(board.visible).toBe(false);
    renderer.tick({x:1,z:0});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(board.geometry).toBe(original);
    renderer.tick({x:40,z:0});
    finish(new Response(readAsset()));
    await vi.waitFor(() => expect(board.userData.modelDetail).toBe(1));
    expect(board.geometry).not.toBe(original);
    expect(soijak.geometry).toBe(original);
    renderer.tick({x:28,z:0});
    expect(board.userData.modelDetail).toBe(0);
    renderer.tick({x:28.01,z:0});
    expect(board.userData.modelDetail).toBe(1);
    renderer.tick({x:60,z:0});
    expect(board.visible).toBe(true);
    renderer.tick({x:60.01,z:0});
    expect(board.visible).toBe(false);
    renderer.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('retains a usable fallback on failure and never requests an invalid or absent Daeijak site', async () => {
    const fetchMock = vi.fn(async () => new Response(null,{status:404}));
    vi.stubGlobal('fetch', fetchMock);
    const scene = new Scene();
    const renderer = new BoardModels(scene, sites);
    const board = scene.getObjectByName('board-daeijak') as Mesh;
    const fallback = board.geometry;
    renderer.tick({x:0,z:0});
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    renderer.tick({x:0,z:0});
    expect(board.visible).toBe(true);
    expect(board.geometry).toBe(fallback);
    expect(board.userData.modelDetail).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    renderer.dispose();
    fetchMock.mockClear();
    const noDae = new BoardModels(new Scene(),[{...sites[0],valid:false},...sites.slice(1)]);
    noDae.tick({x:0,z:0});
    expect(fetchMock).not.toHaveBeenCalled();
    noDae.dispose();
  });

  it('ignores a completed request after the board was disposed', async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal('fetch',vi.fn(() => new Promise<Response>(resolve => { finish=resolve; })));
    const scene = new Scene();
    const renderer = new BoardModels(scene,sites);
    const board = scene.getObjectByName('board-daeijak') as Mesh;
    const original = board.geometry;
    renderer.tick({x:0,z:0});
    renderer.dispose();
    finish(new Response(readAsset()));
    await new Promise(resolve => setTimeout(resolve,20));
    expect(scene.children).toHaveLength(0);
    expect(board.geometry).toBe(original);
    expect(board.userData.modelDetail).toBeUndefined();
  });
});
