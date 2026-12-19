// @ts-check
'use strict';
/* 분석 기록 조립 (v0.69, docs/architecture-review.md §26 — 검토 후보 1 단계 1) · 결과 칸 resultsOn (v0.71, 2단계).
 * 기록 = 조각(parts)마다 값을 만드는 함수. recordOn 이 차례대로 부르고, 오류 난 조각은 null 로 두고 missing 에 적는다.
 * 조각 함수가 undefined 를 돌려주면 그 칸은 기록에 안 넣음 (예전 typeof · 조건부 칸과 같음). 전역 S · 화면을 읽지 않음 → Node 단위 시험.
 * MATLAB 이 읽는 칸은 matlab/fta_contract.json (tests/contract.js 가 확인) */
const REC_TYPE = 'flight-test-analysis-record';

/* 조각 하나 계산 — 오류면 miss 에 { field, error } 를 넣고 null */
function recTry(miss, field, fn) {
  try { return fn(); } catch (x) { miss.push({ field, error: String((x && x.message) || x).slice(0, 200) }); return null; }
}

/* parts: { 칸 이름: miss => 값 } (적은 차례대로 기록에 들어감) · meta: { appVersion, created } */
function recordOn(parts, meta) {
  const miss = [], rec = { type: REC_TYPE, appVersion: meta.appVersion, created: meta.created };
  for (const [k, fn] of Object.entries(parts)) { const v = recTry(miss, k, () => fn(miss)); if (v !== undefined) rec[k] = v; }
  rec.missing = miss;
  return rec;
}

/* ---------- 결과 칸 (v0.71, 검토 §26 2단계 첫 조각) ----------
 * resultsOn(D, X, miss): 기록 results. D = 자료 { grid, sig, cfg, ev, rws, posFill, modes, quality } (evtgeom 계산이 읽는 꼴 + 사건 · 요약)
 * X = 다른 파일의 계산 (아직 S 를 읽는 것 — 2단계 다음 조각에서 하나씩 D 로): dynamics(e) · modeName(v) ·
 *     redundancy() · dataValidity() · exceedances() · rejectGoAround(). 바람 · 이륙 정보 · AGL · 그림 구간 · 비행 목록 · 불확도 · 속도 · 자세(v0.73.1)는 여기서 D 만으로. */
const recNum = x => isFinite(x) ? +(+x).toFixed(4) : null;
function recClock(D, t) { return isFinite(t) ? hms(((t + D.cfg.tOffset) % 86400 + 86400) % 86400) : null; }
function recPoint(D, p) { const r = recNum; return p ? { i: Number.isInteger(p.i) ? p.i : null, t: r(p.t), clock: recClock(D, p.t), lat: r(p.lat), lon: r(p.lon), gs: r(p.gs), eas: r(p.eas), along: r(p.along), cross: r(p.cross) } : null; }
/* 비행 목록: 이륙마다 그 뒤 첫 접지 (없으면 끝 못 봄) */
function flightListOn(ev) {
  return ev.TO.map(e => {
    const ld = ev.LD.find(l => l.D > e.L);
    return { k: e.k, t0: e.pts.L.t, t1: ld ? ld.pts.D.t : NaN, r0: e.pts.R.t, r1: ld ? ld.pts.E.t : NaN, end: !ld };
  });
}
/* 이착륙 탭 그림 구간 (v0.65, 안 H): MATLAB fta_draw_graph 가 자기 구간과 대조. i0 · i1 = 공통 시간축 행 번호(0부터).
 * runway (v0.67, 검토 F3): 그림용 활주로로 그렸을 때만 — 판정 활주로(results.runway)와 다름. est = 자료에서 추정한 활주로 */
