'use strict';
/* 시험 판정 화면 (v0.68, modea.js 에서 떼어 냄 — 안 I): 판정 표 · TSV · 시험 정보 · 판정 거르기 · 판정 설정을 바꿨을 때 다시 그림 · 보고서 첫 쪽.
 * 판정 숫자는 verdict.js */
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
  if (cfgLive(k)) {   // 합격 기준 · 기준 세트 · 기체 제원 · 자세 · 한계 초과: 분석을 다시 돌리지 않고 바로 반영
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
  if (cfgVd(k)) setTimeout(() => { if (S.ev) renderVerdict(); if (S.ev && (k === 'hdgVar' || /^(lo|td)/.test(k)) && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt(); }, 60); });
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
