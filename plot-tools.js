'use strict';
/* 그래프 위 도구 (0.94.4, plot.js 에서 떼어 냄): 도구줄 · 그림 저장 · 값 표시 글(데이터 레이블) · 범례 자리 · 데이터 커서. index.html 에서 plot.js 다음에 읽음 */
/* ---------- 그래프 공통: 그림 저장(PNG·SVG) · 데이터 레이블(점을 누르면 값 표시, 엑셀처럼) ---------- */
const PLOT_NAMES = { tsPlot: 'timeseries', trkPlot: 'track', trk3d: 'track3d', trkProf: 'altitude_profile', xyPlot: 'xy', evtTrk: 'event_map', evtProf: 'event_path_height', evtWind: 'event_wind',
  evtTs: 'event_timeseries', modeGantt: 'mode_timeline' };
S.clickMode = 'label';                 // 'label' = 값 표시, 'cursor' = 커서 A·B (시간 그래프)
const imgName = div => `${base()}_${PLOT_NAMES[div.id] || div.id}`;
function plotConfig(div) {
  return { responsive: true, displaylogo: false, scrollZoom: !div._is3d, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'toImage'],   // 그림 저장은 도구줄(PNG·SVG·발표용, 글자 크기 통일)
    toImageButtonOptions: { format: 'png', filename: imgName(div), scale: 2 }, edits: { annotationTail: true } };
}
function ensureToolbar(div, cursor = false) {
  if (div._tb) return;
  const tb = document.createElement('div'); tb.className = 'ptool';
  const isMap = ['trkPlot', 'ovMap', 'evtTrk'].includes(div.id);
  tb.innerHTML = `<button class="btn sub" data-copy title="흰 바탕 그림을 클립보드로 복사 (PowerPoint·한글에 바로 붙여넣기)">복사</button>` +
    `<select data-pres title="흰 바탕·큰 글자·슬라이드 크기로 저장 (2배 해상도)"><option value="">발표용 PNG…</option>${Object.entries(PRES_SIZES).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>` +
    `<button class="btn sub" data-img="png" title="화면 그대로 고해상도 그림(2배), 글자는 설정한 크기 하나로">PNG</button><button class="btn sub" data-img="svg" title="확대해도 깨지지 않는 그림(보고서·한글·파워포인트)">SVG</button>` +
    (isMap ? `<button class="btn sub" data-getmap title="지금 보이는 범위의 위성지도를 받아 바탕에 깝니다 (인터넷 또는 내부 지도 서버)">이 범위 지도 받기</button>` : '') +
    `<button class="btn sub" data-lbclear>값 표시 지우기</button>` +
    `<button class="btn sub" data-redraw title="이 탭의 그림을 모두 비우고 처음부터 다시 그립니다 (선이 빠졌거나 그림이 이상할 때)">↻ 다시 그리기</button>` +
    (cursor
        ? `<span class="cm">그래프 클릭: <label><input type="radio" name="cm_${div.id}" value="label"${S.clickMode === 'label' ? ' checked' : ''}> 값 표시</label> <label><input type="radio" name="cm_${div.id}" value="cursor"${S.clickMode === 'cursor' ? ' checked' : ''}> 커서 A·B·C… (여러 점 비교)</label></span>`
        : '') +
    `<span class="hint" title="점을 누르면 그 값이 옆에 표시됩니다. 같은 점이나 글상자를 다시 누르면 지워지고, 글상자는 끌어서 옮길 수 있습니다.">ⓘ 점을 누르면 값 표시</span>`;
  div.parentNode.insertBefore(tb, div); div._tb = tb;
  tb.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.img) saveFigFile(div, b.dataset.img);
    if (b.dataset.lbclear !== undefined) { div._labels = []; applyLabels(div); }
    if (b.dataset.copy !== undefined) copyPlot(div);
    if (b.dataset.getmap !== undefined) geoFetchMap(div);
    if (b.dataset.redraw !== undefined) redrawTab();
  });
  tb.addEventListener('change', e => { if (e.target.dataset.pres !== undefined && e.target.value) { savePresPlot(div, e.target.value); e.target.value = ''; } });
  tb.addEventListener('change', e => {
    if (!e.target.name || !e.target.name.startsWith('cm_')) return;
    S.clickMode = e.target.value;
    for (const r of $$(`.ptool input[value="${S.clickMode}"]`)) r.checked = true;
    for (const d of ['#tsPlot', '#evtTs'].map(x => $(x))) if (d && d._sp && d.data) plotOp(d, 'hm', () => Plotly.relayout(d, { hovermode: S.clickMode === 'cursor' ? 'x unified' : 'closest' }));
    msg(S.clickMode === 'cursor' ? '그래프를 누를 때마다 커서 A, B, C … 가 더해져 모든 커서 시각의 값과 차이를 표로 봅니다.' : '그래프의 점을 누르면 그 값이 옆에 표시됩니다.', 'ok');
  });
}
/* 기본 표시 글: 시간 그래프(세로 시간축)는 '신호 값 단위 / 시각', 나머지는 마우스를 올렸을 때 글의 앞부분 */
function labelText(div, pt) {
  const tr = pt.data, m = tr.meta || {};
  if (div._sp) {
    const t = fromTx(pt.x), v = m.key && div._sp.series.find(x => x.key === m.key && x.rank) ? seriesAt(div._sp.series.find(x => x.key === m.key), t) : pt.y;
    return `<b>${esc(m.name || tr.name)}</b> ${sigValTxt(m.key, v)}${m.unit ? ' ' + esc(m.unit) : ''}<br>${fmtT(t)}`;
  }
  const tx_ = pt.text || pt.hovertext;
  if ((div.id === 'evtProf' || div.id === 'trkProf') && typeof pt.text === 'string' && pt.text) {   // 측면·고도 프로필: 거리·높이 중심
    const L = pt.text.split('<br>');
    const xy_ = div.id === 'evtProf' ? `시단 거리 <b>${f(pt.x, 1)} m</b> · 높이 <b>${f(pt.y, 1)} m</b>` : `이동 거리 <b>${f(pt.x, 2)} km</b> · 고도 <b>${f(pt.y, 1)} m</b>`;
    return [L[0], xy_, L[3], L[L.length - 1]].filter(Boolean).join('<br>');
  }
  if (typeof tx_ === 'string' && tx_) { const L = tx_.split('<br>'); return L.length > 4 ? [...L.slice(0, 3), L[L.length - 1]].join('<br>') : tx_; }
  const nm = tr.name ? `<b>${esc(tr.name)}</b><br>` : '';
  const fv = v => typeof v === 'number' ? f(v, Math.abs(v) >= 1000 ? 1 : 3) : esc(String(v));
  return div._is3d ? `${nm}${fv(pt.x)}, ${fv(pt.y)}, ${fv(pt.z)}` : `${nm}${fv(pt.x)} / ${fv(pt.y)}`;
}
function addLabel(div, pt) {
  const L = div._labels || (div._labels = []);
  const same = a => a.x === pt.x && a.y === pt.y && (!div._is3d || a.z === pt.z);
  const i = L.findIndex(same);
  if (i >= 0) L.splice(i, 1);           // 같은 점을 다시 누르면 지움
  else {
    const col = (pt.data.line && typeof pt.data.line.color === 'string' && pt.data.line.color) || (pt.data.marker && typeof pt.data.marker.color === 'string' && pt.data.marker.color) || '#1d1d1f';
    const a = { x: pt.x, y: pt.y, text: labelText(div, pt), showarrow: true, arrowhead: 2, arrowsize: 0.8, arrowcolor: col, ax: 45, ay: -35, align: 'left',
      bgcolor: isDark() ? 'rgba(44,44,46,0.95)' : 'rgba(255,255,255,0.94)', bordercolor: col, borderwidth: 1, borderpad: 3, font: { size: FIG_FONT.label, color: isDark() ? '#f2f2f7' : '#1d1d1f' }, _lbl: true };
    if (div._is3d) a.z = pt.z; else { a.xref = pt.data.xaxis || 'x'; a.yref = pt.data.yaxis || 'y'; Object.assign(a, placeLabel(div, a, L)); }
    L.push(a);
  }
  applyLabels(div);
}
/* 값 표시 글 상자의 자리 고르기 (v0.33): 점 둘레 16곳 중 ① 그 칸(그림판) 밖으로 나가는 만큼(가장 무겁게) ② 다른 표시 글과 겹치는 만큼
   ③ 상자 안에 들어오는 선의 점 수가 가장 적은 곳 — 화살표는 그 자리에서 점을 가리킴 */
