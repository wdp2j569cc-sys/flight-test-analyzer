// @ts-check
'use strict';
/* 비행 성능 (v0.75, 사용자 요청): ① 대기 상태 ② 순항 성능 · 항속 ③ 상승 · 하강 성능 ⑥ 엔진 출력 추세
 * 계산만 (전역 S · 화면 없음). D = {grid, sig, cfg, st?} — st = 공통 시간축 칸마다 지상(1) / 공중(0), 없으면 모두 공중으로 봄.
 * 단위: 고도 m · 속도 km/h (TAS · GS) · 상승률 m/s · 온도 °C · 연료 kg/h · 중량 kg.
 * 고도 = 열 지정 '해발/기압 고도' 를 기압고도(표준대기 1013.25 hPa 기준)로 본다. QNH 고도면 대기 상태 · 환산 값이 그만큼 틀림 (판정 기준서 10l).
 * 환산은 단순 모델 (엔진 출력이 온도 · 고도에 따라 바뀌는 것은 넣지 않음) — 기체 · 엔진 자료로 바꿀 곳은 docs/criteria.md 10l 에 적음. */

/* ---------- ① 국제표준대기 (ICAO, 11 km 까지 대류권 · 그 위 성층권 하부) ---------- */
const ISA_K = 2.25577e-5, ISA_N = 5.25588, ISA_T0 = 288.15;
/* 고도 h(m), 외기온도(°C, 없으면 표준) → 밀도비 σ (v0.35 tools.js 에서 옮김, 식 그대로 — 바람 · 표준 조건 보정이 씀) */
function isaSigma(h, oatC) {
  const p = 101325 * Math.pow(Math.max(0.01, 1 - 2.25577e-5 * h), 5.25588);
  const T = isFinite(oatC) ? oatC + 273.15 : 288.15 - 0.0065 * h;
  return p / (287.05287 * T) / 1.225;
}
function isaTempK(h) { return h < 11000 ? ISA_T0 - 0.0065 * h : 216.65; }
function isaDelta(h) { return h < 11000 ? Math.pow(Math.max(1e-6, 1 - ISA_K * h), ISA_N) : 0.223361 * Math.exp(-(h - 11000) / 6341.62); }
/* 밀도비 → 밀도고도 (표준대기에서 그 밀도가 되는 고도) */
function isaDensAlt(sig) {
  if (!(sig > 0)) return NaN;
  const s11 = 0.297076;                               // 11 km 의 σ
  return sig >= s11 ? (1 - Math.pow(sig, 1 / (ISA_N - 1))) / ISA_K : 11000 - 6341.62 * Math.log(sig / s11);
}
/* 공통 시간축 대기 상태: hp 기압고도 · T 외기(K) · isaDev 표준대기와 온도 차 · delta · theta · sigma · densAlt. 고도 열이 없으면 null */
function atmosOn(g) {
  const H = g.v.alt_msl, O = g.v.oat; if (!H) return null;
  const N = g.N, A = { oat: !!O, isaDev: new Float64Array(N).fill(NaN), delta: new Float64Array(N).fill(NaN), theta: new Float64Array(N).fill(NaN),
    sigma: new Float64Array(N).fill(NaN), densAlt: new Float64Array(N).fill(NaN) };
  for (let i = 0; i < N; i++) {
    const h = H[i]; if (!isFinite(h)) continue;
    const Ts = isaTempK(h), T = O && isFinite(O[i]) ? O[i] + 273.15 : O ? NaN : Ts; if (!isFinite(T)) continue;
    const d = isaDelta(h), th = T / ISA_T0;
    A.delta[i] = d; A.theta[i] = th; A.sigma[i] = d / th; A.densAlt[i] = isaDensAlt(d / th); A.isaDev[i] = O ? T - Ts : NaN;
  }
  return A;
}

