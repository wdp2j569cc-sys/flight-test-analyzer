// @ts-check
'use strict';
/* 시험 판정 숫자 · 판정 줄 (v0.68, modea.js 에서 떼어 냄 — docs/architecture-review.md 안 I)
 * 판정 규칙 · 기준 세트(FAA / Part 2 USAR) · 기준 속도 · 이착륙 속도 · 방향 조종 · 측풍 · 중량 · verdictRows. 화면(DOM)을 만지지 않음.
 * 판정 표 그리기 · 시험 정보 · 판정 거르기 · 클릭 처리는 tab-verdict.js. 항목 이름은 MATLAB fta_contract.json 이 기대므로 바꾸지 말 것 */
/* ==================== 시험 판정 요약 (v0.33, 감독관용) ====================
 * 이착륙마다 측정값(± 95 % 불확도)을 합격 기준과 비교해 적합 / 주의 / 부적합 / 판정 보류 / 기준 없음.
 * 판정 규칙(설정 accRule): guard = 불확도 고려(ISO 14253-1 방식 — 값+U ≤ 기준이면 적합, 값−U > 기준이면 부적합, 그 사이는 판정 보류),
 *                          simple = 측정값만 비교. 기준값 0 = 그 항목 기준 없음(값만 보임). */
const VD_ST = { ok: ['적합', 'var(--ok,#1a6e2f)'], warn: ['주의', 'var(--warn,#ff9500)'], bad: ['부적합', 'var(--bad,#ff3b30)'], hold: ['판정 보류', '#8e24aa'], na: ['기준 없음', 'var(--mu,#8e8e93)'] };
function vdXwind(e) {            // 측풍 (AC 25-7D 9.5.2.3, v0.35): 이륙 브레이크 해제 → 50 ft · 착륙 50 ft → 시험 끝, 10 m 보정, 돌풍 포함(가운데 이동평균 최대 |값|)
  return S.grid ? vdXwindOn(e, dataOf()) : NaN;
}
function vdXwindOn(e, D) {       // v0.67 (검토 I′): 자료 D 만 읽음 — evtgeom.js acWindOn (판정 활주로 · 활주 방향 기준, 그림용 활주로 안 씀)
  try { const A = acWindOn(D, e); return A.cross && isFinite(A.cross.gust) ? Math.abs(A.cross.gust) : NaN; } catch (x) { return NaN; }
}
/* ==================== 기준 세트 Part 2 — 군용항공기 표준감항인증기준 Part 2 (USAR, STANAG 4671 과 같음), v0.38 ====================
 * 기체 제원(설정 ac*)으로 속도 하한을 만들고 이착륙마다 비교. 속도는 km/h(CAS) (v0.43 부터, 그 전 설정의 kt 값은 읽을 때 km/h 로 바꿈). 대기속도 열 = CAS/IAS 가 있으면 그것, 없으면 EAS (지상 근처 EAS ≈ CAS).
 * 속도계 위치오차 교정(USAR 1323) 여부는 설정 asCal (v0.52 기본 = 교정 완료) → 근거에 표시. */
