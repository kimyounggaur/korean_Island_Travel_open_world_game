import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { aboutHtml } from './about';
import { loadIslands } from '../data/islands';
import { ROLLBOOK_SECTIONS } from '../data/rollbook-content';
import * as ALL from './texts';
import * as DJ_TEXTS from './deokjeok-texts';
import * as DJ_MEMORY from './deokjeok-memory-copy';
import * as DJ_TRAVEL from './deokjeok-travel-copy';
import * as DJ_SCENE from './deokjeok-scene-copy';
import * as DJ_CONTROLLER from './deokjeok-controller-copy';
import * as DJ_WARDROBE from './deokjeok-wardrobe-copy';
import * as DJ_PANEL from './deokjeok-panel-copy';
import { DEM_CREDIT_EN, TEXTS } from './texts';

const html = readFileSync('index.html', 'utf8');
const start = html.slice(html.indexOf('id="start"'), html.indexOf('id="missed"'));

describe('고지 문구(AGENT_RULES 11·15, 상세 설계서 6장)', () => {
  it('시작 화면에 비영리 고지와 실제와 다름 문구가 있다', () => {
    expect(start).toContain(TEXTS.nonProfit);
    expect(start).toContain(TEXTS.realDiff);
  });

  it('정보 화면에도 같은 문구가 있다', () => {
    const about = aboutHtml({ tideReal: false, tour: loadIslands() });
    expect(about).toContain(TEXTS.nonProfit);
    expect(about).toContain(TEXTS.realDiff);
  });

  it('정보 화면의 \'실제와 다릅니다\' 문단에 방파제·등대·대합실이 줄여 넣은 것이라는 말이 있다(항구 상세 설계서 8-4)', () => {
    const about = aboutHtml({ tideReal: false, tour: loadIslands() });
    expect(about).toContain(TEXTS.harbor);
    for (const w of ['방파제', '등대', '대합실', '실제 시설과 다릅니다']) expect(TEXTS.harbor).toContain(w);
    // 시작 화면에도 같은 말이 따로 박혀 있지 않다(고지는 한 곳에서만 관리한다)
    expect(start).not.toContain(TEXTS.harbor);
  });

  it('대합실 안내 글은 섬 이름을 넣고, 카드 단추를 안내하며, 대합실마다 같은 글이다(항구 상세 설계서 8-3)', () => {
    expect(ALL.CARD_T.shelter('대이작도')).toBe('대합실 안내판이에요. 위쪽의 카드 단추로 대이작도 카드를 볼 수 있어요.');
    expect(ALL.CARD_T.shelter('승봉도')).toContain('승봉도');
    expect(ALL.CARD_T.shelter('승봉도')).toContain('카드 단추');
  });

  it('출처 문구는 장부의 형식을 따른다(기관명, 공공누리 유형)', () => {
    expect(TEXTS.tideReal).toMatch(/^국립해양조사원, TideBED 예측 조위\(공공누리 제1유형\)/);
    expect(TEXTS.tour).toMatch(/^한국관광공사, 국문 관광정보 서비스/);
    expect(TEXTS.tour).toContain('공공누리 제1유형');
  });

  it('결제·광고·로그인·개인정보 수집이 없다고 밝히고, 기록은 기기 안에만 있다고 적는다', () => {
    expect(TEXTS.privacy).toContain('결제');
    expect(TEXTS.privacy).toContain('광고');
    expect(TEXTS.privacy).toContain('로그인');
    expect(TEXTS.privacy).toContain('기기 안에만');
  });

  it('화면에 정보 화면으로 가는 길이 있고, 기관 로고 이미지는 없다', () => {
    expect(html).toContain('id="bAbout"');
    expect(html).not.toMatch(/<img[^>]*(logo|로고)/i);
  });
});

/* ===== 11단계: 문구를 한 파일에 모았는지, 설계 원칙(AGENT_RULES)과 맞는지 스스로 점검 ===== */

/** texts.ts의 모든 글(고정 글 + 함수가 만드는 글의 보기)을 한 목록으로 */
function allTexts(): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      const f = v as (...a: unknown[]) => unknown;
      for (const arg of [1, '가']) {
        try {
          const r = f(...Array(f.length).fill(arg));
          if (typeof r === 'string') out.push(r);
        } catch {
          /* 이 보기 값으로는 못 만든다 */
        }
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(ALL);
  walk(DJ_TEXTS);
  walk(DJ_MEMORY);
  walk(DJ_TRAVEL);
  walk(DJ_SCENE);
  walk(DJ_CONTROLLER);
  walk(DJ_WARDROBE);
  walk(DJ_PANEL);
  return out;
}

