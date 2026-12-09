'use strict';
/* 회귀 사례 4 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '4', title: "4 자정에서 나뉜 두 파일 (열 같음 → 이어 붙임 + 다음 날 맞춤)",
  needs: ["3"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { toCsv, is, analyze, checkCore, browser } = T;
    const { night } = T.shared;
    let r;
    const cut = night.rows.findIndex(x => x[1].startsWith('00:00:00.00'));
    r = await analyze(browser, [['night_b.csv', toCsv(night, night.rows.slice(cut))], ['night_a.csv', toCsv(night, night.rows.slice(0, cut))]]); checkCore(r);
    is('자정 맞춤 안내', /자정 넘김 맞춤: night_b\.csv \+1일/.test(r.msg), true);

  },
};