const KMH_PER_KT = 1.852, FTS = 0.3048;
function sinkLim(c = S.cfg) { return usarOn(c) ? +c.sinkUsar : +c.sinkWarn; }          // 부적합 강하율 (USAR 473(d) 설계 제한 강하속도 · FAA 25.473 10 ft/s)
function asCalTxt(c = S.cfg) { return c.asCal ? '교정 완료 (USAR 1323)' : '교정 전'; }   // v0.52: 대기속도 위치오차 교정 여부 (설정)
function asSrcIn(sig) { return sig.cas ? 'cas' : sig.eas ? 'eas' : ''; }
function asSrc() { return asSrcIn(S.sig); }
function asSpdOn(D, t) { const k = asSrcIn(D.sig); return k && isFinite(t) ? atOn(D, k, t) : NaN; }         // km/h
/* 풍속 표시 단위 (설정 windUnit: km/h · m/s). 계산·기록은 km/h */
function windU(c = S.cfg) { return c.windUnit === 'ms' ? { k: 1 / 3.6, u: 'm/s' } : { k: 1, u: 'km/h' }; }
const wnd = (v, c) => isFinite(v) ? v * windU(c).k : NaN;
/* 기체 제원 → 기준 속도 (km/h CAS). 필요한 값이 없으면 NaN 과 이유(need) */
function usarLims(c = S.cfg) {
  const multi = c.acEng === 'multi', vs0 = +c.acVs0, vs1 = +c.acVs1, vmc = +c.acVmc, ok = x => x > 0;
  const big = (parts, need) => parts.every(([v]) => ok(v)) ? { v: Math.max(...parts.map(([v, k]) => v * k)), txt: parts.map(([, k, n]) => (k === 1 ? '' : k.toFixed(2) + ' ') + n).join(', ') }
    : { v: NaN, need: need.filter(([v]) => !ok(v)).map(([, n]) => n).join('·') + ' 입력 필요' };
  const L = {
    vr: multi ? big([[vmc, 1.05, 'VMC'], [vs1, 1.10, 'VS1']], [[vmc, 'VMC'], [vs1, 'VS1']]) : big([[vs1, 1, 'VS1']], [[vs1, 'VS1']]),
    v15: multi ? big([[vmc, 1.10, 'VMC'], [vs1, 1.20, 'VS1']], [[vmc, 'VMC'], [vs1, 'VS1']]) : big([[vs1, 1.20, 'VS1']], [[vs1, 'VS1']]),
    vref: multi || ok(vmc) ? big([[vmc, 1, 'VMC'], [vs0, 1.3, 'VS0']], [[vmc, 'VMC'], [vs0, 'VS0']]) : big([[vs0, 1.3, 'VS0']], [[vs0, 'VS0']]),
    xw: ok(vs0) ? { v: 0.2 * vs0, txt: '0.20 VS0' } : { v: NaN, need: 'VS0 입력 필요' },
  };
  for (const k in L) if (isFinite(L[k].v)) L[k].v = +L[k].v.toFixed(2);
  return L;
}
/* 기수 들기(VR) 시점: 피치각 원본 샘플. 활주 앞쪽 절반의 중앙값 = 활주 자세, 이륙 순간에서 거꾸로 가며 활주 자세 + vrPitch° 를 처음 넘은 곳(직선 보간) */
function rotationTOn(e, D) {      // v0.55: 자료 D 를 받는 판 (Node 시험)
  const p = D.sig.pitch; if (!p || !e.pts.R || !e.pts.L) return null;
  const tR = e.pts.R.t, tL = e.pts.L.t, j0 = lowerBound(p.t, tR), j1 = Math.min(p.n - 1, lowerBound(p.t, tL));
  const base = []; for (let j = j0; j < p.n && p.t[j] <= tR + 0.5 * (tL - tR); j++) if (isFinite(p.v[j])) base.push(p.v[j]);
  if (base.length < 3 || j1 <= j0) return null;
  base.sort((a, b) => a - b); const b0 = base[base.length >> 1], thr = b0 + (+D.cfg.vrPitch || 1);
  if (!(p.v[j1] > thr)) return null;                         // 이륙 순간에도 안 들림
  for (let j = j1; j > j0; j--) if (isFinite(p.v[j - 1]) && p.v[j - 1] <= thr && p.v[j] > thr)
    return { t: p.t[j - 1] + (thr - p.v[j - 1]) * (p.t[j] - p.t[j - 1]) / (p.v[j] - p.v[j - 1]), base: b0, thr };
  return null;
}
/* 이륙 지상활주 시작 기준 글 (브레이크 해제를 못 찾아 다른 기준을 쓰면 경고). v0.74.1: ingest.js 에서 옮김 — 자료 D 만 읽음 */
function rollRefTxtOn(e, D) {
  const c = D.cfg, RN = { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: `GS > ${c.rollGs} km/h` };
  if (e.rollUsed === 'brake') return { ok: true, txt: '브레이크 해제부터' + (e.brakeAuto ? ` (해제 값 ${e.brakeRel} 자동)` : '') };
  if (e.rollUsed === c.rollRef) return { ok: true, txt: `${RN[e.rollUsed]}부터 (설정)` };
  return { ok: false, txt: `브레이크 해제를 찾지 못해 ${RN[e.rollUsed] || '이륙 시점'}부터${D.sig.brake ? ` (브레이크 해제 값 ${c.brakeRel} 확인)` : ' (브레이크 열 없음)'}` };
}
/* 이착륙 속도 (km/h CAS): VR · VLOF · V15m(이륙완료 높이) · 접근(기준높이 통과 직전 apprWin 초 최소) · 접지 */
function evSpeedsOn(e, D) {
  const o = { src: asSrcIn(D.sig) }, sp = t => asSpdOn(D, t);
  if (e.type === 'to') {
    const rt = rotationTOn(e, D); o.tR = rt ? rt.t : NaN; o.vr = rt ? sp(rt.t) : NaN;
    o.vlof = sp(e.pts.L && e.pts.L.t); o.v15 = sp(e.pts.C && e.pts.C.t);
  } else {
    const tA = e.pts.A && e.pts.A.t, w = Math.max(0, +D.cfg.apprWin || 0), s = D.sig[o.src];
    o.vgate = sp(tA); o.vapp = o.vgate;
    if (s && isFinite(tA)) for (let j = lowerBound(s.t, tA - w); j < s.n && s.t[j] < tA; j++) { const v = s.v[j]; if (isFinite(v) && !(v >= o.vapp)) o.vapp = v; }
    o.vtd = sp(e.pts.D && e.pts.D.t);
  }
  return o;
}
function evSpeeds(e) { return evSpeedsOn(e, dataOf()); }
/* USAR 233(b): 접지부터 GS 가 접지 GS 의 50 % 아래로 줄 때까지 최대 중심선 편차 (위치 튐 한두 샘플은 중앙값으로 무시) */
function dirCtlOn(e, D) {
  const g = D.grid, V = g && g.v, G = e.rwy; if (!V || !V.lat || !V.lon || !V.gs || !G || e.type !== 'ld') return null;
  const gs0 = e.pts.D && e.pts.D.gs; if (!(gs0 > 0)) return null;
  const cr = [], a = e.D; let b = a;
  while (b < g.N - 1 && !(isFinite(V.gs[b]) && V.gs[b] < 0.5 * gs0)) b++;
  for (let i = a; i <= b; i++) cr.push(rwyPos(G, V.lat[i], V.lon[i], e.dir).cross);
  const hw = Math.max(2, Math.ceil(3 * ((D.sig.lat && D.sig.lat.mdt) || 0) / g.dt)); let mx = NaN;
  for (let i = 0; i < cr.length; i++) { const w = cr.slice(Math.max(0, i - hw), i + hw + 1).filter(isFinite).sort((p, q) => p - q); if (!w.length) continue;
    const x = w[w.length >> 1]; if (!(Math.abs(x) <= Math.abs(mx))) mx = x; }
  return { max: mx, gs0, gs50: 0.5 * gs0, t1: g.t[b], reached: isFinite(V.gs[b]) && V.gs[b] < 0.5 * gs0 };
}
function dirCtl(e) { return dirCtlOn(e, dataOf()); }
function xwSpd(e) {              // 233(a) 측풍 실증: AC 25-7D 구간 평균 |측풍| (10 m) km/h
  return S.grid ? xwSpdOn(e, dataOf()) : NaN;
}
function xwSpdOn(e, D) {         // v0.67 (검토 I′): 자료 D 만 읽음
  try { const A = acWindOn(D, e); return A.cross && isFinite(A.cross.mean) ? Math.abs(A.cross.mean) : NaN; } catch (x) { return NaN; }
}
/* 분석 기록: 기준 세트 · 기체 제원 · 기준 속도 (MATLAB fta_usar · Python usar_check 가 같은 규칙으로 다시 판정) */
function critRec() {
  const c = S.cfg, L = usarLims();
  return { set: usarOn() ? 'USAR' : 'FAA', rule: c.accRule, aircraft: { engines: c.acEng, baseWeight: +c.acBaseW, payload: PAY_KEYS.map(k => +c[k] || 0), mtow: +c.acMtow, mlw: +c.acMlw, wingArea: +c.acWingS, VS0: +c.acVs0, VS1: +c.acVs1, VMC: +c.acVmc, VREF: +c.acVref, DH: +c.acDh },
    speedUnit: 'km/h', windUnit: windU().u, sinkLimit: sinkLim(), sinkCaution: +c.sinkCaution, vrPitch: +c.vrPitch, apprWin: +c.apprWin,
    limits: Object.fromEntries(Object.entries(L).map(([k, x]) => [k, isFinite(x.v) ? x.v : null])) };
}
function spRec(e) { return spRecOn(dataOf(), e); }
function spRecOn(D, e) {          // 기록 speeds (v0.73.1: 자료 D 만 읽음)
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null, o = evSpeedsOn(e, D), out = { source: o.src || null };
  for (const k of ['vr', 'tR', 'vlof', 'v15', 'vgate', 'vapp', 'vtd']) if (k in o) out[k] = r(o[k]);
  if (e.type === 'ld') { const d = dirCtlOn(e, D); out.dirCtl = d ? { maxCross: r(d.max), gs50: r(d.gs50), reached: d.reached } : null; }
  out.xwind = r(xwSpdOn(e, D));
  { const P = e.type === 'to' ? e.pts.R : e.pts.D, W = acWeightAtOn(D, P ? P.t : NaN); out.weight = { w: r(W.w), base: r(W.base), payload: r(W.payload), parts: Object.fromEntries(W.parts.map(x => [x.k, r(x.v)])), t: r(P && P.t) }; }
  return out;
}
/* 중량 (v0.39): 기준중량(연료·제빙액을 뺀 기체 고유 중량, 입력) + 임무장비 1~4 (0.91.0, 입력, 0 = 없음) + 연료 좌·중앙·우 + 제빙액 (kg, 자료).
 * 탱크별 열이 하나도 없고 '연료량' 전체 열만 있으면 그것을 씀. 자료에 있는 열 중 하나라도 그 시각 값이 없으면 NaN (빠뜨리고 더하지 않음) */
