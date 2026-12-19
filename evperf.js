// @ts-check
'use strict';
/* ==================== 이착륙 성능 해석 6칸 그림의 계산 (0.97.0, MATLAB fg_perf.m · fta_speeds.m 과 같은 정의) ====================
 * 자료 묶음 dat = { grid, sig, cfg [, rws] } 만 읽는다 (전역 S · 화면 없음 → tests/unit 에서 Node 로 시험). 그리기는 tab-perf6.js.
 *   이륙: 속도–시간(Vr · Vlof) · 피치각/피치 속도 · 높이–거리(지상 · 공중) · 가속도–속도(직선 맞춤) · 거리–시간 · 바람
 *   착륙: 접근 경로(활공각 편차) · 강하율–시간 · 속도–시간(Vtd) · 수직 하중(없으면 피치) · 감속도–속도 · 바람
 * 공통 시간축 값으로 계산하는 칸은 MATLAB 과 같은 식 (평활 = MATLAB nmovmean, 미분 = cderiv). 판정에 쓰는 값은 HTML 판정과 같은 값을 씀:
 *   VR = rotationTOn(피치 원본 샘플), 접지 하중 = e.nzPk(원본 샘플), 강하율 = e.sink, 거리 = 이착륙 탐지의 GS 적분 값 */

/** MATLAB nmovmean(x, n): conv(x, ones(n), 'same') ÷ 값 있는 개수 (빈 값 뺌). 짝수 n 은 MATLAB 처럼 뒤로 한 칸 더
 * @param {ArrayLike<number>} x @param {number} n @returns {Float64Array} */
function pfMovMean(x, n) {
  const N = x.length, y = new Float64Array(N); n = Math.max(1, Math.round(n));
  const lo = Math.floor(n / 2) - n + 1, hi = Math.floor(n / 2);
  for (let i = 0; i < N; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i + lo); j <= Math.min(N - 1, i + hi); j++) if (isFinite(x[j])) { s += x[j]; c++; }
    y[i] = c ? s / c : NaN;
  }
  return y;
}
/** MATLAB cderiv: 가운데 차분 (양 끝 NaN) @param {ArrayLike<number>} x @param {number} dt @returns {Float64Array} */
function pfDeriv(x, dt) {
  const N = x.length, d = new Float64Array(N).fill(NaN);
  for (let i = 1; i < N - 1; i++) d[i] = (x[i + 1] - x[i - 1]) / (2 * dt);
  return d;
}
/** 최소제곱 직선 y = a + b·x @param {number[]} X @param {number[]} Y @returns {{a: number, b: number}} */
function pfLine(X, Y) {
  const n = X.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) { sx += X[k]; sy += Y[k]; sxx += X[k] * X[k]; sxy += X[k] * Y[k]; }
  const den = n * sxx - sx * sx; if (!(n >= 2) || !den) return { a: NaN, b: NaN };
  const b = (n * sxy - sx * sy) / den; return { a: (sy - b * sx) / n, b };
}
const pfRows = (g, s) => Math.max(1, Math.round(s / g.dt));
const pfMean = A => A.length ? A.reduce((s, x) => s + x, 0) / A.length : NaN;

/** 그림 구간 (MATLAB 과 같게 그림 구간보다 조금 넓게 읽음) */
function pfRange(dat, e) {
  const g = dat.grid, P = evtPlotRangeOn(dat, e), N = g.N;
  if (e.type === 'to') {
    const C = e.C > 0 ? e.C : e.L;
    return { i0: Math.max(0, Math.min(e.R - pfRows(g, 5), P.i0)), i1: Math.min(N - 1, Math.max(e.L + pfRows(g, 15), C + pfRows(g, 15), P.i1)), P };
  }
  let i0 = Math.max(0, e.D - pfRows(g, 40)); if (e.A > 0) i0 = Math.max(0, Math.min(i0, e.A - pfRows(g, 10)));
  return { i0: Math.max(0, Math.min(i0, P.i0)), i1: Math.min(N - 1, Math.max(Math.max(e.D + pfRows(g, 5), e.E) + pfRows(g, 5), P.i1)), P };
}
/** GS(km/h) 적분 거리 [m] (기준 행 = 0, 빈 값은 앞뒤 직선 이음 — MATLAB fg_cumGS) */
function pfCumGS(g, i0, i1, base) {
  const gs = g.v.gs, n = i1 - i0 + 1, s = new Float64Array(n), d = new Float64Array(n);
  const ok = []; for (let j = 0; j < n; j++) if (gs && isFinite(gs[i0 + j])) ok.push(j);
  if (ok.length < 2) return d.fill(NaN);
  for (let j = 0, q = 0; j < n; j++) {
    while (q < ok.length - 2 && ok[q + 1] < j) q++;
    const a = ok[q], b = ok[q + 1]; s[j] = (gs[i0 + a] + (gs[i0 + b] - gs[i0 + a]) * (j - a) / (b - a)) / 3.6;
  }
  for (let j = 1; j < n; j++) d[j] = d[j - 1] + (s[j - 1] + s[j]) / 2 * g.dt;
  const off = d[Math.min(n - 1, Math.max(0, base - i0))]; for (let j = 0; j < n; j++) d[j] -= off;
  return d;
}