/* ---------- 공통 ---------- */
/* 진대기속도 km/h: TAS 열 → 없으면 EAS (없으면 CAS) ÷ √σ */
function perfTasOn(g, A) {
  const V = g.v; if (V.tas) return { v: V.tas, src: 'TAS 열' };
  const E = V.eas || V.cas; if (!E || !A) return null;
  const o = new Float64Array(g.N).fill(NaN);
  for (let i = 0; i < g.N; i++) if (isFinite(E[i]) && A.sigma[i] > 0) o[i] = E[i] / Math.sqrt(A.sigma[i]);
  return { v: o, src: `${V.eas ? 'EAS' : 'CAS'} ÷ √σ` };
}
/* 상승률 m/s: 수직 속도 열(실제 높이 변화 = 테이프라인) → 없으면 기압고도를 ±1 s 로 미분 (기압고도 변화율) */
function perfRocOn(g) {
  const V = g.v; if (V.vs) return { v: V.vs, tape: true, src: '수직 속도 열' };
  const h = V.alt_msl; if (!h) return null;
  const k = Math.max(1, Math.round(1 / g.dt)), o = new Float64Array(g.N).fill(NaN);
  for (let i = k; i < g.N - k; i++) o[i] = (h[i + k] - h[i - k]) / (2 * k * g.dt);
  return { v: o, tape: false, src: '기압고도 미분 (±1 s)' };
}
const perfAir = (D, i) => !D.st || D.st[i] === 0;
function perfMean(arr, a, b) { if (!arr) return NaN; let s = 0, n = 0; for (let i = a; i <= b; i++) if (isFinite(arr[i])) { s += arr[i]; n++; } return n ? s / n : NaN; }
/* 연료 kg/h: 계산 신호 ff_kg (fuel.js, 게이지 ρ15 반영) → 없으면 설정 ρ15 로 */
function perfKgh(D) { const g = D.grid; return g.v.ff_kg || (g.v.ff ? fuelKghOn(g, +D.cfg.fuelRho15 > 0 ? +D.cfg.fuelRho15 : 800) : null); }

/* ---------- ② 순항 성능 · 항속 ----------
 * 순항 구간 = 공중 · |상승률| ≤ cruVs · 구간 안 TAS 폭 ≤ cruDv · 고도 폭 ≤ cruDh 가 cruMin 초 넘게 이어짐 (앞에서부터 늘려 감).
 * 비항속거리 = TAS ÷ kg/h (공기 기준 km/kg) · GS ÷ kg/h (땅 기준). 남은 연료 = 구간 끝 탱크 합(fuel.js 게이지 중앙값),
 * 항속 시간 = 남은 연료 ÷ kg/h, 항속 거리 = 항속 시간 × GS (예비 연료는 빼지 않음) */
function cruiseOn(D, A, tas, roc) {
  const g = D.grid, c = D.cfg, V = g.v, H = V.alt_msl, T = tas && tas.v, R = roc && roc.v; if (!H || !T || !R) return { segs: [], best: null };
  const vs = +c.cruVs || 0.5, dv = +c.cruDv || 5, dh = +c.cruDh || 30, minDur = +c.cruMin || 60, kgh = perfKgh(D), out = [];
  const ok = i => perfAir(D, i) && isFinite(T[i]) && isFinite(H[i]) && isFinite(R[i]) && Math.abs(R[i]) <= vs;
  for (let i = 0; i < g.N;) {
    if (!ok(i)) { i++; continue; }
    let tmin = T[i], tmax = T[i], hmin = H[i], hmax = H[i], j = i + 1;
    for (; j < g.N && ok(j); j++) {
      tmin = Math.min(tmin, T[j]); tmax = Math.max(tmax, T[j]); hmin = Math.min(hmin, H[j]); hmax = Math.max(hmax, H[j]);
      if (tmax - tmin > dv || hmax - hmin > dh) break;
    }
    const a = i, b = j - 1; i = j;
    if (g.t[b] - g.t[a] < minDur) continue;
    const m = arr => perfMean(arr, a, b), q = m(kgh), tv = m(T), gs = m(V.gs), rem = fuelGaugeAtOn(g, c, g.t[b]);
    const W = acWeightAtOn(D, (g.t[a] + g.t[b]) / 2), end = q > 0 && isFinite(rem) ? rem / q : NaN;
    out.push({ t0: g.t[a], t1: g.t[b], dur: g.t[b] - g.t[a], hp: m(H), densAlt: A ? m(A.densAlt) : NaN, isaDev: A ? m(A.isaDev) : NaN, tas: tv, gs, kgh: q,
      srAir: q > 0 ? tv / q : NaN, srGnd: q > 0 && isFinite(gs) ? gs / q : NaN, fuel: rem, endur: end, range: isFinite(end) && isFinite(gs) ? end * gs : NaN, w: W.w,
      thr: m(V.thr), rpm: m(V.rpm), trq: m(V.trq) });
  }
  const withSr = out.filter(s => isFinite(s.srAir)), best = withSr.length ? withSr.reduce((x, y) => (y.srAir > x.srAir ? y : x)) : null;
  return { segs: out, best };
}

/* ---------- ③ 상승 · 하강 성능 ----------
 * 상승 구간 = 공중 · 상승률 > clbMin 이 clbDur 초 넘게 (하강은 < −clbMin). 상승 구간을 기압고도 clbBin m 칸으로 나눠 칸마다 평균.
 * 표준일 상승률 (기압고도 기준) = 테이프라인 × T표준/T시험 (수직 속도 열이 없으면 기압고도 미분이 이미 이 값).
 * 중량 환산 (perfWref > 0): × W시험/W기준 (잉여 동력이 같다고 봄). 칸 평균을 고도에 직선으로 맞춰
 * 실용 상승한도 = 0.508 m/s (100 ft/min) · 절대 상승한도 = 0 m/s 가 되는 고도 (자료 위로 외삽이면 표시) */
