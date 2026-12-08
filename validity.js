'use strict';
/* ==================== 유효 비트 · 값 고정 감지 — v0.41 ====================
 * ① 유효 비트: 신호 열과 같은 파일에 있는 VALID·VLD·SSM·FLAG·STATUS·유효 같은 낱말이 든 열을 찾아
 *    (ADS1_EAS_KMH ← ADS1_EAS_VALID · ADS1_VALID · ADS1_SSM …: 유효 낱말을 뺀 나머지 낱말이 모두 신호 열 이름에 있어야 함, 많이 겹친 것 우선)
 *    그 값이 '유효 값'(기본 1, SSM 이면 3 = Normal Operation)이 아닌 동안의 샘플을 계산에서 뺌 (설정 valAct = 'mark' 이면 표시만)
 *    안전장치: 비트가 95 % 넘게 무효면 유효 값 설정이 반대일 수 있어 적용하지 않고 경고
 * ② 값 고정: 움직이는 동안(GS·대기속도 > 30 km/h) 연속 신호가 frzSec 초 넘게 같은 값이면 '값 고정' (기본 표시만, frzAct = 'drop' 이면 첫 샘플 뒤를 뺌)
 *    움직이는 동안 샘플 절반 넘게 값이 바뀌는 '살아 있는' 신호만 봄 (거친 분해능·매끈한 값은 정상으로도 오래 같은 값)
 * 뺀 구간은 공백이 되므로 이중 계통 자동 모드는 그동안 #2 를 씀 (redund.js 보다 먼저 적용)
 * 설정: S.cfg.valAct · valOk (JSON {유효 비트 열 이름: "1,3"}) · frzSec · frzAct · 열 지정: S.val2 {항목: 열 ref 또는 'none'} (열 지정과 함께 저장) */
