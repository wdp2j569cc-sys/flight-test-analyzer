// @ts-check
'use strict';
/* ==================== 이착륙 자세 · 크랩각 · 한계 초과 — v0.42 ====================
 * ① 자세: 이륙 순간(바퀴가 떨어진 때)과 접지 순간의 피치·롤·기수 방위, 지면 궤적 방향(GS 북·동 성분 → 없으면 위경도 ±1 s 이동)
 *    크랩각 = 기수 방위 − 궤적 방향, 기수 − 활주로 방향, 궤적 − 활주로 방향 (°, 오른쪽 +)
 *    기수 방위는 '기수 방위 보정' (자편각, 동쪽 +) 을 더해 진북 기준으로 봄. 활주로 방향 = 등록 활주로를 진행 방향으로
 *    판정(설정한 것만): 이륙 피치 ≤ loPitchMax · |롤| ≤ loRollMax, 접지 피치 tdPitchMin ~ tdPitchMax · |롤| ≤ tdRollMax · |크랩각| ≤ tdCrabMax
 * ② 한계 초과: 설정 '한계 초과 목록' 한 줄 = "항목, 최소, 최대, 지속 s, 구간(전체/공중/지상), 판정(부적합/주의)"
 *    항목 = 열 지정 항목 이름(대기속도 EAS, 하중계수 …) 또는 키(eas, nz …). 공통 시간축 값이 최소보다 작거나 최대보다 큰 구간이
 *    지속 시간 이상이면 1회. 판정 요약에 줄마다 횟수·최대 넘은 값·처음 시각 */
