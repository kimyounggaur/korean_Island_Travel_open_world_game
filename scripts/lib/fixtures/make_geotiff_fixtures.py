#!/usr/bin/env python3
"""GeoTIFF 시험 파일 만들기.

scripts/lib/geotiff.test.ts가 읽는 작은 파일 네 개(이 폴더의 *.tif)를 만든다.
TypeScript 읽기 코드와 따로(파이썬으로) 쓴 쓰기 코드라서, 두 쪽이 같은 값을 내면 서로 맞다는 뜻이다.
--verify를 주면 만든 파일을 libtiff 기반 도구(Pillow, OpenCV)와 tifffile로도 읽어, 파일마다 둘 이상이 같은 값으로 읽는지 검사한다.
위치 값은 일부러 한국과 상관없는 가상의 값이다(AGENT_RULES 10: 실제 좌표를 저장소에 두지 않는다).

쓰는 법(저장소 맨 위 폴더에서):
  python3 -I scripts/lib/fixtures/make_geotiff_fixtures.py scripts/lib/fixtures --verify

시험이 기대하는 값(geotiff.test.ts에도 같은 식이 있다):
  f32-tiled-deflate-pred3-le.tif   (i, j) → (3i − 5j)/8 + ((i XOR j) AND 7)/16          100×70, 조각 32×32
  i16-strips-deflate-pred2-be.tif  (i, j) → ((37i + 91j) mod 2001) − 1000, (i+j) mod 29 = 0이면 −32768(값 없음)   90×50, 16줄씩
  f64-bigtiff-strips-le.tif        (i, j) → i/4 + j/8                                    33×21, 8줄씩, 압축 없음
  u16-tiled-deflate-pred2-le.tif   (i, j) → (937i + 61j) mod 65536                        70×40, 조각 16×16, 위치 맞춤 없음(32768 넘는 값과 되감김이 섞임)
"""
import struct
import sys
import zlib

import numpy as np

DOUBLE, SHORT, LONG, ASCII, LONG8 = 12, 3, 4, 2, 16


def predict_float(rows: np.ndarray, bo: str) -> bytes:
    """예측기 3(실수): 줄마다 바이트를 높은 쪽부터 층으로 쌓고, 줄 전체를 앞 바이트와의 차이로 바꾼다(libtiff fpDiff와 같은 규칙)."""
    out = bytearray()
    for r in rows:
        be = r.astype(r.dtype.newbyteorder('>')).tobytes()  # 높은 바이트부터
        bps = r.dtype.itemsize
        cols = len(r)
        planes = np.frombuffer(be, dtype=np.uint8).reshape(cols, bps).T.reshape(-1)  # 층 0 = 가장 높은 바이트
        d = planes.copy()
        d[1:] = (planes[1:].astype(np.int16) - planes[:-1].astype(np.int16)) & 0xFF
        out += d.tobytes()
    return bytes(out)


def predict_horizontal(rows: np.ndarray, bo: str) -> bytes:
    """예측기 2(가로 차이): 줄마다 앞 칸과의 차이(비트 수 만큼의 정수로 넘치면 돌아감)."""
    bits = rows.dtype.itemsize * 8
    u = rows.astype(np.dtype(f'u{rows.dtype.itemsize}'))
    d = u.copy()
    d[:, 1:] = (u[:, 1:].astype(np.int64) - u[:, :-1].astype(np.int64)) % (1 << bits)
    return d.astype(d.dtype.newbyteorder(bo)).tobytes()


def encode_chunk(arr: np.ndarray, bo: str, compression: str, predictor: int) -> bytes:
    if predictor == 3:
        raw = predict_float(arr, bo)
    elif predictor == 2:
        raw = predict_horizontal(arr, bo)
    else:
        raw = arr.astype(arr.dtype.newbyteorder(bo)).tobytes()
    return zlib.compress(raw, 6) if compression == 'deflate' else raw


