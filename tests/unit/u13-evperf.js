'use strict';
/* 단위 시험 묶음: evperf.js 이착륙 성능 해석 6칸 그림 계산 (0.97.0, MATLAB fg_perf.m · fta_speeds.m 과 같은 정의). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, grid, DT, at, RWY, cfg0 } = H;
section('evperf.js 성능 해석 6칸 (0.97.0) — MATLAB nmovmean · cderiv 정의와 손계산');
{
  const x = [1, 2, 3, 4, 5, NaN, 7];
  is('pfMovMean 홀수 3: 가운데 · 빈 값 빼고 평균 (MATLAB conv same ÷ 개수)', Array.from(X.pfMovMean(x, 3)), [1.5, 2, 3, 4, 4.5, 6, 7], 1e-12);
  is('pfMovMean 짝수 2: MATLAB 처럼 뒤로 한 칸 (i ~ i+1)', Array.from(X.pfMovMean(x, 2)), [1.5, 2.5, 3.5, 4.5, 5, 7, 7], 1e-12);
  is('pfDeriv: 가운데 차분 · 양 끝 빈 값', Array.from(X.pfDeriv([0, 1, 4, 9], 1)).map(v => isFinite(v) ? v : null), [null, 2, 4, null]);
  const L = X.pfLine([0, 1, 2], [1, 3, 5]);
  is('pfLine: y = 1 + 2x', [L.a, L.b], [1, 2], 1e-12);
  // 구간만 계산한 평활 미분 = 전체로 계산한 값 (24 h 자료에서 전체를 다시 계산하지 않음)
  const N = 400, A = Float64Array.from({ length: N }, (_, i) => Math.sin(i / 7) * 10 + (i % 13 === 0 ? NaN : 0));
  const full = X.pfDeriv(X.pfMovMean(A, 5), 0.1), part = X.pfSmoothDiff(i => A[i], N, 100, 300, 5, 0.1);
  is('pfSmoothDiff: 구간 [100, 300] = 전체 계산 · 끝(0 · N−1)은 빈 값', [Math.max(...Array.from({ length: 201 }, (_, j) => Math.abs(part(100 + j) - full[100 + j]))) < 1e-12, isNaN(part(99)),
    isNaN(X.pfSmoothDiff(i => A[i], N, 0, 5, 5, 0.1)(0))], [true, true, true]);
}
{
  // 이륙: 10 s 브레이크 해제 → 2 m/s² 가속 → 30 s 이륙 (u05 evtgeom 과 같은 자료)
  const sF = x => x < 10 ? 100 : x < 30 ? 100 + (x - 10) ** 2 : 500 + 40 * (x - 30);
  const g = grid(120, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = (x < 10 ? 0 : x < 30 ? 2 * (x - 10) : 40) * 3.6; [v.lat[i], v.lon[i]] = at(sF(x)); v.radalt[i] = x < 30 ? 0 : 3 * (x - 30); } });
  const cfg = Object.assign({}, cfg0, { toRef: 'radalt', windH: 10, windAdsH: 0, gustSec: 3, gsBridge: 10 });
  const e = { type: 'to', k: 1, R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: X.rwyGeomOf(RWY), dir: 1, rollGS: 400, airGS: 76, totGS: 476, rollT: 20, href: '레이더고도' };
  const P = X.evPerfOn({ grid: g, sig: {}, cfg }, e), I = P.info;
  is('이륙: 가속도 = 2 m/s² (평균 · 직선 맞춤 a = 2, b = 0) · 맞춤 점 = GS > 10 km/h 인 11.4 ~ 29 s (177 행)', [I.accMean, I.accA, I.accB, P.acc.X.length], [2, 2, 0, 177], 1e-9);
  is('이륙: 거리–시간 = GS 적분, 이륙시작 0 → 이륙 순간 400 m (손계산 (30 − 10)²)', [P.dist[e.R - P.i0], P.dist[e.L - P.i0]], [0, 400], 1e-6);
  is('이륙: 피치 열이 없으면 VR · 회전 속도 빈 값 · 지상 · 공중 거리는 탐지 값 그대로', [isNaN(I.vr), isNaN(I.rate), I.groundRoll, I.airDist, I.hName], [true, true, 400, 76, '레이더고도']);
}
{
  // 착륙: 50 m/s 로 3° 경로 (조준점 300 m) → 26 s 에 300 m 접지 → 2 m/s² 감속 → 49 s 에 4 m/s (활주 끝)
  const xF = t => t <= 26 ? -1000 + 50 * t : 300 + 50 * (t - 26) - (t - 26) ** 2, vF = t => t <= 26 ? 50 : Math.max(0, 50 - 2 * (t - 26)), tan3 = Math.tan(3 * Math.PI / 180);
  const g = grid(70, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = vF(x) * 3.6; [v.lat[i], v.lon[i]] = at(xF(x)); v.radalt[i] = Math.max(0, (300 - xF(x)) * tan3); } });
  const cfg = Object.assign({}, cfg0, { gsAngle: 3, gsAim: 300, windH: 10, windAdsH: 0, gustSec: 3, gsBridge: 10 });
  const iA = Math.round((300 - 15 / tan3 + 1000) / 50 / DT), pt = i => ({ i, t: g.t[i] });
  const e = { type: 'ld', k: 1, A: iA, D: 260, E: 490, pts: { A: pt(iA), D: pt(260), E: pt(490) }, rwy: X.rwyGeomOf(RWY), dir: 1, sink: 2.6, nzPk: NaN, airGS: 286, rollGS: 571, href: '레이더고도' };
  const P = X.evPerfOn({ grid: g, sig: {}, cfg }, e), I = P.info;
  is('착륙: 3° 경로를 그대로 따라오면 활공각 편차 RMS · 최대 ≈ 0 m', [I.glideRms, I.glideMax], [0, 0], 0.05);
  is('착륙: 감속도 = 2 m/s² (평균 · 최대) · 강하율 = 50 × tan 3° (접지 3 s 전)', [I.decMean, I.decMax, P.sink(230)], [2, 2, 50 * tan3], 1e-3);
  is('착륙: 착륙 거리 = 기준높이~접지 + 착륙활주 · nz 없으면 접지 하중 빈 값', [I.landingDist, isNaN(I.nzPeak)], [857, true]);
}
};
