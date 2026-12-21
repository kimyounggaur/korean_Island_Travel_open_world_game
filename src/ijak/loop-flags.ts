export interface LoopFlags {
  tabs:boolean; board:boolean; tides:boolean; rest:boolean;
  rewind:boolean; asks:boolean; look:boolean; book:boolean; chain:boolean; tunes:boolean;
}
const classic = ['tabs','board','tides','rest'];
const all = [...classic,'rewind','asks','look','book','chain','tunes'];
const combinations:Record<string,readonly string[]> = {
  loop1:classic, 'rest-rewind':['rest','rewind'], 'tide-story':[...classic,'rewind','asks'],
  chain:['board','chain'], 'village-all':all,
};
export function loopFlags(env:Record<string,unknown>, search:string, regionEnabled:boolean, walks:boolean, residents:boolean, music=true):LoopFlags {
  const previews = new URLSearchParams(search).getAll('preview');
  const preview = previews.length === 1 ? previews[0] : '';
  const requested = Object.hasOwn(combinations,preview) ? combinations[preview] : [preview];
  const on = (key:keyof LoopFlags, variable:string) => env[variable] === '1' || requested.includes(key);
  const local = regionEnabled && walks;
  const board = local && on('board','VITE_LOOP1_BOARD');
  return {
    tabs:on('tabs','VITE_JOURNAL_TABS'),
    board,
    tides:local && residents && on('tides','VITE_LOOP1_TIDES'),
    rest:local && on('rest','VITE_LOOP1_REST'),
    rewind:local && on('rewind','VITE_LOOP1_REWIND'),
    asks:local && residents && on('asks','VITE_VILLAGE_ASKS'),
    look:local && on('look','VITE_VILLAGE_LOOK'),
    book:regionEnabled && on('book','VITE_VILLAGE_BOOK'),
    chain:board && on('chain','VITE_VILLAGE_CHAIN'),
    tunes:local && residents && music && on('tunes','VITE_VILLAGE_TUNES'),
  };
}
