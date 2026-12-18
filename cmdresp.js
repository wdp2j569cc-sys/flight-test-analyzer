// @ts-check
'use strict';
/* 명령 추종 오차 · 조종방식 전환 과도응답 (0.94.0). 순수 함수: 인자는 dataOf() 의 { grid, sig, cfg, st } 만 (전역 S · 화면을 읽지 않음).
 *  cmdErrOn(D)   명령 열이 있는 항목마다 오차 = 응답 − 명령 (방위는 ±180° 로 감음) + 허용 오차 (설정 '명령 추종:')
 *  modeTransOn(D) 조종방식(mode)이 바뀐 시각마다 전환 뒤 창(mtWin 초) 안에서 전환 직전 2초 평균 대비 최대 변화 · 자세 정착 시간 */
// 명령 → 응답 (앞에 있는 것부터 찾음). 속도 명령은 CAS · EAS · TAS · GS 중 있는 것 (tools.js trackPairs 도 이 표)
const CMD_ACT = { cmd_alt: ['alt_msl', 'alt_wgs'], cmd_spd: ['cas', 'eas', 'tas', 'gs'], cmd_vs: ['vs'], cmd_hdg: ['hdg'], cmd_pitch: ['pitch'], cmd_roll: ['roll'],
  cmd_thr: ['thr'], cmd_elev: ['elev'], cmd_ail: ['ail'], cmd_rud: ['rud'] };
// 명령 → [오차 신호 이름, 허용 오차 설정 키]
const CMD_ERR = { cmd_alt: ['고도', 'cmdTolAlt'], cmd_spd: ['속도', 'cmdTolSpd'], cmd_vs: ['수직속도', 'cmdTolVs'], cmd_hdg: ['방위', 'cmdTolHdg'], cmd_pitch: ['피치', 'cmdTolAtt'],
  cmd_roll: ['롤', 'cmdTolAtt'], cmd_thr: ['스로틀', 'cmdTolThr'], cmd_elev: ['승강타', 'cmdTolSurf'], cmd_ail: ['도움날개', 'cmdTolSurf'], cmd_rud: ['방향타', 'cmdTolSurf'] };
const cmdErrKey = cmd => 'e:' + cmd.slice(4);
function cmdTolOn(cfg, cmd) { const e = CMD_ERR[cmd], v = e ? +cfg[e[1]] : NaN; return isFinite(v) && v > 0 ? v : 0; }
function cmdErrOn(D) {
  const g = D.grid, out = [];
  if (!g || !g.v) return out;
  for (const [cmd, acts] of Object.entries(CMD_ACT)) {
    const c = g.v[cmd], act = acts.find(a => g.v[a]);
    if (!c || !act) continue;
    const a = g.v[act], hdg = act === 'hdg', arr = new Float64Array(g.N);
    for (let i = 0; i < g.N; i++) { const d = a[i] - c[i]; arr[i] = hdg ? ang180(d) : d; }
    const unit = (D.sig && D.sig[act] && D.sig[act].unit) || '';
    out.push({ key: cmdErrKey(cmd), cmd, act, arr, tol: cmdTolOn(D.cfg, cmd), unit, label: `${CMD_ERR[cmd][0]} 오차 (응답 − 명령)` });
  }
  return out;
}
/* 공중 칸 (0.94.2): 지상/공중 상태 st 가 공중(0)인 칸. 상태를 하나도 모르면(WOW · 대체 기준 없음) null = 모든 칸.
 * 명령 오차 통계 · 분석 도구 '명령 추종 성능' · MATLAB fta_cmdresp 가 같은 규칙 */
