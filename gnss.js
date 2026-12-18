// @ts-check
'use strict';
/* GNSS 품질 (v0.78.0)
 * 위성 수(nsat) · HDOP(hdop) 열이 있으면 공통 시간축에서 품질이 나쁜 구간을 찾는다.
 *   나쁨 = 위성 수 < gnssMinSat  또는  HDOP > gnssMaxHdop   (값이 없는 칸은 판단하지 않음)
 *   이어진 나쁜 칸이 gnssMinDur 초 이상이면 한 구간.
 * 위치 불확도: 위치 정확도 uPos 는 HDOP 1 기준(1σ) → 어떤 구간의 위치 σ = uPos × max(1, 그 구간 최대 HDOP).
 *   (수평 위치 오차 ≈ UERE × HDOP — 위성 배치가 나쁠수록 오차가 HDOP 배로 커짐)
 * 계산만 (전역 S · 화면 없음). D = {grid, cfg}. MATLAB: matlab/fta_gnss.m 이 같은 식. */

/* 칸 i 가 나쁜지: 1 나쁨 · 0 좋음 · -1 판단 못 함(두 값 모두 없음) */
function gnssBadAt(ns, hd, i, c) {
  const a = ns ? ns[i] : NaN, b = hd ? hd[i] : NaN;
  if (!isFinite(a) && !isFinite(b)) return -1;
  return (isFinite(a) && a < c.gnssMinSat) || (isFinite(b) && b > c.gnssMaxHdop) ? 1 : 0;
}

/** @param {FtaData} D */
function gnssOn(D) {
  const g = D.grid, c = D.cfg, ns = g.v.nsat, hd = g.v.hdop;
  if (!ns && !hd) return null;
  const N = g.N, dt = g.dt, segs = [];
  let known = 0, satMin = Infinity, hdopMax = -Infinity, hSum = 0, hN = 0, s0 = -1;
  const close = e => {
    const dur = (e - s0 + 1) * dt;
    if (dur >= c.gnssMinDur - 1e-9) {
      let sm = Infinity, hm = -Infinity;
      for (let i = s0; i <= e; i++) { if (ns && isFinite(ns[i])) sm = Math.min(sm, ns[i]); if (hd && isFinite(hd[i])) hm = Math.max(hm, hd[i]); }
      segs.push({ s: s0, e, t0: g.t[s0], t1: g.t[e] + dt, dur, satMin: isFinite(sm) ? sm : NaN, hdopMax: isFinite(hm) ? hm : NaN });
    }
    s0 = -1;
  };
  for (let i = 0; i < N; i++) {
    const b = gnssBadAt(ns, hd, i, c);
    if (b >= 0) known++;
    if (ns && isFinite(ns[i])) satMin = Math.min(satMin, ns[i]);
    if (hd && isFinite(hd[i])) { hdopMax = Math.max(hdopMax, hd[i]); hSum += hd[i]; hN++; }
    if (b === 1) { if (s0 < 0) s0 = i; } else if (s0 >= 0) close(i - 1);
  }
  if (s0 >= 0) close(N - 1);
  return { has: { nsat: !!ns, hdop: !!hd }, cover: N ? known / N : 0, satMin: isFinite(satMin) ? satMin : NaN, hdopMax: isFinite(hdopMax) ? hdopMax : NaN,
    hdopMean: hN ? hSum / hN : NaN, segs, badDur: segs.reduce((a, x) => a + x.dur, 0), minSat: c.gnssMinSat, maxHdop: c.gnssMaxHdop };
}

/* 칸 a..b (공통 시간축 번호) 의 GNSS 품질: 최대 HDOP · 최소 위성 수 · 나쁜 시간(s) · 위치 σ(m). 열이 없으면 null */
function gnssWinOn(D, a, b) {
  const g = D.grid, c = D.cfg, ns = g.v.nsat, hd = g.v.hdop;
  if ((!ns && !hd) || !isFinite(a) || !isFinite(b)) return null;
  const i0 = Math.max(0, Math.min(a, b)), i1 = Math.min(g.N - 1, Math.max(a, b));
  let hm = -Infinity, sm = Infinity, bad = 0;
  for (let i = i0; i <= i1; i++) {
    if (hd && isFinite(hd[i])) hm = Math.max(hm, hd[i]);
    if (ns && isFinite(ns[i])) sm = Math.min(sm, ns[i]);
    if (gnssBadAt(ns, hd, i, c) === 1) bad++;
  }
  const hdopMax = isFinite(hm) ? hm : NaN;
  return { hdopMax, satMin: isFinite(sm) ? sm : NaN, badDur: bad * g.dt, uPos: c.uPos * (isFinite(hdopMax) ? Math.max(1, hdopMax) : 1) };
}

/* 분석 기록 칸 results.gnss (v0.78.0). 열이 없으면 null */
function gnssRecOn(D) {
  const G = gnssOn(D); if (!G) return null;
  const r = (x, d = 4) => isFinite(x) ? +x.toFixed(d) : null;
  return { has: G.has, cover: r(G.cover), satMin: r(G.satMin), hdopMax: r(G.hdopMax), hdopMean: r(G.hdopMean), badDur: r(G.badDur),
    minSat: G.minSat, maxHdop: G.maxHdop, minDur: D.cfg.gnssMinDur,
    segs: G.segs.map(x => ({ t0: r(x.t0), t1: r(x.t1), dur: r(x.dur), satMin: r(x.satMin), hdopMax: r(x.hdopMax) })) };
}
