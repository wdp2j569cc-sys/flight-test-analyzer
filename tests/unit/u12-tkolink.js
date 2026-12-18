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
  // 받는 쪽 엔진이 이 줄을 그대로 받는지 (엔진은 고치지 않음, vendor/takeoff/web/takeoff_engine.js)
  const E = require(path.join(ROOT, 'vendor', 'takeoff', 'web', 'takeoff_engine.js'));
  const nr = E.normRow(r.row.map(x => (Number.isFinite(x) ? x : NaN)));
  is('TakeoffLearn normRow: 18칸 그대로 (NaN 은 NaN)', J(nr), J(r.row));
}
};
