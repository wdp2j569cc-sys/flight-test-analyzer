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
    marker: { size: 10, color: D.pts.map(p => p.inside ? '#188038' : '#d93025'), symbol: 'x' } }];
  if (D.pts.length > 1) data.push({ type: 'scatter', mode: 'markers', name: '평균', x: [D.A.m], y: [D.X.m], marker: { size: 12, symbol: 'circle-open', color: '#1a73e8', line: { width: 2 } } });
  const shapes = [{ type: 'rect', x0: D.aim - D.bl, x1: D.aim + D.bl, y0: -D.bc, y1: D.bc, line: { color: '#188038', dash: 'dash' }, fillcolor: 'rgba(24,128,56,0.06)' },
    { type: 'line', x0: Math.min(0, D.aim - 2 * D.bl), x1: D.aim + 2 * D.bl, y0: 0, y1: 0, line: { color: '#888', width: 1 } }];
  if (D.pts.length > 2 && isFinite(D.A.sd)) shapes.push({ type: 'circle', x0: D.A.m - 2 * D.A.sd, x1: D.A.m + 2 * D.A.sd, y0: D.X.m - 2 * D.X.sd, y1: D.X.m + 2 * D.X.sd, line: { color: '#1a73e8', dash: 'dot' } });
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
  if (rssi) data.push({ type: 'scatter', mode: 'markers', name: S.sig.rssi.label, x: idx.map(dist), y: idx.map(i => rssi[i]), marker: { size: 3, color: '#1a73e8', opacity: 0.5 } });
  else data.push({ type: 'scatter', mode: 'lines', name: '지상국 거리', x: idx.map(i => tx(g.t[i])), y: idx.map(dist), line: { color: '#1a73e8', width: 1.2 } });
  if (gaps.length) data.push({ type: 'scatter', mode: 'markers', name: '자료 끊김', x: gaps.map(x => rssi ? x.dist : tx(x.t0)), y: gaps.map(x => rssi ? sigAt('rssi', x.t0) : x.dist),
    text: gaps.map(x => `${S.sig[x.k].label} ${f(x.dur, 1)} s`), marker: { size: gaps.map(x => Math.min(18, 6 + x.dur)), color: '#d93025', symbol: 'x' } });
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 },
    title: { text: rssi ? `${S.sig.rssi.label} 대 지상국 거리 (× = 자료 끊김)` : '지상국 거리와 자료 끊김 (×)', font: { size: 13 } },
    xaxis: rssi ? { title: { text: '지상국 거리 (km)' } } : timeAxis([g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: rssi ? S.sig.rssi.label + (maUnit('rssi') ? ` [${maUnit('rssi')}]` : '') : '지상국 거리 (km)' } } });
}

/* ==================== 시험 판정 요약 (v0.33, 감독관용) ====================
 * 이착륙마다 측정값(± 95 % 불확도)을 합격 기준과 비교해 적합 / 주의 / 부적합 / 판정 보류 / 기준 없음.
 * 판정 규칙(설정 accRule): guard = 불확도 고려(ISO 14253-1 방식 — 값+U ≤ 기준이면 적합, 값−U > 기준이면 부적합, 그 사이는 판정 보류),
 *                          simple = 측정값만 비교. 기준값 0 = 그 항목 기준 없음(값만 보임). */