def write_tiff(path, data, *, bo, big, layout, chunk, compression, predictor, sample_format, geo_tags, nodata=None, pad_value=0):
    """data: 2차원 배열(행 = 줄). layout 'tile'이면 chunk = (너비, 높이), 'strip'이면 chunk = 줄 수."""
    h, w = data.shape
    bits = data.dtype.itemsize * 8
    p = lambda fmt, *v: struct.pack(bo + fmt, *v)  # noqa: E731
    buf = bytearray(b'II' if bo == '<' else b'MM')
    if big:
        buf += p('HHHQ', 43, 8, 0, 0)  # 확인 번호 43, 위치 크기 8, 0, 처음 쪽 위치(나중에 채움, 8바이트)
        first_ifd_at = 8
    else:
        buf += p('HI', 42, 0)
        first_ifd_at = 4
    offsets, counts = [], []
    if layout == 'tile':
        tw, th = chunk
        for ty in range(0, h, th):
            for tx in range(0, w, tw):
                t = np.full((th, tw), pad_value, dtype=data.dtype)
                piece = data[ty:ty + th, tx:tx + tw]
                t[:piece.shape[0], :piece.shape[1]] = piece
                enc = encode_chunk(t, bo, compression, predictor)
                offsets.append(len(buf)); counts.append(len(enc)); buf += enc
    else:
        for sy in range(0, h, chunk):
            enc = encode_chunk(data[sy:sy + chunk], bo, compression, predictor)
            offsets.append(len(buf)); counts.append(len(enc)); buf += enc

    entries = []  # (태그, 형식, 개수, 값 바이트)

    def add(tag, typ, vals, raw=None):
        if raw is None:
            fmt = {SHORT: 'H', LONG: 'I', LONG8: 'Q', DOUBLE: 'd'}[typ]
            raw = b''.join(p(fmt, v) for v in vals)
            cnt = len(vals)
        else:
            cnt = len(raw)
        entries.append((tag, typ, cnt, raw))

    long_t = LONG8 if big else LONG
    add(256, LONG, [w]); add(257, LONG, [h])
    add(258, SHORT, [bits]); add(259, SHORT, [8 if compression == 'deflate' else 1]); add(262, SHORT, [1])
    add(277, SHORT, [1]); add(284, SHORT, [1])
    if predictor != 1:
        add(317, SHORT, [predictor])
    if layout == 'tile':
        add(322, LONG, [chunk[0]]); add(323, LONG, [chunk[1]])
        add(324, long_t, offsets); add(325, long_t, counts)
    else:
        add(273, long_t, offsets); add(278, LONG, [chunk]); add(279, long_t, counts)
    add(339, SHORT, [sample_format])
    for tag, typ, vals in geo_tags:
        add(tag, typ, vals)
    if nodata is not None:
        add(42113, ASCII, None, raw=nodata.encode('ascii') + b'\0')
    entries.sort(key=lambda e: e[0])

    inline = 8 if big else 4
    out_of_line = bytearray()
    rows_bytes = []
    ool_base = len(buf)  # 줄 바깥 값은 데이터 뒤에 둔다. 위치는 IFD 크기를 알아야 해서 두 번에 나누어 계산하지 않고, 바깥 값을 먼저 이어 붙인다.
    for tag, typ, cnt, raw in entries:
        if len(raw) <= inline:
            rows_bytes.append((tag, typ, cnt, raw.ljust(inline, b'\0')))
        else:
            while (ool_base + len(out_of_line)) % 8:
                out_of_line += b'\0'
            at = ool_base + len(out_of_line)
            out_of_line += raw
            rows_bytes.append((tag, typ, cnt, struct.pack(bo + ('Q' if big else 'I'), at)))
    buf += out_of_line
    while len(buf) % 8:
        buf += b'\0'
    ifd_at = len(buf)
    if big:
        buf += p('Q', len(rows_bytes))
        for tag, typ, cnt, val in rows_bytes:
            buf += p('HHQ', tag, typ, cnt) + val
        buf += p('Q', 0)
        buf[first_ifd_at:first_ifd_at + 8] = p('Q', ifd_at)
    else:
        buf += p('H', len(rows_bytes))
        for tag, typ, cnt, val in rows_bytes:
            buf += p('HHI', tag, typ, cnt) + val
        buf += p('I', 0)
        buf[first_ifd_at:first_ifd_at + 4] = p('I', ifd_at)
    with open(path, 'wb') as f:
        f.write(buf)


def geo_keys(model, raster, extra):
    keys = [(1024, 0, 1, model), (1025, 0, 1, raster)] + extra
    flat = [1, 1, 0, len(keys)]
    for k in keys:
        flat += list(k)
    return (34735, SHORT, flat)