function cmdAirOn(st) { if (!st) return null; for (let i = 0; i < st.length; i++) if (st[i] === 0 || st[i] === 1) return st; return null; }
/* 오차 통계 한 곳 (0.94.2): use(i) 가 참이고 값이 있는 칸만. max = 절댓값이 가장 큰 값 (부호 있음, 같으면 앞 칸), 허용 0 이면 inPct NaN */
function errStatOn(arr, use, tol, a = 0, b = arr.length - 1) {
  let n = 0, s = 0, s2 = 0, mx = 0, inn = 0;
  for (let i = a; i <= b; i++) {
    const v = arr[i]; if (!isFinite(v) || (use && !use(i))) continue;
    n++; s += v; s2 += v * v; if (Math.abs(v) > Math.abs(mx)) mx = v; if (tol > 0 && Math.abs(v) <= tol) inn++;
  }
  return { n, mean: n ? s / n : NaN, rms: n ? Math.sqrt(s2 / n) : NaN, max: n ? mx : NaN, inPct: n && tol > 0 ? 100 * inn / n : NaN };
}
/* 오차 신호 하나의 공중 통계 (기록 results.cmdresp · MATLAB). max 는 절댓값 */
function cmdErrStatOn(e, st) {
  const air = cmdAirOn(st), r = errStatOn(e.arr, air && (i => air[i] === 0), e.tol);
  return { n: r.n, rms: r.rms, max: r.n ? Math.abs(r.max) : NaN, inPct: r.inPct };
}
/* 분석 도구 '명령 추종 성능' 한 짝 (0.94.2 에 tools.js trackingAnalysis 에서 옮김, 순수 함수).
 * P = { cmd, act, band, wrap, air, mode, stepMin, hold }. 오차 통계는 errStatOn · 공중은 cmdAirOn (기록과 같은 정의),
 * 조종방식별 · 명령 계단 응답(상승시간 10→90% · 오버슈트 · 정착시간 · 정상상태 오차) */
function trackOn(D, P) {
  const g = D.grid, V = g && g.v, C = V && V[P.cmd], Y = V && V[P.act]; if (!C || !Y) return null;
  const N = g.N, band = Math.abs(+P.band) || 0, w = x => P.wrap ? ang180(x) : x;
  const err = new Float64Array(N);
  for (let i = 0; i < N; i++) err[i] = w(Y[i] - C[i]);
  const air = P.air ? cmdAirOn(D.st) : null, md = P.mode === '' || P.mode === undefined || !V.mode ? null : +P.mode;
  const inAir = i => !air || air[i] === 0, use = i => inAir(i) && (md === null || V.mode[i] === md);
  const pack = r => Object.assign(r, { t: r.n * g.dt, inBand: r.inPct });
  const all = pack(errStatOn(err, use, band));
  const byMode = V.mode ? [...new Set(V.mode)].filter(v => isFinite(v)).sort((a, b) => a - b)
    .map(v => Object.assign({ v }, pack(errStatOn(err, i => use(i) && V.mode[i] === v, band)))).filter(x => x.n) : [];
  return { P, err, all, byMode, steps: trackStepsOn(g, P, { C, Y, band, inAir, md, w }), band };
}
// 명령 계단: 명령이 거의 일정한 구간(≥ hold 초)들 사이의 변화가 stepMin 이상
function trackStepsOn(g, P, { C, Y, band, inAir, md, w }) {      // 0.94.4: 명령 · 응답 · 허용 띠 · 공중 · 조종방식 · 창은 한 묶음
  const N = g.N, V = g.v, stepMin = +P.stepMin > 0 ? +P.stepMin : Math.max(band * 4, 1e-9), hold = +P.hold > 0 ? +P.hold : 3, eps = stepMin * 0.02;
  const plats = []; let s0 = -1;
  for (let i = 0; i < N; i++) {
    const c = C[i];
    if (!isFinite(c)) { if (s0 >= 0 && (i - 1 - s0) * g.dt >= hold) plats.push([s0, i - 1]); s0 = -1; continue; }
    if (s0 < 0) { s0 = i; continue; }
    if (Math.abs(w(c - C[s0])) > eps) { if ((i - 1 - s0) * g.dt >= hold) plats.push([s0, i - 1]); s0 = i; }
  }
  if (s0 >= 0 && (N - 1 - s0) * g.dt >= hold) plats.push([s0, N - 1]);
  const steps = [];
  for (let k = 1; k < plats.length; k++) {
    const [a0, a1] = plats[k - 1], [b0, b1] = plats[k], from = C[a1], to = C[b0], d = w(to - from);
    if (Math.abs(d) < stepMin || (b0 - a1) * g.dt > 30) continue;
    let ts = a1; for (let q = 0; q < Math.round(1 / g.dt) && !isFinite(Y[ts]); q++) ts = a1 - q - 1 >= a0 ? a1 - q - 1 : ts;   // 계단 직전 실제값이 비었으면 조금 앞 값
    if (!isFinite(Y[ts])) continue;
    if (!inAir(a1) || (md !== null && V.mode[b0] !== md)) continue;
    const y0 = Y[ts], sgn = Math.sign(d), rel = i => w(Y[i] - to);
    const full = -rel(ts);              // 실제값 기준 목표까지 남은 양
    if (!isFinite(full) || Math.abs(full) < Math.abs(d) * 1e-3) continue;
    let t10 = NaN, t90 = NaN, peak = 0, settle = ts;
    const tolS = Math.max(band, Math.abs(d) * 0.05);
    for (let i = ts; i <= b1; i++) {
      const e = rel(i); if (!isFinite(e)) continue;
      const prog = full ? 1 + e / full : 1;          // (y − y0)/(목표 − y0)
      if (!isFinite(t10) && prog >= 0.1) t10 = g.t[i]; if (!isFinite(t90) && prog >= 0.9) t90 = g.t[i];
      if (e * sgn > peak) peak = e * sgn;
      if (Math.abs(e) > tolS) settle = i;
    }
    let ss = 0, sn = 0; for (let i = Math.round(b1 - (b1 - b0) * 0.2); i <= b1; i++) { const e = rel(i); if (isFinite(e)) { ss += e; sn++; } }
    steps.push({ t: g.t[a1], from, to, d, rise: t90 - t10, over: Math.abs(d) ? peak / Math.abs(d) * 100 : NaN, settle: settle === b1 ? NaN : (g.t[settle] - g.t[ts]), sse: sn ? ss / sn : NaN, mode: V.mode ? V.mode[ts] : NaN, y0 });
  }
  return steps;
}

