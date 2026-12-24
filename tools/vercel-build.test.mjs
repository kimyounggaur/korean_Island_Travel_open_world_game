import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { vercelBuildEnv } from './vercel-build.mjs';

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