function axOf(div, rf, xy) { const fl = div._fullLayout; return fl && fl[xy + 'axis' + (rf && rf.length > 1 ? rf.slice(1) : '')]; }
function toPx(ax, v) { try { const p = ax.d2p ? ax.d2p(v) : ax.l2p(ax.d2l(v)); return isFinite(p) ? p : NaN; } catch (e) { return NaN; } }
function lblSize(a) { const L = String(a.text).split(/<br\s*\/?>/i); return { w: Math.max(...L.map(x => textW(x, 11))) + 12, h: L.length * 14 + 8 }; }
function lblBox(div, a) {
  const xa = axOf(div, a.xref, 'x'), ya = axOf(div, a.yref, 'y'); if (!xa || !ya) return null;
  const px = toPx(xa, a.x), py = toPx(ya, a.y); if (!isFinite(px) || !isFinite(py)) return null;
  const { w, h } = lblSize(a), cx = px + (a.ax || 0), cy = py + (a.ay || 0);
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}
function placeLabel(div, a, others = []) {
  const xa = axOf(div, a.xref, 'x'), ya = axOf(div, a.yref, 'y'), def = { ax: 45, ay: -35 };
  if (!xa || !ya || !isFinite(xa._length)) return def;
  const px = toPx(xa, a.x), py = toPx(ya, a.y); if (!isFinite(px) || !isFinite(py)) return def;
  const P = [0, 0, xa._length, ya._length], { w, h } = lblSize(a);
  const boxes = others.filter(o => o !== a && o.xref === a.xref && o.yref === a.yref).map(o => lblBox(div, o)).filter(Boolean);
  // 같은 칸의 선 점(칸 하나에 최대 1500점 고르게)
  const pts = [];
  for (const tr of div.data || []) {
    if ((tr.xaxis || 'x') !== a.xref || (tr.yaxis || 'y') !== a.yref || !tr.x || !tr.y || tr.visible === false || tr.visible === 'legendonly') continue;
    const n = tr.x.length, st = Math.max(1, Math.ceil(n / 1500));
    for (let i = 0; i < n; i += st) { const qx = toPx(xa, tr.x[i]), qy = toPx(ya, tr.y[i]); if (isFinite(qx) && isFinite(qy)) pts.push(qx, qy); }
  }
  const ov = (b, c) => Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1]));
  let best = null;
  for (const gap of [16, 44]) for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]]) {
    const dx = sx * (w / 2 + gap) * (sy ? 0.85 : 1), dy = sy * (h / 2 + gap) * (sx ? 0.85 : 1), b = [px + dx - w / 2, py + dy - h / 2, px + dx + w / 2, py + dy + h / 2];
    const out = Math.max(0, P[0] - b[0]) + Math.max(0, b[2] - P[2]) + Math.max(0, P[1] - b[1]) + Math.max(0, b[3] - P[3]);
    let hit = 0; for (let i = 0; i < pts.length; i += 2) if (pts[i] >= b[0] && pts[i] <= b[2] && pts[i + 1] >= b[1] && pts[i + 1] <= b[3]) hit++;
    const lap = boxes.reduce((s2, c) => s2 + ov(b, c), 0);
    const sc = out * 400 + lap * 0.5 + hit * 30 + gap * 0.5 + (sx === 1 && sy === -1 ? 0 : 3);
    if (!best || sc < best.sc) best = { sc, ax: Math.round(dx), ay: Math.round(dy) };
  }
  return { ax: best.ax, ay: best.ay };
}
function applyLabels(div) {
  if (!div.data) return;
  const L = div._labels || [];
  if (div._is3d) return plotOp(div, 'lab', () => Plotly.relayout(div, { 'scene.annotations': L }));
  const CB = curBase(div), baseA = CB ? CB.ann.concat(cursorDeco(div._cur).ann) : (div._baseAnn || []);
  const upd = { annotations: baseA.concat(L) };
  // 표시 글상자 때문에 축 범위가 넓어지지 않게: 그 축의 지금 범위를 고정 (모두 지우면 되돌림)
  div._frozen = div._frozen || new Set();
  const fl = div._fullLayout;
  for (const a of L) for (const ref of [a.xref, a.yref]) {
    const nm = ref.replace(/^x/, 'xaxis').replace(/^y/, 'yaxis'), ax = fl[nm === 'xaxis1' ? 'xaxis' : nm];
    if (ax && ax.autorange && !div._frozen.has(nm)) { upd[nm + '.range'] = ax.range.slice(); upd[nm + '.autorange'] = false; div._frozen.add(nm); }
  }
  if (!L.length && div._frozen.size && !div._sp) { for (const nm of div._frozen) upd[nm + '.autorange'] = true; div._frozen.clear(); }
  return plotOp(div, 'lab', () => Plotly.relayout(div, upd)).then(() => screenTidy(div));
}
function bindLabelClick(div) {
  if (div._lbBound) return;
  div._lbBound = true;
  div.on('plotly_click', ev => {
    const pt = ev.points && ev.points[0];
    if (curBase(div) && S.clickMode === 'cursor') { if (!div._sp && pt) addCursor(div, fromTx(pt.x)); return; }     // 커서 모드 (stackPlot 은 자기 처리)
    if (!pt || pt.x === undefined || pt.x === null) return;
    addLabel(div, pt);
  });
  div.on('plotly_clickannotation', ev => {
    const a = ev.annotation; if (!a || !a._lbl) return;
    div._labels = (div._labels || []).filter(l => !(l.x === a.x && l.y === a.y)); applyLabels(div);
  });
}
/* 범례 자리 (0.77.1, MATLAB ftlegend 와 같은 규칙): 그래프 안 여섯 자리(위 · 아래 × 설정 쪽 · 반대쪽 · 가운데) 중
 * 그린 점 · 선(점 사이까지) · 글과 겹치지 않는 곳. 빈 자리가 없으면 그래프 오른쪽 밖. 그래프 안에 둔 범례(placeLegend _in)만 */
