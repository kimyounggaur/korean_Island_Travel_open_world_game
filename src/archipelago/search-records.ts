import { DJ_PERSONAL_T as T } from '../ui/texts';
import type { SearchEntry } from '../data/search-index';
import type { ArchipelagoRead, SourceRef } from './memory';
import { flagRef, inkRef, shoreRef, potRef, replyRef, resolveSource } from './references';
import { flagName } from '../deokjeok/flag';
import { POTTERY_FORM_NAMES,POTTERY_GLAZE_NAMES } from '../data/mungap-names';

/** Index only actual locally held records. No example, unrevealed reply, or
 * reference deleted from another tab can become a personal search result. */
export function personalArchipelagoEntries(read:ArchipelagoRead):SearchEntry[]{
  const m=read.memory,o=read.owners,entries:SearchEntry[]=[];
  function add(ref:SourceRef,title:string,words:string){
    if(!resolveSource(read,ref))return;
    entries.push({kind:'journal',id:'arch-personal-'+JSON.stringify(ref),title,description:T.description,text:title+' '+words+T.keywords,archipelagoRef:ref});
  }
  for(const f of o.deokjeok.flags)add(flagRef(o.deokjeok,f),flagName(f),T.flagWords);
  for(const i of m.inks)add(inkRef(m,i),i.direction==='join'?T.inkJoin:T.inkOpen,T.inkWords);
  for(const s of m.shores)add(shoreRef(m,s),T.shoreTitle,T.shoreWords);
  for(const p of o.soya.pages)for(const s of p.samples)if(s.evidence!=='trace')
    add({kind:'soya-page',generation:o.soya.generation,epoch:o.soya.epoch,pageId:p.pageId,sampleId:s.sampleId,frameRev:p.frameRev},T.soyaPrefix+p.title,T.soyaWords);
  for(const p of o.mungap.pots)add(potRef(o.mungap,p),POTTERY_FORM_NAMES[p.design.form]+' · '+POTTERY_GLAZE_NAMES[p.design.glaze],T.potWords);
  for(const g of o.mungap.gifts)if(g.state==='seen')add(replyRef(o.mungap,g),g.slot==='bench'?T.bench:g.slot==='fork'?T.fork:T.reply,T.replyWords);
  return entries;
}
