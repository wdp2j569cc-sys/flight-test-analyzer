// @ts-check
'use strict';
/* ==================== 이착륙 기하 · 그림 구간 · 바람 (v0.65, tab-trk.js 에서 떼어 냄, docs/architecture-review.md 안 G) ====================
 * 모두 자료 묶음 dat = { grid, sig, cfg [, at, rws] } 만 읽는다 (전역 S · 화면 없음 → tests/unit 에서 Node 로 시험).
 *   dat.rws = 그림에 그릴 활주로 목록 (화면 쪽은 shownRunways() = 등록 · 추정). 없으면 runwaysOf(dat.cfg).
 * 화면 쪽 껍데기 (tab-trk.js 의 evtFrame · profRange · toInfo · acWind …) 가 evtDat() 를 넘긴다.
 * 판정(modea.js) · 분석 기록(report.js) · 도구(tools.js) 가 쓰는 계산은 이 파일에 있고, 화면 파일에는 그리기만 남는다. */
const EG_D2R = Math.PI / 180, EG_R2D = 180 / Math.PI;

/* ---------- 이착륙 그래프 공통 시간축 (v0.77, 사용자 요청: 시간축 스케일 · 눈금이 그림마다 다르면 안 됨 — MATLAB fta_evtaxis · fttick 과 같음) ----------
 * 이 이착륙의 모든 시간 그래프 = 그림 구간(evtPlotRangeOn) · 같은 기준(이륙 = 이륙시작, 없으면 이륙 · 착륙 = 접지) · 같은 눈금 간격 */
const EVT_TSTEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
function evtT0On(e) {
  const p = e.type === 'to' ? (e.pts.R && isFinite(e.pts.R.t) ? ['이륙시작', e.pts.R] : ['이륙', e.pts.L]) : ['접지', e.pts.D];
  return { t: p[1].t, name: p[0], label: `${p[0]} 기준 시간 [s] (− 이전 · + 이후)` };      // 0.87.0: 부호 뜻
}
function timeStepOf(span) { return EVT_TSTEPS.find(s => span / s <= 9) || 7200; }     // (구간 ÷ 간격) ≤ 9 인 가장 작은 간격
function relTickVals(x0, x1) {        // 기준부터 초 [x0, x1] 의 눈금 (0 을 지나는 간격의 배수)
  const st = timeStepOf(x1 - x0), out = [];
  for (let k = Math.ceil(x0 / st - 1e-9); k * st <= x1 + 1e-9; k++) out.push(+(k * st).toFixed(6) || 0);
  return { step: st, vals: out };
}

/* ---------- 이착륙 경로 좌표 (v0.26) ----------
 * 진행 방향이 왼쪽 → 오른쪽이 되도록 활주로(또는 활주 방향) 기준으로 돌림: along = 진행 거리, cross = 중심선 편차 (+ 오른쪽).
 * 가로 0 = 쓴 활주로의 시단 (활주로가 없으면 이륙은 이륙 시작, 착륙은 접지) */
/* 그림용 활주로 (v0.63): 판정에 쓴 활주로, 없으면 그림 활주로(등록 · 추정) 중 이륙(접지) ±10 s 위치에서 가까운 것 — 그림 · 표시에만 씀
 * 사건별로 기억하되 (0.94.6 부터 사건 객체가 아닌 DISP_RWY WeakMap — S.ev 주인은 ingest.js) 활주로 목록(이름 · 두 끝)이 바뀌면 다시 고름 (v0.68, 검토 F6: 분석을 다시 돌리지 않고 활주로를 더하거나 지워도 맞게) */
