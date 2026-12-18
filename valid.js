// @ts-check
'use strict';
/* 검증 · 사용성 (v0.20)
 * ① 결과 불확도: 이착륙 거리·시각·강하율마다 "몇 ± 몇" 을 계산 (표본 주기·센서 정확도에서)
 * ②③ 검증 비교 · 사용성 측정 화면은 v0.75.1 부터 tool-valid.js (여기는 계산 — 단위 시험 vm)
 * ② 검증 비교: 기존 방법(수작업·다른 도구) 값을 넣으면 차이·En 수(ISO 13528)로 합격 판정, 회차가 쌓이면 치우침·RMS
 * ③ 사용성 측정: 과업 시간·성공·오류·재분석 횟수 기록, SUS 설문, 기존 방법과 비교
 * ④ 기본값과 다른 판정 설정 목록 (결과에 영향을 주는 설정을 한눈에) */

/* ==================== ① 불확도 ==================== */
const UNC_K = 2;                                                  // 포함 계수 (약 95 %)
const SQ12 = Math.sqrt(12);
function sigPeriodOn(sig, k) { const s = sig[k]; return s && isFinite(s.mdt) && s.mdt > 0 ? s.mdt : NaN; }
function sigPeriod(k) { return sigPeriodOn(S.sig, k); }
/* 접지/이륙 시각을 잡은 신호의 기록 주기: 바퀴 WOW 중 가장 느린 것 (없으면 레이더 고도 대체 판정) */
function wowPeriodOn(D) {
  const ks = WHEELS.map(w => w[0]).filter(k => D.sig[k]);
  const p = ks.map(k => sigPeriodOn(D.sig, k)).filter(isFinite);
  return p.length ? Math.max(...p) : (sigPeriodOn(D.sig, 'radalt') || D.grid.dt);
}
function wowPeriod() { return wowPeriodOn(dataOf()); }
const comb = comps => UNC_K * Math.sqrt(comps.reduce((a, c) => a + (isFinite(c[1]) ? c[1] * c[1] : 0), 0));
const ms = kmh => isFinite(kmh) ? Math.abs(kmh) / 3.6 : 0;
/* 한 이벤트의 불확도.  rollU: 지상활주 거리(GS 적분), tU: 이륙/접지 시각, sinkU: 강하율, chk: GS 적분 ↔ 위경도 직선 거리 일치
 * v0.72 (검토 §26 2단계): D = {grid, sig, cfg} 만 읽는 계산 eventUncOn — 전역 S 를 읽지 않음. eventUnc(e) 는 S 자료로 부르고 pipeline.js pipeMemo 로 기억 */
