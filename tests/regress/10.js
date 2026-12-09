'use strict';
/* 회귀 사례 10 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '10', title: "10 분석 기록 재현 (기록 열기 → 같은 파일 → 결과 비교)",
  needs: ["1"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { is, analyze, contractMissing, browser, main } = T;
    const { rec1 } = T.shared;
    let r;
    is('MATLAB 이 이름으로 읽는 기록 필드 · 판정 항목 (matlab/fta_contract.json) 모두 있음', contractMissing(rec1, ['always']), []);
    r = await analyze(browser, main, { record: rec1 });
    is('재현 확인 일치', r.repro && r.repro.ok, true);
    if (r.repro && !r.repro.ok) console.log(r.repro.diff.slice(0, 10));
    r = await analyze(browser, main, { record: rec1, cfg: { toHeight: 20 } });
    is('설정이 다르면 차이 검출', r.repro && !r.repro.ok && r.repro.diff.some(x => /toHeight/.test(x)), true);

  },
};
