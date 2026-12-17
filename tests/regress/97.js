'use strict';
/* 회귀 사례 97 (0.92.1, 사용자: 기준중량 · 연료 좌 · 동체 · 우 · 제빙액이 다 있는데 전체 중량이 '그 시각 연료·제빙액 값 없음'):
 *  연료 · 제빙액 · 임무장비 열이 바뀔 때만 · 드물게 기록되어 이륙 시작(약 60 s) 앞뒤 샘플 간격이 공백 기준(샘플 간격 5배)을 넘는 자료.
 *  연료 좌 · 우 100, 동체 50 은 0~10 s 와 150 s 뒤에만, 제빙액 20 은 0~5 s, 임무장비 1 = 55 는 2~3 s (조종사가 넣을 때만) 기록.
 *  → 그 앞 마지막 기록 값: 1000 + 100 + 50 + 100 + 20 + 55 = 1325 kg. 개요 카드에 이륙 중량 · 착륙 중량 */
module.exports = {
  id: '97', title: '97 드문 기록 중량 항목 (연료 · 제빙액 · 임무장비): 마지막 기록 값 · 개요 이륙 · 착륙 중량',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), on = t => Math.abs(t - Math.round(t)) < 1e-6 && (t <= 10 || t >= 150);
    const csv = 'FUEL_QTY_L,FUEL_QTY_R,FUEL_QTY_FUS,DEICE_QTY_KG,PAYLOAD_1_WT [kg],' + base.head + '\n' + base.rows.map(([t, r]) => {
      const it = Math.abs(t - Math.round(t)) < 1e-6;
      return [on(t) ? (t < 150 ? 100 : 90).toFixed(1) : '', on(t) ? (t < 150 ? 100 : 90).toFixed(1) : '', on(t) ? '50.0' : '', it && t <= 5 ? '20.0' : '', it && t >= 2 && t <= 3 ? '55.0' : ''].join(',') + ',' + r;
    }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      S.files = []; await loadFiles([new File([csv], 'sparse.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      set('acBaseW', 1000); set('acPay1', 20); set('acMtow', 1320); set('acMlw', 1400);
      const e = S.ev.TO[0], P = e.pts.R.t, old = ['fuel_l', 'deice', 'pay1'].map(k => isFinite(sigAt(k, P)));
      const W = evWeight(e); o.to = [old.join(), +W.w.toFixed(3), W.why, W.payload, W.held.map(x => x.k).join()];
      showTab('ov'); renderOverview(); const kt = $('#ovKpis').innerText;
      o.ov = [/이륙 중량 \(이륙 시작\)\s*1325\.0 kg/.test(kt), /착륙 중량 \(접지\)\s*\d+\.\d kg/.test(kt), !!$('#ovKpis .bad')];
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await new Promise(res => setTimeout(res, 300)); const tt = $('#tab-evt').innerText;
      o.card = [/전체 중량[^\n]*1325\.0/.test(tt), /연료 좌[^\n]*그 시각 기록이 없어/.test(tt)];
      return o;
    }, [csv, RUNWAYS]);
    is('보간으로는 이륙 시작 시각 값이 없음 (공백) → 마지막 기록 값으로 1325 kg, 설정 임무장비 1 (20) 은 자료 55 가 대신', r.to, ['false,false,false', 1325, '', 0, 'fuel_l,fuel_c,fuel_r,deice,pay1']);
    is('개요 카드: 이륙 중량 1325.0 kg (최대이륙중량 1320 초과 → 빨강) · 착륙 중량', r.ov, [true, true, true]);
    is('이착륙 탭: 전체 중량 · 기록 값을 가져온 시각 안내', r.card, [true, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
