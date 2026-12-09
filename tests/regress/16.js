'use strict';
/* 회귀 사례 16 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '16', title: "16 ICD 없이: 알아보기 힘든 열 이름은 거의 못 찾음 (대조군)",
  needs: ["15"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { is, analyze, browser } = T;
    const { cryptic } = T.shared;
    let r;
    r = await analyze(browser, cryptic, { map: false });
    is('고도·속도·WOW·조종방식 못 찾음', ['alt_msl', 'eas', 'gs', 'wow_n', 'mode'].filter(k => r.map[k]), []);

  },
};
