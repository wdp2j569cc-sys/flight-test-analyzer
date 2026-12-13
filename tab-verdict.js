'use strict';
/* 시험 판정 화면 (v0.68, modea.js 에서 떼어 냄 — 안 I): 판정 표 · TSV · 시험 정보 · 판정 거르기 · 판정 설정을 바꿨을 때 다시 그림 · 보고서 첫 쪽.
 * 판정 숫자는 verdict.js */
function vdValTxt(r) { return r.val === null ? '-' : `${typeof r.val === 'number' ? r.val : esc(r.val)}${r.U !== null ? ` <small>± ${r.U}</small>` : ''}${r.unit ? ' ' + esc(r.unit) : ''}`; }
function vdNoEvents() { return !!(S.ev && !S.ev.TO.length && !S.ev.LD.length); }
function verdictHtml(R = verdictRows(), { report = false } = {}) {
  if (!R.length) return '<div class="hint">판정할 이륙·착륙이 없습니다.</div>';
  // v0.75.2: 이착륙이 하나도 없으면 데이터 품질만으로 '적합' 이 되던 것 → 화면 · 보고서는 '판정 없음' (분석 기록의 종합 값은 그대로)
  const n = verdictCount(R), o = vdNoEvents() ? 'na' : verdictOverall(n), [ot, oc] = vdNoEvents() ? ['판정 없음 (이착륙 0회)', VD_ST.na[1]] : VD_ST[o];
  // v0.46: 화면에서는 개수 칩이 거르기 단추 (누르면 그 판정만) — 보고서는 그대로 글자
  const F = report ? 'all' : vdFilt(n);
  const chip = k => report ? `<span class="vdchip" style="border-color:${VD_ST[k][1]};color:${VD_ST[k][1]}">${VD_ST[k][0]} <b>${n[k]}</b></span>`
    : `<button type="button" class="vdchip${F === k ? ' on' : ''}" data-vdf="${k}" style="--c:${VD_ST[k][1]}" title="${VD_ST[k][0]} 항목만 보기">${VD_ST[k][0]} <b>${n[k]}</b></button>`;
  const iss = n.bad + n.hold + n.warn;
  const J = R.length - n.na;      // v0.76: 판정 있는 줄 (기준 없음 뺌) — 기준 없음이 섞여 있으면 처음에는 이것만 보임
  const pre = report ? '' : `<button type="button" class="vdchip all${F === 'all' ? ' on' : ''}" data-vdf="all" title="모든 항목 (기준 없음 포함)">전체 <b>${R.length}</b></button>${n.na && J ? `<button type="button" class="vdchip all${F === 'judged' ? ' on' : ''}" data-vdf="judged" title="판정이 난 항목만 (기준 없음 빼고)">판정 있음 <b>${J}</b></button>` : ''}${iss ? `<button type="button" class="vdchip iss${F === 'issue' ? ' on' : ''}" data-vdf="issue" title="부적합 · 판정 보류 · 주의만">확인 필요 <b>${iss}</b></button>` : ''}<span class="vdsep"></span>`;
  const head = `<div class="vdhead"><span class="vdall" style="background:${oc}">${o === 'ok' ? '✔ ' : o === 'na' ? '' : '⚠ '}종합: ${ot}</span>${pre}${['bad', 'hold', 'warn', 'ok', 'na'].filter(k => n[k]).map(chip).join('')}
    <span class="hint">기준 세트: ${usarOn() ? '군용항공기 표준감항인증기준 Part 2 (USAR = STANAG 4671)' : 'FAA 14 CFR Part 25 · AC 25-7D'} · 판정 규칙: ${S.cfg.accRule === 'simple' ? '측정값만 비교' : '불확도(95 %) 고려 (기준과 겹치면 판정 보류)'}</span></div>`;
  let last = '';
  const rows = R.map(r => { const [t, col] = VD_ST[r.st], first = r.ev !== last; last = r.ev;
    const stc = report ? `<td style="color:${col};font-weight:700;white-space:nowrap">${r.st === 'ok' ? '✔ ' : r.st === 'na' ? '' : '● '}${t}</td>`
      : `<td class="vdst"><span class="vdp">${r.st === 'ok' ? '✔' : r.st === 'na' ? '–' : r.st === 'bad' ? '✕' : '!'} ${t}</span></td>`;
    return `<tr class="vdr ${first ? 'vdfirst' : ''}" data-st="${r.st}" style="--c:${col}"${!report && r.idx >= 0 ? ` data-vdgo="${r.type}:${r.idx}" title="눌러서 이착륙 상세 보기"` : ''}><td>${first || !report ? `<b class="vdev">${esc(r.ev)}</b>` : ''}</td><td>${esc(r.item)}</td><td class="num">${vdValTxt(r)}</td><td>${esc(r.lim)}</td>
      ${stc}<td class="hint">${esc(r.basis)}</td></tr>`; }).join('');
  return head + `<table class="vdtab" id="${report ? 'vdTableRep' : 'vdTable'}"${report ? '' : ` data-f="${F}" data-def="${vdFilt(n, true)}"`}><tr><th>구분</th><th>항목</th><th class="num">측정값 (± 95 %)</th><th>기준</th><th>판정</th><th>근거</th></tr>${rows}</table>`;
}
function verdictTsv(R = verdictRows()) {
  return [['구분', '항목', '측정값', '불확도(95%)', '단위', '기준', '판정', '근거'], ...R.map(r => [r.ev, r.item, r.val ?? '', r.U ?? '', r.unit, r.lim, VD_ST[r.st][0], r.basis])].map(x => x.join('\t')).join('\n');
}
/* 시험 정보 (시험 번호·일자·기체·장소·운용자·목적, 작성·검토·승인자) — 이 PC 에 암호화 보관, 보고서·분석 기록에 들어감 */
function testInfo() { return S.testInfo || (S.testInfo = testInfoOn(loadLS('fta.testInfo', {}))); }
function renderTestInfo() {
  const box = $('#testInfo'); if (!box) return; const T = testInfo();
  box.innerHTML = TI_FIELDS.map(([k, nm]) => `<label>${nm} <input type="text" data-ti="${k}" value="${esc(T[k] || '')}" maxlength="80"${k === 'date' ? ' placeholder="예: 2026. 12. 5."' : ''}></label>`).join('');
  tiSumTxt();
}
function tiSumTxt() {             // v0.56: 접은 시험 정보 칸 요약 (번호 · 일자 · 채운 칸 수)
  const T = testInfo(), sm = $('#tiSum'); if (!sm) return; const n = TI_FIELDS.filter(([k]) => T[k]).length;
  sm.textContent = n ? [T.no, ofcDate(T.date), `${n}/${TI_FIELDS.length}칸`].filter(Boolean).join(' · ') : '비어 있음. 눌러서 넣으면 보고서와 분석 기록에 들어갑니다';
}
// 판정 거르기 (화면만): 고른 판정이 0개가 되면 전체로
// v0.76: 처음(고르지 않음) = 기준 없음이 섞여 있으면 '판정 있음', 아니면 전체. def = 처음 값만
function vdFilt(n, def) {
  const J = n.ok + n.warn + n.bad + n.hold, D = n.na && J ? 'judged' : 'all', F = def ? D : S.vdF || D;
  if (F === 'all') return F; if (F === 'judged') return n.na && J ? F : 'all'; if (F === 'issue') return n.bad + n.hold + n.warn ? F : D; return n[F] ? F : D;
}
function bindVerdictFilter() {
  const box = $('#ovVerdict'); if (!box || box._vdf) return; box._vdf = true;
  box.addEventListener('click', e => { const b = e.target.closest('[data-vdf]'); if (!b) return; e.stopPropagation();
    const T = $('#vdTable'), cur = T ? T.dataset.f : 'all', def = T ? T.dataset.def : 'all', k = b.dataset.vdf;
    S.vdF = k !== cur ? k : k === def ? 'all' : def;      // 같은 단추 다시 = 처음 보기 (처음 보기 단추면 전체)
    if (T) { T.dataset.f = S.vdF; vdMarkFirst(T); }
    for (const x of $$('#ovVerdict [data-vdf]')) x.classList.toggle('on', x.dataset.vdf === S.vdF); });
}
function renderVerdict() { const b = $('#ovVerdict'); if (!b) return; bindVerdictFilter(); renderTestInfo(); b.innerHTML = S.ev ? verdictHtml() : '<div class="hint">분석하면 합격 기준 대비 판정이 여기에 나옵니다.</div>'; vdMarkFirst($('#vdTable')); }
// v0.76: 거른 뒤 구분(이륙 #1 …)마다 보이는 첫 줄에만 구분 이름 · 위 선 (묶음 첫 줄이 기준 없음이라 숨어도 이름이 남게)
function vdMarkFirst(T) {
  if (!T) return; let last = null;
  for (const tr of T.querySelectorAll('tr.vdr')) { const ev = tr.querySelector('.vdev'), k = ev ? ev.textContent : '';
    const show = getComputedStyle(tr).display !== 'none', f = show && k !== last; tr.classList.toggle('vdfirst', f); if (show) last = k; }
}
document.addEventListener('input', e => { const k = e.target && e.target.dataset && e.target.dataset.ti; if (!k) return;
  testInfo()[k] = e.target.value.replace(/[<>&"]/g, '').slice(0, 80); saveLS('fta.testInfo', S.testInfo); tiSumTxt(); });
document.addEventListener('change', e => { const k = e.target && e.target.dataset && e.target.dataset.cfg; if (!k) return;
  if (k === 'windUnit') {           // 풍속 단위: 측풍 상한 값도 같이 바꿈 (같은 바람 세기로)
    const old = S.cfg.windUnit, v = e.target.value === 'ms' ? 'ms' : 'kmh';
    if (old !== v && +S.cfg.accXwind > 0) { cfgSet({ accXwind: +(+S.cfg.accXwind * (v === 'ms' ? 1 / 3.6 : 3.6)).toFixed(v === 'ms' ? 4 : 2) });   /* m/s 는 4자리 → 되돌려도 같은 km/h */ const a = $('[data-cfg="accXwind"]'); if (a) a.value = S.cfg.accXwind; }
    cfgSet({ windUnit: v }); windUnitLabels();
    if (S.ev && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt();
  }
  if (cfgLive(k)) {   // 합격 기준 · 기준 세트 · 기체 제원 · 자세 · 한계 초과: 분석을 다시 돌리지 않고 바로 반영
    const v = e.target.value; cfgSet({ [k]: k === 'asCal' ? !!e.target.checked : k === 'hdgVar' ? Math.max(-180, Math.min(180, parseFloat(v) || 0)) : typeof DEF_CFG[k] === 'number' ? Math.max(0, parseFloat(v) || 0) : k === 'excTable' ? v.slice(0, 4000) : (CFG_ENUM[k] && !CFG_ENUM[k].includes(v) ? DEF_CFG[k] : /^(lo|td)/.test(k) ? v.replace(/[^0-9.+\-eE]/g, '').slice(0, 30) : v) });
    if (typeof DEF_CFG[k] === 'number') e.target.value = S.cfg[k];
  }
  if (k === 'windH' || k === 'windAdsH' || k === 'gustSec') {   // 바람 (AC 25-7D): 분석을 다시 돌리지 않고 바로 반영 (탐지와 무관)
    const x = parseFloat(e.target.value), d = DEF_CFG[k], lim = WIND_LIM[k];
    cfgSet({ [k]: isFinite(x) ? Math.min(lim[1], Math.max(lim[0], x)) : d }); e.target.value = S.cfg[k];
    if (S.ev && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt();
  }
  if (cfgVd(k)) setTimeout(() => { if (S.ev) renderVerdict(); if (S.ev && (k === 'hdgVar' || /^(lo|td)/.test(k)) && typeof renderEvt === 'function' && $('#tab-evt') && $('#tab-evt').offsetParent) renderEvt(); }, 60); });
document.addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest) return;
  const vr = t.closest('[data-vdrow]');
  if (vr) { vdGoRow(vr.dataset.vdrow); return; }
  const go = t.closest('[data-vdgo]');
  if (go) { const [ty, i] = go.dataset.vdgo.split(':'); showTab('evt'); $('#evtSel').value = `${ty === 'to' ? 'to' : 'ld'}:${i}`; renderEvt(); return; }
  if (t.id === 'vdCopy') { navigator.clipboard.writeText(verdictTsv()).then(() => msg('판정 요약 표를 복사했습니다. Excel·한글에 붙여넣기 하세요.', 'ok'), () => msg('복사하지 못했습니다.', 'err')); return; }
  if (t.id === 'vdCrit') { showTab('map'); const d = $('#accBox'); if (d) { d.open = true; setTimeout(() => d.scrollIntoView({ block: 'center' }), 50); } }
});
/* 0.77.3: 이착륙 상세 판정 카드 → 개요 판정 표의 그 줄 (n = verdictRows 순서 = 표 줄 순서). 거르기로 숨어 있으면 '전체' 로 */
function vdGoRow(key) {
  const n = +key.split(':')[2]; showTab('ov');
  const T = $('#vdTable'); if (!T) return;
  const tr = T.querySelectorAll('tr.vdr')[n]; if (!tr) return;
  if (getComputedStyle(tr).display === 'none') { S.vdF = 'all'; T.dataset.f = 'all'; vdMarkFirst(T); for (const x of $$('#ovVerdict [data-vdf]')) x.classList.toggle('on', x.dataset.vdf === 'all'); }
  tr.scrollIntoView({ block: 'center' }); tr.classList.toggle('vdflash', false); void tr.offsetWidth; tr.classList.add('vdflash');
}
document.addEventListener('keydown', e => { const c = e.target && e.target.closest && e.target.closest('[data-vdrow]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); vdGoRow(c.dataset.vdrow); } });
/* 보고서 첫 쪽: 시험 정보 · 판정 요약 · 서명란 */
function verdictReportHtml() {
  const T = testInfo(), info = TI_FIELDS.filter(([k]) => !['author', 'reviewer', 'approver'].includes(k));
  return `<h2>시험 판정 요약</h2><table class="ti">${[0, 2, 4].map(i => `<tr>${info.slice(i, i + 2).map(([k, nm]) => `<th>${nm}</th><td>${esc(k === 'date' ? ofcDate(T[k]) : T[k] || '')}</td>`).join('')}</tr>`).join('')}</table>
    ${verdictHtml(verdictRows(), { report: true })}
    <table class="sign"><tr><th></th><th>작성</th><th>검토</th><th>승인</th></tr><tr><th>이름</th><td>${esc(T.author || '')}</td><td>${esc(T.reviewer || '')}</td><td>${esc(T.approver || '')}</td></tr>
    <tr><th>서명</th><td></td><td></td><td></td></tr><tr><th>일자</th><td></td><td></td><td></td></tr></table>`;
}
/* 풍속 단위가 들어간 설정 이름표 */
function windUnitLabels() { for (const el of $$('.wu')) el.textContent = windU().u; }
