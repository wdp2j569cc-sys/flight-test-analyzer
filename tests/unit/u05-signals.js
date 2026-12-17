'use strict';
/* 단위 시험 묶음: redund.js · validity.js 신호 고치기 · evtgeom.js 이착륙 그림 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
section('redund.js · validity.js 신호 고치기 한 곳 sigFixOn (v0.74.1, 검토 §27 안 4) — 손계산');
{
  // 고도 #1 = 100, #2 = 200 (0~30 s, 1 Hz). #1 유효 비트가 10~19 s 동안 0(무효) → 빼고, 그동안 자동 모드는 #2
  const T = Float64Array.from({ length: 31 }, (_, i) => i), mk = (v, extra) => sig(T, new Float64Array(31).fill(v), Object.assign({ kind: 'cont', label: 'ALT', col: 'f: ALT' }, extra));
  const bit = sig(T, Float64Array.from(T, t => t >= 10 && t < 20 ? 0 : 1), { kind: 'disc', label: '유효 비트', col: 'f: ALT_VALID' });
  const S0 = { alt_msl: mk(100, { col: 'f: ALT1' }), 'c2:alt_msl': mk(200, { col: 'f: ALT2' }), 'v:bit': bit };
  const cfg = { valAct: 'drop', frzSec: 0, raMax: 0, redRule: '', maxGap: 0, valOk: '', tOffset: 0 };
  const D = { sig: S0, cfg, grid: null, vbOf: { alt_msl: { vk: 'v:bit', h: 'ALT_VALID' } }, pairs: { alt_msl: { r1: 'r1', r2: 'r2', fam: 'ADS', auto: true } }, map: { alt_msl: 'r1' } };
  const X1 = X.sigFixOn(D), A = X1.put.alt_msl, val = t => A.v[Array.from(A.t).indexOf(t)];
  is('sigFixOn: 유효 비트로 #1 의 10~19 s 10개를 빼고 → 그동안 #2(200), 앞뒤는 #1(100) · 샘플 31개', [X1.vb.alt_msl.dropped, X1.vb.alt_msl.applied, A.n, val(9), val(10), val(19), val(20)], [10, true, 31, 100, 200, 200, 100]);
  is('sigFixOn: 사용 계통 구간 #1 → #2 → #1 (전환 2회) · 바뀐 신호 put = 합친 고도 · #1 원본 신호', [X1.red.alt_msl.segs.map(g => g.ch).join(), X1.red.alt_msl.sw.length, Object.keys(X1.put).sort().join()], ['1,2,1', 2, 'alt_msl,c1:alt_msl']);
  is('sigFixOn: 받은 신호 표는 그대로 (S.sig 는 runAnalysis 가 put 으로 한 번만 바꿈)', [S0.alt_msl.n, Object.keys(S0).length, S0.alt_msl.vbCut], [31, 3, undefined]);
  is('순서가 결과를 바꿈: 유효 비트를 안 빼고 합치면 #1 만 (그래서 순서를 sigFixOn 한 곳에서 정함)', X.redundancyOn(D).red.alt_msl.segs.map(g => g.ch).join(), '1');
  const RA = X.validityOn({ sig: { radalt: mk(700, {}) }, cfg: Object.assign({}, cfg, { raMax: 610 }), grid: null, vbOf: {} });
  is('validityOn: 레이더 고도 상한 610 m 넘는 700 m 31개 모두 뺌 · 결과표 raCut', [RA.raCut.radalt.dropped, RA.put.radalt.n], [31, 0]);
}

section('evtgeom.js 이착륙 그림 구간 · 이륙 정보 · 바람 (v0.65, 안 G) — 손계산');
{
  // 이륙: 10 s 브레이크 해제 → 2 m/s² 가속 → 30 s 이륙(40 m/s, 시단 500 m) → RALT 3 m/s. 방식 0 → 15 s 부터 자동이륙(82). 바람 동쪽에서 10 (풍속계 10 m)
  const sF = x => x < 10 ? 100 : x < 30 ? 100 + (x - 10) ** 2 : 500 + 40 * (x - 30);
  const g = grid(120, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt', 'mode', 'wspd', 'wdir']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = (x < 10 ? 0 : x < 30 ? 2 * (x - 10) : 40) * 3.6; [v.lat[i], v.lon[i]] = at(sF(x)); v.radalt[i] = x < 30 ? 0 : 3 * (x - 30);
      v.mode[i] = x < 15 ? 0 : 82; v.wspd[i] = 10; v.wdir[i] = 90; } });
  const G = X.rwyGeomOf(RWY), T = i => +g.t[i].toFixed(2);
  const cfg = Object.assign({}, cfg0, { winBefore: 30, winAfter: 30, toRef: 'radalt', windH: 10, windAdsH: 0, gustSec: 3, gsBridge: 10 });
  const dat = { grid: g, sig: {}, cfg }, e = { type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: G, dir: 1 };
  const A = X.atoSegOn(dat, e);
  is('atoSegOn: 자동이륙(82) 구간 = 15 s ~ 자료 끝', [T(A.a), A.b], [15, g.N - 1]);
  const P = X.evtPlotRangeOn(dat, e);
  is('evtPlotRangeOn 이륙: 자동이륙 시작 15 s → 반대쪽 EOR + 216 m (시단 3216 m = 97.9 s)', [P.from, P.to, T(P.i0), T(P.i1)], ['자동이륙 시작', '반대쪽 EOR + 216 m', 15, 97.9], 0.11);
  { const SP = X.sideSpecOn(dat, e);      // 0.85.0 (§35 안 D): 그림 기준선 · 높이 기준 한 곳 (화면 · 기록 side · MATLAB fg_side)
    is('sideSpecOn 이륙: 활주로 좌표 · 기준선 3000 + 216 m · EOR 0 / 3000 · 15 m · RALT 만 (AGL 없음 · 경고 없음)', [SP.frame, SP.ref.x, SP.ref.label, SP.eor.map(Math.round).join(), SP.h15, SP.height.ralt, SP.height.agl, SP.height.warn],
      ['runway', 3216, 'EOR + 216 m', '0,3000', 15, true, null, false], 1e-6);
    const gw = Object.assign({}, g, { v: Object.assign({}, g.v, { alt_wgs: Float64Array.from(g.v.radalt, x => 180 + x) }) }); delete gw.v.radalt;
    const W1 = X.sideSpecOn({ grid: gw, sig: {}, cfg }, e).height, W2 = X.sideSpecOn({ grid: gw, sig: {}, cfg }, Object.assign({}, e, { rwy: Object.assign({}, G, { elev: 180 }) })).height;
    is('sideSpecOn: RALT 없고 중앙점 고도 추정 → 경고 · 활주로 설정에 넣으면 경고 없음', [W1.agl.est, W1.warn, W2.agl.src, W2.warn], [true, true, '활주로 설정', false]);
    const R = X.sideRecOn(Object.assign({ ev: { TO: [e], LD: [] } }, dat), e);
    is('sideRecOn (기록 side): refX · h15 · warn · 활주로 길이', [R.refX, R.h15, R.warn, R.runway.len, R.frame], [3216, 15, false, 3000, 'runway']); }
  const TI = X.toInfoOn(dat, e);
  is('toInfoOn: 기준점 자동이륙 시작 · 지상활주 ∫2(t−10) (15~30 s) = 375 m · RALT 15 m(35 s) 까지 575 m · 기준점 시단 125 m', [TI.aName, TI.main.gs, T(TI.r15.i), TI.r15.gs, TI.hold.along], ['자동이륙 시작', 375, 35, 575, 125], 1e-3);
  const P2 = X.evtPlotRangeOn({ grid: g, sig: {}, cfg: Object.assign({}, cfg, { atoMode: '' }) }, Object.assign({}, e));
  is('자동이륙 값 없으면 이륙대기(브레이크 해제 10 s)부터', [P2.from, T(P2.i0)], ['이륙대기', 10]);
  const W = X.acWinOn(dat, e);
  is('acWinOn 이륙: 브레이크 해제 10 s → 50 ft(RALT 15.24 m = 35.1 s 칸)', [W.aName, T(W.a), W.bName, T(W.b)], ['브레이크 해제 (이륙시작)', 10, '50 ft', 35.1]);
  const AW = X.acWindOn(dat, e);
  is('acWindOn: 동쪽 바람 10 · 활주로 0° → 측풍 평균 +10 · 정풍 평균 0 (풍속계 10 m = 보정 없음)', [AW.crossSrc, AW.cross.mean, AW.head.mean, AW.hd], ['meas', 10, 0, 0], 1e-9);
  const e2 = { type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: null, dir: 0 };
  const RW = X.evtRwyOn(dat, e2);
  is('evtRwyOn: 판정 활주로 없으면 dat.rws(없으면 설정 활주로)에서 그림용 활주로 · 방향 +1', [RW.G.label, RW.dir, RW.disp], ['시험 36/18', 1, true]);
  // v0.66 (검토 F1): 판정 활주로가 없을 때 그림용 활주로(10° 돌아간 활주로)는 그림 좌표에만 — 바람 기준 방위 · 측풍은 활주 방향(0°) 그대로
  const R10 = X.rwyGeomOf({ name: '돈', lat1: LA, lon1: LO, lat2: LA + 3000 * Math.cos(10 * Math.PI / 180) / 111320, lon2: LO + 3000 * Math.sin(10 * Math.PI / 180) / (111320 * Math.cos(LA * Math.PI / 180)) });
  const mk = rws => Object.assign({}, dat, { rws }), e3 = () => ({ type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: null, dir: 0 });
  const Fd = X.evtFrameOn(mk([R10]), e3(), 100, 400), W10 = X.acWindOn(mk([R10]), e3()), W0 = X.acWindOn(mk([]), e3());
  is('F1: 그림 좌표는 그림용 활주로 10° · 바람 기준 방위는 활주 방향 0° · 측풍 평균 10 (그림용 활주로가 있든 없든 같음)', [Math.round(Fd.hdg), Math.round(W10.hd), W10.cross.mean, W0.cross.mean], [10, 0, 10, 10], 1e-6);
  const PR = X.evtPlotRangeOn(mk([R10]), e3()), PJ = X.evtPlotRangeOn(dat, e);
  is('F3: 그림용 활주로로 그린 구간은 그 활주로를 돌려줌 (기록 plotRange.runway) · 판정 활주로면 null', [PR.rwy && PR.rwy.label, PJ.rwy], ['돈 01/19', null]);
  { const ee = e3(), a1 = X.acWindOn(dat, ee), a2 = X.acWindOn(dat, ee), a3 = X.acWindOn(Object.assign({}, dat, { cfg: Object.assign({}, cfg, { gustSec: 5 }) }), ee);
    is('F5: 같은 자료 · 설정이면 바람 계산을 다시 쓰고(같은 객체) · gustSec 이 바뀌면 새로 계산 · 기억은 JSON 에 안 나옴', [a1 === a2, a3 !== a1, JSON.stringify(ee).includes('_acw')], [true, true, false]); }
  { const ee = e3(), r0 = X.evtRwyOn(mk([]), ee), r1 = X.evtRwyOn(mk([R10]), ee);
    is('F6: 활주로 목록이 바뀌면 그림용 활주로를 다시 고름 (없음 → 10° 활주로)', [r0, r1 && r1.G.label], [null, '돈 01/19']); }
  is('I′: modea 측풍 판정 vdXwindOn(돌풍) · xwSpdOn(평균) 이 자료 D 만으로 = 10 · 10', [X.vdXwindOn(e3(), dat), X.xwSpdOn(e3(), dat)], [10, 10], 1e-6);
  // 착륙: 시단 −600 m 에서 40 m/s 로 진입 · 20 s 접지(시단 200 m) · RALT 3 m/s 강하 · 30 s 정지
  const lF = x => x < 20 ? -600 + 40 * x : x < 30 ? 200 + 40 * (x - 20) - 2 * (x - 20) ** 2 : 400;
  const gl = grid(40, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = (x < 20 ? 40 : x < 30 ? 40 - 4 * (x - 20) : 0) * 3.6; [v.lat[i], v.lon[i]] = at(lF(x)); v.radalt[i] = x < 20 ? 3 * (20 - x) : 0; } });
  const el = { type: 'ld', A: 150, D: 200, E: 290, stop: { i: 300 }, pts: {}, rwy: G, dir: 1 };
  const PL = X.evtPlotRangeOn({ grid: gl, sig: {}, cfg }, el), Tl = i => +gl.t[i].toFixed(2);
  is('evtPlotRangeOn 착륙: 진입 EOR − 216 m (시단 −216 m = 9.6 s) → 정지 30 s', [PL.from, PL.to, Tl(PL.i0), Tl(PL.i1)], ['진입 EOR − 216 m', '정지', 9.6, 30], 0.11);
}

section('evtgeom.js 이착륙 공통 시간축 (v0.77) — 기준 · 눈금 간격 (MATLAB fttick · fta_evtaxis 와 같은 표, fta_selftest 도 같은 값)');
{
  const st = [4, 9, 9.1, 30, 39.44, 71.1, 100, 400, 2000].map(X.timeStepOf);
  is('timeStepOf: 구간 4 · 9 · 9.1 · 30 · 39.44 · 71.1 · 100 · 400 · 2000 s → 간격 0.5 · 1 · 2 · 5 · 5 · 10 · 15 · 60 · 300 s', st, [0.5, 1, 2, 5, 5, 10, 15, 60, 300]);
  const R1 = X.relTickVals(-11.6, 59.5), R2 = X.relTickVals(-28.86, 10.58);
  is('relTickVals 이륙 예제 [−11.6, 59.5] → 10 s 간격 −10 … 50', [R1.step, ...R1.vals], [10, -10, 0, 10, 20, 30, 40, 50]);
  is('relTickVals 착륙 예제 [−28.86, 10.58] → 5 s 간격 −25 … 10', [R2.step, ...R2.vals], [5, -25, -20, -15, -10, -5, 0, 5, 10]);
  const e = { type: 'to', pts: { R: { t: 100 }, L: { t: 118 } } }, eL = { type: 'ld', pts: { D: { t: 500 } } };
  is('evtT0On: 이륙 = 이륙시작 · 없으면 이륙 · 착륙 = 접지', [X.evtT0On(e).name, X.evtT0On(e).t, X.evtT0On({ type: 'to', pts: { L: { t: 118 } } }).label, X.evtT0On(eL).t],
    ['이륙시작', 100, '이륙 기준 시간 [s] (− 이전 · + 이후)', 500]);
}
};
