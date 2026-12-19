// @ts-check
'use strict';
/* ==================== 이착륙 탭: 성능 해석 6칸 그림 (0.97.0, 사용자 요청: MATLAB fta_plot(D, 'perf', …) 그림을 HTML 에) ====================
 * 계산은 evperf.js evPerfOn (MATLAB fg_perf.m 과 같은 정의), 여기는 그리기만. 시간 칸은 이착륙 탭의 다른 그래프와 같은 가로축 (evtXAxis). */
/* 칸 자리: 넓으면 3열 × 2행 (MATLAB 과 같음), 그림 폭이 900 px 보다 좁으면 2열 × 3행 (칸 제목 · 설명이 옆 칸과 겹치지 않게) */
function p6Grid(w) {
  const C = w < 900 ? 2 : 3, R = 6 / C, cg = C === 3 ? 0.08 : 0.12, cw = (1 - (C - 1) * cg) / C, top = 0.92, rg = R === 2 ? 0.17 : 0.13, rh = (top - (R - 1) * rg) / R;
  return { C, col: c => [c * (cw + cg), c * (cw + cg) + cw], row: r => [top - r * (rh + rg) - rh, top - r * (rh + rg)] };
}
const p6s = n => n === 1 ? '' : String(n);
function p6Dom(K, n) { const c = (n - 1) % K.G.C, r = Math.floor((n - 1) / K.G.C); return { x: K.G.col(c), y: K.G.row(r) }; }
function p6Axes(K, n, xo, yo) {
  const d = p6Dom(K, n), s = p6s(n);
  K.lay['xaxis' + s] = Object.assign({ domain: d.x, anchor: 'y' + s, zeroline: false, tickfont: { size: FIG_FONT.tick } }, xo);
  K.lay['yaxis' + s] = Object.assign({ domain: d.y, anchor: 'x' + s, zeroline: false, tickfont: { size: FIG_FONT.tick } }, yo, { title: { text: yo.title, font: { size: FIG_FONT.label } } });
  if (xo.title != null) K.lay['xaxis' + s].title = { text: xo.title, font: { size: FIG_FONT.label } };
}
function p6Title(K, n, title, detail) {      // 굵은 칸 제목 + 아래 줄 회색 설명 (값)
  const d = p6Dom(K, n);
  K.ann.push({ xref: 'paper', yref: 'paper', x: d.x[0], y: d.y[1] + 0.008, xanchor: 'left', yanchor: 'bottom', align: 'left', showarrow: false,
    text: `<b>${esc(title)}</b>${detail ? `<br><span style="font-size:${FIG_FONT.small + 1}px;color:${MUTED()}">${esc(detail)}</span>` : ''}`, font: { size: FIG_FONT.emph } });
}
function p6Line(K, n, x, y, name, o = {}) {
  const t = { type: 'scatter', mode: o.mode || 'lines', name, x, y: Array.from(y), xaxis: 'x' + p6s(n), yaxis: 'y' + p6s(n), connectgaps: false, showlegend: !!o.leg,
    line: Object.assign({ color: o.color, width: o.w || LINE_W.data }, o.dash ? { dash: o.dash } : {}), hovertemplate: `%{y:.${o.dig == null ? 2 : o.dig}f}<extra>${esc(name)}</extra>` };
  if (o.marker) t.marker = o.marker;      // 값이 undefined 인 marker 는 Plotly 오류 ('line' in undefined)
  K.data.push(t);
}
function p6Note(K, n, txt) {
  const s = p6s(n); K.ann.push({ xref: `x${s} domain`, yref: `y${s} domain`, x: 0.5, y: 0.5, showarrow: false, text: esc(txt), font: { size: FIG_FONT.note, color: MUTED() } });
}
function p6Pt(K, n, x, y, color) {      // 표시 점 (MATLAB 의 'o'). x = 그림 좌표 (시간 칸은 tx 값). 값은 칸 제목 아래 줄에
  if (x == null || (typeof x === 'number' && !isFinite(x)) || !isFinite(y)) return;
  K.data.push({ type: 'scatter', mode: 'markers', x: [x], y: [y], xaxis: 'x' + p6s(n), yaxis: 'y' + p6s(n), showlegend: false, hoverinfo: 'skip', marker: { size: 9, color, line: { color: FG(), width: LINE_W.aux } } });
}
function p6HLine(K, n, y, color, dash) {      // 기준 가로선 (뜻 · 값은 칸 제목 아래 줄)
  if (!isFinite(y)) return; const s = p6s(n);
  K.shapes.push({ type: 'line', xref: `x${s} domain`, yref: 'y' + s, x0: 0, x1: 1, y0: y, y1: y, line: { color, width: LINE_W.ref, dash } });
}
/* 시간 칸: 이착륙 탭 공통 가로축 + 사건 세로선 (이름은 칸 위쪽 안에 짧게, 겹침은 그린 뒤 screenTidy 가 정리) */
function p6Time(K, n, ytitle, yo = {}) {
  const s = p6s(n), xa = JSON.parse(JSON.stringify(K.xa));
  if (K.t1st && K.t1st !== n) xa.matches = 'x' + p6s(K.t1st); else K.t1st = n;
  p6Axes(K, n, Object.assign(xa, { title: K.rel.label }), Object.assign({ title: ytitle }, yo));
  K.EV.forEach((m, j) => {
    K.shapes.push({ type: 'line', xref: 'x' + s, yref: `y${s} domain`, x0: tx(m.t), x1: tx(m.t), y0: 0, y1: 1, layer: 'below', opacity: 0.6, line: { color: m.color, width: LINE_W.aux, dash: 'dot' } });
    K.ann.push({ xref: 'x' + s, yref: `y${s} domain`, x: tx(m.t), y: 1 - 0.07 * (j % 2), text: esc(m.label.replace(/\d+$/, '').replace(/\d+ · /g, ' · ')), showarrow: false, xanchor: 'left', yanchor: 'top', xshift: 2,
      font: { size: FIG_FONT.small, color: m.color } });
  });
}
function p6Speed(K, n, title, marks, detail) {      // 속도–시간: GS · CAS · EAS (km/h)
  const V = K.g.v, keys = ['gs', 'cas', 'eas'].filter(k => V[k]);
  if (!keys.length) { p6Time(K, n, '속도 [km/h]'); p6Note(K, n, '속도 열이 없습니다'); p6Title(K, n, title); return; }
  keys.forEach((k, j) => p6Line(K, n, K.X, K.seg(V[k]), k.toUpperCase(), { color: sigColor(k), dash: j ? DASHES[j] : undefined, leg: 1, dig: 1 }));
  p6Time(K, n, '속도 [km/h]'); marks.forEach(m => { if (isFinite(m[0])) p6Pt(K, n, tx(m[0]), m[1], m[3]); });      // 값은 칸 제목 아래 줄 (칸 안 글은 사건 이름표만 → 좁은 창에서도 겹치지 않음)
  p6Title(K, n, title, detail || marks.map(m => m[2]).join(' · ') + ' km/h');
}
function p6Wind(K, n) {      // 바람: 정풍 · 측풍 (m/s, 10 m 보정) + 측풍 돌풍 이동평균. 값 = AC 25-7D 구간 (바람 그래프 표와 같음)
  const { WD, AW, info } = K.PF, k = EVT_WU.k, src = WD.meas || WD.est, sc = A => Array.from(A, v => v * k);
  const head = src ? src[0] : WD.tg, cross = src ? src[1] : null;
  p6Time(K, n, `바람 [${EVT_WU.u}, 10 m]`);
  if (!head && !cross) { p6Note(K, n, '바람 자료 없음'); p6Title(K, n, '바람'); return; }
  if (head) p6Line(K, n, K.X, sc(head), '정풍 (+ 앞에서)', { color: sigColor('head'), leg: 1, dig: 1 });
  if (cross) p6Line(K, n, K.X, sc(cross), '측풍 (+ 오른쪽에서)', { color: sigColor('cross'), leg: 1, dig: 1 });
  if (AW.cross) { const G = WD.T.map((t, j) => { const i = K.PF.i0 + j; return i >= AW.W.a && i <= AW.W.b ? AW.cross.cma[i - AW.i0] * k : NaN; });
    p6Line(K, n, K.X, G, `측풍 ${f(+K.cfg.gustSec, 0)} s 이동평균`, { color: seriesPal()[2], dash: 'dash', leg: 1, dig: 1 }); }
  p6HLine(K, n, 0, '#8e8e93');
  p6Title(K, n, '바람', `AC 25-7D 구간: 정풍 ${f(info.headMean * k, 1)} · 측풍 ${f(info.crossMean * k, 1)} · 돌풍 ${f(info.gust * k, 1)} ${EVT_WU.u}`);
}
/* ---------- 이륙 6칸 ---------- */
function p6ToPitch(K, n) {
  const V = K.g.v, I = K.PF.info, R = K.PF.rot;
  p6Time(K, n, '피치각 [°] · 피치 속도 [°/s]');
  if (!V.pitch) p6Note(K, n, '피치각 열이 없습니다');
  else {
    p6Line(K, n, K.X, K.seg(V.pitch), '피치각 [°]', { color: sigColor('pitch'), leg: 1, dig: 1 });
    p6Line(K, n, K.X, K.seg(null, R.q), '피치 속도 [°/s]', { color: sigColor('q') || seriesPal()[3], dash: 'dash', leg: 1, dig: 1 });
    if (isFinite(R.t)) p6Pt(K, n, tx(R.t), atOn(dataOf(), 'pitch', R.t), '#34c759');
  }
  p6Title(K, n, '피치각 – 시간', `회전 ${isFinite(I.rate) ? f(I.rate, 1) + ' °/s' : '-'} · 이륙 피치 ${isFinite(I.pitchLof) ? f(I.pitchLof, 1) + '°' : '-'}`);
}
function p6ToHeight(K, n) {
  const e = K.e, I = K.PF.info, h = evtHeightOn(dataOf(), e), d = K.PF.dist, hh = +K.cfg.toHeight;
  p6Axes(K, n, { title: '이륙시작부터 거리 [m]' }, { title: `높이 [m] (${I.hName})` });
  if (!h || !d.some(isFinite)) p6Note(K, n, '높이 또는 GS 열이 없습니다');
  else {
    p6Line(K, n, Array.from(d), K.seg(null, h), '높이', { color: sigColor('radalt') || FG(), dig: 1 });
    p6HLine(K, n, hh, '#8e8e93', 'dot');
    const dL = d[e.L - K.PF.i0], s = p6s(n);
    if (isFinite(dL)) { K.shapes.push({ type: 'line', xref: 'x' + s, yref: `y${s} domain`, x0: dL, x1: dL, y0: 0, y1: 1, line: { color: EVC().L, width: LINE_W.ref, dash: 'dash' } });
    }
  }
  p6Title(K, n, '높이 – 거리', `${hh} m 까지 ${f(I.totalGS, 0)} m (지상 ${f(I.groundRoll, 0)} + 공중 ${f(I.airDist, 0)}, 점선 = ${hh} m · 이륙)`);
}
function p6ToAccel(K, n) {
  const A = K.PF.acc, I = K.PF.info;
  p6Axes(K, n, { title: '대지속도 [km/h]' }, { title: '가속도 [m/s²]' });
  if (!A.X.length) p6Note(K, n, 'GS 열이 없습니다');
  else {
    p6Line(K, n, A.X, A.Y, '활주 중 (GS > 10 km/h)', { mode: 'markers', marker: { size: 4, color: seriesPal()[0] }, leg: 1 });
    if (isFinite(A.fit.b)) { const x = [Math.min(...A.X), Math.max(...A.X)];
      p6Line(K, n, x, x.map(v => A.fit.a + A.fit.b * v), `직선 맞춤: a = ${f(A.fit.a, 3)} ${A.fit.b >= 0 ? '+' : '−'} ${f(Math.abs(A.fit.b), 5)}·V`, { color: '#d70015', leg: 1, dig: 3 }); }
  }
  p6Title(K, n, '가속도 – 속도', `평균 ${isFinite(I.accMean) ? f(I.accMean, 2) + ' m/s²' : '-'}`);
}
function p6Takeoff(K) {
  const e = K.e, I = K.PF.info, sfx = I.src === 'gs' ? ' (GS)' : '';
  p6Speed(K, 1, '속도 – 시간', [[I.tR, I.vr, `Vr(회전 ●) ${isFinite(I.vr) ? f(I.vr, 0) : '-'}${sfx}`, '#34c759'], [e.pts.L.t, I.vlof, `Vlof(이륙) ${f(I.vlof, 0)}${sfx}`, EVC().L]]);
  p6ToPitch(K, 2); p6ToHeight(K, 3); p6ToAccel(K, 4);
  p6Time(K, 5, '거리 [m]'); p6Line(K, 5, K.X, K.PF.dist, '이륙시작부터 거리', { color: FG(), dig: 0 }); p6Title(K, 5, '거리 – 시간', `지상활주 ${f(I.rollTime, 1)} s`);
  p6Wind(K, 6);
  return `이륙 #${e.k} 성능 해석`;
}
/* ---------- 착륙 6칸 ---------- */
function p6LdAppr(K, n) {
  const e = K.e, PF = K.PF, F = PF.F, I = PF.info, h = evtHeightOn(dataOf(), e), Gl = PF.glide;
  p6Axes(K, n, { title: `진행 거리 [m] (0 = ${F ? F.name : '-'})` }, { title: `높이 [m] (${I.hName})` });
  if (!F || !h) { p6Note(K, n, '위치 · 높이 열이 없습니다'); p6Title(K, n, '접근 경로'); return; }
  const x = [], y = []; for (let i = PF.i0; i <= PF.i1; i++) { x.push(F.pos(i).along); y.push(h(i)); }
  p6Line(K, n, x, y, '높이', { color: sigColor('radalt') || FG(), dig: 1 });
  if (!F.noPlan) { const hm = Math.max(...y.filter(isFinite)), xa = Gl.aim - hm / Math.tan(Gl.ga * EG_D2R);
    if (isFinite(hm)) p6Line(K, n, [xa, Gl.aim], [hm, 0], `활공각 ${Gl.ga}°`, { color: '#a142f4', dash: 'dot', w: LINE_W.ref, leg: 1, dig: 1 }); }
  [['A', EVC().A], ['D', EVC().D], ['E', EVC().E]].forEach(([k, c]) => { const i = e[k]; if (i > 0) p6Pt(K, n, F.pos(i).along, h(i), c); });
  p6Title(K, n, '접근 경로', `활공각 ${Gl.ga}° · 조준점 ${Gl.aim} m${isFinite(Gl.rms) ? ` · 편차 RMS ${f(Gl.rms, 1)} m` : ''}`);
}
function p6LdSink(K, n) {
  const I = K.PF.info, sc = +K.cfg.sinkCaution, sw = sinkLim(K.cfg), s = p6s(n);
  p6Time(K, n, '강하율 [m/s]', { range: [-1, Math.max(sw * 1.3, (isFinite(I.sinkTd) ? I.sinkTd : 0) * 1.3, 1)] });
  p6Line(K, n, K.X, K.seg(null, K.PF.sink), '강하율 (높이 미분, 0.5 s 평활)', { color: seriesPal()[0], leg: 1 });
  K.shapes.push({ type: 'rect', xref: `x${s} domain`, yref: 'y' + s, x0: 0, x1: 1, y0: sc, y1: sw, fillcolor: 'rgba(255,149,0,0.10)', line: { width: 0 }, layer: 'below' },
    { type: 'rect', xref: `x${s} domain`, yref: 'y' + s, x0: 0, x1: 1, y0: sw, y1: Math.max(sw * 1.3, I.sinkTd * 1.3 || 0, sw + 1), fillcolor: 'rgba(255,59,48,0.10)', line: { width: 0 }, layer: 'below' });
  p6HLine(K, n, sc, '#f29900', 'dash'); p6HLine(K, n, sw, '#d93025', 'dash');
  p6Pt(K, n, tx(K.e.pts.D.t), I.sinkTd, '#d70015');
  p6Title(K, n, '강하율 – 시간', `접지 ${f(I.sinkTd, 2)} m/s · 주의 ${f(sc, 2)} · 부적합 ${f(sw, 2)} m/s`);
}
function p6LdLoad(K, n) {
  const V = K.g.v, I = K.PF.info, e = K.e;
  if (V.nz) { const nzH = +K.cfg.nzHard; p6Time(K, n, 'nz [g]'); p6Line(K, n, K.X, K.seg(V.nz), 'nz', { color: sigColor('nz') || FG() });
    p6HLine(K, n, nzH, '#d93025', 'dash');
    p6Title(K, n, '수직 하중 – 시간', `접지 최대 ${f(I.nzPeak, 2)} g (원본 샘플) · 빨간 선 ${nzH} g 이상 하드랜딩 의심`); return; }
  p6Time(K, n, '피치각 [°]');
  if (V.pitch) { p6Line(K, n, K.X, K.seg(V.pitch), '피치각', { color: sigColor('pitch'), dig: 1 }); p6Pt(K, n, tx(e.pts.D.t), I.pitchTd, '#d70015'); p6Title(K, n, '피치각 – 시간', `접지 ${f(I.pitchTd, 1)}°`); }
  else { p6Note(K, n, '피치각 · nz 열이 없습니다'); p6Title(K, n, '피치각 – 시간'); }
}
function p6LdDecel(K, n) {
  const D = K.PF.dec, I = K.PF.info;
  p6Axes(K, n, { title: '대지속도 [km/h] (오른쪽 → 왼쪽 시간 진행)', autorange: 'reversed' }, { title: '감속도 [m/s²]' });
  if (!D.X.length) p6Note(K, n, '착륙활주 GS 자료가 없습니다');
  else p6Line(K, n, D.X, D.Y, '감속도', { mode: 'markers', marker: { size: 4, color: seriesPal()[0] } });
  p6Title(K, n, '감속도 – 속도', `평균 ${isFinite(I.decMean) ? f(I.decMean, 2) : '-'} · 최대 ${isFinite(I.decMax) ? f(I.decMax, 2) + ' m/s²' : '-'}`);
}
function p6Landing(K) {
  const e = K.e, I = K.PF.info;
  p6LdAppr(K, 1); p6LdSink(K, 2);
  p6Speed(K, 3, '속도 – 시간', [[e.pts.D.t, I.vtd, `Vtd(접지) ${f(I.vtd, 0)}${I.src === 'gs' ? ' (GS)' : ''}`, EVC().D]]);
  p6LdLoad(K, 4); p6LdDecel(K, 5); p6Wind(K, 6);
  return `착륙 #${e.k} 성능 해석 (기준높이~접지 ${isFinite(I.airDist) ? f(I.airDist, 0) + ' m' : '-'}, 착륙활주 ${f(I.rollGS, 0)} m, 착륙 거리 ${isFinite(I.landingDist) ? f(I.landingDist, 0) + ' m' : '-'})`;
}
function renderEvtPerf(e) {
  const div = $('#evtPerf'); if (!div) return;
  if (!e || !S.grid) { note(div, ''); return; }
  clearNote(div);
  const dat = evtDat(), PF = evPerfOn(dat, e), g = S.grid, rel = evtT0On(e), range = [g.t[PF.P.i0], g.t[PF.P.i1]];
  const seg = (A, h) => { const out = []; for (let i = PF.i0; i <= PF.i1; i++) out.push(h ? h(i) : A ? A[i] : NaN); return out; };
  const K = { e, PF, g, cfg: S.cfg, rel, G: p6Grid(div.clientWidth || 1200), X: seg(g.t).map(tx), seg, data: [], shapes: [], ann: [], lay: {}, t1st: 0,
    xa: evtXAxis(rel, range), EV: evtMerge(eventMarks(e).filter(m => m.t >= range[0] && m.t <= range[1])) };
  const title = e.type === 'to' ? p6Takeoff(K) : p6Landing(K);
  div._perf = PF.info;
  drawPlot(div, K.data, Object.assign(K.lay, { margin: { l: 64, r: 24, t: 60, b: 70 }, hovermode: 'closest', shapes: K.shapes, annotations: K.ann,
    title: { text: `<b>${esc(title)}</b>`, font: { size: FIG_FONT.title }, x: 0, xref: 'paper', xanchor: 'left', y: 1, yref: 'container', yanchor: 'top', pad: { t: 14 } }, legend: { orientation: 'h', y: -0.1, _keep: 1, font: { size: FIG_FONT.label } } }));
}
