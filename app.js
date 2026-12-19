'use strict';
const APP_VERSION = '0.98.2';
/* 비행시험 데이터 분석기 (초안)
 * - 브라우저만으로 동작 (오프라인). 그래프: vendor/plotly.min.js
 * - 신호마다 획득 주기가 달라 CSV 칸이 비어 있는 경우를 전제로, 신호별로 (시간, 값) 샘플을 따로 뽑는다.
 * - 그래프는 원본 샘플 그대로, 계산(이착륙·조종방식)은 공통 시간축으로 리샘플한 값으로 한다.
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------- 정의 ---------- */
/* 항목 = params.js 의 파라미터 사전 (core: 이착륙·조종방식 판정, extra: 추가 비행 파라미터) · FIELDS · FIELD 도 params.js (v0.55) */
/* 조종방식 구간 색 MODE_COLORS · MODE_EXTRA 는 cfg.js (0.77.5 — 그래프 선 색과 따로) */
/* 설정 표 · 기본값 · 설정 정리(cleanCfg · migrateCfg) 는 cfg.js (v0.57) */

/* 시험 브라우저에서만 window.FTA_GUARD 가 S 쓰기를 확인함 (tests/s-guard.js). 실제 사용 때는 S 그대로 */
const S = (window.FTA_GUARD || (x => x))({
  files: [], map: {}, tmap: {}, extras: [],
  sig: {}, grid: null, ev: null, modes: null, t0: 0,
  cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))),
  modeNames: loadLS('fta.modeNames', {}),
  panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null),
  tsSel: null, tsModeSel: null, tsSysSel: null, tsRange: null,
});

/* 화면 배치 상태 (0.94.5, 전역 상태 정리): 칸 · 축 · 위 가로축 · 개요 축 · 이착륙 배치 · 높이 그림 축 · 조종방식 이름은 여기서만 바꾸고 저장.
 * viewSet(이름, 값, 저장 = true) · viewPut(이름, 키, 값) — 값이 undefined 면 그 키를 지움. 다른 파일은 S.panels 등을 읽기만 함 (정적 시험 8) */
const VIEW_LS = { panels: 'fta.panels2', axes: 'fta.axes', xTop: 'fta.xTop', ovAxes: 'fta.ovAxes', evtLay: 'fta.evtLay', prAxes: 'fta.prAxes', modeNames: 'fta.modeNames' };
function viewSet(name, v, save = true) { S[name] = v; if (save) saveLS(VIEW_LS[name], v); return v; }
function viewPut(name, key, v, save = true) { const o = S[name]; if (v === undefined) delete o[key]; else o[key] = v; if (save) saveLS(VIEW_LS[name], o); }

/* 잠금을 푼 뒤 저장된 설정을 다시 읽음 (처음 읽을 때는 잠겨 있어 기본값) */
/* 0.96.1 분석 되돌리기: 분석 도중 실패하면 S 를 분석 전 모습으로 (반쯤 만든 신호 · 시간축 · 사건이 섞여 남지 않게).
 * 얕은 복사라 비용이 없음 (분석 단계는 S 의 필드를 새 값으로 바꿔 넣지, 이전 값을 제자리에서 고치지 않음). 쓰기는 S 를 만든 이 파일 한 곳 */
const STATE_KEEP = new Set(['busy', 'unitNote', '_uFixing']);
function stateSnap() { return Object.assign({}, S); }
function stateRestore(snap) {
  for (const k of Object.keys(S)) if (!STATE_KEEP.has(k) && !(k in snap)) delete S[k];
  for (const [k, v] of Object.entries(snap)) if (!STATE_KEEP.has(k)) S[k] = v;
}
function loadState() {
  resReset();                                     // 열 분해능: 잠금 풀린 뒤 저장값에서 다시 읽음
  Object.assign(S, { cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))), modeNames: loadLS('fta.modeNames', {}),
    panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null) });
  migrateLay090();      // 0.90.2: 옛 칸 배치 이어 쓰기 (plot.js)
}
function msg(t, cls = '') { const m = $('#msg'); m.textContent = t; m.title = t ? t + '\n(누르면 펼침)' : ''; m.className = cls; if (cls === 'err') uxEv('err'); }
/* v0.56: 알림은 작업 순서 옆 한 줄 — 누르면 펼침 · 접힌 칸(시간 그래프 편집 · 시험 정보) 열림 상태 기억 */
function bindFold() {
  $('#msg').addEventListener('click', () => $('#msg').classList.toggle('full'));
  for (const [id, k, def] of [['#tsAxBox', 'fta.fold.tsAx', false], ['#tiBox', 'fta.fold.ti', false]]) { const d = $(id); if (!d) continue; d.open = !!loadLS(k, def); d.addEventListener('toggle', () => saveLS(k, d.open)); }
}
