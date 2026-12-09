'use strict';
/* 회귀 사례 14 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '14', title: "14 STANAG 4586 형식 (rad·m/s, U/V 성분, epoch 시간, 열 지정 없이)",
  async run(T) {
    const { makeStanag, toCsv, X, near, is, analyze, checkCore, browser } = T;
    let r;
    r = await analyze(browser, [['stanag.csv', toCsv(makeStanag())]], { map: false }); checkCore(r, { skipModes: true });
    is('STANAG 파일로 판단', r.stanag, true);
    is('위경도 단위 rad', [r.units.lat, r.units.lon], ['rad', 'rad']);
    is('GS 를 U·V 성분으로 합성', r.gsLabel, 'Ground Speed (북·동 성분 합성)');
    is('조종방식 이름 = #106 값 이름', [r.modeNames[21], r.modeNames[11], r.modeNames[19]], ['Launch', 'Waypoint', 'Autoland Engage']);
    near('조종방식 Launch(21) 사용 시간 s', r.modes && r.modes[21], X.modes[2], 0.6);

  },
};
