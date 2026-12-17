'use strict';
/* 열 지정 화면 · 기체 프로필 · 자료 품질 점검 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 매핑 UI (여러 파일) ----------
 * 열 참조 = "파일번호::열이름". 저장은 열 이름으로만 해서, 파일 이름이 시험마다 달라도 같은 열 이름이면 다시 찾음 */
/* 열 참조 · 묶음 · 저장(ref · unref · isRep · groupName · saveMapping)은 mapstate.js (v0.68, 검토 K) */
/* 0.92.3: 열이 많으면(대표 파일 열 합계 > MAP_LITE) 선택 상자에 모든 열을 넣지 않고 (없음) · 지금 열 · '열 찾기…' 만 넣음.
 * '열 찾기…' 를 고르면 검색 칸이 열리고 맞는 열을 앞에서부터 MAP_PICK_N 개 보여 줌. 고른 값은 같은 선택 상자에 넣고 change 를 보내므로 읽는 쪽은 그대로 */
const MAP_LITE = 1500, MAP_PICK_N = 60;
const mapLite = () => S.files.reduce((a, F) => a + (isRep(F) ? F.headers.length : 0), 0) > MAP_LITE;
const PICK = '__pick';
function pickOpt(n) { return `<option value="${PICK}">열 찾기 (${n.toLocaleString()}개 중)…</option>`; }
function headerOptions(sel, noneLabel = '(없음)', onlyFi = -1) {
  const multi = S.files.filter(isRep).length > 1;
  if (mapLite()) {
    const u = sel && unref(sel), n = onlyFi >= 0 ? (S.files[onlyFi] ? S.files[onlyFi].headers.length : 0) : S.files.reduce((a, F) => a + (isRep(F) ? F.headers.length : 0), 0);
    return `<option value="">${noneLabel}</option>` + (u ? `<option value="${esc(sel)}" selected>${multi && onlyFi < 0 ? esc(groupName(u.F)) + ': ' : ''}${esc(u.h)}</option>` : '') + (n ? pickOpt(n).replace(PICK, PICK + ':' + onlyFi) : '');
  }
  return `<option value="">${noneLabel}</option>` + S.files.map((F, fi) => {
    if ((onlyFi >= 0 && fi !== onlyFi) || (onlyFi < 0 && !isRep(F))) return '';
    const opts = F.headers.map(h => { const r = ref(fi, h); return `<option value="${esc(r)}"${r === sel ? ' selected' : ''}>${esc(h)}</option>`; }).join('');
    return multi ? `<optgroup label="${esc(groupName(F))}">${opts}</optgroup>` : opts;
  }).join('');
}
/* 파일 표 '기본 시간 열' (값 = 열 이름) */
function ftimeOptions(F, fi) {
  if (!mapLite()) return `<option value="">(지정)</option>${F.headers.map(h => `<option${h === F.tcol ? ' selected' : ''}>${esc(h)}</option>`).join('')}`;
  return `<option value="">(지정)</option>${F.tcol ? `<option selected>${esc(F.tcol)}</option>` : ''}${pickOpt(F.headers.length).replace(PICK, PICK + ':' + fi + ':h')}`;
}
/* 열 찾기 칸: 후보 [값, 보이는 글, 찾을 글] */
function pickCands(scope) {
  const [fi0, kind] = scope.split(':').slice(1), only = +fi0, multi = S.files.filter(isRep).length > 1, out = [];
  for (const [fi, F] of S.files.entries()) {
    if (only >= 0 ? fi !== only : !isRep(F)) continue;
    const g = multi && only < 0 ? groupName(F) + ': ' : '';
    for (const h of F.headers) { const ds = icdDescLabel(h); out.push([kind === 'h' ? h : ref(fi, h), g + h, ds, (g + h + ' ' + ds).toLowerCase()]); }
  }
  return out;
}
function pickClose() { const P = $('#colPick'); if (P) P.remove(); }
function pickOpen(sel, scope, prev) {
  pickClose();
  const C = pickCands(scope), P = document.createElement('div');
  P.id = 'colPick'; P.className = 'colpick'; P.setAttribute('role', 'dialog'); P.setAttribute('aria-label', '열 찾기');
  P.innerHTML = `<input type="search" placeholder="열 이름 · ICD 설명으로 찾기 (빈칸으로 나눠 여러 낱말)" aria-label="열 찾기"><div class="hint" data-n></div><div class="colpick-list" role="listbox"></div>`;
  document.body.appendChild(P);
  const r = sel.getBoundingClientRect(), inp = P.querySelector('input'), L = P.querySelector('.colpick-list');
  P.style.left = Math.max(4, Math.min(r.left, innerWidth - 460)) + 'px';
  P.style.top = (r.bottom + 300 > innerHeight ? Math.max(4, r.top - 304) : r.bottom + 2) + 'px';
  let hits = [];
  const draw = () => {
    const w = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    hits = []; let n = 0;
    for (const c of C) if (w.every(x => c[3].includes(x))) { n++; if (hits.length < MAP_PICK_N) hits.push(c); }
    P.querySelector('[data-n]').textContent = n > hits.length ? `${n.toLocaleString()}개 중 앞 ${hits.length}개. 낱말을 더 넣으세요.` : `${n.toLocaleString()}개`;
    L.innerHTML = hits.map((c, i) => `<button type="button" role="option" data-i="${i}">${esc(c[1])}${c[2] ? ` <span class="hint">${esc(c[2])}</span>` : ''}</button>`).join('') || '<span class="muted">맞는 열이 없습니다</span>';
  };
  const choose = c => {
    pickClose();
    const keep = [...sel.options].filter(o => !o.value || o.value.startsWith(PICK));
    sel.innerHTML = '';
    sel.append(keep[0], new Option(c[1], c[0], true, true), ...keep.slice(1));
    sel.value = c[0];
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    sel.focus();
  };
  sel.value = prev;
  inp.addEventListener('input', draw);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { pickClose(); sel.focus(); }
    else if (e.key === 'Enter' && hits[0]) { e.preventDefault(); choose(hits[0]); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const b = L.querySelector('button'); if (b) b.focus(); }
  });
  L.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) choose(hits[+b.dataset.i]); });
  L.addEventListener('keydown', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (e.key === 'ArrowDown' && b.nextElementSibling) { e.preventDefault(); b.nextElementSibling.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (b.previousElementSibling || inp).focus(); }
    else if (e.key === 'Escape') { pickClose(); sel.focus(); }
  });
  draw(); inp.focus();
}
/* '열 찾기…' 를 고르면 다른 change 처리보다 먼저 가로채 검색 칸을 엶 (값은 고르기 전으로 되돌림) */
window.addEventListener('change', e => {
  const t = e.target;
  if (!t || t.tagName !== 'SELECT' || !String(t.value).startsWith(PICK)) return;
  e.stopImmediatePropagation();
  const d = [...t.options].find(o => o.defaultSelected && !o.value.startsWith(PICK));
  pickOpen(t, t.value, d ? d.value : '');
}, true);
document.addEventListener('mousedown', e => { const P = $('#colPick'); if (P && !P.contains(e.target)) pickClose(); });
function guessTimeCol(hs) {       // UTC > TIME(그대로) > 그 밖의 시간 열 > GPS·TOW·WEEK (GPS 주 초는 날짜·윤초가 달라 기본으로는 안 고름)
  const sc = h => /utc/i.test(h) ? 4 : /^\W*time\W*$/i.test(h) ? 3 : /gps|tow|week|egi|ins/i.test(h) ? 1 : 2;
  let best = '', bs = 0;
  for (const h of hs) if (GUESS.time.some(re => re.test(h)) && !/week/i.test(h) && sc(h) > bs) { bs = sc(h); best = h; }
  return best;
}
// guessMapping · fuelToFus 는 mapstate.js (0.90.9, 열 지정 상태를 바꾸는 곳 한 파일. 기술 부채 §37 항목 5)
function renderFiles() {
  renderFlow();
  document.body.classList.toggle('noFiles', !S.files.length);      // 0.80: 파일 없으면 끌어 놓기 칸만 (설정은 '분석 설정 먼저 보기')
  $('#fileTable').innerHTML = S.files.length ? `<tr><th>파일</th><th>묶음</th><th class="num">크기</th><th class="num">행</th><th class="num">열</th><th>기본 시간 열</th><th>시각 보정(초)</th><th>시간 범위</th><th></th></tr>` +
    S.files.map((F, fi) => `<tr><td class="fname" title="${esc(F.name)}">${esc(F.name)}</td><td>${members(F).length > 1 ? `<b>${String.fromCharCode(65 + S.files.filter(G => isRep(G) && members(G).length > 1).indexOf(members(F)[0]))}</b>${
        isRep(F) ? '' : ' <span class="muted">(이어 붙임)</span>'}` : ''}</td><td class="num">${fmtSize(F.blob.size)}</td>
      <td class="num">${F.rowCount !== null ? F.rowCount.toLocaleString() : '약 ' + F.rowsEst.toLocaleString()}</td><td class="num">${F.headers.length}</td>
      <td><select data-ftime="${fi}"${isRep(F) ? '' : ' disabled title="묶음 첫 파일의 열 지정을 따릅니다"'}>${ftimeOptions(F, fi)}</select></td>
      <td><input type="number" step="0.001" data-foff="${fi}" value="${F.toff || 0}"${F.toff ? ` style="border-color:var(--warn)" title="${F.toffMem ? '이전 자료에서 같은 시간 열 이름으로 기억한 보정값입니다. 이 파일에 맞는지 확인하세요.' : '시각 보정'}"` : ''}>${
          F.toffMem && F.toff ? '<div class="hint" style="color:var(--warn)">기억된 값</div>' : ''}${
          (S.tzHint || {})[fi] ? `<div class="hint" style="color:var(--warn)">시간대 차이로 보임 <button class="btn sub" data-ftz="${fi}" title="이 파일(묶음)의 시각 보정에 ${tzTxt(S.tzHint[fi])}을 더하고 다시 분석">${tzTxt(S.tzHint[fi])} 적용</button></div>` : ''}</td>
      <td class="muted">${F.range ? `${fmtT(F.range[0])}~${fmtT(F.range[1])} (${fmtDur(F.range[1] - F.range[0])})` : ''}</td>
      <td><button class="btn sub" data-fdel="${fi}" title="이 파일을 목록에서 제거">제거</button></td></tr>`).join('')
    : `<tr><td style="border:0"><div class="drop"><div class="big">✈</div><h3>비행시험 CSV · Excel 파일을 여기에 끌어다 놓으세요</h3>
      <div>또는 위 <b>열기</b>(Ctrl+O)로 고르세요. 여러 파일을 한 번에 골라도 되고, 시간대별로 나뉜 파일은 자동으로 이어 붙입니다. CSV 와 Excel(.xls · .xlsx)을 섞어도 되고, Excel 은 시트마다 파일 하나처럼 읽습니다.</div>
      <div style="margin-top:12px"><button class="btn" onclick="$('#file').click()">CSV · Excel 파일 열기</button> <button class="btn sub" onclick="$('#btnSample').click()">샘플 자료로 먼저 써 보기</button></div>
      <div style="margin-top:8px"><button class="btn sub" id="btnCfgFirst" onclick="showTab('cfg')">분석 설정 먼저 보기 (프로파일 · 활주로 · 판정 기준)</button></div>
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
    const why = gsSum ? '<span class="conf" style="background:#007aff" title="아래 북·동 성분으로 GS = √(N² + E²) 계산">합성</span>' : S.map[fd.key] && g
        ? (g.conf === '높음' ? `<span class="conf ok" title="${esc((g.why || []).join(' · '))}">${g.conf}</span>`
        : `<span class="conf" style="background:${confCol[g.conf] || '#8e8e93'}" title="${esc((g.why || []).join(' · '))}">${g.conf}</span>`)
        : (S.map[fd.key] ? '<span class="conf" style="background:#8e8e93">직접</span>' : '<span class="hint">못 찾음</span>');
    const need = { lat: 1, lon: 1, gs: !(S.map.gs_n && S.map.gs_e), alt_msl: !S.map.alt_wgs }[fd.key];       // 없으면 결과가 안 나오는 것만 빨갛게
    const spare = (fd.key === 'gs_n' || fd.key === 'gs_e') && S.map.gs;                                   // GS 가 있으면 북·동 성분은 안 써도 됨
    const cls = S.map[fd.key] || gsSum ? '' : need ? 'miss' : fd.group === 'core' && !spare ? 'muted' : 'opt';
    return `<tr class="${cls}"><td>${fd.label}${fd.unit ? ` <span class="muted">[${fd.unit}]</span>` : ''}</td>
      <td><select data-map="${fd.key}">${headerOptions(S.map[fd.key])}</select></td>
      <td>${units}</td><td class="rescol">${resCell(fd.key)}</td><td>${why}</td><td class="tcol"><select data-tmap="${fd.key}">${tmapOptions(fd.key)}</select></td><td class="muted">${info}</td></tr>`;
  };
  const nExtra = FIELDS.filter(fd => fd.group === 'extra' && S.map[fd.key]).length;
  $('#stanagNote').innerHTML = S.stanag
      ? '<b>STANAG 4586 형식으로 보입니다.</b> 필드 이름·ID로 판단하고, 단위 표시가 없으면 STANAG 단위(각도·위경도 rad, 속도 m/s, 고도 m, 외기온도 K)로 보고 바꿉니다. W_Speed·Z 가속도는 +아래라 부호를 바꾸고, GS 는 북·동 성분(U_Ground·V_Ground 등)으로 합성합니다. 비행조종방식은 #106 값 이름(Waypoint·Loiter·Autopilot·Autoland·Launch 등)을 기본으로 씁니다. <b>WOW 는 STANAG 에 없으니</b> 기체 고유 열을 지정하세요.'
      : '';
  if (typeof ICD !== 'undefined' && ICD.dict && S.files.length) {
    const m = icdMatchStats();
    $('#stanagNote').innerHTML += `<div><b>ICD 사전 사용</b> (${esc(ICD.dict.files.map(x => x.name).join(', ') || '가져온 사전')}): CSV 열 ${m.tot}개 중 ${m.hit}개를 ICD에서 찾아 설명·단위로 판단했습니다. 단위는 ICD 단위를 따릅니다(열 이름에 괄호 단위가 있으면 그것이 먼저). 자세한 것은 왼쪽 <b>ICD 사전</b>.</div>`;
  }
  $('#mapTable').innerHTML = `<tr><th>항목</th><th>열${S.files.length > 1 ? ' (파일: 열)' : ''}</th><th>단위</th><th title="값 × 분해능 (원시 카운트일 때, 비우면 그대로)">분해능</th><th>판단</th><th class="tcol">시간 열</th><th>샘플 · 주기</th></tr>` +
    FIELDS.filter(fd => fd.group === 'core').map(row).join('') +
    `<tr><th colspan="7">추가 비행 파라미터 <span class="hint">(받음각·자세·하중계수·엔진 등 ${nExtra}개 찾음, 그래프·X-Y·보고서에 씀)</span></th></tr>` +
    FIELDS.filter(fd => fd.group === 'extra').map(row).join('') +
    `<tr><th colspan="7">명령 (지상 → 비행체) <span class="hint">(고도 · 속도 · 방위 · 자세 · 추력 · 조종면 명령 ${FIELDS.filter(fd => fd.group === 'cmd' && S.map[fd.key]).length}개 찾음. 시간 그래프에서 응답 신호와 같은 칸에 그려짐, 보기 '명령 · 응답')</span></th></tr>` +
    FIELDS.filter(fd => fd.group === 'cmd').map(row).join('');
  mapView();
  renderReady();
  renderExtraList();
  renderPreview();
  renderRed();
  renderVb();
  renderResList();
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
const EXTRA_N = 400;
function renderExtraList() {
  const q = $('#extraFilter').value.trim().toLowerCase(), multi = S.files.filter(isRep).length > 1;
  const items = [];
  const byRef = new Map(FIELDS.filter(fd => S.map[fd.key]).map(fd => [S.map[fd.key], fd]));
  let more = 0;      // 0.92.3: 열이 많으면 앞 EXTRA_N 개만 그림 (찾기 칸으로 좁힘)
  for (const [fi, F] of S.files.entries()) {
    if (!isRep(F)) continue;
    for (const h of F.headers) {
      const ds = icdDescLabel(h);
      if (q && !h.toLowerCase().includes(q) && !ds.toLowerCase().includes(q)) continue;
      const r = ref(fi, h);
      if (items.length >= EXTRA_N && !S.extras.includes(r)) { more++; continue; }      // 켠 열은 늘 보임
      const asg = byRef.get(r);
      if (asg) { items.push(`<label class="chk muted"><input type="checkbox" disabled> ${multi ? `${esc(groupName(F))}: ` : ''}${esc(h)} → ${esc(asg.label)}</label>`); continue; }
      items.push(`<label class="chk"><input type="checkbox" data-extra="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> ${multi ? `<span class="muted">${esc(groupName(F))}:</span> ` : ''}${esc(h)}${ds ? ` <span class="hint">${esc(ds)}</span>` : ''}</label>`);
    }
  }
  $('#extraList').innerHTML = (items.join('') || '<span class="muted">없음</span>') + (more ? `<div class="hint">앞 ${EXTRA_N}개만 보입니다. 나머지 ${more.toLocaleString()}개는 위 찾기 칸에 열 이름을 넣어 좁히세요.</div>` : '');
}
function readMapping() {
  mapFromUi([...$$('[data-map]')].map(s => [s.dataset.map, s.value]), [...$$('[data-tmap]')].map(s => [s.dataset.tmap, s.value]), [...$$('[data-unit]')].map(s => [s.dataset.unit, s.value]));
  for (const s of $$('[data-ftime]')) fileTimeCol(+s.dataset.ftime, s.value);
  for (const s of $$('[data-foff]')) fileTimeOff(+s.dataset.foff, parseFloat(s.value) || 0);
  saveMapping();
}
function cfgToUI() {
  for (const el of $$('[data-cfg]')) {
    const v = S.cfg[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = el.dataset.cfgx ? +(+v / +el.dataset.cfgx).toFixed(3) : v;      // cfgx: 화면 값 × cfgx = 저장 값 (0.92.4 바람 제한치 m/s 입력, 저장 km/h)
  }
  $('#enc').value = S.cfg.enc;
  renderRunwayUI();
  renderProfileUI();
  windUnitLabels();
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
    else if (typeof DEF_CFG[k] === 'number') c[k] = el.dataset.cfgx ? +((parseFloat(el.value) || 0) * +el.dataset.cfgx).toFixed(4) : parseFloat(el.value) || 0;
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
/* 설정 통째 바꾸기 (샘플 전으로 되돌림 · 프로필 적용) · 칸 하나 그대로 넣기 (cleanCfg · 저장 없이, 화면에서 읽은 목록 등). 0.94.5: S.cfg 는 이 파일만 바꿈 */
function cfgReplace(c) { S.cfg = cleanCfg(Object.assign(c, { enc: S.cfg.enc })); return S.cfg; }
function cfgPut(k, v) { S.cfg[k] = v; return v; }
function cfgPendClear() { S.cfgPend = new Set(); }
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
  for (const g of box.querySelectorAll('.cfgGrp')) g.hidden = !!w && !g.querySelector('details.fs:not([hidden])');     // 0.92.7: 맞는 묶음이 없는 무리는 숨김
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
  $('#profInfo').textContent = cur && P[cur] ? `적용 중: ${cur}${Number.isInteger(P[cur].rev) ? ` 판 ${P[cur].rev}` : ''} (저장 ${P[cur].saved ? ofcDate(P[cur].saved, true) : '-'})` : '';
}
async function applyProfile(p) {
  // 이전 '설정 파일'(mapping/cfg/modeNames)도 그대로 받음
  if (p.cfg) cfgReplace(migrateCfg(p.cfg));
  cfgSet();
  if (p.mapping) { saveLS('fta.mapping', p.mapping); resReset(); }      // 열 분해능은 프로필 값으로 다시 읽음
  if (p.modeNames) viewSet('modeNames', p.modeNames);
  const strObj = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).map(([k, v]) => [String(k), typeof v === 'number' ? v : String(v ?? '').replace(/[<>&"]/g, '').slice(0, 60)]));
  const lr = o => ({ L: (Array.isArray(o && o.L) ? o.L : []).map(String), R: (Array.isArray(o && o.R) ? o.R : []).map(String), ra: o && o.ra ? 1 : 0 });   // 축 칩 {L:[], R:[]}
  if (p.modeNames) p.modeNames = strObj(p.modeNames);
  if (p.panels && p.axes) viewSet('panels', strObj(p.panels));
  if (p.axes) viewSet('axes', strObj(p.axes));
  if (p.xTop && XTOP_NAME[p.xTop] !== undefined) viewSet('xTop', p.xTop);
  if (p.ovAxes) viewSet('ovAxes', lr(p.ovAxes));
  if (p.xyAxes) xyAxesSet(lr(p.xyAxes));
  if (p.prAxes) viewSet('prAxes', lr(p.prAxes));
  if (p.evtLay && typeof p.evtLay === 'object') viewSet('evtLay', Object.fromEntries(Object.entries(p.evtLay).filter(([, v]) => Array.isArray(v) && AX_LIST.includes(v[1]))
    .map(([k, v]) => [String(k), [Math.max(1, Math.min(PANEL_MAX, Math.round(+v[0]) || 1)), v[1]]])));
  if (p.name) saveLS('fta.profileCur', p.name);
  cfgToUI();
  if (S.files.length) {
    await Promise.all(S.files.map(parseFile));
    resetMapping();
    S.files.forEach((F, i) => { const sv = p.mapping || {}, tc = (sv.ftime || []).find(h => F.headers.includes(h)) || ''; fileTimeCol(i, tc); fileTimeOff(i, tc && sv.foff && isFinite(sv.foff[tc]) ? +sv.foff[tc] : 0, false); });
    filesChanged(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다. 열 지정을 확인하고 분석하세요.`);
  } else msg(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다.`, 'ok');
}

/* ---------- 데이터 품질 점검 ---------- */
/* 품질 점검 (화면 쪽, v0.82.6): S 로 자료 D 를 만들어 quality.js qualityOn 을 부름 */
function qualityIcdLim(k) {      // ICD 최소 · 최대 (ICD 단위 → 분석 단위로 바꿔 비교)
  const r0 = k.startsWith('x:') ? k.slice(2) : S.map[k], ie = r0 ? icdOfRef(r0) : null;
  if (!(ie && isFinite(ie.lo) && isFinite(ie.hi) && ie.hi > ie.lo)) return null;
  const fd = FIELD[k], iu = icdUnit(ie.u, ie);   // ICD 최소·최대는 ICD 단위 (없으면 CSV 단위와 같다고 봄)
  const cv = fd && fd.qty ? (iu && iu[0] === fd.qty && UNITS[fd.qty].list[iu[1]]) || (S.umap[k] && UNITS[fd.qty].list[S.umap[k]]) || [1, 0] : [1, 0];
  const a = ie.lo * cv[0] + cv[1], b = ie.hi * cv[0] + cv[1];
  return [Math.min(a, b), Math.max(a, b), fd && fd.qty ? fd.unit : ie.u];
}
function qualityData() {
  return Object.assign(dataOf(), { ev: S.ev, modes: S.modes, emptySig: S.emptySig, sigNote: S.sigNote || [], raCut: S.raCut, fmt: fmtT, icdLim: qualityIcdLim, airspace: airspaceCheck,
    extra: [redQuality, vbQuality] });
}
function computeQuality() { S.quality = qualityOn(qualityData()); }
// 0.90.1: 시각 있는 품질 항목 → 그 구간 시간 그래프 단추 (tab-ts.js goTsRange)
const qGoBtn = (g, nm = '') => g ? ` <button type="button" class="small" data-tsgo="${esc([g.t0, g.t1].join(':'))}:${esc(g.keys.join(','))}" title="눌러서 그 구간 그래프 보기"
  aria-label="${esc(nm)} 그래프 보기">그래프</button>` : '';
function renderQuality() {
  const Q = S.quality; if (!Q) { $('#qualityBox').innerHTML = ''; return; }
  const col = { 정상: '#248a3d', 주의: '#c93400', 경고: '#d70015' };
  $('#qualityBox').innerHTML = `<p>경고 <b style="color:${col.경고}">${Q.summary.warn}</b> · 주의 <b style="color:${col.주의}">${Q.summary.caution}</b> · 점검 ${Q.summary.items}항목</p>
    <table><tr><th>구분</th><th>대상</th><th>값</th><th>판정</th><th>내용</th></tr>` +
    Q.rows.map(r => `<tr><td>${r.item}</td><td>${esc(r.sig)}</td><td>${esc(r.value)}</td><td style="color:${col[r.status]};font-weight:bold;white-space:nowrap">${r.status}</td><td>${esc(r.note)}${qGoBtn(r.go, r.sig)}</td></tr>`).join('') + '</table>' +
    '<p class="hint">기준: 시간 칸 빔 5% 초과·범위 밖 값·시간 역순·5 s 넘는 공백 = 경고 / 그 밖의 공백·같은 시각 중복·주기 흔들림 10% 초과·튐·교차 점검 불일치 = 주의.</p>';
  $('#qualityBox').onclick = ev => { const b = ev.target.closest('[data-tsgo]'); if (!b) return; const [a, z, k] = b.dataset.tsgo.split(':'); goTsRange(+a, +z, k ? k.split(',') : []); };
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
    return `<tr><td>${esc(fd.label)}</td><td>${x ? esc(name(x.r1)) : esc(name(S.map[fd.key]))}</td><td><select data-red2="${fd.key}"><option value="">${x && x.auto ? '(자동) ' + esc(name(x.r2)) : '(자동: 짝 없음)'}</option><option value="none"${
        cur === 'none' ? ' selected' : ''}>(이중 계통 아님)</option>${headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td><td>${x ? esc(x.fam) : '-'}</td>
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
  if (t.dataset.red2 !== undefined) { mapRefSet('red2', t.dataset.red2, t.value); if (S.files.length) saveMapping(); renderRed(); return; }
  if (t.dataset.redmode !== undefined) { setRedRule(t.dataset.redmode, 'mode', t.value); renderRed(); return; }
  if (t.dataset.redsel !== undefined) { const u = unref(t.value); setRedRule(t.dataset.redsel, 'sel', u ? u.h : ''); renderRed(); return; }
  if (t.dataset.redsw !== undefined) { setRedRule(t.dataset.redsw, 'sw', t.value); }
});
/* 자료 탭 "유효 비트 · 값 고정" 칸 */
function renderVb() {
  const box = $('#vbBox'); if (!box) return;
  if (!S.files.length) { box.innerHTML = ''; return; }
  const name = r => { const u = unref(r); return u ? (S.files.filter(isRep).length > 1 ? `${groupName(u.F)}: ` : '') + u.h : ''; };
  const P = redPairs(), items = [];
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
    rows.push(`<tr><td>${esc(vbLab(key))}</td><td>${esc(name(r))}</td><td><select data-vb2="${esc(key)}"><option value="">${auto ? '(자동) ' + esc(name(auto)) : '(자동: 없음)'}</option><option value="none"${cur === 'none' ? ' selected' : ''}>(유효 비트 안 씀)</option>${
        headerOptions(cur && cur !== 'none' ? cur : '').replace(/<option value="">[^<]*<\/option>/, '')}</select></td>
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
  if (t.dataset.vb2 !== undefined) { mapRefSet('val2', t.dataset.vb2, t.value); if (S.files.length) saveMapping(); renderVb(); return; }
  if (t.dataset.vbok !== undefined) { setVbOk(t.dataset.vbok, t.value); return; }
  if (t.id === 'vbAddCol' && t.value) { mapRefSet('val2', $('#vbAddKey').value, t.value); saveMapping(); renderVb(); }
});

/* 설정 바꾸는 함수 (0.84.2, §35 안 C: validity.js · redund.js 는 설정을 읽기만, 저장은 화면 쪽) */
function setVbOk(h, v) { const o = vbOkMap(); v = String(v).replace(/[^0-9.,;\s\-]/g, '').trim().slice(0, 40); if (v) o[h] = v; else delete o[h]; cfgSet({ valOk: JSON.stringify(o).slice(0, 2000) }, { rerun: true }); }
function setRedRule(fam, k, v) { const o = redRules(); o[fam] = Object.assign(redRule(fam), { [k]: String(v).replace(/[<>&"]/g, '').slice(0, 200) }); cfgSet({ redRule: JSON.stringify(o).slice(0, 2000) }, { rerun: true }); }