def expected():
    f32 = np.zeros((70, 100), dtype=np.float32)
    for j in range(70):
        for i in range(100):
            f32[j, i] = (3 * i - 5 * j) / 8 + ((i ^ j) & 7) / 16
    i16 = np.zeros((50, 90), dtype=np.int16)
    for j in range(50):
        for i in range(90):
            i16[j, i] = -32768 if (i + j) % 29 == 0 else ((37 * i + 91 * j) % 2001) - 1000
    f64 = np.zeros((21, 33), dtype=np.float64)
    for j in range(21):
        for i in range(33):
            f64[j, i] = i / 4 + j / 8
    u16 = np.zeros((40, 70), dtype=np.uint16)
    for j in range(40):
        for i in range(70):
            u16[j, i] = (937 * i + 61 * j) % 65536
    return f32, i16, f64, u16


def main():
    out = sys.argv[1]
    verify = '--verify' in sys.argv
    f32, i16, f64, u16 = expected()
    make = {
        'f32-tiled-deflate-pred3-le.tif': (f32, dict(bo='<', big=False, layout='tile', chunk=(32, 32), compression='deflate', predictor=3, sample_format=3,
            geo_tags=[(33550, DOUBLE, [0.01, 0.01, 0.0]), (33922, DOUBLE, [0.0, 0.0, 0.0, 20.5, 10.25, 0.0]), geo_keys(2, 2, [(2048, 0, 1, 4326)])], pad_value=7777.5)),
        'i16-strips-deflate-pred2-be.tif': (i16, dict(bo='>', big=False, layout='strip', chunk=16, compression='deflate', predictor=2, sample_format=2,
            geo_tags=[(33550, DOUBLE, [0.5, 0.5, 0.0]), (33922, DOUBLE, [0.0, 0.0, 0.0, 100.0, 50.0, 0.0]), geo_keys(1, 1, [(3072, 0, 1, 3857)])], nodata='-32768')),
        'f64-bigtiff-strips-le.tif': (f64, dict(bo='<', big=True, layout='strip', chunk=8, compression='none', predictor=1, sample_format=3,
            geo_tags=[(34264, DOUBLE, [0.25, 0, 0, 300.0, 0, -0.25, 0, 400.0, 0, 0, 0, 0, 0, 0, 0, 1]), geo_keys(1, 1, [(3072, 0, 1, 3857)])])),
        'u16-tiled-deflate-pred2-le.tif': (u16, dict(bo='<', big=False, layout='tile', chunk=(16, 16), compression='deflate', predictor=2, sample_format=1, geo_tags=[], pad_value=65535)),
    }
    for name, (data, kw) in make.items():
        write_tiff(f'{out}/{name}', data, **kw)
        print('만듦', name)

    if not verify:
        return
    from PIL import Image
    import cv2
    import tifffile
    Image.MAX_IMAGE_PIXELS = None
    ok = True
    for name, (data, kw) in make.items():
        path = f'{out}/{name}'
        got = {}
        try:
            got['Pillow'] = np.array(Image.open(path))
        except Exception as e:  # noqa: BLE001
            got['Pillow'] = f'읽지 못함({type(e).__name__})'
        try:
            got['OpenCV'] = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        except Exception as e:  # noqa: BLE001
            got['OpenCV'] = f'읽지 못함({type(e).__name__})'
        try:
            got['tifffile'] = tifffile.imread(path)
        except Exception as e:  # noqa: BLE001
            got['tifffile'] = f'읽지 못함({type(e).__name__})'
        same = []
        for tool, arr in got.items():
            if isinstance(arr, str) or arr is None:
                same.append(f'{tool}: {arr}')
            else:
                same.append(f'{tool}: ' + ('같음' if arr.shape == data.shape and np.array_equal(arr.astype(data.dtype), data) else f'다름 {arr.shape} {arr.dtype}'))
        agreed = [t for t, a in got.items() if not isinstance(a, str) and a is not None and a.shape == data.shape and np.array_equal(a.astype(data.dtype), data)]
        print(name, '→', ' | '.join(same))
        if len(agreed) < 2:
            ok = False
    print('검증', '통과(파일마다 둘 이상의 도구가 같은 값으로 읽음)' if ok else '실패')
    if not ok:
        sys.exit(1)


if __name__ == '__main__':
    main()
