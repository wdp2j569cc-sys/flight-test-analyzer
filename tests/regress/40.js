'use strict';
/* 회귀 사례 40 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '40', title: "40 범례 그래프 안(왼쪽·오른쪽 위) · 개요 경로에 조종방식 이름 · 고도-속도에 체계모드 · 활주로(등록 없으면 활주 경로로 추정) 경로·이착륙 그림에",
  async run(T) {
    const { makeFlight, X, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
      const csv = 'SYS_MODE,' + base.head + '\n' + base.rows.map(([t, r], j) => (j % 25 === 0 ? sysAt(t) : '') + ',' + r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        showTab('ov'); await sleep(600); const o = {};
        const leg = id => { const L = $(id)._fullLayout.legend; return [+L.x.toFixed(2), L.xanchor, L.yanchor, L.orientation]; };
        o.tr = [leg('#ovMap'), leg('#ovAlt')];
        const D = $('#ovMap').data; o.lab = D.filter(t => /text/.test(t.mode || '')).map(t => t.name);      // v0.27: 경로 위 글씨 없음 (활주로 번호도 마우스를 올릴 때만)
        o.ovRwy = D.filter(t => /활주로 .*\(추정\)/.test(t.name || '')).length;
        const A = $('#ovAlt').layout; o.sysAnn = A.annotations.filter(a => ['대기', '지상', '이륙', '임무', '착륙'].includes(a.text)).map(a => a.text);
        o.sysRect = A.shapes.filter(s => s.type === 'rect' && s.opacity === 0.15).length;
        const E = estRunways().map(rwyGeomOf); o.est = E.map(G => [Math.round(G.len), G.n1 + '/' + G.n2, +((G.lo1 + G.lo2) / 2).toFixed(5)]);
        const sel = $('[data-cfg=legendPos]'); sel.value = 'tl'; sel.dispatchEvent(new Event('change')); await sleep(600);
        o.tl = leg('#ovMap'); o.tlAlt = leg('#ovAlt');
        showTab('trk'); await sleep(900); o.trk = [leg('#trkPlot'), $('#trkPlot').data.filter(t => /\(추정\)/.test(t.name || '')).length];
        sel.value = 'out'; sel.dispatchEvent(new Event('change')); await sleep(900); o.out = $('#trkPlot')._fullLayout.legend.x > 1;
        sel.value = 'tr'; sel.dispatchEvent(new Event('change'));
        showTab('evt'); await sleep(900);
        const T = $('#evtTrk'), X = T._fullLayout.xaxis.range, rw = T.data.find(t => /\(추정\)/.test(t.name || ''));
        o.evt = [!!rw, rw ? rw.x.every(x => x >= X[0] && x <= X[1]) : false];
        S.cfg.rwyAuto = false; showTab('trk'); await sleep(700); o.off = $('#trkPlot').data.filter(t => /활주로/.test(t.name || '')).length;
        S.cfg.rwyAuto = true; renderGeoUI(); await sleep(50); const b = $('#geoRwyReg'); o.btn = !!b; if (b) b.click(); await sleep(100);
        o.reg = S.cfg.runways.map(x => x.name); await runAnalysis(); o.after = [shownRunways().every(G => !G.est), S.ev.TO[0].rwy ? 1 : 0, isFinite(S.ev.TO[0].pts.L.along)];
        return o; }, csv);
      is('범례 = 지도 안 오른쪽 위 · 고도-속도는 그래프 위 한 줄 (v0.27, 선을 가리지 않게)', r.tr.map(x => x.slice(1)), [['right', 'top', 'v'], ['left', 'bottom', 'h']]);
      is('범례 = 그래프 안 왼쪽 위 (설정 바꾸면 바로, 시간 그래프는 위 한 줄 그대로)', [r.tl.slice(1), r.tlAlt.slice(1), r.trk[0].slice(1)], [['left', 'top', 'v'], ['left', 'bottom', 'h'], ['left', 'top', 'v']]);
      is('범례 = 그래프 밖 (예전)', r.out, true);
      is('개요 경로 위에 조종방식·이착륙 글씨 없음 (범례에만)', r.lab, []);
      is('고도-속도에 체계모드 띠 5개 + 이름', [r.sysRect, r.sysAnn], [5, ['대기', '지상', '이륙', '임무', '착륙']]);
      is('추정 활주로: 이륙·착륙 활주 경로 2곳, 길이(활주 400 · 382.64 m + 앞뒤 100 m), 방향 18/36, 경로 위', r.est.map((x, i) => [Math.abs(x[0] - [600, 582.64][i]) < 5, ['18/36', '36/18'].includes(x[1]), Math.abs(x[2] - 127) < 1e-5]), [[true, true, true], [true, true, true]]);
      is('추정 활주로가 개요 지도 · 비행경로 탭에', [r.ovRwy, r.trk[1]], [2, 2]);
      is('이착륙 탭 위치도에 활주로가 다 보임', r.evt, [true, true]);
      is('추정 끄면 활주로 없음', r.off, 0);
      is('추정 활주로 등록 → 이후 등록 활주로로 시단 거리 계산', [r.btn, r.reg, r.after], [true, ['추정', '추정'], [true, 1, true]]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