const VB_WORD = /^(is)?(valid(ity)?|vld|vldt|ssm|flags?|flg|ok|good|health(y)?|status|stat)$/i;
const VB_KO = /(유효성?|상태)$/;
const VB_UNIT = new Set(['kmh', 'kph', 'kt', 'kts', 'knot', 'knots', 'm', 'ft', 'deg', 'rad', 'mps', 'fps', 'fpm', 'g', 'c', 'degc', 'pct', 's', 'sec', 'hz', 'kg', 'lb', 'v', 'a', 'rpm']);
const vbTok = h => String(h || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/[^A-Za-z0-9가-힣#]+/).filter(Boolean).map(s => s.toLowerCase());
/* 열 이름이 유효 비트 열이면 나머지 낱말 목록, 아니면 null */
function vbRest(h) {
  const T = vbTok(h); let hit = false; const rest = [];
  for (const t of T) {
    if (VB_WORD.test(t)) { hit = true; continue; }
    const m = t.match(VB_KO); if (m) { hit = true; const x = t.slice(0, m.index); if (x) rest.push(x); continue; }
    rest.push(t);
  }
  return hit && rest.length ? rest : null;
}
/* 신호 열 ref → 유효 비트 열 ref (자동). 같은 파일 묶음 안, 값이 정수 몇 개 */
function vbFind(r) {
  const u = unref(r); if (!u || vbRest(u.h)) return '';
  const T = new Set(vbTok(u.h).filter(t => !VB_UNIT.has(t))), mapped = new Set(Object.values(S.map));
  let best = '', score = 0;
  u.F.headers.forEach((h, ci) => {
    if (ci === u.ci) return;
    const R = vbRest(h); if (!R || !R.every(t => T.has(t)) || R.length <= score) return;
    const r2 = ref(S.files.indexOf(u.F), h); if (mapped.has(r2)) return;
    const st = typeof colStats === 'function' ? colStats(u.F.sample || [], ci) : null;
    if (st && st.n && !(st.numeric && st.int && st.distinct <= 8)) return;
    best = r2; score = R.length;
  });
  return best;
}
function vbOkMap() { try { const o = JSON.parse(S.cfg.valOk || '{}'); return o && typeof o === 'object' ? o : {}; } catch (x) { return {}; } }
/* 유효 값 글: "1" · "1,3" (기본: 이름에 SSM → 3, 그 밖 1) */
function vbOkTxt(h) { const o = vbOkMap(); return o[h] != null && String(o[h]).trim() ? String(o[h]) : /ssm/i.test(h) ? '3' : '1'; }
function vbOkSet(h) { const s = new Set(vbOkTxt(h).split(/[,;\s]+/).map(Number).filter(isFinite)); return s.size ? s : new Set([1]); }
function setVbOk(h, v) { const o = vbOkMap(); v = String(v).replace(/[^0-9.,;\s\-]/g, '').trim().slice(0, 40); if (v) o[h] = v; else delete o[h]; S.cfg.valOk = JSON.stringify(o).slice(0, 2000); saveLS('fta.cfg', S.cfg); }
/* 항목(또는 c1:·c2: 계통 신호) → 유효 비트 열 ref */
function vbRefOf(key, colRef) {
  const o = (S.val2 || {})[key];
  if (o === 'none') return '';
  if (o && unref(o)) return o;
  return vbFind(colRef);
}
const vbKey = h => { const b = 'v:' + (String(h).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'bit'), used = Object.values(S.vbCols || {}); let k = b, n = 2; while (used.includes(k)) k = `${b}_${n++}`; return k; };
/* runAnalysis: 계획에 유효 비트 열을 더함 (redPlan 다음) */
function vbPlan(plan, timeIdx) {
  S.vbOf = {}; S.vbCols = {};
  const added = new Set();
  for (const p of plan.slice()) {
    const base = p.key.replace(/^c[12]:/, '');
    if (!FIELD[base] || p.key.startsWith('sel:')) continue;
    const col = ref(S.files.indexOf(p.F), p.F.headers[p.ci]), vr = vbRefOf(p.key, col), u = vr && unref(vr); if (!u) continue;
    const vk = S.vbCols[u.h] || (S.vbCols[u.h] = vbKey(u.h));
    S.vbOf[p.key] = { vk, h: u.h };
    if (added.has(vk)) continue; added.add(vk);
    plan.push({ key: vk, F: u.F, ci: u.ci, tci: timeIdx(u, ''), kind: 'disc', label: `유효 비트 ${u.h}`, unit: '', conv: null });
  }
}
/* 유효 비트가 무효인 구간 [{t0, t1}] (비트 샘플 기준) */
function vbSegs(V, ok) {
  const out = []; let a = NaN;
  for (let i = 0; i < V.n; i++) {
    const bad = !ok.has(V.v[i]);
    if (bad && !isFinite(a)) a = V.t[i];
    else if (!bad && isFinite(a)) { out.push({ t0: a, t1: V.t[i] }); a = NaN; }
  }
  if (isFinite(a)) out.push({ t0: a, t1: V.t[V.n - 1] + (V.mdt || 0) });
  return out;
}
const sigKeep = (s, keep) => { const T = [], Y = []; for (let i = 0; i < s.n; i++) if (keep(i)) { T.push(s.t[i]); Y.push(s.v[i]); } const Ty = s.v instanceof Float32Array ? Float32Array : Float64Array; return { t: Float64Array.from(T), v: Ty.from(Y), n: T.length }; };
/* runAnalysis: 신호를 만든 뒤 (이중 계통 합치기 전) 유효 비트 · 값 고정 적용 */
/* 레이더 고도계 측정 상한 (v0.49): raMax(기본 610 m = 2000 ft) 넘는 값은 참값이 아니므로 분석 자료에서 뺌 (#1 · #2 열도).
 * 뺀 곳은 공백 — 공통 시간축에서도 그 구간은 보간하지 않고 비움(raGridMask). 0 = 끔 */
const isRaKey = k => k.replace(/^c[12]:/, '') === 'radalt';
function applyRaMax() {
  S.raCut = {}; const lim = +S.cfg.raMax; if (!(lim > 0)) return;
  for (const key of Object.keys(S.sig)) {
    if (!isRaKey(key)) continue;
    const s = S.sig[key], cut = new Uint8Array(s.n); let n = 0;
    for (let i = 0; i < s.n; i++) if (s.v[i] > lim) { cut[i] = 1; n++; }
    if (!n) continue;
    const segs = []; let a = -1;
    for (let i = 0; i <= s.n; i++) { if (i < s.n && cut[i]) { if (a < 0) a = i; continue; } if (a >= 0) { segs.push({ t0: s.t[a], t1: s.t[i - 1], i0: a, i1: i - 1 }); a = -1; } }
    S.raCut[key] = { lim, dropped: n, total: s.n, segs, sec: segs.reduce((x, g) => x + (g.t1 - g.t0), 0), col: s.col };
    S.sig[key] = Object.assign({}, s, sigKeep(s, i => !cut[i]), { raCut: true });
  }
}
function raGridMask() {
  const g = S.grid; if (!g || !S.raCut) return;
  for (const [key, R] of Object.entries(S.raCut)) {
    const A = g.v[key]; if (!A) continue; let n = 0;
    for (const sg of R.segs) {        // 뺀 구간 (앞뒤 반 간격 포함) 은 보간하지 않고 비움
      const a = Math.max(0, Math.ceil((sg.t0 - g.t[0]) / g.dt - 0.5)), b = Math.min(g.N - 1, Math.floor((sg.t1 - g.t[0]) / g.dt + 0.5));
      for (let i = a; i <= b; i++) if (!isNaN(A[i])) { A[i] = NaN; n++; }
    }
    for (let i = 0; i < g.N; i++) if (A[i] > R.lim) { A[i] = NaN; n++; }
    R.gridNaN = n;
  }
}
function applyValidity() {
  applyRaMax();
  S.vb = {}; S.frz = {};
  const drop = S.cfg.valAct !== 'mark';
  for (const [key, o] of Object.entries(S.vbOf || {})) {
    const s = S.sig[key], V = S.sig[o.vk]; if (!s) continue;
    const R = S.vb[key] = { h: o.h, ok: [...vbOkSet(o.h)], act: drop ? 'drop' : 'mark', applied: false, segs: [], sec: 0, dropped: 0, vals: [], col: s.col };
    if (!V || !V.n) { R.none = true; continue; }
    const vals = new Set(); for (let i = 0; i < V.n && vals.size < 9; i++) vals.add(V.v[i]); R.vals = [...vals].sort((a, b) => a - b);
    const ok = vbOkSet(o.h); let badN = 0; for (let i = 0; i < V.n; i++) if (!ok.has(V.v[i])) badN++;
    R.segs = vbSegs(V, ok); R.sec = R.segs.reduce((x, g) => x + g.t1 - g.t0, 0);
    if (badN > 0.95 * V.n) { R.flip = true; continue; }          // 거의 모두 무효 → 유효 값 설정이 반대일 수 있음 (적용 안 함)
    if (!R.segs.length) continue;
    const isBad = t => { const j = lowerBound(V.t, t + 1e-9) - 1; return j >= 0 && !ok.has(V.v[j]); };
    let nBad = 0; for (let i = 0; i < s.n; i++) if (isBad(s.t[i])) nBad++;
    R.dropped = nBad;
    if (drop && nBad) { S.sig[key] = Object.assign({}, s, sigKeep(s, i => !isBad(s.t[i])), { vbCut: true }); R.applied = true; }
  }
  if (S.cfg.frzSec > 0) for (const key of Object.keys(S.sig)) {
    const base = key.replace(/^c[12]:/, ''); if (!FRZ_KEYS.has(base)) continue;
    const runs = frzScan(key); if (!runs.length) continue;
    const s = S.sig[key], R = S.frz[key] = { runs, sec: runs.reduce((x, g) => x + g.t1 - g.t0, 0), act: S.cfg.frzAct === 'drop' ? 'drop' : 'mark', dropped: 0, col: s.col };
    if (R.act === 'drop') {
      const cut = new Uint8Array(s.n); for (const g of runs) for (let i = g.i0 + 1; i <= g.i1; i++) cut[i] = 1;
      R.dropped = cut.reduce((a, x) => a + x, 0); S.sig[key] = Object.assign({}, s, sigKeep(s, i => !cut[i]), { frzCut: true });
    }
  }
}
/* 값 고정을 보는 신호 (움직이는 동안 변해야 하는 연속 값) */
const FRZ_KEYS = new Set(['alt_msl', 'alt_wgs', 'eas', 'cas', 'tas', 'mach', 'gs', 'gs_n', 'gs_e', 'lat', 'lon', 'radalt', 'aoa', 'aos', 'pitch', 'roll', 'hdg', 'vs', 'nz']);
const FRZ_MOVE = 30;                                                   // km/h — 이보다 빠를 때만 값 고정으로 봄
function frzMoving(key, t) {
  const self = key.replace(/^c[12]:/, '');
  for (const k of ['gs', 'eas', 'cas', 'tas']) { if (k === self) continue; const v = sigAt(k, t); if (isFinite(v)) return Math.abs(v) > FRZ_MOVE; }
  const v = sigAt(key, t); return /^(gs|eas|cas|tas)$/.test(self) ? Math.abs(v) > FRZ_MOVE : true;
}
/* 같은 값이 frzSec 넘게 이어진 구간 [{t0, t1, v, i0, i1}] */
function frzScan(key) {
  const s = S.sig[key], lim = S.cfg.frzSec, out = []; if (!s || s.kind !== 'cont' || s.n < 2) return out;
  const gapT = Math.max(5 * (s.mdt || 0), 0.5), self = key.replace(/^c[12]:/, '');
  { // 살아 있는 신호만: 움직이는 동안 샘플 절반 넘게 값이 바뀌어야 함 (거친 분해능·매끈한 계산값은 멈춤과 구별할 수 없어 보지 않음)
    const st = Math.max(1, Math.floor(s.n / 5000)); let m = 0, ch = 0;
    for (let i = st; i < s.n; i += st) { if (!frzMoving(key, s.t[i])) continue; m++; if (s.v[i] !== s.v[i - 1]) ch++; }
    if (!m || ch < 0.5 * m) return out;
  }
  let i0 = 0;
  const close = i1 => {
    if (i1 <= i0) return; const t0 = s.t[i0], t1 = s.t[i1], v = s.v[i0];
    if (t1 - t0 < lim || !isFinite(v)) return;
    if (self === 'radalt' && v > 750) return;                          // 레이더 고도 측정 범위 밖은 보통 한 값으로 멈춤
    if (!frzMoving(key, (t0 + t1) / 2)) return;
    out.push({ t0, t1, v, i0, i1 });
  };
  for (let i = 1; i < s.n; i++) {
    if (s.v[i] === s.v[i0] && (s.deduped || s.t[i] - s.t[i - 1] <= gapT)) continue;
    close(i - 1); i0 = i;
  }
  close(s.n - 1);
  return out;
}
/* 이착륙 구간 [a, b] (redQuality 와 같은 정의) */
function vbEvWins() {
  const W = []; if (!S.ev) return W;
  for (const e of [...S.ev.TO, ...S.ev.LD]) {
    const a = e.type === 'to' ? e.pts.R : e.pts.A || e.pts.D, b = e.type === 'to' ? e.pts.C || e.pts.L : e.pts.E;
    if (a && b) W.push({ nm: `${e.type === 'to' ? '이륙' : '착륙'} #${e.k}`, a: a.t, b: b.t });
  }
  return W;
}
const vbLab = key => { const b = key.replace(/^c([12]):/, ''), fd = FIELD[b]; return (fd ? fd.label : b) + (key !== b ? ` #${key[1]}` : ''); };
const vbSegTxt = (L, n = 4) => L.slice(0, n).map(g => `${fmtT(g.t0)}~${fmtT(g.t1)}`).join(', ') + (L.length > n ? ` 외 ${L.length - n}곳` : '');
/* 품질 점검 줄 */
function vbQuality(add) {
  const W = vbEvWins(), inEv = segs => W.map(w => ({ w, s: segs.filter(g => g.t1 >= w.a && g.t0 <= w.b) })).filter(x => x.s.length);
  for (const [key, R] of Object.entries(S.raCut || {}))
    add('레이더 고도 측정 상한', vbLab(key), `${R.lim} m 초과 ${fmtDur(R.sec)} (${R.segs.length}곳)`, '정상',
      `${R.lim} m 넘는 레이더 고도는 참값이 아니어서 샘플 ${R.dropped.toLocaleString()}개(전체의 ${(100 * R.dropped / R.total).toFixed(1)} %)를 분석 자료에서 뺌 — 그 시간은 공백 (설정 '레이더 고도계 측정 상한')`);
  for (const [key, R] of Object.entries(S.vb || {})) {
    const lab = vbLab(key), okT = R.ok.join('·');
    if (R.none) { add('유효 비트', lab, '비트 값 없음', '주의', `${R.h} 열에서 값을 읽지 못해 적용하지 않았습니다.`); continue; }
    if (R.flip) { add('유효 비트', lab, '거의 모두 무효 — 적용 안 함', '경고', `${R.h} 값(${R.vals.join(', ')})이 유효 값 ${okT} 와 95 % 넘게 다릅니다. 유효 값이 반대(예: 0 = 정상)일 수 있어 적용하지 않았습니다. 자료 탭 '유효 비트' 칸에서 유효 값을 확인하세요.`); continue; }
    add('유효 비트', lab, R.segs.length ? `무효 ${fmtDur(R.sec)} (${R.segs.length}곳)` : '모두 유효', R.segs.length ? '주의' : '정상',
      `${R.h} (유효 값 ${okT}, 자료 값 ${R.vals.join(', ')})${R.segs.length ? `. 무효: ${vbSegTxt(R.segs)} — ${R.applied ? `샘플 ${R.dropped.toLocaleString()}개를 계산에서 뺌` : R.act === 'mark' ? '표시만 함 (계산에 그대로 씀)' : '그 시간 샘플 없음'}` : ''}`);
    for (const x of inEv(R.segs)) add('이착륙 중 무효', lab, x.w.nm, '경고', `${vbSegTxt(x.s)} 동안 ${R.h} 무효${R.applied ? ' — 이 구간 결과는 무효 샘플을 뺀 값(공백 잇기·이중 계통 #2)으로 계산' : ' — 계산에는 그대로 씀'}. 결과를 확인하세요.`);
  }
  for (const [key, R] of Object.entries(S.frz || {})) {
    const lab = vbLab(key);
    add('값 고정', lab, `${R.runs.length}곳 · ${fmtDur(R.sec)}`, '주의', `움직이는 동안 ${S.cfg.frzSec} s 넘게 같은 값: ${R.runs.slice(0, 4).map(g => `${fmtT(g.t0)}~${fmtT(g.t1)} (${+(+g.v).toPrecision(6)})`).join(', ')}${R.runs.length > 4 ? ` 외 ${R.runs.length - 4}곳` : ''} — ${R.act === 'drop' ? `첫 샘플 뒤 ${R.dropped.toLocaleString()}개를 계산에서 뺌` : '표시만 함 (센서 멈춤·자료 갱신 끊김 의심, 설정에서 빼기로 바꿀 수 있음)'}`);
    for (const x of inEv(R.runs)) add('이착륙 중 값 고정', lab, x.w.nm, '경고', `${vbSegTxt(x.s)} 동안 값이 멈춤. 이 구간 결과를 확인하세요.`);
  }
}
function vbRecord() {
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null, seg = L => L.slice(0, 50).map(g => ({ t0: r(g.t0), t1: r(g.t1), ...(g.v != null ? { v: r(g.v) } : {}) }));
  const V = Object.entries(S.vb || {}), Z = Object.entries(S.frz || {}), RA = Object.entries(S.raCut || {});
  if (!V.length && !Z.length && !RA.length) return null;
  return { validAct: S.cfg.valAct, frozenSec: S.cfg.frzSec, frozenAct: S.cfg.frzAct,
    radaltMax: RA.length ? Object.fromEntries(RA.map(([k, R]) => [k, { limit: R.lim, dropped: R.dropped, sec: r(R.sec), segs: seg(R.segs) }])) : null,
    valid: Object.fromEntries(V.map(([k, R]) => [k, { col: R.h, ok: R.ok, values: R.vals, applied: R.applied, skipped: R.flip ? 'mostly-invalid' : R.none ? 'no-data' : null, invalidSec: r(R.sec), dropped: R.dropped, segments: seg(R.segs) }])),
    frozen: Object.fromEntries(Z.map(([k, R]) => [k, { sec: r(R.sec), n: R.runs.length, dropped: R.dropped, runs: seg(R.runs) }])) };
}
/* 자료 탭 "유효 비트 · 값 고정" 칸 */
function renderVb() {
  const box = $('#vbBox'); if (!box) return;
  if (!S.files.length) { box.innerHTML = ''; return; }
  const name = r => { const u = unref(r); return u ? (S.files.filter(isRep).length > 1 ? `${groupName(u.F)}: ` : '') + u.h : ''; };
  const P = typeof redPairs === 'function' ? redPairs() : {}, items = [];
  for (const fd of FIELDS) {
    const r = S.map[fd.key]; if (!r || !unref(r)) continue;
    items.push([fd.key, r]);
    if (P[fd.key]) items.push([`c${S.map[fd.key] === P[fd.key].r1 ? 2 : 1}:${fd.key}`, S.map[fd.key] === P[fd.key].r1 ? P[fd.key].r2 : P[fd.key].r1]);
  }
  const rows = [], rest = [];
  for (const [key, r] of items) {
    const cur = (S.val2 || {})[key], auto = vbFind(r), vr = cur && cur !== 'none' ? cur : cur === 'none' ? '' : auto;
    if (!vr && cur !== 'none') { rest.push([key, r]); continue; }
    const vu = vr && unref(vr), last = S.vb && S.vb[key];
    rows.push(`<tr><td>${esc(vbLab(key))}</td><td>${esc(name(r))}</td><td><select data-vb2="${esc(key)}"><option value="">${auto ? '(자동) ' + esc(name(auto)) : '(자동: 없음)'}</option><option value="none"${cur === 'none' ? ' selected' : ''}>(유효 비트 안 씀)</option>${headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td>
      <td>${vu ? `<input type="text" data-vbok="${esc(vu.h)}" value="${esc(vbOkTxt(vu.h))}" style="width:60px">` : '-'}</td>
      <td class="muted">${last ? esc(last.flip ? '적용 안 함 (거의 모두 무효)' : last.segs.length ? `무효 ${fmtDur(last.sec)}` : '모두 유효') : ''}</td></tr>`);
  }
  const add = rest.length ? `<div style="margin-top:6px">다른 항목에 지정: <select id="vbAddKey">${rest.map(([k]) => `<option value="${esc(k)}">${esc(vbLab(k))}</option>`).join('')}</select>
    <select id="vbAddCol">${headerOptions('', '(유효 비트 열 고르기)')}</select></div>` : '';
  box.innerHTML = (rows.length ? `<table><tr><th>항목</th><th>신호 열</th><th>유효 비트 열</th><th>유효 값</th><th>지난 분석</th></tr>${rows.join('')}</table>`
    : '<div class="hint">VALID · VLD · SSM · FLAG · STATUS · 유효 같은 낱말이 든 열이 신호 열과 짝으로 보이지 않습니다 (예: ADS1_EAS ↔ ADS1_EAS_VALID 또는 ADS1_VALID).</div>') + add;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.vb2 !== undefined) { S.val2 = S.val2 || {}; if (t.value) S.val2[t.dataset.vb2] = t.value; else delete S.val2[t.dataset.vb2]; if (typeof readMapping === 'function' && S.files.length) readMapping(); renderVb(); return; }
  if (t.dataset.vbok !== undefined) { setVbOk(t.dataset.vbok, t.value); return; }
  if (t.id === 'vbAddCol' && t.value) { S.val2 = S.val2 || {}; S.val2[$('#vbAddKey').value] = t.value; if (typeof readMapping === 'function') readMapping(); renderVb(); }
});