function plotRangeRecOn(D, e) {
  const r = recNum, P = evtPlotRangeOn(D, e), G = P.rwy;
  return { from: P.from, to: P.to, i0: P.i0, i1: P.i1, t0: r(D.grid.t[P.i0]), t1: r(D.grid.t[P.i1]),
    runway: G ? { label: G.label, lat1: G.la1, lon1: G.lo1, lat2: G.la2, lon2: G.lo2, n1: G.n1, n2: G.n2, width: isFinite(G.width) ? G.width : null, est: !!G.est } : null };
}
/* AC 25-7D 구간 바람 (km/h, 10 m) — MATLAB fta_acwind 가 같은 계산을 확인 */
function windRecOn(D, e) {
  const r = recNum, A = acWindOn(D, e);
  return { from: A.W.aName, to: A.W.bName, i0: A.W.a, i1: A.W.b, t0: r(A.ta), t1: r(A.tb), found50ft: A.W.ok, heading: r(A.hd), headSrc: A.headSrc, crossSrc: A.crossSrc,
    head: r(A.head && A.head.mean), cross: r(A.cross && A.cross.mean), gust: r(A.cross && A.cross.gust), maxTail: r(A.head && A.head.min < 0 ? A.head.min : NaN), gustSec: D.cfg.gustSec };
}
function takeoffInfoRecOn(D, e) {
  const r = recNum, TI = toInfoOn(D, e);
  return TI && { from: TI.aName, t0: r(D.grid.t[TI.a]), mainOff: { t: r(TI.main.t), gs: r(TI.main.gs), geo: r(TI.main.geo), by: TI.main.src },
    ralt15: TI.r15 && { t: r(TI.r15.t), gs: r(TI.r15.gs), geo: r(TI.r15.geo) }, holdToEor: TI.hold && { end: TI.hold.end, along: r(TI.hold.along), direct: r(TI.hold.direct), cross: r(TI.hold.cross) } };
}
/* 0.85.0 (§35 안 D): 경로 · 높이 그림 기준선 · 높이 기준 (sideSpecOn). MATLAB fg_side 가 자기 값과 대조 */
function sideRecOn(D, e) {
  const r = recNum, S2 = sideSpecOn(D, e); if (!S2) return null;
  const H = S2.height;
  return { frame: S2.frame, runway: S2.runway && { label: S2.runway.label, len: r(S2.runway.len), width: r(S2.runway.width) }, refX: S2.ref ? r(S2.ref.x) : null, refLabel: S2.ref ? S2.ref.label : null,
    h15: S2.h15, ralt: H.ralt, agl: H.agl && { elev: r(H.agl.elev), src: H.agl.src, est: H.agl.est }, warn: H.warn };
}
function aglRecOn(D, e) { const A = rwyElevOn(D, e); return A && { elev: recNum(A.v), src: A.src }; }
function resultsOn(D, X, miss = []) {
  const r = recNum, P = p => recPoint(D, p), g = D.grid, ev = D.ev, T = (f, fn) => recTry(miss, f, fn);
  const uncM = new Map(), U = e => uncM.get(e) || uncM.set(e, eventUncOn(D, e)).get(e);   // 불확도: 이착륙마다 한 번 (v0.73.1, 예전 X.unc)
  return {
    grid: { hz: g.hz, dt: g.dt, points: g.N, start: r(g.t[0]), columns: Object.fromEntries(Object.keys(g.v).map(k => [k, D.sig[k].label + (D.sig[k].unit ? `[${D.sig[k].unit}]` : '')])) },   // i = 공통 시간축 CSV 의 행 번호(0부터)
    signals: Object.fromEntries(Object.entries(D.sig).map(([k, s]) => [k, { column: s.col, timeColumn: s.tcol, samples: s.n, hz: r(s.hz) }])),
    positionFill: D.posFill ? { method: D.posFill.src ? (D.posFill.src === 'ne' ? '북·동 속도 적분' : 'GS × 방위 적분') + ' + 위치 맞춤' : '3차 에르미트', integrated: D.posFill.dr, hermite: D.posFill.hermite } : null,
    takeoffs: ev.TO.map((e, j) => ({ k: e.k, runway: e.rwy ? e.rwy.label : null, rollStartBy: e.rollUsed, rollStart: P(e.pts.R), liftoff: P(e.pts.L), complete: P(e.pts.C),
      rollTime: r(e.rollT), rollGS: r(e.rollGS), rollGeo: r(e.rollGeo), totalGS: r(e.totGS), rollU: r(U(e).rollU), tU: r(U(e).tU),
      wind: T(`results.takeoffs[${j}].wind`, () => windRecOn(D, e)), speeds: spRecOn(D, e), attitude: T(`results.takeoffs[${j}].attitude`, () => attRecOn(D, e)),
      takeoffInfo: takeoffInfoRecOn(D, e), agl: aglRecOn(D, e), plotRange: T(`results.takeoffs[${j}].plotRange`, () => plotRangeRecOn(D, e)), side: T(`results.takeoffs[${j}].side`, () => sideRecOn(D, e)), ...gnssEvtRec(U(e)) })),
    landings: ev.LD.map((e, j) => ({ k: e.k, runway: e.rwy ? e.rwy.label : null, gate: P(e.pts.A), touchdown: P(e.pts.D), rollEnd: P(e.pts.E),
      sink: r(e.sink), nzPeak: r(e.nzPk), bounces: e.bounce ? e.bounce.n : 0, rollTime: r(e.rollT), rollGS: r(e.rollGS), rollGeo: r(e.rollGeo), rollEnded: !e.rollTrunc, rollU: r(U(e).rollU), tU: r(U(e).tU), sinkU: r(U(e).sinkU),
      wind: T(`results.landings[${j}].wind`, () => windRecOn(D, e)), speeds: spRecOn(D, e), attitude: T(`results.landings[${j}].attitude`, () => attRecOn(D, e)), agl: aglRecOn(D, e),
      plotRange: T(`results.landings[${j}].plotRange`, () => plotRangeRecOn(D, e)), side: T(`results.landings[${j}].side`, () => sideRecOn(D, e)), dynamics: T(`results.landings[${j}].dynamics`, () => X.dynamics(e)), ...gnssEvtRec(U(e)) })),
    flights: flightListOn(ev).map(fl => ({ k: fl.k, takeoff: r(fl.t0), landing: r(fl.t1), duration: r(fl.t1 - fl.t0) })),
    modes: D.modes ? Object.fromEntries(D.modes.values.map(v => [String(v), { name: X.modeName(v), seconds: r(D.modes.stat[v].tot), segments: D.modes.stat[v].n }])) : null,
    quality: D.quality ? D.quality.summary : null,
    redundancy: T('results.redundancy', () => X.redundancy()),
    fuel: T('results.fuel', () => fuelRecOn(D)),
    perf: T('results.perf', () => perfRecOn(D)),
    ...(gn => gn ? { gnss: gn } : {})(T('results.gnss', () => gnssRecOn(D))),
    ...(pl => pl ? { plan: pl } : {})(T('results.plan', () => planRecOn(D))),
    ...(cr => cr ? { cmdresp: cr } : {})(T('results.cmdresp', () => cmdRespRecOn(D.st || !D.ev ? D : Object.assign({}, D, { st: D.ev.st })))),     // 0.94.1 명령 오차 · 조종방식 전환
    ...(vb => vb ? { dataValidity: vb } : {})(T('results.dataValidity', () => X.dataValidity())),
    ...(ex => ex ? { exceedances: ex } : {})(T('results.exceedances', () => X.exceedances())),
    ...((ev.RTO || []).length || (ev.GA || []).length ? { rejectGoAround: T('results.rejectGoAround', () => X.rejectGoAround()) } : {}),
  };
}