const rwsKey = rws => rws.map(G => `${G.label}@${G.la1},${G.lo1},${G.la2},${G.lo2},${G.width}`).join(';');
const DISP_RWY = new WeakMap();
function evtRwyDrop(e) { DISP_RWY.delete(e); }
function evtRwyOn(dat, e) {
  if (e.rwy) return { G: e.rwy, dir: e.dir, disp: false };
  const rws = dat.rws || runwaysOf(dat.cfg), key = rwsKey(rws);
  const m = DISP_RWY.get(e); if (m && m.key === key) return m.v;
  const g = dat.grid, V = g.v, P = e.type === 'to' ? e.L : e.D, w = Math.round(10 / g.dt);
  let G = null;
  if (V.lat && V.lon) for (let k = 0; k <= w && !G; k++) for (const j of [P - k, P + k]) if (j >= 0 && j < g.N && isFinite(V.lat[j]) && isFinite(V.lon[j])) { G = pickRunwayIn(rws, V.lat[j], V.lon[j]); break; }
  const [p, q] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : e.D];
  const v = G ? { G, dir: rwyDirOn(g, G, e.type === 'to' ? toDirFrom(g, p, q) : p, q), disp: true } : null;
  DISP_RWY.set(e, { key, v }); return v;
}
/* judge = true (v0.66, 검토 F1): 바람 · 판정용 — 판정에 쓴 활주로(e.rwy)만, 없으면 활주 방향. 그림용 활주로(등록 · 추정)는 그림에만 */
function evtFrameOn(dat, e, i0, i1, judge) {
  const g = dat.grid, V = g.v, RW = judge ? (e.rwy ? { G: e.rwy, dir: e.dir, disp: false } : null) : evtRwyOn(dat, e), G = RW && RW.G, dir = RW && RW.dir;
  if (G && V.lat && V.lon) return { pos: i => rwyPos(G, V.lat[i], V.lon[i], dir), x0: 0, len: G.len, name: `활주로 ${dir > 0 ? G.n1 : G.n2} 시단`, hdg: dir > 0 ? G.hdg : (G.hdg + 180) % 360,
    G, dir, disp: RW.disp, ends: dir > 0 ? [G.n1, G.n2] : [G.n2, G.n1] };
  if (V.lat && V.lon) {           // 활주로 없음: 활주 구간의 처음 → 끝 방향
    const [p, q] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
    const ok = i => isFinite(V.lat[i]) && isFinite(V.lon[i]);
    if (ok(p) && ok(q) && hav(V.lat[p], V.lon[p], V.lat[q], V.lon[q]) > 20) {
      const ky = 111320, kx = ky * Math.cos(V.lat[p] * EG_D2R), en = i => [(V.lon[i] - V.lon[p]) * kx, (V.lat[i] - V.lat[p]) * ky];
      const d = en(q), L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L];
      return { pos: i => { if (!ok(i)) return { along: NaN, cross: NaN }; const a = en(i); return { along: a[0] * u[0] + a[1] * u[1], cross: a[0] * u[1] - a[1] * u[0] }; },
        x0: 0, len: NaN, name: e.type === 'to' ? '이륙 시작' : '접지', hdg: (Math.atan2(u[0], u[1]) * EG_R2D + 360) % 360 };
    }
  }
  if (V.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDistOn(g, dat.cfg, i0, i1), off = cd[base - i0] || 0;
    return { pos: i => ({ along: cd[Math.min(i1, Math.max(i0, i)) - i0] - off, cross: NaN }), x0: 0, len: NaN, name: `${e.type === 'to' ? '이륙 시작' : '접지'} (GS 적분)`, hdg: NaN, noPlan: true };
  }
  return null;
}
/* AGL (v0.50, 사용자 정의): 이착륙 높이 = 지금 WGS84 고도 − 활주로 중앙점 WGS84 고도
 *   중앙점 고도는 활주로 설정의 '중앙점 WGS84 고도' (측량값). 비어 있으면 자료에서 추정: 활주(지상) 중 WGS84 고도 − 레이더 고도의 중앙값 */
function rwyElevOn(dat, e) {
  const g = dat.grid, V = g.v; if (!V.alt_wgs) return null;
  if (e.rwy && isFinite(e.rwy.elev)) return { v: e.rwy.elev, src: '활주로 설정' };
  const [a, b] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
  const xs = []; for (let i = Math.max(0, a); i <= Math.min(g.N - 1, b); i++) { const h = V.alt_wgs[i], r = V.radalt ? V.radalt[i] : 0; if (isFinite(h) && isFinite(r)) xs.push(h - r); }
  if (!xs.length) return null; xs.sort((x, y) => x - y);
  return { v: xs[xs.length >> 1], src: '자료 추정 (지상 활주 WGS84 − RALT)' };
}
function aglOn(dat, e) { const el = rwyElevOn(dat, e), A = dat.grid.v.alt_wgs; return el ? { f: i => A[i] - el.v, el } : null; }

