'use strict';
/* 회귀 사례 37 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '37', title: "37 휠 확대·축소: 시간 그래프는 시간축만 (세로축이 같이 확대되어 선이 사라지던 문제) + 그리는 중 들어온 범위도 다시 그림",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
      await pg.evaluate(async () => { (localStorage.clear(), VAULT._testClear()); $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
      const yr = id => pg.evaluate(id => { const L = $(id)._fullLayout; return { x: L.xaxis.range.map(String), y: Object.keys(L).filter(k => /^yaxis\d*$/.test(k)).map(k => L[k].range.map(v => +(+v).toFixed(3))), fixed: Object.keys(L).filter(k => /^yaxis\d*$/.test(k)).every(k => L[k].fixedrange) }; }, id);
      for (const [tab, id] of [['ts', '#tsPlot'], ['ov', '#ovAlt'], ['evt', '#evtTs'], ['info', '#modeGantt']]) {
        await pg.evaluate(t => { setView(null); showTab(t); }, tab); await pg.waitForTimeout(900);
        await pg.$eval(id, e => e.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(300);
        const b0 = await yr(id), box = await pg.$eval(id, e => { const qs = [...e.querySelectorAll('.nsewdrag')].map(x => x.getBoundingClientRect()).filter(q => q.y > 0 && q.y + q.height < innerHeight); const q = qs[qs.length >> 1]; return { x: q.x + q.width * 0.4, y: q.y + q.height * 0.3 }; });
        await pg.mouse.move(box.x, box.y); for (let i = 0; i < 5; i++) { await pg.mouse.wheel(0, -200); await pg.waitForTimeout(60); }
        await pg.waitForTimeout(900);
        const b1 = await yr(id);
        is(`${id}: 휠 → 시간축만 바뀜 (세로축 고정)`, [b0.fixed, JSON.stringify(b1.x) !== JSON.stringify(b0.x), id !== '#modeGantt' ? true : JSON.stringify(b1.y) === JSON.stringify(b0.y)], [true, true, true]);
      }
      // 그리는 중에 연달아 들어온 범위: 마지막 범위의 자료가 그려짐
      const r = await pg.evaluate(async () => { setView(null); showTab('ts'); await sleep(600); const d = $('#tsPlot'), t0 = S.grid.t[0];
        d.emit('plotly_relayout', { 'xaxis.range[0]': tx(t0 + 100), 'xaxis.range[1]': tx(t0 + 110) });
        d.emit('plotly_relayout', { 'xaxis.range[0]': tx(t0 + 50), 'xaxis.range[1]': tx(t0 + 400) });
        await sleep(800); const xs = d.data.filter(t => t.xaxis !== 'x2' && t.x && t.x.length).map(t => [fromTx(t.x[0]) - t0, fromTx(t.x[t.x.length - 1]) - t0]);
        return [Math.max(...xs.map(x => x[0])), Math.min(...xs.map(x => x[1]))]; });
      is('그리는 중 들어온 범위(50~400 s)로 다시 그림', r[0] <= 51 && r[1] >= 399, true);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
