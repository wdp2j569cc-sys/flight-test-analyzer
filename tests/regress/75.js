'use strict';
/* 회귀 사례 75 (v0.73, v0.74 비행 전체 = 이착륙 탭 방식): 연료 소모 — 유량 L/h · 연료 온도 → kg/h, 비행 전체 · 체계모드별 표, 동체 연료량 감소 비교, 계산 신호, 화면 · 기록. 실행기: tests/run.js */
module.exports = {
  id: '75', title: "75 v0.73: 연료 소모 — L/h × 밀도(온도) = kg/h · 비행 전체 · 체계모드 · 연료량 감소 비교 · 기록",
  async run(T) {
    const { URL, is, browser, contractMissing } = T;
    // 15 °C 밀도 800, 연료 온도 35 °C 의 밀도 (ASTM D1250 54B 식, 시험 쪽에서 따로 계산)
    const a = 594.5418 / (800 * 800), RHO35 = 800 * Math.exp(-a * 20 * (1 + 0.8 * a * 20)), KGH = 360 * RHO35 / 1000;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (KGH) => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample();
      // 샘플 FCC 파일(50 Hz 행)에 연료 열을 붙임: 유량 360 L/h · 35 °C · 좌우 연료량은 유량계 소모와 같은 속도로 줄어듦 · 체계모드 1 → 3 → 1
      const L = smp.fcc.split('\n').filter(Boolean), n = L.length - 1, k = KGH / 3600 / 2 * 0.02;      // 탱크 하나가 한 행(0.02 s)에 줄어드는 kg
      const fcc = [L[0] + ',FUEL_FLOW_LPH,FUEL_TEMP_C,FUEL_QTY_L_kg,FUEL_QTY_R_kg,SYS_MODE', ...L.slice(1).map((ln, i) =>
        `${ln},360,35,${(600 - k * i).toFixed(5)},${(500 - k * i).toFixed(5)},${i < n / 3 ? 1 : i < 2 * n / 3 ? 3 : 1}`)].join('\n');
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }], atoMode: '2', aldMode: '9' });
      cfgToUI(); renderRunwayUI(); o.ui = ['fuelRho15', 'fuelGaugeWin', 'aldMode', 'fuelRhoGauge'].map(k => !!$(`[data-cfg="${k}"]`));
      filesChanged(); await runAnalysis();
      o.map = ['ff', 'fuel_t', 'fuel_l', 'fuel_r', 'sysmode'].map(k => S.sig[k] ? S.sig[k].col + ' ' + S.sig[k].unit : null);
      // 0.88.0 시간 그래프 구간 필터: 체계모드 1 을 빼면 3 안에서 쓴 조종방식만 자동 체크, 그림은 체계모드 3 구간만 (나머지 NaN)
      showTab('ts'); await new Promise(r => setTimeout(r, 150));
      { const c1 = $('[data-tss="1"]'), g = S.grid, G = tsModeGrid(), used = new Set(); if (c1) { c1.checked = false; c1.dispatchEvent(new Event('change', { bubbles: true })); }
        await new Promise(r => setTimeout(r, 400));
        for (let i = 0; i < g.N; i++) if (G.s[i] === 3) used.add(G.m[i]);
        const tr = $('#tsPlot').data.filter(d => d.x && d.x.length > 50 && d.x[0] != null), bad = [], ok = [];
        for (const d of tr) d.x.forEach((x, i) => { if (d.y[i] == null || !isFinite(d.y[i])) return; const t = typeof x === 'number' ? x : NaN; ok.push(1); });
        const k = tsKeepMask(); let n3 = 0, nk = 0; for (let i = 0; i < g.N; i++) { if (G.s[i] === 3) n3++; if (k && k[i]) nk++; }
        o.tsf = [$$('[data-tss]').length, S.tsSysSel.join(), S.tsModeSel.join() === S.modes.values.filter(v => used.has(v)).join(), !!k && nk === n3 && n3 > 0, tr.length > 0 && ok.length > 0,
          tr.every(d => d.y.filter(y => y != null && isFinite(y)).length < d.y.length)];
        $('#tsZoomSel').click(); await new Promise(r => setTimeout(r, 150)); o.tsf.push(/^고른 조합 /.test($('#tsRangeMsg').textContent));
        $('#tsAll').click(); o.tsf.push(tsKeepMask() === null, $$('[data-tss]').every(x => x.checked)); }
      // 비행 전체 구간을 시험 쪽에서 따로 (v0.74, 이착륙 탭 방식): 시작 = 이착륙 탭 자동이륙 구간(atoSeg) 시작,
      // 끝 = 마지막 착륙 정지부터 거꾸로 접지 120 s 앞까지 처음 만나는 9 → 그 연속 구간 다음 칸의 시각
      const g = S.grid, M = g.v.mode, e0 = S.ev.TO[0], e1 = S.ev.LD[S.ev.LD.length - 1], AS = atoSeg(e0);
      const t0 = AS ? g.t[AS.a] : NaN; let j = e1.E > e1.D ? e1.E : e1.D, t1 = NaN; const lo = Math.max(0, e1.D - Math.round(120 / g.dt));
      while (j >= lo && M[j] !== 9) j--; if (j >= lo) { while (j < g.N - 1 && M[j + 1] === 9) j++; t1 = g.t[Math.min(j + 1, g.N - 1)]; }
      o.tab = [!!AS, isFinite(t1), e1.pts.D.t < t1];
      const F = S.fuel, fl = F.rows[0];
      o.win = [F.window.how, F.window.ato, F.window.ald, Math.abs(F.window.t0 - t0) < 1e-9, Math.abs(F.window.t1 - t1) < 1e-9];
      // 기록 처음(이륙 활주 82 s 전)에 자동이륙(2)을 0.4 s 켰다 끈 자료: 이착륙 탭처럼 비행 전체 시작은 그대로 (예전 방식이면 기록 처음부터)
      { const k0 = 0, keep = Array.from(M.subarray(k0, k0 + 20)); o.early = [AS && k0 + 20 < AS.a - 10 && M[k0 + 20] !== 2];
        for (let k = k0; k < k0 + 20; k++) M[k] = 2; fuelRefresh(); o.early.push(S.fuel.window.t0 === F.window.t0, S.fuel.window.how);
        M.set(keep, k0); fuelRefresh(); }
      o.flight = [fl.name, fl.kgh, fl.kg, fl.kg - KGH * (F.window.t1 - F.window.t0) / 3600, fl.cover, fl.T, fl.rho, fl.gauge - fl.kg, fl.diffPct];
      o.modes = F.rows.filter(x => x.kind === 'mode').map(x => [x.name, x.n, +(x.kgh).toFixed(6)]);
      const kk = S.sig.ff_kg; let mn = Infinity, mx = -Infinity; for (const x of kk.v) if (isFinite(x)) { mn = Math.min(mn, x); mx = Math.max(mx, x); }
      o.sig = [kk.unit, kk.label, kk.derived, mn, mx];
      showTab('tool'); TOOL.sub = 'fuel'; renderTool();
      const tb = $('#fuelTbl'); o.tool = [!!tb, tb && tb.rows.length, /15 °C 밀도 800\.0 kg\/m³/.test($('#tool-fuel').textContent), /첫 이륙에 이어진 자동이륙 구간 시작/.test($('#tool-fuel').textContent), !!$('#fuelCopy')];
      // v0.87: 개요 체계모드별 연료 카드 · 체계모드 합계 표의 연료 열 · KPI
      showTab('ov'); renderOverview(); { const ov = $('#ovFuelTbl'), sm = $('#sysSumTbl');
        o.ov = [!$('#ovFuelCard').hidden, !!ov && ov.rows.length > 2, !!ov && /지상/.test(ov.textContent) && /임무/.test(ov.textContent),
          !!sm && /연료 소모 kg/.test(sm.textContent), /연료 소모 \(비행 전체\)/.test($('#ovKpis').textContent)]; }
      const rec = analysisRecord(); o.rec = rec; o.recF = rec.results.fuel && [rec.results.fuel.rho15, rec.results.fuel.rows.length, rec.results.fuel.rows[0].name, rec.results.fuel.window.basis];
      // 연료량으로 본 15 °C 밀도: 감소 = 유량계 소모라 800 에 가까움 · 켜면 계산에 씀
      o.gauge = [F.rho15Gauge];
      S.cfg.fuelRho15 = 820; fuelRefresh(); o.rho820 = [S.fuel.rows[0].kgh / fl.kgh];
      S.cfg.fuelRhoGauge = true; fuelRefresh(); o.useG = [S.fuel.rhoSrc, S.fuel.rho15];
      S.cfg.fuelRho15 = 800; S.cfg.fuelRhoGauge = false;
      // v0.82: 이착륙 탭 자동이륙 방식(atoMode)을 바꾸면 연료도 다시 (pipeline.js; 전에는 이착륙 · 모드 · 품질만 다시 해서 S.fuel 이 이전 기준 그대로)
      { const F0 = S.fuel; S.cfg.atoMode = '7'; recompute(['atoMode']); o.ato = [S.fuel !== F0, S.fuel.window.ato];
        S.cfg.atoMode = '2'; recompute(['atoMode']); o.ato.push(S.fuel.window.ato, S.fuel.rows[0].kgh === fl.kgh); }
      // v0.82.1: 불확도 · 착륙 거동 기억은 읽는 설정이 바뀌면 다시 (전에는 불확도는 처음 값 그대로, 착륙 거동은 hdgVar 를 안 봄)
      { const e = S.ev.TO[0], l = S.ev.LD[0], u0 = eventUnc(e), g0 = S.cfg.uGs, h0 = S.cfg.hdgVar, d0 = ldDyn(l);
        o.memo = [eventUnc(e) === u0, ldDyn(l) === d0]; S.cfg.uGs = (+g0 || 0) + 5; S.cfg.hdgVar = (+h0 || 0) + 3;
        o.memo.push(eventUnc(e) !== u0, ldDyn(l) !== d0); S.cfg.uGs = g0; S.cfg.hdgVar = h0; }
      // 유량 열을 빼면: 표 없음 · 안내 · 기록 null
      S.sig.ff && (delete S.grid.v.ff); fuelRefresh(); renderTool();
      o.none = [S.fuel, !!$('#fuelTbl'), /연료 유량 열이 없습니다/.test($('#tool-fuel').textContent), analysisRecord().results.fuel, !!S.sig.ff_kg];
      // v0.82.5: 다시 분석할 때도 신호 고치기는 시간축 없이 (전에는 이전 분석의 시간축을 받음 → 처음 분석과 값 고정 기준이 다를 수 있음)
      { const f0 = sigFixOn, seen = []; window.sigFixOn = D => { seen.push(D.grid); return f0(D); };
        try { await runAnalysis(); } finally { window.sigFixOn = f0; } o.refix = [seen.length, seen[0] === null, !!S.grid]; }
      // v0.82.7: 사용자 식은 이착륙을 찾은 뒤의 연료 유량(ff_kg)을 봄. 처음 여는 파일(S.ev 없음) + 연료량으로 본 밀도(비행 전체 구간에 따름)로 확인
      { cfgSet({ fuelRhoGauge: true, formulas: [{ name: 'ffk', unit: 'kg/h', expr: 'ff_kg', on: true }] }); cfgToUI(); S.ev = null;
        const log = [], W = {}; for (const n of ['computeEvents', 'fuelRefresh', 'computeDerived']) { W[n] = window[n]; window[n] = (...x) => { log.push(n + (n === 'fuelRefresh' ? (S.ev ? '+ev' : '-ev') : '')); return W[n](...x); }; }
        try { await runAnalysis(); } finally { Object.assign(window, W); } o.fxOrder = log.join(' ');
        const a = S.grid.v['f:ffk'], b = S.grid.v.ff_kg; let d = 0, n = 0; if (a && b) for (let i = 0; i < b.length; i++) if (isFinite(b[i])) { n++; d = Math.max(d, Math.abs(a[i] - b[i])); }
        o.fx = [!!a, n > 0, d < 1e-9, S.fuel.rhoSrc]; cfgSet({ fuelRhoGauge: false, formulas: [] }); cfgToUI(); }
      return o;
    }, KGH);
    is('분석 설정에 연료 소모 칸 4개 (15 °C 밀도 · 게이지 창 · 자동착륙 값 · 연료량 밀도 쓰기)', r.ui, [true, true, true, true]);
    is('열 자동 판단: 유량 L/h · 연료 온도 °C · 연료량 좌/우 · 체계모드', r.map, ['fcc.csv: FUEL_FLOW_LPH L/h', 'fcc.csv: FUEL_TEMP_C °C', 'fcc.csv: FUEL_QTY_L_kg ', 'fcc.csv: FUEL_QTY_R_kg ', 'fcc.csv: SYS_MODE ']);
    is('이착륙 탭 자동이륙 구간 · 마지막 착륙의 자동착륙 구간을 찾음 (끝은 접지 뒤)', r.tab, [true, true, true]);
    is('비행 전체 = 첫 이륙에 이어진 2(자동이륙) 구간 시작 (이착륙 탭과 같은 칸) ~ 마지막 착륙에 이어진 9(자동착륙) 구간 끝', r.win, ['mode', 2, 9, true, true]);
    is('v0.82.1: 불확도 · 착륙 거동 — 같은 설정이면 기억, uGs · hdgVar 를 바꾸면 다시 계산', r.memo, [true, true, true, true]);
    is('v0.82.7: 분석 순서 = 이착륙 → 연료(이착륙 있음) 한 번 → 계산 신호 · 사용자 식 (전에는 이착륙 전에 연료를 한 번 더, 이전 이착륙 또는 없음으로)', r.fxOrder, 'computeEvents fuelRefresh+ev computeDerived');
    is('v0.82.7: 사용자 식이 보는 연료 유량 = 이착륙을 찾은 뒤의 최종 ff_kg (처음 여는 파일 · 연료량 밀도)', r.fx, [true, true, true, 'gauge']);
    is('v0.82.5: 다시 분석해도 신호 고치기는 이전 시간축 없이 (처음 분석과 같은 기준)', r.refix, [1, true, true]);
    is('v0.82: 자동이륙 방식을 바꾸면 연료도 다시 계산 (새 기준 7 → 되돌린 2, 처음 값과 같음)', r.ato, [true, 7, 2, true]);
    is('이륙 전 지상에서 자동이륙을 잠깐 켰다 꺼도 비행 전체 시작 그대로', r.early, [true, true, 'mode']);
    is('비행 전체: 360 L/h × ρ(35 °C) = kg/h · 소모량 = kg/h × 시간 (0.01 kg 안) · 자료 비율 1 · 온도 35 · 밀도 ρ(35)',
      [r.flight[0], +r.flight[1].toFixed(4), Math.abs(r.flight[3]) < 0.01, r.flight[4], +r.flight[5].toFixed(4), +r.flight[6].toFixed(4)], ['비행 전체', +KGH.toFixed(4), true, 1, 35, +RHO35.toFixed(4)]);
    is('연료량 감소 ≈ 유량계 소모 (같은 속도로 줄게 만든 자료): 차이 0.05 kg · 0.1 % 안', [Math.abs(r.flight[7]) < 0.05, Math.abs(r.flight[8]) < 0.1], [true, true]);
    is('v0.87: 개요에 체계모드별 연료 카드(표 · 지상 · 임무) · 체계모드 합계에 연료 열 · 연료 KPI', r.ov, [true, true, true, true, true]);
    is('체계모드 줄: 1(지상, 두 구간 합침) · 3(임무) · 평균 kg/h 는 모두 같은 유량', r.modes, [['지상', 2, +KGH.toFixed(6)], ['임무', 1, +KGH.toFixed(6)]]);
    is('계산 신호 ff_kg: kg/h · "연료 유량 (질량)" · 값 = 360 × ρ(35)', [r.sig[0], r.sig[1], r.sig[2], +r.sig[3].toFixed(6), +r.sig[4].toFixed(6)], ['kg/h', '연료 유량 (질량)', true, +KGH.toFixed(6), +KGH.toFixed(6)]);
    is('도구 탭 "연료 소모": 표 (머리 + 비행 전체 + 모드 2) · 밀도 안내 · 비행 전체 근거 · 표 복사', r.tool, [true, 4, true, true, true]);
    is('분석 기록 results.fuel: ρ15 800 · 줄 3 · 비행 전체 · 근거 mode', r.recF, [800, 3, '비행 전체', 'mode']);
    is('MATLAB 약속 경로 (results.fuel 포함) 모두 있음 · 계산 오류 없음', [contractMissing(r.rec, ['always']), r.rec.missing], [[], []]);
    is('연료량으로 본 15 °C 밀도 ≈ 800 (0.5 kg/m³ 안)', Math.abs(r.gauge[0] - 800) < 0.5, true);
    const a820 = 594.5418 / (820 * 820), R820 = 820 * Math.exp(-a820 * 20 * (1 + 0.8 * a820 * 20)) / RHO35;
    is('15 °C 밀도 820 이면 kg/h 가 ρ820(35 °C) / ρ800(35 °C) 배', +r.rho820[0].toFixed(9), +R820.toFixed(9));
    is('"연료량으로 본 밀도 쓰기" 켜면 그 값을 씀', [r.useG[0], Math.abs(r.useG[1] - 800) < 0.5], ['gauge', true]);
    is('유량 열이 없으면: 표 없음 · 안내 · 기록 fuel = null · 계산 신호 없음', r.none, [null, false, true, null, false]);
    is('0.88.0 시간 그래프 구간 필터: 체계모드 2개 · 1 빼면 [3] · 조종방식 = 3 안에서 쓴 것 · 고른 칸 = 체계모드 3 칸 · 그림 자료 있음 · 빠진 구간은 빈 칸 · 고른 구간 확대 · 모두 되돌림', r.tsf, [2, '3', true, true, true, true, true, true, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
