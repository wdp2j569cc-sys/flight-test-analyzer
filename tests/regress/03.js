'use strict';
/* 회귀 사례 3 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '3', title: "3 자정 넘김 (23:56 시작, 한 파일)",
  async run(T) {
    const { makeFlight, toCsv, analyze, checkCore, browser } = T;
    let r;
    const night = makeFlight({ start: 23 * 3600 + 56 * 60 });
    r = await analyze(browser, [['night.csv', toCsv(night)]]); checkCore(r);

    Object.assign(T.shared, { night });
  },
};
