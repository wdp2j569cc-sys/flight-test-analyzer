'use strict';
/* 분석 실행 (열 지정 → 신호 → 시간축 → 사건 → 판정 → 화면 갱신) (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 분석 실행 ---------- */
async function runAnalysis() {
  if (S.busy) return;
  if (!S._uFixing) uxRun();
  posFillReset();                         // 속도 단위 확인 등은 원본 위치로
  for (const d of $$('.plot')) { d._labels = []; d._frozen = null; d._cur = { pts: [] }; }      // 이전 자료의 값 표시·커서·고정 범위
  S.busy = true; $('#btnApply').disabled = true;
  const t0 = performance.now();
  let snap = null;
  try {
    if (!S._uFixing) S.unitNote = '';
    const prevHeader = S.cfg.headerRow, prevSkip = S.cfg.skipRows, prevUnit = S.cfg.tUnit;
    readMapping();
    cfgFromUI();
    S.anaCfg = JSON.parse(JSON.stringify(S.cfg)); cfgPendClear();      // v0.74.1: 이 분석에 쓴 설정 ('다시 분석' 알림 비교)
    if (prevHeader !== S.cfg.headerRow || prevSkip !== S.cfg.skipRows) { await Promise.all(S.files.map(parseFile)); guessMapping(); renderMapping(); readMapping(); }
    if (prevUnit !== S.cfg.tUnit) for (const F of S.files) fileMem(F).cache = {};
    if (!S.files.length) throw new Error('CSV 파일을 여세요.');
    const plan = anaPlan(), ttPlan = anaTtPlan(plan);
    await anaRead(plan, ttPlan);
    snap = stateSnap();                 // 0.96.1: 계산 중 실패하면 분석 전 상태로 되돌림 (app.js)
    anaLock(true);                      // 0.96.0: 계산 단계 사이에 쉬는 동안 반쯤 만든 자료를 화면이 그리지 않게 입력을 막음 (0.96.1: 그리기도 끝난 뒤로 미룸)
    await anaYield('계산 중 (신호 만들기)…');
    const dayNote = anaDayAlign(ttPlan);
    await anaSignals(plan);
    if (anaUnitFix()) {                 // 단위를 바꿔 처음부터 다시 읽음 (한 번만)
      renderMapping(); S.busy = false; S._uFixing = true;
      try { await runAnalysis(); } finally { S._uFixing = false; }
      return;
    }
    const um = unref(S.map.mode);
    S.modeEnum = !!(um && stanagMatch(um.h) && stanagMatch(um.h).e[2] === 'mode');
    if (!Object.keys(S.sig).length) throw new Error('값을 읽은 신호가 없습니다. 열 지정·시간 형식을 확인하세요.');
    const noOv = anaNoOverlap();
    await anaYield('계산 중 (공통 시간축)…');
    await anaSteps(buildGridSteps(), '계산 중 (공통 시간축)…');      // 0.96.1: 신호마다 쉼 (ingest.js)
    raGridMask();       // 레이더 고도 측정 상한 넘은 구간은 공통 시간축에서도 비움 (v0.49)
    await recalcSteps({ data: true }, st => anaYield(`계산 중 (${st.label})…`), PIPE_STAGES, (it, st) => anaSteps(it, `계산 중 (${st.label})…`));     // v0.82: 이착륙 → 연료 · 성능 → 계산 신호 → 모드 → 품질 (순서는 pipeline.js 표 한 곳), 0.96.0 단계 사이 쉼
    await anaYield('화면 준비 중…');
    anaAfter();
    if (S.pendingRecord) await fileHashesReady();      // 재현 확인은 파일 지문을 비교 (0.96.0: 지문은 뒤에서 계산)
    anaDoneMsg(t0, dayNote, noOv);
    snap = null; anaLock(false, true);  // 다 만들었으니 미뤄 둔 그리기는 버리고 한 번에 그림
    anaShow();
  } catch (e) {
    console.error(e);
    if (snap) { stateRestore(snap); snap = null; }      // 0.96.1: 반쯤 만든 자료를 버리고 분석 전 결과로 (미뤄 둔 그리기가 그 결과를 다시 그림)
    msg('오류: ' + (e && e.name === 'RangeError' ? '메모리가 부족합니다. 추가 신호를 줄이거나 공통 시간축 주기를 낮춰 보세요. (' + e.message + ')' : e.message), 'err');
  } finally {
    anaLock(false);
    S.busy = false; $('#btnApply').disabled = $('#btnRun').disabled = !S.files.length; $('#btnRun').title = S.files.length ? '열 지정 적용 & 분석 (Ctrl+Enter)' : '먼저 파일을 여세요 (열기 · 끌어 놓기 · 샘플)';
  }
}

