'use strict';
/* 회귀 사례 5 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '5', title: "5 시간 열 두 개 (GPS 는 별도 행·GPS_TIME 만)",
  async run(T) {
    const { makeFlight, toCsv, is, analyze, checkCore, browser } = T;
    let r;
    r = await analyze(browser, [['two_time.csv', toCsv(makeFlight({ twoTime: true }))]]); checkCore(r);
    is('시간 칸 빔 경고 없음', r.qrows.filter(x => /시간 칸 빔/.test(x)), []);

  },
};
