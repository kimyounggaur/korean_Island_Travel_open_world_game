/** Mild game-only visual variation; navigation and tide are independent. */
export type IslandWeather = 'clear' | 'mist' | 'wind';
export function islandWeather(hour: number, gameTime: number): IslandWeather {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 4 && h < 7) return 'mist';
  return Math.floor(Math.abs(gameTime) / 24) % 3 === 1 ? 'wind' : 'clear';
}
export function weatherFog(weather: IslandWeather): number {
  return weather === 'mist' ? 0.78 : 1;
}
