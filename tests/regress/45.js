'use strict';
/* 회귀 사례 45 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '45', title: "45 휠 확대 때 선이 사라지던 문제(WebGL 판 부족) · 개요 이착륙 지점·점선 없음 · ADS 1/2 대기속도·받음각 · RALT 이름",
  async run(T) {
    const { makeFlight, URL, is, browser, base } = T;
    let r;
    {
      // 사용자 자료 꼴: ADS 2 가 먼저 나와도 ADS 1 을 기본으로, 레이더 고도 RALT_alitu
      const base = makeFlight();
      const H = base.head.split(','), ie = H.indexOf('EAS_KMH'), ir = H.indexOf('RAD_ALT');
      H[ie] = 'ADS 1 Airspeed'; H[ir] = 'RALT_alitu';
      const head = 'ADS 2 Airspeed,ADS 2_AOA,ADS 1_AOA,' + H.join(',');
      const csv = head + '\n' + base.rows.map(([, r]) => { const c = r.split(','); const e = c[ie]; return [e === '' ? '' : (+e + 3).toFixed(2), e === '' ? '' : '3.5', e === '' ? '' : '3.0', ...c].join(','); }).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'ads.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = { map: ['eas', 'aoa', 'radalt'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null) };
        showTab('ov'); await sleep(500);
        o.ovMap = $('#ovMap').data.filter(t => /markers/.test(t.mode || '') && t.name !== '커서').length;
        const A = $('#ovAlt').layout; o.ovLines = A.shapes.filter(x => x.type === 'line' && x.line && x.line.dash === 'dot').length;
        o.ovEas = $('#ovAlt').data.some(t => t.meta && t.meta.key === 'eas' && t.y.some(v => v > 100));
        // 휠 확대·축소를 거듭해도 2D 그림은 WebGL 없이 (판 16개 넘으면 오래된 판의 선이 사라졌음)
        const tabs = ['ov', 'ts', 'trk', 'xy', 'evt'];
        for (let k = 0; k < 3; k++) for (const t of tabs) { showTab(t); await sleep(250); }
        const zoom = async id => { const d = $(id), x = d._fullLayout.xaxis.range.slice(), m = (x[0] + x[1]) / 2;
          for (let i = 0; i < 12; i++) { const w = (x[1] - x[0]) * (i % 2 ? 0.8 : 0.3); await Plotly.relayout(d, { 'xaxis.range[0]': m - w / 2, 'xaxis.range[1]': m + w / 2 }); await sleep(60); } };
        showTab('ov'); await sleep(300); await zoom('#ovAlt');
        const plots = $$('.js-plotly-plot').filter(d => d.id !== 'trk3d');
        o.gl = plots.map(d => (d.data || []).filter(t => /gl$/.test(t.type || '')).length).reduce((a, b) => a + b, 0);
        o.glCanvas = $$('.js-plotly-plot').filter(d => d.id !== 'trk3d').reduce((n, d) => n + d.querySelectorAll('canvas.gl-canvas').length, 0);
        o.lines = $('#ovAlt').data.filter(t => t.meta && t.y && t.y.some(v => v !== null && isFinite(v))).length;
        o.path = $('#ovMap').data.filter(t => t.mode === 'lines' && t.x.length > 50).length > 0;
        return o; }, csv);
      is('ADS 1 Airspeed = 대기속도, ADS 1_AOA = 받음각 (ADS 2 가 앞에 있어도 1번 계통), RALT_alitu = 레이더 고도', r.map, ['ADS 1 Airspeed', 'ADS 1_AOA', 'RALT_alitu']);
      is('개요 지도에 이착륙 지점 표시 없음 · 고도-속도에 이벤트 점선 없음', [r.ovMap, r.ovLines], [0, 0]);
      is('개요 고도-속도 오른쪽 축에 대기속도 선', r.ovEas, true);
      is('탭 여러 번 오가고 휠 확대 12번 뒤에도 2D 그림 WebGL 0 (선 · 그림판)', [r.gl, r.glCanvas], [0, 0]);
      is('확대 뒤에도 고도-속도 선이 그려져 있음 · 개요 경로 선 있음', [r.lines >= 3, r.path], [true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
