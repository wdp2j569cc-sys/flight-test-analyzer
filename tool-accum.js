'use strict';
/* 도구 탭 '이착륙 실측 누적' (0.98.0) — 계산은 accum.js, 여기는 화면 · 그림 · 저장만.
 *   이륙: 이륙거리 판정 화면(tab-tko.js tkoGet → 'fta-tko-data')의 비행시험 표 전체 + 엔진 진단 (기준자료 예측 대비 %).
 *   착륙: 이 PC 브라우저 저장소 fta.accum.ld (잠근 배포판은 금고가 암호화), JSON 내보내기 · 가져오기.
 *   무인기 고르기는 fta.accum.ac 하나 (이착륙 탭 · 이륙거리 판정 탭 · 이 화면이 같이 씀). */
const ACC = { data: null, err: '', view: null };       // view = 지금 화면의 {kind, rows} (CSV 저장)
const ACC_KEY = 'fta.accum.ld', ACC_UI0 = { kind: 'to', wBin: 100, tBin: 10, ftaOnly: false };
const accUi = () => Object.assign({}, ACC_UI0, loadLS('fta.accum.ui', {}));
const accUiSet = o => saveLS('fta.accum.ui', Object.assign(accUi(), o));
const accLd = () => { const v = loadLS(ACC_KEY, []); return Array.isArray(v) ? v : []; };
const accN = (v, d) => (isFinite(v) ? f(v, d) : '-');
/** 무인기 번호 (0 · 1 · 2) */
function tkoAc() { const k = +loadLS('fta.accum.ac', 0); return k === 1 || k === 2 ? k : 0; }
function accNames() { return (ACC.data && ACC.data.names) || ['A 무인기', 'B 무인기', 'C 무인기']; }
/** 무인기 고르기 칸 (이착륙 · 이륙거리 판정 · 누적 화면) 을 같은 값으로 */
function accAcFill() {
  const k = tkoAc(), o = accNames().map((n, i) => `<option value="${i}"${i === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  for (const id of ['#evtAc', '#tkoAcSel', '#accAc']) { const s = $(id); if (s) s.innerHTML = o; }
}
function accAcBind(sel) {
  sel.addEventListener('change', () => { saveLS('fta.accum.ac', +sel.value); accAcFill(); if (TOOL.sub === 'accum' && $('#accAc')) renderAccum(); });
}
/** 이착륙 탭: 고른 착륙을 착륙 누적에 저장 (같은 시험 ID 는 고침) */
function ldSave(e) {
  const r = S.grid && e ? ldRowOn(evtDat(), e, Object.assign(tkoMeta(), { k: tkoAc() })) : null;
  if (!r) { msg('저장할 착륙이 없습니다. 착륙을 고르세요.', 'warn'); return null; }
  const m = ldStoreMerge(accLd(), [r]); saveLS(ACC_KEY, m.list);
  msg(`착륙 누적 (${accNames()[r.k]}): 새 줄 ${m.added} · 고친 줄 ${m.updated}. 도구 탭 '이착륙 실측 누적' 에서 보세요.`, 'ok');
  return m;
}

function accHead(u) {
  const seg = [['to', '이륙'], ['ld', '착륙']].map(([k, n]) => `<button data-acck="${k}"${u.kind === k ? ' class="on"' : ''}>${n}</button>`).join('');
  const io = u.kind === 'ld' ? '<button class="btn sub" id="accExp">JSON 내보내기</button><label class="btn sub">JSON 가져오기<input type="file" id="accImp" accept=".json" hidden></label>'
    : `<label class="chk"><input type="checkbox" id="accFta"${u.ftaOnly ? ' checked' : ''}> 분석기 자료만</label>`;
  return `<div class="card"><h2>이착륙 실측 누적 <span class="hint">이륙은 이륙거리 판정 탭의 비행시험 표 전체 (기준자료 예측과 비교), 착륙은 이착륙 탭에서 저장한 줄. 실측 통계는 사용 칸 1 인 줄, 예측 대비 % 는 이륙거리 판정이 사용한 줄만 씁니다.</span></h2>
    <div style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center">
      <label class="chk">무인기 <select id="accAc"></select></label><div class="seg" id="accKind">${seg}</div>
      <label class="chk">중량 구간 <input type="number" id="accW" value="${u.wBin}" min="1" step="any" style="width:64px"> <span class="hint">kg</span></label>
      <label class="chk">기온 구간 <input type="number" id="accT" value="${u.tBin}" min="1" step="any" style="width:52px"> <span class="hint">°C</span></label>
      <button class="btn sub" id="accReload">다시 읽기</button>${io}
      <button class="btn sub" id="accCsv" title="구간별 통계와 시험별 표를 한 CSV 로 저장합니다 (보고서 첨부용).">표 CSV 저장</button>
      <button class="btn sub" id="accPng" title="위 그래프 두 개를 PNG 로 저장합니다 (머리줄: 무인기 · 그림 이름 · 저장 일자).">그래프 PNG 저장</button></div><div id="accNote" class="hint" style="margin-top:6px"></div></div>
    <div class="card"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-start"><div style="flex:1 1 480px;min-width:0"><div id="accP1" class="plot" style="height:420px"></div></div><div style="flex:1 1 480px;min-width:0"><div id="accP2" class="plot" style="height:420px"></div></div></div></div>
    <div class="card"><h2>중량 · 기온 구간별</h2><div id="accBins" style="overflow:auto"></div></div>
    <div class="card"><h2>시험별</h2><div id="accRows" style="overflow:auto"></div></div>`;
}
function accBind(u) {
  accAcFill(); accAcBind($('#accAc'));
  for (const b of $('#accKind').querySelectorAll('[data-acck]')) b.onclick = () => { accUiSet({ kind: b.dataset.acck }); renderAccum(); };
  const num = (id, key) => { $(id).onchange = () => { const v = parseFloat($(id).value); accUiSet({ [key]: v > 0 ? v : ACC_UI0[key] }); renderAccum(); }; };
  num('#accW', 'wBin'); num('#accT', 'tBin');
  $('#accReload').onclick = () => { ACC.data = null; renderAccum(); };
  $('#accCsv').onclick = accCsvSave; $('#accPng').onclick = accPngSave;
  if (u.kind === 'ld') { $('#accExp').onclick = accExport; $('#accImp').onchange = accImport; }
  else $('#accFta').onchange = () => { accUiSet({ ftaOnly: $('#accFta').checked }); renderAccum(); };
}
async function renderAccum() {
  const el = $('#tool-accum'), u = accUi();
  ACC.view = null;
  el.innerHTML = accHead(u); accBind(u);
  if (u.kind === 'ld') return accDrawLd(u);
  if (!ACC.data) {
    $('#accNote').textContent = '이륙거리 판정 화면에서 비행시험 표를 읽는 중입니다.';
    try { ACC.data = await tkoGet(); ACC.err = ''; } catch (e) { ACC.err = String(e && e.message || e); }
    if (!$('#accAc')) return;
    accAcFill();
  }
  accDrawTo(u);
}

/* ---- 그림 · 표 ---- */
const accBinOf = (t, w) => (isFinite(t) ? Math.floor(t / w) * w : NaN);
function accTraces(rows, xKey, yKey, u, pick, unit) {
  const pal = seriesPal(), bins = [...new Set(rows.filter(pick).map(r => accBinOf(r.t, u.tBin)).filter(isFinite))].sort((a, b) => a - b), tr = [];
  bins.forEach((b, i) => {
    const P = rows.filter(r => pick(r) && accBinOf(r.t, u.tBin) === b && isFinite(r[xKey]) && isFinite(r[yKey]));
    tr.push({ type: 'scatter', mode: 'markers', name: `${f(b, 0)}~${f(b + u.tBin, 0)} °C`, x: P.map(r => r[xKey]), y: P.map(r => r[yKey]), text: P.map(r => r.id),
      marker: { size: 9, color: pal[i % pal.length] }, hovertemplate: `%{text}<br>중량 %{x:.0f} kg<br>%{y:.1f} ${unit}<extra></extra>` });
  });
  const off = rows.filter(r => !pick(r) && isFinite(r[xKey]) && isFinite(r[yKey]));
  if (off.length) tr.push({ type: 'scatter', mode: 'markers', name: '통계에서 뺀 줄', x: off.map(r => r[xKey]), y: off.map(r => r[yKey]), text: off.map(r => r.id),
    marker: { size: 9, symbol: 'circle-open', color: '#8a8f98' }, hovertemplate: `%{text}<br>중량 %{x:.0f} kg<br>%{y:.1f} ${unit}<extra></extra>` });
  const F = accFitOn(rows.filter(pick), xKey, yKey);
  if (F) { const xs = rows.filter(pick).map(r => r[xKey]).filter(isFinite), x0 = Math.min(...xs), x1 = Math.max(...xs);
    tr.push({ type: 'scatter', mode: 'lines', name: `맞춤 직선 (r² ${f(F.r2, 2)}, ${F.n}점)`, x: [x0, x1], y: [F.a + F.b * x0, F.a + F.b * x1], line: { color: '#555b66', width: LINE_W.aux, dash: 'dash' }, hoverinfo: 'skip' }); }
  return tr;
}
function accPlot(div, tr, ytitle, zero) {
  const lay = { margin: { l: 64, r: 20, t: 10, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.18 },
    xaxis: { title: { text: '중량 (kg)' } }, yaxis: { title: { text: ytitle } } };
  if (zero) lay.shapes = [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 0, y1: 0, line: { color: '#8a8f98', width: LINE_W.aux } }];
  if (!tr.length) { $(div).style.height = 'auto'; $(div).innerHTML = '<div class="hint" style="padding:16px">그릴 점이 없습니다 (중량과 값이 모두 있는 줄이 없음).</div>'; return; }
  drawPlot($(div), tr, lay);
}
function accBinsTbl(kind, rows, u) {
  const T = accBinTable(kind, rows, u.wBin, u.tBin);
  if (!T.keys.length) return '<span class="hint">통계에 넣을 줄이 없습니다 (중량 · 기온 · 값이 모두 있고 사용 칸이 1 인 줄).</span>';
  const cell = (c, k) => { const b = c.B.find(q => q.wLo === k.wLo && q.tLo === k.tLo);
    return b ? `<td class="num">${b.n}</td><td class="num">${accN(b.mean, c.d)}</td><td class="num">${accN(b.sd, c.d)}</td><td class="num">${accN(b.min, c.d)}~${accN(b.max, c.d)}</td>` : '<td class="num">0</td><td></td><td></td><td></td>'; };
  return `<table id="accBinTbl"><tr><th rowspan="2">중량 kg</th><th rowspan="2">기온 °C</th>${T.cols.map(c => `<th colspan="4">${esc(c.name)}</th>`).join('')}</tr>
    <tr>${T.cols.map(() => '<th class="num">n</th><th class="num">평균</th><th class="num">표준편차</th><th class="num">범위</th>').join('')}</tr>` +
    T.keys.map(k => `<tr><td>${f(k.wLo, 0)}~${f(k.wLo + u.wBin, 0)}</td><td>${f(k.tLo, 0)}~${f(k.tLo + u.tBin, 0)}</td>${T.cols.map(c => cell(c, k)).join('')}</tr>`).join('') + '</table>';
}
function accDrawTo(u) {
  if (ACC.err) { $('#accNote').textContent = `이륙거리 판정 화면을 읽지 못했습니다: ${ACC.err}`; return; }
  const k = tkoAc(), all = toAccRows(ACC.data, k), rows = u.ftaOnly ? all.filter(r => r.src === 'fta') : all, wait = rows.filter(r => r.use === 0).length;
  $('#accNote').textContent = `${accNames()[k]}: 비행시험 ${all.length}줄${u.ftaOnly ? ` 중 분석기 자료 ${rows.length}줄` : ''}` + (wait ? ` · 확인 전 ${wait}줄 (사용 0, 이륙거리 판정 탭에서 값을 확인한 뒤 1 로 바꾸세요)` : '') + '.';
  accPlot('#accP1', accTraces(rows, 'w', 'roll', u, ACC_PICK.meas, 'm'), '실측 지상활주 (m)');
  accPlot('#accP2', accTraces(rows, 'w', 'pct', u, ACC_PICK.pred, '%'), '기준자료 예측 대비 (%)', true);
  $('#accBins').innerHTML = accBinsTbl('to', rows, u); ACC.view = { kind: 'to', rows };
  $('#accRows').innerHTML = rows.length ? `<table id="accRowTbl"><tr><th>시험 ID</th><th>날짜</th><th>호기</th><th>출처</th><th class="num">사용</th><th class="num">중량 kg</th><th class="num">기온 °C</th><th class="num">정풍 m/s</th>
      <th class="num">실측 m</th><th class="num">무풍 환산 m</th><th class="num">예측 m</th><th class="num">예측 대비 %</th><th>이륙거리 판정</th></tr>` +
    rows.map(r => `<tr><td>${esc(r.id)}</td><td>${r.date ? esc(ofcDate(r.date)) : '-'}</td><td>${esc(r.tail) || '-'}</td><td>${ACC_SRC[r.src]}</td><td class="num">${accN(r.use, 0)}</td><td class="num">${accN(r.w, 0)}</td><td class="num">${accN(r.t, 1)}</td>
      <td class="num">${accN(r.head, 1)}</td><td class="num">${accN(r.roll, 0)}</td><td class="num">${accN(r.s0, 0)}</td><td class="num">${accN(r.dm, 0)}</td><td class="num">${accN(r.pct, 1)}</td><td class="hint">${esc(r.note)}</td></tr>`).join('') + '</table>'
    : '<span class="hint">이 무인기의 비행시험 줄이 없습니다. 이착륙 탭에서 이륙을 고르고 [이륙거리 판정으로 보내기]를 누르세요.</span>';
}
function accDrawLd(u) {
  const k = tkoAc(), all = accLd(), rows = all.filter(r => r.k === k), off = rows.filter(r => r.use !== 1).length;
  $('#accNote').textContent = `${accNames()[k]}: 착륙 ${rows.length}줄 (모든 무인기 ${all.length}줄)` + (off ? ` · 사용 안 함 ${off}줄` : '') + '.';
  accPlot('#accP1', accTraces(rows, 'w', 'dist', u, ACC_PICK.meas, 'm'), '착륙 거리 (m)');
  accPlot('#accP2', accTraces(rows, 'w', 'sink', u, ACC_PICK.meas, 'm/s'), '접지 강하율 (m/s)');
  $('#accBins').innerHTML = accBinsTbl('ld', rows, u); ACC.view = { kind: 'ld', rows };
  $('#accRows').innerHTML = rows.length ? `<table id="accRowTbl"><tr><th>사용</th><th>시험 ID</th><th>날짜</th><th>호기</th><th class="num">중량 kg</th><th class="num">기온 °C</th><th class="num">정풍 m/s</th>
      <th class="num">접지 속도 km/h</th><th class="num">강하율 m/s</th><th class="num">접지 하중 g</th><th class="num">공중 m</th><th class="num">착륙활주 m</th><th class="num">착륙 거리 m</th><th></th></tr>` +
    rows.map(r => `<tr><td><input type="checkbox" data-accuse="${esc(r.id)}"${r.use === 1 ? ' checked' : ''}></td><td>${esc(r.id)}</td><td>${r.date ? esc(ofcDate(r.date)) : '-'}</td><td>${esc(r.tail) || '-'}</td>
      <td class="num">${accN(r.w, 0)}</td><td class="num">${accN(r.t, 1)}</td><td class="num">${accN(r.head, 1)}</td><td class="num">${accN(r.vtd, 1)}</td><td class="num">${accN(r.sink, 2)}</td><td class="num">${accN(r.nz, 2)}</td>
      <td class="num">${accN(r.air, 0)}</td><td class="num">${accN(r.roll, 0)}</td><td class="num">${accN(r.dist, 0)}</td><td><button class="btn sub" data-accdel="${esc(r.id)}">지우기</button></td></tr>`).join('') + '</table>'
    : '<span class="hint">이 무인기의 착륙 줄이 없습니다. 이착륙 탭에서 착륙을 고르고 [착륙 누적에 저장]을 누르세요.</span>';
  for (const c of $('#accRows').querySelectorAll('[data-accuse]')) c.onchange = () => { saveLS(ACC_KEY, accLd().map(r => (r.id === c.dataset.accuse ? Object.assign({}, r, { use: c.checked ? 1 : 0 }) : r))); renderAccum(); };
  for (const b of $('#accRows').querySelectorAll('[data-accdel]')) b.onclick = () => {
    if (!confirm(`착륙 누적에서 '${b.dataset.accdel}' 줄을 지울까요?`)) return;
    saveLS(ACC_KEY, accLd().filter(r => r.id !== b.dataset.accdel)); renderAccum();
  };
}
function accExport() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  download(`착륙누적_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`, JSON.stringify(ldStoreToJSON(accLd()), null, 1), 'application/json');
}
async function accImport(ev) {
  const fl = ev.target.files[0]; ev.target.value = ''; if (!fl) return;
  let j = null; try { j = JSON.parse(await fl.text()); } catch (e) { msg('착륙 누적 가져오기: JSON 을 읽지 못했습니다.', 'warn'); return; }
  const r = ldStoreFromJSON(j); if (r.err) { msg('착륙 누적 가져오기: ' + r.err, 'warn'); return; }
  const m = ldStoreMerge(accLd(), r.rows); saveLS(ACC_KEY, m.list);
  msg(`착륙 누적 가져오기: 새 줄 ${m.added} · 고친 줄 ${m.updated}${r.bad ? ` · 버린 줄 ${r.bad}` : ''}.`, r.bad ? 'warn' : 'ok');
  renderAccum();
}
/* ---- 보고서 첨부 (0.98.1): 표 CSV · 그래프 PNG ---- */
const accToday = () => new Date().toISOString().slice(0, 10);
const accKindName = k => (k === 'to' ? '이륙' : '착륙');
function accCsvSave() {
  const V = ACC.view, u = accUi();
  if (!V) { msg('저장할 표가 없습니다. 이륙거리 판정 화면을 다 읽은 뒤 다시 누르세요.', 'warn'); return; }
  const ac = accNames()[tkoAc()];
  download(`이착륙누적_${accKindName(V.kind)}_${ac.replace(/\s+/g, '')}_${accToday()}.csv`, accCsvOn(V.kind, V.rows, u.wBin, u.tBin, ac), 'text/csv');
}
async function accPngSave() {
  const kind = accUi().kind, ac = accNames()[tkoAc()], plots = () => ['#accP1', '#accP2'].map(id => $(id)).filter(d => d && d.data && !d.dataset.note);
  if (!plots().length) { msg('저장할 그래프가 없습니다 (그릴 점이 없음).', 'warn'); return; }
  let n = 0;
  await withLight(async () => {
    for (const div of plots()) {
      const nm = `${accKindName(kind)} ${div.layout && div.layout.yaxis && div.layout.yaxis.title ? div.layout.yaxis.title.text : '누적'}`;
      const w = div.clientWidth || 800, h = (div._fullLayout && div._fullLayout.height) || div.clientHeight || 420;
      const url = await presImage(div, w, h, { placeIn: w / FIG_DPI, keepTitle: true, format: 'png', scale: 2, stamp: { left: `${ac} │ 이착륙 실측 누적 · ${nm}`, right: ofcDate(new Date(), true) } });
      if (!url) continue;
      saveBlob(`이착륙누적_${nm.replace(/[\s()%/]+/g, '_').replace(/_+$/, '')}_${ac.replace(/\s+/g, '')}_${accToday()}.png`, new Blob([dataUrlBytes(url)], { type: 'image/png' })); n++;
    }
  }, renderAccum);
  msg(n ? `그래프 ${n}개를 PNG 로 저장했습니다.` : '그래프를 그림으로 만들지 못했습니다.', n ? 'ok' : 'warn');
}
