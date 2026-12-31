import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const productionFeatures = [
  'VITE_SEAMARK', 'VITE_SEAMANSHIP', 'VITE_HAND_MOORING',
  'VITE_JOURNAL_TABS', 'VITE_LOOP1_BOARD', 'VITE_LOOP1_TIDES', 'VITE_LOOP1_REST', 'VITE_LOOP1_REWIND',
  'VITE_VILLAGE_ASKS', 'VITE_VILLAGE_LOOK', 'VITE_VILLAGE_BOOK', 'VITE_VILLAGE_CHAIN', 'VITE_VILLAGE_TUNES',
  'VITE_DJ_ARCHIPELAGO', 'VITE_DJ_LAND', 'VITE_SEONMI',
];

// Graphics remaster is staged, not enabled in production by this development task.
export const graphicsReleaseGroups = Object.freeze([
  Object.freeze(['VITE_GFX_TILES','VITE_GFX_QUALITY']),
  Object.freeze(['VITE_GFX_WAVES','VITE_GFX_SSS','VITE_GFX_RIPPLES','VITE_GFX_SKYREFL','VITE_GFX_FOAM','VITE_GFX_SPRAY']),
  Object.freeze(['VITE_GFX_POST','VITE_GFX_ROCK','VITE_GFX_IBL','VITE_GFX_SHADOW2','VITE_GFX_GRADE']),
  Object.freeze(['VITE_GFX_MIRROR','VITE_GFX_RAYS']),
]);
const approvedGraphicsRelease = 0;
export function graphicsReleaseEnv(source,stage=approvedGraphicsRelease){
  if(!Number.isInteger(stage)||stage<0||stage>graphicsReleaseGroups.length)throw Error('Invalid graphics release');
  const env={...source};
  if(env.VERCEL_ENV==='production')for(const name of graphicsReleaseGroups.slice(0,stage).flat())if(env[name]===undefined)env[name]='1';
  return env;
}

// Offer the approved village, sailing and archipelago features in production. Explicit project
// values still win, and the player's sailing preference switches remain intact.
export function vercelBuildEnv(source) {
  const env = graphicsReleaseEnv(source);
  if (env.VERCEL_ENV === 'production') {
    for (const name of productionFeatures) {
      if (env[name] === undefined) env[name] = '1';
    }
  }
  return env;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
    env: vercelBuildEnv(process.env),
    stdio: 'inherit',
  });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
}
