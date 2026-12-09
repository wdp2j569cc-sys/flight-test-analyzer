'use strict';
/* 회귀 사례 12 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '12', title: "12 GS 는 kt, 고도는 ft (열 이름에서 단위 판단 → km/h·m 로 변환)",
  async run(T) {
    const { makeFlight, toCsv, analyze, checkCore, browser } = T;
    let r;
    r = await analyze(browser, [['imperial.csv', toCsv(makeFlight({ imperial: true }))]], { map: false }); checkCore(r, { distTol: 0.5 });

  },
};