/* ---------- 경로 · 높이 그림 구간 (v0.50 · v0.63 · v0.64, 사용자 요청) ----------
 *   이륙: 자동이륙 방식 시작 (방식 값이 없으면 이륙대기 = 브레이크 해제, 없으면 이륙시작) ~ 반대쪽 활주로 끝(EOR) + 216 m
 *   착륙: 진입 쪽 활주로 끝(EOR) 216 m 앞 ~ 완전 정지 (없으면 착륙활주 끝)
 *   활주로가 없거나 그 지점을 못 찾으면: 이륙 ~ 높이 15 m, 착륙 = 접지 전 높이 15 m 부터
 *   이착륙 탭의 모든 그래프가 이 구간을 같이 쓰고, 분석 기록 plotRange 로 남김 (MATLAB fta_draw_graph 가 대조, 안 H) */
const PROF_H = 15, PROF_EOR = 216, PLAN_Y = 40;      // PLAN_Y: 평면 경로 중심선 편차 축 ± m (v0.64)
/* 자동이륙 방식 구간 (v0.63): 이륙(WOW) 순간 또는 그 앞 120 s 안에서 가장 가까운 자동이륙 방식 연속 구간 [a, b]. 방식 열 · 자동이륙 값이 없으면 null */
function atoSegOn(dat, e) {
  const g = dat.grid, V = g.v, am = dat.cfg.atoMode, ato = am === '' || am == null ? NaN : parseFloat(am);
  if (!e || e.type !== 'to' || !V.mode || !isFinite(ato)) return null;
  const is = i => Math.abs(V.mode[i] - ato) < 1e-9, lo = Math.max(0, Math.min(e.R, e.L) - Math.round(120 / g.dt));
  let j = e.L; while (j >= lo && !is(j)) j--; if (j < lo) return null;
  let a = j, b = j; while (a > 0 && is(a - 1)) a--; while (b < g.N - 1 && is(b + 1)) b++;
  if (V.lat && V.lon && !onRunwayOn(e.rwy, V.lat[a], V.lon[a], dat.cfg)) return null;      // 0.85.1: 활주로 밖에서 켜진 자동이륙 방식은 그림 시작으로 쓰지 않음
  return { a, b, is };
}
/* 이륙 정보 (v0.50, v0.64 기준점 = 자동이륙 시작) — 모두 기준점(자동이륙 시작, 없으면 브레이크 해제 · 이륙시작)부터
 *   지상활주 거리: → 좌 · 우 주륜 WOW 가 모두 떨어진 순간 (주륜 열이 없으면 모든 바퀴 이륙)
 *   RALT 15 m 거리: → 레이더 고도가 처음 15 m 이상
 *   기준점 ↔ 활주로 EOR: 시작 쪽 활주로 끝에서 활주로 방향 거리 · 직선 거리 · 중심선 편차 */
