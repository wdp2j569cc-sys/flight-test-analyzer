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
/* 0.79.2 (§29 안 7): 세 그림의 조종방식 · 비행구간 범례를 그림 위 색 띠 하나로 (그림 폭을 범례에 쓰지 않음) */
function modeKeyHtml(colorBy, idx) {
  const title = colorBy === 'phase' ? '비행구간' : S.modes ? '비행조종방식' : '경로 (조종방식 열 없음)';
  const gs = colorGroups(colorBy).filter(gr => idx.some(gr.test));
  return `<b>${title}</b>` + gs.map(gr => `<span class="mk"><i style="background:${gr.color}"></i>${esc(gr.name)}</span>`).join('');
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
function trackTraces(a, b, colorBy, step = 1, noLeg = false) {
  const V = S.grid.v;
  if (!V.lat || !V.lon) return [];
  const idx = []; for (let i = a; i <= b; i += step) idx.push(i);
  const alt = V.alt_msl || V.alt_wgs;
  const T = 'scatter';
  if (colorBy === 'alt' && alt)
    return [{ type: T, mode: 'markers', x: idx.map(i => V.lon[i]), y: idx.map(i => V.lat[i]), text: idx.map(ptHover), hoverinfo: 'text',
      marker: { size: 4, color: idx.map(i => alt[i]), colorscale: 'Viridis', showscale: true, colorbar: { title: { text: '고도 m' } } }, name: '고도' }];
  return groupTraces(idx, { x: i => V.lon[i], y: i => V.lat[i], text: ptHover }, colorBy, Object.assign({ type: T, mode: 'lines' }, noLeg ? { showlegend: false } : {}));     // noLeg: 비행경로 탭 (범례 = 위 색 띠)
}
/* 구간 선택: 전체 / 비행별(이륙 시작 1분 전 ~ 착륙활주 끝 1분 뒤) */
function flightRanges() {
  const g = S.grid, m = Math.round(60 / g.dt), out = [{ label: '전체', a: 0, b: g.N - 1 }];
  for (const e of S.ev.TO) {
    const ld = S.ev.LD.find(l => l.D > e.L);
    const a = Math.max(0, e.R - m), b = ld ? Math.min(g.N - 1, ld.E + m) : g.N - 1;
    out.push({ label: `비행 #${e.k} (${fmtT(g.t[a])}~${fmtT(g.t[b])})`, a, b });
  }
  return out;
}
/* 보고서·발표 자료: 타임라인에서 구간을 골라 두었어도 "전체" 비행경로 */
function selectWholeRange() { const sel = $('#trkRange'); fillRangeSel(sel); const i = [...sel.options].findIndex(o => o.textContent === '전체'); if (i >= 0) sel.value = String(i); }
function fillRangeSel(sel) {
  const v = sel.value, R = flightRanges();
  if (S.view) { const { a, b } = viewIdx(); R.unshift({ label: `타임라인 선택 구간 (${fmtT(S.grid.t[a])}~${fmtT(S.grid.t[b])})`, a, b }); }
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
      marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: LINE_W.aux } } });
  }
  return out;
}
function geoLayout(lat0) {
  const c = Math.cos((lat0 || 0) * Math.PI / 180) || 1;
  return { margin: { l: 70, r: 20, t: 20, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.12 },
    xaxis: { title: { text: '경도 (°)' }, tickformat: '.4f' }, yaxis: { title: { text: '위도 (°)' }, tickformat: '.4f', scaleanchor: 'x', scaleratio: 1 / c } };
}
/* 0.84.0 (사용자 요청: 논산 · 포천 자료에서 전체 궤적 확대 기준이 다름): 처음 보이는 범위 = 비행 경로 + 그 근처(5 km 안) 활주로.
 * 전에는 등록한 활주로 · 공역 모두가 범위에 들어가, 다른 비행장(약 180 km 떨어진 곳)이 등록돼 있으면 경로가 점처럼 작게 보였음. 두 번 누르면 이 범위로 돌아감 */
