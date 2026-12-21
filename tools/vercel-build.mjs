import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const sailingFeatures = ['VITE_SEAMARK', 'VITE_SEAMANSHIP', 'VITE_HAND_MOORING'];

// A Vercel production build offers the three features. A project setting of 0
// or 1 still wins, and the player's two switches remain off until selected.
export function vercelBuildEnv(source) {
  const env = { ...source };
  if (env.VERCEL_ENV === 'production') {
    for (const name of sailingFeatures) {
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
