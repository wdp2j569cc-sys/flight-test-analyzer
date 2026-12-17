'use strict';
/* 2. 시간 그래프 탭 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 2. 시간 그래프 ---------- */
/* ---- 시간 그래프 시간 구간 · 조종방식 구간 (v0.31) ---- */
function parseTimeIn(str, ref) {        // fmtT 의 거꾸로: "09:12:30(.5)" 시각 · "+00:05:00" 경과 · "300" / "300 s" 초(경과). 못 읽으면 NaN
  const g = S.grid; let x = String(str ?? '').trim().replace(/\s*(s|초)$/i, ''); if (!x || !g) return NaN;
  const plus = x[0] === '+'; if (plus) x = x.slice(1);
  if (!/:/.test(x)) { const v = +x; return isFinite(v) ? S.t0 + v : NaN; }
  const p = x.split(':').map(Number); if (p.length > 3 || p.some(v => !isFinite(v) || v < 0)) return NaN;
  const sec = p.reduce((a, v) => a * 60 + v, 0);
  if (plus || S.cfg.timeDisp !== 'clock') return S.t0 + sec;
  const base = sec - S.cfg.tOffset, lo = (ref ?? g.t[0]) - 60;         // 하루 넘는 자료: 기준 시각 뒤 첫 같은 시각
  return base + 86400 * Math.ceil((lo - base) / 86400);
}
function tsRangeIn() {
  const g = S.grid; if (!g || !$('#tsT0')) return;
  const r = S.view || [g.t[0], g.t[g.N - 1]];
  $('#tsT0').value = fmtT(r[0]); $('#tsT1').value = fmtT(r[1]);
}
/* 0.90.5 (사용자): 구간 고르기 = 체계모드 · 조종방식 체크 + 그 조합에 맞는 구간 목록 (한 카드).
 * 목록: 고른 조합 전체 · 조종방식별(고른 체계모드 안) · 구간 하나씩(체계모드 · 조종방식이 그대로인 시간). 값 'all' · 'm:방식' · 'r:번호' */
