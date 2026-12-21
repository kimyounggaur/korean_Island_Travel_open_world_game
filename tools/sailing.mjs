// Opt-in preview. The ordinary development, production and offline defaults do not change.
import { build, createServer } from 'vite';

for (const key of ['SEAMARK','SEAMANSHIP','HAND_MOORING','JOURNAL_TABS','LOOP1_TIDES','LOOP1_REST','LOOP1_BOARD']) {
  process.env['VITE_'+key]='1';
}

if (process.argv[2]==='offline') {
  await build({mode:'offline'});
  process.argv[2]='../Incheon_Seamark_Sailing_K0-K8_Offline.html';
  await import('./offline.mjs');
} else {
  const server=await createServer({server:{host:'127.0.0.1'}});
  await server.listen();
  server.printUrls();
}
