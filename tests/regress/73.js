'use strict';
/* 회귀 사례 73 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '73', title: "73 v0.64: 활주로 폭 · 이착륙 탭 모든 그래프 = 그림 구간 · 중심선 편차 ± 40 m",
  async run(T) {
    const { URL, near, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }], atoMode: '2', rwyWidth: 45, timeDisp: 'elapsed' });
        cfgToUI(); renderRunwayUI();
        const inp = $('[data-rwy="0:width"]'); o.ui = [!!inp, inp && inp.placeholder]; inp.value = '30'; cfgFromUI(); o.saved = [S.cfg.runways[0].width, loadLS('fta.cfg', {}).runways[0].width];
        o.geo = [runwaysOf(S.cfg)[0].width, rwyWidthOf(runwaysOf(S.cfg)[0], S.cfg), rwyWidthOf(rwyGeomOf(Object.assign({}, S.cfg.runways[0], { width: '' })), S.cfg)];
        o.csv = [runwaysToCsv(S.cfg.runways).split('\n')[2], runwaysFromText(runwaysToCsv(S.cfg.runways)).list[0].width];
        filesChanged(); await runAnalysis(); showTab('evt');
        const range = sel => { const L = $(sel).layout; return L.xaxis.range; };
        for (const [k, ty] of [['to:0', 'to'], ['ld:0', 'ld']]) {
          $('#evtSel').value = k; renderEvt(); await wait(400);
          const e = ty === 'to' ? S.ev.TO[0] : S.ev.LD[0], PR = $('#evtProf')._prof, t0 = S.grid.t[PR.a], t1 = S.grid.t[PR.b], L = $('#evtProf').layout;
          const rect = L.shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 0);
          const ts = $('#evtTs').layout.xaxis.range.map(x => +x), w = $('#evtWind').data.filter(d => d.x && d.x.length && d.x[0] != null)      /* 0.88.0: 범례용 빈 선(x = [null]) 빼고 */.map(d => [d.x[0], d.x[d.x.length - 1]]);
          const near = (a, b) => Math.abs(a - b) < 0.05;
          o[ty] = [PR.aName, rect ? rect.y1 - rect.y0 : null, L.yaxis.range, L.yaxis.fixedrange,
            near(ts[0], tx(t0)) && near(ts[1], tx(t1)),
            w.every(([a, b]) => near(+a, tx(t0)) && near(+b, tx(t1))),
            $('#evtTrk').data.filter(d => /이륙시작|이륙\(WOW\)|접지/.test(d.name)).every(d => true),
            (S.ev.TO[0].pts.R.t < t0) === ($('#evtTrk').data.every(d => d.name !== '이륙시작'))];
          { const A = $('#evtTs').layout, B = $('#evtWind').layout, rel = evtT0On(e), R = relTickVals(t0 - rel.t, t1 - rel.t);       // v0.77 공통 시간축
            o[ty + 'Ax'] = [A.xaxis.title.text, B.xaxis.title.text, JSON.stringify(A.xaxis.ticktext) === JSON.stringify(B.xaxis.ticktext), JSON.stringify(A.xaxis.ticktext) === JSON.stringify(R.vals.map(String)),
              A.xaxis.tickvals.every((v, j) => Math.abs(+v - +B.xaxis.tickvals[j]) < 1e-6) && A.xaxis.tickvals.length === B.xaxis.tickvals.length, R.vals.length >= 3 && R.vals.length <= 10,
              !A.xaxis2 || A.xaxis2.tickvals.every((v, j) => Math.abs(+v - +A.xaxis.tickvals[j]) < 1e-6), A.xaxis.tickfont.size === 10 && B.xaxis.tickfont.size === 10 && !!A.xaxis.anchor && A.xaxis.anchor !== 'y']; }      // 가로축 = 맨 아래 칸
          if (ty === 'to') o.toInfo = [toInfo(e).aName, toInfo(e).a === atoSeg(e).a, /기준점 \(자동이륙 시작\)/.test($('#evtKpi').textContent)];
        }
        S.cfg.runways[0].width = ''; S.cfg.rwyWidth = 50; cfgToUI(); renderRunwayUI(); await runAnalysis(); showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await wait(300);
        const r2 = $('#evtProf').layout.shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 0); o.def = r2.y1 - r2.y0;
        return o;
      });
      is('활주로 칸에 폭 입력 → 설정 · 저장', [r.ui, r.saved], [[true, '비우면 설정값'], ['30', '30']]);
      is('활주로 폭: 입력 30 m · 비우면 설정 rwyWidth 45 m', r.geo, [30, 30, 45]);
      is('활주로 CSV 에 width 열 · 다시 읽으면 30', r.csv, ['샘플,' + r.csv[0].split(',').slice(1, 5).join(',') + ',03,21,,30', '30']);
      is('이륙: 자동이륙 시작 · 활주로 폭 30 m 로 그림 · 편차 축 ± 40 고정 (0.87.0 + 오른쪽 = 아래) · 시간 그래프 · 바람 그래프 = 같은 구간 · 구간 밖 지점(이륙시작) 위치도에서 뺌', r.to, ['자동이륙 시작', 30, [40, -40], true, true, true, true, true]);
      is('착륙: 진입 EOR − 216 m · 활주로 폭 30 m · 편차 축 ± 40 (+ 오른쪽 = 아래) · 시간 · 바람 그래프 = 같은 구간', r.ld, ['진입 EOR − 216 m', 30, [40, -40], true, true, true, true, true]);
      is('v0.77 이륙 공통 시간축: 시간 그래프 · 바람 그래프 = 같은 축 이름 · 같은 눈금 자리 · 글 (이륙시작 기준 초, 간격 표 relTickVals) · 위 눈금도 같은 자리 · 글자 10', r.toAx, ['이륙시작 기준 시간 [s] (− 이전 · + 이후)', '이륙시작 기준 시간 [s] (− 이전 · + 이후)', true, true, true, true, true, true]);
      is('v0.77 착륙 공통 시간축: 접지 기준 · 같은 눈금', r.ldAx, ['접지 기준 시간 [s] (− 이전 · + 이후)', '접지 기준 시간 [s] (− 이전 · + 이후)', true, true, true, true, true, true]);
      is('이륙 정보 기준점 = 자동이륙 시작 (활주이동 제외) · 화면 이름', r.toInfo, ['자동이륙 시작', true, true]);
      is('폭을 비우면 설정 활주로 폭 50 m', r.def, 50);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