const PAY_KEYS = ['acPay1', 'acPay2', 'acPay3', 'acPay4'];      // 임무장비 1~4 설정 키 (0.92.0: 자료 열 pay{i} 가 있으면 그 칸은 자료 값 = 중량 항목, 설정은 빼서 두 번 더하지 않음)
function wtPartsIn(sig) { return fuelTanksOn(k => !!sig[k]).weight; }      // 중량 항목: 연료 탱크 규칙 한 곳 (params.js fuelTanksOn)
/* 0.92.1: 중량 항목 값. 연료 · 제빙액 · 임무장비는 천천히 바뀌거나(연료량) 조종사가 넣을 때만 기록되는(임무장비) 값이라
 *  그 시각에 보간할 이웃 샘플이 없으면(드문 기록 · 공백 · 빈 칸) 그 앞 마지막 값을 그대로 씀. 앞에 값이 없으면 뒤 첫 값 (WT_LEAD 초 안).
 *  돌려주는 held = 값을 가져온 샘플 시각 (그 시각 값이면 NaN) */
const WT_LEAD = 120;
function wtValAt(D, k, t) {
  const v = atOn(D, k, t); if (isFinite(v) || !isFinite(t)) return { v, held: NaN };
  const s = D.sig[k]; if (!s || !s.n) return { v: NaN, held: NaN };
  let j = Math.min(lowerBound(s.t, t), s.n) - 1; if (j + 1 < s.n && s.t[j + 1] === t) j++;
  for (; j >= 0; j--) if (isFinite(s.v[j])) return { v: s.v[j], held: s.t[j] };
  for (let q = lowerBound(s.t, t); q < s.n && s.t[q] - t <= WT_LEAD; q++) if (isFinite(s.v[q])) return { v: s.v[q], held: s.t[q] };
  return { v: NaN, held: NaN };
}
function acWeightAtOn(D, t) {
  const base = +D.cfg.acBaseW, data = {};
  const parts = wtPartsIn(D.sig).map(([k, n]) => Object.assign({ k, n }, wtValAt(D, k, t)))
    .filter(x => !/^pay\d$/.test(x.k) || (isFinite(x.v) && (data[x.k] = 1)));       // 임무장비 자료: 값이 있으면 자료 우선, 없으면 그 칸은 입력 값
  const pays = PAY_KEYS.map((k, i) => ({ k, n: `임무장비 ${i + 1}`, v: +D.cfg[k] })).filter((x, i) => x.v > 0 && !data[`pay${i + 1}`]), payload = pays.reduce((a, x) => a + x.v, 0);
  const fl = parts.reduce((a, x) => a + x.v, 0), miss = parts.filter(x => !isFinite(x.v)).map(x => x.n);
  return { base, pays, payload, parts, fluids: parts.length ? fl : NaN, w: base > 0 && parts.length && isFinite(fl) ? base + payload + fl : NaN, held: parts.filter(x => isFinite(x.held)),
    why: !(base > 0) ? '기준중량 입력 필요' : !parts.length ? '연료·제빙액 열 없음' : !isFinite(fl) ? `그 시각 앞뒤로 값 없음: ${miss.join(' · ')}` : '' };
}
function acWeightAt(t) { return acWeightAtOn(dataOf(), t); }
function evWeightOn(D, e) { const P = e.type === 'to' ? e.pts.R : e.pts.D; return acWeightAtOn(D, P ? P.t : NaN); }   // 이륙 = 이륙 시작(브레이크 해제), 착륙 = 접지
function evWeight(e) { return evWeightOn(dataOf(), e); }
function wtTxt(W) { return [...W.pays, ...W.parts].map(x => `${x.n} ${f(x.v, 1)}`).join(' + '); }
function wtRow(R, nm, e, D) {
  const W = evWeightOn(D, e), to = e.type === 'to', lim = +(to ? D.cfg.acMtow : D.cfg.acMlw), idx = (to ? D.ev.TO : D.ev.LD).indexOf(e);
  if (!W.parts.length && !(W.base > 0)) return;
  const st = !isFinite(W.w) || !(lim > 0) ? 'na' : W.w <= lim ? 'ok' : to ? 'bad' : 'warn';
  R.push({ ev: nm, type: e.type, idx, item: `${to ? '이륙 중량 (이륙 시작)' : '착륙 중량 (접지)'}`, val: isFinite(W.w) ? +W.w.toFixed(1) : null, U: null, unit: 'kg',
    lim: lim > 0 ? `≤ ${lim} (${to ? '최대이륙중량' : '설계착륙중량'})` : `${to ? '최대이륙중량' : '설계착륙중량'} 입력 필요`, st,
    basis: (W.why ? W.why + ' · ' : `기준중량 ${f(W.base, 1)} + ${wtTxt(W)} · `) + (to ? 'USAR 25 최대중량' : st === 'warn' ? 'USAR 473(b) 설계착륙중량 초과: 과중량 착륙(구조 점검 대상)' : 'USAR 473(b) 설계착륙중량') });
}
function usarRows(row, R, c) {     // 기체 제원 점검 (한 번): USAR 73
  const L = usarLims(c), vref = +c.acVref;
  R.push({ ev: '기체 제원', type: '', idx: -1, item: `기준 착륙접근속도 VREF (${c.acEng === 'multi' ? '다발' : '단발'})`, val: vref > 0 ? vref : null, U: null, unit: 'km/h',
    lim: isFinite(L.vref.v) ? `≥ ${L.vref.v} (${L.vref.txt})` : L.vref.need, st: !(vref > 0) ? 'na' : isFinite(L.vref.v) ? (vref >= L.vref.v ? 'ok' : 'bad') : 'na', basis: 'USAR 73 기체 제원 설정 값 점검' });
}
/* 판정 줄 (v0.74.1: 자료 D 만 읽음 — Node 단위 시험). D = dataOf() + ev · quality, 고를 수 있는 기억 함수 unc · att · dyn · exc (화면은 이미 계산한 것을 씀) */
// 0.90.1 판정 지점 표시 (설계 2026-12-15 그래프 읽기): 이착륙 e 의 판정 줄 → 그래프 위 점 [{ t, key, item, text, st }]. 지점 · 신호가 없으면 뺌 (최대 중심선 편차는 시각을 기록하지 않아 뺌)
/** @type {[string, (e: any, D: any) => number, (D: any) => string][]} */
const VD_MARK = [['접지 강하율', (e, D) => e.pts.D && e.pts.D.t, D => D.sig.vs ? 'vs' : D.sig.radalt ? 'radalt' : ''], ['접지 하중 nz', (e, D) => e.pts.D && e.pts.D.t, () => 'nz'],
  ['기수 들기 속도 VR', (e, D) => (rotationTOn(e, D) || {}).t, D => asSrcIn(D.sig)], ['15 m 높이 속도 V15m', (e, D) => e.pts.C && e.pts.C.t, D => asSrcIn(D.sig)]];
