'use strict';
/* 회귀 사례 8 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '8', title: "8 구분자 ; + 따옴표 열 이름",
  async run(T) {
    const { makeFlight, toCsv, analyze, checkCore, browser } = T;
    let r;
    r = await analyze(browser, [['semicolon.csv', toCsv(makeFlight({ delim: ';', quote: true }))]]); checkCore(r);

  },
};