function toInfoOn(dat, e) {
  if (!e || e.type !== 'to') return null;
  const g = dat.grid, V = g.v, rb = e.pts.r_brake, AT = atoSegOn(dat, e), a = AT ? AT.a : rb && rb.i >= 0 ? rb.i : e.R;
  const ws = ['wow_l', 'wow_r'].map(k => e.wh && e.wh[k]).filter(Boolean), m = ws.length ? ws.reduce((x, y) => (y.t > x.t ? y : x)) : null;
  const mi = m ? m.i : e.L, d = (i, j) => ({ i: j, t: g.t[j], gs: distGSOn(g, dat.cfg, i, j), geo: distGeoOn(g, i, j) });
  let r15 = -1; if (V.radalt) for (let i = a, n = Math.min(g.N - 1, e.L + Math.round(300 / g.dt)); i <= n; i++) if (V.radalt[i] >= PROF_H && i >= e.L - Math.round(2 / g.dt)) { r15 = i; break; }
  let hold = null; const G = e.rwy;
  if (G && V.lat && V.lon && isFinite(V.lat[a]) && isFinite(V.lon[a])) {
    const q = rwyPos(G, V.lat[a], V.lon[a], e.dir), [la, lo] = e.dir > 0 ? [G.la1, G.lo1] : [G.la2, G.lo2];
    hold = { along: q.along, cross: q.cross, direct: hav(V.lat[a], V.lon[a], la, lo), end: e.dir > 0 ? G.n1 : G.n2 };
  }
  return { a, aName: AT ? '자동이륙 시작' : rb ? '브레이크 해제' : '이륙시작', main: Object.assign(d(a, mi), { src: ws.length === 2 ? '좌 · 우 주륜 모두' : ws.length ? `${ws.length === 1 && e.wh.wow_l ? '좌' : '우'} 주륜만 있음` : '주륜 WOW 없음 → 모든 바퀴 이륙' }),
    r15: r15 >= 0 ? d(a, r15) : null, hold };
}
function profRangeOn(dat, e, i0, i1, F, hOf) {
  const g = dat.grid, lim = Math.round(300 / g.dt), lo = F.noPlan ? i0 : 0, hi = F.noPlan ? i1 : g.N - 1, cl = i => Math.min(hi, Math.max(lo, i));     // 위경도 좌표면 탭 시간 창 밖(정지 등)도 그림
  const rwy = isFinite(F.len), al = i => F.pos(i).along;
  if (e.type === 'to') {
    const rb = e.pts && e.pts.r_brake, A = atoSegOn(dat, e);       // v0.63: 자동이륙 방식이 있으면 그 시작부터 (활주이동 구간은 그리지 않음)
    const a = A ? A.a : rb && rb.i >= 0 ? rb.i : e.R, aName = A ? '자동이륙 시작' : rb ? '이륙대기' : '이륙시작';
    let b = -1; for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { b = i; break; } }
    if (rwy) {      // 0.84.0 (사용자 요청: 짧은 활주로에서 이륙 그림이 일찍 끊김): EOR + 216 m 와 높이 15 m 중 늦은 쪽
      const X = F.len + PROF_EOR;
      for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) {
        const x = al(i); if (!(isFinite(x) && x >= X)) continue;
        return b > i ? { a: cl(a), b: cl(b), aName, bName: `높이 ${PROF_H} m (EOR + ${PROF_EOR} m 뒤)` } : { a: cl(a), b: cl(i), aName, bName: `반대쪽 EOR + ${PROF_EOR} m` };
      }
    }
    return { a: cl(a), b: cl(b >= 0 ? b : e.C > 0 ? e.C : e.L), aName, bName: b >= 0 ? `높이 ${PROF_H} m${rwy ? ' (EOR + 216 m 전에 자료 끝)' : ''}` : e.C > 0 ? '이륙완료' : '이륙' };
  }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D, bName = e.stop ? '정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝';
  if (rwy) {      // 접지에서 거꾸로: 시단 거리가 처음 −216 m 아래로 내려가는 곳 = 진입 쪽 EOR 216 m 앞
    for (let i = e.D; i > Math.max(lo + 1, e.D - lim); i--) { const q = al(i), r = al(i - 1); if (isFinite(q) && isFinite(r) && q >= -PROF_EOR && r < -PROF_EOR) return { a: cl(i), b: cl(b), aName: `진입 EOR − ${PROF_EOR} m`, bName }; }
  }
  let a = -1; for (let i = e.D - 1; i > Math.max(lo, e.D - lim); i--) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { a = i; break; } }
  return { a: cl(a >= 0 ? a : e.A > 0 ? e.A : e.D), b: cl(b), aName: a >= 0 ? `높이 ${PROF_H} m (EOR − 216 m 지점 못 찾음)` : '접근 기준높이', bName };
}
/* 이착륙 그림 틀 (v0.64): 좌표(F) · 높이 함수(hOf) · 그림 구간(PR) */
function profCtxOn(dat, e, i0, i1) {
  const g = dat.grid, V = g.v, F = evtFrameOn(dat, e, i0, i1);
  const hk = V.alt_msl ? 'alt_msl' : V.alt_wgs ? 'alt_wgs' : null;
  if (!F) return { err: '위치(위도·경도) 또는 GS 열이 없습니다.' };
  if (!V.radalt && !hk) return { err: '높이(레이더 고도·고도) 열이 없습니다.' };
  const r = e.type === 'to' ? e.L : e.D;
  const gref = hk ? V[hk][r] - (V.radalt && isFinite(V.radalt[r]) ? V.radalt[r] : 0) : 0;   // (WGS84 고도가 없을 때만) 지면 고도 = 이륙(접지) 순간 고도 − RA
  const AG = aglOn(dat, e);           // v0.50: AGL = WGS84 고도 − 활주로 중앙점 WGS84 고도
  const hOf = i => V.radalt && isFinite(V.radalt[i]) ? V.radalt[i] : AG ? AG.f(i) : hk ? V[hk][i] - gref : NaN;
  return { F, hk, gref, AG, hOf, PR: profRangeOn(dat, e, i0, i1, F, hOf) };
}
/* 0.85.0 (§35 안 D · §34 안 5 · 8): 이착륙 경로 · 높이 그림의 기준선과 높이 기준을 한 곳에서. 화면(renderSideProfile) · 분석 기록(side) · MATLAB fg_side 가 같은 값을 씀.
 *  ref = 그림 구간 기준선 (이륙 EOR + 216 m · 착륙 EOR − 216 m, 활주로 좌표일 때만), h15 = 높이 15 m (≈ 50 ft) 기준선
 *  height.warn = AGL 이 자료 추정인데 RALT 도 없음 (높이 기준이 비행장마다 달라질 수 있어 그림에 경고) */
