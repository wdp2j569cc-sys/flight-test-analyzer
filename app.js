'use strict';
const APP_VERSION = '0.77.0';
/* 비행시험 데이터 분석기 (초안)
 * - 브라우저만으로 동작 (오프라인). 그래프: vendor/plotly.min.js
 * - 신호마다 획득 주기가 달라 CSV 칸이 비어 있는 경우를 전제로, 신호별로 (시간, 값) 샘플을 따로 뽑는다.
 * - 그래프는 원본 샘플 그대로, 계산(이착륙·조종방식)은 공통 시간축으로 리샘플한 값으로 한다.
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------- 정의 ---------- */
/* 항목 = params.js 의 파라미터 사전 (core: 이착륙·조종방식 판정, extra: 추가 비행 파라미터) · FIELDS · FIELD 도 params.js (v0.55) */
const defUnitOf = fd => fd.qty ? (fd.defUnit && UNITS[fd.qty].list[fd.defUnit] ? fd.defUnit : Object.keys(UNITS[fd.qty].list)[0]) : '';   // 열 이름에 단위가 없을 때
const W = w => `(^|[^a-z])(${w})([^a-z]|$)`;      // 단어 경계 (밑줄 포함)
const GUESS = { time: [/utc/i, new RegExp(W('time') + '|시간|시각', 'i')] };
const MODE_EXTRA = ['#c99a00', '#8e8e93', '#5856d6', '#00c7be'];     // v0.56: 조종방식 색 = 앞 8개는 그래프 선 색(SERIES_COLORS, 라이트·다크 검사 통과)과 같은 순서, 9번째부터 이것     // v0.47: 앞 8개 = 검사한 색 (방식은 이름표·범례가 같이 있음)
/* 설정 표 · 기본값 · 설정 정리(cleanCfg · migrateCfg) 는 cfg.js (v0.57) */

const S = {
  files: [], map: {}, tmap: {}, extras: [],
  sig: {}, grid: null, ev: null, modes: null, t0: 0,
  cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))),
  modeNames: loadLS('fta.modeNames', {}),
  panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null),
  tsSel: null, tsModeSel: null, tsRange: null,
};

/* 잠금을 푼 뒤 저장된 설정을 다시 읽음 (처음 읽을 때는 잠겨 있어 기본값) */
function loadState() {
  S.res = null;                                   // 열 분해능: 잠금 풀린 뒤 저장값에서 다시 읽음
  Object.assign(S, { cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))), modeNames: loadLS('fta.modeNames', {}),
    panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null) });
}
function msg(t, cls = '') { const m = $('#msg'); m.textContent = t; m.className = cls; if (cls === 'err') uxEv('err'); }
/* v0.56: 알림은 작업 순서 옆 한 줄 — 누르면 펼침 · 접힌 칸(시간 그래프 편집 · 시험 정보) 열림 상태 기억 */
function bindFold() {
  $('#msg').addEventListener('click', () => $('#msg').classList.toggle('full'));
  for (const [id, k, def] of [['#tsAxBox', 'fta.fold.tsAx', false], ['#tiBox', 'fta.fold.ti', false]]) { const d = $(id); if (!d) continue; d.open = !!loadLS(k, def); d.addEventListener('toggle', () => saveLS(k, d.open)); }
}