function fitGeoRange(lay, a, b) {      // 0.84.3: 계산은 geo.js geoRangeOn
  const V = S.grid.v, r = geoRangeOn(V.lat, V.lon, a, b, shownRunways(), { step: Math.floor((b - a) / 4000), nearM: 5000, frac: 0.54, minHalfM: 400 });
  if (!r) return lay;
  Object.assign(lay.xaxis, { range: r.x, autorange: false, constrain: 'range' });
  Object.assign(lay.yaxis, { range: r.y, autorange: false, constrain: 'range' });
  return lay;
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
  $('#trkKey').innerHTML = V.lat || V.gs ? modeKeyHtml(cb2, stepIdx(r.a, r.b, 3000)) : '';
  // ① 평면 경로
  if (!V.lat || !V.lon) { note($('#trkPlot'), '위도·경도 열을 지정하세요.'); note($('#trk3d'), ''); }
  else {
    clearNote($('#trkPlot'));
    const idx = stepIdx(r.a, r.b, PATH_PTS), st = idx[1] - idx[0] || 1;
    const data = [...rwyTraces(), ...trackTraces(r.a, r.b, colorBy, st, true), ...eventPointTraces(evs)];
    const lay = fitGeoRange(geoLayout(V.lat[r.a] || V.lat.find(isFinite)), r.a, r.b);
    lay.title = { text: '평면 경로 (가로=경도, 세로=위도)', font: { size: FIG_FONT.title } }; lay.margin.t = 34;
    Object.assign(lay, modeLegend(lay, '지점 · 활주로'));      // 조종방식 · 구간 색은 위 색 띠 (#trkKey)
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
            line: { width: LINE_W.path3d, color: i3.map(i => alt[i]), colorscale: 'Viridis' } }]
        : groupTraces(i3, { x: i => V.lon[i], y: i => V.lat[i], z: i => alt[i], text: ptHover }, cb2, { type: 'scatter3d', mode: 'lines', width: LINE_W.path3d });
      d3.unshift(...airspace3d(al[0]));
      d3.unshift({ type: 'scatter3d', mode: 'lines', name: '지면 투영', x: i3.map(i => V.lon[i]), y: i3.map(i => V.lat[i]), z: i3.map(() => al[0]), line: { color: '#bdc1c6', width: LINE_W.data }, hoverinfo: 'skip', showlegend: false });
      const D3 = { R: ['이륙시작', EVC().R], L: ['이륙', EVC().L], C: ['이륙완료', EVC().C], A: ['접근 기준높이', EVC().A], D: ['접지', EVC().D], E: ['착륙활주 끝', FG()] };
      for (const [k, [nm, col]] of Object.entries(D3)) {
        const ps = evs.map(e => e.pts[k]).filter(p => p && isFinite(p.lat));
        if (ps.length) d3.push({ type: 'scatter3d', mode: 'markers', name: nm, x: ps.map(p => p.lon), y: ps.map(p => p.lat), z: ps.map(p => p[altK]),
          hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { size: 5, color: col } });
      }
      drawPlot($('#trk3d'), d3, {
        margin: { l: 0, r: 0, t: 34, b: 0 }, title: { text: `3D 경로 (수직 ${ex}배 과장)`, font: { size: FIG_FONT.title } }, showlegend: false,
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
  const data = groupTraces(idx, { x: i => cd[i - r.a] / 1000, y: i => alt[i], text: ptHover }, cb2, { type: T, mode: 'lines', showlegend: false });      // 범례 = 위 색 띠 (#trkKey)
  // 더 그릴 신호: 고도 위 편집기 ◧ 왼쪽(고도와 같은 눈금) / ◨ 오른쪽(따로 눈금). 기본 = 레이더 고도 (v0.26 → v0.27 편집)
  if (!S.prAxes) viewSet('prAxes', { L: V.radalt ? ['radalt'] : [], R: [] }, false);
  const sp = seriesPal(), PC = [FG(), sp[2], sp[7], sp[4], sp[3], sp[6]],     // v0.56: 그래프 선 색 순서 (테마 따름)
    prL = S.prAxes.L.filter(k => V[k] && k !== altK), prR = S.prAxes.R.filter(k => V[k] && k !== altK), prCol = {};
  const idx2 = stepIdx(r.a, r.b, 6000);     // 더 그리는 선은 WebGL 없이 (보조 축과 WebGL 을 같이 쓰면 다시 그릴 때 셰이더 오류, v0.27.1)
  [...prL, ...prR].forEach((k, j) => { prCol[k] = k === 'radalt' ? FG() : PC[j % PC.length];
    data.push({ type: 'scatter', mode: 'lines', name: S.sig[k].label + (prR.includes(k) ? ' (오른쪽 축)' : ''), x: idx2.map(i => cd[i - r.a] / 1000), y: idx2.map(i => V[k][i]), yaxis: prR.includes(k) ? 'y2' : 'y',
      line: { color: prCol[k], width: LINE_W.data, dash: prR.includes(k) ? 'dash' : 'dot' }, hoverinfo: 'x+y+name' }); });
  axisChips($('#prAxEd'), S.prAxes, m => { viewSet('prAxes', m); renderTrack(); }, { color: k => prCol[k] });
  const defs = { R: ['이륙시작', 'triangle-up', EVC().R], L: ['이륙', 'diamond', EVC().L], C: ['이륙완료', 'star', EVC().C], A: ['접근 기준높이', 'triangle-down', EVC().A], D: ['접지', 'x', EVC().D], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const ps = evs.map(e => e.pts[k]).filter(p => p && p.i >= r.a && p.i <= r.b);
    if (ps.length) data.push({ type: 'scatter', mode: 'markers', name: nm, x: ps.map(p => cd[p.i - r.a] / 1000), y: ps.map(p => p[altK]), hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { symbol: sym, size: 11, color: col } });
  }
  const asShapes = [], asAnn = [];
  if (altK === 'alt_msl' || altK === 'alt_wgs') airspaces().filter(a => a.check).forEach((a, i) => { const L = asLimits(a), col = asColor(a, i);
    for (const [z, nm] of [[L.hi, '상한'], [L.lo, '하한']]) if (isFinite(z) && !asAnn.some(x => x.y === z && x.text === `${esc(a.name || '공역')} ${nm} ${nm === '상한' ? a.ceil : a.floor} ${a.unit || 'ft'}`)) { asShapes.push(      // 0.94.17: 이름 · 높이가 같은 공역은 한 번만 (같은 자리에 겹쳐 쓰지 않게)
{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: z, y1: z, line: { color: col, width: LINE_W.ref, dash: 'dash' } });
      asAnn.push({ xref: 'paper', x: 1, y: z, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `${esc(a.name || '공역')} ${nm} ${nm === '상한' ? a.ceil : a.floor} ${a.unit || 'ft'}`, font: { size: FIG_FONT.note, color: col } }); } });
  drawPlot($('#trkProf'), data, { margin: { l: 70, r: prR.length ? 70 : 20, t: 34, b: 50 }, title: { text: '고도 프로필 (가로 = 이동 거리, GS 적분)', font: { size: FIG_FONT.title } }, hovermode: 'closest', shapes: asShapes, annotations: asAnn,
    legend: { orientation: 'h', y: -0.25 }, xaxis: { title: { text: '이동 거리 (km)' } }, yaxis: { title: { text: [altK, ...prL].map(k => S.sig[k].label + ((S.sig[k].unit || 'm') === 'm' ? '' : ` [${S.sig[k].unit}]`)).join(' · ') + ' (m)' }, rangemode: 'tozero' },
    ...(prR.length ? { yaxis2: { overlaying: 'y', side: 'right', showgrid: false, rangemode: 'tozero', title: { text: prR.map(k => S.sig[k].label + (S.sig[k].unit ? ` [${S.sig[k].unit}]` : '')).join(' · ') } } } : {}) });
  renderAsCheck();
}
/* ---------- 교차 그래프 (X-Y) ---------- */
const XY_PRESETS = [['alt_msl', 'eas', '고도-EAS (비행영역)'], ['gs', 'eas', 'EAS-GS'], ['radalt', 'gs', '레이더고도-GS (이착륙)'], ['alt_msl', 'gs', '고도-GS'],
  ['aoa', 'eas', '받음각-EAS'], ['nz', 'eas', '하중계수-EAS (V-n)'], ['aos', 'roll', '옆미끄럼각-롤각'], ['aoa', 'pitch', '받음각-피치각']];
/* XY 그래프 세로축(S.xyAxes)은 이 파일만 바꿈 (v0.82.14) */
function xyAxesSet(a) { S.xyAxes = a; saveLS('fta.xyAxes', a); }
function renderXY() {
  const g = S.grid, V = g.v, keys = Object.keys(V);
  const r = fillRangeSel($('#xyRange'));
  const sel = $('#xyX'), xv = sel.value || (V.eas ? 'eas' : keys[0]);
  sel.innerHTML = keys.map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ' [' + esc(S.sig[k].unit) + ']' : ''}</option>`).join('');
  sel.value = keys.includes(xv) ? xv : keys[0];
  if (!S.xyAxes) S.xyAxes = { L: [V.alt_msl ? 'alt_msl' : keys[0]], R: [] };
  axisChips($('#xyAxEd'), S.xyAxes, m => { S.xyAxes = m; saveLS('fta.xyAxes', m); renderXY(); });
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
      marker: { size: 4, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: LINE_W.aux, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], text: hov }, colorBy, { type: 'scatter', mode, msize: 4, width: LINE_W.data })) {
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
      marker: { size: 2.5, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: LINE_W.data, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], z: i => Z[i], text: hov }, colorBy, { type: 'scatter3d', mode, msize: 2.5, width: LINE_W.emph })) {
      tr.marker = Object.assign(tr.marker || {}, { symbol: sym }); if (ys.length > 1) tr.name = nm + ' · ' + tr.name; data.push(tr);
    }
  });
  drawPlot(div, data, { margin: { l: 0, r: 0, t: 10, b: 0 }, legend: { orientation: 'h', y: -0.02, itemsizing: 'constant' },
    scene: { aspectmode: 'cube', xaxis: { title: { text: lab(xk) } }, yaxis: { title: { text: ys.map(lab).join(' · ') } }, zaxis: { title: { text: lab(zk) } } } });
}
/* ---------- 이착륙 측면 프로필: 높이 vs 활주로 거리, 기준높이·활공각 ---------- */
/* 계산 (경로 좌표 · AGL · 그림 구간 · 이륙 정보) 은 evtgeom.js (v0.65, 순수 함수). 여기는 화면 자료(evtDat)를 넘기는 껍데기 */
const evtDat = () => Object.assign(dataOf(), { rws: shownRunways() });
function evtRwy(e) { return evtRwyOn(evtDat(), e); }
function evtFrame(e, i0, i1) { return evtFrameOn(evtDat(), e, i0, i1); }
function rwyElev(e) { return rwyElevOn(evtDat(), e); }
function aglOf(e) { return aglOn(evtDat(), e); }
function toInfo(e) { return toInfoOn(evtDat(), e); }
function atoSeg(e) { return atoSegOn(evtDat(), e); }
function profRange(e, i0, i1, F, hOf) { return profRangeOn(evtDat(), e, i0, i1, F, hOf); }
function profCtx(e, i0, i1) { return profCtxOn(evtDat(), e, i0, i1); }
function evtPlotRange(e) { return evtPlotRangeOn(evtDat(), e); }
/* 0.95.3: renderSideProfile 를 단계별로 나눔 (그림 내용 그대로). K = 그리기 문맥 { e, F, hk, gref, AG, PR, SP, V, idx, pp, xOf, pIdx, AT } */
function sideHeightTraces(K) {      // 높이 칸: RALT · AGL (없으면 고도 − 지면)
  const { V, AG, hk, gref, idx, xOf } = K, out = [];
  if (V.radalt) out.push({ type: 'scatter', mode: 'lines', name: 'RALT (레이더 고도)', x: idx.map(xOf), y: idx.map(i => V.radalt[i]), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: sigColor('radalt'), width: LINE_W.data } });
  if (AG) out.push({ type: 'scatter', mode: 'lines', name: `AGL (WGS84 − 활주로 중앙 ${f(AG.el.v, 1)} m)`, x: idx.map(xOf), y: idx.map(AG.f), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: sigColor('agl'), width: LINE_W.data, dash: 'dash' } });
  else if (hk) out.push({ type: 'scatter', mode: 'lines', name: `${S.sig[hk].label} − 지면 (WGS84 고도 없음)`, x: idx.map(xOf), y: idx.map(i => V[hk][i] - gref), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: sigColor(hk) || sigColor('agl'), width: LINE_W.data, dash: 'dash' } });
  return out;
}
function sideRunwayDeco(K, G, X) {      // 활주로 상자 · 양 끝 번호 · 범례, EOR 선, 그림 구간 기준선. G = { data, shapes, rAnn }, X = { x0, x1 } (활주로가 보이게 넓힘)
  const { F, SP } = K, { data, shapes, rAnn } = G;
  if (!isFinite(F.len)) return;
  const w = rwyWidthOf(F.G, S.cfg);         // v0.64: 활주로 설정의 폭 (비우면 설정 rwyWidth)
  if (!F.noPlan) {           // v0.63: 활주로 전체가 보이게 (착륙은 정지 뒤 남은 활주로까지) · 양 끝 번호 · 범례
    X.x0 = Math.min(X.x0, 0); X.x1 = Math.max(X.x1, F.len);
    shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: -w / 2, y1: w / 2, layer: 'below', fillcolor: isDark() ? 'rgba(174,174,178,0.30)' : 'rgba(99,99,102,0.22)', line: { color: '#8e8e93', width: LINE_W.ref } },
      { type: 'line', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: 0, y1: 0, layer: 'below', line: { color: isDark() ? '#e5e5ea' : '#fff', width: LINE_W.ref, dash: 'dash' } });
    F.ends.forEach((n, k) => n && rAnn.push({ xref: 'x', yref: 'y', x: k ? F.len : 0, y: 0, xanchor: k ? 'right' : 'left', yanchor: 'middle', xshift: k ? -4 : 4, showarrow: false,
      text: `<b>${esc(n)}</b>`, font: { size: FIG_FONT.label, color: FG() }, bgcolor: isDark() ? 'rgba(28,28,30,0.75)' : 'rgba(255,255,255,0.8)' }));
    data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], xaxis: 'x', yaxis: 'y', hoverinfo: 'skip', name: `활주로 ${F.G.label} (${f(F.len, 0)} × ${f(w, 0)} m)${F.disp ? ' · 그림용' : ''}`,
      marker: { symbol: 'square', size: 13, color: 'rgba(99,99,102,0.35)', line: { color: '#8e8e93', width: LINE_W.aux } } });
  }
  for (const xe of SP.eor) shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: xe, x1: xe, y0: 0, y1: 1, layer: 'below', line: { color: '#8e8e93', width: LINE_W.aux, dash: 'dot' } });     // EOR (양 끝)
  if (SP.ref) {      // 0.84.0: 그림 구간 기준선 (이륙 EOR + 216 m · 착륙 EOR − 216 m). 0.85.0: 값은 sideSpecOn (MATLAB fg_side 와 같음)
    const yt = F.noPlan ? 0.94 : 0.44;
    shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: SP.ref.x, x1: SP.ref.x, y0: 0, y1: yt, layer: 'below', line: { color: MUTED(), width: LINE_W.aux, dash: 'dashdot' } });
    rAnn.push({ xref: 'x', yref: 'paper', x: SP.ref.x, y: yt, yanchor: 'top', xanchor: 'right', xshift: -3, showarrow: false, text: SP.ref.label, font: { size: FIG_FONT.label, color: MUTED() } });
  }
}
function sideAglTxt(SP) {      // 0.84.0: 추정이면 눈에 띄게 (비행장마다 입력 · 추정이 다르면 높이 기준이 달라짐)
  const HA = SP.height.agl, warn = SP.height.warn;
  if (!HA) return '';
  if (!HA.est) return `AGL: 활주로 중앙 ${f(HA.elev, 1)} m 입력`;
  return `<span style="color:${warn ? EVC().D : MUTED()}">${warn ? '⚠ ' : ''}AGL: 활주로 중앙 ${f(HA.elev, 1)} m 자료 추정${warn ? ' (활주로 설정에 중앙점 WGS84 고도를 넣으세요)' : ''}</span>`;
}
function sideTdBox(K, G) {      // v0.63: 착륙 = 접지 목표 상자 (평면 칸, 접지점 분산 표와 같은 상자). v0.82.4: 상자 판단은 core.js tdBoxOn 한 곳
  const { e, F } = K;
  if (e.type !== 'ld' || F.noPlan || !isFinite(F.len)) return;
  const B = tdBoxOn(S.cfg), { aim, bl, bc } = B;
  if (!B.on) return;
  G.shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: aim - bl, x1: aim + bl, y0: -bc, y1: bc, layer: 'below', fillcolor: 'rgba(52,199,89,0.12)', line: { color: '#34c759', width: LINE_W.aux, dash: 'dash' } });
  G.data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], xaxis: 'x', yaxis: 'y', hoverinfo: 'skip', name: `접지 목표 상자 (${aim} ± ${bl} m, ± ${bc} m)`,
    marker: { symbol: 'square', size: 13, color: 'rgba(52,199,89,0.2)', line: { color: '#34c759', width: LINE_W.aux } } });
}
function sideRwyTxt(F) {
  if (F.noPlan) return '';
  if (F.G) return F.disp ? ` · 활주로 ${esc(F.G.label)}: 그림용 (판정 위치가 활주로 밖)` : '';
  return ` · <span style="color:${EVC().D}">활주로 없음: ${allRunways().length ? '등록한 활주로가 이 위치 근처(중심선 300 m 안)에 없음' : '분석 설정에서 활주로를 넣으세요'}</span>`;
}
function sideMarkers(K) {      // 평면 칸의 사건 점 (이륙시작 · 이륙 · 이륙완료 / 접근 기준높이 · 접지 · 착륙활주 끝)
  const { e, F, PR, V, hk, gref } = K, mk = [];
  if (F.noPlan) return mk;
  const defs = e.type === 'to' ? { R: ['이륙시작', 'triangle-up', EVC().R], L: ['이륙', 'diamond', EVC().L], C: ['이륙완료', 'star', EVC().C] }
    : { A: ['접근 기준높이', 'triangle-down', EVC().A], D: ['접지', 'x', EVC().D], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const p = e.pts[k]; if (!p || !(p.i >= PR.a && p.i <= PR.b)) continue;
    const q = F.pos(p.i), h = V.radalt && isFinite(p.radalt) ? p.radalt : hk ? p[hk] - gref : NaN;
    const ht = [`${nm}<br>${fmtT(p.t)}<br>거리 ${f(q.along, 1)} m${isFinite(q.cross) ? ` · 편차 ${f(q.cross, 1)} m` : ''} · 높이 ${f(h, 1)} m`];
    mk.push({ type: 'scatter', mode: 'markers', name: nm, legendgroup: nm, x: [q.along], y: [q.cross], xaxis: 'x', yaxis: 'y', hovertext: ht, hoverinfo: 'text', marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: LINE_W.aux } } });
  }
  return mk;
}
function sideTitles(K, rAnn) {      // 0.80: 칸마다 굵은 제목 + 작은 회색 설명
  const { e, F, AT, V, AG, hk, gref, PR, SP } = K;
  const planT = F.noPlan ? [] : [{ xref: 'paper', yref: 'paper', x: 0, y: 1.0, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>평면 경로</b>  <span style="font-size:11px;color:${MUTED()}">위에서 본 그림 · ${e.type === 'to' ? '이륙' : '착륙'} #${e.k} · 색 = 조종방식${
    AT ? ' · 자동이륙 방식 구간만' : ''}${isFinite(F.hdg) ? ` · 진행 방위 ${f(F.hdg, 0)}°` : ''}${sideRwyTxt(F)}</span>`, font: { size: FIG_FONT.title } }, ...rAnn];
  const hSrc = AG ? sideAglTxt(SP) : hk ? `<span style="color:${EVC().D}">⚠ ${S.sig[hk].label} − 지면 ${f(gref, 1)} m (WGS84 고도 없음)</span>` : '';
  return [...planT, { xref: 'paper', yref: 'paper', x: 0, y: F.noPlan ? 0.94 : 0.44, xanchor: 'left', yanchor: 'bottom', showarrow: false,
    text: `<b>높이 변화</b>  <span style="font-size:11px;color:${MUTED()}">(${[V.radalt ? 'RALT' : '', hSrc].filter(Boolean).join(' · ')}) · ${PR.aName} → ${PR.bName}</span>`, font: { size: FIG_FONT.title } }];
}
function sideLayout(K, shapes, annotations, X) {
  const { F } = K, cm = PLAN_Y, pad = (X.x1 - X.x0) * 0.03;
  return { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', shapes, legend: { orientation: 'h', y: -0.1, _keep: 1 },
    xaxis: { anchor: 'y2', range: [X.x0 - pad, X.x1 + pad], title: { text: `진행 거리 (m, 0 = ${F.name}, 왼쪽 → 오른쪽으로 진행)` }, zeroline: true },
    // 0.87.0 (사용자: 축 이름 · 부호 검토): 위에서 내려다본 그림 = 진행 방향(→)의 오른쪽이 아래. 예전에는 + 오른쪽을 위로 그려 좌우가 뒤집혀 보였음
    yaxis: { domain: F.noPlan ? [0.99, 1] : [0.56, 1], range: [cm, -cm], fixedrange: true, title: { text: '중심선 편차 (m, + = 진행 방향 오른쪽 = 아래)' }, zeroline: false, visible: !F.noPlan },
    yaxis2: { domain: [0, F.noPlan ? 0.94 : 0.44], rangemode: 'tozero', fixedrange: true, title: { text: '지면 위 높이 (m)' } },
    annotations };
}
function renderSideProfile(e, i0, i1) {
  const div = $('#evtProf'), V = S.grid.v;
  const PC = profCtx(e, i0, i1);
  if (PC.err) { note(div, PC.err); return; }
  clearNote(div);
  const { F, hk, gref, AG, PR } = PC, SP = sideSpecOn(evtDat(), e, PC); div._prof = PR; div._side = SP;      // 0.85.0: 기준선 · 높이 기준 = evtgeom.js sideSpecOn
  const idx = stepIdx(PR.a, PR.b, 6000), P = new Map(idx.map(i => [i, F.pos(i)]));
  const pp = i => P.get(i) || F.pos(i), xOf = i => pp(i).along;
  const AT = e.type === 'to' ? atoSeg(e) : null, pIdx = AT ? idx.filter(i => i >= AT.a && i <= AT.b) : idx;      // v0.63: 이륙 평면 경로 = 자동이륙 방식 구간만
  const K = { e, F, hk, gref, AG, PR, SP, V, idx, pp, xOf, pIdx, AT }, data = [];
  if (!F.noPlan) data.push(...groupTraces(pIdx, { x: xOf, y: i => pp(i).cross, text: ptHover }, 'mode', { type: 'scatter', mode: 'lines', width: LINE_W.emph, xaxis: 'x', yaxis: 'y' }));
  data.push(...sideHeightTraces(K));
  const xs = idx.map(xOf).filter(isFinite); if (!xs.length) { note(div, '위치 값이 없습니다.'); return; }
  const X = { x0: Math.min(...xs), x1: Math.max(...xs) };
  if (!(X.x1 - X.x0 >= 1)) { note(div, '진행 거리를 구하지 못해 그리지 않습니다 (GS 값이 없거나 그 구간에서 움직임이 없음). 높이는 시간 그래프에서 보세요.'); return; }   // v0.75.2: 거리 축 −1~1 세로선만 그려지던 것
  const G = { data, shapes: [], rAnn: [] };
  sideRunwayDeco(K, G, X);
  G.shapes.push({ type: 'line', xref: 'paper', yref: 'y2', x0: 0, x1: 1, y0: SP.h15, y1: SP.h15, layer: 'below', line: { color: MUTED(), width: LINE_W.aux, dash: 'dot' } });      // 0.84.0: 높이 15 m (≈ 50 ft) 기준선
  G.rAnn.push({ xref: 'paper', yref: 'y2', x: 1, y: SP.h15, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `${SP.h15} m (50 ft)`, font: { size: FIG_FONT.label, color: MUTED() } });
  sideTdBox(K, G);
  data.push(...sideMarkers(K));
  const cr = pIdx.map(i => Math.abs(pp(i).cross)).filter(isFinite), cm = PLAN_Y, cmx = cr.length ? Math.max(...cr) : 0;      // v0.64: 중심선 편차 축 ± 40 m 고정 (사용자 요청)
  if (!F.noPlan && cmx > cm) G.rAnn.push({ xref: 'paper', yref: 'paper', x: 1, y: 1.0, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `편차 최대 ${f(cmx, 1)} m (± ${cm} m 밖은 잘림)`, font: { size: FIG_FONT.label, color: EVC().D } });
  drawPlot(div, data, sideLayout(K, G.shapes, sideTitles(K, G.rAnn), X));
}
const MUTED = () => isDark() ? '#98989d' : '#6e6e73';      // 0.80: 그림 제목 옆 설명 글 색 (대비 4.5:1 이상)
/* ---------- 이착륙 바람 (v0.26, v0.35 AC 25-7D) — 계산은 evtgeom.js (v0.65), 여기는 껍데기 ---------- */
function evtHeight(e) { return evtHeightOn(evtDat(), e); }
function evtWind(e, i0, i1) { return evtWindOn(evtDat(), e, i0, i1); }
function acWin(e) { return acWinOn(evtDat(), e); }
function acWind(e) { return acWindOn(evtDat(), e); }
/* v0.50 이착륙 바람 그래프 (사용자 요청): 정풍 칸 / 측풍 칸 · 대기속도 ÷ 10 (범례 '대기속도 × 10') · 착륙은 RALT ÷ 10 도
 * 0.86.0 (사용자 요청): 풍속 m/s → km/h (그래프 · 표 · 축). 0.86.1: 제한치 입력도 km/h (예전 m/s 설정은 migrateCfg 가 한 번 × 3.6), 그래프 높이 360 → 600 px
 * 제한치 (설정 km/h, 0 = 없음): 정풍 칸 +정풍 제한 · −배풍 제한, 측풍 칸 ±측풍 제한 → 빨간 선 */
