import { getRollbookSections, type ArchipelagoRollbookOptions } from './rollbook-content';
import type { SailingFeatures } from '../play/sailing-features';
import type { UnderseaFeatures } from '../play/undersea';
import type { DepthMark } from '../ui/chart-depths';
import { CARD_IDS, FACTS, GRADE, NOTES, tideNote } from './island-facts';
import { isUnnamed, type RegistryFile } from './island-registry';
import type { IslandsFile } from './islands';
import type { ChartFile } from './incheon-chart';
import { noteAuthor, noteText, revealed, visitedHints, type VillageContext } from '../village/notes';
import { villageStampId, type HintId } from '../journal/record-box';
import { VILLAGE_T, UNDERSEA_T } from '../ui/texts';
import type { Stamp } from '../journal/stamps';
import type { SourceRef } from '../archipelago/memory';
import type { Journal } from '../journal/journal';
import type { ObsSpot } from '../photo/flow';
import type { PortalFile } from './island-portal';
import type { MapPier } from '../ui/sea-map';
import { NEIGHBOR_TOPICS, type NeighborItem } from './neighbors';
import { SOIJAK_FEATURES, soijakCardAliases, soijakSpotAliases } from './soijak-content';

export type SearchKind = 'rollbook' | 'island' | 'neighbor' | 'card' | 'journal' | 'observation' | 'pier';
export interface SearchEntry {
  kind: SearchKind;
  id: string;
  title: string;
  description: string;
  text: string;
  /** 롤북 장 ID */
  section?: string;
  /** 지도 좌표 여부. 공식·제안 점 모두 포함 */
  hasPoint?: boolean;
  /** 읽기 전용 문갑도 답례 기록. 다른 섬의 항해록 도장/사진이 아니다. */
  mungapReply?: true;
  archipelagoRef?: SourceRef;
  villageHint?: HintId;
  depthMark?: true;
}
export const normalizeSearch = (s: string): string => s.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, ' ').trim();
const compact = (s: string) => normalizeSearch(s).replace(/\s/g, '');

export interface VillageSearchFeatures { asks?:boolean;chain?:boolean;tunes?:boolean;book?:boolean }
export interface TaskSearchEntry {id:string; title:string; detail:string}
export interface BookSearchEntry {id:string;title:string}

export interface MungapSearchContext {
  readonly enabled: boolean;
  readonly land?: boolean;
  readonly archipelago?: ArchipelagoRollbookOptions;
  /** 실제 받은 답례를 확인한 상태에서만 색인한다. */
  readonly benchReplySeen?: boolean;
}

