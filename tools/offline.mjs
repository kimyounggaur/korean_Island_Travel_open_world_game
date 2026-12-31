/**
 * npm run offline
 *   (or: npm run build -- --mode offline && node tools/offline.mjs ../Incheon_Island_Voyage_Offline.html)
 *
 * Make a portable copy outside dist so the normal web build stays small.
 * Only the current entry bundle, its style sheet and public game data are copied.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = process.env.OFFLINE_DIST
  ? resolve(process.env.OFFLINE_DIST)
  : fileURLToPath(new URL('../dist-offline/', import.meta.url));
if (!existsSync(resolve(dist, 'index.html'))) {
  throw Error(`오프라인 빌드 결과(index.html)가 없습니다: ${dist}. 먼저 npm run offline 또는 npm run build -- --mode offline을 실행하세요.`);
}
const out = resolve(process.argv[2] ?? '../Incheon_Island_Voyage_Offline.html');
if (extname(out).toLowerCase() !== '.html') throw Error('저장할 HTML 파일 이름이 필요합니다.');
const mime = { '.glb': 'model/gltf-binary', '.u16': 'application/octet-stream', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const payload = {};
for (const folder of ['models', 'models/seungbong', 'models/dj-map', 'audio/fog', 'audio/mungap', 'audio/seonmi', 'terrain', 'rollbook', 'chart']) {
  if (!existsSync(resolve(dist, folder))) continue;
  for (const name of readdirSync(resolve(dist, folder)).sort()) {
    if (!/^[\w.-]+\.(glb|json|u16|webp|svg|mp3)$/.test(name)) continue;
    // Keep the standard archive lean. A hands-on trial also needs the training pier.
    if (folder === 'terrain' && name.startsWith('practice-sea.') && process.env.VITE_HAND_MOORING !== '1') continue;
    const key = folder + '/' + name;
    const data = readFileSync(resolve(dist, key));
    payload[key] = [mime[extname(name)], data.toString('base64')];
  }
}

// Scope the wrapper to this bundle. Preserve native fetch for GLTFLoader's
// embedded texture blob URLs and for data URLs from the photo journal.
function localFetch(files, nativeFetch) {
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const raw = request?.url ?? String(input);
    const url = new URL(raw, document.baseURI);
    const path = url.pathname.replace(/^\/(?:[A-Za-z]:\/)?/, '');
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    if (url.origin !== location.origin || url.protocol !== location.protocol ||
        !/^(models|terrain|rollbook|chart|audio)\//.test(path) || method !== 'GET') {
      return nativeFetch(input, init);
    }
    const signal = init?.signal ?? request?.signal;
    if (signal?.aborted) throw signal.reason;
    const entry = files[path];
    if (!entry) return new Response(null, { status: 404 });
    const [type, b64] = entry;
    const text = atob(b64);
    const data = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) data[i] = text.charCodeAt(i);
    return new Response(data, { headers: { 'Content-Type': type, 'Content-Length': String(data.length) } });
  };
}

let html = readFileSync(resolve(dist, 'index.html'), 'utf8')
  .replace(/<link\b[^>]*\bhref="https:\/\/fonts\.(?:googleapis|gstatic)\.com\/[^"]*"[^>]*>/gi, '')
  .replace(/<link\b[^>]*\bhref="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>/gi, '');
const entries = html.match(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/gi) ?? [];
if (entries.length !== 1 || html.includes('rel="modulepreload"')) {
  throw Error('단일 모듈의 Vite 빌드가 필요합니다.');
}
const assetsDir = resolve(dist, 'assets');
if (existsSync(assetsDir)) {
  const assetFiles = readdirSync(assetsDir);
  const jsFiles = assetFiles.filter((name) => extname(name).toLowerCase() === '.js');
  const cssFiles = assetFiles.filter((name) => extname(name).toLowerCase() === '.css');
  if (jsFiles.length !== 1 || cssFiles.length > 1) {
    throw Error(`단일 모듈 빌드가 아닙니다(js=${jsFiles.length}, css=${cssFiles.length}). npm run build -- --mode offline을 사용하세요.`);
  }
}

function inlineAsset(tag, ext) {
  const path = tag.match(/\b(?:href|src)="(?:\.\/|\/)?(assets\/[\w.-]+)"/)?.[1];
  if (!path || extname(path) !== ext) throw Error('알 수 없는 번들 경로입니다. ' + tag);
  return readFileSync(resolve(dist, path), 'utf8');
}

html = html.replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi, tag =>
  '<style>' + inlineAsset(tag, '.css').replace(/<\/style/gi, '<\\/style') + '</style>');
const code = inlineAsset(entries[0], '.js').replace(/<\/script/gi, '<\\/script');
if (code.includes('__vite__mapDeps') || /\bimport\s*\(\s*["']\.\//.test(code)) {
  throw Error('지연 청크 동적 import가 남아 있습니다. npm run build -- --mode offline을 사용하세요.');
}
const bridge = 'const fetch = (' + localFetch.toString() + ')(' + JSON.stringify(payload) +
  ', globalThis.fetch.bind(globalThis));\n';
html = html.replace(entries[0], () => '<script type="module">\n' + bridge + code + '\n</script>');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html, 'utf8');
console.log(out, Buffer.byteLength(html), 'bytes,', Object.keys(payload).length, 'bundled data files');
