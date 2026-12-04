'use strict';
/* ==================== 모드 분석 (7번 탭) ====================
 * 체계모드·비행조종방식마다 구간을 나누고, 고른 신호의 값·변화율·유지 성능(목표 대비 오차),
 * 직선 비행 경로 이탈(횡오차), 연료·배터리 소모율을 계산해 모드끼리 비교한다.
 * 같은 파일에 이착륙 탭의 접지점 분산, 품질 탭의 자료 끊김·데이터링크(지상국 거리) 분석도 있다. */
const MA = { kind: 'mode', sel: null, keys: null, plotKey: null };
const MA_DEF_KEYS = ['alt_msl', 'eas', 'gs', 'hdg', 'roll', 'vs', 'fuel', 'batt'];
const MA_ANGLE = new Set(['hdg']);                         // 360° 감기
const MA_CONS = new Set(['fuel', 'batt']);                 // 소모율을 보는 신호
const maKindName = k => k === 'sysmode' ? '체계모드' : '비행조종방식';
const maName = (kind, v) => kind === 'sysmode' ? sysModeName(v) : modeName(v);
const maColor = (kind, v) => kind === 'sysmode' ? sysColor(v) : modeColor(v);
function maBand(k) {
  const c = S.cfg;
  if (/^(alt_|radalt)/.test(k)) return +c.holdAlt || 0;
  if (['eas', 'cas', 'tas', 'gs'].includes(k)) return +c.holdSpd || 0;
  if (['hdg', 'roll', 'pitch', 'aoa', 'aos'].includes(k)) return +c.holdAng || 0;
  return 0;
}
const maWrap = d => ((d % 360) + 540) % 360 - 180;

/* 공통 시간축에서 값이 바뀌는 곳마다 구간 (값 없음은 끊음) */
function maSegs(kind) {
  const g = S.grid, m = g && g.v[kind]; if (!m) return [];
  g._ma = g._ma || {}; if (g._ma[kind]) return g._ma[kind];
  const out = []; let s0 = 0;
  for (let i = 1; i <= g.N; i++) {
    if (i < g.N && (m[i] === m[s0] || (isNaN(m[i]) && isNaN(m[s0])))) continue;
    if (isFinite(m[s0])) out.push({ val: m[s0], a: s0, b: i - 1 });
    s0 = i;
  }
  return (g._ma[kind] = out);
}
function maValues(kind) { return [...new Set(maSegs(kind).map(s => s.val))].sort((a, b) => a - b); }
function maAvailKinds() { return ['mode', 'sysmode'].filter(k => S.grid && S.grid.v[k]); }
function maKeysAvail() { return Object.keys(S.sig).filter(k => S.sig[k].kind !== 'disc' && S.grid.v[k] && !['lat', 'lon', 'time2'].includes(k)); }
function maKeys() {
  const av = maKeysAvail();
  if (!MA.keys) MA.keys = (S.cfg.maKeys && S.cfg.maKeys.length ? S.cfg.maKeys : MA_DEF_KEYS).filter(k => av.includes(k));
  return MA.keys.filter(k => av.includes(k));
}

