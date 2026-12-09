'use strict';
/* 회귀 사례 20 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '20', title: "20 위성지도 받기: 메르카토르 타일 → 경위도 등간격 (시험 타일의 표시선 위치)",
  async run(T) {
    const { URL, near, is, browser } = T;
    let r;
    {
      const { tile } = require('../tiles');
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.route('https://tiles.test/**', rt => { const m = rt.request().url().match(/(\d+)\/(\d+)\/(\d+)\.png/); rt.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(+m[1], +m[2], +m[3], 127.0, 37.5) }); });
      await page.goto(URL);
      const g = await page.evaluate(async () => {
        const m = await fetchTiles({ w: 126.95, e: 127.06, s: 37.44, n: 37.56 }, 'https://tiles.test/{z}/{x}/{y}.png', 16, 1500);
        const im = new Image(); im.src = m.src; await im.decode();
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, red = [], blue = [];
        const row = Math.floor(H * 0.2), col = Math.floor(W * 0.8);
        for (let i = 0; i < W; i++) { const o = (row * W + i) * 4; if (d[o] > 180 && d[o + 1] < 90 && d[o + 2] < 90) red.push(i); }
        for (let j = 0; j < H; j++) { const o = (j * W + col) * 4; if (d[o + 2] > 180 && d[o] < 90) blue.push(j); }
        const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
        return { lon: m.w + (avg(red) + 0.5) / W * (m.e - m.w), lat: m.n - (avg(blue) + 0.5) / H * (m.n - m.s), pxLon: (m.e - m.w) / W, pxLat: (m.n - m.s) / H, ratio: (W / H) / (((m.e - m.w) * Math.cos(37.5 * Math.PI / 180)) / (m.n - m.s)) };
      });
      near('경도 127.0 표시선 위치 (°)', g.lon, 127.0, 2 * g.pxLon);
      near('위도 37.5 표시선 위치 (°)', g.lat, 37.5, 2 * g.pxLat);
      near('가로·세로 비율 = 실제 거리 비율', g.ratio, 1, 0.01);
      is('JS 오류 없음 (지도)', errs, []);
      await page.close();
    }

  },
};
