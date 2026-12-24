import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const productionFeatures = [
  'VITE_SEAMARK', 'VITE_SEAMANSHIP', 'VITE_HAND_MOORING',
  'VITE_JOURNAL_TABS', 'VITE_LOOP1_BOARD', 'VITE_LOOP1_TIDES', 'VITE_LOOP1_REST', 'VITE_LOOP1_REWIND',
  'VITE_VILLAGE_ASKS', 'VITE_VILLAGE_LOOK', 'VITE_VILLAGE_BOOK', 'VITE_VILLAGE_CHAIN', 'VITE_VILLAGE_TUNES',
  'VITE_DJ_ARCHIPELAGO', 'VITE_DJ_LAND', 'VITE_SEONMI',
];

// Offer the approved village, sailing and archipelago features in production. Explicit project
// values still win, and the player's sailing preference switches remain intact.
export function vercelBuildEnv(source) {
  const env = { ...source };
  if (env.VERCEL_ENV === 'production') {
    for (const name of productionFeatures) {
      if (env[name] === undefined) env[name] = '1';
    }
  }
  return env;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = spawnSync('npm', ['run', 'build'], {
    env: vercelBuildEnv(process.env),
    stdio: 'inherit',
  });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
}
