'use strict';
/* 3. 궤적 탭 · X-Y · 이착륙 측면 프로필 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 3. 궤적 ---------- */
/* ---- 조종방식·비행구간별 색 구분 선(경계는 이어 그림) — 비행경로·3D·고도 프로필·X-Y·측면 프로필 공용 ---- */
/* 경로 위 조종방식 이름표: 방식이 바뀐 곳마다 (짧은 구간은 빼고 최대 25개) */
/* 경로 그림 범례: 오른쪽 세로 목록 (제목 = 색 기준) */
function modeLegend(lay, title = '비행조종방식', below = false) {
  const text = S.modes || title !== '비행조종방식' ? title : '경로 (조종방식 열 없음)';
  if (S.cfg.legendPos !== 'out') return { showlegend: true, legend: { title: { text }, itemsizing: 'constant' } };      // 그래프 안 (placeLegend)
  return below
    ? { showlegend: true, legend: { orientation: 'h', x: 0, xanchor: 'left', y: -0.14, yanchor: 'top', title: { text: text + '  ', side: 'left' }, itemsizing: 'constant' }, margin: Object.assign({}, lay.margin, { b: 90 }) }
    : { showlegend: true, legend: { orientation: 'v', x: 1.02, xanchor: 'left', y: 1, yanchor: 'top', title: { text }, itemsizing: 'constant' }, margin: Object.assign({}, lay.margin, { r: 150 }) };
}
function colorGroups(colorBy) {
  const V = S.grid.v;
  if (colorBy === 'phase') return PHASES.map((p, pi) => ({ name: p[1], color: phColor(pi), test: i => S.ev.ph[i] === pi }));
  if (S.modes) return S.modes.values.map(v => ({ name: modeName(v), color: modeColor(v), test: i => V.mode[i] === v }));
  return [{ name: '전체', color: '#007aff', test: () => true }];
}
function groupTraces(idx, get, colorBy, base) {
  const out = [], markers = /markers/.test(base.mode || '');
  for (const gr of colorGroups(colorBy)) {
    const X = [], Y = [], Z = [], TX = [];
    const push = i => { X.push(get.x(i)); Y.push(get.y(i)); if (get.z) Z.push(get.z(i)); if (get.text) TX.push(get.text(i)); };
    let prevIn = false, any = false;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], inn = gr.test(i);
      if (inn) { if (!prevIn && k > 0 && !markers) push(idx[k - 1]); push(i); any = true; }
      else if (prevIn && !markers) { X.push(null); Y.push(null); if (get.z) Z.push(null); if (get.text) TX.push(''); }
      prevIn = inn;
    }
    if (!any) continue;
    const tr = Object.assign({ name: gr.name, legendgroup: gr.name, x: X, y: Y }, base);
    tr.line = { color: gr.color, width: base.width || 2.5 };
    if (markers) tr.marker = { color: gr.color, size: base.msize || 3, opacity: 0.7 };
    if (get.z) tr.z = Z;
    if (get.text) { tr.text = TX; tr.hoverinfo = 'text'; }
    delete tr.width; delete tr.msize;
    out.push(tr);
  }
  return out;
}
function ptHover(i) {
  const g = S.grid, V = g.v, alt = V.alt_msl || V.alt_wgs;
  return `${fmtT(g.t[i])}<br>위도 ${f(V.lat?.[i], 6)} 경도 ${f(V.lon?.[i], 6)}<br>고도 ${f(alt?.[i], 1)} m · RA ${f(V.radalt?.[i], 1)} m<br>GS ${f(V.gs?.[i], 1)} · EAS ${f(V.eas?.[i], 1)} km/h<br><b>${esc(modeName(V.mode?.[i]))}</b> · ${PHASES[S.ev.ph[i]][1]}`;
}
function trackTraces(a, b, colorBy, step = 1) {
  const V = S.grid.v;
  if (!V.lat || !V.lon) return [];
  const idx = []; for (let i = a; i <= b; i += step) idx.push(i);
  const alt = V.alt_msl || V.alt_wgs;
  const T = 'scatter';
  if (colorBy === 'alt' && alt)
    return [{ type: T, mode: 'markers', x: idx.map(i => V.lon[i]), y: idx.map(i => V.lat[i]), text: idx.map(ptHover), hoverinfo: 'text',
      marker: { size: 4, color: idx.map(i => alt[i]), colorscale: 'Viridis', showscale: true, colorbar: { title: { text: '고도 m' } } }, name: '고도' }];
  return groupTraces(idx, { x: i => V.lon[i], y: i => V.lat[i], text: ptHover }, colorBy, { type: T, mode: 'lines' });
}
/* 구간 선택: 전체 / 비행별(이륙 시작 1분 전 ~ 착륙활주 끝 1분 뒤) */
function flightRanges() {
  const g = S.grid, m = Math.round(60 / g.dt), out = [{ label: '전체', a: 0, b: g.N - 1 }];
  for (const e of S.ev.TO) {
    const ld = S.ev.LD.find(l => l.D > e.L);
    const a = Math.max(0, e.R - m), b = ld ? Math.min(g.N - 1, ld.E + m) : g.N - 1;
    out.push({ label: `비행 #${e.k} (${fmtT(g.t[a])} ~ ${fmtT(g.t[b])})`, a, b });
  }
  return out;
}
/* 보고서·발표 자료: 타임라인에서 구간을 골라 두었어도 "전체" 비행경로 */
function selectWholeRange() { const sel = $('#trkRange'); fillRangeSel(sel); const i = [...sel.options].findIndex(o => o.textContent === '전체'); if (i >= 0) sel.value = String(i); }
function fillRangeSel(sel) {
  const v = sel.value, R = flightRanges();
  if (S.view) { const { a, b } = viewIdx(); R.unshift({ label: `타임라인 선택 구간 (${fmtT(S.grid.t[a])} ~ ${fmtT(S.grid.t[b])})`, a, b }); }
  sel.innerHTML = R.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join('');
  if (sel._ver !== S.viewVer) { sel.value = '0'; sel._ver = S.viewVer; }       // 타임라인 구간이 바뀌면 그것을 고름
  else if (v && +v < R.length) sel.value = v;
  return R[+sel.value || 0];
}
function eventsIn(a, b) { const t0 = S.grid.t[a], t1 = S.grid.t[b]; return [...S.ev.TO.filter(e => e.pts.L.t >= t0 && e.pts.L.t <= t1), ...S.ev.LD.filter(e => e.pts.D.t >= t0 && e.pts.D.t <= t1)]; }
function altKeys() { return ['alt_msl', 'alt_wgs', 'radalt'].filter(k => S.grid.v[k]); }
function eventPointTraces(list) {
  const defs = { R: ['이륙시작', 'triangle-up', EVC().R], L: ['이륙(WOW)', 'diamond', EVC().L], C: ['이륙완료', 'star', EVC().C],
    A: ['접근 기준높이', 'triangle-down', EVC().A], D: ['접지', 'x', EVC().D], E: ['착륙활주 끝', 'square', FG()] };
  const out = [];
  for (const [key, [nm, sym, col]] of Object.entries(defs)) {
    const ps = list.map(e => e.pts[key] ? [e, e.pts[key]] : null).filter(p => p && isFinite(p[1].lat));
    if (!ps.length) continue;
    out.push({ type: 'scatter', mode: 'markers', name: nm, x: ps.map(p => p[1].lon), y: ps.map(p => p[1].lat),
      hovertext: ps.map(p => `${nm} ${p[0].k}<br>${fmtT(p[1].t)}<br>${f(p[1].lat, 6)}, ${f(p[1].lon, 6)}<br>GS ${f(p[1].gs, 1)} km/h`), hoverinfo: 'text',
      marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: 1 } } });
  }
  return out;
}
function geoLayout(lat0) {
  const c = Math.cos((lat0 || 0) * Math.PI / 180) || 1;
  return { margin: { l: 70, r: 20, t: 20, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.12 },
    xaxis: { title: { text: '경도 (°)' }, tickformat: '.4f' }, yaxis: { title: { text: '위도 (°)' }, tickformat: '.4f', scaleanchor: 'x', scaleratio: 1 / c } };
}
function renderTrack() {
  const g = S.grid, V = g.v;
  const r = fillRangeSel($('#trkRange'));
  const ak = altKeys(), asel = $('#trkAlt'), av = asel.value;
  asel.innerHTML = ak.map(k => `<option value="${k}">${esc(S.sig[k].label)}</option>`).join('');
  if (ak.includes(av)) asel.value = av;
  const altK = asel.value, alt = V[altK];
  const colorBy = $('input[name=trkColor]:checked').value, cb2 = colorBy === 'alt' ? 'mode' : colorBy;
  const evs = $('#trkEvents').checked ? eventsIn(r.a, r.b) : [];
  // ① 평면 경로
  if (!V.lat || !V.lon) { note($('#trkPlot'), '위도·경도 열을 지정하세요.'); note($('#trk3d'), ''); }
  else {
    clearNote($('#trkPlot'));
    const idx = stepIdx(r.a, r.b, PATH_PTS), st = idx[1] - idx[0] || 1;
    const data = [...rwyTraces(), ...trackTraces(r.a, r.b, colorBy, st), ...eventPointTraces(evs)];
    const lay = geoLayout(V.lat[r.a] || V.lat.find(isFinite));
    lay.title = { text: '평면 경로 (가로=경도, 세로=위도)', font: { size: 12 } }; lay.margin.t = 34;
    if (colorBy !== 'alt') Object.assign(lay, modeLegend(lay, colorBy === 'phase' ? '비행구간' : '비행조종방식'));
    mapImages(lay);
    drawPlot($('#trkPlot'), data, lay);
    // ② 3D 경로 — 평면·고도 프로필을 먼저 보이고 바로 뒤에 그림 (WebGL 을 만드는 데 시간이 걸림, 그래픽 카드 없는 PC·VDI)
    if (!alt) note($('#trk3d'), '고도 열이 없습니다.');
    else { S._t3dDone = 0; cancelAnimationFrame(S._t3d); const G0 = S.grid; S._t3d = requestAnimationFrame(() => setTimeout(() => {
      if (S.grid !== G0 || curTab !== 'trk') { S._t3dDone = performance.now(); return; }   // 그 사이 다시 분석·파일 빼기·탭 바꿈
      clearNote($('#trk3d'));
      const i3 = stepIdx(r.a, r.b, 4000);   // 3D 는 전체 모양 보기용 (WebGL 부담)
      let lo = [Infinity, -Infinity], la = [Infinity, -Infinity], al = [Infinity, -Infinity];
      for (const i of i3) { const x = V.lon[i], y = V.lat[i], z = alt[i]; if (isFinite(x)) { lo = [Math.min(lo[0], x), Math.max(lo[1], x)]; la = [Math.min(la[0], y), Math.max(la[1], y)]; } if (isFinite(z)) al = [Math.min(al[0], z), Math.max(al[1], z)]; }
      const ex = Math.max(0.1, +$('#trkEx').value || 1);
      const dx = (lo[1] - lo[0]) * 111320 * Math.cos(la[0] * Math.PI / 180), dy = (la[1] - la[0]) * 111320, dz = (al[1] - al[0]) * ex;
      const mx = Math.max(dx, dy, dz, 1);
      const d3 = colorBy === 'alt'
        ? [{ type: 'scatter3d', mode: 'lines', x: i3.map(i => V.lon[i]), y: i3.map(i => V.lat[i]), z: i3.map(i => alt[i]), text: i3.map(ptHover), hoverinfo: 'text', name: '고도',
            line: { width: 5, color: i3.map(i => alt[i]), colorscale: 'Viridis' } }]
        : groupTraces(i3, { x: i => V.lon[i], y: i => V.lat[i], z: i => alt[i], text: ptHover }, cb2, { type: 'scatter3d', mode: 'lines', width: 5 });
      d3.unshift(...airspace3d(al[0]));
      d3.unshift({ type: 'scatter3d', mode: 'lines', name: '지면 투영', x: i3.map(i => V.lon[i]), y: i3.map(i => V.lat[i]), z: i3.map(() => al[0]), line: { color: '#bdc1c6', width: 2 }, hoverinfo: 'skip', showlegend: false });
      const D3 = { R: ['이륙시작', EVC().R], L: ['이륙', EVC().L], C: ['이륙완료', EVC().C], A: ['접근 기준높이', EVC().A], D: ['접지', EVC().D], E: ['착륙활주 끝', FG()] };
      for (const [k, [nm, col]] of Object.entries(D3)) {
        const ps = evs.map(e => e.pts[k]).filter(p => p && isFinite(p.lat));
        if (ps.length) d3.push({ type: 'scatter3d', mode: 'markers', name: nm, x: ps.map(p => p.lon), y: ps.map(p => p.lat), z: ps.map(p => p[altK]),
          hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { size: 5, color: col } });
      }
      drawPlot($('#trk3d'), d3, {
        margin: { l: 0, r: 0, t: 34, b: 0 }, title: { text: `3D 경로 (수직 ${ex}배 과장)`, font: { size: 12 } }, showlegend: false,
        scene: { aspectmode: 'manual', aspectratio: { x: dx / mx, y: dy / mx, z: Math.max(dz / mx, 0.05) },
          xaxis: { title: { text: '경도' }, tickformat: '.3f' }, yaxis: { title: { text: '위도' }, tickformat: '.3f' }, zaxis: { title: { text: S.sig[altK].label + ' (m)' } } },
      });
      S._t3dDone = performance.now();
    }, 0)); }
  }
  // ③ 고도 프로필 (가로 = 이동 거리)
  if (!alt || !V.gs) { note($('#trkProf'), '고도·GS 열이 있어야 그립니다.'); return; }
  clearNote($('#trkProf'));
  const cd = cumDist(r.a, r.b), idx = stepIdx(r.a, r.b, PATH_PTS);
  const T = 'scatter';
  const data = groupTraces(idx, { x: i => cd[i - r.a] / 1000, y: i => alt[i], text: ptHover }, cb2, { type: T, mode: 'lines' });
  // 더 그릴 신호: 고도 위 편집기 ◧ 왼쪽(고도와 같은 눈금) / ◨ 오른쪽(따로 눈금). 기본 = 레이더 고도 (v0.26 → v0.27 편집)
  if (!S.prAxes) S.prAxes = { L: V.radalt ? ['radalt'] : [], R: [] };
  const sp = seriesPal(), PC = [FG(), sp[2], sp[7], sp[4], sp[3], sp[6]],     // v0.56: 그래프 선 색 순서 (테마 따름)
    prL = S.prAxes.L.filter(k => V[k] && k !== altK), prR = S.prAxes.R.filter(k => V[k] && k !== altK), prCol = {};
  const idx2 = stepIdx(r.a, r.b, 6000);     // 더 그리는 선은 WebGL 없이 (보조 축과 WebGL 을 같이 쓰면 다시 그릴 때 셰이더 오류, v0.27.1)
  [...prL, ...prR].forEach((k, j) => { prCol[k] = k === 'radalt' ? FG() : PC[j % PC.length];
    data.push({ type: 'scatter', mode: 'lines', name: S.sig[k].label + (prR.includes(k) ? ' (오른쪽 축)' : ''), x: idx2.map(i => cd[i - r.a] / 1000), y: idx2.map(i => V[k][i]), yaxis: prR.includes(k) ? 'y2' : 'y',
      line: { color: prCol[k], width: 2, dash: prR.includes(k) ? 'dash' : 'dot' }, hoverinfo: 'x+y+name' }); });
  axisChips($('#prAxEd'), S.prAxes, () => { saveLS('fta.prAxes', S.prAxes); renderTrack(); }, { color: k => prCol[k] });
  const defs = { R: ['이륙시작', 'triangle-up', EVC().R], L: ['이륙', 'diamond', EVC().L], C: ['이륙완료', 'star', EVC().C], A: ['접근 기준높이', 'triangle-down', EVC().A], D: ['접지', 'x', EVC().D], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const ps = evs.map(e => e.pts[k]).filter(p => p && p.i >= r.a && p.i <= r.b);
    if (ps.length) data.push({ type: 'scatter', mode: 'markers', name: nm, x: ps.map(p => cd[p.i - r.a] / 1000), y: ps.map(p => p[altK]), hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { symbol: sym, size: 11, color: col } });
  }
  const asShapes = [], asAnn = [];
  if (altK === 'alt_msl' || altK === 'alt_wgs') airspaces().filter(a => a.check).forEach((a, i) => { const L = asLimits(a), col = asColor(a, i);
    for (const [z, nm] of [[L.hi, '상한'], [L.lo, '하한']]) if (isFinite(z)) { asShapes.push({ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: z, y1: z, line: { color: col, width: 1.5, dash: 'dash' } });
      asAnn.push({ xref: 'paper', x: 1, y: z, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `${esc(a.name || '공역')} ${nm} ${nm === '상한' ? a.ceil : a.floor} ${a.unit || 'ft'}`, font: { size: 10, color: col } }); } });
  drawPlot($('#trkProf'), data, { margin: { l: 70, r: prR.length ? 70 : 20, t: 34, b: 50 }, title: { text: '고도 프로필 (가로 = 이동 거리, GS 적분)', font: { size: 12 } }, hovermode: 'closest', shapes: asShapes, annotations: asAnn,
    legend: { orientation: 'h', y: -0.25 }, xaxis: { title: { text: '이동 거리 (km)' } }, yaxis: { title: { text: [altK, ...prL].map(k => S.sig[k].label + ((S.sig[k].unit || 'm') === 'm' ? '' : ` [${S.sig[k].unit}]`)).join(' · ') + ' (m)' }, rangemode: 'tozero' },
    ...(prR.length ? { yaxis2: { overlaying: 'y', side: 'right', showgrid: false, rangemode: 'tozero', title: { text: prR.map(k => S.sig[k].label + (S.sig[k].unit ? ` [${S.sig[k].unit}]` : '')).join(' · ') } } } : {}) });
  renderAsCheck();
}
/* ---------- 교차 그래프 (X-Y) ---------- */
const XY_PRESETS = [['alt_msl', 'eas', '고도-EAS (비행영역)'], ['gs', 'eas', 'EAS-GS'], ['radalt', 'gs', '레이더고도-GS (이착륙)'], ['alt_msl', 'gs', '고도-GS'],
  ['aoa', 'eas', '받음각-EAS'], ['nz', 'eas', '하중계수-EAS (V-n)'], ['aos', 'roll', '옆미끄럼각-롤각'], ['aoa', 'pitch', '받음각-피치각']];
