// @ts-check
'use strict';
/* 이착륙 실측 누적 (0.98.0, 설계 docs/superpowers/specs/2026-12-19-flight-test-accum-design.md). 계산만 (전역 S · 화면 없음).
 *   이륙 원본 = 이륙거리 판정(TakeoffLearn) 비행시험 표. 받기 코드 'fta-tko-get' 의 답(표 + 엔진 진단 corrFromTests)을 toAccRows 로 펼침.
 *   착륙 = 분석기 저장소 fta.accum.ld (ldRowOn 한 줄, ldStoreMerge 로 같은 시험 ID 는 고침, JSON 'FtaLandingAccum').
 *   통계: 실측 값은 사용 칸 1 인 줄, 예측 대비 % 는 엔진이 사용한 줄 (ACC_PICK). 중량 · 기온 구간 폭으로 묶음 (accBinsOn). */
const ACC_R = (x, d) => (isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : NaN);
const ACC_FMT = 'FtaLandingAccum';
/** 통계에 넣는 줄: meas = 실측 (사용 칸 1), pred = 기준자료 예측 대비 (엔진 판정 'used') */
const ACC_PICK = { meas: (/** @type {any} */ r) => r.use === 1, pred: (/** @type {any} */ r) => r.status === 'used' };

/** 착륙 한 번 → 누적 한 줄. 착륙이 아니면 null
 * @param {any} D 자료 {grid, sig, cfg} @param {any} e 착륙 사건
 * @param {{ id?: string, no?: string, base?: string, date?: string, today?: string, ac?: string, k?: number, ver?: string, files?: string[] }} [meta] */
function ldRowOn(D, e, meta = {}) {
  if (!e || e.type !== 'ld' || !(e.D >= 0)) return null;
  const W = evWeightOn(D, e), I = evPerfOn(D, e).info, a = e.A > 0 ? e.A : e.D, b = e.E > e.D ? e.E : e.D;
  const air = e.A > 0 ? e.airGS : NaN;
  return {
    id: String(meta.id || `${meta.no || meta.base || '분석'}-LD${e.k || 1}`).slice(0, 60),
    date: tkoIsoDate(meta.date) || tkoIsoDate(meta.today), tail: String(meta.ac || ''), k: [0, 1, 2].includes(Number(meta.k)) ? Number(meta.k) : 0,
    w: ACC_R(W.w, 1), t: ACC_R(tkoMeanOn(D, 'oat', a, b), 1), head: ACC_R(I.headMean / 3.6, 2),
    vtd: ACC_R(I.vtd, 1), sink: ACC_R(I.sinkTd, 2), nz: ACC_R(e.nzPk, 3),
    air: ACC_R(air, 1), roll: ACC_R(e.rollGS, 1), dist: ACC_R((isFinite(air) ? air : NaN) + e.rollGS, 1),
    use: 1, ver: String(meta.ver || ''), files: (meta.files || []).filter(Boolean).join(', ').slice(0, 200),
  };
}
/** 같은 id 는 고침, 아니면 더함 (원본 배열은 그대로)
 * @param {any[]} list @param {any[]} rows */
function ldStoreMerge(list, rows) {
  const L = (list || []).slice(); let added = 0, updated = 0;
  for (const r of rows || []) {
    const i = L.findIndex(q => q.id === r.id);
    if (i >= 0) { L[i] = r; updated++; } else { L.push(r); added++; }
  }
  return { list: L, added, updated };
}
/** @param {any[]} list */
function ldStoreToJSON(list) { return { format: ACC_FMT, version: 1, rows: (list || []).map(r => Object.assign({}, r)) }; }
/** 가져오기: 형식이 틀리면 err. id 없음 · 무인기 번호(0~2) 틀린 줄은 버리고 bad 로 셈
 * @param {any} j */
function ldStoreFromJSON(j) {
  if (!j || j.format !== ACC_FMT || !Array.isArray(j.rows)) return { rows: [], bad: 0, err: `착륙 누적 파일이 아닙니다 (format: ${ACC_FMT})` };
  const ok = r => r && typeof r === 'object' && typeof r.id === 'string' && r.id && [0, 1, 2].includes(r.k);
  const rows = j.rows.filter(ok).map(r => Object.assign({}, r, { use: r.use === 0 ? 0 : 1 }));
  return { rows, bad: j.rows.length - rows.length };
}
/** 'fta-tko-data' 의 무인기 k → 이륙 누적 줄 (18칸 차례는 vendor/takeoff/web/INTEGRATION.md 4절)
 * @param {any} data @param {number} k */
