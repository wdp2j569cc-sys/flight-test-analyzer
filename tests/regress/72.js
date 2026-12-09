'use strict';
/* 회귀 사례 72 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '72', title: "72 v0.63: 이착륙 평면 경로 = 활주로 · 자동이륙 방식 구간만 · 착륙 목표 상자 · 개요 체계모드 범례",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), L = smp.fcc.split('\n'), n = L.length;
        const fcc = L.map((x, k) => k === 0 ? x + ',SYS_MODE' : x ? x + ',' + (k < n * 0.3 ? 1 : k < n * 0.8 ? 3 : 4) : x).join('\n');
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([fcc])); await addFile('gps.csv', new Blob([smp.gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' }], atoMode: '2', gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 });
        cfgToUI(); filesChanged(); await runAnalysis();
        const lay = () => $('#evtProf').layout, dat = () => $('#evtProf').data;
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await new Promise(res => setTimeout(res, 300));
        const e = S.ev.TO[0], A = atoSeg(e), M = S.grid.v.mode, PR = $('#evtProf')._prof;
        o.ato = [!!A, M[A.a] === 2, M[A.a - 1] !== 2, PR.a === A.a, PR.aName, PR.bName];
        const plan = dat().filter(t => t.yaxis === 'y' && t.mode === 'lines');
        o.plan = [plan.map(t => t.name), plan.every(t => t.x.filter(v => v !== null).length > 0)];
        const rect = lay().shapes.find(sh => sh.type === 'rect' && sh.yref === 'y');
        o.rwy = [!!rect, Math.round(rect.x1 - rect.x0), lay().annotations.filter(a => a.yref === 'y').map(a => a.text), dat().some(t => /^활주로 샘플 03\/21 \(2400 × 45 m\)$/.test(t.name))];
        const keep = [e.rwy, e._dispRwy]; e.rwy = null; delete e._dispRwy; renderSideProfile(e, 0, S.grid.N - 1); await new Promise(res => setTimeout(res, 300));
        o.disp = [lay().shapes.some(sh => sh.type === 'rect' && sh.yref === 'y'), /그림용/.test(lay().annotations.find(a => /평면 경로/.test(a.text)).text)];
        S.cfg.runways = []; const ra = S.cfg.rwyAuto; S.cfg.rwyAuto = false; delete e._dispRwy; renderSideProfile(e, 0, S.grid.N - 1); await new Promise(res => setTimeout(res, 300)); o.none = /활주로 없음/.test(lay().annotations.find(a => /평면 경로/.test(a.text)).text);
        [e.rwy, e._dispRwy] = keep; S.cfg.rwyAuto = ra; S.cfg.runways = [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' }];
        $('#evtSel').value = 'ld:0'; renderEvt(); await new Promise(res => setTimeout(res, 300));
        const gl = dat().find(t => /^활공각/.test(t.name)) || null, box = lay().shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 150);
        o.ld = [gl, !!box && [box.x1, box.y0, box.y1], lay().xaxis.range[1] >= 2400];
        showTab('ov'); await new Promise(res => setTimeout(res, 300));
        const sl = $('#ovAlt').data.filter(t => t.legendrank >= 2000), SM = sysModeStats();
        o.ov = [sl.map(t => t.name), sl.map(t => t.marker.color).join() === SM.values.map(sysColor).join(), $('#ovAlt').layout.showlegend];
        return o;
      });
      is('이륙 그림 구간: 자동이륙 방식(2)이 처음 켜진 점부터 (활주이동 1 은 뺌) → 반대쪽 EOR + 216 m', r.ato, [true, true, true, true, '자동이륙 시작', '반대쪽 EOR + 216 m']);
      is('이륙 평면 경로 = 자동이륙 방식 선만', r.plan, [['방식 2'], true]);
      is('평면 경로에 활주로 (2400 m) · 양 끝 번호 03 · 21 · 범례 칸', r.rwy, [true, 2400, ['<b>03</b>', '<b>21</b>'], true]);
      is('판정 활주로가 없어도 가까운 활주로를 그림용으로 그림 · 제목에 표시', r.disp, [true, true]);
      is('활주로가 하나도 없으면 제목에 "활주로 없음"', r.none, true);
      is('착륙: 활공각 선은 그대로 없음 (v0.50 사용자 결정) · 목표 상자 150~450 m ±10 m · 활주로 끝까지 보임', r.ld, [null, [450, -10, 10], true]);
      is('개요 고도 · 속도: 체계모드 범례 3칸 (v0.64 이름 = 지상모드 …) · 배경색과 같은 색', r.ov, [['지상모드', '임무모드', '착륙모드'], true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
