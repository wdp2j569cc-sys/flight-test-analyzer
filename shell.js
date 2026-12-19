'use strict';
/* 화면 틀: 테마 · 작업 순서 · 사이드바 · 보기 구간 · 연동 커서 · 개요 · 시험점 · 타임라인 · 메뉴 · 탭 · 내보내기 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ================= 화면 (macOS 스타일): 테마 · 개요 · 타임라인 · 연동 커서 · 시험점 · 단축키 ================= */
/* ---- 테마: 자동(시스템) / 라이트 / 다크. 그래프 색도 맞춤 ---- */
const isDark = () => document.documentElement.dataset.theme === 'dark';
const FG = () => isDark() ? '#e8e8ed' : '#1d1d1f';
const MUT = () => isDark() ? '#aeaeb2' : '#6e6e73';      // v0.59: 그래프 위 보조 글씨(구간 이름 · 평균값) = 흐린 글자색   // 그래프 위 검은 표시는 테마에 맞춰
function applyTheme() {
  const t = loadLS('fta.theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  for (const b of $$('#themeSeg button')) b.classList.toggle('on', b.dataset.theme === t);
}
/* 범례 위치: 그래프 안 오른쪽 위(tr) / 왼쪽 위(tl) / 그래프 밖(out, 그래프마다 원래 자리) */
function placeLegend(L, dark, line) {
  const pos = S.cfg.legendPos || 'tr', nLeg = L._legN || 0; delete L._legN;
  if (L.legend && L.legend._keep) { delete L.legend._keep; return; }      // 칸이 여러 개라 그래프 안에 두면 선을 가림 → 아래에 둠
  if (pos === 'out' || L.showlegend === false) return;
  const isMap = !!(L.yaxis && L.yaxis.scaleanchor);      // 0.80.2: 지도(가로세로 비 고정)는 항목이 많아도 경로 옆 빈 자리에 (fitLegend, 없으면 밖)
  if (nLeg > 6 && !L.scene && !isMap) {          // v0.56: 항목이 많으면 그래프 안 범례가 선을 가림 → 오른쪽 밖
    L.legend = Object.assign({}, L.legend, { orientation: 'v', x: 1.02, xanchor: 'left', y: 1, yanchor: 'top', bgcolor: 'rgba(0,0,0,0)', borderwidth: 0, _auto: 1 });     // _auto: 그림 내보내기는 예전처럼 아래로 (pptx.js figTidy)
    L.margin = Object.assign({}, L.margin, { r: Math.max((L.margin && L.margin.r) || 0, 140) }); return;
  }
  const dom = (L.xaxis && L.xaxis.domain) || [0, 1];
  const title = L.legend && L.legend.title ? Object.assign({}, L.legend.title, { side: 'top' }) : undefined;
  L.legend = Object.assign({}, L.legend, { orientation: 'v', x: pos === 'tl' ? dom[0] + 0.01 : dom[1] - 0.01, xanchor: pos === 'tl' ? 'left' : 'right', y: 0.99, yanchor: 'top', _in: pos,     // _in: 그린 뒤 fitLegend 가 빈 자리로 옮김
    bgcolor: dark ? 'rgba(44,44,46,0.82)' : 'rgba(255,255,255,0.86)', bordercolor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)', borderwidth: 1 });
  if (title) L.legend.title = title;
}
/* macOS 시스템 색 (라이트 · 다크): 그래프 선 순서 — 파랑 · 주황 · 초록 · 빨강 · 보라 · 청록 · 분홍 · 남색 · 갈색 · 민트 · 노랑 · 회색 (v0.45) */
const MAC_COLORS = SERIES_COLORS;     // Plotly 기본 색 순서도 같은 8색 (v0.47)
/* 0.95.4: themeLayout 을 단계별로 나눔 (결과 그대로). P = 테마 색 { dark, fg, grid, line } */
function themeColors() {
  const dark = isDark();
  return { dark, fg: dark ? '#e5e5ea' : '#1d1d1f', grid: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)', line: dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.25)' };
}
function themeBase(L, P) {      // 바탕 · 색 순서 · 글꼴 · 마우스 설명 상자
  const { dark, fg } = P;
  L.paper_bgcolor = 'rgba(0,0,0,0)'; if (!L.plot_bgcolor) L.plot_bgcolor = 'rgba(0,0,0,0)';      // 바탕 지도 칸 색(geo.js)은 그대로
  if (!L.colorway) L.colorway = MAC_COLORS[dark ? 'dark' : 'light'];
  L.font = Object.assign({ family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', size: FIG_FONT.label }, L.font || {}, { color: fg });
  L.hoverlabel = Object.assign({ bgcolor: dark ? 'rgba(44,44,46,0.96)' : 'rgba(255,255,255,0.97)', bordercolor: dark ? '#48484a' : '#d1d1d6', font: { color: fg, family: L.font.family, size: FIG_FONT.label } }, L.hoverlabel || {});
}
function themeLegendTitle(L, P) {      // 범례 · 그래프 제목
  const { fg } = P;
  placeLegend(L, P.dark, P.line);
  if (L.legend) L.legend.font = Object.assign({}, L.legend.font || {}, { color: fg });
  if (L.legend && L.legend.orientation !== 'h' && L.legend.tracegroupgap === undefined) L.legend.tracegroupgap = 2;      // 0.80.2: 항목마다 묶음(legendgroup)이면 Plotly 기본 10 px 틈 → 범례가 길어져 빈 자리에 못 들어가던 것
  if (L.legend) L.legend.font = Object.assign({ size: FIG_FONT.label }, L.legend.font || {});
  if (typeof L.title === 'string') L.title = { text: L.title };      // 0.94.14 공통 양식: 그래프 제목 크기 한 가지 (제목 글만 준 그래프도)
  if (L.title && typeof L.title === 'object') L.title.font = Object.assign({ size: FIG_FONT.title }, L.title.font || {}, { color: fg });
}
function themeAxis(a, P) {      // 축 하나: 격자 · 선 · 눈금 · 이름 글자
  const { dark, fg } = P;
  a.gridcolor = P.grid; a.zerolinecolor = dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)'; if (!a.linecolor || a.linecolor === '#c7c7cc' || a.linecolor === '#505055') a.linecolor = P.line;
  if (a.ticks === undefined) a.ticks = ''; if (a.exponentformat === undefined) a.exponentformat = 'power'; if (a.title && typeof a.title === 'object') a.title.standoff = a.title.standoff ?? 6;     // 0.80.2 exponentformat: 800n · 2µ 같은 SI 접두어 대신 10의 거듭제곱 (단위 km/h · m 와 헷갈림)
  if (typeof a.title === 'string') a.title = { text: a.title };
  const tt = a.title && typeof a.title === 'object';
  a.tickfont = Object.assign({ size: FIG_FONT.tick }, a.tickfont || {}); if (tt) a.title.font = Object.assign({ size: FIG_FONT.label }, a.title.font || {});      // 0.94.14 공통 양식: 눈금 10 · 축 이름 11 (따로 정한 칸은 그대로)
  if (!a._colored) { a.tickfont.color = fg; if (tt) a.title.font.color = fg; }
}
function themeLayout(L) {
  const P = themeColors();
  themeBase(L, P);
  themeLegendTitle(L, P);
  if (!Object.keys(L).some(k => /^[xy]axis\d*$/.test(k)) && !L.scene) { L.xaxis = {}; L.yaxis = {}; }
  for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k) && L[k]) themeAxis(L[k], P);
  if (L.scene) for (const k of ['xaxis', 'yaxis', 'zaxis']) { L.scene[k] = Object.assign({ exponentformat: 'power' }, L.scene[k] || {}, { gridcolor: P.grid, color: P.fg, backgroundcolor: 'rgba(0,0,0,0)', showbackground: false }); }
  return L;
}