const PERF_SERVICE_ROC = 0.508;
function perfRuns(D, ok, minDur) {
  const g = D.grid, out = [];
  for (let i = 0; i < g.N;) { if (!ok(i)) { i++; continue; } let j = i; while (j + 1 < g.N && ok(j + 1)) j++; if (g.t[j] - g.t[i] >= minDur) out.push([i, j]); i = j + 1; }
  return out;
}
function climbOn(D, A, tas, roc) {
  const g = D.grid, c = D.cfg, V = g.v, H = V.alt_msl, R = roc && roc.v, T = tas && tas.v; if (!H || !R) return { segs: [], bins: [], fit: null, descent: [] };
  const thr = +c.clbMin || 1, minDur = +c.clbDur || 30, bin = +c.clbBin || 150, wRef = +c.perfWref || 0;
  const tsRatio = i => (A && A.theta[i] > 0 ? isaTempK(H[i]) / (A.theta[i] * ISA_T0) : 1);           // T표준 / T시험
  const rocStdP = i => (roc.tape ? R[i] * tsRatio(i) : R[i]);                                            // 표준일 · 기압고도 기준
  const rocTape = i => (roc.tape ? R[i] : R[i] / tsRatio(i));
  const seg = ([a, b]) => { const m = arr => perfMean(arr, a, b); return { t0: g.t[a], t1: g.t[b], dur: g.t[b] - g.t[a], h0: H[a], h1: H[b], roc: m(R), tas: m(T), thr: m(V.thr), rpm: m(V.rpm) }; };
  const up = perfRuns(D, i => perfAir(D, i) && isFinite(H[i]) && R[i] > thr, minDur);
  const dn = perfRuns(D, i => perfAir(D, i) && isFinite(H[i]) && R[i] < -thr, minDur);
  const B = new Map();
  for (const [a, b] of up) for (let i = a; i <= b; i++) {
    const k = Math.floor(H[i] / bin), W = wRef > 0 ? acWeightAtOn(D, g.t[i]).w : NaN, kw = wRef > 0 ? W / wRef : 1;
    const x = B.get(k) || B.set(k, { k, n: 0, h: 0, rp: 0, rt: 0, rs: 0, nS: 0, tas: 0, nT: 0, dev: 0, nD: 0, w: 0, nW: 0 }).get(k);
    x.n++; x.h += H[i]; x.rp += rocStdP(i); x.rt += rocTape(i);
    if (isFinite(kw)) { x.rs += rocStdP(i) * kw; x.nS++; }
    if (T && isFinite(T[i])) { x.tas += T[i]; x.nT++; }
    if (A && isFinite(A.isaDev[i])) { x.dev += A.isaDev[i]; x.nD++; }
    if (isFinite(W)) { x.w += W; x.nW++; }
  }
  const minN = Math.max(1, Math.round(5 / g.dt));                                                       // 칸마다 5 s 넘게
  const bins = [...B.values()].filter(x => x.n >= minN).sort((p, q) => p.k - q.k).map(x => ({ lo: x.k * bin, hi: (x.k + 1) * bin, sec: x.n * g.dt, h: x.h / x.n,
    rocTape: x.rt / x.n, rocStd: x.rp / x.n, rocW: x.nS ? x.rs / x.nS : NaN, tas: x.nT ? x.tas / x.nT : NaN, isaDev: x.nD ? x.dev / x.nD : NaN, w: x.nW ? x.w / x.nW : NaN }));
  // 직선 맞춤 (초 가중): 상승률 = c0 + c1 · h
  const yOf = b => (wRef > 0 && isFinite(b.rocW) ? b.rocW : b.rocStd);
  let fit = null;
  if (bins.length >= 3) {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const b of bins) { const w = b.sec, y = yOf(b); if (!isFinite(y)) continue; sw += w; sx += w * b.h; sy += w * y; sxx += w * b.h * b.h; sxy += w * b.h * y; }
    const den = sw * sxx - sx * sx;
    if (den > 0) {
      const c1 = (sw * sxy - sx * sy) / den, c0 = (sy - c1 * sx) / sw, hTop = Math.max(...bins.map(b => b.hi));
      const svc = c1 < 0 ? (PERF_SERVICE_ROC - c0) / c1 : NaN, abs = c1 < 0 ? -c0 / c1 : NaN;
      fit = { c0, c1, service: svc, absolute: abs, extrap: !(svc <= hTop), weighted: wRef > 0 && bins.some(b => isFinite(b.rocW)), hTop };
    }
  }
  const descent = dn.map(seg).map(s => Object.assign(s, { rate: -s.roc, glide: isFinite(s.tas) && s.roc < 0 ? (s.tas / 3.6) / -s.roc : NaN }));
  return { segs: up.map(seg), bins, fit, descent };
}

