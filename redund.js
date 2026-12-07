'use strict';
/* ==================== 이중 계통 (#1 · #2 채널) — v0.40 ====================
 * 같은 항목이 계통마다 열로 따로 내려올 때 (ADS1_IAS / ADS2_IAS, EGI 1 Lat / EGI 2 Lat, IAS#1 / IAS#2 …):
 *  1) 짝 찾기: 항목에 지정한 열 이름의 계통 번호만 바꾼 열 (계통 묶음 = 번호 앞 낱말: ADS·EGI·GPS … 없으면 '#')
 *  2) 시간마다 사용 계통 정하기 (계통 묶음마다 설정)
 *     auto  = 선택 신호 열(ADS_SEL 같은 것)이 있으면 그 값, 없으면 #1 을 쓰다가 #1 이 끊긴 동안만 #2
 *     1 / 2 = 그 계통만
 *     sw    = 시각으로 바꿈 "1, 09:15:30=2, 09:40:00=1" (처음 계통, 시각=바꾼 계통 …; 시각 대신 초를 쓰면 자료 시작부터 경과 초)
 *  3) 계산·판정에 쓰는 신호 = 구간마다 고른 계통의 원본 샘플을 이어 붙인 것. 두 계통 원본은 '… #1' '… #2' 신호로 따로 남겨 그래프에서 비교
 *  4) 품질 점검: 두 계통 차이(겹치는 시간), 전환 시각·전환 순간 값 차이, 이착륙 중 전환
 * 설정: S.cfg.redRule (JSON 글: {묶음: {mode, sel: 선택 신호 열 이름, sw: 전환 글}}) · 짝 바꾸기: S.red2 {항목: 열 ref 또는 'none'} (열 지정과 함께 저장) */
