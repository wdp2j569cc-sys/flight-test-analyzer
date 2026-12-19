'use strict';
/* ---------- 그림 글자 정리 (0.95.2 pptx.js 에서 뗌, 동작 그대로) ----------
 * 내보내는 그림 정리 figTidy (칸 · 축 이름 · 지도 · 범례 · 눈금) 와 글자 겹침 정리 figDeclutter (이름표 옮기기 · 여백) 및 겹침 검사 figOverlaps.
 * 보고서 · 발표 그림(pptx.js · report.js)과 화면 그래프(plot.js screenTidy)가 함께 씀. DOM(Plotly 그림)을 재므로 화면 층. */

/* 글자 폭 어림 (한글·한자 = 글자 크기, 그 밖 = 0.58 배) */
function textW(s, px) { let n = 0; for (const ch of String(s).replace(/<[^>]*>/g, '')) n += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af]/.test(ch) ? 1 : 0.58; return n * px; }
/* 내보내는 그림 정리 (v0.32): 보고서·발표 그림에서 글자가 겹치지 않게
   1) 위아래로 쌓은 칸의 세로축 이름이 칸 높이보다 길면 → 칸 사이를 벌리고 이름을 칸 위에 가로로
   2) 그림 아래 범례 → 가로축 이름 아래로 내리고 그만큼 아래 여백을 늘림 / 그림 안 세로 범례 → 아래 가로 범례
   3) 가로·세로 비율을 맞춘 지도 → 좁은 칸 대신 폭 전체를 쓰도록 범위를 넓힘 */
