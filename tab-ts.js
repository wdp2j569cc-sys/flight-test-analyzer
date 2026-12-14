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
function tsSegOptions() {
  const el = $('#tsSeg'); if (!el) return;
  if (!S.modes || !S.grid) { el.innerHTML = '<option value="">조종방식 열 없음</option>'; el.disabled = true; return; }
  el.disabled = false;
  const g = S.grid, segs = S.modes.segs;
  const byMode = S.modes.values.map(v => { const ss = segs.filter(sg => sg.val === v); return `<option value="m:${v}">■ ${esc(modeName(v))}: 모든 구간 (${ss.length}개, ${hms(ss.reduce((a, sg) => a + sg.dur, 0), 0)})</option>`; }).join('');
  const one = segs.slice(0, 500).map((sg, i) => `<option value="s:${i}">${esc(modeName(sg.val))} · ${fmtT(g.t[sg.s])}~${fmtT(g.t[sg.e])} (${hms(sg.dur, 0)})</option>`).join('');
  el.innerHTML = '<option value="">방식이나 구간을 고르면 그 시간으로</option><optgroup label="방식별 (처음~끝)">' + byMode + '</optgroup><optgroup label="구간 하나씩' + (segs.length > 500 ? ' (처음 500개)' : '') + '">' + one + '</optgroup>';
}
function tsPickSeg(val) {
  const g = S.grid; if (!g || !S.modes || !val) return;
  const [kind, x] = val.split(':'); let ss, v;
  if (kind === 'm') { v = +x; ss = S.modes.segs.filter(sg => sg.val === v); } else { const sg = S.modes.segs[+x]; if (!sg) return; v = sg.val; ss = [sg]; }
  if (!ss.length) return;
  const t0 = g.t[ss[0].s], t1 = g.t[ss[ss.length - 1].e] + g.dt, pad = Math.max(2, (t1 - t0) * 0.02);
  if ($('#tsSegOnly').checked) { S.tsModeSel = [v]; for (const c of $$('[data-tsm]')) c.checked = +c.dataset.tsm === v; }
  $('#tsRangeMsg').textContent = `${modeName(v)} ${ss.length}개 구간 · ${fmtT(t0)}~${fmtT(t1)}` + ($('#tsSegOnly').checked ? ' · 조종방식 필터 = 이 방식만' : '');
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
  const pOpts = k => Array.from({ length: 16 }, (_, i) => `<option${panelOf(k) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('');
  const aOpts = k => AX_LIST.map(a => `<option value="${a}"${axisOf(k) === a ? ' selected' : ''}>${AX_NAME[a]}</option>`).join('');
  $('#tsSignals').innerHTML = `<table class="ptab"><tr><th></th><th>신호</th><th title="같은 칸 = 한 그래프(위에서부터 칸 번호 순)">칸</th><th title="좌1·좌2·좌3 = 왼쪽 세로축, 우1·우2·우3 = 오른쪽 세로축. 같은 칸·같은 축은 한 눈금에 겹침">축</th></tr>` +
    Object.entries(S.sig).filter(([k, s]) => !q || s.label.toLowerCase().includes(q) || (s.col || '').toLowerCase().includes(q)).map(([k, s]) => `<tr><td><input type="checkbox" data-ts="${esc(k)}"${S.tsSel.includes(k) ? ' checked' : ''}></td>
      <td title="${esc(s.col)} · ${f(s.hz, 2)} Hz">${esc(s.label)} <span class="muted">${f(s.hz, s.hz < 10 ? 1 : 0)}Hz</span></td>
      <td><select data-panel="${esc(k)}">${pOpts(k)}</select></td><td><select data-axis="${esc(k)}">${aOpts(k)}</select></td></tr>`).join('') + '</table>';
  $('#tsModes').innerHTML = S.modes ? S.modes.values.map(v =>
    `<label class="chk"><input type="checkbox" data-tsm="${v}"${S.tsModeSel.includes(v) ? ' checked' : ''}> <span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</label>`).join('')
    : '<span class="muted">조종방식 열 없음</span>';
  $('#tsTpl').innerHTML = Object.keys(TS_TEMPLATES).map(n => `<button class="btn sub" data-tpl="${n}">${n}</button>`).join('');
  $('#tsXBot').value = S.cfg.timeDisp; $('#tsXTop').value = S.xTop;
  tsSegOptions(); tsRangeIn();
}
/* 시간 그래프 고른 신호(S.tsSel) · 보여 줄 구간(S.tsRange)은 이 파일의 함수로만 바꿈 (v0.82.13) */
function tsSelSet(keys) { S.tsSel = keys.filter(k => S.sig[k]); if (!S.tsSel.length) S.tsSel = Object.keys(S.sig).slice(0, 4); }
function tsSelReset() { S.tsSel = null; }
function tsModeSelAll() { S.tsModeSel = S.modes ? S.modes.values.slice() : null; }      // 조종방식 고르기: 모두
function tsRangeSet(r) { S.tsRange = r; }
// 신호 찾기 칸: 체크된 신호는 남기고, 목록에서 체크를 뗀 신호는 뺌
function tsFilterInput() {
  const box = k => $(`[data-ts="${CSS.escape(k)}"]`);
  S.tsSel = S.tsSel.concat($$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts)).filter((k, i, a) => a.indexOf(k) === i && (!box(k) || box(k).checked));
  renderTsControls();
}
function applyTsTemplate(n) {
  const T = TS_TEMPLATES[n]; if (!T) return;
  tsSelSet(T.sel);
  S.panels = Object.assign({}, T.panels); S.axes = Object.assign({}, T.axes);
  saveLS('fta.panels2', S.panels); saveLS('fta.axes', S.axes);
  renderTsControls(); renderTs();
}
function renderTs() {
  if (!S.tsRange && S.view) S.tsRange = S.view;
  S.tsSel = $$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts).concat(S.tsSel.filter(k => S.sig[k] && !$(`[data-ts="${CSS.escape(k)}"]`)));
  if (S.modes) S.tsModeSel = $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm);
  const src = $('input[name=tsSrc]:checked').value;
  const filt = S.modes && S.tsModeSel.length < S.modes.values.length;
  const series = S.tsSel.filter(k => S.sig[k]).map(k => {
    const s = sigSeries(k, src, null);
    s.panel = panelOf(k); s.axis = axisOf(k);
    if (filt) {
      const md = modeAtTimes(s.T), keep = new Set(S.tsModeSel);
      s.Y = Float64Array.from(s.Y, (y, i) => keep.has(md[i]) ? y : NaN);
    }
    return s;
  });
  stackPlot($('#tsPlot'), series, { bands: $('#tsBands').checked, events: $('#tsEvents').checked ? eventMarks() : [], range: S.tsRange, hint: $('#tsHint'),
    modeColor: $('#tsModeColor').checked, cursorEl: $('#tsCursor'), xTop: S.xTop });
  // 그래프 바로 위 칸별 왼쪽·오른쪽 세로축 편집기 (v0.27) — 고르면 바로 다시 그림, 보던 시간 구간은 그대로
  const colOf = Object.fromEntries(series.map(x => [x.key, x.color]));
  layoutAxisEd($('#tsAxEd'), { keys: () => S.tsSel, pa: k => [panelOf(k), axisOf(k)],
    set: (k, p, a) => { if (!S.tsSel.includes(k)) S.tsSel.push(k); S.panels[k] = Math.min(16, p); S.axes[k] = a; saveLS('fta.panels2', S.panels); saveLS('fta.axes', S.axes); },
    del: k => { S.tsSel = S.tsSel.filter(x => x !== k); } }, () => { S.tsRange = shownRange($('#tsPlot')); renderTsControls(); renderTs(); }, k => colOf[k]);
  { const np = new Set(S.tsSel.map(panelOf)).size, sm = $('#tsAxSum'); if (sm) sm.textContent = `${np}칸 · 신호 ${S.tsSel.length}개`; }      // v0.56: 접은 편집 칸 요약
  renderTsStats(series, S.tsRange);
  S.tsRange = null;
}
