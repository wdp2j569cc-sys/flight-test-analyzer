'use strict';
/* 회귀 사례 38 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '38', title: "38 체계모드 시작·종료·유지 시간 + 경로 범례(조종방식) + 이륙거리 브레이크 해제부터 + GS = 북·동 속도 합성 + 0x10 점검",
  async run(T) {
    const { makeFlight, URL, near, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), H0 = base.H, gi = H0.indexOf('GPS_GS_KMH'), bi = H0.indexOf('BRAKE_REL'), th = 0.6;
      const sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
      const mk = (nN, nE, { k = 1, noBrake = false } = {}) => {
        const H = ['SYS_MODE', ...H0.map((h, i) => i === gi ? nN : h)]; H.splice(gi + 2, 0, nE);
        const rows = base.rows.map(([t, r], j) => { const c = r.split(','), g = c[gi];
          const v = g === '' ? NaN : +g / 3.6, N = g === '' ? '' : (v * Math.cos(th) / k).toFixed(4), E = g === '' ? '' : (v * Math.sin(th) / k).toFixed(4);
          c[gi] = N; c.splice(gi + 1, 0, E); return [j % 25 === 0 ? sysAt(t) : '', ...c].join(','); });
        let head = H;
        if (noBrake) { const x = H.indexOf('BRAKE_REL'); head = H.filter((_, i) => i !== x); return head.join(',') + '\n' + rows.map(r => r.split(',').filter((_, i) => i !== x).join(',')).join('\n') + '\n'; }
        return head.join(',') + '\n' + rows.join('\n') + '\n';
      };
      void bi;
      const variants = [['NORTH_VELOCITY · EAST_VELOCITY', mk('NORTH_VELOCITY', 'EAST_VELOCITY'), 'm/s'], ['VEL_N · VEL_E', mk('VEL_N', 'VEL_E'), 'm/s'], ['VN · VE', mk('VN', 'VE'), 'm/s'],
        ['NorthVel · EastVel', mk('NorthVel', 'EastVel'), 'm/s'], ['VEL_N [kt] · VEL_E [kt]', mk('VEL_N [kt]', 'VEL_E [kt]', { k: 1.852 / 3.6 }), 'kt'], ['북쪽속도 · 동쪽속도', mk('북쪽속도', '동쪽속도'), 'm/s']];
      for (const [name, csv, unit] of variants) {
        const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
        const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
          return { map: [S.map.gs || '', !!S.map.gs_n, !!S.map.gs_e], u: [S.umap.gs_n, S.umap.gs_e], lab: S.sig.gs && S.sig.gs.label, roll: S.ev.TO[0] && S.ev.TO[0].rollGS, used: S.ev.TO[0] && S.ev.TO[0].rollUsed,
            ld: S.ev.LD[0] && S.ev.LD[0].rollGS }; }, csv);
        is(`${name}: 북·동 성분 열 찾음, GS 열 없음`, r.map, ['', true, true]);
        is(`${name}: 단위 (이름에 없으면 m/s)`, r.u, [unit, unit]);
        is(`${name}: GS = √(북² + 동²) 합성`, /합성/.test(r.lab || ''), true);
        near(`${name}: 이륙 지상활주 (브레이크 해제~이륙) m`, r.roll, 400, 2);
        is(`${name}: 지상활주 시작 = 브레이크 해제`, r.used, 'brake');
        near(`${name}: 착륙 지상활주 m`, r.ld, 382.64, 3);
        is(`${name}: JS 오류 없음`, pe, []); await pg.close();
      }
      // 개요: 체계모드 표 · 경로 범례 · 이륙거리 글 / 보고서 표 / 브레이크 없을 때 경고 / 0x10 점검
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        showTab('ov'); await sleep(500);
        const M = sysModeStats(), out = {};
        out.segs = M.segs.map(g => [sysModeName(g.v), +(g.t0 - M.t0).toFixed(2), +(g.t1 - M.t0).toFixed(2)]);
        out.sum = M.values.map(v => [sysModeName(v), +M.stat[v].tot.toFixed(2), M.stat[v].n]);
        out.tot = +M.tot.toFixed(2);
        out.card = [$('#ovSys').querySelectorAll('tr[data-t]').length, /유지 시간/.test($('#ovSys').textContent), /72\.6%/.test($('#ovSys').textContent)];
        $('#ovSys').querySelectorAll('tr[data-t]')[3].click(); out.cur = +(S.curT - M.t0).toFixed(2);
        const L = $('#ovMap').layout, D = $('#ovMap').data;
        out.ovLeg = [L.showlegend, L.legend.title.text.trim(), D.filter(t => t.showlegend !== false).map(t => t.name).sort()];
        out.modes = S.modes.values.map(modeName).sort();
        showTab('trk'); await sleep(600);
        const T = $('#trkPlot').layout; out.trkLeg = [T.showlegend, T.legend.title.text];
        out.kpi = $('#ovKpis').textContent; out.ev = $('#ovEvents').textContent;
        const rep = sysModeHtml(1000, false); out.rep = [(rep.seg.match(/<tr data-t/g) || []).length, /합계/.test(rep.sum)];
        out.n10 = modeName(16); out.mig = cleanCfg(migrateCfg({ modeTable: OLD_MODE_TABLE })).modeTable.startsWith('0x10 점검');
        out.keep = cleanCfg({ modeTable: '0x20 내 이름' }).modeTable;
        return out; }, variants[0][1]);
      is('체계모드 구간 (이름, 시작 s, 종료 s)', r.segs, [['대기', 0, 20], ['지상', 20, 60], ['이륙', 60, 83], ['임무', 83, 395], ['착륙', 395, 430]]);
      is('체계모드별 유지 시간 · 횟수', r.sum, [['대기', 20, 1], ['지상', 40, 1], ['이륙', 23, 1], ['임무', 312, 1], ['착륙', 35, 1]]);
      is('체계모드 합계 = 기록 길이', r.tot, 430);
      is('개요 체계모드 카드: 구간 5행 · 유지 시간 · 임무 72.6 %', r.card, [5, true, true]);
      is('구간 행 누르면 커서가 그 시작으로', r.cur, 83);
      is('개요 지도 범례 = 비행조종방식만', r.ovLeg, [true, '비행조종방식', r.modes]);
      is('비행경로 탭 범례 제목 (0.79.2: 조종방식은 위 색 띠, 그림 범례 = 지점 · 활주로)', r.trkLeg, [true, '지점 · 활주로']);
      is('개요 KPI: 브레이크 해제~이륙 · 이륙완료까지 거리', /브레이크 해제~이륙/.test(r.kpi) && /이륙완료까지 \d+ m/.test(r.kpi), true);
      is('이착륙 카드: 브레이크 해제부터', /브레이크 해제부터/.test(r.ev), true);
      is('보고서 체계모드 표 (구간 5행 · 합계)', r.rep, [5, true]);
      is('비행조종방식 0x10 = 점검', r.n10, '점검');
      is('예전 기본 이름표 → 0x10 점검 추가 / 사용자가 고친 표는 그대로', [r.mig, r.keep], [true, '0x20 내 이름']);
      is('JS 오류 없음', pe, []); await pg.close();
      const pg2 = await browser.newPage(); const pe2 = []; pg2.on('pageerror', e => pe2.push(e.message)); pg2.on('dialog', d => d.dismiss()); await pg2.goto(URL);
      const w = await pg2.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'nb.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis(); showTab('ov'); await sleep(300);
        return { used: S.ev.TO[0].rollUsed, warn: $('#ovKpis').querySelector('.warn') ? $('#ovKpis').querySelector('.warn').textContent : '', ev: $('#ovEvents').textContent }; }, mk('VEL_N', 'VEL_E', { noBrake: true }));
      is('브레이크 열 없음 → GS 기준으로 대신 + 경고', [w.used, /브레이크 해제를 찾지 못해/.test(w.warn), /⚠/.test(w.ev)], ['gs', true, true]);
      is('JS 오류 없음 (브레이크 없음)', pe2, []); await pg2.close();
    }

  },
};