describe('화면 글이 한 파일(texts.ts)에 모여 있다', () => {
  it('index.html에 적힌 모든 한글 글이 texts.ts에 같은 글로 있다', () => {
    const segs = new Set<string>();
    for (const m of html.matchAll(/>([^<>]*[가-힣][^<>]*)</g)) segs.add(m[1].replace(/\s+/g, ' ').trim());
    for (const m of html.matchAll(/\b(?:aria-label|title|content|alt|placeholder)="([^"]*[가-힣][^"]*)"/g)) segs.add(m[1].trim());
    expect(segs.size).toBeGreaterThan(40);
    const known = new Set(allTexts());
    known.add(`${TEXTS.nonProfit} ${TEXTS.realDiff}`); // 시작 화면의 고지 한 덩어리
    const missing = [...segs].filter((x) => !known.has(x));
    expect(missing).toEqual([]);
  });

  it('화면 코드(src, 내용 자료·개발 도구·개발자용 오류 제외)에 글이 따로 박혀 있지 않다', () => {
    const skipDir = [join('src', 'data'), join('src', 'world'), join('src', 'tools')];
    const skipFile = [join('src', 'ui', 'texts.ts'), join('src', 'ui', 'deokjeok-texts.ts'), ...['memory','travel','scene','controller','wardrobe','panel'].map(x=>join('src','ui','deokjeok-'+x+'-copy.ts')), join('src', 'tide', 'fit.ts'), join('src', 'tide', 'tide-file.ts'), join('src', 'journal', 'store.ts')];
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) files.push(p);
      }
    };
    walk('src');
    const lit = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
    const found: string[] = [];
    for (const f of files) {
      if (skipFile.includes(f) || skipDir.some((d) => f.startsWith(d))) continue;
      let src = readFileSync(f, 'utf8');
      src = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).replace(/(?<![:'"`])\/\/[^\n]*/g, '');
      src.split('\n').forEach((line, i) => {
        for (const m of line.matchAll(lit)) {
          // 모래톱 이름('풀등', '목섬 바닷길')은 지형 자료의 이름표(열쇠)이지 화면 글이 아니다
          if (/[가-힣]/.test(m[2]) && !['풀등', '목섬 바닷길'].includes(m[2])) found.push(`${f}:${i + 1} ${m[0]}`);
        }
      });
    }
    expect(found).toEqual([]);
  });
});

