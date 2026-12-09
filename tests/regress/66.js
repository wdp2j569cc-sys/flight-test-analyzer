'use strict';
/* 회귀 사례 66 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '66', title: "66 v0.47: 그래프 선 색 — 검사한 8색 · 라이트/다크 같은 순서 · 9번째부터 선 모양 바꿈",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
        const cols = () => $('#tsPlot').data.filter(d => d.type === 'scatter' && d.line && d.name && !/^(이|접|착)/.test(d.name)).map(d => d.line.color);
        showTab('ts'); await sleep(400); const L = cols();
        $('#themeSeg [data-theme="dark"]').click(); await sleep(600); const D = cols();
        $('#themeSeg [data-theme="light"]').click(); await sleep(300);
        o.pal = [SERIES_COLORS.light.length, SERIES_COLORS.dark.length, MAC_COLORS === SERIES_COLORS];
        // 처음 그린 선 색 = 팔레트 앞쪽 (라이트) · 다크에서는 같은 칸의 다크 색
        o.first = [L[0], D[0], SERIES_COLORS.light.indexOf(L[0]) === SERIES_COLORS.dark.indexOf(D[0]) && SERIES_COLORS.light.indexOf(L[0]) >= 0];
        o.inPal = [L.filter(c => SERIES_COLORS.light.includes(c)).length > 3, D.filter(c => SERIES_COLORS.dark.includes(c)).length > 3, D.every(c => !SERIES_COLORS.light.includes(c) || SERIES_COLORS.dark.includes(c))];
        // 9번째 신호: 같은 색이 돌아오면 선 모양이 다름
        const div = document.createElement('div'); div.style.width = '800px'; document.body.appendChild(div);
        const T = Float64Array.from({ length: 50 }, (_, i) => i), ser = Array.from({ length: 10 }, (_, i) => ({ key: 'k' + i, panel: 1, axis: 'L1', name: 'S' + i, unit: 'm', T, Y: Float64Array.from(T, t => t + i) }));
        stackPlot(div, ser, {}); await sleep(200);
        o.lap = [ser[0].color === ser[8].color, ser[0].dash !== ser[8].dash, ser[1].color === ser[9].color, ser[1].dash !== ser[9].dash];
        div.remove(); return o; });
      is('팔레트 8색 · 라이트/다크 · Plotly 기본 순서 = 같은 팔레트', r.pal, [8, 8, true]);
      is('첫 선: 라이트/다크가 같은 칸의 색', r.first[2], true);
      is('시간 그래프 선 = 팔레트 색 · 다크에서는 다크 색', r.inPal, [true, true, true]);
      is('9 · 10번째 신호: 1 · 2번째와 같은 색이면 선 모양이 다름', r.lap, [true, true, true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
