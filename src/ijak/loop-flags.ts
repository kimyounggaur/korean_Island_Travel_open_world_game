export interface LoopFlags { tabs:boolean; board:boolean; tides:boolean; rest:boolean }
export function loopFlags(env:Record<string,unknown>, search:string, regionEnabled:boolean, walks:boolean, residents:boolean):LoopFlags {
  const previews = new URLSearchParams(search).getAll('preview');
  const preview = previews.length === 1 ? previews[0] : '';
  const on = (key:keyof LoopFlags, variable:string) => env[variable] === '1' || preview === key || preview === 'loop1';
  const local = regionEnabled && walks;
  return {
    tabs:on('tabs','VITE_JOURNAL_TABS'),
    board:local && on('board','VITE_LOOP1_BOARD'),
    tides:local && residents && on('tides','VITE_LOOP1_TIDES'),
    rest:local && on('rest','VITE_LOOP1_REST'),
  };
}
