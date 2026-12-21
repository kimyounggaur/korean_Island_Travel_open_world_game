import { describe, expect, it } from 'vitest';
import {
  checkCoordinates,
  checkDates,
  checkHosts,
  checkSecrets,
  checkSize,
  checkTestHook,
  checkTrackingCode,
  findHosts,
  formatBytes,
  hasFailure,
  runAudit,
  sizeReport,
  SIZE_LIMIT_BYTES,
  type AuditFile,
} from './audit';

const file = (path: string, text: string | null, bytes?: number): AuditFile => ({
  path,
  text,
  bytes: bytes ?? (text ?? '').length,
  gzipBytes: Math.ceil((bytes ?? (text ?? '').length) / 3),
});

const CLEAN: AuditFile[] = [
  file('index.html', '<link href="https://fonts.googleapis.com/css2?family=Do+Hyeon" rel="stylesheet"><link href="https://fonts.gstatic.com" rel="preconnect">'),
  file('assets/app.js', 'const a=1;const ns="http://www.w3.org/2000/svg";console.log(a,ns,12.5,35.5,126)'),
  file('terrain/ijak.json', '{"size":2500,"n":512,"scale":0.25,"seaLevel":0}'),
  file('terrain/ijak.u16', null, 524288),
];

describe('배포 파일 점검(audit)', () => {
  it('깨끗한 배포 파일은 모두 통과한다', () => {
    const fs = runAudit(CLEAN, [{ name: 'DATA_GO_KR_KEY', value: 'abcdef123456' }]);
    expect(hasFailure(fs)).toBe(false);
    expect(fs.filter((f) => f.level === 'warn')).toEqual([]);
  });

  describe('시험 통로(규칙 23)', () => {
    it('__iiv가 들어 있으면 어느 파일인지 알린다', () => {
      const f = checkTestHook([...CLEAN, file('assets/x.js', 'window.__iiv={ready:true}')]);
      expect(f.level).toBe('fail');
      expect(f.message).toContain('assets/x.js');
    });
    it('없으면 통과', () => expect(checkTestHook(CLEAN).level).toBe('ok'));
  });

  describe('비밀값(규칙 7)', () => {
    it('인증키 값이 배포 파일에 있으면 실패하고, 값 자체는 알리지 않는다', () => {
      const key = 'SECRETKEY-9f8e7d6c';
      const f = checkSecrets([...CLEAN, file('assets/y.js', `fetch("?serviceKey=${key}")`)], [{ name: 'DATA_GO_KR_KEY', value: key }]);
      expect(f.level).toBe('fail');
      expect(f.message).toContain('DATA_GO_KR_KEY');
      expect(f.message).toContain('assets/y.js');
      expect(f.message).not.toContain(key);
    });
    it('주소 인코딩된 모양과 디코딩된 모양으로 들어가도 찾는다', () => {
      const key = 'ab/cd+ef==';
      const f = checkSecrets([file('a.js', `x="${encodeURIComponent(key)}"`)], [{ name: 'DATA_GO_KR_KEY', value: key }]);
      expect(f.level).toBe('fail');
      const fDec = checkSecrets([file('a.js', `x="${key}"`)], [{ name: 'DATA_GO_KR_KEY', value: encodeURIComponent(key) }]);
      expect(fDec.level).toBe('fail');
    });
    it('값이 비어 있으면(아직 키를 안 넣음) 건너뛴다', () => {
      const f = checkSecrets(CLEAN, [{ name: 'DATA_GO_KR_KEY', value: '' }]);
      expect(f.level).toBe('ok');
      expect(f.message).toContain('건너뜀');
    });
    it('값이 너무 짧으면 우연히 겹치므로 찾지 않는다', () => {
      const f = checkSecrets(CLEAN, [{ name: 'X', value: '12' }]);
      expect(f.message).toContain('건너뜀');
    });
    it('값이 배포 파일에 없으면 통과', () => {
      const f = checkSecrets(CLEAN, [{ name: 'TIDE_LAT', value: '37.123456' }]);
      expect(f.level).toBe('ok');
      expect(f.message).toContain('TIDE_LAT');
      expect(f.message).not.toContain('37.123456');
    });
  });

  describe('실제 좌표(규칙 10)', () => {
    it('위도·경도 짝이 코드에 있으면 실패', () => {
      expect(checkCoordinates([file('a.js', 'const p=[37.12345,126.12345]')]).level).toBe('fail');
      expect(checkCoordinates([file('a.js', 'center:{lon:126.123456,lat:37.123456}')]).level).toBe('fail');
      expect(checkCoordinates([file('a.js', '{"mapy":"37.12345","mapx":"126.12345"}')]).level).toBe('fail');
      expect(checkCoordinates([file('a.js', '{"latitude":37.12345,"longitude":126.12345}')]).level).toBe('fail');
      expect(checkCoordinates([file('a.js', '{"lat":37.4981,"lon":130.9057}')]).level).toBe('fail');
    });
    it('자료 파일과 JS 인라인 좌표 키에는 하나만 있어도 실패', () => {
      expect(checkCoordinates([file('data.json', '{"lat":37.12345}')]).level).toBe('fail');
      expect(checkCoordinates([file('data.json', '{"lon":126.98765}')]).level).toBe('fail');
      expect(checkCoordinates([file('a.js', '{"lat":37.12345}')]).level).toBe('fail');
    });
    it('코드 안의 평범한 소수(35.5, 126, 12.5)와 게임 m 값은 오탐하지 않는다', () => {
      expect(checkCoordinates(CLEAN).level).toBe('ok');
      expect(checkCoordinates([file('p.json', '{"x":-1234.5,"z":36.25,"h":127.8}')]).level).toBe('ok');
    });
  });

  describe('실제 날짜(규칙 10)', () => {
    it('연-월-일 모양은 실패', () => {
      expect(checkDates([file('a.json', '{"start":"2027-04-01"}')]).level).toBe('fail');
      expect(checkDates([file('a.js', 'x="2027-04-01T00:00:00+09:00"')]).level).toBe('fail');
      expect(checkDates([file('a.js', 'x="2026-12-21T00:00:00Z"')]).level).toBe('fail');
      expect(checkDates([file('a.js', 'x="date_2026-12-21"')]).level).toBe('fail');
      expect(checkDates([file('a.js', 'x="2026.12.03"')]).level).toBe('fail');
      expect(checkDates([file('a.js', 'x="2026년 12월 3일"')]).level).toBe('fail');
    });
    it('자료 파일과 JS 인라인 날짜 키의 붙여 쓴 날짜(20270401)는 실패', () => {
      expect(checkDates([file('t.json', '{"start":20270401}')]).level).toBe('fail');
      expect(checkDates([file('a.js', '{"reqDate":"20270401"}')]).level).toBe('fail');
    });
    it('연·월만 쓴 자료 기준일은 허용한다', () => {
      expect(checkDates([file('i.json', '{"asOf":"2026년 12월"}')]).level).toBe('ok');
    });
    it('코드 안의 큰 숫자는 오탐하지 않는다', () => {
      expect(checkDates([file('a.js', 'const m=20270401;')]).level).toBe('ok'); // 코드(js)에서는 붙여 쓴 숫자를 날짜로 보지 않는다
      expect(checkDates([file('t.json', '{"v":1202704010}')]).level).toBe('ok');
    });
  });

  describe('서버 주소(규칙 11)', () => {
    it('글꼴 서버와 SVG 이름 공간은 허용한다', () => {
      const fs = checkHosts(CLEAN);
      expect(fs.some((f) => f.level !== 'ok')).toBe(false);
      expect([...findHosts(CLEAN).keys()].filter((k) => !k.includes('/')).sort()).toEqual(['fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org']);
    });
    it('광고·추적 서버는 대소문자 경로와 무관하게 실패하고, 정상 경로 /analytics.json은 오탐하지 않는다', () => {
      const fs = checkHosts([...CLEAN, file('index.html', '<script src="https://www.googletagmanager.com/gtag/js"></script>')]);
      expect(fs.some((f) => f.level === 'fail' && f.message.includes('googletagmanager'))).toBe(true);
      const fb = checkHosts([...CLEAN, file('a.js', 'fetch("https://facebook.com/TR?id=1")')]);
      expect(fb.some((f) => f.level === 'fail' && f.message.includes('facebook.com/tr'))).toBe(true);
      const okPath = checkHosts([...CLEAN, file('a.js', 'fetch("https://example.org/analytics.json")')]);
      expect(okPath.some((f) => f.level === 'fail')).toBe(false);
    });
    it('프로토콜을 뺀 주소도 찾는다', () => {
      const fs = checkHosts([file('a.js', 'import("//cdn.example.org/x.js")')]);
      expect(fs.some((f) => f.level === 'warn' && f.message.includes('cdn.example.org'))).toBe(true);
    });
    it('코드 주석의 //는 주소로 세지 않는다', () => {
      expect([...findHosts([file('a.js', 'a(); // see foo.bar for details')]).keys()]).toEqual([]);
    });
    it('처음 보는 서버는 경고만 한다(예: 관광공사 사진 서버)', () => {
      const fs = checkHosts([...CLEAN, file('data/islands.json', '{"photo":"https://tong.visitkorea.or.kr/cms/a.jpg"}')]);
      expect(fs.some((f) => f.level === 'warn' && f.message.includes('tong.visitkorea.or.kr'))).toBe(true);
      expect(fs.some((f) => f.level === 'fail')).toBe(false);
    });
  });

  describe('추적 코드(규칙 7·11)', () => {
    it('쿠키·sendBeacon·분석 도구 호출은 실패', () => {
      expect(checkTrackingCode([file('a.js', 'document.cookie="a=1"')])[0].level).toBe('fail');
      expect(checkTrackingCode([file('a.js', 'navigator.sendBeacon("/x")')])[0].level).toBe('fail');
      expect(checkTrackingCode([file('a.js', 'gtag("event","x")')])[0].level).toBe('fail');
    });
    it('공공데이터 API를 부르는 코드나 serviceKey 모양은 실패', () => {
      expect(checkTrackingCode([file('a.js', 'fetch("https://apis.data.go.kr/x?serviceKey=abc")')])[1].level).toBe('fail');
      expect(checkTrackingCode([file('a.js', 'u.searchParams.set("serviceKey", k)')])[1].level).toBe('fail');
    });
    it('깨끗하면 통과', () => expect(checkTrackingCode(CLEAN).every((f) => f.level === 'ok')).toBe(true));
  });

  describe('크기(규칙 24)', () => {
    it('합계와 큰 순 목록을 만든다', () => {
      const r = sizeReport(CLEAN);
      expect(r.totalBytes).toBe(CLEAN.reduce((s, f) => s + f.bytes, 0));
      expect(r.files[0].path).toBe('terrain/ijak.u16');
    });
    it('8 MB를 넘으면 경고한다', () => {
      expect(checkSize(CLEAN).level).toBe('ok');
      expect(checkSize([...CLEAN, file('big.u16', null, SIZE_LIMIT_BYTES)]).level).toBe('warn');
    });
    it('바이트를 읽기 쉽게 적는다', () => {
      expect(formatBytes(512)).toBe('512 B');
      expect(formatBytes(2048)).toBe('2.0 KB');
      expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
    });
  });
});
