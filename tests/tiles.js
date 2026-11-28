'use strict';
/* 시험용 지도 타일 (PNG): 경도 127.0 에 빨간 세로줄, 위도 37.5 에 파란 가로줄, 나머지는 초록 바탕.
 * 받은 지도를 경위도 등간격으로 바꾼 뒤 이 두 줄이 제자리에 오는지 확인한다. */
const zlib = require('zlib');
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function tile(z, x, y, LON_MARK = 127.0, LAT_MARK = 37.5) {
  const n = 256 * 2 ** z, rgb = Buffer.alloc(256 * 256 * 3);
  const gx = lon => (lon + 180) / 360 * n, gy = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
  const mx = gx(LON_MARK) - x * 256, my = gy(LAT_MARK) - y * 256;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const o = (j * 256 + i) * 3;
    if (Math.abs(i + 0.5 - mx) < 1.5) { rgb[o] = 255; rgb[o + 1] = 0; rgb[o + 2] = 0; }
    else if (Math.abs(j + 0.5 - my) < 1.5) { rgb[o] = 0; rgb[o + 1] = 0; rgb[o + 2] = 255; }
    else { rgb[o] = 40; rgb[o + 1] = 110 + ((x + y) & 1) * 30; rgb[o + 2] = 60; }
  }
  return png(256, 256, rgb);
}
module.exports = { tile };
