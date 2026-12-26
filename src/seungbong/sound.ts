/** Deterministic version-1 synthetic sound material; never accesses microphone,
 * clock, current weather or camera. Every recipe starts at its own 0-second origin.
 */
import type { SoundRecipe, Weather } from './memory';
import { isSoundRecipe, mixGains } from './listen';
import type { Instrument } from './score';
import { RECORDED_NOTES, SAMPLE_RATE } from './recorded-notes';

export const RECIPE_SECONDS = 10;
const TAU = Math.PI * 2;
function checkedRate(rate: number): number {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 96000) throw new RangeError('Invalid audio sample rate');
  return rate;
}
function rng(seed: number): () => number {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6D2B79F5) >>> 0;
    let t = n; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const noise = (r: () => number) => r() * 2 - 1;
const alpha = (rate: number, hz: number) => 1 - Math.exp(-TAU * Math.min(rate * .46, hz) / rate);
const swell = (t: number, centre: number, width: number) => Math.exp(-Math.pow((t-centre)/width,2));
const clampSample = (x: number) => Math.max(-.8999999, Math.min(.8999999,x)) || 0;

interface Layers { sea: Float32Array; air: Float32Array; foam: Float32Array; leaf: Float32Array }
function makeLayers(seed: number, weather: Weather, rate: number): Layers {
  rate = checkedRate(rate);
  const len = RECIPE_SECONDS*rate;
  const sea = new Float32Array(len), air = new Float32Array(len);
  const foam = new Float32Array(len), leaf = new Float32Array(len);
  // Independent streams: changing a focus/timbre cannot shift any other event.
  const waveR = rng(seed ^ 0xaf26446d), foamR = rng(seed ^ 0x854e198b);
  const airR = rng(seed ^ 0xab29d804), leafR = rng(seed ^ 0x71e9a8d7);
  const a85=alpha(rate,85), a365=alpha(rate,365), a341=alpha(rate,341), a1520=alpha(rate,1520);
  const a900=alpha(rate,900), a5400=alpha(rate,5400), a4250=alpha(rate,4250), a8500=alpha(rate,8500);
  const a285=alpha(rate,285), a600=alpha(rate,600), a1250=alpha(rate,1250), a4900=alpha(rate,4900);
  let wlo=0, whi=0, wxlo=0, wxhi=0, flo=0, fhi=0, fxlo=0, fxhi=0;
  let alo=0, ahi=0, llo=0, lhi=0, waveEnv=0, foamEnv=0, airEnv=0;
  const wind = weather === 'wind' ? 1.1 : weather === 'mist' ? .93 : 1;
  for (let i=0;i<len;i++) {
    if ((i & 31) === 0) {
      const t=i/rate;
      waveEnv=.24+.68*swell(t,1.06,.56)+.54*swell(t,4.32,.70)+.60*swell(t,7.18,.56);
      foamEnv=.15+.62*swell(t,1.53,.32)+.68*swell(t,4.79,.35)+.50*swell(t,7.53,.34);
      airEnv=wind*(.35+.42*swell(t,2.4,.70)+.48*swell(t,5.72,.66)+.4*swell(t,9.50,.57));
    }
    const w=noise(waveR), f=noise(foamR), a=noise(airR), l=noise(leafR);
    wlo += a85*(w-wlo); whi += a365*(w-whi); wxlo += a341*(w-wxlo); wxhi += a1520*(w-wxhi);
    flo += a900*(f-flo); fhi += a5400*(f-fhi); fxlo += a4250*(f-fxlo); fxhi += a8500*(f-fxhi);
    alo += a285*(a-alo); ahi += a600*(a-ahi); llo += a1250*(l-llo); lhi += a4900*(l-lhi);
    sea[i] = (1.45*(whi-wlo)+.34*(wxhi-wxlo))*waveEnv;
    foam[i] = (.50*(fhi-flo)+.18*(fxhi-fxlo))*foamEnv;
    air[i] = (ahi-alo)*2.2*airEnv;
    leaf[i] = (lhi-llo)*.60*airEnv;
  }
  return { sea, air, foam, leaf };
}
const coefficients: Record<SoundRecipe['focus'], readonly [number,number]> = {
  sea:[1,1],pine:[.90,1.12],pebble:[1,1],wetStep:[.85,.85],breaker:[1.10,.85],
  chime:[.90,1],cricket:[.75,.85],
};
function addPebble(y: Float32Array, seed: number, rate: number): void {
  const r=rng(seed ^ 0x99299299);
  for (const at of [1.59,4.71,7.69]) {
    // The 62 tiny impacts per cluster are rendered together as signal, never 62 nodes.
    for (let j=0;j<62;j++) {
      const start = Math.round((at + (r()-.5)*.38)*rate);
      const dur = Math.round((.004+r()*.014)*rate);
      const hz = 950 + r()*3900, vol = .018 + r()*.024;
      for (let k=0;k<dur;k++) {
        const i=start+k;
        if (i>=0 && i<y.length) y[i] += vol*(Math.sin(TAU*hz*k/rate)*.54+noise(r)*.46)*Math.exp(-k/(dur*.22));
      }
    }
  }
}
function addSteps(y:Float32Array,seed:number,rate:number):void {
  const r=rng(seed^0xd1278b2a), a=alpha(rate,420);
  for (const time of [.60,1.16]) {
    let low=0;
    for (let k=0;k<Math.round(.18*rate);k++) {
      const v=noise(r); low += a*(v-low);
      const e=Math.min(1,k/(rate*.012))*Math.exp(-k/(rate*.044));
      y[Math.round(time*rate)+k] += .16*e*(low*.60+v*.40);
    }
  }
}
function addChime(y:Float32Array,rate:number):void {
  for (const [at,hz,strength] of [[2.40,1072,.13],[5.72,1420,.10]]) {
    for (let k=0;k<Math.round(.55*rate);k++) {
      const t=k/rate;
      y[Math.round(at*rate)+k] += strength*Math.min(1,t/.004)*Math.exp(-t/.13)*
        (.7*Math.sin(TAU*hz*t)+.3*Math.sin(TAU*hz*2.67*t));
    }
  }
}
function addCrickets(y:Float32Array,rate:number):void {
  for (const at of [1.8,4.8,7.8]) {
    for (let j=0;j<4;j++) {
      for (let k=0;k<Math.round(.062*rate);k++) {
        const t=k/rate;
        y[Math.round((at+j*.10)*rate)+k] += .095*Math.sin(Math.PI*t/.062)*Math.sin(TAU*(3300*t+150*t*t));
      }
    }
  }
}
export function renderRecipe(recipe: SoundRecipe, rate: number): Float32Array {
  if (!isSoundRecipe(recipe)) throw new RangeError('Unsupported sound recipe');
  const {sea,air,foam,leaf}=makeLayers(recipe.seed,recipe.weather,rate);
  const {seaGain,airGain}=mixGains(recipe.seaPct);
  const [mSea,mAir]=coefficients[recipe.focus];
  const out=new Float32Array(sea.length);
  for (let i=0;i<out.length;i++) {
    const t=i/rate;
    const f=recipe.focus==='breaker' ? 1+.25*swell(t,4.79,.38) : 1;
    out[i]=.50*seaGain*mSea*(sea[i]+foam[i]*f)+.50*airGain*mAir*(air[i]+leaf[i]*(recipe.focus==='pine'?1.12:1));
  }
  if(recipe.focus==='pebble') addPebble(out,recipe.seed,rate);
  if(recipe.focus==='wetStep') addSteps(out,recipe.seed,rate);
  if(recipe.focus==='chime') addChime(out,rate);
  if(recipe.focus==='cricket') addCrickets(out,rate);
  for (let i=0;i<out.length;i++) {
    const envelope = Math.min(1,i/(rate*.02),(out.length-1-i)/(rate*.08));
    out[i]=clampSample(out[i]*envelope);
  }
  return out;
}
/** Crossfade the 10-second material through its seam for the living world.
 * Both layers start on the same sample so directional gain changes don't move time.
 */