/** 평활 미분 (MATLAB cderiv(nmovmean(x, n), dt)) 을 [a, b] 행만. 앞뒤 n + 2 행을 더 읽어 전체로 계산한 값과 같음 (24 h 자료에서도 가볍게).
 * @param {(i: number) => number} A 행 값 @param {number} N 전체 행 수 @param {number} a @param {number} b @param {number} n 평활 행 수 @param {number} dt
 * @returns {(i: number) => number} 행 → 값 ([a, b] 밖은 NaN) */
function pfSmoothDiff(A, N, a, b, n, dt) {
  const p = n + 2, lo = Math.max(0, a - p), hi = Math.min(N - 1, b + p), x = new Float64Array(Math.max(0, hi - lo + 1));
  for (let i = lo; i <= hi; i++) x[i - lo] = A(i);
  const d = pfDeriv(pfMovMean(x, n), dt);
  return i => i >= a && i <= b && i > 0 && i < N - 1 ? d[i - lo] : NaN;
}

/** 이륙: 회전(피치 속도 최대) · 가속도 맞춤. 회전 시점 = rotationTOn (HTML 판정 VR 과 같음) */
function pfRotation(dat, e, R) {
  const g = dat.grid, V = g.v, rt = rotationTOn(e, dat), sp = evSpeedsOn(e, dat);
  const o = { t: rt ? rt.t : NaN, v: sp.vr, src: sp.src, rate: NaN, pitchLof: V.pitch ? V.pitch[e.L] : NaN, q: null };
  if (!V.pitch) return o;
  const p = V.pitch, b = Math.min(g.N - 1, Math.max(R.i1, e.L + pfRows(g, 1)));
  o.q = pfSmoothDiff(i => p[i], g.N, R.i0, b, pfRows(g, 0.3), g.dt);      // 피치 속도 [°/s] (0.3 s 평활)
  if (isFinite(o.t)) for (let i = Math.max(0, lowerBound(g.t, o.t)); i <= Math.min(g.N - 1, e.L + pfRows(g, 1)); i++) { const q = o.q(i); if (isFinite(q) && !(q <= o.rate)) o.rate = q; }
  return o;
}
/* 가속도 [m/s²] = GS(공통 시간축 km/h → m/s) 1 s 평활 미분. 출발 · 이륙 순간 1 s 는 뺌 */
function pfAccel(dat, e) {
  const g = dat.grid, gs = g.v.gs, o = { rows: [0, -1], fit: { a: NaN, b: NaN }, mean: NaN, X: [], Y: [] };
  if (!gs) return o;
  o.rows = [e.R + pfRows(g, 1), e.L - pfRows(g, 1)];
  const acc = pfSmoothDiff(i => gs[i] / 3.6, g.N, o.rows[0], o.rows[1], pfRows(g, 1), g.dt);
  for (let i = o.rows[0]; i <= o.rows[1]; i++) { const a = acc(i); if (isFinite(gs[i]) && isFinite(a) && gs[i] > 10) { o.X.push(gs[i]); o.Y.push(a); } }
  if (o.X.length > 5) { o.fit = pfLine(o.X, o.Y); o.mean = pfMean(o.Y); }
  return o;
}
function pfTakeoff(dat, e, R) {
  const g = dat.grid, rot = pfRotation(dat, e, R), acc = pfAccel(dat, e), sp = evSpeedsOn(e, dat);
  return { rot, acc, dist: pfCumGS(g, R.i0, R.i1, e.R),
    info: { vr: rot.v, tR: rot.t, rate: rot.rate, pitchLof: rot.pitchLof, vlof: sp.vlof, v15: sp.v15, src: sp.src,
      groundRoll: e.rollGS, airDist: e.airGS, totalGS: e.totGS, rollTime: e.rollT, accA: acc.fit.a, accB: acc.fit.b, accMean: acc.mean } };
}

