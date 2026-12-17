'use strict';
/* 단위 시험 묶음: modeSegsOn · gnss.js · plan.js · fuel.js · perf.js (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
section('core.js 상태 신호 구간 modeSegsOn (v0.73.1, 검토 §27 안 1 — fuel.js · sysModeStats 가 같이 씀)');
{
  const J = x => JSON.stringify(x), sg = { t: [0, 1, 2, 3, NaN, 5, 6], v: [1, 1, 3, 3, 9, 1, NaN], n: 7 };
  is('값이 바뀌는 곳에서 나눔 · 끝 = 다음 값 시작 · 빈 값 건너뜀', J(X.modeSegsOn(sg).map(g => [g.v, g.t0, g.t1])), J([[1, 0, 2], [3, 2, 5], [1, 5, 5]]));
  is('신호 없음 · 빈 신호 → 빈 목록', J([X.modeSegsOn(null), X.modeSegsOn({ t: [], v: [], n: 0 })]), J([[], []]));
}

section('gnss.js GNSS 품질 · 나쁜 구간 · 위치 불확도 (v0.78.0) — 손계산');
{
  // 10 Hz, 20 s (200 칸): 위성 12 · HDOP 0.9 가 기본. 5.0 ~ 7.0 s 위성 4 (2 s), 12.0 ~ 12.5 s HDOP 3 (0.5 s, 최소 1 s 보다 짧음), 15.0 ~ 18.0 s HDOP 2.5 (3 s)
  const N = 200, dt = 0.1, t = Float64Array.from({ length: N }, (_, i) => i * dt);
  const ns = new Float64Array(N).fill(12), hd = new Float64Array(N).fill(0.9);
  for (let i = 50; i < 70; i++) ns[i] = 4;
  for (let i = 120; i < 125; i++) hd[i] = 3;
  for (let i = 150; i < 180; i++) hd[i] = 2.5;
  hd[100] = NaN;                                                                         // 빈칸은 판단에서 빠짐 (위성 수로는 좋음)
  const cfg = Object.assign({}, X.DEF_CFG), D = { grid: { N, dt, t, v: { nsat: ns, hdop: hd } }, cfg };
  const G = X.gnssOn(D);
  is('나쁜 구간 2곳 (위성 4개 2 s · HDOP 2.5 3 s), 0.5 s 짧은 구간은 빠짐', JSON.stringify(G.segs.map(x => [x.t0, x.t1, x.dur, x.satMin, x.hdopMax].map(v => +v.toFixed(6)))), JSON.stringify([[5, 7, 2, 4, 0.9], [15, 18, 3, 12, 2.5]]));
  is('전체: 위성 최소 4 · HDOP 최대 3 · 나쁜 시간 5 s · 값 있는 칸 100 %', [G.satMin, G.hdopMax, +G.badDur.toFixed(6), G.cover], [4, 3, 5, 1]);
  const W = X.gnssWinOn(D, 140, 190);
  is('창 14 ~ 19 s: HDOP 최대 2.5 → 위치 σ = 1.5 × 2.5 = 3.75 m · 나쁜 3 s', [W.hdopMax, W.satMin, +W.badDur.toFixed(6), +W.uPos.toFixed(6)], [2.5, 12, 3, 3.75]);
  is('창 0 ~ 4 s: HDOP 0.9 < 1 → 위치 σ = 1.5 m 그대로', +X.gnssWinOn(D, 0, 40).uPos.toFixed(6), 1.5);
  is('HDOP 열만 (HDOP 2.5 구간 1곳) · 위성 수 열만 (위성 4 구간 1곳) 있어도 됨, 둘 다 없으면 null', [X.gnssOn({ grid: { N, dt, t, v: { hdop: hd } }, cfg }).segs.length, X.gnssOn({ grid: { N, dt, t, v: { nsat: ns } }, cfg }).segs.length, X.gnssOn({ grid: { N, dt, t, v: {} }, cfg }), X.gnssWinOn({ grid: { N, dt, t, v: {} }, cfg }, 0, 9)], [1, 1, null, null]);
  const R = X.gnssRecOn(D);
  is('기록 results.gnss: 구간 2 · 기준 6 / 2 / 1 s', [R.segs.length, R.minSat, R.maxHdop, R.minDur, R.badDur], [2, 6, 2, 1, 5]);
}

section('plan.js 시험 계획 대비 실적 (v0.79.0) — 손계산');
{
  const J = x => JSON.stringify(x);
  const p = X.planParse('# 설명 줄\n시험점,고도(m),속도(km/h),시간(s),고도허용,속도허용,조종방식\nA,1000,200,,,,\nB;1500;250;20;50;10;3\nC,abc,200\n');
  is('계획 읽기: 머리 이름으로 칸 찾기 · 쉼표 · 세미콜론 · # 줄 · 숫자 아닌 줄은 오류', J([p.pts.map(x => [x.id, x.alt, x.spd, x.dur, x.altTol, x.spdTol, x.mode]), p.errs.length]),
    J([[['A', 1000, 200, null, null, null, null], ['B', 1500, 250, 20, 50, 10, 3]], 1]));
  is('영문 머리 (alt_tol 을 alt 보다 먼저) · 고도 칸 없으면 오류 · 빈 글 → 점 없음', J([X.planParse('id,alt,eas,alt_tol\nX,10,20,5').pts[0].altTol, X.planParse('id,eas\nX,1').errs.length, X.planParse('').pts.length]), J([5, 1, 0]));
  // 1 Hz 600 s: 0 ~ 100 지상, 공중 고도 1000 (100 ~ 300 s) → 1500 (300 ~ 600 s), EAS 200 → 250 (420 s 부터)
  const N = 601, t = Float64Array.from({ length: N }, (_, i) => i), st = new Int8Array(N).map((_, i) => i < 100 ? 1 : 0);
  const alt = Float64Array.from(t, x => x < 300 ? 1000 : 1500), eas = Float64Array.from(t, x => x < 420 ? 200 : 250), mode = Float64Array.from(t, x => x < 450 ? 3 : 5);
  const plan = '시험점,고도,속도,시간,조종방식\nA,1000,200,60,\nB,1500,250,60,3\nC,1500,250,60,\nD,3000,300,10,';
  const D = { grid: { N, dt: 1, t, v: { alt_msl: alt, eas, mode } }, st, cfg: Object.assign({}, X.DEF_CFG, { testPlan: plan }) };
  const P = X.planOn(D), row = id => P.rows.find(r => r.id === id);
  is('A: 공중 100 ~ 300 s (200 s, 지상 칸 뺌) → 완료 · 평균 1000 / 200', J([row('A').status, row('A').best.dur, row('A').best.t0, row('A').best.alt, row('A').best.spd]), J(['완료', 200, 100, 1000, 200]));
  is('B: 조종방식 3 인 420 ~ 450 s 만 (30 s < 60 s) → 부족 · C: 방식 무관 420 ~ 601 s → 완료', J([row('B').status, row('B').best.dur, row('C').status, row('C').best.dur]), J(['부족', 30, '완료', 181]));
  is('D: 상자에 안 들어감 → 미실시 · 가장 가까운 k = max(1500/30, 50/5) = 50 · 합계 완료 2 부족 1 미실시 1', J([row('D').status, row('D').near.k, P.done, P.short, P.none]), J(['미실시', 50, 2, 1, 1]));
  is('속도 신호: EAS 없으면 CAS · 설정 planSpd = tas 인데 없으면 신호 없음', J([X.planSigs({ v: { alt_wgs: 1, cas: 1 } }, { planSpd: 'auto' }), X.planOn({ grid: D.grid, st, cfg: Object.assign({}, D.cfg, { planSpd: 'tas' }) }).rows[0].status]),
    J([{ h: 'alt_wgs', v: 'cas' }, '신호 없음']));
  const R = X.planRecOn(D);
  is('기록 results.plan: 4점 · 신호 · A 완료 t0 100 · 계획 없음 → null', J([R.points.length, R.altSignal, R.spdSignal, R.points[0].status, R.points[0].t0, X.planRecOn({ grid: D.grid, st, cfg: X.DEF_CFG })]), J([4, 'alt_msl', 'eas', '완료', 100, null]));
}

section('fuel.js 연료 소모율 L/h → kg/h · 비행 전체 · 체계모드 · 연료량 감소 (v0.73) — 손계산');
{
  const J = x => JSON.stringify(x), a = 594.5418 / (800 * 800);
  is('VCF: 15 °C = 1, 35 °C = exp(−a·20·(1 + 0.8·a·20)), a = 594.5418/800²', [X.fuelVcfOn(800, 15), X.fuelVcfOn(800, 35)], [1, Math.exp(-a * 20 * (1 + 0.8 * a * 20))], 1e-12);
  const dr = (X.fuelRhoOn(800, 25) - X.fuelRhoOn(800, 5)) / 20;
  is('밀도 기울기 (5 ~ 25 °C) 가 공개 근사식 −0.81 kg/m³/°C 와 같은 크기 (−0.70 ~ −0.85)', dr > -0.85 && dr < -0.70, true);
  // 1 시간: 유량 360 L/h, 연료 온도 T, 좌·우 탱크가 각 144 kg 씩 줄어듦, 조종방식 82(자동이륙) → 83(자동착륙), 체계모드 1 · 3 · 1
  const mk = (o = {}) => {
    const T = 3600, dt = 1, N = (T + 120) / dt + 1, t = Float64Array.from({ length: N }, (_, i) => i * dt - 60), v = {};     // 자료는 −60 ~ 3660 s
    v.ff = new Float64Array(N).fill(360); v.fuel_t = new Float64Array(N).fill(o.T ?? 15);
    const drop = o.drop ?? 288;
    v.fuel_l = Float64Array.from(t, x => 500 - drop / 2 * x / T); v.fuel_r = Float64Array.from(t, x => 400 - drop / 2 * x / T);
    if (o.gap) for (let i = 1000; i <= 1100; i++) v.ff[i] = NaN;
    if (o.spike) v.fuel_l[62] = 1500;     // t = 2 s (비행 시작 0 s 의 앞뒤 5 s 창 안)
    if (o.noTemp) delete v.fuel_t; if (o.noFF) delete v.ff;
    const g = { N, dt, hz: 1, t, v }, raw = f => ({ t, v: Float64Array.from(t, f), n: N });
    // 조종방식: 이륙 전 지상 점검에서 자동이륙(82)을 잠깐 켰다 끔 (o.toggle: −55 ~ −50 s) → 0 ~ 1800 자동이륙 · 1800 ~ 3600 자동착륙
    const mf = x => o.toggle && x >= -55 && x < -50 ? 82 : x < 0 ? 80 : x < 1800 ? 82 : x < 3600 ? 83 : 96;
    const sg = o.noMode ? {} : { mode: raw(mf) }; if (!o.noMode) v.mode = Float64Array.from(t, mf);
    sg.sysmode = raw(x => x < 1200 ? 1 : x < 2400 ? 3 : 1);
    // 이착륙 사건 (공통 시간축 칸 i = t + 60): 활주 시작 5 s · 이륙 60 s · 접지 3540 s · 정지 3590 s
    const at = x => ({ i: x + 60, t: x }), EV = { TO: [{ type: 'to', R: 65, L: 120, pts: { R: at(5), L: at(60) } }], LD: [{ type: 'ld', D: 3600, E: 3650, pts: { D: at(3540), E: at(3590) } }] };
    return { grid: g, sig: sg, cfg: Object.assign({}, X.DEF_CFG, { atoMode: '82', aldMode: '83' }, o.cfg || {}), ev: o.ev === undefined ? EV : o.ev };
  };
  const F = X.fuelOn(mk()), fl = F.rows[0], m1 = F.rows.find(r => r.v === 1), m3 = F.rows.find(r => r.v === 3);
  is('15 °C · 360 L/h · ρ15 800 → 비행 전체 288 kg/h · 1 시간 288 kg · 자료 비율 1', [fl.kgh, fl.kg, fl.t, fl.cover], [288, 288, 3600, 1], 1e-9);
  is('비행 전체 = 첫 이륙에 이어진 82 구간 시작 ~ 마지막 착륙에 이어진 83 구간 끝 (설정 값)', J([fl.name, F.window.how, F.window.t0, F.window.t1]), J(['비행 전체', 'mode', 0, 3600]));
  const Ft = X.fuelOn(mk({ toggle: true })), D0 = mk({ toggle: true }), A0 = X.atoSegOn(D0, D0.ev.TO[0]);
  is('이륙 전 지상 점검에서 자동이륙을 잠깐 켰다 꺼도 시작은 이륙에 이어진 구간 (0 s, 예전 방식이면 −55 s) = 이착륙 탭 atoSegOn', J([Ft.window.t0, Ft.rows[0].t, D0.grid.t[A0.a]]), J([0, 3600, 0]));
  const Fh = X.fuelOn(mk({ cfg: { aldMode: '99' } }));
  is('자동착륙 값이 착륙 근처에 없음 → 끝은 착륙 정지 3590 s (근거 mixed)', J([Fh.window.how, Fh.window.t0, Fh.window.t1]), J(['mixed', 0, 3590]));
  const Fa = X.fuelOn(mk({ ev: null }));
  is('이착륙 사건이 없으면 기록 전체의 첫 82 ~ 마지막 83 (근거 modeAll)', J([Fa.window.how, Fa.window.t0, Fa.window.t1]), J(['modeAll', 0, 3600]));
  is('연료량 감소: 좌+우 288 kg · 차이 0 · 게이지로 본 ρ15 = 800', [fl.gauge, fl.diff, F.rho15Gauge], [288, 0, 800], 1e-6);
  is('체계모드 1 은 두 구간을 한 줄로 (자료 전체에서 2520 s · 201.6 kg), 3 은 1200 s · 96 kg', [m1.n, m1.t, m1.kg, m3.t, m3.kg], [2, 2520, 201.6, 1200, 96], 1e-6);
  is('체계모드 이름은 이름표 (001 = 지상, 011 = 임무)', [m1.name, m3.name], ['지상', '임무']);
  const F35 = X.fuelOn(mk({ T: 35 }));
  is('연료 온도 35 °C: kg/h = 360 × ρ(35) / 1000 · 평균 온도 35 · 밀도 ρ(35)', [F35.rows[0].kgh, F35.rows[0].T, F35.rows[0].rho], [360 * X.fuelRhoOn(800, 35) / 1000, 35, X.fuelRhoOn(800, 35)], 1e-9);
  const Fn = X.fuelOn(mk({ noTemp: true }));
  is('온도 열 없음: 15 °C 로 계산 · 온도 칸 NaN · 밀도 = ρ15', [Fn.tempSig, Fn.rows[0].kgh, Fn.rows[0].T, Fn.rows[0].rho], [false, 288, NaN, 800], 1e-9);
  const Fg = X.fuelOn(mk({ gap: true }));
  is('유량 빈칸 101 샘플: 그 앞뒤 102 s 를 빼고 적분 · 자료 비율 (3600−102)/3600 · 평균 kg/h 는 288 그대로', [Fg.rows[0].cover, Fg.rows[0].kgh, Fg.rows[0].kg], [(3600 - 102) / 3600, 288, 288 * (3600 - 102) / 3600], 1e-9);
  is('게이지 튐 한 샘플(+1000 kg)은 앞뒤 5 s 중앙값에서 빠짐 (중앙값이 한 샘플 옮겨 가 0.08 kg 이내)', X.fuelOn(mk({ spike: true })).rows[0].gauge, 288, 0.081);
  { // 0.89.1: 연료량 파일이 먼저 끝나 끝 칸이 비면 창 안에서 값 있는 마지막 칸으로 당김 (긴 샘플 20 Hz: 끝 0.15 s 빈 칸)
    const t = Float64Array.from({ length: 11 }, (_, i) => i), q = Float64Array.from(t, x => x >= 9 ? NaN : 100 - x);
    const g = { N: 11, dt: 1, t, v: { fuel_l: q } }, c = { fuelGaugeWin: 5 };
    is('연료량 끝 칸 빈 칸: t 10 → 값 있는 마지막 8 s (92) · t 20 (창 5 s 밖) → NaN · t 5 → 창 3 s 로 줄여 중앙값 95', [X.fuelGaugeAtOn(g, c, 10), X.fuelGaugeAtOn(g, c, 20), X.fuelGaugeAtOn(g, c, 5)], [92, NaN, 95], 1e-12);
  }
  const Fx = X.fuelOn(mk({ drop: 300 }));
  is('연료량 감소 300 kg: 차이 +12 kg (+4.17 %) · 게이지로 본 ρ15 833.3 (설정은 꺼 둠 → 계산은 800)', [Fx.rows[0].diff, Fx.rows[0].diffPct, Fx.rho15Gauge, Fx.rho15, Fx.rhoSrc], [12, 100 * 12 / 288, 300 / 360 * 1000, 800, 'cfg'], 1e-6);
  const Fy = X.fuelOn(mk({ drop: 300, cfg: { fuelRhoGauge: true } }));
  is('설정 "연료량으로 본 ρ15 쓰기" 켜면 그 값으로 → 유량계 300 kg · 차이 0', [Fy.rho15, Fy.rhoSrc, Fy.rows[0].kg, Fy.rows[0].diff], [300 / 360 * 1000, 'gauge', 300, 0], 1e-6);
  const Fe = X.fuelOn(mk({ noMode: true, ev: { TO: [{ pts: { R: { t: 10 } } }], LD: [{ pts: { E: { t: 3500 } } }] } }));
  is('조종방식 신호 없음: 첫 이륙 활주 시작 ~ 마지막 착륙 정지 (10 ~ 3500 s)', [Fe.window.how, Fe.rows[0].t, Fe.rows[0].kg], ['event', 3490, 288 * 3490 / 3600], 1e-6);
  const Fz = X.fuelOn(mk({ noMode: true, ev: null }));
  is('조종방식 · 이착륙 둘 다 없음: 비행 전체 줄 없이 체계모드 줄만', J([Fz.window.how, Fz.rows.map(r => r.kind)]), J(['none', ['mode', 'mode']]));
  const Fm = X.fuelOn(mk({ cfg: { atoMode: '', aldMode: '' } }));
  is('설정이 비면 조종방식 이름표의 "자동이륙"(0x52 = 82) · "자동착륙"(0x53 = 83) 값', J([Fm.window.how, Fm.window.ato, Fm.window.ald]), J(['mode', 82, 83]));
  const g0 = mk(); delete g0.grid.v.fuel_l; delete g0.grid.v.fuel_r;
  const Fq = X.fuelOn(g0);
  is('탱크 열 없음: 게이지 · 차이 NaN, 유량 표는 그대로', [Fq.gaugeSig, Fq.rows[0].gauge, Fq.rows[0].kg], [false, NaN, 288], 1e-9);
  is('유량 열 없음 → null', X.fuelOn(mk({ noFF: true })), null);
}

section('perf.js 비행 성능: 대기 상태 · 순항 · 상승 · 하강 · 엔진 추세 (v0.75) — 손계산');
{
  const Ts = h => 288.15 - 0.0065 * h, dl = h => Math.pow(1 - 2.25577e-5 * h, 5.25588), th = h => Ts(h) / 288.15;
  is('표준대기 1000 m: T 281.65 K · δ 0.88699 · σ 0.90746', [X.isaTempK(1000), X.isaDelta(1000), X.isaDelta(1000) / (X.isaTempK(1000) / 288.15)], [281.65, 0.886993, 0.907463], 1e-5);
  is('밀도고도: 표준일 σ(1500 m) → 1500 m · σ = 1 → 0', [X.isaDensAlt(dl(1500) / th(1500)), X.isaDensAlt(1)], [1500, 0], 1e-3);
  const mkA = (h, oat) => ({ N: 1, dt: 1, t: [0], v: Object.assign({ alt_msl: [h] }, oat === undefined ? {} : { oat: [oat] }) });
  const A1 = X.atmosOn(mkA(1000, 18.5)), sg1 = dl(1000) / (291.65 / 288.15);
  is('1000 m · 외기 18.5 °C: 표준대기 +10 °C · θ 291.65/288.15 · σ = δ/θ · 밀도고도 > 1000 m', [A1.isaDev[0], A1.theta[0], A1.sigma[0], A1.densAlt[0] > 1300], [10, 291.65 / 288.15, sg1, true], 1e-9);
  is('같은 σ 를 v0.35 isaSigma(1000, 18.5) 도 낸다 (식 차이 1e-4 안)', X.isaSigma(1000, 18.5), sg1, 1e-4);
  const A0 = X.atmosOn(mkA(1000));
  is('외기 열 없음: 표준 온도로 σ · 온도 차 NaN', [A0.oat, A0.sigma[0], A0.isaDev[0]], [false, dl(1000) / th(1000), NaN], 1e-9);
  is('고도 열 없음 → atmosOn · perfOn null', [X.atmosOn({ N: 1, v: {} }), X.perfOn({ grid: { N: 1, v: {} }, cfg: X.DEF_CFG })], [null, null]);
  const Te = X.perfTasOn({ N: 1, v: { eas: [180] } }, A1);
  is('TAS 열 없으면 EAS ÷ √σ', [Te.v[0], Te.src], [180 / Math.sqrt(sg1), 'EAS ÷ √σ'], 1e-9);
  const Rd = X.perfRocOn({ N: 11, dt: 0.5, t: [], v: { alt_msl: Float64Array.from({ length: 11 }, (_, i) => 100 + i) } });
  is('수직 속도 열 없으면 기압고도 ±1 s 미분 (0.5 s 마다 1 m → 2 m/s)', [Rd.v[5], Rd.tape, isNaN(Rd.v[0])], [2, false, true], 1e-9);

  // 비행: 0 ~ 1200 s 상승 dh/dt = 5 − 0.002 h (h = 2500(1 − e^(−0.002t))), 1201 ~ 2399 s 순항 (TAS 180 · GS 200 · 36 kg/h · 연료 좌우 50 + 50),
  // 2400 ~ 2700 s 하강 −3 m/s (TAS 160). 스로틀 90 / 60 / 20, 회전수 = 2000 √θ · 토크 = 100 δ (보정하면 2000 · 100)
  const mk = (o = {}) => {
    const N = 2701, t = Float64Array.from({ length: N }, (_, i) => i), v = {}, F = n => new Float64Array(N);
    const h1 = 2500 * (1 - Math.exp(-2.4));
    v.alt_msl = Float64Array.from(t, x => x <= 1200 ? 2500 * (1 - Math.exp(-0.002 * x)) : x < 2400 ? h1 : h1 - 3 * (x - 2400));
    v.vs = Float64Array.from(t, (x, i) => x <= 1200 ? 5 - 0.002 * v.alt_msl[i] : x < 2400 ? 0 : -3);
    v.tas = Float64Array.from(t, x => x <= 1200 ? 150 : x < 2400 ? 180 : 160); v.gs = Float64Array.from(t, x => x <= 1200 ? 140 : x < 2400 ? 200 : 150);
    v.ff_kg = F().fill(36); v.fuel_l = F().fill(50); v.fuel_r = F().fill(50);
    v.thr = Float64Array.from(t, x => x <= 1200 ? 90 : x < 2400 ? 60 : 20);
    v.rpm = Float64Array.from(t, (x, i) => 2000 * Math.sqrt(th(v.alt_msl[i]))); v.trq = Float64Array.from(t, (x, i) => 100 * dl(v.alt_msl[i]));
    if (o.oat !== undefined) v.oat = Float64Array.from(v.alt_msl, h => Ts(h) - 273.15 + o.oat);
    return { grid: { N, dt: 1, hz: 1, t, v }, sig: {}, cfg: Object.assign({}, X.DEF_CFG, o.cfg || {}), st: null };
  };
  const P = X.perfOn(mk()), C = P.cruise.segs;
  is('순항 1 구간 (상승 끝 TAS 150 은 폭 5 km/h 넘어 끊김 → 1201 ~ 2399 s)', [C.length, C[0].t0, C[0].t1], [1, 1201, 2399]);
  is('비항속거리 공기 180/36 = 5 · 땅 200/36 km/kg', [C[0].srAir, C[0].srGnd, P.cruise.best.tas], [5, 200 / 36, 180], 1e-9);
  is('남은 연료 100 kg → 항속 시간 100/36 h · 항속 거리 × GS 200', [C[0].fuel, C[0].endur, C[0].range], [100, 100 / 36, 100 / 36 * 200], 1e-9);
  const K = P.climb;
  is('상승 구간 1 (상승률 > 1 m/s: h < 2000 → 0 ~ 804 s) · 칸 150 m 가 0 ~ 2100 m 까지 14 칸', [K.segs.length, K.segs[0].t0, K.segs[0].t1, K.bins.length, K.bins[0].lo, K.bins[13].hi], [1, 0, 804, 14, 0, 2100]);
  is('직선 맞춤 상승률 = 5 − 0.002 h → 실용 상승한도 (5 − 0.508)/0.002 = 2246 m · 절대 2500 m · 자료(2100 m) 위로 외삽', [K.fit.c0, K.fit.c1, K.fit.service, K.fit.absolute, K.fit.extrap], [5, -0.002, 2246, 2500, true], 1e-6);
  is('하강 1 구간: 강하율 3 m/s · 활공비 (160/3.6)/3', [K.descent.length, K.descent[0].rate, K.descent[0].glide], [1, 3, 160 / 3.6 / 3], 1e-9);
  const E = P.engine;
  is('엔진: 스로틀 20 · 60 · 90 세 칸 · 보정 회전수 2000 · 보정 토크 100 (고도가 달라도 같음)', E.flatMap(x => [x.thr, x.rpmC, x.trqC]), [20, 2000, 100, 60, 2000, 100, 90, 2000, 100], 1e-6);
  const Ph = X.perfOn(mk({ oat: 15 })), b0 = Ph.climb.bins[0];
  is('외기 표준 +15 °C: 온도 차 평균 15 · 수직 속도(테이프라인) × T표준/T시험 = 표준일 상승률 → 같은 칸이 더 작아짐', [Ph.atm.isaDevMean, b0.rocStd < b0.rocTape, b0.rocStd / b0.rocTape], [15, true, Ts(b0.h) / (Ts(b0.h) + 15)], 2e-4);
  const Pw = X.perfOn(mk({ cfg: { perfWref: 1000 } }));
  is('기준 중량을 넣었지만 중량(기준중량 · 연료 신호) 없음 → 중량 환산 안 함', [Pw.climb.fit.weighted, Pw.climb.fit.service], [false, 2246], 1e-6);
  const R = X.perfRecOn(mk());
  is('기록 results.perf: 칸 · 숫자 4자리', [R.tasSource, R.rocSource, R.cruise.length, R.bestCruise, R.climb.ceiling.service, R.climb.ceiling.extrapolated, R.descent.length, R.engine.length, R.atmosphere.isaDevMean],
    ['TAS 열', '수직 속도 열', 1, 180, 2246, true, 1, 3, null], 1e-9);
}
};
