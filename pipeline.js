'use strict';
/* 다시 계산 순서 (v0.82, v0.82.7 순서): 분석 뒤 단계(이착륙 → 연료 · 성능 → 계산 신호 → 모드 → 품질)를 표 한 곳에 적고,
 * 무엇이 바뀌었는지(자료 · 설정 키)만 말하면 그 단계와 뒤따르는 단계를 표 순서대로 다시 부른다.
 * pipePlan 은 순수 함수 (Node 단위 시험), recalc 는 화면 쪽 입구. 단계 몸체는 지금 함수를 그대로 부른다 (숫자 바뀜 없음).
 * 새 설정 키가 어느 단계를 다시 돌려야 하면 그 단계의 cfg 에 넣는다. 아무 단계도 안 가진 키는 지금처럼 화면만 다시 그림 · 다시 분석 알림. */
const PIPE_STAGES = [
  // v0.82.7: 이착륙 → 연료 → 성능 → 계산 신호 (사용자 식이 최종 ff_kg · p:* 를 보게). 이착륙 · 모드 · 품질은 원래 신호만 읽음
  { name: 'events', label: '이착륙 사건', after: [], cfg: ['atoMode'], run: () => { computeEvents(); } },
  { name: 'fuel', label: '연료', after: ['events'], cfg: [], run: () => { fuelRefresh(); } },        // 연료 유량 ff_kg (비행 전체 구간 = 이착륙 탭 방식)
  { name: 'perf', label: '비행 성능', after: ['events', 'fuel'], cfg: ['cruVs', 'cruDv', 'cruDh', 'cruMin', 'clbMin', 'clbDur', 'clbBin', 'perfWref', 'engBin'], run: () => { perfRefresh(); } },   // 성능 탭 입력 (cfg.js '성능:'), 중량에 ff_kg
  { name: 'derived', label: '계산 신호', after: ['fuel', 'perf'], cfg: ['formulas'], run: () => { computeDerived(); } },   // 바람 · 사용자 식 (식이 ff_kg · p:* 를 쓸 수 있음)
  { name: 'tools', label: '도구', after: ['derived'], cfg: [], data: 1, run: () => { TOOL.steady = TOOL.track = null; } },   // 새 자료일 때만
  { name: 'cmdresp', label: '명령 오차', after: ['derived'], cfg: ['mtWin', 'mtMin', 'mtNz', 'mtPitch', 'mtRoll'], run: () => { cmdRespRefresh(); } },   // 0.94.0 명령 오차 신호 e:* · 조종방식 전환 (cmdresp.js)
  { name: 'modes', label: '모드', after: ['events'], cfg: [], run: () => { computeModes(); } },
  { name: 'quality', label: '자료 품질', after: ['events', 'modes'], cfg: ['airspaces'], run: () => { computeQuality(); }, steps: () => computeQualitySteps() },
];
/* change = { data: true } (새로 읽은 신호) | { cfg: ['키', ...] } → 다시 돌릴 단계 이름 (표 순서) */
function pipePlan(change, stages = PIPE_STAGES) {
  const on = new Set();
  if (change && change.data) stages.forEach(s => on.add(s.name));
  else {
    const keys = new Set((change && change.cfg) || []);
    for (const s of stages) if (!s.data && (s.cfg.some(k => keys.has(k)) || s.after.some(a => on.has(a)))) on.add(s.name);
  }
  return stages.filter(s => on.has(s.name)).map(s => s.name);
}
function recalc(change, stages = PIPE_STAGES) {
  const plan = pipePlan(change, stages);
  for (const n of plan) stages.find(s => s.name === n).run();
  return plan;
}
/* 0.96.0 (대용량): 같은 순서로 돌되 단계 사이에 화면을 쉬게 함 (24시간 · 2GB 자료에서 한 번에 수 초씩 멈추던 것). wait(단계) 는 쉬고 진행 글을 보이는 함수 */
/* drive(it, 단계) 가 있으면 steps(멈출 수 있는 판, 0.96.1)가 있는 단계는 그것으로 돌림 */
async function recalcSteps(change, wait, stages = PIPE_STAGES, drive = null) {
  const plan = pipePlan(change, stages);
  for (const n of plan) { const st = stages.find(s => s.name === n); await wait(st); if (drive && st.steps) await drive(st.steps(), st); else st.run(); }
  return plan;
}

/* 계산 기억 (v0.82.1): 사건 · 분석 하나에 매단 계산 결과를 한 규칙으로 — 같은 시간축 · 신호 · 지상/공중 상태이고
 * 아래 표의 설정 값이 같을 때만 다시 씀. 표의 키 = 그 계산이 실제로 읽는 설정 (단위 시험이 읽는 키를 추적해 표와 맞춤).
 * 전에는 규칙이 넷이었고 불확도(e._unc)는 설정이 바뀌어도 지우지 않았음, 지상 루프(e._dyn)는 자기 편차 hdgVar 를 빠뜨림. */
const PIPE_MEMOS = {
  unc: ['gsBridge', 'sinkWin', 'uGs', 'uHt', 'uPos'],     // valid.js eventUncOn
  att: ['hdgVar'],                                        // limits.js evAttitudeOn
  dyn: ['hdgVar', 'porpAmp'],                             // usar2.js ldDynOn
  exc: ['excTable', 'maxGap'],                            // limits.js excResultOn (0.96.0 원본 샘플 끊김 기준 maxGap)
  acw: ['gustSec', 'toRef', 'windAdsH', 'windH'],         // evtgeom.js acWindCalc (이착륙 바람, AC 25-7D; v0.82.2)
};
const PIPE_MEMO = new WeakMap();      // 기억 주인(사건 e · 전역 S) → { 이름: { g, s, st, k, v } } (사건 객체에 칸을 더하지 않아 기록 · JSON 에 안 섞임)
function pipeMemo(owner, name, D, fn) {
  let m = PIPE_MEMO.get(owner); if (!m) PIPE_MEMO.set(owner, m = {});
  const k = JSON.stringify(PIPE_MEMOS[name].map(x => D.cfg[x])), h = m[name];
  if (h && h.g === D.grid && h.s === D.sig && h.st === D.st && h.k === k) return h.v;
  const v = fn(D); m[name] = { g: D.grid, s: D.sig, st: D.st, k, v }; return v;
}
function pipeMemoDrop(owner) { PIPE_MEMO.delete(owner); }     // 자료를 제자리에서 고친 시험 · 도구가 기억을 버릴 때