/* ---- 작업 순서 표시줄 (v0.46): 열기 → 열 지정 → 분석 → 결과 확인 → 보고서. 지금 할 일을 강조, 누르면 그 단계로 ---- */
function flowState() {
  const has = S.files.length > 0, done = !!(S.grid && S.ev);
  const n = done ? verdictCount(verdictRows()) : null, o = n ? verdictOverall(n) : '';
  const miss = has && !done ? $$('#mapReady .no').length : 0;
  const st = [
    { k: 'open', t: '자료 열기', d: has ? `${S.files.length}개 파일` : 'CSV · Excel', ok: has },
    { k: 'map', t: '열 지정 확인', d: !has ? '' : done ? '적용됨' : miss ? `없는 항목 ${miss}개` : '자동 지정됨', ok: done || (has && !miss && !!$('#mapReady .ok')), warn: miss > 0 },
    { k: 'run', t: '분석', d: done ? `이륙 ${S.ev.TO.length} · 착륙 ${S.ev.LD.length}` : has ? 'Ctrl+Enter' : '', ok: done },
    { k: 'res', t: '결과 확인', d: n ? (n.bad + n.hold + n.warn ? `확인 필요 ${n.bad + n.hold + n.warn}` : VD_ST[o][0]) : '', ok: done && !!S._seenRes, tone: o },
    { k: 'rep', t: '보고서', d: S._reported ? '만듦' : done ? '인쇄 · PDF' : '', ok: done && !!S._reported } ];
  const cur = st.findIndex(x => !x.ok); return { st, cur: cur < 0 ? st.length : cur };
}
function renderFlow() {
  const el = $('#flow'); if (!el) return; const { st, cur } = flowState();
  el.innerHTML = st.map((x, i) => `<button type="button" class="fstep${x.ok ? ' ok' : ''}${i === cur ? ' cur' : ''}${x.warn ? ' warn' : ''}${x.tone ? ' t-' + x.tone : ''}" data-flow="${x.k}"${i > cur && !x.ok && x.k !== 'open' && (x.k !== 'run' || !S.files.length) ? ' aria-disabled="true"' : ''}>`
    + `<i>${x.ok ? '✓' : i + 1}</i><span><b>${x.t}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</span></button>${i < st.length - 1 ? '<em class="fsep"></em>' : ''}`).join('');
  el.classList.toggle('done', !!(st[2] && st[2].ok));      // v0.76: 분석이 끝나면 작업 순서 줄을 얇게 (끝난 단계 설명 숨김, 확인할 것만 남김)
  renderNavBadges();
}
function flowGo(k) {
  if (k === 'open') { $('#file').click(); return; }
  if (k === 'map') { showTab('map'); return; }
  if (k === 'run') { if (!$('#btnRun').disabled) $('#btnRun').click(); return; }
  if (!(S.grid && S.ev)) return;
  if (k === 'res') { vdFSet('issue'); showTab('ov'); renderVerdict();      // v0.76: 결과 확인 = 확인할 줄만 (없으면 처음 보기)
    const c = $('#ovVerdictCard'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (k === 'rep') $('#btnReport').click();
}
// 사이드바 탭 옆 상태 표시: 개요 = 판정에서 확인할 개수(색 = 종합 판정), 품질 = 경고 수
function renderNavBadges() {
  const put = (tab, txt, tone, tip) => { const b = $(`#tabs button[data-tab="${tab}"]`); if (!b) return; let e = b.querySelector('.nb');
    if (!txt) { if (e) e.hidden = true; return; }
    if (!e) { e = document.createElement('em'); b.insertBefore(e, b.querySelector('kbd')); }
    e.hidden = false; e.className = 'nb nb-' + tone; e.textContent = txt; e.title = tip; };
  const done = !!(S.grid && S.ev), n = done ? verdictCount(verdictRows()) : null;
  if (n) { const o = verdictOverall(n), k = n.bad + n.hold + n.warn; put('ov', k ? String(k) : '✓', o, `종합 판정: ${VD_ST[o][0]}${k ? ` · 확인 필요 ${k}개` : ''}`); } else put('ov', '');
  const Q = done && S.quality; put('info', Q && Q.summary.warn ? String(Q.summary.warn) : '', 'bad', Q ? `품질 경고 ${Q.summary.warn}개` : '');
}

/* ---- 사이드바 아래 요약 ---- */
function renderSideFoot() {
  renderFlow();
  const el = $('#sideFoot'); if (!el) return;
  const icdLine = typeof ICD !== 'undefined' && ICD.dict ? `<div class="row2"><span>ICD</span><b title="${esc(ICD.dict.files.map(x => x.name).join(', '))}">${ICD.dict.list.length.toLocaleString()}개</b></div>` : '';
  if (!S.files.length) { el.innerHTML = '<div>자료를 여세요</div><div class="hint">왼쪽 위 <b>열기</b> 또는 파일을 끌어다 놓기</div>' + icdLine; return; }
  const tot = S.files.reduce((a, F) => a + F.blob.size, 0), prof = loadLS('fta.profileCur', '');
  let h = `<div><b>${S.files.length}개 파일</b> · ${fmtSize(tot)}</div>`;
  if (S.grid) {
    const FL = flightList(), ft = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0);
    h += `<div>자료 ${fmtDur(S.grid.t[S.grid.N - 1] - S.grid.t[0])}</div><div>비행 ${FL.length}회 · ${hms(ft, 0)}</div>`;
    if (S.quality) h += `<div>품질 ${S.quality.summary.warn ? `<b style="color:var(--bad)">경고 ${S.quality.summary.warn}</b>` : '<b style="color:var(--ok)">경고 없음</b>'}${S.quality.summary.caution ? ` · 주의 ${S.quality.summary.caution}` : ''}</div>`;
  } else h += '<div class="hint">분석 전</div>';
  if (prof) h += `<div class="row2"><span>기체</span><b>${esc(prof)}</b></div>`;
  if (S.stanag) h += '<div class="row2"><span>형식</span><b>STANAG 4586</b></div>';
  el.innerHTML = h + icdLine;
}

/* ---- 보기 구간(타임라인 선택) ---- */
S.view = null; S.viewVer = 0; S.curT = NaN; S.marks = [];
/* 0.94.5 전역 상태 주인: 표시 시각 · 표시 지점(S.marks) · 작업 순서 표시(_reported · _seenRes)는 이 파일 */
function marksSet(m) { S.marks = m; }
function marksAdd(list) { S.marks.push(...list); }
function flowReset() { S._reported = false; S._seenRes = false; }
function flowReported() { S._reported = true; }
/* 보는 구간(S.view) · 커서 시각(S.curT)은 이 파일만 바꿈 (v0.82.14) */
function viewReset() { S.view = null; S.curT = NaN; }
function viewIdx() {
  const g = S.grid; if (!S.view) return { a: 0, b: g.N - 1 };
  return { a: Math.max(0, lowerBound(g.t, S.view[0]) - 1), b: Math.min(g.N - 1, lowerBound(g.t, S.view[1])) };
}
function setView(r, from) {
  S.view = r && r[1] - r[0] > 0.2 ? [Math.min(r[0], r[1]), Math.max(r[0], r[1])] : null;
  S.viewVer++;
  drawTimeline(); tsRangeIn();
  $('#tlInfo').innerHTML = S.view ? `구간 <b>${fmtT(S.view[0])}~${fmtT(S.view[1])}</b> (${fmtDur(S.view[1] - S.view[0])}) · 모든 그래프에 적용 · 더블클릭/Esc = 전체`
    : '';                 // v0.56: 안내 글은 값 줄(tlNow) · 캔버스 title 로
  if (from === 'ts' || from === 'init') return;     // 시간 그래프 확대에서 온 것은 그 그래프가 이미 그 구간, init = 분석 직후(방금 그림)
  if (curTab === 'ts') { tsRangeSet(S.view); renderTs(); }
  else if (curTab === 'trk') renderTrack();
  else if (curTab === 'xy') renderXY();
  else if (curTab === 'ov') renderOverview();
}

/* ---- 연동 커서: 시간 그래프·개요·타임라인이 같은 시각을 가리킴 ---- */
let curRaf = 0;
function setCursorTime(t) {
  if (!S.grid || !isFinite(t)) return;
  S.curT = t;
  if (curRaf) return;
  curRaf = requestAnimationFrame(() => {
    curRaf = 0; const tc = S.curT;
    drawTimeline();
    const mv = [S.sig.mode ? modeName(sigAt('mode', tc)) : '', S.sig.sysmode ? '체계 ' + sysModeName(sigAt('sysmode', tc)) : ''].filter(Boolean).join(' · ');
    $('#tlCur').innerHTML = `커서 <b>${fmtT(tc)}</b>${mv ? ' · ' + esc(mv) : ''}`;
    updateNow(tc);
    if (curTab === 'ov') updateOvCursor(tc);
  });
}
const NOW_KEYS = ['alt_msl', 'alt_wgs', 'radalt', 'eas', 'cas', 'tas', 'gs', 'vs', 'aoa', 'aos', 'pitch', 'roll', 'hdg', 'nz', 'mach', 'oat', 'rpm', 'wow_n', 'wow_l', 'wow_r', 'brake'];
/* 커서 시각의 값: 타임라인 바로 아래 한 줄 (모든 탭) */
function updateNow(t) {
  const i = Math.max(0, Math.min(S.grid.N - 1, Math.round((t - S.grid.t[0]) / S.grid.dt)));
  const ph = PHASES[S.ev.ph[i]], nv = (k, v) => `<span class="nv"><i>${k}</i><b>${v}</b></span>`;
  let h = nv('시각', fmtT(t));
  if (S.sig.mode) h += nv('조종방식', `<span class="sw" style="background:${modeColor(sigAt('mode', t))}"></span>${esc(modeName(sigAt('mode', t)))}`);
  if (S.sig.sysmode) h += nv('체계모드', esc(sysModeName(sigAt('sysmode', t))));
  h += nv('비행구간', `<span class="sw" style="background:${phColor(S.ev.ph[i])}"></span>${ph[1]}`);
  for (const k of NOW_KEYS) if (S.sig[k]) { const s = S.sig[k], v = sigAt(k, t); h += nv(esc(s.label), `${s.kind === 'disc' ? f(v, 0) : f(v, Math.abs(v) >= 100 ? 1 : 2)} ${esc(s.unit || '')}`); }
  $('#tlNow').innerHTML = h;
}
function updateOvCursor(t) {
  const d = $('#ovMap');
  if (d && d.data && d._curIdx !== undefined && S.sig.lat) plotOp(d, 'cur', () => d.data && d.data[d._curIdx] ? Plotly.restyle(d, { x: [[sigAt('lon', t)]], y: [[sigAt('lat', t)]] }, [d._curIdx]) : null);
}

/* ---- 개요 ---- */
/* 0.87.0 (사용자 요청): 개요의 체계모드별 연료 소모 카드. 계산은 fuel.js (S.fuel), 줄 = 비행 전체 + 체계모드마다 (여러 번이면 합). 막대 = 연료 비율 */
function ovFuelHtml(F) {
  const M = F.rows.filter(x => x.kind === 'mode'), fl = F.rows.find(x => x.kind === 'flight'), tot = M.reduce((a, x) => a + (isFinite(x.kg) ? x.kg : 0), 0);
  if (!M.length && !fl) return '';
  const tr = (x, bar) => `<tr${x.kind === 'flight' ? ' style="font-weight:600"' : ''}><td>${x.kind === 'mode' ? `<span class="sw" style="background:${sysColor(x.v)}"></span>` : ''}${esc(x.name)}</td>` +
    `<td style="width:28%">${bar && tot > 0 && isFinite(x.kg) ? `<div style="height:7px;border-radius:4px;background:${sysColor(x.v)};width:${Math.max(2, 100 * x.kg / tot)}%"></div>` : ''}</td>` +
    `<td class="num">${hms(x.t, 0)}</td><td class="num">${f(x.kg, 1)}</td><td class="num">${bar && tot > 0 ? f(100 * x.kg / tot, 1) + '%' : '-'}</td><td class="num">${f(x.kgh, 1)}</td><td class="num">${f(x.lph, 1)}</td></tr>`;
  return `<table id="ovFuelTbl"><tr><th>구간</th><th></th><th class="num">시간</th><th class="num">연료 소모 kg</th><th class="num">비율</th><th class="num">평균 kg/h</th><th class="num">평균 L/h</th></tr>` +
    (fl ? tr(fl, false) : '') + M.map(x => tr(x, true)).join('') +
    (M.length ? `<tr><th>체계모드 합계 (기록 전체)</th><th></th><th class="num">${hms(M.reduce((a, x) => a + x.t, 0), 0)}</th><th class="num">${f(tot, 1)}</th><th class="num">100%</th><th></th><th></th></tr>` : '') + '</table>' +
    `<div class="hint">비행 전체 = ${esc(FUEL_BASIS[F.window.how] || '')}. 체계모드 줄은 기록 전체(이륙 전 · 착륙 후 지상 포함)를 모드별로 나눈 값이라 합계가 비행 전체보다 클 수 있습니다. ` +
    `15 °C 밀도 ${f(F.rho15, 1)} kg/m³ (${F.rhoSrc === 'gauge' ? '연료량 감소로 구한 값' : '설정 값'}), 연료 온도 ${F.tempSig ? '열로 보정' : '열이 없어 15 °C 로 봄'}. 연료량 감소와 비교는 분석 도구 '연료 소모'.</div>`;
}
function renderOvFuel() {
  const card = $('#ovFuelCard'); if (!card) return;
  const h = S.fuel ? ovFuelHtml(S.fuel) : ''; card.hidden = !h; $('#ovFuel').innerHTML = h;
  const b = $('#ovFuelCopy'); if (b) b.onclick = () => copyTables(['#ovFuelTbl']);
}
function ovWeightKpis(TO, LD, kp) {      // 개요 카드: 첫 이륙 · 마지막 착륙 중량 (여러 번이면 부제에 모두), 기준 넘으면 색
  const c = S.cfg, one = (L, to) => {
    if (!L.length) return '';
    const W = L.map(e => evWeight(e)), lim = +(to ? c.acMtow : c.acMlw), w0 = W[to ? 0 : W.length - 1];
    const all = W.length > 1 ? W.map((x, i) => `#${L[i].k} ${isFinite(x.w) ? f(x.w, 1) : '-'}`).join(' · ') : '';
    const sub = [all, isFinite(w0.w) ? (lim > 0 ? `${to ? '최대이륙중량' : '설계착륙중량'} ${f(lim, 0)} kg 대비 ${f(w0.w / lim * 100, 1)} %` : '') : w0.why].filter(Boolean).join(' · ');
    const over = lim > 0 && W.some(x => x.w > lim);
    return kp(to ? '이륙 중량 (이륙 시작)' : '착륙 중량 (접지)', isFinite(w0.w) ? `${f(w0.w, 1)} kg` : '-', sub, over ? (to ? 'bad' : 'warn') : '');
  };
  return one(TO, true) + one(LD, false);
}
/* 0.95.4: renderOverview 를 칸별로 나눔 (화면 그대로) */
const ovKp = (lab, val, sub = '', cls = '') => `<div class="${cls}"><span>${lab}</span><b>${val}</b>${sub ? `<i>${sub}</i>` : ''}</div>`;
function ovToKpi(TO, kp) {      // 이륙 지상활주 카드
  const e = TO[0], why = e ? rollRefTxt(e) : null;
  const sub = e ? [TO.length > 1 ? `${TO.length}회 평균 ${f(TO.reduce((a, x) => a + x.rollGS, 0) / TO.length, 0)} m` : `${f(e.rollT, 1)} s`,
    isFinite(e.totGS) ? `이륙완료까지 ${f(e.totGS, 0)} m` : '', why.ok ? '' : '⚠ ' + why.txt].filter(Boolean).join(' · ') : '';
  return kp('이륙 지상활주 (브레이크 해제~이륙)', e ? `${f(e.rollGS, 0)} m` : '-', sub, TO.some(x => !rollRefTxt(x).ok) ? 'warn' : '');
}
function ovFuelKpi(kp) {      // 0.87.0 연료 소모 카드
  const fl = S.fuel && S.fuel.rows.find(x => x.kind === 'flight');
  return fl ? kp('연료 소모 (비행 전체)', `${f(fl.kg, 1)} kg`, `평균 ${f(fl.kgh, 0)} kg/h${isFinite(fl.gauge) ? ` · 연료량 감소 ${f(fl.gauge, 1)} kg` : ''}`) : '';
}
function ovQualKpi(Q, kp) {
  return kp('데이터 품질', Q ? (Q.summary.warn ? `경고 ${Q.summary.warn}` : '양호') : '-', Q ? `주의 ${Q.summary.caution} · 점검 ${Q.summary.items}항목` : '', Q ? (Q.summary.warn ? 'bad' : Q.summary.caution ? 'warn' : 'good') : '');
}
function ovVerdictCard(TO, LD) {      // v0.46: 맨 앞 = 시험 판정 (누르면 판정 요약으로). 다른 카드의 warn/bad 와 섞이지 않게 vk- 색 이름
  const vn = verdictCount(verdictRows()), noEv = !TO.length && !LD.length, vo = noEv ? 'na' : verdictOverall(vn), vk = vn.bad + vn.hold + vn.warn;
  return `<div class="vk vk-${vo}" role="button" tabindex="0" data-flow="res" title="눌러서 시험 판정 요약 보기"><span>시험 판정</span><b>${noEv ? '판정 없음' : VD_ST[vo][0]}</b><i>${noEv ? '이착륙 0회 · ' : ''}${vk ? `확인 필요 ${vk} · ` : ''}적합 ${vn.ok} · 기준 없음 ${vn.na}</i></div>`;
}
function ovKpis(ft, FL) {      // 맨 위 카드 줄
  const g = S.grid, TO = S.ev.TO, LD = S.ev.LD, Q = S.quality, kp = ovKp;
  const maxSink = LD.length ? Math.max(...LD.map(e => isFinite(e.sink) ? e.sink : -Infinity)) : NaN;
  const nb = LD.reduce((a, e) => a + (e.bounce ? e.bounce.n : 0), 0);
  $('#ovKpis').innerHTML = ovVerdictCard(TO, LD) + kp('시험 시간', hms(g.t[g.N - 1] - g.t[0], 0), `${fmtClock(g.t[0])}~${fmtClock(g.t[g.N - 1])}`) +
    kp('비행', `${FL.length}회`, `총 비행시간 ${hms(ft, 0)}`) +
    ovToKpi(TO, kp) +
    kp('착륙 지상활주', LD.length ? `${f(LD[0].rollGS, 0)} m` : '-', LD.length ? `접지 GS ${f(LD[0].pts.D.gs, 0)} km/h` : '') +
    kp('최대 접지 강하율', isFinite(maxSink) ? `${f(maxSink, 2)} m/s` : '-', `바운스 ${nb}회`, isFinite(maxSink) && maxSink > 2 ? 'warn' : '') +
    ovFuelKpi(kp) +
    ovWeightKpis(TO, LD, kp) +      // 0.92.1 (사용자): 이륙 · 착륙 중량
    ovQualKpi(Q, kp);
}
function ovMapPlot(a, b) {
  const g = S.grid, V = g.v;
  // 비행경로 + 커서 점
  const md = $('#ovMap');
  if (V.lat && V.lon) {
    const idx = stepIdx(a, b, PATH_PTS), st = idx[1] - idx[0] || 1;
    const mtr = trackTraces(a, b, 'mode', st);      // 범례 = 비행조종방식. 경로 위 글씨(방식 이름·이착륙 이름)는 없음, 이착륙 점은 마우스를 올리면 이름 (v0.26)
    const data = [...rwyTraces(), ...mtr].map(t => mtr.includes(t) ? t : Object.assign(t, { showlegend: false }));     // v0.28: 이착륙 지점 표시 없음 (경로·활주로만)
    const t0 = isFinite(S.curT) ? S.curT : g.t[a];
    data.push({ type: 'scatter', mode: 'markers', name: '커서', x: [sigAt('lon', t0)], y: [sigAt('lat', t0)], hoverinfo: 'skip', showlegend: false,
      marker: { size: 15, color: 'rgba(0,122,255,.25)', line: { color: '#007aff', width: LINE_W.data } } });
    md._curIdx = data.length - 1;
    const lay = fitGeoRange(geoLayout(V.lat[a] || V.lat.find(isFinite)), a, b); lay.margin = { l: 60, r: 10, t: 6, b: 40 };
    Object.assign(lay, modeLegend(lay, '비행조종방식', true));
    mapImages(lay);
    drawPlot(md, data, lay);
  } else note(md, '위도·경도 열이 없습니다.');
}
function ovAltPlot(a, b) {
  const g = S.grid;
  // 고도·속도 (시간 = 가로축): 왼쪽 세로축 = 고도, 오른쪽 = 속도 (칩으로 바꿈)
  if (!S.ovAxes) viewSet('ovAxes', { L: [S.sig.alt_msl ? 'alt_msl' : S.sig.alt_wgs ? 'alt_wgs' : 'radalt', 'radalt'].filter((k, j, arr) => S.sig[k] && arr.indexOf(k) === j), R: [S.sig.eas ? 'eas' : 'cas', 'gs'].filter(k => S.sig[k]), ra: 1 }, false);
  if (!S.ovAxes.ra && S.sig.radalt) { if (!S.ovAxes.L.includes('radalt') && !S.ovAxes.R.includes('radalt')) viewPut('ovAxes', 'L', S.ovAxes.L.concat(['radalt']), false); viewPut('ovAxes', 'ra', 1); }     // v0.26: 레이더 고도 함께
  const range = [g.t[a], g.t[b]];
  const ser = [], put = [];
  for (const sd of ['L', 'R']) S.ovAxes[sd].filter(k => S.sig[k]).forEach(k => { const ax = unitAxis(put, sd, k); put.push([k, ax]); ser.push(Object.assign(sigSeries(k, 'raw', null), { panel: 1, axis: ax })); });   // 단위가 다르면 좌2·우2 눈금
  // v0.27: 배경 = 체계모드만 (조종방식 띠·이벤트 이름 글씨 없음, 이벤트는 점선만)
  stackPlot($('#ovAlt'), ser, { height: 460, bands: false, sysBands: !!S.sig.sysmode, events: [], range: S.view ? range : null, legend: true });     // v0.28: 이벤트 점선도 없음
  { const colOf = Object.fromEntries(ser.map(x => [x.key, x.color])); axisChips($('#ovAxEd'), S.ovAxes, m => { viewSet('ovAxes', m); renderOverview(); }, { color: k => colOf[k] }); }
}
function ovEventCards() {
  const TO = S.ev.TO, LD = S.ev.LD;
  // 이착륙 카드
  const evs = [...TO.map(e => ['to', e]), ...LD.map(e => ['ld', e])].sort((x, y) => (x[1].pts.L || x[1].pts.D).t - (y[1].pts.L || y[1].pts.D).t);
  $('#ovEvents').innerHTML = evs.map(([ty, e]) => ty === 'to'
    ? `<div class="evcard" data-ev="to:${S.ev.TO.indexOf(e)}"><span class="t" style="color:${EVC().L}">▲ 이륙 #${e.k}</span> <span class="pill">${fmtT(e.pts.L.t)}</span>${e.rwy ? ` <span class="pill">${esc(e.rwy.label)}</span>` : ''}
       <div class="v">지상활주 <b>${f(e.rollGS, 1)} m</b> (${esc((rollRefTxt(e).ok ? '' : '⚠ ') + rollRefTxt(e).txt)}) · ${f(e.rollT, 1)} s${isFinite(e.totGS) ? ` · 이륙완료까지 ${f(e.totGS, 0)} m` : ''} · 이륙 GS ${f(e.pts.L.gs, 0)} km/h${isFinite(e.pts.L.along) ? ` · 시단 ${
           f(e.pts.L.along, 0)} m` : ''}</div></div>`
    : `<div class="evcard" data-ev="ld:${S.ev.LD.indexOf(e)}"><span class="t" style="color:${EVC().D}">▼ 착륙 #${e.k}</span> <span class="pill">${fmtT(e.pts.D.t)}</span>${e.rwy ? ` <span class="pill">${esc(e.rwy.label)}</span>` : ''}
       <div class="v">강하율 <b>${f(e.sink, 2)} m/s</b> · 접지 GS ${f(e.pts.D.gs, 0)} km/h · 바운스 ${e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'}${isFinite(e.pts.D.along) ? ` · 시단 ${f(e.pts.D.along, 0)} m, 편차 ${f(e.pts.D.cross, 1)} m` : ''} · 활주 ${f(e.rollGS, 0)} m</div></div>`).join('')
    || '<div class="hint">이착륙이 없습니다 (WOW 확인).</div>';
}
function ovModeTable() {
  // 조종방식 요약
  if (S.modes) {
    const M = S.modes, tot = M.allTot || 1;
    $('#ovModes').innerHTML = '<table>' + M.values.map(v => { const s = M.stat[v]; return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</td>
      <td style="width:42%"><div style="height:7px;border-radius:4px;background:${modeColor(v)};width:${Math.max(2, 100 * s.tot / tot)}%"></div></td><td class="num">${hms(s.tot, 0)}</td><td class="num">${f(100 * s.tot / tot, 1)}%</td></tr>`; }).join('') + '</table>';
  } else $('#ovModes').innerHTML = '<div class="hint">비행조종방식 열이 없습니다.</div>';
}
function ovSysList(ft) {
  // 체계모드: 모드별 유지 시간 + 구간별 시작·종료
  const SH = sysModeHtml();
  $('#ovSys').innerHTML = SH ? `<div class="hint" style="margin-bottom:6px">기록 ${fmtT(SH.M.t0)}~${fmtT(SH.M.t1)} (${hms(SH.M.tot, 0)}) · 총 비행시간 ${hms(ft, 0)}. 위에서 아래로 = 수행한 순서, 비행 경과 = 첫 이륙(비행 시작) 기준. 흐린 행 = 비행 전·후. 행을 누르면 그 시각으로 커서가 갑니다.</div>
    <div style="max-height:420px;overflow:auto">${SH.seg}</div><details style="margin-top:8px"><summary>모드별 합계 (유지 시간 · 횟수)</summary>${SH.sum}</details>` : '<div class="hint">체계모드 열이 없습니다.</div>';
}
function ovQualityList(Q) {
  // 품질
  if (Q) {
    const bad = Q.rows.filter(r => r.status !== '정상').slice(0, 6);
    $('#ovQuality').innerHTML = (bad.length ? '<table>' + bad.map(r => `<tr><td style="color:${r.status === '경고' ? 'var(--bad)' : 'var(--warn)'};font-weight:600">${r.status}</td><td>${esc(r.sig)}</td><td class="hint">${esc(r.note)}</td></tr>`).join('') + '</table>'
      : '<div style="color:var(--ok);font-weight:600">✔ 점검 항목 모두 정상</div>') + `<div class="hint" style="margin-top:6px">자세한 내용: 품질 · 분석 정보 (7)</div>` + cfgDiffHtml();
  }
}
function renderOverview() {
  const FL = flightList(), Q = S.quality;
  const ft = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0);
  ovKpis(ft, FL);
  const { a, b } = viewIdx();
  ovMapPlot(a, b);
  ovAltPlot(a, b);
  ovEventCards();
  ovModeTable();
  { const FH = flightSummaryHtml(); $('#ovFlights').innerHTML = FH || '<div class="hint">이륙이 없습니다 (지상 시험이거나 공중에서 시작한 자료).</div>'; $('#ovFlCopy').hidden = !FH; }
  ovSysList(ft);
  renderOvFuel();
  renderMarks();
  ovQualityList(Q);
  renderVerdict();
  if (isFinite(S.curT)) updateOvCursor(S.curT);
}

/* ---- 시험점 · 메모 (IADS 의 Test Point / Event Marker 처럼) ---- */
function addMark(t) {
  if (!S.grid) return;
  if (!isFinite(t)) t = S.view ? (S.view[0] + S.view[1]) / 2 : S.grid.t[0];
  const name = prompt(`시험점·메모 이름 (${fmtT(t)})`, `TP-${S.marks.length + 1}`);
  if (name === null) return;
  S.marks.push({ t, name: name.trim() || `TP-${S.marks.length + 1}` }); S.marks.sort((a, b) => a.t - b.t);
  afterMarks();
}
function afterMarks() { drawTimeline(); if (curTab === 'ov') renderMarks(); if (curTab === 'ts') renderTs(); }
function renderMarks() {
  const el = $('#ovMarks'); if (!el) return;
  el.innerHTML = S.marks.length ? '<table>' + S.marks.map((m, i) => `<tr><td class="num" style="width:110px">${fmtT(m.t)}</td><td><b>${esc(m.name)}</b>${S.sig.mode ? ` <span class="pill">${esc(modeName(sigAt('mode', m.t)))}</span>` : ''}</td>
    <td class="num" style="white-space:nowrap"><button class="btn sub" data-mk="go:${i}">이동</button> <button class="btn sub" data-mk="ren:${i}">이름</button> <button class="btn sub" data-mk="del:${i}">삭제</button></td></tr>`).join('') + '</table>'
    : '<div class="hint">아직 없습니다. 타임라인에서 커서를 놓고 <b>＋ 시험점</b>(또는 M 키)을 누르면 그 시각에 표시가 생기고, 모든 시간 그래프·보고서·분석 기록에 들어갑니다.</div>';
}

/* ---- 타임라인 (아래): 고도 윤곽 · 조종방식 띠 · 비행구간 띠 · 이착륙 · 시험점 · 선택 구간 · 커서 ---- */
let tl = { drag: null };
function tlX(t, w) { const g = S.grid, t0 = g.t[0], t1 = g.t[g.N - 1]; return (t - t0) / Math.max(1e-9, t1 - t0) * w; }
function tlT(x, w) { const g = S.grid, t0 = g.t[0], t1 = g.t[g.N - 1]; return t0 + Math.max(0, Math.min(1, x / w)) * (t1 - t0); }
/* 0.95.4: drawTimeline 을 층별로 나눔 (그림 그대로). c = 캔버스 2D, W = 폭 */
function tlAlt(c, W, dark) {      // 고도 윤곽 (0~34 px)
  const g = S.grid, alt = g.v.alt_msl || g.v.alt_wgs || g.v.radalt;
  if (!alt) return;
  let mn = Infinity, mx = -Infinity; const st = Math.max(1, Math.floor(g.N / (W * 2)));
  for (let i = 0; i < g.N; i += st) { const v = alt[i]; if (isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } }
  c.beginPath(); c.moveTo(0, 34);
  for (let i = 0; i < g.N; i += st) { const v = alt[i]; if (!isFinite(v)) continue; c.lineTo(tlX(g.t[i], W), 34 - 30 * (v - mn) / Math.max(1, mx - mn)); }
  c.lineTo(W, 34); c.closePath(); c.fillStyle = dark ? 'rgba(10,132,255,.22)' : 'rgba(0,122,255,.14)'; c.fill();
  c.strokeStyle = dark ? 'rgba(10,132,255,.7)' : 'rgba(0,122,255,.55)'; c.lineWidth = 1; c.stroke();
}
function tlBands(c, W) {      // 조종방식 띠 (37~47) · 비행구간 띠 (49~54)
  const g = S.grid;
  if (S.modes) for (const sg of S.modes.segs) { c.fillStyle = modeColor(sg.val); c.fillRect(tlX(g.t[sg.s], W), 37, Math.max(1, tlX(g.t[sg.e] + g.dt, W) - tlX(g.t[sg.s], W)), 10); }
  let s0 = 0;
  for (let i = 1; i <= g.N; i++) if (i === g.N || S.ev.ph[i] !== S.ev.ph[s0]) { c.fillStyle = phColor(S.ev.ph[s0]); c.fillRect(tlX(g.t[s0], W), 49, Math.max(1, tlX(g.t[i - 1], W) - tlX(g.t[s0], W)), 5); s0 = i; }
}
function tlMarks(c, W) {      // 이착륙 (▲ ▼) · 시험점 (깃발)
  const tri = (x, up, col) => { c.fillStyle = col; c.beginPath(); if (up) { c.moveTo(x, 56); c.lineTo(x - 5, 64); c.lineTo(x + 5, 64); } else { c.moveTo(x, 64); c.lineTo(x - 5, 56); c.lineTo(x + 5, 56); } c.fill(); };
  for (const e of S.ev.TO) tri(tlX(e.pts.L.t, W), true, EVC().L);
  for (const e of S.ev.LD) tri(tlX(e.pts.D.t, W), false, EVC().D);
  c.font = '10px -apple-system, sans-serif';
  for (const m of S.marks) { const x = tlX(m.t, W);
    c.strokeStyle = '#5e5ce6';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, 56);
    c.stroke();
    c.fillStyle = '#5e5ce6';
    c.fillRect(x, 0, Math.min(90, c.measureText(m.name).width + 6), 12);
    c.fillStyle = '#fff';
    c.fillText(m.name, x + 3, 9); }
}
function tlSelCursor(c, W, H, dark) {      // 선택 구간 (밖은 어둡게) · 커서
  const r = tl.drag ? [tl.drag.t0, tl.drag.t1] : S.view;
  if (r) {
    const x0 = tlX(Math.min(r[0], r[1]), W), x1 = tlX(Math.max(r[0], r[1]), W);
    c.fillStyle = dark ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.62)'; c.fillRect(0, 0, x0, H); c.fillRect(x1, 0, W - x1, H);
    c.strokeStyle = '#007aff'; c.lineWidth = 1.5; c.strokeRect(x0, 0.75, Math.max(1, x1 - x0), H - 1.5);
  }
  if (isFinite(S.curT)) { const x = tlX(S.curT, W); c.strokeStyle = dark ? '#fff' : '#1d1d1f'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
}
function drawTimeline() {
  if (anaLater('tl', drawTimeline)) return;      // 0.96.1: 분석 계산 중(반쯤 만든 시간축)에는 끝난 뒤로
  const cv = $('#tlCanvas'); if (!cv || !S.grid || !$('#timeline').classList.contains('on') || document.body.classList.contains('tlfold')) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const g = S.grid, dark = isDark(), mu = dark ? '#98989f' : '#86868b';
  c.fillStyle = dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.035)'; c.fillRect(0, 0, W, H);
  tlAlt(c, W, dark);
  tlBands(c, W);
  tlMarks(c, W);
  tlSelCursor(c, W, H, dark);
  // 시각 눈금 (양 끝)
  c.fillStyle = mu; c.fillText(fmtClock(g.t[0]) || '', 3, 33); const end = fmtClock(g.t[g.N - 1]) || ''; c.fillText(end, W - c.measureText(end).width - 3, 33);
}
function bindTimeline() {
  const cv = $('#tlCanvas');
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, w: r.width }; };
  cv.addEventListener('mousedown', e => { if (!S.grid) return; const p = pos(e); tl.drag = { x0: p.x, t0: tlT(p.x, p.w), t1: tlT(p.x, p.w) }; });
  window.addEventListener('mousemove', e => {
    if (!S.grid) return;
    if (tl.drag) { const p = pos(e); tl.drag.t1 = tlT(p.x, p.w); tl.drag.moved = Math.abs(p.x - tl.drag.x0) > 4; drawTimeline(); return; }
    if (e.target === cv) { const p = pos(e); setCursorTime(tlT(p.x, p.w)); }
  });
  window.addEventListener('mouseup', () => {
    if (!tl.drag) return;
    const d = tl.drag; tl.drag = null;
    if (d.moved) setView([d.t0, d.t1]); else { setCursorTime(d.t0); drawTimeline(); }
  });
  cv.addEventListener('dblclick', () => setView(null));
  window.addEventListener('resize', () => drawTimeline());
}

/* ---- 메뉴 · 단축키 ---- */
function bindChrome() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]');
    for (const m of $$('.menu.open')) if (!b || m !== b.parentNode) m.classList.remove('open');
    if (b) { b.parentNode.classList.toggle('open'); return; }
    if (e.target.closest('.pop button')) for (const m of $$('.menu.open')) m.classList.remove('open');
  });
  $('#themeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; saveLS('fta.theme', b.dataset.theme); applyTheme(); if (S.grid) showTab(curTab); drawTimeline(); });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (loadLS('fta.theme', 'auto') === 'auto') { applyTheme(); if (S.grid) showTab(curTab); } });
  $('#btnRun').addEventListener('click', () => $('#btnApply').click());
  $('#btnCfg').addEventListener('click', toggleCfgTab);
  $('#tlAll').addEventListener('click', () => setView(null));
  $('#tlFold').addEventListener('click', toggleTlFold);
  $('#tlMark').addEventListener('click', () => addMark(S.curT));
  $('#ovEvents').addEventListener('click', e => { const c = e.target.closest('[data-ev]'); if (!c) return; showTab('evt'); $('#evtSel').value = c.dataset.ev; renderEvt(); });
  $('#ovSys').addEventListener('click', e => { const r = e.target.closest('tr[data-t]'); if (r) setCursorTime(+r.dataset.t); });
  $('#ovMarks').addEventListener('click', e => {
    const b = e.target.closest('[data-mk]'); if (!b) return;
    const [op, i] = b.dataset.mk.split(':'), m = S.marks[+i];
    if (op === 'del') S.marks.splice(+i, 1);
    if (op === 'ren') { const n = prompt('이름', m.name); if (n !== null) m.name = n.trim() || m.name; }
    if (op === 'go') { setCursorTime(m.t); setView([m.t - 30, m.t + 30]); return; }
    afterMarks();
  });
  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'select', 'textarea'].includes(tag)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); $('#file').click(); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); if (!$('#btnApply').disabled) $('#btnApply').click(); return; }
    if (mod) return;
    if (e.key === 'Escape') { for (const m of $$('.menu.open')) m.classList.remove('open'); if (S.view) setView(null); return; }
    if ((e.key === 'm' || e.key === 'M') && S.grid) { addMark(S.curT); return; }
    if (/^[1-9]$/.test(e.key)) { const b = $$('#tabs button:not([data-tab=icd]):not([data-tab=cfg])')[+e.key - 1]; if (b && !b.disabled) showTab(b.dataset.tab); }
    if (e.key === 'i' || e.key === 'I') showTab('icd');
    if (e.key === 's' || e.key === 'S') toggleCfgTab();
  });
}

/* ---------- 탭 ---------- */
let curTab = 'map';
// v0.76: 타임라인 접기 (탭마다 기억, 처음에는 개요 · 분석 도구만 접힘 — 결과가 위로 올라오게)
function tlFoldSet() { return new Set(loadLS('fta.tlFold', ['ov', 'tool'])); }      // 처음엔 개요 · 도구 탭만 접힘 (0.90.3: 휴대폰 기본값 뺌)
function applyTlFold(t = curTab) {
  const on = tlFoldSet().has(t), was = document.body.classList.contains('tlfold'); document.body.classList.toggle('tlfold', on);
  if (was && !on) requestAnimationFrame(() => drawTimeline());
  const b = $('#tlFold'); if (b) { b.textContent = on ? '▾ 펴기' : '▴ 접기'; b.title = on ? '타임라인 펴기 (이 탭)' : '타임라인 접기 (이 탭, 다음에도 기억)'; b.setAttribute('aria-expanded', String(!on)); }
}
function toggleTlFold() {
  const F = tlFoldSet(); if (F.has(curTab)) F.delete(curTab); else F.add(curTab);
  saveLS('fta.tlFold', [...F]); applyTlFold();
}
/* 0.92.7: 분석 설정은 따로 한 화면. 위 오른쪽 [분석 설정] 단추 · S 키로 열고, 다시 누르면 보던 탭으로 */
function openCfgAt(sel) { S._cfgBack = curTab; showTab('cfg'); const d = $(sel); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'center' }), 50); } }     // 판정 요약 · 이착륙 탭 '합격 기준' 바로 가기
function toggleCfgTab() { if (curTab === 'cfg') showTab(S._cfgBack || 'map'); else { S._cfgBack = curTab; showTab('cfg'); } }
function showTab(t, again) {
  if (anaLater('tab', () => showTab(t, again))) return;      // 0.96.1: 분석 계산 중에는 끝난 뒤로
  const tlWas = document.body.dataset.tab; curTab = t; { const b = $('#btnCfg'); if (b) b.classList.toggle('on', t === 'cfg'); } document.body.dataset.tab = t;
  applyTlFold(t);      // v0.56: 자료 · ICD · 품질 탭은 타임라인 숨김 (CSS)
  if (tlWas && /^(map|icd|info|cfg|tko)$/.test(tlWas) && !/^(map|icd|info|cfg|tko)$/.test(t)) requestAnimationFrame(() => drawTimeline());
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.tab === t);
  const nb = $(`#tabs button[data-tab="${t}"] span`); if (nb) $('#pageTitle').textContent = nb.textContent;
  renderSideFoot();
  for (const s of $$('section.tab')) s.classList.toggle('on', s.id === 'tab-' + t);
  { const d3 = $('#trk3d'); if (t !== 'trk' && d3 && d3.data) { Plotly.purge(d3); d3._pq = null; } }
  { const dx = $('#xyPlot'); if (t !== 'xy' && dx && dx._is3d && dx.data) { Plotly.purge(dx); dx._pq = null; } }      // 교차 그래프 3D 도 (v0.31)      // 3D(WebGL 그림판)는 비행경로 탭을 떠나면 비움 (v0.29)
  if (t === 'icd') renderIcd();
  if (t === 'tool') renderTool();
  if (t === 'tko') renderTko();      // 0.95.0 이륙거리 판정 (TakeoffLearn)
  if (!S.grid) return;
  if (t === 'ts') { renderTsControls(); renderTs(); }
  if (t === 'ov') { renderOverview(); if (!S._seenRes) { S._seenRes = true; renderFlow(); } }
  if (t === 'trk') renderTrack();
  if (t === 'xy') renderXY();
  if (t === 'evt') { const v = $('#evtSel').value; renderEvtSelect(); if (v && $(`#evtSel option[value="${v}"]`)) $('#evtSel').value = v; renderEvt(); }
  if (t === 'evt') renderTdDisp();
  if (t === 'info') { renderInfo(); renderQuality(); renderModeTimes(); renderModes(); renderLink(); }
  setTimeout(() => checkTab(t, again), 400);
}

/* ---------- 내보내기 ---------- */
function download(name, text, type = 'text/csv') {
  saveBlob(name, new Blob([type === 'text/csv' ? '\uFEFF' + text : text], { type: type + ';charset=utf-8' }));      // 저장 위치 묻기 창이 떠도 실패하지 않게 (pptx.js saveBlob)
  uxEv('exp');
}
const base = () => (S.files[0]?.name || 'data').replace(/\.[^.]+$/, '');
const gridHead = k => S.sig[k].label + (S.sig[k].unit ? `[${S.sig[k].unit}]` : '');   // 공통 시간축 CSV 열 이름 (분석 기록 grid.columns 와 같음)
function exportGrid() {
  const g = S.grid, keys = Object.keys(g.v);
  const parts = ['\uFEFF' + ['time_abs_s', 'time', 'phase', ...keys.map(gridHead)].map(csvCell).join(',') + '\n'];
  let buf = [];
  for (let i = 0; i < g.N; i++) {
    buf.push([g.t[i].toFixed(4), fmtT(g.t[i]), PHASES[S.ev.ph[i]][0], ...keys.map(k => isFinite(g.v[k][i]) ? +g.v[k][i].toFixed(HIGH_PREC.has(k) ? 8 : 4) : '')].join(','));
    if (buf.length === 20000) { parts.push(buf.join('\n') + '\n'); buf = []; }
  }
  if (buf.length) parts.push(buf.join('\n') + '\n');
  saveBlob(`${base()}_grid_${g.hz}Hz.csv`, new Blob(parts, { type: 'text/csv;charset=utf-8' }));
}
function metaLines() {
  return ['[분석 정보]', `프로그램,비행시험 데이터 분석기 ${APP_VERSION}`, `분석 시각,${new Date().toISOString()}`, `프로파일,${csvCell(loadLS('fta.profileCur', '') || '-')}`,
    ...S.files.map(F => ['파일', F.name, F.blob.size + ' B', 'SHA-256 ' + (F.sha256 || '-'), '시간 열 ' + (F.tcol || '-'), '보정 ' + (F.toff || 0) + ' s'].map(csvCell).join(',')), ''];
}
function exportEvents() {
  const head = ['구분', '번호', '지점', '시각', '경과(s)', '위도', '경도', 'GS(km/h)', 'EAS(km/h)', 'RA(m)', 'MSL(m)', '시단거리(m)', '중심선편차(m 우+)', '조종방식', '활주시간(s)', '활주거리GS(m)', '활주거리직선(m)', '공중구간거리GS(m)', '강하율(m/s)', '바운스(회)'];
  const lines = [...metaLines(), '[이착륙 결과]', head.join(',')];
  const pt = (ty, e, nm, p, extra = []) => { if (p) lines.push([ty, e.k, nm, fmtT(p.t), f(p.t - S.t0, 3), f(p.lat, 7), f(p.lon, 7), f(p.gs, 2), f(p.eas, 2), f(p.radalt, 2), f(p.alt_msl, 2), f(p.along, 1), f(p.cross, 2), modeName(p.mode), ...extra].map(csvCell).join(',')); };
  const RN = { brake: '이륙시작(브레이크해제)', mode: '이륙시작(자동이륙진입)', gs: '이륙시작(GS기준)' };
  for (const e of S.ev.TO) {
    for (const o of ['brake', 'mode', 'gs']) pt('이륙', e, RN[o] + (e.rollUsed === o ? '*' : ''), e.pts['r_' + o]);
    for (const [k, nm] of WHEELS) pt('이륙', e, nm + ' 떨어짐', e.wh[k]);
    pt('이륙', e, '이륙(모든바퀴공중)', e.pts.L, [f(e.rollT, 2), f(e.rollGS, 1), f(e.rollGeo, 1)]);
    pt('이륙', e, '이륙완료', e.pts.C, ['', '', '', f(e.airGS, 1)]);
  }
  for (const e of S.ev.LD) {
    pt('착륙', e, '접근기준높이', e.pts.A);
    pt('착륙', e, '접지', e.pts.D, ['', '', '', f(e.airGS, 1), f(e.sink, 2), e.bounce ? e.bounce.n : '']);
    for (const [k, nm] of WHEELS) pt('착륙', e, nm + ' 접지', e.wh[k]);
    pt('착륙', e, '활주끝', e.pts.E, [f(e.rollT, 2), f(e.rollGS, 1), f(e.rollGeo, 1)]);
  }
  download(`${base()}_events.csv`, lines.join('\n'));
}
function exportModes() {
  const M = S.modes, g = S.grid;
  const lines = [...metaLines(), '[조종방식별 요약]', ['기록값', '이름', '사용시간(s)', '전체%', '비행중%', '구간수', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(',')];
  for (const v of M.values) { const s = M.stat[v]; lines.push([v, modeName(v), f(s.tot, 2), f(100 * s.tot / M.allTot, 2), M.airTot ? f(100 * s.air / M.airTot, 2) : '', s.n, ...s.pc.map(x => f(x, 2))].map(csvCell).join(',')); }
  lines.push('', '[구간 목록]', ['No', '기록값', '이름', '시작', '끝', '시작경과(s)', '끝경과(s)', '지속(s)', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(','));
  M.segs.forEach((sg, k) => lines.push([k + 1, sg.val, modeName(sg.val), fmtT(g.t[sg.s]), fmtT(g.t[sg.e] + g.dt), f(g.t[sg.s] - S.t0, 2), f(g.t[sg.e] + g.dt - S.t0, 2), f(sg.dur, 2), ...sg.pc.map(c => f(c * g.dt, 2))].map(csvCell).join(',')));
  const FL = flightList();
  lines.push('', '[비행시간]', ['비행', '이륙', '접지', '비행시간', '비행시간(s)', '이륙시작', '착륙활주끝', '활주포함(s)'].map(csvCell).join(','));
  for (const fl of FL) lines.push([fl.k, fmtT(fl.t0), isFinite(fl.t1) ? fmtT(fl.t1) : '착륙 없음', isFinite(fl.t1) ? hms(fl.t1 - fl.t0, 1) : '', f(fl.t1 - fl.t0, 2), fmtT(fl.r0), isFinite(fl.r1) ? fmtT(fl.r1) : '', f(fl.r1 - fl.r0, 2)].map(csvCell).join(','));
  lines.push(['합계', '', '', hms(FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0), 1)].map(csvCell).join(','));
  lines.push('', '[조종방식별 사용 시각 - 전체 기록]', ['조종방식', '시작', '끝', '지속', '지속(s)'].map(csvCell).join(','));
  const g2 = S.grid, ivs = modeIntervals(g2.t[0], g2.t[g2.N - 1] + g2.dt);
  for (const v of M.values) for (const x of ivs.filter(iv => iv.val === v)) lines.push([modeName(v), fmtT(x.t0), fmtT(x.t1), hms(x.dur, 1), f(x.dur, 2)].map(csvCell).join(','));
  download(`${base()}_modes.csv`, lines.join('\n'));
}
