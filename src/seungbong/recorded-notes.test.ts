import { describe, expect, it } from 'vitest';
import { RECORDED_NOTES, SOURCE_SHA256, SAMPLE_RATE } from './recorded-notes';
import { renderNote } from './sound';
import { MARIMBA_SCORE } from './score';

describe('supplied Seungbong recording', () => {
  it('contains extracted samples for every pitch of the supplied score', () => {
    expect(SOURCE_SHA256).toMatch(/^[a-f0-9]{64}$/);
    expect(SAMPLE_RATE).toBe(22050);
    for (const midi of new Set(MARIMBA_SCORE.map(n=>n.midi).concat(72))) {
      const sample=RECORDED_NOTES[midi];
      expect(sample).toBeDefined();
      expect(atob(sample.data).length).toBe(Math.ceil(sample.length/2));
    }
  });
  it('decodes finite audible fragments, preserving the sample-based silence at the edges', () => {
    for (const pitch of [48,53,55,59,60,62,64,67,69,72]) {
      const kind = pitch===72?'handbell':'marimba';
      const samples=renderNote(pitch,kind,44100);
      expect(samples.length).toBe(pitch===72?88200:45864);
      let peak=0;
      for(const s of samples) peak=Math.max(peak,Math.abs(s));
      expect(Number.isFinite(peak)).toBe(true);
      expect(peak).toBeGreaterThan(.1);
      expect(peak).toBeLessThanOrEqual(.9);
      expect(samples[0]).toBe(0);
      expect(samples.at(-1)).toBe(0);
    }
  });
  it('edits the source deterministically for the seasonal timbres', () => {
    const x=renderNote(67,'handbell',8000);
    expect(x).toEqual(renderNote(67,'handbell',8000));
    expect(x).not.toEqual(renderNote(67,'marimba',8000));
    expect(renderNote(48,'pluck',8000).length).toBe(5280);
  });
});