describe('설계 원칙(AGENT_RULES)과 맞는지 스스로 점검', () => {
  const texts = allTexts();
  // 부정문으로만 쓰는 고지(없다고 밝히는 글)는 금지어 점검에서 뺀다
  const NEGATED = new Set<string>([TEXTS.nonProfit, TEXTS.noSponsor, TEXTS.privacy, TEXTS.fonts]);
  const body = texts.filter((t) => !NEGATED.has(t));

  it('결제·광고·뽑기·로그인을 권하는 글이 없다(규칙 11)', () => {
    const bad = body.filter((t) => /결제|구매|광고|뽑기|확률|가챠|로그인|회원|쿠폰|후원/.test(t));
    expect(bad).toEqual([]);
  });

  it('풀등·보호 구역에서 줍기·캐기·채집을 권하는 글이 없다(규칙 13)', () => {
    const bad = texts.filter((t) => /줍기|주워|캐기|캐 보|채집|채취|파 보|파내|잡아 보/.test(t));
    expect(bad).toEqual([]);
  });

  it('실제 좌표와 실제 날짜가 글에 없다(규칙 10). 지형 자료 출처 문구의 © 연도만 이용 조건이 정한 대로 둔다', () => {
    // 이용 조건이 정한 영어 출처 문구는 통째로 빼고 나머지 글을 점검한다(문구 밖에 날짜가 새면 잡힌다)
    const bad = texts.map((t) => t.replace(DEM_CREDIT_EN, '')).filter((t) => /\b3[3-8]\.\d{3,}\b|\b12[4-9]\.\d{3,}\b|\b20\d{2}\b|\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(t));
    expect(bad).toEqual([]);
  });

  it('지형 자료 출처: 영어 원문 문구와 번역한 책임 문장이 정보 화면에 있다(Copernicus DEM 이용 조건 6(b)·6(c))', () => {
    expect(DEM_CREDIT_EN).toBe(
      'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved',
    );
    expect(TEXTS.dem).toContain(DEM_CREDIT_EN);
    expect(TEXTS.dem).toContain('게임용으로 줄이고 고친');
    expect(TEXTS.demNotice).toContain('책임을 지지 않습니다');
    const about = aboutHtml({ tideReal: false, tour: loadIslands() });
    expect(about).toContain(DEM_CREDIT_EN);
    expect(about).toContain(TEXTS.demNotice);
    // 좌표나 지번 같은 자료는 글에 없다
    expect(TEXTS.dem + TEXTS.demNotice).not.toMatch(/\d+\.\d{3,}|위도|경도|[동서남북]위|지번/);
  });

  it('물때를 놓치면 "실제라면 구조가 필요한 상황"이라 알리고 다시 시작만 있다(규칙 14)', () => {
    expect(ALL.WALK_T.missedBody).toContain('실제 바다였다면 구조가 필요한 상황');
    expect(ALL.WALK_T.missedButton).toBe('배에서 다시 시작');
    expect(html.slice(html.indexOf('id="missed"'), html.indexOf('id="journal"'))).toContain('id="miGo"');
  });

  it('경고는 글자와 숫자로도 알 수 있다: 남은 시간을 초로 적는다(접근성)', () => {
    const w = ALL.WALK_T.warnBody(42, '5분');
    expect(w).toContain('42초');
    expect(w).toContain('돌아가세요');
  });

  it('시작 화면과 설정에서 소리·흔들림 줄이기·글자 크게를 고를 수 있고, 아이폰 무음 안내가 있다', () => {
    for (const id of ['tgSound', 'tgCalm', 'tgBig', 'tgPerf']) expect(html).toContain(`id="${id}"`);
    expect(ALL.SET_T.soundNote).toContain('아이폰');
    expect(ALL.SET_T.soundNote).toContain('무음 스위치');
    expect(ALL.SET_T.calmNote).toContain('동작 줄이기');
  });

  it('달리기 키 안내, 단추와 토글 설명이 설계 문구를 따른다', () => {
    expect(ALL.HUD_T.keys).toContain(' · Shift 달리기 · ');
    expect(html).toContain(ALL.HUD_T.keys);
    expect(ALL.HUD_T.actRun).toBe('달리는 중');
    expect(html).toContain('id="run" type="button" aria-label="' + ALL.HUD_T.runHold + '"');
    expect(html).toContain('role="switch" aria-checked="false" aria-label="' + ALL.SET_T.runToggle + '" aria-describedby="runToggleNote"');
    expect(html).toContain(ALL.SET_T.runToggleNote);
    expect(ALL.WALK_T.noRunWet).toBe('물이 찬 곳에서는 달릴 수 없어요.');
    expect(ROLLBOOK_SECTIONS.flatMap(section => section.cards).find(card => card.id === 'controls')?.body)
      .toContain('걸을 때 컴퓨터는 Shift, 휴대폰은 달리기 단추를 누르고 있으면 달립니다. 물이 찬 곳에서는 달릴 수 없습니다.');
  });

  it('설정에서 작은 해도 보기를 고를 수 있고, 작은 해도 단추에는 누르면 해도가 열린다는 이름이 있다', () => {
    expect(html).toContain('id="tgMini"');
    expect(html).toContain('id="miniMap"');
    expect(ALL.SET_T.mini).toBe('작은 해도 보기');
    expect(ALL.HUD_T.openMini).toContain('누르면 해도가 열려요');
  });

  it('작은 해도를 끌 수도 있으므로, 다음 목표 안내는 작은 해도와 해도 단추를 함께 가리키고 낡은 "위쪽의 해도 단추"를 쓰지 않는다(M-4)', () => {
    const next = ALL.GUIDE_T.next.msg;
    expect(next).toContain('작은 해도');
    expect(next).toContain('해도 단추');
    expect(next).not.toContain('위쪽의 해도 단추');
    expect(next.length).toBeLessThanOrEqual(160);
    // 설정 글과 단추 이름도 같은 낱말('작은 해도')을 쓴다
    expect(ALL.SET_T.mini).toContain('작은 해도');
    expect(ALL.HUD_T.openMini).toContain('작은 해도');
  });

  it('섬 카드와 시작 화면에 "실제와 다름"이 있고 해도 안내도 실제 항해용이 아니라고 밝힌다', () => {
    expect(ALL.MAP_T.note).toContain('실제 해도가 아니라서');
    expect(ALL.MAP_T.note).toContain('쓸 수 없고');
  });

  it('후원·보증을 받은 것처럼 쓰지 않는다(규칙 15)', () => {
    expect(TEXTS.noSponsor).toContain('후원이나 보증을 받은 것이 아닙니다');
    expect(TEXTS.nonProfit).toContain('공식 콘텐츠가 아닙니다');
  });

  it('성능 보기는 지금·평균·최저 fps와 잰 시간을 한 줄로 보여 준다(실제 폰 측정표용)', () => {
    expect(ALL.SYS_T.perf({ now: 58, avg: 57, low: 41, seconds: 723 }, 112, 139)).toBe('fps 58 · 평균 57 · 최저 41 · 12:03 · 그리기 112 · 삼각형 139천');
    expect(ALL.SYS_T.perf({ now: 0, avg: 0, low: 0, seconds: 5 }, 10, 138)).toContain(' 0:05 ');
  });

  it('설정은 기기 안에만 저장된다고 밝힌다(규칙 11)', () => {
    expect(ALL.SET_T.saved).toContain('기기 안에만');
    expect(TEXTS.privacy).toContain('설정은 이 기기 안에만');
  });
});
