'use strict';
/* 회귀 사례 31 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '31', title: "31 결과 불확도 (표본 주기·센서 정확도 → ± 95 %)",
  async run(T) {
    const { X, near, is, analyze, checkCore, browser, main } = T;
    let r;
    // ---- v0.20 검증·사용성 ----
    r = await analyze(browser, main, { post: `
      const e = S.ev.TO[0], l = S.ev.LD[0], ue = eventUnc(e), ul = eventUnc(l);
      return { P: [sigPeriod('wow_l'), sigPeriod('brake'), sigPeriod('gs'), S.grid.dt], v: [e.pts.R.gs, e.pts.L.gs, l.pts.D.gs, l.pts.E.gs], rollT: [e.rollT, l.rollT],
        U: [ue.rollU, ue.tU, ul.rollU, ul.tU, ul.sinkU], chk: ue.chk && ue.chk.ok, notes: [...ue.notes, ...ul.notes], rows: evtUncRows(e).length,
        rec: analysisRecord().results.landings[0], diff: cfgDiff().map(x => x.k), html: (renderOverview(), 0) || /기본값과 다른 판정 설정 [0-9]+개/.test($('#ovQuality').innerHTML) };` });
    checkCore(r);
    {
      const p = r.post, [Pw, Pb, Pg, dt] = p.P, ms = x => Math.abs(x) / 3.6, s12 = Math.sqrt(12);
      const U = c => 2 * Math.sqrt(c.reduce((a, x) => a + x * x, 0));
      const toU = U([Pb * ms(p.v[0]) / s12, Pw * ms(p.v[1]) / s12, Math.hypot(ms(p.v[0]), ms(p.v[1])) * dt / s12, 0.36 / 3.6 * p.rollT[0]]);
      const ldU = U([Pw * ms(p.v[2]) / s12, Pg * ms(p.v[3]) / s12, Math.hypot(ms(p.v[2]), ms(p.v[3])) * dt / s12, 0.36 / 3.6 * p.rollT[1]]);
      near('이륙 지상활주 U (따로 계산한 값과 같음)', p.U[0], toU, 1e-9);
      near('착륙 지상활주 U (따로 계산한 값과 같음)', p.U[2], ldU, 1e-9);
      near('이륙·접지 시각 U = 2 × 0.02/√12', p.U[1], 2 * 0.02 / s12, 1e-6);
      near('강하율 U = 2 × √2 × 0.15 / 1 s (v0.31 구간 1 s)', p.U[4], 2 * Math.SQRT2 * 0.15 / 1, 1e-9);
      is('U 가 참값을 덮음 (|이륙 거리 − 400| ≤ U, |착륙 거리 − 참값| ≤ U)', [Math.abs(r.rollDist - X.rollDist) <= p.U[0], Math.abs(r.ldRollDist - X.ldRollDist) <= p.U[2]], [true, true]);
      is('GS 적분 ↔ 직선거리 일치 · 경고 없음', [p.chk, p.notes], [true, []]);
      is('상세 표에 불확도 행', p.rows >= 6, true);
      is('분석 기록에 불확도', [typeof p.rec.rollU, typeof p.rec.tU, typeof p.rec.sinkU], ['number', 'number', 'number']);
      is('기본값과 다른 설정 목록 (atoMode)', [p.diff, p.html], [['atoMode'], true]);
    }
    r = await analyze(browser, main, { cfg: { uGs: 3.6 }, post: `return eventUnc(S.ev.TO[0]).roll[3][1];` });
    near('GS 센서 3.6 km/h → 거리 성분 = 1 m/s × 활주 시간', r.post, X.liftoff - X.rollStart, 0.15);

  },
};
