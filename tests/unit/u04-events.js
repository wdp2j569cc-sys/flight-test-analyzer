'use strict';
/* 단위 시험 묶음: events.js 사건 · limits.js · verdict.js 판정 숫자 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
section('events.js 사건 찾기 computeEventsOn(D) — 손계산');
// 비행 하나: 10 s 브레이크 해제 → 2 m/s² 가속 → 30 s 이륙(40 m/s) → RALT 3 m/s 상승 → 70~100 s 3 m/s 강하 → 100 s 접지(시단 +600 m) → 2 m/s² 감속 → 120 s 정지
// 착륙 활주 중 중심선 동쪽 5 m · 피치 25 s 부터 2 °/s · 대기속도(CAS) = GS × 1.1 · 연료 좌 100 + 우 150 kg
// v0.82.16: 바운스 세기 (events.js bounceCountOn, liftsTdsOn 에서 떼어 냄). 0/1 = 공중/지상 접지 기준
{
  const td = Int8Array.from([1, 0, 0, 1, 0, 1, 1]);
  is('바운스: 공중 2샘플 · 1샘플 → 2회, 가장 긴 공중 2', X.bounceCountOn(td, 0, 7, 10, 1), { nb: 2, mx: 2 });
  is('바운스: 최소 공중 2샘플이면 1회', X.bounceCountOn(td, 0, 7, 10, 2), { nb: 1, mx: 2 });
  is('바운스: 창(bw) 2샘플 안에서는 다시 닿지 않음 → 0회', X.bounceCountOn(td, 0, 7, 2, 1), { nb: 0, mx: 0 });
}
// 0.84.0: 이륙 그림 끝 = EOR + 216 m 와 높이 15 m 중 늦은 쪽 (짧은 활주로 · 논산 11R 에서 일찍 끊기던 것)
{
  const N = 100, g = { N, dt: 1, t: Array.from({ length: N }, (_, i) => i), v: {} }, dat = { grid: g, sig: {}, cfg: {} };
  const e = { type: 'to', R: 0, L: 10, C: -1, pts: {} };
  const F = len => ({ len, pos: i => ({ along: 100 * i, cross: 0 }) });        // 1 s 에 100 m
  const hOf = i => i <= 10 ? 0 : 2 * (i - 10);                               // 이륙 뒤 2 m/s 상승 → 15 m = 18 s
  const s = X.profRangeOn(dat, e, 0, N - 1, F(400), hOf), l = X.profRangeOn(dat, e, 0, N - 1, F(2000), hOf);
  is('이륙 그림: 짧은 활주로(400 m) → 높이 15 m 까지 (EOR + 216 m 뒤)', [s.b, s.bName], [18, '높이 15 m (EOR + 216 m 뒤)']);
  is('이륙 그림: 긴 활주로(2000 m) → 반대쪽 EOR + 216 m 그대로', [l.b, l.bName], [23, '반대쪽 EOR + 216 m']);
}
{
  const { g, D } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0], T = i => +g.t[i].toFixed(2);
  is('이륙 1 · 착륙 1', [ev.TO.length, ev.LD.length], [1, 1]);
  is('이륙: 시작 브레이크 해제 10 s · 이륙 30 s · 이륙완료(RALT 15.1 m) 35.1 s', [TO.rollUsed, TO.pts.R.t, TO.pts.L.t, T(TO.C)], ['brake', 10, 30, 35.1], 1e-9);
  is('이륙 지상활주 = ∫ 2(t−10) dt (10~30 s) = 400 m · 공중 = 40 m/s × 5.1 s = 204 m', [TO.rollGS, TO.airGS], [400, 204], 1e-6);
  is('이륙 지점 시단 거리 500 m · 방향 +1 · 활주로 "시험 36/18"', [TO.pts.L.along, TO.dir, TO.rwy.label], [500, 1, '시험 36/18'], 1e-3);
  is('착륙: 기준높이 통과 94.9 s · 접지 100 s · 강하율 3 m/s', [T(LD.A), LD.pts.D.t, LD.sink], [94.9, 100, 3], 1e-6);
  is('착륙 활주 끝(GS ≤ 30 km/h) 115.9 s · 거리 40·15.9 − 15.9² = 383.19 m', [T(LD.E), LD.rollGS], [115.9, 383.19], 1e-6);
  is('완전 정지(GS < 5 km/h 1 s) 119.4 s · 거리 40·19.4 − 19.4² = 399.64 m', [LD.stop.t, LD.stop.rollGS], [119.4, 399.64], 1e-6);
  is('접지점 시단 600 m · 활주 중 최대 중심선 편차 5 m · 바운스 0', [LD.pts.D.along, Math.abs(LD.maxCross), LD.bounce.n], [600, 5, 0], 0.01);
  is('지상/공중 상태: 0 s 지상 · 50 s 공중 · 130 s 지상', [ev.st[0], ev.st[500], ev.st[1300]], [1, 0, 1]);
  const ev2 = X.computeEventsOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { wowGlitch: 0.5 }) }));
  is('같은 자료 두 번 = 같은 결과 (전역 상태 없음)', [ev2.TO[0].rollGS, ev2.LD[0].rollGS], [400, 383.19], 1e-6);
}

section('limits.js 자세 · 한계 초과 (자료를 인자로)');
{
  const g = grid(60, (t, v, N) => { v.roll = new Float64Array(N); v.x = new Float64Array(N); for (let i = 0; i < N; i++) { v.roll[i] = i === 450 ? -7 : i === 470 ? 6 : 1; v.x[i] = t[i] >= 2 && t[i] < 3.5 ? 12 + (i === 25 ? 1 : 0) : t[i] >= 5 && t[i] < 5.5 ? 11 : 0; } });
  const tt = new Float64Array([0, 60]), c2 = v => sig(tt, new Float64Array([v, v]));
  const G = X.rwyGeomOf(RWY), e = { type: 'ld', pts: { D: { t: 50 } }, D: 500, A: 400, rwy: G, dir: 1 };
  const D = { grid: g, sig: { hdg: c2(10), pitch: c2(3), roll: c2(1), gs_n: c2(100), gs_e: c2(0) }, cfg: Object.assign({}, cfg0, { hdgVar: 2 }) };
  const a = X.evAttitudeOn(e, D);
  is('기수 10 + 편차 2 = 12° · 항적(GS 북 100, 동 0) 0° · 크랩 12° · 활주로와 12°', [a.hdg, a.trk, a.crab, a.hdgRwy, a.trkRwy], [12, 0, 12, 12, 0], 1e-9);
  is('접근(40~50 s) 최대 |롤| = −7° @ 45 s (부호 유지)', [a.maxRoll.v, a.maxRoll.t], [-7, 45], 1e-9);
  const lon = s => LO + s / (111320 * Math.cos(LA * Math.PI / 180));
  is('trackAtOn: GS 성분 없으면 위경도 ±1 s → 동쪽 이동 = 90°', X.trackAtOn({ grid: g, sig: { lat: c2(LA), lon: sig(tt, new Float64Array([lon(0), lon(600)])) }, cfg: cfg0 }, 30), 90, 1e-6);
  is('gridAbsMaxOn: 범위가 거꾸로면 NaN', X.gridAbsMaxOn(g, 'roll', 10, 5).v, NaN);
  const L = { key: 'x', lo: NaN, hi: 10, dur: 1, ph: 'all' }, r = X.excRunOn(L, g, null);
  is('excRunOn: > 10 이 1.5 s (2~3.5 s, 최대 13) → 1건 · 0.5 s 짜리는 1 s 미만이라 뺌', [r.n, r.eps[0].t0, r.eps[0].t1, r.eps[0].peak, r.eps[0].side], [1, 2, 3.5, 13, 'hi'], 1e-9);
  is('excRunOn: 공중만 보는데 내내 지상(st = 1) → 0건', X.excRunOn(Object.assign({}, L, { ph: 'air' }), g, new Int8Array(g.N).fill(1)).n, 0);
  const P = X.excParse('gs, , 100, 1, 공중, 주의\n없는항목, 1, 2\n# 주석');
  is('excParse: "gs,,100,1,공중,주의" → gs ≤ 100 · 1 s · 공중 · 주의 / 모르는 항목은 오류', [P.length, P[0].key, P[0].hi, P[0].dur, P[0].ph, P[0].lv, !!P[1].err], [2, 'gs', 100, 1, 'air', 'warn', true]);
  const R = X.excResultOn({ grid: g, cfg: { excTable: 'roll, -5, 5, 0' }, st: null });
  is('excResultOn: "roll, -5, 5" → 45 s −7° (아래) · 47 s 6° (위) 2건', [R.length, R[0].n, R[0].eps.map(x => x.side).join()], [1, 2, 'lo,hi']);
  { // 0.96.0 빠짐 없는 분석: 원본 100 Hz 신호의 0.03 s 봉우리(12)는 1 Hz 공통 시간축에서는 안 보이지만 원본 샘플 판정은 잡음
    const n = 1001, T = Float64Array.from({ length: n }, (_, i) => i / 100), V = new Float64Array(n).fill(2); V[250] = V[251] = V[252] = 12;
    const s = { t: T, v: V, n, mdt: 0.01, hz: 100, kind: 'cont' }, N = 11, gt = Float64Array.from({ length: N }, (_, i) => i);
    const gg = { t: gt, dt: 1, hz: 1, N, v: { nz: Float64Array.from(gt, x => V[x * 100]) } }, cfg = { excTable: 'nz, , 10, 0' };
    const Rg = X.excResultOn({ grid: gg, cfg, st: null }), Rr = X.excResultOn({ grid: gg, sig: { nz: s }, cfg, st: null });
    is('excResultOn: 공통 시간축만 있으면 0건 · 원본 신호가 있으면 2.50~2.53 s 최대 12 로 1건', [Rg[0].n, Rr[0].n, Rr[0].eps[0].t0, Rr[0].eps[0].t1, Rr[0].eps[0].peak, Rr[0].raw], [0, 1, 2.5, 2.53, 12, true], 1e-9);
    is('excResultOn: 계산 신호(derived) · 레이더 고도 상한으로 비운 신호는 공통 시간축으로', [X.excResultOn({ grid: gg, sig: { nz: Object.assign({}, s, { derived: true }) }, cfg, st: null })[0].n, X.excResultOn({ grid: gg, sig: { nz: s }, raCut: { nz: {} }, cfg, st: null })[0].n], [0, 0]);
    const V2 = V.slice(), T2 = T.slice(); V2.fill(12, 100, 300); for (let i = 200; i < n; i++) T2[i] += 5;      // 1~3 s 초과, 2 s 뒤 5 s 끊김
    const R2 = X.excResultOn({ grid: gg, sig: { nz: Object.assign({}, s, { t: T2, v: V2 }) }, cfg: { excTable: 'nz, , 10, 0', maxGap: 1 }, st: null });
    is('excResultOn: 원본 끊김(5 s > maxGap 1 s)에서 구간을 끊음 → 1.00~2.00 · 7.00~8.00 s 2건', R2[0].eps.map(x => `${+x.t0.toFixed(6)}~${+x.t1.toFixed(6)}`), ['1~2', '7~8']);
    const st = new Int8Array(N).fill(1); st[3] = 0;
    is('excResultOn: 공중만 → 공통 시간축 3 s 칸만 공중이면 2.5 s 봉우리(가장 가까운 칸 3)는 공중', X.excResultOn({ grid: gg, sig: { nz: s }, cfg: { excTable: 'nz, , 10, 0, 공중' }, st })[0].n, 1);
    // 0.96.1 원본 봉우리: 공통 시간축 1 Hz 는 2.50 s 의 12 를 못 봄 → sigPeakOn 은 원본까지 보고 큰 쪽
    is('sigPeakOn: 공통 시간축만이면 최대 2 · 원본 신호가 있으면 2.50 s 의 12 · 계산 신호는 공통 시간축만', [X.sigPeakOn({ grid: gg }, 'nz', 0, 10).v, X.sigPeakOn({ grid: gg, sig: { nz: s } }, 'nz', 0, 10).v, X.sigPeakOn({ grid: gg, sig: { nz: s } }, 'nz', 0, 10).t, X.sigPeakOn({ grid: gg, sig: { nz: Object.assign({}, s, { derived: true }) } }, 'nz', 0, 10).v], [2, 12, 2.5, 2]);
    const Vn = V.slice(); Vn[700] = -20; const sn = Object.assign({}, s, { v: Vn });
    is('sigPeakOn: abs 면 |값| 최대 부호 그대로 (7 s −20) · 구간 [0, 5 s] 밖 봉우리는 안 봄 · 범위 거꾸로 NaN', [X.sigPeakOn({ grid: gg, sig: { nz: sn } }, 'nz', 0, 10, true).v, X.sigPeakOn({ grid: gg, sig: { nz: sn } }, 'nz', 0, 5, true).v, X.sigPeakOn({ grid: gg, sig: { nz: sn } }, 'nz', 5, 3).v], [-20, 12, NaN]);
  }
}

section('verdict.js 판정 숫자 (VR · 속도 · 방향 조종 · 중량)');
{
  const { D } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const rt = X.rotationTOn(TO, D);
  is('VR 시점: 활주 자세 0° + 3° 를 넘는 곳 = 25 + 3/2 = 26.5 s', rt.t, 26.5, 1e-9);
  const sT = X.evSpeedsOn(TO, D), sL = X.evSpeedsOn(LD, D), k = 3.6 * 1.1;
  is('VR = 2·16.5 m/s × 3.96 = 130.68 · VLOF = V15m = 40 × 3.96 = 158.4 km/h (CAS)', [sT.src, sT.vr, sT.vlof, sT.v15], ['cas', 33 * k, 40 * k, 40 * k], 1e-6);
  is('착륙: 기준높이 · 접근 최소 · 접지 = 158.4 km/h', [sL.vgate, sL.vapp, sL.vtd], [40 * k, 40 * k, 40 * k], 1e-6);
  const dc = X.dirCtlOn(LD, D);
  is('방향 조종: 접지 GS 144 → 50 % 72 km/h 는 110.1 s · 최대 편차 5 m', [dc.gs0, dc.gs50, +dc.t1.toFixed(2), dc.reached, Math.abs(dc.max)], [144, 72, 110.1, true, 5], 0.01);
  const W = X.acWeightAtOn(D, 50);
  is('중량 = 기준 1000 + 연료 좌 100 + 우 150 = 1250 kg', [W.w, W.parts.length], [1250, 2]);
  const W2 = X.acWeightAtOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { acBaseW: 0 }) }), 50);
  is('기준중량 없으면 NaN · 이유 표시', [W2.w, W2.why], [NaN, '기준중량 입력 필요']);
  // 0.91.0 (사용자): 총 중량 = 기준중량 + 임무장비 1~4 (비행마다 정해진 값, 입력) + 연료 3탱크 + 제빙액
  const W3 = X.acWeightAtOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { acPay1: 20, acPay2: 0, acPay3: 7.5, acPay4: 'x' }) }), 50);
  is('임무장비: 1000 + (20 + 7.5) + 연료 250 = 1277.5 kg · 넣은 칸만 항목 · 합', [W3.w, W3.payload, JSON.stringify(W3.pays.map(x => [x.k, x.n, x.v]))], [1277.5, 27.5, JSON.stringify([['acPay1', '임무장비 1', 20], ['acPay3', '임무장비 3', 7.5]])]);
  is('임무장비를 넣지 않으면 0 · 항목 없음 (전과 같은 값)', [W.payload, W.pays.length, W.w], [0, 0, 1250]);
  // 0.92.0 (사용자): 조종사가 넣은 임무장비 1~4 무게가 자료 열로 있으면 그 칸은 자료 값 (설정 값은 빼서 두 번 더하지 않음)
  { const g = D.grid, ps = (v) => ({ col: 'P', label: 'P', t: g.t, v: new Float64Array(g.t.length).fill(v), n: g.t.length, mdt: 1 });
    const W4 = X.acWeightAtOn(Object.assign({}, D, { sig: Object.assign({}, D.sig, { pay1: ps(55), pay4: ps(12) }), cfg: Object.assign({}, D.cfg, { acPay1: 20, acPay3: 7.5 }) }), 50);
    is('임무장비 자료 열: 1000 + 설정 3번 7.5 + 연료 250 + 자료 1번 55 + 4번 12 = 1324.5 kg (설정 1번 20 은 자료가 대신)',
      [W4.w, W4.payload, JSON.stringify(W4.pays.map(x => x.k)), JSON.stringify(W4.parts.map(x => [x.k, x.n, x.v]))],
      [1324.5, 7.5, JSON.stringify(['acPay3']), JSON.stringify([['fuel_l', '연료 좌', 100], ['fuel_r', '연료 우', 150], ['pay1', '임무장비 1 (자료)', 55], ['pay4', '임무장비 4 (자료)', 12]])]); }
  // 0.92.1 (사용자: 연료 · 제빙액이 다 있는데 '그 시각 값 없음'): 바뀔 때만 · 드물게 기록되는 중량 항목은 그 앞 마지막 값
  { const sg = (t, v) => ({ col: 'X', label: 'X', t: Float64Array.from(t), v: Float64Array.from(v), n: t.length, mdt: 1 });
    const sig = Object.assign({}, D.sig, { fuel_l: sg([0, 1, 2, 40, 41, 42], [100, 100, 100, 99, 99, 99]), deice: sg([0, 1, 2, 3, 120, 121], [20, 20, NaN, 20, 19, 19]),
      pay2: sg([10, 11], [33, 33]), pay3: sg([0, 1], [NaN, NaN]) });
    const W5 = X.acWeightAtOn(Object.assign({}, D, { sig, cfg: Object.assign({}, D.cfg, { acPay2: 5, acPay3: 7 }) }), 50);
    is('드문 기록: 연료 좌 99 (41 s 기록) · 제빙액 20 (3 s 기록) · 임무장비 2 자료 33 (입력 5 대신) · 3 자료 값 없음 → 입력 7 = 1000 + 99 + 150 + 20 + 33 + 7 = 1309',
      [W5.w, W5.why, JSON.stringify(W5.pays.map(x => x.k)), JSON.stringify(W5.held.map(x => [x.k, x.held]))], [1309, '', JSON.stringify(['acPay3']), JSON.stringify([['fuel_l', 42], ['deice', 3], ['pay2', 11]])]);
    const W6 = X.acWeightAtOn(Object.assign({}, D, { sig: Object.assign({}, D.sig, { deice: sg([300, 301], [20, 20]) }) }), 50);
    is('앞뒤로 값이 없으면 계산하지 않고 빠진 항목 이름을 알림 (뒤 첫 값은 120 s 안만)', [W6.w, W6.why], [NaN, '그 시각 앞뒤로 값 없음: 제빙액']); }
  // v0.74.1 (§27 안 3): 판정 줄 전체가 자료 D 만으로 — S · 화면 없이
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const VR = X.verdictRowsOn(Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 1, caution: 0 } } })), st = it => (VR.find(r => r.item.startsWith(it)) || {}).st;
  is('verdictRowsOn: 약속 항목 VR · V15m · 접근 속도 · 강하율 · 이륙 중량 · 착륙 중량 줄이 있음 (S 없이)', ['기수 들기 속도 VR', '15 m 높이 속도 V15m', '접근 속도', '접지 강하율', '이륙 중량', '착륙 중량'].map(k => VR.some(r => r.item.startsWith(k))), [true, true, true, true, true, true]);
  is('verdictRowsOn 판정: VR 130.7 ≥ VS1 120 적합 · V15m 158.4 ≥ 1.2 VS1 144 적합 · 접근 158.4 ≥ VREF 140 적합 · 활주 400 ≤ 450 적합 · 이륙 중량 1250 > 1200 부적합 · 강하율 3 > 2 부적합 · 착륙 중량 1250 ≤ 1300 적합 · 품질 경고 1 → 주의',
    ['기수 들기', '15 m 높이', '접근 속도', '지상활주 거리', '이륙 중량', '접지 강하율', '착륙 중량', '데이터 품질'].map(st), ['ok', 'ok', 'ok', 'ok', 'bad', 'bad', 'ok', 'warn']);
  is('verdictRowsOn: 기억 함수(D.unc · att · dyn · exc)를 주어도 같은 줄', JSON.stringify(X.verdictRowsOn(Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 1, caution: 0 } },
    unc: e => X.eventUncOn(D, e), att: e => X.evAttitudeOn(e, D), dyn: e => X.ldDynOn(e, D), exc: () => X.excResultOn(D) }))) === JSON.stringify(VR), true);
  is('rollRefTxtOn: 브레이크 해제 못 찾고 GS 기준이면 경고 · 브레이크 열 없음', [X.rollRefTxtOn({ rollUsed: 'gs' }, { cfg: { rollGs: 30, rollRef: 'brake' }, sig: {} }).ok, X.rollRefTxtOn({ rollUsed: 'gs' }, { cfg: { rollGs: 30, rollRef: 'brake' }, sig: {} }).txt],
    [false, '브레이크 해제를 찾지 못해 GS > 30 km/h부터 (브레이크 열 없음)']);
}

// 0.90.1 판정 지점 표시 (설계 2026-12-15 그래프 읽기): 판정 줄 → 그래프 위 점 · 이름표. 지점 · 신호가 없으면 뺌
{
  const { D, g } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const D2 = Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 0, caution: 0 } }, sig: Object.assign({}, D.sig, { nz: sig(g.t, g.t.map(() => 1)) }) });
  const M = X.vdMarksOn(D2, LD), MT = X.vdMarksOn(D2, TO);
  is('vdMarksOn 착륙: 접지 강하율(레이더 고도) · 접지 하중 nz 2개, 접지 시각, 글에 측정 · 기준 · 판정 이름',
    [M.map(m => m.key).sort().join(), M.every(m => Math.abs(m.t - LD.pts.D.t) < 1e-9), M.every(m => /측정 /.test(m.text) && /기준 /.test(m.text) && / · (적합|주의|부적합|기준 없음|판정 보류)$/.test(m.text))],
    ['nz,radalt', true, true]);
  is('vdMarksOn 강하율: 판정 줄과 같은 값 · 판정 (3 > 2 부적합 → ✖)', (() => { const m = M.find(x => x.key === 'radalt'), r = X.verdictRowsOn(D2).find(x => x.type === 'ld' && x.item.startsWith('접지 강하율'));
    return [m.st, r.st, m.text.includes(`측정 ${r.val} m/s`), m.text[0]]; })(), ['bad', 'bad', true, '✖']);
  is('vdMarksOn 이륙: VR (기수 들기 26.5 s) · V15m (이륙완료) 2개, 대기속도 열(CAS)', [MT.map(m => m.key).join(), MT[0].t, MT[1].t === TO.pts.C.t], ['cas,cas', 26.5, true], 1e-9);
  const sg3 = Object.assign({}, D2.sig); delete sg3.radalt; delete sg3.vs;
  let M3 = null, err = '';
  try { M3 = X.vdMarksOn(Object.assign({}, D2, { sig: sg3 }), LD); } catch (x) { err = String(x); }
  is('vdMarksOn: 레이더 고도 · 수직 속도 열 없음 → 강하율 점 없음 · 오류 없음', [err, M3 && M3.some(m => /강하율/.test(m.item)), M3 && M3.length], ['', false, 1]);
  is('vdMarksOn: 이벤트 없음 → 빈 목록', X.vdMarksOn(D2, null), []);
  const sg4 = Object.assign({}, D2.sig); delete sg4.pitch; let M4 = null, err4 = '';
  try { M4 = X.vdMarksOn(Object.assign({}, D2, { sig: sg4 }), TO); } catch (x) { err4 = String(x); }
  is('vdMarksOn: 피치각 열 없음 → VR 점 없음 · 오류 없음 (V15m 은 그대로)', [err4, M4 && M4.map(m => m.item.slice(0, 2)).join()], ['', '15']);
}

// 0.90.1 그래프 아래 한 줄 요약 rangeSummaryOn (verdict.js): 최고 고도 · 최대 대기속도 · 구간 안 사건의 판정 수
{
  const { D, g } = FL, ev = X.computeEventsOn(D);
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const D2 = Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 0, caution: 0 } } });
  const VR = X.verdictRowsOn(D2).filter(r => r.type), n = st => VR.filter(r => r.st === st).length;
  is('rangeSummaryOn 전체 구간: 레이더 고도 최고 90 · CAS 최대 158 · 판정 수 (두 사건 모두 안)', X.rangeSummaryOn(D2, [g.t[0], g.t[g.N - 1]]),
    `이 구간: 최고 레이더 고도 90 · 최대 CAS 158 · 판정 ${n('bad') ? `부적합 ${n('bad')} · ` : ''}주의 ${n('warn')} · 확인 필요 ${n('hold')}`);
  is('rangeSummaryOn 이륙 전 10 s: 모두 0 · 판정 0', X.rangeSummaryOn(D2, [0, 10]), '이 구간: 최고 레이더 고도 0 · 최대 CAS 0 · 판정 주의 0 · 확인 필요 0');
  const sgA = Object.assign({}, D2.sig, { alt_msl: Object.assign(sig(g.t, g.t.map(t => 1000 + 20 * t)), { unit: 'm' }) });
  is('rangeSummaryOn: 해발 고도 있으면 그것 · 천 단위 쉼표 · 단위', X.rangeSummaryOn(Object.assign({}, D2, { sig: sgA }), [0, 100]).split(' · ')[0], '이 구간: 최고 고도 3,000 m');
  is('rangeSummaryOn: 고도 · 속도 열 없음 → 판정만', X.rangeSummaryOn(Object.assign({}, D2, { sig: {}, ev: { TO: [], LD: [] } }), [0, 10]), '이 구간: 판정 주의 0 · 확인 필요 0');
}
};