/* 한 구간 [a, b] 의 신호 k 통계 + 유지 성능 */
function maCmdOf(k) {
  const P = typeof trackPairs === 'function' ? trackPairs() : [];
  const p = P.find(x => x.act === k && S.grid.v[x.cmd]); return p ? p.cmd : null;
}
function maSegStat(k, a, b) {
  const r0 = {}, g = S.grid, Y = g.v[k], dt = g.dt, ang = MA_ANGLE.has(k);
  let n = 0, s = 0, s2 = 0, mn = Infinity, mx = -Infinity, y0 = NaN, y1 = NaN, sx = 0, sxx = 0, sxy = 0, cs = 0, sn = 0;
  for (let i = a; i <= b; i++) {
    const y = Y[i]; if (!isFinite(y)) continue;
    if (!n) y0 = y; y1 = y; n++; s += y; s2 += y * y; if (y < mn) mn = y; if (y > mx) mx = y;
    if (ang) { cs += Math.cos(y * Math.PI / 180); sn += Math.sin(y * Math.PI / 180); }
    const x = (i - a) * dt; sx += x; sxx += x * x; sxy += x * y;
  }
  const mean = !n ? NaN : ang ? (Math.atan2(sn, cs) * 180 / Math.PI + 360) % 360 : s / n, dur = (b - a + 1) * dt;     // 방위는 원형 평균
  if (ang && n) { const R = Math.hypot(cs, sn) / n; s2 = NaN; r0.sdAng = Math.sqrt(Math.max(0, -2 * Math.log(Math.max(R, 1e-12)))) * 180 / Math.PI; }
  const slope = n > 2 ? (n * sxy - sx * s) / (n * sxx - sx * sx) : NaN;      // 단위/초 (최소제곱)
  const r = { n, mean, sd: ang ? r0.sdAng : n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : NaN, min: n ? mn : NaN, max: n ? mx : NaN, d: ang ? maWrap(y1 - y0) : y1 - y0, dur, slope };
  Object.assign(r, maHold(k, a, b));
  return r;
}
/* 앞 m 개 중 정렬했을 때 k 번째 값 (quickselect, 평균 O(m), v 의 순서는 바뀜) */
function maNth(v, m, k) {
  let lo = 0, hi = m - 1;
  while (hi > lo) {
    const x = v[(lo + hi) >> 1]; let i = lo, j = hi;
    while (i <= j) { while (v[i] < x) i++; while (v[j] > x) j--; if (i <= j) { const t = v[i]; v[i] = v[j]; v[j] = t; i++; j--; } }
    if (k <= j) hi = j; else if (k >= i) lo = i; else return v[k];
  }
  return v[k];
}
/* 유지 성능: 진입 후 안정 시간(maSettle) 뒤부터, 목표 = 명령 신호(명령 추종 짝) 또는 그 구간 중앙값 */
function maHold(k, a, b) {
  const g = S.grid, Y = g.v[k], ang = MA_ANGLE.has(k), a2 = a + Math.round((+S.cfg.maSettle || 0) / g.dt);
  if ((b - a2) * g.dt < 5) return { hold: null };
  const cmd = maCmdOf(k), C = cmd ? g.v[cmd] : null, band = maBand(k);
  let ref = NaN;
  if (!C) {
    const v = new Float64Array(b - a2 + 1); let m = 0; for (let i = a2; i <= b; i++) if (isFinite(Y[i])) v[m++] = Y[i];
    if (!m) return { hold: null };
    if (ang) { let sx = 0, sy = 0; for (let j = 0; j < m; j++) { sx += Math.cos(v[j] * Math.PI / 180); sy += Math.sin(v[j] * Math.PI / 180); } ref = Math.atan2(sy, sx) * 180 / Math.PI; }
    else ref = maNth(v, m, m >> 1);       // 정렬했을 때 m>>1 번째 값 (전체 정렬 없이, v0.29.2)
  }
  let n = 0, e2 = 0, emax = 0, inb = 0;
  for (let i = a2; i <= b; i++) {
    const y = Y[i], t = C ? C[i] : ref; if (!isFinite(y) || !isFinite(t)) continue;
    const e = ang ? maWrap(y - t) : y - t; n++; e2 += e * e; if (Math.abs(e) > emax) emax = Math.abs(e); if (band && Math.abs(e) <= band) inb++;
  }
  if (!n) return { hold: null };
  return { hold: { by: cmd ? '명령' : '중앙값', ref, rms: Math.sqrt(e2 / n), max: emax, inb: band ? 100 * inb / n : NaN, band } };
}
/* 직선 비행 경로 이탈(횡오차): 구간 안 공중 경로를 진행 방향이 15° 넘게 바뀌는 곳에서 직선 구간으로 나누고, 20 s·300 m 넘는 직선마다 최적 직선과의 거리 */
function maXte(a, b) {
  const g = S.grid, V = g.v; if (!V.lat || !V.lon) return null;
  const st = Math.max(1, Math.round(1 / g.dt)), P = [];
  for (let i = a; i <= b; i += st) if (isFinite(V.lat[i]) && isFinite(V.lon[i]) && S.ev.st[i] === 0) P.push([i, V.lat[i], V.lon[i]]);
  if (P.length < 20) return null;
  const la0 = P[0][1], kx = 111320 * Math.cos(la0 * Math.PI / 180), ky = 110540;
  const X = P.map(([i, la, lo]) => [i, (lo - P[0][2]) * kx, (la - la0) * ky]);
  const legs = []; let L = [X[0]], ref = null;
  for (let j = 1; j < X.length; j++) {
    const p = X[j], q = X[j - 1], d = Math.hypot(p[1] - q[1], p[2] - q[2]);
    if (p[0] - q[0] > 3 * st) { legs.push(L); L = [p]; ref = null; continue; }
    if (d < 1) { L.push(p); continue; }
    const trk = Math.atan2(p[1] - q[1], p[2] - q[2]) * 180 / Math.PI;
    if (ref === null) ref = trk;
    if (Math.abs(maWrap(trk - ref)) > 15) { legs.push(L); L = [p]; ref = null; } else L.push(p);
  }
  legs.push(L);
  const out = [];
  for (const Q of legs) {
    if (Q.length < 2 || (Q[Q.length - 1][0] - Q[0][0]) * g.dt < 20) continue;
    const len = Math.hypot(Q[Q.length - 1][1] - Q[0][1], Q[Q.length - 1][2] - Q[0][2]); if (len < 300) continue;
    let mx = 0, my = 0; for (const p of Q) { mx += p[1]; my += p[2]; } mx /= Q.length; my /= Q.length;
    let sxx = 0, syy = 0, sxy = 0; for (const p of Q) { const x = p[1] - mx, y = p[2] - my; sxx += x * x; syy += y * y; sxy += x * y; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), nx = -Math.sin(th), ny = Math.cos(th);
    let e2 = 0, em = 0; for (const p of Q) { const e = (p[1] - mx) * nx + (p[2] - my) * ny; e2 += e * e; em = Math.max(em, Math.abs(e)); }
    out.push({ t0: g.t[Q[0][0]], t1: g.t[Q[Q.length - 1][0]], len, rms: Math.sqrt(e2 / Q.length), max: em, n: Q.length });
  }
  if (!out.length) return { legs: 0 };
  const n = out.reduce((s, x) => s + x.n, 0);
  return { legs: out.length, rms: Math.sqrt(out.reduce((s, x) => s + x.rms * x.rms * x.n, 0) / n), max: Math.max(...out.map(x => x.max)), list: out };
}

