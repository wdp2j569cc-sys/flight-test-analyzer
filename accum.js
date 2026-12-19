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