const VD_ST = { ok: ['적합', 'var(--good,#188038)'], warn: ['주의', 'var(--warn,#e37400)'], bad: ['부적합', 'var(--bad,#d93025)'], hold: ['판정 보류', '#8e24aa'], na: ['기준 없음', 'var(--mu,#80868b)'] };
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
function verdictRows() {
  if (!S.ev) return [];
  const c = S.cfg, R = [], u = e => (typeof eventUnc === 'function' ? eventUnc(e) : {});
  const row = (ev, e, item, val, U, unit, lim, st, basis, d = 1) => R.push({ ev, type: e ? e.type : '', idx: e ? (e.type === 'to' ? S.ev.TO : S.ev.LD).indexOf(e) : -1, item,
    val: isFinite(val) ? +(+val).toFixed(d) : null, U: isFinite(U) && U > 0 ? +(+U).toFixed(d) : null, unit, lim, st, basis });
  const evs = [...S.ev.TO, ...S.ev.LD].sort((x, y) => (x.pts.L || x.pts.D).t - (y.pts.L || y.pts.D).t);
  for (const e of evs) {
    const nm = `${e.type === 'to' ? '이륙' : '착륙'} #${e.k}`, U = u(e), cr = isFinite(e.maxCross) ? Math.abs(e.maxCross) : NaN;
    if (e.type === 'to') {
      row(nm, e, '지상활주 거리 (GS 적분)', e.rollGS, U.rollU, 'm', c.accToRoll > 0 ? `≤ ${c.accToRoll} m` : '-', vdUpper(e.rollGS, U.rollU, +c.accToRoll), '합격 기준 (설정)');
      const rr = rollRefTxt(e);
      row(nm, e, '이륙시작 기준', NaN, NaN, '', '브레이크 해제', rr.ok ? 'ok' : 'warn', rr.txt);
    } else {
      const s = e.sink, su = U.sinkU, warn = +c.sinkWarn, cau = +c.sinkCaution;
      let st = vdUpper(s, su, warn);
      if (st === 'ok' && isFinite(s) && cau > 0 && s > cau) st = 'warn';
      row(nm, e, `접지 강하율 (직전 ${c.sinkWin} s)`, s, su, 'm/s', `주의 > ${cau} · 부적합 > ${warn}`, st, 'AC 25-7 (6 ft/s) · 14 CFR 25.473 (10 ft/s)', 2);
      if (S.sig.nz) row(nm, e, '접지 하중 nz', e.nzPk, NaN, 'g', `< ${c.nzHard}`, isFinite(e.nzPk) ? (e.nzPk >= c.nzHard ? 'bad' : 'ok') : 'na', '하드랜딩 의심 기준 (설정)', 2);
      const nb = e.bounce ? e.bounce.n : 0;
      row(nm, e, '바운스', nb, NaN, '회', `≤ ${+c.accBounce || 0}회`, nb > (+c.accBounce || 0) ? 'warn' : 'ok', '합격 기준 (설정)', 0);
      if (e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross)) {
        const aim = +c.gsAim || 0, bl = +c.tdBoxAlong || 0, bc = +c.tdBoxCross || 0, inside = Math.abs(e.pts.D.along - aim) <= bl && Math.abs(e.pts.D.cross) <= bc;
        R.push({ ev: nm, type: e.type, idx: S.ev.LD.indexOf(e), item: '접지점 (시단 거리 / 중심선 편차)', val: `${f(e.pts.D.along, 1)} / ${f(e.pts.D.cross, 1)}`, U: null, unit: 'm',
          lim: bl > 0 && bc > 0 ? `${aim} ± ${bl} / ± ${bc}` : '-', st: bl > 0 && bc > 0 ? (inside ? 'ok' : 'warn') : 'na', basis: '목표 상자 (이착륙 탭 접지점 분산)' });
      }
      row(nm, e, '착륙 지상활주 거리 (GS 적분)', e.rollGS, U.rollU, 'm', c.accLdRoll > 0 ? `≤ ${c.accLdRoll} m` : '-', e.rollTrunc ? 'warn' : vdUpper(e.rollGS, U.rollU, +c.accLdRoll), e.rollTrunc ? '착륙활주가 자료 끝에서 끊김' : '합격 기준 (설정)');
    }
    row(nm, e, '지상활주 중 최대 중심선 편차', cr, NaN, 'm', c.accCross > 0 ? `≤ ${c.accCross} m` : '-', vdUpper(cr, NaN, +c.accCross), '합격 기준 (설정)');
    const xw = vdXwind(e);
    if (isFinite(xw)) row(nm, e, '최대 측풍 (AC 25-7D 구간, 10 m, 돌풍 포함)', xw, NaN, 'km/h', c.accXwind > 0 ? `≤ ${c.accXwind} km/h` : '-', vdUpper(xw, NaN, +c.accXwind), '측풍 한계 (설정)');
  }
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
  const chip = k => `<span class="vdchip" style="border-color:${VD_ST[k][1]};color:${VD_ST[k][1]}">${VD_ST[k][0]} <b>${n[k]}</b></span>`;
  const head = `<div class="vdhead"><span class="vdall" style="background:${oc}">${o === 'ok' ? '✔ ' : o === 'na' ? '' : '⚠ '}종합: ${ot}</span>${['bad', 'hold', 'warn', 'ok', 'na'].filter(k => n[k]).map(chip).join('')}
    <span class="hint">판정 규칙: ${S.cfg.accRule === 'simple' ? '측정값만 비교' : '불확도(95 %) 고려 — 기준과 겹치면 판정 보류'}</span></div>`;
  let last = '';
  const rows = R.map(r => { const [t, col] = VD_ST[r.st], first = r.ev !== last; last = r.ev;
    return `<tr class="${first ? 'vdfirst' : ''}"${!report && r.idx >= 0 ? ` data-vdgo="${r.type}:${r.idx}" title="눌러서 이착륙 상세 보기"` : ''}><td>${first ? `<b>${esc(r.ev)}</b>` : ''}</td><td>${esc(r.item)}</td><td class="num">${vdValTxt(r)}</td><td>${esc(r.lim)}</td>
      <td style="color:${col};font-weight:700;white-space:nowrap">${r.st === 'ok' ? '✔ ' : r.st === 'na' ? '' : '● '}${t}</td><td class="hint">${esc(r.basis)}</td></tr>`; }).join('');
  return head + `<table class="vdtab" id="${report ? 'vdTableRep' : 'vdTable'}"><tr><th>구분</th><th>항목</th><th class="num">측정값 (± 95 %)</th><th>기준</th><th>판정</th><th>근거</th></tr>${rows}</table>`;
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
}
function renderVerdict() { const b = $('#ovVerdict'); if (!b) return; renderTestInfo(); b.innerHTML = S.ev ? verdictHtml() : '<div class="hint">분석하면 합격 기준 대비 판정이 여기에 나옵니다.</div>'; }
document.addEventListener('input', e => { const k = e.target && e.target.dataset && e.target.dataset.ti; if (!k) return;
  testInfo()[k] = e.target.value.replace(/[<>&"]/g, '').slice(0, 80); saveLS('fta.testInfo', S.testInfo); });
document.addEventListener('change', e => { const k = e.target && e.target.dataset && e.target.dataset.cfg; if (!k) return;
  if (/^acc/.test(k)) {   // 합격 기준: 분석을 다시 돌리지 않고 바로 반영
    const v = e.target.value; S.cfg[k] = typeof DEF_CFG[k] === 'number' ? Math.max(0, parseFloat(v) || 0) : (CFG_ENUM[k] && !CFG_ENUM[k].includes(v) ? DEF_CFG[k] : v);
    if (typeof DEF_CFG[k] === 'number') e.target.value = S.cfg[k];
    saveLS('fta.cfg', S.cfg);
  }
  if (k === 'windH' || k === 'windAdsH' || k === 'gustSec') {   // 바람 (AC 25-7D): 분석을 다시 돌리지 않고 바로 반영 (탐지와 무관)
    const x = parseFloat(e.target.value), d = DEF_CFG[k], lim = WIND_LIM[k];
    S.cfg[k] = isFinite(x) ? Math.min(lim[1], Math.max(lim[0], x)) : d; e.target.value = S.cfg[k];
    saveLS('fta.cfg', S.cfg);
    if (S.ev && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt();
  }
  if (/^(acc|sink|nzHard|tdBox|gsAim|wind|gust)/.test(k)) setTimeout(() => { if (S.ev) renderVerdict(); }, 60); });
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