function renderXY() {
  const g = S.grid, V = g.v, keys = Object.keys(V);
  const r = fillRangeSel($('#xyRange'));
  const sel = $('#xyX'), xv = sel.value || (V.eas ? 'eas' : keys[0]);
  sel.innerHTML = keys.map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ' [' + esc(S.sig[k].unit) + ']' : ''}</option>`).join('');
  sel.value = keys.includes(xv) ? xv : keys[0];
  if (!S.xyAxes) S.xyAxes = { L: [V.alt_msl ? 'alt_msl' : keys[0]], R: [] };
  axisChips($('#xyAxEd'), S.xyAxes, () => { saveLS('fta.xyAxes', S.xyAxes); renderXY(); });
  $('#xyPresets').innerHTML = XY_PRESETS.filter(([y, x]) => V[x] && V[y]).map(([y, x, nm]) => `<button class="btn sub" data-xy="${x},${y}" style="margin:2px">${nm}</button>`).join('');
  const zs = $('#xyZ'), zv = zs.value;
  zs.innerHTML = '<option value="">없음 (2D)</option>' + keys.map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ' [' + esc(S.sig[k].unit) + ']' : ''}</option>`).join('');
  zs.value = keys.includes(zv) ? zv : '';
  const xk = sel.value, X = V[xk];
  const colorBy = $('input[name=xyColor]:checked').value, mode = $('#xyLines').checked ? 'lines' : 'markers';
  if (zs.value) { renderXY3d(xk, zs.value, colorBy, mode, r); return; }
  { const dv = $('#xyPlot'); if (dv._is3d && dv.data) { Plotly.purge(dv); dv._pq = null; dv._spBound = dv._lbBound = false; } }      // 3D → 2D
  const SYM = ['circle', 'diamond', 'square', 'triangle-up', 'cross', 'x'];
  const data = [];
  let j = 0;
  const nY = Math.max(1, S.xyAxes.L.filter(k => V[k]).length + S.xyAxes.R.filter(k => V[k]).length);
  for (const sd of ['L', 'R']) for (const yk of S.xyAxes[sd].filter(k => V[k])) {
    const Y = V[yk], ya = sd === 'R' ? 'y2' : 'y', sym = SYM[j % SYM.length], nm = S.sig[yk].label;
    const idx = stepIdx(r.a, r.b, mode === 'markers' ? Math.max(800, Math.floor(XY_PTS / nY)) : XY_PTS).filter(i => isFinite(X[i]) && isFinite(Y[i]));     // 점 그림은 그림 하나에 합쳐 8000 점까지 (점마다 화면 요소, v0.29)
    const hov = i => `${esc(S.sig[xk].label)} ${f(X[i], 2)}<br>${esc(nm)} ${f(Y[i], 2)}<br>${ptHover(i)}`;
    if (colorBy === 'time') data.push({ type: 'scatter', mode, x: idx.map(i => X[i]), y: idx.map(i => Y[i]), text: idx.map(hov), hoverinfo: 'text', name: nm, yaxis: ya,
      marker: { size: 4, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: 1, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], text: hov }, colorBy, { type: 'scatter', mode, msize: 4, width: 1.5 })) {
      tr.yaxis = ya; tr.marker = Object.assign(tr.marker || {}, { symbol: sym }); tr.name = (S.xyAxes.L.length + S.xyAxes.R.length > 1 ? nm + ' · ' : '') + tr.name; data.push(tr);
    }
    j++;
  }
  const t = ks => ks.filter(k => S.sig[k]).map(k => S.sig[k].label + (S.sig[k].unit ? ` (${S.sig[k].unit})` : '')).join(' · ');
  const lay = { margin: { l: 70, r: S.xyAxes.R.length ? 70 : 20, t: 20, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.15, itemsizing: 'constant' },
    xaxis: { title: { text: t([xk]) } }, yaxis: { title: { text: t(S.xyAxes.L) } } };
  if (S.xyAxes.R.length) lay.yaxis2 = { overlaying: 'y', side: 'right', title: { text: t(S.xyAxes.R) }, showgrid: false };
  drawPlot($('#xyPlot'), data, lay);
}
/* 교차 그래프 Z축 (v0.31): X·Y·Z 3D 점(선). 색 구분은 2D 와 같음. WebGL 그림판이라 탭을 떠나면 비움 */
function renderXY3d(xk, zk, colorBy, mode, r) {
  const g = S.grid, V = g.v, X = V[xk], Z = V[zk], div = $('#xyPlot');
  const ys = [...S.xyAxes.L, ...S.xyAxes.R].filter(k => V[k]);
  if (!ys.length) { note(div, '세로(Y) 신호를 하나 이상 고르세요.'); return; }
  clearNote(div);
  if (div.data && !div._is3d) { Plotly.purge(div); div._pq = null; div._spBound = div._lbBound = false; }      // 2D → 3D 바꿀 때 그림판 새로
  const lab = k => S.sig[k].label + (S.sig[k].unit ? ` (${S.sig[k].unit})` : '');
  const SYM = ['circle', 'diamond', 'square', 'cross', 'x'], data = [];
  ys.forEach((yk, j) => {
    const Y = V[yk], nm = S.sig[yk].label, sym = SYM[j % SYM.length];
    const idx = stepIdx(r.a, r.b, Math.max(1000, Math.floor(XY_PTS / ys.length))).filter(i => isFinite(X[i]) && isFinite(Y[i]) && isFinite(Z[i]));
    const hov = i => `${esc(S.sig[xk].label)} ${f(X[i], 2)}<br>${esc(nm)} ${f(Y[i], 2)}<br>${esc(S.sig[zk].label)} ${f(Z[i], 2)}<br>${ptHover(i)}`;
    if (colorBy === 'time') data.push({ type: 'scatter3d', mode, name: nm, x: idx.map(i => X[i]), y: idx.map(i => Y[i]), z: idx.map(i => Z[i]), text: idx.map(hov), hoverinfo: 'text',
      marker: { size: 2.5, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: 2, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], z: i => Z[i], text: hov }, colorBy, { type: 'scatter3d', mode, msize: 2.5, width: 3 })) {
      tr.marker = Object.assign(tr.marker || {}, { symbol: sym }); if (ys.length > 1) tr.name = nm + ' · ' + tr.name; data.push(tr);
    }
  });
  drawPlot(div, data, { margin: { l: 0, r: 0, t: 10, b: 0 }, legend: { orientation: 'h', y: -0.02, itemsizing: 'constant' },
    scene: { aspectmode: 'cube', xaxis: { title: { text: lab(xk) } }, yaxis: { title: { text: ys.map(lab).join(' · ') } }, zaxis: { title: { text: lab(zk) } } } });
}
/* ---------- 이착륙 측면 프로필: 높이 vs 활주로 거리, 기준높이·활공각 ---------- */
/* 이착륙 경로 (v0.26): 진행 방향이 왼쪽 → 오른쪽이 되도록 활주로(또는 활주 방향) 기준으로 돌려 그림.
 * 위 = 평면 경로 (가로 = 진행 거리, 세로 = 중심선 편차, + = 오른쪽), 아래 = 높이 (레이더 고도 · 고도 − 지면). 두 칸은 가로축을 같이 씀.
 * 가로 0 = 쓴 활주로의 시단 (활주로가 없으면 이륙은 이륙 시작, 착륙은 접지) */
