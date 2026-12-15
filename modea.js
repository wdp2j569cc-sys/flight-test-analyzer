'use strict';
/* ==================== 접지점 분산 · 자료 끊김 (v0.31: 모드 분석 탭은 지움) ====================
 * 이착륙 탭의 접지점 분산, 품질 탭의 자료 끊김·데이터링크(지상국 거리) 분석. */
function maUnit(k) { return S.sig[k] && S.sig[k].unit ? S.sig[k].unit : ''; }
function tdDispersion() {
  const L = S.ev.LD.filter(e => e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross));
  const B0 = tdBoxOn(S.cfg), { on, aim, bl, bc } = B0;      // v0.82.4: 상자 판단은 core.js tdBoxOn 한 곳 (상자 없으면 안/밖 없음)
  const pts = L.map(e => ({ k: e.k, rwy: e.rwy ? e.rwy.label : '', along: e.pts.D.along, cross: e.pts.D.cross, gs: e.pts.D.gs, sink: e.sink,
    inside: tdBoxOn(S.cfg, e.pts.D.along, e.pts.D.cross).inside }));
  const st = a => { const n = a.length, m = a.reduce((s, x) => s + x, 0) / (n || 1); return { m, sd: n > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : NaN }; };
  return { pts, on, aim, bl, bc, A: st(pts.map(p => p.along)), X: st(pts.map(p => p.cross)), inPct: on && pts.length ? 100 * pts.filter(p => p.inside).length / pts.length : NaN };
}
function tdHtml(D) {
  return `<table class="mt" id="tdTable"><tr><th>착륙</th><th>활주로</th><th class="num">시단 거리 m</th><th class="num">조준점 대비 m</th><th class="num">중심선 편차 m<br><small>(오른쪽 +)</small></th><th class="num">접지 GS km/h</th><th class="num">강하율 m/s</th><th>목표 상자</th></tr>` +
    D.pts.map(p => `<tr><td>#${p.k}</td><td>${esc(p.rwy)}</td><td class="num">${f(p.along, 1)}</td><td class="num">${f(p.along - D.aim, 1)}</td><td class="num">${f(p.cross, 2)}</td><td class="num">${f(p.gs, 1)}</td><td class="num">${f(p.sink, 2)}</td><td>${p.inside === null ? '-' : p.inside ? '<span class="ok">안</span>' : '<span class="bad">밖</span>'}</td></tr>`).join('')
        +
    `<tr><th colspan="2">평균${D.pts.length > 1 ? ' (σ)' : ''}</th><th class="num">${f(D.A.m, 1)}${D.pts.length > 1 ? ` (${f(D.A.sd, 1)})` : ''}</th><th class="num">${f(D.A.m - D.aim, 1)}</th>` +
      `<th class="num">${f(D.X.m, 2)}${D.pts.length > 1 ? ` (${f(D.X.sd, 2)})` : ''}</th><th></th><th></th><th>${D.on ? f(D.inPct, 0) + '% 안' : '-'}</th></tr>` +
    (D.pts.length > 1 ? `<tr><th colspan="2">2σ 범위 (약 95 %)</th><th class="num">± ${f(2 * D.A.sd, 1)}</th><th></th><th class="num">± ${f(2 * D.X.sd, 2)}</th>` : `<tr><th colspan="5" class="hint">착륙 1회라 분산(σ)은 없습니다</th>`) + `<th colspan="3" class="hint">${D.on ? `목표 상자: 조준점 ${D.aim} m ± ${D.bl} m, 중심선 ± ${D.bc} m` : '목표 상자 없음 (상자 크기 0)'}</th></tr></table>`;
}
function tdReportHtml() { const D = tdDispersion(); return D.pts.length ? `<h3>접지점 분산</h3>${tdHtml(D)}` : ''; }
function renderTdDisp() {
  const box = $('#tdBox'); if (!box) return;
  const D = tdDispersion();
  if (!D.pts.length) { box.innerHTML = '<div class="hint">활주로 기준 접지점이 없습니다 (착륙이 없거나 활주로가 없음). 비행경로 탭에서 활주로를 등록하거나 추정을 켜세요.</div>'; Plotly.purge($('#tdPlot')); return; }
  box.innerHTML = tdHtml(D);
  const data = [{ type: 'scatter', mode: 'markers+text', name: '접지점', x: D.pts.map(p => p.along), y: D.pts.map(p => p.cross), text: D.pts.map(p => '#' + p.k), textposition: 'top center',
    marker: { size: 10, color: D.pts.map(p => p.inside === null ? seriesPal()[0] : p.inside ? '#34c759' : '#ff3b30'), symbol: 'x' } }];
  if (D.pts.length > 1) data.push({ type: 'scatter', mode: 'markers', name: '평균', x: [D.A.m], y: [D.X.m], marker: { size: 12, symbol: 'circle-open', color: seriesPal()[0], line: { width: 2 } } });
  const shapes = [...(D.on ? [{ type: 'rect', x0: D.aim - D.bl, x1: D.aim + D.bl, y0: -D.bc, y1: D.bc, line: { color: '#34c759', dash: 'dash' }, fillcolor: 'rgba(24,128,56,0.06)' }] : []),
    { type: 'line', x0: Math.min(0, D.aim - 2 * D.bl), x1: D.aim + 2 * D.bl, y0: 0, y1: 0, line: { color: '#888', width: 1 } }];
  if (D.pts.length > 2 && isFinite(D.A.sd)) shapes.push({ type: 'circle', x0: D.A.m - 2 * D.A.sd, x1: D.A.m + 2 * D.A.sd, y0: D.X.m - 2 * D.X.sd, y1: D.X.m + 2 * D.X.sd, line: { color: '#007aff', dash: 'dot' } });
  drawPlot($('#tdPlot'), data, { margin: { l: 70, r: 20, t: 30, b: 50 }, shapes, showlegend: false, title: { text: D.on ? '접지점 분산 (초록 점선 = 목표 상자, 파란 점선 = 2σ 타원)' : '접지점 분산 (목표 상자 없음, 파란 점선 = 2σ 타원)', font: { size: 13 } },
    xaxis: { title: { text: '활주로 시단부터 거리 (m)' } }, yaxis: { title: { text: '중심선 편차 (m, + = 오른쪽, 아래)' }, zeroline: true, autorange: 'reversed' } });      // 0.87.0: 위에서 내려다본 그림 (이착륙 평면 경로와 같음)
}