/* 0.96.0 (대용량): 계산 단계 사이 쉼. 쉬는 동안 S.grid · S.sig 가 반쯤 바뀐 상태라 마우스 · 키 입력을 막는다 (style.css body.ana-lock) */
function anaYield(t) { if (t) msg(t); return new Promise(r => { setTimeout(r, 0); }); }
/* 0.96.1: 멈출 수 있는 계산(generator)을 40 ms 씩 돌리고 쉼 */
async function anaSteps(it, label) {
  let t = performance.now();
  for (;;) { const r = it.next(); if (r.done) return r.value; if (performance.now() - t > 40) { await anaYield(label); t = performance.now(); } }
}
/* 잠그는 동안 들어온 그리기(창 크기 · 지문 끝 · 시간 맞춘 그리기)는 anaLater 로 미뤘다가 풀 때 한 번씩. done = 다 만들어 어차피 새로 그리므로 버림 */
const ANA_LATER = new Map();
function anaLocked() { return document.body.classList.contains('ana-lock'); }
function anaLater(k, fn) { if (!anaLocked()) return false; ANA_LATER.set(k, fn); return true; }
function anaLock(on, done = false) {
  document.body.classList.toggle('ana-lock', !!on);
  if (on) return;
  const L = [...ANA_LATER.values()]; ANA_LATER.clear();
  if (!done) for (const fn of L) { try { fn(); } catch (e) { console.error(e); } }
}
for (const ev of ['keydown', 'wheel']) window.addEventListener(ev, e => { if (anaLocked()) { e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true, passive: false });

/* 0.96.1: 설정을 바꿔 다시 계산 (화면 쪽 입구). 공통 시간축이 RECALC_BIG 점 이상이면 분석처럼 단계 사이에 쉬고 입력을 막음
 * (24시간 자료에서 이착륙 방식을 바꾸면 모든 단계가 다시 돌아 약 3 s). 작은 자료는 전처럼 바로 (결과를 곧바로 읽는 곳이 그대로 맞게).
 * after = 다 끝난 뒤 그리기. 돌려줌 Promise(다시 돌린 단계 이름) */
const RECALC_BIG = 3e5;
async function recalcUI(change, after = null) {
  if (!S.grid || S.grid.N < RECALC_BIG || S.busy) { const p = recalc(change); if (after) after(); return p; }
  const snap = stateSnap(); busySet(true); anaLock(true);
  let p = [], ok = false;
  try {
    p = await recalcSteps(change, st => anaYield(`다시 계산 중 (${st.label})…`), PIPE_STAGES, (it, st) => anaSteps(it, `다시 계산 중 (${st.label})…`));
    ok = true;
  } catch (e) { console.error(e); stateRestore(snap); msg('오류: ' + e.message, 'err'); }      // 실패하면 다시 계산 전 결과로
  finally { busySet(false); anaLock(false, ok); }
  if (ok) { if (p.length) msg(`다시 계산했습니다: ${p.map(n => PIPE_STAGES.find(s => s.name === n).label).join(' · ')}`); if (after) after(); }
  return p;
}

/* ---------- 분석 단계 (v0.82.8, 기술 부채 §31 안 5: runAnalysis 를 단계별 함수로 나눔, 동작 · 순서는 그대로) ---------- */
function anaTimeIdx(u, tref) {       // 신호의 시간 열 (따로 지정 없으면 파일 기본 시간 열)
  const t = unref(tref);
  if (t && t.fi === u.fi) return t.ci;
  const ci = autoTime(u.F, u.ci);
  if (ci < 0) throw new Error(`"${u.F.name}" 파일의 기본 시간 열을 지정하세요.`);
  return ci;
}
function anaPlan() {                 // 읽을 열 계획: 열 지정 항목 · 추가 신호 · 이중 계통 짝 열 · 유효 비트 열
  const plan = [];
  for (const fd of FIELDS) {
    const u = unref(S.map[fd.key]); if (!u) continue;
    plan.push({ key: fd.key, F: u.F, ci: u.ci, tci: anaTimeIdx(u, S.tmap[fd.key]), kind: fd.kind, label: fd.label, unit: fd.unit, conv: fieldConv(fd, S.map[fd.key]) });
  }
  for (const r of S.extras) {
    const u = unref(r); if (!u || Object.values(S.map).includes(r)) continue;
    const ie = icdFind(u.h), sc = colScale(r);
    const lab = u.h + (ie && ie.d ? ` · ${ie.d.length > 24 ? ie.d.slice(0, 23) + '…' : ie.d}` : '');
    plan.push({ key: 'x:' + r, F: u.F, ci: u.ci, tci: anaTimeIdx(u, ''), kind: ie && ie.e ? 'disc' : 'cont', label: S.files.length > 1 ? `${lab} (${u.F.name})` : lab, unit: ie && ie.u ? ie.u : '',
      conv: sc ? { k: sc, from: scaleTxt(r, sc) } : null });
  }
  redPlan(plan, anaTimeIdx);      // 이중 계통: 짝 열 · 선택 신호 (redund.js)
  vbPlan(plan, anaTimeIdx);        // 유효 비트 열 (validity.js)
  return plan;
}
function anaTtPlan(plan) {           // 한 파일(묶음) 안에서 시간 열을 여러 개 쓰면, 기본 시간 열(없으면 가장 많이 쓴 열)과의 관계도 읽음
  const ttPlan = [];
  for (const F of S.files.filter(isRep)) {
    const used = plan.filter(p => p.F === F).map(p => p.tci), tcs = [...new Set(used)];
    if (tcs.length < 2) continue;
    const def = F.headers.indexOf(F.tcol), cnt = tc => used.filter(x => x === tc).length;
    const refTc = tcs.includes(def) ? def : tcs.reduce((a, b) => cnt(b) > cnt(a) ? b : a);
    for (const tc of tcs) if (tc !== refTc) ttPlan.push({ F, ci: tc, tci: refTc, kind: 'tt' });
  }
  return ttPlan;
}
/* 0.96.1 (메모리): 원본 값 캐시를 32비트로 둬도 신호 값이 예전과 비트까지 같은 열. 신호는 위경도 · 큰 값이 아니면 어차피 32비트로 줄이므로(buildSignal),
 * 단위 변환이 없으면 같은 값. 단위 변환이 있거나 위경도 · 시간 열이면 64비트 그대로 (ingest.js extractPairs 가 값 크기 1e5 이상도 64비트로 둠) */
function cache32Ok(p) { return p.kind !== 'tt' && !HIGH_PREC.has(p.key) && !p.conv; }
async function anaRead(plan, ttPlan) {   // 파일마다 필요한 열만 한 번에 읽기 (이미 읽은 열은 재사용)
  for (const [fi, F] of S.files.entries()) {
    const mine = [...plan, ...ttPlan].filter(p => members(p.F).includes(F));
    const keep = new Set(mine.map(p => pairKey(p.ci, p.tci, p.kind)));
    const C = fileMem(F).cache; for (const k of Object.keys(C)) if (!keep.has(k)) delete C[k];
    const wide = new Set(mine.filter(p => !cache32Ok(p)).map(p => pairKey(p.ci, p.tci, p.kind)));      // 0.96.1: 이 열을 쓰는 신호 하나라도 64비트가 필요하면 64비트로
    for (const k of wide) if (C[k] && C[k].v instanceof Float32Array) delete C[k];      // 단위 변환을 새로 고른 열은 64비트로 다시 읽음 (처음 읽은 것과 같은 값)
    const need = [...new Map(mine.filter(p => !C[pairKey(p.ci, p.tci, p.kind)])
      .map(p => [pairKey(p.ci, p.tci, p.kind), { key: pairKey(p.ci, p.tci, p.kind), ci: p.ci, tci: p.tci, disc: p.kind === 'disc', tt: p.kind === 'tt', f32: !wide.has(pairKey(p.ci, p.tci, p.kind)) }])).values()];
    if (need.length) await extractPairs(F, need, x => msg(`읽는 중 (${fi + 1}/${S.files.length}) ${F.name} · ${fmtSize(F.blob.size)} · ${Math.round(x * 100)}%`));
  }
}
function anaDayAlign(ttPlan) {       // 시간 열 맞춤 · 자정 넘김 · 날짜가 든 시간 → 파일별 dayShift · dayBase, 알림 글 돌려줌
  // 밤샘 시험: 시각(HH:MM:SS)만 있는 파일끼리 자정 전후로 하루 어긋난 것을 맞춤 (기준 = 파일 시작시각의 중앙값)
  const starts = [], alignNotes = [];
  for (const F of S.files) {
    const nt = alignTimeCols(F, ttPlan.filter(p => members(p.F).includes(F)));
    if (nt.length) alignNotes.push(`${F.name}: ${nt.join(', ')}`);
    const A = fileAlign(F); A.dayShift = 0; A.dayBase = 0; A.st = Infinity;
    for (const [key, c] of Object.entries(fileMem(F).cache)) { const [, tc, kd] = key.split('|'); if (kd !== '2' && c.t.length) { const sh = tShift(F, +tc); A.st = Math.min(A.st, c.t[0] * sh.k + sh.off + (F.toff || 0)); } }
    if (isFinite(A.st)) starts.push(A.st);
  }
  let dayNote = alignNotes.length ? ` · 시간 열 맞춤: ${alignNotes.join(' / ')}` : '';
  if (S.cfg.dayAlign && starts.length) {      // 날짜가 든 시간(유닉스 초·GPS 누적 초·GPS 주 초)도 하루 단위로 맞춤
    // 파일 시작 시각을 24시간 원 위에 놓고, 가장 큰 빈 구간 바로 뒤의 파일을 하루의 시작으로 봄
    // (예: 20:00 시작 파일과 다음 날 09:00 시작 파일 → 09:00 파일을 +1일)
    const moved = [], fs = S.files.filter(F => isFinite(fileAlign(F).st)).map(F => ({ F, tod: ((fileAlign(F).st % 86400) + 86400) % 86400 })).sort((x, y) => x.tod - y.tod);
    const gapsC = fs.map((x, i) => ({ g: (i + 1 < fs.length ? fs[i + 1].tod : fs[0].tod + 86400) - x.tod, next: (i + 1) % fs.length })).sort((x, y) => y.g - x.g);
    let anchor = fs[gapsC[0].next], byOrder = false, bigDay = false;
    if (fs.length > 1 && gapsC[1] && gapsC[0].g < 2 * gapsC[1].g) { anchor = fs.find(x => x.F === S.files.find(F => isFinite(fileAlign(F).st))); byOrder = true; }   // 애매하면 파일 순서
    for (const { F } of fs) {
      const st = fileAlign(F).st, st0 = fileAlign(anchor.F).st, rel = (((st - st0) % 86400) + 86400) % 86400, k = Math.round((st0 + rel - st) / 86400);
      if (k) { fileAlign(F).dayShift = k * 86400; moved.push(`${F.name} ${k > 0 ? '+' : ''}${k}일`); if (Math.abs(k) > 1) bigDay = true; }
    }
    if (moved.length) dayNote += ` · ${bigDay ? '날짜 맞춤(자정 넘김·GPS 주 초·날짜가 든 시간)' : '자정 넘김 맞춤'}: ${moved.join(', ')}${byOrder ? ' (시각만으로는 순서를 정할 수 없어 파일 순서로 맞춤. 확인하세요)' : ''}`;
  }
  { // 날짜가 든 시간 → 첫 자료 날 0시 기준 시각 (화면·보고서는 시각으로 보이므로 결과는 같음)
    let s0 = Infinity; for (const F of S.files) { const A = fileAlign(F); if (isFinite(A.st)) s0 = Math.min(s0, A.st + A.dayShift); }
    const base = isFinite(s0) && (s0 >= 86400 || s0 < 0) ? Math.floor(s0 / 86400) * 86400 : 0;
    if (base) { for (const F of S.files) fileAlign(F).dayBase = -base; if (base >= 30 * 86400) dayNote += ' · 날짜가 든 시간은 그날 0시 기준 시각으로 바꿈'; }
  }
  return dayNote;
}
async function anaSignals(plan) {          // 신호 만들기 → 빈 신호 빼기 → 신호 고치기(sigFixOn) → GS 합성
  for (const F of S.files) fileAlign(F).range = null;
  S.sig = {};
  const pool = new Map();             // 0.96.0: 같은 시각 배열 한 벌 (ingest.js tIntern)
  for (const p of plan) S.sig[p.key] = buildSignal(members(p.F), p, pool);
  await anaYield('계산 중 (신호 고치기)…');        // 0.96.0: 24시간 자료에서 신호 만들기 · 고치기가 각각 1 s 가까이
  S.emptySig = []; for (const [k, s] of Object.entries(S.sig)) if (!s.n) { S.emptySig.push(s.label + ' (' + s.col + ')'); delete S.sig[k]; }
  { // 신호 고치기 (v0.74.1): 순서는 redund.js sigFixOn 한 곳 — 무효·값 고정 샘플 빼기 → 이중 계통 합치기. S.sig 에는 여기서만 넣음
    // v0.82.5 (기술 부채 §31 안 2): 공통 시간축은 아직 안 만들었으므로 grid 없이. 전에는 이전 분석의 시간축을 받아,
    // 값 고정 검사의 보간 공백 기준(2 × 시간축 간격)이 처음 분석(0.1 s 로 봄)과 다시 분석에서 달랐음
    const X = sigFixOn({ sig: S.sig, cfg: S.cfg, grid: null, vbOf: S.vbOf, pairs: S.redPairs, map: S.map });
    Object.assign(S.sig, X.put); S.raCut = X.raCut; S.vb = X.vb; S.frz = X.frz; S.red = X.red; }
  for (const [k, s] of Object.entries(S.sig)) if (!s.n) { S.emptySig.push(`${s.label} (${s.col}): 유효 비트·값 고정으로 모두 뺌`); delete S.sig[k]; }
  { const X = derivedSigsOn(S.sig, S.cfg); for (const k of X.del) delete S.sig[k]; Object.assign(S.sig, X.put); S.sigNote = X.notes; }      // 0.90.9: 지난 분석의 시간축을 넘기지 않음 (sigFixOn 과 같게, 기술 부채 §37 항목 6)
}
function anaUnitFix() {              // 속도 단위 확인: 위경도 이동 속도와 맞지 않으면 단위를 바꾸고 true (다시 읽기), 애매하면 알림만
  const fx = S._uFixing ? null : speedUnitFix();
  const nm = fx && fx.keys.map(k => unref(S.map[k])?.h || k).join('·');
  if (fx && fx.to) {             // 단위를 바꿔 처음부터 다시 읽음 (한 번만)
    mapUnitAuto(fx.keys, fx.to);
    S.unitNote = `속도 단위 자동: ${nm} 열 이름에 단위가 없어 ${fx.from} 로 읽었더니 위경도 이동 속도와 ${f(fx.r, 2)}배 달라 ${fx.to} 로 바꿨습니다(열 지정 표에서 변경 가능)`;
    return true;
  }
  if (fx) S.unitNote = `⚠ ${nm} 속도가 위경도 이동 속도와 ${f(fx.r, 2)}배 다릅니다. 열 지정 표에서 단위를 확인하세요`;
  return false;
}
/* 묶음별 시간 범위 · 겹침 확인 (시각 기준이 다르면 겹치지 않음). 0.94.7: 다른 어느 파일과도 겹치지 않는 묶음만 알리고,
 * 시간대(UTC · 현지 시각) 차이로 보이면 옮길 시간을 S.tzHint[묶음 첫 파일 번호] 에 둠 (파일 표 '적용' 단추) */
function anaNoOverlap() {
  const used = S.files.filter(isRep).map(F => { const rs = members(F).map(m => fileAlign(m).range).filter(Boolean); return rs.length ? { F, r: [Math.min(...rs.map(x => x[0])), Math.max(...rs.map(x => x[1]))], day: fileAlign(F).dayShift } : null; }).filter(Boolean);
  const z = tzShiftOn(used, !!S.cfg.dayAlign);
  S.tzHint = {};
  used.forEach((a, i) => { if (z[i].h) S.tzHint[S.files.indexOf(a.F)] = z[i].h; });
  return used.map((a, i) => ({ name: groupName(a.F), lone: z[i].lone, h: z[i].h })).filter(x => x.lone);
}
function tzHintDrop() { S.tzHint = {}; }
function anaAfter() {                // 시간 그래프 선택 · 단추 켜기
  S.anaMap = JSON.parse(JSON.stringify(loadLS('fta.mapping', {})));     // v0.70: 이 분석에 쓴 열 지정 → 기록 profile.mapping · 다시 분석 알림
  tsSelSet(S.tsSel || TS_TEMPLATES['기본'].sel);
  tsModeSelAll();
  tsRangeSet(null);
  renderMapping();
  pendingNote();
  for (const b of $$('#tabs button')) b.disabled = false;
  for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode', '#btnMlSend', '#btnMlCopy']) $(id).disabled = false;
  $('#btnExpMode').disabled = !S.modes;
}
function anaDoneMsg(t0, dayNote, noOv) {   // 분석 완료 알림 (+ 품질 · 빠진 샘플 · 겹침 · 재현 확인)
  const n = S.ev.TO.length, l = S.ev.LD.length, dur = S.grid.t[S.grid.N - 1] - S.grid.t[0];
  msg(`분석 완료: 이륙 ${n}회 · 접지 ${l}회 · 자료 ${fmtDur(dur)} · 신호 ${Object.keys(S.sig).length}개 · 공통 시간축 ${S.grid.hz} Hz × ${S.grid.N.toLocaleString()}점 · 지상/공중 판단: ${S.ev.wowSrc} (${f((performance.now() - t0) / 1000, 1)}초)`      // 0.80: 중요한 것(이륙 · 접지 수) 먼저 — 띠가 좁아 잘려도 보이게
    + (WHEELS.some(([k]) => S.sig[k]) ? '' : '. WOW 열이 없어 지상/공중 구분이 부정확할 수 있습니다.')
    + (S.ev.rwys.length ? `, 활주로 ${S.ev.rwys.map(G => G.label).join(', ')}` : '') + dayNote + (S.unitNote ? ' · ' + S.unitNote : '') + (S.posFill ? ` · 성긴 위경도 ${S.posFill.dr + S.posFill.hermite}구간을 ${S.posFill.dr ? '속도 적분으로' : '곡선으로'} 채움` : '')
    + (S.files.some(F => fileAlign(F).range && F.toff) ? ` · 시각 보정: ${S.files.filter(F => fileAlign(F).range && F.toff).map(F => `${F.name} ${F.toff > 0 ? '+' : ''}${F.toff} s${F.toffMem ? '(기억된 값)' : ''}`).join(', ')}` : ''), 'ok');
  if (gridCoarse()) msg($('#msg').textContent + ` · ${gridCoarseTxt()}`);
  if (S.quality.summary.warn || S.quality.summary.caution) msg($('#msg').textContent + ` · 데이터 품질: 경고 ${S.quality.summary.warn} · 주의 ${S.quality.summary.caution} (7번 탭)`, S.quality.summary.warn ? 'err' : 'ok');
  const miss = Object.values(S.sig).filter(s => s.missT > 0.05 * (s.n + s.missT));
  if (miss.length) msg($('#msg').textContent + ` ⚠ 값은 있는데 시간 칸이 비어 빠진 샘플이 많은 항목: ${miss.map(s => `${s.label}(${Math.round(100 * s.missT / (s.n + s.missT))}%)`).join(', ')}. 그 항목의 시간 열을 확인하세요.`, 'err');
  if (noOv.length) { const hs = noOv.filter(x => x.h);
    msg($('#msg').textContent + ` ⚠ 다른 파일과 시간이 겹치지 않는 파일: ${noOv.map(x => x.name).join(', ')}. 파일별 시간 열 · 시각 보정을 확인하세요.`
      + (hs.length ? ` 시간대(UTC · 현지 시각)가 다른 것으로 보입니다. 옮기면 겹치는 시간: ${hs.map(x => `${x.name} ${tzTxt(x.h)}`).join(', ')}. 자료 탭 파일 표에서 '적용'을 누르세요.` : ''), 'err'); }
  if (S.pendingRecord) {
    S.repro = compareRecord(pendingRecordTake());
    msg($('#msg').textContent + (S.repro.ok ? ` ✔ 재현 확인: 분석 기록(${S.repro.recCreated.slice(0, 16).replace('T', ' ')})과 결과 ${S.repro.n}개 항목이 모두 같습니다.` : ` ✖ 재현 확인: 분석 기록과 다른 점 ${S.repro.rows.filter(r => !r[4]).length}개. 7번 탭에서 확인하세요.`), S.repro.ok ? 'ok' : 'err');
  }
}
/* 0.96.0: 공통 시간축이 원본보다 성긴지 (긴 비행 · 설정 gridHz). 한계 초과는 원본 샘플로 보므로 빠지지 않음을 알림 */
function gridCoarse(g = S.grid) { return !!(g && g.rawHz && g.hz < g.rawHz * 0.95); }
function gridCoarseTxt(g = S.grid) { return `공통 시간축 ${g.hz} Hz가 원본(최대 ${g.rawHz} Hz)보다 성깁니다. 그래프는 이 간격으로 그리고, 한계 초과 판정은 원본 샘플로 계산합니다`; }
function anaShow() {                 // 결과 보기 단추 · 타임라인 · 개요 탭
  $('#btnRecSave').disabled = false; $('#btnReport').disabled = false; $('#btnDeck').disabled = false; $('#btnFigZip').disabled = false;
  viewReset(); $('#timeline').classList.add('on'); $('#tlNow').textContent = '드래그 = 구간 선택 · 클릭 = 커서 · 더블클릭 = 전체 · 마우스를 올리면 그 시각의 값';
  flowReset(); showTab('ov'); setView(null, 'init'); requestAnimationFrame(drawTimeline);     // 개요는 showTab 에서 한 번만 그림
}
/* 0.94.5 전역 상태 주인: S.busy · S.sig 는 이 파일 (계산 신호는 tools.js derivedAdd · derivedDrop) */
function busySet(on) { S.busy = !!on; }
function dataClear() { S.sig = {}; S.tzHint = {}; gridClear(); }