/* 구간 결과 (탭을 열 때 한 번 계산, 같은 분석·같은 설정이면 재사용) */
function maRange() { const sel = $('#maRange'); return sel ? fillRangeSel(sel) : { a: 0, b: S.grid.N - 1 }; }
function maCompute(kind, R = maRange()) {
  const keys = maKeys(), out = [];
  // 같은 분석 결과·같은 구간·같은 신호·같은 설정이면 지난 계산을 그대로 (탭을 다시 열 때 12시간 자료 1.9 s → 0, v0.29.2)
  const P = typeof trackPairs === 'function' ? trackPairs().map(x => x.act + '>' + x.cmd).join(',') : '';
  const sig = [kind, R.a, R.b, keys.join(','), S.cfg.maSettle, S.cfg.holdAlt, S.cfg.holdSpd, S.cfg.holdAng, P].join('|');
  const E = S.ev || S.grid; E._maC = E._maC || {};       // 이벤트를 다시 계산하면(공중·지상 바뀜) 새로 계산
  if (E._maC[sig]) return E._maC[sig];
  for (const sg of maSegs(kind)) {
    const a = Math.max(sg.a, R.a), b = Math.min(sg.b, R.b); if (b <= a) continue;
    const st = {}; for (const k of keys) st[k] = maSegStat(k, a, b);
    out.push({ val: sg.val, a, b, t0: S.grid.t[a], t1: S.grid.t[b], dur: (b - a + 1) * S.grid.dt, st, xte: maXte(a, b) });
  }
  return (E._maC[sig] = { kind, keys, segs: out, R });
}
/* 모드별 합계: 시간 가중 평균, 전체 최소·최대, 유지 오차 RMS(구간 RMS 를 시간 가중), 소모량·소모율 */
function maByMode(C) {
  const M = new Map();
  for (const sg of C.segs) {
    let x = M.get(sg.val); if (!x) M.set(sg.val, (x = { val: sg.val, dur: 0, n: 0, segs: [], st: {}, xte: { legs: 0, e2: 0, w: 0, max: 0 } }));
    x.dur += sg.dur; x.n++; x.segs.push(sg);
    for (const k of C.keys) {
      const s = sg.st[k], y = x.st[k] || (x.st[k] = { w: 0, m: 0, cs: 0, sn: 0, min: Infinity, max: -Infinity, h2: 0, hw: 0, hmax: 0, inb: 0, cons: 0, cw: 0 });
      if (s.n) { y.w += s.dur; y.m += s.mean * s.dur; y.cs += Math.cos(s.mean * Math.PI / 180) * s.dur; y.sn += Math.sin(s.mean * Math.PI / 180) * s.dur; y.min = Math.min(y.min, s.min); y.max = Math.max(y.max, s.max); }
      if (s.hold) { y.h2 += s.hold.rms * s.hold.rms * s.dur; y.hw += s.dur; y.hmax = Math.max(y.hmax, s.hold.max); if (isFinite(s.hold.inb)) y.inb += s.hold.inb * s.dur; }
      if (MA_CONS.has(k) && isFinite(s.d) && s.dur >= 30) { y.cons += -s.d; y.cw += s.dur; }
    }
    if (sg.xte && sg.xte.legs) { const X = x.xte; X.legs += sg.xte.legs; X.e2 += sg.xte.rms * sg.xte.rms; X.w++; X.max = Math.max(X.max, sg.xte.max); }
  }
  return [...M.values()].sort((p, q) => p.val - q.val);
}

