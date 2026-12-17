/**
 * npm run build
 * node tools/offline.mjs ../Incheon_Island_Voyage_Offline.html
 *
 * Make a portable copy outside dist so the normal web build stays small.
 * Only the current entry bundle, its style sheet and public game data are copied.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const out = resolve(process.argv[2] ?? '../Incheon_Island_Voyage_Offline.html');
if (extname(out).toLowerCase() !== '.html') throw Error('저장할 HTML 파일 이름이 필요합니다.');
const mime = { '.glb': 'model/gltf-binary', '.u16': 'application/octet-stream', '.json': 'application/json', '.webp': 'image/webp' };
const payload = {};
for (const folder of ['models', 'terrain', 'rollbook', 'chart']) {
  if (!existsSync(resolve(dist, folder))) continue;
  for (const name of readdirSync(resolve(dist, folder)).sort()) {
    if (!/^[\w.-]+\.(glb|json|u16|webp)$/.test(name)) continue;
    if (folder === 'terrain' && name.startsWith('practice-sea.')) continue;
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
        !/^(models|terrain|rollbook|chart)\//.test(path) || method !== 'GET') {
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

function inlineAsset(tag, ext) {
  const path = tag.match(/\b(?:href|src)="(?:\.\/|\/)?(assets\/[\w.-]+)"/)?.[1];
  if (!path || extname(path) !== ext) throw Error('알 수 없는 번들 경로입니다. ' + tag);
  return readFileSync(resolve(dist, path), 'utf8');
}

html = html.replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi, tag =>
  '<style>' + inlineAsset(tag, '.css').replace(/<\/style/gi, '<\\/style') + '</style>');
const code = inlineAsset(entries[0], '.js').replace(/<\/script/gi, '<\\/script');
const bridge = 'const fetch = (' + localFetch.toString() + ')(' + JSON.stringify(payload) +
  ', globalThis.fetch.bind(globalThis));\n';
html = html.replace(entries[0], () => '<script type="module">\n' + bridge + code + '\n</script>');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html, 'utf8');
console.log(out, Buffer.byteLength(html), 'bytes,', Object.keys(payload).length, 'bundled data files');