const EVT_WU = { k: 1 / 3.6, u: 'm/s' };      // 0.92.2 (사용자): 정풍 · 측풍 = m/s (계산 · 기록 · 제한치 입력은 km/h 그대로, 그림 · 표만 m/s). 대기속도는 오른쪽 축 km/h
function evtAirKey() { const V = S.grid.v; return ['cas', 'eas', 'tas'].find(k => V[k]) || null; }
/* 0.95.4: renderEvtWind 를 단계별로 나눔 (그림 그대로). K = { e, WD, AW, X, WU, j0, data, shapes, ann } */
function windLines(K) {      // 정풍 · 측풍 선 (측정 열 · 기체 계산 · TAS − GS)
  const { WD, X, WU, data } = K;
  const add = (Y, name, ax, color, dash,
      w = 2) => { if (Y && Y.some(isFinite)) data.push({ type: 'scatter', mode: 'lines', name, x: X, y: WU.k === 1 ? Y : Array.from(Y, v => v * WU.k), yaxis: ax, connectgaps: false, line: { color, width: w, dash }, hovertemplate: '%{y:.1f} ' + WU.u + '<extra>' + name + '</extra>' }); };
  // 0.77.2: 정풍 · 측풍 = 고정 색 (MATLAB 과 같음), 측정 열과 기체 계산이 둘 다 있으면 기체 계산은 끊은 선
  if (WD.meas) { add(WD.meas[0], '정풍 (풍속·풍향 열)', 'y', sigColor('head')); add(WD.meas[1], '측풍 (풍속·풍향 열)', 'y2', sigColor('cross')); }
  if (WD.est) { const d = WD.meas ? 'dash' : undefined; add(WD.est[0], '정풍 (기체 계산)', 'y', sigColor('head'), d); add(WD.est[1], '측풍 (기체 계산)', 'y2', sigColor('cross'), d); }
  if (WD.tg) add(WD.tg, '정풍 (TAS − GS, 활주)', 'y', seriesPal()[1], 'dot');
  return add;
}
function windRight(K) {      // 0.92.2 (사용자): 대기속도 = 오른쪽 세로축 km/h (값 그대로, 예전 ÷ 10 없앰). 착륙에 레이더 고도가 있으면 아래(측풍) 칸 오른쪽 축은 RALT m (축 하나에 단위 하나)
  const { e, WD, X, j0, data } = K, RIGHT = {}, ak = evtAirKey(), V = S.grid.v;
  const rawAdd = (Y, name, color, dash, unit, axes) => { if (!Y.some(isFinite)) return;
    for (const ax of axes) { (RIGHT[ax] = RIGHT[ax] || { unit, name, Y: [] }).Y.push(...Y.filter(isFinite));
      data.push({ type: 'scatter', mode: 'lines', name, legendgroup: name, showlegend: ax === axes[0], x: X, y: Y, yaxis: ax, connectgaps: false,
        line: { color, width: LINE_W.data, dash }, hovertemplate: `%{y:.1f} ${unit}<extra>${name}</extra>`, _scaled: 1 }); } };
  const ral = e.type === 'ld' && V.radalt;
  if (ak) rawAdd(Array.from(WD.T, (t, j) => V[ak][j0 + j]), `대기속도 (${ak.toUpperCase()}, km/h, 오른쪽 축)`, FG(), 'solid', 'km/h', ral ? ['y3'] : ['y3', 'y4']);
  if (ral) rawAdd(Array.from(WD.T, (t, j) => V.radalt[j0 + j]), 'RALT (m, 아래 칸 오른쪽 축)', seriesPal()[5], 'dash', 'm', ['y4']);
  return { RIGHT, ak };
}
function windAvgBand(K, T0, T1) {      // AC 25-7D 평균 구간 띠 · 평균선 (범례에 값)
  const { AW, WU, data, shapes } = K, bOn = AW.tb > T0 && AW.ta < T1, xa = tx(Math.max(AW.ta, T0)), xb = tx(Math.min(AW.tb, T1));
  if (bOn) {
    shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: xa, x1: xb, y0: 0, y1: 1, layer: 'below', fillcolor: 'rgba(161,66,244,0.08)', line: { width: 0 } });
    // 0.88.0 (사용자: 보고서 그림 정리): 칸 사이 설명 글 대신 범례 한 줄 (칸 이름 · 눈금과 겹치지 않게)
    data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], name: 'AC 25-7D 평균 구간',
      marker: { symbol: 'square', size: 14, color: 'rgba(161,66,244,0.22)', line: { width: 0 } }, hoverinfo: 'skip', _scaled: 1 });
  }
  const meanTxt = [];
  for (const [st, ax] of [[AW.head, 'y'], [AW.cross, 'y2']]) if (bOn && st && isFinite(st.mean)) {
    shapes.push({ type: 'line', xref: 'x', yref: ax, x0: xa, x1: xb, y0: st.mean * WU.k, y1: st.mean * WU.k, line: { color: seriesPal()[2], width: LINE_W.ref } });
    meanTxt.push(`${ax === 'y' ? '정풍' : '측풍'} ${f(st.mean * WU.k, 1)}`);      // 0.88.0: 평균 값은 범례에 (그림 안 글자는 사건 표시와 겹침)
  }
  if (meanTxt.length) data.push({ type: 'scatter', mode: 'lines', x: [null], y: [null], name: `평균 (${meanTxt.join(' · ')} ${WU.u})`, line: { color: seriesPal()[2], width: LINE_W.ref },
    hoverinfo: 'skip', _scaled: 1 });
}
function windEvents(K, div, T0, T1) {      // 사건 세로선 · 가로 이름표 (0.90.0), 0 선. 이름표 단 수를 돌려줌
  const { e, shapes, ann } = K;
  const EV = evtMerge(eventMarks(e).filter(x => x.t >= T0 && x.t <= T1));      // 0.80.2: 2 s 안 이벤트 합침 (시간 그래프와 같게)
  EV.forEach(m => shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: tx(m.t), x1: tx(m.t), y0: 0, y1: 1, layer: 'below', opacity: 0.6, line: { color: m.color, width: LINE_W.aux, dash: 'dot' } }));
  const L = evtLabelAnns(EV, [T0, T1], div); ann.push(...L.ann);
  for (const y of ['y', 'y2']) shapes.push({ type: 'line', xref: 'paper', yref: y, x0: 0, x1: 1, y0: 0, y1: 0, line: { color: '#8e8e93', width: LINE_W.aux } });
  return L.rows;
}
function windLimits(K) {      // 정풍 · 배풍 · 측풍 제한: 빨간 끊은 선 + 넘는 쪽 옅은 띠 + 오른쪽 끝 글
  const { X, WU, data, shapes, ann } = K;
  const LIMS = [[+S.cfg.wlHead, 'y', '정풍 제한'], [-S.cfg.wlTail, 'y', '배풍 제한'], [+S.cfg.wlCross, 'y2', '측풍 제한'], [-S.cfg.wlCross, 'y2', '측풍 제한']]
    .filter(([v]) => isFinite(v) && v !== 0).map(([v, ax, nm]) => [v * WU.k, ax, nm]);      // 설정 km/h → 그림 단위
  for (const [v, ax, nm] of LIMS) {
    { let m = Math.abs(v) * 1.12; for (const d of data) if ((d.yaxis || 'y') === ax && !d._scaled) for (const y of d.y) if (isFinite(y)) m = Math.max(m, Math.abs(y));      // 0.80.2: 제한 넘는 쪽 = 옅은 빨강 띠 (자료 끝까지, 세로 범위를 넓히지 않게)
      shapes.push({ type: 'rect', xref: 'x', yref: ax, x0: X[0], x1: X[X.length - 1], y0: v, y1: Math.sign(v) * m, layer: 'below', fillcolor: 'rgba(255,59,48,0.08)', line: { width: 0 }, name: 'crit' }); }
    shapes.push({ type: 'line', xref: 'paper', yref: ax, x0: 0, x1: 1, y0: v, y1: v, line: { color: '#ff3b30', width: LINE_W.ref, dash: 'dash' } });
    ann.push({ text: `${nm} ${f(Math.abs(v), 1)} ${WU.u}`, showarrow: false, font: { size: FIG_FONT.label, color: '#d70015' }, xref: 'paper', yref: ax, x: 1, y: v, xanchor: 'right', yanchor: v > 0 ? 'bottom' : 'top',
      bgcolor: isDark() ? 'rgba(28,28,30,0.65)' : 'rgba(255,255,255,0.75)' });      // 0.88.0: 오른쪽 끝 (왼쪽은 축 이름 · 이벤트 이름과 겹침)
  }
  return LIMS;
}
function windRightAxis(RA, ak, n) {      // 오른쪽 축: 0 과 격자 줄이 왼쪽 축과 맞게 같은 칸 수, 음수 눈금 글은 숨김
  return (ov, dom) => {
    const A = RA[ov === 'y' ? 'y3' : 'y4']; if (!A) return { overlaying: ov, side: 'right', visible: false };
    const top = Math.max(1, ...A.Y) * 1.05; let s2 = niceStep(top / n); while (s2 * n < top) s2 = niceStep(s2 * 1.5);
    const tv = []; for (let q = 0; q <= n; q++) tv.push(q * s2);
    return { overlaying: ov, side: 'right', anchor: ov === 'y' ? 'x2' : 'x', domain: dom, range: [-s2 * n, s2 * n], tickmode: 'array', tickvals: tv, ticktext: tv.map(v => String(+v.toFixed(6))), showgrid: false, zeroline: false, fixedrange: true,
      title: { text: A.unit === 'm' ? 'RALT m' : `대기속도 km/h${ak ? ` (${ak.toUpperCase()})` : ''}`, font: { size: FIG_FONT.label } }, tickfont: { size: FIG_FONT.tick } };
  };
}
function renderEvtWind(e, i0, i1) {
  const div = $('#evtWind'), tb = $('#evtWindTbl'); if (!div) return;
  const AW = acWind(e), j0 = i0, j1 = i1, T0 = S.grid.t[i0], T1 = S.grid.t[i1];      // v0.64: 그림 = 이착륙 그림 구간만 (AC 25-7D 평균 · 돌풍 값은 그 기준 구간으로 계산 그대로)
  const WD = evtWind(e, j0, j1);
  if (!WD.meas && !WD.est && !WD.tg) {
    note(div, '바람 성분을 구할 자료가 없습니다: 풍속·풍향 열, 또는 대기속도(EAS·TAS)·GS(+ 측풍은 기수방위·위치)가 필요합니다.'); tb.innerHTML = ''; return;
  }
  clearNote(div);
  const WU = EVT_WU;              // 0.86.0 km/h → 0.92.2 다시 m/s (사용자 요청)
  const K = { e, WD, AW, X: WD.T.map(tx), WU, j0, data: [], shapes: [], ann: [] }, { data, shapes, ann } = K;
  const add = windLines(K);
  const { RIGHT, ak } = windRight(K);
  if (AW.cross) {             // 돌풍: 구간 안 가운데 이동평균
    const G = WD.T.map((t, j) => { const i = j0 + j; return i >= AW.W.a && i <= AW.W.b ? AW.cross.cma[i - AW.i0] : NaN; });
    add(G, `측풍 ${f(S.cfg.gustSec, 1)} s 가운데 이동평균 (돌풍)`, 'y2', seriesPal()[2], 'dash', 2);
  }
  windAvgBand(K, T0, T1);
  const evRows = windEvents(K, div, T0, T1);
  const LIMS = windLimits(K);
  windCursorSetup(div, e, WD, data.filter(d => !d._scaled), shapes, ann);
  const all = data.filter(d => !d._scaled).flatMap(d => d.y).concat(LIMS.map(x => x[0])).filter(isFinite), mx = Math.max(36 * WU.k, ...all.map(Math.abs)) * 1.1, st = niceStep(mx / 3), R = Math.ceil(mx / st) * st;
  const yax = (dom, t) => ({ domain: dom, range: [-R, R], dtick: st, fixedrange: true, zeroline: false, title: { text: t, font: { size: FIG_FONT.label } } });
  const cd = cursorDeco(div._cur);
  // 0.88.0 (사용자: 가로축이 이상함): 위 칸(정풍)에도 같은 가로 눈금을 보이게 → 위 칸 선은 x2 (x 와 같은 범위)
  for (const d of data) if ((d.yaxis || 'y') === 'y' || d.yaxis === 'y3') d.xaxis = 'x2';
  const xa0 = evtXAxis(evtT0On(e), [WD.T[0], WD.T[WD.T.length - 1]], 1);      // 0.92.2 (사용자): 보조선 1 s
  const rax = windRightAxis(RIGHT, ak, Math.round(R / st));
  drawPlot(div, data, { margin: { l: 70, r: 72, t: 26 + evRows * EVT_ROW, b: 46 }, hovermode: 'x unified', shapes: shapes.concat(cd.shapes), annotations: ann.concat(cd.ann), legend: { orientation: 'h', y: -0.09, _keep: 1 },
    xaxis: Object.assign({}, xa0, { anchor: 'y2' }),      // v0.77: 시간 그래프와 같은 축
    xaxis2: Object.assign(JSON.parse(JSON.stringify(xa0)), { anchor: 'y', matches: 'x', title: { text: '' } }),
    yaxis: yax([0.54, 1], `정풍 ${WU.u} (+ 앞에서, − 뒤에서)`), yaxis2: yax([0, 0.46], `측풍 ${WU.u} (+ 오른쪽에서, − 왼쪽에서)`), yaxis3: rax('y', [0.54, 1]), yaxis4: rax('y2', [0, 0.46]) });      // 0.87.0: 부호 뜻을 풀어 씀 (10 m 보정은 카드 제목)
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
    `<tr><td><b>AC 25-7D 구간 평균</b><br><small class="muted">${esc(AW.W.aName)} → ${esc(AW.W.bName)}</small></td><td>${fmtT(AW.ta)}~${fmtT(AW.tb)}</td>` +
    `<td class="num">${kt(AW.head && AW.head.mean)}</td><td class="num">${kt(AW.cross && AW.cross.mean)}</td><td class="num">${kt(acStatOf(AW, WD, j0))}</td></tr>` +
    `<tr><td><b>측풍 돌풍</b> <small class="muted">(${f(S.cfg.gustSec, 1)} s 가운데 이동평균의 최대, 같은 구간)</small></td><td></td><td class="num">${kt(AW.head && AW.head.min < 0 ? AW.head.min : NaN)}${
        AW.head && AW.head.min < 0 ? ' <small class="muted">뒷바람 최대</small>' : ''}</td><td class="num">${kt(gx)}</td><td></td></tr>`
        +
    `<tr><td><b>AFM 표기</b> (돌풍 포함)</td><td></td><td></td><td class="num">${isFinite(gx) ? `<b>${f(Math.abs(gx) * WU.k, 1)} ${esc(WU.u)} (Gust included)</b>` : '-'}</td><td></td></tr></table>` +
    `<div class="hint" style="margin-top:4px">모든 값은 <b>10 m 높이로 보정</b> (V × (10/H)<sup>1/7</sup>, AC 25-7D 3.1.5: 풍속계 ${f(S.cfg.windH, 1)} m · 기체 값은 높이 + ${f(S.cfg.windAdsH, 1)} m, 5 ft 미만은 5 ft). ` +
    `평균 구간 = AC 25-7D Chg 1 9.5.2.3.5 (이륙: 브레이크 해제 → 50 ft, 착륙: 50 ft → 시험 끝), 평균 = ∫V dt / 유효 자료 시간 (9.5.2.3.7)` +
    `${AW.cross && AW.cross.cover < 0.95 ? `, 유효 자료 ${f(AW.cross.cover * 100, 0)} % (${fmtT(AW.cross.t0)}~${fmtT(AW.cross.t1)})` : ''}${AW.W.ok ? '' : ' · <b>50 ft 지점을 찾지 못해 다른 지점으로 대신함</b>'}. ` +
    `기준 방위 ${isFinite(WD.hd) ? f(WD.hd, 0) + '°' : '없음 (측풍 계산 안 됨)'} (${WD.F && WD.F.name ? esc(WD.F.name) + ' 방향' : ''}) · 측풍: ${AW.crossSrc ? WIND_SRC[AW.crossSrc] : '없음'} · 정풍: ${AW.headSrc ? WIND_SRC[AW.headSrc] : '없음'}` +
    `${AW.crossSrc === 'est' ? '. AC 9.5.2.3.3·4 는 상용 관성·GPS 장비의 바람 출력을 인정하지 않고 TAS−GS 를 기수방위·항적·옆미끄럼으로 나눈 계산은 인정함 (옆미끄럼각 열이 있으면 반영, TAS > 60 km/h 에서만)' : ''}</div>`;
}
function acStatOf(AW, WD, j0) { return acStatOn(S.grid, AW, WD, j0); }
function g0t(i) { return S.grid.t[Math.max(0, Math.min(S.grid.N - 1, i))]; }