/* 그림용 활주로 (v0.63): 판정에 쓴 활주로, 없으면 그림에 그리는 활주로(등록 · 추정) 중 이륙(접지) 근처 위치에서 가까운 것 — 그림 · 표시에만 씀 */
function evtRwy(e) {
  if (e.rwy) return { G: e.rwy, dir: e.dir, disp: false };
  if (e._dispRwy !== undefined) return e._dispRwy;
  const g = S.grid, V = g.v, P = e.type === 'to' ? e.L : e.D, w = Math.round(10 / g.dt);
  let G = null;
  if (V.lat && V.lon) for (let k = 0; k <= w && !G; k++) for (const j of [P - k, P + k]) if (j >= 0 && j < g.N && isFinite(V.lat[j]) && isFinite(V.lon[j])) { G = pickRunwayIn(shownRunways(), V.lat[j], V.lon[j]); break; }
  const [p, q] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : e.D];
  return (e._dispRwy = G ? { G, dir: rwyDirOn(g, G, p, q), disp: true } : null);
}
function evtFrame(e, i0, i1) {
  const g = S.grid, V = g.v, RW = evtRwy(e), G = RW && RW.G, dir = RW && RW.dir;
  if (G && V.lat && V.lon) return { pos: i => rwyPos(G, V.lat[i], V.lon[i], dir), x0: 0, len: G.len, name: `활주로 ${dir > 0 ? G.n1 : G.n2} 시단`, hdg: dir > 0 ? G.hdg : (G.hdg + 180) % 360,
    G, dir, disp: RW.disp, ends: dir > 0 ? [G.n1, G.n2] : [G.n2, G.n1] };
  if (V.lat && V.lon) {           // 활주로 없음: 활주 구간의 처음 → 끝 방향
    const [p, q] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
    const ok = i => isFinite(V.lat[i]) && isFinite(V.lon[i]);
    if (ok(p) && ok(q) && hav(V.lat[p], V.lon[p], V.lat[q], V.lon[q]) > 20) {
      const ky = 111320, kx = ky * Math.cos(V.lat[p] * D2R), en = i => [(V.lon[i] - V.lon[p]) * kx, (V.lat[i] - V.lat[p]) * ky];
      const d = en(q), L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L];
      return { pos: i => { if (!ok(i)) return { along: NaN, cross: NaN }; const a = en(i); return { along: a[0] * u[0] + a[1] * u[1], cross: a[0] * u[1] - a[1] * u[0] }; },
        x0: 0, len: NaN, name: e.type === 'to' ? '이륙 시작' : '접지', hdg: (Math.atan2(u[0], u[1]) * R2D + 360) % 360 };
    }
  }
  if (V.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDist(i0, i1), off = cd[base - i0] || 0;
    return { pos: i => ({ along: cd[Math.min(i1, Math.max(i0, i)) - i0] - off, cross: NaN }), x0: 0, len: NaN, name: `${e.type === 'to' ? '이륙 시작' : '접지'} (GS 적분)`, hdg: NaN, noPlan: true };
  }
  return null;
}
/* AGL (v0.50, 사용자 정의): 이착륙 높이 = 지금 WGS84 고도 − 활주로 중앙점 WGS84 고도
 *   중앙점 고도는 활주로 설정의 '중앙점 WGS84 고도' (측량값). 비어 있으면 자료에서 추정: 활주(지상) 중 WGS84 고도 − 레이더 고도의 중앙값 */
