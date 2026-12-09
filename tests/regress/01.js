'use strict';
/* 회귀 사례 1 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '1', title: "1 기본 (주기 50/25/10/5/2 Hz 혼합)",
  async run(T) {
    const { is, analyze, checkCore, browser, main } = T;
    let r;
    r = await analyze(browser, main); checkCore(r);
    is('품질 경고·주의 없음', [r.quality.warn, r.quality.caution, r.qrows], [0, 0, []]);
    const rec1 = r.record;

    Object.assign(T.shared, { rec1 });
  },
};
