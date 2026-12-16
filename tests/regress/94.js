'use strict';
/* 회귀 사례 94 (0.90.8, 기술 부채 §37 항목 2)
 *  좌 · 우 탱크 열과 함께 **전체 합계** 연료량 열(TOTAL FUEL QTY)이 있을 때: 동체 탱크로 옮기지 않음 (옮기면 좌 + 우가 두 번 더해짐)
 *  → 이륙 중량 = 기준중량 + 연료 좌 + 연료 우, 총 연료량 = 좌 + 우 합성, 품질 점검에 '합계 열을 쓰지 않음' 주의 */
module.exports = {
  id: '94', title: '94 전체 합계 연료량 열은 동체 탱크로 옮기지 않음 (두 번 더하기 막기)',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), FL = t => 100 - 0.01 * t;
    const csv = 'LH FUEL QTY [kg],RH FUEL QTY [kg],TOTAL FUEL QTY [kg],' + base.head + '\n' +
      base.rows.map(([t, r]) => [FL(t), FL(t), 2 * FL(t)].map(x => x.toFixed(3)).join(',') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, H = k => (S.map[k] && unref(S.map[k]).h) || '';
      S.files = []; await loadFiles([new File([csv], 'total.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const el = document.querySelector('[data-cfg="acBaseW"]'); el.value = 1000; el.dispatchEvent(new Event('change', { bubbles: true }));
      const W = evWeight(S.ev.TO[0]), t = S.ev.TO[0].pts.R.t;
      o.map = [H('fuel_l'), H('fuel_r'), H('fuel_c')];
      o.w = [W.parts.map(x => x.n).join(' + '), +W.w.toFixed(3) === +(1000 + sigAt('fuel_l', t) + sigAt('fuel_r', t)).toFixed(3)];
      o.tot = [S.sig.fuel && S.sig.fuel.label, !!S.sig.fuel_c];
      const q = S.quality.rows.find(x => /TOTAL FUEL QTY/.test(x.sig) && /합계/.test(x.note || ''));
      o.q = q ? [q.status, q.value] : null;
      // 손으로 동체 탱크에 지정하면 그대로 동체 (사용자 판단 우선)
      const sel = k => document.querySelector(`[data-map="${k}"]`), tot = sel('fuel').value; sel('fuel_c').value = tot; sel('fuel').value = ''; await runAnalysis();
      o.manual = [!!S.sig.fuel_c, S.sig.fuel && S.sig.fuel.label];
      return o;
    }, [csv, RUNWAYS]);
    is('좌 · 우 탱크는 그대로, 합계 열은 동체 탱크로 지정하지 않음', r.map, ['LH FUEL QTY [kg]', 'RH FUEL QTY [kg]', '']);
    is('이륙 중량 = 기준중량 + 연료 좌 + 연료 우 (합계를 더하지 않음)', r.w, ['연료 좌 + 연료 우', true]);
    is('총 연료량 = 좌 + 우 합성, 동체 신호 없음', r.tot, ['총 연료량 (좌 + 우 합성)', false]);
    is('품질 점검: 합계 열을 쓰지 않았다는 주의', r.q, ['주의', '좌 · 우 탱크 합으로 대신함']);
    is('손으로 동체 탱크에 지정하면 그대로 동체', r.manual, [true, '총 연료량 (좌 + 우 + 동체 합성)']);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
