'use strict';
/* 분석 기록 조립 (v0.69, docs/architecture-review.md §26 — 검토 후보 1 단계 1).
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
