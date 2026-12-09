'use strict';
/* 회귀 사례 2 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '2', title: "2 접지 후 바운스",
  async run(T) {
    const { makeFlight, toCsv, is, analyze, checkCore, browser } = T;
    let r;
    r = await analyze(browser, [['bounce.csv', toCsv(makeFlight({ bounce: true }))]]); checkCore(r);
    is('바운스 횟수', r.bounces, 1);

  },
};