function sideSpecOn(dat, e, PC) {
  PC = PC || evtPlotRangeOn(dat, e).PC;
  if (!PC || PC.err || !PC.F) return null;
  const { F, AG, hk } = PC, ralt = !!dat.grid.v.radalt, rw = isFinite(F.len) && !!F.G, est = !!AG && AG.el.src !== '활주로 설정';
  return { frame: F.noPlan ? 'gs' : F.G ? 'runway' : 'track',
    runway: rw ? { label: F.G.label, len: F.len, width: rwyWidthOf(F.G, dat.cfg), ends: F.ends, disp: !!F.disp } : null,
    eor: rw ? [0, F.len] : [],
    ref: rw ? (e.type === 'to' ? { x: F.len + PROF_EOR, label: `EOR + ${PROF_EOR} m` } : { x: -PROF_EOR, label: `EOR − ${PROF_EOR} m` }) : null,
    h15: PROF_H,
    height: { ralt, agl: AG ? { elev: AG.el.v, src: AG.el.src, est } : null, alt: !AG && hk ? hk : null, warn: est && !ralt } };
}
/* 이착륙 탭 그림 구간 (v0.64): 이벤트 앞뒤 창(설정 winBefore · winAfter — GS 적분 좌표일 때만 씀) 안에서 profCtxOn 의 구간. 못 찾으면 창 그대로.
 * 분석 기록 plotRange (안 H) 와 이착륙 탭이 이 한 함수를 씀 */
function evtPlotRangeOn(dat, e) {
  const g = dat.grid, c = dat.cfg, [a, b] = e.type === 'to' ? [e.R, e.C > 0 ? e.C : e.L] : [e.A > 0 ? e.A : e.D, e.E];
  const w0 = Math.max(0, a - Math.round((+c.winBefore || 0) / g.dt)), w1 = Math.min(g.N - 1, b + Math.round((+c.winAfter || 0) / g.dt)), PC = profCtxOn(dat, e, w0, w1);
  const ok = PC.PR && PC.PR.b > PC.PR.a;
  const F = PC.F, rwy = F && F.disp && F.G ? F.G : null;      // v0.67 (검토 F3): 판정 활주로가 아닌 그림용 활주로(등록 · 추정)로 그렸으면 그 활주로 — 기록에 남겨 MATLAB 이 같은 활주로로 그림
  return { PC, w0, w1, i0: ok ? PC.PR.a : w0, i1: ok ? PC.PR.b : w1, from: ok ? PC.PR.aName : '이벤트 창 시작', to: ok ? PC.PR.bName : '이벤트 창 끝', rwy };
}

/* ---------- 이착륙 바람 (v0.26, v0.35 AC 25-7D 기준) ----------
 * 정풍(+ = 앞에서) · 측풍(+ = 오른쪽에서) 성분. 쓸 수 있는 것부터:
 *  ① 풍속·풍향 열 (측정, 지상 기상대 등)  ② 공중 바람 추정 (GS·항적 − TAS·기수방위, TAS > 60 km/h)  ③ 정풍만: TAS − GS (활주 중, 대기속도 > 40 km/h)
 * 기준 방위 = 판정에 쓴 활주로 방위 (없으면 활주 방향 — 그림용 · 추정 활주로는 쓰지 않음, v0.66)
 * 모든 값은 10 m 높이로 보정 (AC 25-7D 3.1.5 · 9.5.2.3.5, 14 CFR 25.21(f)): V10 = V × (10 / H)^(1/7)
 *   ① H = 풍속계 높이(설정 windH)  ②③ H = 기체 높이 + 대기자료 센서의 지상 높이(windAdsH). H 는 5 ft 이상만 씀 */
