// @ts-check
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
    D.pts.map(p => `<tr><td>#${p.k}</td><td>${esc(p.rwy)}</td><td class="num">${f(p.along, 1)}</td><td class="num">${f(p.along - D.aim, 1)}</td><td class="num">${f(p.cross, 2)}</td><td class="num">${f(p.gs, 1)}</td><td class="num">${f(p.sink, 2)}</td><td>${
        p.inside === null ? '-' : p.inside ? '<span class="ok">안</span>' : '<span class="bad">밖</span>'}</td></tr>`).join('')
        +
    `<tr><th colspan="2">평균${D.pts.length > 1 ? ' (σ)' : ''}</th><th class="num">${f(D.A.m, 1)}${D.pts.length > 1 ? ` (${f(D.A.sd, 1)})` : ''}</th><th class="num">${f(D.A.m - D.aim, 1)}</th>` +
      `<th class="num">${f(D.X.m, 2)}${D.pts.length > 1 ? ` (${f(D.X.sd, 2)})` : ''}</th><th></th><th></th><th>${D.on ? f(D.inPct, 0) + '% 안' : '-'}</th></tr>` +
    (D.pts.length > 1 ? `<tr><th colspan="2">2σ 범위 (약 95 %)</th><th class="num">± ${f(2 * D.A.sd, 1)}</th><th></th><th class="num">± ${f(2 * D.X.sd, 2)}</th>` : `<tr><th colspan="5" class="hint">착륙 1회라 분산(σ)은 없습니다</th>`) + `<th colspan="3" class="hint">${
        D.on ? `목표 상자: 조준점 ${D.aim} m ± ${D.bl} m, 중심선 ± ${D.bc} m` : '목표 상자 없음 (상자 크기 0)'}</th></tr></table>`;
}
function tdReportHtml() { const D = tdDispersion(); return D.pts.length ? `<h3>접지점 분산</h3>${tdHtml(D)}` : ''; }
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

/* 화면(접지점 분산 표 · 자료 끊김 표 · 그래프)은 modea-ui.js (0.90.9, 기술 부채 §37 항목 8) */