function legendClash(div) {           // 지금 범례 상자 안에 든 자료 점 · 글 수 (시험 · 고르기 공통)
  const fl = div._fullLayout, g = div.querySelector('g.legend'); if (!fl || !fl.showlegend || !g) return 0;
  const b = boxIn(div, g); return b ? occupiedPx(div).filter(p => inBox(p, b, 0)).length : 0;
}
function boxIn(div, el) { const r = el.getBoundingClientRect(), d = div.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { x0: r.left - d.left, y0: r.top - d.top, x1: r.right - d.left, y1: r.bottom - d.top } : null; }
function inBox(p, b, pad) { return p[0] >= b.x0 - pad && p[0] <= b.x1 + pad && p[1] >= b.y0 - pad && p[1] <= b.y1 + pad; }
function occupiedPx(div) {            // 그래프 안 픽셀 자리 [[x, y] …] — 선은 점 사이를 채움, 세로 지점 선 · 바탕 칸(shapes)은 셈에서 뺌
  const fl = div._fullLayout, P = [];
  for (const t of div._fullData || []) {
    if (t.visible !== true || !/^scatter(gl)?$/.test(t.type) || !t.x || !t.y) continue;
    const xa = fl[t.xaxis === 'x' || !t.xaxis ? 'xaxis' : 'xaxis' + t.xaxis.slice(1)], ya = fl[t.yaxis === 'y' || !t.yaxis ? 'yaxis' : 'yaxis' + t.yaxis.slice(1)];
    if (!xa || !ya) continue;
    const n = Math.min(t.x.length, t.y.length), sp = Math.max(1, Math.ceil(n / 2500)), line = /lines/.test(t.mode || '') && t.line && t.line.width !== 0;
    let pu = NaN, pv = NaN;
    for (let i = 0; i < n; i += sp) {
      const u = xa._offset + toPx(xa, t.x[i]), v = ya._offset + toPx(ya, t.y[i]);
      if (!isFinite(u) || !isFinite(v)) { pu = pv = NaN; continue; }
      if (line && isFinite(pu)) { const k = Math.min(40, Math.ceil(Math.hypot(u - pu, v - pv) / 4)); for (let r = 1; r < k; r++) P.push([pu + (u - pu) * r / k, pv + (v - pv) * r / k]); }
      P.push([u, v]); pu = u; pv = v;
    }
  }
  for (const el of div.querySelectorAll('g.annotation, g.textpoint')) {
    const b = boxIn(div, el); if (!b) continue;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) P.push([b.x0 + (b.x1 - b.x0) * i / 4, b.y0 + (b.y1 - b.y0) * j / 2]);
  }
  return P;
}
function fitLegend(div) {
  const L = div.layout, lg = L && L.legend, fl = div._fullLayout;
  if (!lg || !lg._in || div._is3d || !fl || !fl.showlegend || !div.offsetParent) return;
  const g = div.querySelector('g.legend'), b = g && boxIn(div, g); if (!b) return;
  const w = b.x1 - b.x0, h = b.y1 - b.y0, sz = fl._size, xa = fl.xaxis, ya = fl.yaxis; if (!sz || !xa || !ya) return;
  const X0 = xa._offset, X1 = xa._offset + xa._length, Y0 = ya._offset, Y1 = ya._offset + ya._length, m = 6;
  if (w > (X1 - X0) * 0.6 || h > (Y1 - Y0) * 0.7) return outsideLegend(div);
  const P = occupiedPx(div), xs = { L: X0 + m, C: (X0 + X1 - w) / 2, R: X1 - w - m }, ys = { T: Y0 + m, B: Y1 - h - m };
  const order = lg._in === 'tl' ? ['TL', 'TR', 'TC', 'BL', 'BR', 'BC'] : ['TR', 'TL', 'TC', 'BR', 'BL', 'BC'];
  let best = null;
  for (const c of order) {
    const x = xs[c[1]], y = ys[c[0]], box = { x0: x, y0: y, x1: x + w, y1: y + h };
    const n = P.filter(p => inBox(p, box, 3)).length;
    if (!best || n < best.n) best = { n, x, y }; if (n === 0) break;
  }
  if (best.n > 0) return outsideLegend(div);
  if (Math.abs(b.x0 - best.x) < 2 && Math.abs(b.y0 - best.y) < 2) return;
  const nx = (best.x - sz.l) / sz.w, ny = 1 - (best.y - sz.t) / sz.h;
  return plotOp(div, 'legend', () => Plotly.relayout(div, { 'legend.x': nx, 'legend.xanchor': 'left', 'legend.y': ny, 'legend.yanchor': 'top' }));
}
function outsideLegend(div) {         // 빈 자리가 없음 → 오른쪽 밖 (항목이 많을 때와 같은 꼴, 그림 내보내기는 아래로)
  const L = div.layout; Object.assign(L.legend, { _in: '', _auto: 1 });
  const ml = (L.margin && L.margin.l) || 0, sz = div._fullLayout && div._fullLayout._size;
  // 0.95.2: 오른쪽 세로축(눈금 · 축 이름)이 있으면 그 폭만큼 범례를 더 오른쪽으로 (1.02 에 두면 오른쪽 축 눈금 위에 겹침)
  const pr = sz ? sz.l + sz.w : 0, ext = sz ? Math.max(0, ...figBoxes(div).fixed.filter(b => b.x0 >= pr - 1).map(b => b.x1 - pr)) : 0;
  if (div.clientWidth - ml - 150 - ext < 320 && sz) {       // 0.95.0: 좁은 그림(좁은 화면의 지도 등)은 오른쪽에 두면 그림 칸이 너무 좁아짐 → 가로축 이름 아래로 (여백은 Plotly 가 늘림)
    return plotOp(div, 'legend', () => Plotly.relayout(div, { 'legend.orientation': 'h', 'legend.x': 0, 'legend.xanchor': 'left', 'legend.y': -(sz.b + 2) / sz.h, 'legend.yanchor': 'top',
      'legend.bgcolor': 'rgba(0,0,0,0)', 'legend.borderwidth': 0, 'margin.r': Math.min((L.margin && L.margin.r) || 0, 40) }));
  }
  const mr = Math.max((L.margin && L.margin.r) || 0, 150 + ext), pw = sz ? Math.max(1, (div._fullLayout.width || div.clientWidth) - sz.l - mr) : 1;
  return plotOp(div, 'legend', () => Plotly.relayout(div, { 'legend.x': ext ? 1 + (ext + 8) / pw : 1.02, 'legend.xanchor': 'left', 'legend.y': 1, 'legend.yanchor': 'top', 'legend.bgcolor': 'rgba(0,0,0,0)', 'legend.borderwidth': 0,
    'margin.r': mr }));
}
/* 데이터 커서 (v0.37): 그래프를 누를 때마다 커서 A, B, C, D … 를 계속 더함. 모든 커서 시각의 신호 값과 차이(Δ)를 표로 (열이 늘어남)
 * div._cur = { pts: [시각…] } (찍은 순서). 예전 { A, B } 꼴도 읽음. 시간 그래프 · 이착륙 전체 그래프(stackPlot) · 이착륙 바람 그래프 */
