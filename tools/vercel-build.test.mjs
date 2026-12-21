import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { vercelBuildEnv } from './vercel-build.mjs';

test('production offers the features without mutating the supplied environment', () => {
  const original = { VERCEL_ENV: 'production' };
  const env = vercelBuildEnv(original);
  for (const name of ['VITE_SEAMARK', 'VITE_SEAMANSHIP', 'VITE_HAND_MOORING']) {
    assert.equal(env[name], '1');
    assert.equal(original[name], undefined);
  }
});

test('explicit production switches and all preview settings win', () => {
  assert.deepEqual(vercelBuildEnv({ VERCEL_ENV: 'production', VITE_SEAMARK: '0', VITE_SEAMANSHIP: '1', VITE_HAND_MOORING: '0' }), {
    VERCEL_ENV: 'production', VITE_SEAMARK: '0', VITE_SEAMANSHIP: '1', VITE_HAND_MOORING: '0',
  });
  for (const mode of ['preview', 'development', undefined]) {
    const env = mode ? { VERCEL_ENV: mode } : {};
    assert.deepEqual(vercelBuildEnv(env), env);
  }
});
