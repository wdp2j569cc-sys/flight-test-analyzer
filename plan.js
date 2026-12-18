// @ts-check
'use strict';
/* 시험 계획 대비 실적 · 비행 범위 (v0.79.0)
 * 시험 계획 = CSV 글 (설정 testPlan). 첫 줄 = 머리 (이름으로 찾음), 줄마다 시험점 하나:
 *   시험점(id) · 고도(m) · 속도(km/h) · 시간(s, 비우면 planMinDur) · 고도허용(m, 비우면 planAltTol) · 속도허용(km/h, 비우면 planSpdTol) · 조종방식(값, 비우면 무관)
 * 실적: 공중(D.st = 0)에서 |고도 − 계획| ≤ 고도허용 · |속도 − 계획| ≤ 속도허용 (조종방식이 있으면 그 값) 인 칸이
 *   이어진 가장 긴 구간 ≥ 시간 → '완료', 0 보다 길지만 모자람 → '부족', 없음 → '미실시' (가장 가까이 간 시각 · 차이를 같이 보임).
 * 고도 = 해발/기압 고도(alt_msl) → 없으면 WGS84 고도(alt_wgs). 속도 = 설정 planSpd (auto = EAS → CAS → TAS).
 * 계산만 (전역 S · 화면 없음). D = {grid, cfg, st}. MATLAB: matlab/fta_plan.m 이 같은 식. */

/** @type {[string, RegExp][]} */
const PLAN_COLS = [          // [키, 머리 이름 정규식] — 허용 칸을 먼저 봄 (고도허용 ⊃ 고도)
  ['altTol', /(고도|alt).*(허용|tol|±)|^(dh|tol_?alt|alt_?tol)$/i],
  ['spdTol', /(속도|spd|speed).*(허용|tol|±)|^(dv|tol_?spd|spd_?tol)$/i],
  ['id', /^(id|no|tp|point|시험점|번호|이름|name)/i],
  ['alt', /고도|^alt|^h(_|$)|height/i],
  ['spd', /속도|^spd|speed|^eas|^cas|^tas|^v(_|$)/i],
  ['dur', /시간|^dur|^hold|^time|^t(_|$)/i],
  ['mode', /조종|^mode/i],
];