function toAccRows(data, k) {
  const T = data && data.tests && data.tests[k]; if (!T) return [];
  const N = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  return T.map((x, i) => {
    const q = (data.info[k] || [])[i] || [], g = (data.dg && data.dg[k] && data.dg[k][i]) || {};
    return { id: String(q[0] || ''), date: String(q[1] || ''), tail: String(q[2] || ''), src: q[4] === TKO_METHOD ? 'fta' : 'hand',
      w: N(x[0]), t: N(x[1]), pa: N(x[2]), head: N(x[3]), roll: N(x[5]), use: N(x[6]), vlof: N(x[10]), d15: N(x[17]),
      s0: N(g.s0), dm: N(g.dm), pct: N(g.pct), status: String(g.status || ''), note: String(g.note || '') };
  });
}
/** @param {number[]} v */
function accStat(v) {
  const n = v.length, m = v.reduce((a, x) => a + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1)) : NaN;
  return { n, mean: m, sd, min: Math.min(...v), max: Math.max(...v) };
}
/** 중량 구간(wBin kg) × 기온 구간(tBin °C) 통계. pick 으로 고른 줄 중 w · t · 값이 있는 것만
 * @param {any[]} rows @param {string} key @param {number} wBin @param {number} tBin @param {(r: any) => boolean} pick */
function accBinsOn(rows, key, wBin, tBin, pick) {
  const G = new Map();
  for (const r of rows || []) {
    if (!pick(r) || !isFinite(r.w) || !isFinite(r.t) || !isFinite(r[key])) continue;
    const wLo = Math.floor(r.w / wBin) * wBin, tLo = Math.floor(r.t / tBin) * tBin, id = `${wLo}|${tLo}`;
    if (!G.has(id)) G.set(id, { wLo, tLo, v: [] });
    G.get(id).v.push(r[key]);
  }
  return [...G.values()].sort((a, b) => a.wLo - b.wLo || a.tLo - b.tLo).map(g => Object.assign({ wLo: g.wLo, tLo: g.tLo }, accStat(g.v)));
}
/** 최소제곱 직선 y = a + b x. 유효 점 3개 미만이면 null
 * @param {any[]} rows @param {string} xKey @param {string} yKey */
function accFitOn(rows, xKey, yKey) {
  const P = (rows || []).filter(r => isFinite(r[xKey]) && isFinite(r[yKey])); if (P.length < 3) return null;
  const X = P.map(r => r[xKey]), Y = P.map(r => r[yKey]), L = pfLine(X, Y);
  const my = Y.reduce((a, y) => a + y, 0) / Y.length, ss = Y.reduce((a, y) => a + (y - my) ** 2, 0);
  const se = Y.reduce((a, y, i) => a + (y - L.a - L.b * X[i]) ** 2, 0);
  return { a: L.a, b: L.b, n: P.length, r2: ss > 0 ? 1 - se / ss : NaN };
}

/* ---- 보고서 첨부 CSV (0.98.1). 화면 표와 같은 칸 (tool-accum.js 가 이 표를 씀) ---- */
/** 구간 통계 칸: [이름, 키, 소수 자리, 고르기 ACC_PICK] */
const ACC_BIN_COLS = {
  to: [['실측 지상활주 m', 'roll', 0, 'meas'], ['15 m 거리 m', 'd15', 0, 'meas'], ['예측 대비 %', 'pct', 1, 'pred']],
  ld: [['착륙 거리 m', 'dist', 0, 'meas'], ['착륙활주 m', 'roll', 0, 'meas'], ['접지 강하율 m/s', 'sink', 2, 'meas'], ['접지 하중 g', 'nz', 2, 'meas']] };
/** 시험별 칸: [이름, 키] */
const ACC_ROW_COLS = {
  to: [['시험 ID', 'id'], ['날짜', 'date'], ['호기', 'tail'], ['출처', 'src'], ['사용', 'use'], ['중량 kg', 'w'], ['기온 °C', 't'], ['기압고도 m', 'pa'], ['정풍 m/s', 'head'],
    ['실측 지상활주 m', 'roll'], ['15 m 거리 m', 'd15'], ['무풍 환산 m', 's0'], ['예측 m', 'dm'], ['예측 대비 %', 'pct'], ['이륙거리 판정', 'note']],
  ld: [['시험 ID', 'id'], ['날짜', 'date'], ['호기', 'tail'], ['사용', 'use'], ['중량 kg', 'w'], ['기온 °C', 't'], ['정풍 m/s', 'head'], ['접지 속도 km/h', 'vtd'],
    ['접지 강하율 m/s', 'sink'], ['접지 하중 g', 'nz'], ['공중 m', 'air'], ['착륙활주 m', 'roll'], ['착륙 거리 m', 'dist']] };
const ACC_SRC = { fta: '분석기', hand: '직접 입력' };
/** 여러 값의 구간 통계를 한 표로: keys = 모든 칸에 나온 (중량, 기온) 구간, cols[i].B = 그 칸의 구간 통계
 * @param {'to'|'ld'} kind @param {any[]} rows @param {number} wBin @param {number} tBin */
