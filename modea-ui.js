'use strict';
/* 접지점 분산 · 자료 끊김 화면 (0.90.9 에 modea.js 에서 떼어 냄, 기술 부채 §37 항목 8). 계산(tdDispersion · linkGaps · gcsPos)은 modea.js */
function renderTdDisp() {
  const box = $('#tdBox'); if (!box) return;
  const D = tdDispersion();
  if (!D.pts.length) { box.innerHTML = '<div class="hint">활주로 기준 접지점이 없습니다 (착륙이 없거나 활주로가 없음). 비행경로 탭에서 활주로를 등록하거나 추정을 켜세요.</div>'; Plotly.purge($('#tdPlot')); return; }
  box.innerHTML = tdHtml(D);
  const data = [{ type: 'scatter', mode: 'markers+text', name: '접지점', x: D.pts.map(p => p.along), y: D.pts.map(p => p.cross), text: D.pts.map(p => '#' + p.k), textposition: 'top center',
    marker: { size: 10, color: D.pts.map(p => p.inside === null ? seriesPal()[0] : p.inside ? '#34c759' : '#ff3b30'), symbol: 'x' } }];
  if (D.pts.length > 1) data.push({ type: 'scatter', mode: 'markers', name: '평균', x: [D.A.m], y: [D.X.m], marker: { size: 12, symbol: 'circle-open', color: seriesPal()[0], line: { width: LINE_W.data } } });
  const shapes = [...(D.on ? [{ type: 'rect', x0: D.aim - D.bl, x1: D.aim + D.bl, y0: -D.bc, y1: D.bc, line: { color: '#34c759', dash: 'dash' }, fillcolor: 'rgba(24,128,56,0.06)' }] : []),
    { type: 'line', x0: Math.min(0, D.aim - 2 * D.bl), x1: D.aim + 2 * D.bl, y0: 0, y1: 0, line: { color: '#888', width: LINE_W.aux } }];
  if (D.pts.length > 2 && isFinite(D.A.sd)) shapes.push({ type: 'circle', x0: D.A.m - 2 * D.A.sd, x1: D.A.m + 2 * D.A.sd, y0: D.X.m - 2 * D.X.sd, y1: D.X.m + 2 * D.X.sd, line: { color: '#007aff', dash: 'dot' } });
  drawPlot($('#tdPlot'), data, { margin: { l: 70, r: 20, t: 30, b: 50 }, shapes, showlegend: false, title: { text: D.on ? '접지점 분산 (초록 점선 = 목표 상자, 파란 점선 = 2σ 타원)' : '접지점 분산 (목표 상자 없음, 파란 점선 = 2σ 타원)', font: { size: FIG_FONT.title } },
    xaxis: { title: { text: '활주로 시단부터 거리 (m)' } }, yaxis: { title: { text: '중심선 편차 (m, + = 오른쪽, 아래)' }, zeroline: true, autorange: 'reversed' } });      // 0.87.0: 위에서 내려다본 그림 (이착륙 평면 경로와 같음)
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
  else data.push({ type: 'scatter', mode: 'lines', name: '지상국 거리', x: idx.map(i => tx(g.t[i])), y: idx.map(dist), line: { color: seriesPal()[0], width: LINE_W.data } });
  if (gaps.length) data.push({ type: 'scatter', mode: 'markers', name: '자료 끊김', x: gaps.map(x => rssi ? x.dist : tx(x.t0)), y: gaps.map(x => rssi ? sigAt('rssi', x.t0) : x.dist),
    text: gaps.map(x => `${S.sig[x.k].label} ${f(x.dur, 1)} s`), marker: { size: gaps.map(x => Math.min(18, 6 + x.dur)), color: '#ff3b30', symbol: 'x' } });
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 },
    title: { text: rssi ? `${S.sig.rssi.label} 대 지상국 거리 (× = 자료 끊김)` : '지상국 거리와 자료 끊김 (×)', font: { size: FIG_FONT.title } },
    xaxis: rssi ? { title: { text: '지상국 거리 (km)' } } : timeAxis([g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: rssi ? S.sig.rssi.label + (maUnit('rssi') ? ` [${maUnit('rssi')}]` : '') : '지상국 거리 (km)' } } });
}
