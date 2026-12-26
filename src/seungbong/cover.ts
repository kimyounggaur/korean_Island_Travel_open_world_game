/** Transient views of shared source material. Never persist canvases, URLs or another island's content. */
import type { Journal, PhotoView } from '../journal/journal';
import type { Card as SoijakCard } from '../soijak/memory';
import { availablePhotos, proposedTagMatches } from '../ijak/exhibit';
import { photoSourceKey, renderFace } from '../soijak/postcard';
import { graphicDataUrl } from './asset-graphics';
import { lookupSoijakCover, resolveSoundPhoto, type SoundCover } from './memory';

type CoverSources = Journal;
type ResolvedCover =
  | { kind: 'soijak'; card: SoijakCard; photos: PhotoView[]; key: string }
  | { kind: 'photo'; photo: PhotoView; key: string }
  | { kind: 'default'; key: string }
  | { kind: 'missing'; key: string }
  | { kind: 'changed'; key: string };

function photoKey(p: PhotoView): unknown[] {
  return [p.id, p.seq, p.displayTag, p.t, p.url];
}
export function describeCover(ref: SoundCover, sources: CoverSources, draft = false): ResolvedCover {
  const missing = (): ResolvedCover => ({ kind: 'missing', key: JSON.stringify(['missing', ref]) });
  if (ref.kind === 'default') return { kind: 'default', key: 'default' };
  // Only the editor may preview a not-yet-committed proposed legacy photo tag.
  // Persisted links always require both identity and the committed tag.
  const photos = availablePhotos(sources);
  if (ref.kind === 'soijak') {
    const found = lookupSoijakCover(ref, sources.soijakMemory);
    if (found.status === 'missing') return missing();
    if (found.status === 'changed') return { kind: 'changed', key: JSON.stringify(['changed', ref, found.choice.ref]) };
    const { card } = found.choice;
    const key = JSON.stringify([ref, card.cover, card.paper, card.bookmark,
      card[card.cover], photoSourceKey(card[card.cover].source, photos)]);
    return { kind: 'soijak', card, photos, key };
  }
  const photo = resolveSoundPhoto(ref, photos) ??
    (draft && ref.kind === 'pinned' ? photos.find(p => p.id === ref.id && proposedTagMatches(p, ref.tag)) : undefined);
  return photo ? { kind: 'photo', photo, key: JSON.stringify([ref, photoKey(photo)]) } : missing();
}
export function coverSourceKey(ref: SoundCover, sources: CoverSources, draft = false): string {
  return describeCover(ref, sources, draft).key;
}
export function linkedSourcesKey(journal: Journal): string {
  const soijak = journal.soijakMemory, ijak = journal.ijakMemory;
  return JSON.stringify([soijak.generation, soijak.version, soijak.cards,
    ijak.generation, ijak.greeting, availablePhotos(journal).map(photoKey)]);
}

/** Draw the exact selected source, respecting its owner-defined cover side and decorations.
 * A deleted source or changed revision intentionally returns null (the island's basic drawing).
 * Consumers must recheck the key before making async renders visible.
 */
export async function renderLinkedCover(ref: SoundCover, sources: CoverSources, width = 480, draft = false): Promise<HTMLCanvasElement | null> {
  const view = describeCover(ref, sources, draft);
  if (view.kind === 'soijak') {
    return renderFace(view.card, view.card.cover, view.photos, { width, bookmark: true });
  }
  if (view.kind !== 'photo') return null;
  const image = new Image();
  image.src = view.photo.url;
  try { await image.decode(); } catch { return null; }
  if (!image.naturalWidth || !image.naturalHeight) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.round(canvas.width * .75);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas;
}

/** Original, intentionally drawn postcard. Not a photo or a real shoreline plan. */
function fallbackBeachDrawing(): SVGSVGElement {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 320 240');svg.setAttribute('aria-hidden','true');
  const shape=(tag:string,attrs:Record<string,string>)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);};
  shape('rect',{width:'320',height:'240',fill:'#e9dfc7'});
  shape('circle',{cx:'237',cy:'57',r:'20',fill:'#f4ce89'});
  shape('path',{d:'M0 104Q42 69 87 101Q111 76 150 108Q185 94 214 106Q266 77 320 102V132H0Z',fill:'#a3b0a0'});
  shape('path',{d:'M0 115Q89 107 170 117T320 113V240H0Z',fill:'#7fc9c0'});
  shape('path',{d:'M0 198Q94 181 162 203T320 191V240H0Z',fill:'#d8bc8e'});
  for(let i=0;i<5;i++)shape('path',{d:`M${10+i*11} ${130+i*12}Q70 ${120+i*12} 141 ${130+i*12}T${310-i*6} ${131+i*12}`,stroke:'#fff0cf',opacity:'.77','stroke-width':'2.1',fill:'none'});
  for(const x of [255,292]){
    shape('path',{d:`M${x} 180l-3-83`,stroke:'#76583f','stroke-width':'5',fill:'none','stroke-linecap':'round'});
    shape('path',{d:`M${x-3} 65q-10 20-32 34l24-5-35 21 30-7-25 18 36-9 24 4-14-17 23 7-25-20 14 4q-8-12-15-30Z`,fill:'#597356'});
  }
  shape('path',{d:'M0 0h145l-22 51-58 8L0 40Z',fill:'#244554'});
  shape('path',{d:'M0 28q22 8 42 4t43 2t43-2',stroke:'#fff0cf','stroke-width':'2.5',fill:'none'});
  shape('path',{d:'M13 36v155',stroke:'#9c764d','stroke-width':'5',fill:'none'});
  shape('path',{d:'M38 218q49-12 78-5',fill:'none',stroke:'#b79a70','stroke-width':'2'});
  svg.setAttribute('preserveAspectRatio','xMidYMid slice');return svg;
}

/** Keep the lightweight sketch until the original production picture is decoded.
 * An SVG image element hosts the data URI, isolating gradient IDs across cards. */
export function beachDrawing(): SVGSVGElement {
  const fallback=fallbackBeachDrawing();
  void graphicDataUrl('SB49').then(async url=>{
    if(!url)return;
    const image=new Image();image.src=url;
    try{
      await image.decode();
      const drawing=document.createElementNS('http://www.w3.org/2000/svg','image');
      drawing.setAttribute('width','320');drawing.setAttribute('height','240');
      drawing.setAttribute('preserveAspectRatio','xMidYMid slice');drawing.setAttribute('href',url);
      fallback.replaceChildren(drawing);
    }catch{/* keep the original sketch */}
  });
  return fallback;
}
/** The physical display uses the same production picture as the card UI.
 * Only our own local drawing is serialized transiently; no source photo is copied.
 */
export async function renderBasicCover(width=480):Promise<HTMLCanvasElement|null>{
  const drawing=fallbackBeachDrawing();drawing.setAttribute('width','320');drawing.setAttribute('height','240');
  const image=new Image();
  const fallback='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(drawing));
  image.src=(await graphicDataUrl('SB49'))??fallback;
  try {await image.decode();}catch{image.src=fallback;try{await image.decode();}catch{return null;}}
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width));canvas.height=Math.round(canvas.width*.75);
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas;
}