function tsSegRuns() {
  const g = S.grid, G = tsModeGrid(); if (!g || !G || (!G.m && !G.s)) return [];
  const fm = S.modes && G.m && S.tsModeSel ? new Set(S.tsModeSel) : null, fs = sysModeStats() && G.s && S.tsSysSel ? new Set(S.tsSysSel) : null;
  const out = []; let cur = null;
  for (let i = 0; i < g.N; i++) {
    const m = G.m ? G.m[i] : null, y = G.s ? G.s[i] : null, ok = (!fm || fm.has(m)) && (!fs || fs.has(y));
    if (ok && cur && cur.m === m && cur.y === y && cur.e === i - 1) { cur.e = i; continue; }
    if (cur) out.push(cur); cur = ok ? { s: i, e: i, m, y } : null;
  }
  if (cur) out.push(cur);
  return out.filter(r => r.e > r.s);
}
const tsRunName = (r, sys = true) => [sys && r.y != null && S.sig.sysmode ? sysModeName(r.y) : '', r.m != null && S.modes ? modeName(r.m) : ''].filter(Boolean).join(' · ');
function tsSegOptions() {
  const el = $('#tsSeg'); if (!el) return;
  if ((!S.modes && !S.sig.sysmode) || !S.grid) { el.innerHTML = '<option value="">조종방식 · 체계모드 열 없음</option>'; el.disabled = true; return; }
  el.disabled = false;
  const g = S.grid, R = tsSegRuns(), prev = el.value, old = S._tsRuns || []; S._tsRuns = R;
  if (!R.length) { el.innerHTML = '<option value="">고른 조합에 맞는 구간 없음</option>'; return; }
  const dur = r => (r.e - r.s + 1) * g.dt, tot = R.reduce((a, r) => a + dur(r), 0);
  const byMode = S.modes ? S.modes.values.map(v => { const ss = R.filter(r => r.m === v); return ss.length ? `<option value="m:${v}">■ ${esc(modeName(v))}: 모든 구간 (${ss.length}개, ${hms(ss.reduce((a, r) => a + dur(r), 0), 0)})</option>` : ''; }).join('') : '';
  const one = R.slice(0, 500).map((r, i) => `<option value="r:${i}" data-m="${r.m ?? ''}" data-y="${r.y ?? ''}">${esc(tsRunName(r))} · ${fmtT(g.t[r.s])}~${fmtT(g.t[r.e])} (${hms(dur(r), 0)})</option>`).join('');
  el.innerHTML = '<option value="">구간을 고르면 그 시간으로</option>' + `<option value="all">고른 조합 전체: 처음~끝 (${R.length}개 구간, ${hms(tot, 0)})</option>`
    + (byMode ? '<optgroup label="조종방식별 (처음~끝)">' + byMode + '</optgroup>' : '') + '<optgroup label="구간 하나씩' + (R.length > 500 ? ' (처음 500개)' : '') + '">' + one + '</optgroup>';
  if (/^r:/.test(prev)) { const p = old[+prev.slice(2)], j = p ? R.findIndex(r => r.s === p.s && r.e === p.e) : -1; el.value = j >= 0 && j < 500 ? 'r:' + j : ''; }      // 다시 만들면 번호가 바뀌므로 같은 시간 구간으로
  else if ([...el.options].some(o => o.value === prev)) el.value = prev;
}
function tsPickSeg(val) {
  const g = S.grid, R = S._tsRuns || []; if (!g || !val) return;
  if (val === 'all') { tsZoomSel(); return; }
  const [kind, x] = val.split(':'); const ss = kind === 'm' ? R.filter(r => r.m === +x) : R[+x] ? [R[+x]] : [];
  if (!ss.length) return;
  const only = $('#tsSegOnly').checked, r0 = ss[0];
  if (only && S.modes && r0.m != null) { S.tsModeSel = [r0.m]; for (const c of $$('[data-tsm]')) c.checked = +c.dataset.tsm === r0.m; }
  if (only && kind === 'r' && r0.y != null && sysModeStats()) { S.tsSysSel = [r0.y]; for (const c of $$('[data-tss]')) c.checked = +c.dataset.tss === r0.y; }
  const t0 = g.t[ss[0].s], t1 = g.t[ss[ss.length - 1].e] + g.dt, pad = Math.max(2, (t1 - t0) * 0.02);
  $('#tsRangeMsg').textContent = `${tsRunName(r0, kind === 'r')} ${ss.length}개 구간 · ${fmtT(t0)}~${fmtT(t1)}` + (only ? ' · 고른 방식 자료만 표시' : '');
  setView([Math.max(g.t[0], t0 - pad), Math.min(g.t[g.N - 1], t1 + pad)]);
}
function tsApplyRange() {
  const g = S.grid; if (!g) return;
  const a = $('#tsT0').value.trim() ? parseTimeIn($('#tsT0').value) : g.t[0];
  let b = $('#tsT1').value.trim() ? parseTimeIn($('#tsT1').value, a) : g.t[g.N - 1];
  if (!isFinite(a) || !isFinite(b)) { $('#tsRangeMsg').textContent = '시간을 읽지 못했습니다. 예: 09:12:30 · +00:05:00 · 300'; return; }
  if (b <= a) { $('#tsRangeMsg').textContent = '끝이 시작보다 뒤여야 합니다.'; return; }
  const r = [Math.max(g.t[0], a), Math.min(g.t[g.N - 1], b)];
  if (r[1] - r[0] <= 0.2) { $('#tsRangeMsg').textContent = '자료 시간 밖입니다 (' + fmtT(g.t[0]) + '~' + fmtT(g.t[g.N - 1]) + ').'; return; }
  $('#tsRangeMsg').textContent = '';
  setView(r);
}
function renderTsControls() {
  const q = ($('#tsFilter') && $('#tsFilter').value || '').trim().toLowerCase();
  const pOpts = k => Array.from({ length: PANEL_MAX }, (_, i) => `<option${panelOf(k) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('');
  const aOpts = k => AX_LIST.map(a => `<option value="${a}"${axisOf(k) === a ? ' selected' : ''}>${AX_NAME[a]}</option>`).join('');
  $('#tsSignals').innerHTML = `<table class="ptab"><tr><th></th><th>신호</th><th title="같은 칸 = 한 그래프(위에서부터 칸 번호 순)">칸</th><th title="좌1·좌2·좌3 = 왼쪽 세로축, 우1·우2·우3 = 오른쪽 세로축. 같은 칸·같은 축은 한 눈금에 겹침">축</th></tr>` +
    Object.entries(S.sig).filter(([k, s]) => !q || s.label.toLowerCase().includes(q) || (s.col || '').toLowerCase().includes(q)).map(([k, s]) => `<tr><td><input type="checkbox" data-ts="${esc(k)}"${S.tsSel.includes(k) ? ' checked' : ''}></td>
      <td title="${esc(s.col)} · ${f(s.hz, 2)} Hz">${esc(s.label)} <span class="muted">${f(s.hz, s.hz < 10 ? 1 : 0)}Hz</span></td>
      <td><select data-panel="${esc(k)}">${pOpts(k)}</select></td><td><select data-axis="${esc(k)}">${aOpts(k)}</select></td></tr>`).join('') + '</table>';
  tsModeFilterHtml();
  $('#tsTpl').innerHTML = Object.keys(TS_TEMPLATES).map(n => `<button class="btn sub" data-tpl="${n}">${n}</button>`).join('');
  $('#tsXBot').value = S.cfg.timeDisp; $('#tsXTop').value = S.xTop;
  tsSegOptions(); tsRangeIn();
}
/* 시간 그래프 고른 신호(S.tsSel) · 보여 줄 구간(S.tsRange)은 이 파일의 함수로만 바꿈 (v0.82.13) */
function tsSelSet(keys) { S.tsSel = keys.filter(k => S.sig[k]); if (!S.tsSel.length) S.tsSel = Object.keys(S.sig).slice(0, 4); }
function tsSelReset() { S.tsSel = null; }
function tsModeSelAll() { S.tsModeSel = S.modes ? S.modes.values.slice() : null; S.tsSysSel = sysModeStats() ? sysModeStats().values.slice() : null; }      // 조종방식 · 체계모드 고르기: 모두
/* 0.88.0 (사용자): 체계모드 → 조종방식 순서로 골라 그 구간 자료만 보기. 예) 임무 → 노브 · 점항법 · 자동임무.
 * 공통 시간축 칸마다 [조종방식, 체계모드] 를 한 번 구해 두고(자료가 바뀌면 다시), 고른 조합의 시간 · 처음~끝을 셈 */
const TS_MG = new WeakMap();      // 0.94.6: 공통 시간축(S.grid)에 칸을 더하지 않음
function tsModeGrid() {
  const g = S.grid; if (!g) return null;
  if (TS_MG.has(g)) return TS_MG.get(g);
  const v = { m: S.sig.mode ? modeAtTimes(g.t, 'mode') : null, s: S.sig.sysmode ? modeAtTimes(g.t, 'sysmode') : null }; TS_MG.set(g, v); return v;
}
function tsKeepMask() {      // 고른 체계모드 · 조종방식에 드는 공통 시간축 칸 (모두 고르면 null)
  const g = S.grid, G = tsModeGrid(); if (!g || !G) return null;
  const M = S.modes, Y = sysModeStats();
  const fm = M && G.m && S.tsModeSel && S.tsModeSel.length < M.values.length ? new Set(S.tsModeSel) : null;
  const fs = Y && G.s && S.tsSysSel && S.tsSysSel.length < Y.values.length ? new Set(S.tsSysSel) : null;
  if (!fm && !fs) return null;
  const k = new Uint8Array(g.N);
  for (let i = 0; i < g.N; i++) k[i] = (!fm || fm.has(G.m[i])) && (!fs || fs.has(G.s[i])) ? 1 : 0;
  return k;
}
function tsModeFilterHtml() {
  const g = S.grid, G = tsModeGrid(), Y = sysModeStats(), M = S.modes, el = $('#tsModes'), es = $('#tsSys'); if (!el) return;
  if (Y && !S.tsSysSel) S.tsSysSel = Y.values.slice();
  if (es) es.innerHTML = Y ? Y.values.map(v => `<label class="chk"><input type="checkbox" data-tss="${v}"${S.tsSysSel.includes(v) ? ' checked' : ''}> ` +
    `<span class="sw" style="background:${sysColor(v)}"></span>${esc(sysModeName(v))} <span class="muted">${hms(Y.stat[v].tot, 0)}</span></label>`).join('')
    : '<span class="muted">체계모드 열 없음</span>';
  if (!M) { el.innerHTML = '<span class="muted">조종방식 열 없음</span>'; return; }
  // 고른 체계모드 안에서 각 조종방식이 쓰인 시간 (0 이면 흐리게)
  const fs = Y && S.tsSysSel ? new Set(S.tsSysSel) : null, dur = {};
  if (g && G && G.m) for (let i = 0; i < g.N; i++) if (!fs || !G.s || fs.has(G.s[i])) dur[G.m[i]] = (dur[G.m[i]] || 0) + g.dt;
  el.innerHTML = M.values.map(v => `<label class="chk"${dur[v] ? '' : ' style="opacity:.45"'}><input type="checkbox" data-tsm="${v}"${S.tsModeSel.includes(v) ? ' checked' : ''}> ` +
    `<span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))} <span class="muted">${dur[v] ? hms(dur[v], 0) : '없음'}</span></label>`).join('');
}
function tsSysChanged() {      // 체계모드를 바꾸면: 그 안에서 쓰인 조종방식만 체크
  S.tsSysSel = $$('[data-tss]').filter(x => x.checked).map(x => +x.dataset.tss);
  const g = S.grid, G = tsModeGrid(), fs = new Set(S.tsSysSel), used = new Set();
  if (S.modes && g && G && G.m && G.s) { for (let i = 0; i < g.N; i++) if (fs.has(G.s[i])) used.add(G.m[i]); S.tsModeSel = S.modes.values.filter(v => used.has(v)); }
  tsModeFilterHtml(); renderTs();
}
function tsZoomSel() {         // 고른 조합이 처음 ~ 끝으로 나오는 시간으로 확대
  const g = S.grid; if (!g) return;
  const k = tsKeepMask();
  if (!k) { $('#tsRangeMsg').textContent = ''; setView(null); return; }
  let a = -1, b = -1, n = 0; for (let i = 0; i < g.N; i++) if (k[i]) { if (a < 0) a = i; b = i; n++; }
  if (a < 0) { $('#tsRangeMsg').textContent = '고른 체계모드 · 조종방식 조합의 자료가 없습니다.'; return; }
  const t0 = g.t[a], t1 = g.t[b] + g.dt, pad = Math.max(2, (t1 - t0) * 0.02);
  $('#tsRangeMsg').textContent = `고른 조합 ${hms(n * g.dt, 0)} · ${fmtT(t0)}~${fmtT(t1)}`;
  setView([Math.max(g.t[0], t0 - pad), Math.min(g.t[g.N - 1], t1 + pad)]);
}
function tsRangeSet(r) { S.tsRange = r; }
// 0.90.1 (설계 2026-12-15 분석 빠르게): 주의 항목 → 그 구간 시간 그래프 (앞뒤 30 s, 관련 신호 더함)
function goTsRange(t0, t1, keys = []) {
  if (!isFinite(t0) || !isFinite(t1)) return;
  tsSelSet([...new Set([...(S.tsSel || []), ...keys])]); tsRangeSet([t0 - 30, t1 + 30]); showTab('ts');
}
// 신호 찾기 칸: 체크된 신호는 남기고, 목록에서 체크를 뗀 신호는 뺌
function tsFilterInput() {
  const box = k => $(`[data-ts="${CSS.escape(k)}"]`);
  S.tsSel = S.tsSel.concat($$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts)).filter((k, i, a) => a.indexOf(k) === i && (!box(k) || box(k).checked));
  renderTsControls();
}
function applyTsTemplate(n) {
  const T = TS_TEMPLATES[n]; if (!T) return;
  tsSelSet(T.sel);
  viewSet('panels', Object.assign({}, T.panels)); viewSet('axes', Object.assign({}, T.axes));
  renderTsControls(); renderTs();
}
function renderTs() {
  if (!S.tsRange && S.view) S.tsRange = S.view;
  S.tsSel = $$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts).concat(S.tsSel.filter(k => S.sig[k] && !$(`[data-ts="${CSS.escape(k)}"]`)));
  if (S.modes) S.tsModeSel = $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm);
  if (sysModeStats() && $$('[data-tss]').length) S.tsSysSel = $$('[data-tss]').filter(x => x.checked).map(x => +x.dataset.tss);
  tsSegOptions();      // 0.90.5: 구간 목록은 고른 체계모드 · 조종방식을 따라감
  const src = $('input[name=tsSrc]:checked').value;
  const keep = tsKeepMask(), g = S.grid;
  const series = S.tsSel.filter(k => S.sig[k]).map(k => {
    const s = sigSeries(k, src, null);
    s.panel = panelOf(k); s.axis = axisOf(k);
    if (k.startsWith('e:')) cmdErrBand(s);      // 0.94.0 명령 오차 칸: 허용 띠
    if (keep) {      // 0.88.0: 체계모드 · 조종방식 둘 다 맞는 시각만 (공통 시간축 칸으로 찾음)
      const t0 = g.t[0], dt = g.dt;
      s.Y = Float64Array.from(s.Y, (y, i) => { const j = Math.round((s.T[i] - t0) / dt); return j >= 0 && j < g.N && keep[j] ? y : NaN; });
    }
    return s;
  });
  stackPlot($('#tsPlot'), series, { bands: false,      /* 0.88.0 (사용자): 배경 채움은 개요만 */ events: $('#tsEvents').checked ? eventMarks() : [], range: S.tsRange, hint: $('#tsHint'),
    modeColor: $('#tsModeColor').checked, cursorEl: $('#tsCursor'), xTop: S.xTop });
  // 그래프 바로 위 칸별 왼쪽·오른쪽 세로축 편집기 (v0.27) — 고르면 바로 다시 그림, 보던 시간 구간은 그대로
  const colOf = Object.fromEntries(series.map(x => [x.key, x.color]));
  layoutAxisEd($('#tsAxEd'), { keys: () => S.tsSel, pa: k => [panelOf(k), axisOf(k)],
    set: (k, p, a) => { if (!S.tsSel.includes(k)) S.tsSel.push(k); viewPut('panels', k, Math.min(PANEL_MAX, p)); viewPut('axes', k, a); },
    del: k => { S.tsSel = S.tsSel.filter(x => x !== k); } }, () => { S.tsRange = shownRange($('#tsPlot')); renderTsControls(); renderTs(); }, k => colOf[k]);
  { const np = new Set(S.tsSel.map(panelOf)).size, sm = $('#tsAxSum'); if (sm) sm.textContent = `${np}칸 · 신호 ${S.tsSel.length}개`; }      // v0.56: 접은 편집 칸 요약
  renderTsStats(series, S.tsRange); renderTsSummary(S.tsRange);
  S.tsRange = null;
}
