'use strict';
/* 회귀 사례 96 (0.92.0, 사용자 요청): 조종사가 넣은 임무장비 1~4 무게가 자료 열로 있으면 알아보고 총 중량에 더함
 *  연료 좌 · 우 = 100 − 0.01 t, 동체 50, 제빙액 20, PAYLOAD_1_WT 55, 임무장비3 무게 = 30 s 전 0 · 뒤 12 (kg, 1 Hz). 이륙 시작 60 s
 *  설정 임무장비 1 = 20 (자료 열이 있어 빼짐) · 2 = 8 → 1000 + 268.8 + 8 + 55 + 12 = 1343.8 kg */
module.exports = {
  id: '96', title: '96 임무장비 1~4 자료 열 (조종사 입력): 열 인식 · 총 중량 · 설정 칸과 두 번 더하지 않음',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), FL = t => 100 - 0.01 * t;
    const csv = 'FUEL_QTY_L,FUEL_QTY_R,FUEL_QTY_FUS,DEICE_QTY_KG,PAYLOAD_1_WT [kg],임무장비3 무게,' + base.head + '\n' + base.rows.map(([t, r]) =>
      (Math.abs(t - Math.round(t)) < 1e-6 ? [FL(t), FL(t), 50, 20, 55, t < 30 ? 0 : 12].map(x => x.toFixed(3)).join(',') : ',,,,,') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      S.files = []; await loadFiles([new File([csv], 'pay.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      o.map = ['pay1', 'pay2', 'pay3', 'pay4'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null);
      set('acBaseW', 1000); set('acPay1', 20); set('acPay2', 8);
      const W = evWeight(S.ev.TO[0]);
      o.w = [+W.w.toFixed(3), W.payload, [...W.pays, ...W.parts].map(x => x.n).join(' + ')];
      const R = analysisRecord(), sw = R.results.takeoffs[0].speeds.weight;
      o.rec = [R.criteria.aircraft.payload, sw.payload, sw.parts.pay1, sw.parts.pay3, sw.w];
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await new Promise(res => setTimeout(res, 300)); const tt = $('#tab-evt').innerText;
      o.card = [/전체 중량[^\n]*1343\.8/.test(tt), /임무장비 1 \(자료\)[^\n]*55/.test(tt), /임무장비 2[^\n]*8/.test(tt), /└ 임무장비 1(?! \(자료\))/.test(tt)];
      return o;
    }, [csv, RUNWAYS]);
    is('열 인식: PAYLOAD_1_WT [kg] → 임무장비 1 · 임무장비3 무게 → 임무장비 3', r.map, ['PAYLOAD_1_WT [kg]', null, '임무장비3 무게', null]);
    is('총 중량 1343.8 kg: 설정 2번 8 + 자료 1번 55 · 3번 12 (설정 1번 20 은 자료가 대신)', r.w, [1343.8, 8, '임무장비 2 + 연료 좌 + 연료 동체 + 연료 우 + 제빙액 + 임무장비 1 (자료) + 임무장비 3 (자료)']);
    is('분석 기록: 기체 제원은 설정 그대로 · 중량 임무장비 합은 쓴 설정 칸만 · 자료 값은 중량 항목', r.rec, [[20, 8, 0, 0], 8, 55, 12, 1343.8]);
    is('이착륙 탭 중량 표: 총 중량 · 자료 임무장비 1 · 설정 임무장비 2, 설정 임무장비 1 줄은 없음', r.card, [true, true, true, false]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
