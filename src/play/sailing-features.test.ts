import {describe, it, expect} from 'vitest';
import {sailingFeatures as features} from './sailing-features';
import {SettingsStore,parseSettings} from '../settings/settings';

describe('K-0 feature and preference matrix', () => {
  it('F01–08: only eight builds and eighteen distinct reachable states', () => {
    const states = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const [a,b,c] = i.toString(2).padStart(3,'0').split('');
      const env = {VITE_SEAMARK:a,VITE_SEAMANSHIP:b,VITE_HAND_MOORING:c};
      const f = features(env, '?preview=craft&preview=mooring','ijak');
      expect(f).toEqual({seamarkAvailable:a==='1',craftAvailable:b==='1',mooringAvailable:c==='1'});
      for(const x of [true,false]) for(const y of [true,false]) {
        states.add([f.seamarkAvailable?String(x):'-',b,f.mooringAvailable?String(y):'-'].join(','));
      }
      expect(Object.values(features(env,'','deokjeok')).some(Boolean)).toBe(false);
      expect(Object.values(features(env,'','practice'))).toEqual([false,false,c==='1']);
    }
    expect(states.size).toBe(18);
  });
  it('treats a single preview literally and respects emergency shutoff', () => {
    for (const word of ['seamark','craft','mooring','loop1','village-all','other']) {
      const flags=features({},'?preview='+word,'ijak');
      expect(Object.values(flags)).toEqual(['seamark','craft','mooring'].map(v=>v===word));
      expect(Object.values(features({VITE_SAILING_PREVIEW:'0'},'?preview='+word,'ijak')).some(Boolean)).toBe(false);
    }
  });
  it('grants the M-6 seamark only in Ijak and respects the preview shutoff', () => {
    expect(features({},'?preview=seaway-ink','ijak').seamarkAvailable).toBe(true);
    expect(features({VITE_SEAWAY_INK:'1'},'','ijak').seamarkAvailable).toBe(true);
    expect(features({VITE_SAILING_PREVIEW:'0'},'?preview=seaway-ink','ijak').seamarkAvailable).toBe(false);
    expect(features({VITE_SEAWAY_INK:'1'},'?preview=seaway-ink','deokjeok').seamarkAvailable).toBe(false);
  });
  it('preserves both choices independently of provided activities', () => {
    let s='{}';
    const store={getItem:()=>s,setItem:(_:string,v:string)=>{s=v;}};
    for (const v of ['true',1,null,{}]) {
      const p=parseSettings(JSON.stringify({seamarkEnabled:v,mooringEnabled:v}));
      expect([p.seamarkEnabled,p.mooringEnabled]).toEqual([false,false]);
    }
    const a=new SettingsStore(store);
    a.set({seamarkEnabled:true,mooringEnabled:true});
    new SettingsStore(store).set({sound:false});
    expect(new SettingsStore(store).value).toMatchObject({seamarkEnabled:true,mooringEnabled:true,sound:false});
  });
});