const windK10 = H => Math.pow(10 / Math.max(WIND_HMIN, H), 1 / 7);
function evtHeightOn(dat, e) {      // 지면 위 높이 (이착륙 탐지와 같은 정의)
  const V = dat.grid.v, alt = V.alt_msl || V.alt_wgs;
  if (e.type === 'to') return dat.cfg.toRef === 'radalt' && V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.L]) : null;
  return V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.D]) : null;
}
function evtWindOn(dat, e, i0, i1) {
  const g = dat.grid, V = g.v, c = dat.cfg, F = evtFrameOn(dat, e, i0, i1, true), hd = F && isFinite(F.hdg) ? F.hdg : NaN;
  const T = [], src = { meas: [[], []], est: [[], []], tg: [] };
  const tas = V.tas || V['w:tas'], E = V.eas || V.cas || tas, k1 = Math.max(1, Math.round(0.5 / g.dt));
  const h = evtHeightOn(dat, e), kM = windK10(+c.windH), kA = i => { const x = h ? h(i) : NaN; return windK10((isFinite(x) ? Math.max(0, x) : 0) + (+c.windAdsH)); };
  const comp = (ws, wd, k) => isFinite(hd) && isFinite(ws) && isFinite(wd) ? [k * ws * Math.cos((wd - hd) * EG_D2R), k * ws * Math.sin((wd - hd) * EG_D2R)] : [NaN, NaN];
  for (let i = i0; i <= i1; i++) {
    T.push(g.t[i]);
    const ka = kA(i);
    const m = V.wspd && V.wdir ? comp(V.wspd[i], V.wdir[i], kM) : [NaN, NaN];
    const s = V['w:ws'] && V['w:wd'] ? comp(V['w:ws'][i], V['w:wd'][i], ka) : [NaN, NaN];
    src.meas[0].push(m[0]); src.meas[1].push(m[1]); src.est[0].push(s[0]); src.est[1].push(s[1]);
    let d = NaN;
    if (tas && V.gs && E[i] > 40 && V.gs[i] > 20) {      // ±0.5 s 평균
      let sm = 0, n = 0; for (let j = Math.max(i0, i - k1); j <= Math.min(i1, i + k1); j++) { const x = tas[j] - V.gs[j]; if (isFinite(x) && E[j] > 40) { sm += x; n++; } }
      if (n) d = ka * sm / n;
    }
    src.tg.push(d);
  }
  const has = a => a.some(isFinite);
  return { T, i0, hd, F, meas: has(src.meas[0]) ? src.meas : null, est: has(src.est[0]) ? src.est : null, tg: has(src.tg) ? src.tg : null };
}
/* AC 25-7D Chg 1 9.5.2.3.5 · 9.5.2.3.7 바람 평균 구간 (v0.35)
 *   이륙: 브레이크 해제(이륙시작) ~ 50 ft,  착륙: 50 ft ~ 시험 끝(완전 정지, 없으면 착륙활주 끝 · 터치앤고면 자료가 있는 끝)
 *   자료가 늦게 시작하거나 일찍 끝나면 유효 자료의 처음 · 끝까지 (AC 허용: "any low speed above which all data … are available")
 *   평균 = ∫V dt / (유효 자료 시간),  돌풍 = 가운데 이동평균(gustSec, ≥ 1 s · 기본 3 s)의 최대 |값| — 같은 구간 */
const FT50 = 15.24;
function acWinOn(dat, e) {
  const g = dat.grid, N = g.N, h = evtHeightOn(dat, e), lim = Math.round(120 / g.dt);
  if (e.type === 'to') {
    let b = -1; if (h) for (let i = e.L; i < Math.min(N, e.L + lim); i++) { const x = h(i); if (isFinite(x) && x >= FT50) { b = i; break; } }
    return { a: e.R, b: b >= 0 ? b : (e.C > 0 ? e.C : e.L), aName: '브레이크 해제 (이륙시작)', bName: b >= 0 ? '50 ft' : e.C > 0 ? '이륙완료 (50 ft 없음)' : '이륙 (50 ft 없음)', ok: b >= 0 };
  }
  let a = -1; if (h) for (let i = e.D - 1; i > Math.max(0, e.D - lim); i--) { const x = h(i); if (isFinite(x) && x >= FT50) { a = i; break; } }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D;
  return { a: a >= 0 ? a : (e.A > 0 ? e.A : e.D), b, aName: a >= 0 ? '50 ft' : e.A > 0 ? '접근 기준높이 (50 ft 없음)' : '접지 (50 ft 없음)', bName: e.stop ? '완전 정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝', ok: a >= 0 };
}
function cma(A, k) {                // 가운데 이동평균 (±k 표본, 빈 값 빼고 · 절반 이상 있을 때만)
  const n = A.length, out = new Array(n).fill(NaN), w = 2 * k + 1;
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (isFinite(A[j])) { s += A[j]; m++; } if (m * 2 >= w) out[i] = s / m; }
  return out;
}
/* v0.68 (검토 F5): 판정 · 기록 · 도구 · 그래프가 이착륙마다 4~5번 부르므로 기억.
 * v0.82.2: 기억 규칙은 pipeline.js pipeMemo 한 곳 (표 PIPE_MEMOS.acw = gustSec · toRef · windAdsH · windH) — 설정을 바꾸면 새로 계산 */
