'use strict';
/* 회귀 사례 76 (v0.75): 비행 성능 — 대기 상태(계산 신호) · 순항 · 상승 · 하강 · 엔진 추세 화면 · 설정 · 기록. 실행기: tests/run.js
 * 계산 값은 단위 시험(tests/unit/run.js perf.js 절)이 손계산으로 봄 — 여기는 화면 연결 · 분석 순서 · 기록 · 식 하나를 시험 쪽에서 따로 계산 */
module.exports = {
  id: '76', title: '76 v0.75: 비행 성능 — 표준대기 온도 차 · 밀도고도 신호 · 순항 · 상승한도 · 하강 · 엔진 보정 회전수 · 기록',
  async run(T) {
    const { URL, is, browser, contractMissing } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample();
      // 샘플 FCC 에 외기 20 °C · 스로틀 65 · 회전수 2000 · 연료 유량 300 L/h · 연료량 좌우 400 kg 를 붙임
      const L = smp.fcc.split('\n').filter(Boolean);
      const fcc = [L[0] + ',OAT_C,THROTTLE,ENG_RPM,FUEL_FLOW_LPH,FUEL_QTY_L_kg,FUEL_QTY_R_kg', ...L.slice(1).map(ln => `${ln},20,65,2000,300,400,400`)].join('\n');
      const run = async (csv) => {
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([csv])); await addFile('gps.csv', new Blob([smp.gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
        cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      };
      await run(fcc);
      o.map = ['oat', 'thr', 'rpm', 'ff'].map(k => !!S.sig[k]);
      const g = S.grid, H = g.v.alt_msl, P = S.perf, K = 2.25577e-5;
      // 계산 신호: 시험 쪽 식으로 따로 (표준대기 온도 15 − 0.0065 h, σ = (1 − K h)^5.25588 ÷ (293.15/288.15), 밀도고도 = (1 − σ^(1/4.25588)) / K)
      let eDev = 0, eDa = 0, n = 0;
      for (let i = 0; i < g.N; i++) {
        if (!isFinite(H[i])) continue; n++;
        eDev = Math.max(eDev, Math.abs(g.v['p:isaDev'][i] - (20 - (15 - 0.0065 * H[i]))));
        const sg = Math.pow(1 - K * H[i], 5.25588) / (293.15 / 288.15); eDa = Math.max(eDa, Math.abs(g.v['p:densAlt'][i] - (1 - Math.pow(sg, 1 / 4.25588)) / K));
      }
      o.sig = [n > 1000, eDev, eDa, S.sig['p:isaDev'].unit, S.sig['p:densAlt'].label, !!S.sig['p:sigma'], S.sig['p:isaDev'].derived];
      o.st = [!!S.ev.st, P.tasSrc, P.rocSrc, P.atm.oat];
      o.clb = [P.climb.segs.length >= 1, P.climb.bins.length >= 1, P.climb.descent.length >= 1];
      const thA = 293.15 / 288.15;
      o.eng = [P.engine.length, P.engine[0] && P.engine[0].thr, P.engine[0] && P.engine[0].rpm, P.engine[0] && +(P.engine[0].rpmC).toFixed(6), +(2000 / Math.sqrt(thA)).toFixed(6)];
      o.cru = [P.cruise.segs.length, P.cruise.segs.every(s => s.kgh > 0 && isFinite(s.srAir) && s.fuel > 790 && s.fuel <= 800)];
      // 공중만: 엔진 칸 시간 ≤ 이륙 ~ 접지 시간
      o.air = [P.engine[0].sec <= S.ev.LD[0].pts.D.t - S.ev.TO[0].pts.L.t + 1];
      showTab('tool'); TOOL.sub = 'perf'; renderTool();
      await new Promise(res => setTimeout(res, 300)); const el = $('#tool-perf');
      o.tool = [!!$('#perfEng'), !!$('#perfClb'), !!$('#perfDsc'), /표준대기 온도 차 평균 <b>/.test(el.innerHTML), !!$('#perfCopy'), $$('#tool-perf [data-perf]').length, ($('#perfEngRpm').data || []).length];
      // 설정 칸: 상승 최소 시간 3600 → 상승 구간 없음 · 저장됨 · 다시 분석 알림 없음 (바로 반영)
      const inp = $('#tool-perf [data-perf="clbDur"]'); inp.value = '3600'; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(res => setTimeout(res, 50));
      o.set = [S.cfg.clbDur, loadLS('fta.cfg').clbDur, S.perf.climb.segs.length, /상승률이 기준 넘게/.test($('#tool-perf').textContent), pendingChanges()];
      const inp2 = $('#tool-perf [data-perf="clbDur"]'); inp2.value = ''; inp2.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(res => setTimeout(res, 50));
      o.def = [S.cfg.clbDur];
      const rec = analysisRecord(), rp = rec.results.perf; o.rec = rec;
      o.recP = [!!rp, JSON.stringify(rp) === JSON.stringify(perfRecOn(dataOf())), rp.engine.length, rp.atmosphere.oat, rp.tasSource];
      // 외기 열 없으면: 계산 신호 없음 · 표준 온도로
      await run(smp.fcc);
      o.noOat = [!!S.sig['p:isaDev'], !!S.sig['p:densAlt'], S.perf.atm.oat, isNaN(S.perf.atm.isaDevMean), S.perf.engine.length];
      return o;
    });
    is('열 자동 판단: 외기온도 · 스로틀 · 회전수 · 연료 유량', r.map, [true, true, true, true]);
    is('계산 신호 표준대기 온도 차 (°C) · 밀도고도 · 밀도비 σ — 시험 쪽 식과 1e-6 안', [r.sig[0], r.sig[1] < 1e-6, r.sig[2] < 1e-6, r.sig[3], r.sig[4], r.sig[5], r.sig[6]], [true, true, true, '°C', '밀도고도', true, true]);
    is('이착륙 뒤 다시 계산 (공중 구분 있음) · TAS = EAS ÷ √σ · 상승률 = 기압고도 미분', r.st, [true, 'EAS ÷ √σ', '기압고도 미분 (±1 s)', true]);
    is('상승 구간 · 고도 칸 · 하강 구간이 있음', r.clb, [true, true, true]);
    is('엔진: 스로틀 65 한 칸 · 회전수 2000 · 보정 회전수 = 2000/√(293.15/288.15)', r.eng, [1, 65, 2000, r.eng[4], r.eng[4]]);
    is('엔진 칸은 공중 시간 안', r.air, [true]);
    is('순항 구간마다 kg/h · 비항속거리 · 남은 연료 (800 kg 이하)', r.cru[1], true);
    is('도구 탭 "비행 성능": 엔진 · 상승 · 하강 표 · 대기 요약 · 표 복사 · 설정 칸 9 · 엔진 그래프', r.tool, [true, true, true, true, true, 9, 2]);
    is('설정 "상승 최소 시간" 3600 → 바로 다시 계산 (상승 구간 0 · 안내) · 저장 · 다시 분석 알림 없음', r.set, [3600, 3600, 0, true, null]);
    is('빈 칸이면 기본값 30', r.def, [30]);
    is('분석 기록 results.perf = perfRecOn(지금 자료) · 엔진 1 · 외기 있음 · TAS 근거', r.recP, [true, true, 1, true, 'EAS ÷ √σ']);
    is('MATLAB 약속 경로 (results.perf 포함) 모두 있음 · 계산 오류 없음', [contractMissing(r.rec, ['always']), r.rec.missing], [[], []]);
    is('외기 열 없음: 계산 신호 없음 · 온도 차 없음 · 엔진 추세 없음 (스로틀 열도 없음)', r.noOat, [false, false, false, true, 0]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
