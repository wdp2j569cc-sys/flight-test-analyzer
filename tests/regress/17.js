'use strict';
/* 회귀 사례 17 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '17', title: "17 ICD 사전 (Access .accdb 바로 읽기) → 열 자동 판단·단위·조종방식 이름·범위 점검",
  needs: ["15"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { path, ICD_MODES, FIX, sortObj, b64, is, analyze, checkCore, browser } = T;
    const { cryptic, wantMap } = T.shared;
    let r;
    r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(FIX, 'esicd_sample.accdb'))] });
    checkCore(r);
    is('ICD 표 쓰임 자동 판단', r.icd && r.icd.tables, ['TB_ENUM:enum', 'TB_MESSAGE:none', 'TB_PARAMETER:param', 'TB_REVISION:none']);
    is('ICD 파라미터 수', r.icd && r.icd.n, 3012);
    is('열 11개 모두 ICD 설명으로 판단', sortObj(r.map), sortObj(wantMap));
    is('신뢰도 모두 높음', Object.keys(wantMap).filter(k => r.conf[k] !== '높음'), []);
    is('ICD 단위 (ft·kt·km/h·m·deg)', [r.units.alt_msl, r.units.gs, r.units.eas, r.units.radalt, r.units.lat], ['ft', 'kt', 'km/h', 'm', 'deg']);
    is('조종방식 이름 = ICD 열거값', [1, 2, 3, 4, 5].map(v => r.modeNames[v]), [1, 2, 3, 4, 5].map(v => ICD_MODES[v]));
    is('ICD 범위 밖 검출 (EAS 최대 120 km/h)', r.qrows.filter(x => /ICD 범위/.test(x)).map(x => x.split(':')[0]), ['주의 대기속도 EAS']);
    is('분석 기록에 ICD', r.record.icd && [r.record.icd.files[0].name, r.record.icd.params], ['esicd_sample.accdb', 3012]);

  },
};