/* ---------- 화면 ---------- */
function maUnit(k) { return S.sig[k] && S.sig[k].unit ? S.sig[k].unit : ''; }
function maHeadCells(keys, seg) {
  return keys.map(k => `<th class="num" title="${esc(S.sig[k].label)}">${esc(S.sig[k].label)}${maUnit(k) ? `<br><small>[${esc(maUnit(k))}]</small>` : ''}<br><small>${seg ? '평균 · 변화' : '평균 (최소~최대)'}</small></th>` +
    (MA_CONS.has(k) ? `<th class="num">${esc(S.sig[k].label)}<br><small>소모율 /h</small></th>` : `<th class="num">유지 오차<br><small>RMS · 최대${maBand(k) ? ` · ±${maBand(k)} 안` : ''}</small></th>`)).join('');
}
function maHoldTxt(h, d) { return h ? `${f(h.rms, d)} · ${f(h.max, d)}${isFinite(h.inb) ? ` · ${f(h.inb, 0)}%` : ''}` : '-'; }
function maDig(k) { return /^(lat|lon)$/.test(k) ? 6 : ['vs', 'nz', 'mach', 'roll', 'pitch', 'aoa', 'aos'].includes(k) ? 2 : 1; }
function maSummaryHtml(C, rows) {
  const sw = v => `<span class="sw" style="background:${maColor(C.kind, v)}"></span>`;
  const tot = rows.reduce((s, x) => s + x.dur, 0) || 1;
  return `<table class="mt" id="maSumTable"><tr><th>${maKindName(C.kind)}</th><th class="num">시간</th><th class="num">비율</th><th class="num">구간</th>${maHeadCells(C.keys, false)}
    <th class="num">직선 경로 이탈 m<br><small>RMS · 최대 (직선 수)</small></th></tr>` +
    rows.map(x => `<tr class="click${MA.sel === x.val ? ' on' : ''}" data-maval="${x.val}"><td>${sw(x.val)}${esc(maName(C.kind, x.val))}</td><td class="num">${hms(x.dur, 0)}</td><td class="num">${f(100 * x.dur / tot, 1)}%</td><td class="num">${x.n}</td>` +
      C.keys.map(k => { const y = x.st[k], d = maDig(k); if (!y || !y.w) return '<td class="num">-</td><td class="num">-</td>';
        const second = MA_CONS.has(k) ? (y.cw ? f(3600 * y.cons / y.cw, 2) : '-') : (y.hw ? `${f(Math.sqrt(y.h2 / y.hw), d)} · ${f(y.hmax, d)}${maBand(k) ? ` · ${f(y.inb / y.hw, 0)}%` : ''}` : '-');
        const avg = MA_ANGLE.has(k) ? (Math.atan2(y.sn, y.cs) * 180 / Math.PI + 360) % 360 : y.m / y.w;
        return `<td class="num">${f(avg, d)} <small class="muted">(${f(y.min, d)}~${f(y.max, d)})</small></td><td class="num">${second}</td>`; }).join('') +
      `<td class="num">${x.xte.legs ? `${f(Math.sqrt(x.xte.e2 / x.xte.w), 1)} · ${f(x.xte.max, 1)} (${x.xte.legs})` : '-'}</td></tr>`).join('') + '</table>';
}
function maSegHtml(C, val) {
  const L = C.segs.filter(s => s.val === val);
  return `<table class="mt" id="maSegTable"><tr><th class="num">#</th><th>시작</th><th>끝</th><th class="num">길이</th>${maHeadCells(C.keys, true)}<th class="num">직선 경로 이탈 m<br><small>RMS · 최대 (직선 수)</small></th></tr>` +
    L.map((s, i) => `<tr class="click" data-maseg="${C.segs.indexOf(s)}"><td class="num">${i + 1}</td><td>${fmtT(s.t0)}</td><td>${fmtT(s.t1)}</td><td class="num">${hms(s.dur, 1)}</td>` +
      C.keys.map(k => { const y = s.st[k], d = maDig(k); if (!y.n) return '<td class="num">-</td><td class="num">-</td>';
        const second = MA_CONS.has(k) ? (s.dur >= 30 ? f(-3600 * y.d / s.dur, 2) : '<span class="muted">짧음</span>') : maHoldTxt(y.hold, d);
        return `<td class="num">${f(y.mean, d)} <small class="muted">(${y.d >= 0 ? '+' : ''}${f(y.d, d)})</small></td><td class="num"${y.hold ? ` title="목표 = ${y.hold.by}${y.hold.by === '중앙값' ? ' ' + f(y.hold.ref, d) : ''}"` : ''}>${second}</td>`; }).join('') +
      `<td class="num">${s.xte && s.xte.legs ? `${f(s.xte.rms, 1)} · ${f(s.xte.max, 1)} (${s.xte.legs})` : '-'}</td></tr>`).join('') + '</table>';
}
/* 남은 연료·배터리로 더 날 수 있는 시간 (마지막 30 s 넘는 공중 구간들의 평균 소모율 기준) */
function maEndurance() {
  const out = [], g = S.grid;
  for (const k of ['fuel', 'batt']) {
    const Y = g.v[k]; if (!Y) continue;
    let last = NaN; for (let i = g.N - 1; i >= 0; i--) if (isFinite(Y[i])) { last = Y[i]; break; }
    let first = NaN; for (let i = 0; i < g.N; i++) if (isFinite(Y[i])) { first = Y[i]; break; }
    let used = 0, air = 0;
    for (const e of S.ev.TO) { const ld = S.ev.LD.find(l => l.D > e.L), b = ld ? ld.D : g.N - 1; const s = maSegStat(k, e.L, b); if (s.n && s.dur >= 30) { used += -s.d; air += s.dur; } }
    const rate = air ? used / air * 3600 : NaN;
    out.push({ k, first, last, rate, left: rate > 0 ? last / rate * 3600 : NaN });
  }
  return out;
}
function maEnduranceHtml() {
  const E = maEndurance(); if (!E.length) return '';
  return E.map(x => `<b>${esc(S.sig[x.k].label)}</b>: 처음 ${f(x.first, 1)} → 끝 ${f(x.last, 1)} ${esc(maUnit(x.k))} · 비행 중 평균 소모율 ${f(x.rate, 2)} ${esc(maUnit(x.k))}/h` +
    (isFinite(x.left) ? ` · 남은 양으로 약 <b>${hms(x.left, 0)}</b> 더 비행 (같은 소모율, 예비량 빼지 않음)` : '')).join('<br>');
}

