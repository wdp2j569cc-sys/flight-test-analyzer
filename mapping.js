'use strict';
/* 열 지정 화면 · 기체 프로필 · 자료 품질 점검 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 매핑 UI (여러 파일) ----------
 * 열 참조 = "파일번호::열이름". 저장은 열 이름으로만 해서, 파일 이름이 시험마다 달라도 같은 열 이름이면 다시 찾음 */
/* 열 참조 · 묶음 · 저장(ref · unref · isRep · groupName · saveMapping)은 mapstate.js (v0.68, 검토 K) */
function headerOptions(sel, noneLabel = '(없음)', onlyFi = -1) {
  const multi = S.files.filter(isRep).length > 1;
  return `<option value="">${noneLabel}</option>` + S.files.map((F, fi) => {
    if ((onlyFi >= 0 && fi !== onlyFi) || (onlyFi < 0 && !isRep(F))) return '';
    const opts = F.headers.map(h => { const r = ref(fi, h); return `<option value="${esc(r)}"${r === sel ? ' selected' : ''}>${esc(h)}</option>`; }).join('');
    return multi ? `<optgroup label="${esc(groupName(F))}">${opts}</optgroup>` : opts;
  }).join('');
}
function guessTimeCol(hs) {       // UTC > TIME(그대로) > 그 밖의 시간 열 > GPS·TOW·WEEK (GPS 주 초는 날짜·윤초가 달라 기본으로는 안 고름)
  const sc = h => /utc/i.test(h) ? 4 : /^\W*time\W*$/i.test(h) ? 3 : /gps|tow|week|egi|ins/i.test(h) ? 1 : 2;
  let best = '', bs = 0;
  for (const h of hs) if (GUESS.time.some(re => re.test(h)) && !/week/i.test(h) && sc(h) > bs) { bs = sc(h); best = h; }
  return best;
}
function guessMapping(fresh = false) {
  const saved = fresh ? {} : loadLS('fta.mapping', {});
  // 파일별 기본 시간 열
  for (const F of S.files) {
    if (F.tcol && F.headers.includes(F.tcol)) continue;
    F.tcol = (saved.ftime || []).find(h => F.headers.includes(h))
      || guessTimeCol(F.headers) || '';
  }
  const used = new Set();
  for (const [fi, F] of S.files.entries()) if (F.tcol) used.add(ref(fi, F.tcol));
  const valid = r => !!unref(r);
  S.guess = S.guess || {}; S.umap = S.umap || {};
  for (const fd of FIELDS) {
    if (!valid(S.map[fd.key])) { S.map[fd.key] = ''; delete S.guess[fd.key]; }
    if (!valid(S.tmap[fd.key])) S.tmap[fd.key] = '';
    if (!S.map[fd.key] && saved.map?.[fd.key]) {
      S.map[fd.key] = findRef(saved.map[fd.key]);
      if (S.map[fd.key]) { S.guess[fd.key] = { conf: '저장', why: ['지난번에 지정한 열 이름'] }; if (saved.units?.[fd.key]) S.umap[fd.key] = saved.units[fd.key]; }
    }
    if (!S.tmap[fd.key] && saved.tmap?.[fd.key] && S.map[fd.key]) {
      const u = unref(S.map[fd.key]); if (u.F.headers.includes(saved.tmap[fd.key])) S.tmap[fd.key] = ref(u.fi, saved.tmap[fd.key]);
    }
    if (S.map[fd.key]) used.add(S.map[fd.key]);
  }
  // 나머지는 열 이름·단위·값으로 판단 (params.js)
  const done = new Set(FIELDS.filter(fd => S.map[fd.key]).map(fd => fd.key));
  const ids = identifyColumns(S.files.map(F => ({ headers: F.headers, sample: F.sample, rep: isRep(F) })), used, ref, done);
  S.stanag = ids._stanag;
  for (const fd of FIELDS) {
    const g = ids[fd.key]; if (S.map[fd.key] || !g) continue;
    S.map[fd.key] = g.ref; S.guess[fd.key] = g; used.add(g.ref);
    S.umap[fd.key] = g.unit || defUnitOf(fd);
    S.uDef = S.uDef || {}; if (g.unit) delete S.uDef[fd.key]; else if (fd.qty) S.uDef[fd.key] = S.umap[fd.key];
  }
  for (const fd of FIELDS) if (fd.qty && !S.umap[fd.key]) { S.umap[fd.key] = defUnitOf(fd); (S.uDef = S.uDef || {})[fd.key] = S.umap[fd.key]; }
  for (const fd of FIELDS) if (S.map[fd.key] && !S.tmap[fd.key]) setAutoTmap(fd.key);
  S.extras = S.extras.filter(r => valid(r) && isRep(unref(r).F) && !Object.values(S.map).includes(r));
  S.red2 = {}; for (const [k, h] of Object.entries(saved.map2 || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.red2[k] = r; }
  S.val2 = {}; for (const [k, h] of Object.entries(saved.mapv || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.val2[k] = r; }
  for (const h of saved.extras || []) { const r = findRef(h); if (r && !S.extras.includes(r) && !Object.values(S.map).includes(r)) S.extras.push(r); }
}
function renderFiles() {
  renderFlow();
  document.body.classList.toggle('noFiles', !S.files.length);      // 0.80: 파일 없으면 끌어 놓기 칸만 (설정은 '분석 설정 먼저 보기')
  $('#fileTable').innerHTML = S.files.length ? `<tr><th>파일</th><th>묶음</th><th class="num">크기</th><th class="num">행</th><th class="num">열</th><th>기본 시간 열</th><th>시각 보정(초)</th><th>시간 범위</th><th></th></tr>` +
    S.files.map((F, fi) => `<tr><td class="fname" title="${esc(F.name)}">${esc(F.name)}</td><td>${members(F).length > 1 ? `<b>${String.fromCharCode(65 + S.files.filter(G => isRep(G) && members(G).length > 1).indexOf(members(F)[0]))}</b>${isRep(F) ? '' : ' <span class="muted">(이어 붙임)</span>'}` : ''}</td><td class="num">${fmtSize(F.blob.size)}</td>
      <td class="num">${F.rowCount !== null ? F.rowCount.toLocaleString() : '약 ' + F.rowsEst.toLocaleString()}</td><td class="num">${F.headers.length}</td>
      <td><select data-ftime="${fi}"${isRep(F) ? '' : ' disabled title="묶음 첫 파일의 열 지정을 따릅니다"'}><option value="">(지정)</option>${F.headers.map(h => `<option${h === F.tcol ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></td>
      <td><input type="number" step="0.001" data-foff="${fi}" value="${F.toff || 0}"${F.toff ? ` style="border-color:var(--warn)" title="${F.toffMem ? '이전 자료에서 같은 시간 열 이름으로 기억한 보정값입니다. 이 파일에 맞는지 확인하세요.' : '시각 보정'}"` : ''}>${F.toffMem && F.toff ? '<div class="hint" style="color:var(--warn)">기억된 값</div>' : ''}</td>
      <td class="muted">${F.range ? `${fmtT(F.range[0])} ~ ${fmtT(F.range[1])} (${fmtDur(F.range[1] - F.range[0])})` : ''}</td>
      <td><button class="btn sub" data-fdel="${fi}" title="이 파일을 목록에서 제거">제거</button></td></tr>`).join('')
    : `<tr><td style="border:0"><div class="drop"><div class="big">✈</div><h3>비행시험 CSV · Excel 파일을 여기에 끌어다 놓으세요</h3>
      <div>또는 위 <b>열기</b>(Ctrl+O)로 고르세요. 여러 파일을 한 번에 골라도 되고, 시간대별로 나뉜 파일은 자동으로 이어 붙입니다. CSV 와 Excel(.xls · .xlsx)을 섞어도 되고, Excel 은 시트마다 파일 하나처럼 읽습니다.</div>
      <div style="margin-top:12px"><button class="btn" onclick="$('#file').click()">CSV · Excel 파일 열기</button> <button class="btn sub" onclick="$('#btnSample').click()">샘플 자료로 먼저 써 보기</button></div>
      <div style="margin-top:8px"><button class="btn sub" id="btnCfgFirst" onclick="document.body.classList.toggle('cfgFirst')">분석 설정 먼저 보기 (프로파일 · 활주로 · 판정 기준)</button></div>
      <div class="hint" style="margin-top:10px">자료는 이 PC 안에서만 처리되고 밖으로 나가지 않습니다.</div></div></td></tr>`;
  $('#previewSel').innerHTML = S.files.map((F, fi) => `<option value="${fi}">${esc(F.name)}</option>`).join('');
  const tot = S.files.reduce((a, F) => a + F.blob.size, 0);
  $('#fileInfo').textContent = S.files.length ? `파일 ${S.files.length}개 · ${fmtSize(tot)}` : '';
}
function renderPreview() {
  const F = S.files[+$('#previewSel').value || 0];
  if (!F) { $('#preview').innerHTML = ''; return; }
  $('#preview').innerHTML = `<table><tr>${F.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${F.sample.slice(0, 8).map(r => `<tr>${F.headers.map((_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table>`;
}
function tmapOptions(key) {
  const u = unref(S.map[key]);
  return headerOptions(S.tmap[key], u ? `(그 파일의 기본 시간 열: ${u.F.tcol || '미지정'})` : '(기본 시간 열)', u ? u.fi : -2);
}
function renderMapping() {
  renderFiles();
  { const b = $('#btnResIcd'); if (b) b.hidden = !S.cfg.resIcd; }
  const confCol = { 높음: '#248a3d', 보통: '#c93400', 저장: '#007aff', 직접: '#8e8e93' };
  const row = fd => {
    const sig = S.sig[fd.key], g = S.guess && S.guess[fd.key];
    const info = sig ? `${sig.n.toLocaleString()}개 · ${f(sig.hz, sig.hz < 10 ? 2 : 1)} Hz` : '';
    const units = fd.qty ? `<select data-unit="${fd.key}">${Object.keys(UNITS[fd.qty].list).map(u => `<option${S.umap[fd.key] === u ? ' selected' : ''}>${u}</option>`).join('')}</select>` : '<span class="muted">-</span>';
    const gsSum = fd.key === 'gs' && !S.map.gs && S.map.gs_n && S.map.gs_e;
    const why = gsSum ? '<span class="conf" style="background:#007aff" title="아래 북·동 성분으로 GS = √(N² + E²) 계산">합성</span>' : S.map[fd.key] && g ? (g.conf === '높음' ? `<span class="conf ok" title="${esc((g.why || []).join(' · '))}">${g.conf}</span>` : `<span class="conf" style="background:${confCol[g.conf] || '#8e8e93'}" title="${esc((g.why || []).join(' · '))}">${g.conf}</span>`) : (S.map[fd.key] ? '<span class="conf" style="background:#8e8e93">직접</span>' : '<span class="hint">못 찾음</span>');
    const need = { lat: 1, lon: 1, gs: !(S.map.gs_n && S.map.gs_e), alt_msl: !S.map.alt_wgs }[fd.key];       // 없으면 결과가 안 나오는 것만 빨갛게
    const spare = (fd.key === 'gs_n' || fd.key === 'gs_e') && S.map.gs;                                   // GS 가 있으면 북·동 성분은 안 써도 됨
    const cls = S.map[fd.key] || gsSum ? '' : need ? 'miss' : fd.group === 'core' && !spare ? 'muted' : 'opt';
    return `<tr class="${cls}"><td>${fd.label}${fd.unit ? ` <span class="muted">[${fd.unit}]</span>` : ''}</td>
      <td><select data-map="${fd.key}">${headerOptions(S.map[fd.key])}</select></td>
      <td>${units}</td><td class="rescol">${typeof resCell === 'function' ? resCell(fd.key) : ''}</td><td>${why}</td><td class="tcol"><select data-tmap="${fd.key}">${tmapOptions(fd.key)}</select></td><td class="muted">${info}</td></tr>`;
  };
  const nExtra = FIELDS.filter(fd => fd.group === 'extra' && S.map[fd.key]).length;
  $('#stanagNote').innerHTML = S.stanag ? '<b>STANAG 4586 형식으로 보입니다.</b> 필드 이름·ID로 판단하고, 단위 표시가 없으면 STANAG 단위(각도·위경도 rad, 속도 m/s, 고도 m, 외기온도 K)로 보고 바꿉니다. W_Speed·Z 가속도는 +아래라 부호를 바꾸고, GS 는 북·동 성분(U_Ground·V_Ground 등)으로 합성합니다. 비행조종방식은 #106 값 이름(Waypoint·Loiter·Autopilot·Autoland·Launch 등)을 기본으로 씁니다. <b>WOW 는 STANAG 에 없으니</b> 기체 고유 열을 지정하세요.' : '';
  if (typeof ICD !== 'undefined' && ICD.dict && S.files.length) {
    const m = icdMatchStats();
    $('#stanagNote').innerHTML += `<div><b>ICD 사전 사용</b> (${esc(ICD.dict.files.map(x => x.name).join(', ') || '가져온 사전')}): CSV 열 ${m.tot}개 중 ${m.hit}개를 ICD에서 찾아 설명·단위로 판단했습니다. 단위는 ICD 단위를 따릅니다(열 이름에 괄호 단위가 있으면 그것이 먼저). 자세한 것은 왼쪽 <b>ICD 사전</b>.</div>`;
  }
  $('#mapTable').innerHTML = `<tr><th>항목</th><th>열${S.files.length > 1 ? ' (파일: 열)' : ''}</th><th>단위</th><th title="값 × 분해능 (원시 카운트일 때, 비우면 그대로)">분해능</th><th>판단</th><th class="tcol">시간 열</th><th>샘플 · 주기</th></tr>` +
    FIELDS.filter(fd => fd.group === 'core').map(row).join('') +
    `<tr><th colspan="7">추가 비행 파라미터 <span class="hint">(받음각·자세·하중계수·엔진 등 ${nExtra}개 찾음, 그래프·X-Y·보고서에 씀)</span></th></tr>` +
    FIELDS.filter(fd => fd.group === 'extra').map(row).join('');
  mapView();
  renderReady();
  renderExtraList();
  renderPreview();
  if (typeof renderRed === 'function') renderRed();
  if (typeof renderVb === 'function') renderVb();
  if (typeof renderResList === 'function') renderResList();
}
/* 열 지정 보기: 못 찾은 추가 항목 숨김 · 항목별 시간 열 숨김 (체크하면 보임) */
function mapView() {
  const T = $('#mapTable'), all = $('#mapShowAll').checked;
  T.classList.toggle('tcols', $('#mapShowTime').checked || FIELDS.some(fd => S.map[fd.key] && S.tmap[fd.key]));     // 전용 시간 열을 쓰는 항목이 있으면 늘 보임
  for (const tr of T.querySelectorAll('tr.opt')) tr.classList.toggle('hide', !all);
}
/* 분석 준비 상태: 결과에 꼭 필요한 신호가 있는지 한 줄로 */
function readyItems() {
  const m = k => !!S.map[k];
  return [
    ['이착륙 판정', m('wow_n') || m('wow_l') || m('wow_r') ? 'WOW' : m('radalt') ? '레이더고도로 대신' : '', true],
    ['속도(GS)', m('gs') ? 'GS' : m('gs_n') && m('gs_e') ? '북·동 성분 합성' : '', true],
    ['위치', m('lat') && m('lon') ? '위경도' : '', true],
    ['고도', m('alt_msl') ? '해발' : m('alt_wgs') ? 'WGS-84' : m('radalt') ? '레이더' : '', true],
    ['이륙 시작', m('brake') ? '브레이크' : m('mode') && S.cfg.atoMode !== '' ? '자동이륙 방식' : m('gs') || (m('gs_n') && m('gs_e')) ? 'GS 기준값으로 대신' : '', false],
    ['조종방식', m('mode') ? '있음' : '', false],
  ];
}
function renderReady() {
  const el = $('#mapReady'); if (!el) return;
  if (!S.files.length) { el.innerHTML = ''; return; }
  el.innerHTML = readyItems().map(([n, v, need]) => `<span class="${v ? 'ok' : need ? 'no' : 'opt'}" title="${v ? esc(v) : need ? '없으면 이 결과를 계산하지 못합니다' : '없어도 분석은 됩니다'}">${v ? '✓' : need ? '✕' : '–'} ${n}${v ? ` <small>${esc(v)}</small>` : ''}</span>`).join('');
  renderFlow();
}
function renderExtraList() {
  const q = $('#extraFilter').value.trim().toLowerCase(), multi = S.files.filter(isRep).length > 1;
  const items = [];
  for (const [fi, F] of S.files.entries()) {
    if (!isRep(F)) continue;
    for (const h of F.headers) {
      const ds = typeof icdDescLabel === 'function' ? icdDescLabel(h) : '';
      if (q && !h.toLowerCase().includes(q) && !ds.toLowerCase().includes(q)) continue;
      const r = ref(fi, h);
      const asg = FIELDS.find(fd => S.map[fd.key] === r);
      if (asg) { items.push(`<label class="chk muted"><input type="checkbox" disabled> ${multi ? `${esc(groupName(F))}: ` : ''}${esc(h)} → ${esc(asg.label)}</label>`); continue; }
      items.push(`<label class="chk"><input type="checkbox" data-extra="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> ${multi ? `<span class="muted">${esc(groupName(F))}:</span> ` : ''}${esc(h)}${ds ? ` <span class="hint">${esc(ds)}</span>` : ''}</label>`);
    }
  }
  $('#extraList').innerHTML = items.join('') || '<span class="muted">없음</span>';
}
function readMapping() {
  for (const s of $$('[data-map]')) S.map[s.dataset.map] = s.value;
  for (const s of $$('[data-tmap]')) S.tmap[s.dataset.tmap] = s.value;
  for (const s of $$('[data-unit]')) S.umap[s.dataset.unit] = s.value;
  for (const s of $$('[data-ftime]')) S.files[+s.dataset.ftime].tcol = s.value;
  for (const s of $$('[data-foff]')) { const F = S.files[+s.dataset.foff], v = parseFloat(s.value) || 0; if (v !== F.toff) F.toffMem = false; F.toff = v; }
  saveMapping();
}
function cfgToUI() {
  for (const el of $$('[data-cfg]')) {
    const v = S.cfg[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  $('#enc').value = S.cfg.enc;
  renderRunwayUI();
  renderProfileUI();
  if (typeof windUnitLabels === 'function') windUnitLabels();
}
const RWY_F = [['name', '메모(비행장)', '포천'], ['lat1', '1번 끝 위도', '37.8638'], ['lon1', '1번 끝 경도', '127.1760'], ['lat2', '2번 끝 위도', ''], ['lon2', '2번 끝 경도', ''], ['n1', '1→2 방향 이름', '자동'], ['n2', '2→1 방향 이름', '자동'], ['elev', '중앙점 WGS84 고도(m)', '측량값 (AGL 기준)'], ['width', '활주로 폭(m)', '비우면 설정값']];
function renderRunwayUI() {
  const rs = S.cfg.runways || [];
  $('#rwyList').innerHTML = rs.map((r, i) => `<div class="rwy"><b>활주로 ${i + 1}</b> <button class="btn sub" data-rwydel="${i}" style="float:right;padding:2px 8px">삭제</button>` +
    RWY_F.map(([k, nm, ph]) => `<label>${nm} <input type="text" data-rwy="${i}:${k}" value="${esc(r[k] || '')}" placeholder="${ph}" style="width:110px"></label>`).join('') + '</div>').join('')
    || '<div class="hint">등록된 활주로 없음</div>';
}
function runwaysReadUI() {
  const rs = (S.cfg.runways || []).map(r => Object.assign({}, r));
  for (const el of $$('[data-rwy]')) { const [i, k] = el.dataset.rwy.split(':'); if (rs[+i]) rs[+i][k] = el.value.trim(); }
  return rs;
}
function readRunwayUI() { S.cfg.runways = runwaysReadUI(); }
/* v0.70 (검토 §26 결정 3 · 9): 화면 설정 칸 → 설정 값 (S 는 안 바꿈). scope = 칸을 찾을 영역 (CSS, 예: '#tab-evt, #tab-info') — 없으면 전부 + 활주로 */
function cfgReadUI(scope) {
  const c = {}, els = scope ? $$(scope.split(',').map(x => x.trim() + ' [data-cfg]').join(', ')) : $$('[data-cfg]');
  for (const el of els) {
    const k = el.dataset.cfg;
    if (el.type === 'checkbox') c[k] = el.checked;
    else if (typeof DEF_CFG[k] === 'number') c[k] = parseFloat(el.value) || 0;
    else c[k] = el.value;
  }
  if ('gridHz' in c && !(c.gridHz >= 0)) c.gridHz = 0;
  for (const k of ['atoMode', 'rtoMode', 'gaMode']) if (k in c) { const am = String(c[k]).trim(); if (/^0x[0-9a-f]+$/i.test(am)) c[k] = String(parseInt(am, 16)); }   // 0x52 → 82
  if ('headerRow' in c && c.headerRow < 1) c.headerRow = 1;
  if (!scope) c.runways = runwaysReadUI();
  return c;
}
/* 설정 바꾸기 · 저장 한 곳 (v0.74.1, 검토 §27 안 5). o = {키: 값} — cleanCfg 로 범위 · 꼴을 맞춰 S.cfg 에 넣고 저장 (o 를 안 주면 저장만: 목록을 그 자리에서 고친 뒤).
 * rerun = 결과는 다시 분석해야 바뀌는 칸 (활주로 목록 · 이중 계통 규칙 · 유효 비트 값 · ICD 분해능). 분석 뒤 바꾸면 '다시 분석' 알림(pendingChanges)에 잡음 —
 * 이 칸들은 화면 = S.cfg 라 화면 비교로는 안 잡히던 틈 (§26.4) */
function cfgSet(o = {}, { rerun = false } = {}) {
  const ks = Object.keys(o);
  if (ks.length) { const c = cleanCfg(Object.assign({}, S.cfg, o)); for (const k of ks) S.cfg[k] = c[k]; }
  saveLS('fta.cfg', S.cfg);
  if (rerun) { S.cfgPend = S.cfgPend || new Set(); for (const k of ks) S.cfgPend.add(k); if (S.ev) setTimeout(pendingNote, 0); }
}
/* 설정 찾기 칸 (v0.79.1, §29 안 8): 묶음 이름 · 칸 이름 · 설정 키 · 설정 표 설명에 글이 있으면 그 묶음만 펼쳐 보이고 맞는 칸을 칠함.
 * 비우면 찾기 전 펼침 상태로 (찾는 동안 펼치고 접은 것은 기억하지 않음 — main.js toggle) */
function cfgFindApply(q) {
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ''), w = norm(q), box = $('#cfgBox');
  const textOf = el => [el.textContent, el.title, ...[...el.querySelectorAll('[data-cfg]')].map(x => { const k = x.dataset.cfg; return k + ' ' + ((CFG_SPEC[k] && CFG_SPEC[k].l) || ''); }),
    ...[...el.querySelectorAll('[title]')].map(x => x.title)].join(' ');
  let n = 0;
  for (const d of box.querySelectorAll('details.fs')) {
    for (const l of d.querySelectorAll('.cfgHit')) l.classList.remove('cfgHit');
    if (!w) { d.hidden = false; if (d._pre !== undefined) { d.open = d._pre; delete d._pre; } continue; }
    if (d._pre === undefined) d._pre = d.open;
    const hit = norm(textOf(d)).includes(w);
    d.hidden = !hit; if (hit) { d.open = true; n++; for (const l of d.querySelectorAll('label, .row2')) if (norm(textOf(l)).includes(w)) l.classList.add('cfgHit'); }
  }
  $('#cfgAdvHead').hidden = !!w;
  $('#cfgFindN').textContent = w ? (n ? `${n} 묶음` : '맞는 설정 없음') : '';
}
/* 화면 설정을 적용 (S.cfg = 결과에 쓰인 설정). 데이터 탭 칸은 [분석] 때만 — 바로 적용하는 칸은 scope 로 자기 영역만 (v0.70) */
function cfgFromUI(scope) { cfgSet(cfgReadUI(scope)); }
/* v0.70 (결정 9): 화면 값이 결과에 쓰인 값과 다른 것 — 설정 키(표시용 제외) · 열 지정(분석 때 S.anaMap 과 비교). 분석 전이면 null */
const MAP_CORE = ['map', 'tmap', 'units', 'extras', 'map2', 'mapv'];
function pendingChanges() {
  if (!S.ev) return null;
  const ui = cfgReadUI(), keys = Object.keys(ui).filter(k => !CMP_SKIP.includes(k) && JSON.stringify(ui[k]) !== JSON.stringify(S.cfg[k]));
  const core = m => JSON.stringify(MAP_CORE.map(k => (m || {})[k] || null));
  const map = !!(S.anaMap && S.files.length && core(mappingOf()) !== core(S.anaMap));
  for (const k of S.cfgPend || []) if (!keys.includes(k) && S.anaCfg && JSON.stringify(S.cfg[k]) !== JSON.stringify(S.anaCfg[k])) keys.push(k);     // v0.74.1: 바로 S.cfg 에 들어간 '다시 분석' 칸
  return keys.length || map ? { keys, map } : null;
}
const PEND_LABEL = { runways: '활주로 목록', redRule: '이중 계통 규칙', valOk: '유효 비트 값', resIcd: 'ICD 분해능 적용' };
function pendingTxt(p) {
  const L = [...p.keys.map(k => CFG_LABEL[k] || PEND_LABEL[k] || k), ...(p.map ? ['열 지정'] : [])];
  return `화면 설정이 분석 때와 다릅니다. 다시 분석해야 결과·기록에 들어갑니다 (${L.length}개: ${L.slice(0, 5).join(', ')}${L.length > 5 ? ' …' : ''})`;
}
function pendingWarn() { const p = pendingChanges(), m = $('#msg').textContent; if (p) msg((m ? m + ' · ' : '') + '⚠ 기록은 마지막 분석 기준: ' + pendingTxt(p)); }     // 기록 저장 · MATLAB 보내기 뒤 알림에 덧붙임
function pendingNote() { const el = $('#pendNote'); if (!el) return; const p = pendingChanges(); el.textContent = p ? '⚠ ' + pendingTxt(p) : ''; el.hidden = !p; }

/* ---------- 기체 프로파일: 기체(기종)마다 판정 기준·활주로·열 이름·조종방식 이름·칸 배치를 묶어 저장 ---------- */
/* 프로파일 저장 · 내보내기: 지금 화면 값 (v0.70: 읽기만 — S.cfg · S.map 은 안 바꿈) */
function currentProfile(name, bump = false) {
  return profileOf(name, Object.assign({}, S.cfg, cfgReadUI()), S.files.length ? mappingOf() : loadLS('fta.mapping', {}), bump);
}
/* 분석 기록의 profile (v0.70, 결정 2 · 5): 결과에 쓰인 설정 S.cfg + 표시용 설정(CMP_SKIP)만 지금 화면 값 · 열 지정은 분석 때 (S.anaMap) */
function recordProfile() {
  const ui = cfgReadUI(), cfg = Object.assign({}, S.cfg);
  for (const k of CMP_SKIP) if (k in ui) cfg[k] = ui[k];
  return profileOf(loadLS('fta.profileCur', '') || '(저장 안 한 설정)', cfg, S.anaMap || loadLS('fta.mapping', {}));
}
function profileOf(name, cfg0, mapping, bump = false) {
  const cfg = Object.assign({}, cfg0); delete cfg.enc;
  const prev = profiles()[name], rev = prev ? (Number.isInteger(prev.rev) ? prev.rev : 0) + (bump ? 1 : 0) || 1 : bump ? 1 : null;       // v0.51: 판 번호 (같은 이름으로 저장할 때마다 +1) → 분석 기록에 남음
  return { type: 'flight-test-analyzer-profile', name, rev, appVersion: APP_VERSION, saved: new Date().toISOString(),
    cfg, mapping, modeNames: S.modeNames, panels: S.panels, axes: S.axes, xTop: S.xTop, ovAxes: S.ovAxes, xyAxes: S.xyAxes, evtLay: S.evtLay, prAxes: S.prAxes };
}
function profiles() { return loadLS('fta.profiles', {}); }
function renderProfileUI() {
  const P = profiles(), cur = loadLS('fta.profileCur', '');
  $('#profSel').innerHTML = '<option value="">(선택)</option>' + Object.keys(P).sort().map(n => `<option${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  $('#profName').value = cur;
  $('#profInfo').textContent = cur && P[cur] ? `적용 중: ${cur}${Number.isInteger(P[cur].rev) ? ` 판 ${P[cur].rev}` : ''} (저장 ${P[cur].saved ? P[cur].saved.slice(0, 16).replace('T', ' ') : '-'})` : '';
}
async function applyProfile(p) {
  // 이전 '설정 파일'(mapping/cfg/modeNames)도 그대로 받음
  if (p.cfg) S.cfg = cleanCfg(Object.assign(migrateCfg(p.cfg), { enc: S.cfg.enc }));
  cfgSet();
  if (p.mapping) { saveLS('fta.mapping', p.mapping); S.res = null; }      // 열 분해능은 프로필 값으로 다시 읽음
  if (p.modeNames) { S.modeNames = p.modeNames; saveLS('fta.modeNames', S.modeNames); }
  const strObj = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).map(([k, v]) => [String(k), typeof v === 'number' ? v : String(v ?? '').replace(/[<>&"]/g, '').slice(0, 60)]));
  const lr = o => ({ L: (Array.isArray(o && o.L) ? o.L : []).map(String), R: (Array.isArray(o && o.R) ? o.R : []).map(String), ra: o && o.ra ? 1 : 0 });   // 축 칩 {L:[], R:[]}
  if (p.modeNames) p.modeNames = strObj(p.modeNames);
  if (p.panels && p.axes) { S.panels = strObj(p.panels); saveLS('fta.panels2', S.panels); }
  if (p.axes) { S.axes = strObj(p.axes); saveLS('fta.axes', S.axes); }
  if (p.xTop && XTOP_NAME[p.xTop] !== undefined) { S.xTop = p.xTop; saveLS('fta.xTop', S.xTop); }
  if (p.ovAxes) { S.ovAxes = lr(p.ovAxes); saveLS('fta.ovAxes', S.ovAxes); }
  if (p.xyAxes) { S.xyAxes = lr(p.xyAxes); saveLS('fta.xyAxes', S.xyAxes); }
  if (p.prAxes) { S.prAxes = lr(p.prAxes); saveLS('fta.prAxes', S.prAxes); }
  if (p.evtLay && typeof p.evtLay === 'object') { S.evtLay = Object.fromEntries(Object.entries(p.evtLay).filter(([, v]) => Array.isArray(v) && AX_LIST.includes(v[1]))
    .map(([k, v]) => [String(k), [Math.max(1, Math.min(16, Math.round(+v[0]) || 1)), v[1]]])); saveLS('fta.evtLay', S.evtLay); }
  if (p.name) saveLS('fta.profileCur', p.name);
  cfgToUI();
  if (S.files.length) {
    await Promise.all(S.files.map(parseFile));
    resetMapping(); for (const F of S.files) { F.tcol = ''; F.toff = 0; }
    for (const F of S.files) { const sv = p.mapping || {}; F.tcol = (sv.ftime || []).find(h => F.headers.includes(h)) || ''; F.toff = F.tcol && sv.foff && isFinite(sv.foff[F.tcol]) ? +sv.foff[F.tcol] : 0; }
    filesChanged(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다. 열 지정을 확인하고 분석하세요.`);
  } else msg(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다.`, 'ok');
}

/* ---------- 데이터 품질 점검 ---------- */
const LIMITS = { lat: [-90, 90], lon: [-180, 180], eas: [-20, 1500], gs: [-20, 1500], alt_msl: [-500, 20000], alt_wgs: [-500, 20000], radalt: [-5, 3000],
  wow_n: [0, 1], wow_l: [0, 1], wow_r: [0, 1], brake: [0, 1], cas: [-20, 1500], tas: [-20, 2500], mach: [-0.05, 5], aoa: [-90, 90], aos: [-90, 90],
  pitch: [-90, 90], roll: [-180, 180], hdg: [-180, 360], vs: [-200, 200], nz: [-10, 15], oat: [-90, 80] };
const CIRCULAR = new Set(['hdg', 'wdir', 'roll', 'lon', 'trk']);
function computeQuality() {
  const rows = [], g = S.grid, V = g.v, add = (item, sig, value, status, note = '') => rows.push({ item, sig, value, status, note });
  for (const [k, s] of Object.entries(S.sig)) {
    if (s.derived) continue;
    const T = s.t, Y = s.v, n = s.n, gapT = Math.max(5 * (s.mdt || 0), 0.5);
    let gaps = 0, gapSum = 0, longest = 0, longAt = NaN, jit = 0, normal = 0;
    for (let i = 1; i < n; i++) {
      const d = T[i] - T[i - 1];
      if (d > gapT && !(s.deduped && Y[i] === Y[i - 1])) { gaps++; gapSum += d; if (d > longest) { longest = d; longAt = T[i - 1]; } }
      else if (d > 0 && !s.deduped) { normal++; if (d < 0.5 * s.mdt || d > 1.5 * s.mdt) jit++; }
    }
    const lim = LIMITS[k]; let oor = 0, firstOor = NaN;
    if (lim) for (let i = 0; i < n; i++) if (Y[i] < lim[0] || Y[i] > lim[1]) { oor++; if (!isFinite(firstOor)) firstOor = T[i]; }
    // ICD 최소·최대 (ICD 단위 → 분석 단위로 바꿔 비교)
    let icdOor = 0, icdAt = NaN, icdMax = NaN, icdLim = null;
    const r0 = k.startsWith('x:') ? k.slice(2) : S.map[k], ie = r0 && typeof icdOfRef === 'function' ? icdOfRef(r0) : null;
    if (ie && isFinite(ie.lo) && isFinite(ie.hi) && ie.hi > ie.lo) {
      const fd = FIELD[k], iu = icdUnit(ie.u, ie);   // ICD 최소·최대는 ICD 단위 (없으면 CSV 단위와 같다고 봄)
      const cv = fd && fd.qty ? (iu && iu[0] === fd.qty && UNITS[fd.qty].list[iu[1]]) || (S.umap[k] && UNITS[fd.qty].list[S.umap[k]]) || [1, 0] : [1, 0];
      const a = ie.lo * cv[0] + cv[1], b = ie.hi * cv[0] + cv[1], lo = Math.min(a, b), hi = Math.max(a, b), tol = (hi - lo) * 1e-6;
      icdLim = [lo, hi, fd && fd.qty ? fd.unit : ie.u];
      for (let i = 0; i < n; i++) { const y = Y[i]; if (y < lo - tol || y > hi + tol) { icdOor++; if (!isFinite(icdAt)) icdAt = T[i]; if (!isFinite(icdMax) || Math.abs(y - (lo + hi) / 2) > Math.abs(icdMax - (lo + hi) / 2)) icdMax = y; } }
    }
    // 튐: 앞뒤로 크게 튀었다가 돌아오는 점 (차분의 상위 1% 크기의 10배 넘게)
    let spikes = 0, spikeAt = NaN;
    if (s.kind === 'cont' && n > 20) {
      // 방위·풍향·롤각·경도는 한 바퀴 도는 값: 359.9° → 0.1° 는 0.2° 차이 (튐 아님, v0.29)
      const dif = CIRCULAR.has(k) ? (p, q) => ((p - q + 540) % 360) - 180 : (p, q) => p - q;
      const st = Math.max(1, Math.floor(n / 20000)), ds = [];
      for (let i = 1; i < n; i += st) ds.push(Math.abs(dif(Y[i], Y[i - 1])));
      ds.sort((a, b) => a - b);
      const thr = 10 * (ds[Math.floor(ds.length * 0.99)] || ds[ds.length - 1] || 0);
      if (thr > 0) for (let i = 1; i < n - 1; i++) {
        const a = dif(Y[i], Y[i - 1]), b = dif(Y[i + 1], Y[i]);
        if (Math.abs(a) > thr && Math.abs(b) > thr && Math.sign(a) !== Math.sign(b)) { spikes++; if (!isFinite(spikeAt)) spikeAt = T[i]; }
      }
    }
    const missP = s.missT / Math.max(1, n + s.missT) * 100, jitP = normal ? jit / normal * 100 : 0;
    const issues = [];
    let st = '정상';
    const bump = lv => { if (lv === '경고' || (lv === '주의' && st === '정상')) st = lv; };
    if (missP > 5) { issues.push(`시간 칸 빔 ${f(missP, 1)}%`); bump('경고'); } else if (s.missT) { issues.push(`시간 칸 빔 ${s.missT}개`); bump('주의'); }
    if (oor) { issues.push(`범위 밖 ${oor}개 (${lim[0]}~${lim[1]}, 처음 ${fmtT(firstOor)})`); bump('경고'); }
    if (s.back) { issues.push(`시간 역순 ${s.back}곳 (정렬해서 사용)`); bump('경고'); }
    if (s.dup) { issues.push(`같은 시각 중복 ${s.dup}개`); bump('주의'); }
    if (gaps) { issues.push(`공백 ${gaps}곳, 합 ${f(gapSum, 1)} s, 최대 ${f(longest, 1)} s (${fmtT(longAt)})`); bump(longest > 5 ? '경고' : '주의'); }
    if (jitP > 10) { issues.push(`주기 흔들림 ${f(jitP, 0)}%`); bump('주의'); }
    if (spikes) { issues.push(`튐 ${spikes}개 (처음 ${fmtT(spikeAt)})`); bump('주의'); }
    if (icdOor) { issues.push(`ICD 범위 ${+icdLim[0].toPrecision(6)}~${+icdLim[1].toPrecision(6)}${icdLim[2] ? ' ' + icdLim[2] : ''} 밖 ${icdOor.toLocaleString()}개 (처음 ${fmtT(icdAt)}, 가장 먼 값 ${+icdMax.toPrecision(6)})`); bump('주의'); }
    add('신호', s.label, `${n.toLocaleString()}개 · ${f(s.hz, 2)} Hz`, st, issues.join(' / ') || '이상 없음');
  }
  // 교차 점검
  for (const e of [...S.ev.TO, ...S.ev.LD]) {
    const gp = e.type === 'to' ? gsGap(e.R, e.L) : gsGap(e.D, e.E);
    if (gp.filled || gp.lost) add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 활주 중 GS 공백`, gp.none ? 'GS 값 없음' : `직선 보간 ${f(gp.filled, 1)} s${gp.lost ? ` · 빠짐 ${f(gp.lost, 1)} s` : ''}`, gp.lost ? '경고' : '주의',
      gp.none ? '활주 동안 GS 가 하나도 없어 GS 적분 거리를 계산하지 못했습니다. 위경도 직선거리를 쓰세요.' : gp.lost ? `${S.cfg.gsBridge} 초보다 긴 공백은 거리에서 빠졌습니다. 위경도 직선거리와 비교하세요.` : `GS 가 끊긴 동안 앞뒤 값을 직선으로 이어 적분했습니다 (최대 ${S.cfg.gsBridge} 초).`);
    if (!isFinite(e.rollGS) || !isFinite(e.rollGeo) || e.rollGeo < 20) continue;
    const dp = (e.rollGS - e.rollGeo) / e.rollGeo * 100;
    add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 지상활주 거리`, `GS 적분 ${f(e.rollGS, 1)} m / 직선 ${f(e.rollGeo, 1)} m (${dp > 0 ? '+' : ''}${f(dp, 1)}%)`,
      Math.abs(dp) > 5 ? '주의' : '정상', Math.abs(dp) > 5 ? 'GS 단위·시간 보정·위치 잡음 또는 휘어진 활주를 확인하세요.' : 'GS 적분과 위치 변화가 맞음');
  }
  // v0.78.0 GNSS 품질 (gnss.js, 위성 수 · HDOP 열이 있을 때): 나쁜 구간이 이착륙 활주와 겹치면 경고 (위치로 본 거리 · 접지 위치에 영향)
  const GQ = gnssOn(dataOf());
  if (GQ) {
    const nv = (x, d) => isFinite(x) ? f(x, d) : '-', rolls = [...S.ev.TO.map(e => [e.R, e.L, `이륙 #${e.k}`]), ...S.ev.LD.map(e => [e.D, e.E, `착륙 #${e.k}`])];
    add('GNSS', '위성 수 · HDOP (자료 전체)', `위성 최소 ${nv(GQ.satMin, 0)} · HDOP 최대 ${nv(GQ.hdopMax, 1)} (평균 ${nv(GQ.hdopMean, 2)}) · 값 있는 칸 ${f(100 * GQ.cover, 0)}%`,
      GQ.segs.length ? '주의' : '정상', GQ.segs.length ? `나쁜 구간 ${GQ.segs.length}곳, 합 ${f(GQ.badDur, 1)} s (위성 < ${GQ.minSat} 또는 HDOP > ${GQ.maxHdop}, ${S.cfg.gnssMinDur} s 이상)` : `위성 ${GQ.minSat}개 이상 · HDOP ${GQ.maxHdop} 이하 유지`);
    for (const x of GQ.segs.slice(0, 30)) {
      const hit = rolls.filter(([a, b]) => isFinite(a) && isFinite(b) && x.s <= Math.max(a, b) && x.e >= Math.min(a, b)).map(r => r[2]);
      add('GNSS', `나쁜 구간 ${fmtT(x.t0)} ~ ${fmtT(x.t1)}`, `${f(x.dur, 1)} s · 위성 최소 ${nv(x.satMin, 0)} · HDOP 최대 ${nv(x.hdopMax, 1)}`, hit.length ? '경고' : '주의',
        hit.length ? `${hit.join(' · ')} 활주와 겹침: 위경도로 본 직선거리 · 접지 위치를 믿기 어렵습니다 (GS 적분 거리를 쓰세요). 위치 불확도는 HDOP 만큼 커집니다.` : '이 동안 위치 · 위경도로 계산한 값(경로 · 공역)을 조심하세요.');
    }
    if (GQ.segs.length > 30) add('GNSS', `나쁜 구간 나머지 ${GQ.segs.length - 30}곳`, '', '주의', '분석 기록 results.gnss 에 모두 있습니다.');
  }
  if (V.radalt && S.ev) {
    let onHigh = 0, airLow = 0;
    for (let i = 0; i < g.N; i++) {
      const r = V.radalt[i]; if (!isFinite(r)) continue;
      if (S.ev.st[i] === 1 && r > 5) onHigh++;
      if (S.ev.st[i] === 0 && r < 0.3 && isFinite(V.gs?.[i]) && V.gs[i] > 60) airLow++;
    }
    add('교차', 'WOW ↔ 레이더 고도', `지상인데 RA > 5 m: ${f(onHigh * g.dt, 1)} s · 공중인데 RA < 0.3 m: ${f(airLow * g.dt, 1)} s`,
      onHigh * g.dt > 2 || airLow * g.dt > 5 ? '주의' : '정상', onHigh * g.dt > 2 || airLow * g.dt > 5 ? 'WOW 값(접지=?)·레이더 고도 오프셋을 확인하세요.' : 'WOW와 레이더 고도가 맞음');
  }
  if (V.alt_msl && V.alt_wgs) {
    let n = 0, m = 0, m2 = 0;
    for (let i = 0; i < g.N; i += 5) { const d = V.alt_wgs[i] - V.alt_msl[i]; if (isFinite(d)) { n++; m += d; m2 += d * d; } }
    if (n) { m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m)); add('교차', '해발고도 ↔ WGS-84 고도', `차이 평균 ${f(m, 1)} m, 표준편차 ${f(sd, 1)} m`, sd > 30 ? '주의' : '정상', sd > 30 ? '두 고도의 차이가 크게 흔들립니다(기압고도 설정·GPS 품질 확인).' : '평균 차이는 지오이드 높이 등 고정 차이'); }
  }
  for (const [k, nm] of WHEELS) {
    const s = S.sig[k]; if (!s) continue;
    let tr = 0; for (let i = 1; i < s.n; i++) if (s.v[i] !== s.v[i - 1]) tr++;
    const exp = 2 * Math.max(1, S.ev.TO.length + S.ev.LD.length);
    add('교차', `WOW ${nm} 변화 횟수`, `${tr}회 (이착륙 ${S.ev.TO.length + S.ev.LD.length}회)`, tr > exp + 10 ? '주의' : '정상', tr > exp + 10 ? '센서 떨림이 많습니다. 유지시간(디바운스) 설정을 확인하세요.' : '');
  }
  if (S.modes && V.mode) {
    let miss = 0; for (let i = 0; i < g.N; i++) if (S.ev.st[i] === 0 && !isFinite(V.mode[i])) miss++;
    if (miss) add('교차', '비행 중 조종방식 기록 없음', `${f(miss * g.dt, 1)} s`, '주의', '조종방식 시간표 합계가 비행시간보다 짧아집니다.');
  }
  for (const r of airspaceCheck()) add('공역', r.a.name || '공역', r.tOut ? `벗어남 ${f(r.tOut, 1)} s (${r.segs}번)` : '벗어나지 않음', r.tOut ? '주의' : '정상',
    r.tOut ? [`처음 ${fmtT(r.firstOut)}`, r.maxLat ? `수평 최대 ${f(r.maxLat, 0)} m (${fmtT(r.maxLatT)})` : '', r.maxUp ? `상한 초과 최대 ${f(r.maxUp, 0)} m (${fmtT(r.maxUpT)})` : '', r.maxDn ? `하한 아래 최대 ${f(r.maxDn, 0)} m (${fmtT(r.maxDnT)})` : ''].filter(Boolean).join(' · ') : `비행 중 ${f(r.nAir * S.grid.dt, 0)} s 점검${r.alt ? (r.alt === 'alt_wgs' ? ' (WGS-84 타원체고로 비교: 해발과 수십 m 차이 가능)' : '') : ' (고도 없음: 수평만)'}`);
  for (const x of S.emptySig || []) add('신호', x, '값 0개', '경고', '이 열에서 숫자로 읽은 값이 없습니다(소수점 쉼표·글자·빈 칸?). 열 지정과 CSV 형식을 확인하세요.');
  for (const e of S.ev.LD) { const c = S.cfg;
    if (e.nzPk >= c.nzHard) add('교차', `착륙 #${e.k} 접지 하중`, `nz ${f(e.nzPk, 2)} g`, '주의', `접지 하중이 ${c.nzHard} g 이상입니다(하드랜딩 의심).`);
    if (e.bounce && e.bounce.maxAir > 1) add('교차', `착륙 #${e.k} 바운스`, `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중`, '주의', '1초 넘게 공중에 뜬 바운스입니다. WOW·레이더 고도로 실제 접지인지 확인하세요.');
    if (e.rollTrunc) add('교차', `착륙 #${e.k} 활주 끝`, '판정 못 함', '주의', `자료가 끝났거나 GS 가 없어 ${S.cfg.stopGs} km/h 아래로 내려간 때를 찾지 못했습니다. 착륙 지상활주 거리·시간은 실제보다 짧을 수 있습니다.`);
  }
  if (typeof redQuality === 'function') redQuality(add);
  if (typeof vbQuality === 'function') vbQuality(add);
  const warn = rows.filter(r => r.status === '경고').length, caution = rows.filter(r => r.status === '주의').length;
  S.quality = { rows, summary: { warn, caution, items: rows.length } };
}
function renderQuality() {
  const Q = S.quality; if (!Q) { $('#qualityBox').innerHTML = ''; return; }
  const col = { 정상: '#248a3d', 주의: '#c93400', 경고: '#d70015' };
  $('#qualityBox').innerHTML = `<p>경고 <b style="color:${col.경고}">${Q.summary.warn}</b> · 주의 <b style="color:${col.주의}">${Q.summary.caution}</b> · 점검 ${Q.summary.items}항목</p>
    <table><tr><th>구분</th><th>대상</th><th>값</th><th>판정</th><th>내용</th></tr>` +
    Q.rows.map(r => `<tr><td>${r.item}</td><td>${esc(r.sig)}</td><td>${esc(r.value)}</td><td style="color:${col[r.status]};font-weight:bold;white-space:nowrap">${r.status}</td><td>${esc(r.note)}</td></tr>`).join('') + '</table>' +
    '<p class="hint">기준: 시간 칸 빔 5% 초과·범위 밖 값·시간 역순·5 s 넘는 공백 = 경고 / 그 밖의 공백·같은 시각 중복·주기 흔들림 10% 초과·튐·교차 점검 불일치 = 주의.</p>';
}

/* ==================== 이중 계통 · 유효 비트 표 (v0.74.1, redund.js · validity.js 에서 옮김 — 두 파일은 계산만 남아 단위 시험 vm 에 들어감) ==================== */
/* 자료 탭 "이중 계통" 칸 */
function renderRed() {
  const box = $('#redBox'); if (!box) return;
  const P = S.files.length ? redPairs() : {}, keys = FIELDS.filter(fd => S.map[fd.key] && unref(S.map[fd.key]) && (P[fd.key] || chanOf(unref(S.map[fd.key]).h) || (S.red2 && S.red2[fd.key])));
  if (!keys.length) { box.innerHTML = '<div class="hint">계통 번호가 붙은 열(ADS1·ADS2, EGI 1·EGI 2, IAS#1·IAS#2 …)이 없습니다. 짝이 있으면 여기 나옵니다.</div>'; return; }
  const name = r => { const u = unref(r); return u ? (S.files.filter(isRep).length > 1 ? `${groupName(u.F)}: ` : '') + u.h : ''; };
  const fams = [...new Set(Object.values(P).map(x => x.fam))];
  const rows = keys.map(fd => { const x = P[fd.key], cur = S.red2 && S.red2[fd.key];
    return `<tr><td>${esc(fd.label)}</td><td>${x ? esc(name(x.r1)) : esc(name(S.map[fd.key]))}</td><td><select data-red2="${fd.key}"><option value="">${x && x.auto ? '(자동) ' + esc(name(x.r2)) : '(자동: 짝 없음)'}</option><option value="none"${cur === 'none' ? ' selected' : ''}>(이중 계통 아님)</option>${headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td><td>${x ? esc(x.fam) : '-'}</td>
      <td class="muted">${S.red && S.red[fd.key] ? esc(S.red[fd.key].segs.every(g => g.ch === 1) ? '#1 만' : S.red[fd.key].segs.every(g => g.ch === 2) ? '#2 만' : `전환 ${S.red[fd.key].sw.length}회`) : ''}</td></tr>`; }).join('');
  const famRows = fams.map(fam => { const R = redRule(fam), sel = redSelRef(fam);
    return `<tr><td><b>${esc(fam)}</b></td><td><select data-redmode="${esc(fam)}">${[['auto', '자동 (선택 신호 → 없으면 #1 우선, 끊기면 #2)'], ['1', '#1 만'], ['2', '#2 만'], ['sw', '시각으로 바꿈']].map(([v, n]) => `<option value="${v}"${R.mode === v ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><select data-redsel="${esc(fam)}"><option value="">${sel && !R.sel ? '(자동) ' + esc(name(sel)) : '(없음)'}</option>${headerOptions(R.sel ? findRef(R.sel) : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td>
      <td><input type="text" data-redsw="${esc(fam)}" value="${esc(R.sw)}" placeholder="1, 09:15:30=2, 09:40:00=1" style="width:220px"${R.mode === 'sw' ? '' : ' disabled'}></td></tr>`; }).join('');
  box.innerHTML = `<table><tr><th>항목</th><th>#1 열</th><th>#2 열</th><th>묶음</th><th>지난 분석</th></tr>${rows}</table>
    ${fams.length ? `<table style="margin-top:6px"><tr><th>묶음</th><th>사용 계통</th><th>선택 신호 열 (값 1/2, 0/1)</th><th>시각 지정 (처음 계통, 시각=계통 …)</th></tr>${famRows}</table>` : ''}
    <div class="hint">계산·판정에는 시간마다 고른 계통의 값을 씁니다. 두 계통 원본은 "… #1" "… #2" 신호로 그래프에서 같이 볼 수 있고, 품질 탭에 계통 간 차이·전환 시각이 나옵니다. 바꾼 뒤 [분석].</div>`;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.red2 !== undefined) { S.red2 = S.red2 || {}; if (t.value) S.red2[t.dataset.red2] = t.value; else delete S.red2[t.dataset.red2]; if (S.files.length) saveMapping(); renderRed(); return; }
  if (t.dataset.redmode !== undefined) { setRedRule(t.dataset.redmode, 'mode', t.value); renderRed(); return; }
  if (t.dataset.redsel !== undefined) { const u = unref(t.value); setRedRule(t.dataset.redsel, 'sel', u ? u.h : ''); renderRed(); return; }
  if (t.dataset.redsw !== undefined) { setRedRule(t.dataset.redsw, 'sw', t.value); }
});
/* 자료 탭 "유효 비트 · 값 고정" 칸 */
function renderVb() {
  const box = $('#vbBox'); if (!box) return;
  if (!S.files.length) { box.innerHTML = ''; return; }
  const name = r => { const u = unref(r); return u ? (S.files.filter(isRep).length > 1 ? `${groupName(u.F)}: ` : '') + u.h : ''; };
  const P = typeof redPairs === 'function' ? redPairs() : {}, items = [];
  for (const fd of FIELDS) {
    const r = S.map[fd.key]; if (!r || !unref(r)) continue;
    items.push([fd.key, r]);
    if (P[fd.key]) items.push([`c${S.map[fd.key] === P[fd.key].r1 ? 2 : 1}:${fd.key}`, S.map[fd.key] === P[fd.key].r1 ? P[fd.key].r2 : P[fd.key].r1]);
  }
  const rows = [], rest = [];
  for (const [key, r] of items) {
    const cur = (S.val2 || {})[key], auto = vbFind(r), vr = cur && cur !== 'none' ? cur : cur === 'none' ? '' : auto;
    if (!vr && cur !== 'none') { rest.push([key, r]); continue; }
    const vu = vr && unref(vr), last = S.vb && S.vb[key];
    rows.push(`<tr><td>${esc(vbLab(key))}</td><td>${esc(name(r))}</td><td><select data-vb2="${esc(key)}"><option value="">${auto ? '(자동) ' + esc(name(auto)) : '(자동: 없음)'}</option><option value="none"${cur === 'none' ? ' selected' : ''}>(유효 비트 안 씀)</option>${headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td>
      <td>${vu ? `<input type="text" data-vbok="${esc(vu.h)}" value="${esc(vbOkTxt(vu.h))}" style="width:60px">` : '-'}</td>
      <td class="muted">${last ? esc(last.flip ? '적용 안 함 (거의 모두 무효)' : last.segs.length ? `무효 ${fmtDur(last.sec)}` : '모두 유효') : ''}</td></tr>`);
  }
  const add = rest.length ? `<div style="margin-top:6px">다른 항목에 지정: <select id="vbAddKey">${rest.map(([k]) => `<option value="${esc(k)}">${esc(vbLab(k))}</option>`).join('')}</select>
    <select id="vbAddCol">${headerOptions('', '(유효 비트 열 고르기)')}</select></div>` : '';
  box.innerHTML = (rows.length ? `<table><tr><th>항목</th><th>신호 열</th><th>유효 비트 열</th><th>유효 값</th><th>지난 분석</th></tr>${rows.join('')}</table>`
    : '<div class="hint">VALID · VLD · SSM · FLAG · STATUS · 유효 같은 낱말이 든 열이 신호 열과 짝으로 보이지 않습니다 (예: ADS1_EAS ↔ ADS1_EAS_VALID 또는 ADS1_VALID).</div>') + add;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t || !t.dataset) return;
  if (t.dataset.vb2 !== undefined) { S.val2 = S.val2 || {}; if (t.value) S.val2[t.dataset.vb2] = t.value; else delete S.val2[t.dataset.vb2]; if (S.files.length) saveMapping(); renderVb(); return; }
  if (t.dataset.vbok !== undefined) { setVbOk(t.dataset.vbok, t.value); return; }
  if (t.id === 'vbAddCol' && t.value) { S.val2 = S.val2 || {}; S.val2[$('#vbAddKey').value] = t.value; saveMapping(); renderVb(); }
});