const MT_SETTLE = { pitch: 1, roll: 2 };      // 정착 판단 폭 (°): 창 끝 3초 평균에서 이 폭 안에 머물기 시작한 때
const MT_PRE = 2, MT_END = 3;                  // 기준 = 전환 직전 2초 평균, 정착 기준 = 창 끝 3초 평균
function modeTransOn(D) {
  const g = D.grid, cfg = D.cfg || {}, out = { rows: [], win: +cfg.mtWin || 30, min: Math.max(0, +cfg.mtMin || 0) };
  const m = g && g.v && g.v.mode;
  if (!m || !g.N) return out;
  const dt = g.dt, N = g.N, segs = [];
  let s0 = -1;
  for (let i = 0; i <= N; i++) {      // 같은 값이 이어진 구간 (빈 값은 끊음)
    const v = i < N ? m[i] : NaN;
    if (s0 >= 0 && !(v === m[s0])) { segs.push({ v: m[s0], s: s0, e: i - 1 }); s0 = -1; }
    if (s0 < 0 && isFinite(v)) s0 = i;
  }
  const keep = segs.filter((sg, k) => (sg.e - sg.s + 1) * dt >= out.min || k === segs.length - 1);      // 짧게 튄 값은 버림 (마지막 구간은 남김)
  const tr = [];
  for (let k = 1; k < keep.length; k++) if (keep[k].v !== keep[k - 1].v) tr.push({ from: keep[k - 1].v, to: keep[k].v, i0: keep[k].s });
  const V = g.v, spdK = ['cas', 'eas', 'tas', 'gs'].find(k => V[k]), altK = ['alt_msl', 'alt_wgs'].find(k => V[k]);
  const ch = [['nz', 'nz'], ['pitch', 'pitch'], ['roll', 'roll'], ['alt', altK], ['spd', spdK], ['hdg', 'hdg']].filter(([, k]) => k && V[k]);
  const lim = { nz: +cfg.mtNz || 0, pitch: +cfg.mtPitch || 0, roll: +cfg.mtRoll || 0 };
  const nW = Math.max(1, Math.round(out.win / dt)), nPre = Math.max(1, Math.round(MT_PRE / dt)), nEnd = Math.max(1, Math.round(MT_END / dt));
  const mean = (a, i, j, hdg, ref) => { let s = 0, n = 0; for (let k = Math.max(0, i); k < Math.min(N, j); k++) { const x = hdg ? ang180(a[k] - ref) : a[k]; if (isFinite(x)) { s += x; n++; } } return n ? s / n : NaN; };
  tr.forEach((t, k) => {
    const i0 = t.i0, i1 = Math.min(N - 1, i0 + nW, k + 1 < tr.length ? tr[k + 1].i0 - 1 : N - 1);
    const r = { t0: g.t[i0], from: t.from, to: t.to, air: D.st ? D.st[i0] === 0 : null, dur: (i1 - i0 + 1) * dt, cut: i1 < i0 + nW && i1 < N - 1 };
    for (const [name, key] of ch) {
      const a = V[key], hdg = name === 'hdg', ref0 = hdg ? a[i0] : 0;
      let pre = mean(a, i0 - nPre, i0, hdg, ref0); if (!isFinite(pre)) pre = hdg ? 0 : a[i0];
      let mx = NaN;
      for (let i = i0; i <= i1; i++) { const d = hdg ? ang180(a[i] - ref0 - pre) : a[i] - pre; if (isFinite(d) && !(Math.abs(d) <= Math.abs(mx))) mx = d; }
      r['d_' + name] = isFinite(mx) ? mx : null;
    }
    for (const name of ['pitch', 'roll']) {      // 정착 시간: 창 끝 평균에서 폭 밖이었던 마지막 칸까지
      const a = V[name]; if (!a || i1 - i0 + 1 < 2 * nEnd) { r['set_' + name] = null; continue; }
      const end = mean(a, i1 - nEnd + 1, i1 + 1);
      let last = -1; for (let i = i0; i <= i1; i++) if (Math.abs(a[i] - end) > MT_SETTLE[name]) last = i;
      r['set_' + name] = last < 0 ? 0 : (last - i0 + 1) * dt;
      r['ok_' + name] = last < i1 - nEnd + 1;      // 창 끝 3초 안에서도 폭 밖이면 정착 못 함
    }
    const lv = []; for (const n of ['nz', 'pitch', 'roll']) if (lim[n] > 0 && r['d_' + n] != null) lv.push(Math.abs(r['d_' + n]) <= lim[n]);
    r.vd = lv.length ? (lv.every(Boolean) ? '적합' : '부적합') : '';
    out.rows.push(r);
  });
  out.spd = spdK || null; out.alt = altK || null;
  return out;
}
/* 분석 기록 results.cmdresp (0.94.1, MATLAB fta_cmdresp 와 비교): 오차 신호마다 공중 통계 · 조종방식 전환 표. 숫자는 소수 4자리.
 * 명령 짝도 조종방식 열도 없으면 null (기록에 칸을 두지 않음) */