export function renderAmbience(rate:number,weather:Weather='clear'): {sea:Float32Array;air:Float32Array} {
  const {sea,air,foam,leaf}=makeLayers(3713,weather,rate);
  for(let i=0;i<sea.length;i++) {
    sea[i]=clampSample(sea[i]+foam[i]); air[i]=clampSample(air[i]+leaf[i]);
  }
  const n=Math.round(rate*.02);
  for (const arr of [sea,air]) {
    // Reconcile endpoints over a short seam (no click; no change to peak timestamps).
    const middle=(arr[0]+arr[arr.length-1])/2;
    for(let i=0;i<n;i++) {
      const a=i/n;
      arr[i]=a*arr[i]+(1-a)*middle;
      const end=arr.length-1-i;
      arr[end]=a*arr[end]+(1-a)*middle;
    }
  }
  return {sea,air};
}
/** IMA-ADPCM decoder for edited samples of the attached source recording.
 * The score uses those recorded fragments, with no generated instrument waveform. */
const ADPCM_STEPS = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const ADPCM_INDEX = [-1,-1,-1,-1,2,4,6,8];
const recordedMidi = Object.keys(RECORDED_NOTES).map(Number).filter(n => n !== 72);
function decodeRecording(midi:number):Float32Array {
  const entry=RECORDED_NOTES[midi];
  const packed=atob(entry.data);
  const out=new Float32Array(entry.length);
  let prediction=0, index=0;
  for (let i=0;i<out.length;i++) {
    const code=(packed.charCodeAt(i>>1)>>(4*(i&1)))&15;
    const step=ADPCM_STEPS[index];
    let diff=step>>3;
    if(code&4) diff+=step;
    if(code&2) diff+=step>>1;
    if(code&1) diff+=step>>2;
    prediction=Math.max(-32768,Math.min(32767,prediction+(code&8?-diff:diff)));
    index=Math.max(0,Math.min(88,index+ADPCM_INDEX[code&7]));
    out[i]=prediction/32768;
  }
  return out;
}
/** Existing recorded material supplies all pitches in the supplied score.
 * Seasonal bell pitches are rate-shifted from the supplied bell; autumn tones
 * use a shortened envelope of the corresponding recorded marimba fragment.
 * No additional melody or physical-string waveform is generated. */
export function renderNote(midi:number,instrument:Instrument,rate:number):Float32Array {
  rate=checkedRate(rate);
  if(!Number.isInteger(midi)||midi<48||midi>84||
    !['handbell','marimba','pluck'].includes(instrument)) throw new RangeError('Invalid instrument note');
  const chosen=instrument==='handbell'?72:recordedMidi.reduce((a,b)=>Math.abs(midi-a)<=Math.abs(midi-b)?a:b);
  const source=decodeRecording(chosen);
  const ratio=SAMPLE_RATE/rate * Math.pow(2,(midi-chosen)/12);
  const dur=instrument==='handbell'?2:instrument==='marimba'?1.04:.66;
  const out=new Float32Array(Math.round(rate*dur));
  for(let i=0;i<out.length;i++) {
    const p=i*ratio, a=Math.floor(p), frac=p-a;
    if(a+1>=source.length) break;
    const t=i/rate;
    let v=source[a]*(1-frac)+source[a+1]*frac;
    if(instrument==='pluck') v*=Math.exp(-t/.17);
    out[i]=clampSample(v*Math.min(1,i/(rate*.004),(out.length-1-i)/(rate*.06)));
  }
  return out;
}
