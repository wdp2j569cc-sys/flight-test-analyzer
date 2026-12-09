'use strict';
/* 회귀 사례 11 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '11', title: "11 열 자동 판단 + 단위 변환 (기본 자료, 열 지정 없이)",
  async run(T) {
    const { analyze, checkCore, browser, main } = T;
    let r;
    r = await analyze(browser, main, { map: false }); checkCore(r);
  },
};
