'use strict';
/* 회귀 사례 7 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '7', title: "7 행 순서 뒤섞임",
  async run(T) {
    const { toCsv, is, analyze, checkCore, browser, base } = T;
    let r;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shuf = base.rows.slice(); for (let i = shuf.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuf[i], shuf[j]] = [shuf[j], shuf[i]]; }
    r = await analyze(browser, [['shuffled.csv', toCsv(base, shuf)]]); checkCore(r);
    is('시간 역순 경고', r.qrows.some(x => /시간 역순/.test(x)), true);

  },
};