function accBinTable(kind, rows, wBin, tBin) {
  const cols = ACC_BIN_COLS[kind].map(([name, key, d, pk]) => ({ name, key, d, B: accBinsOn(rows, key, wBin, tBin, ACC_PICK[pk]) })), K = new Map();
  for (const c of cols) for (const b of c.B) K.set(`${b.wLo}|${b.tLo}`, { wLo: b.wLo, tLo: b.tLo });
  return { cols, keys: [...K.values()].sort((a, b) => a.wLo - b.wLo || a.tLo - b.tLo) };
}
/** 누적 화면 → CSV 글 (BOM 없음, download 가 붙임). 날짜는 다시 읽기 쉽게 ISO 그대로
 * @param {'to'|'ld'} kind @param {any[]} rows @param {number} wBin @param {number} tBin @param {string} acName */
function accCsvOn(kind, rows, wBin, tBin, acName) {
  const line = (/** @type {any[]} */ a) => a.map(v => (typeof v === 'number' && !isFinite(v) ? '' : csvCell(v))).join(',');
  const T = accBinTable(kind, rows, wBin, tBin), L = ['[이착륙 실측 누적]', line(['구분', kind === 'to' ? '이륙' : '착륙']), line(['무인기', acName]),
    line(['중량 구간 kg', wBin]), line(['기온 구간 °C', tBin]), '', '[중량 · 기온 구간별]',
    line(['중량 하한 kg', '중량 상한 kg', '기온 하한 °C', '기온 상한 °C', ...T.cols.flatMap(c => ['n', '평균', '표준편차', '최소', '최대'].map(s => `${c.name} ${s}`))])];
  for (const k of T.keys) L.push(line([k.wLo, k.wLo + wBin, k.tLo, k.tLo + tBin, ...T.cols.flatMap(c => {
    const b = c.B.find(q => q.wLo === k.wLo && q.tLo === k.tLo);
    return b ? [b.n, ACC_R(b.mean, c.d + 1), ACC_R(b.sd, c.d + 1), b.min, b.max] : [0, NaN, NaN, NaN, NaN];
  })]));
  const C = ACC_ROW_COLS[kind];
  L.push('', '[시험별]', line(C.map(c => c[0])));
  for (const r of rows || []) L.push(line(C.map(([, k]) => (k === 'src' ? ACC_SRC[r.src] || '' : r[k]))));
  return L.join('\n') + '\n';
}

/* ---- 비행 비교 · 추세 요약표 (0.98.1, MATLAB fta_batch 요약 CSV 와 같은 칸) ---- */
/** 기록 verdict 줄 → 종합 판정 (부적합 > 판정 보류 > 주의 > 적합, 없으면 '')
 * @param {any} vd */
function vdOverallOf(vd) {
  const s = new Set((Array.isArray(vd) ? vd : []).map(r => r && r.verdict));
  return ['부적합', '판정 보류', '주의', '적합'].find(x => s.has(x)) || '';
}
const HIST_SUM_HEAD = ['이름', '시험 번호', '시험 일자', '기체', '시험 장소', '구분', '번호', '활주로', '지상활주 m', '지상활주 U95 m', '활주 시간 s',
  '접지 강하율 m/s', '강하율 U95 m/s', '튐 횟수', '접지 시단 거리 m', '접지 중심선 거리 m', '종합 판정'];
/** 이력 → 요약표 CSV 글 (이착륙 한 번에 한 줄)
 * @param {any[]} H 이력 (histClean 모양) */
function histSumCsvOn(H) {
  const line = (/** @type {any[]} */ a) => a.map(v => (v === null || v === undefined || (typeof v === 'number' && !isFinite(v)) ? '' : csvCell(v))).join(',');
  const L = [line(HIST_SUM_HEAD)];
  for (const h of H || []) {
    const ti = h.ti || {}, b = [h.name, ti.no, ti.date, ti.ac, ti.site];
    for (const e of h.takeoffs || []) L.push(line([...b, '이륙', e.k, e.runway, e.rollGS, e.rollU, e.rollTime, null, null, null, null, null, h.overall]));
    for (const e of h.landings || []) L.push(line([...b, '착륙', e.k, e.runway, e.rollGS, e.rollU, e.rollTime, e.sink, e.sinkU, e.bounces,
      e.touchdown && e.touchdown.along, e.touchdown && e.touchdown.cross, h.overall]));
  }
  return L.join('\n') + '\n';
}
/** 같은 분석 기록인지 보는 열쇠 (만든 시각 + 파일 이름). 둘 다 없으면 '' (중복으로 안 봄)
 * @param {any} h */
function histKeyOf(h) { return h && h.created ? `${h.created}|${(h.files || []).join(',')}` : ''; }