function rwyElev(e) {
  const g = S.grid, V = g.v; if (!V.alt_wgs) return null;
  if (e.rwy && isFinite(e.rwy.elev)) return { v: e.rwy.elev, src: '활주로 설정' };
  const [a, b] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
  const xs = []; for (let i = Math.max(0, a); i <= Math.min(g.N - 1, b); i++) { const h = V.alt_wgs[i], r = V.radalt ? V.radalt[i] : 0; if (isFinite(h) && isFinite(r)) xs.push(h - r); }
  if (!xs.length) return null; xs.sort((x, y) => x - y);
  return { v: xs[xs.length >> 1], src: '자료 추정 (지상 활주 WGS84 − RALT)' };
}
function aglOf(e) { const el = rwyElev(e), A = S.grid.v.alt_wgs; return el ? { f: i => A[i] - el.v, el } : null; }
/* 경로 · 높이 변화 그림 구간 (v0.50, 사용자 요청)
 *   이륙: 이륙대기점(브레이크 해제, 없으면 이륙시작) ~ 반대쪽 활주로 끝(EOR) + 216 m
 *   착륙: 진입 쪽 활주로 끝(EOR) 216 m 앞 ~ 완전 정지 (없으면 착륙활주 끝)
 *   활주로가 없거나 그 지점을 못 찾으면: 이륙 ~ 높이 15 m, 착륙 = 접지 전 높이 15 m 부터 */
const PROF_H = 15, PROF_EOR = 216, PLAN_Y = 40;      // PLAN_Y: 평면 경로 중심선 편차 축 ± m (v0.64)
/* 이륙 정보 (v0.50, 사용자 요청) — 모두 이륙대기점(브레이크 해제, 없으면 이륙시작)부터
 *   지상활주 거리: → 좌 · 우 주륜 WOW 가 모두 떨어진 순간 (주륜 열이 없으면 모든 바퀴 이륙)
 *   RALT 15 m 거리: → 레이더 고도가 처음 15 m 이상
 *   이륙대기점 ↔ 활주로 EOR: 시작 쪽 활주로 끝에서 활주로 방향 거리 · 직선 거리 · 중심선 편차 */
