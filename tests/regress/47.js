'use strict';
/* 회귀 사례 47 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '47', title: "47 한 바퀴 도는 신호(기수 방위)의 0°/360° 넘나듦은 튐 아님 · 진짜 튐은 그대로 찾음",
  async run(T) {
    const { makeFlight, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), H = base.head.split(','), ih = H.indexOf('HDG_DEG');
      let j = 0; const rows = base.rows.map(([t, r]) => { const c = r.split(','); if (c[ih] !== '') { j++; c[ih] = j === 500 ? '90.0' : (j % 2 ? '359.9' : '0.1'); } return c.join(','); });
      const csv = base.head + '\n' + rows.join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'h.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const q = S.quality.rows.find(x => x.item === '신호' && x.sig === S.sig.hdg.label); return q.note; }, csv);
      is('359.9° ↔ 0.1° 를 오가는 기수 방위: 튐 1개(가운데 90° 한 점만)', (r.match(/튐 (\d+)개/) || [])[1], '1');
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
