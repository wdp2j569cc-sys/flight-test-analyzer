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
const wrap180 = d => { if (!isFinite(d)) return NaN; d = ((d + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };
function cmdErrOn(D) {
  const g = D.grid, out = [];
  if (!g || !g.v) return out;
  for (const [cmd, acts] of Object.entries(CMD_ACT)) {
    const c = g.v[cmd], act = acts.find(a => g.v[a]);
    if (!c || !act) continue;
    const a = g.v[act], hdg = act === 'hdg', arr = new Float64Array(g.N);
    for (let i = 0; i < g.N; i++) { const d = a[i] - c[i]; arr[i] = hdg ? wrap180(d) : d; }
    const unit = (D.sig && D.sig[act] && D.sig[act].unit) || '';
    out.push({ key: cmdErrKey(cmd), cmd, act, arr, tol: cmdTolOn(D.cfg, cmd), unit, label: `${CMD_ERR[cmd][0]} 오차 (응답 − 명령)` });
  }
  return out;
}
/* 허용 띠 안에 든 비율 (공중 · 두 값이 다 있는 칸만). 오차 신호 표 · 단위 시험용 */
function cmdErrStatOn(e, st) {
  let n = 0, inn = 0, mx = 0, s2 = 0;
  for (let i = 0; i < e.arr.length; i++) {
    const v = e.arr[i]; if (!isFinite(v) || (st && st[i] !== 0)) continue;
    n++; s2 += v * v; if (Math.abs(v) > mx) mx = Math.abs(v); if (e.tol > 0 && Math.abs(v) <= e.tol) inn++;
  }
  return { n, rms: n ? Math.sqrt(s2 / n) : NaN, max: n ? mx : NaN, inPct: n && e.tol > 0 ? 100 * inn / n : NaN };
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
  const mean = (a, i, j, hdg, ref) => { let s = 0, n = 0; for (let k = Math.max(0, i); k < Math.min(N, j); k++) { const x = hdg ? wrap180(a[k] - ref) : a[k]; if (isFinite(x)) { s += x; n++; } } return n ? s / n : NaN; };
  tr.forEach((t, k) => {
    const i0 = t.i0, i1 = Math.min(N - 1, i0 + nW, k + 1 < tr.length ? tr[k + 1].i0 - 1 : N - 1);
    const r = { t0: g.t[i0], from: t.from, to: t.to, air: D.st ? D.st[i0] === 0 : null, dur: (i1 - i0 + 1) * dt, cut: i1 < i0 + nW && i1 < N - 1 };
    for (const [name, key] of ch) {
      const a = V[key], hdg = name === 'hdg', ref0 = hdg ? a[i0] : 0;
      let pre = mean(a, i0 - nPre, i0, hdg, ref0); if (!isFinite(pre)) pre = hdg ? 0 : a[i0];
      let mx = NaN;
      for (let i = i0; i <= i1; i++) { const d = hdg ? wrap180(a[i] - ref0 - pre) : a[i] - pre; if (isFinite(d) && !(Math.abs(d) <= Math.abs(mx))) mx = d; }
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
