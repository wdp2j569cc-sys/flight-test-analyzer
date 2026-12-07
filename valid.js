'use strict';
/* 검증 · 사용성 (v0.20)
 * ① 결과 불확도: 이착륙 거리·시각·강하율마다 "몇 ± 몇" 을 계산 (표본 주기·센서 정확도에서)
 * ② 검증 비교: 기존 방법(수작업·다른 도구) 값을 넣으면 차이·En 수(ISO 13528)로 합격 판정, 회차가 쌓이면 치우침·RMS
 * ③ 사용성 측정: 과업 시간·성공·오류·재분석 횟수 기록, SUS 설문, 기존 방법과 비교
 * ④ 기본값과 다른 판정 설정 목록 (결과에 영향을 주는 설정을 한눈에) */

/* ==================== ① 불확도 ==================== */
const UNC_K = 2;                                                  // 포함 계수 (약 95 %)
const SQ12 = Math.sqrt(12);
function sigPeriod(k) { const s = S.sig[k]; return s && isFinite(s.mdt) && s.mdt > 0 ? s.mdt : NaN; }
/* 접지/이륙 시각을 잡은 신호의 기록 주기: 바퀴 WOW 중 가장 느린 것 (없으면 레이더 고도 대체 판정) */
function wowPeriod() {
  const ks = WHEELS.map(w => w[0]).filter(k => S.sig[k]);
  const p = ks.map(sigPeriod).filter(isFinite);
  return p.length ? Math.max(...p) : (sigPeriod('radalt') || S.grid.dt);
}
const comb = comps => UNC_K * Math.sqrt(comps.reduce((a, c) => a + (isFinite(c[1]) ? c[1] * c[1] : 0), 0));
const ms = kmh => isFinite(kmh) ? Math.abs(kmh) / 3.6 : 0;
/* 한 이벤트의 불확도.  rollU: 지상활주 거리(GS 적분), tU: 이륙/접지 시각, sinkU: 강하율, chk: GS 적분 ↔ 위경도 직선 거리 일치 */
function eventUnc(e) {
  if (e._unc) return e._unc;
  const c = S.cfg, dt = S.grid.dt, Pw = wowPeriod(), notes = [];
  const isTO = e.type === 'to';
  const p0 = isTO ? e.pts.R : e.pts.D, p1 = isTO ? e.pts.L : e.pts.E;
  const P0 = isTO ? (e.rollUsed === 'brake' ? sigPeriod('brake') : e.rollUsed === 'mode' ? sigPeriod('mode') : e.rollUsed === 'gs' ? sigPeriod('gs') : Pw) : Pw;
  const P1 = isTO ? Pw : sigPeriod('gs');
  const v0 = ms(p0 && p0.gs), v1 = ms(p1 && p1.gs);
  const roll = [
    [`시작 시각 분해능 (${isTO ? '이륙 시작' : '접지'} 신호 주기 ${f(P0 || dt, 3)} s × ${f(v0, 1)} m/s)`, (P0 || dt) * v0 / SQ12],
    [`끝 시각 분해능 (${isTO ? 'WOW' : 'GS'} 주기 ${f(P1 || dt, 3)} s × ${f(v1, 1)} m/s)`, (P1 || dt) * v1 / SQ12],
    [`공통 시간축 간격 ${f(dt, 3)} s (양 끝)`, Math.hypot(v0, v1) * dt / SQ12],
    [`GS 센서 정확도 ${f(c.uGs, 2)} km/h × ${f(e.rollT, 1)} s`, c.uGs / 3.6 * (isFinite(e.rollT) ? e.rollT : 0)],
  ];
  const a = isTO ? e.R : e.D, b = isTO ? e.L : e.E;
  const gp = typeof gsGap === 'function' ? gsGap(a, b) : { filled: 0, lost: 0 };
  if (gp.none) notes.push('GS 가 없어 GS 적분 거리를 계산하지 못했습니다');
  else if (gp.lost) notes.push(`GS 공백 ${f(gp.lost, 1)} s 가 거리에서 빠짐 — 이 불확도로는 설명되지 않습니다`);
  else if (gp.filled) notes.push(`GS 공백 ${f(gp.filled, 1)} s 를 직선 보간 — 보간 오차는 불확도에 넣지 않음`);
  const rollU = comb(roll);
  const t = [[`WOW 기록 주기 ${f(Pw, 3)} s (균등 분포)`, Pw / SQ12]];
  const tU = comb(t);
  let sink = null, sinkU = NaN;
  if (!isTO) { sink = [[`높이 센서 정확도 ${f(c.uHt, 2)} m × √2 ÷ ${f(c.sinkWin, 1)} s`, Math.SQRT2 * c.uHt / c.sinkWin]]; sinkU = comb(sink); }
  // GS 적분 ↔ 위경도 직선: 위치 정확도로 본 직선거리 불확도와 합쳐 서로 맞는지
  let chk = null;
  if (isFinite(e.rollGS) && isFinite(e.rollGeo) && e.rollGeo > 20) {
    const geoU = UNC_K * Math.sqrt(2 * c.uPos * c.uPos + ((P0 || dt) * v0 / SQ12) ** 2 + ((P1 || dt) * v1 / SQ12) ** 2);
    const lim = Math.hypot(rollU, geoU), d = e.rollGS - e.rollGeo;
    chk = { d, lim, geoU, ok: Math.abs(d) <= lim };
    if (!chk.ok) notes.push(`GS 적분과 직선거리 차이 ${f(d, 1)} m 가 두 불확도 합 ${f(lim, 1)} m 보다 큼 — 활주 경로가 휘었거나 GS·위치 오류를 확인하세요`);
  }
  return (e._unc = { roll, rollU, t, tU, sink, sinkU, chk, notes });
}
const uncTxt = (U, d = 1) => isFinite(U) ? ` ± ${f(U, d)}` : '';
/* 이착륙 상세 표에 붙이는 행 */
function evtUncRows(e) {
  const u = eventUnc(e), R = [];
  const row = (k, v) => R.push(`<tr><td>${k}</td><td class="num">${v}</td></tr>`);
  R.push(`<tr><th colspan="2">불확도 (95 %, k = ${UNC_K}) <span class="hint">— 센서 정확도는 1번 탭 분석 설정</span></th></tr>`);
  row('지상활주 거리 (GS 적분)', `${f(e.rollGS, 1)} ± ${f(u.rollU, 1)} m`);
  for (const [n, x] of u.roll) row(`<span class="hint">└ ${esc(n)}</span>`, `<span class="hint">${f(x, 2)} m</span>`);
  row(e.type === 'to' ? '이륙 시각' : '접지 시각', `${fmtT(e.type === 'to' ? e.pts.L.t : e.pts.D.t)} ± ${f(u.tU, 3)} s`);
  if (u.sink) row('접지 강하율', `${f(e.sink, 2)} ± ${f(u.sinkU, 2)} m/s`);
  if (u.chk) row('GS 적분 ↔ 직선거리', `${u.chk.ok ? '<span style="color:var(--ok)">일치</span>' : '<span style="color:var(--bad)">불일치</span>'} (차이 ${f(u.chk.d, 1)} m, 허용 ${f(u.chk.lim, 1)} m)`);
  for (const n of u.notes) R.push(`<tr><td colspan="2" class="hint">⚠ ${esc(n)}</td></tr>`);
  return R;
}
function flightUnc() { const u = wowPeriod() / SQ12; return UNC_K * Math.SQRT2 * u; }

