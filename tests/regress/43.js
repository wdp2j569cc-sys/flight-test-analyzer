'use strict';
/* 회귀 사례 43 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '43', title: "43 세로축 0 부터·칸 맞춤 · 휠 확대 · 레이더 고도 함께 · 이착륙 경로(왼쪽→오른쪽)+높이 · 정풍·측풍 성분",
  async run(T) {
    const { makeFlight, X, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true, wind: 20 });
      // 풍속·풍향 열(1 Hz): 30 km/h, 090 에서 → 북쪽으로 달리는 기체에는 정풍 0, 측풍 +30 (오른쪽에서)
      const csv = 'WIND_SPD_KMH,WIND_DIR_DEG,' + base.head.replace('RAD_ALT', 'RALT_altitude') + '\n' +
        base.rows.map(([t, r], j) => (j % 50 === 0 ? '30,90' : ',') + ',' + r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'w.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const o = { map: [S.sig.radalt && S.sig.radalt.col, !!S.sig.wspd, !!S.sig.wdir] };
        showTab('ov'); await sleep(500);
        const d = $('#ovAlt'), L = d.layout, cells = a => Math.round((a.range[1] - a.range[0]) / a.dtick);
        o.ovL = S.ovAxes.L.slice();
        o.ovY = [L.yaxis.range[0], L.yaxis2.range[0], cells(L.yaxis), cells(L.yaxis2), L.yaxis.range[1] >= 450, L.yaxis2.range[1] >= 180];
        const y0 = JSON.stringify([L.yaxis.range, L.yaxis2.range]);
        await Plotly.relayout(d, { 'xaxis.range': [tx(S.grid.t[0] + 200), tx(S.grid.t[0] + 200.5)] }); await sleep(600);       // 휠로 크게 확대한 것과 같음
        o.zoom = [JSON.stringify([d.layout.yaxis.range, d.layout.yaxis2.range]) === y0, d.data.filter(t => t.x && t.x.length > 1).length >= 3];
        S.cfg.yZero = false; renderOverview(); await sleep(400);
        o.off = [$('#ovAlt').layout.yaxis.dtick === undefined, $('#ovAlt').layout.yaxis.autorange !== false];
        S.cfg.yZero = true;
        showTab('ts'); await sleep(500);
        const sp = $('#tsPlot')._sp.series, pa = k => (sp.find(x => x.key === k) || {}).panel, ax = k => (sp.find(x => x.key === k) || {}).ax;
        o.ts = [pa('radalt') === pa('alt_msl'), ax('radalt') === ax('alt_msl')];
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(600);
        const P = $('#evtProf').data, mk = nm => P.find(t => t.name === nm && t.yaxis === 'y');
        o.toX = ['이륙시작', '이륙', '이륙완료'].map(nm => Math.round(mk(nm).x[0]));
        o.toPlan = [P.some(t => t.yaxis === 'y' && t.mode === 'lines' && t.x.length > 50), $('#evtProf').layout.xaxis.range[0] <= mk('이륙시작').x[0], Math.abs(mk('이륙').y[0]) < 1];
        const ra = P.find(t => /^RALT/.test(t.name)), ag = P.find(t => /^AGL|− 지면/.test(t.name));
        o.toH = [!!ra && ra.yaxis === 'y2', !!ag && ag.yaxis === 'y2', /EOR \+ 216 m|높이 15 m/.test($('#evtProf')._prof.bName), P.filter(t => t.yaxis === 'y2').length === 2];
        const e = S.ev.TO[0], g = S.grid, i0 = Math.max(0, e.R - Math.round(S.cfg.winBefore / g.dt)), i1 = Math.min(g.N - 1, e.C + Math.round(S.cfg.winAfter / g.dt));
        const W = evtWind(e, i0, i1), tL = e.pts.L.t;
        const k10 = i => Math.pow(10 / Math.max(1.524, Math.max(0, g.v.radalt[i]) + 2), 1 / 7);     // 기체 값 10 m 보정 (센서 지상 높이 2 m)
        o.windTO = [Math.round(W.hd), +windAt(W, tL, 'meas', 0).toFixed(1), +windAt(W, tL, 'meas', 1).toFixed(1), +(windAt(W, tL, 'est', 0) / k10(e.L)).toFixed(1), +windAt(W, tL, 'est', 1).toFixed(1), +(windAt(W, tL, 'tg') / k10(e.L)).toFixed(1)];
        const A = acWind(e); o.acTO = [A.crossSrc, +A.cross.mean.toFixed(2), +A.cross.gust.toFixed(2), A.W.ok, $('#evtWind').layout.shapes.some(s => s.type === 'rect' && s.yref === 'paper'), /AFM 표기/.test($('#evtWindTbl').textContent), /Gust included/.test($('#evtWindTbl').textContent)];
        o.windTbl = [$$('#evtWindTable tr').length, $('#evtWind').data.filter(d => !d._scaled).length, /풍속·풍향 열/.test($('#evtWindTbl').textContent)];
        $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(600);
        const Q = $('#evtProf').data;
        { const q = Q.find(t => /^RALT/.test(t.name)); o.ld = [Math.round(Q.find(t => t.name === '접지' && t.yaxis === 'y').x[0]), Q.some(t => /활공각/.test(t.name)), Q.filter(t => t.yaxis === 'y2').length === 2, q.x[0] >= -216 && q.x[0] < -211, Q.find(t => t.name === '접지' && t.yaxis === 'y').x[0] < Q.find(t => t.name === '착륙활주 끝' && t.yaxis === 'y').x[0]]; }
        const e2 = S.ev.LD[0], W2 = evtWind(e2, e2.A - 750, e2.E + 750);
        o.windLD = [+windAt(W2, e2.pts.D.t, 'meas', 1).toFixed(1), +(windAt(W2, e2.pts.D.t, 'tg') / k10(e2.D)).toFixed(1)];
        const A2 = acWind(e2); o.acLD = [A2.W.aName, A2.W.b === (e2.stop ? e2.stop.i : e2.E), +A2.cross.mean.toFixed(2), A2.ta < e2.pts.D.t, A2.tb >= e2.pts.E.t];
        return o; }, [csv, RUNWAYS]);
      is('레이더 고도 열 이름 RALT_altitude · 풍속 · 풍향 자동 판단', r.map, ['w.csv: RALT_altitude', true, true]);
      is('개요 왼쪽 축에 레이더 고도 함께', r.ovL.includes('radalt'), true);
      is('개요 고도·속도 세로축: 둘 다 0 부터, 칸 수 같음, 최대값 포함', [r.ovY[0], r.ovY[1], r.ovY[2] === r.ovY[3], r.ovY[4], r.ovY[5]], [0, 0, true, true, true]);
      is('시간축을 0.5 s 로 확대해도 세로축 그대로, 선이 그려짐', r.zoom, [true, true]);
      is('"세로축 0 부터" 끄면 자동 범위', r.off, [true, true]);
      is('시간 그래프 기본: 레이더 고도 = 고도와 같은 칸·같은 축', r.ts, [true, true]);
      is('이륙 경로: 진행 거리(시단 기준) 이륙시작 100 → 이륙 501 → 이륙완료 > 이륙 (왼쪽 → 오른쪽)', [r.toX[0], Math.abs(r.toX[1] - Math.round(X.toAlong)) <= 1, r.toX[2] > r.toX[1]], [100, true, true]);
      is('이륙 평면: 경로 선 · 가로축은 브레이크 해제(이륙시작)부터 · 중심선 편차 0', r.toPlan, [true, true, true]);
      is('높이 칸: RALT · AGL 둘만 (v0.50), 반대쪽 EOR + 216 m (활주로 없으면 15 m) 에서 끝', r.toH, [true, true, true, true]);
      is('바람(이륙): 기준 방위 0°, 측정 정풍 0·측풍 +30, 공중 추정 정풍 20·측풍 0, TAS−GS 20', [r.windTO[0] % 360, Math.abs(r.windTO[1]) < 0.5, Math.abs(r.windTO[2] - 30) < 0.5, Math.abs(r.windTO[3] - 20) < 1, Math.abs(r.windTO[4]) < 1, Math.abs(r.windTO[5] - 20) < 0.5], [0, true, true, true, true, true]);
      is('바람(이륙): 기체 값은 10 m 보정 뒤 다시 나누면 정풍 20 · TAS−GS 20 (위 줄), 측정 열은 풍속계 10 m 라 그대로', true, true);
      is('바람 표 8행(머리 + 지점 4(50 ft 포함) + AC 구간 평균 + 돌풍 + AFM 표기) · 그림 선 6개(+ 돌풍 이동평균) · 출처 표시', r.windTbl, [8, 6, true]);
      is('AC 25-7D(이륙): 측정 열 사용 · 구간 평균 측풍 +30 · 돌풍 +30(일정한 바람) · 50 ft 찾음 · 구간 띠 · AFM 표기 줄', r.acTO, ['meas', 30, 30, true, true, true, true]);
      is('AC 25-7D(착륙): 구간 = 50 ft → 시험 끝(완전 정지, 없으면 착륙활주 끝), 평균 측풍 +30, 접지 전 시작 · 활주 끝까지', r.acLD, ['50 ft', true, 30, true, true]);
      is('착륙 경로: 접지 시단 300 m · 활공각 선 없음 · 높이 칸 둘만 · 진입 EOR 216 m 앞부터 · 접지 → 활주끝 왼쪽 → 오른쪽', r.ld, [300, false, true, true, true]);
      is('바람(착륙): 측풍 +30, TAS−GS 정풍 20', [Math.abs(r.windLD[0] - 30) < 0.5, Math.abs(r.windLD[1] - 20) < 0.5], [true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
