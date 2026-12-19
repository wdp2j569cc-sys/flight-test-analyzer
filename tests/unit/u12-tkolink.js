'use strict';
/* 단위 시험 묶음: tkolink.js 이륙거리 판정(TakeoffLearn) 한 줄 만들기 (0.95.0). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, FL, sig, ROOT, path } = H;
section('tkolink.js tkoRowOn(D, e, meta) — TakeoffLearn 비행시험 18칸 · 시험 기록 6칸');
{
  const J = x => JSON.stringify(x), { D: D0, g } = FL, N = g.N;
  const v = Object.assign({}, g.v, { oat: new Float64Array(N).fill(21.04), alt_msl: new Float64Array(N).fill(123.44) });
  const g2 = Object.assign({}, g, { v }), S_ = Object.assign({}, D0.sig, { oat: sig(g.t, v.oat), alt_msl: sig(g.t, v.alt_msl) });
  const D = { grid: g2, sig: S_, cfg: Object.assign({}, X.DEF_CFG, D0.cfg) }, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const meta = { no: 'FT-07', date: '2026-12-01', today: '2026-12-18', ac: '2호기', ver: '9.9.9', files: ['a.csv', 'b.csv'] };
  const r = X.tkoRowOn(D, TO, meta);
  is('18칸 · 6칸 · 확인할 것 목록', J([r.row.length, r.info.length, Array.isArray(r.notes)]), J([18, 6, true]));
  is('중량 = 이륙 시작 중량 (evWeightOn, 0.1 kg)', r.row[0], Math.round(X.evWeightOn(D, TO).w * 10) / 10);
  is('기온 · 고도 = 활주 구간 평균 (0.1 단위로 둥글게)', [r.row[1], r.row[2]], [21, 123.4]);
  is('지상활주 = 이륙시작 ~ 이륙 GS 적분 (e.rollGS)', r.row[5], Math.round(TO.rollGS * 10) / 10);
  is('15 m 거리 = 이륙시작 ~ 전파고도 15 m', r.row[17], Math.round(X.distGSOn(g2, D.cfg, TO.R, X.toInfoOn(D, TO).r15.i) * 10) / 10);
  is('15 m 거리 > 지상활주', r.row[17] > r.row[5], true);
  is('이륙속도 = VLOF (km/h CAS)', r.row[10], Math.round(X.evSpeedsOn(TO, D).vlof * 10) / 10);
  is('고정 칸: 경사 0 · 사용 0 · 회차 0 · 엔진 정상 1 · 풍속 높이 10 · 방향 · QNH 없음 · 습도 0',
    J([4, 6, 7, 11, 12, 13, 14, 15, 16].map(i => r.row[i])), J([0, 0, 0, 1, 10, null, null, null, 0]));
  is('바람 자료 없음 → 정풍 NaN, 확인할 것에 적음', [Number.isNaN(r.row[3]), r.notes.some(n => /정풍 없음/.test(n))], [true, true]);
  is('시험 기록: ID = 시험 번호-TO번호 · 날짜 ISO · 호기 · 측정 방법', J(r.info.slice(0, 5)), J(['FT-07-TO1', '2026-12-01', '2호기', '', 'GNSS 지상속도 적분 (비행시험 분석기)']));
  is('비고: 분석기 버전 · 원자료 파일 · 고도 종류 확인', /^분석기 9\.9\.9 · a\.csv, b\.csv · 고도 = .*경사 0 %$/.test(r.info[5]), true);
  is('날짜가 ISO 가 아니면 오늘 · 시험 번호가 없으면 파일 이름', J(X.tkoRowOn(D, TO, Object.assign({}, meta, { no: '', base: 'sample', date: '2026. 12. 1.' })).info.slice(0, 2)), J(['sample-TO1', '2026-12-18']));
  is('착륙 · 빈 사건 → null', J([X.tkoRowOn(D, LD, meta), X.tkoRowOn(D, null, meta)]), J([null, null]));
  is('tkoRowsOn: 이륙만', X.tkoRowsOn(D, [TO, LD], meta).length, 1);
  const D1 = { grid: g, sig: D0.sig, cfg: D.cfg }, r1 = X.tkoRowOn(D1, X.computeEventsOn(D1).TO[0], meta);
  is('기온 · 고도 열 없음 → NaN 과 확인할 것', [Number.isNaN(r1.row[1]), Number.isNaN(r1.row[2]), r1.notes.includes('외기 온도 열 없음'), r1.notes.includes('해발/기압 고도 열 없음')], [true, true, true, true]);
  // 0.95.2: 값 정의 (엔진이 계산에 쓰는 칸: 고도 · 이륙속도 · 15 m 거리)
  is('고도 열 종류: 열 이름에 기압 · baro · press 가 있으면 기압고도, 아니면 해발고도, 열 없음 = 빈 글',
    [X.tkoAltKindOn({ col: 'fcc: BARO_ALT' }), X.tkoAltKindOn({ col: 'fcc: 기압고도' }), X.tkoAltKindOn({ col: 'gps: ALT_MSL' }), X.tkoAltKindOn(null)], ['press', 'press', 'msl', '']);
  is('해발고도 열이면 확인할 것에 기압고도가 아니라고 적음', r.notes.some(n => /해발고도 열 평균 \(기압고도가 아님/.test(n)), true);
  is('EAS 열이 없으면 이륙속도 = CAS 이고 확인할 것에 적음', r.notes.includes('이륙속도 = CAS (EAS 열 없음)'), true);
  {
    const eas = new Float64Array(N).map((_, i) => g.v.cas[i] * 0.9), vv = Object.assign({}, v, { eas }), g3 = Object.assign({}, g, { v: vv });
    const D3 = { grid: g3, sig: Object.assign({}, S_, { eas: sig(g.t, eas), alt_msl: Object.assign(sig(g.t, v.alt_msl), { col: 'fcc: BARO_ALT' }) }), cfg: D.cfg };
    const TO3 = X.computeEventsOn(D3).TO[0], r3 = X.tkoRowOn(D3, TO3, meta);
    is('EAS 열이 있으면 이륙속도 = 마지막 바퀴가 떨어진 때 EAS (엔진이 해면 환산 속도로 봄)', r3.row[10], Math.round(X.atOn(D3, 'eas', TO3.pts.L.t) * 10) / 10);
    is('EAS 쪽이 CAS 의 0.9 배', Math.abs(r3.row[10] / r.row[10] - 0.9) < 0.002, true);
    is('기압고도 열이면 확인할 것 = 기압고도 열 평균', r3.notes.includes('고도 = 기압고도 열 평균'), true);
  }
  {
    const vv = Object.assign({}, v); delete vv.radalt; const S4 = Object.assign({}, S_); delete S4.radalt;
    const D4 = { grid: Object.assign({}, g, { v: vv }), sig: S4, cfg: Object.assign({}, D.cfg, { toRef: 'alt', toHeight: 15 }) };
    const vv2 = Object.assign({}, vv, { alt_msl: new Float64Array(N).map((_, i) => 100 + FL.g.v.radalt[i]) }), D5 = Object.assign({}, D4, { grid: Object.assign({}, g, { v: vv2 }), sig: Object.assign({}, S4, { alt_msl: sig(g.t, vv2.alt_msl) }) });
    const TO5 = X.computeEventsOn(D5).TO[0], r5 = X.tkoRowOn(D5, TO5, meta);
    is('전파고도가 없고 이륙완료 높이 15 m → 15 m 거리 = 이륙시작 ~ 이륙완료', r5.row[17], Math.round(X.distGSOn(D5.grid, D5.cfg, TO5.R, TO5.C) * 10) / 10);
    is('그때 확인할 것에 적음', r5.notes.includes('15 m 거리 = 이륙완료까지 (전파고도 없음)'), true);
    const r6 = X.tkoRowOn(Object.assign({}, D5, { cfg: Object.assign({}, D5.cfg, { toHeight: 10.7 }) }), TO5, meta);
    is('이륙완료 높이가 15 m 가 아니면 15 m 거리 없음', Number.isNaN(r6.row[17]), true);
  }
  // 받는 쪽 엔진이 이 줄을 그대로 받는지 (엔진은 고치지 않음, vendor/takeoff/web/takeoff_engine.js)
  const E = require(path.join(ROOT, 'vendor', 'takeoff', 'web', 'takeoff_engine.js'));
  const nr = E.normRow(r.row.map(x => (Number.isFinite(x) ? x : NaN)));
  is('TakeoffLearn normRow: 18칸 그대로 (NaN 은 NaN)', J(nr), J(r.row));
}
};
