'use strict';
/* 회귀 사례 95 (0.91.0, 사용자 요청): 총 중량 = 기준중량 + 임무장비 1~4 (비행마다 정해진 값, 입력 칸) + 연료 좌 · 우 · 동체 + 제빙액
 *  연료 좌 · 우 = 100 − 0.01 t, 동체 50, 제빙액 20 (kg, 1 Hz). 이륙 시작 60 s → 99.4 × 2 + 50 + 20 = 268.8
 *  기준중량 1000 + 임무장비 20 · 0 · 7.5 · 5 (= 32.5) → 이륙 중량 1301.3 kg. 최대이륙중량 1300 이면 임무장비 때문에 부적합 */
module.exports = {
  id: '95', title: '95 임무장비 1~4 입력 칸: 총 중량 = 기준중량 + 임무장비 + 연료 3탱크 + 제빙액',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), FL = t => 100 - 0.01 * t;
    const csv = 'FUEL_QTY_L,FUEL_QTY_R,FUEL_QTY_FUS,DEICE_QTY_KG,' + base.head + '\n' + base.rows.map(([t, r]) =>
      (Math.abs(t - Math.round(t)) < 1e-6 ? [FL(t), FL(t), 50, 20].map(x => x.toFixed(3)).join(',') : ',,,') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const row = () => verdictRows().find(q => q.ev === '이륙 #1' && /이륙 중량/.test(q.item));
      S.files = []; await loadFiles([new File([csv], 'pay.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      o.boxes = [1, 2, 3, 4].map(i => !!document.querySelector(`#acBox [data-cfg="acPay${i}"]`));
      set('acBaseW', 1000); set('acMtow', 1300);
      const w0 = evWeight(S.ev.TO[0]); o.before = [+w0.w.toFixed(3), row().st];
      set('acPay1', 20); set('acPay2', 0); set('acPay3', 7.5); set('acPay4', 5);
      const w1 = evWeight(S.ev.TO[0]), q = row();
      o.after = [+w1.w.toFixed(3), w1.payload, [...w1.pays, ...w1.parts].map(x => x.n).join(' + ')];
      o.row = [q.val, q.st, /임무장비 1 20\.0 \+ 임무장비 3 7\.5 \+ 임무장비 4 5\.0 \+ 연료 좌/.test(q.basis)];
      o.cfg = [S.cfg.acPay1, S.cfg.acPay2, S.cfg.acPay3, S.cfg.acPay4];
      const R = analysisRecord(); o.rec = [R.criteria.aircraft.payload, R.results.takeoffs[0].speeds.weight.payload, R.results.takeoffs[0].speeds.weight.w];
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await new Promise(res => setTimeout(res, 300)); const tt = $('#tab-evt').innerText;
      o.card = [/전체 중량 = 기준중량 \+ 임무장비 \+ 연료 \+ 제빙액[^\n]*1301\.3/.test(tt), /임무장비 3[^\n]*7\.5/.test(tt), /임무장비 2/.test(tt)];
      return o;
    }, [csv, RUNWAYS]);
    is('기체 제원에 임무장비 1~4 입력 칸 4개', r.boxes, [true, true, true, true]);
    is('임무장비를 넣기 전: 1000 + 268.8 = 1268.8 kg · 최대이륙중량 1300 이내 적합', r.before, [1268.8, 'ok']);
    is('임무장비 20 · 0 · 7.5 · 5 → 1301.3 kg, 넣은 칸만 항목 (0 은 뺌)', r.after, [1301.3, 32.5, '임무장비 1 + 임무장비 3 + 임무장비 4 + 연료 좌 + 연료 동체 + 연료 우 + 제빙액']);
    is('판정 줄: 1301.3 kg 부적합, 근거 글에 임무장비 값', r.row, [1301.3, 'bad', true]);
    is('설정에 저장 (프로필로 비행마다)', r.cfg, [20, 0, 7.5, 5]);
    is('분석 기록: 기체 제원 임무장비 4개 · 이륙 중량의 임무장비 합 · 총 중량', r.rec, [[20, 0, 7.5, 5], 32.5, 1301.3]);
    is('이착륙 탭 중량 표에 임무장비 줄 (0 인 임무장비 2 는 없음)', r.card, [true, true, false]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
