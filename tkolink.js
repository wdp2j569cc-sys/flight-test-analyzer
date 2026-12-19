// @ts-check
'use strict';
/* 이륙거리 판정(TakeoffLearn) 보내기 (0.95.0): 분석한 이륙 한 번 → TakeoffLearn 비행시험 한 줄(18칸) + 시험 기록(6칸).
 * 계산만 (전역 S · 화면 없음). D = {grid, sig, cfg, at?, rws?}. 칸 차례 · 단위 · 부호는 vendor/takeoff/web/INTEGRATION.md 4절.
 *   1 중량 kg = 이륙 시작 중량 (evWeightOn)            2 기온 °C = 활주 구간(이륙시작 ~ 이륙) 외기 온도 평균
 *   3 고도 m = 같은 구간 해발/기압 고도 열 평균 (QNH 칸 비움 → TakeoffLearn 은 기압고도로 봄). 열 이름에 기압 · baro · press 등이 없으면
 *     해발고도로 보고 확인할 것에 적음 (tkoAltKindOn)
 *   4 풍속 m/s = AC 25-7D 평균 정풍 (맞바람 +), 10 m 높이 보정 값이라 13 풍속 잰 높이 = 10 (엔진이 자기 기준 높이 WindRefHeight_m 로 1/7 승 환산)
 *   6 지상활주 m = 이륙시작 ~ 이륙(마지막 바퀴가 떨어진 때) GS 적분 (e.rollGS)
 *   18 15 m 거리 = 이륙시작 ~ 전파고도 15 m GS 적분. 전파고도가 없으면 이륙완료 높이(toHeight)가 15 m 일 때만 이륙완료까지
 *   9 측풍 = |평균 측풍|, 10 돌풍 = |측풍 돌풍 (gustSec 이동평균 최대)|: 엔진 계산에는 쓰지 않고 표에만 보임 (0.95.2 확인)
 *   11 이륙속도 = VLOF km/h EAS (엔진이 해면 환산 속도로 보고 √σ 로 나눔), EAS 열이 없으면 CAS
 *   5 경사 0 (활주로 경사 자료 없음), 7 사용 0 (담당자가 확인한 뒤 1), 8 회차 0, 12 엔진 정상 1, 14 · 15 방향 없음, 16 QNH 없음, 17 습도 0
 * 엔진(vendor/takeoff/web/takeoff_engine.js)은 고치지 않는다. 받는 쪽은 TakeoffLearn_web.html 의 'fta-tko-add' 메시지 */
const TKO_N = 18;
const TKO_METHOD = 'GNSS 지상속도 적분 (비행시험 분석기)';
const tkoR = (x, d) => (isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : NaN);
/** 구간 [a, b] 평균 (빈 값 빼고). 열이 없으면 NaN
 * @param {{ grid: { v: Object<string, ArrayLike<number>> } }} D @param {string} key @param {number} a @param {number} b */
function tkoMeanOn(D, key, a, b) {
  const A = D.grid.v[key]; if (!A || !(a >= 0) || !(b >= a)) return NaN;
  let s = 0, n = 0; for (let i = a; i <= b; i++) if (isFinite(A[i])) { s += A[i]; n++; }
  return n ? s / n : NaN;
}
/** 고도 열 종류: 'press' (열 이름이 기압고도) · 'msl' (해발고도로 봄) · '' (열 없음)
 * @param {any} sig 신호 하나 (col = '파일: 열 이름') */
function tkoAltKindOn(sig) {
  if (!sig) return '';
  return /press|baro|palt|pressalt|\bhp\b|기압/i.test(`${sig.col || ''} ${sig.name || ''}`) ? 'press' : 'msl';
}
/** @param {string} s */
const tkoIsoDate = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim()) ? String(s).trim() : '');
/** 이륙 한 번 → { row: 18칸 (모르면 NaN), info: 6칸 글, notes: 확인할 것 }. 착륙 · 빈 사건은 null
 * @param {any} D 자료 @param {any} e 이륙 사건 (computeEventsOn 의 TO)
 * @param {{ id?: string, no?: string, base?: string, date?: string, today?: string, ac?: string, ver?: string, files?: string[] }} [meta] */