const RED_FAM = ['ads', 'adc', 'adiru', 'adu', 'adahrs', 'egi', 'ins', 'irs', 'ahrs', 'gps', 'gnss', 'lrra', 'radalt', 'ra', 'fcc', 'fcs', 'vms', 'mc', 'dl', 'ch', 'chan', 'channel', 'sys', '계통', '채널'];
const RED_FAM_RE = new RegExp(`(^|[^a-z가-힣])(${RED_FAM.join('|')})\\s*[#_\\-. ]?\\s*([1-4])(?![0-9])`, 'i');
const RED_SEL_RE = /(^|[^a-z])(sel|select|selected|selection|active|act|src|source|use|inuse|used)([^a-z]|$)|선택|사용|활성/i;
/* 열 이름의 계통 번호: {no, fam, base} (base = 번호를 # 로 바꾼 이름, 짝 비교용) */
function chanOf(h) {
  h = String(h || '');
  let m = h.match(RED_FAM_RE);
  if (m) { const at = m.index + m[1].length, s = h.slice(at, at + m[0].length - m[1].length);
    return { no: +m[3], fam: m[2].toUpperCase(), base: (h.slice(0, at) + s.replace(/[1-4]$/, '#') + h.slice(at + s.length)).toLowerCase() }; }
  m = h.match(/#\s*([1-4])(?![0-9])/);
  if (m) return { no: +m[1], fam: '#', base: (h.slice(0, m.index) + '#?' + h.slice(m.index + m[0].length)).toLowerCase() };
  return null;
}
/* 짝: {key: {r1, r2, fam, auto}} — r1 = #1 열 ref, r2 = #2 열 ref (지정한 열이 #2 이면 짝이 #1) */
function redPairs() {
  const out = {}, over = S.red2 || {};
  for (const fd of FIELDS) {
    const r = S.map[fd.key], u = r && unref(r); if (!u) continue;
    const c = chanOf(u.h); let other = '';
    if (over[fd.key] === 'none') continue;
    if (over[fd.key] && unref(over[fd.key])) other = over[fd.key];
    else if (c) {
      for (const [fi, F] of S.files.entries()) {
        if (!isRep(F)) continue;
        const h2 = F.headers.find(h => { const d = chanOf(h); return d && d.base === c.base && d.no !== c.no && (c.no === 1 ? d.no === 2 : c.no === 2 ? d.no === 1 : true); });
        if (h2) { other = ref(fi, h2); break; }
      }
    }
    if (!other || other === r) continue;
    const c2 = chanOf(unref(other).h), mine = c ? c.no : 1, theirs = c2 ? c2.no : mine === 1 ? 2 : 1;
    out[fd.key] = { r1: mine <= theirs ? r : other, r2: mine <= theirs ? other : r, fam: (c || c2 || { fam: '#' }).fam, auto: !over[fd.key] };
  }
  return out;
}
function redRules() { try { const o = JSON.parse(S.cfg.redRule || '{}'); return o && typeof o === 'object' ? o : {}; } catch (x) { return {}; } }
function redRule(fam) { const r = redRules()[fam] || {}; return { mode: ['auto', '1', '2', 'sw'].includes(r.mode) ? r.mode : 'auto', sel: String(r.sel || ''), sw: String(r.sw || '') }; }
function setRedRule(fam, k, v) { const o = redRules(); o[fam] = Object.assign(redRule(fam), { [k]: String(v).replace(/[<>&"]/g, '').slice(0, 200) }); S.cfg.redRule = JSON.stringify(o).slice(0, 2000); saveLS('fta.cfg', S.cfg); }
/* 선택 신호 열 후보: 묶음 낱말 + sel/active/선택 … , 계통 번호 없음, 값이 정수 몇 개 */
function redSelCands(fam) {
  const out = [], fw = fam === '#' ? /(^|[^a-z])(ch|chan|channel)([^a-z]|$)|채널|계통/i : new RegExp(`(^|[^a-z가-힣])${fam.toLowerCase()}([^a-z]|$)|${fam}`, 'i');
  for (const [fi, F] of S.files.entries()) {
    if (!isRep(F)) continue;
    F.headers.forEach((h, ci) => {
      if (!fw.test(h) || !RED_SEL_RE.test(h) || chanOf(h)) return;
      const st = typeof colStats === 'function' ? colStats(F.sample || [], ci) : null;
      if (st && st.n && !(st.numeric && st.int && st.distinct <= 4)) return;
      out.push(ref(fi, h));
    });
  }
  return out;
}
function redSelRef(fam) { const R = redRule(fam); if (R.sel) { const r = findRef(R.sel); if (r) return r; } return redSelCands(fam)[0] || ''; }
/* 전환 글 → [{t, ch}] (t 오름차순). 처음 계통은 t = -Infinity */
function parseRedSw(txt, tmin) {
  const out = [];
  for (const tok of String(txt || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)) {
    const m = tok.match(/^([^=]+)=\s*([12])$/);
    if (!m) { if (/^[12]$/.test(tok)) out.push({ t: -Infinity, ch: +tok }); continue; }
    const x = m[1].trim(); let t = NaN;
    if (/:/.test(x)) { const p = x.split(':').map(Number); if (p.length <= 3 && p.every(v => isFinite(v) && v >= 0)) { const base = p.reduce((a, v) => a * 60 + v, 0) - S.cfg.tOffset; t = base + 86400 * Math.ceil((tmin - 60 - base) / 86400); } }
    else if (isFinite(+x)) t = tmin + +x;
    if (isFinite(t)) out.push({ t, ch: +m[2] });
  }
  return out.sort((a, b) => a.t - b.t);
}
/* 사용 계통 구간 [{t0, t1, ch}] 과 출처 글 */
function redSegments(fam, s1, s2, sel) {
  const R = redRule(fam), tmin = Math.min(s1.n ? s1.t[0] : Infinity, s2.n ? s2.t[0] : Infinity), tmax = Math.max(s1.n ? s1.t[s1.n - 1] : -Infinity, s2.n ? s2.t[s2.n - 1] : -Infinity);
  const segs = [], push = (t0, t1, ch) => { if (!(t1 > t0)) return; const L = segs[segs.length - 1]; if (L && L.ch === ch && Math.abs(L.t1 - t0) < 1e-9) L.t1 = t1; else segs.push({ t0, t1, ch }); };
  if (R.mode === '1' || R.mode === '2') { push(tmin, tmax + 1e-9, +R.mode); return { segs, src: `#${R.mode} 고정 (설정)` }; }
  if (R.mode === 'sw') {
    const L = parseRedSw(R.sw, tmin); let ch = L.length && L[0].t === -Infinity ? L[0].ch : 1, t = tmin;
    for (const x of L) { if (x.t === -Infinity) continue; push(t, Math.max(t, x.t), ch); t = Math.max(t, x.t); ch = x.ch; }
    push(t, tmax + 1e-9, ch);
    return { segs, src: `시각 지정 (${R.sw || '#1'})` };
  }
  if (sel && sel.n) {                                         // 선택 신호: 값 1/2 (0/1 이면 0 = #1, 1 = #2)
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < sel.n; i++) { lo = Math.min(lo, sel.v[i]); hi = Math.max(hi, sel.v[i]); }
    const z = lo >= 0 && hi <= 1, chOf = v => z ? (v >= 0.5 ? 2 : 1) : (Math.round(v) === 2 ? 2 : 1);
    let t = tmin, ch = chOf(sel.v[0]);
    for (let i = 1; i < sel.n; i++) { const c = chOf(sel.v[i]); if (c !== ch) { push(t, Math.max(t, sel.t[i]), ch); t = Math.max(t, sel.t[i]); ch = c; } }
    push(t, tmax + 1e-9, ch);
    return { segs, src: `선택 신호 ${sel.col.replace(/^.*?: /, '')}${z ? ' (값 0 = #1, 1 = #2 로 봄 — 확인)' : ' (값 1 = #1, 2 = #2)'}` };
  }
  // 자동: #1 우선, #1 샘플이 끊긴 동안(신호 주기 5배 넘게, 설정 maxGap 이 있으면 그것)만 #2
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * (s1.mdt || 0), 0.05);
  const has2 = (a, b) => { if (!s2.n) return false; const j = lowerBound(s2.t, a); return j < s2.n && s2.t[j] < b; };
  if (!s1.n) { push(tmin, tmax + 1e-9, 2); return { segs, src: '자동 (#1 자료 없음 → #2)' }; }
  if (s1.t[0] > tmin && has2(tmin, s1.t[0])) push(tmin, s1.t[0], 2);
  let t = s1.t[0];
  for (let i = 1; i < s1.n; i++) if (s1.t[i] - s1.t[i - 1] > gap && has2(s1.t[i - 1], s1.t[i])) { push(t, s1.t[i - 1] + 1e-9, 1); push(s1.t[i - 1] + 1e-9, s1.t[i], 2); t = s1.t[i]; }
  push(t, s1.t[s1.n - 1] + 1e-9, 1);
  if (s1.t[s1.n - 1] < tmax && has2(s1.t[s1.n - 1] + 1e-9, tmax + 1e-9)) push(s1.t[s1.n - 1] + 1e-9, tmax + 1e-9, 2);
  return { segs, src: '자동 (선택 신호 없음: #1 우선, #1 이 끊긴 동안 #2)' };
}
/* 구간마다 고른 계통의 원본 샘플을 이어 붙임 */
function redMerge(s1, s2, segs) {
  const T = [], Y = [];
  for (const g of segs) {
    const s = g.ch === 2 ? s2 : s1; if (!s.n) continue;
    for (let j = lowerBound(s.t, g.t0); j < s.n && s.t[j] < g.t1; j++) { T.push(s.t[j]); Y.push(s.v[j]); }
  }
  const Ty = s1.v instanceof Float32Array && s2.v instanceof Float32Array ? Float32Array : Float64Array;
  return { t: Float64Array.from(T), v: Ty.from(Y) };
}
/* 두 계통 차이: #1 샘플 시각에서 #2 를 보간 (각도는 ±180°, 위경도는 m). 허용 = RED_TOL (넘은 시간 합) */
const RED_TOL = { speed: 9.26, len: 15, angle: 2, vspeed: 1, accel: 0.1, temp: 2, latlon: 30 };      // km/h(5 kt) · m(50 ft) · ° · m/s · g · °C · m
function redDiff(key, s1, s2) {
  const fd = FIELD[key] || {}, ang = key === 'hdg' || key === 'wdir', ll = key === 'lat' || key === 'lon';
  const tol = ll ? RED_TOL.latlon : RED_TOL[fd.qty] ?? NaN, gap = Math.max(5 * Math.max(s1.mdt || 0, s2.mdt || 0), 0.05);
  const k = ll ? (key === 'lat' ? 111320 : 111320 * Math.cos((S.sig.lat && S.sig.lat.n ? S.sig.lat.v[0] : 0) * Math.PI / 180)) : 1;
  let n = 0, mx = 0, tMx = NaN, sq = 0, over = 0, lastT = NaN;
  for (let i = 0; i < s1.n; i++) {
    const t = s1.t[i], j = lowerBound(s2.t, t); if (j === 0 || j >= s2.n) continue;
    const t0 = s2.t[j - 1], t1 = s2.t[j]; if (t1 - t0 > gap) continue;
    let y2 = s2.v[j - 1] + (s2.v[j] - s2.v[j - 1]) * (t1 > t0 ? (t - t0) / (t1 - t0) : 0);
    if (ang) { const a = s2.v[j - 1], b = a + ((s2.v[j] - a + 540) % 360 - 180); y2 = a + (b - a) * (t1 > t0 ? (t - t0) / (t1 - t0) : 0); }
    let d = s1.v[i] - y2; if (ang) d = ((d + 540) % 360) - 180; d *= k;
    if (!isFinite(d)) continue;
    n++; sq += d * d; if (Math.abs(d) > Math.abs(mx)) { mx = d; tMx = t; }
    if (isFinite(tol) && Math.abs(d) > tol && isFinite(lastT)) over += Math.min(t - lastT, gap);
    lastT = t;
  }
  return { n, max: mx, tMax: tMx, rms: n ? Math.sqrt(sq / n) : NaN, tol, over, unit: ll ? 'm' : (fd.unit || '') };
}
/* runAnalysis: 계획에 #2(또는 #1) 열과 선택 신호 열을 더함 */
function redPlan(plan, timeIdx) {
  S.redPairs = redPairs(); const fams = new Set();
  for (const [key, P] of Object.entries(S.redPairs)) {
    const mine = plan.find(p => p.key === key); if (!mine) continue;
    const other = S.map[key] === P.r1 ? P.r2 : P.r1, u = unref(other), ch = other === P.r1 ? 1 : 2;
    const fd = FIELD[key];       // #2 열은 그 열의 분해능으로 (v0.44.2)
    plan.push(Object.assign({}, mine, { key: `c${ch}:${key}`, F: u.F, ci: u.ci, tci: timeIdx(u, ''), label: `${mine.label} #${ch}`, conv: fd && typeof fieldConv === 'function' ? fieldConv(fd, other) : mine.conv }));
    fams.add(P.fam);
  }
  for (const fam of fams) {
    const r = redRule(fam).mode === 'auto' ? redSelRef(fam) : ''; const u = r && unref(r); if (!u) continue;
    plan.push({ key: `sel:${fam}`, F: u.F, ci: u.ci, tci: timeIdx(u, ''), kind: 'disc', label: `${fam === '#' ? '' : fam + ' '}사용 계통 선택 신호`, unit: '', conv: null });
  }
}
/* runAnalysis: 신호를 만든 뒤 계통을 골라 합침 */
function applyRedundancy() {
  S.red = {};
  for (const [key, P] of Object.entries(S.redPairs || {})) {
    const main = S.sig[key]; if (!main) continue;
    const chMain = S.map[key] === P.r1 ? 1 : 2, other = S.sig[`c${3 - chMain}:${key}`]; if (!other) continue;
    const s1 = chMain === 1 ? main : other, s2 = chMain === 1 ? other : main, lab = main.label;
    S.sig[`c${chMain}:${key}`] = Object.assign({}, main, { label: `${lab} #${chMain}` });
    const { segs, src } = redSegments(P.fam, s1, s2, S.sig[`sel:${P.fam}`]);
    const M = redMerge(s1, s2, segs), sw = [];
    for (let i = 1; i < segs.length; i++) {
      const t = segs[i].t0, a = segs[i - 1].ch === 2 ? s2 : s1, b = segs[i].ch === 2 ? s2 : s1, ia = lowerBound(a.t, t) - 1, ib = lowerBound(b.t, t);
      sw.push({ t, from: segs[i - 1].ch, to: segs[i].ch, jump: ia >= 0 && ib < b.n ? b.v[ib] - a.v[ia] : NaN });
    }
    const n2 = segs.filter(g => g.ch === 2).reduce((x, g) => x + g.t1 - g.t0, 0);
    S.sig[key] = Object.assign({}, s1, M, { n: M.t.length, label: lab, kind: main.kind, labels: Object.assign({}, s1.labels, s2.labels),
      col: segs.every(g => g.ch === 1) ? s1.col : segs.every(g => g.ch === 2) ? s2.col : `${s1.col} ↔ ${s2.col.replace(/^.*?: /, '')} (사용 계통)`, red: true });
    S.red[key] = { fam: P.fam, col1: s1.col, col2: s2.col, src, segs, sw, t2: n2, auto: P.auto, diff: redDiff(key, s1, s2) };
  }
}
/* 품질 점검 줄 (computeQuality 의 add) */
function redQuality(add) {
  for (const [key, R] of Object.entries(S.red || {})) {
    const lab = (FIELD[key] && FIELD[key].label) || key, d = R.diff, u = d.unit ? ' ' + d.unit : '';
    const used = R.segs.every(g => g.ch === 1) ? '#1 만' : R.segs.every(g => g.ch === 2) ? '#2 만' : `#1·#2 (전환 ${R.sw.length}회, #2 ${fmtDur(R.t2)})`;
    add('이중 계통', lab, used, '정상', `${R.src}. #1 = ${R.col1.replace(/^.*?: /, '')}, #2 = ${R.col2.replace(/^.*?: /, '')}${R.sw.length ? '. 전환: ' + R.sw.map(x => `${fmtT(x.t)} #${x.from}→#${x.to}${isFinite(x.jump) ? ` (값 차 ${f(x.jump, 2)}${u})` : ''}`).join(', ') : ''}`);
    if (d.n) add('계통 간 차이', lab, `최대 ${f(Math.abs(d.max), 2)}${u} · RMS ${f(d.rms, 2)}${u}`, isFinite(d.tol) && d.over > 1 ? '주의' : '정상',
      `두 계통이 같이 나온 ${d.n.toLocaleString()}개 샘플 비교 (#1 − #2, 최대는 ${fmtT(d.tMax)})${isFinite(d.tol) ? `. 허용 ${d.tol}${u} 넘은 시간 ${f(d.over, 1)} s${d.over > 1 ? ' — 한쪽 계통 이상 또는 보정 차이 확인' : ''}` : ''}`);
    if (S.ev) for (const e of [...S.ev.TO, ...S.ev.LD]) {
      const a = e.type === 'to' ? e.pts.R : e.pts.A || e.pts.D, b = e.type === 'to' ? e.pts.C || e.pts.L : e.pts.E;
      const hit = a && b && R.sw.filter(x => x.t >= a.t && x.t <= b.t);
      if (hit && hit.length) add('이착륙 중 계통 전환', lab, `${e.type === 'to' ? '이륙' : '착륙'} #${e.k}`, '주의', `${hit.map(x => `${fmtT(x.t)} #${x.from}→#${x.to}`).join(', ')} — 이 구간 결과는 두 계통 값이 섞임. 전환 순간 값 차를 확인하세요.`);
    }
  }
}
function redRecord() {
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null;
  return Object.keys(S.red || {}).length ? Object.fromEntries(Object.entries(S.red).map(([k, R]) => [k, { family: R.fam, ch1: R.col1, ch2: R.col2, source: R.src,
    segments: R.segs.map(g => ({ t0: r(g.t0), t1: r(g.t1), ch: g.ch })), switches: R.sw.map(x => ({ t: r(x.t), clock: fmtClock(x.t), from: x.from, to: x.to, jump: r(x.jump) })),
    diff: { n: R.diff.n, max: r(R.diff.max), rms: r(R.diff.rms), tol: r(R.diff.tol), overSec: r(R.diff.over) } }])) : null;
}
/* 자료 탭 "이중 계통" 칸 */
function renderRed() {
  const box = $('#redBox'); if (!box) return;
  const P = S.files.length ? redPairs() : {}, keys = FIELDS.filter(fd => S.map[fd.key] && unref(S.map[fd.key]) && (P[fd.key] || chanOf(unref(S.map[fd.key]).h) || (S.red2 && S.red2[fd.key])));
  if (!keys.length) { box.innerHTML = '<div class="hint">계통 번호가 붙은 열(ADS1·ADS2, EGI 1·EGI 2, IAS#1·IAS#2 …)이 없습니다. 짝이 있으면 여기 나옵니다.</div>'; return; }
  const name = r => { const u = unref(r); return u ? (S.files.filter(isRep).length > 1 ? `${groupName(u.F)}: ` : '') + u.h : ''; };
  const fams = [...new Set(Object.values(P).map(x => x.fam))];
  const rows = keys.map(fd => { const x = P[fd.key], cur = S.red2 && S.red2[fd.key];
    return `<tr><td>${esc(fd.label)}</td><td>${x ? esc(name(x.r1)) : esc(name(S.map[fd.key]))}</td><td><select data-red2="${fd.key}"><option value="">${x && x.auto ? '(자동) ' + esc(name(x.r2)) : '(자동: 짝 없음)'}</option><option value="none"${cur === 'none' ? ' selected' : ''}>(이중 계통 아님)</option>${headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td><td>${x ? esc(x.fam) : '-'}</td>
      <td class="muted">${S.red && S.red[fd.key] ? esc(S.red[fd.key].segs.every(g => g.ch === 1) ? '#1 만' : S.red[fd.key].segs.every(g => g.ch === 2) ? '#2 만' : `전환 ${S.red[fd.key].sw.length}회`) : ''}</td></tr>`; }).join('');
  const famRows = fams.map(fam => { const R = redRule(fam), sel = redSelRef(fam);
    return `<tr><td><b>${esc(fam)}</b></td><td><select data-redmode="${esc(fam)}">${[['auto', '자동 (선택 신호 → 없으면 #1 우선, 끊기면 #2)'], ['1', '#1 만'], ['2', '#2 만'], ['sw', '시각으로 바꿈']].map(([v, n]) => `<option value="${v}"${R.mode === v ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><select data-redsel="${esc(fam)}"><option value="">${sel && !R.sel ? '(자동) ' + esc(name(sel)) : '(없음)'}</option>${headerOptions(R.sel ? findRef(R.sel) : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td>
      <td><input type="text" data-redsw="${esc(fam)}" value="${esc(R.sw)}" placeholder="1, 09:15:30=2, 09:40:00=1" style="width:220px"${R.mode === 'sw' ? '' : ' disabled'}></td></tr>`; }).join('');
  box.innerHTML = `<table><tr><th>항목</th><th>#1 열</th><th>#2 열</th><th>묶음</th><th>지난 분석</th></tr>${rows}</table>
    ${fams.length ? `<table style="margin-top:6px"><tr><th>묶음</th><th>사용 계통</th><th>선택 신호 열 (값 1/2, 0/1)</th><th>시각 지정 (처음 계통, 시각=계통 …)</th></tr>${famRows}</table>` : ''}
    <div class="hint">계산·판정에는 시간마다 고른 계통의 값을 씁니다. 두 계통 원본은 "… #1" "… #2" 신호로 그래프에서 같이 볼 수 있고, 품질 탭에 계통 간 차이·전환 시각이 나옵니다. 바꾼 뒤 [분석].</div>`;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.red2 !== undefined) { S.red2 = S.red2 || {}; if (t.value) S.red2[t.dataset.red2] = t.value; else delete S.red2[t.dataset.red2]; if (typeof readMapping === 'function' && S.files.length) readMapping(); renderRed(); return; }
  if (t.dataset.redmode !== undefined) { setRedRule(t.dataset.redmode, 'mode', t.value); renderRed(); return; }
  if (t.dataset.redsel !== undefined) { const u = unref(t.value); setRedRule(t.dataset.redsel, 'sel', u ? u.h : ''); renderRed(); return; }
  if (t.dataset.redsw !== undefined) { setRedRule(t.dataset.redsw, 'sw', t.value); }
});