function cmdRespRecOn(D) {
  const E = cmdErrOn(D), M = modeTransOn(D), hasMode = !!(D.grid && D.grid.v && D.grid.v.mode);
  if (!E.length && !hasMode) return null;
  const r = v => v == null || !isFinite(v) ? null : Math.round(v * 1e4) / 1e4;
  const errors = E.map(e => { const s = cmdErrStatOn(e, D.st); return { key: e.key, cmd: e.cmd, act: e.act, unit: e.unit, tol: r(e.tol), n: s.n, rms: r(s.rms), max: r(s.max), inPct: r(s.inPct) }; });
  const b = v => v == null ? null : !!v;
  const modeTrans = hasMode ? { win: r(M.win), min: r(M.min), settlePitch: MT_SETTLE.pitch, settleRoll: MT_SETTLE.roll, spdSignal: M.spd, altSignal: M.alt,
    rows: M.rows.map(x => ({ t0: r(x.t0), from: x.from, to: x.to, air: x.air, dur: r(x.dur), cut: x.cut, dNz: r(x.d_nz), dPitch: r(x.d_pitch), dRoll: r(x.d_roll), dAlt: r(x.d_alt), dSpd: r(x.d_spd), dHdg: r(x.d_hdg),
      setPitch: r(x.set_pitch), setRoll: r(x.set_roll), okPitch: b(x.ok_pitch), okRoll: b(x.ok_roll), verdict: x.vd })) } : null;
  return { errors, modeTrans };
}