function tkoRowOn(D, e, meta = {}) {
  if (!e || e.type !== 'to' || !(e.R >= 0) || !(e.L > e.R)) return null;
  const g = D.grid, a = e.R, b = e.L, notes = [];
  const W = evWeightOn(D, e), sp = evSpeedsOn(e, D), aw = acWindOn(D, e), ti = toInfoOn(D, e);
  const h = aw && aw.head, c = aw && aw.cross, k = 1 / 3.6;
  const T = tkoMeanOn(D, 'oat', a, b), PA = tkoMeanOn(D, 'alt_msl', a, b), ak = tkoAltKindOn(D.sig.alt_msl);
  const c15 = !(ti && ti.r15) && e.C > 0 && Math.abs((+D.cfg.toHeight || 0) - 15) <= 0.5;
  const d15 = ti && ti.r15 ? distGSOn(g, D.cfg, a, ti.r15.i) : c15 ? distGSOn(g, D.cfg, a, e.C) : NaN;
  const tL = e.pts && e.pts.L ? e.pts.L.t : NaN, vE = D.sig.eas && isFinite(tL) ? atOn(D, 'eas', tL) : NaN, vlof = isFinite(vE) ? vE : sp.vlof;
  const row = [tkoR(W.w, 1), tkoR(T, 1), tkoR(PA, 1), tkoR(h ? h.mean * k : NaN, 2), 0, tkoR(e.rollGS, 1), 0, 0,
    tkoR(c ? Math.abs(c.mean) * k : NaN, 2), tkoR(c ? Math.abs(c.gust) * k : NaN, 2), tkoR(vlof, 1), 1, 10, NaN, NaN, NaN, 0, tkoR(d15, 1)];
  if (!isFinite(row[0])) notes.push(`중량 없음 (${W.why || '계산 안 됨'})`);
  if (!isFinite(row[1])) notes.push('외기 온도 열 없음');
  if (!isFinite(row[2])) notes.push('해발/기압 고도 열 없음');
  else notes.push(ak === 'press' ? '고도 = 기압고도 열 평균' : '고도 = 해발고도 열 평균 (기압고도가 아님: QNH 를 넣거나 기압고도로 고치세요)');
  if (!isFinite(row[3])) notes.push('정풍 없음 (바람 자료 없음)');
  if (!isFinite(row[5])) notes.push('지상활주 거리 없음 (GS 열 없음)');
  if (!isFinite(row[10])) notes.push('이륙속도 없음 (EAS · CAS 열 없음)');
  else if (!isFinite(vE)) notes.push('이륙속도 = CAS (EAS 열 없음)');
  if (c15) notes.push('15 m 거리 = 이륙완료까지 (전파고도 없음)');
  if (!isFinite(row[17])) notes.push('15 m 거리 없음 (전파고도 15 m 를 못 찾음)');
  notes.push('활주로 경사 0 %');
  const files = (meta.files || []).filter(Boolean).join(', ');
  const id = String(meta.id || `${meta.no || meta.base || '분석'}-TO${e.k || 1}`).slice(0, 60);
  const info = [id, tkoIsoDate(meta.date) || tkoIsoDate(meta.today), String(meta.ac || ''), '', TKO_METHOD,
    [`분석기 ${meta.ver || ''}`.trim(), files, ...notes.filter(n => /고도 =|경사/.test(n))].filter(Boolean).join(' · ').slice(0, 300)];
  return { row, info, notes };
}
/** 자료의 이륙 모두 (D.ev.TO 또는 인자 TO)
 * @param {any} D @param {any[]} TO @param {Parameters<typeof tkoRowOn>[2]} [meta] */
function tkoRowsOn(D, TO, meta = {}) { return (TO || []).map(e => tkoRowOn(D, e, meta)).filter(Boolean); }