/** 최신 게임 내 자료를 읽어 메모리에만 색인한다. 검색어, 사진, 도장은 서버로 전송하지 않는다. */
export function buildSearchIndex(
  registry: RegistryFile,
  chart: ChartFile,
  islands: IslandsFile,
  journal: Journal | null,
  spots: readonly ObsSpot[] = [],
  portal: PortalFile | null = null,
  piers: readonly MapPier[] = [],
  neighbors: readonly NeighborItem[] = [],
  mungap?: MungapSearchContext,
  village?: VillageContext,
  features?:VillageSearchFeatures,
  books:readonly BookSearchEntry[] = [],
  tasks:readonly TaskSearchEntry[] = [],
  sailing?:SailingFeatures,
  depths:readonly DepthMark[] = [],
  undersea?:UnderseaFeatures,
): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const s of getRollbookSections({ mungap: mungap?.enabled, land: mungap?.land, sailing, archipelago: mungap?.archipelago, undersea })) for (const c of s.cards) {
    out.push({kind:'rollbook',id:c.id,section:s.id,title:c.title,description:s.title,text:[s.title,s.summary,c.title,c.caption,c.body,c.alt].join(' ')});
  }
  const chartIds = new Set(chart.islands.map(x => x.id));
  for (const s of registry.islands) {
    const name = isUnnamed(s) ? `이름 없는 섬 (${s.id})` : s.name;
    const g = GRADE[s.grade];
    const location = [s.sigungu,s.eupmyeon,s.people, g.name, s.reviewed ? '확인' : '확인 전',chartIds.has(s.id) ? '해도 표시' : '목록에만 표시'].filter(Boolean).join(' · ');
    const facts = portal?.islands[s.id];
    const portalText = facts ? [
      facts.areaKm2 === null ? '' : `면적 ${facts.areaKm2}㎢`,
      facts.population === null ? '' : `인구 ${facts.population.count}명`,
      facts.bridge ?? '',
    ] : [];
    const related = CARD_IDS.filter(id => FACTS[id].registryId === s.id).flatMap(id => { const d = islands.islands[id]; return [...(d?.intro ?? []), ...(d?.sights.map(v=>v.name) ?? [])]; });
    out.push({kind:'island',id:s.id,title:name,description:location,text:[name,s.id,location,s.mgmt,s.linked,s.ferry,s.region,g.text,...portalText,...related].filter(Boolean).join(' '),hasPoint:chartIds.has(s.id)});
  }
  // 공개된 이야기만 전달받는다. 별칭은 같은 섬의 검색어이고 별도 결과가 아니다.
  const neighborIds = new Set<string>();
  for (const item of neighbors) {
    if (neighborIds.has(item.id)) continue;
    neighborIds.add(item.id);
    const topic = NEIGHBOR_TOPICS[item.topic];
    out.push({
      kind: 'neighbor',
      id: item.id,
      title: item.label,
      description: [item.regionLabel, topic].join(' · '),
      text: [item.label, item.regionLabel, ...item.aliases, topic, ...item.keywords].join(' '),
      hasPoint: item.at !== null,
    });
  }
  for (const id of CARD_IDS) {
    const f = FACTS[id], d = islands.islands[id], g = GRADE[f.grade];
    const notes = f.notes.flatMap(n => n === 'protect' ? [NOTES.protect] : n === 'tide' ? [tideNote(id)] : [...NOTES.coast,NOTES.coastFast]);
    const newActivity = id === 'soijak' && SOIJAK_FEATURES.remaster;
    const description = newActivity ? `섬 카드 · ${g.name} · 섬에서 할 일` : `섬 카드 · ${g.name}`;
    const title = newActivity ? `${f.name} · 민서의 화실` : f.name;
    out.push({kind:'card',id,title,description,text:[title,description,g.text,...f.keywords,...(id === 'soijak' ? soijakCardAliases(SOIJAK_FEATURES) : []),...notes,...(d?.intro ?? []), ...(d?.sights.map(x => x.name) ?? [])].join(' ')});
  }
  const knownPiers = new Set<string>();
  for (const p of piers) {
    if (knownPiers.has(p.id)) continue;
    knownPiers.add(p.id);
    const aliases: Record<string,string> = { 'ijak-pier':'대이작 대이작도', 'soijak-pier':'소이작 소이작도', 'seungbong-pier':'승봉 승봉도', 'practice-pier':'연습 바다' };
    const text = [p.name, aliases[p.id], '선착장 부두 잔교 접안 계류 승하선 사다리 물때 해도'].filter(Boolean).join(' ');
    out.push({kind:'pier',id:p.id,title:p.name,description:'선착장 · 현재 바다의 해도',text,hasPoint:true});
  }
  for (const s of spots) {
    // 두 장소의 공개 학습 명칭만 검색 제목에 보완한다. 일반 제목 순위 규칙은 바꾸지 않는다.
    const hint = SOIJAK_FEATURES.remaster ? s.id === 'soijak-lookout' ? '두 물때' : s.id === 'buoy-keunpulan' ? '두 시선' : '' : '';
    const title = hint ? `${s.name} · ${hint}` : s.name;
    out.push({kind:'observation',id:s.id,title,description:'관측 사진 지점 · 현재 바다',text:[title,'관측 사진 물때 사진기',...soijakSpotAliases(s.id, SOIJAK_FEATURES)].join(' ')});
  }
  if(undersea?.depth)depths.forEach((p,i)=>{
    const title=UNDERSEA_T.markName(i);
    out.push({kind:'observation',id:p.id,title,description:`내가 잰 곳 · 게임 시각 ${p.clock}`,text:`${title} 수심 물 밑 해도`,hasPoint:true,depthMark:true});
  });
  if (village) {
    for (const [hint, notes] of revealed(village)) {
      for (const n of notes) {
        const title = `${VILLAGE_T.noteLabel(n)} · ${noteAuthor(n)}`, description = noteText(n,village.route);
        out.push({kind:'journal', id:`village-note-${n}`, title, description, text:title+' '+description, villageHint:hint});
      }
    }
  }
  if(features?.asks)for(const task of tasks) {
    if(!task.id.startsWith('village-task-'))continue;
    out.push({kind:'journal',id:task.id,title:task.title,description:task.detail,text:'주민 부탁 '+task.title+' '+task.detail});
  }
  if(features?.book)for(const b of books)out.push({kind:'journal',id:'village-book-'+b.id,title:b.title,description:'바다 수첩',text:'바다 수첩 '+b.title});
  if (journal) {
    const visits = new Map(visitedHints(village).map(h => [villageStampId(h),h]));
    for (const stamp of journal.stamps.all()) {
      if (stamp.id.startsWith('village-hint-')) {
        const hint = visits.get(stamp.id);
        if (hint) out.push({...stampEntry(stamp), villageHint:hint});
        else if(village?.route==='buoy'&&stamp.id===villageStampId('soijak-lookout')&&village.memory.hints['soijak-lookout']==='visited')out.push(stampEntry(stamp));
      } else if ((!stamp.id.startsWith('village-ask-')||features?.asks) &&
        (!stamp.id.startsWith('village-chain-')||features?.chain) &&
        (!stamp.id.startsWith('village-tune-')||features?.tunes))out.push(stampEntry(stamp));
    }
    for (const vp of journal.pairedIds) {
      const pair = journal.pair(vp); const spot = spots.find(s=>s.id===vp);
      for (const slot of ['low','high'] as const) {
        const p=pair[slot]; if (!p) continue;
        const title=`${spot?.name ?? '관측 지점'} · ${slot === 'low' ? '썰물 사진' : '밀물 사진'}`;
        out.push({kind:'journal',id:p.id,title,description:`항해록 사진 · 게임 시각 ${p.clock}`,text:`${title} 항해록 사진 ${p.clock}`});
      }
    }
    for (const p of journal.album) out.push({kind:'journal',id:p.id,title:'앨범 사진',description:`항해록 · 게임 시각 ${p.clock}`,text:`앨범 사진 항해록 ${p.clock}`});
  }
  if (mungap?.enabled && mungap.benchReplySeen) {
    out.push({
      kind:'journal', id:'mungap-bench-reply', mungapReply:true,
      title:'빈 의자', description:'문갑도 · 받은 답례 기록',
      text:'문갑도 바다 벤치 빈 의자 여울 흰 꽃 모종 내 선물 답례 기록',
    });
  }
  return out;
}
function stampEntry(s: Stamp): SearchEntry { return {kind:'journal',id:s.id,title:s.title,description:`발견 도장 · 게임 시각 ${s.clock}`,text:`${s.title} 항해록 발견 도장 ${s.clock}`}; }

/** 모든 검색어가 포함된 항목을 제목 우선, 원래 순서대로 반환한다. 초성이나 형태소 추론은 하지 않는다. */
export function searchEntries(entries: readonly SearchEntry[], query: string, kind: SearchKind | 'all' = 'all'): SearchEntry[] {
  const q=normalizeSearch(query); if (!q) return [];
  const words=q.split(' ').filter(Boolean);
  const cq=compact(q);
  // 먼저 카테고리를 거른 뒤 한 번만 정규화한다. 제목 우선·원래 순서 규칙은 동일하다.
  const matches: { entry: SearchEntry; order: number; score: number }[] = [];
  entries.forEach((entry, order) => {
    if (kind !== 'all' && entry.kind !== kind) return;
    const text=normalizeSearch(entry.text);
    if (!words.every(w=>text.includes(w)) && !text.replace(/\s/g,'').includes(cq)) return;
    const title=normalizeSearch(entry.title);
    const score=title===q?3:title.replace(/\s/g,'').includes(cq)?2:1;
    matches.push({entry,order,score});
  });
  return matches.sort((a,b)=>b.score-a.score||a.order-b.order).map(x=>x.entry);
}
