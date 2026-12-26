"""Extract real instrument fragments from the user's supplied MP3.

No waveform is composed: aligned subtraction attenuates repeated ambience,
frequency masks attenuate other simultaneously recorded notes, then edited
fragments are encoded for offline use in the browser.
Requires ffmpeg + scipy/numpy only when preparing the sample bank.
"""
import argparse, base64, hashlib, math, pathlib, subprocess
import numpy as np
from scipy import signal

parser = argparse.ArgumentParser()
parser.add_argument('source', type=pathlib.Path)
parser.add_argument('--out', type=pathlib.Path, required=True)
opt = parser.parse_args()
rate, bank_rate = 44100, 22050
pcm = np.frombuffer(subprocess.check_output([
    'ffmpeg', '-v', 'error','-i', str(opt.source),'-f','f32le','-ac','2','-ar',str(rate),'-'
]), dtype='<f4').reshape(-1,2)
n=10*rate
if len(pcm)<20*rate: raise ValueError('Expected 20+ seconds of user source material')
# The supplied recording repeats its natural layer after 10s.
# Subtraction uses only the two recorded waveforms; no new notes are made.
rep=pcm[n:2*n].mean(axis=1)-pcm[:n].mean(axis=1)
# (MIDI, timestamp relative to the second half, extraction length)
events=[(48,0,.55),(53,2.5,.73),(55,5,.42),(59,5.0125,.42),(60,2.515625,.65),
        (62,1.5625,.80),(64,6.25,.31),(67,5.625,.57),(69,.9375,.60),(72,8.125,1.875)]
# IMA-ADPCM quantization, 4 bits per recorded sample, with a fixed initial state.
step_table=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767]
index_table=[-1,-1,-1,-1,2,4,6,8]
def encode(x):
    pred=idx=0; codes=[]
    for sample in np.round(x*32767).astype(int):
        step=step_table[idx]; diff=int(sample)-pred; v=8 if diff<0 else 0; diff=abs(diff)
        d=step>>3
        for bit, amount in ((4,step),(2,step>>1),(1,step>>2)):
            if diff>=amount: v|=bit; diff-=amount; d+=amount
        pred=max(-32768,min(32767,pred+(-d if v&8 else d)))
        idx=max(0,min(88,idx+index_table[v&7]));codes.append(v)
    if len(codes)%2:codes.append(0)
    return base64.b64encode(bytes(codes[i]|(codes[i+1]<<4) for i in range(0,len(codes),2))).decode()
lines=[]
for midi,start,duration in events:
    raw=rep[round(start*rate):round((start+duration)*rate)]
    # Keep the observed note bands; do not analytically synthesize partials.
    f0=440*2**((midi-69)/12)
    partials=[1,1.004,2.01,2.67,3.93,5.18] if midi==72 else [1,1.005,2,3.98,9.86]
    fr,ts,z=signal.stft(raw,rate,nperseg=4096,noverlap=3840)
    mask=np.zeros_like(fr)
    for partial in partials:
        hz=f0*partial
        width=max(13,hz*.018)
        mask=np.maximum(mask,np.exp(-.5*((fr-hz)/width)**2))
    _,filtered=signal.istft(z*mask[:,None],rate,nperseg=4096,noverlap=3840)
    filtered=filtered[:len(raw)]
    # Edge fades, level normalization and a standard 22.05kHz sample representation.
    x=signal.resample_poly(filtered,1,2)
    fade_in=np.minimum(1,np.arange(len(x))/(bank_rate*.004))
    fade_out=np.minimum(1,np.arange(len(x))[::-1]/(bank_rate*.065))
    x=x*fade_in*fade_out
    peak=np.max(np.abs(x))
    if peak<1e-4: raise ValueError(f'no recorded material at {midi}')
    x=x/peak*.65
    print(f'{midi}: {len(x)/bank_rate:.3f}s, source filtered peak {peak:.5f}')
    lines.append(f"  {midi}: {{ length: {len(x)}, data: '{encode(x)}' }},")
sha=hashlib.sha256(opt.source.read_bytes()).hexdigest()
opt.out.write_text(f"""// Generated from the user's supplied recording by tools/audio/extract-seungbong-samples.py.
// Source SHA256: {sha}
// Edited instrument fragments only; no reconstructed or generated missing notes.
export const SAMPLE_RATE = {bank_rate};
export const SOURCE_SHA256 = '{sha}';
export const RECORDED_NOTES: Readonly<Record<number, {{ length: number; data: string }}>> = {{
{chr(10).join(lines)}
}};
""")