const ang360 = d => isFinite(d) ? ((d % 360) + 360) % 360 : NaN;
const optNum = v => { const s = String(v ?? '').trim(); if (s === '') return NaN; const x = +s; return isFinite(x) ? x : NaN; };
/* 지면 궤적 방향 (°, 진북) */
function trackAtOn(D, t) {      // v0.55: 자료 D 를 받는 판 (Node 시험)
  const at = k => atOn(D, k, t);
  if (D.sig.gs_n && D.sig.gs_e) { const n = at('gs_n'), e = at('gs_e'); if (isFinite(n) && isFinite(e) && Math.hypot(n, e) > 5) return ang360(Math.atan2(e, n) * 180 / Math.PI); }
  if (!D.sig.lat || !D.sig.lon) return NaN;
  const la0 = atOn(D, 'lat', t - 1), lo0 = atOn(D, 'lon', t - 1), la1 = atOn(D, 'lat', t + 1), lo1 = atOn(D, 'lon', t + 1);
  if (![la0, lo0, la1, lo1].every(isFinite)) return NaN;
  const dy = (la1 - la0) * 111320, dx = (lo1 - lo0) * 111320 * Math.cos((la0 + la1) / 2 * Math.PI / 180);
  return Math.hypot(dx, dy) > 5 ? ang360(Math.atan2(dx, dy) * 180 / Math.PI) : NaN;
}
/* 구간 [i0, i1] 공통 시간축에서 |값| 최대 (부호 그대로 돌려줌) */
function gridAbsMaxOn(grid, key, i0, i1) {
  const V = grid && grid.v[key]; if (!V || !(i1 >= i0) || i0 < 0) return { v: NaN, t: NaN };
  let m = NaN, it = -1; for (let i = i0; i <= Math.min(i1, grid.N - 1); i++) { const y = V[i]; if (isFinite(y) && !(Math.abs(y) <= Math.abs(m))) { m = y; it = i; } }
  return { v: m, t: it >= 0 ? grid.t[it] : NaN };
}
function evAttitudeOn(e, D) {   // 이륙(부양)·착륙(접지) 순간 자세와 방향. 캐시 없음
  const g = D.grid, P = e.type === 'to' ? e.pts.L : e.pts.D, t = P ? P.t : NaN, G = e.rwy;
  const hdg = D.sig.hdg ? ang360(atOn(D, 'hdg', t) + (+D.cfg.hdgVar || 0)) : NaN, trk = trackAtOn(D, t);
  const rwy = G && isFinite(G.hdg) ? ang360(e.dir === -1 ? G.hdg + 180 : G.hdg) : NaN;
  const a = { g, var: D.cfg.hdgVar, t, pitch: D.sig.pitch ? atOn(D, 'pitch', t) : NaN, roll: D.sig.roll ? atOn(D, 'roll', t) : NaN, hdg, trk, rwy,
    crab: ang180(hdg - trk), hdgRwy: ang180(hdg - rwy), trkRwy: ang180(trk - rwy) };
  if (e.type === 'to') {
    const c = e.C > 0 ? e.C : e.L + Math.round(5 / g.dt);
    a.maxPitch = gridAbsMaxOn(g, 'pitch', e.L, c); a.maxRoll = gridAbsMaxOn(g, 'roll', e.R, c);
  } else {
    a.maxRoll = gridAbsMaxOn(g, 'roll', e.A > 0 ? e.A : Math.max(0, e.D - Math.round(10 / g.dt)), e.D);
  }
  return a;
}
function evAttitude(e) { return pipeMemo(e, 'att', dataOf(), D => evAttitudeOn(e, D)); }     // 기억 규칙은 pipeline.js (v0.82.1)
const degTxt = v => isFinite(v) ? `${v > 0 ? '+' : ''}${f(v, 1)}°` : '-';
/* 판정 요약 줄 (verdictRowsOn 의 row) — 자료 D 만 읽음 (D.att 가 있으면 화면 기억) */
function attRowsOn(row, nm, e, D) {
  const a = D.att ? D.att(e) : evAttitudeOn(e, D), c = D.cfg, has = k => !!D.sig[k];
  const up = (v, lim) => isFinite(lim) ? (isFinite(v) ? (v <= lim ? 'ok' : 'bad') : 'na') : 'na';
  if (e.type === 'to') {
    const L = optNum(c.loPitchMax), Lr = optNum(c.loRollMax);
    if (has('pitch')) row({ ev: nm, e, item: '이륙 순간 피치각', val: a.pitch, U: NaN, unit: '°', lim: isFinite(L) ? `≤ ${L}°` : '-', st: up(a.pitch, L), basis: `꼬리 닿음 여유 (설정) · 이륙~이륙완료 최대 ${degTxt(a.maxPitch.v)}` });
    if (has('roll')) row({ ev: nm, e, item: '이륙 순간 롤각 (절대값)', val: Math.abs(a.roll), U: NaN, unit: '°', lim: isFinite(Lr) ? `≤ ${Lr}°` : '-', st: up(Math.abs(a.roll), Lr), basis: `날개끝 여유 (설정) · 활주~이륙완료 최대 ${degTxt(a.maxRoll.v)}` });
    return;
  }
  const lo = optNum(c.tdPitchMin), hi = optNum(c.tdPitchMax), Rr = optNum(c.tdRollMax), Cr = optNum(c.tdCrabMax);
  if (has('pitch')) {
    const st = !isFinite(a.pitch) || (!isFinite(lo) && !isFinite(hi)) ? 'na' : (isFinite(lo) && a.pitch < lo) || (isFinite(hi) && a.pitch > hi) ? 'bad' : 'ok';
    row({ ev: nm, e, item: '접지 피치각', val: a.pitch, U: NaN, unit: '°', lim: isFinite(lo) || isFinite(hi) ? `${isFinite(lo) ? lo : '-∞'}~${isFinite(hi) ? hi : '∞'}°` : '-', st, basis: '앞바퀴 먼저 닿음(하한) · 꼬리 닿음(상한) (설정)' });
  }
  if (has('roll')) row({ ev: nm, e, item: '접지 롤각 (절대값)', val: Math.abs(a.roll), U: NaN, unit: '°', lim: isFinite(Rr) ? `≤ ${Rr}°` : '-', st: up(Math.abs(a.roll), Rr), basis: `날개끝 여유 (설정) · 접근 기준높이~접지 최대 ${degTxt(a.maxRoll.v)}` });
  if (has('hdg')) row({ ev: nm, e, item: '접지 크랩각 (기수 − 지면 궤적, 절대값)', val: Math.abs(a.crab), U: NaN, unit: '°', lim: isFinite(Cr) ? `≤ ${Cr}°` : '-', st: up(Math.abs(a.crab), Cr),
    basis: isFinite(a.crab) ? `기수 ${degTxt(a.crab)} (오른쪽 +)${isFinite(a.hdgRwy) ? ` · 기수 − 활주로 ${degTxt(a.hdgRwy)} · 궤적 − 활주로 ${degTxt(a.trkRwy)}` : ''}${+c.hdgVar ? ` · 자편각 ${c.hdgVar}° 보정` : ''}` : '지면 궤적 방향을 못 구함 (GS 북·동 성분 또는 위경도 필요)' });
}
/* 이착륙 상세 칸 */
function attSec(e, sec, kv) {
  if (!S.sig.pitch && !S.sig.roll && !S.sig.hdg) return;
  const a = evAttitude(e);
  sec(`자세 (${e.type === 'to' ? '이륙 순간' : '접지 순간'} ${fmtT(a.t)}, °)`);
  if (S.sig.pitch) kv('피치각', degTxt(a.pitch));
  if (S.sig.roll) kv('롤각 (오른쪽 +)', degTxt(a.roll));
  if (S.sig.hdg) kv(`기수 방위${+S.cfg.hdgVar ? ` (자편각 ${S.cfg.hdgVar}° 보정)` : ''}`, isFinite(a.hdg) ? `${f(a.hdg, 1)}°` : '-');
  kv('지면 궤적 방향', isFinite(a.trk) ? `${f(a.trk, 1)}°` : '-');
  if (S.sig.hdg) kv('크랩각 (기수 − 궤적, 오른쪽 +)', degTxt(a.crab));
  if (isFinite(a.rwy)) { kv('활주로 방향', `${f(a.rwy, 1)}°`); if (S.sig.hdg) kv('기수 − 활주로', degTxt(a.hdgRwy)); kv('궤적 − 활주로', degTxt(a.trkRwy)); }
  if (e.type === 'to') { if (S.sig.pitch) kv('이륙~이륙완료 최대 피치각', `${degTxt(a.maxPitch.v)} · ${fmtT(a.maxPitch.t)}`); if (S.sig.roll) kv('활주~이륙완료 최대 롤각', `${degTxt(a.maxRoll.v)} · ${fmtT(a.maxRoll.t)}`); }
  else if (S.sig.roll) kv('접근 기준높이~접지 최대 롤각', `${degTxt(a.maxRoll.v)} · ${fmtT(a.maxRoll.t)}`);
}
function attRec(e) { return attRecOf(evAttitude(e), e); }
function attRecOn(D, e) { return attRecOf(evAttitudeOn(e, D), e); }   // 기록 attitude (v0.73.1: 자료 D 만 읽음)
function attRecOf(a, e) {
  const r = x => isFinite(x) ? +(+x).toFixed(3) : null;
  const o = { pitch: r(a.pitch), roll: r(a.roll), heading: r(a.hdg), track: r(a.trk), crab: r(a.crab), runwayHeading: r(a.rwy), headingMinusRunway: r(a.hdgRwy), trackMinusRunway: r(a.trkRwy), maxRoll: r(a.maxRoll.v) };
  if (e.type === 'to') o.maxPitch = r(a.maxPitch.v);
  return o;
}
/* ---------- ② 한계 초과 ---------- */
const EXC_PH = { 전체: 'all', all: 'all', 공중: 'air', air: 'air', 비행: 'air', 지상: 'ground', ground: 'ground' };
function excKey(tok) {
  const s = String(tok || '').trim(), lo = s.toLowerCase(); if (!s) return '';
  if (FIELD[lo]) return lo;
  const ex = FIELDS.find(fd => fd.label === s); if (ex) return ex.key;
  const part = FIELDS.filter(fd => fd.label.toLowerCase().includes(lo));
  return part.length === 1 ? part[0].key : part.length > 1 ? { many: part.map(fd => fd.label) } : '';
}
/* 설정 글 → [{key, lo, hi, dur, ph, lv, line, err}] */
function excParse(txt = S.cfg.excTable) {
  const out = [];
  String(txt || '').split(/\r?\n/).forEach((ln, n) => {
    const s = ln.replace(/#.*$/, '').trim(); if (!s) return;
    const p = s.split(/[,\t;]/).map(x => x.trim());
    const k0 = excKey(p[0]), key = typeof k0 === 'string' ? k0 : '', lo = optNum(p[1]), hi = optNum(p[2]), dur = Math.max(0, optNum(p[3]) || 0), ph = EXC_PH[p[4] || '전체'], lv = /주의|warn/i.test(p[5] || '') ? 'warn' : 'bad';
    out.push({ key, lo, hi, dur, ph: ph || 'all', lv, line: n + 1, src: s,
      err: !key ? (typeof k0 === 'object' && k0.many ? `항목 "${p[0]}" 이 여러 개와 맞음 (${k0.many.slice(0, 4).join(' · ')}). 더 정확히 쓰거나 키(eas, alt_msl …)로 쓰세요` : `항목 "${
          p[0]}" 을 모름 (열 지정 항목 이름 또는 키)`) : !isFinite(lo) && !isFinite(hi) ? '최소·최대가 모두 비어 있음' : isFinite(lo) && isFinite(hi) && lo > hi ? '최소 > 최대' : p[4] && !ph ? `구간 "${p[4]}" 을 모름 (전체·공중·지상)` : '' });
  });
  return out;
}
function excRunOn(L, grid, st) {   // 한계 한 줄 L 을 공통 시간축 grid 에 적용. st = 지상(1)/공중(0) 상태 (없으면 구간 무시)
  const g = grid, V = g && g.v[L.key], eps = [];
  if (!V) return { n: 0, eps, none: true };
  let a = -1, side = '', pk = NaN;
  const close = i => { if (a < 0) return; const t0 = g.t[a], t1 = g.t[i - 1] + g.dt; if (t1 - t0 >= L.dur - 1e-9) eps.push({ t0, t1, side, peak: pk }); a = -1; };
  for (let i = 0; i < g.N; i++) {
    const y = V[i], inPh = L.ph === 'all' || !st || (L.ph === 'air' ? st[i] === 0 : st[i] === 1);
    const sd = !inPh || !isFinite(y) ? '' : isFinite(L.hi) && y > L.hi ? 'hi' : isFinite(L.lo) && y < L.lo ? 'lo' : '';
    if (sd !== side || !sd) { close(i); if (sd) { a = i; side = sd; pk = y; } else side = ''; continue; }
    if (sd === 'hi' ? y > pk : y < pk) pk = y;
  }
  close(g.N);
  return { n: eps.length, eps };
}
/* 0.96.0 (빠짐 없는 분석): 원본 신호가 있으면 원본 샘플로 판정. 공통 시간축은 긴 비행에서 성기게 줄여(GRID_MAX) 짧은 봉우리를 놓칠 수 있음.
 * 구간(지상/공중)은 가장 가까운 공통 시간축 칸의 상태. 끊김(gap 넘는 샘플 간격)에서 구간을 끊음 (resample 과 같은 기준). 계산 신호 · 레이더 고도 상한으로 비운 신호는 공통 시간축 그대로 */
function excRawOk(s, key, D) { return !!(s && s.n > 1 && !s.derived && !(D.raCut && D.raCut[key])); }
function excRunRaw(L, s, g, st, gap) {
  const T = s.t, V = s.v, n = s.n, eps = [], dt = isFinite(s.mdt) && s.mdt > 0 ? s.mdt : g.dt;
  let a = -1, last = -1, side = '', pk = NaN;
  const close = tEnd => { if (a < 0) return; const t0 = T[a]; if (tEnd - t0 >= L.dur - 1e-9) eps.push({ t0, t1: tEnd, side, peak: pk }); a = -1; side = ''; };
  const phOk = t => { if (L.ph === 'all' || !st) return true; const k = Math.min(g.N - 1, Math.max(0, Math.round((t - g.t[0]) / g.dt))); return L.ph === 'air' ? st[k] === 0 : st[k] === 1; };
  for (let i = 0; i < n; i++) {
    const y = V[i], t = T[i];
    if (a >= 0 && t - T[last] > gap && !(s.deduped && V[last] === y)) close(T[last] + dt);
    const sd = !isFinite(y) || !phOk(t) ? '' : isFinite(L.hi) && y > L.hi ? 'hi' : isFinite(L.lo) && y < L.lo ? 'lo' : '';
    if (sd !== side || !sd) { close(t); if (sd) { a = last = i; side = sd; pk = y; } continue; }
    last = i;
    if (sd === 'hi' ? y > pk : y < pk) pk = y;
  }
  close(n ? T[last] + dt : 0);
  return { n: eps.length, eps, raw: true };
}
function excResultOn(D) {
  if (!D.grid) return [];
  return excParse(D.cfg.excTable || '').map(L => {
    if (L.err) return Object.assign(L, { n: 0, eps: [] });
    const s = D.sig && D.sig[L.key];
    if (!excRawOk(s, L.key, D)) return Object.assign(L, excRunOn(L, D.grid, D.st));
    const gap = D.cfg.maxGap > 0 ? D.cfg.maxGap : Math.max(5 * (s.mdt || 0), 2 * D.grid.dt);
    return Object.assign(L, excRunRaw(L, s, D.grid, D.st, gap));
  });
}
function excResult() { return pipeMemo(S, 'exc', Object.assign(dataOf(), { raCut: S.raCut }), excResultOn); }      // 0.96.0: 레이더 고도 상한으로 비운 신호는 공통 시간축으로
const EXC_PHN = { all: '전체', air: '공중', ground: '지상' };
function excLimTxt(L) { const u = FIELD[L.key] ? FIELD[L.key].unit : ''; return `${isFinite(L.lo) ? L.lo : '-∞'}~${isFinite(L.hi) ? L.hi : '∞'}${u ? ' ' + u : ''}${L.dur ? ` · ${L.dur} s 이상` : ''} · ${EXC_PHN[L.ph]}`; }
/* 판정 요약 줄 */
function excRowsOn(R, D) {
  for (const L of D.exc ? D.exc() : excResultOn(D)) {
    const fd = FIELD[L.key], lab = fd ? fd.label : L.src.split(/[,\t;]/)[0];
    if (L.err) { R.push({ ev: '한계 초과', type: '', idx: -1, item: `${L.line}번째 줄: ${L.src}`, val: null, U: null, unit: '', lim: '-', st: 'hold', basis: `설정 글 오류: ${L.err}` }); continue; }
    if (L.none) { R.push({ ev: '한계 초과', type: '', idx: -1, item: lab, val: null, U: null, unit: '', lim: excLimTxt(L), st: 'na', basis: '이 항목의 열이 지정되지 않음' }); continue; }
    const w = L.eps.reduce((m, x) => !m || Math.abs(x.peak - (x.side === 'hi' ? L.hi : L.lo)) > Math.abs(m.peak - (m.side === 'hi' ? L.hi : L.lo)) ? x : m, null);
    const tot = L.eps.reduce((s, x) => s + x.t1 - x.t0, 0);
    R.push({ ev: '한계 초과', type: '', idx: -1, item: lab, val: L.n ? `${L.n}회 · 최대 ${+(+w.peak).toPrecision(5)}` : '0회', U: null, unit: L.n && fd ? fd.unit : '', lim: excLimTxt(L), st: L.n ? L.lv : 'ok',
      basis: L.n ? `처음 ${fmtT(L.eps[0].t0)} · 가장 크게 넘은 때 ${fmtT(w.t0)}~${fmtT(w.t1)} · 합 ${f(tot, 1)} s${L.n > 1 ? ` · ${L.eps.slice(1, 4).map(x => fmtT(x.t0)).join(', ')}${L.n > 4 ? ' …' : ''}` : ''}` : '설정한 한계 (한계 초과 목록)' });
  }
}
function excRecord() {
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null, R = excResult();
  return R.length ? R.map(L => ({ line: L.line, key: L.key || null, min: r(L.lo), max: r(L.hi), minDur: L.dur, phase: L.ph, level: L.lv, error: L.err || null, count: L.n || 0,
    episodes: (L.eps || []).slice(0, 50).map(x => ({ t0: r(x.t0), t1: r(x.t1), side: x.side, peak: r(x.peak) })) })) : null;
}

/* 판정 기준 하나 비교 · 기준 세트 (0.84.2, verdict.js 에서 옮김 — §35 안 E: usar2.js ↔ verdict.js 서로 부르던 것 끊음) */
function usarOn(c = S.cfg) { return c.critSet !== 'faa'; }
function vdUpper(v, U, lim, rule = S.cfg.accRule) {         // 상한 기준 하나
  if (!isFinite(v)) return 'na';
  if (!(lim > 0)) return 'na';
  const u = rule === 'simple' || !isFinite(U) ? 0 : U;
  return v + u <= lim ? 'ok' : v - u > lim ? 'bad' : 'hold';
}
function vdLower(v, U, lim, rule = S.cfg.accRule) {          // 하한 기준 하나 (vdUpper 와 대칭)
  if (!isFinite(v) || !(lim > 0)) return 'na';
  const u = rule === 'simple' || !isFinite(U) ? 0 : U;
  return v - u >= lim ? 'ok' : v + u < lim ? 'bad' : 'hold';
}