/* ==================== 자료 끊김 · 데이터링크 (품질 탭) ====================
 * 원본 샘플 간격이 [linkGap] 초와 주기의 5배 중 큰 값보다 길면 끊김. 위치·지상국 거리·고도를 붙여 통신 범위 문제를 찾음 */
function gcsPos() {
  const c = S.cfg, la = parseFloat(c.gcsLat), lo = parseFloat(c.gcsLon);
  if (isFinite(la) && isFinite(lo)) return { lat: la, lon: lo, by: '설정' };
  const e = S.ev.TO[0], p = e && e.pts.R && isFinite(e.pts.R.lat) ? e.pts.R : null;
  if (p) return { lat: p.lat, lon: p.lon, by: '첫 이륙 시작점' };
  const V = S.grid.v; if (!V.lat || !V.lon) return null;
  for (let i = 0; i < S.grid.N; i++) if (isFinite(V.lat[i]) && isFinite(V.lon[i])) return { lat: V.lat[i], lon: V.lon[i], by: '첫 위치' };
  return null;
}
function linkGaps() {
  const G = gcsPos(), out = [], keys = Object.keys(S.sig).filter(k => S.sig[k].col && S.sig[k].t);     // 파일에서 읽은 신호만 (계산 채널 제외)
  const t0 = S.grid.t[0], t1 = S.grid.t[S.grid.N - 1];
  for (const k of keys) {
    const s = S.sig[k], T = s.t, thr = Math.max(+S.cfg.linkGap || 1, 5 * (s.mdt || 0));
    let prev = NaN;
    for (let i = 0; i < T.length; i++) {
      if (!isFinite(T[i]) || !isFinite(s.v[i])) continue;
      if (isFinite(prev) && T[i] - prev > thr && prev >= t0 && T[i] <= t1) out.push({ k, t0: prev, t1: T[i], dur: T[i] - prev });
      prev = T[i];
    }
  }
  out.sort((a, b) => a.t0 - b.t0);
  for (const x of out) {
    const la = sigAt('lat', x.t0), lo = sigAt('lon', x.t0);
    x.lat = la; x.lon = lo; x.dist = G && isFinite(la) ? hav(G.lat, G.lon, la, lo) / 1000 : NaN;
    x.alt = S.sig.alt_msl ? sigAt('alt_msl', x.t0) : NaN; x.air = S.ev.st[Math.min(S.grid.N - 1, Math.max(0, lowerBound(S.grid.t, x.t0)))] === 0;
  }
  return { G, gaps: out };
}
function renderLink() {
  const box = $('#lkBox'); if (!box) return;
  const { G, gaps } = linkGaps(), V = S.grid.v;
  let maxD = NaN;
  if (G && V.lat && V.lon) { maxD = 0; for (let i = 0; i < S.grid.N; i += 5) if (isFinite(V.lat[i])) maxD = Math.max(maxD, hav(G.lat, G.lon, V.lat[i], V.lon[i]) / 1000); }
  const bySig = {}; for (const x of gaps) { const y = bySig[x.k] || (bySig[x.k] = { n: 0, tot: 0, max: 0 }); y.n++; y.tot += x.dur; y.max = Math.max(y.max, x.dur); }
  const head = `<div class="hint" style="margin-bottom:6px">지상국 위치: ${G ? `${f(G.lat, 5)}, ${f(G.lon, 5)} (${G.by})` : '없음'} · 최대 거리 ${f(maxD, 2)} km · 끊김 기준 = 샘플 간격 ${+S.cfg.linkGap || 1} s 와 주기의 5배 중 큰 값보다 김</div>`;
  if (!gaps.length) { box.innerHTML = head + '<div class="ok">✓ 자료 끊김 없음</div>'; } else {
    const L = gaps.slice(0, 300);
    box.innerHTML = head + `<table class="mt"><tr><th>신호</th><th class="num">끊김 수</th><th class="num">합계</th><th class="num">최대</th></tr>` +
      Object.entries(bySig).map(([k, y]) => `<tr><td>${esc(S.sig[k].label)}</td><td class="num">${y.n}</td><td class="num">${f(y.tot, 1)} s</td><td class="num">${f(y.max, 1)} s</td></tr>`).join('') + '</table>' +
      `<div style="max-height:300px;overflow:auto;margin-top:8px"><table class="mt" id="lkTable"><tr><th>시작</th><th class="num">길이 s</th><th>신호</th><th class="num">지상국 거리 km</th><th class="num">고도 m</th><th>상태</th></tr>` +
      L.map(x => `<tr class="click" data-lkt="${x.t0}"><td>${fmtT(x.t0)}</td><td class="num">${f(x.dur, 1)}</td><td>${esc(S.sig[x.k].label)}</td><td class="num">${f(x.dist, 2)}</td><td class="num">${f(x.alt, 0)}</td><td>${x.air ? '공중' : '지상'}</td></tr>`).join('') + '</table></div>' +
      (gaps.length > L.length ? `<div class="hint">처음 ${L.length}개만 (전체 ${gaps.length}개)</div>` : '');
  }
  maDrawLinkPlot(G, gaps);
}
function maDrawLinkPlot(G, gaps) {
  const div = $('#lkPlot'), V = S.grid.v, g = S.grid;
  if (!V.lat || !V.lon || !G) { Plotly.purge(div); return; }
  const idx = stepIdx(0, g.N - 1, 6000), dist = i => isFinite(V.lat[i]) ? hav(G.lat, G.lon, V.lat[i], V.lon[i]) / 1000 : NaN;
  const data = [], rssi = V.rssi;
  if (rssi) data.push({ type: 'scatter', mode: 'markers', name: S.sig.rssi.label, x: idx.map(dist), y: idx.map(i => rssi[i]), marker: { size: 3, color: '#007aff', opacity: 0.5 } });
  else data.push({ type: 'scatter', mode: 'lines', name: '지상국 거리', x: idx.map(i => tx(g.t[i])), y: idx.map(dist), line: { color: seriesPal()[0], width: 2 } });
  if (gaps.length) data.push({ type: 'scatter', mode: 'markers', name: '자료 끊김', x: gaps.map(x => rssi ? x.dist : tx(x.t0)), y: gaps.map(x => rssi ? sigAt('rssi', x.t0) : x.dist),
    text: gaps.map(x => `${S.sig[x.k].label} ${f(x.dur, 1)} s`), marker: { size: gaps.map(x => Math.min(18, 6 + x.dur)), color: '#ff3b30', symbol: 'x' } });
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 },
    title: { text: rssi ? `${S.sig.rssi.label} 대 지상국 거리 (× = 자료 끊김)` : '지상국 거리와 자료 끊김 (×)', font: { size: 13 } },
    xaxis: rssi ? { title: { text: '지상국 거리 (km)' } } : timeAxis([g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: rssi ? S.sig.rssi.label + (maUnit('rssi') ? ` [${maUnit('rssi')}]` : '') : '지상국 거리 (km)' } } });
}