function eventUnc(e) { return pipeMemo(e, 'unc', dataOf(), D => eventUncOn(D, e)); }     // v0.82.1: 불확도 설정을 바꾸면 다시 (전에는 처음 값 그대로)
function eventUncOn(D, e) {
  const c = D.cfg, dt = D.grid.dt, Pw = wowPeriodOn(D), notes = [], perOf = k => sigPeriodOn(D.sig, k);
  const isTO = e.type === 'to';
  const p0 = isTO ? e.pts.R : e.pts.D, p1 = isTO ? e.pts.L : e.pts.E;
  const P0 = isTO ? (e.rollUsed === 'brake' ? perOf('brake') : e.rollUsed === 'mode' ? perOf('mode') : e.rollUsed === 'gs' ? perOf('gs') : Pw) : Pw;
  const P1 = isTO ? Pw : perOf('gs');
  const v0 = ms(p0 && p0.gs), v1 = ms(p1 && p1.gs);
  const roll = [
    [`시작 시각 분해능 (${isTO ? '이륙 시작' : '접지'} 신호 주기 ${f(P0 || dt, 3)} s × ${f(v0, 1)} m/s)`, (P0 || dt) * v0 / SQ12],
    [`끝 시각 분해능 (${isTO ? 'WOW' : 'GS'} 주기 ${f(P1 || dt, 3)} s × ${f(v1, 1)} m/s)`, (P1 || dt) * v1 / SQ12],
    [`공통 시간축 간격 ${f(dt, 3)} s (양 끝)`, Math.hypot(v0, v1) * dt / SQ12],
    [`GS 센서 정확도 ${f(c.uGs, 2)} km/h × ${f(e.rollT, 1)} s`, c.uGs / 3.6 * (isFinite(e.rollT) ? e.rollT : 0)],
  ];
  const a = isTO ? e.R : e.D, b = isTO ? e.L : e.E;
  const gp = gsGapOn(D.grid, c, a, b);
  if (gp.none) notes.push('GS 가 없어 GS 적분 거리를 계산하지 못했습니다');
  else if (gp.lost) notes.push(`GS 공백 ${f(gp.lost, 1)} s 가 거리에서 빠짐. 이 불확도에는 들어 있지 않습니다`);
  else if (gp.filled) notes.push(`GS 공백 ${f(gp.filled, 1)} s 를 직선 보간 (보간 오차는 불확도에 넣지 않음)`);
  const rollU = comb(roll);
  const t = [[`WOW 기록 주기 ${f(Pw, 3)} s (균등 분포)`, Pw / SQ12]];
  const tU = comb(t);
  let sink = null, sinkU = NaN;
  if (!isTO) { sink = [[`높이 센서 정확도 ${f(c.uHt, 2)} m × √2 ÷ ${f(c.sinkWin, 1)} s`, Math.SQRT2 * c.uHt / c.sinkWin]]; sinkU = comb(sink); }
  // GS 적분 ↔ 위경도 직선: 위치 정확도로 본 직선거리 불확도와 합쳐 서로 맞는지
  let chk = null;
  // v0.78.0 GNSS 품질: 활주 동안 최대 HDOP 로 위치 σ 를 키움 (uPos 는 HDOP 1 기준), 나쁜 구간이 있으면 알림
  const gw = typeof gnssWinOn === 'function' ? gnssWinOn(D, a, b) : null, uPos = gw ? gw.uPos : c.uPos;
  if (gw && gw.badDur > 0) notes.push(`활주 중 GNSS 품질 나쁨 ${f(gw.badDur, 1)} s (최소 위성 ${isFinite(gw.satMin) ? gw.satMin : '-'}개 · 최대 HDOP ${isFinite(gw.hdopMax) ? f(gw.hdopMax, 1) : '-'}). 위경도로 본 거리 · 위치는 믿기 어렵습니다`);
  if (isFinite(e.rollGS) && isFinite(e.rollGeo) && e.rollGeo > 20) {
    const geoU = UNC_K * Math.sqrt(2 * uPos * uPos + ((P0 || dt) * v0 / SQ12) ** 2 + ((P1 || dt) * v1 / SQ12) ** 2);
    const lim = Math.hypot(rollU, geoU), d = e.rollGS - e.rollGeo;
    chk = { d, lim, geoU, ok: Math.abs(d) <= lim };
    if (!chk.ok) notes.push(`GS 적분과 직선거리 차이 ${f(d, 1)} m 가 두 불확도 합 ${f(lim, 1)} m 보다 큼. 활주 경로가 휘었거나 GS·위치 오류를 확인하세요`);
  }
  return { roll, rollU, t, tU, sink, sinkU, chk, notes, gnss: gw };
}
const uncTxt = (U, d = 1) => isFinite(U) ? ` ± ${f(U, d)}` : '';
/* 이착륙 상세 표에 붙이는 행 */
function evtUncRows(e) {
  const u = eventUnc(e), R = [];
  const row = (k, v) => R.push(`<tr><td>${k}</td><td class="num">${v}</td></tr>`);
  R.push(`<tr><th colspan="2">불확도 (95 %, k = ${UNC_K}) <span class="hint">센서 정확도는 분석 설정에서</span></th></tr>`);
  row('지상활주 거리 (GS 적분)', `${f(e.rollGS, 1)} ± ${f(u.rollU, 1)} m`);
  for (const [n, x] of u.roll) row(`<span class="hint">└ ${esc(n)}</span>`, `<span class="hint">${f(x, 2)} m</span>`);
  row(e.type === 'to' ? '이륙 시각' : '접지 시각', `${fmtT(e.type === 'to' ? e.pts.L.t : e.pts.D.t)} ± ${f(u.tU, 3)} s`);
  if (u.sink) row('접지 강하율', `${f(e.sink, 2)} ± ${f(u.sinkU, 2)} m/s`);
  if (u.gnss) row('GNSS (활주 중)', `위성 최소 ${isFinite(u.gnss.satMin) ? u.gnss.satMin : '-'} · HDOP 최대 ${isFinite(u.gnss.hdopMax) ? f(u.gnss.hdopMax, 1) : '-'} → 위치 σ ${f(u.gnss.uPos, 2)} m`);
  if (u.chk) row('GS 적분 ↔ 직선거리', `${u.chk.ok ? '<span style="color:var(--ok)">일치</span>' : '<span style="color:var(--bad)">불일치</span>'} (차이 ${f(u.chk.d, 1)} m, 허용 ${f(u.chk.lim, 1)} m)`);
  for (const n of u.notes) R.push(`<tr><td colspan="2" class="hint">⚠ ${esc(n)}</td></tr>`);
  return R;
}
function flightUnc() { const u = wowPeriod() / SQ12; return UNC_K * Math.SQRT2 * u; }

/* ==================== ④ 기본값과 다른 판정 설정 ==================== */
// CFG_LABEL (설정 이름) 은 cfg.js 설정 표의 l (v0.57)
function cfgDiff(c = S.cfg) {
  const show = v => typeof v === 'boolean' ? (v ? '켬' : '끔') : v === '' ? '(없음)' : String(v).replace(/\n/g, ' · ');
  return Object.keys(CFG_LABEL).filter(k => JSON.stringify(c[k]) !== JSON.stringify(DEF_CFG[k])).map(k => ({ k, name: CFG_LABEL[k], def: show(DEF_CFG[k]), cur: show(c[k]) }));
}
function cfgDiffHtml() {
  const d = cfgDiff();
  return `<div style="margin-top:8px"><b>기본값과 다른 판정 설정 ${d.length}개</b> <span class="hint">결과가 예상과 다르면 여기부터 보세요 (분석 설정)</span>${d.length
    ? `<table>${d.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${esc(x.cur)}</td><td class="hint">기본 ${esc(x.def)}</td></tr>`).join('')}</table>` : '<div class="hint">모두 기본값입니다.</div>'}</div>`;
}
