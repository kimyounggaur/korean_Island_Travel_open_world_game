import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { vercelBuildEnv, graphicsReleaseEnv, graphicsReleaseGroups } from './vercel-build.mjs';

test('production offers the features without mutating the supplied environment', () => {
  const original = { VERCEL_ENV: 'production' };
  const env = vercelBuildEnv(original);
  for (const name of ['VITE_SEAMARK', 'VITE_SEAMANSHIP', 'VITE_HAND_MOORING', 'VITE_JOURNAL_TABS', 'VITE_LOOP1_BOARD', 'VITE_LOOP1_TIDES', 'VITE_LOOP1_REST', 'VITE_LOOP1_REWIND', 'VITE_VILLAGE_ASKS', 'VITE_VILLAGE_LOOK', 'VITE_VILLAGE_BOOK', 'VITE_VILLAGE_CHAIN', 'VITE_VILLAGE_TUNES', 'VITE_DJ_ARCHIPELAGO', 'VITE_DJ_LAND', 'VITE_SEONMI']) {
    assert.equal(env[name], '1');
    assert.equal(original[name], undefined);
  }
});

test('explicit production switches and all preview settings win', () => {
  const source = { VERCEL_ENV: 'production', VITE_SEAMARK: '0', VITE_SEAMANSHIP: '1', VITE_HAND_MOORING: '0', VITE_VILLAGE_BOOK: '0', VITE_DJ_ARCHIPELAGO: '0', VITE_DJ_LAND: '0', VITE_SEONMI: '0' };
  const production = vercelBuildEnv(source);
  for (const [name,value] of Object.entries(source)) assert.equal(production[name], value);
  assert.equal(production.VITE_VILLAGE_CHAIN, '1');
  for (const mode of ['preview', 'development', undefined]) {
    const env = mode ? { VERCEL_ENV: mode } : {};
    assert.deepEqual(vercelBuildEnv(env), env);
  }
});

test('G17 graphics pack plan is cumulative, opt-in, and rollback preserves explicit values', () => {
  const keys=graphicsReleaseGroups.flat();
  assert.equal(keys.length,15);assert.equal(new Set(keys).size,15);
  const source={VERCEL_ENV:'production',VITE_GFX_TILES:'0'};
  for(let stage=0;stage<=4;stage++){
    const result=graphicsReleaseEnv(source,stage);
    const active=graphicsReleaseGroups.slice(0,stage).flat();
    for(const key of keys)assert.equal(result[key],key==='VITE_GFX_TILES'?'0':active.includes(key)?'1':undefined);
    assert.equal(result.VITE_GFX_MBLUR,undefined);
  }
  for(const key of keys)assert.equal(vercelBuildEnv({VERCEL_ENV:'production'})[key],undefined);
  assert.deepEqual(source,{VERCEL_ENV:'production',VITE_GFX_TILES:'0'});
  assert.deepEqual(graphicsReleaseEnv({VERCEL_ENV:'preview'},4),{VERCEL_ENV:'preview'});
  assert.throws(()=>graphicsReleaseEnv(source,5));
});
