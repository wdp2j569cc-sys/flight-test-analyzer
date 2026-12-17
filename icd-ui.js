'use strict';
/* ICD 사전 · 분해능 표 화면 (0.94.9, icd.js 에서 떼어 냄, 구조 검토 §40 안 3): 사전 칸 · 표 구성 · 분해능 목록 · 앱에 반영 · 내보내기 · 단추 연결.
 * 읽기 · 사전 만들기 · 분해능 표 · 저장은 icd.js. icd.js 는 화면을 ICD.ui(apply · render)로만 부름. index.html 에서 icd.js 다음에 읽음 */
function renderResList() {
  const el = $('#resList'); if (!el) return;
  const used = new Set([...Object.values(S.map), ...S.extras].map(r => unref(r)).filter(Boolean).map(u => u.h));
  const E = Object.entries(resTab()).filter(([h]) => used.has(h));
  el.innerHTML = E.length ? `분해능 적용 열: ${E.map(([h, k]) => `<b>${esc(h)}</b> ×${esc(String(+k.toPrecision(6)))}`).join(' · ')} <button class="btn sub mini" id="btnResClr">모두 지우기</button>` : '';
}
function icdExportJson() {
  if (!ICD.dict) return;
  const nm = (ICD.dict.files[0] && ICD.dict.files[0].name.replace(/\.[^.]+$/, '')) || 'icd';
  download(`${nm}_icd사전.json`, JSON.stringify(ICD.dict), 'application/json');
}
/* 앱에 반영: 열 자동 판단 다시 · 화면 갱신 */
function icdApplyToApp(quiet) {
  if (S.files && S.files.length) {
    // 사람이 고르지 않은 항목(자동 판단·못 찾음)만 ICD 로 다시 판단
    mapForgetAuto();      // 자동 판단 · 못 찾음 항목만 비움 (mapstate.js)
    guessMapping(); renderMapping();
    if (!quiet && ICD.dict) { const m = icdMatchStats(); msg(`ICD 사전으로 열을 다시 판단했습니다: CSV 열 ${m.tot}개 중 ${m.hit}개를 ICD에서 찾음.`, 'ok'); }
  }
  renderIcd(); renderSideFoot && renderSideFoot();
}
const ICD_USE = { param: '파라미터', enum: '열거값', none: '쓰지 않음' };
function renderIcd() {
  if (!$('#tab-icd')) return;
  const D = ICD.dict;
  $('#icdState').innerHTML = D
    ? `<b>${esc(D.files.map(f => f.name).join(', ') || '(가져온 사전)')}</b> · 파라미터 <b>${D.list.length.toLocaleString()}</b>개 · 열거값 묶음 ${D.nEnumGroups || 0}개 · 만든 때 ${esc(ofcDate(D.made || '', true))}
       ${ICD.saved === false ? ' · <span class="bad">브라우저에 저장하지 못함(파일로 저장하세요)</span>' : ' · 이 PC에 저장됨(다음에 자동으로 씀)'}`
    : '불러온 ICD 사전이 없습니다.';
  $('#icdSaveJson').disabled = $('#icdClear').disabled = !D;
  // 표 구성
  const T = ICD.tables;
  $('#icdTablesCard').style.display = T.length ? '' : 'none';
  if (T.length) {
    const linked = ICD.files.flatMap(f => f.linked || []);
    $('#icdTables').innerHTML = `<tr><th>표</th><th class="num">행</th><th class="num">열</th><th>쓰임</th><th>알아낸 열 (역할 = 열 이름)</th><th></th></tr>` + T.map((t, i) => {
      const R = t.use === 'enum' ? t.eroles : t.roles, DEF = t.use === 'enum' ? ICD_EROLES : ICD_ROLES;
      const chips = t.use === 'none' ? '<span class="muted">-</span>' : Object.keys(DEF).filter(r => R[r]).map(r => `<span class="chip">${DEF[r][0]} = ${esc(R[r])}</span>`).join(' ');
      return `<tr><td>${esc(t.name)}${ICD.files.length > 1 ? ` <span class="muted">${esc(t.file)}</span>` : ''}</td><td class="num">${t.rows.toLocaleString()}</td><td class="num">${t.cols.length}</td>
        <td><select data-icduse="${i}">${Object.entries(ICD_USE).map(([k, v]) => `<option value="${k}"${t.use === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
        <td>${chips}</td><td>${t.use !== 'none' ? `<button class="btn sub" data-icded="${i}">열 바꾸기</button>` : ''}</td></tr>`;
    }).join('') + (linked.length ? `<tr><td colspan="6" class="hint">다른 파일에 연결된 표(${esc(linked.join(', '))})는 읽지 못합니다. 그 원본 Access 파일을 같이 여세요.</td></tr>` : '');
    const ei = ICD.editing;
    const t = T[ei];
    if (t && t.use !== 'none') {
      const DEF = t.use === 'enum' ? ICD_EROLES : ICD_ROLES, R = t.use === 'enum' ? t.eroles : t.roles;
      $('#icdRoleEd').innerHTML = `<div class="rwy"><b>${esc(t.name)}</b> 열 역할 <span class="hint">(앞 3행 미리보기)</span>
        <div class="roles">${Object.entries(DEF).map(([r, [lab]]) => `<label>${lab} <select data-icdrole="${r}"><option value="">(없음)</option>${t.cols.map(c => `<option${R[r] === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`).join('')}</div>
        <div style="overflow:auto;margin-top:6px"><table class="cur"><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${t.sample.slice(0, 3).map(r => `<tr>${t.cols.map(c => `<td>${esc(icdStr(r[c])).slice(0, 40)}</td>`).join('')}</tr>`).join('')}</table></div>
        <div style="margin-top:6px"><button class="btn" id="icdRebuild">이대로 사전 다시 만들기</button> <button class="btn sub" id="icdEdClose">닫기</button></div></div>`;
    } else $('#icdRoleEd').innerHTML = '';
  }
  // CSV ↔ ICD 연결
  const m = D && S.files && S.files.length ? icdMatchStats() : null;
  $('#icdMatch').innerHTML = !D ? '<span class="muted">ICD 사전을 먼저 여세요.</span>' : !m ? '<span class="muted">시험 CSV 를 열면 열 이름을 사전에서 찾아 연결합니다.</span>'
    : `<p>CSV 열 <b>${m.tot}</b>개 중 <b>${m.hit}</b>개를 ICD에서 찾았습니다${m.tot ? ` (${f(m.hit / m.tot * 100, 0)}%)` : ''}.
       ${m.miss.length ? `<br><span class="hint">못 찾은 열: ${esc(m.miss.slice(0, 40).join(', '))}${m.miss.length > 40 ? ` 외 ${m.miss.length - 40}개` : ''}</span>` : ''}</p>`;
  renderIcdList();
}
function renderIcdList() {
  const el = $('#icdList'); if (!el) return;
  const D = ICD.dict;
  if (!D) { el.innerHTML = ''; return; }
  const q = ($('#icdQ').value || '').trim().toLowerCase(), only = $('#icdOnlyCsv').checked;
  const inCsv = new Map();
  if (S.files && S.files.length) for (const [fi, h, e] of icdMatchStats().found) if (!inCsv.has(e)) inCsv.set(e, ref(fi, h));
  const words = q.split(/\s+/).filter(Boolean);
  const hits = [];
  const src = only ? [...inCsv.keys()] : D.list;
  for (const e of src) {
    if (words.length) { const s = `${e.n} ${e.id} ${e.d} ${e.u} ${e.m}`.toLowerCase(); if (!words.every(w => s.includes(w))) continue; }
    hits.push(e); if (hits.length >= 500) break;
  }
  const mapped = new Map(Object.entries(S.map || {}).filter(([, r]) => r).map(([k, r]) => [r, k]));
  el.innerHTML = `<div class="hint" style="margin:0 0 4px">${hits.length >= 500 ? '앞 500개만 보입니다. 검색어를 더 넣으세요.' : `${hits.length}개`}</div>
    <table><tr><th>약어</th><th>ID</th><th>설명</th><th>단위</th><th class="num">최소</th><th class="num">최대</th><th class="num">LSB</th><th>열거값</th><th>메시지</th><th>CSV</th></tr>${hits.map(e => {
      const r = inCsv.get(e), asg = r && mapped.get(r);
      const csv = !r ? '' : asg ? `<span class="chip">${esc(FIELD[asg] ? FIELD[asg].label : asg)}</span>` : `<label class="chk" style="margin:0"><input type="checkbox" data-icdx="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> 추가 신호</label>`;
      const en = e.e ? Object.entries(e.e).slice(0, 4).map(([v, x]) => `${v}=${x}`).join(', ') + (Object.keys(e.e).length > 4 ? ` … (${Object.keys(e.e).length})` : '') : '';
      return `<tr><td><b>${esc(e.n)}</b></td><td class="muted">${esc(e.id)}</td><td>${esc(e.d)}</td><td>${esc(e.u)}</td><td class="num">${Number.isFinite(e.lo) ? +e.lo.toPrecision(6) : ''}</td><td class="num">${Number.isFinite(e.hi) ? +e.hi.toPrecision(6) : ''}</td>
        <td class="num">${Number.isFinite(e.k) ? +e.k.toPrecision(6) : ''}</td><td class="hint">${esc(en)}</td><td class="muted">${esc(e.m)}</td><td>${csv}</td></tr>`;
    }).join('')}</table>`;
}
function bindIcd() {
  const inp = $('#icdFile');
  inp.onchange = () => { if (inp.files.length) icdOpen(inp.files); inp.value = ''; };
  $('#icdSaveJson').onclick = icdExportJson;
  $('#icdClear').onclick = () => { if (confirm('ICD 사전을 이 PC에서 지울까요?')) icdClear(); };
  $('#icdQ').oninput = () => { clearTimeout(ICD._qt); ICD._qt = setTimeout(renderIcdList, 150); };
  $('#icdOnlyCsv').onchange = renderIcdList;
  const drop = $('#tab-icd');
  drop.addEventListener('dragover', e => { e.preventDefault(); });
  drop.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files.length) icdOpen(e.dataTransfer.files); });
  $('#tab-icd').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.icduse !== undefined) { const T = ICD.tables[+t.dataset.icduse]; T.use = t.value; ICD.editing = T.use === 'none' ? null : +t.dataset.icduse; icdBuild(); }
    if (t.dataset.icdrole !== undefined) { const T = ICD.tables[ICD.editing]; (T.use === 'enum' ? T.eroles : T.roles)[t.dataset.icdrole] = t.value || undefined; }
    if (t.dataset.icdx !== undefined) {
      const r = t.dataset.icdx;
      extrasToggle(r, t.checked);
      renderExtraList(); readMapping();
    }
  });
  $('#tab-icd').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.icded !== undefined) { ICD.editing = ICD.editing === +b.dataset.icded ? null : +b.dataset.icded; renderIcd(); }
    if (b.id === 'icdRebuild') icdBuild();
    if (b.id === 'icdEdClose') { ICD.editing = null; renderIcd(); }
  });
}
ICD.ui = { apply: icdApplyToApp, render: renderIcd };
