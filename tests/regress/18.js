'use strict';
/* 회귀 사례 18 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '18', title: "18 ICD 표를 CSV 로 내보낸 파일 (EUC-KR, 한글 열 이름, 열거값이 한 칸에)",
  needs: ["15"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { path, FIX, sortObj, b64, is, analyze, checkCore, browser } = T;
    const { cryptic, wantMap } = T.shared;
    let r;
    r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(FIX, 'icd_export_euckr.csv'))] });
    checkCore(r);
    is('열 11개 모두 판단', sortObj(r.map), sortObj(wantMap));
    is('한 칸 열거값 "1:지상대기, 2:자동이륙…"', r.icd && r.icd.mode && [r.icd.mode[1], r.icd.mode[2]], ['지상대기', '자동이륙']);
    is('조종방식 이름', r.modeNames[2], '자동이륙');

  },
};
