import { describe, expect, it } from 'vitest';
import { parseEnvText, redact } from './env';

describe('.env 파싱과 비밀값 가리기', () => {
  it('뒤 공백, 따옴표 뒤 공백·주석, 따옴표 없는 인라인 주석을 올바르게 정리한다', () => {
    const parsed = parseEnvText(
      [
        '# 주석 줄',
        'DATA_GO_KR_KEY=abc123   ',
        'QUOTED_KEY="my+key=="   # trailing comment',
        "SINGLE_KEY='secret/val'   ",
        'TIDE_LAT=37.12345 # latitude',
        'HASH_INSIDE=abc#123',
        'EMPTY_VAL=   ',
      ].join('\n'),
    );
    expect(parsed).toEqual({
      DATA_GO_KR_KEY: 'abc123',
      QUOTED_KEY: 'my+key==',
      SINGLE_KEY: 'secret/val',
      TIDE_LAT: '37.12345',
      HASH_INSIDE: 'abc#123',
    });
  });

  it('serviceKey, lat, lot, lon, reqDate와 비밀값 원문·인코딩 형태를 모두 가린다', () => {
    const key = 'ab/cd+ef==';
    const url = `https://example.test/api?serviceKey=${encodeURIComponent(key)}&lat=37.12345&lot=126.12345&reqDate=20270401&lon=126.99`;
    const r = redact(url, [key, '37.12345', '126.12345']);
    expect(r).toBe('https://example.test/api?serviceKey=***&lat=***&lot=***&reqDate=***&lon=***');

    const body = `error: key=${key} encoded=${encodeURIComponent(key)} lat=37.12345`;
    const rb = redact(body, [key, '37.12345']);
    expect(rb).not.toContain(key);
    expect(rb).not.toContain(encodeURIComponent(key));
    expect(rb).not.toContain('37.12345');
  });
});