/* ==================== ④ 기본값과 다른 판정 설정 ==================== */
const CFG_LABEL = {
  modeTable: '비행조종방식 이름표', sysTable: '체계모드 이름표', figPt: '그림 글자 크기(pt)', legendPos: '범례 위치', rwyAuto: '활주로 추정 표시',
  tUnit: '숫자 시간 단위', tOffset: '시각 보정(초)', dayAlign: '자정 넘김 자동 맞춤', concatSame: '같은 열 구성 파일 이어 붙이기', tReverse: '시간 역순 샘플 정리',
  gridHz: '공통 시간축(Hz, 0 = 자동)', maxGap: '보간 최대 공백(초)', posFill: '성긴 위경도 채우기', dedupe: '같은 값 반복 제외',
  wowGround: 'WOW 접지 값', debounce: '상태 변화 유지시간(초)', rollGs: 'GS 기준값(km/h)', toRef: '이륙완료 높이 기준', toHeight: '이륙완료 높이(m)', ldHeight: '착륙 접근 기준 높이(m)',
  stopGs: '착륙활주 끝 GS(km/h)', sinkWin: '접지 강하율 구간(초)', sinkCaution: '강하율 주의(m/s)', sinkWarn: '강하율 경고(m/s)', nzHard: '하드랜딩 의심 nz(g)', fullStopGs: '완전 정지 GS(km/h)', rollRef: '지상활주 시작 기준', brakeRel: '브레이크 해제 값', atoMode: '자동이륙 방식 값', tdRef: '접지 판정',
  bounceWin: '바운스 확인 구간(초)', wowGlitch: 'WOW 떨림 무시(초)', bounceMinAir: '바운스 최소 공중시간(초)', gsBridge: 'GS 공백 보간 최대(초)', icdScale: 'ICD LSB·오프셋 적용',
  accToRoll: '합격 기준: 이륙 지상활주 상한(m)', accLdRoll: '합격 기준: 착륙 지상활주 상한(m)', accCross: '합격 기준: 중심선 편차 상한(m)', accBounce: '합격 기준: 허용 바운스(회)', accXwind: '합격 기준: 측풍 상한(풍속 단위 설정)', accRule: '판정 규칙', windH: '바람: 풍속계 높이(m)', windAdsH: '바람: 기체 대기자료 센서 지상 높이(m)', gustSec: '바람: 돌풍 가운데 이동평균(s)',
  uGs: 'GS 센서 정확도(km/h, 1σ)', uHt: '높이 센서 정확도(m, 1σ)', uPos: '위치 정확도(m, 1σ)',
};
function cfgDiff(c = S.cfg) {
  const show = v => typeof v === 'boolean' ? (v ? '켬' : '끔') : v === '' ? '(없음)' : String(v).replace(/\n/g, ' · ');
  return Object.keys(CFG_LABEL).filter(k => JSON.stringify(c[k]) !== JSON.stringify(DEF_CFG[k])).map(k => ({ k, name: CFG_LABEL[k], def: show(DEF_CFG[k]), cur: show(c[k]) }));
}
function cfgDiffHtml() {
  const d = cfgDiff();
  return `<div style="margin-top:8px"><b>기본값과 다른 판정 설정 ${d.length}개</b> <span class="hint">— 결과가 예상과 다르면 여기부터 보세요 (1번 탭 분석 설정)</span>${d.length
    ? `<table>${d.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${esc(x.cur)}</td><td class="hint">기본 ${esc(x.def)}</td></tr>`).join('')}</table>` : '<div class="hint">모두 기본값입니다.</div>'}</div>`;
}

/* ==================== ② 검증: 기존 방법과 비교 ==================== */
const VAL_KIND = { time: ['시각', 's', 3, 'valUtime'], dist: ['거리', 'm', 1, 'valUdist'], sink: ['강하율', 'm/s', 2, 'valUsink'], dur: ['시간', 's', 2, 'valUdur'] };
const VAL = { method: '', ref: {}, files: '' };
function valItems() {
  if (!S.ev) return [];
  const out = [];
  for (const e of S.ev.TO) { const u = eventUnc(e);
    out.push({ key: `TO${e.k}.time`, name: `이륙 #${e.k} 이륙 시각`, kind: 'time', v: e.pts.L.t, U: u.tU }, { key: `TO${e.k}.roll`, name: `이륙 #${e.k} 지상활주 거리`, kind: 'dist', v: e.rollGS, U: u.rollU }); }
  for (const e of S.ev.LD) { const u = eventUnc(e);
    out.push({ key: `LD${e.k}.time`, name: `착륙 #${e.k} 접지 시각`, kind: 'time', v: e.pts.D.t, U: u.tU }, { key: `LD${e.k}.sink`, name: `착륙 #${e.k} 접지 강하율`, kind: 'sink', v: e.sink, U: u.sinkU },
      { key: `LD${e.k}.roll`, name: `착륙 #${e.k} 지상활주 거리`, kind: 'dist', v: e.rollGS, U: u.rollU }); }
  for (const fl of flightList()) if (isFinite(fl.t1)) out.push({ key: `FL${fl.k}.dur`, name: `비행 #${fl.k} 비행시간`, kind: 'dur', v: fl.t1 - fl.t0, U: flightUnc() });
  return out;
}
const sod = t => ((t + S.cfg.tOffset) % 86400 + 86400) % 86400;
/* 기준값 글 → 수 (시각은 그날 0시부터 초) */
function valParse(kind, s) {
  s = String(s ?? '').trim(); if (!s) return NaN;
  if (kind === 'time' || kind === 'dur') {
    const m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/) || s.match(/^()(\d{1,3}):(\d{1,2}(?:[.,]\d+)?)$/);
    if (m) return (+m[1] || 0) * 3600 + (+m[2]) * 60 + parseFloat(m[3].replace(',', '.'));
  }
  const x = parseFloat(s.replace(',', '.')); return NUM_RE.test(s.replace(',', '.')) ? x : NaN;
}
function valRows() {
  return valItems().map(it => {
    const r = VAL.ref[it.key] || {}, ref = valParse(it.kind, r.v);
    const refU = r.U !== undefined && String(r.U).trim() !== '' && isFinite(+r.U) ? Math.abs(+r.U) : S.cfg[VAL_KIND[it.kind][3]];
    let d = NaN;
    if (isFinite(ref) && isFinite(it.v)) { d = it.kind === 'time' ? sod(it.v) - ref : it.v - ref; if (it.kind === 'time') d = ((d + 43200) % 86400 + 86400) % 86400 - 43200; }
    const lim = Math.hypot(isFinite(it.U) ? it.U : 0, refU), En = isFinite(d) && lim > 0 ? Math.abs(d) / lim : NaN;
    return Object.assign({}, it, { refTxt: r.v || '', refUTxt: r.U ?? '', ref, refU, d, En, ok: isFinite(En) ? En <= 1 : null });
  });
}
function valStats(rows) {
  const out = {};
  for (const k of Object.keys(VAL_KIND)) {
    const R = rows.filter(r => r.kind === k && isFinite(r.d)); if (!R.length) continue;
    const ds = R.map(r => r.d), n = ds.length, m = ds.reduce((a, b) => a + b, 0) / n;
    out[k] = { n, bias: m, sd: n > 1 ? Math.sqrt(ds.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) : NaN, rms: Math.sqrt(ds.reduce((a, b) => a + b * b, 0) / n),
      max: Math.max(...ds.map(Math.abs)), pass: R.filter(r => r.ok).length };
  }
  return out;
}
function valRecord() {
  const rows = valRows().filter(r => isFinite(r.ref));
  if (!rows.length) return null;
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null;
  return { method: VAL.method, rows: rows.map(x => ({ key: x.key, name: x.name, kind: x.kind, prog: r(x.kind === 'time' ? sod(x.v) : x.v), U: r(x.U), ref: r(x.ref), refU: r(x.refU), d: r(x.d), En: r(x.En) })) };
}
function valClean(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.rows)) return null;
  const n = x => x === null || x === undefined || x === '' ? null : isFinite(+x) ? +x : null;
  const rows = v.rows.filter(x => x && typeof x === 'object' && VAL_KIND[x.kind]).slice(0, 500)
    .map(x => ({ key: String(x.key || '').slice(0, 20), name: String(x.name || '').slice(0, 60), kind: x.kind, prog: n(x.prog), U: n(x.U), ref: n(x.ref), refU: n(x.refU), d: n(x.d), En: n(x.En) }));
  return { method: String(v.method || '').slice(0, 60), rows };
}
/* 이력 전체 (검증한 회차) 를 모은 행 */
function valHistRows() { return (TOOL.hist || []).flatMap(h => h.validation ? h.validation.rows.map(r => Object.assign({ ok: isFinite(r.En) ? r.En <= 1 : null, hist: h.name }, r)) : []); }
function valStatTable(st, id) {
  const ks = Object.keys(st);
  if (!ks.length) return '<span class="muted">비교한 항목이 없습니다.</span>';
  return `<table id="${id}"><tr><th>항목</th><th class="num">비교 수</th><th class="num">평균 차이 (치우침)</th><th class="num">표준편차</th><th class="num">RMS</th><th class="num">최대 |차이|</th><th class="num">En ≤ 1 (합격)</th></tr>
    ${ks.map(k => { const s = st[k], [nm, u, d] = VAL_KIND[k]; return `<tr><td>${nm} (${u})</td><td class="num">${s.n}</td><td class="num">${f(s.bias, d)}</td><td class="num">${isFinite(s.sd) ? f(s.sd, d) : '-'}</td><td class="num">${f(s.rms, d)}</td><td class="num">${f(s.max, d)}</td>
      <td class="num" style="color:${s.pass === s.n ? 'var(--ok)' : 'var(--bad)'}">${s.pass} / ${s.n}</td></tr>`; }).join('')}</table>`;
}
function renderValid() {
  const files = S.files.map(F => F.name).join('|');
  if (VAL.files !== files) { VAL.files = files; VAL.ref = {}; }
  const rows = valRows(), st = valStats(rows), H = valHistRows(), c = S.cfg;
  const cell = (r, x, d) => isFinite(x) ? f(x, d) : '-';
  $('#tool-valid').innerHTML = `<div class="card"><h2>검증 — 기존 방법과 비교 <span class="hint">수작업·다른 도구로 구한 값을 넣으면 이 프로그램 값과의 차이를 불확도와 견주어 판정합니다 (En = |차이| ÷ √(U프로그램² + U기존²), 1 이하면 합격).</span></h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label>기존 방법 <input type="text" id="valMethod" value="${esc(VAL.method)}" placeholder="예: 수작업(엑셀), 기존 도구" style="width:200px"></label>
      <span class="hint">기존 값 불확도 기본(95 %):</span>
      ${Object.entries(VAL_KIND).map(([k, [nm, u]]) => `<label>${nm} <input type="number" data-valu="${VAL_KIND[k][3]}" value="${c[VAL_KIND[k][3]]}" step="any" min="0" style="width:64px"> ${u}</label>`).join('')}
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
      <button class="btn sub" id="valTpl">기준값 양식 CSV</button><label class="btn sub">기준값 CSV 가져오기<input type="file" id="valFile" accept=".csv,.txt" hidden></label>
      <button class="btn sub" id="valCsv">결과 CSV</button><button class="btn sub" id="valCopy">표 복사</button>
      <button class="btn" id="valHist"${rows.some(r => isFinite(r.ref)) ? '' : ' disabled'}>검증 결과를 이력에 추가</button><button class="btn sub" id="valClear">입력 지우기</button></div>
    <div style="overflow:auto;margin-top:8px"><table id="valTable"><tr><th>항목</th><th class="num">이 프로그램</th><th class="num">± U (95 %)</th><th>기존 방법 값</th><th>± 기존 불확도</th><th class="num">차이</th><th class="num">En</th><th>판정</th></tr>
      ${rows.map(r => { const [, u, d] = VAL_KIND[r.kind]; return `<tr><td>${esc(r.name)}</td><td class="num">${r.kind === 'time' ? fmtT(r.v) : cell(r, r.v, d)}</td><td class="num">${cell(r, r.U, d + 1)} ${u}</td>
        <td><input type="text" data-vref="${r.key}" value="${esc(r.refTxt)}" placeholder="${r.kind === 'time' ? 'HH:MM:SS.ss' : u}" style="width:110px"></td>
        <td><input type="text" data-vrefu="${r.key}" value="${esc(String(r.refUTxt))}" placeholder="${c[VAL_KIND[r.kind][3]]}" style="width:60px"></td>
        <td class="num">${isFinite(r.d) ? `${r.d > 0 ? '+' : ''}${f(r.d, d)} ${u}` : ''}</td><td class="num">${isFinite(r.En) ? f(r.En, 2) : ''}</td>
        <td>${r.ok === null ? '' : r.ok ? '<span style="color:var(--ok);font-weight:600">합격</span>' : '<span style="color:var(--bad);font-weight:600">불합격</span>'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">이착륙·비행이 없습니다.</td></tr>'}</table></div>
    <h3 style="margin-top:12px">이번 자료</h3>${valStatTable(st, 'valStat')}
    <h3 style="margin-top:12px">누적 (이력에 넣은 검증 ${new Set(H.map(r => r.hist)).size}회)</h3>${valStatTable(valStats(H), 'valStatAll')}
    <p class="hint">실제 자료 검증 절차·합격 기준: docs/validation-plan.md. 치우침(평균 차이)이 0 에서 멀면 판정 규칙이나 시각 기준이 기존 방법과 체계적으로 다르다는 뜻입니다.</p></div>`;
}
function valTemplateCsv() {
  return '항목키,항목,기존 방법 값,불확도(95%)\n' + valRows().map(r => [r.key, r.name, r.refTxt, r.refUTxt].map(csvCell).join(',')).join('\n') + '\n';
}
function valImportCsv(text) {
  const items = valItems(), lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  let n = 0;
  const split = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if ((ch === ',' || ch === '\t' || ch === ';') && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
  for (const l of lines.slice(1)) {
    const c = split(l), it = items.find(x => x.key === c[0] || x.name === c[0] || x.name === c[1]);
    if (!it) continue;
    const vi = it.key === c[0] || it.name === c[1] ? 2 : 1;
    if (c[vi] === undefined || c[vi] === '') continue;
    VAL.ref[it.key] = { v: c[vi], U: c[vi + 1] || '' }; n++;
  }
  return n;
}
function valResultCsv() {
  const rows = valRows();
  return '항목키,항목,이 프로그램,U(95%),기존 방법,기존 U,차이,En,판정\n' + rows.map(r => [r.key, r.name, r.kind === 'time' ? fmtClock(r.v) : r.v, r.U, r.refTxt, r.refU, r.d, r.En, r.ok === null ? '' : r.ok ? '합격' : '불합격']
    .map(x => csvCell(typeof x === 'number' ? (isFinite(x) ? +x.toFixed(4) : '') : x)).join(',')).join('\n') + '\n';
}

/* ==================== ③ 사용성 측정 ==================== */
const UX_TASKS = ['T1 자료를 열고 이륙·착륙 결과(지상활주 거리·접지 강하율) 구하기', 'T2 조종방식별 사용 시각표와 비행시간 표 만들기', 'T3 이륙 구간 고도·속도 그림을 발표 자료에 넣기',
  'T4 정해진 시각의 신호 값 3개 읽기', 'T5 보고서(PDF) 만들기'];
const SUS_Q = ['이 프로그램을 자주 쓰고 싶다.', '이 프로그램은 쓸데없이 복잡하다.', '이 프로그램은 쓰기 쉽다.', '이 프로그램을 쓰려면 다른 사람(기술 지원)의 도움이 필요할 것 같다.',
  '이 프로그램의 여러 기능이 잘 어우러져 있다.', '이 프로그램은 앞뒤가 맞지 않는 부분이 너무 많다.', '대부분의 사람이 이 프로그램을 빨리 배울 것이다.', '이 프로그램은 쓰기 매우 번거롭다.',
  '이 프로그램을 쓰면서 자신이 있었다.', '이 프로그램을 쓰기 전에 배워야 할 것이 많았다.'];
const UX_CNT = [['run', '분석 실행'], ['cfg', '설정 바꿈'], ['err', '오류 메시지'], ['open', '파일 열기'], ['exp', '내보내기']];
const UX = { cur: null, lastCfg: null, timer: 0 };
function uxLoad() { const d = loadLS('fta.ux', null); return Object.assign({ v: 1 }, uxClean(d)); }
function uxSave(d) { saveLS('fta.ux', d); }
/* 앱 곳곳에서 부름: 과업이 진행 중일 때만 횟수를 셈 (내용은 남기지 않음) */
function uxEv(type) { if (UX.cur) UX.cur.cnt[type] = (UX.cur.cnt[type] || 0) + 1; }
function uxRun() {
  const now = JSON.stringify(Object.fromEntries(Object.keys(CFG_LABEL).map(k => [k, S.cfg[k]])));
  if (UX.cur && UX.lastCfg) { const a = JSON.parse(UX.lastCfg), b = JSON.parse(now); const n = Object.keys(b).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).length; if (n) UX.cur.cnt.cfg = (UX.cur.cnt.cfg || 0) + n; }
  UX.lastCfg = now; uxEv('run');
}
function susScore(ans) {
  if (!Array.isArray(ans) || ans.length !== 10 || ans.some(x => !(x >= 1 && x <= 5))) return NaN;
  return 2.5 * ans.reduce((a, x, i) => a + (i % 2 === 0 ? x - 1 : 5 - x), 0);
}
/* SUS 점수 해석 (Bangor 등 2009 형용사 척도, 평균 68) */
function susGrade(s) { return !isFinite(s) ? '' : s >= 85 ? '아주 좋음' : s >= 73 ? '좋음' : s >= 68 ? '평균 이상' : s >= 51 ? '보통 (평균 68 아래)' : '나쁨'; }
function uxSummary(d = uxLoad()) {
  const by = {};
  for (const t of d.tasks) { const k = t.task + '\u0000' + t.method; (by[k] = by[k] || []).push(t); }
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
  const tasks = Object.entries(by).map(([k, T]) => { const [task, method] = k.split('\u0000'); const sec = T.map(t => t.sec);
    return { task, method, n: T.length, mean: sec.reduce((a, b) => a + b, 0) / T.length, med: med(sec), ok: T.filter(t => t.result === '성공').length, help: T.filter(t => t.result === '도움 받고 성공').length,
      err: T.reduce((a, t) => a + (t.err || 0), 0) / T.length, run: T.reduce((a, t) => a + (t.run || 0), 0) / T.length, cfg: T.reduce((a, t) => a + (t.cfg || 0), 0) / T.length }; })
    .sort((a, b) => a.task.localeCompare(b.task) || a.method.localeCompare(b.method));
  const sus = {};
  for (const s of d.sus) { (sus[s.method] = sus[s.method] || []).push(s.score); }
  const susSt = Object.entries(sus).map(([method, a]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return { method, n: a.length, mean: m, sd: a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : NaN }; });
  // 같은 과업: 이 프로그램 ÷ 기존 방법 (중앙값 시간)
  const ratio = [...new Set(tasks.map(t => t.task))].map(task => { const p = tasks.find(t => t.task === task && t.method === '이 프로그램'), o = tasks.find(t => t.task === task && t.method === '기존 방법');
    return p && o ? { task, p: p.med, o: o.med, r: p.med / o.med } : null; }).filter(Boolean);
  return { tasks, sus: susSt, ratio };
}
const mmss = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '-';
function renderUx() {
  const d = uxLoad(), Sm = uxSummary(d), cur = UX.cur, pid = loadLS('fta.uxPid', 'P1');
  $('#tool-ux').innerHTML = `<div class="row" style="align-items:flex-start"><div class="card fill" style="min-width:0;overflow:auto"><h2>사용성 측정 <span class="hint">참가자가 과업을 하는 동안 걸린 시간·성공·오류 메시지·재분석·설정 변경 횟수를 이 PC 에만 기록합니다. 화면 내용·자료 값은 남기지 않습니다. 절차: docs/usability-test.md</span></h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label>참가자 <input type="text" id="uxPid" value="${esc(cur ? cur.pid : pid)}" style="width:70px"${cur ? ' disabled' : ''}></label>
      <label>방법 <select id="uxMethod"${cur ? ' disabled' : ''}><option>이 프로그램</option><option>기존 방법</option></select></label>
      <label>과업 <select id="uxTask"${cur ? ' disabled' : ''}>${UX_TASKS.map(t => `<option${cur && cur.task === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
    <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">${cur
      ? `<b>진행 중</b> <span id="uxTimer" style="font-variant-numeric:tabular-nums;font-size:18px">${mmss((Date.now() - cur.t0) / 1000)}</span> <span class="hint">${esc(cur.task)} · ${esc(cur.method)}</span>
         <button class="btn" data-uxend="성공">끝 — 성공</button><button class="btn sub" data-uxend="도움 받고 성공">끝 — 도움 받고 성공</button><button class="btn sub" data-uxend="실패">끝 — 실패·포기</button><button class="btn sub" id="uxCancel">취소</button>`
      : `<button class="btn" id="uxStart">과업 시작 (시간 재기)</button>
         <span class="hint">기존 방법으로 한 과업은 시간을 직접 넣으세요 →</span><input type="text" id="uxManSec" placeholder="걸린 시간 분:초" style="width:100px">
         <select id="uxManRes"><option>성공</option><option>도움 받고 성공</option><option>실패</option></select><input type="number" id="uxManErr" placeholder="실수 수" min="0" style="width:70px"><button class="btn sub" id="uxManAdd">직접 기록</button>`}</div>
    <div class="hint" style="margin-top:8px">${UX_TASKS.map(esc).join('<br>')}</div>
    <h3 style="margin-top:14px">과업 결과 요약</h3>
    ${Sm.tasks.length ? `<table id="uxSum" style="white-space:nowrap"><tr><th>과업</th><th>방법</th><th class="num">n</th><th class="num">평균 시간</th><th class="num">중앙값</th><th class="num">성공</th><th class="num">도움 받고 성공</th>${UX_CNT.slice(0, 3).map(x => `<th class="num">평균 ${x[1]}</th>`).join('')}</tr>
      ${Sm.tasks.map(t => `<tr><td title="${esc(t.task)}">${esc(t.task.slice(0, 2))}</td><td>${esc(t.method)}</td><td class="num">${t.n}</td><td class="num">${mmss(t.mean)}</td><td class="num">${mmss(t.med)}</td><td class="num">${t.ok}/${t.n}</td><td class="num">${t.help}</td><td class="num">${f(t.run, 1)}</td><td class="num">${f(t.cfg, 1)}</td><td class="num">${f(t.err, 1)}</td></tr>`).join('')}</table>` : '<span class="muted">기록이 없습니다.</span>'}
    ${Sm.ratio.length ? `<h3 style="margin-top:12px">기존 방법 대비 시간 (중앙값)</h3><table id="uxRatio"><tr><th>과업</th><th class="num">이 프로그램</th><th class="num">기존 방법</th><th class="num">비율</th></tr>
      ${Sm.ratio.map(x => `<tr><td title="${esc(x.task)}">${esc(x.task.slice(0, 2))}</td><td class="num">${mmss(x.p)}</td><td class="num">${mmss(x.o)}</td><td class="num" style="color:${x.r < 1 ? 'var(--ok)' : 'var(--bad)'}">${f(x.r * 100, 0)} %</td></tr>`).join('')}</table>` : ''}
    <h3 style="margin-top:12px">SUS 점수 <span class="hint">0–100, 일반 소프트웨어 평균 68</span></h3>
    ${Sm.sus.length ? `<table id="uxSus"><tr><th>방법</th><th class="num">n</th><th class="num">평균</th><th class="num">표준편차</th><th>해석</th></tr>${Sm.sus.map(s => `<tr><td>${esc(s.method)}</td><td class="num">${s.n}</td><td class="num">${f(s.mean, 1)}</td><td class="num">${isFinite(s.sd) ? f(s.sd, 1) : '-'}</td><td>${susGrade(s.mean)}</td></tr>`).join('')}</table>` : '<span class="muted">설문 결과가 없습니다.</span>'}
    <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn sub" id="uxCsv"${d.tasks.length || d.sus.length ? '' : ' disabled'}>기록 CSV</button><button class="btn sub" id="uxJson"${d.tasks.length || d.sus.length ? '' : ' disabled'}>기록 파일로 저장 (.json)</button>
      <label class="btn sub">다른 PC 기록 합치기<input type="file" id="uxFile" accept=".json" multiple hidden></label><button class="btn sub" id="uxCopy">표 복사</button><button class="btn sub" id="uxWipe"${d.tasks.length || d.sus.length ? '' : ' disabled'}>기록 모두 지우기</button></div>
    ${d.tasks.length ? `<details style="margin-top:8px"><summary>과업 기록 ${d.tasks.length}개</summary><table>${d.tasks.map((t, i) => `<tr><td>${esc(t.pid)}</td><td>${esc(t.method)}</td><td title="${esc(t.task)}">${esc(t.task.slice(0, 2))}</td><td class="num">${mmss(t.sec)}</td><td>${esc(t.result)}</td><td class="hint">${UX_CNT.map(([k, n]) => `${n} ${t[k] || 0}`).join(' · ')}</td><td><button class="lnk" data-uxdel="${i}">✕</button></td></tr>`).join('')}</table></details>` : ''}
  </div>
  <div class="card" style="flex:0 0 440px;max-width:440px"><h2>SUS 설문 <span class="hint">과업을 다 마친 뒤 참가자가 답함</span></h2>
    <div class="hint">1 = 전혀 아니다 … 5 = 매우 그렇다</div>
    <table id="susForm">${SUS_Q.map((q, i) => `<tr><td>${i + 1}. ${esc(q)}</td><td style="white-space:nowrap">${[1, 2, 3, 4, 5].map(v => `<label style="margin:0 2px"><input type="radio" name="sus${i}" value="${v}">${v}</label>`).join('')}</td></tr>`).join('')}</table>
    <div style="display:flex;gap:6px;align-items:center;margin-top:6px"><label>방법 <select id="susMethod"><option>이 프로그램</option><option>기존 방법</option></select></label><button class="btn" id="susSave">점수 계산 · 저장</button><span id="susOut"></span></div>
  </div></div>`;
  if (cur) $('#uxMethod').value = cur.method;
  uxBadge();
}
/* 과업 중에는 다른 화면에서도 오른쪽 아래에 시간이 보이고, 누르면 이 화면으로 돌아와 끝낼 수 있음 */
function uxBadge() {
  let bd = $('#uxBadge');
  if (!UX.cur) { if (bd) bd.remove(); clearInterval(UX.timer); UX.timer = 0; return; }
  if (!bd) {
    bd = document.createElement('button'); bd.id = 'uxBadge'; bd.className = 'btn'; bd.title = '사용성 측정 화면으로 가서 과업 끝내기';
    bd.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50;box-shadow:0 2px 10px rgba(0,0,0,.25);font-variant-numeric:tabular-nums';
    bd.addEventListener('click', () => { TOOL.sub = 'ux'; showTab('tool'); renderTool(); });
    document.body.appendChild(bd);
  }
  const tick = () => { if (!UX.cur) return uxBadge(); const t = mmss((Date.now() - UX.cur.t0) / 1000); bd.textContent = `⏱ 과업 ${UX.cur.task.slice(0, 2)} ${t} — 끝내기`; const el = $('#uxTimer'); if (el) el.textContent = t; };
  tick(); if (!UX.timer) UX.timer = setInterval(tick, 1000);
}
function uxCsv(d = uxLoad()) {
  return '종류,참가자,방법,과업,시작,걸린 시간(초),결과,' + UX_CNT.map(x => x[1]).join(',') + ',SUS\n' +
    d.tasks.map(t => ['과업', t.pid, t.method, t.task, t.start, t.sec, t.result, ...UX_CNT.map(([k]) => t[k] || 0), ''].map(csvCell).join(',')).concat(
      d.sus.map(s => ['SUS', s.pid, s.method, '', s.when, '', '', ...UX_CNT.map(() => ''), s.score].map(csvCell).join(','))).join('\n') + '\n';
}
function uxClean(d) {
  const s = (x, n = 120) => String(x ?? '').replace(/[<>]/g, '').slice(0, n), nn = x => isFinite(+x) ? +x : 0;
  return { tasks: (Array.isArray(d && d.tasks) ? d.tasks : []).filter(t => t && typeof t === 'object' && isFinite(+t.sec)).map(t => Object.assign({ pid: s(t.pid, 20), method: t.method === '기존 방법' ? '기존 방법' : '이 프로그램', task: s(t.task), start: s(t.start, 40), sec: +t.sec, result: ['성공', '도움 받고 성공', '실패'].includes(t.result) ? t.result : '실패' }, Object.fromEntries(UX_CNT.map(([k]) => [k, nn(t[k])])))),
    sus: (Array.isArray(d && d.sus) ? d.sus : []).filter(x => x && isFinite(+x.score)).map(x => ({ pid: s(x.pid, 20), method: x.method === '기존 방법' ? '기존 방법' : '이 프로그램', when: s(x.when, 40), score: Math.max(0, Math.min(100, +x.score)), ans: Array.isArray(x.ans) ? x.ans.map(nn).slice(0, 10) : [] })) };
}
/* 입력 칸의 change(포커스가 빠질 때) 안에서 바로 다시 그리면 그리는 도중 또 change 가 일어남 → 한 박자 늦추고, 보던 칸으로 포커스를 돌려줌 */
function later(fn) {
  setTimeout(() => {
    const a = document.activeElement, sel = a && ['vref', 'vrefu', 'valu'].map(k => a.dataset && a.dataset[k] !== undefined ? `[data-${k}="${a.dataset[k]}"]` : '').find(Boolean);
    fn(); if (sel) { const el = $(sel); if (el) el.focus(); }
  }, 0);
}
function bindValid() {
  const root = $('#tab-tool');
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    // 검증
    if (b.id === 'valTpl') return download(`${base()}_검증_기준값.csv`, valTemplateCsv());
    if (b.id === 'valCsv') return download(`${base()}_검증_결과.csv`, valResultCsv());
    if (b.id === 'valCopy') return copyTables(['#valTable', '#valStat', '#valStatAll'].filter(x => $(x)));
    if (b.id === 'valClear') { if (!confirm('넣은 기존 방법 값을 모두 지울까요?')) return; VAL.ref = {}; return renderValid(); }
    if (b.id === 'valHist') { const rec = analysisRecord(); TOOL.hist.push(histClean(histEntryFromRecord(rec, (VAL.method ? `검증(${VAL.method}) ` : '검증 ') + base()))); await histSave(); msg('검증 결과를 이력에 넣었습니다. 아래 누적 표와 "비행 비교 · 추세" 에 나옵니다.', 'ok'); return renderValid(); }
    // 사용성
    if (b.id === 'uxStart') { const pid = $('#uxPid').value.trim() || 'P1'; saveLS('fta.uxPid', pid); UX.cur = { pid, method: $('#uxMethod').value, task: $('#uxTask').value, t0: Date.now(), start: new Date().toISOString(), cnt: {} }; UX.lastCfg = null; return renderUx(); }
    if (b.id === 'uxCancel') { UX.cur = null; return renderUx(); }
    if (b.dataset.uxend) { const c = UX.cur; if (!c) return; const d = uxLoad();
      d.tasks.push(Object.assign({ pid: c.pid, method: c.method, task: c.task, start: c.start, sec: Math.round((Date.now() - c.t0) / 100) / 10, result: b.dataset.uxend }, Object.fromEntries(UX_CNT.map(([k]) => [k, c.cnt[k] || 0]))));
      uxSave(d); UX.cur = null; msg(`과업 기록: ${c.task.slice(0, 3)} ${mmss(d.tasks[d.tasks.length - 1].sec)} · ${b.dataset.uxend}`, 'ok'); return renderUx(); }
    if (b.id === 'uxManAdd') { const sec = valParse('dur', $('#uxManSec').value); if (!isFinite(sec) || sec <= 0) return msg('걸린 시간을 분:초(예: 12:30) 로 넣으세요.', 'err');
      const d = uxLoad(), pid = $('#uxPid').value.trim() || 'P1'; saveLS('fta.uxPid', pid);
      d.tasks.push(Object.assign({ pid, method: $('#uxMethod').value, task: $('#uxTask').value, start: new Date().toISOString(), sec, result: $('#uxManRes').value }, Object.fromEntries(UX_CNT.map(([k]) => [k, 0])), { err: +$('#uxManErr').value || 0 }));
      uxSave(d); return renderUx(); }
    if (b.dataset.uxdel !== undefined) { const d = uxLoad(); d.tasks.splice(+b.dataset.uxdel, 1); uxSave(d); return renderUx(); }
    if (b.id === 'susSave') { const ans = SUS_Q.map((q, i) => { const x = $(`input[name="sus${i}"]:checked`); return x ? +x.value : NaN; }); const sc = susScore(ans);
      if (!isFinite(sc)) return msg('SUS 10문항에 모두 답하세요.', 'err');
      const d = uxLoad(); d.sus.push({ pid: $('#uxPid').value.trim() || 'P1', method: $('#susMethod').value, when: new Date().toISOString(), score: sc, ans }); uxSave(d);
      renderUx(); $('#susOut').textContent = `SUS ${f(sc, 1)} (${susGrade(sc)})`; return; }
    if (b.id === 'uxCsv') return download('사용성_기록.csv', uxCsv());
    if (b.id === 'uxJson') return download('사용성_기록.json', JSON.stringify(Object.assign({ type: 'flight-test-usability', ver: 1 }, uxLoad())), 'application/json');
    if (b.id === 'uxCopy') return copyTables(['#uxSum', '#uxRatio', '#uxSus'].filter(x => $(x)));
    if (b.id === 'uxWipe') { if (!confirm('사용성 기록을 모두 지울까요? (먼저 파일로 저장해 두세요)')) return; uxSave({ v: 1, tasks: [], sus: [] }); return renderUx(); }
  });
  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.vref !== undefined || t.dataset.vrefu !== undefined) { const k = t.dataset.vref ?? t.dataset.vrefu, r = VAL.ref[k] = VAL.ref[k] || { v: '', U: '' };
      if (t.dataset.vref !== undefined) r.v = t.value.trim(); else r.U = t.value.trim(); return later(renderValid); }
    if (t.id === 'valMethod') { VAL.method = t.value.trim().slice(0, 60); return; }
    if (t.dataset.valu) { S.cfg[t.dataset.valu] = Math.max(0, +t.value || 0); saveLS('fta.cfg', S.cfg); return later(renderValid); }
    if (t.id === 'valFile' && t.files[0]) { const n = valImportCsv(await t.files[0].text()); t.value = ''; msg(`기존 방법 값 ${n}개를 넣었습니다.`, n ? 'ok' : 'err'); return later(renderValid); }
    if (t.id === 'uxFile') { const d = uxLoad(); let n = 0;
      for (const fl of t.files) { try { const x = uxClean(JSON.parse(await fl.text())); d.tasks.push(...x.tasks); d.sus.push(...x.sus); n += x.tasks.length + x.sus.length; } catch (err) { msg(`${fl.name}: ${err.message}`, 'err'); } }
      t.value = ''; uxSave(d); msg(`사용성 기록 ${n}개를 합쳤습니다.`, 'ok'); return later(renderUx); }
  });
}