function renderModeAnalysis() {
  const box = $('#maBox'); if (!box) return;
  const kinds = maAvailKinds();
  for (const b of $$('#maKind button')) { b.disabled = !kinds.includes(b.dataset.kind); b.classList.toggle('on', b.dataset.kind === MA.kind); }
  if (!kinds.length) { box.innerHTML = '<div class="hint">비행조종방식·체계모드 열이 없습니다. 1번 탭에서 지정하세요.</div>'; $('#maDetail').innerHTML = ''; Plotly.purge($('#maBoxPlot')); return; }
  if (!kinds.includes(MA.kind)) MA.kind = kinds[0];
  for (const b of $$('#maKind button')) b.classList.toggle('on', b.dataset.kind === MA.kind);
  const av = maKeysAvail(), keys = maKeys();
  $('#maSigs').innerHTML = av.map(k => `<label class="${keys.includes(k) ? 'on' : ''}"><input type="checkbox" data-makey="${esc(k)}"${keys.includes(k) ? ' checked' : ''}> ${esc(S.sig[k].label)}</label>`).join('');
  const C = (MA.C = maCompute(MA.kind)), rows = maByMode(C);
  if (MA.sel === null || !rows.some(x => x.val === MA.sel)) MA.sel = rows.length ? rows.slice().sort((p, q) => q.dur - p.dur)[0].val : null;
  box.innerHTML = rows.length ? maSummaryHtml(C, rows) : '<div class="hint">고른 구간에 모드 기록이 없습니다.</div>';
  $('#maEndur').innerHTML = maEnduranceHtml();
  const ps = $('#maPlotSig'), pk = keys.includes(MA.plotKey) ? MA.plotKey : keys[0];
  ps.innerHTML = keys.map(k => `<option value="${esc(k)}"${k === pk ? ' selected' : ''}>${esc(S.sig[k].label)}</option>`).join(''); MA.plotKey = pk;
  maDrawBox(C, rows); maRenderDetail();
}
function maRenderDetail() {
  const C = MA.C; if (!C || MA.sel === null) { $('#maDetail').innerHTML = ''; return; }
  $('#maDetTitle').textContent = `${maKindName(C.kind)} “${maName(C.kind, MA.sel)}” 구간별`;
  $('#maDetail').innerHTML = maSegHtml(C, MA.sel);
  for (const tr of $$('#maSumTable tr[data-maval]')) tr.classList.toggle('on', +tr.dataset.maval === MA.sel);
  maDrawOverlay(C);
}
/* 모드별 분포(상자 그림): 모드끼리 같은 신호 비교 */
function maDrawBox(C, rows) {
  const k = MA.plotKey, div = $('#maBoxPlot'); if (!k || !rows.length) { Plotly.purge(div); return; }
  const Y = S.grid.v[k];
  const data = rows.map(x => {
    const tot = x.segs.reduce((s, sg) => s + sg.b - sg.a + 1, 0), st = Math.max(1, Math.ceil(tot / 3000)), y = [];
    for (const sg of x.segs) for (let i = sg.a; i <= sg.b; i += st) if (isFinite(Y[i])) y.push(Y[i]);
    return { type: 'box', name: maName(C.kind, x.val), y, marker: { color: maColor(C.kind, x.val) }, boxmean: 'sd', boxpoints: false };
  });
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 60 }, showlegend: false, title: { text: `모드별 ${S.sig[k].label} 분포 (평균 ±σ 점선)`, font: { size: 13 } },
    yaxis: { title: { text: S.sig[k].label + (maUnit(k) ? ` [${maUnit(k)}]` : '') } } });
}
/* 선택 모드의 구간들을 진입 시각 기준으로 겹쳐 그림 (구간마다 같은 거동인지 비교) */
function maDrawOverlay(C) {
  const k = MA.plotKey, div = $('#maOverlay'); if (!k) { Plotly.purge(div); return; }
  const g = S.grid, Y = g.v[k], L = C.segs.filter(s => s.val === MA.sel).slice(0, 40), band = maBand(k);
  const data = L.map((s, j) => { const idx = stepIdx(s.a, s.b, 3000);
    return { type: 'scatter', mode: 'lines', name: `#${j + 1} ${fmtT(s.t0)}`, x: idx.map(i => g.t[i] - s.t0), y: idx.map(i => Y[i]), line: { width: 1.3, color: MODE_COLORS[j % MODE_COLORS.length] } }; });
  const shapes = +S.cfg.maSettle ? [{ type: 'line', xref: 'x', yref: 'paper', x0: +S.cfg.maSettle, x1: +S.cfg.maSettle, y0: 0, y1: 1, line: { dash: 'dot', width: 1, color: '#888' } }] : [];
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', shapes,
    title: { text: `진입 뒤 시간에 따른 ${S.sig[k].label}${band ? ` (유지 허용 ±${band})` : ''} — 점선 = 안정 시간`, font: { size: 13 } },
    xaxis: { title: { text: '모드 진입 뒤 시간 (s)' } }, yaxis: { title: { text: S.sig[k].label + (maUnit(k) ? ` [${maUnit(k)}]` : '') } } });
}
function maCsv() {
  const C = MA.C; if (!C) return;
  const head = ['mode_kind', 'value', 'name', 'start', 'end', 'dur_s', ...C.keys.flatMap(k => [`${k}_mean`, `${k}_min`, `${k}_max`, `${k}_sd`, `${k}_delta`, `${k}_hold_rms`, `${k}_hold_max`, `${k}_in_band_pct`]), 'xte_rms_m', 'xte_max_m', 'xte_legs'];
  const rows = C.segs.map(s => [C.kind, s.val, maName(C.kind, s.val), fmtT(s.t0), fmtT(s.t1), s.dur.toFixed(2), ...C.keys.flatMap(k => { const y = s.st[k], h = y.hold;
    return [y.mean, y.min, y.max, y.sd, y.d, h ? h.rms : NaN, h ? h.max : NaN, h ? h.inb : NaN].map(v => isFinite(v) ? +v.toFixed(4) : ''); }),
  s.xte && s.xte.legs ? s.xte.rms.toFixed(2) : '', s.xte && s.xte.legs ? s.xte.max.toFixed(2) : '', s.xte ? s.xte.legs || 0 : '']);
  download(`${base()}_mode_${C.kind}.csv`, [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'));
}
function bindModeAnalysis() {
  $('#maKind').addEventListener('click', e => { const b = e.target.closest('button[data-kind]'); if (!b || b.disabled) return; MA.kind = b.dataset.kind; MA.sel = null; renderModeAnalysis(); });
  $('#maRange').addEventListener('change', renderModeAnalysis);
  $('#maSigs').addEventListener('change', e => { const k = e.target.dataset.makey; if (!k) return;
    const keys = maKeys(); MA.keys = e.target.checked ? [...keys, k] : keys.filter(x => x !== k); S.cfg.maKeys = MA.keys.slice(); saveLS('fta.cfg', S.cfg); renderModeAnalysis(); });
  $('#maPlotSig').addEventListener('change', e => { MA.plotKey = e.target.value; maDrawBox(MA.C, maByMode(MA.C)); maDrawOverlay(MA.C); });
  $('#maBox').addEventListener('click', e => { const tr = e.target.closest('tr[data-maval]'); if (!tr) return; MA.sel = +tr.dataset.maval; maRenderDetail(); });
  $('#maDetail').addEventListener('click', e => { const tr = e.target.closest('tr[data-maseg]'); if (!tr) return;
    const s = MA.C.segs[+tr.dataset.maseg], pad = Math.max(5, s.dur * 0.1); S.tsRange = [s.t0 - pad, s.t1 + pad]; showTab('ts'); });
  $('#maCopy').addEventListener('click', () => copyTables(['#maSumTable', '#maSegTable'].filter(id => $(id))));
  $('#maCsv').addEventListener('click', maCsv);
  for (const id of ['#tdCopy', '#lkCopy']) $(id).addEventListener('click', () => copyTables([id === '#tdCopy' ? '#tdTable' : '#lkTable'].filter(x => $(x))));
}

/* ==================== 접지점 분산 (이착륙 탭) ====================
 * 등록·추정 활주로 기준 접지점의 시단 거리(along)·중심선 편차(cross). 평균·표준편차·2σ, 목표 상자 안 비율 */
function tdDispersion() {
  const L = S.ev.LD.filter(e => e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross));
  const c = S.cfg, aim = +c.gsAim || 0, bl = +c.tdBoxAlong || 0, bc = +c.tdBoxCross || 0;
  const pts = L.map(e => ({ k: e.k, rwy: e.rwy ? e.rwy.label : '', along: e.pts.D.along, cross: e.pts.D.cross, gs: e.pts.D.gs, sink: e.sink,
    inside: Math.abs(e.pts.D.along - aim) <= bl && Math.abs(e.pts.D.cross) <= bc }));
  const st = a => { const n = a.length, m = a.reduce((s, x) => s + x, 0) / (n || 1); return { m, sd: n > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : NaN }; };
  return { pts, aim, bl, bc, A: st(pts.map(p => p.along)), X: st(pts.map(p => p.cross)), inPct: pts.length ? 100 * pts.filter(p => p.inside).length / pts.length : NaN };
}
/* 보고서용: 모드별 표(있는 모드 종류마다, 전체 기록) + 연료·배터리 */
function modeReportHtml() {
  if (!S.grid) return '';
  const R = { a: 0, b: S.grid.N - 1 };
  const parts = maAvailKinds().map(kind => { const C = maCompute(kind, R), rows = maByMode(C); return rows.length ? `<h3>${maKindName(kind)}별 시험 데이터</h3>${maSummaryHtml(C, rows)}` : ''; }).filter(Boolean);
  const E = maEnduranceHtml();
  return parts.length || E ? `<p class="hint">유지 오차 = 진입 ${+S.cfg.maSettle || 0} s 뒤부터 목표(명령 신호 또는 구간 중앙값)와의 차이 RMS · 최대 · 허용 범위 안 비율. 직선 경로 이탈 = 직선 비행 구간의 횡오차.</p>${parts.join('')}${E ? `<p>${E}</p>` : ''}` : '';
}
function tdHtml(D) {
  return `<table class="mt" id="tdTable"><tr><th>착륙</th><th>활주로</th><th class="num">시단 거리 m</th><th class="num">조준점 대비 m</th><th class="num">중심선 편차 m<br><small>(오른쪽 +)</small></th><th class="num">접지 GS km/h</th><th class="num">강하율 m/s</th><th>목표 상자</th></tr>` +
    D.pts.map(p => `<tr><td>#${p.k}</td><td>${esc(p.rwy)}</td><td class="num">${f(p.along, 1)}</td><td class="num">${f(p.along - D.aim, 1)}</td><td class="num">${f(p.cross, 2)}</td><td class="num">${f(p.gs, 1)}</td><td class="num">${f(p.sink, 2)}</td><td>${p.inside ? '<span class="ok">안</span>' : '<span class="bad">밖</span>'}</td></tr>`).join('') +
    `<tr><th colspan="2">평균 (σ)</th><th class="num">${f(D.A.m, 1)} (${f(D.A.sd, 1)})</th><th class="num">${f(D.A.m - D.aim, 1)}</th><th class="num">${f(D.X.m, 2)} (${f(D.X.sd, 2)})</th><th></th><th></th><th>${f(D.inPct, 0)}% 안</th></tr>` +
    `<tr><th colspan="2">2σ 범위 (약 95 %)</th><th class="num">± ${f(2 * D.A.sd, 1)}</th><th></th><th class="num">± ${f(2 * D.X.sd, 2)}</th><th colspan="3" class="hint">목표 상자: 조준점 ${D.aim} m ± ${D.bl} m, 중심선 ± ${D.bc} m</th></tr></table>`;
}
function tdReportHtml() { const D = tdDispersion(); return D.pts.length ? `<h3>접지점 분산</h3>${tdHtml(D)}` : ''; }
function renderTdDisp() {
  const box = $('#tdBox'); if (!box) return;
  const D = tdDispersion();
  if (!D.pts.length) { box.innerHTML = '<div class="hint">활주로 기준 접지점이 없습니다 (착륙이 없거나 활주로가 없음 — 비행경로 탭에서 활주로를 등록하거나 추정을 켜세요).</div>'; Plotly.purge($('#tdPlot')); return; }
  box.innerHTML = tdHtml(D);
  const data = [{ type: 'scatter', mode: 'markers+text', name: '접지점', x: D.pts.map(p => p.along), y: D.pts.map(p => p.cross), text: D.pts.map(p => '#' + p.k), textposition: 'top center',
    marker: { size: 10, color: D.pts.map(p => p.inside ? '#188038' : '#d93025'), symbol: 'x' } }];
  if (D.pts.length > 1) data.push({ type: 'scatter', mode: 'markers', name: '평균', x: [D.A.m], y: [D.X.m], marker: { size: 12, symbol: 'circle-open', color: '#1a73e8', line: { width: 2 } } });
  const shapes = [{ type: 'rect', x0: D.aim - D.bl, x1: D.aim + D.bl, y0: -D.bc, y1: D.bc, line: { color: '#188038', dash: 'dash' }, fillcolor: 'rgba(24,128,56,0.06)' },
    { type: 'line', x0: Math.min(0, D.aim - 2 * D.bl), x1: D.aim + 2 * D.bl, y0: 0, y1: 0, line: { color: '#888', width: 1 } }];
  if (D.pts.length > 2 && isFinite(D.A.sd)) shapes.push({ type: 'circle', x0: D.A.m - 2 * D.A.sd, x1: D.A.m + 2 * D.A.sd, y0: D.X.m - 2 * D.X.sd, y1: D.X.m + 2 * D.X.sd, line: { color: '#1a73e8', dash: 'dot' } });
  drawPlot($('#tdPlot'), data, { margin: { l: 70, r: 20, t: 30, b: 50 }, shapes, showlegend: false, title: { text: '접지점 분산 — 초록 점선 = 목표 상자, 파란 점선 = 2σ 타원', font: { size: 13 } },
    xaxis: { title: { text: '활주로 시단부터 거리 (m)' } }, yaxis: { title: { text: '중심선 편차 (m, 오른쪽 +)' }, zeroline: true } });
}

/* ==================== 자료 끊김 · 데이터링크 (품질 탭) ====================
 * 원본 샘플 간격이 [linkGap] 초와 주기의 5배 중 큰 값보다 길면 끊김. 위치·지상국 거리·고도를 붙여 통신 범위 문제를 찾음 */
function gcsPos() {
  const c = S.cfg, la = parseFloat(c.gcsLat), lo = parseFloat(c.gcsLon);
  if (isFinite(la) && isFinite(lo)) return { lat: la, lon: lo, by: '설정' };
  const e = S.ev.TO[0], p = e && e.pts.R && isFinite(e.pts.R.lat) ? e.pts.R : null;
  if (p) return { lat: p.lat, lon: p.lon, by: '첫 활주 시작점' };
  const V = S.grid.v; if (!V.lat || !V.lon) return null;
  for (let i = 0; i < S.grid.N; i++) if (isFinite(V.lat[i]) && isFinite(V.lon[i])) return { lat: V.lat[i], lon: V.lon[i], by: '첫 위치' };
  return null;
}
function linkGaps() {
  const G = gcsPos(), out = [], keys = Object.keys(S.sig).filter(k => S.sig[k].col && S.sig[k].t);     // 파일에서 읽은 신호만 (계산 채널 제외)
  const t0 = S.grid.t[0], t1 = S.grid.t[S.grid.N - 1];
  for (const k of keys) {
    const s = S.sig[k], T = s.t, thr = Math.max(+S.cfg.linkGap || 1, 5 * (s.mdt || 0));
    let prev = NaN;
    for (let i = 0; i < T.length; i++) {
      if (!isFinite(T[i]) || !isFinite(s.v[i])) continue;
      if (isFinite(prev) && T[i] - prev > thr && prev >= t0 && T[i] <= t1) out.push({ k, t0: prev, t1: T[i], dur: T[i] - prev });
      prev = T[i];
    }
  }
  out.sort((a, b) => a.t0 - b.t0);
  for (const x of out) {
    const la = sigAt('lat', x.t0), lo = sigAt('lon', x.t0);
    x.lat = la; x.lon = lo; x.dist = G && isFinite(la) ? hav(G.lat, G.lon, la, lo) / 1000 : NaN;
    x.alt = S.sig.alt_msl ? sigAt('alt_msl', x.t0) : NaN; x.air = S.ev.st[Math.min(S.grid.N - 1, Math.max(0, lowerBound(S.grid.t, x.t0)))] === 0;
  }
  return { G, gaps: out };
}
function renderLink() {
  const box = $('#lkBox'); if (!box) return;
  const { G, gaps } = linkGaps(), V = S.grid.v;
  let maxD = NaN;
  if (G && V.lat && V.lon) { maxD = 0; for (let i = 0; i < S.grid.N; i += 5) if (isFinite(V.lat[i])) maxD = Math.max(maxD, hav(G.lat, G.lon, V.lat[i], V.lon[i]) / 1000); }
  const bySig = {}; for (const x of gaps) { const y = bySig[x.k] || (bySig[x.k] = { n: 0, tot: 0, max: 0 }); y.n++; y.tot += x.dur; y.max = Math.max(y.max, x.dur); }
  const head = `<div class="hint" style="margin-bottom:6px">지상국 위치: ${G ? `${f(G.lat, 5)}, ${f(G.lon, 5)} (${G.by})` : '없음'} · 최대 거리 ${f(maxD, 2)} km · 끊김 기준 = 샘플 간격 ${+S.cfg.linkGap || 1} s 와 주기의 5배 중 큰 값보다 김</div>`;
  if (!gaps.length) { box.innerHTML = head + '<div class="ok">✓ 자료 끊김 없음</div>'; } else {
    const L = gaps.slice(0, 300);
    box.innerHTML = head + `<table class="mt"><tr><th>신호</th><th class="num">끊김 수</th><th class="num">합계</th><th class="num">최대</th></tr>` +
      Object.entries(bySig).map(([k, y]) => `<tr><td>${esc(S.sig[k].label)}</td><td class="num">${y.n}</td><td class="num">${f(y.tot, 1)} s</td><td class="num">${f(y.max, 1)} s</td></tr>`).join('') + '</table>' +
      `<div style="max-height:300px;overflow:auto;margin-top:8px"><table class="mt" id="lkTable"><tr><th>시작</th><th class="num">길이 s</th><th>신호</th><th class="num">지상국 거리 km</th><th class="num">고도 m</th><th>상태</th></tr>` +
      L.map(x => `<tr class="click" data-lkt="${x.t0}"><td>${fmtT(x.t0)}</td><td class="num">${f(x.dur, 1)}</td><td>${esc(S.sig[x.k].label)}</td><td class="num">${f(x.dist, 2)}</td><td class="num">${f(x.alt, 0)}</td><td>${x.air ? '공중' : '지상'}</td></tr>`).join('') + '</table></div>' +
      (gaps.length > L.length ? `<div class="hint">처음 ${L.length}개만 (전체 ${gaps.length}개)</div>` : '');
  }
  maDrawLinkPlot(G, gaps);
}
function maDrawLinkPlot(G, gaps) {
  const div = $('#lkPlot'), V = S.grid.v, g = S.grid;
  if (!V.lat || !V.lon || !G) { Plotly.purge(div); return; }
  const idx = stepIdx(0, g.N - 1, 6000), dist = i => isFinite(V.lat[i]) ? hav(G.lat, G.lon, V.lat[i], V.lon[i]) / 1000 : NaN;
  const data = [], rssi = V.rssi;
  if (rssi) data.push({ type: 'scatter', mode: 'markers', name: S.sig.rssi.label, x: idx.map(dist), y: idx.map(i => rssi[i]), marker: { size: 3, color: '#1a73e8', opacity: 0.5 } });
  else data.push({ type: 'scatter', mode: 'lines', name: '지상국 거리', x: idx.map(i => tx(g.t[i])), y: idx.map(dist), line: { color: '#1a73e8', width: 1.2 } });
  if (gaps.length) data.push({ type: 'scatter', mode: 'markers', name: '자료 끊김', x: gaps.map(x => rssi ? x.dist : tx(x.t0)), y: gaps.map(x => rssi ? sigAt('rssi', x.t0) : x.dist),
    text: gaps.map(x => `${S.sig[x.k].label} ${f(x.dur, 1)} s`), marker: { size: gaps.map(x => Math.min(18, 6 + x.dur)), color: '#d93025', symbol: 'x' } });
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 },
    title: { text: rssi ? `${S.sig.rssi.label} 대 지상국 거리 (× = 자료 끊김)` : '지상국 거리와 자료 끊김 (×)', font: { size: 13 } },
    xaxis: rssi ? { title: { text: '지상국 거리 (km)' } } : timeAxis([g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: rssi ? S.sig.rssi.label + (maUnit('rssi') ? ` [${maUnit('rssi')}]` : '') : '지상국 거리 (km)' } } });
}
