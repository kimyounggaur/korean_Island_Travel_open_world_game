/**
 * 시험 전용: encodePng가 만든 PNG(8비트 RGBA, 줄 필터 없음)를 다시 읽는다. 조각마다 CRC를 확인한다.
 */
import { inflateSync } from 'node:zlib';
import { crc32 } from '../png';

export function decodePngRgba(png: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.length < 8 || sig.some((b, k) => png[k] !== b)) throw new Error('PNG 머리가 아닙니다');
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  let ended = false;
  while (at < png.length) {
    const len = v.getUint32(at);
    const type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);
    const body = png.subarray(at + 8, at + 8 + len);
    const crc = v.getUint32(at + 8 + len);
    if (crc !== crc32(png.subarray(at + 4, at + 8 + len))) throw new Error(`PNG 조각 ${type}의 CRC가 맞지 않습니다`);
    if (type === 'IHDR') {
      width = v.getUint32(at + 8);
      height = v.getUint32(at + 12);
      if (png[at + 16] !== 8 || png[at + 17] !== 6) throw new Error('8비트 RGBA만 읽습니다');
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') ended = true;
    at += 12 + len;
  }
  if (!ended) throw new Error('PNG가 IEND 없이 끝났습니다');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4 + 1;
  if (raw.length !== stride * height) throw new Error('PNG 자료 길이가 맞지 않습니다');
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    if (raw[y * stride] !== 0) throw new Error('줄 필터가 있는 PNG는 읽지 않습니다');
    rgba.set(raw.subarray(y * stride + 1, (y + 1) * stride), y * width * 4);
  }
  return { width, height, rgba };
}
