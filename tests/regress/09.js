'use strict';
/* 회귀 사례 9 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '9', title: "9 WOW 없음 (레이더 고도 < 0.5 m 로 대체)",
  async run(T) {
    const { makeFlight, toCsv, near, is, analyze, browser } = T;
    let r;
    r = await analyze(browser, [['nowow.csv', toCsv(makeFlight({ noWow: true }))]], { cfg: {} });
    is('JS 오류 없음', r.errs, []);
    near('이륙 시각 s (RA 0.5 m)', r.liftoff, 80 + 0.5 / 5, 0.12);
    near('접지 시각 s (RA 0.5 m)', r.touchdown, 400 - 0.5 / 3, 0.12);

  },
};
