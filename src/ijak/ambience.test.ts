import { describe,it,expect } from 'vitest';
import { islandWeather, weatherFog } from './ambience';
describe('island visual presets',()=>{
  it('normalizes midnight and never masks close return cues',()=>{
    expect(islandWeather(28,24)).toBe('mist');
    expect(islandWeather(7,0)).toBe('clear');
    expect(islandWeather(12,24)).toBe('wind');
    expect(weatherFog('mist')).toBeGreaterThan(.7);
    expect(weatherFog('wind')).toBe(1);
  });
});
