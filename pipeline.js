'use strict';
/* 다시 계산 순서 (v0.82): 분석 뒤 단계(계산 신호 → 이착륙 → 연료 · 성능 → 모드 → 품질)를 표 한 곳에 적고,
 * 무엇이 바뀌었는지(자료 · 설정 키)만 말하면 그 단계와 뒤따르는 단계를 표 순서대로 다시 부른다.
 * pipePlan 은 순수 함수 (Node 단위 시험), recalc 는 화면 쪽 입구. 단계 몸체는 지금 함수를 그대로 부른다 (숫자 바뀜 없음).
 * 새 설정 키가 어느 단계를 다시 돌려야 하면 그 단계의 cfg 에 넣는다. 아무 단계도 안 가진 키는 지금처럼 화면만 다시 그림 · 다시 분석 알림. */
const PIPE_STAGES = [
  { name: 'derived', after: [], cfg: [], run: () => { computeDerived(); } },        // 계산 신호 (바람 · 연료 · 성능 1차 · 사용자 식)
  { name: 'events', after: ['derived'], cfg: ['atoMode'], run: () => { computeEvents(); } },
  { name: 'fuel', after: ['events'], cfg: [], run: () => { fuelRefresh(); perfRefresh(); } },   // 연료 · 성능은 이착륙(공중 구간) 뒤에 한 번 더
  { name: 'tools', after: ['derived'], cfg: [], data: 1, run: () => { TOOL.steady = TOOL.track = null; } },   // 새 자료일 때만
  { name: 'modes', after: ['events'], cfg: [], run: () => { computeModes(); } },
  { name: 'quality', after: ['events', 'modes'], cfg: [], run: () => { computeQuality(); } },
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