function figTidy(lay, data, w, h, px) {
  const M = lay.margin = Object.assign({ l: 80, r: 80, t: 100, b: 80 }, lay.margin);
  const yax = Object.keys(lay).filter(k => /^yaxis\d*$/.test(k) && lay[k]);
  const tText = ax => ax && ax.title ? (typeof ax.title === 'string' ? ax.title : ax.title.text || '') : '';
  // v0.82.13 (기술 부채 §32 안 11): 단계마다 함수 하나, 순서 그대로 (칸 → 축 이름 두 줄 → 지도 → 범례)
  const T = { lay, data, w, h, px, M, yax, tText };
  // v0.87: 주석 속 <span style="font-size:11px"> (그림 제목 옆 회색 설명)은 화면 px 그대로라 보고서 그림에서 글자가 너무 작음 → 한 크기(px) 비율로
  for (const an of lay.annotations || []) if (typeof an.text === 'string' && /font-size:\s*\d/.test(an.text)) an.text = an.text.replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, (_, n) => `font-size:${Math.round(px * Math.min(1, n / 13) * 0.92)}px`);
  figTidyStack(T); figTidyWrap(T); figTidyMaps(T); figTidyLegend(T); figTidyTicks(T);
}
function figTidyTicks(T) {     // 4) v0.87: 글자로 준 눈금(위쪽 경과 시각 등)이 그림 폭에 안 들어가면 건너뛰어 씀 (보고서 좁은 그림에서 글자가 겹침)
  const { lay, w, px, M } = T, pw = w - M.l - M.r;
  for (const k of Object.keys(lay)) {
    const ax = /^xaxis\d*$/.test(k) && lay[k]; if (!ax || !Array.isArray(ax.tickvals) || !Array.isArray(ax.ticktext) || ax.tickvals.length < 3) continue;
    const dw = ((ax.domain || [0, 1])[1] - (ax.domain || [0, 1])[0]) * pw, tw = Math.max(...ax.ticktext.map(t => textW(String(t), px))) * 1.15 + px * 2;
    const fit = Math.max(2, Math.floor(dw / tw)), step = Math.ceil(ax.tickvals.length / fit); if (step <= 1) continue;
    ax.tickvals = ax.tickvals.filter((_, i) => i % step === 0); ax.ticktext = ax.ticktext.filter((_, i) => i % step === 0);
  }
}
/* 0.95.3: figTidyStack 을 단계별로 나눔 (결과 그대로). doms = 칸 범위(아래부터), map = 옛 칸 → 새 칸 */
function stackGap(lay, doms, px, ph) {      // v0.87: 칸 사이 = 옮긴 축 이름 한 줄 + 눈금 글자 반 줄씩 (칸 제목이 있으면 두 줄). 예전 1.7 줄은 위 칸 맨 아래 눈금과 아래 칸 이름 · 눈금이 겹침
  const A = lay.annotations || [];
  const hasPT = A.some(an => an.yref === 'paper' && an.xref === 'paper' && (an.x || 0) < 0.5 && doms.some(d => Math.abs(an.y - d[1]) < 1e-6));
  const inGap = A.some(an => an.yref === 'paper' && typeof an.y === 'number' && doms.some((d, i) => i < doms.length - 1 && an.y > d[1] + 1e-9 && an.y < doms[i + 1][0] - 1e-9));
  // 0.88.0: 위 칸 아래에도 가로 눈금이 있으면(바람 그림 x2) 그 글자 한 줄만큼 더
  const yOf = x => lay['yaxis' + x.anchor.slice(1)];
  const midX = Object.keys(lay).some(k => /^xaxis\d+$/.test(k) && lay[k] && lay[k].anchor && lay[k].side !== 'top' && lay[k].showticklabels !== false && yOf(lay[k]) && (yOf(lay[k]).domain || [0, 1])[0] > 0.01);
  return Math.min(0.24, (px * ((hasPT || inGap ? 3.3 : 2.7) + (midX ? 1.6 : 0))) / ph);
}
function stackMap(lay, doms, px, ph, g) {      // 새 칸 범위. 맨 위 칸에 세로로 쓴 사건 이름표(이륙시작 등)가 있으면 그 칸을 이름표 길이만큼 높임
  const av = 1 - doms.length * g, hs = doms.map(d => d[1] - d[0]);
  const vlab = (lay.annotations || []).filter(an => an.yref === 'paper' && Math.abs(an.textangle || 0) === 90 && an.y >= doms[doms.length - 1][0]);
  if (vlab.length) { const need = Math.max(...vlab.map(an => textW(an.text || '', px))) * 1.1 / (av * ph), H0 = hs.reduce((a, x) => a + x, 0), top = hs.length - 1;
    if (hs[top] / H0 < need && need < 0.6) { const rest = H0 - hs[top]; hs[top] = need * rest / (1 - need); } }
  const H = hs.reduce((a, x) => a + x, 0), map = new Map(); let y = 0;
  doms.forEach((d, i) => { const nd = [y, y + hs[i] * av / H]; map.set(JSON.stringify(d), nd); y = nd[1] + g; });
  return map;
}
function stackAxisTitle(T, ax, od, nd, n0) {      // 세로축 이름을 칸 위 가로 글로
  const { lay, w, px, M, tText } = T, t = tText(ax); if (!t) return;
  // 칸 위에 이미 칸 제목(종이 기준 주석)이 있으면 축 이름은 오른쪽 끝에
  // v0.87: 오른쪽 끝에 두면 긴 칸 제목 설명과 겹침 → 축 이름은 왼쪽, 칸 제목은 한 줄 위로
  const top = JSON.parse(od)[1];
  const pt = lay.annotations.slice(0, n0).filter(an => an.yref === 'paper' && an.xref === 'paper' && Math.abs(an.y - top) < 1e-6 && (an.x || 0) < 0.5);
  for (const an of pt) if (!an._up) { an.yshift = (an.yshift || 0) + px * 1.45; an._up = 1; }
  const right = ax.side === 'right';
  // 0.94.16: 가로로 옮기면 자리가 넉넉하므로 자르지 않은 이름
  lay.annotations.push({ xref: 'paper', yref: 'paper', x: right ? 1 : 0, xanchor: right ? 'right' : 'left', y: nd[1], yanchor: 'bottom', yshift: 1,
    text: ax._ttlFull && textW(ax._ttlFull, px) < (w - M.l - M.r) * (right ? 0.45 : 0.6) ? ax._ttlFull : t, showarrow: false, align: right ? 'right' : 'left', font: { size: px, color: (ax.title && ax.title.font && ax.title.font.color) || (lay.font && lay.font.color) || '#1d1d1f' } });
  ax.title = { text: '' };
}
function stackAxes(T, map, ph, n0) {      // 축마다 새 칸 · 눈금 수 · 이름 옮기기
  const { lay, px, yax } = T;
  for (const k of yax) {
    const ax = lay[k], base = ax.overlaying ? lay['yaxis' + ax.overlaying.slice(1)] || ax : ax;
    const od = JSON.stringify(base.domain || [0, 1]), nd = map.get(od) || base.domain || [0, 1];
    ax.domain = nd.slice();
    const ppx = (nd[1] - nd[0]) * ph; if (!Array.isArray(ax.tickvals)) { delete ax.dtick; delete ax.tick0; ax.tickmode = 'auto'; } ax.nticks = Math.max(4, Math.min(8, Math.floor(ppx / (px * 2.2))));
    stackAxisTitle(T, ax, od, nd, n0);
  }
}
function stackFollow(an, map) {      // 칸 위·아래 끝에 붙은 종이 기준 주석(사건 이름표·칸 제목)은 옮긴 칸을 따라감
  if (an.yref !== 'paper' || typeof an.y !== 'number') return;
  // 옛 칸 안의 위치 → 새 칸 안의 같은 비율 위치 (칸 사이면 가까운 칸 끝)
  const ds = [...map].map(([od, nd]) => [JSON.parse(od), nd]).sort((p, q) => p[0][0] - q[0][0]);      // v0.87: 칸 사이 주석(바람 평균 구간 등)은 새 칸 사이 위쪽에 (아래 칸 축 이름과 겹치지 않게)
  const gi = ds.findIndex((x, i) => i < ds.length - 1 && an.y > x[0][1] + 1e-9 && an.y < ds[i + 1][0][0] - 1e-9);
  if (gi >= 0) { an.y = ds[gi + 1][1][0]; an.yanchor = 'top'; an.yshift = -2; return; }
  let best = null, bd = Infinity;
  for (const [od, nd] of map) { const d = JSON.parse(od), dist = an.y < d[0] ? d[0] - an.y : an.y > d[1] ? an.y - d[1] : 0;
    if (dist < bd) { bd = dist; best = [d, nd]; } }
  if (best) { const [d, nd] = best, r = d[1] > d[0] ? Math.min(1, Math.max(0, (an.y - d[0]) / (d[1] - d[0]))) : 1; an.y = nd[0] + r * (nd[1] - nd[0]); }
}
function figTidyStack(T) {     // 1) 쌓은 칸: 세로축 이름이 칸보다 길면 칸 위 주석으로 · 칸 높이 다시
  const { lay, h, px, M, yax, tText } = T;
  const bases = yax.filter(k => !lay[k].overlaying), doms = [...new Set(bases.map(k => JSON.stringify(lay[k].domain || [0, 1])))].map(x => JSON.parse(x)).sort((a, b) => a[0] - b[0]);
  if (doms.length < 2) return;
  const ph = h - M.t - M.b;
  const long = yax.some(k => { const d = lay[k].domain || [0, 1], t = tText(lay[k]); return t && textW(t, px) > (d[1] - d[0]) * ph * 0.92; });
  if (!long) return;
  const map = stackMap(lay, doms, px, ph, stackGap(lay, doms, px, ph));
  lay.annotations = (lay.annotations || []).slice(); const n0 = lay.annotations.length;
  stackAxes(T, map, ph, n0);
  for (const an of lay.annotations.slice(0, n0)) stackFollow(an, map);
  for (const k of Object.keys(lay)) if (/^xaxis\d*$/.test(k) && lay[k] && lay[k].side === 'top') Object.assign(lay[k], { anchor: 'free', position: 1 });
  // 왼쪽 여백: 세로 이름을 뺐으므로 눈금 글자만큼
  M.l = Math.max(Math.round(px * 4.2), Math.min(M.l, Math.round(px * 5.5)));
  if (yax.some(k => lay[k].side === 'right')) M.r = Math.max(Math.round(px * 4.2), Math.min(M.r, Math.round(px * 5.5)));
}
function figTidyWrap(T) {     // 1b) 칸 하나의 세로축 이름이 칸보다 길면 두 줄로
  const { lay, h, px, M, yax, tText } = T;
  { const ph = h - M.t - M.b;
    for (const k of yax) { const ax = lay[k], t = tText(ax), d = ax.domain || [0, 1]; if (!t || /<br>/i.test(t) || textW(t, px) <= (d[1] - d[0]) * ph * 0.95) continue;
      const cut = [' · ', ', ', ' ('].map(sep => [sep, t.indexOf(sep, Math.floor(t.length * 0.3))]).filter(([, i]) => i > 0 && i < t.length * 0.8)[0];
      const i = cut ? cut[1] + (cut[0] === ' (' ? 0 : cut[0].length) : t.lastIndexOf(' ', Math.ceil(t.length / 2)); if (i <= 0) continue;
      ax.title = Object.assign(typeof ax.title === 'object' ? ax.title : {}, { text: t.slice(0, i).trim() + '<br>' + t.slice(i).trim() });
      if (ax.side === 'right') M.r += Math.round(px * 1.3); else M.l += Math.round(px * 1.3); } }
}
function figTidyMaps(T) {     // 3) 비율 고정 지도
  const { lay, w, px, M, yax } = T;
  for (const k of yax) { const ax = lay[k];
    if (ax.scaleanchor) { ax.constrain = 'range';
    const xa = lay['xaxis' + ax.scaleanchor.slice(1)];
    if (xa) { xa.constrain = 'range';
    xa.domain = [0, 1];
    xa.nticks = Math.max(3, Math.min(8, Math.floor((w - M.l - M.r) / (px * 7)))); } ax.domain = ax.domain || [0, 1]; } }
}
function figTidyLegend(T) {     // 2) 범례: 그림 안이면 아래로 옮기고 아래 여백을 범례 줄 수만큼
  const { lay, data, w, h, px, M, tText } = T;
  const items = data.filter(t => t.name && t.showlegend !== false && t.visible !== false && t.visible !== 'legendonly' && (t.showlegend || data.length > 1));
  if (lay.showlegend === false || !items.length) return;
  const L = lay.legend = Object.assign({}, lay.legend);
  const inside = (L.orientation || 'v') === 'v' && (L.x === undefined || L.x <= 1.0001 || L._auto); delete L._auto;      // _auto = 항목이 많아 화면에서만 밖으로 뺀 범례 (v0.56)
  const below = L.orientation === 'h' && (L.y === undefined || L.y < 0);
  if (!inside && !below) return;
  const xa = lay.xaxis || {}, xt = tText(xa), pw = w - M.l - M.r;
  let rows = 1, cur = 0;
  for (const t of items) { const iw = textW(t.name, px) + px * 4; if (cur && cur + iw > pw) { rows++; cur = 0; } cur += iw; }
  if (L.title && L.title.text) cur += 0;
  const tickH = px * 1.6 * (xa.tickangle ? 1.8 : 1), titleH = xt ? px * 1.7 : 0, gap = px * 0.5, legH = rows * px * 1.65 + 6;
  M.b = Math.round(tickH + titleH + gap + legH + 6);
  const ph2 = h - M.t - M.b;
  Object.assign(L, { orientation: 'h', x: 0, xanchor: 'left', y: -(tickH + titleH + gap) / ph2, yanchor: 'top', bgcolor: 'rgba(0,0,0,0)', borderwidth: 0 });
  if (/grouped/.test(L.traceorder || 'grouped')) L.traceorder = /reversed/.test(L.traceorder || '') ? 'reversed' : 'normal';      // v0.87: 무리(legendgroup)가 있으면 가로 범례가 무리마다 세로로 쌓여 그림이 눌림 → 한 줄로 이어 씀
  if (L.title && L.title.text) L.title = Object.assign({}, L.title, { side: 'left' });
  if (xa.title && typeof xa.title === 'object') xa.title.standoff = undefined;
}