/* CSV 글 → { pts, errs }. 쉼표 · 탭 · 세미콜론 구분, # 으로 시작하는 줄은 설명 */
function planParse(text) {
  const lines = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  const out = { pts: [], errs: [] };
  if (!lines.length) return out;
  const sp = s => s.split(/[,\t;]/).map(x => x.trim());
  const head = sp(lines[0]), col = {};
  head.forEach((h, j) => { const m = PLAN_COLS.find(([k, re]) => col[k] === undefined && re.test(h)); if (m) col[m[0]] = j; });
  if (col.alt === undefined || col.spd === undefined) { out.errs.push('머리 줄에 고도 · 속도 칸이 없습니다 (예: 시험점,고도,속도,시간,고도허용,속도허용,조종방식)'); return out; }
  const num = s => { const x = s === undefined || s === '' ? NaN : +s; return isFinite(x) ? x : NaN; };
  for (let r = 1; r < lines.length && out.pts.length < 500; r++) {
    const c = sp(lines[r]), at = k => col[k] === undefined ? undefined : c[col[k]];
    const p = { id: String(at('id') ?? '').replace(/[<>&"]/g, '').slice(0, 40) || `P${out.pts.length + 1}`,
      alt: num(at('alt')), spd: num(at('spd')), dur: num(at('dur')), altTol: num(at('altTol')), spdTol: num(at('spdTol')), mode: num(at('mode')) };
    if (!isFinite(p.alt) || !isFinite(p.spd)) { out.errs.push(`${r + 1}번째 줄: 고도 · 속도가 숫자가 아님`); continue; }
    out.pts.push(p);
  }
  return out;
}

/* 고도 · 속도 신호 키 (없으면 null) */
function planSigs(g, c) {
  const h = g.v.alt_msl ? 'alt_msl' : g.v.alt_wgs ? 'alt_wgs' : null;
  const want = c.planSpd && c.planSpd !== 'auto' ? [c.planSpd] : ['eas', 'cas', 'tas'];
  return { h, v: want.find(k => g.v[k]) || null };
}

/** @param {FtaData} D */
function planOn(D) {
  const g = D.grid, c = D.cfg; if (!g) return null;
  const P = planParse(c.testPlan); if (!P.pts.length && !P.errs.length) return null;
  const sg = planSigs(g, c), H = sg.h && g.v[sg.h], V = sg.v && g.v[sg.v], M = g.v.mode, dt = g.dt, N = g.N;
  const air = i => !D.st || D.st[i] === 0;
  const rows = P.pts.map(p => {
    const tH = isFinite(p.altTol) ? p.altTol : c.planAltTol, tV = isFinite(p.spdTol) ? p.spdTol : c.planSpdTol, need = isFinite(p.dur) ? p.dur : c.planMinDur;
    const r = { id: p.id, alt: p.alt, spd: p.spd, altTol: tH, spdTol: tV, dur: need, mode: p.mode, status: '미실시', best: null, total: 0, near: null };
    if (!H || !V) { r.status = '신호 없음'; return r; }
    let s0 = -1, nearK = Infinity, nearI = -1;
    const close = e => {
      const d = (e - s0 + 1) * dt; r.total += d;
      if (!r.best || d > r.best.dur + 1e-9) {
        let sh = 0, sv = 0, n = 0; for (let i = s0; i <= e; i++) { sh += H[i]; sv += V[i]; n++; }
        r.best = { s: s0, e, t0: g.t[s0], t1: g.t[e] + dt, dur: d, alt: sh / n, spd: sv / n };
      }
      s0 = -1;
    };
    for (let i = 0; i < N; i++) {
      const h = H[i], v = V[i];
      const okM = !isFinite(p.mode) || (M && M[i] === p.mode);
      const can = air(i) && isFinite(h) && isFinite(v) && okM;
      if (can) { const k = Math.max(Math.abs(h - p.alt) / Math.max(tH, 1e-9), Math.abs(v - p.spd) / Math.max(tV, 1e-9)); if (k < nearK) { nearK = k; nearI = i; } }
      const inBox = can && Math.abs(h - p.alt) <= tH && Math.abs(v - p.spd) <= tV;
      if (inBox) { if (s0 < 0) s0 = i; } else if (s0 >= 0) close(i - 1);
    }
    if (s0 >= 0) close(N - 1);
    if (nearI >= 0) r.near = { t: g.t[nearI], k: nearK, dAlt: H[nearI] - p.alt, dSpd: V[nearI] - p.spd };
    r.status = r.best && r.best.dur >= need - 1e-9 ? '완료' : r.best ? '부족' : '미실시';
    return r;
  });
  const cnt = s => rows.filter(r => r.status === s).length;
  return { hSig: sg.h, vSig: sg.v, rows, errs: P.errs, done: cnt('완료'), short: cnt('부족'), none: cnt('미실시') + cnt('신호 없음') };
}

/* 분석 기록 칸 results.plan (v0.79.0). 계획이 없으면 null */
function planRecOn(D) {
  const P = planOn(D); if (!P) return null;
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null;
  return { altSignal: P.hSig, spdSignal: P.vSig, done: P.done, short: P.short, none: P.none, errors: P.errs,
    points: P.rows.map(x => ({ id: x.id, alt: r(x.alt), spd: r(x.spd), altTol: r(x.altTol), spdTol: r(x.spdTol), dur: r(x.dur), mode: r(x.mode), status: x.status,
      t0: x.best ? r(x.best.t0) : null, t1: x.best ? r(x.best.t1) : null, best: x.best ? r(x.best.dur) : 0, altMean: x.best ? r(x.best.alt) : null, spdMean: x.best ? r(x.best.spd) : null,
      total: r(x.total), nearT: x.near ? r(x.near.t) : null, nearK: x.near ? r(x.near.k) : null })) };
}