/* ---------- ⑥ 엔진 출력 추세 ----------
 * 공중에서 스로틀이 ±1 s 동안 engBin/2 안으로 고정된 칸만, 스로틀 값을 engBin 폭으로 묶어 평균.
 * 보정 회전수 = N / √θ · 보정 토크 = Q / δ (θ = T시험/288.15 K, δ = 기압비) — 고도 · 온도가 달라도 같은 출력 설정이면 비슷해야 함 (비행끼리 비교해 엔진 변화를 봄) */
function engineOn(D, A) {
  const g = D.grid, V = g.v, P = V.thr; if (!P || !(V.rpm || V.trq)) return [];
  const w = +D.cfg.engBin || 5, k = Math.max(1, Math.round(1 / g.dt)), B = new Map();
  for (let i = k; i < g.N - k; i++) {
    if (!perfAir(D, i) || !isFinite(P[i]) || Math.abs(P[i + k] - P[i - k]) > w / 2) continue;
    const th = A ? A.theta[i] : NaN, de = A ? A.delta[i] : NaN, key = Math.round(P[i] / w);
    const x = B.get(key) || B.set(key, { key, n: 0, thr: 0, s: {} }).get(key);
    x.n++; x.thr += P[i];
    const add = (nm, v) => { if (!isFinite(v)) return; const y = x.s[nm] || (x.s[nm] = [0, 0]); y[0] += v; y[1]++; };
    add('rpm', V.rpm && V.rpm[i]); add('trq', V.trq && V.trq[i]); add('hp', V.alt_msl && V.alt_msl[i]); add('isaDev', A && A.isaDev[i]);
    add('rpmC', V.rpm && th > 0 ? V.rpm[i] / Math.sqrt(th) : NaN); add('trqC', V.trq && de > 0 ? V.trq[i] / de : NaN);
  }
  const minN = Math.max(1, Math.round(10 / g.dt)), mv = (x, nm) => (x.s[nm] ? x.s[nm][0] / x.s[nm][1] : NaN);
  return [...B.values()].filter(x => x.n >= minN).sort((p, q) => p.key - q.key).map(x => ({ thr: x.thr / x.n, sec: x.n * g.dt, rpm: mv(x, 'rpm'), trq: mv(x, 'trq'),
    hp: mv(x, 'hp'), isaDev: mv(x, 'isaDev'), rpmC: mv(x, 'rpmC'), trqC: mv(x, 'trqC') }));
}

/* ---------- 묶음 ---------- */
/** @param {FtaData} D */
function perfOn(D) {
  const g = D.grid; if (!g || !g.v.alt_msl) return null;
  const A = atmosOn(g), tas = perfTasOn(g, A), roc = perfRocOn(g);
  let dmin = Infinity, dmax = -Infinity, dsum = 0, dn = 0, hdx = -Infinity;
  for (let i = 0; i < g.N; i++) { if (!perfAir(D, i)) continue; const d = A.isaDev[i]; if (isFinite(d)) { dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); dsum += d; dn++; } if (isFinite(A.densAlt[i])) hdx = Math.max(hdx, A.densAlt[i]); }
  const atm = { oat: A.oat, isaDevMean: dn ? dsum / dn : NaN, isaDevMin: dn ? dmin : NaN, isaDevMax: dn ? dmax : NaN, densAltMax: isFinite(hdx) ? hdx : NaN };
  return { A, atm, tasSrc: tas ? tas.src : null, rocSrc: roc ? roc.src : null, cruise: cruiseOn(D, A, tas, roc), climb: climbOn(D, A, tas, roc), engine: engineOn(D, A) };
}
/* 분석 기록 results.perf (숫자 4자리) */
/** @param {FtaData} D */
function perfRecOn(D) {
  const P = perfOn(D); if (!P) return null;
  const r = x => (isFinite(x) ? +(+x).toFixed(4) : null), o = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? r(v) : v]));
  const C = P.climb;
  return { atmosphere: o(P.atm), tasSource: P.tasSrc, rocSource: P.rocSrc,
    cruise: P.cruise.segs.map(o), bestCruise: P.cruise.best ? r(P.cruise.best.tas) : null,
    climb: { segments: C.segs.map(o), bins: C.bins.map(o), ceiling: C.fit ? { service: r(C.fit.service), absolute: r(C.fit.absolute), extrapolated: C.fit.extrap, slope: r(C.fit.c1), intercept: r(C.fit.c0), weightCorrected: C.fit.weighted } : null },
    descent: C.descent.map(o), engine: P.engine.map(o) };
}