/* 0.94.16 글자 겹침 정리 (사용자: 보고서 그림에서 사건 이름표가 칸 제목과 겹침): 내보내는 그림을 한 번 그려 글자 자리를 실제로 재고,
   겹치는 이름표만 옮김. 사건 이름표 = 위로 한 줄씩, 선 끝 이름 · 자료 위 이름표 = 위아래 가까운 빈자리, 판정 지점 = 화살표를 늘이거나 줄임.
   축 이름 · 눈금 · 칸 제목 · 머리줄은 그대로 둠. 그림 밖으로 나가면 그 쪽 여백을 늘리고, 범례가 축 이름과 겹치면 범례를 아래로. 네 번까지 되풀이 */
function figBoxes(gd) {
  const R = gd.getBoundingClientRect(), rel = (r, o) => Object.assign({ x0: r.left - R.left, y0: r.top - R.top, x1: r.right - R.left, y1: r.bottom - R.top }, o);
  const fixed = [], ann = [], ok = r => r.width > 1 && r.height > 1;
  for (const g of gd.querySelectorAll('.annotation')) { const t = g.querySelector('.annotation-text-g') || g, r = t.getBoundingClientRect(); if (ok(r)) ann.push(rel(r, { i: +g.getAttribute('data-index') })); }
  for (const e of gd.querySelectorAll('text')) { const c = e.getAttribute('class') || '', r = e.getBoundingClientRect(); if (ok(r) && /title$/.test(c) && !/legendtitle/.test(c)) fixed.push(rel(r, { k: 'title', cls: c })); }
  for (const e of gd.querySelectorAll('g[class*="tick"] text')) { const r = e.getBoundingClientRect(); if (ok(r)) fixed.push(rel(r, { k: 'tick' })); }
  const lg = gd.querySelector('.legend'), lr = lg && lg.getBoundingClientRect();
  return { fixed, ann, legend: lr && ok(lr) ? rel(lr, { k: 'legend' }) : null };
}
// 0.94.16 시험용: 내보낸 그림 안 글자끼리 · 범례와 글자가 겹친 쌍 (눈금끼리는 뺌)
function figOverlaps(gd) {
  const B = figBoxes(gd), L = [...B.fixed, ...B.ann.map(a => Object.assign({ k: 'ann' }, a))].concat(B.legend ? [B.legend] : []), out = [];
  const area = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) - 1) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) - 1);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.k === 'tick' && b.k === 'tick') continue; if (area(a, b) > 6) out.push([a, b].map(x => x.k === 'ann' ? 'ann ' + (((gd.layout.annotations || [])[x.i] || {}).name || '') + ' ' + String(((gd.layout.annotations || [])[x.i] || {}).text || '').slice(0, 24) : x.k + (x.cls ? ' ' + x.cls : ''))); }
  return out;
}
const boxHit = (a, b) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
function figMoveKind(A, screen = false) {      // 옮기는 방법: ev = 사건 이름표(칸 위 줄), end = 선 끝 이름(그 칸 높이 안), free = 자료 위 이름표(빈자리), null = 그대로
  const nm = A.name || '';
  if (nm === 'evLab' || nm === 'evMore') return 'ev';
  if (/^endLab:/.test(nm) || nm === 'sigLeg') return 'end';
  if (nm === 'figStamp' || nm === 'mapAttr' || nm === 'curLab' || (screen && A._lbl)) return null;      // 화면에서는 사용자가 찍은 값 표시를 옮기지 않음
  if (nm === 'vdMark' || (A.xref && A.xref !== 'paper') || (A.yref && A.yref !== 'paper')) return 'free';      // 자료 · 기준선 자리에 붙은 이름표
  return null;
}
function figPlotBoxes(gd) {      // 칸 자리 (겹쳐 그린 오른쪽 축 등 같은 자리는 하나로)
  const seen = new Set();
  return Object.values(gd._fullLayout._plots || {}).map(p => ({ x0: p.xaxis._offset, x1: p.xaxis._offset + p.xaxis._length, y0: p.yaxis._offset, y1: p.yaxis._offset + p.yaxis._length }))
    .filter(b => { const k = [b.y0, b.y1].map(Math.round).join(); if (seen.has(k)) return false; seen.add(k); return true; });
}
function figLinePts(gd) {      // 선 · 점 자리 (자료 위 이름표가 선을 가리지 않게): 2 px 상자, 선마다 400점 안팎
  const out = [], FL = gd._fullLayout;
  for (const t of gd._fullData || []) {
    if (t.visible !== true || !/^scatter/.test(t.type) || !t.x || !t.y || t.xaxis == null) continue;
    const xa = FL['xaxis' + (t.xaxis.slice(1) || '')], ya = FL['yaxis' + (t.yaxis.slice(1) || '')]; if (!xa || !ya || xa.type === 'category' || ya.type === 'category') continue;
    const n = t.x.length, st = Math.max(1, Math.floor(n / 400));
    for (let i = 0; i < n; i += st) { try { const px = xa.l2p(xa.d2l(t.x[i])) + xa._offset, py = ya.l2p(ya.d2l(t.y[i])) + ya._offset;
      if (isFinite(px) && isFinite(py) && px >= xa._offset && px <= xa._offset + xa._length && py >= ya._offset && py <= ya._offset + ya._length) out.push({ x0: px - 1, x1: px + 1, y0: py - 1, y1: py + 1 }); } catch (e) { /* 날짜 · 빈 값 */ } }
  }
  return out;
}
/* 0.95.4: figPlace · figDeclutter 를 단계별로 나눔 (결과 그대로). P = 자리 문맥 { B, anns, W, H, kindOf, plots, placed, moves, stampBot } */
function placeEvents(P) {      // 1) 사건 이름표: 칸 위(위 눈금 · 칸 제목 · 오른쪽 축 이름 위)에 줄을 맞춰 다시 쌓음. 가장 위 끝을 돌려줌
  const { B, anns, kindOf, plots, placed, moves, stampBot } = P;
  const ev = B.ann.filter(b => kindOf(b) === 'ev'), topPlot = plots.length ? Math.min(...plots.map(p => p.y0)) : 0;
  let evTop = Infinity;
  if (!ev.length) return evTop;
  const obs = placed.filter(b => b.y1 <= topPlot + 3 && b.y0 >= stampBot - 1);
  const ceil = Math.min(topPlot - 2, ...obs.map(b => b.y0 - 2)), rowH = Math.max(...ev.map(b => b.y1 - b.y0)) + 2, ends = [];
  const main = ev.filter(b => anns[b.i].name === 'evLab').sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1)), more = ev.filter(b => anns[b.i].name === 'evMore');
  for (const b of main) { let k = ends.findIndex(e => b.x0 >= e + 4); if (k < 0) k = ends.length; ends[k] = b.x1;
    const y1 = ceil - k * rowH; moves[b.i] = { dx: 0, dy: y1 - b.y1 }; placed.push({ x0: b.x0, x1: b.x1, y0: y1 - (b.y1 - b.y0), y1 }); evTop = Math.min(evTop, y1 - (b.y1 - b.y0)); }
  for (const b of more) { const y1 = ceil - ends.length * rowH; moves[b.i] = { dx: 0, dy: y1 - b.y1 }; evTop = Math.min(evTop, y1 - (b.y1 - b.y0)); }
  return evTop;
}
function placeEndColumn(P, L, lo, hi) {      // 한 칸의 선 끝 이름들을 [lo, hi] 안에 차례대로
  const need = L.reduce((a, b) => a + (b.y1 - b.y0) + 2, 0), sc = need > hi - lo ? Math.max(0.7, (hi - lo) / need) : 1;
  L.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const hs = L.map(b => (b.y1 - b.y0) * sc), y = []; let prev = -Infinity;
  L.forEach((b, j) => { const c = (b.y0 + b.y1) / 2; y[j] = Math.max(c - hs[j] / 2, prev + 2, lo); prev = y[j] + hs[j]; });
  const over = prev - hi; if (over > 0) for (let j = L.length - 1, lim = hi; j >= 0; j--) { y[j] = Math.max(lo, Math.min(y[j], lim - hs[j])); lim = y[j] - 2; }
  L.forEach((b, j) => { const c0 = (b.y0 + b.y1) / 2, c1 = y[j] + hs[j] / 2; P.moves[b.i] = { dx: 0, dy: c1 - c0, sc }; P.placed.push({ x0: b.x0, x1: b.x0 + (b.x1 - b.x0) * sc, y0: y[j], y1: y[j] + hs[j] }); });
}
function placeEnds(P) {      // 2) 선 끝 이름: 그 칸 높이(칸 사이 반까지) 안에서 차례대로 펴고, 모자라면 글자를 줄임 (70 % 까지)
  const { B, H, kindOf, plots } = P, ends = B.ann.filter(b => kindOf(b) === 'end'), byP = new Map();
  const ps = plots.slice().sort((a, b) => a.y0 - b.y0), band = ps.map((p, i) => [i ? (ps[i - 1].y1 + p.y0) / 2 : p.y0 - 4, i < ps.length - 1 ? (p.y1 + ps[i + 1].y0) / 2 : Math.min(H, p.y1 + 4)]);
  for (const b of ends) { const c = (b.y0 + b.y1) / 2; let k = ps.findIndex((p, i) => c >= band[i][0] && c <= band[i][1]); if (k < 0) k = ps.reduce((m, p, i) => Math.abs((p.y0 + p.y1) / 2 - c) < Math.abs((ps[m].y0 + ps[m].y1) / 2 - c) ? i : m, 0);
    if (!byP.has(k)) byP.set(k, []); byP.get(k).push(b); }
  for (const [k, L] of byP) { const [lo, hi] = band[k] || [0, H]; placeEndColumn(P, L, lo, hi); }
}
function placeFreeOne(P, b, pts) {      // 자료 위 이름표 하나: 글자와 선을 피해 가까운 빈자리, 없으면 글자만 피함
  const { W, H, plots, placed, stampBot } = P;
  const hgt = b.y1 - b.y0, wid = b.x1 - b.x0, step = Math.max(3, Math.round(hgt / 2)), ys = [0], xs = [0, wid / 2, -wid / 2, wid, -wid];
  for (let k = 1; k <= 24; k++) ys.push(-k * step, k * step);
  const inP = c => plots.some(p => c.x0 >= p.x0 - 2 && c.x1 <= p.x1 + 2 && c.y0 >= p.y0 - 2 && c.y1 <= p.y1 + 2) || !plots.some(p => boxHit(c, p));
  const ok = c => !(c.y0 < stampBot || c.y1 > H || c.x0 < 0 || c.x1 > W || !inP(c));
  for (const avoid of [placed.concat(pts), placed]) for (const d of ys) for (const dx of xs) { const c = { x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + d, y1: b.y1 + d };
    if (ok(c) && !avoid.some(p => boxHit(c, p))) return { dx, dy: d }; }
  return { dx: 0, dy: 0 };
}
function placeFree(P, gd) {      // 3) 자료 위 이름표(판정 지점 · 제한선 이름 등)
  const pts = figLinePts(gd);
  for (const b of P.B.ann.filter(x => P.kindOf(x) === 'free')) {
    const mv = placeFreeOne(P, b, pts);
    P.placed.push({ x0: b.x0 + mv.dx, x1: b.x1 + mv.dx, y0: b.y0 + mv.dy, y1: b.y1 + mv.dy }); if (mv.dx || mv.dy) P.moves[b.i] = mv;
  }
}
function figPlace(gd, B, anns, W, H, screen = false) {      // 이름표마다 옮길 거리 { i: { dx, dy } } (화면 px, 아래 = +) 와 필요한 위 높이
  const kindOf = b => anns[b.i] ? figMoveKind(anns[b.i], screen) : null, plots = figPlotBoxes(gd);
  const stampB = B.ann.filter(b => anns[b.i] && anns[b.i].name === 'figStamp'), stampBot = stampB.length ? Math.max(...stampB.map(b => b.y1)) + 2 : 0;
  const isT = b => b.k === 'title' && b.cls === 'gtitle', gT = B.fixed.find(isT);
  const placed = B.fixed.filter(b => !isT(b)).concat(B.ann.filter(b => !kindOf(b) && !stampB.includes(b)), B.legend ? [B.legend] : []);
  const P = { B, anns, W, H, kindOf, plots, placed, moves: {}, stampBot };
  const evTop = placeEvents(P);
  placeEnds(P);
  placeFree(P, gd);
  // 위에 필요한 높이: 머리줄 · 그림 제목 아래에 사건 이름표
  const tH = gT ? gT.y1 - gT.y0 : 0;
  const needTop = isFinite(evTop) ? stampBot + (gT ? tH + 4 : 0) + 2 - evTop : 0;
  return { moves: P.moves, placed, needTop, stampH: stampBot, titleH: tH };
}
function declMoves(moves, anns, px) {      // 옮길 거리를 주석에 적용. 바뀐 것이 있으면 true
  let changed = false;
  for (const [i, { dx, dy, sc }] of Object.entries(moves)) { const A = anns[+i];
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !(sc < 1)) continue; changed = true;
    if (A.showarrow) { A.ay = (A.ay ?? -30) + dy; A.ax = (A.ax ?? 0) + dx; } else { A.yshift = (A.yshift || 0) - dy; A.xshift = (A.xshift || 0) + dx; }
    if (sc < 1) A.font = Object.assign({}, A.font, { size: Math.round(((A.font && A.font.size) || px) * sc * 10) / 10 }); }
  return changed;
}
function declMargins(D, all, needTop) {      // 그림 밖으로 나간 글자 → 그 쪽 여백 (위는 머리줄 · 제목 · 사건 이름표 높이까지)
  const { M, W, H, screen, m0 } = D, pad = 3;
  const ext = { t: Math.max(needTop, pad - Math.min(...all.map(b => b.y0))), b: Math.max(...all.map(b => b.y1)) - H + pad, l: pad - Math.min(...all.map(b => b.x0)), r: Math.max(...all.map(b => b.x1)) - W + pad };
  // 화면: 좌우 여백은 늘리지 않음 (칸보다 긴 종이 기준 글은 여백을 늘려도 못 맞추고 칸만 좁아짐), 위아래는 그림 높이의 1/5 까지
  let changed = false;
  for (const s of screen ? ['t', 'b'] : ['t', 'b', 'l', 'r']) { const cap = screen ? H * 0.2 - (M[s] - ((m0 && m0[s]) ?? M[s])) : Infinity, d = Math.min(ext[s], cap);
    if (d > 0.5) { M[s] = Math.round(M[s] + d); changed = true; } }
  return changed;
}
function declLegend(gd, D, B, placed, upd) {      // 범례가 축 이름 · 눈금 · 이름표에 닿으면 옮김. 바뀐 것이 있으면 true
  const L = gd.layout, M = D.M;
  const ya = L.legend && (L.legend.yanchor || (gd._fullLayout.legend || {}).yanchor);      // 0.95.0: 'auto' 면 Plotly 가 정한 쪽 (화면 바람 그래프)
  if (!B.legend || !L.legend) return false;
  const hit = placed.filter(p => p !== B.legend && boxHit(B.legend, p));
  if (!hit.length) return false;
  if ((!D.screen || L.legend.y < 0) && ya === 'top') {      // 아래로 (아래 여백도 그만큼). 화면은 그래프 아래 범례만 (칸 안 · 오른쪽 범례는 fitLegend)
    const d = Math.max(...hit.map(p => p.y1)) - B.legend.y0 + 4; upd.legend = Object.assign({}, L.legend, { y: L.legend.y - d / gd._fullLayout._size.h }); M.b = Math.round(M.b + d); return true; }
  if (ya === 'bottom' && L.legend.y >= 1) {      // 그래프 위 가로 범례 (y ≥ 1, 아래 끝 기준)는 위로 (위 여백도 그만큼)
    const d = B.legend.y1 - Math.min(...hit.map(p => p.y0)) + 3; upd.legend = Object.assign({}, L.legend, { y: L.legend.y + d / gd._fullLayout._size.h }); M.t = Math.round(M.t + d); return true; }
  return false;
}
function declStamp(L, upd, anns, D, R) {      // 위 여백이 바뀌면 머리줄 · 그림 제목 자리를 다시 (종이 기준 자리라 칸 높이를 따라 움직이므로)
  const { M, H } = D, { stampH, titleH } = R, ph = Math.max(1, H - M.t - M.b);
  for (const A of anns) if (A.name === 'figStamp') A.y = 1 + (M.t - 3) / ph;
  if (stampH) upd.shapes = (L.shapes || []).map(sh => sh.name === 'figStampLine' ? Object.assign({}, sh, { y0: 1 + (M.t - stampH + 2) / ph, y1: 1 + (M.t - stampH + 2) / ph }) : sh);
  if (titleH && L.title && L.title.text) upd.title = Object.assign({}, L.title, { yref: 'container', y: 1 - (stampH + titleH / 2 + 2) / H, yanchor: 'middle' });
}
async function figDeclutter(gd, W, H, px, { screen = false, m0 = null } = {}) {      // screen: 화면 그래프 (범례는 fitLegend 가 맡음, 2번까지)
  for (let pass = 0; pass < (screen ? 2 : 4); pass++) {
    const L = gd.layout, anns = (L.annotations || []).map(a => Object.assign({}, a)), M = Object.assign({}, gd._fullLayout.margin), B = figBoxes(gd);
    const R = figPlace(gd, B, anns, W, H, screen), D = { M, W, H, screen, m0 }, upd = {};
    const all = R.placed.concat(B.ann.filter(b => anns[b.i] && anns[b.i].name !== 'figStamp'));
    let changed = declMoves(R.moves, anns, px);
    changed = declMargins(D, all, R.needTop) || changed;
    changed = declLegend(gd, D, B, R.placed, upd) || changed;
    if (!changed) return;
    declStamp(L, upd, anns, D, R);
    upd.annotations = anns; upd.margin = { t: M.t, b: M.b, l: M.l, r: M.r, pad: M.pad || 0 };
    await Plotly.relayout(gd, upd);
  }
}