function vdMarksOn(D, e) {
  if (!e || !e.pts || !D.ev) return [];
  const idx = (e.type === 'to' ? D.ev.TO : D.ev.LD).indexOf(e), out = [];
  for (const r of verdictRowsOn(D)) {
    if (r.type !== e.type || r.idx !== idx) continue;
    const m = VD_MARK.find(([p]) => r.item.startsWith(p)); if (!m) continue;
    const t = m[1](e, D), key = m[2](D); if (!isFinite(t) || !key || !D.sig[key]) continue;
    const nm = VD_ST[r.st] ? VD_ST[r.st][0] : r.st, mk = { ok: '✔', warn: '!', hold: '!', bad: '✖' }[r.st] || '·';
    out.push({ t, key, alt: key === 'cas' || key === 'eas' ? ['eas', 'cas', 'gs'] : [], item: r.item, st: r.st, text: `${mk} ${r.item.replace(/ \(.*\)$/, '')}: 측정 ${r.val == null ? '-' : r.val} ${r.unit} · 기준 ${r.lim} · ${nm}` });
  }
  return out;
}
// 0.90.1 그래프 아래 한 줄 요약 (설계 2026-12-15): 구간 [t0, t1] 의 최고 고도 · 최대 대기속도 · 그 구간 사건(이륙 = 이륙 순간, 착륙 = 접지)의 판정 수
function rangeSummaryOn(D, r) {
  const mx = k => { const s = D.sig[k]; if (!s || !s.t) return NaN; let m = -Infinity; for (let i = lowerBound(s.t, r[0]); i < s.t.length && s.t[i] <= r[1]; i++) if (s.v[i] > m) m = s.v[i]; return m; };
  const num = (v, u) => `${Math.round(v).toLocaleString('en-US')}${u ? ' ' + u : ''}`, P = [];
  const ak = ['alt_msl', 'alt_wgs', 'radalt'].find(k => isFinite(mx(k))), sk = ['eas', 'cas'].find(k => isFinite(mx(k)));
  if (ak) P.push(`최고 ${ak === 'radalt' ? '레이더 고도' : '고도'} ${num(mx(ak), D.sig[ak].unit)}`);
  if (sk) P.push(`최대 ${sk.toUpperCase()} ${num(mx(sk), D.sig[sk].unit)}`);
  const inR = row => { const e = row.type === 'to' ? D.ev.TO[row.idx] : row.type === 'ld' ? D.ev.LD[row.idx] : null, p = e && (e.type === 'to' ? e.pts.L : e.pts.D);
    return !!p && p.t >= r[0] && p.t <= r[1]; };
  const V = D.ev ? verdictRowsOn(D).filter(inR) : [], n = st => V.filter(x => x.st === st).length;
  P.push(`판정 ${n('bad') ? `부적합 ${n('bad')} · ` : ''}주의 ${n('warn')} · 확인 필요 ${n('hold')}`);
  return '이 구간: ' + P.join(' · ');
}
function verdictRows() { return S.ev ? verdictRowsOn(verdictData()) : []; }
function verdictData() { return Object.assign(dataOf(), { ev: S.ev, quality: S.quality, unc: eventUnc, att: evAttitude, dyn: ldDyn, exc: excResult }); }
// 이륙 판정 줄 (verdictRowsOn 에서 나눔, v0.82.16)
function vdToRowsOn(V, e, nm, U) {
  const { D, c, row, us, ULim, up, lo } = V;
  row({ ev: nm, e, item: '지상활주 거리 (GS 적분)', val: e.rollGS, U: U.rollU, unit: 'm', lim: c.accToRoll > 0 ? `≤ ${c.accToRoll} m` : '-', st: up(e.rollGS, U.rollU, +c.accToRoll), basis: '합격 기준 (설정)' });
  const rr = rollRefTxtOn(e, D);
  row({ ev: nm, e, item: '이륙시작 기준', val: NaN, U: NaN, unit: '', lim: '브레이크 해제', st: rr.ok ? 'ok' : 'warn', basis: rr.txt });
  if (us) {
    const sp = evSpeedsOn(e, D), src = sp.src ? `${D.sig[sp.src].label} · ${asCalTxt(c)}` : '대기속도 열 없음';
    const spd = (item, v, L, basis, extra = '') => row({ ev: nm, e, item, val: v, U: NaN, unit: 'km/h', lim: isFinite(L.v) ? `≥ ${L.v} (${L.txt})` : L.need, st: isFinite(L.v) ? lo(v, NaN, L.v) : 'na', basis: `${basis} · ${src}${extra}` });
    if (D.sig.pitch) spd('기수 들기 속도 VR', sp.vr, ULim.vr, `USAR 51(a)(${c.acEng === 'multi' ? 1 : 2})`, isFinite(sp.vr) ? ` · 피치 +${c.vrPitch}° 시점` : ' · 피치가 안 들려 시점 못 찾음');
    else row({ ev: nm, e, item: '기수 들기 속도 VR', val: NaN, U: NaN, unit: 'km/h', lim: isFinite(ULim.vr.v) ? `≥ ${ULim.vr.v} (${ULim.vr.txt})` : ULim.vr.need, st: 'hold', basis: `USAR 51(a) · 피치각 열이 없어 기수 들기 시점을 못 찾음. 이륙 순간 속도 VLOF ${f(sp.vlof, 1)} km/h 참고` });
    spd(`15 m 높이 속도 V15m (${e.href} ${c.toHeight} m)`, sp.v15, ULim.v15, `USAR 51(b)(${c.acEng === 'multi' ? 1 : 2})`, +c.toHeight === 15 ? '' : ` · 이륙완료 높이 설정이 ${c.toHeight} m (15 m 아님)`);
  }
}
// 착륙 판정 줄
function vdLdRowsOn(V, e, nm, U) {
  const { D, c, R, row, us, up, lo } = V;
  const s = e.sink, su = U.sinkU, warn = sinkLim(c), cau = +c.sinkCaution;
  let st = up(s, su, warn);
  if (st === 'ok' && isFinite(s) && cau > 0 && s > cau) st = 'warn';
  row({ ev: nm, e, item: `접지 강하율 (직전 ${c.sinkWin} s)`, val: s, U: su, unit: 'm/s', lim: `주의 > ${cau} · 부적합 > ${warn}`, st,
    basis: us ? `USAR 473(d) 설계 제한 강하속도 ${f(warn / FTS, 1)} ft/s · 주의 ${f(cau / FTS, 1)} ft/s (설정)` : 'AC 25-7 (6 ft/s) · 14 CFR 25.473 (10 ft/s)', d: 2 });
  if (us) {
    const sp = evSpeedsOn(e, D), src = sp.src ? `${D.sig[sp.src].label} · ${asCalTxt(c)}` : '대기속도 열 없음';
    row({ ev: nm, e, item: `접근 속도 (${c.ldHeight} m 통과 전 ${c.apprWin} s 최소)`, val: sp.vapp, U: NaN, unit: 'km/h', lim: isFinite(+c.acVref) && +c.acVref > 0 ? `≥ VREF ${+c.acVref}` : 'VREF 입력 필요',
      st: +c.acVref > 0 ? lo(sp.vapp, NaN, +c.acVref) : 'na', basis: `USAR 75(a) · ${src}${+c.ldHeight === 15 ? '' : ` · 접근 기준 높이 설정이 ${c.ldHeight} m (15 m 아님)`}` });
    const dc = dirCtlOn(e, D), lim = +c.accCross > 0 ? +c.accCross : e.rwy ? (e.rwy.width > 0 ? e.rwy.width : +c.rwyWidth > 0 ? +c.rwyWidth : 0) / 2 : 0;
    if (dc) row({ ev: nm, e, item: `방향 조종: 접지~GS 50 % (${f(dc.gs50, 0)} km/h) 최대 중심선 편차`, val: Math.abs(dc.max), U: NaN, unit: 'm', lim: lim > 0 ? `≤ ${lim} m${+c.accCross > 0 ? '' : ' (활주로 폭 절반)'}` : '-',
      st: !dc.reached ? 'warn' : up(Math.abs(dc.max), NaN, lim), basis: dc.reached ? 'USAR 233(b)' : 'USAR 233(b) · 자료 안에서 GS 가 접지 속도의 50 % 아래로 줄지 않음' });
  }
  if (D.sig.nz) row({ ev: nm, e, item: '접지 하중 nz', val: e.nzPk, U: NaN, unit: 'g', lim: `< ${c.nzHard}`, st: isFinite(e.nzPk) ? (e.nzPk >= c.nzHard ? 'bad' : 'ok') : 'na', basis: '하드랜딩 의심 기준 (설정)', d: 2 });
  const nb = e.bounce ? e.bounce.n : 0;
  row({ ev: nm, e, item: '바운스', val: nb, U: NaN, unit: '회', lim: `≤ ${+c.accBounce || 0}회`, st: nb > (+c.accBounce || 0) ? 'warn' : 'ok', basis: us ? 'USAR 75(c) 튐 · 합격 기준 (설정)' : '합격 기준 (설정)', d: 0 });
  ldDynRowsOn(row, nm, e, D);     // 퍼포이징 · 지상 루프 (usar2.js, v0.52)
  if (e.pts.D && isFinite(e.pts.D.along) && isFinite(e.pts.D.cross)) {
    const B = tdBoxOn(c, e.pts.D.along, e.pts.D.cross), { aim, bl, bc } = B;     // v0.82.4: 상자 판단은 core.js 한 곳
    R.push({ ev: nm, type: e.type, idx: D.ev.LD.indexOf(e), item: '접지점 (시단 거리 / 중심선 편차)', val: `${f(e.pts.D.along, 1)} / ${f(e.pts.D.cross, 1)}`, U: null, unit: 'm',
      lim: B.on ? `${aim} ± ${bl} / ± ${bc}` : '-', st: B.on ? (B.inside ? 'ok' : 'warn') : 'na', basis: '목표 상자 (이착륙 탭 접지점 분산)' });
  }
  row({ ev: nm, e, item: '착륙 지상활주 거리 (GS 적분)', val: e.rollGS, U: U.rollU, unit: 'm', lim: c.accLdRoll > 0 ? `≤ ${c.accLdRoll} m` : '-', st: e.rollTrunc ? 'warn' : up(e.rollGS, U.rollU, +c.accLdRoll), basis: e.rollTrunc ? '착륙활주가 자료 끝에서 끊김' : '합격 기준 (설정)' });
}
// 이착륙 공통 판정 줄: 중량 · 자세 · 중심선 · 측풍
function vdEventRowsOn(V, e, nm) {
  const { D, c, R, row, us, ULim, up, WU } = V;
  const cr = isFinite(e.maxCross) ? Math.abs(e.maxCross) : NaN;
  wtRow(R, nm, e, D);
  attRowsOn(row, nm, e, D);          // 이착륙 자세 · 크랩각 (limits.js)
  row({ ev: nm, e, item: '지상활주 중 최대 중심선 편차', val: cr, U: NaN, unit: 'm', lim: c.accCross > 0 ? `≤ ${c.accCross} m` : '-', st: up(cr, NaN, +c.accCross), basis: '합격 기준 (설정)' });
  const xw = D.grid ? vdXwindOn(e, D) : NaN;              // 측풍 상한(accXwind)은 풍속 표시 단위(WU)로 넣음
  if (isFinite(xw)) row({ ev: nm, e, item: '최대 측풍 (AC 25-7D 구간, 10 m, 돌풍 포함)', val: wnd(xw, c), U: NaN, unit: WU.u, lim: c.accXwind > 0 ? `≤ ${c.accXwind} ${WU.u}` : '-', st: up(wnd(xw, c), NaN, +c.accXwind), basis: '측풍 한계 (설정)' });
  if (us) { const xk = D.grid ? xwSpdOn(e, D) : NaN;
    if (isFinite(xk)) R.push({ ev: nm, type: e.type, idx: (e.type === 'to' ? D.ev.TO : D.ev.LD).indexOf(e), item: '90° 측풍 실증 (AC 25-7D 구간 평균, 10 m)', val: +wnd(xk, c).toFixed(1), U: null, unit: WU.u,
      lim: isFinite(ULim.xw.v) ? `≥ ${+wnd(ULim.xw.v, c).toFixed(2)} (${ULim.xw.txt}${WU.u === 'km/h' ? '' : ` = ${ULim.xw.v} km/h`})` : ULim.xw.need, st: isFinite(ULim.xw.v) && xk >= ULim.xw.v ? 'ok' : 'na',
      basis: isFinite(ULim.xw.v) ? (xk >= ULim.xw.v ? 'USAR 233(a) 이 시험으로 0.2 VS0 측풍 실증' : 'USAR 233(a) 측풍이 0.2 VS0 보다 약해 실증 자료로는 못 씀 (부적합 아님)') : 'USAR 233(a)' }); }
}
/** @param {FtaData} D */
function verdictRowsOn(D) {
  if (!D.ev || !D.grid) return [];      // v0.82.1: 새 파일을 읽는 중(시간축 없음)에 늦게 온 화면 그리기는 빈 줄
  const c = D.cfg, R = [], rule = c.accRule || 'guard', u = e => (D.unc ? D.unc(e) : eventUncOn(D, e));
  // v0.82.11 (기술 부채 §32 안 2): 판정 줄 추가는 인자 10개 대신 이름 붙은 객체 하나 (순서 실수 방지)
  const row = ({ ev, e, item, val, U, unit, lim, st, basis, d = 1 }) => R.push({ ev, type: e ? e.type : '', idx: e ? (e.type === 'to' ? D.ev.TO : D.ev.LD).indexOf(e) : -1, item,
    val: isFinite(val) ? +(+val).toFixed(d) : null, U: isFinite(U) && U > 0 ? +(+U).toFixed(d) : null, unit, lim, st, basis });
  const us = usarOn(c), ULim = usarLims(c), up = (v, U, lim) => vdUpper(v, U, lim, rule), lo = (v, U, lim) => vdLower(v, U, lim, rule), WU = windU(c);
  const V = { D, c, R, row, us, ULim, up, lo, WU };
  if (us) usarRows(row, R, c);
  rtoGaRowsOn(row, R, D);        // 이륙 포기 · 복행 (usar2.js, v0.52)
  const evs = [...D.ev.TO, ...D.ev.LD].sort((x, y) => (x.pts.L || x.pts.D).t - (y.pts.L || y.pts.D).t);
  for (const e of evs) {
    const nm = `${e.type === 'to' ? '이륙' : '착륙'} #${e.k}`, U = u(e);
    if (e.type === 'to') vdToRowsOn(V, e, nm, U);
    else vdLdRowsOn(V, e, nm, U);
    vdEventRowsOn(V, e, nm);
  }
  excRowsOn(R, D);                    // 한계 초과 (limits.js)
  const Q = D.quality;
  if (Q) R.push({ ev: '자료', type: '', idx: -1, item: '데이터 품질', val: `경고 ${Q.summary.warn} · 주의 ${Q.summary.caution}`, U: null, unit: '', lim: '경고 0',
    st: Q.summary.warn ? 'warn' : 'ok', basis: '품질 · 분석 정보 탭 (경고가 있으면 결과 신뢰성 확인)' });
  return R;
}
function verdictCount(R = verdictRows()) { const n = { ok: 0, warn: 0, bad: 0, hold: 0, na: 0 }; for (const r of R) n[r.st]++; return n; }
function verdictOverall(n) { return n.bad ? 'bad' : n.hold ? 'hold' : n.warn ? 'warn' : n.ok ? 'ok' : 'na'; }
