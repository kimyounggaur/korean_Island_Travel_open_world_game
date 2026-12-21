/** D-5: one finite, portable design drives all five flag presentations. */
import { DEOKJEOK_MEMORY_COPY } from '../ui/deokjeok-memory-copy';
export const FLAG_SHAPES = ['rect', 'fork', 'round'] as const;
export const FLAG_BASES = ['glass', 'navy', 'coral', 'cream', 'pine', 'dusk'] as const;
export const FLAG_INKS = ['light', 'dark'] as const;
export const FLAG_MOTIFS = ['pine', 'pebble', 'reed'] as const;
export const FLAG_PLACEMENTS = ['left', 'center', 'right'] as const;
export const FLAG_VARIATIONS = ['plain', 'fan', 'stack', 'bend'] as const;
export const FLAG_TRIMS = ['plain', 'stitched'] as const;
export type FlagShape = typeof FLAG_SHAPES[number];
export type FlagBase = typeof FLAG_BASES[number];
export type FlagInk = typeof FLAG_INKS[number];
export type FlagMotif = typeof FLAG_MOTIFS[number];
export type FlagPlacement = typeof FLAG_PLACEMENTS[number];
export type FlagVariation = typeof FLAG_VARIATIONS[number];
export type FlagTrim = typeof FLAG_TRIMS[number];
export type FlagPhase = null | 'paired' | 'away' | 'raised' | 'greeted';
export interface StitchReference { cardId: string; soundRevision: number; generation: number }
export interface FlagDesign {
  shape: FlagShape;
  base: FlagBase;
  ink: FlagInk;
  motif: FlagMotif;
  placement: FlagPlacement;
  variation: FlagVariation;
  trim: FlagTrim;
  stitchRef: StitchReference | null;
}
export interface FlagRecord extends FlagDesign {
  id: string;
  revision: number;
  phase: FlagPhase;
}
export const FLAG_COLORS: Record<FlagBase, string> = {
  glass: '#398985', navy: '#25485C', coral: '#B94E43',
  cream: '#FAE5BB', pine: '#466C4E', dusk: '#885268',
};
export const INK_COLORS = { light: '#FFF3D2', dark: '#172D39' } as const;
export const DEFAULT_FLAG: FlagDesign = {
  shape: 'rect', base: 'glass', ink: 'light', motif: 'pine',
  placement: 'center', variation: 'plain', trim: 'plain', stitchRef: null,
};
export const VARIATION_MOTIF = { fan: 'pine', stack: 'pebble', bend: 'reed' } as const;
export const FLAGS_MAX = 12;
const enumHas = <T extends readonly string[]>(list: T, x: unknown): x is T[number] => typeof x === 'string' && list.includes(x);
const obj = (r: unknown): Record<string, unknown> | null => r !== null && typeof r === 'object' ? r as Record<string, unknown> : null;
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const nonnegative = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
export const isFlagId = (v: unknown): v is string => typeof v === 'string' && /^dj[1-9]\d*$/.test(v) && Number.isSafeInteger(Number(v.slice(2)));
export function decodeFlagDesign(value: unknown): FlagDesign | null {
  const r = obj(value);
  if (!r || !enumHas(FLAG_SHAPES, r.shape) || !enumHas(FLAG_BASES, r.base) ||
      !enumHas(FLAG_INKS, r.ink) || !enumHas(FLAG_MOTIFS, r.motif) || !enumHas(FLAG_PLACEMENTS, r.placement) ||
      !enumHas(FLAG_VARIATIONS, r.variation) || !enumHas(FLAG_TRIMS, r.trim)) return null;
  if (r.variation !== 'plain' && VARIATION_MOTIF[r.variation] !== r.motif) return null;
  const stitch = obj(r.stitchRef);
  let stitchRef: StitchReference | null = null;
  if (stitch) {
    if (typeof stitch.cardId !== 'string' || !/^sb[1-9]\d*$/.test(stitch.cardId) ||
        !positive(stitch.soundRevision) || !nonnegative(stitch.generation) || r.trim !== 'stitched') return null;
    stitchRef = { cardId: stitch.cardId, soundRevision: stitch.soundRevision, generation: stitch.generation };
  } else if (r.stitchRef !== null && r.stitchRef !== undefined) return null;
  return {
    shape: r.shape, base: r.base, ink: r.ink, motif: r.motif, placement: r.placement,
    variation: r.variation, trim: r.trim, stitchRef,
  };
}
export function decodeFlagRecord(raw: unknown): FlagRecord | null {
  const r = obj(raw), design = decodeFlagDesign(raw);
  if (!r || !design || !isFlagId(r.id) || !positive(r.revision) || ![null, 'paired', 'away', 'raised', 'greeted'].includes(r.phase as string | null)) return null;
  return { ...design, id: r.id, revision: r.revision, phase: r.phase as FlagPhase };
}
export function flagKey(design: FlagDesign): string {
  return [design.shape, design.base, design.ink, design.motif, design.placement, design.variation, design.trim,
    design.stitchRef?.cardId ?? '', design.stitchRef?.soundRevision ?? '', design.stitchRef?.generation ?? ''].join('.');
}
export const greetingKey = (design: FlagDesign): string => [design.motif, design.base, design.shape].join('.');
export function flagName(d: FlagDesign): string {
  const {colors,shapes,motifs,inks}=DEOKJEOK_MEMORY_COPY;
  return [colors[d.base],shapes[d.shape],motifs[d.motif],inks[d.ink]].join(', ');
}
function luminance(hex: string): number {
  const channels = hex.slice(1).match(/../g)!.map(x => parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
}
function contrast(a:string,b:string): number {
  const aL=luminance(a),bL=luminance(b);
  return (Math.max(aL,bL)+.05)/(Math.min(aL,bL)+.05);
}
export function recommendedInk(base: FlagBase): FlagInk {
  return contrast(FLAG_COLORS[base],INK_COLORS.light) >= contrast(FLAG_COLORS[base],INK_COLORS.dark) ? 'light' : 'dark';
}
export const FLAG_PATHS: Record<FlagShape,string> = {
  rect:'M0 0 H420 V200 H0 Z', fork:'M0 0 H420 L356 100 L420 200 H0 Z',
  round:'M0 0 H372 A48 48 0 0 1 420 48 V152 A48 48 0 0 1 372 200 H0 Z',
};
interface MotifPath { d: string; fill?: boolean }
function motifPaths(d: FlagDesign): MotifPath[] {
  switch(d.motif) {
    case 'pine': return [{ d: d.variation === 'fan'
      ? 'M-45 48 Q-5 5 40 -45 M-22 20 L-60 -17 M-10 7 L-36 -48 M1 -4 L-2 -54 M12 -16 L51 -35 M-22 20 L22 38 M-10 7 L43 14'
      : 'M-46 49 L43 -46 M-24 23 L-54 -13 M-7 5 L-23 -43 M12 -14 L54 -10' }];
    case 'pebble': return d.variation === 'stack'
      ? [{d:'M-55 48 C-62 24 53 18 59 43 C66 67 -55 68 -55 48 Z',fill:true},{d:'M-35 5 C-41 -19 33 -20 38 1 C41 24 -39 29 -35 5 Z',fill:true},{d:'M-21 -42 C-17 -63 22 -63 25 -40 C25 -20 -21 -18 -21 -42 Z',fill:true}]
      : [{d:'M-62 23 C-62 -4 -8 -20 7 12 C20 44 -52 62 -62 23 Z',fill:true},{d:'M18 29 C14 6 60 -1 64 22 C68 47 22 53 18 29 Z',fill:true},{d:'M-17 -26 C-19 -53 27 -63 34 -33 C37 -9 -12 -1 -17 -26 Z',fill:true}];
    case 'reed': return [{d:d.variation === 'bend'
      ? 'M-28 50 Q-7 6 -45 -41 M20 50 Q42 -2 7 -45 M-18 20 Q-42 -5 -63 -4 M31 15 Q49 -12 60 -8'
      : 'M-30 54 Q-20 4 -24 -43 M27 53 Q38 14 25 -19 M-23 19 L-55 -6 M31 29 L56 6'}, {d:d.variation==='bend'?'M-47 -45 L-52 -57 M5 -48 L0 -59':'M-24 -43 L-24 -56 M25 -19 L25 -33'}];
  }
}
function motifCenter(d:FlagDesign): number { return {left:144,center:207,right:264}[d.placement]; }
function outlineInk(d:FlagDesign): string|null {
  return contrast(FLAG_COLORS[d.base],INK_COLORS[d.ink])<3 ? INK_COLORS[recommendedInk(d.base)] : null;
}
/** Safe vector from enumerated data only. No reference ID or user text interpolated. */
export function flagSvg(d:FlagDesign): string {
  const design = decodeFlagDesign(d) ?? DEFAULT_FLAG;
  const outline = outlineInk(design), ink = INK_COLORS[design.ink];
  const marks = motifPaths(design).map(p => {
    const shape = `<path d="${p.d}" fill="${p.fill?ink:'none'}" stroke="${ink}" stroke-width="${p.fill?1:13}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return (outline ? `<path d="${p.d}" fill="${p.fill?outline:'none'}" stroke="${outline}" stroke-width="${p.fill?7:19}" stroke-linecap="round" stroke-linejoin="round"/>` : '')+shape;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="200" viewBox="0 0 420 200" role="img" aria-label="${flagName(design)}"><path d="${FLAG_PATHS[design.shape]}" fill="${FLAG_COLORS[design.base]}"/><path d="M32 7V193" stroke="${ink}" stroke-width="3" stroke-dasharray="6 7" opacity=".6"/>${design.trim === 'stitched' ? `<path d="M42 9H349 M42 191H349" stroke="${ink}" stroke-width="3" stroke-dasharray="9 5"/>`:''}<g transform="translate(${motifCenter(design)} 100)">${marks}</g></svg>`;
}
/** Canvas renderer uses exactly the same vectors as the workshop SVG. Transparent silhouette preserved. */
export function drawFlag(ctx:CanvasRenderingContext2D,d:FlagDesign):void {
  const design=decodeFlagDesign(d)??DEFAULT_FLAG, ink=INK_COLORS[design.ink],outline=outlineInk(design);
  ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  ctx.scale(ctx.canvas.width/420,ctx.canvas.height/200);
  const silhouette=new Path2D(FLAG_PATHS[design.shape]);
  ctx.fillStyle=FLAG_COLORS[design.base]; ctx.fill(silhouette);ctx.clip(silhouette);
  ctx.strokeStyle=ink; ctx.lineWidth=3; ctx.globalAlpha=.6; ctx.setLineDash([6,7]);
  ctx.stroke(new Path2D('M32 7V193')); ctx.globalAlpha=1;
  if(design.trim==='stitched'){ctx.setLineDash([9,5]);ctx.stroke(new Path2D('M42 9H349 M42 191H349'));}
  ctx.setLineDash([]);ctx.translate(motifCenter(design),100);ctx.lineCap='round';ctx.lineJoin='round';
  for(const p of motifPaths(design)){
    const path=new Path2D(p.d);
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=p.fill?7:19;ctx.stroke(path);}
    if(p.fill){ctx.fillStyle=ink;ctx.fill(path);}else{ctx.strokeStyle=ink;ctx.lineWidth=13;ctx.stroke(path);}
  }
  ctx.restore();
}