function acWindOn(dat, e) { return pipeMemo(e, 'acw', dat, d => acWindCalc(d, e)); }
function acWindCalc(dat, e) {
  const g = dat.grid, AWin = acWinOn(dat, e), gs = Math.min(30, Math.max(1, +dat.cfg.gustSec || 3)), k = Math.max(1, Math.round(gs / g.dt / 2));
  const i0 = Math.max(0, AWin.a - k), i1 = Math.min(g.N - 1, AWin.b + k), WD = evtWindOn(dat, e, i0, i1);
  const stat = A => {
    if (!A) return null;
    const G = cma(A, k); let s = 0, d = 0, v0 = NaN, v1 = NaN, gu = NaN, mx = NaN, mn = NaN;
    for (let i = AWin.a; i <= AWin.b; i++) {
      const j = i - i0, x = A[j];
      if (isFinite(x)) { if (!isFinite(v0)) v0 = g.t[i]; v1 = g.t[i]; if (i < AWin.b && isFinite(A[j + 1])) { s += (x + A[j + 1]) / 2 * g.dt; d += g.dt; } }
      const y = G[j]; if (isFinite(y)) { if (!(Math.abs(y) <= Math.abs(gu))) gu = y; if (!(y <= mx)) mx = y; if (!(y >= mn)) mn = y; }
    }
    return { mean: d > 0 ? s / d : NaN, gust: gu, max: mx, min: mn, t0: v0, t1: v1, cover: d / Math.max(g.dt, g.t[AWin.b] - g.t[AWin.a]), cma: G };
  };
  const cs = WD.meas ? 'meas' : WD.est ? 'est' : null, hs = WD.meas ? 'meas' : WD.est ? 'est' : WD.tg ? 'tg' : null;
  return { W: AWin, ta: g.t[AWin.a], tb: g.t[AWin.b], k, i0, i1, WD, hd: WD.hd, crossSrc: cs, headSrc: hs,
    cross: cs ? stat(WD[cs][1]) : null, head: hs ? stat(hs === 'tg' ? WD.tg : WD[hs][0]) : null };
}
const WIND_SRC = { meas: '풍속·풍향 열 (측정)', est: '기체 계산 바람 (GS·항적 − TAS·기수방위)', tg: 'TAS − GS (정풍만)' };
function windAt(WD, t, which, comp) {        // t 에서 가장 가까운 유효 값 (±5 s)
  const A = WD[which] && (which === 'tg' ? WD.tg : WD[which][comp]); if (!A) return NaN;
  const k = lowerBound(WD.T, t); let best = NaN, bd = 5;
  for (let j = Math.max(0, k - 2000); j < Math.min(WD.T.length, k + 2000); j++) if (isFinite(A[j]) && Math.abs(WD.T[j] - t) <= bd) { bd = Math.abs(WD.T[j] - t); best = A[j]; }
  return best;
}
function acStatOn(grid, AW, WD, j0) {      // TAS−GS 정풍의 AC 구간 평균 (표 맨 오른쪽 칸)
  if (!WD.tg) return NaN; let s = 0, d = 0;
  for (let i = AW.W.a; i < AW.W.b; i++) { const x = WD.tg[i - j0], y = WD.tg[i + 1 - j0]; if (isFinite(x) && isFinite(y)) { s += (x + y) / 2 * grid.dt; d += grid.dt; } }
  return d > 0 ? s / d : NaN;
}
