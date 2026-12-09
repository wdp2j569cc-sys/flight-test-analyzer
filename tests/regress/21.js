'use strict';
/* 회귀 사례 21 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '21', title: "21 발표 자료 PowerPoint (.pptx) 구조",
  async run(T) {
    const { makeFlight, toCsv, b64, URL, is, browser } = T;
    let r;
    {
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL);
      const b64 = await page.evaluate(async () => {
        const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.getContext('2d').fillRect(10, 10, 50, 30);
        const src = c.toDataURL('image/png');
        const blob = await buildPptx([{ cover: true, title: '표지 & <시험>', lines: ['한 줄'] }, { title: '그림', img: { src, w: 160, h: 90 } }, { title: '표', table: { head: ['가', '나'], rows: [['1', '2']] } },
          { title: '그림+표', img: { src, w: 160, h: 90 }, table: { head: ['항목', '값'], rows: [['a', 'b']] } },
          { title: '긴 표 \uFFFE', table: { head: ['#'], rows: Array.from({ length: 40 }, (_, i) => [String(i)]) } }], { footer: '바닥글' });
        const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s);
      });
      const buf = Buffer.from(b64, 'base64'), names = [];
      let o = buf.readUInt32LE(buf.length - 6), n = buf.readUInt16LE(buf.length - 12);       // 중앙 디렉터리
      for (let i = 0; i < n; i++) { const L = buf.readUInt16LE(o + 28), E = buf.readUInt16LE(o + 30), C = buf.readUInt16LE(o + 32); names.push(buf.slice(o + 46, o + 46 + L).toString()); o += 46 + L + E + C; }
      is('슬라이드 4장 + 긴 표 3장', names.filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x)).length, 7);
      const allXml = (() => { let p = 0, t = ''; while (p < buf.length && buf.readUInt32LE(p) === 0x04034b50) { const sz = buf.readUInt32LE(p + 18), L = buf.readUInt16LE(p + 26), E = buf.readUInt16LE(p + 28), nm = buf.slice(p + 30, p + 30 + L).toString(); if (/\.xml$/.test(nm)) t += buf.slice(p + 30 + L + E, p + 30 + L + E + sz).toString(); p += 30 + L + E + sz; } return t; })();
      is('좌표가 모두 정수 (EMU)', (allXml.match(/\b(?:x|y|cx|cy)="[0-9]+\.[0-9]/g) || []).length, 0);
      is('XML 에 쓸 수 없는 글자 없음', /\uFFFE/.test(allXml), false);
      is('그림 2장', names.filter(x => /^ppt\/media\//.test(x)).length, 2);
      is('필수 파일', ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml'].every(x => names.includes(x)), true);
      const s1 = (() => { let p = 0; while (p < buf.length) { if (buf.readUInt32LE(p) !== 0x04034b50) break; const sz = buf.readUInt32LE(p + 18), L = buf.readUInt16LE(p + 26), E = buf.readUInt16LE(p + 28), nm = buf.slice(p + 30, p + 30 + L).toString(); if (nm === 'ppt/slides/slide1.xml') return buf.slice(p + 30 + L + E, p + 30 + L + E + sz).toString(); p += 30 + L + E + sz; } return ''; })();
      is('특수문자 이스케이프', s1.includes('표지 &amp; &lt;시험&gt;'), true);
      is('JS 오류 없음 (pptx)', errs, []);
      await page.close();
    }

    // ---- 분석 도구 ----
    const toolFlight = [['flight_tool.csv', toCsv(makeFlight({ extra: true, wind: 10 }))]];
    const toolMore = { map: { tas: 'TAS_KMH', hdg: 'HDG_DEG' }, extras: ['ALT_CMD'] };
    Object.assign(T.shared, { toolFlight, toolMore });
  },
};
