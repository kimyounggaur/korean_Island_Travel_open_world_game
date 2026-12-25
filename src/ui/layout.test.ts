import { describe, expect, it } from 'vitest';
import { computeMsgsLayout, landscapeCompassPosition, computeObservationLayout, type Box } from './layout';

describe('알림·경고(#msgs) 자리 계산', () => {
  const noOverlap = (w: number, tide: { top: number; right: number; bottom: number }, tools: { left: number }) => {
    const r = computeMsgsLayout(w, tide, tools);
    if (r.top < tide.bottom) {
      const left = w / 2 - r.width / 2;
      const right = w / 2 + r.width / 2;
      expect(left).toBeGreaterThanOrEqual(tide.right);
      expect(right).toBeLessThanOrEqual(tools.left);
    } else {
      expect(r.top).toBeGreaterThanOrEqual(tide.bottom + 8);
    }
    return r;
  };

  it('롤북 추가로 도구 모음이 더 높아지면 알림을 그 밑에 둔다', () => {
    const r = computeMsgsLayout(360, { top: 10, right: 215, bottom: 140 }, { left: 255, bottom: 168 });
    expect(r.top).toBe(176);
  });

  it('컴퓨터(1280 px): 물때 카드와 오른쪽 위 단추 사이 가운데에 놓인다', () => {
    const r = noOverlap(1280, { top: 10, right: 254, bottom: 260 }, { left: 1054 });
    expect(r.top).toBe(10);
    expect(r.width).toBe(460);
  });

  it('좁은 창·태블릿(680 px)과 가로 폰(667 px)에서도 #tide·#tools와 겹치지 않는다', () => {
    const tab = noOverlap(680, { top: 10, right: 254, bottom: 260 }, { left: 460 });
    expect(tab.top).toBe(268);

    const land = noOverlap(667, { top: 10, right: 222, bottom: 185 }, { left: 447 });
    expect(land.top).toBe(193);
  });

  it('폰 세로(412 px)와 가로 폰(863 px): 각각 알맞은 자리에 겹침 없이 들어간다', () => {
    const phone = noOverlap(412, { top: 10, right: 216, bottom: 240 }, { left: 296 });
    expect(phone.top).toBe(248);
    expect(phone.width).toBe(388);

    const wideLand = noOverlap(863, { top: 10, right: 222, bottom: 185 }, { left: 643 });
    expect(wideLand.top).toBe(10);
    expect(wideLand.width).toBe(395);
  });
});

describe('가로 폰 나침반', () => {
  it('오른쪽 아래 높이 보기·사진 대신 도구 모음 왼쪽에 둔다', () => {
    const tide = { left: 10, top: 10, right: 222, bottom: 170 };
    const tools = { left: 703, top: 10, right: 853, bottom: 164 };
    const p = landscapeCompassPosition(863, 360, tide, tools, 58)!;
    expect(p).toEqual({ left: 637, top: 10 });
    expect(p.left).toBeGreaterThan(tide.right);
    expect(p.left + 58).toBeLessThan(tools.left);
    expect(p.top + 58).toBeLessThan(186); // 높이 보기의 기존 윗변
    const m = computeMsgsLayout(863, tide, tools, { ...p, right: p.left+58, bottom: p.top+58 });
    expect(863/2 + m.width/2).toBeLessThan(p.left);
    expect(landscapeCompassPosition(412, 839, tide, tools, 46)).toBeNull();
    expect(landscapeCompassPosition(1280, 720, tide, tools, 46)).toBeNull();
  });
});

/* ===== 작은 해도(#miniMap, 구상 08 M-1)와 겹치지 않기 ===== */

