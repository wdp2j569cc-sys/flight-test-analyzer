'use strict';
/* 회귀 사례 46 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '46', title: "46 그리기 안전장치: 겹친 요청 합치기 · 빠진 선 다시 그림 · 그리기 오류 뒤 탭 복구(반복 제한) · ↻ 다시 그리기 · 휠 모아 그리기 · 3D 비우기",
  async run(T) {
    const { path, makeFlight, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'g.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = {}, D = () => Object.assign({}, DIAG), drawn = d => d.querySelectorAll('.scatterlayer .trace path.js-line').length;
        showTab('ov'); await sleep(600); const div = $('#ovAlt');
        // ① 한 그림에 그리기 요청 6번을 한꺼번에 → 마지막 것으로 그려지고 중간 요청은 합쳐짐
        { const tmp = document.createElement('div'); tmp.style.width = '600px'; document.body.appendChild(tmp); const m0 = DIAG.merged;
          for (let i = 1; i <= 6; i++) drawPlot(tmp, [{ type: 'scatter', mode: 'lines', x: [0, 1, 2], y: [i, i + 1, i] }], { title: { text: 'T' + i } });
          await sleep(500); o.merge = [tmp.layout.title.text, DIAG.merged - m0 >= 3, tmp.data[0].y[0]]; Plotly.purge(tmp); document.body.removeChild(tmp); }
        // ② 선이 그려지지 않은 상태(경로 비움)를 만들고 감시 → 다시 그려 선 복구
        { const r0 = DIAG.retried; for (const e of div.querySelectorAll('.scatterlayer .trace path.js-line')) e.setAttribute('d', '');
          o.miss0 = linesMissing(div) > 0; watchDraw(div); await sleep(600); o.watch = [DIAG.retried - r0 >= 1, linesMissing(div) <= 0]; }
        // ②-1 한 자리에 모인 선(정지 구간, 길이 0)은 '빠진 선'으로 보지 않음 (v0.29 장시간 시험에서 찾은 오탐)
        { const tmp = document.createElement('div'); tmp.style.width = '600px'; document.body.appendChild(tmp);
          await Plotly.newPlot(tmp, [{ type: 'scatter', mode: 'lines', x: [0, 0, 0], y: [150, 150, 150] }], { xaxis: { range: [0, 0.16] }, yaxis: { range: [0, 160] } });
          o.still = linesMissing(tmp); Plotly.purge(tmp); document.body.removeChild(tmp); }
        // ③ 그리기 오류 → 그 그림 비우고 탭을 다시 그려 복구, 오류 기록
        { const b0 = DIAG.rebuilt; rebuildAt = [];
          await plotOp(div, 'fig', () => { throw new Error('시험용 그리기 오류'); }); await sleep(900);
          o.fail = [DIAG.rebuilt - b0, DIAG.errors.some(e => /시험용 그리기 오류/.test(e)), !!$('#ovAlt').data, linesMissing($('#ovAlt')) <= 0 && drawn($('#ovAlt')) > 0]; }
        // ④ 오류가 계속 나도 10 초에 3 번만 복구 (끝없이 다시 그리지 않음)
        { const b0 = DIAG.rebuilt; rebuildAt = [];
          for (let i = 0; i < 5; i++) { await plotOp($('#ovMap'), 'fig', () => { throw new Error('반복 오류'); }); await sleep(30); }
          await sleep(900); o.guard = DIAG.rebuilt - b0; rebuildAt = []; showTab('ov'); await sleep(600); }
        // ⑤ 도구줄 ↻ 다시 그리기
        { const old = $('#ovAlt')._fullLayout; $('#ovAlt')._tb.querySelector('[data-redraw]').click(); await sleep(900);
          o.redraw = [$('#ovAlt')._fullLayout !== old, drawn($('#ovAlt')) > 0, linesMissing($('#ovAlt')) <= 0]; }
        // ⑥ 휠을 빠르게 10 번 (기다리지 않고) → 마지막 범위로 그려지고 선 있음
        { const d = $('#ovAlt'), ax = d._fullLayout.xaxis, x = ax.range.map(ax.r2l), m = (x[0] + x[1]) / 2; let last;
          for (let i = 0; i < 10; i++) { const w = (x[1] - x[0]) * (0.9 - i * 0.07); last = [m - w / 2, m + w / 2]; Plotly.relayout(d, { 'xaxis.range[0]': ax.l2r(last[0]), 'xaxis.range[1]': ax.l2r(last[1]) }); }
          await sleep(1200); const A2 = d._fullLayout.xaxis, g = A2.range.map(A2.r2l); o.wheel = [Math.abs(g[0] - last[0]) < 2 && Math.abs(g[1] - last[1]) < 2, drawn(d) > 0, linesMissing(d) <= 0, !d._sp.busy]; }
        // ⑦ 3D(WebGL) 는 비행경로 탭을 떠나면 비움
        showTab('trk'); await sleep(1500); o.t3 = [!!$('#trk3d').data]; showTab('ov'); await sleep(300); o.t3.push(!$('#trk3d').data, $('#trk3d').querySelectorAll('canvas').length);
        // ⑧ 정보 탭에 그리기 상태
        showTab('info'); await sleep(200); o.info = /그리기 상태: 그리기 [\d,]+번/.test($('#drawDiag').textContent) && /반복 오류/.test($('#drawDiag').textContent);
        return o; }, csv);
      is('그리기 요청 6번 한꺼번에 → 마지막 그림(T6) · 중간 요청 합침', r.merge, ['T6', true, 6]);
      is('선이 빠진 상태를 감시가 찾아 다시 그림 → 선 복구', [r.miss0, ...r.watch], [true, true, true]);
      is('한 자리에 모인 선(정지 구간)은 빠진 선 아님', r.still, 0);
      is('그리기 오류 → 탭 1번 다시 그려 복구 · 오류 기록 · 선 있음', r.fail, [1, true, true, true]);
      is('오류가 5번 계속돼도 복구는 3번까지 (끝없이 다시 그리지 않음)', r.guard, 3);
      is('↻ 다시 그리기: 새로 그림 · 선 있음', r.redraw, [true, true, true]);
      is('휠 10번 빠르게 → 마지막 범위 · 선 있음 · 그리는 중 표시 남지 않음', r.wheel, [true, true, true, true]);
      is('3D 경로: 비행경로 탭에서 그리고, 떠나면 비움(WebGL 그림판 반납)', r.t3, [true, true, 0]);
      is('정보 탭에 그리기 상태·최근 오류 표시', r.info, true);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
