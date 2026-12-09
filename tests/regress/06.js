'use strict';
/* 회귀 사례 6 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '6', title: "6 10초 자료 공백 (순항 중)",
  async run(T) {
    const { toCsv, is, analyze, checkCore, browser, base } = T;
    let r;
    r = await analyze(browser, [['gap.csv', toCsv(base, base.rows.filter(x => x[0] < 200 || x[0] >= 210))]]); checkCore(r);
    is('공백 경고', r.qrows.some(x => /경고 .*공백 1곳, 합 10\.0/.test(x)), true);

  },
};