describe('알림·경고(#msgs) 자리: 작은 해도가 있을 때', () => {
  const box = (right: number, top: number, size: number) => ({ left: right - size, top, right, bottom: top + size });

  it('작은 해도가 없으면(null) 예전과 똑같이 계산한다', () => {
    const cases: Array<[number, { top: number; right: number; bottom: number }, { left: number }]> = [
      [1280, { top: 10, right: 254, bottom: 260 }, { left: 1054 }],
      [680, { top: 10, right: 254, bottom: 260 }, { left: 460 }],
      [667, { top: 10, right: 222, bottom: 185 }, { left: 447 }],
      [412, { top: 10, right: 216, bottom: 240 }, { left: 296 }],
      [863, { top: 10, right: 222, bottom: 185 }, { left: 643 }],
    ];
    for (const [w, tide, tools] of cases) expect(computeMsgsLayout(w, tide, tools, null)).toEqual(computeMsgsLayout(w, tide, tools));
  });

  it('컴퓨터(1280 px): 작은 해도(160 px)가 있어도 위쪽 가운데, 너비 460 그대로', () => {
    const r = computeMsgsLayout(1280, { top: 10, right: 254, bottom: 260 }, { left: 1054 }, box(1270, 64, 160));
    expect(r).toEqual({ top: 10, width: 460 });
  });

  it('가로 폰(863 px, 작은 해도 104 px): 예전 자리 그대로', () => {
    const r = computeMsgsLayout(863, { top: 10, right: 222, bottom: 185 }, { left: 643 }, box(853, 64, 104));
    expect(r).toEqual({ top: 10, width: 395 });
  });

  it('폰 세로(412 px): 물때 카드 아래 띠가 작은 해도와 겹치면 작은 해도 바로 아래(8 px)로 내려간다', () => {
    // 물때 카드 아래 끝 200 → 예전 자리는 208인데, 작은 해도(위 118, 아래 218)와 가로로 겹친다
    const tide = { top: 10, right: 216, bottom: 200 };
    const tools = { left: 302 };
    expect(computeMsgsLayout(412, tide, tools).top).toBe(208);
    const r = computeMsgsLayout(412, tide, tools, { left: 302, top: 118, right: 402, bottom: 218 });
    expect(r.top).toBe(226);
    expect(r.width).toBe(388);
  });

  it('글자 크게(물때 카드 아래 끝 228): 이미 작은 해도 아래라서 자리가 그대로', () => {
    const r = computeMsgsLayout(412, { top: 10, right: 216, bottom: 228 }, { left: 302 }, { left: 302, top: 118, right: 402, bottom: 218 });
    expect(r.top).toBe(236);
  });

  it('작은 해도와 가로로 겹치지 않는 폭이면 내려가지 않는다', () => {
    // 좁은 띠(폭 200)가 왼쪽에만 있을 수는 없지만(가운데 정렬), 계산식은 가로 겹침을 따로 본다
    const tide = { top: 10, right: 100, bottom: 100 };
    const r = computeMsgsLayout(300, tide, { left: 200 }, { left: 290, top: 20, right: 300, bottom: 200 });
    expect(r.top).toBe(108); // 띠는 [50, 250]이고 작은 해도는 [290, 300]이라 겹치지 않음
  });

  it('중간 너비(667·680 px)에서도 작은 해도와 겹치지 않거나, 겹치면 그 아래', () => {
    const tab = computeMsgsLayout(680, { top: 10, right: 254, bottom: 260 }, { left: 460 }, box(670, 64, 160));
    expect(tab.top).toBe(268); // 작은 해도 아래 끝 224 + 8 = 232 < 268
    const land = computeMsgsLayout(667, { top: 10, right: 222, bottom: 185 }, { left: 447 }, box(657, 64, 104));
    expect(land.top).toBe(193); // 작은 해도 아래 끝 168 + 8 = 176 < 193
  });

  /** 실제 화면의 단추 줄·작은 해도 자리를 흉내 낸 값(CSS와 같은 수치) */
  function geometry(w: number, miniSize: number, tideBottom: number, cardBtn: boolean) {
    const right = w - 10;
    const twoByTwo = w <= 560;
    const btns = cardBtn ? 4 : 3;
    const toolsLeft = twoByTwo ? right - 100 : right - (btns * 46 + (btns - 1) * 8);
    const toolsBottom = twoByTwo ? 110 : 56;
    const mini = { left: right - miniSize, top: toolsBottom + 8, right, bottom: toolsBottom + 8 + miniSize };
    const tideRight = (twoByTwo ? 206 : 244) + 10;
    return { tide: { top: 10, right: tideRight, bottom: tideBottom }, tools: { left: toolsLeft }, mini };
  }

  it('너비 320~1920 px, 물때 카드 높이와 작은 해도 크기를 바꿔 보아도 작은 해도·물때 카드·단추와 겹치지 않는다', () => {
    const bad: string[] = [];
    for (let w = 320; w <= 1920; w += 3) {
      for (const miniSize of [100, 104, 160]) {
        for (const tideBottom of [185, 200, 228, 240, 260]) {
          for (const cardBtn of [false, true]) {
            const g = geometry(w, miniSize, tideBottom, cardBtn);
            const r = computeMsgsLayout(w, g.tide, g.tools, g.mini);
            const left = w / 2 - r.width / 2;
            const right = w / 2 + r.width / 2;
            const tag = `w=${w} mini=${miniSize} tide=${tideBottom} card=${cardBtn} → ${JSON.stringify(r)}`;
            // 물때 카드: 아래로 내렸거나 가로로 떨어져 있다
            if (!(r.top >= g.tide.bottom + 8 || left >= g.tide.right)) bad.push(`카드 ${tag}`);
            // 오른쪽 위 단추: 가로로 떨어져 있거나(위쪽 가운데), 단추 줄 아래다
            if (!(right <= g.tools.left || r.top >= g.mini.top - 8)) bad.push(`단추 ${tag}`);
            // 작은 해도: 가로로 떨어져 있거나 그 아래 8 px 이상이다
            if (!(right <= g.mini.left || left >= g.mini.right || r.top >= g.mini.bottom + 8)) bad.push(`작은 해도 ${tag}`);
            // 띠가 화면 밖으로 나가지 않는다
            if (left < 0 || right > w) bad.push(`화면 밖 ${tag}`);
          }
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(bad).toHaveLength(0);
  });
});
/* 먹빛 뱃길 M-6: 관측창의 실제 자리 계산. 물때판의 높이/띠를 하드코딩하지 않는다. */
describe('먹도 관측창과 물때판·조작의 겹침 방지', () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({left,top,right,bottom});
  const assertLayout = (w:number,h:number,tide:Box,blocks:Box[])=>{
    const r=computeObservationLayout(w,h,tide,blocks);
    expect(r.left).toBeGreaterThanOrEqual(8);
    expect(r.top).toBeGreaterThanOrEqual(8);
    expect(r.left+r.width).toBeLessThanOrEqual(w-8);
    expect(r.top+r.maxHeight).toBeLessThanOrEqual(h-8);
    expect(r.width).toBeGreaterThanOrEqual(144);
    expect(r.maxHeight).toBeGreaterThanOrEqual(170);
    for(const b of [tide,...blocks]) {
      expect(r.left+r.width<=b.left || r.left>=b.right || r.top+r.maxHeight<=b.top || r.top>=b.bottom).toBe(true);
    }
    return r;
  };
  it('컴퓨터 화면: 띠가 나타나 물때 카드가 높아져도 그림과 단추는 그 아래에 놓인다',()=>{
    const tide=box(10,10,254,258);
    const r=assertLayout(1280,720,tide,[box(980,10,1270,56),box(410,10,870,74),box(620,650,960,705),box(1120,480,1266,704)]);
    expect(r.left).toBe(10); expect(r.top).toBeGreaterThanOrEqual(tide.bottom+8);
  });
  it('폰 세로: 띠, 해도, 안내문, 조이스틱과 모두 겹치지 않는다',()=>{
    const tide=box(10,10,216,240);
    const r=assertLayout(412,839,tide,[box(296,10,402,112),box(302,120,402,220),box(12,248,400,317),box(14,673,164,823),box(250,593,398,823)]);
    expect(r.left).toBe(10); expect(r.top).toBeGreaterThanOrEqual(325);
  });
  it('폰 가로: 물때 카드와 스틱 사이에 고정하지 않고 옆 빈 공간을 쓴다',()=>{
    const tide=box(10,10,222,166);
    const r=assertLayout(863,360,tide,[box(701,10,853,106),box(230,10,640,86),box(14,220,138,344),box(148,170,206,344),box(615,185,849,344)]);
    expect(r.left).toBeGreaterThanOrEqual(tide.right+8);
  });
});
