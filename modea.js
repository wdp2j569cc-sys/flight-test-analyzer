'use strict';
/* ==================== 접지점 분산 · 자료 끊김 (v0.31: 모드 분석 탭은 지움) ====================
 * 이착륙 탭의 접지점 분산, 품질 탭의 자료 끊김·데이터링크(지상국 거리) 분석. */
function maUnit(k) { return S.sig[k] && S.sig[k].unit ? S.sig[k].unit : ''; }
function tdDispersion() {
  const L = S.ev.LD.filter(e => e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross));
  const c = S.cfg, aim = +c.gsAim || 0, bl = +c.tdBoxAlong || 0, bc = +c.tdBoxCross || 0;
  const pts = L.map(e => ({ k: e.k, rwy: e.rwy ? e.rwy.label : '', along: e.pts.D.along, cross: e.pts.D.cross, gs: e.pts.D.gs, sink: e.sink,
    inside: Math.abs(e.pts.D.along - aim) <= bl && Math.abs(e.pts.D.cross) <= bc }));
  const st = a => { const n = a.length, m = a.reduce((s, x) => s + x, 0) / (n || 1); return { m, sd: n > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) : NaN }; };
  return { pts, aim, bl, bc, A: st(pts.map(p => p.along)), X: st(pts.map(p => p.cross)), inPct: pts.length ? 100 * pts.filter(p => p.inside).length / pts.length : NaN };
}
function tdHtml(D) {
  return `<table class="mt" id="tdTable"><tr><th>착륙</th><th>활주로</th><th class="num">시단 거리 m</th><th class="num">조준점 대비 m</th><th class="num">중심선 편차 m<br><small>(오른쪽 +)</small></th><th class="num">접지 GS km/h</th><th class="num">강하율 m/s</th><th>목표 상자</th></tr>` +
    D.pts.map(p => `<tr><td>#${p.k}</td><td>${esc(p.rwy)}</td><td class="num">${f(p.along, 1)}</td><td class="num">${f(p.along - D.aim, 1)}</td><td class="num">${f(p.cross, 2)}</td><td class="num">${f(p.gs, 1)}</td><td class="num">${f(p.sink, 2)}</td><td>${p.inside ? '<span class="ok">안</span>' : '<span class="bad">밖</span>'}</td></tr>`).join('') +
    `<tr><th colspan="2">평균 (σ)</th><th class="num">${f(D.A.m, 1)} (${f(D.A.sd, 1)})</th><th class="num">${f(D.A.m - D.aim, 1)}</th><th class="num">${f(D.X.m, 2)} (${f(D.X.sd, 2)})</th><th></th><th></th><th>${f(D.inPct, 0)}% 안</th></tr>` +
    `<tr><th colspan="2">2σ 범위 (약 95 %)</th><th class="num">± ${f(2 * D.A.sd, 1)}</th><th></th><th class="num">± ${f(2 * D.X.sd, 2)}</th><th colspan="3" class="hint">목표 상자: 조준점 ${D.aim} m ± ${D.bl} m, 중심선 ± ${D.bc} m</th></tr></table>`;
}
function tdReportHtml() { const D = tdDispersion(); return D.pts.length ? `<h3>접지점 분산</h3>${tdHtml(D)}` : ''; }
function renderTdDisp() {
  const box = $('#tdBox'); if (!box) return;
  const D = tdDispersion();
  if (!D.pts.length) { box.innerHTML = '<div class="hint">활주로 기준 접지점이 없습니다 (착륙이 없거나 활주로가 없음 — 비행경로 탭에서 활주로를 등록하거나 추정을 켜세요).</div>'; Plotly.purge($('#tdPlot')); return; }
  box.innerHTML = tdHtml(D);
  const data = [{ type: 'scatter', mode: 'markers+text', name: '접지점', x: D.pts.map(p => p.along), y: D.pts.map(p => p.cross), text: D.pts.map(p => '#' + p.k), textposition: 'top center',
    marker: { size: 10, color: D.pts.map(p => p.inside ? '#34c759' : '#ff3b30'), symbol: 'x' } }];
  if (D.pts.length > 1) data.push({ type: 'scatter', mode: 'markers', name: '평균', x: [D.A.m], y: [D.X.m], marker: { size: 12, symbol: 'circle-open', color: seriesPal()[0], line: { width: 2 } } });
  const shapes = [{ type: 'rect', x0: D.aim - D.bl, x1: D.aim + D.bl, y0: -D.bc, y1: D.bc, line: { color: '#34c759', dash: 'dash' }, fillcolor: 'rgba(24,128,56,0.06)' },
    { type: 'line', x0: Math.min(0, D.aim - 2 * D.bl), x1: D.aim + 2 * D.bl, y0: 0, y1: 0, line: { color: '#888', width: 1 } }];
  if (D.pts.length > 2 && isFinite(D.A.sd)) shapes.push({ type: 'circle', x0: D.A.m - 2 * D.A.sd, x1: D.A.m + 2 * D.A.sd, y0: D.X.m - 2 * D.X.sd, y1: D.X.m + 2 * D.X.sd, line: { color: '#007aff', dash: 'dot' } });
  drawPlot($('#tdPlot'), data, { margin: { l: 70, r: 20, t: 30, b: 50 }, shapes, showlegend: false, title: { text: '접지점 분산 — 초록 점선 = 목표 상자, 파란 점선 = 2σ 타원', font: { size: 13 } },
    xaxis: { title: { text: '활주로 시단부터 거리 (m)' } }, yaxis: { title: { text: '중심선 편차 (m, 오른쪽 +)' }, zeroline: true } });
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

/* ==================== 시험 판정 요약 (v0.33, 감독관용) ====================
 * 이착륙마다 측정값(± 95 % 불확도)을 합격 기준과 비교해 적합 / 주의 / 부적합 / 판정 보류 / 기준 없음.
 * 판정 규칙(설정 accRule): guard = 불확도 고려(ISO 14253-1 방식 — 값+U ≤ 기준이면 적합, 값−U > 기준이면 부적합, 그 사이는 판정 보류),
 *                          simple = 측정값만 비교. 기준값 0 = 그 항목 기준 없음(값만 보임). */
const VD_ST = { ok: ['적합', 'var(--good,#34c759)'], warn: ['주의', 'var(--warn,#ff9500)'], bad: ['부적합', 'var(--bad,#ff3b30)'], hold: ['판정 보류', '#8e24aa'], na: ['기준 없음', 'var(--mu,#8e8e93)'] };
function vdUpper(v, U, lim, rule = S.cfg.accRule) {         // 상한 기준 하나
  if (!isFinite(v)) return 'na';
  if (!(lim > 0)) return 'na';
  const u = rule === 'simple' || !isFinite(U) ? 0 : U;
  return v + u <= lim ? 'ok' : v - u > lim ? 'bad' : 'hold';
}
function vdXwind(e) {            // 측풍 (AC 25-7D 9.5.2.3, v0.35): 이륙 브레이크 해제 → 50 ft · 착륙 50 ft → 시험 끝, 10 m 보정, 돌풍 포함(가운데 이동평균 최대 |값|)
  if (typeof acWind !== 'function' || !S.grid) return NaN;
  try { const A = acWind(e); return A.cross && isFinite(A.cross.gust) ? Math.abs(A.cross.gust) : NaN; } catch (x) { return NaN; }
}
/* ==================== 기준 세트 Part 2 — 군용항공기 표준감항인증기준 Part 2 (USAR, STANAG 4671 과 같음), v0.38 ====================
 * 기체 제원(설정 ac*)으로 속도 하한을 만들고 이착륙마다 비교. 속도는 km/h(CAS) (v0.43 부터, 그 전 설정의 kt 값은 읽을 때 km/h 로 바꿈). 대기속도 열 = CAS/IAS 가 있으면 그것, 없으면 EAS (지상 근처 EAS ≈ CAS).
 * 속도계 위치오차 교정(USAR 1323) 여부는 설정 asCal (v0.52 기본 = 교정 완료) → 근거에 표시. */
const KMH_PER_KT = 1.852, FTS = 0.3048;
function usarOn() { return S.cfg.critSet !== 'faa'; }
function sinkLim() { return usarOn() ? +S.cfg.sinkUsar : +S.cfg.sinkWarn; }          // 부적합 강하율 (USAR 473(d) 설계 제한 강하속도 · FAA 25.473 10 ft/s)
function asCalTxt() { return S.cfg.asCal ? '교정 완료 (USAR 1323)' : '교정 전'; }   // v0.52: 대기속도 위치오차 교정 여부 (설정)
function asSrcIn(sig) { return sig.cas ? 'cas' : sig.eas ? 'eas' : ''; }
function asSrc() { return asSrcIn(S.sig); }
function asSpdOn(D, t) { const k = asSrcIn(D.sig); return k && isFinite(t) ? atOn(D, k, t) : NaN; }         // km/h
/* 풍속 표시 단위 (설정 windUnit: km/h · m/s). 계산·기록은 km/h */
function windU() { return S.cfg.windUnit === 'ms' ? { k: 1 / 3.6, u: 'm/s' } : { k: 1, u: 'km/h' }; }
const wnd = v => isFinite(v) ? v * windU().k : NaN;
/* 기체 제원 → 기준 속도 (km/h CAS). 필요한 값이 없으면 NaN 과 이유(need) */
function usarLims(c = S.cfg) {
  const multi = c.acEng === 'multi', vs0 = +c.acVs0, vs1 = +c.acVs1, vmc = +c.acVmc, ok = x => x > 0;
  const big = (parts, need) => parts.every(([v]) => ok(v)) ? { v: Math.max(...parts.map(([v, k]) => v * k)), txt: parts.map(([, k, n]) => (k === 1 ? '' : k.toFixed(2) + ' ') + n).join(', ') }
    : { v: NaN, need: need.filter(([v]) => !ok(v)).map(([, n]) => n).join('·') + ' 입력 필요' };
  const L = {
    vr: multi ? big([[vmc, 1.05, 'VMC'], [vs1, 1.10, 'VS1']], [[vmc, 'VMC'], [vs1, 'VS1']]) : big([[vs1, 1, 'VS1']], [[vs1, 'VS1']]),
    v15: multi ? big([[vmc, 1.10, 'VMC'], [vs1, 1.20, 'VS1']], [[vmc, 'VMC'], [vs1, 'VS1']]) : big([[vs1, 1.20, 'VS1']], [[vs1, 'VS1']]),
    vref: multi || ok(vmc) ? big([[vmc, 1, 'VMC'], [vs0, 1.3, 'VS0']], [[vmc, 'VMC'], [vs0, 'VS0']]) : big([[vs0, 1.3, 'VS0']], [[vs0, 'VS0']]),
    xw: ok(vs0) ? { v: 0.2 * vs0, txt: '0.20 VS0' } : { v: NaN, need: 'VS0 입력 필요' },
  };
  for (const k in L) if (isFinite(L[k].v)) L[k].v = +L[k].v.toFixed(2);
  return L;
}
function vdLower(v, U, lim, rule = S.cfg.accRule) {          // 하한 기준 하나 (vdUpper 와 대칭)
  if (!isFinite(v) || !(lim > 0)) return 'na';
  const u = rule === 'simple' || !isFinite(U) ? 0 : U;
  return v - u >= lim ? 'ok' : v + u < lim ? 'bad' : 'hold';
}
/* 기수 들기(VR) 시점: 피치각 원본 샘플. 활주 앞쪽 절반의 중앙값 = 활주 자세, 이륙 순간에서 거꾸로 가며 활주 자세 + vrPitch° 를 처음 넘은 곳(직선 보간) */
function rotationTOn(e, D) {      // v0.55: 자료 D 를 받는 판 (Node 시험)
  const p = D.sig.pitch; if (!p || !e.pts.R || !e.pts.L) return null;
  const tR = e.pts.R.t, tL = e.pts.L.t, j0 = lowerBound(p.t, tR), j1 = Math.min(p.n - 1, lowerBound(p.t, tL));
  const base = []; for (let j = j0; j < p.n && p.t[j] <= tR + 0.5 * (tL - tR); j++) if (isFinite(p.v[j])) base.push(p.v[j]);
  if (base.length < 3 || j1 <= j0) return null;
  base.sort((a, b) => a - b); const b0 = base[base.length >> 1], thr = b0 + (+D.cfg.vrPitch || 1);
  if (!(p.v[j1] > thr)) return null;                         // 이륙 순간에도 안 들림
  for (let j = j1; j > j0; j--) if (isFinite(p.v[j - 1]) && p.v[j - 1] <= thr && p.v[j] > thr)
    return { t: p.t[j - 1] + (thr - p.v[j - 1]) * (p.t[j] - p.t[j - 1]) / (p.v[j] - p.v[j - 1]), base: b0, thr };
  return null;
}
/* 이착륙 속도 (km/h CAS): VR · VLOF · V15m(이륙완료 높이) · 접근(기준높이 통과 직전 apprWin 초 최소) · 접지 */
function evSpeedsOn(e, D) {
  const o = { src: asSrcIn(D.sig) }, sp = t => asSpdOn(D, t);
  if (e.type === 'to') {
    const rt = rotationTOn(e, D); o.tR = rt ? rt.t : NaN; o.vr = rt ? sp(rt.t) : NaN;
    o.vlof = sp(e.pts.L && e.pts.L.t); o.v15 = sp(e.pts.C && e.pts.C.t);
  } else {
    const tA = e.pts.A && e.pts.A.t, w = Math.max(0, +D.cfg.apprWin || 0), s = D.sig[o.src];
    o.vgate = sp(tA); o.vapp = o.vgate;
    if (s && isFinite(tA)) for (let j = lowerBound(s.t, tA - w); j < s.n && s.t[j] < tA; j++) { const v = s.v[j]; if (isFinite(v) && !(v >= o.vapp)) o.vapp = v; }
    o.vtd = sp(e.pts.D && e.pts.D.t);
  }
  return o;
}
function evSpeeds(e) { return evSpeedsOn(e, dataOf()); }
/* USAR 233(b): 접지부터 GS 가 접지 GS 의 50 % 아래로 줄 때까지 최대 중심선 편차 (위치 튐 한두 샘플은 중앙값으로 무시) */
function dirCtlOn(e, D) {
  const g = D.grid, V = g && g.v, G = e.rwy; if (!V || !V.lat || !V.lon || !V.gs || !G || e.type !== 'ld') return null;
  const gs0 = e.pts.D && e.pts.D.gs; if (!(gs0 > 0)) return null;
  const cr = [], a = e.D; let b = a;
  while (b < g.N - 1 && !(isFinite(V.gs[b]) && V.gs[b] < 0.5 * gs0)) b++;
  for (let i = a; i <= b; i++) cr.push(rwyPos(G, V.lat[i], V.lon[i], e.dir).cross);
  const hw = Math.max(2, Math.ceil(3 * ((D.sig.lat && D.sig.lat.mdt) || 0) / g.dt)); let mx = NaN;
  for (let i = 0; i < cr.length; i++) { const w = cr.slice(Math.max(0, i - hw), i + hw + 1).filter(isFinite).sort((p, q) => p - q); if (!w.length) continue;
    const x = w[w.length >> 1]; if (!(Math.abs(x) <= Math.abs(mx))) mx = x; }
  return { max: mx, gs0, gs50: 0.5 * gs0, t1: g.t[b], reached: isFinite(V.gs[b]) && V.gs[b] < 0.5 * gs0 };
}
function dirCtl(e) { return dirCtlOn(e, dataOf()); }
function xwSpd(e) {              // 233(a) 측풍 실증: AC 25-7D 구간 평균 |측풍| (10 m) km/h
  if (typeof acWind !== 'function' || !S.grid) return NaN;
  try { const A = acWind(e); return A.cross && isFinite(A.cross.mean) ? Math.abs(A.cross.mean) : NaN; } catch (x) { return NaN; }
}
/* 분석 기록: 기준 세트 · 기체 제원 · 기준 속도 (MATLAB fta_usar · Python usar_check 가 같은 규칙으로 다시 판정) */
function critRec() {
  const c = S.cfg, L = usarLims();
  return { set: usarOn() ? 'USAR' : 'FAA', rule: c.accRule, aircraft: { engines: c.acEng, baseWeight: +c.acBaseW, mtow: +c.acMtow, mlw: +c.acMlw, wingArea: +c.acWingS, VS0: +c.acVs0, VS1: +c.acVs1, VMC: +c.acVmc, VREF: +c.acVref, DH: +c.acDh },
    speedUnit: 'km/h', windUnit: windU().u, sinkLimit: sinkLim(), sinkCaution: +c.sinkCaution, vrPitch: +c.vrPitch, apprWin: +c.apprWin,
    limits: Object.fromEntries(Object.entries(L).map(([k, x]) => [k, isFinite(x.v) ? x.v : null])) };
}
function spRec(e) {
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null, o = evSpeeds(e), out = { source: o.src || null };
  for (const k of ['vr', 'tR', 'vlof', 'v15', 'vgate', 'vapp', 'vtd']) if (k in o) out[k] = r(o[k]);
  if (e.type === 'ld') { const d = dirCtl(e); out.dirCtl = d ? { maxCross: r(d.max), gs50: r(d.gs50), reached: d.reached } : null; }
  out.xwind = r(xwSpd(e));
  { const W = evWeight(e); out.weight = { w: r(W.w), base: r(W.base), parts: Object.fromEntries(W.parts.map(x => [x.k, r(x.v)])), t: r((e.type === 'to' ? e.pts.R : e.pts.D) && (e.type === 'to' ? e.pts.R : e.pts.D).t) }; }
  return out;
}
/* 중량 (v0.39): 기준중량(연료·제빙액을 뺀 기체 고유 중량, 입력) + 연료 좌·중앙·우 + 제빙액 (kg, 자료).
 * 탱크별 열이 하나도 없고 '연료량' 전체 열만 있으면 그것을 씀. 자료에 있는 열 중 하나라도 그 시각 값이 없으면 NaN (빠뜨리고 더하지 않음) */
const WT_PARTS = [['fuel_l', '연료 좌'], ['fuel_c', '연료 중앙'], ['fuel_r', '연료 우'], ['deice', '제빙액']];
function wtPartsIn(sig) { const p = WT_PARTS.filter(([k]) => sig[k]); if (!p.some(([k]) => k !== 'deice') && sig.fuel) p.unshift(['fuel', '연료 전체']); return p; }
function acWeightAtOn(D, t) {
  const base = +D.cfg.acBaseW, P = wtPartsIn(D.sig), parts = P.map(([k, n]) => ({ k, n, v: atOn(D, k, t) }));
  const fl = parts.reduce((a, x) => a + x.v, 0);
  return { base, parts, fluids: parts.length ? fl : NaN, w: base > 0 && parts.length && isFinite(fl) ? base + fl : NaN,
    why: !(base > 0) ? '기준중량 입력 필요' : !parts.length ? '연료·제빙액 열 없음' : !isFinite(fl) ? '그 시각 연료·제빙액 값 없음' : '' };
}
function acWeightAt(t) { return acWeightAtOn(dataOf(), t); }
function evWeight(e) { const P = e.type === 'to' ? e.pts.R : e.pts.D; return acWeightAt(P ? P.t : NaN); }   // 이륙 = 이륙 시작(브레이크 해제), 착륙 = 접지
function wtTxt(W) { return W.parts.map(x => `${x.n} ${f(x.v, 1)}`).join(' + '); }
function wtRow(R, nm, e) {
  const W = evWeight(e), to = e.type === 'to', lim = +(to ? S.cfg.acMtow : S.cfg.acMlw), idx = (to ? S.ev.TO : S.ev.LD).indexOf(e);
  if (!W.parts.length && !(W.base > 0)) return;
  const st = !isFinite(W.w) || !(lim > 0) ? 'na' : W.w <= lim ? 'ok' : to ? 'bad' : 'warn';
  R.push({ ev: nm, type: e.type, idx, item: `${to ? '이륙 중량 (이륙 시작)' : '착륙 중량 (접지)'}`, val: isFinite(W.w) ? +W.w.toFixed(1) : null, U: null, unit: 'kg',
    lim: lim > 0 ? `≤ ${lim} (${to ? '최대이륙중량' : '설계착륙중량'})` : `${to ? '최대이륙중량' : '설계착륙중량'} 입력 필요`, st,
    basis: (W.why ? W.why + ' · ' : `기준중량 ${f(W.base, 1)} + ${wtTxt(W)} · `) + (to ? 'USAR 25 최대중량' : st === 'warn' ? 'USAR 473(b) 설계착륙중량 초과 — 과중량 착륙(구조 점검 대상)' : 'USAR 473(b) 설계착륙중량') });
}
function usarRows(row, R) {        // 기체 제원 점검 (한 번): USAR 73
  const c = S.cfg, L = usarLims(), vref = +c.acVref;
  R.push({ ev: '기체 제원', type: '', idx: -1, item: `기준 착륙접근속도 VREF (${c.acEng === 'multi' ? '다발' : '단발'})`, val: vref > 0 ? vref : null, U: null, unit: 'km/h',
    lim: isFinite(L.vref.v) ? `≥ ${L.vref.v} (${L.vref.txt})` : L.vref.need, st: !(vref > 0) ? 'na' : isFinite(L.vref.v) ? (vref >= L.vref.v ? 'ok' : 'bad') : 'na', basis: 'USAR 73 — 기체 제원 설정 값 점검' });
}
function verdictRows() {
  if (!S.ev) return [];
  const c = S.cfg, R = [], u = e => (typeof eventUnc === 'function' ? eventUnc(e) : {});
  const row = (ev, e, item, val, U, unit, lim, st, basis, d = 1) => R.push({ ev, type: e ? e.type : '', idx: e ? (e.type === 'to' ? S.ev.TO : S.ev.LD).indexOf(e) : -1, item,
    val: isFinite(val) ? +(+val).toFixed(d) : null, U: isFinite(U) && U > 0 ? +(+U).toFixed(d) : null, unit, lim, st, basis });
  const us = usarOn(), ULim = usarLims();
  if (us) usarRows(row, R);
  if (typeof rtoGaRows === 'function') rtoGaRows(row, R);        // 이륙 포기 · 복행 (usar2.js, v0.52)
  const evs = [...S.ev.TO, ...S.ev.LD].sort((x, y) => (x.pts.L || x.pts.D).t - (y.pts.L || y.pts.D).t);
  for (const e of evs) {
    const nm = `${e.type === 'to' ? '이륙' : '착륙'} #${e.k}`, U = u(e), cr = isFinite(e.maxCross) ? Math.abs(e.maxCross) : NaN;
    if (e.type === 'to') {
      row(nm, e, '지상활주 거리 (GS 적분)', e.rollGS, U.rollU, 'm', c.accToRoll > 0 ? `≤ ${c.accToRoll} m` : '-', vdUpper(e.rollGS, U.rollU, +c.accToRoll), '합격 기준 (설정)');
      const rr = rollRefTxt(e);
      row(nm, e, '이륙시작 기준', NaN, NaN, '', '브레이크 해제', rr.ok ? 'ok' : 'warn', rr.txt);
      if (us) {
        const sp = evSpeeds(e), src = sp.src ? `${S.sig[sp.src].label} · ${asCalTxt()}` : '대기속도 열 없음';
        const spd = (item, v, L, basis, extra = '') => row(nm, e, item, v, NaN, 'km/h', isFinite(L.v) ? `≥ ${L.v} (${L.txt})` : L.need, isFinite(L.v) ? vdLower(v, NaN, L.v) : 'na', `${basis} · ${src}${extra}`);
        if (S.sig.pitch) spd('기수 들기 속도 VR', sp.vr, ULim.vr, `USAR 51(a)(${c.acEng === 'multi' ? 1 : 2})`, isFinite(sp.vr) ? ` · 피치 +${c.vrPitch}° 시점` : ' · 피치가 안 들려 시점 못 찾음');
        else row(nm, e, '기수 들기 속도 VR', NaN, NaN, 'km/h', isFinite(ULim.vr.v) ? `≥ ${ULim.vr.v} (${ULim.vr.txt})` : ULim.vr.need, 'hold', `USAR 51(a) · 피치각 열이 없어 기수 들기 시점을 못 찾음 — 이륙 순간 속도 VLOF ${f(sp.vlof, 1)} km/h 참고`);
        spd(`15 m 높이 속도 V15m (${e.href} ${c.toHeight} m)`, sp.v15, ULim.v15, `USAR 51(b)(${c.acEng === 'multi' ? 1 : 2})`, +c.toHeight === 15 ? '' : ` · 이륙완료 높이 설정이 ${c.toHeight} m (15 m 아님)`);
      }
    } else {
      const s = e.sink, su = U.sinkU, warn = sinkLim(), cau = +c.sinkCaution;
      let st = vdUpper(s, su, warn);
      if (st === 'ok' && isFinite(s) && cau > 0 && s > cau) st = 'warn';
      row(nm, e, `접지 강하율 (직전 ${c.sinkWin} s)`, s, su, 'm/s', `주의 > ${cau} · 부적합 > ${warn}`, st,
        us ? `USAR 473(d) 설계 제한 강하속도 ${f(warn / FTS, 1)} ft/s · 주의 ${f(cau / FTS, 1)} ft/s (설정)` : 'AC 25-7 (6 ft/s) · 14 CFR 25.473 (10 ft/s)', 2);
      if (us) {
        const sp = evSpeeds(e), src = sp.src ? `${S.sig[sp.src].label} · ${asCalTxt()}` : '대기속도 열 없음';
        row(nm, e, `접근 속도 (${c.ldHeight} m 통과 전 ${c.apprWin} s 최소)`, sp.vapp, NaN, 'km/h', isFinite(+c.acVref) && +c.acVref > 0 ? `≥ VREF ${+c.acVref}` : 'VREF 입력 필요',
          +c.acVref > 0 ? vdLower(sp.vapp, NaN, +c.acVref) : 'na', `USAR 75(a) · ${src}${+c.ldHeight === 15 ? '' : ` · 접근 기준 높이 설정이 ${c.ldHeight} m (15 m 아님)`}`);
        const dc = dirCtl(e), lim = +c.accCross > 0 ? +c.accCross : e.rwy && +c.rwyWidth > 0 ? +c.rwyWidth / 2 : 0;
        if (dc) row(nm, e, `방향 조종: 접지 ~ GS 50 % (${f(dc.gs50, 0)} km/h) 최대 중심선 편차`, Math.abs(dc.max), NaN, 'm', lim > 0 ? `≤ ${lim} m${+c.accCross > 0 ? '' : ' (활주로 폭 절반)'}` : '-',
          !dc.reached ? 'warn' : vdUpper(Math.abs(dc.max), NaN, lim), dc.reached ? 'USAR 233(b)' : 'USAR 233(b) · 자료 안에서 GS 가 접지 속도의 50 % 아래로 줄지 않음');
      }
      if (S.sig.nz) row(nm, e, '접지 하중 nz', e.nzPk, NaN, 'g', `< ${c.nzHard}`, isFinite(e.nzPk) ? (e.nzPk >= c.nzHard ? 'bad' : 'ok') : 'na', '하드랜딩 의심 기준 (설정)', 2);
      const nb = e.bounce ? e.bounce.n : 0;
      row(nm, e, '바운스', nb, NaN, '회', `≤ ${+c.accBounce || 0}회`, nb > (+c.accBounce || 0) ? 'warn' : 'ok', us ? 'USAR 75(c) 튐 · 합격 기준 (설정)' : '합격 기준 (설정)', 0);
      if (typeof ldDynRows === 'function') ldDynRows(row, nm, e);     // 퍼포이징 · 지상 루프 (usar2.js, v0.52)
      if (e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross)) {
        const aim = +c.gsAim || 0, bl = +c.tdBoxAlong || 0, bc = +c.tdBoxCross || 0, inside = Math.abs(e.pts.D.along - aim) <= bl && Math.abs(e.pts.D.cross) <= bc;
        R.push({ ev: nm, type: e.type, idx: S.ev.LD.indexOf(e), item: '접지점 (시단 거리 / 중심선 편차)', val: `${f(e.pts.D.along, 1)} / ${f(e.pts.D.cross, 1)}`, U: null, unit: 'm',
          lim: bl > 0 && bc > 0 ? `${aim} ± ${bl} / ± ${bc}` : '-', st: bl > 0 && bc > 0 ? (inside ? 'ok' : 'warn') : 'na', basis: '목표 상자 (이착륙 탭 접지점 분산)' });
      }
      row(nm, e, '착륙 지상활주 거리 (GS 적분)', e.rollGS, U.rollU, 'm', c.accLdRoll > 0 ? `≤ ${c.accLdRoll} m` : '-', e.rollTrunc ? 'warn' : vdUpper(e.rollGS, U.rollU, +c.accLdRoll), e.rollTrunc ? '착륙활주가 자료 끝에서 끊김' : '합격 기준 (설정)');
    }
    wtRow(R, nm, e);
    if (typeof attRows === 'function') attRows(row, nm, e);          // 이착륙 자세 · 크랩각 (limits.js)
    row(nm, e, '지상활주 중 최대 중심선 편차', cr, NaN, 'm', c.accCross > 0 ? `≤ ${c.accCross} m` : '-', vdUpper(cr, NaN, +c.accCross), '합격 기준 (설정)');
    const xw = vdXwind(e);
    const WU = windU();              // 측풍 상한(accXwind)은 풍속 표시 단위로 넣음
    if (isFinite(xw)) row(nm, e, '최대 측풍 (AC 25-7D 구간, 10 m, 돌풍 포함)', wnd(xw), NaN, WU.u, c.accXwind > 0 ? `≤ ${c.accXwind} ${WU.u}` : '-', vdUpper(wnd(xw), NaN, +c.accXwind), '측풍 한계 (설정)');
    if (us) { const xk = xwSpd(e);
      if (isFinite(xk)) R.push({ ev: nm, type: e.type, idx: (e.type === 'to' ? S.ev.TO : S.ev.LD).indexOf(e), item: '90° 측풍 실증 (AC 25-7D 구간 평균, 10 m)', val: +wnd(xk).toFixed(1), U: null, unit: WU.u,
        lim: isFinite(ULim.xw.v) ? `≥ ${+wnd(ULim.xw.v).toFixed(2)} (${ULim.xw.txt}${WU.u === 'km/h' ? '' : ` = ${ULim.xw.v} km/h`})` : ULim.xw.need, st: isFinite(ULim.xw.v) && xk >= ULim.xw.v ? 'ok' : 'na',
        basis: isFinite(ULim.xw.v) ? (xk >= ULim.xw.v ? 'USAR 233(a) — 이 시험으로 0.2 VS0 측풍 실증' : 'USAR 233(a) — 측풍이 0.2 VS0 보다 약해 실증 자료로는 못 씀 (부적합 아님)') : 'USAR 233(a)' }); }
  }
  if (typeof excRows === 'function') excRows(R);                    // 한계 초과 (limits.js)
  const Q = S.quality;
  if (Q) R.push({ ev: '자료', type: '', idx: -1, item: '데이터 품질', val: `경고 ${Q.summary.warn} · 주의 ${Q.summary.caution}`, U: null, unit: '', lim: '경고 0',
    st: Q.summary.warn ? 'warn' : 'ok', basis: '품질 · 분석 정보 탭 (경고가 있으면 결과 신뢰성 확인)' });
  return R;
}
function verdictCount(R = verdictRows()) { const n = { ok: 0, warn: 0, bad: 0, hold: 0, na: 0 }; for (const r of R) n[r.st]++; return n; }
function verdictOverall(n) { return n.bad ? 'bad' : n.hold ? 'hold' : n.warn ? 'warn' : n.ok ? 'ok' : 'na'; }
function vdValTxt(r) { return r.val === null ? '-' : `${typeof r.val === 'number' ? r.val : esc(r.val)}${r.U !== null ? ` <small>± ${r.U}</small>` : ''}${r.unit ? ' ' + esc(r.unit) : ''}`; }
function verdictHtml(R = verdictRows(), { report = false } = {}) {
  if (!R.length) return '<div class="hint">판정할 이륙·착륙이 없습니다.</div>';
  const n = verdictCount(R), o = verdictOverall(n), [ot, oc] = VD_ST[o];
  // v0.46: 화면에서는 개수 칩이 거르기 단추 (누르면 그 판정만) — 보고서는 그대로 글자
  const F = report ? 'all' : vdFilt(n);
  const chip = k => report ? `<span class="vdchip" style="border-color:${VD_ST[k][1]};color:${VD_ST[k][1]}">${VD_ST[k][0]} <b>${n[k]}</b></span>`
    : `<button type="button" class="vdchip${F === k ? ' on' : ''}" data-vdf="${k}" style="--c:${VD_ST[k][1]}" title="${VD_ST[k][0]} 항목만 보기">${VD_ST[k][0]} <b>${n[k]}</b></button>`;
  const iss = n.bad + n.hold + n.warn;
  const pre = report ? '' : `<button type="button" class="vdchip all${F === 'all' ? ' on' : ''}" data-vdf="all" title="모든 항목">전체 <b>${R.length}</b></button>${iss ? `<button type="button" class="vdchip iss${F === 'issue' ? ' on' : ''}" data-vdf="issue" title="부적합 · 판정 보류 · 주의만">확인 필요 <b>${iss}</b></button>` : ''}<span class="vdsep"></span>`;
  const head = `<div class="vdhead"><span class="vdall" style="background:${oc}">${o === 'ok' ? '✔ ' : o === 'na' ? '' : '⚠ '}종합: ${ot}</span>${pre}${['bad', 'hold', 'warn', 'ok', 'na'].filter(k => n[k]).map(chip).join('')}
    <span class="hint">기준 세트: ${usarOn() ? '군용항공기 표준감항인증기준 Part 2 (USAR = STANAG 4671)' : 'FAA 14 CFR Part 25 · AC 25-7D'} · 판정 규칙: ${S.cfg.accRule === 'simple' ? '측정값만 비교' : '불확도(95 %) 고려 — 기준과 겹치면 판정 보류'}</span></div>`;
  let last = '';
  const rows = R.map(r => { const [t, col] = VD_ST[r.st], first = r.ev !== last; last = r.ev;
    const stc = report ? `<td style="color:${col};font-weight:700;white-space:nowrap">${r.st === 'ok' ? '✔ ' : r.st === 'na' ? '' : '● '}${t}</td>`
      : `<td class="vdst"><span class="vdp">${r.st === 'ok' ? '✔' : r.st === 'na' ? '–' : r.st === 'bad' ? '✕' : '!'} ${t}</span></td>`;
    return `<tr class="vdr ${first ? 'vdfirst' : ''}" data-st="${r.st}" style="--c:${col}"${!report && r.idx >= 0 ? ` data-vdgo="${r.type}:${r.idx}" title="눌러서 이착륙 상세 보기"` : ''}><td>${first ? `<b>${esc(r.ev)}</b>` : ''}</td><td>${esc(r.item)}</td><td class="num">${vdValTxt(r)}</td><td>${esc(r.lim)}</td>
      ${stc}<td class="hint">${esc(r.basis)}</td></tr>`; }).join('');
  return head + `<table class="vdtab" id="${report ? 'vdTableRep' : 'vdTable'}"${report ? '' : ` data-f="${F}"`}><tr><th>구분</th><th>항목</th><th class="num">측정값 (± 95 %)</th><th>기준</th><th>판정</th><th>근거</th></tr>${rows}</table>`;
}
function verdictTsv(R = verdictRows()) {
  return [['구분', '항목', '측정값', '불확도(95%)', '단위', '기준', '판정', '근거'], ...R.map(r => [r.ev, r.item, r.val ?? '', r.U ?? '', r.unit, r.lim, VD_ST[r.st][0], r.basis])].map(x => x.join('\t')).join('\n');
}
/* 시험 정보 (시험 번호·일자·기체·장소·운용자·목적, 작성·검토·승인자) — 이 PC 에 암호화 보관, 보고서·분석 기록에 들어감 */
const TI_FIELDS = [['no', '시험 번호'], ['date', '시험 일자'], ['ac', '기체 (호기)'], ['site', '시험 장소'], ['op', '조종·운용자'], ['purpose', '시험 목적'], ['author', '작성자'], ['reviewer', '검토자'], ['approver', '승인자']];
function testInfo() { if (!S.testInfo) { const t = loadLS('fta.testInfo', {}); S.testInfo = Object.fromEntries(TI_FIELDS.map(([k]) => [k, String((t && t[k]) ?? '').replace(/[<>&"]/g, '').slice(0, 80)])); } return S.testInfo; }
function renderTestInfo() {
  const box = $('#testInfo'); if (!box) return; const T = testInfo();
  box.innerHTML = TI_FIELDS.map(([k, nm]) => `<label>${nm} <input type="text" data-ti="${k}" value="${esc(T[k] || '')}" maxlength="80"${k === 'date' ? ' placeholder="예: 2026-12-05"' : ''}></label>`).join('');
  tiSumTxt();
}
function tiSumTxt() {             // v0.56: 접은 시험 정보 칸 요약 (번호 · 일자 · 채운 칸 수)
  const T = testInfo(), sm = $('#tiSum'); if (!sm) return; const n = TI_FIELDS.filter(([k]) => T[k]).length;
  sm.textContent = n ? [T.no, T.date, `${n}/${TI_FIELDS.length}칸`].filter(Boolean).join(' · ') : '비어 있음 — 눌러서 입력 (보고서 · 분석 기록에 들어감)';
}
// 판정 거르기 (화면만): 고른 판정이 0개가 되면 전체로
function vdFilt(n) { const F = S.vdF || 'all'; if (F === 'all') return F; if (F === 'issue') return n.bad + n.hold + n.warn ? F : 'all'; return n[F] ? F : 'all'; }
function bindVerdictFilter() {
  const box = $('#ovVerdict'); if (!box || box._vdf) return; box._vdf = true;
  box.addEventListener('click', e => { const b = e.target.closest('[data-vdf]'); if (!b) return; e.stopPropagation();
    S.vdF = b.dataset.vdf === S.vdF && b.dataset.vdf !== 'all' ? 'all' : b.dataset.vdf;
    const T = $('#vdTable'); if (T) T.dataset.f = S.vdF;
    for (const x of $$('#ovVerdict [data-vdf]')) x.classList.toggle('on', x.dataset.vdf === S.vdF); });
}
function renderVerdict() { const b = $('#ovVerdict'); if (!b) return; bindVerdictFilter(); renderTestInfo(); b.innerHTML = S.ev ? verdictHtml() : '<div class="hint">분석하면 합격 기준 대비 판정이 여기에 나옵니다.</div>'; }
document.addEventListener('input', e => { const k = e.target && e.target.dataset && e.target.dataset.ti; if (!k) return;
  testInfo()[k] = e.target.value.replace(/[<>&"]/g, '').slice(0, 80); saveLS('fta.testInfo', S.testInfo); tiSumTxt(); });
document.addEventListener('change', e => { const k = e.target && e.target.dataset && e.target.dataset.cfg; if (!k) return;
  if (k === 'windUnit') {           // 풍속 단위: 측풍 상한 값도 같이 바꿈 (같은 바람 세기로)
    const old = S.cfg.windUnit, v = e.target.value === 'ms' ? 'ms' : 'kmh';
    if (old !== v && +S.cfg.accXwind > 0) { S.cfg.accXwind = +(+S.cfg.accXwind * (v === 'ms' ? 1 / 3.6 : 3.6)).toFixed(v === 'ms' ? 4 : 2);   /* m/s 는 4자리 → 되돌려도 같은 km/h */ const a = $('[data-cfg="accXwind"]'); if (a) a.value = S.cfg.accXwind; }
    S.cfg.windUnit = v; saveLS('fta.cfg', S.cfg); windUnitLabels();
    if (S.ev && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt();
  }
  if (/^(acc|ac[A-Z]|asCal|critSet|sinkUsar|vrPitch|apprWin|gaGrad|gaMinH|porp|gloop|lo(Pitch|Roll)|td(Pitch|Roll|Crab)|hdgVar|excTable)/.test(k)) {   // 합격 기준 · 기준 세트 · 기체 제원 · 자세 · 한계 초과: 분석을 다시 돌리지 않고 바로 반영
    const v = e.target.value; S.cfg[k] = k === 'asCal' ? !!e.target.checked : k === 'hdgVar' ? Math.max(-180, Math.min(180, parseFloat(v) || 0)) : typeof DEF_CFG[k] === 'number' ? Math.max(0, parseFloat(v) || 0) : k === 'excTable' ? v.slice(0, 4000) : (CFG_ENUM[k] && !CFG_ENUM[k].includes(v) ? DEF_CFG[k] : /^(lo|td)/.test(k) ? v.replace(/[^0-9.+\-eE]/g, '').slice(0, 30) : v);
    if (typeof DEF_CFG[k] === 'number') e.target.value = S.cfg[k];
    saveLS('fta.cfg', S.cfg);
  }
  if (k === 'windH' || k === 'windAdsH' || k === 'gustSec') {   // 바람 (AC 25-7D): 분석을 다시 돌리지 않고 바로 반영 (탐지와 무관)
    const x = parseFloat(e.target.value), d = DEF_CFG[k], lim = WIND_LIM[k];
    S.cfg[k] = isFinite(x) ? Math.min(lim[1], Math.max(lim[0], x)) : d; e.target.value = S.cfg[k];
    saveLS('fta.cfg', S.cfg);
    if (S.ev && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt();
  }
  if (/^(acc|ac[A-Z]|asCal|critSet|vrPitch|apprWin|gaGrad|gaMinH|porp|gloop|sink|nzHard|tdBox|gsAim|wind|gust|lo(Pitch|Roll)|td(Pitch|Roll|Crab)|hdgVar|excTable|windUnit)/.test(k)) setTimeout(() => { if (S.ev) renderVerdict(); if (S.ev && (k === 'hdgVar' || /^(lo|td)/.test(k)) && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt(); }, 60); });
document.addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest) return;
  const go = t.closest('[data-vdgo]');
  if (go) { const [ty, i] = go.dataset.vdgo.split(':'); showTab('evt'); $('#evtSel').value = `${ty === 'to' ? 'to' : 'ld'}:${i}`; renderEvt(); return; }
  if (t.id === 'vdCopy') { navigator.clipboard.writeText(verdictTsv()).then(() => msg('판정 요약 표를 복사했습니다. Excel·한글에 붙여넣기 하세요.', 'ok'), () => msg('복사하지 못했습니다.', 'err')); return; }
  if (t.id === 'vdCrit') { showTab('map'); const d = $('#accBox'); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'center' }), 50); } }
});
/* 보고서 첫 쪽: 시험 정보 · 판정 요약 · 서명란 */
function verdictReportHtml() {
  const T = testInfo(), info = TI_FIELDS.filter(([k]) => !['author', 'reviewer', 'approver'].includes(k));
  return `<h2>시험 판정 요약</h2><table class="ti">${[0, 2, 4].map(i => `<tr>${info.slice(i, i + 2).map(([k, nm]) => `<th>${nm}</th><td>${esc(T[k] || '')}</td>`).join('')}</tr>`).join('')}</table>
    ${verdictHtml(verdictRows(), { report: true })}
    <table class="sign"><tr><th></th><th>작성</th><th>검토</th><th>승인</th></tr><tr><th>이름</th><td>${esc(T.author || '')}</td><td>${esc(T.reviewer || '')}</td><td>${esc(T.approver || '')}</td></tr>
    <tr><th>서명</th><td></td><td></td><td></td></tr><tr><th>일자</th><td></td><td></td><td></td></tr></table>`;
}
/* 풍속 단위가 들어간 설정 이름표 */
function windUnitLabels() { for (const el of $$('.wu')) el.textContent = windU().u; }