/** 착륙: 접근 경로 활공각 편차 (접근 기준높이 ~ 접지, MATLAB fg_glideDev) */
function pfGlide(dat, e, F, h) {
  const c = dat.cfg, ga = +c.gsAngle, aim = +c.gsAim, o = { ga, aim, rms: NaN, max: NaN };
  if (!F || F.noPlan || !h || !(e.A > 0) || !(e.D > e.A)) return o;
  const r = []; for (let i = e.A; i <= e.D; i++) { const x = F.pos(i).along, y = h(i), d = y - (aim - x) * Math.tan(ga * EG_D2R); if (isFinite(d)) r.push(d); }
  if (r.length) { o.rms = Math.sqrt(pfMean(r.map(x => x * x))); o.max = r.reduce((m, x) => Math.abs(x) > Math.abs(m) ? x : m, 0); }
  return o;
}
/* 감속도 [m/s²] (접지 + 0.5 s ~ 활주 끝 − 1 s, GS > 7.2 km/h = MATLAB 2 m/s) */
function pfDecel(dat, e) {
  const g = dat.grid, gs = g.v.gs, o = { rows: [0, -1], mean: NaN, max: NaN, X: [], Y: [] };
  if (!gs || !(e.E > e.D)) return o;
  o.rows = [e.D + pfRows(g, 0.5), Math.min(g.N - 1, Math.max(e.D + pfRows(g, 0.5), e.E - pfRows(g, 1)))];
  const d = pfSmoothDiff(i => gs[i] / 3.6, g.N, o.rows[0], o.rows[1], pfRows(g, 1), g.dt);
  for (let i = o.rows[0]; i <= o.rows[1]; i++) { const x = -d(i); if (isFinite(gs[i]) && isFinite(x) && gs[i] > 7.2) { o.X.push(gs[i]); o.Y.push(x); } }
  if (o.Y.length) { o.mean = pfMean(o.Y); o.max = Math.max(...o.Y); }
  return o;
}
function pfLanding(dat, e, R) {
  const g = dat.grid, V = g.v, h = evtHeightOn(dat, e), F = evtFrameOn(dat, e, R.i0, R.i1);
  const hd = h ? pfSmoothDiff(h, g.N, R.i0, R.i1, pfRows(g, 0.5), g.dt) : () => NaN;      // 강하율 = 높이 0.5 s 평활 미분
  const sink = i => -hd(i), glide = pfGlide(dat, e, F, h), dec = pfDecel(dat, e), sp = evSpeedsOn(e, dat);
  return { F, sink, glide, dec,
    info: { sinkTd: e.sink, nzPeak: V.nz ? e.nzPk : NaN, pitchTd: V.pitch ? V.pitch[e.D] : NaN, vtd: sp.vtd, src: sp.src,
      glideRms: glide.rms, glideMax: glide.max, decMean: dec.mean, decMax: dec.max, airDist: e.airGS, rollGS: e.rollGS,
      landingDist: (e.A > 0 ? e.airGS : NaN) + e.rollGS } };
}
/** 6칸 그림 한 벌의 계산. 돌려주는 info 의 숫자는 MATLAB [fig, info] = fta_plot(D, 'perf', …) 의 info 와 같은 뜻 */
function evPerfOn(dat, e) {
  const R = pfRange(dat, e), o = Object.assign({ type: e.type, i0: R.i0, i1: R.i1, P: R.P }, e.type === 'to' ? pfTakeoff(dat, e, R) : pfLanding(dat, e, R));
  const AW = acWindOn(dat, e);      // 바람 칸: 그림 구간 성분 + AC 25-7D 구간 평균 · 돌풍 (바람 그래프 · 판정과 같은 값)
  o.WD = evtWindOn(dat, e, R.i0, R.i1); o.AW = AW;
  Object.assign(o.info, { hName: e.href, headMean: AW.head ? AW.head.mean : NaN, crossMean: AW.cross ? AW.cross.mean : NaN, gust: AW.cross ? AW.cross.gust : NaN });
  return o;
}
