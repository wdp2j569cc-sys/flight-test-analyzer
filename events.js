// @ts-check
'use strict';
/* ==================== 사건 찾기 (v0.55, app.js 에서 떼어 냄) ====================
 * 이륙 · 접지 · 바운스 · 지상활주 · 비행구간을 공통 시간축에서 찾는다.
 * computeEventsOn(dat) 은 자료 묶음 dat = { grid, sig, cfg [, at] } (D 는 안에서 접지 위치 이름이라 dat) 만 읽고 사건 묶음을 돌려준다 (S · 화면 없음 → tests/unit 에서 Node 로 시험).
 * 화면 쪽 computeEvents() (app.js) 가 dataOf() 를 넘기고 결과를 S.ev 에 넣는다. */
/* 비행구간: 키 · 이름 · 라이트 색 (v0.56 dataviz 검사 통과 색: 이웃 구간 색약 ΔE ≥ 8 · 정상 시각 ΔE ≥ 15 · 바탕 대비 3:1, 다크 색은 app.js phColor) */
const PHASES = [
  ['taxi',    '지상(택시·정지)',          '#8e8e93'],
  ['to_roll', '이륙 지상활주',             '#e06f00'],
  ['to_air',  '이륙 상승(이륙완료까지)',   '#c2367a'],
  ['air',     '비행',                      '#0a64d6'],
  ['appr',    '최종 접근(기준높이~접지)',  '#1e8e3e'],
  ['ld_roll', '착륙 지상활주',             '#8944ab'],
  ['unk',     '미상(WOW 없음)',            '#d1d1d6'],
];
const PH = Object.fromEntries(PHASES.map((p, i) => [p[0], i]));
const WHEELS = [['wow_n', '전륜'], ['wow_l', '좌 주륜'], ['wow_r', '우 주륜']];
// 바퀴별 지상/공중 상태와 접지 기준 (computeEventsOn 1단계)
function wowStatesOn(dat) {
  const g = dat.grid, N = g.N, V = g.v, c = dat.cfg, dt = g.dt;
  const eq = (a, b) => isFinite(a) && Math.abs(a - b) < 1e-9;
  // 바퀴별 상태: 1 지상, 0 공중, -1 모름
  const Wh = {};
  for (const [k] of WHEELS) if (V[k]) { const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = isNaN(V[k][i]) ? -1 : (eq(V[k][i], c.wowGround) ? 1 : 0); Wh[k] = a; }
  let wk = Object.keys(Wh), wowSrc = 'WOW ' + wk.map(k => WHEELS.find(w => w[0] === k)[1]).join('·');
  if (!wk.length && V.radalt) {
    const ra0 = raGround(V.radalt, V.gs), th = ra0 + 0.5;       // 지상 RA 는 안테나 높이만큼 0 이 아닐 수 있음
    const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = isNaN(V.radalt[i]) ? -1 : (V.radalt[i] < th ? 1 : 0);
    Wh.ra = a; wk = ['ra']; wowSrc = `레이더고도<${f(th, 1)}m (WOW 대체${ra0 ? `, 지상 ${f(ra0, 1)}m` : ''})`;
  }
  const mains = ['wow_l', 'wow_r'].filter(k => Wh[k]);
  const tdKeys = c.tdRef === 'any' || !mains.length ? wk : mains;
  const anyG = new Int8Array(N), tdC = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    let known = 0, on = 0; for (const k of wk) { const s = Wh[k][i]; if (s >= 0) { known++; if (s === 1) on++; } }
    anyG[i] = known ? (on ? 1 : 0) : -1;
    let tk = 0, ton = 0; for (const k of tdKeys) { const s = Wh[k][i]; if (s >= 0) { tk++; if (s === 1) ton++; } }
    tdC[i] = tk ? ((c.tdRef === 'mainBoth' ? ton === tk : ton > 0) ? 1 : 0) : -1;
  }
  // 짧은 깜박임(wowGlitch 초 미만의 0/1 덩어리)을 앞뒤 값으로 메움 — 접지 순간 떨림·비행 중 잡음 1샘플
  const deglitch = (A) => { const gl = Math.round((+c.wowGlitch || 0) / dt); if (gl < 1) return;
    for (let i = 1; i < N; ) { if (A[i] === A[i - 1] || A[i] < 0) { i++; continue; } let j = i; while (j < N && A[j] === A[i]) j++;
      if (j < N && j - i < gl && A[j] === A[i - 1] && A[i - 1] >= 0) A.fill(A[i - 1], i, j); i = j; } };
  deglitch(anyG); deglitch(tdC);
  return { Wh, wk, wowSrc, tdKeys, anyG, tdC };
}
// 이륙 · 접지 순간과 바운스 찾기 (computeEventsOn 2단계)
// 바운스 세기: 첫 접촉 j 뒤 bw 샘플 안에서 접지 기준이 떨어졌다가 다시 닿은 횟수 nb 와 가장 긴 공중 샘플 수 mx (minAir 샘플 미만 공중은 셈 안 함)
function bounceCountOn(tdC, j, N, bw, minAir) {
  let nb = 0, air = 0, mx = 0, inAir = false;
  for (let k = j + 1; k < Math.min(N, j + bw + 1); k++) {
    if (tdC[k] === 0 && tdC[k - 1] === 1) { inAir = true; air = 0; }
    if (!inAir) continue;
    if (tdC[k] !== 1) { air++; continue; }
    if (air >= minAir) { nb++; mx = Math.max(mx, air); }
    inAir = false;
  }
  return { nb, mx };
}
function liftsTdsOn(dat, W) {
  const g = dat.grid, N = g.N, V = g.v, c = dat.cfg, dt = g.dt;
  const { wk, anyG, tdC } = W;
  let { wowSrc } = W;
  const raTh = (V.radalt ? raGround(V.radalt, V.gs) : 0) + 0.5;     // 첫 접촉 찾기에서 뺄 레이더 고도 (지상 값 + 0.5 m, v0.31)
  const m = Math.max(1, Math.round(c.debounce / dt)), bw = Math.round(c.bounceWin / dt), minAir = Math.max(1, Math.round((+c.bounceMinAir || 0) / dt));
  const lifts = [], tds = [], bounces = [];
  let cur = -1, last = 0, init = -1;
  for (let i = 0; i < N; i++) {
    if (cur < 0) { if (anyG[i] >= 0) init = cur = anyG[i]; continue; }
    if (cur === 1 && anyG[i] === 0) {           // 모든 바퀴가 떨어짐 → 이륙
      let ok = true; for (let k = i; k < Math.min(N, i + m); k++) if (anyG[k] === 1) { ok = false; break; }
      if (ok) { lifts.push(i); cur = 0; last = i; }
    } else if (cur === 0 && tdC[i] === 1) {     // 접지 기준 충족 → 접지(유지 확인)
      let ok = true; for (let k = i; k < Math.min(N, i + m); k++) if (anyG[k] === 0) { ok = false; break; }
      if (ok) {
        // 튀었다가 다시 닿은 경우: 직전 bounceWin 안의 첫 접촉을 접지로
        const RAv = V.radalt;
        let j = i; for (let k = Math.max(last + 1, i - bw); k < i; k++) if (tdC[k] === 1 && !(RAv && RAv[k] > raTh)) { j = k; break; }
        // 바운스: 첫 접촉 뒤 bounceWin 안에서 주륜(접지 기준)이 떨어졌다가 다시 닿은 횟수 (전륜은 닿아 있어도 셈)
        const { nb, mx } = bounceCountOn(tdC, j, N, bw, minAir);
        tds.push(j); bounces.push({ n: nb, maxAir: mx * dt, confirm: i }); cur = 1; last = i;
      }
    }
  }
  // WOW 가 없어 레이더 고도로 접지를 찾았으면 수직가속도(nz) 충격으로 접지 시각을 다듬음 (v0.31):
  // 레이더 고도 접지 −1 s ~ +0.5 s 안에서 nz 가 1 g 에서 0.15 g 넘게 벗어난 첫 샘플
  let nzTd = 0;
  if (wk[0] === 'ra' && V.nz) for (let q = 0; q < tds.length; q++) {
    const j0 = tds[q], a = Math.max(q ? tds[q - 1] + 1 : 0, j0 - Math.round(1 / dt)), b = Math.min(N - 1, j0 + Math.round(0.5 / dt));
    for (let k = a; k <= b; k++) if (isFinite(V.nz[k]) && Math.abs(V.nz[k] - 1) >= 0.15) { tds[q] = k; nzTd++; break; }
  }
  if (nzTd) wowSrc += ` + nz 충격(±0.15 g)으로 접지 시각 보정 ${nzTd}회`;
  return { lifts, tds, bounces, init, wowSrc };
}
function computeEventsOn(dat) {
  const g = dat.grid, N = g.N, V = g.v, c = dat.cfg, dt = g.dt;
  const dGS = (a, b) => distGSOn(g, c, a, b), dGeo = (a, b) => distGeoOn(g, a, b), edges = (k, t0, t1, isNew) => rawEdgesIn(dat.sig[k], t0, t1, isNew);
  const eq = (a, b) => isFinite(a) && Math.abs(a - b) < 1e-9;
  const W = wowStatesOn(dat), { tdKeys, anyG } = W;
  const { lifts, tds, bounces, init, wowSrc } = liftsTdsOn(dat, W);
  // 지상/공중 상태와 비행구간
  const st = new Int8Array(N).fill(-1), ph = new Int8Array(N).fill(PH.unk);
  const evs = [...lifts.map(i => [i, 0]), ...tds.map(i => [i, 1])].sort((a, b) => a[0] - b[0]);
  let state = -1, p = 0;
  for (let i = 0; i < N; i++) {
    if (state < 0 && anyG[i] >= 0 && p === 0) state = init;
    while (p < evs.length && evs[p][0] === i) state = evs[p++][1];
    st[i] = state; ph[i] = state === 1 ? PH.taxi : state === 0 ? PH.air : PH.unk;
  }
  const H = V.radalt, alt = V.alt_msl || V.alt_wgs, gs = V.gs;
  let G = null; const pickG = i => (G = V.lat && V.lon && i >= 0 ? pickRunwayIn(runwaysOf(c), V.lat[i], V.lon[i]) : null);   // 이벤트마다 가장 가까운 활주로
  // 지점 값은 원본 샘플에서 (공통 시간축보다 정밀)
  const SNAPK = ['lat', 'lon', 'gs', 'eas', 'radalt', 'alt_msl', 'alt_wgs', 'mode', 'brake', ...WHEELS.map(w => w[0])];
  const snapT = (t, dir, i) => {
    if (!isFinite(t)) return null;
    const o = { i: i ?? Math.round((t - g.t[0]) / dt), t };
    for (const k of SNAPK) o[k] = atOn(dat, k, t);
    Object.assign(o, rwyPos(G, o.lat, o.lon, dir));
    return o;
  };
  const snap = (i, dir) => (i < 0 || i >= N) ? null : snapT(g.t[i], dir, i);
  const onG = v => eq(v, c.wowGround);
  const maxCross = (a, b, dir) => {
    if (!G || !V.lat || !V.lon || a < 0 || b < a) return NaN;
    const cr = []; for (let i = a; i <= b; i++) cr.push(rwyPos(G, V.lat[i], V.lon[i], dir).cross);
    let mx = 0;
    const hw = Math.max(2, Math.ceil(3 * ((dat.sig.lat && dat.sig.lat.mdt) || 0) / dt));   // 위치 튐 한두 샘플은 무시 (위치 샘플 ±3개 폭 중앙값)
    for (let i = 0; i < cr.length; i++) {
      const w = cr.slice(Math.max(0, i - hw), i + hw + 1).filter(isFinite).sort((x1, x2) => x1 - x2); if (!w.length) continue;
      const x = w[w.length >> 1]; if (Math.abs(x) > Math.abs(mx)) mx = x;
    }
    return mx;
  };
  const ato = c.atoMode === '' || c.atoMode === null ? NaN : parseFloat(c.atoMode);
  const K = { dat, g, N, V, c, dt, H, alt, gs, ph, lifts, tds, bounces, tdKeys, ato, eq, onG, edges, dGS, dGeo, snapT, snap, maxCross, pickG };
  const TO = lifts.map((L, k) => takeoffEventOn(K, L, k));
  const LD = tds.map((D, k) => landingEventOn(K, D, k));
  return { st, ph, lifts, tds, TO, LD, wowSrc, rwys: runwaysOf(c) };
}
// 이륙 사건 하나 (computeEventsOn 3단계, K = 공용 값 · 함수)
function takeoffEventOn(K, L, k) {
  const { g, N, V, c, dt, H, alt, gs, ph, tds, ato, eq, onG, edges, dGS, dGeo, snapT, snap, maxCross, pickG } = K;
  const G = pickG(L);
  const nextTD = tds.find(d => d > L) ?? N - 1;
  const prevTD = [...tds].reverse().find(d => d < L) ?? 0;
  const cand = {};
  const vl = V.brake ? (isFinite(V.brake[L - 1]) ? V.brake[L - 1] : V.brake[L]) : NaN, relAuto = isFinite(vl) && !eq(vl, c.brakeRel), rel = relAuto ? vl : c.brakeRel;   // 이륙 순간 = 풀림 (0/1 반대 기록)
  if (V.brake) for (let i = L; i > prevTD + 1; i--) if (eq(V.brake[i], rel) && isFinite(V.brake[i - 1]) && !eq(V.brake[i - 1], rel)) { cand.brake = i; break; }
  if (V.mode && isFinite(ato)) for (let i = L; i > prevTD + 1; i--) if (eq(V.mode[i], ato) && !eq(V.mode[i - 1], ato)) { cand.mode = i; break; }
  if (gs) { let i = L - 1; while (i > prevTD && isFinite(gs[i]) && gs[i] > c.rollGs) i--; cand.gs = Math.min(L, i + 1); }
  const offRwy = [];      // 0.85.1: 활주로 밖(계류장 · 유도로)에서 풀린 브레이크 · 켜진 자동이륙 방식은 이륙 시작으로 쓰지 않음
  for (const o of ['brake', 'mode']) if (cand[o] !== undefined && V.lat && V.lon && !onRunwayOn(G, V.lat[cand[o]], V.lon[cand[o]], c)) { offRwy.push(o); delete cand[o]; }
  const order = [c.rollRef, 'brake', 'mode', 'gs'];
  const used = order.find(o => cand[o] !== undefined);
  const R = used ? cand[used] : L;
  const useRA = c.toRef === 'radalt' && H;
  const h = useRA ? (i => H[i]) : (alt ? (i => alt[i] - alt[L]) : null);
  let C = -1;
  if (h) for (let i = L; i < nextTD; i++) { const x = h(i); if (isFinite(x) && x >= c.toHeight) { C = i; break; } }
  for (let i = R; i < L; i++) ph[i] = PH.to_roll;
  if (C > 0) for (let i = L; i <= C; i++) ph[i] = PH.to_air;
  const dir = rwyDirOn(g, G, toDirFrom(g, R, L), L);      // 0.85.1: 이륙 직전 10 s 움직임 (이륙 시작이 활주로 밖이어도 뒤집히지 않게)
  // 바퀴별 떨어진 시각(원본 WOW) → 이륙 = 마지막 바퀴가 떨어진 시각
  const wh = {}, offs = [];
  for (const [wk_] of WHEELS) {
    const e = edges(wk_, g.t[R] - 1, g.t[L] + 2 * dt, v => !onG(v));
    if (e.length) { const te = e[e.length - 1]; wh[wk_] = snapT(te, dir); offs.push(te); }
  }
  const tL = offs.length ? Math.max(...offs) : g.t[L];
  const candT = {};
  for (const o of ['brake', 'mode']) if (cand[o] !== undefined) {
    const isNew = o === 'brake' ? (v => eq(v, rel)) : (v => eq(v, ato));
    const e = edges(o, g.t[cand[o]] - 2 * dt, g.t[cand[o]] + dt, isNew);
    candT[o] = e.length ? e[e.length - 1] : g.t[cand[o]];
  }
  if (cand.gs !== undefined) candT.gs = g.t[cand.gs];
  const pts = { R: snapT(used ? candT[used] : g.t[R], dir, R), L: snapT(tL, dir, L), C: snap(C, dir) };
  for (const o of ['brake', 'mode', 'gs']) if (cand[o] !== undefined) pts['r_' + o] = snapT(candT[o], dir, cand[o]);
  return {
    type: 'to', k: k + 1, R, L, C, rwy: G, href: useRA ? '레이더고도' : '해발고도 상승량', rollUsed: used || '없음', rollOffRwy: offRwy, dir, brakeRel: rel, brakeAuto: relAuto,
    rollGS: dGS(R, L), rollGeo: dGeo(R, L), airGS: dGS(L, C), airGeo: dGeo(L, C),
    totGS: dGS(R, C), totGeo: dGeo(R, C), rollT: pts.L.t - pts.R.t, airT: C > 0 ? g.t[C] - pts.L.t : NaN,
    maxCross: maxCross(R, L, dir), pts, wh,
  };
}
// 착륙 사건 하나 (computeEventsOn 3단계)
function landingEventOn(K, D, k) {
  const { dat, g, N, V, c, dt, H, alt, gs, ph, lifts, bounces, tdKeys, onG, edges, dGS, dGeo, snapT, snap, maxCross, pickG } = K;
  const G = pickG(D);
  const prevL = [...lifts].reverse().find(l => l < D) ?? 0;
  const nextL = lifts.find(l => l > D) ?? N - 1;
  const h = H ? (i => H[i]) : (alt ? (i => alt[i] - alt[D]) : null);
  let A = -1;
  if (h) { for (let i = D - 1; i > prevL; i--) { const x = h(i); if (isFinite(x) && x >= c.ldHeight) { A = i; break; } } }
  let E = D;
  let rollTrunc = false;
  if (gs) { const gap = Math.max(1, Math.round((+c.gsBridge || 0) / dt)); let i = D, lastOk = isFinite(gs[D]) ? D : -1;
    while (i < nextL - 1 && (!isFinite(gs[i]) || gs[i] > c.stopGs)) { if (isFinite(gs[i])) lastOk = i; else if (lastOk >= 0 && i - lastOk > gap) break; else if (lastOk < 0 && i - D > gap) break; i++; }
    E = isFinite(gs[i]) ? i : Math.max(D, lastOk); rollTrunc = !(isFinite(gs[E]) && gs[E] <= c.stopGs); }     // GS 가 gsBridge 초보다 오래 끊기면 마지막 값에서 멈춤
  if (A > 0) for (let i = A; i < D; i++) ph[i] = PH.appr;
  for (let i = D; i <= E; i++) ph[i] = PH.ld_roll;
  const kk = Math.max(1, Math.round(c.sinkWin / dt));
  let sink = NaN;
  if (h && D - kk >= 0) { const a = h(D - kk), b = h(D); if (isFinite(a) && isFinite(b)) sink = (a - b) / (kk * dt); }
  // 접지 하중: 접지 −0.5 s ~ +1 s 의 nz 최대 (v0.31)
  let nzPk = NaN; if (V.nz) for (let i = Math.max(0, D - Math.round(0.5 / dt)); i <= Math.min(N - 1, D + Math.round(1 / dt)); i++) if (isFinite(V.nz[i]) && !(V.nz[i] <= nzPk)) nzPk = V.nz[i];
  // 완전 정지 (인증 착륙거리 = 50 ft 높이 ~ 완전 정지, v0.31): 활주 끝(GS < stopGs) 뒤 20 s 안에 GS < fullStopGs 가 1 s 이어지면
  let S0 = -1;
  if (gs && !rollTrunc) { const hold = Math.max(1, Math.round(1 / dt)), lim = Math.min(nextL - 1, E + Math.round(20 / dt));
    for (let i = D; i <= lim && S0 < 0; i++) { if (!(gs[i] < c.fullStopGs)) continue; let ok = true; for (let q1 = i; q1 < Math.min(N, i + hold); q1++) if (!(gs[q1] < c.fullStopGs)) { ok = false; break; } if (ok) S0 = i; } }
  const dir = rwyDirOn(g, G, A > 0 ? A : Math.max(0, D - Math.round(3 / dt)), E > D ? E : D);
  // 접지 시각을 원본 WOW 샘플로 다듬음
  const firsts = tdKeys.filter(tk => dat.sig[tk]).map(tk => edges(tk, g.t[D] - 2 * dt, g.t[D] + dt, onG)[0]).filter(x => x !== undefined);
  const tD = firsts.length ? (c.tdRef === 'mainBoth' ? Math.max(...firsts) : Math.min(...firsts)) : g.t[D];
  const wh = {};
  for (const [wk_] of WHEELS) {
    const e = edges(wk_, Math.max(g.t[prevL], tD - (c.tdRef === 'mainBoth' ? c.bounceWin : 2 * dt)), g.t[E] + dt, onG);
    if (e.length) wh[wk_] = snapT(e[0], dir);
  }
  return {
    type: 'ld', k: k + 1, A, D, E, rwy: G, href: H ? '레이더고도' : '해발고도(접지점 기준)', dir, bounce: bounces[k], rollTrunc,
    airGS: dGS(A, D), airGeo: dGeo(A, D), rollGS: dGS(D, E), rollGeo: dGeo(D, E),
    totGS: dGS(A, E), rollT: g.t[E] - tD, airT: A > 0 ? tD - g.t[A] : NaN, sink, nzPk,
    stop: S0 >= 0 ? { i: S0, t: g.t[S0], rollGS: dGS(D, S0), totGS: A > 0 ? dGS(A, S0) : NaN } : null,
    maxCross: maxCross(D, E, dir), pts: { A: snap(A, dir), D: snapT(tD, dir, D), E: snap(E, dir) }, wh,
  };
}