const CUR_COLS = ['#e06f00', '#0a64d6', '#1e8e3e', '#d70015', '#8944ab', '#00879e', '#c2367a', '#9a6b1c'], CUR_MAX = 52;     // v0.47 검사한 8색 (A = 주황)
S.curDelta = 'prev';                  // Δ 기준 (바꾸기는 curDeltaSet): 'prev' = 바로 앞 커서, 'first' = 커서 A
function curDeltaSet(v) { S.curDelta = v === 'first' ? 'first' : 'prev'; }
function curName(k) { let n = k + 1, s = ''; while (n > 0) { n--; s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26); } return s; }   // A … Z, AA, AB …
const curCol = k => CUR_COLS[k % CUR_COLS.length];
function curList(cur) { return !cur ? [] : Array.isArray(cur.pts) ? cur.pts : ['A', 'B'].map(k => cur[k]).filter(t => t != null); }
function cursorDeco(cur) {
  const shapes = [], ann = [];
  curList(cur).forEach((t, k) => {
    shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: tx(t), x1: tx(t), y0: 0, y1: 1, line: { color: curCol(k), width: LINE_W.ref } });
    ann.push({ name: 'curLab', text: `<b>${curName(k)}</b>`, showarrow: false, xref: 'x', yref: 'paper', x: tx(t), y: 1, xanchor: 'left', yanchor: 'bottom', font: { color: curCol(k), size: FIG_FONT.emph } });
  });
  return { shapes, ann };
}
/* 커서를 쓰는 그림의 바탕(커서 빼고 원래 선·글) · 표 자리 · 신호 */
function curBase(div) { return div._sp ? (div._sp.opt.cursorEl ? { shapes: div._sp.shapes, ann: div._sp.ann, el: div._sp.opt.cursorEl, series: div._sp.series } : null) : div._cx || null; }
function addCursor(div, t) {
  if (!isFinite(t)) return;
  const pts = curList(div._cur).slice();
  if (pts.length >= CUR_MAX) { msg(`커서는 ${CUR_MAX}개까지 찍을 수 있습니다. 표에서 ✕ 로 빼거나 '커서 지우기' 하세요.`, 'err'); return; }
  pts.push(t); div._cur = { pts }; drawCursor(div);
}
function delCursor(div, k) { const pts = curList(div._cur).filter((_, i) => i !== k); div._cur = { pts }; drawCursor(div); }
function drawCursor(div) {
  const B = curBase(div); if (!B) return;
  const cd = cursorDeco(div._cur);
  if (div.data) plotOp(div, 'deco', () => Plotly.relayout(div, { shapes: B.shapes.concat(cd.shapes), annotations: B.ann.concat(cd.ann, div._labels || []) }));
  renderCursor(div);
}
function seriesAt(s, t) {
  const T = s.T, j = lowerBound(T, t);
  if (j < T.length && T[j] === t) return s.Y[j];
  if (j === 0 || j >= T.length) return NaN;
  if (s.disc) return s.Y[j - 1];
  const t0 = T[j - 1], t1 = T[j];
  if (t1 - t0 > (s.gap ?? Infinity)) return NaN;
  return s.Y[j - 1] + (s.Y[j] - s.Y[j - 1]) * (t - t0) / (t1 - t0);
}
function renderCursor(div) {
  const B = curBase(div), el = B && B.el; if (!el) return;
  const ts = curList(div._cur), n = ts.length;
  if (!n) { el.innerHTML = S.clickMode === 'cursor' ? '<span class="hint">그래프를 누를 때마다 커서 A, B, C, D … 가 더해집니다. 모든 커서 시각의 신호 값과 차이(Δ)를 여기 표로 보여 줍니다 (커서마다 ✕ 로 빼기).</span>' : ''; return; }
  const first = S.curDelta === 'first', refK = k => first ? 0 : k - 1, dn = k => `${curName(k)} − ${curName(refK(k))}`;
  const fv = (s, v) => discLabel(s.key, v) !== null ? esc(discLabel(s.key, v)) : s.disc ? f(v, 0) : f(v, Math.abs(v) >= 1000 ? 1 : 3);
  const ks = ts.map((_, k) => k), dk = ks.slice(1);
  const row = (nm, vals, ds) => `<tr><td>${nm}</td>${vals.map(v => `<td class="num">${v}</td>`).join('')}${ds.map(v => `<td class="num cd">${v}</td>`).join('')}</tr>`;
  let h = `<table class="cur" id="${div.id}CurTbl"><tr><th>신호</th>` +
    ks.map(k => `<th class="num" style="color:${curCol(k)}">${curName(k)} <button class="btn sub curx" data-curdel="${div.id}:${k}" title="커서 ${curName(k)} 빼기">✕</button></th>`).join('') +
    dk.map(k => `<th class="num cd">Δ (${dn(k)})</th>`).join('') + '</tr>';
  h += row('<b>시각</b>', ts.map(fmtT), dk.map(k => f(ts[k] - ts[refK(k)], 3) + ' s'));
  const st = (key, name) => { if (S.sig[key]) h += row(name, ts.map(t => esc((key === 'mode' ? modeName : sysModeName)(sigAt(key, t)))), dk.map(() => '')); };
  st('mode', '조종방식'); st('sysmode', '체계모드');
  for (const s of B.series) {
    const v = ts.map(t => seriesAt(s, t)), nod = s.key === 'mode' || s.disc;
    h += row(`<span style="color:${s.color}">${esc(s.name)}</span>${s.unit ? ` <span class="muted">[${esc(s.unit)}]</span>` : ''}`, v.map(x => fv(s, x)), dk.map(k => nod ? '' : f(v[k] - v[refK(k)], 3)));
  }
  el.innerHTML = h + `</table><div style="margin-top:4px"><button class="btn sub" data-curclear="${div.id}">커서 지우기</button> ` +
    `<label class="hint">Δ 기준 <select data-curdelta><option value="prev"${first ? '' : ' selected'}>바로 앞 커서</option><option value="first"${first ? ' selected' : ''}>커서 A</option></select></label> ` +
    `<button class="btn sub" data-curcopy="${div.id}">표 복사</button> <span class="hint">커서 ${n}개 · 그래프를 누르면 ${curName(n)} 추가</span></div>`;
}