function toInfo(e) {
  if (!e || e.type !== 'to') return null;
  const g = S.grid, V = g.v, rb = e.pts.r_brake, AT = atoSeg(e), a = AT ? AT.a : rb && rb.i >= 0 ? rb.i : e.R;     // v0.64: 자동이륙 방식이 있으면 그 시작이 기준 (활주이동 제외)
  const ws = ['wow_l', 'wow_r'].map(k => e.wh && e.wh[k]).filter(Boolean), m = ws.length ? ws.reduce((x, y) => (y.t > x.t ? y : x)) : null;
  const mi = m ? m.i : e.L, d = (i, j) => ({ i: j, t: g.t[j], gs: distGS(i, j), geo: distGeo(i, j) });
  let r15 = -1; if (V.radalt) for (let i = a, n = Math.min(g.N - 1, e.L + Math.round(300 / g.dt)); i <= n; i++) if (V.radalt[i] >= PROF_H && i >= e.L - Math.round(2 / g.dt)) { r15 = i; break; }
  let hold = null; const G = e.rwy;
  if (G && V.lat && V.lon && isFinite(V.lat[a]) && isFinite(V.lon[a])) {
    const q = rwyPos(G, V.lat[a], V.lon[a], e.dir), [la, lo] = e.dir > 0 ? [G.la1, G.lo1] : [G.la2, G.lo2];
    hold = { along: q.along, cross: q.cross, direct: hav(V.lat[a], V.lon[a], la, lo), end: e.dir > 0 ? G.n1 : G.n2 };
  }
  return { a, aName: AT ? '자동이륙 시작' : rb ? '브레이크 해제' : '이륙시작', main: Object.assign(d(a, mi), { src: ws.length === 2 ? '좌 · 우 주륜 모두' : ws.length ? `${ws.length === 1 && e.wh.wow_l ? '좌' : '우'} 주륜만 있음` : '주륜 WOW 없음 → 모든 바퀴 이륙' }),
    r15: r15 >= 0 ? d(a, r15) : null, hold };
}
/* 자동이륙 방식 구간 (v0.63, 사용자 요청): 이륙(WOW) 순간 또는 그 앞에서 가장 가까운 자동이륙 방식 연속 구간 [a, b]. 방식 열·자동이륙 값이 없으면 null */
function atoSeg(e) {
  const g = S.grid, V = g.v, am = S.cfg.atoMode, ato = am === '' || am == null ? NaN : parseFloat(am);
  if (!e || e.type !== 'to' || !V.mode || !isFinite(ato)) return null;
  const is = i => Math.abs(V.mode[i] - ato) < 1e-9, lo = Math.max(0, Math.min(e.R, e.L) - Math.round(120 / g.dt));
  let j = e.L; while (j >= lo && !is(j)) j--; if (j < lo) return null;
  let a = j, b = j; while (a > 0 && is(a - 1)) a--; while (b < g.N - 1 && is(b + 1)) b++;
  return { a, b, is };
}
function profRange(e, i0, i1, F, hOf) {
  const g = S.grid, lim = Math.round(300 / g.dt), lo = F.noPlan ? i0 : 0, hi = F.noPlan ? i1 : g.N - 1, cl = i => Math.min(hi, Math.max(lo, i));     // 위경도 좌표면 탭 시간 창 밖(정지 등)도 그림
  const rwy = isFinite(F.len), al = i => F.pos(i).along;
  if (e.type === 'to') {
    const rb = e.pts && e.pts.r_brake, A = atoSeg(e);       // v0.63: 자동이륙 방식이 있으면 그 시작부터 (활주이동 구간은 그리지 않음)
    const a = A ? A.a : rb && rb.i >= 0 ? rb.i : e.R, aName = A ? '자동이륙 시작' : rb ? '이륙대기' : '이륙시작';
    if (rwy) { const X = F.len + PROF_EOR; for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) { const x = al(i); if (isFinite(x) && x >= X) return { a: cl(a), b: cl(i), aName, bName: `반대쪽 EOR + ${PROF_EOR} m` }; } }
    let b = -1; for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { b = i; break; } }
    return { a: cl(a), b: cl(b >= 0 ? b : e.C > 0 ? e.C : e.L), aName, bName: b >= 0 ? `높이 ${PROF_H} m${rwy ? ' (EOR + 216 m 전에 자료 끝)' : ''}` : e.C > 0 ? '이륙완료' : '이륙' };
  }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D, bName = e.stop ? '정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝';
  if (rwy) {      // 접지에서 거꾸로: 시단 거리가 처음 −216 m 아래로 내려가는 곳 = 진입 쪽 EOR 216 m 앞
    for (let i = e.D; i > Math.max(lo + 1, e.D - lim); i--) { const q = al(i), r = al(i - 1); if (isFinite(q) && isFinite(r) && q >= -PROF_EOR && r < -PROF_EOR) return { a: cl(i), b: cl(b), aName: `진입 EOR − ${PROF_EOR} m`, bName }; }
  }
  let a = -1; for (let i = e.D - 1; i > Math.max(lo, e.D - lim); i--) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { a = i; break; } }
  return { a: cl(a >= 0 ? a : e.A > 0 ? e.A : e.D), b: cl(b), aName: a >= 0 ? `높이 ${PROF_H} m (EOR − 216 m 지점 못 찾음)` : '접근 기준높이', bName };
}
/* 이착륙 그림 틀 (v0.64): 좌표(F) · 높이 함수(hOf) · 그림 구간(PR). 이착륙 탭의 모든 그래프(경로 · 높이 · 바람 · 위치도 · 시간 그래프)가 이 구간(PR)을 같이 씀 */
function profCtx(e, i0, i1) {
  const g = S.grid, V = g.v, F = evtFrame(e, i0, i1);
  const hk = V.alt_msl ? 'alt_msl' : V.alt_wgs ? 'alt_wgs' : null;
  if (!F) return { err: '위치(위도·경도) 또는 GS 열이 없습니다.' };
  if (!V.radalt && !hk) return { err: '높이(레이더 고도·고도) 열이 없습니다.' };
  const r = e.type === 'to' ? e.L : e.D;
  const gref = hk ? V[hk][r] - (V.radalt && isFinite(V.radalt[r]) ? V.radalt[r] : 0) : 0;   // (WGS84 고도가 없을 때만) 지면 고도 = 이륙(접지) 순간 고도 − RA
  const AG = aglOf(e);                // v0.50: AGL = WGS84 고도 − 활주로 중앙점 WGS84 고도
  const hOf = i => V.radalt && isFinite(V.radalt[i]) ? V.radalt[i] : AG ? AG.f(i) : hk ? V[hk][i] - gref : NaN;
  return { F, hk, gref, AG, hOf, PR: profRange(e, i0, i1, F, hOf) };
}
function renderSideProfile(e, i0, i1) {
  const div = $('#evtProf'), g = S.grid, V = g.v, c = S.cfg;
  const PC = profCtx(e, i0, i1);
  if (PC.err) { note(div, PC.err); return; }
  clearNote(div);
  const { F, hk, gref, AG, PR } = PC; div._prof = PR;
  const idx = stepIdx(PR.a, PR.b, 6000), P = new Map(idx.map(i => [i, F.pos(i)]));
  const pp = i => P.get(i) || F.pos(i), xOf = i => pp(i).along;
  const data = [], mk = [];
  const AT = e.type === 'to' ? atoSeg(e) : null, pIdx = AT ? idx.filter(i => i >= AT.a && i <= AT.b) : idx;      // v0.63: 이륙 평면 경로 = 자동이륙 방식 구간만
  if (!F.noPlan) data.push(...groupTraces(pIdx, { x: xOf, y: i => pp(i).cross, text: ptHover }, 'mode', { type: 'scatter', mode: 'lines', width: 3, xaxis: 'x', yaxis: 'y' }));
  if (V.radalt) data.push({ type: 'scatter', mode: 'lines', name: 'RALT (레이더 고도)', x: idx.map(xOf), y: idx.map(i => V.radalt[i]), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[0], width: 2 } });
  if (AG) data.push({ type: 'scatter', mode: 'lines', name: `AGL (WGS84 − 활주로 중앙 ${f(AG.el.v, 1)} m)`, x: idx.map(xOf), y: idx.map(AG.f), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[7], width: 1.8, dash: 'dash' } });
  else if (hk) data.push({ type: 'scatter', mode: 'lines', name: `${S.sig[hk].label} − 지면 (WGS84 고도 없음)`, x: idx.map(xOf), y: idx.map(i => V[hk][i] - gref), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[7], width: 1.6, dash: 'dash' } });
  const xs = idx.map(xOf).filter(isFinite); if (!xs.length) { note(div, '위치 값이 없습니다.'); return; }
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  const shapes = [], rAnn = [];
  if (isFinite(F.len)) {
    const w = rwyWidthOf(F.G, c);         // v0.64: 활주로 설정의 폭 (비우면 설정 rwyWidth)
    if (!F.noPlan) {           // v0.63: 활주로 전체가 보이게 (착륙은 정지 뒤 남은 활주로까지) · 양 끝 번호 · 범례
      x0 = Math.min(x0, 0); x1 = Math.max(x1, F.len);
      shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: -w / 2, y1: w / 2, layer: 'below', fillcolor: isDark() ? 'rgba(174,174,178,0.30)' : 'rgba(99,99,102,0.22)', line: { color: '#8e8e93', width: 1.2 } },
        { type: 'line', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: 0, y1: 0, layer: 'below', line: { color: isDark() ? '#e5e5ea' : '#fff', width: 1.5, dash: 'dash' } });
      F.ends.forEach((n, k) => n && rAnn.push({ xref: 'x', yref: 'y', x: k ? F.len : 0, y: 0, xanchor: k ? 'right' : 'left', yanchor: 'middle', xshift: k ? -4 : 4, showarrow: false,
        text: `<b>${esc(n)}</b>`, font: { size: 11, color: FG() }, bgcolor: isDark() ? 'rgba(28,28,30,0.75)' : 'rgba(255,255,255,0.8)' }));
      data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], xaxis: 'x', yaxis: 'y', hoverinfo: 'skip', name: `활주로 ${F.G.label} (${f(F.len, 0)} × ${f(w, 0)} m)${F.disp ? ' · 그림용' : ''}`,
        marker: { symbol: 'square', size: 13, color: 'rgba(99,99,102,0.35)', line: { color: '#8e8e93', width: 1 } } });
    }
    for (const xe of [0, F.len]) shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: xe, x1: xe, y0: 0, y1: 1, layer: 'below', line: { color: '#8e8e93', width: 1, dash: 'dot' } });     // EOR (양 끝)
  }
  if (e.type === 'ld' && !F.noPlan && isFinite(F.len)) {      // v0.63: 착륙 = 접지 목표 상자 (평면 칸, 접지점 분산 표와 같은 상자). 높이 칸은 v0.50 대로 RALT · AGL 만
    const aim = +c.gsAim || 0, bl = +c.tdBoxAlong || 0, bc = +c.tdBoxCross || 0;
    if (aim > 0 && bl > 0 && bc > 0) {
      shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: aim - bl, x1: aim + bl, y0: -bc, y1: bc, layer: 'below', fillcolor: 'rgba(52,199,89,0.12)', line: { color: '#34c759', width: 1, dash: 'dash' } });
      data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], xaxis: 'x', yaxis: 'y', hoverinfo: 'skip', name: `접지 목표 상자 (${aim} ± ${bl} m, ± ${bc} m)`,
        marker: { symbol: 'square', size: 13, color: 'rgba(52,199,89,0.2)', line: { color: '#34c759', width: 1 } } });
    }
  }
  const rwyTxt = F.noPlan ? '' : F.G ? (F.disp ? ` · 활주로 ${esc(F.G.label)}: 그림용 (판정 위치가 활주로 밖)` : '') : ` · <span style="color:${EVC().D}">활주로 없음 — ${allRunways().length ? '등록한 활주로가 이 위치 근처(중심선 300 m 안)에 없음' : '1번 탭에서 활주로를 넣으세요'}</span>`;
  const defs = e.type === 'to' ? { R: ['이륙시작', 'triangle-up', EVC().R], L: ['이륙', 'diamond', EVC().L], C: ['이륙완료', 'star', EVC().C] }
    : { A: ['접근 기준높이', 'triangle-down', EVC().A], D: ['접지', 'x', EVC().D], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const p = e.pts[k]; if (!p || F.noPlan || !(p.i >= PR.a && p.i <= PR.b)) continue;
    const q = F.pos(p.i), h = V.radalt && isFinite(p.radalt) ? p.radalt : hk ? p[hk] - gref : NaN;
    const ht = [`${nm}<br>${fmtT(p.t)}<br>거리 ${f(q.along, 1)} m${isFinite(q.cross) ? ` · 편차 ${f(q.cross, 1)} m` : ''} · 높이 ${f(h, 1)} m`];
    if (!F.noPlan) mk.push({ type: 'scatter', mode: 'markers', name: nm, legendgroup: nm, x: [q.along], y: [q.cross], xaxis: 'x', yaxis: 'y', hovertext: ht, hoverinfo: 'text', marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: 1 } } });
  }
  data.push(...mk);
  const cr = pIdx.map(i => Math.abs(pp(i).cross)).filter(isFinite), cm = PLAN_Y, cmx = cr.length ? Math.max(...cr) : 0;      // v0.64: 중심선 편차 축 ± 40 m 고정 (사용자 요청)
  if (!F.noPlan && cmx > cm) rAnn.push({ xref: 'paper', yref: 'paper', x: 1, y: 1.0, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `편차 최대 ${f(cmx, 1)} m — ± ${cm} m 밖은 잘림`, font: { size: 11, color: EVC().D } });
  const pad = (x1 - x0) * 0.03;
  const lay = { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', shapes, legend: { orientation: 'h', y: -0.1, _keep: 1 },
    xaxis: { anchor: 'y2', range: [x0 - pad, x1 + pad], title: { text: `진행 거리 (m, 0 = ${F.name}, 왼쪽 → 오른쪽으로 진행)` }, zeroline: true },
    yaxis: { domain: F.noPlan ? [0.99, 1] : [0.56, 1], range: [-cm, cm], fixedrange: true, title: { text: '중심선 편차 (m, + 오른쪽)' }, zeroline: false, visible: !F.noPlan },
    yaxis2: { domain: [0, F.noPlan ? 0.94 : 0.44], rangemode: 'tozero', fixedrange: true, title: { text: '높이 (m)' } },
    annotations: [
      ...(F.noPlan ? [] : [{ xref: 'paper', yref: 'paper', x: 0, y: 1.0, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>평면 경로</b> (${e.type === 'to' ? '이륙' : '착륙'} #${e.k}, 색 = 조종방식${AT ? ', 자동이륙 방식 구간만' : ''}${isFinite(F.hdg) ? `, 진행 방위 ${f(F.hdg, 0)}°` : ''})${rwyTxt}`, font: { size: 12 } }, ...rAnn]),
      { xref: 'paper', yref: 'paper', x: 0, y: F.noPlan ? 0.94 : 0.44, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>높이 변화</b> (${[V.radalt ? 'RALT' : '', AG ? `AGL: 활주로 중앙 ${f(AG.el.v, 1)} m ${AG.el.src === '활주로 설정' ? '입력' : '추정'}` : hk ? S.sig[hk].label + ' − 지면 ' + f(gref, 1) + ' m' : ''].filter(Boolean).join(' · ')}) · ${PR.aName} → ${PR.bName}`, font: { size: 12 } }] };
  drawPlot(div, data, lay);
}
/* 이착륙 바람 (v0.26, v0.35 AC 25-7D 기준): 정풍(+ = 앞에서) · 측풍(+ = 오른쪽에서) 성분. 쓸 수 있는 것부터:
 *  ① 풍속·풍향 열 (측정, 지상 기상대 등)  ② 공중 바람 추정 (GS·항적 − TAS·기수방위, TAS > 60 km/h)  ③ 정풍만: TAS − GS (활주 중, 대기속도 > 40 km/h)
 * 기준 방위 = 쓴 활주로 방위 (없으면 활주 방향)
 * 모든 값은 10 m 높이로 보정 (AC 25-7D 3.1.5 · 9.5.2.3.5, 14 CFR 25.21(f)): V10 = V × (10 / H)^(1/7)
 *   ① H = 풍속계 높이(설정 windH)  ②③ H = 기체 높이 + 대기자료 센서의 지상 높이(windAdsH). H 는 5 ft 이상만 씀 */
const windK10 = H => Math.pow(10 / Math.max(WIND_HMIN, H), 1 / 7);
function evtHeight(e) {            // 지면 위 높이 (이착륙 탐지와 같은 정의)
  const V = S.grid.v, alt = V.alt_msl || V.alt_wgs;
  if (e.type === 'to') return S.cfg.toRef === 'radalt' && V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.L]) : null;
  return V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.D]) : null;
}
function evtWind(e, i0, i1) {
  const g = S.grid, V = g.v, c = S.cfg, F = evtFrame(e, i0, i1), hd = F && isFinite(F.hdg) ? F.hdg : NaN;
  const T = [], src = { meas: [[], []], est: [[], []], tg: [] };
  const tas = V.tas || V['w:tas'], E = V.eas || V.cas || tas, k1 = Math.max(1, Math.round(0.5 / g.dt));
  const h = evtHeight(e), kM = windK10(+c.windH), kA = i => { const x = h ? h(i) : NaN; return windK10((isFinite(x) ? Math.max(0, x) : 0) + (+c.windAdsH)); };
  const comp = (ws, wd, k) => isFinite(hd) && isFinite(ws) && isFinite(wd) ? [k * ws * Math.cos((wd - hd) * D2R), k * ws * Math.sin((wd - hd) * D2R)] : [NaN, NaN];
  for (let i = i0; i <= i1; i++) {
    T.push(g.t[i]);
    const ka = kA(i);
    const m = V.wspd && V.wdir ? comp(V.wspd[i], V.wdir[i], kM) : [NaN, NaN];
    const s = V['w:ws'] && V['w:wd'] ? comp(V['w:ws'][i], V['w:wd'][i], ka) : [NaN, NaN];
    src.meas[0].push(m[0]); src.meas[1].push(m[1]); src.est[0].push(s[0]); src.est[1].push(s[1]);
    let d = NaN;
    if (tas && V.gs && E[i] > 40 && V.gs[i] > 20) {      // ±0.5 s 평균
      let sm = 0, n = 0; for (let j = Math.max(i0, i - k1); j <= Math.min(i1, i + k1); j++) { const x = tas[j] - V.gs[j]; if (isFinite(x) && E[j] > 40) { sm += x; n++; } }
      if (n) d = ka * sm / n;
    }
    src.tg.push(d);
  }
  const has = a => a.some(isFinite);
  return { T, i0, hd, F, meas: has(src.meas[0]) ? src.meas : null, est: has(src.est[0]) ? src.est : null, tg: has(src.tg) ? src.tg : null };
}
/* AC 25-7D Chg 1 9.5.2.3.5 · 9.5.2.3.7 바람 평균 구간 (v0.35)
 *   이륙: 브레이크 해제(이륙시작) ~ 50 ft,  착륙: 50 ft ~ 시험 끝(완전 정지, 없으면 착륙활주 끝 · 터치앤고면 자료가 있는 끝)
 *   자료가 늦게 시작하거나 일찍 끝나면 유효 자료의 처음 · 끝까지 (AC 허용: "any low speed above which all data … are available")
 *   평균 = ∫V dt / (유효 자료 시간),  돌풍 = 가운데 이동평균(gustSec, ≥ 1 s · 기본 3 s)의 최대 |값| — 같은 구간 */
const FT50 = 15.24;
function acWin(e) {
  const g = S.grid, N = g.N, h = evtHeight(e), lim = Math.round(120 / g.dt);
  if (e.type === 'to') {
    let b = -1; if (h) for (let i = e.L; i < Math.min(N, e.L + lim); i++) { const x = h(i); if (isFinite(x) && x >= FT50) { b = i; break; } }
    return { a: e.R, b: b >= 0 ? b : (e.C > 0 ? e.C : e.L), aName: '브레이크 해제 (이륙시작)', bName: b >= 0 ? '50 ft' : e.C > 0 ? '이륙완료 (50 ft 없음)' : '이륙 (50 ft 없음)', ok: b >= 0 };
  }
  let a = -1; if (h) for (let i = e.D - 1; i > Math.max(0, e.D - lim); i--) { const x = h(i); if (isFinite(x) && x >= FT50) { a = i; break; } }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D;
  return { a: a >= 0 ? a : (e.A > 0 ? e.A : e.D), b, aName: a >= 0 ? '50 ft' : e.A > 0 ? '접근 기준높이 (50 ft 없음)' : '접지 (50 ft 없음)', bName: e.stop ? '완전 정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝', ok: a >= 0 };
}
function cma(A, k) {                // 가운데 이동평균 (±k 표본, 빈 값 빼고 · 절반 이상 있을 때만)
  const n = A.length, out = new Array(n).fill(NaN), w = 2 * k + 1;
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (isFinite(A[j])) { s += A[j]; m++; } if (m * 2 >= w) out[i] = s / m; }
  return out;
}
function acWind(e) {
  const g = S.grid, AWin = acWin(e), gs = Math.min(30, Math.max(1, +S.cfg.gustSec || 3)), k = Math.max(1, Math.round(gs / g.dt / 2));
  const i0 = Math.max(0, AWin.a - k), i1 = Math.min(g.N - 1, AWin.b + k), WD = evtWind(e, i0, i1);
  const stat = A => {
    if (!A) return null;
    const G = cma(A, k); let s = 0, d = 0, v0 = NaN, v1 = NaN, gu = NaN, mx = NaN, mn = NaN;
    for (let i = AWin.a; i <= AWin.b; i++) {
      const j = i - i0, x = A[j];
      if (isFinite(x)) { if (!isFinite(v0)) v0 = g.t[i]; v1 = g.t[i]; if (i < AWin.b && isFinite(A[j + 1])) { s += (x + A[j + 1]) / 2 * g.dt; d += g.dt; } }
      const y = G[j]; if (isFinite(y)) { if (!(Math.abs(y) <= Math.abs(gu))) gu = y; if (!(y <= mx)) mx = y; if (!(y >= mn)) mn = y; }
    }
    return { mean: d > 0 ? s / d : NaN, gust: gu, max: mx, min: mn, t0: v0, t1: v1, cover: d / Math.max(g.dt, g.t[AWin.b] - g.t[AWin.a]), cma: G };
  };
  const cs = WD.meas ? 'meas' : WD.est ? 'est' : null, hs = WD.meas ? 'meas' : WD.est ? 'est' : WD.tg ? 'tg' : null;
  return { W: AWin, ta: g.t[AWin.a], tb: g.t[AWin.b], k, i0, i1, WD, hd: WD.hd, crossSrc: cs, headSrc: hs,
    cross: cs ? stat(WD[cs][1]) : null, head: hs ? stat(hs === 'tg' ? WD.tg : WD[hs][0]) : null };
}
const WIND_SRC = { meas: '풍속·풍향 열 (측정)', est: '기체 계산 바람 (GS·항적 − TAS·기수방위)', tg: 'TAS − GS (정풍만)' };
function windAt(WD, t, which, comp) {        // t 에서 가장 가까운 유효 값 (±5 s)
  const A = WD[which] && (which === 'tg' ? WD.tg : WD[which][comp]); if (!A) return NaN;
  const k = lowerBound(WD.T, t); let best = NaN, bd = 5;
  for (let j = Math.max(0, k - 2000); j < Math.min(WD.T.length, k + 2000); j++) if (isFinite(A[j]) && Math.abs(WD.T[j] - t) <= bd) { bd = Math.abs(WD.T[j] - t); best = A[j]; }
  return best;
}
/* v0.50 이착륙 바람 그래프 (사용자 요청): 풍속 m/s · 정풍 칸 / 측풍 칸 · 대기속도 ÷ 10 (범례 '대기속도 × 10') · 착륙은 RALT ÷ 10 도
 * 제한치 (설정 m/s, 0 = 없음): 정풍 칸 +정풍 제한 · −배풍 제한, 측풍 칸 ±측풍 제한 → 빨간 선 */
const EVT_WU = { k: 1 / 3.6, u: 'm/s' };
function evtAirKey() { const V = S.grid.v; return ['cas', 'eas', 'tas'].find(k => V[k]) || null; }
function renderEvtWind(e, i0, i1) {
  const div = $('#evtWind'), tb = $('#evtWindTbl'); if (!div) return;
  const AW = acWind(e), j0 = i0, j1 = i1, T0 = S.grid.t[i0], T1 = S.grid.t[i1];      // v0.64: 그림 = 이착륙 그림 구간만 (AC 25-7D 평균 · 돌풍 값은 그 기준 구간으로 계산 그대로)
  const WD = evtWind(e, j0, j1);
  if (!WD.meas && !WD.est && !WD.tg) {
    note(div, '바람 성분을 구할 자료가 없습니다: 풍속·풍향 열, 또는 대기속도(EAS·TAS)·GS(+ 측풍은 기수방위·위치)가 필요합니다.'); tb.innerHTML = ''; return;
  }
  clearNote(div);
  const X = WD.T.map(tx), data = [];
  const WU = EVT_WU;              // v0.50: 이착륙 바람은 늘 m/s (사용자 요청)
  const add = (Y, name, ax, color, dash, w = 2) => { if (Y && Y.some(isFinite)) data.push({ type: 'scatter', mode: 'lines', name, x: X, y: WU.k === 1 ? Y : Array.from(Y, v => v * WU.k), yaxis: ax, connectgaps: false, line: { color, width: w, dash }, hovertemplate: '%{y:.1f} ' + WU.u + '<extra>' + name + '</extra>' }); };
  if (WD.meas) { add(WD.meas[0], '정풍 (풍속·풍향 열)', 'y', seriesPal()[0]); add(WD.meas[1], '측풍 (풍속·풍향 열)', 'y2', seriesPal()[0]); }
  if (WD.est) { add(WD.est[0], '정풍 (기체 계산)', 'y', seriesPal()[7]); add(WD.est[1], '측풍 (기체 계산)', 'y2', seriesPal()[7]); }
  if (WD.tg) add(WD.tg, '정풍 (TAS − GS, 활주)', 'y', seriesPal()[1], 'dot');
  { const ak = evtAirKey(), V = S.grid.v, rawAdd = (Y, name, color, dash, unit) => { if (!Y.some(isFinite)) return;
      for (const ax of ['y', 'y2']) data.push({ type: 'scatter', mode: 'lines', name, legendgroup: name, showlegend: ax === 'y', x: X, y: Y, yaxis: ax, connectgaps: false,
        line: { color, width: 2, dash }, hovertemplate: `%{y:.1f} (× 10 = %{customdata:.0f} ${unit})<extra>${name}</extra>`, customdata: Y.map(v => v * 10), _scaled: 1 }); };
    if (ak) rawAdd(Array.from(WD.T, (t, j) => V[ak][j0 + j] / 10), `대기속도 × 10 (${ak.toUpperCase()}, km/h)`, FG(), 'solid');
    if (e.type === 'ld' && V.radalt) rawAdd(Array.from(WD.T, (t, j) => V.radalt[j0 + j] / 10), 'RALT × 10 (m)', seriesPal()[5], 'dash'); }
  if (AW.cross) {             // 돌풍: 구간 안 가운데 이동평균
    const G = WD.T.map((t, j) => { const i = j0 + j; return i >= AW.W.a && i <= AW.W.b ? AW.cross.cma[i - AW.i0] : NaN; });
    add(G, `측풍 ${f(S.cfg.gustSec, 1)} s 가운데 이동평균 (돌풍)`, 'y2', seriesPal()[2], 'dash', 2);
  }
  const shapes = [], ann = [], bOn = AW.tb > T0 && AW.ta < T1, xa = tx(Math.max(AW.ta, T0)), xb = tx(Math.min(AW.tb, T1));
  if (bOn) {
    shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: xa, x1: xb, y0: 0, y1: 1, layer: 'below', fillcolor: 'rgba(161,66,244,0.08)', line: { width: 0 } });
    ann.push({ text: `AC 25-7D 평균 구간: ${AW.W.aName} → ${AW.W.bName}${AW.ta < T0 || AW.tb > T1 ? ' (그림 구간 밖은 잘림)' : ''}`, showarrow: false, font: { size: 10, color: MUT() }, xref: 'x', yref: 'paper', x: xa, y: 0.5, xanchor: 'left', yanchor: 'middle' });
  }
  for (const [st, ax] of [[AW.head, 'y'], [AW.cross, 'y2']]) if (bOn && st && isFinite(st.mean)) {
    shapes.push({ type: 'line', xref: 'x', yref: ax, x0: xa, x1: xb, y0: st.mean * WU.k, y1: st.mean * WU.k, line: { color: seriesPal()[2], width: 2 } });
    ann.push({ text: `평균 ${f(st.mean * WU.k, 1)} ${WU.u}`, showarrow: false, font: { size: 10, color: MUT() }, xref: 'x', yref: ax, x: xb, y: st.mean * WU.k, xanchor: 'right', yanchor: 'bottom' });
  }
  for (const m of eventMarks(e).filter(x => x.t >= T0 && x.t <= T1)) {
    shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: tx(m.t), x1: tx(m.t), y0: 0, y1: 1, line: { color: m.color, width: 1.2, dash: 'dot' } });
    ann.push({ text: m.label, showarrow: false, font: { size: 9.5, color: m.color }, xref: 'x', yref: 'paper', x: tx(m.t), y: 1, xanchor: 'right', yanchor: 'top', textangle: -90 });
  }
  for (const y of ['y', 'y2']) shapes.push({ type: 'line', xref: 'paper', yref: y, x0: 0, x1: 1, y0: 0, y1: 0, line: { color: '#8e8e93', width: 1 } });
  const LIMS = [[+S.cfg.wlHead, 'y', '정풍 제한'], [-S.cfg.wlTail, 'y', '배풍 제한'], [+S.cfg.wlCross, 'y2', '측풍 제한'], [-S.cfg.wlCross, 'y2', '측풍 제한']].filter(([v]) => isFinite(v) && v !== 0);
  for (const [v, ax, nm] of LIMS) {
    shapes.push({ type: 'line', xref: 'paper', yref: ax, x0: 0, x1: 1, y0: v, y1: v, line: { color: '#ff3b30', width: 2 } });
    ann.push({ text: `${nm} ${f(Math.abs(v), 1)} m/s`, showarrow: false, font: { size: 10.5, color: FG() }, xref: 'paper', yref: ax, x: 0, y: v, xanchor: 'left', yanchor: v > 0 ? 'bottom' : 'top' });
  }
  windCursorSetup(div, e, WD, data.filter(d => !d._scaled), shapes, ann);
  const all = data.flatMap(d => d.y).concat(LIMS.map(x => x[0])).filter(isFinite), mx = Math.max(10, ...all.map(Math.abs)) * 1.1, st = niceStep(mx / 3), R = Math.ceil(mx / st) * st;
  const yax = (dom, t) => ({ domain: dom, range: [-R, R], dtick: st, fixedrange: true, zeroline: false, title: { text: t, font: { size: 11 } } });
  const cd = cursorDeco(div._cur);
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 26, b: 46 }, hovermode: 'x unified', shapes: shapes.concat(cd.shapes), annotations: ann.concat(cd.ann), legend: { orientation: 'h', y: -0.16, _keep: 1 },
    xaxis: Object.assign(timeAxis([WD.T[0], WD.T[WD.T.length - 1]]), { anchor: 'y2' }),
    yaxis: yax([0.54, 1], `정풍 ${WU.u} (10 m, − = 배풍)`), yaxis2: yax([0, 0.46], `측풍 ${WU.u} (10 m, +우)`) });
  div._baseAnn = ann;             // 값 표시를 지워도 커서 글은 cursorDeco 로 다시 붙음
  renderCursor(div);
  { const k0 = Math.min(i0, AW.W.a), k1 = Math.max(i1, AW.W.b);      // 표 값(지점 · AC 구간 평균)은 그림 구간과 상관없이 기준 구간 전체 자료로
    tb.innerHTML = windTableHtml(e, AW, k0 === j0 && k1 === j1 ? WD : evtWind(e, k0, k1), k0); }
}
/* 바람 그래프 커서: 이벤트가 바뀌면 비움. 표의 신호 = 그린 선(정풍·측풍·돌풍) */
function windCursorSetup(div, e, WD, data, shapes, ann) {
  const key = `${e.type}:${e.k}`;
  if (div._curKey !== key) { div._cur = { pts: [] }; div._curKey = key; }
  div._cx = { el: $('#evtWindCursor'), shapes, ann, series: data.map(d => ({ name: d.name, unit: EVT_WU.u, color: d.line.color, key: '', T: WD.T, Y: d.y })) };
  ensureToolbar(div, true);
}
function windTableHtml(e, AW, WD, j0) {
  // 표: 순간 값 + AC 25-7D 구간 평균 · 돌풍
  const P = e.type === 'to' ? [['R', '이륙 시작 (브레이크 해제)'], ['L', '이륙 (모든 바퀴 공중)'], ['C', '이륙완료'], ['W', '50 ft']] : [['W', '50 ft'], ['A', '접근 기준높이'], ['D', '접지'], ['E', '착륙활주 끝']];
  const pt = k => k === 'W' ? (AW.W.ok ? { t: e.type === 'to' ? AW.tb : AW.ta } : null) : e.pts[k];
  const WU = EVT_WU, kt = v => { if (!isFinite(v)) return "-"; v *= WU.k; if (Math.abs(v) < 0.05) v = 0; return f(v, 1); };
  const which = WD.meas ? 'meas' : 'est', AT = (t, w, c) => windAt(WD, t, w, c);
  const gx = AW.cross ? AW.cross.gust : NaN;
  return `<table class="mt" id="evtWindTable"><tr><th>지점</th><th>시각</th><th class="num">정풍 ${esc(WU.u)}</th><th class="num">측풍 ${esc(WU.u)} (+ 오른쪽에서)</th><th class="num">정풍 TAS−GS ${esc(WU.u)}</th></tr>` +
    P.filter(([k]) => pt(k)).map(([k, nm]) => { const t = pt(k).t; return `<tr><td>${nm}</td><td>${fmtT(t)}</td><td class="num">${kt(AT(t, which, 0))}</td><td class="num">${kt(AT(t, which, 1))}</td><td class="num">${kt(AT(t, 'tg'))}</td></tr>`; }).join('') +
    `<tr><td><b>AC 25-7D 구간 평균</b><br><small class="muted">${esc(AW.W.aName)} → ${esc(AW.W.bName)}</small></td><td>${fmtT(AW.ta)} ~ ${fmtT(AW.tb)}</td>` +
    `<td class="num">${kt(AW.head && AW.head.mean)}</td><td class="num">${kt(AW.cross && AW.cross.mean)}</td><td class="num">${kt(acStatOf(AW, WD, j0))}</td></tr>` +
    `<tr><td><b>측풍 돌풍</b> <small class="muted">(${f(S.cfg.gustSec, 1)} s 가운데 이동평균의 최대, 같은 구간)</small></td><td></td><td class="num">${kt(AW.head && AW.head.min < 0 ? AW.head.min : NaN)}${AW.head && AW.head.min < 0 ? ' <small class="muted">뒷바람 최대</small>' : ''}</td><td class="num">${kt(gx)}</td><td></td></tr>` +
    `<tr><td><b>AFM 표기</b> (돌풍 포함)</td><td></td><td></td><td class="num">${isFinite(gx) ? `<b>${f(Math.abs(gx) * WU.k, 1)} ${esc(WU.u)} (Gust included)</b>` : '-'}</td><td></td></tr></table>` +
    `<div class="hint" style="margin-top:4px">모든 값은 <b>10 m 높이로 보정</b> (V × (10/H)<sup>1/7</sup>, AC 25-7D 3.1.5: 풍속계 ${f(S.cfg.windH, 1)} m · 기체 값은 높이 + ${f(S.cfg.windAdsH, 1)} m, 5 ft 미만은 5 ft). ` +
    `평균 구간 = AC 25-7D Chg 1 9.5.2.3.5 (이륙: 브레이크 해제 → 50 ft, 착륙: 50 ft → 시험 끝), 평균 = ∫V dt / 유효 자료 시간 (9.5.2.3.7)` +
    `${AW.cross && AW.cross.cover < 0.95 ? `, 유효 자료 ${f(AW.cross.cover * 100, 0)} % (${fmtT(AW.cross.t0)} ~ ${fmtT(AW.cross.t1)})` : ''}${AW.W.ok ? '' : ' · <b>50 ft 지점을 찾지 못해 다른 지점으로 대신함</b>'}. ` +
    `기준 방위 ${isFinite(WD.hd) ? f(WD.hd, 0) + '°' : '없음 (측풍 계산 안 됨)'} (${WD.F && WD.F.name ? esc(WD.F.name) + ' 방향' : ''}) · 측풍: ${AW.crossSrc ? WIND_SRC[AW.crossSrc] : '없음'} · 정풍: ${AW.headSrc ? WIND_SRC[AW.headSrc] : '없음'}` +
    `${AW.crossSrc === 'est' ? ' — AC 9.5.2.3.3·4: 상용 관성·GPS 장비의 바람 출력은 부적합, TAS−GS 를 기수방위·항적·옆미끄럼으로 나눈 계산은 허용 (옆미끄럼각 열이 있으면 반영), TAS > 60 km/h 에서만' : ''}</div>`;
}
function acStatOf(AW, WD, j0) {      // TAS−GS 정풍의 AC 구간 평균 (표 맨 오른쪽 칸)
  if (!WD.tg) return NaN; let s = 0, d = 0; const g = S.grid;
  for (let i = AW.W.a; i < AW.W.b; i++) { const x = WD.tg[i - j0], y = WD.tg[i + 1 - j0]; if (isFinite(x) && isFinite(y)) { s += (x + y) / 2 * g.dt; d += g.dt; } }
  return d > 0 ? s / d : NaN;
}
function g0t(i) { return S.grid.t[Math.max(0, Math.min(S.grid.N - 1, i))]; }
