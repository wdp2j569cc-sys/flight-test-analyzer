'use strict';
/* 회귀 사례 23 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '23', title: "23 안정 구간 찾기 (고도 ±15 m · EAS ±5 km/h · 20초 이상, 비행 중)",
  needs: ["21"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { near, is, analyze, browser } = T;
    const { toolFlight, toolMore } = T.shared;
    let r;
    r = await analyze(browser, toolFlight, { more: toolMore, cfg: { steady: { crit: [{ k: 'alt_msl', tol: 15, on: true }, { k: 'eas', tol: 5, on: true }], minDur: 20, air: true, sameMode: false, out: ['alt_msl', 'eas'] } },
      post: `runSteady(); return TOOL.steady.rows.map(r => ({ t0: r.t0 - S.t0, t1: r.t1 - S.t0, alt: r.st[0].mean }));` });
    is('구간 1개', r.post && r.post.length, 1);
    // 고도 420~450 m 인 구간: 상승 중 420 m(134 s) ~ 강하 중 420 m(310 s)
    near('시작 s', r.post && r.post[0] && r.post[0].t0, 134, 0.1);
    near('끝 s', r.post && r.post[0] && r.post[0].t1, 310, 0.1);

  },
};
