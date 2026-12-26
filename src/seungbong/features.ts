/** Shared public and developer feature policy. No durable records are removed. */
export interface SeungbongFeatures {
  harbor: boolean; walkway: boolean; listening: boolean;
  reply: boolean; exhibit: boolean; concert: boolean;
}
export function resolveSeungbongFeatures(
  env: Readonly<Record<string, unknown>>,
  search = '', dev = env.DEV === true, region: string | undefined = 'ijak',
): SeungbongFeatures {
  const preview = dev ? new URLSearchParams(search).get('seungbong') : null;
  // The production release is visible by default. A configured 0 still
  // permits a rebuild that disables it without touching saved records.
  const released = env.VITE_SEUNGBONG_REMASTER === '1' ||
    (!dev && env.VITE_SEUNGBONG_REMASTER == null);
  const harbor = region === 'ijak' && preview !== '0' &&
    (released || preview === '1') &&
    env.VITE_SEUNGBONG_HARBOR !== '0';
  const enabled = (key: string) => harbor && env['VITE_SEUNGBONG_' + key] !== '0';
  return { harbor, walkway: enabled('WALKWAY'), listening: enabled('LISTENING'),
    reply: enabled('REPLY'), exhibit: enabled('EXHIBIT'), concert: enabled('CONCERT') };
}
