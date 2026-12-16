'use strict';
/* 회귀 사례 93 (0.90.6, 사용자 요청)
 *  ① 좌 · 우 탱크 열과 이름에 '동체'가 없는 연료량 열(PFMU1 FUEL QTY) → 그 열은 '연료량 동체', 총 연료량 = 좌 + 우 + 동체 합성
 *     이륙 · 착륙 중량 = 기준중량 + 연료 좌 + 연료 우 + 연료 동체 (+ 제빙액)
 *  ② 이중 계통 EECU · PFMU · EGI · FLCC: #2 열은 같은 항목의 짝으로 묶이고, 다른 항목에 잘못 지정되지 않음
 *  ③ 사용자가 그 열을 '연료량'에 손으로 지정해도 분석에서는 동체 탱크로 봄 */
module.exports = {
  id: '93', title: '93 연료량 열 → 연료량 동체 · 총 연료량 = 좌 + 우 + 동체 · 이중 계통 EECU · PFMU · FLCC',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), FL = t => 100 - 0.01 * t;
    const head = 'PFMU1 좌측 연료탱크 연료량,PFMU1 우측 연료탱크 연료량,PFMU1 FUEL QTY,PFMU2 좌측 연료탱크 연료량,PFMU2 우측 연료탱크 연료량,PFMU2 FUEL QTY,EECU1 엔진 회전수 [rpm],EECU2 엔진 회전수 [rpm],FLCC1 피치각 [deg],FLCC2 피치각 [deg]';
    const csv = head + ',' + base.head + '\n' + base.rows.map(([t, r]) => [FL(t), FL(t), 50, FL(t) + 1, FL(t) + 1, 51, 2000, 2001, 1, 1.1].map(x => x.toFixed(3)).join(',') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, H = k => (S.map[k] && unref(S.map[k]).h) || '';
      S.files = []; await loadFiles([new File([csv], 'pfmu.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('acBaseW', 1000);
      const W = evWeight(S.ev.TO[0]), WL = evWeight(S.ev.LD[0]), row = verdictRows().find(q => /이륙 중량/.test(q.item)), t = S.ev.TO[0].pts.R.t;
      o.map = [H('fuel'), H('fuel_l'), H('fuel_r'), H('fuel_c'), H('rpm'), H('pitch')];
      o.w = [W.parts.map(x => x.n).join(' + '), +W.w.toFixed(3), row && row.val, +WL.w.toFixed(3) === +(1000 + WL.parts.reduce((a, x) => a + x.v, 0)).toFixed(3), WL.parts.length];
      o.tot = [S.sig.fuel && S.sig.fuel.label, +sigAt('fuel', t).toFixed(3), +(sigAt('fuel_l', t) + sigAt('fuel_r', t) + sigAt('fuel_c', t)).toFixed(3)];
      const P = redPairs(); o.red = ['fuel_l', 'fuel_r', 'fuel_c', 'rpm', 'pitch'].map(k => P[k] ? P[k].fam + ':' + unref(P[k].r2).h : '');
      o.notUsed2 = Object.values(S.map).filter(Boolean).map(r => unref(r).h).filter(h => /PFMU2|EECU2|FLCC2/.test(h));
      // ③ 손으로 '연료량'에 지정
      S.map.fuel = S.map.fuel_c; S.map.fuel_c = ''; await runAnalysis();
      o.manual = [!!S.sig.fuel_c && S.sig.fuel_c.label, S.sig.fuel && S.sig.fuel.label, +evWeight(S.ev.TO[0]).w.toFixed(3)];
      return o;
    }, [csv, RUNWAYS]);
    is('① 이름에 동체가 없는 연료량 열 → 연료량 동체, 좌 · 우 · 회전수 · 피치는 #1 계통 열', r.map, ['', 'PFMU1 좌측 연료탱크 연료량', 'PFMU1 우측 연료탱크 연료량', 'PFMU1 FUEL QTY', 'EECU1 엔진 회전수 [rpm]', 'FLCC1 피치각 [deg]']);
    is('① 이륙 중량 = 기준중량 + 연료 좌 + 연료 동체 + 연료 우 (판정 줄도 같은 값), 착륙 중량도 네 항목 합', [r.w[0], r.w[1] > 1240 && r.w[1] < 1250, r.w[2] === r.w[1], r.w[3], r.w[4]], ['연료 좌 + 연료 동체 + 연료 우', true, true, true, 3]);
    is('① 총 연료량 = 좌 + 우 + 동체 합성 (같은 시각 값이 세 탱크 합)', [r.tot[0], r.tot[1] === r.tot[2]], ['총 연료량 (좌 + 우 + 동체 합성)', true]);
    is('② 이중 계통 EECU · PFMU · FLCC: #2 열은 같은 항목의 짝', r.red, ['PFMU:PFMU2 좌측 연료탱크 연료량', 'PFMU:PFMU2 우측 연료탱크 연료량', 'PFMU:PFMU2 FUEL QTY', 'EECU:EECU2 엔진 회전수 [rpm]', 'FLCC:FLCC2 피치각 [deg]']);
    is('② #2 계통 열은 다른 항목에 지정되지 않음', r.notUsed2, []);
    is('③ 손으로 연료량에 지정해도 좌 · 우 탱크가 있으면 동체 탱크로 계산', [r.manual[0], r.manual[1], r.manual[2] === r.w[1]], ['연료량 동체(중앙)', '총 연료량 (좌 + 우 + 동체 합성)', true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