/* v0.78.0: 이착륙 활주 중 GNSS 품질 (위성 수 · HDOP 열이 있을 때만 칸이 생김) */
function gnssEvtRec(u) {
  const g = u && u.gnss; if (!g) return {};
  const r = x => isFinite(x) ? +x.toFixed(4) : null;
  return { gnss: { hdopMax: r(g.hdopMax), satMin: r(g.satMin), badDur: r(g.badDur), uPos: r(g.uPos) } };
}
/* 연료 소모 (v0.73): fuel.js fuelOn 의 표를 기록 칸으로. 유량 열이 없으면 null */
/** @param {FtaData} D */
function fuelRecOn(D) {
  const F = fuelOn(D); if (!F) return null;
  const r = recNum, w = F.window;
  return { rho15: r(F.rho15), rho15Source: F.rhoSrc, rho15Setting: r(F.rho15Cfg), rho15Gauge: r(F.rho15Gauge), tempSignal: F.tempSig, gaugeSignal: F.gaugeSig,
    window: { start: r(w.t0), end: r(w.t1), basis: w.how, atoMode: r(w.ato), aldMode: r(w.ald) },
    rows: F.rows.map(x => ({ name: x.name, kind: x.kind, value: x.v, segments: x.n, seconds: r(x.t), coverage: r(x.cover), lph: r(x.lph), kgh: r(x.kgh), kg: r(x.kg),
      temperature: r(x.T), density: r(x.rho), gaugeDrop: r(x.gauge), diff: r(x.diff), diffPct: r(x.diffPct) })) };
}

/* 시험 정보 (v0.72, 검토 §26 2단계): 저장된 값(아무 모양) → 정해진 칸만 · 글자 <>&" 빼고 · 80자까지. 기록 testInfo 와 보고서 머리가 이것을 씀 */
const TI_FIELDS = [['no', '시험 번호'], ['date', '시험 일자'], ['ac', '기체 (호기)'], ['site', '시험 장소'], ['op', '조종·운용자'], ['purpose', '시험 목적'], ['author', '작성자'], ['reviewer', '검토자'], ['approver', '승인자']];
function testInfoOn(raw) { return Object.fromEntries(TI_FIELDS.map(([k]) => [k, String((raw && raw[k]) ?? '').replace(/[<>&"]/g, '').slice(0, 80)])); }
