'use strict';
/* 회귀 사례 42 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '42', title: "42 접지점 분산 · 자료 끊김·데이터링크 (모드 분석 탭은 v0.31 에서 지움)",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
      // 연료 100 − t/100 (36 /h), 수신 세기 −40 − 북쪽거리/200, 200~205 s GPS 끊김
      const y = t => (t <= 60 ? 0 : t <= 80 ? (t - 60) ** 2 : t <= 400 ? 400 + 40 * (t - 80) : 400 + 40 * 320 + 40 * Math.min(t - 400, 20) - Math.min(t - 400, 20) ** 2);
      const csv = 'SYS_MODE,FUEL_QTY_KG,LINK_RSSI_DBM,' + base.head + '\n' + base.rows.map(([t, r], j) => { const c = r.split(','); if (t > 200 && t < 205) c[1] = c[2] = c[3] = c[4] = '';
        return (j % 25 === 0 ? sysAt(t) : '') + ',' + (j % 50 === 0 ? (100 - t / 100).toFixed(4) : '') + ',' + (j % 10 === 0 ? (-40 - y(t) / 200).toFixed(2) : '') + ',' + c.join(','); }).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const o = { map: [!!S.sig.sysmode, !!S.sig.fuel, !!S.sig.rssi] };
        showTab('evt'); await sleep(500);
        const D = tdDispersion(); o.td = [D.pts.length, Math.round(D.pts[0].along), Math.abs(D.pts[0].cross) < 1, D.pts[0].inside, +D.inPct.toFixed(0), !!$('#tdTable'), $('#tdPlot').data.length];
        // v0.82.4 (기술 부채 §31 안 1): 상자 크기 0 → 판정 줄 · 분산 표 · 분산 그림 · 착륙 그림이 모두 '상자 없음' 으로 같게 (전에는 표가 0 % 안 · 밖)
        { const vr = () => verdictRows().find(q => /^접지점/.test(q.item)), box = () => ($('#tdPlot').layout.shapes || []).filter(s => s.type === 'rect').length;
          o.box = [vr().st, box()]; const bl0 = S.cfg.tdBoxAlong; S.cfg.tdBoxAlong = 0; renderTdDisp(); await sleep(400); const D0 = tdDispersion();
          o.box.push(vr().st, vr().lim, D0.pts[0].inside, isNaN(D0.inPct), /목표 상자 없음/.test($('#tdBox').textContent), box());
          S.cfg.tdBoxAlong = bl0; renderTdDisp(); await sleep(400); o.box.push(vr().st, box()); }
        showTab('info'); await sleep(500);
        const L = linkGaps(); const g = L.gaps.find(x => x.k === 'lat');
        o.gcs = L.G.by; o.gap = g ? [+g.dur.toFixed(1), +g.dist.toFixed(1), g.air] : null;
        o.lkPlot = $('#lkPlot').data.map(t => t.name);
        o.rep = [/접지점 분산/.test(tdReportHtml()), typeof modeReportHtml, typeof maCompute, !!$('#tab-mode'), !!$('#tabs [data-tab=mode]')];
        return o; }, [csv, RUNWAYS]);
      is('연료·수신 세기·체계모드 열 자동 판단', r.map, [true, true, true]);
      is('접지점 분산: 1회, 시단 300 m, 중심선 0, 목표 상자 안 100 %, 표·그림', r.td, [1, 300, true, true, 100, true, 1]);
      is('v0.82.4: 상자 크기 0 이면 판정 해당 없음 · 표 안/밖 없음 · 비율 없음 · 안내 · 그림 상자 없음, 되돌리면 다시 적합 · 상자', r.box, ['ok', 1, 'na', '-', null, true, true, 0, 'ok', 1]);
      is('지상국 = 첫 이륙 시작점', r.gcs, '첫 이륙 시작점');
      is('GPS 5 s 끊김: 길이 ≈ 5.2 s, 지상국 거리 5.2 km, 공중', r.gap && [Math.abs(r.gap[0] - 5.2) < 0.3, Math.abs(r.gap[1] - 5.2) < 0.1, r.gap[2]], [true, true, true]);
      is('수신 세기 대 거리 그림 + 끊김 표시', r.lkPlot, ['데이터링크 수신 세기', '자료 끊김']);
      is('보고서 접지점 분산 · 모드 분석 탭·함수 없음', r.rep, [true, 'undefined', 'undefined', false, false]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
