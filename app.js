'use strict';
const APP_VERSION = '0.52.0';
/* 비행시험 데이터 분석기 (초안)
 * - 브라우저만으로 동작 (오프라인). 그래프: vendor/plotly.min.js
 * - 신호마다 획득 주기가 달라 CSV 칸이 비어 있는 경우를 전제로, 신호별로 (시간, 값) 샘플을 따로 뽑는다.
 * - 그래프는 원본 샘플 그대로, 계산(이착륙·조종방식)은 공통 시간축으로 리샘플한 값으로 한다.
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------- 정의 ---------- */
/* 항목 = params.js 의 파라미터 사전 (core: 이착륙·조종방식 판정, extra: 추가 비행 파라미터) */
const FIELDS = PARAMS.map(p => ({ key: p.key, label: p.label, unit: p.qty ? UNITS[p.qty].base : '', kind: p.kind, qty: p.qty || null, group: p.group, defUnit: p.defUnit || '' }));
const defUnitOf = fd => fd.qty ? (fd.defUnit && UNITS[fd.qty].list[fd.defUnit] ? fd.defUnit : Object.keys(UNITS[fd.qty].list)[0]) : '';   // 열 이름에 단위가 없을 때
const FIELD = Object.fromEntries(FIELDS.map(f => [f.key, f]));
const W = w => `(^|[^a-z])(${w})([^a-z]|$)`;      // 단어 경계 (밑줄 포함)
const GUESS = { time: [/utc/i, new RegExp(W('time') + '|시간|시각', 'i')] };
const PHASES = [
  ['taxi',    '지상(택시·정지)',          '#aeaeb2'],
  ['to_roll', '이륙 지상활주',             '#ff9500'],
  ['to_air',  '이륙 상승(이륙완료까지)',   '#ffcc00'],
  ['air',     '비행',                      '#007aff'],
  ['appr',    '최종 접근(기준높이~접지)',  '#af52de'],
  ['ld_roll', '착륙 지상활주',             '#ff3b30'],
  ['unk',     '미상(WOW 없음)',            '#dadce0'],
];
const PH = Object.fromEntries(PHASES.map((p, i) => [p[0], i]));
const MODE_COLORS = ['#0a64d6', '#e06f00', '#1e8e3e', '#d70015', '#8944ab', '#9a6b1c', '#c2367a', '#00879e', '#c99a00', '#8e8e93', '#5856d6', '#00c7be'];     // v0.47: 앞 8개 = 검사한 색 (방식은 이름표·범례가 같이 있음)
const DEF_CFG = {
  enc: 'utf-8', headerRow: 1, skipRows: 0, tUnit: 1, timeDisp: 'clock', tOffset: 0, dayAlign: true, concatSame: true,
  tReverse: true, gridHz: 0, maxGap: 0, dedupe: false, posFill: 'auto',
  wowGround: 1, debounce: 1.0, rollGs: 30, toRef: 'radalt', toHeight: 15, ldHeight: 15,
  stopGs: 30, sinkWin: 1, sinkCaution: 1.83, sinkWarn: 3.05, nzHard: 1.7, fullStopGs: 5, winBefore: 15, winAfter: 15,
  rollRef: 'brake', brakeRel: 1, gsAngle: 3, gsAim: 300, atoMode: '', tdRef: 'mainAny', bounceWin: 3, wowGlitch: 0.1, bounceMinAir: 0.1, gsBridge: 10,
  runways: [], cfgVer: 6, icdScale: false,
  maSettle: 10, holdAlt: 15, holdSpd: 5, holdAng: 5, tdBoxAlong: 150, tdBoxCross: 10, linkGap: 1, gcsLat: '', gcsLon: '',
  mapBg: 'on', mapOpacity: 1, rwyWidth: 45, rwyAuto: true, legendPos: 'tr', yZero: true, airspaces: [], tileUrl: TILE_PRESETS[0][1], tileAttr: '',
  accToRoll: 0, accLdRoll: 0, accCross: 0, accBounce: 0, accXwind: 0, accRule: 'guard',   // 합격 기준 (0 = 기준 없음, v0.33)
  critSet: 'usar', acEng: 'single', acMtow: 0, acMlw: 0, acWingS: 0, acVs0: 0, acVs1: 0, acVmc: 0, acVref: 0, acDh: 0, acBaseW: 0, redRule: '',
  valAct: 'drop', valOk: '', frzSec: 5, frzAct: 'mark', raMax: 610, wlCross: 0, wlHead: 0, wlTail: 0, resIcd: false,
  windUnit: 'kmh', acSpdKmh: true,   // 풍속 표시·입력 단위 (kmh · ms) · 기체 제원 속도가 km/h 인 설정 표시 (v0.43, 없으면 예전 kt 값 → km/h 로 바꿈)
  hdgVar: 0, loPitchMax: '', loRollMax: '', tdPitchMin: '', tdPitchMax: '', tdRollMax: '', tdCrabMax: '', excTable: '',   // 기수 방위 보정(자편각 °, 동 +) · 이착륙 자세 기준(°, 빈칸 = 없음) · 한계 초과 목록 (v0.42)
    // 유효 비트 (무효 샘플 빼기/표시만, 유효 값 JSON) · 값 고정 (초, 0 = 끔; 표시만/빼기) (v0.41)
    // 기준 세트 · 기체 제원 (v0.38, 0 = 입력 안 함, 속도 km/h CAS — v0.43 부터)
  sinkUsar: 2.13, vrPitch: 1, apprWin: 5,
  asCal: true,                                     // 대기속도 위치오차 교정 완료 (USAR 1323, v0.52) — 판정 근거 표시만
  rtoMode: '', rtoGs: 60, accAsd: 0, gaMode: '', gaMaxH: 60, gaClimb: 30, gaGrad: 3.3, gaMinH: 0,   // 이륙 포기 · 복행 (U1490(e)(f) · U1492 · USAR 77, v0.52)
  porpAmp: 2, porpCyc: 2, gloopRate: 10, gloopHdg: 15,                                          // 착륙 퍼포이징 · 지상 루프 (USAR 75(c), v0.52)          // USAR 473(d) 설계 제한 강하속도(m/s, 7 ft/s) · 기수 들기 = 활주 피치 + °· 접근 속도 최소를 보는 시간(s)
  windH: 10, windAdsH: 2, gustSec: 3,               // 바람 (AC 25-7D 9.5.2.3, v0.35): 풍속계 높이(m) · 기체 대기자료 센서의 지상 높이(m) · 돌풍 가운데 이동평균(s)
  uGs: 0.36, uHt: 0.15, uPos: 1.5,                  // 불확도: 센서 정확도(1σ) — 기체 센서 사양으로 바꿀 것
  valUtime: 0.05, valUdist: 5, valUsink: 0.1, valUdur: 0.1,
  // 이름표 (줄마다 "값 이름") · 내보내는 그림 글자 크기(pt)
  modeTable: '0x10 점검\n0x20 노브\n0x30 점항법\n0x40 카메라 유도\n0x50 활주이동\n0x51 고속활주\n0x52 자동이륙\n0x53 자동착륙\n0x54 복행\n0x55 자동임무\n0x56 자동귀환\n0x57 활주중지\n0x58 이륙중지\n0x59 비행종료\n0x60 지상대기',
  sysTable: '000 대기\n001 지상\n010 이륙\n011 임무\n100 착륙', figPt: 9,   // 검증: 기존 방법 값의 불확도(95 %) 기본
};
const WIND_HMIN = 1.524;     // 5 ft (AC 25-7D 3.1.5.2: 이보다 낮은 높이는 1/7 제곱 보정에 쓰지 않음)
const WIND_LIM = { windH: [WIND_HMIN, 300], windAdsH: [0, 50], gustSec: [1, 30] };
function clampWind(c) { for (const [k, [lo, hi]] of Object.entries(WIND_LIM)) c[k] = Math.min(hi, Math.max(lo, c[k])); }   // AC: 5 ft 미만 높이 안 씀, 돌풍 평균 1 s 이상
const OLD_MODE_TABLE = DEF_CFG.modeTable.replace('0x10 점검\n', '');
/* 설정 정리: 저장된 값·가져온 프로파일·분석 기록의 설정을 그대로 믿지 않음
 * (숫자 칸에 글자가 오면 계산이 '글자 이어붙이기'가 되고, 이름에 HTML 이 있으면 화면에 들어감) */
const CFG_ENUM = { timeDisp: ['clock', 'hms', 'elapsed'], toRef: ['radalt', 'alt'], rollRef: ['brake', 'mode', 'gs'], tdRef: ['mainAny', 'mainBoth', 'any'], mapBg: ['on', 'off'], legendPos: ['tr', 'tl', 'out'], accRule: ['guard', 'simple'], posFill: ['auto', 'off'], critSet: ['usar', 'faa'], acEng: ['single', 'multi'], valAct: ['drop', 'mark'], frzAct: ['mark', 'drop'], windUnit: ['kmh', 'ms'],
  enc: ['utf-8', 'euc-kr', 'utf-16le', 'utf-16be', 'windows-1252', 'shift_jis'] };
function cleanCfg(c0) {
  const c = Object.assign({}, DEF_CFG, c0 && typeof c0 === 'object' ? c0 : {});
  const name = v => String(v ?? '').replace(/[<>"&]/g, '').slice(0, 60), numTxt = v => String(v ?? '').replace(/[^0-9.+\-eE]/g, '').slice(0, 30);
  const num = (v, d) => { const x = typeof v === 'string' && v.trim() === '' ? NaN : +v; return isFinite(x) ? x : d; };
  for (const [k, d] of Object.entries(DEF_CFG)) {
    if (typeof d === 'number') c[k] = num(c[k], d);
    else if (typeof d === 'boolean') c[k] = !!c[k];
    else if (typeof d === 'string') c[k] = String(c[k] ?? d).slice(0, k === 'redRule' || k === 'valOk' ? 2000 : k === 'excTable' ? 4000 : 500);
  }
  for (const [k, list] of Object.entries(CFG_ENUM)) if (!list.includes(c[k])) c[k] = DEF_CFG[k];
  for (const k of ['atoMode', 'rtoMode', 'gaMode']) { const am = String(c[k] ?? '').trim();      // 0x52 처럼 16진으로 넣어도 됨
    c[k] = am === '' ? '' : /^0x[0-9a-f]+$/i.test(am) ? String(parseInt(am, 16)) : String(num(am, '')).slice(0, 12); }
  for (const k of ['rtoGs', 'accAsd', 'gaMaxH', 'gaClimb', 'gaGrad', 'gaMinH', 'porpAmp', 'porpCyc', 'gloopRate', 'gloopHdg']) c[k] = Math.min(10000, Math.max(0, c[k]));
  c.figPt = Math.min(40, Math.max(6, c.figPt));
  for (const k of ['loPitchMax', 'loRollMax', 'tdPitchMin', 'tdPitchMax', 'tdRollMax', 'tdCrabMax']) c[k] = numTxt(c[k]);
  c.raMax = Math.min(10000, Math.max(0, c.raMax));    // 레이더 고도계 측정 상한 m (0 = 끔)
  for (const k of ['wlCross', 'wlHead', 'wlTail']) c[k] = Math.min(100, Math.max(0, c[k]));     // 이착륙 바람 제한치 m/s (0 = 선 없음)
  c.hdgVar = 0;                                   // 기수 방위는 진북 기준 (v0.44.1 칸 숨김, v0.44.3 예전 값도 0)
  if (c0 && typeof c0 === 'object' && c0.acSpdKmh === undefined)        // v0.42 이전 설정: 기체 제원 속도가 kt → km/h
    for (const k of ['acVs0', 'acVs1', 'acVmc', 'acVref']) if (c[k] > 0) c[k] = +(c[k] * 1.852).toFixed(1);
  c.acSpdKmh = true;
  clampWind(c);
  for (const k of ['modeTable', 'sysTable']) c[k] = c[k].replace(/[<>&"]/g, '');
  if (!/^https?:\/\/[^\s"<>]+$/.test(c.tileUrl)) c.tileUrl = /^\s*$/.test(c.tileUrl) ? '' : DEF_CFG.tileUrl;
  c.tileAttr = name(c.tileAttr).slice(0, 200);
  c.gcsLat = numTxt(c.gcsLat); c.gcsLon = numTxt(c.gcsLon);
  if (c.maKeys !== undefined) c.maKeys = (Array.isArray(c.maKeys) ? c.maKeys : []).map(String).filter(k => /^[\w:.가-힣-]{1,80}$/.test(k)).slice(0, 30);
  c.runways = (Array.isArray(c.runways) ? c.runways : []).filter(r => r && typeof r === 'object').slice(0, 50)
    .map(r => ({ name: name(r.name), lat1: numTxt(r.lat1), lon1: numTxt(r.lon1), lat2: numTxt(r.lat2), lon2: numTxt(r.lon2), n1: name(r.n1), n2: name(r.n2), elev: numTxt(r.elev) }));
  c.airspaces = (Array.isArray(c.airspaces) ? c.airspaces : []).map(cleanAirspace).filter(Boolean);
  if (c.formulas !== undefined) c.formulas = (Array.isArray(c.formulas) ? c.formulas : []).filter(x => x && typeof x === 'object').slice(0, 200)
    .map(x => ({ name: String(x.name ?? '').replace(/[^\w가-힣]/g, '_').slice(0, 40), unit: name(x.unit).slice(0, 20), expr: String(x.expr ?? '').slice(0, 1000), on: x.on !== false }));
  if (c.corr !== undefined) c.corr = Object.fromEntries(Object.entries(c.corr && typeof c.corr === 'object' ? c.corr : {}).map(([k, v]) => [k, v === '' ? '' : num(v, '')]));
  if (c.steady !== undefined) { const t = c.steady && typeof c.steady === 'object' ? c.steady : {};
    c.steady = { crit: (Array.isArray(t.crit) ? t.crit : []).map(x => ({ k: String(x && x.k || ''), tol: num(x && x.tol, 0), on: !!(x && x.on) })), minDur: num(t.minDur, 10), air: t.air !== false, sameMode: !!t.sameMode,
      out: (Array.isArray(t.out) ? t.out : []).map(String) }; }
  if (c.trackPairs !== undefined) c.trackPairs = (Array.isArray(c.trackPairs) ? c.trackPairs : []).filter(x => x && typeof x === 'object')
    .map(x => ({ cmd: String(x.cmd || ''), act: String(x.act || ''), band: num(x.band, 0), stepMin: x.stepMin === '' || x.stepMin === undefined ? '' : num(x.stepMin, ''), wrap: !!x.wrap, air: x.air !== false, mode: x.mode === '' || x.mode === undefined ? '' : String(num(x.mode, '')) }));
  return c;
}

/* 예전 설정 고치기: 저장된 cfgVer 이 없으면 0 으로 보고 단계마다 한 번만. 시작할 때와 설정 묶음을 불러올 때 같이 씀 */
function migrateCfg(c) {
  c = Object.assign({}, c && typeof c === 'object' ? c : {});
  const v = +c.cfgVer || 0;
  if (v < 2) c.tReverse = true;
  if (v < 3 && c.gridHz === 10) c.gridHz = 0;
  if (v < 4) { if (c.rwy1Lat && !(Array.isArray(c.runways) && c.runways.length)) c.runways = [{ name: '', lat1: c.rwy1Lat, lon1: c.rwy1Lon, lat2: c.rwy2Lat, lon2: c.rwy2Lon, n1: c.rwy1Name || '', n2: c.rwy2Name || '' }];
    for (const k of ['rwy1Lat', 'rwy1Lon', 'rwy2Lat', 'rwy2Lon', 'rwy1Name', 'rwy2Name']) delete c[k]; }
  if (v < 5 && typeof c.modeTable === 'string') {
    if (c.modeTable === OLD_MODE_TABLE) c.modeTable = DEF_CFG.modeTable;      // 0.21.0 기본표 → 0x10 점검 추가
    else if (!/^\s*(0x0*10|16)[\s=:,]/im.test(c.modeTable)) c.modeTable = '0x10 점검\n' + c.modeTable;   // 직접 고친 표에도 한 번 넣음 (그 뒤 지우면 그대로)
  }
  if (v < 6 && +c.sinkWin === 2) c.sinkWin = 1;                         // 0.31.0: 접지 강하율 구간 2 s → 1 s (접지 직전 1 s 평균)
  c.cfgVer = DEF_CFG.cfgVer;
  return c;
}

const S = {
  files: [], map: {}, tmap: {}, extras: [],
  sig: {}, grid: null, ev: null, modes: null, t0: 0,
  cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))),
  modeNames: loadLS('fta.modeNames', {}),
  panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null),
  tsSel: null, tsModeSel: null, tsRange: null,
};

function loadLS(k, d) { try { return JSON.parse(LS.getItem(k)) || d; } catch (e) { return d; } }
function saveLS(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) {} }   // LS: vault.js (민감 항목은 암호화 보관)
/* 잠금을 푼 뒤 저장된 설정을 다시 읽음 (처음 읽을 때는 잠겨 있어 기본값) */
function loadState() {
  S.res = null;                                   // 열 분해능: 잠금 풀린 뒤 저장값에서 다시 읽음
  Object.assign(S, { cfg: cleanCfg(migrateCfg(loadLS('fta.cfg', {}))), modeNames: loadLS('fta.modeNames', {}),
    panels: loadLS('fta.panels2', {}), axes: loadLS('fta.axes', {}), xTop: loadLS('fta.xTop', 'none'), ovAxes: loadLS('fta.ovAxes', null), xyAxes: loadLS('fta.xyAxes', null), evtLay: loadLS('fta.evtLay', null), prAxes: loadLS('fta.prAxes', null) });
}
function msg(t, cls = '') { const m = $('#msg'); m.textContent = t; m.className = cls; if (cls === 'err') uxEv('err'); }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function f(v, d = 1) { return (v === null || v === undefined || !isFinite(v)) ? '-' : Number(v).toFixed(d); }

/* ---------- CSV ---------- */
function splitQuoted(line, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur); return out;
}
/* 큰 파일 대응: 열 때는 앞부분(2 MB)만 읽어 열 이름·미리보기를 만들고, 분석할 때 필요한 열만 파일 전체를 조각(16 MB)으로 읽음 */
const HEAD_BYTES = 2 << 20, CHUNK = 16 << 20;
async function parseFile(F) {
  const buf = await F.blob.slice(0, HEAD_BYTES).arrayBuffer();
  let text = new TextDecoder(F.enc).decode(buf);
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.split(/\r?\n/);
  const whole = F.blob.size <= HEAD_BYTES;
  if (!whole) lines.pop();                                   // 잘린 마지막 줄
  const hi = Math.max(0, (S.cfg.headerRow | 0) - 1), hl = lines[hi] || '';
  const delim = [',', ';', '\t'].map(d => [d, hl.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  F.delim = delim; F.split = l => (l.indexOf('"') < 0 ? l.split(delim) : splitQuoted(l, delim));
  F.commaDec = delim !== ',' && lines.slice(hi + 1, hi + 200).some(l => /(^|[;\t])\s*-?\d+,\d+\s*($|[;\t])/.test(l));
  const seen = {};
  F.headers = F.split(hl).map((h, i) => {
    let n = h.trim() || `col${i + 1}`;
    if (seen[n]) n = `${n} #${++seen[n]}`; else seen[n] = 1;
    return n;
  });
  F.start = hi + 1 + (S.cfg.skipRows | 0);
  F.sample = [];
  let cnt = 0, chars = 0;
  for (let i = F.start; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    cnt++; chars += lines[i].length + 1;
    if (F.sample.length < 5000) F.sample.push(F.split(lines[i]));
  }
  F.rowCount = whole ? cnt : null;
  F.rowsEst = whole || !cnt ? cnt : Math.round(F.blob.size / (chars / cnt));
  F.cache = {}; F._tc = null;
}
class Grow {
  constructor(T) { this.T = T; this.a = new T(1 << 14); this.n = 0; }
  push(x) { if (this.n === this.a.length) { const b = new this.T(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}
/* 파일을 훑어 여러 (값 열, 시간 열) 쌍의 샘플을 뽑음. 시간 열마다 자정 넘김을 이어 붙임
 * 큰 파일은 줄 경계로 나눠 여러 Web Worker 가 동시에 읽고(CPU 코어 수만큼), 파일 지문(SHA-256)도 따로 동시에 계산.
 * 나눈 조각마다 자정 넘김·글자 상태값 번호를 따로 매긴 뒤, 여기서 순서대로 이어 붙여 한 번에 읽은 것과 같게 맞춤 */
const PAR_MIN = 8 << 20;              // 이보다 작은 파일은 그냥 한 번에 (Worker 를 띄우는 시간이 더 큼)
function readRangeSrc() {             // Worker 와 화면 쪽이 같이 쓰는 읽기 함수 (문자열로 Worker 에 넘김 → 바깥 변수 쓰지 않음)
  return `const NUM_RE = ${NUM_RE};\n` + [Grow, splitQuoted, fastNum, clockSec, parseTimeU, numU, pickCols, readRange].map(fn => fn.toString()).join('\n');
}
/* 필요한 열만 잘라냄 (열이 수백 개인 파일에서 줄 전체를 나누지 않음) */
function pickCols(l, d, idx, out) {
  if (l.indexOf('"') >= 0) { const r = splitQuoted(l, d); for (let k = 0; k < idx.length; k++) out[k] = r[idx[k]]; return; }
  let col = 0, pos = 0, k = 0;
  while (k < idx.length) {
    const e = l.indexOf(d, pos);
    if (col === idx[k]) { out[k++] = e < 0 ? l.slice(pos) : l.slice(pos, e); while (k < idx.length && idx[k] === col) { out[k] = out[k - 1]; k++; } }
    if (e < 0) { while (k < idx.length) out[k++] = undefined; break; }
    pos = e + d.length; col++;
  }
}
/* blob 의 [s, e) 바이트(줄 시작 ~ 줄 시작)를 읽음. skip = 앞에서 건너뛸 줄 수(머리글) */
async function readRange(blob, s, e, o, prog) {
  const P = o.pairs, tcis = o.tcis, tk = P.map(p => tcis.indexOf(p.tci));
  const cols = [...new Set([...tcis, ...P.map(p => p.ci)])].sort((a, b) => a - b), at = c => cols.indexOf(c);
  const tPos = tcis.map(at), vPos = P.map(p => at(p.ci)), cell = new Array(cols.length);
  const tst = tcis.map(() => ({ add: 0, prev: NaN, first: NaN, firstClock: false })), tv = new Float64Array(tcis.length);
  const out = P.map(() => ({ t: new Grow(Float64Array), v: new Grow(Float64Array), missT: 0, cpos: null, lab: [], ids: {} }));
  const dec = new TextDecoder(o.enc), CH = 16 << 20;
  let rest = '', line = 0, rows = 0;
  const doLine = l => {
    if (line++ < o.skip) return;
    if (l.charCodeAt(l.length - 1) === 13) l = l.slice(0, -1);
    if (!l || !l.trim()) return;
    rows++;
    pickCols(l, o.delim, cols, cell);
    for (let k = 0; k < tcis.length; k++) {
      const rawT = cell[tPos[k]]; let v = parseTimeU(rawT, o.tUnit);
      if (!Number.isNaN(v)) {
        const st = tst[k];
        if (Number.isNaN(st.first)) { st.first = v; st.firstClock = /^\s*"?\d{1,2}:\d{2}/.test(rawT || ''); }
        else if (v + st.add < st.prev - 43200 && /^\s*"?\d{1,2}:\d{2}/.test(rawT || '')) st.add += 86400;
        v += st.add; st.prev = v;
      }
      tv[k] = v;
    }
    for (let p = 0; p < P.length; p++) {
      const raw = cell[vPos[p]]; if (raw === undefined) continue;
      const q = out[p];
      let v = P[p].tt ? parseTimeU(raw, o.tUnit) : numU(raw, o.commaDec);       // tt: 같은 행의 다른 시간 열 (시간 열 맞춤용)
      let code = null;
      if (Number.isNaN(v)) {
        if (!P[p].disc) continue;
        const sv = raw.trim().replace(/"/g, ''); if (!sv) continue;
        const u = sv.toUpperCase();
        if (/^0X[0-9A-F]+$/.test(u)) v = parseInt(u, 16);                   // 0x52 처럼 16진으로 기록된 상태값
        else if (/^(TRUE|ON|GND|GROUND|ON[ _]?GROUND|WOW|WEIGHT[ _]?ON[ _]?WHEELS?|접지|지상|T|Y|YES)$/.test(u)) v = 1; else if (/^(FALSE|OFF|AIR|AIRBORNE|IN[ _]?AIR|FLIGHT|공중|비행|F|N|NO)$/.test(u)) v = 0;
        else { if (!(sv in q.ids)) { q.ids[sv] = q.lab.length; q.lab.push(sv); } code = q.ids[sv]; v = code; }
      }
      const t = tv[tk[p]];
      if (Number.isNaN(t) || t === Infinity || t === -Infinity) { q.missT++; continue; }
      if (code !== null) (q.cpos || (q.cpos = new Grow(Uint32Array))).push(q.t.n);
      q.t.push(t); q.v.push(v);
    }
  };
  for (let pos = s; pos < e; pos += CH) {
    const last = pos + CH >= e;
    let txt = rest + dec.decode(new Uint8Array(await blob.slice(pos, Math.min(e, pos + CH)).arrayBuffer()), { stream: !last });
    if (pos === 0 && txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
    const ls = txt.split('\n');
    rest = last ? '' : ls.pop();
    for (let i = 0; i < ls.length; i++) doLine(ls[i]);
    if (prog) await prog(Math.min(1, (pos + CH - s) / Math.max(1, e - s)));
  }
  return { rows, tc: tst.map(x => ({ first: x.first, firstClock: x.firstClock, lastEff: x.prev })),
    pairs: out.map(q => ({ t: q.t.done(), v: q.v.done(), missT: q.missT, lab: q.lab, cpos: q.cpos ? q.cpos.done() : null })) };
}
/* 줄 경계로 나눔: 대략 같은 크기 n 조각의 시작 바이트 */
async function lineCuts(blob, n) {
  const size = blob.size, cuts = [0];
  for (let k = 1; k < n; k++) {
    let p = Math.floor(size * k / n); if (p <= cuts[cuts.length - 1]) continue;
    for (let tries = 0; tries < 64 && p < size; tries++) {
      const b = new Uint8Array(await blob.slice(p, p + 65536).arrayBuffer()), i = b.indexOf(10);
      if (i >= 0) { p += i + 1; break; } p += b.length;
    }
    if (p < size && p > cuts[cuts.length - 1]) cuts.push(p);
  }
  cuts.push(size); return cuts;
}
let WORKER_URL = null;
function workerUrl() {
  if (!WORKER_URL) WORKER_URL = URL.createObjectURL(new Blob([`'use strict';\n${readRangeSrc()}\n${Sha256.toString()}
self.onmessage = async ev => { const m = ev.data;
  try {
    if (m.hash) { const h = new Sha256(), CH = 16 << 20; for (let p = 0; p < m.blob.size; p += CH) h.update(new Uint8Array(await m.blob.slice(p, p + CH).arrayBuffer())); self.postMessage({ hash: h.hex() }); return; }
    let lastP = 0; const r = await readRange(m.blob, m.s, m.e, m.o, x => { if (x - lastP > 0.05) { lastP = x; self.postMessage({ prog: x }); } });
    const tr = []; for (const p of r.pairs) { tr.push(p.t.buffer, p.v.buffer); if (p.cpos) tr.push(p.cpos.buffer); }
    self.postMessage({ r }, tr);
  } catch (e) { self.postMessage({ err: String(e && e.message || e) }); } };`], { type: 'text/javascript' }));
  return WORKER_URL;
}
function runWorker(msgData, onProg) {
  return new Promise((res, rej) => {
    let w; try { w = new Worker(workerUrl()); } catch (e) { rej(e); return; }
    w.onmessage = ev => { const d = ev.data; if (d.prog !== undefined) { if (onProg) onProg(d.prog); return; } w.terminate(); if (d.err) rej(new Error(d.err)); else res(d); };
    w.onerror = e => { w.terminate(); rej(new Error(e.message || 'Worker 오류')); };
    w.postMessage(msgData);
  });
}
const nWorkers = () => Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
async function extractPairs(F, pairs, prog) {
  const tcis = [...new Set(pairs.map(p => p.tci))];
  const o = { pairs, tcis, enc: F.enc, delim: F.delim || ',', commaDec: !!F.commaDec, tUnit: S.cfg.tUnit, skip: F.start };
  const size = F.blob.size, par = typeof Worker === 'function' && size >= PAR_MIN && !/^utf-16/i.test(F.enc) && !S.noWorkers;
  let parts = null, hashP = null;
  if (par) {
    try {
      const cuts = await lineCuts(F.blob, Math.min(nWorkers(), Math.ceil(size / (4 << 20)))), pr = new Array(cuts.length - 1).fill(0);
      hashP = F.sha256 ? null : runWorker({ hash: 1, blob: F.blob }).then(d => d.hash, () => null);
      const tick = () => prog(pr.reduce((a, x, i) => a + x * (cuts[i + 1] - cuts[i]), 0) / size);
      parts = (await Promise.all(cuts.slice(0, -1).map((c, i) => runWorker({ blob: F.blob, s: c, e: cuts[i + 1], o: Object.assign({}, o, { skip: i ? 0 : o.skip }) }, x => { pr[i] = x; tick(); })))).map(d => d.r);
      S.readMode = `동시 읽기 ${parts.length}개`;
    } catch (e) { console.warn('Worker 로 읽기 실패 → 한 번에 읽음', e); parts = null; }
  }
  if (!parts) {
    const hash = F.sha256 ? null : new Sha256();
    const blob = hash ? { slice: (a, b) => { const sl = F.blob.slice(a, b); return { arrayBuffer: async () => { const ab = await sl.arrayBuffer(); hash.update(new Uint8Array(ab)); return ab; } }; } } : F.blob;
    parts = [await readRange(blob, 0, size, o, async x => { prog(x); await new Promise(r => { setTimeout(r, 0); }); })];
    if (hash) F.sha256 = hash.hex();
    S.readMode = '한 번에 읽기';
  }
  // 이어 붙이기: 시간 열마다 조각 사이 자정 넘김(누적 +86400), 글자 상태값 번호(처음 나온 순서대로 1000, 1001, …)
  const A = tcis.map(() => 0), prev = tcis.map(() => NaN), tk = pairs.map(p => tcis.indexOf(p.tci));
  const codes = pairs.map(() => ({ map: {}, labels: {}, next: 1 }));
  for (const r of parts) {
    const add = tcis.map((_, k) => {
      const c = r.tc[k];
      if (!Number.isNaN(c.first)) { if (!Number.isNaN(prev[k]) && c.first + A[k] < prev[k] - 43200 && c.firstClock) A[k] += 86400; prev[k] = c.lastEff + A[k]; }
      return A[k];
    });
    r.pairs.forEach((q, p) => {
      const a = add[tk[p]]; if (a) for (let i = 0; i < q.t.length; i++) q.t[i] += a;
      if (q.cpos) { const C = codes[p], g = q.lab.map(sv => { if (!(sv in C.map)) { C.map[sv] = 1000 + C.next++; C.labels[C.map[sv]] = sv; } return C.map[sv]; }); for (const i of q.cpos) q.v[i] = g[q.v[i]]; }
    });
  }
  const cat = arrs => { if (arrs.length === 1) return arrs[0]; const n = arrs.reduce((a, x) => a + x.length, 0), out = new Float64Array(n); let o2 = 0; for (const x of arrs) { out.set(x, o2); o2 += x.length; } return out; };
  pairs.forEach((p, k) => { F.cache[p.key] = { t: cat(parts.map(r => r.pairs[k].t)), v: cat(parts.map(r => r.pairs[k].v)), missT: parts.reduce((a, r) => a + r.pairs[k].missT, 0), labels: codes[k].labels }; });
  F.rowCount = parts.reduce((a, r) => a + r.rows, 0);
  if (hashP) F.sha256 = await hashP;
}
/* ---------- SHA-256 (파일 지문: 같은 파일인지 확인. 조각 단위로 계산) ---------- */
class Sha256 {
  constructor() {
    this.h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    this.buf = new Uint8Array(64); this.bl = 0; this.len = 0; this.w = new Uint32Array(64);
  }
  static K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  block(d, o) {
    const w = this.w, K = Sha256.K, h = this.h;
    for (let i = 0; i < 16; i++) w[i] = (d[o + 4 * i] << 24) | (d[o + 4 * i + 1] << 16) | (d[o + 4 * i + 2] << 8) | d[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3), s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7)), ch = (E & F) ^ (~E & G);
      const t1 = (H + S1 + ch + K[i] + w[i]) | 0;
      const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10)), mj = (A & B) ^ (A & C) ^ (B & C);
      const t2 = (S0 + mj) | 0;
      H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
    }
    h[0] += A; h[1] += B; h[2] += C; h[3] += D; h[4] += E; h[5] += F; h[6] += G; h[7] += H;
  }
  update(d) {
    let i = 0; this.len += d.length;
    if (this.bl) { while (this.bl < 64 && i < d.length) this.buf[this.bl++] = d[i++]; if (this.bl === 64) { this.block(this.buf, 0); this.bl = 0; } }
    for (; i + 64 <= d.length; i += 64) this.block(d, i);
    while (i < d.length) this.buf[this.bl++] = d[i++];
    return this;
  }
  hex() {
    const bits = this.len * 8, pad = new Uint8Array(((this.bl + 9 + 63) >> 6) * 64 - this.bl);
    pad[0] = 0x80;
    const dv = new DataView(pad.buffer); dv.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(pad.length - 4, bits >>> 0);
    this.update(pad);
    return Array.from(this.h, x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
}

/* ---------- 시간/숫자 ---------- */
const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
/* 빠른 숫자: Number() 로 읽고, NUM_RE 와 다르게 받아들이는 것(빈칸·0x·0b·0o·Infinity·따옴표)은 NaN → 느린 길에서 다시 판단 */
function fastNum(s) {
  const x = +s;
  if (Number.isNaN(x) || x === Infinity || x === -Infinity) return NaN;
  let i = 0; while (i < s.length && s.charCodeAt(i) <= 32) i++;
  if (i === s.length) return NaN;                                       // 빈칸뿐
  const c = s.charCodeAt(i) === 43 || s.charCodeAt(i) === 45 ? s.charCodeAt(i + 1) : s.charCodeAt(i), c2 = s.charCodeAt(i + (s.charCodeAt(i) === 43 || s.charCodeAt(i) === 45 ? 2 : 1));
  if (c === 48 && (c2 | 32) >= 98 && (c2 | 32) <= 120 && ((c2 | 32) === 98 || (c2 | 32) === 111 || (c2 | 32) === 120)) return NaN;   // 0b·0o·0x
  return x;
}
/* HH:MM:SS(.s) 를 정규식 없이 (가장 흔한 시각 형식) — 다른 꼴이면 NaN */
function clockSec(s) {
  let i = 0, n = s.length; while (i < n && s.charCodeAt(i) <= 32) i++; while (n > i && s.charCodeAt(n - 1) <= 32) n--;
  const hp = [0, 0, 0]; let k = 0, d = 0;
  for (; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c >= 48 && c <= 57) { hp[k] = hp[k] * 10 + c - 48; if (++d > 2) return NaN; }
    else if (c === 58) { if (!d || k === 2) return NaN; k++; d = 0; }
    else if ((c === 46 || c === 44) && k === 2 && d) { const fr = parseFloat('0.' + s.slice(i + 1, n)); if (Number.isNaN(fr) || !/^\d+$/.test(s.slice(i + 1, n))) return NaN; return hp[0] * 3600 + hp[1] * 60 + hp[2] + fr; }
    else return NaN;
  }
  return k === 2 && d ? hp[0] * 3600 + hp[1] * 60 + hp[2] : NaN;
}
function parseTimeU(s, u) {
  if (s === undefined) return NaN;
  const x = fastNum(s); if (!Number.isNaN(x)) return x * u;
  const c = clockSec(s); if (!Number.isNaN(c)) return c;
  s = s.trim().replace(/"/g, '');
  if (!s) return NaN;
  if (NUM_RE.test(s)) return parseFloat(s) * u;
  let m;
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/)))   // DDD:HH:MM:SS(IRIG)
    return ((+m[1]) * 24 + (+m[2])) * 3600 + (+m[3]) * 60 + parseFloat(m[4]);
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/)))
    return (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3].replace(',', '.'));
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})[ T]+(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)/)))
    return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], 0) / 1000 + parseFloat(m[6]);
  return NaN;
}
function parseTime(s) { return parseTimeU(s, S.cfg.tUnit); }
function numU(s, commaDec) {
  if (s === undefined) return NaN;
  const x = fastNum(s); if (!Number.isNaN(x)) return x;
  s = s.trim();
  if (!s) return NaN;
  if (s[0] === '"') s = s.replace(/"/g, '').trim();
  if (commaDec && s.indexOf(',') > 0) s = s.replace(',', '.');           // 12,5 (유럽식 소수점, 구분자가 ; 나 탭일 때)
  return NUM_RE.test(s) ? parseFloat(s) : NaN;
}
const num = numU;

/* ---------- 한 파일 안 시간 열 맞춤 ----------
 * 신호마다 다른 시간 열을 쓰면(예: GPS_TIME = GPS 주 초·ms, TIME = 시각) 기본 시간 열 기준으로 바꿈.
 * 같은 행에 둘 다 있으면: 배율(1·1000·10⁶) + 차이의 중앙값. 같은 행이 없으면: 하루 단위로만 맞춤. */
function tShift(F, tci) { return (F.tshift && F.tshift[tci]) || { k: 1, off: 0 }; }
function alignTimeCols(F, rel) {
  F.tshift = {};
  const notes = [], st = {};
  for (const [key, c] of Object.entries(F.cache)) { const [, tc, kd] = key.split('|'); if (kd !== '2' && c.t.length) st[tc] = Math.min(st[tc] ?? Infinity, c.t[0]); }
  for (const { ci, tci } of rel) {
    const c = F.cache[pairKey(ci, tci, 'tt')], n = c ? c.t.length : 0;
    let k = 1, off = NaN, how = '같은 행';
    if (n >= 2 && c.t[n - 1] - c.t[0] >= 1) {
      const s = (c.v[n - 1] - c.v[0]) / (c.t[n - 1] - c.t[0]);
      k = [1, 1e-3, 1e-6, 1e3, 1e6].find(x => Math.abs(s * x - 1) < 0.02);
      if (k) { const d = [], step = Math.max(1, Math.floor(n / 5000)); for (let i = 0; i < n; i += step) d.push(c.t[i] - k * c.v[i]); d.sort((a, b) => a - b); off = d[d.length >> 1]; }
    }
    if (!isFinite(off)) {                    // 같은 행이 없거나 관계를 모름 → 시작 시각 차이를 하루 단위로
      k = 1; how = '하루 단위'; const d = (st[tci] ?? NaN) - (st[ci] ?? NaN);
      off = isFinite(d) && Math.abs(d) >= 43200 ? Math.round(d / 86400) * 86400 : 0;
    }
    if (k === 1 && Math.abs(off) < 1e-6) continue;
    F.tshift[ci] = { k, off };
    notes.push(`${F.headers[ci]}${k !== 1 ? ` ×${k}` : ''} ${off >= 0 ? '+' : '−'}${fmtSec(Math.abs(off))} → ${F.headers[tci]} 기준(${how})`);
  }
  return notes;
}
function fmtSec(x) { return x >= 86400 ? `${Math.floor(x / 86400)}일 ${hms(x % 86400, 3)}` : x >= 60 ? hms(x, 3) : `${+x.toFixed(3)} s`; }

/* ---------- 신호 추출 ---------- */
const pairKey = (ci, tci, kind) => `${ci}|${tci}|${kind === 'disc' ? 1 : kind === 'tt' ? 2 : 0}`;
const HIGH_PREC = new Set(['lat', 'lon', 'time2']);
function buildSignal(Ms, ci, tci, kind, label, unit, key, conv = null) {
  const pk = pairKey(ci, tci, kind), labels = {};
  const parts = Ms.map(F => ({ F, c: F.cache[pk] })).filter(x => x.c);
  let tot = 0, missT = 0;
  for (const x of parts) { tot += x.c.t.length; missT += x.c.missT; Object.assign(labels, x.c.labels); }
  let t = new Float64Array(tot), v = new Float64Array(tot), o = 0;
  for (const { F, c } of parts) {           // 파일별 시각 보정 + 자정 맞춤 후 이어 붙임
    const sh = tShift(F, tci), off = sh.off + (F.toff || 0) + (F.dayShift || 0) + (F.dayBase || 0), k = sh.k;
    for (let i = 0; i < c.t.length; i++) { t[o] = c.t[i] * k + off; v[o++] = c.v[i]; }
    if (c.t.length) { let a = Infinity, b = -Infinity; for (const x of c.t) { if (x < a) a = x; if (x > b) b = x; } a = a * k + off; b = b * k + off; F.range = F.range ? [Math.min(F.range[0], a), Math.max(F.range[1], b)] : [a, b]; }
  }
  if (conv) { const [a, b] = conv.k; for (let i = 0; i < v.length; i++) v[i] = v[i] * a + b; }   // CSV 단위 → 기준 단위
  let mdt0 = NaN;
  if (S.cfg.dedupe && t.length) {
    { const d = []; const st = Math.max(1, Math.floor(t.length / 20000)); for (let i = st; i < t.length; i += st) { const x = t[i] - t[i - 1]; if (x > 0) d.push(x); } d.sort((a, b) => a - b); mdt0 = d.length ? d[d.length >> 1] : NaN; }
    const keep = [0]; for (let i = 1; i < v.length; i++) if (v[i] !== v[i - 1] || (i + 1 < v.length && v[i] !== v[i + 1]) || i === v.length - 1) keep.push(i);
    t = Float64Array.from(keep, i => t[i]); v = Float64Array.from(keep, i => v[i]);
  }
  let back = 0, dup = 0;
  for (let i = 1; i < t.length; i++) { if (t[i] < t[i - 1]) back++; else if (t[i] === t[i - 1]) dup++; }
  if (back) { const idx = Array.from(t, (_, i) => i).sort((a, b) => t[a] - t[b]); t = Float64Array.from(idx, i => t[i]); v = Float64Array.from(idx, i => v[i]); }
  // 메모리 절약: 위경도·큰 값이 아니면 4바이트로
  let mx = 0; for (let i = 0; i < v.length; i += 97) mx = Math.max(mx, Math.abs(v[i]) || 0);
  if (!HIGH_PREC.has(key) && mx < 1e5) v = Float32Array.from(v);
  const dts = [];
  let maxGap = 0;
  const st = Math.max(1, Math.floor(t.length / 20000));
  for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; if (d > maxGap) maxGap = d; if (i % st === 0 && d > 0) dts.push(d); }
  dts.sort((a, b) => a - b);
  const mdt = isFinite(mdt0) ? mdt0 : dts.length ? dts[dts.length >> 1] : NaN;
  const F0 = Ms[0], off0 = F0.toff || 0;
  return { t, v, kind, label, unit, labels, n: t.length, mdt, hz: 1 / mdt, maxGap, missT, back, dup, deduped: !!S.cfg.dedupe,
    col: `${groupName(F0)}: ${F0.headers[ci]}` + (conv ? ` (${conv.from}→${unit})` : ''), tcol: F0.headers[tci] + (off0 ? ` (${off0 > 0 ? '+' : ''}${off0} s)` : ''), file: F0.name };
}
/* ---------- 공통 시간축 ---------- */
function resample(sig, G, gridDt, Type = Float64Array) {
  const out = new Type(G.length).fill(NaN);
  const T = sig.t, V = sig.v, n = T.length;
  if (!n) return out;
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * (sig.mdt || 0), 2 * gridDt);
  let j = 0;
  for (let i = 0; i < G.length; i++) {
    const g = G[i];
    if (g < T[0]) continue;
    while (j < n - 1 && T[j + 1] <= g) j++;
    if (sig.kind === 'disc') {           // 직전값 유지 (자료가 끊긴 긴 공백은 유지하지 않음)
      // 다음 샘플까지 60초 이하(짧은 끊김)는 끝까지 유지, 그보다 긴 공백(다른 파일·장시간 끊김)은 신호 주기의 5배까지만
      if (j < n - 1 ? (T[j + 1] - T[j] <= Math.max(gap, 60) || sig.deduped || g - T[j] <= gap) : g - T[j] <= Math.max(gap, 10)) out[i] = V[j];
      continue;
    }
    if (j === n - 1) { if (g - T[j] <= gridDt * 0.5) out[i] = V[j]; continue; }
    const t0 = T[j], t1 = T[j + 1];
    if (t1 - t0 > gap && !(sig.deduped && V[j] === V[j + 1])) continue;
    out[i] = V[j] + (V[j + 1] - V[j]) * (g - t0) / (t1 - t0);
  }
  return out;
}
const GRID_MAX = 1.5e6;   // 공통 시간축 최대 점 수 (12시간 시험이면 약 34 Hz)
function buildGrid() {
  S._cumKm = null;                  // 거리 위 축 캐시 (자료가 바뀌면 다시)
  let ts = Infinity, te = -Infinity;
  for (const s of Object.values(S.sig)) if (s.n) { ts = Math.min(ts, s.t[0]); te = Math.max(te, s.t[s.n - 1]); }
  if (!isFinite(ts)) throw new Error('유효한 (시간, 값) 샘플이 없습니다. 시간 열 형식을 확인하세요.');
  const dur = Math.max(te - ts, 1);
  if (dur > 3 * 86400) {
    const by = {}; for (const s of Object.values(S.sig)) if (s.n) by[s.tcol] = Math.min(by[s.tcol] ?? Infinity, s.t[0]);
    throw new Error(`자료 길이가 ${f(dur / 3600, 0)}시간입니다. 시간 열·시각 보정이 맞는지 확인하세요. (시간 열별 첫 값: ${Object.entries(by).map(([k, v]) => `${k} ${fmtSec(Math.abs(v))}`).join(', ')} — 서로 다른 시간 기준이면 항목 표에서 시간 열을 하나로 고르세요)`);
  }
  // 0 = 자동: 가장 빠른 신호 주기(최대 50 Hz), 단 긴 시험은 점 수 제한. 이착륙 시각은 원본 WOW 샘플로 따로 다듬음
  let hz = +S.cfg.gridHz;
  if (!(hz > 0)) {
    const mx = Math.max(...Object.values(S.sig).map(s => isFinite(s.hz) ? s.hz : 0));
    hz = Math.min(50, Math.max(1, Math.round(mx)) || 10, Math.max(1, Math.floor(GRID_MAX / dur)));
  }
  if (dur * hz > 3e6) hz = 3e6 / dur;
  const N = Math.floor(dur * hz + 1e-6) + 1;           // 부동소수 오차로 마지막 샘플을 잃지 않게
  const G = new Float64Array(N);
  for (let i = 0; i < N; i++) G[i] = ts + i / hz;
  const v = {};
  for (const [k, s] of Object.entries(S.sig)) v[k] = resample(s, G, 1 / hz, HIGH_PREC.has(k) || s.v instanceof Float64Array ? Float64Array : Float32Array);
  S.grid = { t: G, dt: 1 / hz, hz: +hz.toFixed(3), v, N };
  S.t0 = ts;
  fillTrack();
}
/* ---------- 성긴 위치 채우기 (v0.36) ----------
 * 위경도가 공통 시간축보다 성기면(0.5 s 이상 간격) 두 위치 사이를 직선 대신
 *   ① 속도 적분: 북·동 속도(gs_n·gs_e) 또는 GS × 방위(hdg) 를 적분한 모양에, 다음 위치에서 생긴 차이를 시간 비례로 나눠 맞춤
 *      → 위치 점은 그대로 지나고 그 사이는 실제 움직임(선회·가감속)을 따름
 *   ② 속도가 없거나 적분이 위치와 크게 다르면: 3차 에르미트 곡선(앞뒤 위치로 기울기)
 * 원본 위치 점·공백(보간 안 하는 긴 끊김)은 바꾸지 않음. 설정 posFill = 'off' 면 예전처럼 직선 */
const POS_FILL_MIN = 0.5;
function trackVel(V, N) {          // 공통 시간축 북·동 속도 [m/s] 와 출처
  if (V.gs_n && V.gs_e) return { vn: Float64Array.from(V.gs_n, x => x / 3.6), ve: Float64Array.from(V.gs_e, x => x / 3.6), src: 'ne' };
  const H = S.sig.hdg;
  if (V.gs && H && H.n) {             // 방위는 sin·cos 를 따로 보간 (359° → 1° 를 180° 로 잇지 않게)
    const r = Math.PI / 180, rs = fn => resample(Object.assign({}, H, { v: Float64Array.from(H.v, x => fn(x * r)) }), S.grid.t, S.grid.dt);
    const cs = rs(Math.cos), sn = rs(Math.sin), vn = new Float64Array(N), ve = new Float64Array(N);
    for (let i = 0; i < N; i++) { const g = V.gs[i] / 3.6, m = Math.hypot(cs[i], sn[i]); vn[i] = g * cs[i] / m; ve[i] = g * sn[i] / m; }
    return { vn, ve, src: 'hdg' };
  }
  return null;
}
function trackCum(vel, N, dt) {     // 적분 변위 [m] 와 끊김 번호 (속도가 빠진 곳마다 번호가 바뀜)
  const Dn = new Float64Array(N), De = new Float64Array(N), run = new Int32Array(N); let r = 0;
  for (let i = 1; i < N; i++) {
    const ok = isFinite(vel.vn[i]) && isFinite(vel.ve[i]) && isFinite(vel.vn[i - 1]) && isFinite(vel.ve[i - 1]);
    if (!ok) { r++; Dn[i] = Dn[i - 1]; De[i] = De[i - 1]; run[i] = r; continue; }
    Dn[i] = Dn[i - 1] + (vel.vn[i] + vel.vn[i - 1]) / 2 * dt; De[i] = De[i - 1] + (vel.ve[i] + vel.ve[i - 1]) / 2 * dt; run[i] = r;
  }
  return { Dn, De, run };
}
function trackSegDR(c, G, dt, T0, T1, P0, P1) {   // ① 속도 적분 + 끝점 맞춤. 쓸 수 없으면 null
  const N = G.length, x0 = (T0 - G[0]) / dt, x1 = (T1 - G[0]) / dt, a = Math.floor(x0), b = Math.ceil(x1);
  if (a < 0 || b >= N || c.run[a] !== c.run[b]) return null;
  const at = (A, x) => { const k = Math.min(N - 2, Math.floor(x)), u = x - k; return A[k] + (A[k + 1] - A[k]) * u; };
  const n0 = at(c.Dn, x0), e0 = at(c.De, x0), pn = at(c.Dn, x1) - n0, pe = at(c.De, x1) - e0;
  const mLat = 111194.93, mLon = mLat * Math.cos(P0[0] * Math.PI / 180);
  const an = (P1[0] - P0[0]) * mLat, ae = (P1[1] - P0[1]) * mLon, en = an - pn, ee = ae - pe;
  if (Math.hypot(en, ee) > 10 + 0.5 * Math.max(Math.hypot(an, ae), Math.hypot(pn, pe))) return null;   // 속도 단위·방위가 위치와 안 맞음
  return (g, i) => { const u = (g - T0) / (T1 - T0);
    return [P0[0] + (c.Dn[i] - n0 + en * u) / mLat, P0[1] + (c.De[i] - e0 + ee * u) / mLon]; };
}
function trackSegHermite(La, Lo, j, gap) {        // ② 3차 에르미트 (앞뒤 위치가 이어져 있으면 그 기울기)
  const T = La.t, n = La.n, P = k => [La.v[k], Lo.v[k]];
  const ok = k => k >= 0 && k < n - 1 && T[k + 1] - T[k] <= gap && isFinite(La.v[k]) && isFinite(La.v[k + 1]);   // k ~ k+1 이어짐
  const slope = k => {               // 이어진 세 점의 2차 곡선 기울기 (가운데 우선, 끝에서는 한쪽 세 점), 두 점뿐이면 직선 기울기
    const ix = ok(k - 1) && ok(k) ? [k - 1, k, k + 1] : ok(k) && ok(k + 1) ? [k, k + 1, k + 2] : ok(k - 2) && ok(k - 1) ? [k - 2, k - 1, k] : null;
    if (!ix) { const lo = ok(k - 1) ? k - 1 : k, hi = ok(k) ? k + 1 : k; return hi > lo ? [0, 1].map(q => (P(hi)[q] - P(lo)[q]) / (T[hi] - T[lo])) : [0, 0]; }
    const x = ix.map(q => T[q]), x0 = T[k];
    const L = ix.map((_, a) => { const [b, c] = [0, 1, 2].filter(q => q !== a); return ((x0 - x[b]) + (x0 - x[c])) / ((x[a] - x[b]) * (x[a] - x[c])); });
    return [0, 1].map(q => ix.reduce((sum, p, a) => sum + L[a] * P(p)[q], 0));
  };
  const T0 = T[j], T1 = T[j + 1], h = T1 - T0, P0 = P(j), P1 = P(j + 1), m0 = slope(j), m1 = slope(j + 1);
  return g => { const u = (g - T0) / h, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return [0, 1].map(q => h00 * P0[q] + h10 * h * m0[q] + h01 * P1[q] + h11 * h * m1[q]); };
}
function fillTrack() {
  const g = S.grid, V = g.v, La = S.sig.lat, Lo = S.sig.lon;
  S.posFill = null;
  if (S.cfg.posFill === 'off' || !La || !Lo || !V.lat || !V.lon || La.n < 2 || La.n !== Lo.n) return;
  if (!(La.mdt >= POS_FILL_MIN && La.mdt > 2 * g.dt) || La.t.some((t, k) => t !== Lo.t[k])) return;
  const vel = trackVel(V, g.N), c = vel && trackCum(vel, g.N, g.dt), G = g.t, dt = g.dt;
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * La.mdt, 2 * dt);
  const st = { src: vel ? vel.src : '', dr: 0, hermite: 0, grid: g };
  let i = 0;
  for (let j = 0; j < La.n - 1; j++) {
    const T0 = La.t[j], T1 = La.t[j + 1];
    while (i < g.N && G[i] <= T0) i++;
    if (T1 - T0 > gap || !(i < g.N && G[i] < T1)) continue;
    const P0 = [La.v[j], Lo.v[j]], P1 = [La.v[j + 1], Lo.v[j + 1]];
    if (![...P0, ...P1].every(isFinite)) continue;
    let fn = c && trackSegDR(c, G, dt, T0, T1, P0, P1);
    if (fn) st.dr++; else { fn = trackSegHermite(La, Lo, j, gap); st.hermite++; }
    for (; i < g.N && G[i] < T1; i++) { const p = fn(G[i], i); V.lat[i] = p[0]; V.lon[i] = p[1]; }
  }
  if (st.dr + st.hermite) S.posFill = st;
}
/* 위경도 지점 값: 위치를 채웠으면 공통 시간축 값(그린 궤적 위), 아니면 원본 */
function posAt(key, t) {
  const g = S.grid, x = g ? (t - g.t[0]) / g.dt : NaN, k = Math.floor(x);
  if (!(k >= 0 && k < g.N - 1)) return NaN;
  const A = g.v[key]; return A[k] + (A[k + 1] - A[k]) * (x - k);
}
/* ---------- 거리 ---------- */
function hav(la1, lo1, la2, lo2) {
  const R = 6371008.8, r = Math.PI / 180;
  const a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/* GS 적분 (m). gsBridge 초 이하의 공백(GPS 끊김 등)은 앞뒤 값을 직선으로 이어 적분하고, 이은 시간을 gsGap(a, b) 로 알려 줌 */
function gsWalk(a, b, each) {
  const gs = S.grid.v.gs, dt = S.grid.dt, mx = Math.round((+S.cfg.gsBridge || 0) / dt);
  let prev = -1, filled = 0, lost = 0;
  for (let i = a; i <= b; i++) {
    if (!isFinite(gs[i])) continue;
    if (prev >= 0) {
      const n = i - prev;
      if (n === 1 || n <= mx) { each && each(prev, i, (gs[prev] + gs[i]) / 2 / 3.6 * dt * n); if (n > 1) filled += (n - 1) * dt; }
      else { lost += (n - 1) * dt; each && each(prev, i, 0); }
    } else if (i > a) lost += (i - a) * dt;
    prev = i;
  }
  if (prev < 0) return { filled: 0, lost: (b - a) * dt, none: true };
  if (prev < b) lost += (b - prev) * dt;
  return { filled, lost };
}
function distGS(a, b) {
  if (!S.grid.v.gs || a < 0 || b < 0) return NaN;
  let d = 0; const r = gsWalk(a, b, (i, j, x) => { d += x; }); return r.none ? NaN : d;
}
function gsGap(a, b) { return S.grid.v.gs && a >= 0 && b >= 0 ? gsWalk(a, b) : { filled: 0, lost: 0 }; }
/* 속도 단위 자동 확인: 이름에 단위가 없어 기본 단위로 읽은 GS(또는 북·동 성분)를 위경도 이동 속도와 비교.
 * 중앙값 비가 1 에서 20 % 넘게 벗어나고 다른 단위(km/h·kt·m/s·mph)와 15 % 안으로 맞으면 그 단위를 고름 */
function speedUnitFix() {
  const syn = S.sig.gs && /합성/.test(S.sig.gs.label || ''), keys = syn ? ['gs_n', 'gs_e'] : S.sig.gs ? ['gs'] : [];
  if (!keys.length || !keys.every(k => S.uDef && S.uDef[k] && S.umap[k] === S.uDef[k] && UNITS.speed.list[S.umap[k]])) return null;
  const La = S.sig.lat; if (!La || !S.sig.lon || La.n < 20) return null;
  const st = Math.max(1, Math.floor(La.n / 20000)), rs = [];
  for (let i = 0, j = 0; i < La.n; i += st) {
    const ti = La.t[i]; if (j < i) j = i;
    while (j < La.n - 1 && La.t[j] - ti < 1) j++;
    const dt = La.t[j] - ti; if (dt < 0.5 || dt > 5) continue;
    const lo1 = sigAt('lon', ti), lo2 = sigAt('lon', La.t[j]); if (!isFinite(lo1) || !isFinite(lo2) || !isFinite(La.v[i]) || !isFinite(La.v[j])) continue;
    const pos = hav(La.v[i], lo1, La.v[j], lo2) / dt * 3.6, gs = sigAt('gs', (ti + La.t[j]) / 2);
    if (pos > 20 && pos < 2000 && isFinite(gs) && gs > 1) rs.push(pos / gs);
  }
  if (rs.length < 20) return null;
  rs.sort((a, b) => a - b);
  const r = rs[rs.length >> 1]; if (Math.abs(r - 1) < 0.2) return null;
  const from = S.umap[keys[0]], target = UNITS.speed.list[from][0] * r;
  const [to, fu] = Object.entries(UNITS.speed.list).map(([u, c]) => [u, c[0]]).sort((a, b) => Math.abs(Math.log(a[1] / target)) - Math.abs(Math.log(b[1] / target)))[0];
  if (to === from || Math.abs(fu / target - 1) > 0.15) return { keys, from, to: null, r };
  return { keys, from, to, r };
}
function distGeo(a, b) {       // 위경도 직선거리 (m)
  const { lat, lon } = S.grid.v; if (!lat || !lon || a < 0 || b < 0) return NaN;
  return hav(lat[a], lon[a], lat[b], lon[b]);
}
function cumDist(a, b) {       // a부터 누적 거리 배열 (GS 적분)
  const gs = S.grid.v.gs, out = new Float64Array(b - a + 1);
  if (!gs) return out.fill(NaN);
  let acc = 0, last = a;
  gsWalk(a, b, (i, j, x) => { for (let k = last + 1; k < j; k++) out[k - a] = k <= i ? acc : acc + x * (k - i) / (j - i); acc += x; out[j - a] = acc; last = j; });
  for (let k = last + 1; k <= b; k++) out[k - a] = acc;
  return out;
}

/* ---------- 활주로 ---------- */
function rwyGeomOf(r) {
  const a = [r.lat1, r.lon1, r.lat2, r.lon2].map(parseFloat);
  if (!a.every(isFinite)) return null;
  const [la1, lo1, la2, lo2] = a, ky = 111320, kx = 111320 * Math.cos(la1 * Math.PI / 180);
  const en = (la, lo) => [(lo - lo1) * kx, (la - la1) * ky];
  const p2 = en(la2, lo2), len = Math.hypot(p2[0], p2[1]);
  if (len < 10) return null;
  const u = [p2[0] / len, p2[1] / len];
  const hdg = (Math.atan2(u[0], u[1]) * 180 / Math.PI + 360) % 360;
  const nm = h => String(Math.round(h / 10) % 36 || 36).padStart(2, '0');
  const n1 = r.n1 || nm(hdg), n2 = r.n2 || nm((hdg + 180) % 360);
  const ev = parseFloat(r.elev);
  return { la1, lo1, la2, lo2, en, len, u, hdg, n1, n2, elev: isFinite(ev) ? ev : NaN, label: r.name ? `${r.name} ${n1}/${n2}` : `${n1}/${n2}` };
}
function allRunways() { return (S.cfg.runways || []).map(rwyGeomOf).filter(Boolean); }
/* 등록한 활주로가 없을 때: 이착륙 지상활주 경로(위경도)로 활주로를 추정 (그림 표시용, 판정에는 안 씀)
 * 활주 구간들을 4 km 안끼리 묶고, 주성분 방향의 직선 + 활주 범위 앞뒤 100 m */
function estRunways() {
  const ev = S.ev, V = S.grid && S.grid.v; if (!ev || !V || !V.lat || !V.lon) return [];
  if (ev._estRwy) return ev._estRwy;
  const rolls = [...ev.TO.map(e => [e.R, e.L]), ...ev.LD.map(e => [e.D, e.E])].filter(([a, b]) => b > a);
  const cl = [];
  for (const [a, b] of rolls) {
    const st = Math.max(1, Math.floor((b - a) / 400)), P = [];
    for (let i = a; i <= b; i += st) if (isFinite(V.lat[i]) && isFinite(V.lon[i])) P.push([V.lat[i], V.lon[i]]);
    if (P.length < 5) continue;
    const m = P[P.length >> 1], c = cl.find(x => hav(x.c[0], x.c[1], m[0], m[1]) < 4000);
    if (c) c.P.push(...P); else cl.push({ c: m, P: P.slice() });
  }
  const out = [];
  for (const { P } of cl) {
    const la0 = P.reduce((s, p) => s + p[0], 0) / P.length, lo0 = P.reduce((s, p) => s + p[1], 0) / P.length, kx = 111320 * Math.cos(la0 * Math.PI / 180), ky = 111320;
    const X = P.map(p => [(p[1] - lo0) * kx, (p[0] - la0) * ky]);
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of X) { sxx += x * x; syy += y * y; sxy += x * y; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), u = [Math.cos(th), Math.sin(th)];
    const al = X.map(([x, y]) => x * u[0] + y * u[1]), a0 = al.reduce((m, x) => x < m ? x : m, Infinity) - 100, a1 = al.reduce((m, x) => x > m ? x : m, -Infinity) + 100;
    if (a1 - a0 < 350) continue;
    const pt = a => [la0 + a * u[1] / ky, lo0 + a * u[0] / kx];
    const [p1, p2] = [pt(a0), pt(a1)];
    out.push({ name: '추정', lat1: p1[0], lon1: p1[1], lat2: p2[0], lon2: p2[1], n1: '', n2: '' });
  }
  return (ev._estRwy = out);
}
/* 그림에 그릴 활주로: 등록한 것, 없으면(설정이 켜져 있으면) 추정한 것 */
function shownRunways() {
  const A = allRunways(); if (A.length || !S.cfg.rwyAuto) return A;
  return estRunways().map(r => { const G = rwyGeomOf(r); if (G) { G.est = true; G.label = `${G.n1}/${G.n2} (추정)`; } return G; }).filter(Boolean);
}
/* 이벤트 위치에서 가장 가까운 활주로 (중심선에서 300 m 이내, 활주로 앞뒤 1 km 이내) */
function pickRunwayAt(lat, lon) {
  let best = null, bx = 300;
  for (const G of allRunways()) {
    const p = rwyPos(G, lat, lon, 1);
    if (!isFinite(p.along) || p.along < -1000 || p.along > G.len + 1000) continue;
    if (Math.abs(p.cross) < bx) { bx = Math.abs(p.cross); best = G; }
  }
  return best;
}
/* dir +1: 1번 끝 → 2번 끝 방향으로 사용, -1: 반대. along = 사용 시단에서 진행방향 거리, cross = 중심선 편차(진행방향 오른쪽 +) */
function rwyPos(G, lat, lon, dir) {
  if (!G || !isFinite(lat) || !isFinite(lon)) return { along: NaN, cross: NaN };
  const p = G.en(lat, lon), a = p[0] * G.u[0] + p[1] * G.u[1], x = p[0] * G.u[1] - p[1] * G.u[0];
  return dir > 0 ? { along: a, cross: x } : { along: G.len - a, cross: -x };
}
function rwyDir(G, i0, i1) {
  const { lat, lon } = S.grid.v;
  if (!G || !lat || !lon || i0 < 0 || i1 < 0) return 1;
  const N = S.grid.N, w = Math.round(10 / S.grid.dt);
  const near = (i, d) => { for (let k = 0; k <= w; k++) { const j = i + d * k; if (j >= 0 && j < N && isFinite(lat[j]) && isFinite(lon[j])) return j; } return -1; };
  if (i1 <= i0) i1 = Math.min(N - 1, i0 + Math.round(3 / S.grid.dt));
  const p = near(i0, -1) >= 0 ? near(i0, -1) : near(i0, 1), q = near(i1, 1) >= 0 ? near(i1, 1) : near(i1, -1);
  if (p < 0 || q < 0 || p === q) return 1;
  const a = rwyPos(G, lat[p], lon[p], 1).along, b = rwyPos(G, lat[q], lon[q], 1).along;
  return isFinite(a) && isFinite(b) && b < a ? -1 : 1;
}

/* 원본 샘플 값(연속값=선형보간, 상태값=직전값) */
function sigAt(key, t) {
  const s = S.sig[key]; if (!s || !s.n || !isFinite(t)) return NaN;
  if (S.posFill && S.posFill.grid === S.grid && (key === 'lat' || key === 'lon')) { const p = posAt(key, t); if (isFinite(p)) return p; }
  const j = lowerBound(s.t, t);
  if (j < s.n && s.t[j] === t) return s.v[j];
  if (s.kind === 'disc') return j > 0 ? s.v[j - 1] : NaN;
  if (j === 0 || j >= s.n) return NaN;
  const t0 = s.t[j - 1], t1 = s.t[j], gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * (s.mdt || 0), 2 * (S.grid ? S.grid.dt : 0.1));
  if (t1 - t0 > gap && !(s.deduped && s.v[j - 1] === s.v[j])) return NaN;
  return s.v[j - 1] + (s.v[j] - s.v[j - 1]) * (t - t0) / (t1 - t0);
}
/* 원본 샘플에서 상태가 isNew 로 바뀐 시각들 (바뀐 뒤 첫 샘플 시각) */
function rawEdges(key, t0, t1, isNew) {
  const s = S.sig[key], out = []; if (!s) return out;
  for (let j = Math.max(1, lowerBound(s.t, t0)); j < s.n && s.t[j] <= t1; j++) if (isNew(s.v[j]) && !isNew(s.v[j - 1])) out.push(s.t[j]);
  return out;
}

/* 지상 레이더고도: GS 가 느릴 때(<15 kt 정도) RA 의 하위 5 % 값, 0~3 m 범위만 인정 */
function raGround(ra, gs) {
  const x = []; for (let i = 0; i < ra.length; i += Math.max(1, ra.length >> 16)) if (isFinite(ra[i]) && (!gs || (isFinite(gs[i]) && gs[i] < 8))) x.push(ra[i]);
  if (x.length < 10) return 0; x.sort((a, b) => a - b); const p = x[Math.floor(x.length * 0.05)];
  return p > 0 && p < 3 ? p : 0;
}
/* ---------- 이착륙 ---------- */
const WHEELS = [['wow_n', '전륜'], ['wow_l', '좌 주륜'], ['wow_r', '우 주륜']];
function computeEvents() {
  const g = S.grid, N = g.N, V = g.v, c = S.cfg, dt = g.dt;
  const eq = (a, b) => isFinite(a) && Math.abs(a - b) < 1e-9;
  // 바퀴별 상태: 1 지상, 0 공중, -1 모름
  const Wh = {};
  for (const [k] of WHEELS) if (V[k]) { const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = isNaN(V[k][i]) ? -1 : (eq(V[k][i], c.wowGround) ? 1 : 0); Wh[k] = a; }
  let wk = Object.keys(Wh), wowSrc = 'WOW ' + wk.map(k => WHEELS.find(w => w[0] === k)[1]).join('·');
  if (!wk.length && V.radalt) {
    const ra0 = raGround(V.radalt, V.gs), th = ra0 + 0.5;       // 지상 RA 는 안테나 높이만큼 0 이 아닐 수 있음
    const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = isNaN(V.radalt[i]) ? -1 : (V.radalt[i] < th ? 1 : 0);
    Wh.ra = a; wk = ['ra']; wowSrc = `레이더고도<${f(th, 1)}m (WOW 대체${ra0 ? `, 지상 ${f(ra0, 1)}m` : ''})`;
  }
  const mains = ['wow_l', 'wow_r'].filter(k => Wh[k]);
  const tdKeys = c.tdRef === 'any' || !mains.length ? wk : mains;
  const anyG = new Int8Array(N), tdC = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    let known = 0, on = 0; for (const k of wk) { const s = Wh[k][i]; if (s >= 0) { known++; if (s === 1) on++; } }
    anyG[i] = known ? (on ? 1 : 0) : -1;
    let tk = 0, ton = 0; for (const k of tdKeys) { const s = Wh[k][i]; if (s >= 0) { tk++; if (s === 1) ton++; } }
    tdC[i] = tk ? ((c.tdRef === 'mainBoth' ? ton === tk : ton > 0) ? 1 : 0) : -1;
  }
  // 짧은 깜박임(wowGlitch 초 미만의 0/1 덩어리)을 앞뒤 값으로 메움 — 접지 순간 떨림·비행 중 잡음 1샘플
  const deglitch = (A) => { const gl = Math.round((+c.wowGlitch || 0) / dt); if (gl < 1) return;
    for (let i = 1; i < N; ) { if (A[i] === A[i - 1] || A[i] < 0) { i++; continue; } let j = i; while (j < N && A[j] === A[i]) j++;
      if (j < N && j - i < gl && A[j] === A[i - 1] && A[i - 1] >= 0) A.fill(A[i - 1], i, j); i = j; } };
  deglitch(anyG); deglitch(tdC);
  const raTh = (V.radalt ? raGround(V.radalt, V.gs) : 0) + 0.5;     // 첫 접촉 찾기에서 뺄 레이더 고도 (지상 값 + 0.5 m, v0.31)
  const m = Math.max(1, Math.round(c.debounce / dt)), bw = Math.round(c.bounceWin / dt), minAir = Math.max(1, Math.round((+c.bounceMinAir || 0) / dt));
  const lifts = [], tds = [], bounces = [];
  let cur = -1, last = 0, init = -1;
  for (let i = 0; i < N; i++) {
    if (cur < 0) { if (anyG[i] >= 0) init = cur = anyG[i]; continue; }
    if (cur === 1 && anyG[i] === 0) {           // 모든 바퀴가 떨어짐 → 이륙
      let ok = true; for (let k = i; k < Math.min(N, i + m); k++) if (anyG[k] === 1) { ok = false; break; }
      if (ok) { lifts.push(i); cur = 0; last = i; }
    } else if (cur === 0 && tdC[i] === 1) {     // 접지 기준 충족 → 접지(유지 확인)
      let ok = true; for (let k = i; k < Math.min(N, i + m); k++) if (anyG[k] === 0) { ok = false; break; }
      if (ok) {
        // 튀었다가 다시 닿은 경우: 직전 bounceWin 안의 첫 접촉을 접지로
        const RAv = S.grid.v.radalt;
        let j = i; for (let k = Math.max(last + 1, i - bw); k < i; k++) if (tdC[k] === 1 && !(RAv && RAv[k] > raTh)) { j = k; break; }
        // 바운스: 첫 접촉 뒤 bounceWin 안에서 주륜(접지 기준)이 떨어졌다가 다시 닿은 횟수 (전륜은 닿아 있어도 셈)
        let nb = 0, air = 0, mx = 0, inAir = false;
        for (let k = j + 1; k < Math.min(N, j + bw + 1); k++) {
          if (tdC[k] === 0 && tdC[k - 1] === 1) { inAir = true; air = 0; }
          if (inAir) { if (tdC[k] === 1) { if (air >= minAir) { nb++; mx = Math.max(mx, air); } inAir = false; } else air++; }
        }
        tds.push(j); bounces.push({ n: nb, maxAir: mx * dt, confirm: i }); cur = 1; last = i;
      }
    }
  }
  // WOW 가 없어 레이더 고도로 접지를 찾았으면 수직가속도(nz) 충격으로 접지 시각을 다듬음 (v0.31):
  // 레이더 고도 접지 −1 s ~ +0.5 s 안에서 nz 가 1 g 에서 0.15 g 넘게 벗어난 첫 샘플
  let nzTd = 0;
  if (wk[0] === 'ra' && V.nz) for (let q = 0; q < tds.length; q++) {
    const j0 = tds[q], a = Math.max(q ? tds[q - 1] + 1 : 0, j0 - Math.round(1 / dt)), b = Math.min(N - 1, j0 + Math.round(0.5 / dt));
    for (let k = a; k <= b; k++) if (isFinite(V.nz[k]) && Math.abs(V.nz[k] - 1) >= 0.15) { tds[q] = k; nzTd++; break; }
  }
  if (nzTd) wowSrc += ` + nz 충격(±0.15 g)으로 접지 시각 보정 ${nzTd}회`;
  // 지상/공중 상태와 비행구간
  const st = new Int8Array(N).fill(-1), ph = new Int8Array(N).fill(PH.unk);
  const evs = [...lifts.map(i => [i, 0]), ...tds.map(i => [i, 1])].sort((a, b) => a[0] - b[0]);
  let state = -1, p = 0;
  for (let i = 0; i < N; i++) {
    if (state < 0 && anyG[i] >= 0 && p === 0) state = init;
    while (p < evs.length && evs[p][0] === i) state = evs[p++][1];
    st[i] = state; ph[i] = state === 1 ? PH.taxi : state === 0 ? PH.air : PH.unk;
  }
  const H = V.radalt, alt = V.alt_msl || V.alt_wgs, gs = V.gs;
  let G = null; const pickG = i => (G = V.lat && V.lon && i >= 0 ? pickRunwayAt(V.lat[i], V.lon[i]) : null);   // 이벤트마다 가장 가까운 활주로
  // 지점 값은 원본 샘플에서 (공통 시간축보다 정밀)
  const SNAPK = ['lat', 'lon', 'gs', 'eas', 'radalt', 'alt_msl', 'alt_wgs', 'mode', 'brake', ...WHEELS.map(w => w[0])];
  const snapT = (t, dir, i) => {
    if (!isFinite(t)) return null;
    const o = { i: i ?? Math.round((t - g.t[0]) / dt), t };
    for (const k of SNAPK) o[k] = sigAt(k, t);
    Object.assign(o, rwyPos(G, o.lat, o.lon, dir));
    return o;
  };
  const snap = (i, dir) => (i < 0 || i >= N) ? null : snapT(g.t[i], dir, i);
  const onG = v => eq(v, c.wowGround);
  const maxCross = (a, b, dir) => {
    if (!G || !V.lat || !V.lon || a < 0 || b < a) return NaN;
    const cr = []; for (let i = a; i <= b; i++) cr.push(rwyPos(G, V.lat[i], V.lon[i], dir).cross);
    let mx = 0;
    const hw = Math.max(2, Math.ceil(3 * ((S.sig.lat && S.sig.lat.mdt) || 0) / dt));   // 위치 튐 한두 샘플은 무시 (위치 샘플 ±3개 폭 중앙값)
    for (let i = 0; i < cr.length; i++) {
      const w = cr.slice(Math.max(0, i - hw), i + hw + 1).filter(isFinite).sort((p, q) => p - q); if (!w.length) continue;
      const x = w[w.length >> 1]; if (Math.abs(x) > Math.abs(mx)) mx = x;
    }
    return mx;
  };
  const ato = c.atoMode === '' || c.atoMode === null ? NaN : parseFloat(c.atoMode);
  const TO = lifts.map((L, k) => {
    pickG(L);
    const nextTD = tds.find(d => d > L) ?? N - 1;
    const prevTD = [...tds].reverse().find(d => d < L) ?? 0;
    const cand = {};
    const vl = V.brake ? (isFinite(V.brake[L - 1]) ? V.brake[L - 1] : V.brake[L]) : NaN, relAuto = isFinite(vl) && !eq(vl, c.brakeRel), rel = relAuto ? vl : c.brakeRel;   // 이륙 순간 = 풀림 (0/1 반대 기록)
    if (V.brake) for (let i = L; i > prevTD + 1; i--) if (eq(V.brake[i], rel) && isFinite(V.brake[i - 1]) && !eq(V.brake[i - 1], rel)) { cand.brake = i; break; }
    if (V.mode && isFinite(ato)) for (let i = L; i > prevTD + 1; i--) if (eq(V.mode[i], ato) && !eq(V.mode[i - 1], ato)) { cand.mode = i; break; }
    if (gs) { let i = L - 1; while (i > prevTD && isFinite(gs[i]) && gs[i] > c.rollGs) i--; cand.gs = Math.min(L, i + 1); }
    const order = [c.rollRef, 'brake', 'mode', 'gs'];
    const used = order.find(o => cand[o] !== undefined);
    const R = used ? cand[used] : L;
    const useRA = c.toRef === 'radalt' && H;
    const h = useRA ? (i => H[i]) : (alt ? (i => alt[i] - alt[L]) : null);
    let C = -1;
    if (h) for (let i = L; i < nextTD; i++) { const x = h(i); if (isFinite(x) && x >= c.toHeight) { C = i; break; } }
    for (let i = R; i < L; i++) ph[i] = PH.to_roll;
    if (C > 0) for (let i = L; i <= C; i++) ph[i] = PH.to_air;
    const dir = rwyDir(G, R, L);
    // 바퀴별 떨어진 시각(원본 WOW) → 이륙 = 마지막 바퀴가 떨어진 시각
    const wh = {}, offs = [];
    for (const [wk_] of WHEELS) {
      const e = rawEdges(wk_, g.t[R] - 1, g.t[L] + 2 * dt, v => !onG(v));
      if (e.length) { const te = e[e.length - 1]; wh[wk_] = snapT(te, dir); offs.push(te); }
    }
    const tL = offs.length ? Math.max(...offs) : g.t[L];
    const candT = {};
    for (const o of ['brake', 'mode']) if (cand[o] !== undefined) {
      const isNew = o === 'brake' ? (v => eq(v, rel)) : (v => eq(v, ato));
      const e = rawEdges(o, g.t[cand[o]] - 2 * dt, g.t[cand[o]] + dt, isNew);
      candT[o] = e.length ? e[e.length - 1] : g.t[cand[o]];
    }
    if (cand.gs !== undefined) candT.gs = g.t[cand.gs];
    const pts = { R: snapT(used ? candT[used] : g.t[R], dir, R), L: snapT(tL, dir, L), C: snap(C, dir) };
    for (const o of ['brake', 'mode', 'gs']) if (cand[o] !== undefined) pts['r_' + o] = snapT(candT[o], dir, cand[o]);
    return {
      type: 'to', k: k + 1, R, L, C, rwy: G, href: useRA ? '레이더고도' : '해발고도 상승량', rollUsed: used || '없음', dir, brakeRel: rel, brakeAuto: relAuto,
      rollGS: distGS(R, L), rollGeo: distGeo(R, L), airGS: distGS(L, C), airGeo: distGeo(L, C),
      totGS: distGS(R, C), totGeo: distGeo(R, C), rollT: pts.L.t - pts.R.t, airT: C > 0 ? g.t[C] - pts.L.t : NaN,
      maxCross: maxCross(R, L, dir), pts, wh,
    };
  });
  const LD = tds.map((D, k) => {
    pickG(D);
    const prevL = [...lifts].reverse().find(l => l < D) ?? 0;
    const nextL = lifts.find(l => l > D) ?? N - 1;
    const h = H ? (i => H[i]) : (alt ? (i => alt[i] - alt[D]) : null);
    let A = -1;
    if (h) { for (let i = D - 1; i > prevL; i--) { const x = h(i); if (isFinite(x) && x >= c.ldHeight) { A = i; break; } } }
    let E = D;
    let rollTrunc = false;
    if (gs) { const gap = Math.max(1, Math.round((+c.gsBridge || 0) / dt)); let i = D, lastOk = isFinite(gs[D]) ? D : -1;
      while (i < nextL - 1 && (!isFinite(gs[i]) || gs[i] > c.stopGs)) { if (isFinite(gs[i])) lastOk = i; else if (lastOk >= 0 && i - lastOk > gap) break; else if (lastOk < 0 && i - D > gap) break; i++; }
      E = isFinite(gs[i]) ? i : Math.max(D, lastOk); rollTrunc = !(isFinite(gs[E]) && gs[E] <= c.stopGs); }     // GS 가 gsBridge 초보다 오래 끊기면 마지막 값에서 멈춤
    if (A > 0) for (let i = A; i < D; i++) ph[i] = PH.appr;
    for (let i = D; i <= E; i++) ph[i] = PH.ld_roll;
    const kk = Math.max(1, Math.round(c.sinkWin / dt));
    let sink = NaN;
    if (h && D - kk >= 0) { const a = h(D - kk), b = h(D); if (isFinite(a) && isFinite(b)) sink = (a - b) / (kk * dt); }
    // 접지 하중: 접지 −0.5 s ~ +1 s 의 nz 최대 (v0.31)
    let nzPk = NaN; if (V.nz) for (let i = Math.max(0, D - Math.round(0.5 / dt)); i <= Math.min(N - 1, D + Math.round(1 / dt)); i++) if (isFinite(V.nz[i]) && !(V.nz[i] <= nzPk)) nzPk = V.nz[i];
    // 완전 정지 (인증 착륙거리 = 50 ft 높이 ~ 완전 정지, v0.31): 활주 끝(GS < stopGs) 뒤 20 s 안에 GS < fullStopGs 가 1 s 이어지면
    let S0 = -1;
    if (gs && !rollTrunc) { const hold = Math.max(1, Math.round(1 / dt)), lim = Math.min(nextL - 1, E + Math.round(20 / dt));
      for (let i = D; i <= lim && S0 < 0; i++) { if (!(gs[i] < c.fullStopGs)) continue; let ok = true; for (let k = i; k < Math.min(N, i + hold); k++) if (!(gs[k] < c.fullStopGs)) { ok = false; break; } if (ok) S0 = i; } }
    const dir = rwyDir(G, A > 0 ? A : Math.max(0, D - Math.round(3 / dt)), E > D ? E : D);
    // 접지 시각을 원본 WOW 샘플로 다듬음
    const firsts = tdKeys.filter(k => S.sig[k]).map(k => rawEdges(k, g.t[D] - 2 * dt, g.t[D] + dt, onG)[0]).filter(x => x !== undefined);
    const tD = firsts.length ? (c.tdRef === 'mainBoth' ? Math.max(...firsts) : Math.min(...firsts)) : g.t[D];
    const wh = {};
    for (const [wk_] of WHEELS) {
      const e = rawEdges(wk_, Math.max(g.t[prevL], tD - (c.tdRef === 'mainBoth' ? c.bounceWin : 2 * dt)), g.t[E] + dt, onG);
      if (e.length) wh[wk_] = snapT(e[0], dir);
    }
    return {
      type: 'ld', k: k + 1, A, D, E, rwy: G, href: H ? '레이더고도' : '해발고도(접지점 기준)', dir, bounce: bounces[k], rollTrunc,
      airGS: distGS(A, D), airGeo: distGeo(A, D), rollGS: distGS(D, E), rollGeo: distGeo(D, E),
      totGS: distGS(A, E), rollT: g.t[E] - tD, airT: A > 0 ? tD - g.t[A] : NaN, sink, nzPk,
      stop: S0 >= 0 ? { i: S0, t: g.t[S0], rollGS: distGS(D, S0), totGS: A > 0 ? distGS(A, S0) : NaN } : null,
      maxCross: maxCross(D, E, dir), pts: { A: snap(A, dir), D: snapT(tD, dir, D), E: snap(E, dir) }, wh,
    };
  });
  S.ev = { st, ph, lifts, tds, TO, LD, wowSrc, rwys: allRunways() };
  if (typeof extraEvents === 'function') extraEvents();          // 이륙 포기 · 복행 (usar2.js, v0.52)
}

/* 접지 강하율 판정 표시: 주의 6 ft/s(1.83 m/s, AC 25-7 시험 평균 목표) · 경고 10 ft/s(3.05 m/s, 구조 설계 강하율) */
function sinkTag(v) {
  const c = S.cfg; if (!isFinite(v)) return '';
  return v >= sinkLim() ? ' <b style="color:var(--bad)">경고</b>' : v >= c.sinkCaution ? ' <b style="color:var(--warn,#ff9500)">주의</b>' : '';
}
/* ---------- 이름표: 줄마다 "값 이름" ----------
 * 값 = 10진 · 0x16진 · 000 같은 2진 글자. 자료에 어떤 꼴로 기록됐는지 몰라도 이름이 붙도록 그 값이 될 수 있는 숫자를 모두 등록
 * (0x20 → 32, 그리고 기록이 "20" 이면 20 / 010 → 2, 그리고 기록이 "010" 이면 10). 앞 줄이 우선 */
function enumKeys(tok) {
  if (/^0x[0-9a-f]+$/i.test(tok)) { const ks = [parseInt(tok, 16)]; if (/^0x[0-9]+$/i.test(tok)) ks.push(parseInt(tok.slice(2), 10)); return ks; }
  if (/^[01]{2,}$/.test(tok)) return [parseInt(tok, 2), parseInt(tok, 10)];
  return NUM_RE.test(tok) ? [parseFloat(tok)] : [];
}
const ENUM_CACHE = new Map();
function enumTable(txt) {
  txt = String(txt || ''); if (ENUM_CACHE.has(txt)) return ENUM_CACHE.get(txt);
  const m = {};
  for (const line of txt.split(/\r?\n|;/)) {
    const mm = line.trim().match(/^([^\s=:,]+)\s*[=:,]?\s*(.+)$/); if (!mm) continue;
    for (const k of enumKeys(mm[1])) if (!(k in m)) m[k] = mm[2].replace(/[<>&"]/g, '').trim();   // 이름은 HTML·그래프 눈금에 들어가므로 태그 문자 제거
  }
  if (ENUM_CACHE.size > 20) ENUM_CACHE.clear();
  ENUM_CACHE.set(txt, m); return m;
}

/* ---------- 조종방식 ---------- */
function modeName(v) {
  if (!isFinite(v)) return '(없음)';
  const ie = typeof icdEnumOf === 'function' ? icdEnumOf('mode') : null;
  return S.modeNames[v] || S.sig.mode?.labels?.[v] || (ie && ie[v]) || (S.modeEnum && STANAG_MODES[v]) || enumTable(S.cfg.modeTable)[v] || (S.modeEnum && stanagModeName(v)) || `방식 ${v}`;
}
function sysModeName(v) {               // 체계모드
  if (!isFinite(v)) return '(없음)';
  const ie = typeof icdEnumOf === 'function' ? icdEnumOf('sysmode') : null;
  return S.sig.sysmode?.labels?.[v] || (ie && ie[v]) || enumTable(S.cfg.sysTable)[v] || `모드 ${v}`;
}
/* 이륙 지상활주 시작 기준 글 (브레이크 해제를 못 찾아 다른 기준을 쓰면 경고) */
function rollRefTxt(e) {
  const RN = { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: `GS > ${S.cfg.rollGs} km/h` };
  if (e.rollUsed === 'brake') return { ok: true, txt: '브레이크 해제부터' + (e.brakeAuto ? ` (해제 값 ${e.brakeRel} 자동)` : '') };
  if (e.rollUsed === S.cfg.rollRef) return { ok: true, txt: `${RN[e.rollUsed]}부터 (설정)` };
  return { ok: false, txt: `브레이크 해제를 찾지 못해 ${RN[e.rollUsed] || '이륙 시점'}부터${S.sig.brake ? ` (브레이크 해제 값 ${S.cfg.brakeRel} 확인)` : ' (브레이크 열 없음)'}` };
}
/* 체계모드 구간: 원본 샘플에서 값이 바뀌는 곳마다 나눔. 끝 = 다음 값이 시작한 시각 (마지막은 마지막 샘플) */
const SYS_COLORS = ['#aeaeb2', '#34a853', '#ff9500', '#007aff', '#af52de', '#ff3b30', '#ffcc00', '#12b5cb'];
function sysColor(v) { const i = Number.isInteger(v) && v >= 0 && v < SYS_COLORS.length ? v : sysModeValues().indexOf(v); return i < 0 ? '#bbb' : SYS_COLORS[i % SYS_COLORS.length]; }
function sysModeStats() {
  const s = S.sig.sysmode; if (!s || !s.n) return null;
  if (s._stats) return s._stats;
  const segs = []; let cur = null;
  for (let i = 0; i < s.t.length; i++) {
    const v = s.v[i], t = s.t[i]; if (!isFinite(v) || !isFinite(t)) continue;
    if (!cur || v !== cur.v) { if (cur) cur.t1 = t; cur = { v, t0: t, t1: t }; segs.push(cur); } else cur.t1 = t;
  }
  if (!segs.length) return null;
  const stat = {}, tot = segs[segs.length - 1].t1 - segs[0].t0;
  for (const g of segs) { const x = stat[g.v] || (stat[g.v] = { v: g.v, tot: 0, n: 0, t0: g.t0, t1: g.t1 }); x.tot += g.t1 - g.t0; x.n++; x.t1 = g.t1; }
  return (s._stats = { segs, stat, values: Object.values(stat).map(x => x.v).sort((a, b) => a - b), tot, t0: segs[0].t0, t1: segs[segs.length - 1].t1 });
}
/* 체계모드 표 (개요·보고서): 모드별 합계 + 구간별 시작·종료 */
function sysModeHtml(maxRows = 300, bars = true) {
  const M = sysModeStats(); if (!M) return '';
  const tot = M.tot || 1, sw = v => `<span class="sw" style="background:${sysColor(v)}"></span>`;
  const sum = `<table><tr><th>체계모드</th>${bars ? '<th></th>' : ''}<th class="num">유지 시간</th><th class="num">전체 대비</th><th class="num">횟수</th><th>처음 시작</th><th>마지막 종료</th></tr>` +
    M.values.map(v => { const x = M.stat[v]; return `<tr><td>${sw(v)}${esc(sysModeName(v))}</td>${bars ? `<td style="width:26%"><div style="height:7px;border-radius:4px;background:${sysColor(v)};width:${Math.max(2, 100 * x.tot / tot)}%"></div></td>` : ''}
      <td class="num">${hms(x.tot, 0)}</td><td class="num">${f(100 * x.tot / tot, 1)}%</td><td class="num">${x.n}</td><td>${fmtT(x.t0)}</td><td>${fmtT(x.t1)}</td></tr>`; }).join('') +
    `<tr><th>합계</th>${bars ? '<th></th>' : ''}<th class="num">${hms(M.tot, 0)}</th><th class="num">100%</th><th class="num">${M.segs.length}</th><th>${fmtT(M.t0)}</th><th>${fmtT(M.t1)}</th></tr></table>`;
  // 순서표 (v0.27): 비행 시작(첫 이륙)부터 비행 종료(마지막 접지)까지 수행한 순서대로 + 이륙·착륙 시각을 사이에 끼움. 경과 = 비행 시작 기준
  const rows = M.segs.slice(0, maxRows), TO = S.ev ? S.ev.TO.filter(e => e.pts.L) : [], LD = S.ev ? S.ev.LD.filter(e => e.pts.D) : [];
  const fs = TO.length ? TO[0].pts.L.t : NaN, fe = LD.length ? LD[LD.length - 1].pts.D.t : NaN;
  const el = t => isFinite(fs) ? `T${t < fs ? '−' : '+'}${hms(Math.abs(t - fs), 0)}` : '-';
  const where = g => !isFinite(fs) ? '' : g.t1 <= fs ? 'pre' : isFinite(fe) && g.t0 >= fe ? 'post' : 'fl';
  const evs = [...TO.map(e => ({ t: e.pts.L.t, txt: `▲ 이륙 #${e.k}${e === TO[0] ? ' — 비행 시작' : ''}`, c: '#ff9500' })), ...LD.map(e => ({ t: e.pts.D.t, txt: `▼ 접지 #${e.k}${e === LD[LD.length - 1] ? ' — 비행 종료' : ''}`, c: '#ff3b30' }))].sort((a, b) => a.t - b.t);
  const seq = []; let ei = 0;       // 이벤트 행은 그 시각이 든 모드 구간 바로 뒤
  while (ei < evs.length && rows.length && evs[ei].t < rows[0].t0) seq.push({ ev: evs[ei++] });
  rows.forEach((g, i) => { seq.push({ g, i }); const nx = rows[i + 1] ? rows[i + 1].t0 : Infinity; while (ei < evs.length && evs[ei].t < nx) seq.push({ ev: evs[ei++] }); });
  const strip = `<div class="seqbar" title="체계모드 순서 (가로 = 시간)">` + M.segs.map(g => `<span style="flex:${Math.max(1e-3, g.t1 - g.t0)};background:${sysColor(g.v)}" title="${esc(sysModeName(g.v))} ${fmtT(g.t0)} ~ ${fmtT(g.t1)}"></span>`).join('') + '</div>';
  const seg = (bars ? strip : '') + `<table class="seqT"><tr><th class="num">순서</th><th>체계모드</th><th>시작</th><th>종료</th><th class="num">유지 시간</th><th class="num">전체 대비</th><th class="num" title="비행 시작(첫 이륙) 기준 경과 시간">비행 경과</th></tr>` +
    seq.map(r => r.ev ? `<tr class="seqev"><td></td><td colspan="2" style="color:${r.ev.c};font-weight:600">${r.ev.txt}</td><td>${fmtT(r.ev.t)}</td><td></td><td></td><td class="num">${el(r.ev.t)}</td></tr>`
      : `<tr data-t="${r.g.t0}" class="seq-${where(r.g)}"><td class="num">${r.i + 1}</td><td>${sw(r.g.v)}${esc(sysModeName(r.g.v))}</td><td>${fmtT(r.g.t0)}</td><td>${fmtT(r.g.t1)}</td><td class="num">${hms(r.g.t1 - r.g.t0, 1)}</td><td class="num">${f(100 * (r.g.t1 - r.g.t0) / tot, 1)}%</td><td class="num">${el(r.g.t0)}</td></tr>`).join('') + '</table>' +
    (M.segs.length > rows.length ? `<div class="hint">구간이 많아 처음 ${rows.length}개만 보입니다 (전체 ${M.segs.length}개).</div>` : '');
  return { sum, seg, M };
}
/* 이름이 있는 상태 신호(조종방식·체계모드)면 이름, 아니면 null */
function discLabel(key, v) { return key === 'mode' ? modeName(v) : key === 'sysmode' ? sysModeName(v) : null; }
function sigValTxt(key, v, d = 3) { const n = discLabel(key, v); return n !== null ? esc(n) : f(v, Math.abs(v) >= 1000 ? 1 : d); }
function modeColor(v) {
  const i = S.modes ? S.modes.values.indexOf(v) : -1;
  return i < 0 ? '#bbb' : MODE_COLORS[i % MODE_COLORS.length];
}
function computeModes() {
  const m = S.grid.v.mode;
  if (!m) { S.modes = null; return; }
  const values = [...new Set(Array.from(S.sig.mode.v))].sort((a, b) => a - b);
  const N = S.grid.N, dt = S.grid.dt, ph = S.ev.ph;
  const segs = [];
  const same = (a, b) => a === b || (isNaN(a) && isNaN(b));
  let s0 = 0;
  for (let i = 1; i <= N; i++) {
    if (i === N || !same(m[i], m[s0])) {
      if (isFinite(m[s0])) {
        const pc = new Array(PHASES.length).fill(0);
        for (let j = s0; j < i; j++) pc[ph[j]]++;
        segs.push({ val: m[s0], s: s0, e: i - 1, dur: (i - s0) * dt, pc });
      }
      s0 = i;
    }
  }
  const stat = {};
  for (const v of values) stat[v] = { tot: 0, air: 0, n: 0, pc: new Array(PHASES.length).fill(0) };
  let airTot = 0, allTot = 0;
  for (let i = 0; i < N; i++) {
    const v = m[i]; if (!isFinite(v)) continue;
    const s = stat[v] || (stat[v] = { tot: 0, air: 0, n: 0, pc: new Array(PHASES.length).fill(0) });
    s.tot += dt; s.pc[ph[i]] += dt; allTot += dt;
    if (S.ev.st[i] === 0) { s.air += dt; airTot += dt; }
  }
  for (const sg of segs) stat[sg.val].n++;
  S.modes = { values, segs, stat, airTot, allTot };
}

/* ---------- 파일 안 시간 열이 여러 개일 때: 항목별 시간 열 자동 선택 ----------
 * 값이 있는 행에 함께 채워져 있는 시간 열을 고름(같은 주기 묶음). 같으면 이름 앞부분이 같은 열(ADC_TIME ↔ ADC_EAS), 그다음 파일 기본 시간 열 */
const TIME_HDR = /time|시간|시각|utc|tow|irig|stamp/i;
function timeCols(F) {
  if (F._tc) return F._tc;
  const out = [];
  F.headers.forEach((h, ci) => {
    if (h === F.tcol || TIME_HDR.test(h)) { out.push(ci); return; }
    let n = 0, ok = 0;
    for (let i = 0; i < F.sample.length && n < 50; i++) { const v = F.sample[i][ci]; if (v && v.trim()) { n++; if (/\d:\d{2}:\d{2}/.test(v)) ok++; } }
    if (n && ok === n) out.push(ci);
  });
  return (F._tc = out);
}
function prefixLen(a, b) { a = a.toUpperCase(); b = b.toUpperCase(); let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
function autoTime(F, ci) {
  const def = F.headers.indexOf(F.tcol), tcs = timeCols(F).filter(tc => tc !== ci);
  if (tcs.length <= 1) return tcs.length ? (def >= 0 ? def : tcs[0]) : def;
  let best = def, bs = -1;
  for (const tc of tcs) {
    let cov = 0;
    for (const r of F.sample) {
      const v = r[ci]; if (v === undefined || !v.trim()) continue;
      const t = r[tc]; if (t !== undefined && t.trim()) cov++;
    }
    const sc = cov * 1000 + prefixLen(F.headers[tc], F.headers[ci]) + (tc === def ? 0.5 : 0);
    if (sc > bs) { bs = sc; best = tc; }
  }
  return best;
}
function setAutoTmap(key) {      // 기본 시간 열과 다른 열이 더 맞으면 그 열을 미리 골라 둠
  const u = unref(S.map[key]); if (!u) return;
  const tc = autoTime(u.F, u.ci);
  S.tmap[key] = tc >= 0 && u.F.headers[tc] !== u.F.tcol ? ref(u.fi, u.F.headers[tc]) : '';
}

/* ---------- 매핑 UI (여러 파일) ----------
 * 열 참조 = "파일번호::열이름". 저장은 열 이름으로만 해서, 파일 이름이 시험마다 달라도 같은 열 이름이면 다시 찾음 */
/* 열 구성이 같은 파일(시간대별로 나뉜 기록 등)은 한 묶음으로 보고 시간 순으로 이어 붙임 */
const gkey = F => F.headers.join('\u0001');
function members(F) { return S.cfg.concatSame ? S.files.filter(G => gkey(G) === gkey(F)) : [F]; }
const isRep = F => members(F)[0] === F;
function groupName(F) { const m = members(F); return m.length > 1 ? `${m[0].name} 외 ${m.length - 1}개(이어 붙임)` : F.name; }
const ref = (fi, h) => `${fi}::${h}`;
function unref(r) {
  if (!r) return null;
  const k = r.indexOf('::'), F = S.files[+r.slice(0, k)], h = r.slice(k + 2);
  if (!F) return null;
  const ci = F.headers.indexOf(h);
  return ci < 0 ? null : { F, fi: +r.slice(0, k), h, ci };
}
function findRef(h) { const fi = S.files.findIndex(F => isRep(F) && F.headers.includes(h)); return fi < 0 ? '' : ref(fi, h); }
function headerOptions(sel, noneLabel = '(없음)', onlyFi = -1) {
  const multi = S.files.filter(isRep).length > 1;
  return `<option value="">${noneLabel}</option>` + S.files.map((F, fi) => {
    if ((onlyFi >= 0 && fi !== onlyFi) || (onlyFi < 0 && !isRep(F))) return '';
    const opts = F.headers.map(h => { const r = ref(fi, h); return `<option value="${esc(r)}"${r === sel ? ' selected' : ''}>${esc(h)}</option>`; }).join('');
    return multi ? `<optgroup label="${esc(groupName(F))}">${opts}</optgroup>` : opts;
  }).join('');
}
function guessTimeCol(hs) {       // UTC > TIME(그대로) > 그 밖의 시간 열 > GPS·TOW·WEEK (GPS 주 초는 날짜·윤초가 달라 기본으로는 안 고름)
  const sc = h => /utc/i.test(h) ? 4 : /^\W*time\W*$/i.test(h) ? 3 : /gps|tow|week|egi|ins/i.test(h) ? 1 : 2;
  let best = '', bs = 0;
  for (const h of hs) if (GUESS.time.some(re => re.test(h)) && !/week/i.test(h) && sc(h) > bs) { bs = sc(h); best = h; }
  return best;
}
function guessMapping(fresh = false) {
  const saved = fresh ? {} : loadLS('fta.mapping', {});
  // 파일별 기본 시간 열
  for (const F of S.files) {
    if (F.tcol && F.headers.includes(F.tcol)) continue;
    F.tcol = (saved.ftime || []).find(h => F.headers.includes(h))
      || guessTimeCol(F.headers) || '';
  }
  const used = new Set();
  for (const [fi, F] of S.files.entries()) if (F.tcol) used.add(ref(fi, F.tcol));
  const valid = r => !!unref(r);
  S.guess = S.guess || {}; S.umap = S.umap || {};
  for (const fd of FIELDS) {
    if (!valid(S.map[fd.key])) { S.map[fd.key] = ''; delete S.guess[fd.key]; }
    if (!valid(S.tmap[fd.key])) S.tmap[fd.key] = '';
    if (!S.map[fd.key] && saved.map?.[fd.key]) {
      S.map[fd.key] = findRef(saved.map[fd.key]);
      if (S.map[fd.key]) { S.guess[fd.key] = { conf: '저장', why: ['지난번에 지정한 열 이름'] }; if (saved.units?.[fd.key]) S.umap[fd.key] = saved.units[fd.key]; }
    }
    if (!S.tmap[fd.key] && saved.tmap?.[fd.key] && S.map[fd.key]) {
      const u = unref(S.map[fd.key]); if (u.F.headers.includes(saved.tmap[fd.key])) S.tmap[fd.key] = ref(u.fi, saved.tmap[fd.key]);
    }
    if (S.map[fd.key]) used.add(S.map[fd.key]);
  }
  // 나머지는 열 이름·단위·값으로 판단 (params.js)
  const done = new Set(FIELDS.filter(fd => S.map[fd.key]).map(fd => fd.key));
  const ids = identifyColumns(S.files.map(F => ({ headers: F.headers, sample: F.sample, rep: isRep(F) })), used, ref, done);
  S.stanag = ids._stanag;
  for (const fd of FIELDS) {
    const g = ids[fd.key]; if (S.map[fd.key] || !g) continue;
    S.map[fd.key] = g.ref; S.guess[fd.key] = g; used.add(g.ref);
    S.umap[fd.key] = g.unit || defUnitOf(fd);
    S.uDef = S.uDef || {}; if (g.unit) delete S.uDef[fd.key]; else if (fd.qty) S.uDef[fd.key] = S.umap[fd.key];
  }
  for (const fd of FIELDS) if (fd.qty && !S.umap[fd.key]) { S.umap[fd.key] = defUnitOf(fd); (S.uDef = S.uDef || {})[fd.key] = S.umap[fd.key]; }
  for (const fd of FIELDS) if (S.map[fd.key] && !S.tmap[fd.key]) setAutoTmap(fd.key);
  S.extras = S.extras.filter(r => valid(r) && isRep(unref(r).F) && !Object.values(S.map).includes(r));
  S.red2 = {}; for (const [k, h] of Object.entries(saved.map2 || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.red2[k] = r; }
  S.val2 = {}; for (const [k, h] of Object.entries(saved.mapv || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.val2[k] = r; }
  for (const h of saved.extras || []) { const r = findRef(h); if (r && !S.extras.includes(r) && !Object.values(S.map).includes(r)) S.extras.push(r); }
}
function fmtSize(b) { return b >= 1 << 30 ? f(b / (1 << 30), 2) + ' GB' : b >= 1 << 20 ? f(b / (1 << 20), 1) + ' MB' : f(b / 1024, 0) + ' KB'; }
function renderFiles() {
  renderFlow();
  $('#fileTable').innerHTML = S.files.length ? `<tr><th>파일</th><th>묶음</th><th class="num">크기</th><th class="num">행</th><th class="num">열</th><th>기본 시간 열</th><th>시각 보정(초)</th><th>시간 범위</th><th></th></tr>` +
    S.files.map((F, fi) => `<tr><td>${esc(F.name)}</td><td>${members(F).length > 1 ? `<b>${String.fromCharCode(65 + S.files.filter(G => isRep(G) && members(G).length > 1).indexOf(members(F)[0]))}</b>${isRep(F) ? '' : ' <span class="muted">(이어 붙임)</span>'}` : ''}</td><td class="num">${fmtSize(F.blob.size)}</td>
      <td class="num">${F.rowCount !== null ? F.rowCount.toLocaleString() : '약 ' + F.rowsEst.toLocaleString()}</td><td class="num">${F.headers.length}</td>
      <td><select data-ftime="${fi}"${isRep(F) ? '' : ' disabled title="묶음 첫 파일의 열 지정을 따릅니다"'}><option value="">(지정)</option>${F.headers.map(h => `<option${h === F.tcol ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></td>
      <td><input type="number" step="0.001" data-foff="${fi}" value="${F.toff || 0}"${F.toff ? ` style="border-color:var(--warn)" title="${F.toffMem ? '이전 자료에서 같은 시간 열 이름으로 기억한 보정값입니다. 이 파일에 맞는지 확인하세요.' : '시각 보정'}"` : ''}>${F.toffMem && F.toff ? '<div class="hint" style="color:var(--warn)">기억된 값</div>' : ''}</td>
      <td class="muted">${F.range ? `${fmtT(F.range[0])} ~ ${fmtT(F.range[1])} (${fmtDur(F.range[1] - F.range[0])})` : ''}</td>
      <td><button class="btn sub" data-fdel="${fi}" title="이 파일을 목록에서 제거">제거</button></td></tr>`).join('')
    : `<tr><td style="border:0"><div class="drop"><div class="big">✈</div><h3>비행시험 CSV · Excel 파일을 여기에 끌어다 놓으세요</h3>
      <div>또는 위 <b>열기</b>(Ctrl+O) — 여러 파일을 한 번에 골라도 되고, 시간대별로 나뉜 파일은 자동으로 이어 붙입니다. CSV 와 Excel(.xls · .xlsx)을 섞어도 되고, Excel 은 시트마다 파일 하나처럼 읽습니다.</div>
      <div style="margin-top:12px"><button class="btn" onclick="$('#file').click()">CSV · Excel 파일 열기</button> <button class="btn sub" onclick="$('#btnSample').click()">샘플 자료로 먼저 써 보기</button></div>
      <div class="hint" style="margin-top:10px">자료는 이 PC 안에서만 처리되고 밖으로 나가지 않습니다.</div></div></td></tr>`;
  $('#previewSel').innerHTML = S.files.map((F, fi) => `<option value="${fi}">${esc(F.name)}</option>`).join('');
  const tot = S.files.reduce((a, F) => a + F.blob.size, 0);
  $('#fileInfo').textContent = S.files.length ? `파일 ${S.files.length}개 · ${fmtSize(tot)}` : '';
}
function renderPreview() {
  const F = S.files[+$('#previewSel').value || 0];
  if (!F) { $('#preview').innerHTML = ''; return; }
  $('#preview').innerHTML = `<table><tr>${F.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${F.sample.slice(0, 8).map(r => `<tr>${F.headers.map((_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table>`;
}
function tmapOptions(key) {
  const u = unref(S.map[key]);
  return headerOptions(S.tmap[key], u ? `(그 파일의 기본 시간 열: ${u.F.tcol || '미지정'})` : '(기본 시간 열)', u ? u.fi : -2);
}
function renderMapping() {
  renderFiles();
  { const b = $('#btnResIcd'); if (b) b.hidden = !S.cfg.resIcd; }
  const confCol = { 높음: '#248a3d', 보통: '#c93400', 저장: '#007aff', 직접: '#8e8e93' };
  const row = fd => {
    const sig = S.sig[fd.key], g = S.guess && S.guess[fd.key];
    const info = sig ? `${sig.n.toLocaleString()}개 · ${f(sig.hz, sig.hz < 10 ? 2 : 1)} Hz` : '';
    const units = fd.qty ? `<select data-unit="${fd.key}">${Object.keys(UNITS[fd.qty].list).map(u => `<option${S.umap[fd.key] === u ? ' selected' : ''}>${u}</option>`).join('')}</select>` : '<span class="muted">-</span>';
    const gsSum = fd.key === 'gs' && !S.map.gs && S.map.gs_n && S.map.gs_e;
    const why = gsSum ? '<span class="conf" style="background:#007aff" title="아래 북·동 성분으로 GS = √(N² + E²) 계산">합성</span>' : S.map[fd.key] && g ? `<span class="conf" style="background:${confCol[g.conf] || '#8e8e93'}" title="${esc((g.why || []).join(' · '))}">${g.conf}</span>` : (S.map[fd.key] ? '<span class="conf" style="background:#8e8e93">직접</span>' : '<span class="hint">못 찾음</span>');
    const need = { lat: 1, lon: 1, gs: !(S.map.gs_n && S.map.gs_e), alt_msl: !S.map.alt_wgs }[fd.key];       // 없으면 결과가 안 나오는 것만 빨갛게
    const spare = (fd.key === 'gs_n' || fd.key === 'gs_e') && S.map.gs;                                   // GS 가 있으면 북·동 성분은 안 써도 됨
    const cls = S.map[fd.key] || gsSum ? '' : need ? 'miss' : fd.group === 'core' && !spare ? 'muted' : 'opt';
    return `<tr class="${cls}"><td>${fd.label}${fd.unit ? ` <span class="muted">[${fd.unit}]</span>` : ''}</td>
      <td><select data-map="${fd.key}">${headerOptions(S.map[fd.key])}</select></td>
      <td>${units}</td><td class="rescol">${typeof resCell === 'function' ? resCell(fd.key) : ''}</td><td>${why}</td><td class="tcol"><select data-tmap="${fd.key}">${tmapOptions(fd.key)}</select></td><td class="muted">${info}</td></tr>`;
  };
  const nExtra = FIELDS.filter(fd => fd.group === 'extra' && S.map[fd.key]).length;
  $('#stanagNote').innerHTML = S.stanag ? '<b>STANAG 4586 형식으로 보입니다.</b> 필드 이름·ID로 판단하고, 단위 표시가 없으면 STANAG 단위(각도·위경도 rad, 속도 m/s, 고도 m, 외기온도 K)로 보고 바꿉니다. W_Speed·Z 가속도는 +아래라 부호를 바꾸고, GS 는 북·동 성분(U_Ground·V_Ground 등)으로 합성합니다. 비행조종방식은 #106 값 이름(Waypoint·Loiter·Autopilot·Autoland·Launch 등)을 기본으로 씁니다. <b>WOW 는 STANAG 에 없으니</b> 기체 고유 열을 지정하세요.' : '';
  if (typeof ICD !== 'undefined' && ICD.dict && S.files.length) {
    const m = icdMatchStats();
    $('#stanagNote').innerHTML += `<div><b>ICD 사전 사용</b> (${esc(ICD.dict.files.map(x => x.name).join(', ') || '가져온 사전')}): CSV 열 ${m.tot}개 중 ${m.hit}개를 ICD에서 찾아 설명·단위로 판단했습니다. 단위는 ICD 단위를 따릅니다(열 이름에 괄호 단위가 있으면 그것이 먼저). 자세한 것은 왼쪽 <b>ICD 사전</b>.</div>`;
  }
  $('#mapTable').innerHTML = `<tr><th>항목</th><th>열${S.files.length > 1 ? ' (파일: 열)' : ''}</th><th>단위</th><th title="값 × 분해능 (원시 카운트일 때, 비우면 그대로)">분해능</th><th>판단</th><th class="tcol">시간 열</th><th>샘플 · 주기</th></tr>` +
    FIELDS.filter(fd => fd.group === 'core').map(row).join('') +
    `<tr><th colspan="7">추가 비행 파라미터 <span class="hint">(받음각·자세·하중계수·엔진 등 ${nExtra}개 찾음 — 그래프·X-Y·보고서에 씀)</span></th></tr>` +
    FIELDS.filter(fd => fd.group === 'extra').map(row).join('');
  mapView();
  renderReady();
  renderExtraList();
  renderPreview();
  if (typeof renderRed === 'function') renderRed();
  if (typeof renderVb === 'function') renderVb();
  if (typeof renderResList === 'function') renderResList();
}
/* 열 지정 보기: 못 찾은 추가 항목 숨김 · 항목별 시간 열 숨김 (체크하면 보임) */
function mapView() {
  const T = $('#mapTable'), all = $('#mapShowAll').checked;
  T.classList.toggle('tcols', $('#mapShowTime').checked || FIELDS.some(fd => S.map[fd.key] && S.tmap[fd.key]));     // 전용 시간 열을 쓰는 항목이 있으면 늘 보임
  for (const tr of T.querySelectorAll('tr.opt')) tr.classList.toggle('hide', !all);
}
/* 분석 준비 상태: 결과에 꼭 필요한 신호가 있는지 한 줄로 */
function readyItems() {
  const m = k => !!S.map[k];
  return [
    ['이착륙 판정', m('wow_n') || m('wow_l') || m('wow_r') ? 'WOW' : m('radalt') ? '레이더고도로 대신' : '', true],
    ['속도(GS)', m('gs') ? 'GS' : m('gs_n') && m('gs_e') ? '북·동 성분 합성' : '', true],
    ['위치', m('lat') && m('lon') ? '위경도' : '', true],
    ['고도', m('alt_msl') ? '해발' : m('alt_wgs') ? 'WGS-84' : m('radalt') ? '레이더' : '', true],
    ['이륙 시작', m('brake') ? '브레이크' : m('mode') && S.cfg.atoMode !== '' ? '자동이륙 방식' : m('gs') || (m('gs_n') && m('gs_e')) ? 'GS 기준값으로 대신' : '', false],
    ['조종방식', m('mode') ? '있음' : '', false],
  ];
}
function renderReady() {
  const el = $('#mapReady'); if (!el) return;
  if (!S.files.length) { el.innerHTML = ''; return; }
  el.innerHTML = readyItems().map(([n, v, need]) => `<span class="${v ? 'ok' : need ? 'no' : 'opt'}" title="${v ? esc(v) : need ? '없으면 이 결과를 계산하지 못합니다' : '없어도 분석은 됩니다'}">${v ? '✓' : need ? '✕' : '–'} ${n}${v ? ` <small>${esc(v)}</small>` : ''}</span>`).join('');
  renderFlow();
}
function renderExtraList() {
  const q = $('#extraFilter').value.trim().toLowerCase(), multi = S.files.filter(isRep).length > 1;
  const items = [];
  for (const [fi, F] of S.files.entries()) {
    if (!isRep(F)) continue;
    for (const h of F.headers) {
      const ds = typeof icdDescLabel === 'function' ? icdDescLabel(h) : '';
      if (q && !h.toLowerCase().includes(q) && !ds.toLowerCase().includes(q)) continue;
      const r = ref(fi, h);
      const asg = FIELDS.find(fd => S.map[fd.key] === r);
      if (asg) { items.push(`<label class="chk muted"><input type="checkbox" disabled> ${multi ? `${esc(groupName(F))}: ` : ''}${esc(h)} → ${esc(asg.label)}</label>`); continue; }
      items.push(`<label class="chk"><input type="checkbox" data-extra="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> ${multi ? `<span class="muted">${esc(groupName(F))}:</span> ` : ''}${esc(h)}${ds ? ` <span class="hint">${esc(ds)}</span>` : ''}</label>`);
    }
  }
  $('#extraList').innerHTML = items.join('') || '<span class="muted">없음</span>';
}
function readMapping() {
  for (const s of $$('[data-map]')) S.map[s.dataset.map] = s.value;
  for (const s of $$('[data-tmap]')) S.tmap[s.dataset.tmap] = s.value;
  for (const s of $$('[data-unit]')) S.umap[s.dataset.unit] = s.value;
  for (const s of $$('[data-ftime]')) S.files[+s.dataset.ftime].tcol = s.value;
  for (const s of $$('[data-foff]')) { const F = S.files[+s.dataset.foff], v = parseFloat(s.value) || 0; if (v !== F.toff) F.toffMem = false; F.toff = v; }
  const name = r => unref(r)?.h || '';
  const prev = loadLS('fta.mapping', {});
  saveLS('fta.mapping', {
    map: Object.fromEntries(Object.entries(S.map).map(([k, r]) => [k, name(r)])),
    tmap: Object.fromEntries(Object.entries(S.tmap).map(([k, r]) => [k, name(r)])),
    units: Object.fromEntries(Object.entries(S.umap || {}).filter(([k]) => S.map[k])),
    res: typeof resTab === 'function' ? cleanRes(resTab()) : prev.res,          // 열 분해능 (icd.js) — 빠뜨리면 다시 열 때 사라짐
    extras: S.extras.map(name),
    map2: Object.fromEntries(Object.entries(S.red2 || {}).map(([k, r]) => [k, r === 'none' ? 'none' : name(r)]).filter(([, v]) => v)),
    mapv: Object.fromEntries(Object.entries(S.val2 || {}).map(([k, r]) => [k, r === 'none' ? 'none' : name(r)]).filter(([, v]) => v)),
    ftime: [...new Set([...S.files.map(F => F.tcol).filter(Boolean), ...(prev.ftime || [])])].slice(0, 20),
    foff: Object.assign({}, prev.foff, Object.fromEntries(S.files.filter(F => F.tcol).map(F => [F.tcol, F.toff || 0]))),
  });
}
function cfgToUI() {
  for (const el of $$('[data-cfg]')) {
    const v = S.cfg[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  $('#enc').value = S.cfg.enc;
  renderRunwayUI();
  renderProfileUI();
  if (typeof windUnitLabels === 'function') windUnitLabels();
}
const RWY_F = [['name', '메모(비행장)', '포천'], ['lat1', '1번 끝 위도', '37.8638'], ['lon1', '1번 끝 경도', '127.1760'], ['lat2', '2번 끝 위도', ''], ['lon2', '2번 끝 경도', ''], ['n1', '1→2 방향 이름', '자동'], ['n2', '2→1 방향 이름', '자동'], ['elev', '중앙점 WGS84 고도(m)', '측량값 (AGL 기준)']];
function renderRunwayUI() {
  const rs = S.cfg.runways || [];
  $('#rwyList').innerHTML = rs.map((r, i) => `<div class="rwy"><b>활주로 ${i + 1}</b> <button class="btn sub" data-rwydel="${i}" style="float:right;padding:2px 8px">삭제</button>` +
    RWY_F.map(([k, nm, ph]) => `<label>${nm} <input type="text" data-rwy="${i}:${k}" value="${esc(r[k] || '')}" placeholder="${ph}" style="width:110px"></label>`).join('') + '</div>').join('')
    || '<div class="hint">등록된 활주로 없음</div>';
}
function readRunwayUI() {
  const rs = (S.cfg.runways || []).map(r => Object.assign({}, r));
  for (const el of $$('[data-rwy]')) { const [i, k] = el.dataset.rwy.split(':'); if (rs[+i]) rs[+i][k] = el.value.trim(); }
  S.cfg.runways = rs;
}
function cfgFromUI() {
  for (const el of $$('[data-cfg]')) {
    const k = el.dataset.cfg;
    if (el.type === 'checkbox') S.cfg[k] = el.checked;
    else if (typeof DEF_CFG[k] === 'number') S.cfg[k] = parseFloat(el.value) || 0;
    else S.cfg[k] = el.value;
  }
  if (!(S.cfg.gridHz >= 0)) S.cfg.gridHz = 0;
  for (const k of ['atoMode', 'rtoMode', 'gaMode']) { const am = String(S.cfg[k]).trim(); if (/^0x[0-9a-f]+$/i.test(am)) S.cfg[k] = String(parseInt(am, 16)); }   // 0x52 → 82
  readRunwayUI();
  if (S.cfg.headerRow < 1) S.cfg.headerRow = 1;
  saveLS('fta.cfg', S.cfg);
}

/* ---------- 기체 프로파일: 기체(기종)마다 판정 기준·활주로·열 이름·조종방식 이름·칸 배치를 묶어 저장 ---------- */
function currentProfile(name, bump = false) {
  if (S.files.length) readMapping();
  cfgFromUI();
  const cfg = Object.assign({}, S.cfg); delete cfg.enc;
  const prev = profiles()[name], rev = prev ? (Number.isInteger(prev.rev) ? prev.rev : 0) + (bump ? 1 : 0) || 1 : bump ? 1 : null;       // v0.51: 판 번호 (같은 이름으로 저장할 때마다 +1) → 분석 기록에 남음
  return { type: 'flight-test-analyzer-profile', name, rev, appVersion: APP_VERSION, saved: new Date().toISOString(),
    cfg, mapping: loadLS('fta.mapping', {}), modeNames: S.modeNames, panels: S.panels, axes: S.axes, xTop: S.xTop, ovAxes: S.ovAxes, xyAxes: S.xyAxes, evtLay: S.evtLay, prAxes: S.prAxes };
}
function profiles() { return loadLS('fta.profiles', {}); }
function renderProfileUI() {
  const P = profiles(), cur = loadLS('fta.profileCur', '');
  $('#profSel').innerHTML = '<option value="">(선택)</option>' + Object.keys(P).sort().map(n => `<option${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  $('#profName').value = cur;
  $('#profInfo').textContent = cur && P[cur] ? `적용 중: ${cur}${Number.isInteger(P[cur].rev) ? ` 판 ${P[cur].rev}` : ''} (저장 ${P[cur].saved ? P[cur].saved.slice(0, 16).replace('T', ' ') : '-'})` : '';
}
async function applyProfile(p) {
  // 이전 '설정 파일'(mapping/cfg/modeNames)도 그대로 받음
  if (p.cfg) S.cfg = cleanCfg(Object.assign(migrateCfg(p.cfg), { enc: S.cfg.enc }));
  saveLS('fta.cfg', S.cfg);
  if (p.mapping) { saveLS('fta.mapping', p.mapping); S.res = null; }      // 열 분해능은 프로필 값으로 다시 읽음
  if (p.modeNames) { S.modeNames = p.modeNames; saveLS('fta.modeNames', S.modeNames); }
  const strObj = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).map(([k, v]) => [String(k), typeof v === 'number' ? v : String(v ?? '').replace(/[<>&"]/g, '').slice(0, 60)]));
  const lr = o => ({ L: (Array.isArray(o && o.L) ? o.L : []).map(String), R: (Array.isArray(o && o.R) ? o.R : []).map(String), ra: o && o.ra ? 1 : 0 });   // 축 칩 {L:[], R:[]}
  if (p.modeNames) p.modeNames = strObj(p.modeNames);
  if (p.panels && p.axes) { S.panels = strObj(p.panels); saveLS('fta.panels2', S.panels); }
  if (p.axes) { S.axes = strObj(p.axes); saveLS('fta.axes', S.axes); }
  if (p.xTop && XTOP_NAME[p.xTop] !== undefined) { S.xTop = p.xTop; saveLS('fta.xTop', S.xTop); }
  if (p.ovAxes) { S.ovAxes = lr(p.ovAxes); saveLS('fta.ovAxes', S.ovAxes); }
  if (p.xyAxes) { S.xyAxes = lr(p.xyAxes); saveLS('fta.xyAxes', S.xyAxes); }
  if (p.prAxes) { S.prAxes = lr(p.prAxes); saveLS('fta.prAxes', S.prAxes); }
  if (p.evtLay && typeof p.evtLay === 'object') { S.evtLay = Object.fromEntries(Object.entries(p.evtLay).filter(([, v]) => Array.isArray(v) && AX_LIST.includes(v[1]))
    .map(([k, v]) => [String(k), [Math.max(1, Math.min(16, Math.round(+v[0]) || 1)), v[1]]])); saveLS('fta.evtLay', S.evtLay); }
  if (p.name) saveLS('fta.profileCur', p.name);
  cfgToUI();
  if (S.files.length) {
    await Promise.all(S.files.map(parseFile));
    resetMapping(); for (const F of S.files) { F.tcol = ''; F.toff = 0; }
    for (const F of S.files) { const sv = p.mapping || {}; F.tcol = (sv.ftime || []).find(h => F.headers.includes(h)) || ''; F.toff = F.tcol && sv.foff && isFinite(sv.foff[F.tcol]) ? +sv.foff[F.tcol] : 0; }
    filesChanged(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다. 열 지정을 확인하고 분석하세요.`);
  } else msg(`프로파일 "${p.name || '설정 파일'}"을 적용했습니다.`, 'ok');
}

/* ---------- 데이터 품질 점검 ---------- */
const LIMITS = { lat: [-90, 90], lon: [-180, 180], eas: [-20, 1500], gs: [-20, 1500], alt_msl: [-500, 20000], alt_wgs: [-500, 20000], radalt: [-5, 3000],
  wow_n: [0, 1], wow_l: [0, 1], wow_r: [0, 1], brake: [0, 1], cas: [-20, 1500], tas: [-20, 2500], mach: [-0.05, 5], aoa: [-90, 90], aos: [-90, 90],
  pitch: [-90, 90], roll: [-180, 180], hdg: [-180, 360], vs: [-200, 200], nz: [-10, 15], oat: [-90, 80] };
const CIRCULAR = new Set(['hdg', 'wdir', 'roll', 'lon', 'trk']);
function computeQuality() {
  const rows = [], g = S.grid, V = g.v, add = (item, sig, value, status, note = '') => rows.push({ item, sig, value, status, note });
  for (const [k, s] of Object.entries(S.sig)) {
    if (s.derived) continue;
    const T = s.t, Y = s.v, n = s.n, gapT = Math.max(5 * (s.mdt || 0), 0.5);
    let gaps = 0, gapSum = 0, longest = 0, longAt = NaN, jit = 0, normal = 0;
    for (let i = 1; i < n; i++) {
      const d = T[i] - T[i - 1];
      if (d > gapT && !(s.deduped && Y[i] === Y[i - 1])) { gaps++; gapSum += d; if (d > longest) { longest = d; longAt = T[i - 1]; } }
      else if (d > 0 && !s.deduped) { normal++; if (d < 0.5 * s.mdt || d > 1.5 * s.mdt) jit++; }
    }
    const lim = LIMITS[k]; let oor = 0, firstOor = NaN;
    if (lim) for (let i = 0; i < n; i++) if (Y[i] < lim[0] || Y[i] > lim[1]) { oor++; if (!isFinite(firstOor)) firstOor = T[i]; }
    // ICD 최소·최대 (ICD 단위 → 분석 단위로 바꿔 비교)
    let icdOor = 0, icdAt = NaN, icdMax = NaN, icdLim = null;
    const r0 = k.startsWith('x:') ? k.slice(2) : S.map[k], ie = r0 && typeof icdOfRef === 'function' ? icdOfRef(r0) : null;
    if (ie && isFinite(ie.lo) && isFinite(ie.hi) && ie.hi > ie.lo) {
      const fd = FIELD[k], iu = icdUnit(ie.u, ie);   // ICD 최소·최대는 ICD 단위 (없으면 CSV 단위와 같다고 봄)
      const cv = fd && fd.qty ? (iu && iu[0] === fd.qty && UNITS[fd.qty].list[iu[1]]) || (S.umap[k] && UNITS[fd.qty].list[S.umap[k]]) || [1, 0] : [1, 0];
      const a = ie.lo * cv[0] + cv[1], b = ie.hi * cv[0] + cv[1], lo = Math.min(a, b), hi = Math.max(a, b), tol = (hi - lo) * 1e-6;
      icdLim = [lo, hi, fd && fd.qty ? fd.unit : ie.u];
      for (let i = 0; i < n; i++) { const y = Y[i]; if (y < lo - tol || y > hi + tol) { icdOor++; if (!isFinite(icdAt)) icdAt = T[i]; if (!isFinite(icdMax) || Math.abs(y - (lo + hi) / 2) > Math.abs(icdMax - (lo + hi) / 2)) icdMax = y; } }
    }
    // 튐: 앞뒤로 크게 튀었다가 돌아오는 점 (차분의 상위 1% 크기의 10배 넘게)
    let spikes = 0, spikeAt = NaN;
    if (s.kind === 'cont' && n > 20) {
      // 방위·풍향·롤각·경도는 한 바퀴 도는 값: 359.9° → 0.1° 는 0.2° 차이 (튐 아님, v0.29)
      const dif = CIRCULAR.has(k) ? (p, q) => ((p - q + 540) % 360) - 180 : (p, q) => p - q;
      const st = Math.max(1, Math.floor(n / 20000)), ds = [];
      for (let i = 1; i < n; i += st) ds.push(Math.abs(dif(Y[i], Y[i - 1])));
      ds.sort((a, b) => a - b);
      const thr = 10 * (ds[Math.floor(ds.length * 0.99)] || ds[ds.length - 1] || 0);
      if (thr > 0) for (let i = 1; i < n - 1; i++) {
        const a = dif(Y[i], Y[i - 1]), b = dif(Y[i + 1], Y[i]);
        if (Math.abs(a) > thr && Math.abs(b) > thr && Math.sign(a) !== Math.sign(b)) { spikes++; if (!isFinite(spikeAt)) spikeAt = T[i]; }
      }
    }
    const missP = s.missT / Math.max(1, n + s.missT) * 100, jitP = normal ? jit / normal * 100 : 0;
    const issues = [];
    let st = '정상';
    const bump = lv => { if (lv === '경고' || (lv === '주의' && st === '정상')) st = lv; };
    if (missP > 5) { issues.push(`시간 칸 빔 ${f(missP, 1)}%`); bump('경고'); } else if (s.missT) { issues.push(`시간 칸 빔 ${s.missT}개`); bump('주의'); }
    if (oor) { issues.push(`범위 밖 ${oor}개 (${lim[0]}~${lim[1]}, 처음 ${fmtT(firstOor)})`); bump('경고'); }
    if (s.back) { issues.push(`시간 역순 ${s.back}곳 (정렬해서 사용)`); bump('경고'); }
    if (s.dup) { issues.push(`같은 시각 중복 ${s.dup}개`); bump('주의'); }
    if (gaps) { issues.push(`공백 ${gaps}곳, 합 ${f(gapSum, 1)} s, 최대 ${f(longest, 1)} s (${fmtT(longAt)})`); bump(longest > 5 ? '경고' : '주의'); }
    if (jitP > 10) { issues.push(`주기 흔들림 ${f(jitP, 0)}%`); bump('주의'); }
    if (spikes) { issues.push(`튐 ${spikes}개 (처음 ${fmtT(spikeAt)})`); bump('주의'); }
    if (icdOor) { issues.push(`ICD 범위 ${+icdLim[0].toPrecision(6)}~${+icdLim[1].toPrecision(6)}${icdLim[2] ? ' ' + icdLim[2] : ''} 밖 ${icdOor.toLocaleString()}개 (처음 ${fmtT(icdAt)}, 가장 먼 값 ${+icdMax.toPrecision(6)})`); bump('주의'); }
    add('신호', s.label, `${n.toLocaleString()}개 · ${f(s.hz, 2)} Hz`, st, issues.join(' / ') || '이상 없음');
  }
  // 교차 점검
  for (const e of [...S.ev.TO, ...S.ev.LD]) {
    const gp = e.type === 'to' ? gsGap(e.R, e.L) : gsGap(e.D, e.E);
    if (gp.filled || gp.lost) add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 활주 중 GS 공백`, gp.none ? 'GS 값 없음' : `직선 보간 ${f(gp.filled, 1)} s${gp.lost ? ` · 빠짐 ${f(gp.lost, 1)} s` : ''}`, gp.lost ? '경고' : '주의',
      gp.none ? '활주 동안 GS 가 하나도 없어 GS 적분 거리를 계산하지 못했습니다. 위경도 직선거리를 쓰세요.' : gp.lost ? `${S.cfg.gsBridge} 초보다 긴 공백은 거리에서 빠졌습니다. 위경도 직선거리와 비교하세요.` : `GS 가 끊긴 동안 앞뒤 값을 직선으로 이어 적분했습니다 (최대 ${S.cfg.gsBridge} 초).`);
    if (!isFinite(e.rollGS) || !isFinite(e.rollGeo) || e.rollGeo < 20) continue;
    const dp = (e.rollGS - e.rollGeo) / e.rollGeo * 100;
    add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 지상활주 거리`, `GS 적분 ${f(e.rollGS, 1)} m / 직선 ${f(e.rollGeo, 1)} m (${dp > 0 ? '+' : ''}${f(dp, 1)}%)`,
      Math.abs(dp) > 5 ? '주의' : '정상', Math.abs(dp) > 5 ? 'GS 단위·시간 보정·위치 잡음 또는 휘어진 활주를 확인하세요.' : 'GS 적분과 위치 변화가 맞음');
  }
  if (V.radalt && S.ev) {
    let onHigh = 0, airLow = 0;
    for (let i = 0; i < g.N; i++) {
      const r = V.radalt[i]; if (!isFinite(r)) continue;
      if (S.ev.st[i] === 1 && r > 5) onHigh++;
      if (S.ev.st[i] === 0 && r < 0.3 && isFinite(V.gs?.[i]) && V.gs[i] > 60) airLow++;
    }
    add('교차', 'WOW ↔ 레이더 고도', `지상인데 RA > 5 m: ${f(onHigh * g.dt, 1)} s · 공중인데 RA < 0.3 m: ${f(airLow * g.dt, 1)} s`,
      onHigh * g.dt > 2 || airLow * g.dt > 5 ? '주의' : '정상', onHigh * g.dt > 2 || airLow * g.dt > 5 ? 'WOW 값(접지=?)·레이더 고도 오프셋을 확인하세요.' : 'WOW와 레이더 고도가 맞음');
  }
  if (V.alt_msl && V.alt_wgs) {
    let n = 0, m = 0, m2 = 0;
    for (let i = 0; i < g.N; i += 5) { const d = V.alt_wgs[i] - V.alt_msl[i]; if (isFinite(d)) { n++; m += d; m2 += d * d; } }
    if (n) { m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m)); add('교차', '해발고도 ↔ WGS-84 고도', `차이 평균 ${f(m, 1)} m, 표준편차 ${f(sd, 1)} m`, sd > 30 ? '주의' : '정상', sd > 30 ? '두 고도의 차이가 크게 흔들립니다(기압고도 설정·GPS 품질 확인).' : '평균 차이는 지오이드 높이 등 고정 차이'); }
  }
  for (const [k, nm] of WHEELS) {
    const s = S.sig[k]; if (!s) continue;
    let tr = 0; for (let i = 1; i < s.n; i++) if (s.v[i] !== s.v[i - 1]) tr++;
    const exp = 2 * Math.max(1, S.ev.TO.length + S.ev.LD.length);
    add('교차', `WOW ${nm} 변화 횟수`, `${tr}회 (이착륙 ${S.ev.TO.length + S.ev.LD.length}회)`, tr > exp + 10 ? '주의' : '정상', tr > exp + 10 ? '센서 떨림이 많습니다. 유지시간(디바운스) 설정을 확인하세요.' : '');
  }
  if (S.modes && V.mode) {
    let miss = 0; for (let i = 0; i < g.N; i++) if (S.ev.st[i] === 0 && !isFinite(V.mode[i])) miss++;
    if (miss) add('교차', '비행 중 조종방식 기록 없음', `${f(miss * g.dt, 1)} s`, '주의', '조종방식 시간표 합계가 비행시간보다 짧아집니다.');
  }
  for (const r of airspaceCheck()) add('공역', r.a.name || '공역', r.tOut ? `벗어남 ${f(r.tOut, 1)} s (${r.segs}번)` : '벗어나지 않음', r.tOut ? '주의' : '정상',
    r.tOut ? [`처음 ${fmtT(r.firstOut)}`, r.maxLat ? `수평 최대 ${f(r.maxLat, 0)} m (${fmtT(r.maxLatT)})` : '', r.maxUp ? `상한 초과 최대 ${f(r.maxUp, 0)} m (${fmtT(r.maxUpT)})` : '', r.maxDn ? `하한 아래 최대 ${f(r.maxDn, 0)} m (${fmtT(r.maxDnT)})` : ''].filter(Boolean).join(' · ') : `비행 중 ${f(r.nAir * S.grid.dt, 0)} s 점검${r.alt ? (r.alt === 'alt_wgs' ? ' (WGS-84 타원체고로 비교: 해발과 수십 m 차이 가능)' : '') : ' (고도 없음: 수평만)'}`);
  for (const x of S.emptySig || []) add('신호', x, '값 0개', '경고', '이 열에서 숫자로 읽은 값이 없습니다(소수점 쉼표·글자·빈 칸?). 열 지정과 CSV 형식을 확인하세요.');
  for (const e of S.ev.LD) { const c = S.cfg;
    if (e.nzPk >= c.nzHard) add('교차', `착륙 #${e.k} 접지 하중`, `nz ${f(e.nzPk, 2)} g`, '주의', `접지 하중이 ${c.nzHard} g 이상입니다(하드랜딩 의심).`);
    if (e.bounce && e.bounce.maxAir > 1) add('교차', `착륙 #${e.k} 바운스`, `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중`, '주의', '1초 넘게 공중에 뜬 바운스입니다. WOW·레이더 고도로 실제 접지인지 확인하세요.');
    if (e.rollTrunc) add('교차', `착륙 #${e.k} 활주 끝`, '판정 못 함', '주의', `자료가 끝났거나 GS 가 없어 ${S.cfg.stopGs} km/h 아래로 내려간 때를 찾지 못했습니다. 착륙 지상활주 거리·시간은 실제보다 짧을 수 있습니다.`);
  }
  if (typeof redQuality === 'function') redQuality(add);
  if (typeof vbQuality === 'function') vbQuality(add);
  const warn = rows.filter(r => r.status === '경고').length, caution = rows.filter(r => r.status === '주의').length;
  S.quality = { rows, summary: { warn, caution, items: rows.length } };
}
function renderQuality() {
  const Q = S.quality; if (!Q) { $('#qualityBox').innerHTML = ''; return; }
  const col = { 정상: '#248a3d', 주의: '#c93400', 경고: '#d70015' };
  $('#qualityBox').innerHTML = `<p>경고 <b style="color:${col.경고}">${Q.summary.warn}</b> · 주의 <b style="color:${col.주의}">${Q.summary.caution}</b> · 점검 ${Q.summary.items}항목</p>
    <table><tr><th>구분</th><th>대상</th><th>값</th><th>판정</th><th>내용</th></tr>` +
    Q.rows.map(r => `<tr><td>${r.item}</td><td>${esc(r.sig)}</td><td>${esc(r.value)}</td><td style="color:${col[r.status]};font-weight:bold">${r.status}</td><td>${esc(r.note)}</td></tr>`).join('') + '</table>' +
    '<p class="hint">기준: 시간 칸 빔 5% 초과·범위 밖 값·시간 역순·5 s 넘는 공백 = 경고 / 그 밖의 공백·같은 시각 중복·주기 흔들림 10% 초과·튐·교차 점검 불일치 = 주의.</p>';
}

/* ---------- 보고서: 분석 정보·품질·비행시간·이착륙 결과·조종방식 시간표·그림을 한 페이지로 (인쇄 → PDF) ---------- */
const sleep = ms => new Promise(r => { setTimeout(r, ms); });
async function snapPlot(id, w = 1000, h, inch = REPORT_IN) {
  const d = $(id); if (!d || !d.data || d.dataset.note) return null;
  return presImage(d, w, h || d._fullLayout?.height || 500, { placeIn: inch, keepTitle: true, scale: 1.5 });     // 글자 = 설정 pt (A4 본문 폭 기준)
}
async function makeReport() {
  const w = window.open('', '_blank');
  if (!w) { msg('팝업이 차단되었습니다. 브라우저에서 이 페이지의 팝업을 허용하세요.', 'err'); return; }
  w.document.write('<meta charset="utf-8"><p style="font-family:sans-serif">보고서를 만드는 중입니다… (그림을 그리느라 잠시 걸립니다)</p>');
  const back = curTab, evtVal = $('#evtSel').value, wasDark = isDark();
  if (wasDark) document.documentElement.dataset.theme = 'light';     // 보고서 그림은 흰 바탕
  try {
    msg('보고서 만드는 중…');
    const img = { ev: [] };
    showTab('trk'); selectWholeRange(); renderTrack(); await sleep(300);
    img.track = await snapPlot('#trkPlot', 900, 650); img.prof = await snapPlot('#trkProf', 1000, 380);
    showTab('evt');
    const evs = [...S.ev.TO.map((e, i) => ['to:' + i, e]), ...S.ev.LD.map((e, i) => ['ld:' + i, e])].sort((a, b) => (a[1].pts.L || a[1].pts.D).t - (b[1].pts.L || b[1].pts.D).t);
    for (const [v, e] of evs) {
      $('#evtSel').value = v; renderEvt(); await sleep(300);
      img.ev.push({ e, title: $('#evtTitle').textContent, kpi: $('#evtKpi').outerHTML, pts: $('#evtPts').outerHTML, wind: $('#evtWindTbl').innerHTML,
        side: await snapPlot('#evtProf', 1000, 640), windImg: await snapPlot('#evtWind', 1000, 380), map: await snapPlot('#evtTrk', 640, 720, REPORT_IN * 0.62), ts: await snapPlot('#evtTs', 1000, 650) });
    }
    showTab('info'); $('#mtRange').value = '0'; renderModeTimes(); await sleep(200);
    const flights = $('#mtFlights').innerHTML, mtable = $('#mtBox').innerHTML;
    img.gantt = await snapPlot('#modeGantt', 1000, 650);
    const c = S.cfg, Q = S.quality, rec = analysisRecord(), sysRep = sysModeHtml(1000, false);
    const fig = (src, cap, cls = '') => src ? `<figure${cls ? ` class="${cls}"` : ''}><img src="${src}"><figcaption>${esc(cap)}</figcaption></figure>` : '';
    const cfgRows = [['WOW 접지 값', c.wowGround], ['상태 변화 유지시간', c.debounce + ' s'], ['접지 판정', { mainAny: '주륜 중 먼저', mainBoth: '주륜 둘 다', any: '아무 바퀴' }[c.tdRef]],
      ['바운스 확인 구간', c.bounceWin + ' s'], ['지상활주 시작 기준', { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: 'GS 기준값' }[c.rollRef]], ['브레이크 해제 값', c.brakeRel],
      ['자동이륙 방식', c.atoMode === '' ? '-' : modeName(+c.atoMode)], ['GS 기준값', c.rollGs + ' km/h'], ['이륙완료', `${c.toRef === 'radalt' ? '레이더 고도' : '해발고도 상승량'} ${c.toHeight} m`],
      ['착륙 접근 기준 높이', c.ldHeight + ' m'], ['착륙활주 끝', `GS < ${c.stopGs} km/h`], ['접지 강하율 구간', c.sinkWin + ' s'], ['강하율 주의 / 경고', `${c.sinkCaution} / ${c.sinkWarn} m/s`], ['하드랜딩 의심 / 완전 정지', `nz ≥ ${c.nzHard} g / GS < ${c.fullStopGs} km/h`], ['활공각 / 조준점', `${c.gsAngle}° / ${c.gsAim} m`],
      ['공통 시간축', `${S.grid.hz} Hz (${c.gridHz ? '지정' : '자동'})`], ['활주로', allRunways().map(G => `${G.label} (${f(G.len, 0)} m)`).join(', ') || '-']];
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>비행시험 분석 보고서 - ${esc(base())}</title><style>
      body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;font-size:12px;color:#1d1d1f;max-width:1050px;margin:20px auto;padding:0 16px}
      h1{font-size:20px;border-bottom:2px solid #1d1d1f;padding-bottom:6px} h2{font-size:15px;margin-top:26px;border-left:4px solid #007aff;padding-left:8px} h3{font-size:13px} h2,h3{page-break-after:avoid;break-after:avoid}
      table{border-collapse:collapse;margin:6px 0;width:auto} th,td{border:1px solid #c0c4ca;padding:3px 8px;text-align:left;vertical-align:top;word-break:keep-all} th{background:#f1f3f4}
      td.num,th.num{text-align:right} .muted,.hint{color:#8e8e93;font-size:11px} .sw{display:inline-block;width:10px;height:10px;margin-right:4px}
      figure{margin:8px 0;page-break-inside:avoid;break-inside:avoid} img{max-width:100%;border:1px solid #e0e0e0} figcaption{font-size:11px;color:#8e8e93}
      figure img{display:block;max-height:125mm;width:auto;height:auto;margin:0 auto} figure.half img{max-height:95mm}
      .row2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start} .row2>*{min-width:0} .row2 table{font-size:11px}
      table{page-break-inside:auto} tr{break-inside:avoid}
      .kpis{display:flex;gap:10px} .kpis div{border:1px solid #c0c4ca;padding:6px 12px} .kpis span{display:block;font-size:11px;color:#8e8e93} .kpis b{font-size:17px} .kpis i{display:block;font-size:10px;font-style:normal;color:#8e8e93}
      .ev{margin-top:10px} .bar{position:sticky;top:0;background:#fff;padding:6px 0;border-bottom:1px solid #ddd}
      .bar button{font-size:13px;padding:6px 14px;margin-right:6px} @media print{.bar{display:none} body{margin:0}} .ok{color:#248a3d} .bad{color:#d70015} .cau{color:#c93400}
      .vdhead{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0} .vdall{color:#fff;font-weight:700;padding:3px 10px;border-radius:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact} .vdchip{border:1.5px solid;border-radius:12px;padding:1px 8px}
      .vdtab tr.vdfirst td{border-top:2px solid #8e8e93} .vdtab small{color:#8e8e93} .sign{margin-top:10px} .sign td{width:120px;height:26px} .ti th{width:90px} .ti td{min-width:160px}
    </style></head><body>
    <div class="bar"><button onclick="print()">인쇄 / PDF로 저장</button><button onclick="(function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!DOCTYPE html>'+document.documentElement.outerHTML],{type:'text/html'}));a.download='flight_test_report.html';document.body.appendChild(a);a.click();})()">HTML 파일로 저장</button></div>
    <h1>비행시험 분석 보고서</h1>
    <table><tr><th>자료</th><td>${S.files.filter(F => F.range).map(F => esc(F.name)).join(', ')}</td></tr>
      <tr><th>시험 시간</th><td>${fmtClock(S.grid.t[0])} ~ ${fmtClock(S.grid.t[S.grid.N - 1])} (${fmtDur(S.grid.t[S.grid.N - 1] - S.grid.t[0])})</td></tr>
      <tr><th>기체 프로파일</th><td>${esc(loadLS('fta.profileCur', '') || '(저장 안 한 설정)')}</td></tr>
      <tr><th>보고서 작성</th><td>${new Date().toLocaleString('ko-KR')} · 비행시험 데이터 분석기 ${APP_VERSION}</td></tr>
      <tr><th>기본값과 다른 판정 설정</th><td>${cfgDiff().map(x => esc(`${x.name} ${x.cur}`)).join(', ') || '없음 (모두 기본값)'}</td></tr>
      <tr><th>데이터 품질</th><td>${Q ? `<span class="${Q.summary.warn ? 'bad' : Q.summary.caution ? 'cau' : 'ok'}">경고 ${Q.summary.warn} · 주의 ${Q.summary.caution}</span> (점검 ${Q.summary.items}항목, 7장)` : '-'}</td></tr></table>
    ${verdictReportHtml()}
    <h2>1. 비행시간</h2>${flights}
    <h2>2. 이륙·착륙 결과 요약</h2>
    <table><tr><th>구분</th><th>시각</th><th>활주로</th><th class="num">지상활주 거리 (m, ± 95 %)</th><th class="num">지상활주 시간 (s)</th><th>시단 거리 / 중심선 편차</th><th>비고</th></tr>
    ${img.ev.map(({ e }) => e.type === 'to'
      ? `<tr><td>이륙 #${e.k}</td><td>${fmtT(e.pts.L.t)}</td><td>${e.rwy ? esc(e.rwy.label) : '-'}</td><td class="num">${f(e.rollGS, 1)}${uncTxt(eventUnc(e).rollU)}</td><td class="num">${f(e.rollT, 2)}</td><td>${isFinite(e.pts.L.along) ? `이륙 ${f(e.pts.L.along, 1)} m / ${f(e.pts.L.cross, 1)} m` : '-'}</td><td>이륙완료까지 ${f(e.totGS, 1)} m · ${esc(rollRefTxt(e).txt)}</td></tr>`
      : `<tr><td>착륙 #${e.k}</td><td>${fmtT(e.pts.D.t)}</td><td>${e.rwy ? esc(e.rwy.label) : '-'}</td><td class="num">${f(e.rollGS, 1)}${uncTxt(eventUnc(e).rollU)}</td><td class="num">${f(e.rollT, 2)}</td><td>${isFinite(e.pts.D.along) ? `접지 ${f(e.pts.D.along, 1)} m / ${f(e.pts.D.cross, 1)} m` : '-'}</td><td>강하율 ${f(e.sink, 2)} m/s · 바운스 ${e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'}</td></tr>`).join('')}</table>
    ${tdReportHtml()}
    ${S.marks.length ? `<h2>시험점 · 메모</h2><table><tr><th>시각</th><th>이름</th><th>조종방식</th></tr>${S.marks.map(m => `<tr><td>${fmtT(m.t)}</td><td>${esc(m.name)}</td><td>${S.sig.mode ? esc(modeName(sigAt('mode', m.t))) : '-'}</td></tr>`).join('')}</table>` : ''}
    <h2>3. 비행조종방식 · 체계모드 (전체 기록)</h2>${mtable}${fig(img.gantt, '시간에 따른 조종방식과 비행구간')}${sysRep ? `<h3>체계모드 수행 순서 (비행 시작 ~ 종료)</h3>${sysRep.seg}<h3>체계모드별 유지 시간</h3>${sysRep.sum}` : ''}
    <h2>4. 비행경로</h2>${fig(img.track, '평면 경로 (색 = 조종방식)')}${fig(img.prof, '고도 프로필 (가로 = 이동 거리)')}
    ${img.ev.map((x, i) => `<div class="ev"><h2>${5 + i}. ${esc(x.title)}</h2>${x.kpi}<div class="row2"><div><h3>주요 지점 값</h3>${x.pts}</div>${fig(x.map, '구간 위치 (지도)', 'half')}</div>${fig(x.side, '경로(위, 진행 = 왼쪽 → 오른쪽)와 높이 변화(아래)')}${x.wind ? `<h3>바람 성분</h3>${x.wind}` : ''}${fig(x.windImg, '정풍 · 측풍 성분', 'half')}${fig(x.ts, '시간 그래프')}</div>`).join('')}
    <div class="ev"><h2>${5 + img.ev.length}. 분석 정보 (재현용)</h2>
      <table><tr><th>파일</th><th class="num">크기</th><th class="num">행</th><th>SHA-256</th><th>시간 열 / 보정</th></tr>${rec.files.filter(x => x.used).map(x => `<tr><td>${esc(x.name)}</td><td class="num">${fmtSize(x.size)}</td><td class="num">${(x.rows || 0).toLocaleString()}</td><td style="font-family:monospace;font-size:10px">${x.sha256 || '-'}</td><td>${esc(x.timeColumn)} / ${x.timeOffset} s${x.dayShift ? ` (${x.dayShift > 0 ? '+' : ''}${x.dayShift / 86400}일)` : ''}</td></tr>`).join('')}</table>
      <h3>판정 설정</h3><table>${cfgRows.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <h3>신호와 열</h3><table><tr><th>신호</th><th>열</th><th>시간 열</th><th class="num">샘플</th><th class="num">주기</th></tr>${Object.values(S.sig).map(x => `<tr><td>${esc(x.label)}</td><td>${esc(x.col)}</td><td>${esc(x.tcol)}</td><td class="num">${x.n.toLocaleString()}</td><td class="num">${f(x.hz, 2)} Hz</td></tr>`).join('')}</table>
      <h3>데이터 품질 점검</h3><table><tr><th>구분</th><th>대상</th><th>값</th><th>판정</th><th>내용</th></tr>${Q.rows.map(r => `<tr><td>${r.item}</td><td>${esc(r.sig)}</td><td>${esc(r.value)}</td><td class="${r.status === '경고' ? 'bad' : r.status === '주의' ? 'cau' : 'ok'}">${r.status}</td><td>${esc(r.note)}</td></tr>`).join('')}</table>
      <p class="hint">같은 결과를 다시 얻으려면: 분석기에서 "분석 기록 열기"로 함께 저장한 분석 기록(.json)을 열고 위 파일로 분석하면 결과가 같은지 자동으로 확인합니다.</p></div>
    </body></html>`;
    w.document.open(); w.document.write(html); w.document.close();
    msg('보고서를 새 창에 만들었습니다. 그 창에서 "인쇄 / PDF로 저장"을 누르세요.', 'ok');
  } catch (e) {
    console.error(e); msg('보고서 오류: ' + e.message, 'err');
    try { w.document.body.innerHTML = '<p>보고서를 만들지 못했습니다: ' + esc(e.message) + '</p>'; } catch (x) {}
  } finally {
    if (wasDark) applyTheme();
    showTab(back); if (evtVal) { $('#evtSel').value = evtVal; if (back === 'evt') renderEvt(); }
  }
}

/* ---------- 분석 기록: 무엇으로(파일 지문) 어떻게(버전·설정) 계산했는지 남기고, 다시 열어 같은 결과가 나오는지 확인 ---------- */
function resultsSummary() {
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null;
  const P = p => p ? { i: Number.isInteger(p.i) ? p.i : null, t: r(p.t), clock: fmtClock(p.t), lat: r(p.lat), lon: r(p.lon), gs: r(p.gs), eas: r(p.eas), along: r(p.along), cross: r(p.cross) } : null;
  return {
    grid: { hz: S.grid.hz, dt: S.grid.dt, points: S.grid.N, start: r(S.grid.t[0]), columns: Object.fromEntries(Object.keys(S.grid.v).map(k => [k, gridHead(k)])) },   // i = 공통 시간축 CSV 의 행 번호(0부터)
    signals: Object.fromEntries(Object.entries(S.sig).map(([k, s]) => [k, { column: s.col, timeColumn: s.tcol, samples: s.n, hz: r(s.hz) }])),
    positionFill: S.posFill ? { method: S.posFill.src ? (S.posFill.src === 'ne' ? '북·동 속도 적분' : 'GS × 방위 적분') + ' + 위치 맞춤' : '3차 에르미트', integrated: S.posFill.dr, hermite: S.posFill.hermite } : null,
    takeoffs: S.ev.TO.map(e => ({ k: e.k, runway: e.rwy ? e.rwy.label : null, rollStartBy: e.rollUsed, rollStart: P(e.pts.R), liftoff: P(e.pts.L), complete: P(e.pts.C),
      rollTime: r(e.rollT), rollGS: r(e.rollGS), rollGeo: r(e.rollGeo), totalGS: r(e.totGS), rollU: r(eventUnc(e).rollU), tU: r(eventUnc(e).tU), wind: acWindRec(e), speeds: spRec(e), attitude: typeof attRec === 'function' ? attRec(e) : null,
      takeoffInfo: (TI => TI && { from: TI.aName, t0: r(S.grid.t[TI.a]), mainOff: { t: r(TI.main.t), gs: r(TI.main.gs), geo: r(TI.main.geo), by: TI.main.src },
        ralt15: TI.r15 && { t: r(TI.r15.t), gs: r(TI.r15.gs), geo: r(TI.r15.geo) }, holdToEor: TI.hold && { end: TI.hold.end, along: r(TI.hold.along), direct: r(TI.hold.direct), cross: r(TI.hold.cross) } })(toInfo(e)),
      agl: (A => A && { elev: r(A.v), src: A.src })(rwyElev(e)) })),
    landings: S.ev.LD.map(e => ({ k: e.k, runway: e.rwy ? e.rwy.label : null, gate: P(e.pts.A), touchdown: P(e.pts.D), rollEnd: P(e.pts.E),
      sink: r(e.sink), bounces: e.bounce ? e.bounce.n : 0, rollTime: r(e.rollT), rollGS: r(e.rollGS), rollGeo: r(e.rollGeo), rollEnded: !e.rollTrunc, rollU: r(eventUnc(e).rollU), tU: r(eventUnc(e).tU), sinkU: r(eventUnc(e).sinkU), wind: acWindRec(e), speeds: spRec(e), attitude: typeof attRec === 'function' ? attRec(e) : null, agl: (A => A && { elev: r(A.v), src: A.src })(rwyElev(e)),
      ...(typeof ldDynRec === 'function' ? { dynamics: ldDynRec(e) } : {}) })),
    flights: flightList().map(fl => ({ k: fl.k, takeoff: r(fl.t0), landing: r(fl.t1), duration: r(fl.t1 - fl.t0) })),
    modes: S.modes ? Object.fromEntries(S.modes.values.map(v => [String(v), { name: modeName(v), seconds: r(S.modes.stat[v].tot), segments: S.modes.stat[v].n }])) : null,
    quality: S.quality ? S.quality.summary : null,
    redundancy: typeof redRecord === 'function' ? redRecord() : null,
    ...(typeof vbRecord === 'function' && vbRecord() ? { dataValidity: vbRecord() } : {}),
    ...(typeof excRecord === 'function' && excRecord() ? { exceedances: excRecord() } : {}),
    ...(typeof rtoGaRec === 'function' && S.ev && ((S.ev.RTO || []).length || (S.ev.GA || []).length) ? { rejectGoAround: rtoGaRec() } : {}),
  };
}
function acWindRec(e) {            // 분석 기록: AC 25-7D 구간 바람 (km/h, 10 m) — MATLAB 이 같은 계산을 확인
  const r = x => isFinite(x) ? +(+x).toFixed(4) : null;
  try { const A = acWind(e); return { from: A.W.aName, to: A.W.bName, i0: A.W.a, i1: A.W.b, t0: r(A.ta), t1: r(A.tb), found50ft: A.W.ok, heading: r(A.hd), headSrc: A.headSrc, crossSrc: A.crossSrc,
    head: r(A.head && A.head.mean), cross: r(A.cross && A.cross.mean), gust: r(A.cross && A.cross.gust), maxTail: r(A.head && A.head.min < 0 ? A.head.min : NaN), gustSec: S.cfg.gustSec }; } catch (x) { return null; }
}
function fmtClock(t) { return isFinite(t) ? hms(((t + S.cfg.tOffset) % 86400 + 86400) % 86400) : null; }
/* 항목 열의 값 바꾸기: 열 분해능 · ICD LSB·오프셋 (원시 → 공학값) → 단위 칸 단위 → 기준 단위. 이중 계통 #2 열도 그 열의 분해능으로 (v0.44.2) */
function fieldConv(fd, r) {
  let cv = fd.qty && S.umap[fd.key] ? UNITS[fd.qty].list[S.umap[fd.key]] : null, from = S.umap[fd.key];
  const sc = typeof colScale === 'function' ? colScale(r) : null;
  if (sc) { const c = cv || [1, 0]; cv = [sc[0] * c[0], sc[1] * c[0] + c[1]]; from = `${scaleTxt(r, sc)}${S.umap[fd.key] ? ' ' + S.umap[fd.key] : ''}`; }
  return cv && (cv[0] !== 1 || cv[1] !== 0) ? { k: cv, from } : null;
}
function analysisRecord() {
  const prof = currentProfile(loadLS('fta.profileCur', '') || '(저장 안 한 설정)');
  return {
    type: 'flight-test-analysis-record', appVersion: APP_VERSION, created: new Date().toISOString(),
    files: S.files.map(F => ({ name: F.name, size: F.blob.size, lastModified: F.blob.lastModified ? new Date(F.blob.lastModified).toISOString() : null,
      sha256: F.sha256 || null, rows: F.rowCount, timeColumn: F.tcol, timeOffset: F.toff || 0, dayShift: F.dayShift || 0, timeAlign: F.tshift && Object.keys(F.tshift).length ? Object.fromEntries(Object.entries(F.tshift).map(([ci, x]) => [F.headers[ci], x])) : undefined, group: groupName(F), used: !!F.range, source: F.src || undefined })),
    profile: prof, results: resultsSummary(), marks: S.marks, testInfo: testInfo(), verdict: verdictRows().map(r => ({ ev: r.ev, item: r.item, value: r.val, u95: r.U, unit: r.unit, limit: r.lim, verdict: VD_ST[r.st][0] })),
    criteria: critRec(), traces: eventTraces(), validation: valRecord(),
    corr: [...S.ev.TO, ...S.ev.LD].map(correctEvent).map(r => ({ type: r.e.type, k: r.e.k, S0: +r.S0.toFixed(2), Sc: +r.Sc.toFixed(2), Vw: +r.Vw.toFixed(2), kWind: r.kWind, kSlope: r.kSlope, kRho: r.kRho, kWt: r.kWt, wT: isFinite(r.wT) ? +(+r.wT).toFixed(1) : null })),
    steady: TOOL.steady ? TOOL.steady.rows.map(r => ({ t0: r.t0, t1: r.t1, mode: r.mode, mean: Object.fromEntries(TOOL.steady.out.map((k, j) => [k, r.st[j].mean])) })) : null,
    icd: typeof ICD !== 'undefined' && ICD.dict ? { files: ICD.dict.files, params: ICD.dict.list.length, made: ICD.dict.made, scale: !!S.cfg.icdScale } : null,
    columnRes: typeof resTab === 'function' ? (() => { const used = new Set(Object.keys(S.sig).map(k => S.sig[k] && S.sig[k].col)); const o = {}; for (const [h, k] of Object.entries(resTab())) if ([...used].some(c => c && c.includes(`: ${h} (분해능×`))) o[h] = k; return o; })() : {},
  };
}
const CMP_SKIP = ['enc', 'cfgVer', 'modeTable', 'sysTable', 'figPt', 'legendPos', 'yZero', 'rwyAuto', 'timeDisp', 'mapBg', 'mapOpacity', 'rwyWidth', 'tileUrl', 'tileAttr', 'airspaces', 'theme',
  'maKeys', 'maSettle', 'holdAlt', 'holdSpd', 'holdAng', 'tdBoxAlong', 'tdBoxCross', 'linkGap', 'gcsLat', 'gcsLon', 'accToRoll', 'accLdRoll', 'accCross', 'accBounce', 'accXwind', 'accRule',
  'critSet', 'acEng', 'acMtow', 'acMlw', 'acWingS', 'acVs0', 'acVs1', 'acVmc', 'acVref', 'acDh', 'acBaseW', 'sinkUsar', 'vrPitch', 'apprWin'];     // 모드 분석·분산·끊김 화면 설정 (기록 결과에 안 들어감)
/* 기록과 지금 결과 비교 (같은 버전·같은 파일·같은 설정이면 모두 같아야 함) */
function compareRecord(rec) {
  const rows = [], cur = analysisRecord();
  for (const rf of rec.files) {
    const F = S.files.find(x => x.name === rf.name);
    if (!F) { rows.push(['파일', rf.name, '없음', '열리지 않음', false]); continue; }
    const same = rf.sha256 && F.sha256 ? rf.sha256 === F.sha256 : rf.size === F.blob.size;
    rows.push(['파일', rf.name, rf.sha256 ? rf.sha256.slice(0, 16) + '…' : rf.size + ' B', F.sha256 ? F.sha256.slice(0, 16) + '…' : F.blob.size + ' B', same]);
  }
  if (rec.appVersion !== APP_VERSION) rows.push(['버전', '프로그램', rec.appVersion, APP_VERSION, false]);
  // 설정 차이 (원인 찾기용)
  const rc = (rec.profile && rec.profile.cfg) || {}, cc = cur.profile.cfg;
  for (const k of new Set([...Object.keys(rc), ...Object.keys(cc)])) {
    if (CMP_SKIP.includes(k)) continue;     // 결과에 영향 없는 표시용 설정
    if (rc[k] === undefined && JSON.stringify(cc[k]) === JSON.stringify(DEF_CFG[k])) continue;     // 예전 기록에 없던 설정이 기본값이면 같음
    const x = JSON.stringify(rc[k]), y = JSON.stringify(cc[k]);
    if (x !== y) rows.push(['설정', k, x ?? '-', y ?? '-', false]);
  }
  const flat = (o, pre = '', out = {}) => { if (o && typeof o === 'object') { for (const [k, v] of Object.entries(o)) flat(v, pre ? pre + '.' + k : k, out); } else out[pre] = o; return out; };
  const old = Object.assign({}, rec.results);
  if (old.modes && Object.values(old.modes).some(o => o && o.value !== undefined))     // 0.24 이전: 이름이 열쇠
    old.modes = Object.fromEntries(Object.values(old.modes).map(o => [String(o.value), { name: modeName(o.value), seconds: o.seconds, segments: o.segments }]));
  const a = flat(old), b = flat(cur.results);
  let diff = 0, n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k.startsWith('quality')) continue;
    n++;
    const x = a[k], y = b[k];
    if (x === undefined && /(rollEnded|\.rollU|\.tU|\.sinkU)$|\.dynamics\./.test(k)) { n--; continue; }     // 0.17·0.20·0.52 이후에 생긴 항목은 예전 기록에 없음
    const eqv = x === y || (typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) <= (Math.abs(x) > 1e5 ? 1e-3 : 1e-6 * Math.max(1, Math.abs(x))));
    if (!eqv) { diff++; if (diff <= 30) rows.push(['결과', k, String(x), String(y), false]); }
  }
  const ok = rows.every(r => r[4]) && diff === 0;
  return { ok, n, diff, rows, recCreated: rec.created };
}

/* ---------- 분석 실행 ---------- */
async function runAnalysis() {
  if (S.busy) return;
  if (!S._uFixing) uxRun();
  S.posFill = null;                       // 속도 단위 확인 등은 원본 위치로
  for (const d of $$('.plot')) { d._labels = []; d._frozen = null; d._cur = { pts: [] }; }      // 이전 자료의 값 표시·커서·고정 범위
  S.busy = true; $('#btnApply').disabled = true;
  const t0 = performance.now();
  try {
    if (!S._uFixing) S.unitNote = '';
    const prevHeader = S.cfg.headerRow, prevSkip = S.cfg.skipRows, prevUnit = S.cfg.tUnit;
    readMapping();
    cfgFromUI();
    if (prevHeader !== S.cfg.headerRow || prevSkip !== S.cfg.skipRows) { await Promise.all(S.files.map(parseFile)); guessMapping(); renderMapping(); readMapping(); }
    if (prevUnit !== S.cfg.tUnit) for (const F of S.files) F.cache = {};
    if (!S.files.length) throw new Error('CSV 파일을 여세요.');
    const timeIdx = (u, tref) => {
      const t = unref(tref);
      if (t && t.fi === u.fi) return t.ci;
      const ci = autoTime(u.F, u.ci);
      if (ci < 0) throw new Error(`"${u.F.name}" 파일의 기본 시간 열을 지정하세요.`);
      return ci;
    };
    // 읽을 열 계획
    const plan = [];
    for (const fd of FIELDS) {
      const u = unref(S.map[fd.key]); if (!u) continue;
      plan.push({ key: fd.key, F: u.F, ci: u.ci, tci: timeIdx(u, S.tmap[fd.key]), kind: fd.kind, label: fd.label, unit: fd.unit, conv: fieldConv(fd, S.map[fd.key]) });
    }
    for (const r of S.extras) {
      const u = unref(r); if (!u || Object.values(S.map).includes(r)) continue;
      const ie = typeof icdFind === 'function' ? icdFind(u.h) : null, sc = typeof colScale === 'function' ? colScale(r) : null;
      const lab = u.h + (ie && ie.d ? ` · ${ie.d.length > 24 ? ie.d.slice(0, 23) + '…' : ie.d}` : '');
      plan.push({ key: 'x:' + r, F: u.F, ci: u.ci, tci: timeIdx(u, ''), kind: ie && ie.e ? 'disc' : 'cont', label: S.files.length > 1 ? `${lab} (${u.F.name})` : lab, unit: ie && ie.u ? ie.u : '',
        conv: sc ? { k: sc, from: scaleTxt(r, sc) } : null });
    }
    if (typeof redPlan === 'function') redPlan(plan, timeIdx);      // 이중 계통: 짝 열 · 선택 신호 (redund.js)
    if (typeof vbPlan === 'function') vbPlan(plan, timeIdx);        // 유효 비트 열 (validity.js)
    // 한 파일(묶음) 안에서 시간 열을 여러 개 쓰면, 기본 시간 열(없으면 가장 많이 쓴 열)과의 관계도 읽음
    const ttPlan = [];
    for (const F of S.files.filter(isRep)) {
      const used = plan.filter(p => p.F === F).map(p => p.tci), tcs = [...new Set(used)];
      if (tcs.length < 2) continue;
      const def = F.headers.indexOf(F.tcol), cnt = tc => used.filter(x => x === tc).length;
      const refTc = tcs.includes(def) ? def : tcs.reduce((a, b) => cnt(b) > cnt(a) ? b : a);
      for (const tc of tcs) if (tc !== refTc) ttPlan.push({ F, ci: tc, tci: refTc, kind: 'tt' });
    }
    // 파일마다 필요한 열만 한 번에 읽기 (이미 읽은 열은 재사용)
    for (const [fi, F] of S.files.entries()) {
      const mine = [...plan, ...ttPlan].filter(p => members(p.F).includes(F));
      const keep = new Set(mine.map(p => pairKey(p.ci, p.tci, p.kind)));
      for (const k of Object.keys(F.cache)) if (!keep.has(k)) delete F.cache[k];
      const need = [...new Map(mine.filter(p => !F.cache[pairKey(p.ci, p.tci, p.kind)])
        .map(p => [pairKey(p.ci, p.tci, p.kind), { key: pairKey(p.ci, p.tci, p.kind), ci: p.ci, tci: p.tci, disc: p.kind === 'disc', tt: p.kind === 'tt' }])).values()];
      if (need.length) await extractPairs(F, need, x => msg(`읽는 중 (${fi + 1}/${S.files.length}) ${F.name} · ${fmtSize(F.blob.size)} · ${Math.round(x * 100)}%`));
    }
    msg('계산 중…'); await new Promise(r => { setTimeout(r, 0); });
    // 밤샘 시험: 시각(HH:MM:SS)만 있는 파일끼리 자정 전후로 하루 어긋난 것을 맞춤 (기준 = 파일 시작시각의 중앙값)
    const starts = [], alignNotes = [];
    for (const F of S.files) {
      const nt = alignTimeCols(F, ttPlan.filter(p => members(p.F).includes(F)));
      if (nt.length) alignNotes.push(`${F.name}: ${nt.join(', ')}`);
      F.dayShift = 0; F.dayBase = 0; F._st = Infinity;
      for (const [key, c] of Object.entries(F.cache)) { const [, tc, kd] = key.split('|'); if (kd !== '2' && c.t.length) { const sh = tShift(F, +tc); F._st = Math.min(F._st, c.t[0] * sh.k + sh.off + (F.toff || 0)); } }
      if (isFinite(F._st)) starts.push(F._st);
    }
    let dayNote = alignNotes.length ? ` · 시간 열 맞춤: ${alignNotes.join(' / ')}` : '';
    if (S.cfg.dayAlign && starts.length) {      // 날짜가 든 시간(유닉스 초·GPS 누적 초·GPS 주 초)도 하루 단위로 맞춤
      // 파일 시작 시각을 24시간 원 위에 놓고, 가장 큰 빈 구간 바로 뒤의 파일을 하루의 시작으로 봄
      // (예: 20:00 시작 파일과 다음 날 09:00 시작 파일 → 09:00 파일을 +1일)
      const moved = [], fs = S.files.filter(F => isFinite(F._st)).map(F => ({ F, tod: ((F._st % 86400) + 86400) % 86400 })).sort((x, y) => x.tod - y.tod);
      const gapsC = fs.map((x, i) => ({ g: (i + 1 < fs.length ? fs[i + 1].tod : fs[0].tod + 86400) - x.tod, next: (i + 1) % fs.length })).sort((x, y) => y.g - x.g);
      let anchor = fs[gapsC[0].next], byOrder = false, bigDay = false;
      if (fs.length > 1 && gapsC[1] && gapsC[0].g < 2 * gapsC[1].g) { anchor = fs.find(x => x.F === S.files.find(F => isFinite(F._st))); byOrder = true; }   // 애매하면 파일 순서
      for (const { F } of fs) {
        const rel = (((F._st - anchor.F._st) % 86400) + 86400) % 86400, k = Math.round((anchor.F._st + rel - F._st) / 86400);
        if (k) { F.dayShift = k * 86400; moved.push(`${F.name} ${k > 0 ? '+' : ''}${k}일`); if (Math.abs(k) > 1) bigDay = true; }
      }
      if (moved.length) dayNote += ` · ${bigDay ? '날짜 맞춤(자정 넘김·GPS 주 초·날짜가 든 시간)' : '자정 넘김 맞춤'}: ${moved.join(', ')}${byOrder ? ' (시각만으로는 순서가 애매해 파일 순서로 맞춤 — 확인하세요)' : ''}`;
    }
    { // 날짜가 든 시간 → 첫 자료 날 0시 기준 시각 (화면·보고서는 시각으로 보이므로 결과는 같음)
      let s0 = Infinity; for (const F of S.files) if (isFinite(F._st)) s0 = Math.min(s0, F._st + F.dayShift);
      const base = isFinite(s0) && (s0 >= 86400 || s0 < 0) ? Math.floor(s0 / 86400) * 86400 : 0;
      if (base) { for (const F of S.files) F.dayBase = -base; if (base >= 30 * 86400) dayNote += ' · 날짜가 든 시간은 그날 0시 기준 시각으로 바꿈'; }
    }
    for (const F of S.files) F.range = null;
    S.sig = {};
    for (const p of plan) S.sig[p.key] = buildSignal(members(p.F), p.ci, p.tci, p.kind, p.label, p.unit, p.key, p.conv);
    S.emptySig = []; for (const [k, s] of Object.entries(S.sig)) if (!s.n) { S.emptySig.push(s.label + ' (' + s.col + ')'); delete S.sig[k]; }
    if (typeof applyValidity === 'function') applyValidity();       // 무효·값 고정 샘플 빼기 → 이중 계통 자동 모드는 그동안 #2
    if (typeof applyRedundancy === 'function') applyRedundancy();
    for (const [k, s] of Object.entries(S.sig)) if (!s.n) { S.emptySig.push(`${s.label} (${s.col}) — 유효 비트·값 고정으로 모두 뺌`); delete S.sig[k]; }
    if (!S.sig.gs && S.sig.gs_n && S.sig.gs_e) {           // STANAG 등: 북·동 성분으로 GS 합성
      const N = S.sig.gs_n, E = S.sig.gs_e;
      const v = Float64Array.from(N.t, (t, i) => Math.hypot(N.v[i], sigAt('gs_e', t)));
      S.sig.gs = Object.assign({}, N, { v, label: 'Ground Speed (북·동 성분 합성)', col: `√(${N.col}² + ${E.col}²)`, missT: 0, back: 0, dup: 0 });
    }
    { const fx = S._uFixing ? null : speedUnitFix();
      const nm = fx && fx.keys.map(k => unref(S.map[k])?.h || k).join('·');
      if (fx && fx.to) {             // 단위를 바꿔 처음부터 다시 읽음 (한 번만)
        for (const k of fx.keys) { S.umap[k] = fx.to; S.uDef[k] = fx.to; }
        S.unitNote = `속도 단위 자동: ${nm} 열 이름에 단위가 없어 ${fx.from} 로 읽었더니 위경도 이동 속도와 ${f(fx.r, 2)}배 달라 ${fx.to} 로 바꿨습니다(열 지정 표에서 변경 가능)`;
        renderMapping(); S.busy = false; S._uFixing = true;
        try { await runAnalysis(); } finally { S._uFixing = false; }
        return;
      }
      if (fx) S.unitNote = `⚠ ${nm} 속도가 위경도 이동 속도와 ${f(fx.r, 2)}배 다릅니다. 열 지정 표에서 단위를 확인하세요`;
    }
    const um = unref(S.map.mode);
    S.modeEnum = !!(um && stanagMatch(um.h) && stanagMatch(um.h).e[2] === 'mode');
    if (!Object.keys(S.sig).length) throw new Error('값을 읽은 신호가 없습니다. 열 지정·시간 형식을 확인하세요.');
    // 묶음별 시간 범위 · 겹침 확인 (시각 기준이 다르면 겹치지 않음)
    const used = S.files.filter(isRep).map(F => { const rs = members(F).map(m => m.range).filter(Boolean); return rs.length ? { F, r: [Math.min(...rs.map(x => x[0])), Math.max(...rs.map(x => x[1]))] } : null; }).filter(Boolean);
    const noOv = used.filter(a => used.some(b => b !== a && (a.r[1] < b.r[0] || b.r[1] < a.r[0]))).map(a => ({ name: groupName(a.F) }));
    buildGrid();
    if (typeof raGridMask === 'function') raGridMask();       // 레이더 고도 측정 상한 넘은 구간은 공통 시간축에서도 비움 (v0.49)
    computeDerived();
    computeEvents();
    TOOL.steady = TOOL.track = null;
    computeModes();
    computeQuality();
    if (!S.tsSel) S.tsSel = TS_TEMPLATES['기본'].sel.filter(k => S.sig[k]);
    S.tsSel = S.tsSel.filter(k => S.sig[k]);
    if (!S.tsSel.length) S.tsSel = Object.keys(S.sig).slice(0, 4);
    S.tsModeSel = S.modes ? S.modes.values.slice() : null;
    S.tsRange = null;
    renderMapping();
    for (const b of $$('#tabs button')) b.disabled = false;
    for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode', '#btnMlSend', '#btnMlCopy']) $(id).disabled = false;
    $('#btnExpMode').disabled = !S.modes;
    const n = S.ev.TO.length, l = S.ev.LD.length, dur = S.grid.t[S.grid.N - 1] - S.grid.t[0];
    msg(`분석 완료 (${f((performance.now() - t0) / 1000, 1)}초): 자료 ${fmtDur(dur)}, 신호 ${Object.keys(S.sig).length}개, 공통 시간축 ${S.grid.hz} Hz × ${S.grid.N.toLocaleString()}점, 이륙 ${n}회 · 접지 ${l}회 (판정: ${S.ev.wowSrc})`
      + (WHEELS.some(([k]) => S.sig[k]) ? '' : ' — WOW 열이 없어 지상/공중 구분이 부정확할 수 있습니다.')
      + (S.ev.rwys.length ? `, 활주로 ${S.ev.rwys.map(G => G.label).join(', ')}` : '') + dayNote + (S.unitNote ? ' · ' + S.unitNote : '') + (S.posFill ? ` · 성긴 위경도 ${S.posFill.dr + S.posFill.hermite}구간을 ${S.posFill.dr ? '속도 적분으로' : '곡선으로'} 채움` : '')
      + (S.files.some(F => F.range && F.toff) ? ` · 시각 보정: ${S.files.filter(F => F.range && F.toff).map(F => `${F.name} ${F.toff > 0 ? '+' : ''}${F.toff} s${F.toffMem ? '(기억된 값)' : ''}`).join(', ')}` : ''), 'ok');
    if (S.quality.summary.warn || S.quality.summary.caution) msg($('#msg').textContent + ` · 데이터 품질: 경고 ${S.quality.summary.warn} · 주의 ${S.quality.summary.caution} (7번 탭)`, S.quality.summary.warn ? 'err' : 'ok');
    const miss = Object.values(S.sig).filter(s => s.missT > 0.05 * (s.n + s.missT));
    if (miss.length) msg($('#msg').textContent + ` ⚠ 값은 있는데 시간 칸이 비어 빠진 샘플이 많은 항목: ${miss.map(s => `${s.label}(${Math.round(100 * s.missT / (s.n + s.missT))}%)`).join(', ')} → 그 항목의 시간 열을 확인하세요.`, 'err');
    if (noOv.length) msg($('#msg').textContent + ` ⚠ 시간이 서로 겹치지 않는 파일이 있습니다(${noOv.map(F => F.name).join(', ')}). 파일별 시간 열·시각 보정을 확인하세요.`, 'err');
    if (S.pendingRecord) {
      S.repro = compareRecord(S.pendingRecord); S.pendingRecord = null;
      msg($('#msg').textContent + (S.repro.ok ? ` ✔ 재현 확인: 분석 기록(${S.repro.recCreated.slice(0, 16).replace('T', ' ')})과 결과 ${S.repro.n}개 항목이 모두 같습니다.` : ` ✖ 재현 확인: 분석 기록과 다른 점 ${S.repro.rows.filter(r => !r[4]).length}개 → 7번 탭에서 확인하세요.`), S.repro.ok ? 'ok' : 'err');
    }
    $('#btnRecSave').disabled = false; $('#btnReport').disabled = false; $('#btnDeck').disabled = false;
    S.view = null; S.curT = NaN; $('#timeline').classList.add('on'); $('#tlNow').textContent = '그래프나 타임라인에 마우스를 올리면 그 시각의 값이 여기 나옵니다.';
    S._reported = false; S._seenRes = false; showTab('ov'); setView(null, 'init'); requestAnimationFrame(drawTimeline);     // 개요는 showTab 에서 한 번만 그림
  } catch (e) {
    console.error(e);
    msg('오류: ' + (e && e.name === 'RangeError' ? '메모리가 부족합니다. 추가 신호를 줄이거나 공통 시간축 주기를 낮춰 보세요. (' + e.message + ')' : e.message), 'err');
  } finally {
    S.busy = false; $('#btnApply').disabled = $('#btnRun').disabled = !S.files.length;
  }
}
/* ---------- 그래프 공통 ---------- */
/* 시간 표시: elapsed = 경과 초, hms = 경과 시:분:초, clock = 시각 */
/* Plotly 날짜 축은 숫자(ms)를 브라우저 지역 시간으로 보여 줌 → 시간대(예: 한국 +9 h) 만큼 미리 빼서 넣어야 화면 시각이 fmtT 와 같음 (v0.32)
   또 1970-01-01 근처의 작은 수(0~9999 ms)는 Plotly 가 '연도'로 읽으므로 2000-01-01 을 기준 날짜로 둠 (눈금은 시:분:초만 보임) */
const TX0 = Date.UTC(2000, 0, 1);
let tzH = NaN, tzOff = 0;     // 시간대 차는 한 시간 단위로 기억 (점마다 Date 를 만들지 않게)
const tzMs = ms => { const v = TX0 + ms, h = Math.floor(v / 3600000); if (h !== tzH) { tzH = h; tzOff = new Date(v).getTimezoneOffset() * 60000; } return v + tzOff; };
const tx = t => (S.cfg.timeDisp === 'clock' ? tzMs((t + S.cfg.tOffset) * 1000) : S.cfg.timeDisp === 'hms' ? tzMs((t - S.t0) * 1000) : t - S.t0);
/* 그림에 지금 보이는 시간 구간 (확대한 상태면 그 구간, 아니면 null) */
function shownRange(div) { const sp = div && div._sp; if (!sp || !div._fullLayout) return null; const r = div._fullLayout.xaxis.range.map(fromTx).sort((a, b) => a - b);
  return isFinite(r[0]) && isFinite(r[1]) && (r[0] > sp.tAll[0] + 1e-6 || r[1] < sp.tAll[1] - 1e-6) ? r : null; }
function fromTx(x) {
  if (S.cfg.timeDisp === 'elapsed') return +x + S.t0;
  let ms = typeof x === 'number' ? x - new Date(x).getTimezoneOffset() * 60000 - TX0 : x;
  if (typeof x !== 'number') { let s = String(x).replace(' ', 'T'); if (s.length <= 10) s += 'T00:00:00'; ms = Date.parse(s + 'Z') - TX0; }
  return S.cfg.timeDisp === 'clock' ? ms / 1000 - S.cfg.tOffset : ms / 1000 + S.t0;
}
function hms(x, d = 2) {
  if (!isFinite(x)) return '-';
  const neg = x < 0; x = Math.abs(x);
  const h = Math.floor(x / 3600), mi = Math.floor(x % 3600 / 60), s = x % 60;
  return `${neg ? '-' : ''}${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${s.toFixed(d).padStart(d ? 3 + d : 2, '0')}`;
}
function fmtT(t) {
  if (!isFinite(t)) return '-';
  if (S.cfg.timeDisp === 'clock') return hms(((t + S.cfg.tOffset) % 86400 + 86400) % 86400);
  if (S.cfg.timeDisp === 'hms') return '+' + hms(t - S.t0);
  return f(t - S.t0, 2) + ' s';
}
function timeAxis(range) {
  const a = S.cfg.timeDisp === 'elapsed'
    ? { type: 'linear', title: { text: '경과시간 (s)' }, hoverformat: '.2f' }
    : { type: 'date', tickformat: '%H:%M:%S', hoverformat: '%H:%M:%S.%L', title: { text: S.cfg.timeDisp === 'clock' ? '시각' : '경과시간 (시:분:초)' } };
  if (range) a.range = range.map(tx);
  return a;
}
function lowerBound(T, x) { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < x) lo = m + 1; else hi = m; } return lo; }
function modeAtTimes(T) {        // 각 시각의 조종방식(직전값)
  const ms = S.sig.mode, out = new Float64Array(T.length).fill(NaN);
  if (!ms) return out;
  let j = 0;
  for (let i = 0; i < T.length; i++) {
    if (T[i] < ms.t[0]) continue;
    while (j < ms.n - 1 && ms.t[j + 1] <= T[i]) j++;
    out[i] = ms.v[j];
  }
  return out;
}
function sigSeries(key, src, range) {
  const s = S.sig[key];
  let T, Y;
  if (src === 'grid') { T = S.grid.t; Y = S.grid.v[key]; } else { T = s.t; Y = s.v; }
  if (range) { const a = Math.max(0, lowerBound(T, range[0]) - 1), b = Math.min(T.length, lowerBound(T, range[1]) + 1); T = T.subarray(a, b); Y = Y.subarray(a, b); }
  return { key, name: s.label, unit: s.unit, T, Y, disc: s.kind === 'disc', gap: src === 'grid' ? Infinity : Math.max(5 * (s.mdt || 0), 0.5) };
}
/* 긴 자료: 화면에 보이는 구간을 구간별 최소·최대값으로 줄여 그림 (확대하면 원본 해상도로 다시 그림) */
const MAXPTS = 5000;
/* 2D 그림은 WebGL(scattergl) 을 쓰지 않음 (v0.28): 브라우저가 한 번에 쓸 수 있는 WebGL 판은 16개 안팎이라, 휠 확대·다시 그리기를 거듭하면
 * 오래된 판이 버려져 선만 사라지고 축·점선·활주로만 남았음. 대신 그리는 점 수를 줄임(화면 폭보다 훨씬 많아 모양은 같음) */
const PATH_PTS = 8000, XY_PTS = 8000;
function decim(T, Y, a, b, gap = Infinity) {
  const n = b - a, X = [], V = [], R = [];
  if (n <= MAXPTS * 2) {
    for (let i = a; i < b; i++) {
      if (i > a && T[i] - T[i - 1] > gap) { const m = (T[i] + T[i - 1]) / 2; X.push(tx(m)); V.push(NaN); R.push(m); }   // 자료 끊김은 선을 끊음
      X.push(tx(T[i])); V.push(Y[i]); R.push(T[i]);
    }
    return [X, V, false, R];
  }
  const step = n / MAXPTS;
  for (let k = 0; k < MAXPTS; k++) {
    const s = a + Math.floor(k * step), e = Math.min(b, a + Math.floor((k + 1) * step));
    let mi = -1, ma = -1;
    for (let i = s; i < e; i++) { const y = Y[i]; if (Number.isNaN(y)) continue; if (mi < 0 || y < Y[mi]) mi = i; if (ma < 0 || y > Y[ma]) ma = i; }
    if (mi < 0) { X.push(tx(T[s])); V.push(NaN); R.push(T[s]); continue; }
    for (const i of mi < ma ? [mi, ma] : mi > ma ? [ma, mi] : [mi]) { X.push(tx(T[i])); V.push(Y[i]); R.push(T[i]); }
  }
  return [X, V, true, R];
}
function eventMarks(only) {
  const out = [];
  const add = (p, label, color) => { if (p) out.push({ t: p.t, label, color }); };
  for (const e of (only ? [only] : S.ev.TO)) if (e.type === 'to') { add(e.pts.R, `이륙시작${e.k}`, '#34c759'); add(e.pts.L, `이륙${e.k}`, '#ff9500'); add(e.pts.C, `이륙완료${e.k}`, '#ffcc00'); }
  for (const e of (only ? [only] : S.ev.LD)) if (e.type === 'ld') { add(e.pts.A, `접근${e.k}`, '#af52de'); add(e.pts.D, `접지${e.k}`, '#ff3b30'); add(e.pts.E, `활주끝${e.k}`, '#8e8e93'); }
  if (!only) for (const m of S.marks) out.push({ t: m.t, label: m.name, color: '#5e5ce6' });
  if (only) for (const [k, nm] of WHEELS) if (only.wh[k] && Math.abs(only.wh[k].t - (only.type === 'to' ? only.pts.L : only.pts.D).t) > 0.05) add(only.wh[k], nm, '#8e8e93');
  return out;
}
/* 그래프 자리에 안내문 표시 / 제거 (Plotly 상태를 깨지 않도록 purge 후) */
function note(div, t) { Plotly.purge(div); div._spBound = div._lbBound = false; div.innerHTML = t ? `<p class="muted">${esc(t)}</p>` : ''; div.dataset.note = '1'; }
function clearNote(div) { if (div.dataset.note) { div.innerHTML = ''; delete div.dataset.note; } }
/* ===== 시간 그래프: 시간 = 가로축(아래, 위 보조 눈금 선택), 칸마다 왼쪽·오른쪽 세로축 여러 개 ===== */
// 흰 바탕·검은 바탕 모두에서 잘 보이는 색만 (v0.27: 연한 하늘색·노랑 → 청록·황토로), 이웃한 색은 색상이 멀게
// v0.47 그래프 선 색 (dataviz 색 검사 통과: 밝기 · 채도 · 이웃 색약 구분 ΔE ≥ 9 · 정상 시각 ΔE ≥ 15 · 바탕 대비 3:1)
// 파랑 → 초록 → 보라 → 빨강 → 청록 → 갈색 → 분홍 → 주황. 다크는 같은 색상각을 다크 바탕(#262628)에 맞춘 밝기로 — 같은 신호는 같은 색 계열
const SERIES_COLORS = { light: ['#0a64d6', '#1e8e3e', '#8944ab', '#d70015', '#00879e', '#9a6b1c', '#c2367a', '#e06f00'],
  dark: ['#3f93f7', '#3db355', '#af64e0', '#ed413b', '#25aabe', '#bc863e', '#e24d87', '#e57c20'] };
const seriesPal = () => SERIES_COLORS[isDark() ? 'dark' : 'light'];
const AX_LIST = ['L1', 'L2', 'L3', 'R1', 'R2', 'R3'], AX_NAME = { L1: '좌1', L2: '좌2', L3: '좌3', R1: '우1', R2: '우2', R3: '우3' };
const DEFAULT_PANEL = { alt_msl: 1, alt_wgs: 1, eas: 1, cas: 1, tas: 1, gs: 1, gs_n: 1, gs_e: 1, radalt: 1, vs: 2, aoa: 3, aos: 3, pitch: 3, roll: 3, hdg: 4, nz: 4,
  wow_n: 5, wow_l: 5, wow_r: 5, brake: 5, mode: 6, sysmode: 6, mach: 7, oat: 7, rpm: 8, trq: 8, thr: 8, elev: 9, ail: 9, rud: 9, lat: 10, lon: 10, time2: 11 };
const DEFAULT_AXIS = { alt_msl: 'L1', alt_wgs: 'L1', eas: 'R1', cas: 'R1', tas: 'R1', gs: 'R1', gs_n: 'R1', gs_e: 'R1', radalt: 'L1', vs: 'R1', aoa: 'L1', aos: 'L1', pitch: 'R1', roll: 'R1',
  hdg: 'L1', nz: 'R1', wow_n: 'L1', wow_l: 'L1', wow_r: 'L1', brake: 'R1', mode: 'L1', sysmode: 'R1', mach: 'L1', oat: 'R1', rpm: 'L1', trq: 'R1', thr: 'R2', elev: 'L1', ail: 'L1', rud: 'L1', lat: 'L1', lon: 'R1', time2: 'L1' };
/* 이착륙 탭 시간 그래프 기본 배치: 키 → [칸, 축] (6 칸 = 시단 거리·편차, 따로 붙음) */
const EVT_LAYOUT = { gs: [1, 'L1'], eas: [1, 'L1'], radalt: [2, 'L1'], alt_msl: [2, 'L1'], vs: [2, 'R1'], pitch: [3, 'L1'], aoa: [3, 'R1'], wow_n: [4, 'L1'], wow_l: [4, 'L1'], wow_r: [4, 'L1'], brake: [4, 'R1'], mode: [5, 'L1'] };
/* 보기 템플릿: 신호·칸·축을 한 번에 */
const TS_TEMPLATES = {
  '기본': { sel: ['alt_msl', 'eas', 'gs', 'radalt', 'vs', 'aoa', 'aos', 'pitch', 'roll', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode', 'sysmode'], panels: {}, axes: {} },
  '이착륙': { sel: ['gs', 'eas', 'radalt', 'alt_msl', 'vs', 'pitch', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'],
    panels: { gs: 1, eas: 1, radalt: 2, alt_msl: 2, vs: 2, pitch: 3, wow_n: 4, wow_l: 4, wow_r: 4, brake: 4, mode: 5 },
    axes: { gs: 'L1', eas: 'L1', radalt: 'L1', alt_msl: 'L1', vs: 'R1', pitch: 'L1', wow_n: 'L1', wow_l: 'L1', wow_r: 'L1', brake: 'R1', mode: 'L1' } },
  '자세·공력': { sel: ['eas', 'alt_msl', 'aoa', 'aos', 'pitch', 'roll', 'hdg', 'nz', 'mode'],
    panels: { alt_msl: 1, eas: 1, aoa: 2, aos: 2, pitch: 3, roll: 3, hdg: 4, nz: 4, mode: 5 },
    axes: { alt_msl: 'L1', eas: 'R1', aoa: 'L1', aos: 'R1', pitch: 'L1', roll: 'R1', hdg: 'L1', nz: 'R1', mode: 'L1' } },
  '엔진·조종면': { sel: ['rpm', 'trq', 'thr', 'eas', 'elev', 'ail', 'rud', 'mode'],
    panels: { rpm: 1, trq: 1, thr: 2, eas: 2, elev: 3, ail: 3, rud: 3, mode: 4 }, axes: { rpm: 'L1', trq: 'R1', thr: 'L1', eas: 'R1', elev: 'L1', ail: 'L1', rud: 'L1', mode: 'L1' } },
};
function panelOf(k) {
  if (S.panels[k]) return S.panels[k];
  if (DEFAULT_PANEL[k]) return DEFAULT_PANEL[k];
  const ex = Object.keys(S.sig).filter(x => x.startsWith('x:'));
  return 20 + Math.max(0, ex.indexOf(k));
}
function axisOf(k) { return S.axes[k] || DEFAULT_AXIS[k] || 'L1'; }
/* 위 가로축(보조 눈금): 아래 시간축과 같은 위치에 다른 표시 */
const XTOP_NAME = { none: '없음', clock: '시각', hms: '경과 (시:분:초)', elapsed: '경과 (초)', dist: '이동 거리 (km, GS 적분)' };
function cumKmAt(t) {
  const g = S.grid;
  if (!S._cumKm) { S._cumKm = cumDist(0, g.N - 1); }
  const i = Math.max(0, Math.min(g.N - 1, Math.round((t - g.t[0]) / g.dt)));
  return S._cumKm[i] / 1000;
}
function sysModeValues() {             // 체계모드 기록값 종류 (그래프 눈금)
  const s = S.sig.sysmode; if (!s) return [];
  if (s._vals) return s._vals;
  const set = new Set(); for (let i = 0; i < s.v.length && set.size < 50; i++) if (isFinite(s.v[i])) set.add(s.v[i]);
  return (s._vals = [...set].sort((a, b) => a - b));
}
function secTicks(r, fmt) {
  const span = r[1] - r[0], steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800];
  const st = steps.find(s => span / s <= 9) || 21600;
  const vals = [], text = [];
  for (let t = Math.ceil(r[0] / st) * st; t <= r[1] + 1e-9; t += st) {
    vals.push(tx(t));
    text.push(fmt === 'clock' ? hms(((t + S.cfg.tOffset) % 86400 + 86400) % 86400, st < 1 ? 1 : 0) : fmt === 'hms' ? '+' + hms(t - S.t0, st < 1 ? 1 : 0)
      : fmt === 'elapsed' ? `${+(t - S.t0).toFixed(st < 1 ? 1 : 0)} s` : `${f(cumKmAt(t), 2)} km`);
  }
  return { tickvals: vals, ticktext: text };
}
function spTraces(series, range, byMode) {
  let reduced = false;
  const data = [];
  for (const s of series) {
    let a = 0, b = s.T.length;
    if (range) { a = Math.max(0, lowerBound(s.T, range[0]) - 1); b = Math.min(s.T.length, lowerBound(s.T, range[1]) + 1); }
    const [X, Y0, red, R] = decim(s.T, s.Y, a, b, s.gap);
    const Y = s.rank ? Array.from(Y0, v => { const i = s.rank.indexOf(v); return i < 0 ? null : i; }) : Y0;
    reduced = reduced || red;
    const base = { type: 'scatter', mode: 'lines', xaxis: 'x', yaxis: s.ax, connectgaps: false, meta: { name: s.name, unit: s.unit, key: s.key } , ...(s.rank ? { text: Array.from(Y, i => i === null ? '' : discLabel(s.key, s.rank[i])), hovertemplate: `${esc(s.name)}: %{text}<extra></extra>` } : {}) };
    if (byMode && S.modes && S.sig.mode && s.key !== 'mode') {
      // 선 색 = 그 시각의 조종방식 (같은 축의 신호는 선 모양으로 구분)
      const md = modeAtTimes(R);
      for (const v of S.modes.values) {
        const xs = [], ys = [];
        let prev = false, any = false;
        for (let k = 0; k < X.length; k++) {
          const inn = md[k] === v;
          if (inn) { if (!prev && k > 0) { xs.push(X[k - 1]); ys.push(Y[k - 1]); } xs.push(X[k]); ys.push(Y[k]); any = true; }
          else if (prev) { xs.push(null); ys.push(null); }
          prev = inn;
        }
        if (any) data.push(Object.assign({}, base, { name: `${s.name} · ${modeName(v)}`, x: xs, y: ys, line: { width: 1.8, color: modeColor(v), dash: s.dash, shape: s.disc ? 'hv' : 'linear' } }));
      }
    } else data.push(Object.assign(base, { name: s.name, x: X, y: Y, line: { width: 1.5, shape: s.disc ? 'hv' : 'linear', color: s.color } }));
  }
  return { data, reduced };
}
/* ---------- 그래프 공통: 그림 저장(PNG·SVG) · 데이터 레이블(점을 누르면 값 표시, 엑셀처럼) ---------- */
const PLOT_NAMES = { tsPlot: 'timeseries', trkPlot: 'track', trk3d: 'track3d', trkProf: 'altitude_profile', xyPlot: 'xy', evtTrk: 'event_map', evtProf: 'event_path_height', evtWind: 'event_wind',
  evtTs: 'event_timeseries', modeGantt: 'mode_timeline' };
S.clickMode = 'label';                 // 'label' = 값 표시, 'cursor' = 커서 A·B (시간 그래프)
const imgName = div => `${base()}_${PLOT_NAMES[div.id] || div.id}`;
function plotConfig(div) {
  return { responsive: true, displaylogo: false, scrollZoom: !div._is3d, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'toImage'],   // 그림 저장은 도구줄(PNG·SVG·발표용, 글자 크기 통일)
    toImageButtonOptions: { format: 'png', filename: imgName(div), scale: 2 }, edits: { annotationTail: true } };
}
function ensureToolbar(div, cursor = false) {
  if (div._tb) return;
  const tb = document.createElement('div'); tb.className = 'ptool';
  const isMap = ['trkPlot', 'ovMap', 'evtTrk'].includes(div.id);
  tb.innerHTML = `<button class="btn sub" data-copy title="흰 바탕 그림을 클립보드로 — PowerPoint·한글에 바로 붙여넣기">복사</button>` +
    `<select data-pres title="흰 바탕·큰 글자·슬라이드 크기로 저장 (2배 해상도)"><option value="">발표용 PNG…</option>${Object.entries(PRES_SIZES).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select>` +
    `<button class="btn sub" data-img="png" title="화면 그대로 고해상도 그림(2배), 글자는 설정한 크기 하나로">PNG</button><button class="btn sub" data-img="svg" title="확대해도 깨지지 않는 그림(보고서·한글·파워포인트)">SVG</button>` +
    (isMap ? `<button class="btn sub" data-getmap title="지금 보이는 범위의 위성지도를 받아 바탕에 깝니다 (인터넷 또는 내부 지도 서버)">이 범위 지도 받기</button>` : '') +
    `<button class="btn sub" data-lbclear>값 표시 지우기</button>` +
    `<button class="btn sub" data-redraw title="이 탭의 그림을 모두 비우고 처음부터 다시 그립니다 (선이 빠졌거나 그림이 이상할 때)">↻ 다시 그리기</button>` +
    (cursor ? `<span class="cm">그래프 클릭: <label><input type="radio" name="cm_${div.id}" value="label"${S.clickMode === 'label' ? ' checked' : ''}> 값 표시</label> <label><input type="radio" name="cm_${div.id}" value="cursor"${S.clickMode === 'cursor' ? ' checked' : ''}> 커서 A·B·C… (여러 점 비교)</label></span>` : '') +
    `<span class="hint" title="점을 누르면 그 값이 옆에 표시됩니다. 같은 점이나 글상자를 다시 누르면 지워지고, 글상자는 끌어서 옮길 수 있습니다.">ⓘ 점을 누르면 값 표시</span>`;
  div.parentNode.insertBefore(tb, div); div._tb = tb;
  tb.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.img) saveFigFile(div, b.dataset.img);
    if (b.dataset.lbclear !== undefined) { div._labels = []; applyLabels(div); }
    if (b.dataset.copy !== undefined) copyPlot(div);
    if (b.dataset.getmap !== undefined) geoFetchMap(div);
    if (b.dataset.redraw !== undefined) redrawTab();
  });
  tb.addEventListener('change', e => { if (e.target.dataset.pres !== undefined && e.target.value) { savePresPlot(div, e.target.value); e.target.value = ''; } });
  tb.addEventListener('change', e => {
    if (!e.target.name || !e.target.name.startsWith('cm_')) return;
    S.clickMode = e.target.value;
    for (const r of $$(`.ptool input[value="${S.clickMode}"]`)) r.checked = true;
    for (const d of ['#tsPlot', '#evtTs'].map(x => $(x))) if (d && d._sp && d.data) plotOp(d, 'hm', () => Plotly.relayout(d, { hovermode: S.clickMode === 'cursor' ? 'x unified' : 'closest' }));
    msg(S.clickMode === 'cursor' ? '그래프를 누를 때마다 커서 A, B, C … 가 더해져 모든 커서 시각의 값과 차이를 표로 봅니다.' : '그래프의 점을 누르면 그 값이 옆에 표시됩니다.', 'ok');
  });
}
/* 기본 표시 글: 시간 그래프(세로 시간축)는 '신호 값 단위 / 시각', 나머지는 마우스를 올렸을 때 글의 앞부분 */
function labelText(div, pt) {
  const tr = pt.data, m = tr.meta || {};
  if (div._sp) {
    const t = fromTx(pt.x), v = m.key && div._sp.series.find(x => x.key === m.key && x.rank) ? seriesAt(div._sp.series.find(x => x.key === m.key), t) : pt.y;
    return `<b>${esc(m.name || tr.name)}</b> ${sigValTxt(m.key, v)}${m.unit ? ' ' + esc(m.unit) : ''}<br>${fmtT(t)}`;
  }
  const tx_ = pt.text || pt.hovertext;
  if ((div.id === 'evtProf' || div.id === 'trkProf') && typeof pt.text === 'string' && pt.text) {   // 측면·고도 프로필: 거리·높이 중심
    const L = pt.text.split('<br>');
    const xy_ = div.id === 'evtProf' ? `시단 거리 <b>${f(pt.x, 1)} m</b> · 높이 <b>${f(pt.y, 1)} m</b>` : `이동 거리 <b>${f(pt.x, 2)} km</b> · 고도 <b>${f(pt.y, 1)} m</b>`;
    return [L[0], xy_, L[3], L[L.length - 1]].filter(Boolean).join('<br>');
  }
  if (typeof tx_ === 'string' && tx_) { const L = tx_.split('<br>'); return L.length > 4 ? [...L.slice(0, 3), L[L.length - 1]].join('<br>') : tx_; }
  const nm = tr.name ? `<b>${esc(tr.name)}</b><br>` : '';
  const fv = v => typeof v === 'number' ? f(v, Math.abs(v) >= 1000 ? 1 : 3) : esc(String(v));
  return div._is3d ? `${nm}${fv(pt.x)}, ${fv(pt.y)}, ${fv(pt.z)}` : `${nm}${fv(pt.x)} / ${fv(pt.y)}`;
}
function addLabel(div, pt) {
  const L = div._labels || (div._labels = []);
  const same = a => a.x === pt.x && a.y === pt.y && (!div._is3d || a.z === pt.z);
  const i = L.findIndex(same);
  if (i >= 0) L.splice(i, 1);           // 같은 점을 다시 누르면 지움
  else {
    const col = (pt.data.line && typeof pt.data.line.color === 'string' && pt.data.line.color) || (pt.data.marker && typeof pt.data.marker.color === 'string' && pt.data.marker.color) || '#1d1d1f';
    const a = { x: pt.x, y: pt.y, text: labelText(div, pt), showarrow: true, arrowhead: 2, arrowsize: 0.8, arrowcolor: col, ax: 45, ay: -35, align: 'left',
      bgcolor: isDark() ? 'rgba(44,44,46,0.95)' : 'rgba(255,255,255,0.94)', bordercolor: col, borderwidth: 1, borderpad: 3, font: { size: 11, color: isDark() ? '#f2f2f7' : '#1d1d1f' }, _lbl: true };
    if (div._is3d) a.z = pt.z; else { a.xref = pt.data.xaxis || 'x'; a.yref = pt.data.yaxis || 'y'; Object.assign(a, placeLabel(div, a, L)); }
    L.push(a);
  }
  applyLabels(div);
}
/* 값 표시 글 상자의 자리 고르기 (v0.33): 점 둘레 16곳 중 ① 그 칸(그림판) 밖으로 나가는 만큼(가장 무겁게) ② 다른 표시 글과 겹치는 만큼
   ③ 상자 안에 들어오는 선의 점 수가 가장 적은 곳 — 화살표는 그 자리에서 점을 가리킴 */
function axOf(div, rf, xy) { const fl = div._fullLayout; return fl && fl[xy + 'axis' + (rf && rf.length > 1 ? rf.slice(1) : '')]; }
function toPx(ax, v) { try { const p = ax.d2p ? ax.d2p(v) : ax.l2p(ax.d2l(v)); return isFinite(p) ? p : NaN; } catch (e) { return NaN; } }
function lblSize(a) { const L = String(a.text).split(/<br\s*\/?>/i); return { w: Math.max(...L.map(x => textW(x, 11))) + 12, h: L.length * 14 + 8 }; }
function lblBox(div, a) {
  const xa = axOf(div, a.xref, 'x'), ya = axOf(div, a.yref, 'y'); if (!xa || !ya) return null;
  const px = toPx(xa, a.x), py = toPx(ya, a.y); if (!isFinite(px) || !isFinite(py)) return null;
  const { w, h } = lblSize(a), cx = px + (a.ax || 0), cy = py + (a.ay || 0);
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}
function placeLabel(div, a, others = []) {
  const xa = axOf(div, a.xref, 'x'), ya = axOf(div, a.yref, 'y'), def = { ax: 45, ay: -35 };
  if (!xa || !ya || !isFinite(xa._length)) return def;
  const px = toPx(xa, a.x), py = toPx(ya, a.y); if (!isFinite(px) || !isFinite(py)) return def;
  const P = [0, 0, xa._length, ya._length], { w, h } = lblSize(a);
  const boxes = others.filter(o => o !== a && o.xref === a.xref && o.yref === a.yref).map(o => lblBox(div, o)).filter(Boolean);
  // 같은 칸의 선 점(칸 하나에 최대 1500점 고르게)
  const pts = [];
  for (const tr of div.data || []) {
    if ((tr.xaxis || 'x') !== a.xref || (tr.yaxis || 'y') !== a.yref || !tr.x || !tr.y || tr.visible === false || tr.visible === 'legendonly') continue;
    const n = tr.x.length, st = Math.max(1, Math.ceil(n / 1500));
    for (let i = 0; i < n; i += st) { const qx = toPx(xa, tr.x[i]), qy = toPx(ya, tr.y[i]); if (isFinite(qx) && isFinite(qy)) pts.push(qx, qy); }
  }
  const ov = (b, c) => Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1]));
  let best = null;
  for (const gap of [16, 44]) for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]]) {
    const dx = sx * (w / 2 + gap) * (sy ? 0.85 : 1), dy = sy * (h / 2 + gap) * (sx ? 0.85 : 1), b = [px + dx - w / 2, py + dy - h / 2, px + dx + w / 2, py + dy + h / 2];
    const out = Math.max(0, P[0] - b[0]) + Math.max(0, b[2] - P[2]) + Math.max(0, P[1] - b[1]) + Math.max(0, b[3] - P[3]);
    let hit = 0; for (let i = 0; i < pts.length; i += 2) if (pts[i] >= b[0] && pts[i] <= b[2] && pts[i + 1] >= b[1] && pts[i + 1] <= b[3]) hit++;
    const lap = boxes.reduce((s2, c) => s2 + ov(b, c), 0);
    const sc = out * 400 + lap * 0.5 + hit * 30 + gap * 0.5 + (sx === 1 && sy === -1 ? 0 : 3);
    if (!best || sc < best.sc) best = { sc, ax: Math.round(dx), ay: Math.round(dy) };
  }
  return { ax: best.ax, ay: best.ay };
}
function applyLabels(div) {
  if (!div.data) return;
  const L = div._labels || [];
  if (div._is3d) return plotOp(div, 'lab', () => Plotly.relayout(div, { 'scene.annotations': L }));
  const CB = curBase(div), baseA = CB ? CB.ann.concat(cursorDeco(div._cur).ann) : (div._baseAnn || []);
  const upd = { annotations: baseA.concat(L) };
  // 표시 글상자 때문에 축 범위가 넓어지지 않게: 그 축의 지금 범위를 고정 (모두 지우면 되돌림)
  div._frozen = div._frozen || new Set();
  const fl = div._fullLayout;
  for (const a of L) for (const ref of [a.xref, a.yref]) {
    const nm = ref.replace(/^x/, 'xaxis').replace(/^y/, 'yaxis'), ax = fl[nm === 'xaxis1' ? 'xaxis' : nm];
    if (ax && ax.autorange && !div._frozen.has(nm)) { upd[nm + '.range'] = ax.range.slice(); upd[nm + '.autorange'] = false; div._frozen.add(nm); }
  }
  if (!L.length && div._frozen.size && !div._sp) { for (const nm of div._frozen) upd[nm + '.autorange'] = true; div._frozen.clear(); }
  return plotOp(div, 'lab', () => Plotly.relayout(div, upd));
}
function bindLabelClick(div) {
  if (div._lbBound) return;
  div._lbBound = true;
  div.on('plotly_click', ev => {
    const pt = ev.points && ev.points[0];
    if (curBase(div) && S.clickMode === 'cursor') { if (!div._sp && pt) addCursor(div, fromTx(pt.x)); return; }     // 커서 모드 (stackPlot 은 자기 처리)
    if (!pt || pt.x === undefined || pt.x === null) return;
    addLabel(div, pt);
  });
  div.on('plotly_clickannotation', ev => {
    const a = ev.annotation; if (!a || !a._lbl) return;
    div._labels = (div._labels || []).filter(l => !(l.x === a.x && l.y === a.y)); applyLabels(div);
  });
}
/* 공통 그리기: 도구줄 + 저장 설정 + 남아 있는 값 표시 + 클릭 연결 */
/* ===== 그리기 안전장치 (v0.29) =====
 * ① 한 그림에 대한 그리기·고치기 요청을 한 줄로 세움: 앞의 그리기가 끝나기 전에 같은 종류 요청이 또 오면 마지막 것 하나만 그림
 *    (휠·드래그·커서·탭 전환이 겹쳐 그리기가 뒤엉키던 것을 막음)
 * ② 그린 뒤 감시: 보이는 범위에 자료가 있는 선이 실제로 그려졌는지 세어 보고, 모자라면 다시 그림(최대 2번), 그래도 안 되면 알림
 * ③ 그리기 오류가 나면 그 그림을 비우고 탭을 한 번 다시 그림(10 초에 3번까지), 오류는 품질·분석 정보 탭에 기록 */
const DIAG = { draws: 0, merged: 0, retried: 0, failed: 0, rebuilt: 0, tabFix: 0, errors: [] };
function plotOp(div, kind, fn) {
  const q = div._pq || (div._pq = { run: Promise.resolve(), pend: {} });
  const old = q.pend[kind];
  if (old) { old.fn = fn; DIAG.merged++; return old.p; }
  const job = { fn }; q.pend[kind] = job;
  job.p = q.run = q.run.then(() => { if (q.pend[kind] === job) delete q.pend[kind]; DIAG.draws++; return job.fn(); })
    .then(r => { if (kind === 'fig') watchDraw(div); return r; }, e => { drawFail(div, e); });
  return job.p;
}
/* 보이는 범위에 서로 다른 점이 2개 이상인 선 수 − 실제로 그려진 선 수 (> 0 이면 선이 빠짐) */
function linesMissing(div) {
  const L = div._fullLayout; if (!L || !div._fullData) return 0;
  let want = 0;
  for (const t of div._fullData) {
    if (t.visible !== true || t.type !== 'scatter' || !/lines/.test(t.mode || '') || !t.x || !t.y) continue;
    const xa = L[(t.xaxis || 'x').replace('x', 'xaxis')], ya = L[(t.yaxis || 'y').replace('y', 'yaxis')];
    if (!xa || !ya || !xa.range || !ya.range) continue;
    const xr = xa.range.map(xa.r2l), yr = ya.range.map(ya.r2l), x0 = Math.min(...xr), x1 = Math.max(...xr), y0 = Math.min(...yr), y1 = Math.max(...yr);
    let p0 = null, ok = false;      // 보이는 범위 안에 서로 다른 점 2개 (모두 한 자리인 선 = 정지 구간은 길이 0 이라 그릴 것 없음)
    for (let i = 0; i < t.x.length && !ok; i++) { if (t.y[i] === null || t.x[i] === null) continue; const x = xa.d2l(t.x[i]), y = ya.d2l(t.y[i]); if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue; if (!p0) p0 = [x, y]; else if (x !== p0[0] || y !== p0[1]) ok = true; }
    if (ok) want++;
  }
  if (!want) return 0;
  const drawn = [...div.querySelectorAll('.scatterlayer .trace path.js-line')].filter(e => (e.getAttribute('d') || '').length > 8).length;
  return want - drawn;
}
function watchDraw(div) {
  if (div.offsetParent === null || div._is3d || div.dataset.note) return;
  if (linesMissing(div) <= 0) { div._wd = 0; return; }
  div._wd = (div._wd || 0) + 1;
  if (div._wd > 2) { DIAG.failed++; div._wd = 0; msg('그림 일부가 그려지지 않았습니다 — 그림 위 도구줄의 ↻ 다시 그리기를 누르세요.', 'err'); return; }
  DIAG.retried++;
  plotOp(div, 'fig', () => Plotly.redraw(div));
}
let rebuildAt = [];
function drawFail(div, e) {
  const m = `${fmtNow()} ${div.id || '그림'}: ${(e && e.message) || e}`;
  DIAG.errors.push(m); if (DIAG.errors.length > 30) DIAG.errors.shift();
  console.warn('그리기 오류', m);
  try { Plotly.purge(div); } catch (x) { /* 이미 비어 있음 */ }
  div._spBound = div._lbBound = false; div._pq = null;
  const now = Date.now(); rebuildAt = rebuildAt.filter(t => now - t < 10000);
  if (rebuildAt.length >= 3 || !S.grid) return;
  rebuildAt.push(now); DIAG.rebuilt++;
  clearTimeout(drawFail.t); drawFail.t = setTimeout(() => { if (S.grid) showTab(curTab); }, 200);
}
/* 탭을 연 뒤 그 탭 그림 점검 (v0.31): 그리는 중에 탭을 떠났거나 숨은 채 그려져 선이 빠지거나 크기가 틀어진 그림은
   비우고 한 번 다시 그림. 다시 그린 뒤에도 같으면 더 하지 않음 */
function checkTab(t, again) {
  const sec = $('#tab-' + t); if (!sec || curTab !== t) return;
  const ds = [...sec.querySelectorAll('.js-plotly-plot')].filter(d => d.offsetParent !== null && !d._is3d && !d.dataset.note && d.data && d.data.length);
  Promise.all(ds.map(d => d._pq ? d._pq.run : null)).then(() => {
    if (curTab !== t) return;
    const bad = ds.filter(d => !d.querySelector('.main-svg') || !d._fullLayout || Math.abs(d._fullLayout.width - d.clientWidth) > 4 || linesMissing(d) > 0);
    if (!bad.length) return;
    DIAG.tabFix += bad.length;
    for (const d of bad) { try { Plotly.purge(d); } catch (x) { /* */ } d._spBound = d._lbBound = false; d._pq = null; }
    if (!again) { showTab(t, true); }
  });
}
function fmtNow() { const d = new Date(); return d.toTimeString().slice(0, 8); }
/* 이 탭의 그림을 처음부터 다시 (도구줄 ↻) */
function redrawTab() {
  const sec = $('#tab-' + curTab); if (!sec) return;
  for (const d of sec.querySelectorAll('.js-plotly-plot')) { try { Plotly.purge(d); } catch (x) { /* */ } d._spBound = d._lbBound = false; d._pq = null; }
  showTab(curTab);
}
function drawPlot(div, data, layout) {
  div._is3d = !!layout.scene;
  ensureToolbar(div);
  div._baseAnn = layout.annotations || [];
  if (div._labels && div._labels.length) { if (div._is3d) layout.scene.annotations = div._labels; else layout.annotations = div._baseAnn.concat(div._labels); }
  themeLayout(layout);
  return plotOp(div, 'fig', () => Plotly.react(div, data, layout, plotConfig(div))).then(() => bindLabelClick(div));
}
/* 데이터 커서 (v0.37): 그래프를 누를 때마다 커서 A, B, C, D … 를 계속 더함. 모든 커서 시각의 신호 값과 차이(Δ)를 표로 (열이 늘어남)
 * div._cur = { pts: [시각…] } (찍은 순서). 예전 { A, B } 꼴도 읽음. 시간 그래프 · 이착륙 전체 그래프(stackPlot) · 이착륙 바람 그래프 */
const DASHES = ['solid', 'dot', 'dash', 'dashdot'], DASH_GLYPH = ['━', '┅', '╍', '─·'];
const CUR_COLS = ['#e06f00', '#0a64d6', '#1e8e3e', '#d70015', '#8944ab', '#00879e', '#c2367a', '#9a6b1c'], CUR_MAX = 52;     // v0.47 검사한 8색 (A = 주황)
S.curDelta = 'prev';                  // Δ 기준: 'prev' = 바로 앞 커서, 'first' = 커서 A
function curName(k) { let n = k + 1, s = ''; while (n > 0) { n--; s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26); } return s; }   // A … Z, AA, AB …
const curCol = k => CUR_COLS[k % CUR_COLS.length];
function curList(cur) { return !cur ? [] : Array.isArray(cur.pts) ? cur.pts : ['A', 'B'].map(k => cur[k]).filter(t => t != null); }
function cursorDeco(cur) {
  const shapes = [], ann = [];
  curList(cur).forEach((t, k) => {
    shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: tx(t), x1: tx(t), y0: 0, y1: 1, line: { color: curCol(k), width: 1.5 } });
    ann.push({ text: `<b>${curName(k)}</b>`, showarrow: false, xref: 'x', yref: 'paper', x: tx(t), y: 1, xanchor: 'left', yanchor: 'bottom', font: { color: curCol(k), size: 12 } });
  });
  return { shapes, ann };
}
/* 커서를 쓰는 그림의 바탕(커서 빼고 원래 선·글) · 표 자리 · 신호 */
function curBase(div) { return div._sp ? (div._sp.opt.cursorEl ? { shapes: div._sp.shapes, ann: div._sp.ann, el: div._sp.opt.cursorEl, series: div._sp.series } : null) : div._cx || null; }
function addCursor(div, t) {
  if (!isFinite(t)) return;
  const pts = curList(div._cur).slice();
  if (pts.length >= CUR_MAX) { msg(`커서는 ${CUR_MAX}개까지 찍을 수 있습니다. 표에서 ✕ 로 빼거나 '커서 지우기' 하세요.`, 'err'); return; }
  pts.push(t); div._cur = { pts }; drawCursor(div);
}
function delCursor(div, k) { const pts = curList(div._cur).filter((_, i) => i !== k); div._cur = { pts }; drawCursor(div); }
function drawCursor(div) {
  const B = curBase(div); if (!B) return;
  const cd = cursorDeco(div._cur);
  if (div.data) plotOp(div, 'deco', () => Plotly.relayout(div, { shapes: B.shapes.concat(cd.shapes), annotations: B.ann.concat(cd.ann, div._labels || []) }));
  renderCursor(div);
}
function seriesAt(s, t) {
  const T = s.T, j = lowerBound(T, t);
  if (j < T.length && T[j] === t) return s.Y[j];
  if (j === 0 || j >= T.length) return NaN;
  if (s.disc) return s.Y[j - 1];
  const t0 = T[j - 1], t1 = T[j];
  if (t1 - t0 > (s.gap ?? Infinity)) return NaN;
  return s.Y[j - 1] + (s.Y[j] - s.Y[j - 1]) * (t - t0) / (t1 - t0);
}
function renderCursor(div) {
  const B = curBase(div), el = B && B.el; if (!el) return;
  const ts = curList(div._cur), n = ts.length;
  if (!n) { el.innerHTML = S.clickMode === 'cursor' ? '<span class="hint">📍 그래프를 누를 때마다 커서 A, B, C, D … 가 더해집니다. 모든 커서 시각의 신호 값과 차이(Δ)를 여기 표로 보여 줍니다 (커서마다 ✕ 로 빼기).</span>' : ''; return; }
  const first = S.curDelta === 'first', refK = k => first ? 0 : k - 1, dn = k => `${curName(k)} − ${curName(refK(k))}`;
  const fv = (s, v) => discLabel(s.key, v) !== null ? esc(discLabel(s.key, v)) : s.disc ? f(v, 0) : f(v, Math.abs(v) >= 1000 ? 1 : 3);
  const ks = ts.map((_, k) => k), dk = ks.slice(1);
  const row = (nm, vals, ds) => `<tr><td>${nm}</td>${vals.map(v => `<td class="num">${v}</td>`).join('')}${ds.map(v => `<td class="num cd">${v}</td>`).join('')}</tr>`;
  let h = `<table class="cur" id="${div.id}CurTbl"><tr><th>신호</th>` +
    ks.map(k => `<th class="num" style="color:${curCol(k)}">${curName(k)} <button class="btn sub curx" data-curdel="${div.id}:${k}" title="커서 ${curName(k)} 빼기">✕</button></th>`).join('') +
    dk.map(k => `<th class="num cd">Δ (${dn(k)})</th>`).join('') + '</tr>';
  h += row('<b>시각</b>', ts.map(fmtT), dk.map(k => f(ts[k] - ts[refK(k)], 3) + ' s'));
  const st = (key, name) => { if (S.sig[key]) h += row(name, ts.map(t => esc((key === 'mode' ? modeName : sysModeName)(sigAt(key, t)))), dk.map(() => '')); };
  st('mode', '조종방식'); st('sysmode', '체계모드');
  for (const s of B.series) {
    const v = ts.map(t => seriesAt(s, t)), nod = s.key === 'mode' || s.disc;
    h += row(`<span style="color:${s.color}">${esc(s.name)}</span>${s.unit ? ` <span class="muted">[${esc(s.unit)}]</span>` : ''}`, v.map(x => fv(s, x)), dk.map(k => nod ? '' : f(v[k] - v[refK(k)], 3)));
  }
  el.innerHTML = h + `</table><div style="margin-top:4px"><button class="btn sub" data-curclear="${div.id}">커서 지우기</button> ` +
    `<label class="hint">Δ 기준 <select data-curdelta><option value="prev"${first ? '' : ' selected'}>바로 앞 커서</option><option value="first"${first ? ' selected' : ''}>커서 A</option></select></label> ` +
    `<button class="btn sub" data-curcopy="${div.id}">표 복사</button> <span class="hint">커서 ${n}개 · 그래프를 누르면 ${curName(n)} 추가</span></div>`;
}
function stackPlot(div, series, opt = {}) {
  if (!series.length) { note(div, '신호를 선택하세요.'); return; }
  clearNote(div);
  // 칸 번호 순서대로 묶고, 칸마다 쓰는 세로축(좌1·좌2…·우1…)
  const nums = [...new Set(series.map(x => x.panel ?? 99))].sort((a, b) => a - b);
  const panels = nums.map(n => series.filter(x => (x.panel ?? 99) === n));
  const np = panels.length;
  const pAx = panels.map(ps => { const u = [...new Set(ps.map(x => x.axis || 'L1'))]; return { L: u.filter(a => a[0] === 'L').sort(), R: u.filter(a => a[0] === 'R').sort() }; });
  const nL = Math.max(1, ...pAx.map(p => p.L.length)), nR = Math.max(0, ...pAx.map(p => p.R.length));
  const W = Math.max(500, (div.clientWidth || 1000) - 90), AXW = 66 / W;
  const xDom = [Math.max(0, nL - 1) * AXW, 1 - Math.max(0, nR - 1) * AXW];
  const hasTop = opt.xTop && opt.xTop !== 'none';
  const mt = hasTop ? 52 : 26, mb = 46;
  const height = opt.height || Math.max(380, np * (opt.panelHeight || 190) + mt + mb);
  const gap = np > 1 ? Math.min(0.06, 30 / (height - mt - mb)) : 0;
  const shapes = [], ann = [];
  // 범례는 그래프 위 한 줄 (그래프 안에 두면 선을 가림, v0.27)
  const layout = { height, margin: { l: 66, r: nR ? 66 : 18, t: mt + (opt.legend ? 22 : 0), b: mb }, showlegend: !!opt.legend, legend: { orientation: 'h', x: 0, xanchor: 'left', y: 1, yanchor: 'bottom', _keep: 1 },
    shapes, annotations: ann, hovermode: S.clickMode === 'cursor' && opt.cursorEl ? 'x unified' : 'closest', dragmode: 'zoom', uirevision: Math.random() };
  let yi = 0, ci = 0;
  const firstY = [], pNice = [];
  panels.forEach((ps, pi) => {
    const hi = 1 - pi / np - (pi > 0 ? gap / 2 : 0), lo = 1 - (pi + 1) / np + (pi < np - 1 ? gap / 2 : 0);
    let first = null;
    for (const a of [...pAx[pi].L, ...pAx[pi].R]) {
      yi++;
      const id = yi === 1 ? 'y' : 'y' + yi;
      const sers = ps.filter(x => (x.axis || 'L1') === a);
      // 9번째 신호부터는 색이 다시 돌아가므로 선 모양을 한 칸 밀어 같은 색·같은 모양이 겹치지 않게
      sers.forEach((x, j) => { x.ax = id; let lap = 0; if (!x.color) { const P = seriesPal(), c = ci++; x.color = P[c % P.length]; lap = Math.floor(c / P.length); } x.dash = DASHES[(j + lap) % DASHES.length]; });
      const left = a[0] === 'L', k = (left ? pAx[pi].L : pAx[pi].R).indexOf(a);
      const col = sers.length === 1 ? sers[0].color : (isDark() ? '#c7c7cc' : '#48484a');
      const unit = sers[0].unit && sers.every(x => x.unit === sers[0].unit) ? ` [${sers[0].unit}]` : '';
      // 축 제목: 신호 이름마다 그 선 색 + 선 모양(━ ┅ ╍) — 한 축에 여럿이어도 어느 선인지 바로 (v0.27)
      const ttl = sers.map(x => sers.length > 1 ? `<span style="color:${opt.modeColor ? col : x.color}">${DASH_GLYPH[sers.indexOf(x) % 4]} ${esc(x.name)}</span>` : esc(x.name)).join(' · ') + unit;
      const ax = { domain: [lo, hi], side: left ? 'left' : 'right', title: { text: ttl, font: { size: 10.5, color: col }, standoff: 2 }, tickfont: { size: 10, color: col },
        zeroline: false, showline: true, linecolor: col, showgrid: !first, automargin: false, _colored: 1,
        fixedrange: true };      // 휠·드래그 확대는 시간축만 (세로축까지 확대되면 선이 칸 밖으로 밀려 사라진 것처럼 보임)
      if (k === 0) ax.anchor = 'x'; else { ax.anchor = 'free'; ax.position = left ? Math.max(0, xDom[0] - k * AXW) : Math.min(1, xDom[1] + k * AXW); }
      // 상태 신호(조종방식·체계모드)는 값 대신 순번(0, 1, 2 …)으로 그려 이름 눈금이 고르게 (값이 0·1·10·100 처럼 벌어져도 겹치지 않게, v0.27)
      const rankAx = (key, vs, nm) => { sers.filter(x => x.key === key).forEach(x => { x.rank = vs; }); ax.tickmode = 'array'; ax.tickvals = vs.map((_, i) => i); ax.ticktext = vs.map(nm); ax.range = [-0.4, Math.max(1, vs.length - 1) + 0.4]; };
      if (sers.some(x => x.key === 'mode') && S.modes) rankAx('mode', S.modes.values, modeName);
      else if (sers.some(x => x.key === 'sysmode') && S.sig.sysmode) rankAx('sysmode', sysModeValues(), sysModeName);
      else if (sers.every(x => ['wow_n', 'wow_l', 'wow_r', 'brake'].includes(x.key))) { ax.range = [-0.2, 1.2]; ax.dtick = 1; }
      else if (S.cfg.yZero !== false) { const sc = niceSpan(sers, opt.range); if (sc) { ax._nice = sc; pNice.push(ax); } }
      if (first) ax.overlaying = first; else { first = id; firstY.push(id); }
      layout[yi === 1 ? 'yaxis' : 'yaxis' + yi] = ax;
    }
    alignNice(pNice.splice(0));
  });
  // 아래 가로축 = 시간
  const tAll = [Math.min(...series.map(s => s.T[0])), Math.max(...series.map(s => s.T[s.T.length - 1]))];
  const ta = timeAxis(opt.range); ta.domain = xDom; ta.anchor = firstY[firstY.length - 1]; ta.showspikes = false;
  layout.xaxis = ta;
  const tr0 = opt.range || tAll;
  if (hasTop) layout.xaxis2 = Object.assign({ overlaying: 'x', side: 'top', anchor: firstY[0], showgrid: false, tickmode: 'array', domain: xDom, type: ta.type, range: [tx(tr0[0]), tx(tr0[1])], autorange: false, fixedrange: true, tickangle: 0,
    title: { text: XTOP_NAME[opt.xTop], font: { size: 10 }, standoff: 2 } }, secTicks(opt.range || tAll, opt.xTop));
  // 조종방식 배경 · 이벤트 선
  const vband = (t0, t1) => ({ xref: 'x', yref: 'paper', x0: tx(t0), x1: tx(t1), y0: 0, y1: 1 });
  if (opt.bands && S.modes) {
    const segs = S.modes.segs.filter(sg => !opt.range || (S.grid.t[sg.e] >= opt.range[0] && S.grid.t[sg.s] <= opt.range[1]));
    for (const sg of segs.slice(0, 3000)) shapes.push(Object.assign({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: modeColor(sg.val), opacity: 0.11 }, vband(S.grid.t[sg.s], S.grid.t[sg.e] + S.grid.dt)));
  }
  if (opt.sysBands && sysModeStats()) {          // 체계모드 배경 + 아래쪽에 이름
    const M = sysModeStats(), r0 = opt.range || tAll, span = Math.max(1e-9, r0[1] - r0[0]); let nl = 0;
    for (const sg of M.segs) {
      if (sg.t1 < r0[0] || sg.t0 > r0[1]) continue;
      shapes.push(Object.assign({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: sysColor(sg.v), opacity: 0.15 }, vband(sg.t0, sg.t1)));
      const w = Math.min(sg.t1, r0[1]) - Math.max(sg.t0, r0[0]);
      if (w > span * 0.035 && nl++ < 80) ann.push({ text: sysModeName(sg.v), showarrow: false, xref: 'x', yref: 'paper', x: tx(Math.max(sg.t0, r0[0]) + w / 2), y: 0.005, xanchor: 'center', yanchor: 'bottom',
        font: { size: 10.5, color: sysColor(sg.v) }, bgcolor: isDark() ? 'rgba(28,28,30,0.7)' : 'rgba(255,255,255,0.75)' });
    }
  }
  {   // 이벤트 세로선 + 이름 (가까운 이름은 단을 내려 겹치지 않게, v0.27). evLabels: false = 선만
    const r0 = opt.range || tAll, near = Math.max(1e-9, r0[1] - r0[0]) * 0.022; let lastT = -Infinity, lvl = 0;
    for (const e of [...(opt.events || [])].sort((a, b) => a.t - b.t)) {
      shapes.push(Object.assign({ type: 'line', line: { color: e.color, width: 1.3, dash: 'dot' } }, vband(e.t, e.t)));
      if (opt.evLabels === false) continue;
      lvl = e.t - lastT < near ? (lvl + 1) % 3 : 0; lastT = e.t;
      ann.push({ text: e.label, showarrow: false, font: { size: 10, color: e.color }, xref: 'x', yref: 'paper', x: tx(e.t), y: 1 - lvl * 0.2, xanchor: 'right', yanchor: 'top', textangle: -90,
        bgcolor: isDark() ? 'rgba(28,28,30,0.65)' : 'rgba(255,255,255,0.7)' });
    }
  }
  const { data, reduced } = spTraces(series, opt.range, opt.modeColor);
  div._sp = { series, opt, busy: false, shapes: shapes.slice(), ann: ann.slice(), tAll, topY: firstY[0] };
  topDummy(data, div._sp);
  const cdeco = cursorDeco(div._cur);
  layout.shapes = shapes.concat(cdeco.shapes); layout.annotations = ann.concat(cdeco.ann, div._labels || []);
  div._is3d = false; ensureToolbar(div, !!opt.cursorEl);
  if (opt.hint) opt.hint.textContent = reduced ? '긴 구간은 줄여서(구간별 최소·최대) 표시합니다. 확대하면 원본 샘플로 다시 그립니다.' : '';
  themeLayout(layout);
  plotOp(div, 'fig', () => Plotly.react(div, data, layout, plotConfig(div))).then(() => {
    if (!div.data) return;
    renderCursor(div);
    bindLabelClick(div);
    if (div._spBound) return;
    div._spBound = true;
    div.on('plotly_click', ev => {
      const sp = div._sp; if (!sp || !sp.opt.cursorEl || S.clickMode !== 'cursor' || !ev.points || !ev.points.length) return;
      addCursor(div, fromTx(ev.points[0].x));
    });
    div.on('plotly_hover', ev => { const p = ev.points && ev.points[0]; if (p && div._sp) setCursorTime(fromTx(p.x)); });
    // 확대·축소·이동: 보이는 구간의 자료만 다시 그림. 그리는 중에 들어온 휠·드래그는 버리지 않고, 끝난 뒤 마지막 범위로 한 번 더 그림
    // (버리면 화면 범위는 넓어졌는데 자료는 이전 좁은 구간만 남아 그래프가 사라진 것처럼 보였음)
    const redraw = r => {
      const sp = div._sp; if (!sp) return;
      if (div.id === 'tsPlot') { setView(r, 'ts'); renderTsStats(sp.series, r); }
      const { data, reduced } = spTraces(sp.series, r, sp.opt.modeColor);
      topDummy(data, sp);
      if (div.layout.xaxis2 && sp.opt.xTop) { const rr = r || sp.tAll; Object.assign(div.layout.xaxis2, secTicks(rr, sp.opt.xTop), { range: [tx(rr[0]), tx(rr[1])] }); }
      if (sp.opt.hint) sp.opt.hint.textContent = reduced ? '긴 구간은 줄여서(구간별 최소·최대) 표시합니다. 더 확대하면 원본 샘플로 그립니다.' : '원본 샘플 해상도로 표시 중';
      sp.busy = true; sp.drawn = r;
      plotOp(div, 'fig', () => Plotly.react(div, data, div.layout)).then(() => {
        sp.busy = false;
        if (sp.pending !== undefined) { const p = sp.pending; sp.pending = undefined; if (div._sp === sp && JSON.stringify(p) !== JSON.stringify(sp.drawn)) redraw(p); }
      }, () => { sp.busy = false; sp.pending = undefined; });
    };
    div.on('plotly_relayout', ev => {
      const sp = div._sp; if (!sp) return;
      let r;
      if (ev['xaxis.autorange']) r = sp.opt.range || null;
      else if (ev['xaxis.range[0]'] !== undefined) r = [fromTx(ev['xaxis.range[0]']), fromTx(ev['xaxis.range[1]'])].sort((a, b) => a - b);
      else if (ev['xaxis.range']) r = ev['xaxis.range'].map(fromTx).sort((a, b) => a - b);
      else return;
      clearTimeout(sp.wheelT); sp.wheelT = setTimeout(() => { if (div._sp !== sp) return; if (sp.busy) { sp.pending = r; return; } redraw(r); }, 90);     // 휠을 연달아 굴리면 마지막 범위로 한 번 (v0.29)
    });
  });
}
/* 세로축 0 부터 · 칸 맞춤 (v0.26): 그 축 신호들의 (보여 줄 구간 전체) 최소·최대에 0 을 넣고 보기 좋은 눈금 간격으로 고정.
 * 휠·드래그로 시간축을 확대해도 세로축은 그대로라, 평평한 구간이 잡음 크기로 확대되거나 다른 선이 칸 밖으로 밀리지 않음 */
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
function niceSpan(sers, range) {
  let mn = 0, mx = 0, any = false;
  for (const s of sers) {
    const a = range ? Math.max(0, lowerBound(s.T, range[0]) - 1) : 0, b = range ? Math.min(s.Y.length, lowerBound(s.T, range[1]) + 1) : s.Y.length;
    for (let i = a; i < b; i++) { const y = s.Y[i]; if (y < mn) mn = y; if (y > mx) mx = y; if (isFinite(y)) any = true; }
  }
  if (!any) return null;
  if (mn < 0 && -mn < 0.02 * mx) mn = 0;          // 0 근처 잡음(지상 −0.3 m 등)은 0 으로
  if (mx > 0 && mx < 0.02 * -mn) mx = 0;
  if (mx - mn < 1e-9) mx = mn + 1;
  const st = niceStep((mx - mn) / 5);
  const lo = Math.floor(mn / st + 1e-9) * st, n = Math.max(1, Math.ceil((mx - lo) / st - 1e-9));
  return { lo, st, n };
}
/* 한 칸 안의 축들은 눈금 칸 수를 같게 해 격자선이 겹치게 (가장 많은 칸 수에 맞춤) */
function alignNice(axes) {
  const n = Math.max(0, ...axes.map(a => a._nice.n));
  for (const a of axes) { const { lo, st } = a._nice; Object.assign(a, { range: [lo, lo + n * st], autorange: false, tick0: lo, dtick: st, tickmode: 'linear' }); delete a._nice; }
}
/* 위 가로축은 붙은 자료가 없으면 Plotly 가 지우므로, 보이지 않는 점 하나를 붙임 */
function topDummy(data, sp) {
  if (!sp.opt.xTop || sp.opt.xTop === 'none') return;
  data.push({ type: 'scatter', mode: 'markers', x: [tx(sp.tAll[0]), tx(sp.tAll[1])], y: [null, null], xaxis: 'x2', yaxis: sp.topY, hoverinfo: 'skip', showlegend: false, marker: { opacity: 0 } });
}
/* 선택 구간 통계 (시험점 정상상태 평균 등): 그려진 신호마다 원본 샘플로 */
function renderTsStats(series, r) {
  const el = $('#tsStats'); if (!el) return;
  if (!r) { el.innerHTML = '<span class="hint">타임라인을 드래그하거나 그래프를 확대해 구간을 고르면, 그 구간의 평균·최소·최대·표준편차·변화량을 여기에 계산합니다 (정상상태 시험점 분석).</span>'; return; }
  const rows = series.map(s => {
    const a = lowerBound(s.T, r[0]), b = lowerBound(s.T, r[1] + 1e-9);
    let n = 0, sum = 0, sq = 0, mn = Infinity, mx = -Infinity, v0 = NaN, v1 = NaN;
    for (let i = a; i < b; i++) { const v = s.Y[i]; if (!isFinite(v)) continue; if (!n) v0 = v; v1 = v; n++; sum += v; sq += v * v; if (v < mn) mn = v; if (v > mx) mx = v; }
    const m = sum / n, sd = Math.sqrt(Math.max(0, sq / n - m * m));
    const d = v => sigValTxt(s.key, v);
    return `<tr><td><span class="sw" style="background:${s.color}"></span>${esc(s.name)}${s.unit ? ` <span class="muted">[${esc(s.unit)}]</span>` : ''}</td><td class="num">${n.toLocaleString()}</td>
      <td class="num"><b>${n ? d(m) : '-'}</b></td><td class="num">${n ? d(mn) : '-'}</td><td class="num">${n ? d(mx) : '-'}</td><td class="num">${n ? f(sd, 3) : '-'}</td>
      <td class="num">${n ? d(v0) : '-'}</td><td class="num">${n ? d(v1) : '-'}</td><td class="num">${n && s.key !== 'mode' ? f(v1 - v0, 3) : ''}</td></tr>`;
  });
  el.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><b>구간 통계</b><span class="pill">${fmtT(r[0])} ~ ${fmtT(r[1])} · ${fmtDur(r[1] - r[0])}</span>
    <button class="btn sub" id="tsStatCopy">표 복사</button></div>
    <table id="tsStatTable"><tr><th>신호</th><th class="num">샘플</th><th class="num">평균</th><th class="num">최소</th><th class="num">최대</th><th class="num">표준편차</th><th class="num">시작</th><th class="num">끝</th><th class="num">변화(끝−시작)</th></tr>${rows.join('')}</table>`;
  $('#tsStatCopy').onclick = () => copyTables(['#tsStatTable']);
}
/* 축 편집 칩: model = {L:[키…], R:[키…]} */
/* 왼쪽·오른쪽 세로축 편집기 (모든 그래프 공통, v0.27): 칸마다 ◧ 왼쪽 / ◨ 오른쪽에 신호를 고르면 바로 그림에 반영.
   rows = [{ title, L: [키], R: [키] }], cb = { add(행, 'L'|'R', 키), rm(행, 'L'|'R', 키), addRow?(키) }, o.color(키) = 그림의 선 색 */
function panelAxisEd(el, rows, cb, o = {}) {
  const opt = ex => Object.keys(S.sig).filter(k => !ex.includes(k)).map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ` [${esc(S.sig[k].unit)}]` : ''}</option>`).join('');
  const chip = (ri, sd, k) => { const c = o.color && o.color(k);
    return `<span class="chip"${c ? ` style="box-shadow:inset 3px 0 0 ${c}"` : ''} title="${esc(S.sig[k].col || k)}">${esc(S.sig[k].label)}<button data-rm="${ri}|${sd}|${esc(k)}" title="빼기">×</button></span>`; };
  const side = (r, ri, sd) => `<div class="axed"><span class="axlab">${sd === 'L' ? '◧ 왼쪽 세로축' : '◨ 오른쪽 세로축'}</span>` + r[sd].filter(k => S.sig[k]).map(k => chip(ri, sd, k)).join('') +
    `<select data-add="${ri}|${sd}" title="${sd === 'L' ? '왼쪽' : '오른쪽'} 세로축에 신호 넣기 — 고르면 바로 그립니다"><option value="">＋ 추가</option>${opt([...r.L, ...r.R])}</select></div>`;
  el.innerHTML = rows.map((r, ri) => `<div class="axrow">${r.title ? `<span class="axno">${esc(r.title)}</span>` : ''}<div class="axsides">${side(r, ri, 'L')}${side(r, ri, 'R')}</div></div>`).join('') +
    (cb.addRow ? `<div class="axed"><span class="axlab">＋ 새 칸</span><select data-addrow="1" title="아래에 새 칸을 만들고 그 왼쪽 세로축에 넣기"><option value="">신호 고르기</option>${opt([])}</select></div>` : '');
  el.onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; const [ri, sd, k] = b.dataset.rm.split('|'); cb.rm(+ri, sd, k); };
  el.onchange = e => { const s = e.target.closest('select'); if (!s || !s.value) return;
    if (s.dataset.addrow) cb.addRow(s.value); else { const [ri, sd] = s.dataset.add.split('|'); cb.add(+ri, sd, s.value); } };
}
/* 한 칸 하나의 축 모델 {L, R} (개요·교차 그래프·고도 프로필) */
function axisChips(el, model, onChange, o) {
  panelAxisEd(el, [model], { add: (ri, sd, k) => { model[sd] = model[sd].filter(x => S.sig[x] && x !== k); model[sd === 'L' ? 'R' : 'L'] = model[sd === 'L' ? 'R' : 'L'].filter(x => x !== k); model[sd].push(k); onChange(); },
    rm: (ri, sd, k) => { model[sd] = model[sd].filter(x => S.sig[x] && x !== k); onChange(); } }, o);
}
/* 같은 쪽에서 단위가 같으면 같은 눈금(좌1), 다르면 좌2·좌3 … 로 나눔 */
function unitAxis(others, sd, k) {
  const u = S.sig[k] ? S.sig[k].unit || '' : '';
  const same = others.find(([x, a]) => a[0] === sd && S.sig[x] && (S.sig[x].unit || '') === u);
  if (same) return same[1];
  const used = new Set(others.map(([, a]) => a));
  return [1, 2, 3].map(n => sd + n).find(a => !used.has(a)) || sd + '3';
}
/* 칸·축 배치 모델(키 → [칸, 축])을 칸별 편집기로: L = { keys(), pa(k), set(k, p, a), del(k) } */
function layoutAxisEd(el, L, redraw, color) {
  const keys = L.keys().filter(k => S.sig[k]);
  const nums = [...new Set(keys.map(k => L.pa(k)[0]))].sort((a, b) => a - b);
  const rows = nums.map((p, i) => ({ p, title: `칸 ${i + 1}`, L: keys.filter(k => L.pa(k)[0] === p && L.pa(k)[1][0] === 'L'), R: keys.filter(k => L.pa(k)[0] === p && L.pa(k)[1][0] === 'R') }));
  const put = (p, sd, k) => { const others = L.keys().filter(x => x !== k && S.sig[x] && L.pa(x)[0] === p).map(x => [x, L.pa(x)[1]]); L.set(k, p, unitAxis(others, sd, k)); redraw(); };
  panelAxisEd(el, rows, { add: (ri, sd, k) => put(rows[ri].p, sd, k), rm: (ri, sd, k) => { L.del(k); redraw(); },
    addRow: k => put((nums.length ? Math.max(...nums) : 0) + 1, 'L', k) }, { color });
}
/* ---------- 2. 시간 그래프 ---------- */
/* ---- 시간 그래프 시간 구간 · 조종방식 구간 (v0.31) ---- */
function parseTimeIn(str, ref) {        // fmtT 의 거꾸로: "09:12:30(.5)" 시각 · "+00:05:00" 경과 · "300" / "300 s" 초(경과). 못 읽으면 NaN
  const g = S.grid; let x = String(str ?? '').trim().replace(/\s*(s|초)$/i, ''); if (!x || !g) return NaN;
  const plus = x[0] === '+'; if (plus) x = x.slice(1);
  if (!/:/.test(x)) { const v = +x; return isFinite(v) ? S.t0 + v : NaN; }
  const p = x.split(':').map(Number); if (p.length > 3 || p.some(v => !isFinite(v) || v < 0)) return NaN;
  const sec = p.reduce((a, v) => a * 60 + v, 0);
  if (plus || S.cfg.timeDisp !== 'clock') return S.t0 + sec;
  const base = sec - S.cfg.tOffset, lo = (ref ?? g.t[0]) - 60;         // 하루 넘는 자료: 기준 시각 뒤 첫 같은 시각
  return base + 86400 * Math.ceil((lo - base) / 86400);
}
function tsRangeIn() {
  const g = S.grid; if (!g || !$('#tsT0')) return;
  const r = S.view || [g.t[0], g.t[g.N - 1]];
  $('#tsT0').value = fmtT(r[0]); $('#tsT1').value = fmtT(r[1]);
}
function tsSegOptions() {
  const el = $('#tsSeg'); if (!el) return;
  if (!S.modes || !S.grid) { el.innerHTML = '<option value="">조종방식 열 없음</option>'; el.disabled = true; return; }
  el.disabled = false;
  const g = S.grid, segs = S.modes.segs;
  const byMode = S.modes.values.map(v => { const ss = segs.filter(sg => sg.val === v); return `<option value="m:${v}">■ ${esc(modeName(v))} — 모든 구간 (${ss.length}개, ${hms(ss.reduce((a, sg) => a + sg.dur, 0), 0)})</option>`; }).join('');
  const one = segs.slice(0, 500).map((sg, i) => `<option value="s:${i}">${esc(modeName(sg.val))} · ${fmtT(g.t[sg.s])} ~ ${fmtT(g.t[sg.e])} (${hms(sg.dur, 0)})</option>`).join('');
  el.innerHTML = '<option value="">— 방식이나 구간을 고르면 그 시간으로 —</option><optgroup label="방식별 (처음 ~ 끝)">' + byMode + '</optgroup><optgroup label="구간 하나씩' + (segs.length > 500 ? ' (처음 500개)' : '') + '">' + one + '</optgroup>';
}
function tsPickSeg(val) {
  const g = S.grid; if (!g || !S.modes || !val) return;
  const [kind, x] = val.split(':'); let ss, v;
  if (kind === 'm') { v = +x; ss = S.modes.segs.filter(sg => sg.val === v); } else { const sg = S.modes.segs[+x]; if (!sg) return; v = sg.val; ss = [sg]; }
  if (!ss.length) return;
  const t0 = g.t[ss[0].s], t1 = g.t[ss[ss.length - 1].e] + g.dt, pad = Math.max(2, (t1 - t0) * 0.02);
  if ($('#tsSegOnly').checked) { S.tsModeSel = [v]; for (const c of $$('[data-tsm]')) c.checked = +c.dataset.tsm === v; }
  $('#tsRangeMsg').textContent = `${modeName(v)} ${ss.length}개 구간 · ${fmtT(t0)} ~ ${fmtT(t1)}` + ($('#tsSegOnly').checked ? ' · 조종방식 필터 = 이 방식만' : '');
  setView([Math.max(g.t[0], t0 - pad), Math.min(g.t[g.N - 1], t1 + pad)]);
}
function tsApplyRange() {
  const g = S.grid; if (!g) return;
  const a = $('#tsT0').value.trim() ? parseTimeIn($('#tsT0').value) : g.t[0];
  let b = $('#tsT1').value.trim() ? parseTimeIn($('#tsT1').value, a) : g.t[g.N - 1];
  if (!isFinite(a) || !isFinite(b)) { $('#tsRangeMsg').textContent = '시간을 읽지 못했습니다. 예: 09:12:30 · +00:05:00 · 300'; return; }
  if (b <= a) { $('#tsRangeMsg').textContent = '끝이 시작보다 뒤여야 합니다.'; return; }
  const r = [Math.max(g.t[0], a), Math.min(g.t[g.N - 1], b)];
  if (r[1] - r[0] <= 0.2) { $('#tsRangeMsg').textContent = '자료 시간 밖입니다 (' + fmtT(g.t[0]) + ' ~ ' + fmtT(g.t[g.N - 1]) + ').'; return; }
  $('#tsRangeMsg').textContent = '';
  setView(r);
}
function renderTsControls() {
  const q = ($('#tsFilter') && $('#tsFilter').value || '').trim().toLowerCase();
  const pOpts = k => Array.from({ length: 16 }, (_, i) => `<option${panelOf(k) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('');
  const aOpts = k => AX_LIST.map(a => `<option value="${a}"${axisOf(k) === a ? ' selected' : ''}>${AX_NAME[a]}</option>`).join('');
  $('#tsSignals').innerHTML = `<table class="ptab"><tr><th></th><th>신호</th><th title="같은 칸 = 한 그래프(위에서부터 칸 번호 순)">칸</th><th title="좌1·좌2·좌3 = 왼쪽 세로축, 우1·우2·우3 = 오른쪽 세로축. 같은 칸·같은 축은 한 눈금에 겹침">축</th></tr>` +
    Object.entries(S.sig).filter(([k, s]) => !q || s.label.toLowerCase().includes(q) || (s.col || '').toLowerCase().includes(q)).map(([k, s]) => `<tr><td><input type="checkbox" data-ts="${esc(k)}"${S.tsSel.includes(k) ? ' checked' : ''}></td>
      <td title="${esc(s.col)} · ${f(s.hz, 2)} Hz">${esc(s.label)} <span class="muted">${f(s.hz, s.hz < 10 ? 1 : 0)}Hz</span></td>
      <td><select data-panel="${esc(k)}">${pOpts(k)}</select></td><td><select data-axis="${esc(k)}">${aOpts(k)}</select></td></tr>`).join('') + '</table>';
  $('#tsModes').innerHTML = S.modes ? S.modes.values.map(v =>
    `<label class="chk"><input type="checkbox" data-tsm="${v}"${S.tsModeSel.includes(v) ? ' checked' : ''}> <span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</label>`).join('')
    : '<span class="muted">조종방식 열 없음</span>';
  $('#tsTpl').innerHTML = Object.keys(TS_TEMPLATES).map(n => `<button class="btn sub" data-tpl="${n}">${n}</button>`).join('');
  $('#tsXBot').value = S.cfg.timeDisp; $('#tsXTop').value = S.xTop;
  tsSegOptions(); tsRangeIn();
}
function applyTsTemplate(n) {
  const T = TS_TEMPLATES[n]; if (!T) return;
  S.tsSel = T.sel.filter(k => S.sig[k]); if (!S.tsSel.length) S.tsSel = Object.keys(S.sig).slice(0, 4);
  S.panels = Object.assign({}, T.panels); S.axes = Object.assign({}, T.axes);
  saveLS('fta.panels2', S.panels); saveLS('fta.axes', S.axes);
  renderTsControls(); renderTs();
}
function renderTs() {
  if (!S.tsRange && S.view) S.tsRange = S.view;
  S.tsSel = $$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts).concat(S.tsSel.filter(k => S.sig[k] && !$(`[data-ts="${CSS.escape(k)}"]`)));
  if (S.modes) S.tsModeSel = $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm);
  const src = $('input[name=tsSrc]:checked').value;
  const filt = S.modes && S.tsModeSel.length < S.modes.values.length;
  const series = S.tsSel.filter(k => S.sig[k]).map(k => {
    const s = sigSeries(k, src, null);
    s.panel = panelOf(k); s.axis = axisOf(k);
    if (filt) {
      const md = modeAtTimes(s.T), keep = new Set(S.tsModeSel);
      s.Y = Float64Array.from(s.Y, (y, i) => keep.has(md[i]) ? y : NaN);
    }
    return s;
  });
  stackPlot($('#tsPlot'), series, { bands: $('#tsBands').checked, events: $('#tsEvents').checked ? eventMarks() : [], range: S.tsRange, hint: $('#tsHint'),
    modeColor: $('#tsModeColor').checked, cursorEl: $('#tsCursor'), xTop: S.xTop });
  // 그래프 바로 위 칸별 왼쪽·오른쪽 세로축 편집기 (v0.27) — 고르면 바로 다시 그림, 보던 시간 구간은 그대로
  const colOf = Object.fromEntries(series.map(x => [x.key, x.color]));
  layoutAxisEd($('#tsAxEd'), { keys: () => S.tsSel, pa: k => [panelOf(k), axisOf(k)],
    set: (k, p, a) => { if (!S.tsSel.includes(k)) S.tsSel.push(k); S.panels[k] = Math.min(16, p); S.axes[k] = a; saveLS('fta.panels2', S.panels); saveLS('fta.axes', S.axes); },
    del: k => { S.tsSel = S.tsSel.filter(x => x !== k); } }, () => { S.tsRange = shownRange($('#tsPlot')); renderTsControls(); renderTs(); }, k => colOf[k]);
  renderTsStats(series, S.tsRange);
  S.tsRange = null;
}
/* ---------- 3. 궤적 ---------- */
/* ---- 조종방식·비행구간별 색 구분 선(경계는 이어 그림) — 비행경로·3D·고도 프로필·X-Y·측면 프로필 공용 ---- */
/* 경로 위 조종방식 이름표: 방식이 바뀐 곳마다 (짧은 구간은 빼고 최대 25개) */
/* 경로 그림 범례: 오른쪽 세로 목록 (제목 = 색 기준) */
function modeLegend(lay, title = '비행조종방식', below = false) {
  const text = S.modes || title !== '비행조종방식' ? title : '경로 (조종방식 열 없음)';
  if (S.cfg.legendPos !== 'out') return { showlegend: true, legend: { title: { text }, itemsizing: 'constant' } };      // 그래프 안 (placeLegend)
  return below
    ? { showlegend: true, legend: { orientation: 'h', x: 0, xanchor: 'left', y: -0.14, yanchor: 'top', title: { text: text + '  ', side: 'left' }, itemsizing: 'constant' }, margin: Object.assign({}, lay.margin, { b: 90 }) }
    : { showlegend: true, legend: { orientation: 'v', x: 1.02, xanchor: 'left', y: 1, yanchor: 'top', title: { text }, itemsizing: 'constant' }, margin: Object.assign({}, lay.margin, { r: 150 }) };
}
function colorGroups(colorBy) {
  const V = S.grid.v;
  if (colorBy === 'phase') return PHASES.map((p, pi) => ({ name: p[1], color: p[2], test: i => S.ev.ph[i] === pi }));
  if (S.modes) return S.modes.values.map(v => ({ name: modeName(v), color: modeColor(v), test: i => V.mode[i] === v }));
  return [{ name: '전체', color: '#007aff', test: () => true }];
}
function groupTraces(idx, get, colorBy, base) {
  const out = [], markers = /markers/.test(base.mode || '');
  for (const gr of colorGroups(colorBy)) {
    const X = [], Y = [], Z = [], TX = [];
    const push = i => { X.push(get.x(i)); Y.push(get.y(i)); if (get.z) Z.push(get.z(i)); if (get.text) TX.push(get.text(i)); };
    let prevIn = false, any = false;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], inn = gr.test(i);
      if (inn) { if (!prevIn && k > 0 && !markers) push(idx[k - 1]); push(i); any = true; }
      else if (prevIn && !markers) { X.push(null); Y.push(null); if (get.z) Z.push(null); if (get.text) TX.push(''); }
      prevIn = inn;
    }
    if (!any) continue;
    const tr = Object.assign({ name: gr.name, legendgroup: gr.name, x: X, y: Y }, base);
    tr.line = { color: gr.color, width: base.width || 2.5 };
    if (markers) tr.marker = { color: gr.color, size: base.msize || 3, opacity: 0.7 };
    if (get.z) tr.z = Z;
    if (get.text) { tr.text = TX; tr.hoverinfo = 'text'; }
    delete tr.width; delete tr.msize;
    out.push(tr);
  }
  return out;
}
function ptHover(i) {
  const g = S.grid, V = g.v, alt = V.alt_msl || V.alt_wgs;
  return `${fmtT(g.t[i])}<br>위도 ${f(V.lat?.[i], 6)} 경도 ${f(V.lon?.[i], 6)}<br>고도 ${f(alt?.[i], 1)} m · RA ${f(V.radalt?.[i], 1)} m<br>GS ${f(V.gs?.[i], 1)} · EAS ${f(V.eas?.[i], 1)} km/h<br><b>${esc(modeName(V.mode?.[i]))}</b> · ${PHASES[S.ev.ph[i]][1]}`;
}
function stepIdx(a, b, max) { const st = Math.max(1, Math.ceil((b - a + 1) / max)), idx = []; for (let i = a; i <= b; i += st) idx.push(i); return idx; }
function trackTraces(a, b, colorBy, step = 1) {
  const V = S.grid.v;
  if (!V.lat || !V.lon) return [];
  const idx = []; for (let i = a; i <= b; i += step) idx.push(i);
  const alt = V.alt_msl || V.alt_wgs;
  const T = 'scatter';
  if (colorBy === 'alt' && alt)
    return [{ type: T, mode: 'markers', x: idx.map(i => V.lon[i]), y: idx.map(i => V.lat[i]), text: idx.map(ptHover), hoverinfo: 'text',
      marker: { size: 4, color: idx.map(i => alt[i]), colorscale: 'Viridis', showscale: true, colorbar: { title: { text: '고도 m' } } }, name: '고도' }];
  return groupTraces(idx, { x: i => V.lon[i], y: i => V.lat[i], text: ptHover }, colorBy, { type: T, mode: 'lines' });
}
/* 구간 선택: 전체 / 비행별(이륙 시작 1분 전 ~ 착륙활주 끝 1분 뒤) */
function flightRanges() {
  const g = S.grid, m = Math.round(60 / g.dt), out = [{ label: '전체', a: 0, b: g.N - 1 }];
  for (const e of S.ev.TO) {
    const ld = S.ev.LD.find(l => l.D > e.L);
    const a = Math.max(0, e.R - m), b = ld ? Math.min(g.N - 1, ld.E + m) : g.N - 1;
    out.push({ label: `비행 #${e.k} (${fmtT(g.t[a])} ~ ${fmtT(g.t[b])})`, a, b });
  }
  return out;
}
/* 보고서·발표 자료: 타임라인에서 구간을 골라 두었어도 "전체" 비행경로 */
function selectWholeRange() { const sel = $('#trkRange'); fillRangeSel(sel); const i = [...sel.options].findIndex(o => o.textContent === '전체'); if (i >= 0) sel.value = String(i); }
function fillRangeSel(sel) {
  const v = sel.value, R = flightRanges();
  if (S.view) { const { a, b } = viewIdx(); R.unshift({ label: `타임라인 선택 구간 (${fmtT(S.grid.t[a])} ~ ${fmtT(S.grid.t[b])})`, a, b }); }
  sel.innerHTML = R.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join('');
  if (sel._ver !== S.viewVer) { sel.value = '0'; sel._ver = S.viewVer; }       // 타임라인 구간이 바뀌면 그것을 고름
  else if (v && +v < R.length) sel.value = v;
  return R[+sel.value || 0];
}
function eventsIn(a, b) { const t0 = S.grid.t[a], t1 = S.grid.t[b]; return [...S.ev.TO.filter(e => e.pts.L.t >= t0 && e.pts.L.t <= t1), ...S.ev.LD.filter(e => e.pts.D.t >= t0 && e.pts.D.t <= t1)]; }
function altKeys() { return ['alt_msl', 'alt_wgs', 'radalt'].filter(k => S.grid.v[k]); }
function eventPointTraces(list) {
  const defs = { R: ['이륙시작', 'triangle-up', '#34c759'], L: ['이륙(WOW)', 'diamond', '#ff9500'], C: ['이륙완료', 'star', '#ffcc00'],
    A: ['접근 기준높이', 'triangle-down', '#af52de'], D: ['접지', 'x', '#ff3b30'], E: ['착륙활주 끝', 'square', FG()] };
  const out = [];
  for (const [key, [nm, sym, col]] of Object.entries(defs)) {
    const ps = list.map(e => e.pts[key] ? [e, e.pts[key]] : null).filter(p => p && isFinite(p[1].lat));
    if (!ps.length) continue;
    out.push({ type: 'scatter', mode: 'markers', name: nm, x: ps.map(p => p[1].lon), y: ps.map(p => p[1].lat),
      hovertext: ps.map(p => `${nm} ${p[0].k}<br>${fmtT(p[1].t)}<br>${f(p[1].lat, 6)}, ${f(p[1].lon, 6)}<br>GS ${f(p[1].gs, 1)} km/h`), hoverinfo: 'text',
      marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: 1 } } });
  }
  return out;
}
function geoLayout(lat0) {
  const c = Math.cos((lat0 || 0) * Math.PI / 180) || 1;
  return { margin: { l: 70, r: 20, t: 20, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.12 },
    xaxis: { title: { text: '경도 (°)' }, tickformat: '.4f' }, yaxis: { title: { text: '위도 (°)' }, tickformat: '.4f', scaleanchor: 'x', scaleratio: 1 / c } };
}
function renderTrack() {
  const g = S.grid, V = g.v;
  const r = fillRangeSel($('#trkRange'));
  const ak = altKeys(), asel = $('#trkAlt'), av = asel.value;
  asel.innerHTML = ak.map(k => `<option value="${k}">${esc(S.sig[k].label)}</option>`).join('');
  if (ak.includes(av)) asel.value = av;
  const altK = asel.value, alt = V[altK];
  const colorBy = $('input[name=trkColor]:checked').value, cb2 = colorBy === 'alt' ? 'mode' : colorBy;
  const evs = $('#trkEvents').checked ? eventsIn(r.a, r.b) : [];
  // ① 평면 경로
  if (!V.lat || !V.lon) { note($('#trkPlot'), '위도·경도 열을 지정하세요.'); note($('#trk3d'), ''); }
  else {
    clearNote($('#trkPlot'));
    const idx = stepIdx(r.a, r.b, PATH_PTS), st = idx[1] - idx[0] || 1;
    const data = [...rwyTraces(), ...trackTraces(r.a, r.b, colorBy, st), ...eventPointTraces(evs)];
    const lay = geoLayout(V.lat[r.a] || V.lat.find(isFinite));
    lay.title = { text: '평면 경로 (가로=경도, 세로=위도)', font: { size: 12 } }; lay.margin.t = 34;
    if (colorBy !== 'alt') Object.assign(lay, modeLegend(lay, colorBy === 'phase' ? '비행구간' : '비행조종방식'));
    mapImages(lay);
    drawPlot($('#trkPlot'), data, lay);
    // ② 3D 경로 — 평면·고도 프로필을 먼저 보이고 바로 뒤에 그림 (WebGL 을 만드는 데 시간이 걸림, 그래픽 카드 없는 PC·VDI)
    if (!alt) note($('#trk3d'), '고도 열이 없습니다.');
    else { S._t3dDone = 0; cancelAnimationFrame(S._t3d); const G0 = S.grid; S._t3d = requestAnimationFrame(() => setTimeout(() => {
      if (S.grid !== G0 || curTab !== 'trk') { S._t3dDone = performance.now(); return; }   // 그 사이 다시 분석·파일 빼기·탭 바꿈
      clearNote($('#trk3d'));
      const i3 = stepIdx(r.a, r.b, 4000);   // 3D 는 전체 모양 보기용 (WebGL 부담)
      let lo = [Infinity, -Infinity], la = [Infinity, -Infinity], al = [Infinity, -Infinity];
      for (const i of i3) { const x = V.lon[i], y = V.lat[i], z = alt[i]; if (isFinite(x)) { lo = [Math.min(lo[0], x), Math.max(lo[1], x)]; la = [Math.min(la[0], y), Math.max(la[1], y)]; } if (isFinite(z)) al = [Math.min(al[0], z), Math.max(al[1], z)]; }
      const ex = Math.max(0.1, +$('#trkEx').value || 1);
      const dx = (lo[1] - lo[0]) * 111320 * Math.cos(la[0] * Math.PI / 180), dy = (la[1] - la[0]) * 111320, dz = (al[1] - al[0]) * ex;
      const mx = Math.max(dx, dy, dz, 1);
      const d3 = colorBy === 'alt'
        ? [{ type: 'scatter3d', mode: 'lines', x: i3.map(i => V.lon[i]), y: i3.map(i => V.lat[i]), z: i3.map(i => alt[i]), text: i3.map(ptHover), hoverinfo: 'text', name: '고도',
            line: { width: 5, color: i3.map(i => alt[i]), colorscale: 'Viridis' } }]
        : groupTraces(i3, { x: i => V.lon[i], y: i => V.lat[i], z: i => alt[i], text: ptHover }, cb2, { type: 'scatter3d', mode: 'lines', width: 5 });
      d3.unshift(...airspace3d(al[0]));
      d3.unshift({ type: 'scatter3d', mode: 'lines', name: '지면 투영', x: i3.map(i => V.lon[i]), y: i3.map(i => V.lat[i]), z: i3.map(() => al[0]), line: { color: '#bdc1c6', width: 2 }, hoverinfo: 'skip', showlegend: false });
      const D3 = { R: ['이륙시작', '#34c759'], L: ['이륙', '#ff9500'], C: ['이륙완료', '#ffcc00'], A: ['접근 기준높이', '#af52de'], D: ['접지', '#ff3b30'], E: ['착륙활주 끝', FG()] };
      for (const [k, [nm, col]] of Object.entries(D3)) {
        const ps = evs.map(e => e.pts[k]).filter(p => p && isFinite(p.lat));
        if (ps.length) d3.push({ type: 'scatter3d', mode: 'markers', name: nm, x: ps.map(p => p.lon), y: ps.map(p => p.lat), z: ps.map(p => p[altK]),
          hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { size: 5, color: col } });
      }
      drawPlot($('#trk3d'), d3, {
        margin: { l: 0, r: 0, t: 34, b: 0 }, title: { text: `3D 경로 (수직 ${ex}배 과장)`, font: { size: 12 } }, showlegend: false,
        scene: { aspectmode: 'manual', aspectratio: { x: dx / mx, y: dy / mx, z: Math.max(dz / mx, 0.05) },
          xaxis: { title: { text: '경도' }, tickformat: '.3f' }, yaxis: { title: { text: '위도' }, tickformat: '.3f' }, zaxis: { title: { text: S.sig[altK].label + ' (m)' } } },
      });
      S._t3dDone = performance.now();
    }, 0)); }
  }
  // ③ 고도 프로필 (가로 = 이동 거리)
  if (!alt || !V.gs) { note($('#trkProf'), '고도·GS 열이 있어야 그립니다.'); return; }
  clearNote($('#trkProf'));
  const cd = cumDist(r.a, r.b), idx = stepIdx(r.a, r.b, PATH_PTS);
  const T = 'scatter';
  const data = groupTraces(idx, { x: i => cd[i - r.a] / 1000, y: i => alt[i], text: ptHover }, cb2, { type: T, mode: 'lines' });
  // 더 그릴 신호: 고도 위 편집기 ◧ 왼쪽(고도와 같은 눈금) / ◨ 오른쪽(따로 눈금). 기본 = 레이더 고도 (v0.26 → v0.27 편집)
  if (!S.prAxes) S.prAxes = { L: V.radalt ? ['radalt'] : [], R: [] };
  const PC = ['#3c4043', '#9334e6', '#ff9500', '#129eaf', '#c93400', '#d01884'], prL = S.prAxes.L.filter(k => V[k] && k !== altK), prR = S.prAxes.R.filter(k => V[k] && k !== altK), prCol = {};
  const idx2 = stepIdx(r.a, r.b, 6000);     // 더 그리는 선은 WebGL 없이 (보조 축과 WebGL 을 같이 쓰면 다시 그릴 때 셰이더 오류, v0.27.1)
  [...prL, ...prR].forEach((k, j) => { prCol[k] = k === 'radalt' ? FG() : PC[j % PC.length];
    data.push({ type: 'scatter', mode: 'lines', name: S.sig[k].label + (prR.includes(k) ? ' (오른쪽 축)' : ''), x: idx2.map(i => cd[i - r.a] / 1000), y: idx2.map(i => V[k][i]), yaxis: prR.includes(k) ? 'y2' : 'y',
      line: { color: prCol[k], width: 1.4, dash: prR.includes(k) ? 'dash' : 'dot' }, hoverinfo: 'x+y+name' }); });
  axisChips($('#prAxEd'), S.prAxes, () => { saveLS('fta.prAxes', S.prAxes); renderTrack(); }, { color: k => prCol[k] });
  const defs = { R: ['이륙시작', 'triangle-up', '#34c759'], L: ['이륙', 'diamond', '#ff9500'], C: ['이륙완료', 'star', '#ffcc00'], A: ['접근 기준높이', 'triangle-down', '#af52de'], D: ['접지', 'x', '#ff3b30'], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const ps = evs.map(e => e.pts[k]).filter(p => p && p.i >= r.a && p.i <= r.b);
    if (ps.length) data.push({ type: 'scatter', mode: 'markers', name: nm, x: ps.map(p => cd[p.i - r.a] / 1000), y: ps.map(p => p[altK]), hovertext: ps.map(p => `${nm}<br>${fmtT(p.t)}`), hoverinfo: 'text', marker: { symbol: sym, size: 11, color: col } });
  }
  const asShapes = [], asAnn = [];
  if (altK === 'alt_msl' || altK === 'alt_wgs') airspaces().filter(a => a.check).forEach((a, i) => { const L = asLimits(a), col = asColor(a, i);
    for (const [z, nm] of [[L.hi, '상한'], [L.lo, '하한']]) if (isFinite(z)) { asShapes.push({ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: z, y1: z, line: { color: col, width: 1.5, dash: 'dash' } });
      asAnn.push({ xref: 'paper', x: 1, y: z, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `${esc(a.name || '공역')} ${nm} ${nm === '상한' ? a.ceil : a.floor} ${a.unit || 'ft'}`, font: { size: 10, color: col } }); } });
  drawPlot($('#trkProf'), data, { margin: { l: 70, r: prR.length ? 70 : 20, t: 34, b: 50 }, title: { text: '고도 프로필 (가로 = 이동 거리, GS 적분)', font: { size: 12 } }, hovermode: 'closest', shapes: asShapes, annotations: asAnn,
    legend: { orientation: 'h', y: -0.25 }, xaxis: { title: { text: '이동 거리 (km)' } }, yaxis: { title: { text: [altK, ...prL].map(k => S.sig[k].label + ((S.sig[k].unit || 'm') === 'm' ? '' : ` [${S.sig[k].unit}]`)).join(' · ') + ' (m)' }, rangemode: 'tozero' },
    ...(prR.length ? { yaxis2: { overlaying: 'y', side: 'right', showgrid: false, rangemode: 'tozero', title: { text: prR.map(k => S.sig[k].label + (S.sig[k].unit ? ` [${S.sig[k].unit}]` : '')).join(' · ') } } } : {}) });
  renderAsCheck();
}
/* ---------- 교차 그래프 (X-Y) ---------- */
const XY_PRESETS = [['alt_msl', 'eas', '고도-EAS (비행영역)'], ['gs', 'eas', 'EAS-GS'], ['radalt', 'gs', '레이더고도-GS (이착륙)'], ['alt_msl', 'gs', '고도-GS'],
  ['aoa', 'eas', '받음각-EAS'], ['nz', 'eas', '하중계수-EAS (V-n)'], ['aos', 'roll', '옆미끄럼각-롤각'], ['aoa', 'pitch', '받음각-피치각']];
function renderXY() {
  const g = S.grid, V = g.v, keys = Object.keys(V);
  const r = fillRangeSel($('#xyRange'));
  const sel = $('#xyX'), xv = sel.value || (V.eas ? 'eas' : keys[0]);
  sel.innerHTML = keys.map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ' [' + esc(S.sig[k].unit) + ']' : ''}</option>`).join('');
  sel.value = keys.includes(xv) ? xv : keys[0];
  if (!S.xyAxes) S.xyAxes = { L: [V.alt_msl ? 'alt_msl' : keys[0]], R: [] };
  axisChips($('#xyAxEd'), S.xyAxes, () => { saveLS('fta.xyAxes', S.xyAxes); renderXY(); });
  $('#xyPresets').innerHTML = XY_PRESETS.filter(([y, x]) => V[x] && V[y]).map(([y, x, nm]) => `<button class="btn sub" data-xy="${x},${y}" style="margin:2px">${nm}</button>`).join('');
  const zs = $('#xyZ'), zv = zs.value;
  zs.innerHTML = '<option value="">없음 (2D)</option>' + keys.map(k => `<option value="${esc(k)}">${esc(S.sig[k].label)}${S.sig[k].unit ? ' [' + esc(S.sig[k].unit) + ']' : ''}</option>`).join('');
  zs.value = keys.includes(zv) ? zv : '';
  const xk = sel.value, X = V[xk];
  const colorBy = $('input[name=xyColor]:checked').value, mode = $('#xyLines').checked ? 'lines' : 'markers';
  if (zs.value) { renderXY3d(xk, zs.value, colorBy, mode, r); return; }
  { const dv = $('#xyPlot'); if (dv._is3d && dv.data) { Plotly.purge(dv); dv._pq = null; dv._spBound = dv._lbBound = false; } }      // 3D → 2D
  const SYM = ['circle', 'diamond', 'square', 'triangle-up', 'cross', 'x'];
  const data = [];
  let j = 0;
  const nY = Math.max(1, S.xyAxes.L.filter(k => V[k]).length + S.xyAxes.R.filter(k => V[k]).length);
  for (const sd of ['L', 'R']) for (const yk of S.xyAxes[sd].filter(k => V[k])) {
    const Y = V[yk], ya = sd === 'R' ? 'y2' : 'y', sym = SYM[j % SYM.length], nm = S.sig[yk].label;
    const idx = stepIdx(r.a, r.b, mode === 'markers' ? Math.max(800, Math.floor(XY_PTS / nY)) : XY_PTS).filter(i => isFinite(X[i]) && isFinite(Y[i]));     // 점 그림은 그림 하나에 합쳐 8000 점까지 (점마다 화면 요소, v0.29)
    const hov = i => `${esc(S.sig[xk].label)} ${f(X[i], 2)}<br>${esc(nm)} ${f(Y[i], 2)}<br>${ptHover(i)}`;
    if (colorBy === 'time') data.push({ type: 'scatter', mode, x: idx.map(i => X[i]), y: idx.map(i => Y[i]), text: idx.map(hov), hoverinfo: 'text', name: nm, yaxis: ya,
      marker: { size: 4, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: 1, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], text: hov }, colorBy, { type: 'scatter', mode, msize: 4, width: 1.5 })) {
      tr.yaxis = ya; tr.marker = Object.assign(tr.marker || {}, { symbol: sym }); tr.name = (S.xyAxes.L.length + S.xyAxes.R.length > 1 ? nm + ' · ' : '') + tr.name; data.push(tr);
    }
    j++;
  }
  const t = ks => ks.filter(k => S.sig[k]).map(k => S.sig[k].label + (S.sig[k].unit ? ` (${S.sig[k].unit})` : '')).join(' · ');
  const lay = { margin: { l: 70, r: S.xyAxes.R.length ? 70 : 20, t: 20, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.15, itemsizing: 'constant' },
    xaxis: { title: { text: t([xk]) } }, yaxis: { title: { text: t(S.xyAxes.L) } } };
  if (S.xyAxes.R.length) lay.yaxis2 = { overlaying: 'y', side: 'right', title: { text: t(S.xyAxes.R) }, showgrid: false };
  drawPlot($('#xyPlot'), data, lay);
}
/* 교차 그래프 Z축 (v0.31): X·Y·Z 3D 점(선). 색 구분은 2D 와 같음. WebGL 그림판이라 탭을 떠나면 비움 */
function renderXY3d(xk, zk, colorBy, mode, r) {
  const g = S.grid, V = g.v, X = V[xk], Z = V[zk], div = $('#xyPlot');
  const ys = [...S.xyAxes.L, ...S.xyAxes.R].filter(k => V[k]);
  if (!ys.length) { note(div, '세로(Y) 신호를 하나 이상 고르세요.'); return; }
  clearNote(div);
  if (div.data && !div._is3d) { Plotly.purge(div); div._pq = null; div._spBound = div._lbBound = false; }      // 2D → 3D 바꿀 때 그림판 새로
  const lab = k => S.sig[k].label + (S.sig[k].unit ? ` (${S.sig[k].unit})` : '');
  const SYM = ['circle', 'diamond', 'square', 'cross', 'x'], data = [];
  ys.forEach((yk, j) => {
    const Y = V[yk], nm = S.sig[yk].label, sym = SYM[j % SYM.length];
    const idx = stepIdx(r.a, r.b, Math.max(1000, Math.floor(XY_PTS / ys.length))).filter(i => isFinite(X[i]) && isFinite(Y[i]) && isFinite(Z[i]));
    const hov = i => `${esc(S.sig[xk].label)} ${f(X[i], 2)}<br>${esc(nm)} ${f(Y[i], 2)}<br>${esc(S.sig[zk].label)} ${f(Z[i], 2)}<br>${ptHover(i)}`;
    if (colorBy === 'time') data.push({ type: 'scatter3d', mode, name: nm, x: idx.map(i => X[i]), y: idx.map(i => Y[i]), z: idx.map(i => Z[i]), text: idx.map(hov), hoverinfo: 'text',
      marker: { size: 2.5, symbol: sym, color: idx.map(i => (g.t[i] - S.t0) / 60), colorscale: 'Turbo', showscale: j === 0, colorbar: { title: { text: '경과(분)' } } }, line: { width: 2, color: '#aeaeb2' } });
    else for (const tr of groupTraces(idx, { x: i => X[i], y: i => Y[i], z: i => Z[i], text: hov }, colorBy, { type: 'scatter3d', mode, msize: 2.5, width: 3 })) {
      tr.marker = Object.assign(tr.marker || {}, { symbol: sym }); if (ys.length > 1) tr.name = nm + ' · ' + tr.name; data.push(tr);
    }
  });
  drawPlot(div, data, { margin: { l: 0, r: 0, t: 10, b: 0 }, legend: { orientation: 'h', y: -0.02, itemsizing: 'constant' },
    scene: { aspectmode: 'cube', xaxis: { title: { text: lab(xk) } }, yaxis: { title: { text: ys.map(lab).join(' · ') } }, zaxis: { title: { text: lab(zk) } } } });
}
/* ---------- 이착륙 측면 프로필: 높이 vs 활주로 거리, 기준높이·활공각 ---------- */
/* 이착륙 경로 (v0.26): 진행 방향이 왼쪽 → 오른쪽이 되도록 활주로(또는 활주 방향) 기준으로 돌려 그림.
 * 위 = 평면 경로 (가로 = 진행 거리, 세로 = 중심선 편차, + = 오른쪽), 아래 = 높이 (레이더 고도 · 고도 − 지면). 두 칸은 가로축을 같이 씀.
 * 가로 0 = 쓴 활주로의 시단 (활주로가 없으면 이륙은 이륙 시작, 착륙은 접지) */
function evtFrame(e, i0, i1) {
  const g = S.grid, V = g.v, G = e.rwy;
  if (G && V.lat && V.lon) return { pos: i => rwyPos(G, V.lat[i], V.lon[i], e.dir), x0: 0, len: G.len, name: `활주로 ${e.dir > 0 ? G.n1 : G.n2} 시단`, hdg: e.dir > 0 ? G.hdg : (G.hdg + 180) % 360 };
  if (V.lat && V.lon) {           // 활주로 없음: 활주 구간의 처음 → 끝 방향
    const [p, q] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
    const ok = i => isFinite(V.lat[i]) && isFinite(V.lon[i]);
    if (ok(p) && ok(q) && hav(V.lat[p], V.lon[p], V.lat[q], V.lon[q]) > 20) {
      const ky = 111320, kx = ky * Math.cos(V.lat[p] * D2R), en = i => [(V.lon[i] - V.lon[p]) * kx, (V.lat[i] - V.lat[p]) * ky];
      const d = en(q), L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L];
      return { pos: i => { if (!ok(i)) return { along: NaN, cross: NaN }; const a = en(i); return { along: a[0] * u[0] + a[1] * u[1], cross: a[0] * u[1] - a[1] * u[0] }; },
        x0: 0, len: NaN, name: e.type === 'to' ? '이륙 시작' : '접지', hdg: (Math.atan2(u[0], u[1]) * R2D + 360) % 360 };
    }
  }
  if (V.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDist(i0, i1), off = cd[base - i0] || 0;
    return { pos: i => ({ along: cd[Math.min(i1, Math.max(i0, i)) - i0] - off, cross: NaN }), x0: 0, len: NaN, name: `${e.type === 'to' ? '이륙 시작' : '접지'} (GS 적분)`, hdg: NaN, noPlan: true };
  }
  return null;
}
/* AGL (v0.50, 사용자 정의): 이착륙 높이 = 지금 WGS84 고도 − 활주로 중앙점 WGS84 고도
 *   중앙점 고도는 활주로 설정의 '중앙점 WGS84 고도' (측량값). 비어 있으면 자료에서 추정: 활주(지상) 중 WGS84 고도 − 레이더 고도의 중앙값 */
function rwyElev(e) {
  const g = S.grid, V = g.v; if (!V.alt_wgs) return null;
  if (e.rwy && isFinite(e.rwy.elev)) return { v: e.rwy.elev, src: '활주로 설정' };
  const [a, b] = e.type === 'to' ? [e.R, e.L] : [e.D, e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt))];
  const xs = []; for (let i = Math.max(0, a); i <= Math.min(g.N - 1, b); i++) { const h = V.alt_wgs[i], r = V.radalt ? V.radalt[i] : 0; if (isFinite(h) && isFinite(r)) xs.push(h - r); }
  if (!xs.length) return null; xs.sort((x, y) => x - y);
  return { v: xs[xs.length >> 1], src: '자료 추정 (지상 활주 WGS84 − RALT)' };
}
function aglOf(e) { const el = rwyElev(e), A = S.grid.v.alt_wgs; return el ? { f: i => A[i] - el.v, el } : null; }
/* 경로 · 높이 변화 그림 구간 (v0.50, 사용자 요청)
 *   이륙: 이륙대기점(브레이크 해제, 없으면 이륙시작) ~ 반대쪽 활주로 끝(EOR) + 216 m
 *   착륙: 진입 쪽 활주로 끝(EOR) 216 m 앞 ~ 완전 정지 (없으면 착륙활주 끝)
 *   활주로가 없거나 그 지점을 못 찾으면: 이륙 ~ 높이 15 m, 착륙 = 접지 전 높이 15 m 부터 */
const PROF_H = 15, PROF_EOR = 216;
/* 이륙 정보 (v0.50, 사용자 요청) — 모두 이륙대기점(브레이크 해제, 없으면 이륙시작)부터
 *   지상활주 거리: → 좌 · 우 주륜 WOW 가 모두 떨어진 순간 (주륜 열이 없으면 모든 바퀴 이륙)
 *   RALT 15 m 거리: → 레이더 고도가 처음 15 m 이상
 *   이륙대기점 ↔ 활주로 EOR: 시작 쪽 활주로 끝에서 활주로 방향 거리 · 직선 거리 · 중심선 편차 */
function toInfo(e) {
  if (!e || e.type !== 'to') return null;
  const g = S.grid, V = g.v, rb = e.pts.r_brake, a = rb && rb.i >= 0 ? rb.i : e.R;
  const ws = ['wow_l', 'wow_r'].map(k => e.wh && e.wh[k]).filter(Boolean), m = ws.length ? ws.reduce((x, y) => (y.t > x.t ? y : x)) : null;
  const mi = m ? m.i : e.L, d = (i, j) => ({ i: j, t: g.t[j], gs: distGS(i, j), geo: distGeo(i, j) });
  let r15 = -1; if (V.radalt) for (let i = a, n = Math.min(g.N - 1, e.L + Math.round(300 / g.dt)); i <= n; i++) if (V.radalt[i] >= PROF_H && i >= e.L - Math.round(2 / g.dt)) { r15 = i; break; }
  let hold = null; const G = e.rwy;
  if (G && V.lat && V.lon && isFinite(V.lat[a]) && isFinite(V.lon[a])) {
    const q = rwyPos(G, V.lat[a], V.lon[a], e.dir), [la, lo] = e.dir > 0 ? [G.la1, G.lo1] : [G.la2, G.lo2];
    hold = { along: q.along, cross: q.cross, direct: hav(V.lat[a], V.lon[a], la, lo), end: e.dir > 0 ? G.n1 : G.n2 };
  }
  return { a, aName: rb ? '브레이크 해제' : '이륙시작', main: Object.assign(d(a, mi), { src: ws.length === 2 ? '좌 · 우 주륜 모두' : ws.length ? `${ws.length === 1 && e.wh.wow_l ? '좌' : '우'} 주륜만 있음` : '주륜 WOW 없음 → 모든 바퀴 이륙' }),
    r15: r15 >= 0 ? d(a, r15) : null, hold };
}
function profRange(e, i0, i1, F, hOf) {
  const g = S.grid, lim = Math.round(300 / g.dt), lo = F.noPlan ? i0 : 0, hi = F.noPlan ? i1 : g.N - 1, cl = i => Math.min(hi, Math.max(lo, i));     // 위경도 좌표면 탭 시간 창 밖(정지 등)도 그림
  const rwy = e.rwy && isFinite(F.len), al = i => F.pos(i).along;
  if (e.type === 'to') {
    const rb = e.pts && e.pts.r_brake, a = rb && rb.i >= 0 ? rb.i : e.R, aName = rb ? '이륙대기' : '이륙시작';
    if (rwy) { const X = F.len + PROF_EOR; for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) { const x = al(i); if (isFinite(x) && x >= X) return { a: cl(a), b: cl(i), aName, bName: `반대쪽 EOR + ${PROF_EOR} m` }; } }
    let b = -1; for (let i = e.L; i <= Math.min(hi, e.L + lim); i++) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { b = i; break; } }
    return { a: cl(a), b: cl(b >= 0 ? b : e.C > 0 ? e.C : e.L), aName, bName: b >= 0 ? `높이 ${PROF_H} m${rwy ? ' (EOR + 216 m 전에 자료 끝)' : ''}` : e.C > 0 ? '이륙완료' : '이륙' };
  }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D, bName = e.stop ? '정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝';
  if (rwy) {      // 접지에서 거꾸로: 시단 거리가 처음 −216 m 아래로 내려가는 곳 = 진입 쪽 EOR 216 m 앞
    for (let i = e.D; i > Math.max(lo + 1, e.D - lim); i--) { const q = al(i), r = al(i - 1); if (isFinite(q) && isFinite(r) && q >= -PROF_EOR && r < -PROF_EOR) return { a: cl(i), b: cl(b), aName: `진입 EOR − ${PROF_EOR} m`, bName }; }
  }
  let a = -1; for (let i = e.D - 1; i > Math.max(lo, e.D - lim); i--) { const x = hOf(i); if (isFinite(x) && x >= PROF_H) { a = i; break; } }
  return { a: cl(a >= 0 ? a : e.A > 0 ? e.A : e.D), b: cl(b), aName: a >= 0 ? `높이 ${PROF_H} m (EOR − 216 m 지점 못 찾음)` : '접근 기준높이', bName };
}
function renderSideProfile(e, i0, i1) {
  const div = $('#evtProf'), g = S.grid, V = g.v, c = S.cfg;
  const F = evtFrame(e, i0, i1);
  const hk = V.alt_msl ? 'alt_msl' : V.alt_wgs ? 'alt_wgs' : null;
  if (!F) { note(div, '위치(위도·경도) 또는 GS 열이 없습니다.'); return; }
  if (!V.radalt && !hk) { note(div, '높이(레이더 고도·고도) 열이 없습니다.'); return; }
  clearNote(div);
  const gref = hk ? V[hk][e.type === 'to' ? e.L : e.D] - (V.radalt && isFinite(V.radalt[e.type === 'to' ? e.L : e.D]) ? V.radalt[e.type === 'to' ? e.L : e.D] : 0) : 0;   // (WGS84 고도가 없을 때만) 지면 고도 = 이륙(접지) 순간 고도 − RA
  const AG = aglOf(e);                // v0.50: AGL = WGS84 고도 − 활주로 중앙점 WGS84 고도
  const hOf = i => V.radalt && isFinite(V.radalt[i]) ? V.radalt[i] : AG ? AG.f(i) : hk ? V[hk][i] - gref : NaN;
  const PR = profRange(e, i0, i1, F, hOf); div._prof = PR;
  const idx = stepIdx(PR.a, PR.b, 6000), P = new Map(idx.map(i => [i, F.pos(i)]));
  const pp = i => P.get(i) || F.pos(i), xOf = i => pp(i).along;
  const data = [], mk = [];
  if (!F.noPlan) data.push(...groupTraces(idx, { x: xOf, y: i => pp(i).cross, text: ptHover }, 'mode', { type: 'scatter', mode: 'lines', width: 3, xaxis: 'x', yaxis: 'y' }));
  if (V.radalt) data.push({ type: 'scatter', mode: 'lines', name: 'RALT (레이더 고도)', x: idx.map(xOf), y: idx.map(i => V.radalt[i]), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[0], width: 2 } });
  if (AG) data.push({ type: 'scatter', mode: 'lines', name: `AGL (WGS84 − 활주로 중앙 ${f(AG.el.v, 1)} m)`, x: idx.map(xOf), y: idx.map(AG.f), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[7], width: 1.8, dash: 'dash' } });
  else if (hk) data.push({ type: 'scatter', mode: 'lines', name: `${S.sig[hk].label} − 지면 (WGS84 고도 없음)`, x: idx.map(xOf), y: idx.map(i => V[hk][i] - gref), text: idx.map(ptHover), hoverinfo: 'text',
    xaxis: 'x', yaxis: 'y2', line: { color: seriesPal()[7], width: 1.6, dash: 'dash' } });
  const xs = idx.map(xOf).filter(isFinite); if (!xs.length) { note(div, '위치 값이 없습니다.'); return; }
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const shapes = [];
  if (isFinite(F.len)) {
    const w = Math.max(+c.rwyWidth || 45, 1);
    if (!F.noPlan) shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: -w / 2, y1: w / 2, layer: 'below', fillcolor: 'rgba(128,134,139,0.28)', line: { color: '#8e8e93', width: 1 } },
      { type: 'line', xref: 'x', yref: 'y', x0: 0, x1: F.len, y0: 0, y1: 0, layer: 'below', line: { color: '#fff', width: 1, dash: 'dash' } });
    for (const xe of [0, F.len]) shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: xe, x1: xe, y0: 0, y1: 1, layer: 'below', line: { color: '#8e8e93', width: 1, dash: 'dot' } });     // EOR (양 끝)
  }
  const defs = e.type === 'to' ? { R: ['이륙시작', 'triangle-up', '#34c759'], L: ['이륙', 'diamond', '#ff9500'], C: ['이륙완료', 'star', '#ffcc00'] }
    : { A: ['접근 기준높이', 'triangle-down', '#af52de'], D: ['접지', 'x', '#ff3b30'], E: ['착륙활주 끝', 'square', FG()] };
  for (const [k, [nm, sym, col]] of Object.entries(defs)) {
    const p = e.pts[k]; if (!p || F.noPlan || !(p.i >= PR.a && p.i <= PR.b)) continue;
    const q = F.pos(p.i), h = V.radalt && isFinite(p.radalt) ? p.radalt : hk ? p[hk] - gref : NaN;
    const ht = [`${nm}<br>${fmtT(p.t)}<br>거리 ${f(q.along, 1)} m${isFinite(q.cross) ? ` · 편차 ${f(q.cross, 1)} m` : ''} · 높이 ${f(h, 1)} m`];
    if (!F.noPlan) mk.push({ type: 'scatter', mode: 'markers', name: nm, legendgroup: nm, x: [q.along], y: [q.cross], xaxis: 'x', yaxis: 'y', hovertext: ht, hoverinfo: 'text', marker: { symbol: sym, size: 12, color: col, line: { color: '#fff', width: 1 } } });
  }
  data.push(...mk);
  const cr = idx.map(i => Math.abs(pp(i).cross)).filter(isFinite), cm = Math.max(30, (+c.rwyWidth || 45) * 0.8, cr.length ? Math.max(...cr) * 1.15 : 0);
  const pad = (x1 - x0) * 0.03;
  const lay = { margin: { l: 70, r: 20, t: 30, b: 50 }, hovermode: 'closest', shapes, legend: { orientation: 'h', y: -0.1, _keep: 1 },
    xaxis: { anchor: 'y2', range: [x0 - pad, x1 + pad], title: { text: `진행 거리 (m, 0 = ${F.name}, 왼쪽 → 오른쪽으로 진행)` }, zeroline: true },
    yaxis: { domain: F.noPlan ? [0.99, 1] : [0.56, 1], range: [-cm, cm], fixedrange: true, title: { text: '중심선 편차 (m, + 오른쪽)' }, zeroline: false, visible: !F.noPlan },
    yaxis2: { domain: [0, F.noPlan ? 0.94 : 0.44], rangemode: 'tozero', fixedrange: true, title: { text: '높이 (m)' } },
    annotations: [
      ...(F.noPlan ? [] : [{ xref: 'paper', yref: 'paper', x: 0, y: 1.0, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>평면 경로</b> (${e.type === 'to' ? '이륙' : '착륙'} #${e.k}, 색 = 조종방식${isFinite(F.hdg) ? `, 진행 방위 ${f(F.hdg, 0)}°` : ''})`, font: { size: 12 } }]),
      { xref: 'paper', yref: 'paper', x: 0, y: F.noPlan ? 0.94 : 0.44, xanchor: 'left', yanchor: 'bottom', showarrow: false, text: `<b>높이 변화</b> (${[V.radalt ? 'RALT' : '', AG ? `AGL: 활주로 중앙 ${f(AG.el.v, 1)} m ${AG.el.src === '활주로 설정' ? '입력' : '추정'}` : hk ? S.sig[hk].label + ' − 지면 ' + f(gref, 1) + ' m' : ''].filter(Boolean).join(' · ')}) · ${PR.aName} → ${PR.bName}`, font: { size: 12 } }] };
  drawPlot(div, data, lay);
}
/* 이착륙 바람 (v0.26, v0.35 AC 25-7D 기준): 정풍(+ = 앞에서) · 측풍(+ = 오른쪽에서) 성분. 쓸 수 있는 것부터:
 *  ① 풍속·풍향 열 (측정, 지상 기상대 등)  ② 공중 바람 추정 (GS·항적 − TAS·기수방위, TAS > 60 km/h)  ③ 정풍만: TAS − GS (활주 중, 대기속도 > 40 km/h)
 * 기준 방위 = 쓴 활주로 방위 (없으면 활주 방향)
 * 모든 값은 10 m 높이로 보정 (AC 25-7D 3.1.5 · 9.5.2.3.5, 14 CFR 25.21(f)): V10 = V × (10 / H)^(1/7)
 *   ① H = 풍속계 높이(설정 windH)  ②③ H = 기체 높이 + 대기자료 센서의 지상 높이(windAdsH). H 는 5 ft 이상만 씀 */
const windK10 = H => Math.pow(10 / Math.max(WIND_HMIN, H), 1 / 7);
function evtHeight(e) {            // 지면 위 높이 (이착륙 탐지와 같은 정의)
  const V = S.grid.v, alt = V.alt_msl || V.alt_wgs;
  if (e.type === 'to') return S.cfg.toRef === 'radalt' && V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.L]) : null;
  return V.radalt ? (i => V.radalt[i]) : alt ? (i => alt[i] - alt[e.D]) : null;
}
function evtWind(e, i0, i1) {
  const g = S.grid, V = g.v, c = S.cfg, F = evtFrame(e, i0, i1), hd = F && isFinite(F.hdg) ? F.hdg : NaN;
  const T = [], src = { meas: [[], []], est: [[], []], tg: [] };
  const tas = V.tas || V['w:tas'], E = V.eas || V.cas || tas, k1 = Math.max(1, Math.round(0.5 / g.dt));
  const h = evtHeight(e), kM = windK10(+c.windH), kA = i => { const x = h ? h(i) : NaN; return windK10((isFinite(x) ? Math.max(0, x) : 0) + (+c.windAdsH)); };
  const comp = (ws, wd, k) => isFinite(hd) && isFinite(ws) && isFinite(wd) ? [k * ws * Math.cos((wd - hd) * D2R), k * ws * Math.sin((wd - hd) * D2R)] : [NaN, NaN];
  for (let i = i0; i <= i1; i++) {
    T.push(g.t[i]);
    const ka = kA(i);
    const m = V.wspd && V.wdir ? comp(V.wspd[i], V.wdir[i], kM) : [NaN, NaN];
    const s = V['w:ws'] && V['w:wd'] ? comp(V['w:ws'][i], V['w:wd'][i], ka) : [NaN, NaN];
    src.meas[0].push(m[0]); src.meas[1].push(m[1]); src.est[0].push(s[0]); src.est[1].push(s[1]);
    let d = NaN;
    if (tas && V.gs && E[i] > 40 && V.gs[i] > 20) {      // ±0.5 s 평균
      let sm = 0, n = 0; for (let j = Math.max(i0, i - k1); j <= Math.min(i1, i + k1); j++) { const x = tas[j] - V.gs[j]; if (isFinite(x) && E[j] > 40) { sm += x; n++; } }
      if (n) d = ka * sm / n;
    }
    src.tg.push(d);
  }
  const has = a => a.some(isFinite);
  return { T, i0, hd, F, meas: has(src.meas[0]) ? src.meas : null, est: has(src.est[0]) ? src.est : null, tg: has(src.tg) ? src.tg : null };
}
/* AC 25-7D Chg 1 9.5.2.3.5 · 9.5.2.3.7 바람 평균 구간 (v0.35)
 *   이륙: 브레이크 해제(이륙시작) ~ 50 ft,  착륙: 50 ft ~ 시험 끝(완전 정지, 없으면 착륙활주 끝 · 터치앤고면 자료가 있는 끝)
 *   자료가 늦게 시작하거나 일찍 끝나면 유효 자료의 처음 · 끝까지 (AC 허용: "any low speed above which all data … are available")
 *   평균 = ∫V dt / (유효 자료 시간),  돌풍 = 가운데 이동평균(gustSec, ≥ 1 s · 기본 3 s)의 최대 |값| — 같은 구간 */
const FT50 = 15.24;
function acWin(e) {
  const g = S.grid, N = g.N, h = evtHeight(e), lim = Math.round(120 / g.dt);
  if (e.type === 'to') {
    let b = -1; if (h) for (let i = e.L; i < Math.min(N, e.L + lim); i++) { const x = h(i); if (isFinite(x) && x >= FT50) { b = i; break; } }
    return { a: e.R, b: b >= 0 ? b : (e.C > 0 ? e.C : e.L), aName: '브레이크 해제 (이륙시작)', bName: b >= 0 ? '50 ft' : e.C > 0 ? '이륙완료 (50 ft 없음)' : '이륙 (50 ft 없음)', ok: b >= 0 };
  }
  let a = -1; if (h) for (let i = e.D - 1; i > Math.max(0, e.D - lim); i--) { const x = h(i); if (isFinite(x) && x >= FT50) { a = i; break; } }
  const b = e.stop ? e.stop.i : e.E > e.D ? e.E : e.D;
  return { a: a >= 0 ? a : (e.A > 0 ? e.A : e.D), b, aName: a >= 0 ? '50 ft' : e.A > 0 ? '접근 기준높이 (50 ft 없음)' : '접지 (50 ft 없음)', bName: e.stop ? '완전 정지' : e.rollTrunc ? '자료 끝 (정지 전)' : '착륙활주 끝', ok: a >= 0 };
}
function cma(A, k) {                // 가운데 이동평균 (±k 표본, 빈 값 빼고 · 절반 이상 있을 때만)
  const n = A.length, out = new Array(n).fill(NaN), w = 2 * k + 1;
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (isFinite(A[j])) { s += A[j]; m++; } if (m * 2 >= w) out[i] = s / m; }
  return out;
}
function acWind(e) {
  const g = S.grid, AWin = acWin(e), gs = Math.min(30, Math.max(1, +S.cfg.gustSec || 3)), k = Math.max(1, Math.round(gs / g.dt / 2));
  const i0 = Math.max(0, AWin.a - k), i1 = Math.min(g.N - 1, AWin.b + k), WD = evtWind(e, i0, i1);
  const stat = A => {
    if (!A) return null;
    const G = cma(A, k); let s = 0, d = 0, v0 = NaN, v1 = NaN, gu = NaN, mx = NaN, mn = NaN;
    for (let i = AWin.a; i <= AWin.b; i++) {
      const j = i - i0, x = A[j];
      if (isFinite(x)) { if (!isFinite(v0)) v0 = g.t[i]; v1 = g.t[i]; if (i < AWin.b && isFinite(A[j + 1])) { s += (x + A[j + 1]) / 2 * g.dt; d += g.dt; } }
      const y = G[j]; if (isFinite(y)) { if (!(Math.abs(y) <= Math.abs(gu))) gu = y; if (!(y <= mx)) mx = y; if (!(y >= mn)) mn = y; }
    }
    return { mean: d > 0 ? s / d : NaN, gust: gu, max: mx, min: mn, t0: v0, t1: v1, cover: d / Math.max(g.dt, g.t[AWin.b] - g.t[AWin.a]), cma: G };
  };
  const cs = WD.meas ? 'meas' : WD.est ? 'est' : null, hs = WD.meas ? 'meas' : WD.est ? 'est' : WD.tg ? 'tg' : null;
  return { W: AWin, ta: g.t[AWin.a], tb: g.t[AWin.b], k, i0, i1, WD, hd: WD.hd, crossSrc: cs, headSrc: hs,
    cross: cs ? stat(WD[cs][1]) : null, head: hs ? stat(hs === 'tg' ? WD.tg : WD[hs][0]) : null };
}
const WIND_SRC = { meas: '풍속·풍향 열 (측정)', est: '기체 계산 바람 (GS·항적 − TAS·기수방위)', tg: 'TAS − GS (정풍만)' };
function windAt(WD, t, which, comp) {        // t 에서 가장 가까운 유효 값 (±5 s)
  const A = WD[which] && (which === 'tg' ? WD.tg : WD[which][comp]); if (!A) return NaN;
  const k = lowerBound(WD.T, t); let best = NaN, bd = 5;
  for (let j = Math.max(0, k - 2000); j < Math.min(WD.T.length, k + 2000); j++) if (isFinite(A[j]) && Math.abs(WD.T[j] - t) <= bd) { bd = Math.abs(WD.T[j] - t); best = A[j]; }
  return best;
}
/* v0.50 이착륙 바람 그래프 (사용자 요청): 풍속 m/s · 정풍 칸 / 측풍 칸 · 대기속도 ÷ 10 (범례 '대기속도 × 10') · 착륙은 RALT ÷ 10 도
 * 제한치 (설정 m/s, 0 = 없음): 정풍 칸 +정풍 제한 · −배풍 제한, 측풍 칸 ±측풍 제한 → 빨간 선 */
const EVT_WU = { k: 1 / 3.6, u: 'm/s' };
function evtAirKey() { const V = S.grid.v; return ['cas', 'eas', 'tas'].find(k => V[k]) || null; }
function renderEvtWind(e, i0, i1) {
  const div = $('#evtWind'), tb = $('#evtWindTbl'); if (!div) return;
  const AW = acWind(e), j0 = Math.min(i0, AW.W.a), j1 = Math.max(i1, AW.W.b);
  const WD = evtWind(e, j0, j1);
  if (!WD.meas && !WD.est && !WD.tg) {
    note(div, '바람 성분을 구할 자료가 없습니다: 풍속·풍향 열, 또는 대기속도(EAS·TAS)·GS(+ 측풍은 기수방위·위치)가 필요합니다.'); tb.innerHTML = ''; return;
  }
  clearNote(div);
  const X = WD.T.map(tx), data = [];
  const WU = EVT_WU;              // v0.50: 이착륙 바람은 늘 m/s (사용자 요청)
  const add = (Y, name, ax, color, dash, w = 2) => { if (Y && Y.some(isFinite)) data.push({ type: 'scatter', mode: 'lines', name, x: X, y: WU.k === 1 ? Y : Array.from(Y, v => v * WU.k), yaxis: ax, connectgaps: false, line: { color, width: w, dash }, hovertemplate: '%{y:.1f} ' + WU.u + '<extra>' + name + '</extra>' }); };
  if (WD.meas) { add(WD.meas[0], '정풍 (풍속·풍향 열)', 'y', '#007aff'); add(WD.meas[1], '측풍 (풍속·풍향 열)', 'y2', '#007aff'); }
  if (WD.est) { add(WD.est[0], '정풍 (기체 계산)', 'y', '#ff9500'); add(WD.est[1], '측풍 (기체 계산)', 'y2', '#ff9500'); }
  if (WD.tg) add(WD.tg, '정풍 (TAS − GS, 활주)', 'y', '#34c759', 'dot');
  { const ak = evtAirKey(), V = S.grid.v, rawAdd = (Y, name, color, dash, unit) => { if (!Y.some(isFinite)) return;
      for (const ax of ['y', 'y2']) data.push({ type: 'scatter', mode: 'lines', name, legendgroup: name, showlegend: ax === 'y', x: X, y: Y, yaxis: ax, connectgaps: false,
        line: { color, width: 1.6, dash }, hovertemplate: `%{y:.1f} (× 10 = %{customdata:.0f} ${unit})<extra>${name}</extra>`, customdata: Y.map(v => v * 10), _scaled: 1 }); };
    if (ak) rawAdd(Array.from(WD.T, (t, j) => V[ak][j0 + j] / 10), `대기속도 × 10 (${ak.toUpperCase()}, km/h)`, FG(), 'solid');
    if (e.type === 'ld' && V.radalt) rawAdd(Array.from(WD.T, (t, j) => V.radalt[j0 + j] / 10), 'RALT × 10 (m)', seriesPal()[2], 'dash'); }
  if (AW.cross) {             // 돌풍: 구간 안 가운데 이동평균
    const G = WD.T.map((t, j) => { const i = j0 + j; return i >= AW.W.a && i <= AW.W.b ? AW.cross.cma[i - AW.i0] : NaN; });
    add(G, `측풍 ${f(S.cfg.gustSec, 1)} s 가운데 이동평균 (돌풍)`, 'y2', '#af52de', 'dash', 1.6);
  }
  const shapes = [], ann = [], xa = tx(AW.ta), xb = tx(AW.tb);
  shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: xa, x1: xb, y0: 0, y1: 1, layer: 'below', fillcolor: 'rgba(161,66,244,0.08)', line: { width: 0 } });
  ann.push({ text: `AC 25-7D 평균 구간: ${AW.W.aName} → ${AW.W.bName}`, showarrow: false, font: { size: 10, color: '#8944ab' }, xref: 'x', yref: 'paper', x: xa, y: 0.5, xanchor: 'left', yanchor: 'middle' });
  for (const [st, ax] of [[AW.head, 'y'], [AW.cross, 'y2']]) if (st && isFinite(st.mean)) {
    shapes.push({ type: 'line', xref: 'x', yref: ax, x0: xa, x1: xb, y0: st.mean * WU.k, y1: st.mean * WU.k, line: { color: '#8944ab', width: 2 } });
    ann.push({ text: `평균 ${f(st.mean * WU.k, 1)} ${WU.u}`, showarrow: false, font: { size: 10, color: '#8944ab' }, xref: 'x', yref: ax, x: xb, y: st.mean * WU.k, xanchor: 'right', yanchor: 'bottom' });
  }
  for (const m of eventMarks(e)) {
    shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: tx(m.t), x1: tx(m.t), y0: 0, y1: 1, line: { color: m.color, width: 1.2, dash: 'dot' } });
    ann.push({ text: m.label, showarrow: false, font: { size: 9.5, color: m.color }, xref: 'x', yref: 'paper', x: tx(m.t), y: 1, xanchor: 'right', yanchor: 'top', textangle: -90 });
  }
  for (const y of ['y', 'y2']) shapes.push({ type: 'line', xref: 'paper', yref: y, x0: 0, x1: 1, y0: 0, y1: 0, line: { color: '#8e8e93', width: 1 } });
  const LIMS = [[+S.cfg.wlHead, 'y', '정풍 제한'], [-S.cfg.wlTail, 'y', '배풍 제한'], [+S.cfg.wlCross, 'y2', '측풍 제한'], [-S.cfg.wlCross, 'y2', '측풍 제한']].filter(([v]) => isFinite(v) && v !== 0);
  for (const [v, ax, nm] of LIMS) {
    shapes.push({ type: 'line', xref: 'paper', yref: ax, x0: 0, x1: 1, y0: v, y1: v, line: { color: '#ff3b30', width: 2 } });
    ann.push({ text: `${nm} ${f(Math.abs(v), 1)} m/s`, showarrow: false, font: { size: 10.5, color: '#d70015' }, xref: 'paper', yref: ax, x: 0, y: v, xanchor: 'left', yanchor: v > 0 ? 'bottom' : 'top' });
  }
  windCursorSetup(div, e, WD, data.filter(d => !d._scaled), shapes, ann);
  const all = data.flatMap(d => d.y).concat(LIMS.map(x => x[0])).filter(isFinite), mx = Math.max(10, ...all.map(Math.abs)) * 1.1, st = niceStep(mx / 3), R = Math.ceil(mx / st) * st;
  const yax = (dom, t) => ({ domain: dom, range: [-R, R], dtick: st, fixedrange: true, zeroline: false, title: { text: t, font: { size: 11 } } });
  const cd = cursorDeco(div._cur);
  drawPlot(div, data, { margin: { l: 70, r: 20, t: 26, b: 46 }, hovermode: 'x unified', shapes: shapes.concat(cd.shapes), annotations: ann.concat(cd.ann), legend: { orientation: 'h', y: -0.16, _keep: 1 },
    xaxis: Object.assign(timeAxis([WD.T[0], WD.T[WD.T.length - 1]]), { anchor: 'y2' }),
    yaxis: yax([0.54, 1], `정풍 ${WU.u} (10 m, − = 배풍)`), yaxis2: yax([0, 0.46], `측풍 ${WU.u} (10 m, +우)`) });
  div._baseAnn = ann;             // 값 표시를 지워도 커서 글은 cursorDeco 로 다시 붙음
  renderCursor(div);
  tb.innerHTML = windTableHtml(e, AW, WD, j0);
}
/* 바람 그래프 커서: 이벤트가 바뀌면 비움. 표의 신호 = 그린 선(정풍·측풍·돌풍) */
function windCursorSetup(div, e, WD, data, shapes, ann) {
  const key = `${e.type}:${e.k}`;
  if (div._curKey !== key) { div._cur = { pts: [] }; div._curKey = key; }
  div._cx = { el: $('#evtWindCursor'), shapes, ann, series: data.map(d => ({ name: d.name, unit: EVT_WU.u, color: d.line.color, key: '', T: WD.T, Y: d.y })) };
  ensureToolbar(div, true);
}
function windTableHtml(e, AW, WD, j0) {
  // 표: 순간 값 + AC 25-7D 구간 평균 · 돌풍
  const P = e.type === 'to' ? [['R', '이륙 시작 (브레이크 해제)'], ['L', '이륙 (모든 바퀴 공중)'], ['C', '이륙완료'], ['W', '50 ft']] : [['W', '50 ft'], ['A', '접근 기준높이'], ['D', '접지'], ['E', '착륙활주 끝']];
  const pt = k => k === 'W' ? (AW.W.ok ? { t: e.type === 'to' ? AW.tb : AW.ta } : null) : e.pts[k];
  const WU = EVT_WU, kt = v => { if (!isFinite(v)) return "-"; v *= WU.k; if (Math.abs(v) < 0.05) v = 0; return f(v, 1); };
  const which = WD.meas ? 'meas' : 'est', AT = (t, w, c) => windAt(WD, t, w, c);
  const gx = AW.cross ? AW.cross.gust : NaN;
  return `<table class="mt" id="evtWindTable"><tr><th>지점</th><th>시각</th><th class="num">정풍 ${esc(WU.u)}</th><th class="num">측풍 ${esc(WU.u)} (+ 오른쪽에서)</th><th class="num">정풍 TAS−GS ${esc(WU.u)}</th></tr>` +
    P.filter(([k]) => pt(k)).map(([k, nm]) => { const t = pt(k).t; return `<tr><td>${nm}</td><td>${fmtT(t)}</td><td class="num">${kt(AT(t, which, 0))}</td><td class="num">${kt(AT(t, which, 1))}</td><td class="num">${kt(AT(t, 'tg'))}</td></tr>`; }).join('') +
    `<tr><td><b>AC 25-7D 구간 평균</b><br><small class="muted">${esc(AW.W.aName)} → ${esc(AW.W.bName)}</small></td><td>${fmtT(AW.ta)} ~ ${fmtT(AW.tb)}</td>` +
    `<td class="num">${kt(AW.head && AW.head.mean)}</td><td class="num">${kt(AW.cross && AW.cross.mean)}</td><td class="num">${kt(acStatOf(AW, WD, j0))}</td></tr>` +
    `<tr><td><b>측풍 돌풍</b> <small class="muted">(${f(S.cfg.gustSec, 1)} s 가운데 이동평균의 최대, 같은 구간)</small></td><td></td><td class="num">${kt(AW.head && AW.head.min < 0 ? AW.head.min : NaN)}${AW.head && AW.head.min < 0 ? ' <small class="muted">뒷바람 최대</small>' : ''}</td><td class="num">${kt(gx)}</td><td></td></tr>` +
    `<tr><td><b>AFM 표기</b> (돌풍 포함)</td><td></td><td></td><td class="num">${isFinite(gx) ? `<b>${f(Math.abs(gx) * WU.k, 1)} ${esc(WU.u)} (Gust included)</b>` : '-'}</td><td></td></tr></table>` +
    `<div class="hint" style="margin-top:4px">모든 값은 <b>10 m 높이로 보정</b> (V × (10/H)<sup>1/7</sup>, AC 25-7D 3.1.5: 풍속계 ${f(S.cfg.windH, 1)} m · 기체 값은 높이 + ${f(S.cfg.windAdsH, 1)} m, 5 ft 미만은 5 ft). ` +
    `평균 구간 = AC 25-7D Chg 1 9.5.2.3.5 (이륙: 브레이크 해제 → 50 ft, 착륙: 50 ft → 시험 끝), 평균 = ∫V dt / 유효 자료 시간 (9.5.2.3.7)` +
    `${AW.cross && AW.cross.cover < 0.95 ? `, 유효 자료 ${f(AW.cross.cover * 100, 0)} % (${fmtT(AW.cross.t0)} ~ ${fmtT(AW.cross.t1)})` : ''}${AW.W.ok ? '' : ' · <b>50 ft 지점을 찾지 못해 다른 지점으로 대신함</b>'}. ` +
    `기준 방위 ${isFinite(WD.hd) ? f(WD.hd, 0) + '°' : '없음 (측풍 계산 안 됨)'} (${WD.F && WD.F.name ? esc(WD.F.name) + ' 방향' : ''}) · 측풍: ${AW.crossSrc ? WIND_SRC[AW.crossSrc] : '없음'} · 정풍: ${AW.headSrc ? WIND_SRC[AW.headSrc] : '없음'}` +
    `${AW.crossSrc === 'est' ? ' — AC 9.5.2.3.3·4: 상용 관성·GPS 장비의 바람 출력은 부적합, TAS−GS 를 기수방위·항적·옆미끄럼으로 나눈 계산은 허용 (옆미끄럼각 열이 있으면 반영), TAS > 60 km/h 에서만' : ''}</div>`;
}
function acStatOf(AW, WD, j0) {      // TAS−GS 정풍의 AC 구간 평균 (표 맨 오른쪽 칸)
  if (!WD.tg) return NaN; let s = 0, d = 0; const g = S.grid;
  for (let i = AW.W.a; i < AW.W.b; i++) { const x = WD.tg[i - j0], y = WD.tg[i + 1 - j0]; if (isFinite(x) && isFinite(y)) { s += (x + y) / 2 * g.dt; d += g.dt; } }
  return d > 0 ? s / d : NaN;
}
function g0t(i) { return S.grid.t[Math.max(0, Math.min(S.grid.N - 1, i))]; }
/* ---------- 4. 이착륙 상세 ---------- */
function renderEvtSelect() {
  const opts = [...S.ev.TO.map((e, i) => `<option value="to:${i}">이륙 #${e.k}  (${fmtT(e.pts.L.t)})</option>`),
    ...S.ev.LD.map((e, i) => `<option value="ld:${i}">착륙 #${e.k}  (${fmtT(e.pts.D.t)})</option>`)];
  $('#evtSel').innerHTML = opts.join('') || '<option value="">WOW 변화가 없습니다</option>';
}
function renderEvt() {
  const v = $('#evtSel').value;
  if (!v) { $('#evtKpi').innerHTML = ''; return; }
  const [ty, i] = v.split(':');
  const e = ty === 'to' ? S.ev.TO[+i] : S.ev.LD[+i];
  const c = S.cfg, g = S.grid, G = e.rwy;
  const rowsK = [];
  const sec = t => rowsK.push(`<tr><th colspan="2">${t}</th></tr>`);
  const kv = (k, val, u = '') => rowsK.push(`<tr><td>${k}</td><td class="num">${val}${u ? ' ' + u : ''}</td></tr>`);
  const rwyName = G ? (e.dir > 0 ? G.n1 : G.n2) : '';
  const rp = p => p && isFinite(p.along) ? `${f(p.along, 1)} m / ${p.cross >= 0 ? '우' : '좌'} ${f(Math.abs(p.cross), 1)} m` : '-';
  let keys, names, a, b;
  if (e.type === 'to') {
    $('#evtTitle').textContent = `이륙 #${e.k} 결과`;
    const RN = { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: `GS > ${c.rollGs} km/h` };
    { const TI = toInfo(e), dd = x => `<b>${f(x.gs, 1)}</b> / ${f(x.geo, 1)}`;
      sec(`이륙 정보 (${TI.aName} 기준, GS 적분 / 위경도 직선, m)`);
      kv(`이륙대기점 (${TI.aName}) 시각`, fmtT(g.t[TI.a]));
      kv(`지상활주 거리: → ${TI.main.src} 떨어짐 (${fmtT(TI.main.t)})`, dd(TI.main), 'm');
      kv(`RALT ${PROF_H} m 도달 거리${TI.r15 ? ` (${fmtT(TI.r15.t)})` : ''}`, TI.r15 ? dd(TI.r15) : S.sig.radalt ? `RALT ${PROF_H} m 못 찾음` : '레이더 고도 열 없음', TI.r15 ? 'm' : '');
      kv('이륙대기점 ↔ 활주로 EOR', TI.hold ? `${TI.hold.end} 끝에서 활주로 방향 <b>${f(TI.hold.along, 1)}</b> m · 직선 ${f(TI.hold.direct, 1)} m · 중심선 ${TI.hold.cross >= 0 ? '우' : '좌'} ${f(Math.abs(TI.hold.cross), 1)} m` : '활주로 좌표 필요 (설정 → 활주로)'); }
    sec('지상활주');
    kv('이륙 시작 기준 (사용)', RN[e.rollUsed] || '찾지 못함(이륙 시점 사용)');
    if (S.sig.brake) kv('브레이크 해제 값', e.brakeAuto ? `${e.brakeRel} (설정 ${c.brakeRel} 과 달라 이륙 순간 값으로 자동)` : `${e.brakeRel}`);
    for (const o of ['brake', 'mode', 'gs']) kv(`└ ${RN[o]} 시점`, e.pts['r_' + o] ? `${fmtT(e.pts['r_' + o].t)} (이륙 ${f(e.pts.L.t - e.pts['r_' + o].t, 1)} s 전)` : (o === 'mode' && c.atoMode === '' ? '방식 미지정' : '-'));
    kv('지상활주 시간', f(e.rollT, 2), 's');
    kv('지상활주 거리 (GS 적분 / 직선)', `${f(e.rollGS, 1)} / ${f(e.rollGeo, 1)}`, 'm');
    sec('바퀴별 이륙 (지상→공중)');
    for (const [k, nm] of WHEELS) if (S.sig[k]) kv(`${nm} 떨어짐`, e.wh[k] ? `${fmtT(e.wh[k].t)} · GS ${f(e.wh[k].gs, 1)} · EAS ${f(e.wh[k].eas, 1)}` : '-');
    kv('이륙 (모든 바퀴 공중) GS / EAS', `${f(e.pts.L.gs, 1)} / ${f(e.pts.L.eas, 1)}`, 'km/h');
    sec('이륙완료');
    kv('기준', `${e.href} ≥ ${c.toHeight} m`);
    kv('이륙~이륙완료 시간', f(e.airT, 2), 's');
    kv('이륙~이륙완료 거리 (GS 적분 / 직선)', `${f(e.airGS, 1)} / ${f(e.airGeo, 1)}`, 'm');
    kv(e.rollUsed === 'brake' ? '총 이륙거리 (브레이크 해제~이륙완료)' : '총 이륙거리 (이륙시작~이륙완료)', `${f(e.totGS, 1)} / ${f(e.totGeo, 1)}`, 'm');
    { const Wt = evWeight(e); if (Wt.parts.length || Wt.base > 0) { sec(`중량 (${e.type === 'to' ? '이륙 시작' : '접지'} 시각, kg)`);
      kv('전체 중량 = 기준중량 + 연료 + 제빙액', isFinite(Wt.w) ? `<b>${f(Wt.w, 1)}</b>` : Wt.why); kv('기준중량 (기체 제원)', Wt.base > 0 ? f(Wt.base, 1) : '입력 필요');
      for (const x of Wt.parts) kv(`└ ${x.n}`, f(x.v, 1));
      const lim = +(e.type === 'to' ? c.acMtow : c.acMlw); if (lim > 0 && isFinite(Wt.w)) kv(e.type === 'to' ? '최대이륙중량 대비' : '설계착륙중량 대비', `${f(Wt.w / lim * 100, 1)} % (여유 ${f(lim - Wt.w, 1)} kg)`); } }
    if (typeof attSec === 'function') attSec(e, sec, kv);
    if (usarOn()) { const sp = evSpeeds(e), L = usarLims();
      sec(`속도 (km/h, ${sp.src ? esc(S.sig[sp.src].label) : '대기속도 열 없음'} · ${asCalTxt()})`);
      kv(`기수 들기 VR (USAR 51(a)${isFinite(L.vr.v) ? ' ≥ ' + L.vr.v : ''})`, S.sig.pitch ? (isFinite(sp.vr) ? `${f(sp.vr, 1)} · ${fmtT(sp.tR)} (피치 +${c.vrPitch}°)` : '피치가 안 들려 못 찾음') : '피치각 열 없음', 'km/h');
      kv('이륙 순간 VLOF', f(sp.vlof, 1), 'km/h');
      kv(`이륙완료 높이 V15m (USAR 51(b)${isFinite(L.v15.v) ? ' ≥ ' + L.v15.v : ''})`, f(sp.v15, 1), 'km/h'); }
    kv('이륙완료 위도 / 경도', e.pts.C ? `${f(e.pts.C.lat, 6)} / ${f(e.pts.C.lon, 6)}` : '찾지 못함');
    if (G) {
      sec(`활주로 ${esc(rwyName)} 기준 (시단에서 거리 / 중심선 편차)`);
      kv('이륙 시작', rp(e.pts.R)); kv('이륙', rp(e.pts.L)); kv('이륙완료', rp(e.pts.C));
      kv('이륙 시 남은 활주로', f(G.len - e.pts.L.along, 1), 'm');
      kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
    }
    keys = ['R', 'L', 'C']; names = ['이륙시작', '이륙', '이륙완료'];
    a = e.R; b = e.C > 0 ? e.C : e.L;
  } else {
    $('#evtTitle').textContent = `착륙 #${e.k} 결과`;
    sec('접근');
    kv('접근 기준', `${e.href} ${c.ldHeight} m 통과`);
    kv('기준높이~접지 시간', f(e.airT, 2), 's');
    kv('기준높이~접지 거리 (GS 적분 / 직선)', `${f(e.airGS, 1)} / ${f(e.airGeo, 1)}`, 'm');
    sec(`접지 (${c.tdRef === 'mainBoth' ? '주륜 둘 다' : c.tdRef === 'any' ? '아무 바퀴' : '주륜 중 먼저'} 닿은 시점)`);
    kv('접지 시각', fmtT(e.pts.D.t));
    kv('접지 위도 / 경도', `${f(e.pts.D.lat, 6)} / ${f(e.pts.D.lon, 6)}`);
    kv('접지 GS / EAS', `${f(e.pts.D.gs, 1)} / ${f(e.pts.D.eas, 1)}`, 'km/h');
    kv(`접지 직전 ${c.sinkWin}s 평균 강하율`, `${f(e.sink, 2)}${sinkTag(e.sink)}`, 'm/s');
    if (S.sig.nz) kv('접지 하중 (접지 −0.5 ~ +1 s 최대 nz)', `${f(e.nzPk, 2)}${e.nzPk >= c.nzHard ? ' <b style="color:var(--bad)">하드랜딩 의심</b>' : ''}`, 'g');
    kv('바운스(튐)', e.bounce && e.bounce.n ? `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중` : '없음');
    { const dy = typeof ldDyn === 'function' ? ldDyn(e) : null;          // USAR 75(c) (usar2.js, v0.52)
      if (dy && dy.porp) kv(`퍼포이징 (피치 ±${dy.porp.amp}° 오르내림)`, `${dy.porp.swings}번 = ${dy.porp.cycles}주기, 최대 ${f(dy.porp.maxPP, 1)}°`);
      if (dy && dy.gloop) kv('지상 루프 (기수 변화율 / 활주로 방향 차이 최대)', `${f(dy.gloop.rate, 1)} °/s / ${f(dy.gloop.dev, 1)}°`); }
    for (const [k, nm] of WHEELS) if (S.sig[k]) kv(`${nm} 접지`, e.wh[k] ? `${fmtT(e.wh[k].t)} (접지 +${f(e.wh[k].t - e.pts.D.t, 2)} s)` : '-');
    sec('착륙 지상활주');
    kv('끝 기준', `GS < ${c.stopGs} km/h`);
    kv('지상활주 시간', f(e.rollT, 2), 's');
    kv('지상활주 거리 (GS 적분 / 직선)', `${f(e.rollGS, 1)} / ${f(e.rollGeo, 1)}`, 'm');
    kv(`완전 정지 (GS < ${c.fullStopGs} km/h 1 s, 활주 끝 뒤 20 s 안)`, e.stop ? `${fmtT(e.stop.t)} · 접지~정지 ${f(e.stop.rollGS, 1)} m` : '없음 (택시로 이어짐)');
    if (e.stop) kv(`착륙거리 (기준높이 ~ 완전 정지, ${usarOn() ? 'USAR 75' : '14 CFR 25.125'} 방식)`, f(e.stop.totGS, 1), 'm');
    { const Wt = evWeight(e); if (Wt.parts.length || Wt.base > 0) { sec(`중량 (${e.type === 'to' ? '이륙 시작' : '접지'} 시각, kg)`);
      kv('전체 중량 = 기준중량 + 연료 + 제빙액', isFinite(Wt.w) ? `<b>${f(Wt.w, 1)}</b>` : Wt.why); kv('기준중량 (기체 제원)', Wt.base > 0 ? f(Wt.base, 1) : '입력 필요');
      for (const x of Wt.parts) kv(`└ ${x.n}`, f(x.v, 1));
      const lim = +(e.type === 'to' ? c.acMtow : c.acMlw); if (lim > 0 && isFinite(Wt.w)) kv(e.type === 'to' ? '최대이륙중량 대비' : '설계착륙중량 대비', `${f(Wt.w / lim * 100, 1)} % (여유 ${f(lim - Wt.w, 1)} kg)`); } }
    if (typeof attSec === 'function') attSec(e, sec, kv);
    if (usarOn()) { const sp = evSpeeds(e), dc = dirCtl(e);
      sec(`속도 (km/h, ${sp.src ? esc(S.sig[sp.src].label) : '대기속도 열 없음'} · ${asCalTxt()})`);
      kv(`${c.ldHeight} m 통과 / 통과 전 ${c.apprWin} s 최소 (USAR 75(a) ≥ VREF${+c.acVref > 0 ? ' ' + c.acVref : ''})`, `${f(sp.vgate, 1)} / ${f(sp.vapp, 1)}`, 'km/h');
      kv('접지', f(sp.vtd, 1), 'km/h');
      if (dc) kv(`접지 ~ GS ${f(dc.gs50, 0)} km/h(50 %) 최대 중심선 편차 (USAR 233(b))`, isFinite(dc.max) ? `${dc.max >= 0 ? '우' : '좌'} ${f(Math.abs(dc.max), 1)}${dc.reached ? '' : ' (50 % 까지 못 줄음)'}` : '-', 'm'); }
    if (G) {
      sec(`활주로 ${esc(rwyName)} 기준 (시단에서 거리 / 중심선 편차)`);
      kv('접지 지점', rp(e.pts.D));
      for (const [k, nm] of WHEELS) if (e.wh[k]) kv(`└ ${nm} 접지 지점`, rp(e.wh[k]));
      kv('착륙활주 끝', rp(e.pts.E));
      kv('정지 후 남은 활주로', f(G.len - e.pts.E.along, 1), 'm');
      kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
    }
    keys = ['A', 'D', 'E']; names = ['접근 기준높이', '접지', '착륙활주 끝'];
    a = e.A > 0 ? e.A : e.D; b = e.E;
  }
  if (!G) rowsK.push(`<tr><td colspan="2" class="hint">${allRunways().length ? '이 이벤트 위치 근처(중심선 300 m 이내)에 등록된 활주로가 없습니다.' : '1번 탭에서 활주로 양 끝 좌표를 넣으면 시단 거리·중심선 편차가 나옵니다.'}</td></tr>`);
  rowsK.push(...evtUncRows(e));
  $('#evtKpi').innerHTML = rowsK.join('');
  const cols = [['시각', p => fmtT(p.t)], ['위도', p => f(p.lat, 6)], ['경도', p => f(p.lon, 6)], ['GS', p => f(p.gs, 1)], ['EAS', p => f(p.eas, 1)],
    ['RA m', p => f(p.radalt, 1)], ['MSL m', p => f(p.alt_msl, 1)],
    ...WHEELS.filter(([k]) => S.sig[k]).map(([k, nm]) => ['WOW ' + nm, p => f(p[k], 0)]),
    ...(S.sig.brake ? [['브레이크 해제', p => f(p.brake, 0)]] : []),
    ...(G ? [['시단 거리 m', p => f(p.along, 1)], ['중심선 편차 m', p => f(p.cross, 1)]] : []),
    ['조종방식', p => esc(modeName(p.mode))]];
  $('#evtPts').innerHTML = `<tr><th>지점</th>${names.map(n => `<th>${n}</th>`).join('')}</tr>` +
    cols.map(([cn, fn]) => `<tr><td>${cn}</td>${keys.map(k => `<td class="num">${e.pts[k] ? fn(e.pts[k]) : '-'}</td>`).join('')}</tr>`).join('');
  // 창 범위
  const i0 = Math.max(0, a - Math.round(c.winBefore / g.dt)), i1 = Math.min(g.N - 1, b + Math.round(c.winAfter / g.dt));
  const range = [g.t[i0], g.t[i1]];
  // 위치도
  const tr = trackTraces(i0, i1, 'phase', Math.max(1, Math.ceil((i1 - i0 + 1) / PATH_PTS)));
  if (tr.length) {
    tr.unshift(...rwyTraces());
    tr.push(...eventPointTraces([e]), ...wheelPointTraces(e));
    const lat0 = g.v.lat[e.type === 'to' ? e.L : e.D];
    const lay = Object.assign(geoLayout(lat0), { title: { text: '구간 위치 (색=비행구간)', font: { size: 12 } }, margin: { l: 70, r: 20, t: 40, b: 50 } });
    const lo = [], la = [];   // 활주로가 있어도 구간 위주로 확대
    for (let j = i0; j <= i1; j++) if (isFinite(g.v.lon[j])) { lo.push(g.v.lon[j]); la.push(g.v.lat[j]); }
    { const p = e.pts[e.type === 'to' ? 'L' : 'D'];        // 그 이착륙에 쓴 활주로(가까운 것)도 다 보이게
      for (const R of shownRunways()) if (R === e.rwy || (p && isFinite(p.lat) && Math.min(hav(p.lat, p.lon, R.la1, R.lo1), hav(p.lat, p.lon, R.la2, R.lo2)) < R.len + 2000)) { lo.push(R.lo1, R.lo2); la.push(R.la1, R.la2); } }
    if (lo.length) {        // 앞뒤 8 % + 활주로 폭, 최소 300 m (직선 활주만 있으면 가로 범위가 0 에 가까워 활주로가 잘림)
      const ky = 111320, kx = ky * Math.cos(la[0] * Math.PI / 180), wm = Math.max(+S.cfg.rwyWidth || 45, 0);
      const pad = (x, y, k) => { const c = (x + y) / 2, h = Math.max((y - x) * 0.58, (wm + 40) / k, 150 / k); return [c - h, c + h]; };
      lay.xaxis.range = pad(Math.min(...lo), Math.max(...lo), kx); lay.yaxis.range = pad(Math.min(...la), Math.max(...la), ky); lay.yaxis.constrain = lay.xaxis.constrain = 'domain'; }
    mapImages(lay);
    clearNote($('#evtTrk'));
    drawPlot($('#evtTrk'), tr, lay);
  } else note($('#evtTrk'), '위도·경도 없음');
  // 시간 그래프
  const LAY = S.evtLay || EVT_LAYOUT;      // 칸·축 배치: 그래프 위 편집기로 바꿈 (v0.27, 저장됨)
  const keysTs = Object.keys(LAY).filter(k => S.sig[k]);
  const series = keysTs.map(k => Object.assign(sigSeries(k, 'raw', range), { panel: LAY[k][0], axis: LAY[k][1] }));
  const T = g.t.subarray(i0, i1 + 1);
  if (G && g.v.lat) {
    const pos = Array.from(T, (_, j) => rwyPos(G, g.v.lat[i0 + j], g.v.lon[i0 + j], e.dir));
    series.push({ key: 'along', panel: 6, axis: 'L1', name: `${rwyName} 시단에서 거리`, unit: 'm', T, Y: Float64Array.from(pos, p => p.along), color: FG() });
    series.push({ key: 'cross', panel: 6, axis: 'R1', name: '중심선 편차(우+)', unit: 'm', T, Y: Float64Array.from(pos, p => p.cross), color: '#d70015' });
  } else if (g.v.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDist(i0, i1), off = cd[base - i0] || 0;
    series.push({ key: 'dist', panel: 6, axis: 'L1', name: e.type === 'to' ? '이륙시작 기준 이동거리' : '접지 기준 이동거리', unit: 'm', T, Y: Float64Array.from(cd, x => x - off), color: FG() });
  }
  $('#evtTs')._cur = { pts: [] };
  stackPlot($('#evtTs'), series, { bands: true, events: eventMarks(e), range, cursorEl: $('#evtCursor'), panelHeight: 170, xTop: S.xTop === 'none' ? 'hms' : S.xTop });
  { const colOf = Object.fromEntries(series.map(x => [x.key, x.color])), edit = () => { if (!S.evtLay) S.evtLay = JSON.parse(JSON.stringify(EVT_LAYOUT)); return S.evtLay; };
    layoutAxisEd($('#evtAxEd'), { keys: () => Object.keys(LAY), pa: k => LAY[k], set: (k, p, ax) => { edit()[k] = [Math.min(16, p), ax]; }, del: k => { delete edit()[k]; } },
      () => { saveLS('fta.evtLay', S.evtLay); renderEvt(); }, k => colOf[k]); }
  renderSideProfile(e, i0, i1);
  renderEvtWind(e, i0, i1);
}
/* rwyTraces(): geo.js (공역 + 실제 폭 활주로) */
function wheelPointTraces(e) {
  const out = [], sym = { wow_n: 'circle-open', wow_l: 'triangle-left-open', wow_r: 'triangle-right-open' };
  for (const [k, nm] of WHEELS) {
    const p = e.wh[k]; if (!p || !isFinite(p.lat)) continue;
    const lbl = `${nm} ${e.type === 'to' ? '떨어짐' : '접지'}`;
    out.push({ type: 'scatter', mode: 'markers', name: lbl, x: [p.lon], y: [p.lat], hoverinfo: 'text',
      hovertext: [`${lbl}<br>${fmtT(p.t)}<br>GS ${f(p.gs, 1)} km/h${isFinite(p.along) ? `<br>시단 ${f(p.along, 1)} m, 편차 ${f(p.cross, 1)} m` : ''}`],
      marker: { symbol: sym[k], size: 11, color: FG(), line: { width: 2 } } });
  }
  return out;
}

/* ---------- 5. 조종방식 ---------- */
function renderModes() {
  const M = S.modes;
  if (!M) {
    $('#modeTable').innerHTML = '';
    note($('#modeGantt'), '비행조종방식 열을 지정하세요.');
    return;
  }
  $('#modeTable').innerHTML = `<tr><th>기록값</th><th title="이륙 지상활주 시작 판정에 사용">자동이륙</th><th>이름</th><th class="num">사용 시간</th><th class="num">전체 %</th><th class="num">비행 중 %</th><th class="num">구간 수</th></tr>` +
    M.values.map(v => {
      const s = M.stat[v];
      return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span>${S.sig.mode.labels[v] ? esc(S.sig.mode.labels[v]) : v}</td>
        <td style="text-align:center"><input type="radio" name="atoMode" data-ato="${v}"${S.cfg.atoMode !== '' && +S.cfg.atoMode === v ? ' checked' : ''}></td>
        <td><input type="text" data-mname="${v}" value="${esc(S.modeNames[v] || '')}" placeholder="${esc(modeName(v))}" style="width:130px"></td>
        <td class="num">${fmtDur(s.tot)}</td><td class="num">${f(100 * s.tot / M.allTot, 1)}</td><td class="num">${M.airTot ? f(100 * s.air / M.airTot, 1) : '-'}</td><td class="num">${s.n}</td></tr>`;
    }).join('') + `<tr><th>합계</th><th></th><th></th><th class="num">${fmtDur(M.allTot)}</th><th class="num">100</th><th class="num">비행 ${fmtDur(M.airTot)}</th><th></th></tr>`;
  const names = M.values.map(modeName);
  clearNote($('#modeGantt'));
  // 타임라인 (시간 = 가로축): 위 고도, 아래 비행구간·조종방식 막대
  const g = S.grid, data = [];
  const alt = S.sig.alt_msl ? 'alt_msl' : S.sig.alt_wgs ? 'alt_wgs' : S.sig.radalt ? 'radalt' : null;
  if (alt) { const s = S.sig[alt]; const [X, Y] = decim(s.t, s.v, 0, s.n); data.push({ type: 'scatter', mode: 'lines', x: X, y: Y, name: s.label, line: { color: '#0a84ff', width: 1.3 }, xaxis: 'x', yaxis: 'y2' }); }
  for (const v of M.values) {
    const x = [], y = [];
    for (const sg of M.segs) if (sg.val === v) { x.push(tx(g.t[sg.s]), tx(g.t[sg.e] + g.dt), null); y.push(modeName(v), modeName(v), null); }
    data.push({ type: 'scatter', mode: 'lines', x, y, name: modeName(v), line: { color: modeColor(v), width: 15 }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  for (const [pi, p] of PHASES.entries()) {
    const x = [], y = [];
    let s0 = -1;
    for (let i = 0; i <= g.N; i++) {
      const inn = i < g.N && S.ev.ph[i] === pi;
      if (inn && s0 < 0) s0 = i;
      if (!inn && s0 >= 0) { x.push(tx(g.t[s0]), tx(g.t[i - 1] + g.dt), null); y.push('비행구간', '비행구간', null); s0 = -1; }
    }
    if (x.length) data.push({ type: 'scatter', mode: 'lines', x, y, name: p[1], line: { color: p[2], width: 15 }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  const cats = ['비행구간', ...names];
  drawPlot($('#modeGantt'), data, {
    height: 210 + 30 * cats.length, margin: { l: 130, r: 20, t: 40, b: 44 }, title: { text: '시간에 따른 조종방식과 비행구간', font: { size: 13 } }, showlegend: false, hovermode: 'closest',
    xaxis: timeAxis(), yaxis: { domain: [0, 0.66], type: 'category', categoryarray: cats.slice().reverse(), categoryorder: 'array', fixedrange: true },
    yaxis2: { domain: [0.72, 1], title: { text: alt ? S.sig[alt].label + ' [m]' : '' }, fixedrange: true },
  });
}
function fmtDur(s) { if (!isFinite(s)) return '-'; s = Math.round(s * 10) / 10; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}시간 ${m}분 ${f(x, 0)}초` : m ? `${m}분 ${f(x, 1)}초` : `${f(x, 1)}초`; }
/* ---------- 비행시간 · 조종방식 사용 시간표 ---------- */
/* 비행 = 이륙(모든 바퀴 공중) ~ 접지. 시각은 원본 WOW 샘플 기준 */
function flightList() {
  return S.ev.TO.map(e => {
    const ld = S.ev.LD.find(l => l.D > e.L);
    return { k: e.k, t0: e.pts.L.t, t1: ld ? ld.pts.D.t : NaN, r0: e.pts.R.t, r1: ld ? ld.pts.E.t : NaN, end: !ld };
  });
}
/* 비행별 요약: 이륙~접지 동안 최대 고도·속도·상승/강하율과 이착륙 거리 (개요 카드·복사) */
function flightSummary() {
  const g = S.grid, V = g.v, alt = V.alt_msl || V.alt_wgs, k = Math.max(1, Math.round(1 / g.dt));
  const mx = (a, i0, i1) => { let m = -Infinity, at = -1; if (a) for (let i = i0; i <= i1; i++) if (a[i] > m) { m = a[i]; at = i; } return at < 0 ? [NaN, NaN] : [m, g.t[at]]; };
  return S.ev.TO.map(e => {
    const ld = S.ev.LD.find(l => l.D > e.L), i0 = e.L, i1 = ld ? ld.D : g.N - 1;
    let up = NaN, dn = NaN;
    if (alt) for (let i = i0 + k; i <= i1 - k; i++) { const v = (alt[i + k] - alt[i - k]) / (2 * k * g.dt); if (!isFinite(v)) continue; if (!(v <= up)) up = v; if (!(v >= dn)) dn = v; }
    const [hMax, hT] = mx(alt, i0, i1), base = alt ? alt[i0] : NaN;
    return { k: e.k, t0: e.pts.L.t, t1: ld ? ld.pts.D.t : NaN, dur: ld ? ld.pts.D.t - e.pts.L.t : NaN, hMax, hT, hAgl: hMax - base, ra: mx(V.radalt, i0, i1)[0],
      eas: mx(V.eas, i0, i1)[0], gs: mx(V.gs, i0, i1)[0], up, dn: -dn, toRoll: e.rollGS, ldRoll: ld ? ld.rollGS : NaN, sink: ld ? ld.sink : NaN, end: !ld };
  });
}
function flightSummaryHtml() {
  const R = flightSummary(); if (!R.length) return '';
  const c = (v, d) => `<td class="num">${f(v, d)}</td>`;
  return `<table class="mt" id="ovFlTable"><tr><th>비행</th><th>이륙 ~ 접지</th><th class="num">비행시간</th><th class="num">최대 고도 m<br><small>(이륙점 위)</small></th><th class="num">최대 RA m</th>
    <th class="num">최대 EAS<br>km/h</th><th class="num">최대 GS<br>km/h</th><th class="num">최대 상승률<br>m/s</th><th class="num">최대 강하율<br>m/s</th><th class="num">이륙 활주 m</th><th class="num">착륙 활주 m</th><th class="num">접지 강하율 m/s</th></tr>` +
    R.map(r => `<tr><td>${r.k}</td><td>${fmtT(r.t0)} ~ ${r.end ? '<span class="muted">자료 끝</span>' : fmtT(r.t1)}</td><td class="num">${hms(r.dur, 0)}</td>
      <td class="num" title="${fmtT(r.hT)}">${f(r.hMax, 0)} <small class="muted">(${f(r.hAgl, 0)})</small></td>${c(r.ra, 0)}${c(r.eas, 0)}${c(r.gs, 0)}${c(r.up, 1)}${c(r.dn, 1)}${c(r.toRoll, 0)}${c(r.ldRoll, 0)}${c(r.sink, 2)}</tr>`).join('') + '</table>';
}
/* 조종방식 구간을 [a, b] 시각 범위로 자름 */
function modeIntervals(a, b) {
  const g = S.grid, out = [];
  for (const sg of S.modes.segs) {
    const s0 = Math.max(g.t[sg.s], a), s1 = Math.min(g.t[sg.e] + g.dt, b);
    if (s1 > s0) out.push({ val: sg.val, t0: s0, t1: s1, dur: s1 - s0 });
  }
  return out;
}
function mtRanges() {
  const g = S.grid, R = [{ label: '전체 기록', a: g.t[0], b: g.t[g.N - 1] + g.dt }];
  for (const fl of flightList()) {
    const b = isFinite(fl.t1) ? fl.t1 : g.t[g.N - 1] + g.dt;
    R.push({ label: `비행 #${fl.k} 공중 (이륙 ${fmtT(fl.t0)} ~ ${isFinite(fl.t1) ? '접지 ' + fmtT(fl.t1) : '자료 끝'})`, a: fl.t0, b });
    if (isFinite(fl.r1)) R.push({ label: `비행 #${fl.k} 활주 포함 (${fmtT(fl.r0)} ~ ${fmtT(fl.r1)})`, a: fl.r0, b: fl.r1 });
  }
  return R;
}
function renderModeTimes() {
  const box = $('#mtBox');
  if (!S.modes) { box.innerHTML = '<p class="muted">비행조종방식 열을 지정하세요.</p>'; }
  const g = S.grid, FL = flightList();
  // 비행시간 요약
  const tot = FL.reduce((a, fl) => a + (isFinite(fl.t1) ? fl.t1 - fl.t0 : 0), 0);
  $('#mtFlights').innerHTML = `<div class="kpis">
      <div><span>총 기록 시간</span><b>${hms(g.t[g.N - 1] + g.dt - g.t[0], 1)}</b></div>
      <div><span>비행 횟수</span><b>${FL.length}회</b></div>
      <div><span>총 비행시간 (이륙~접지 합)</span><b>${hms(tot, 1)}</b><i>${fmtDur(tot)}</i></div>
    </div>
    <table class="mt"><tr><th>비행</th><th>이륙 (모든 바퀴 공중)</th><th>접지</th><th class="num">비행시간</th><th>지상활주 시작</th><th>착륙활주 끝</th><th class="num">활주 포함 시간</th></tr>` +
    (FL.map(fl => `<tr><td>#${fl.k}</td><td>${fmtT(fl.t0)}</td><td>${fl.end ? '<span class="muted">자료 끝까지 착륙 없음</span>' : fmtT(fl.t1)}</td>
      <td class="num"><b>${isFinite(fl.t1) ? hms(fl.t1 - fl.t0, 1) : '-'}</b></td><td>${fmtT(fl.r0)}</td><td>${isFinite(fl.r1) ? fmtT(fl.r1) : '-'}</td>
      <td class="num">${isFinite(fl.r1) ? hms(fl.r1 - fl.r0, 1) : '-'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">이륙이 없습니다(WOW 확인).</td></tr>') +
    (FL.length > 1 ? `<tr><th colspan="3">합계</th><th class="num">${hms(tot, 1)}</th><th colspan="3"></th></tr>` : '') + '</table>';
  if (!S.modes) return;
  // 조종방식별 사용 시각 (구간 선택)
  const sel = $('#mtRange'), v0 = sel.value, R = mtRanges();
  sel.innerHTML = R.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join('');
  if (v0 && +v0 < R.length) sel.value = v0;
  const r = R[+sel.value || 0], minD = Math.max(0, +$('#mtMin').value || 0);
  const iv = modeIntervals(r.a, r.b), span = r.b - r.a;
  const used = S.modes.values.filter(v => iv.some(x => x.val === v));
  let hidden = 0;
  const rows = used.map(v => {
    const mine = iv.filter(x => x.val === v), sum = mine.reduce((a, x) => a + x.dur, 0);
    const shown = mine.filter(x => x.dur >= minD); hidden += mine.length - shown.length;
    return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span><b>${esc(modeName(v))}</b></td>
      <td>${shown.map(x => `${fmtT(x.t0)} ~ ${fmtT(x.t1)} <span class="muted">(${hms(x.dur, 1)})</span>`).join('<br>') || '<span class="muted">(짧은 구간만)</span>'}</td>
      <td class="num">${mine.length}</td><td class="num"><b>${hms(sum, 1)}</b></td><td class="num">${f(100 * sum / span, 1)}%</td></tr>`;
  });
  const sumAll = iv.reduce((a, x) => a + x.dur, 0);
  box.innerHTML = `<table class="mt" id="mtTable"><tr><th>비행조종방식</th><th>사용 시각 (시작 ~ 끝, 지속)</th><th class="num">구간 수</th><th class="num">사용 시간 합</th><th class="num">비율</th></tr>${rows.join('')}
    <tr><th>합계</th><th>${esc(r.label)}</th><th class="num">${iv.length}</th><th class="num">${hms(sumAll, 1)}</th><th class="num">${f(100 * sumAll / span, 1)}%</th></tr></table>` +
    (hidden ? `<p class="hint">${minD}초 미만 짧은 구간 ${hidden}개는 목록에서만 숨겼습니다(합계에는 포함).</p>` : '') +
    (sumAll < span - 0.5 ? `<p class="hint">조종방식 기록이 없는 시간 ${hms(span - sumAll, 1)}은 합계에서 빠집니다.</p>` : '');
}
/* 표를 클립보드로(엑셀·한글에 붙여넣기) */
function copyTables(ids) {
  const html = ids.map(id => $(id).outerHTML).join('<br>');
  const text = ids.map(id => Array.from($(id).querySelectorAll('tr')).map(tr => Array.from(tr.cells).map(c => c.innerText.replace(/\n/g, ' / ')).join('\t')).join('\n')).join('\n\n');
  const done = () => msg('표를 복사했습니다. 엑셀·한글에 붙여넣기 하세요.', 'ok');
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(done, () => fallback());
      return;
    }
  } catch (e) {}
  fallback();
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove(); done();
  }
}

/* ---------- 6. 정보 ---------- */
function renderInfo() {
  $('#infoMeta').innerHTML = `<table><tr><th>프로그램</th><td>비행시험 데이터 분석기 ${APP_VERSION}</td></tr><tr><th>프로파일</th><td>${esc(loadLS('fta.profileCur', '') || '(저장 안 한 설정)')}</td></tr></table>
    <table style="margin-top:6px"><tr><th>파일</th><th class="num">크기</th><th class="num">행</th><th>SHA-256 (파일 지문)</th><th>시간 열 / 보정</th><th>분석에 사용</th></tr>` +
    S.files.map(F => `<tr><td>${esc(F.name)}</td><td class="num">${fmtSize(F.blob.size)}</td><td class="num">${F.rowCount !== null ? F.rowCount.toLocaleString() : '-'}</td><td style="font-family:monospace;font-size:11px">${F.sha256 || '-'}</td><td>${esc(F.tcol || '-')} / ${F.toff || 0} s${F.dayShift ? ` (${F.dayShift > 0 ? '+' : ''}${F.dayShift / 86400}일)` : ''}</td><td>${F.range ? '예' : '아니오'}</td></tr>`).join('') + '</table>' +
    (S.repro ? `<h2 style="margin-top:10px">재현 확인 ${S.repro.ok ? '<span style="color:#248a3d">✔ 일치</span>' : '<span style="color:#d70015">✖ 차이 있음</span>'}</h2><p class="hint">분석 기록 ${esc(S.repro.recCreated)}과 비교, 결과 ${S.repro.n}개 항목</p>` +
      (S.repro.rows.length ? `<table><tr><th>구분</th><th>항목</th><th>기록</th><th>지금</th><th></th></tr>${S.repro.rows.map(r => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${r[4] ? '✔' : '✖'}</td></tr>`).join('')}</table>` : '') : '');
  $('#infoTable').innerHTML = `<tr><th>신호</th><th>값 열</th><th>시간 열</th><th class="num">샘플 수</th><th class="num">주기 (Hz)</th><th class="num">간격 중앙값 (s)</th><th class="num">최대 공백 (s)</th><th>시작</th><th>끝</th></tr>` +
    Object.values(S.sig).map(s => `<tr><td>${esc(s.label)}</td><td>${esc(s.col)}</td><td>${esc(s.tcol)}</td><td class="num">${s.n.toLocaleString()}</td>
      <td class="num">${f(s.hz, 2)}</td><td class="num">${f(s.mdt, 4)}</td><td class="num">${f(s.maxGap, 2)}</td><td>${fmtT(s.t[0])}</td><td>${fmtT(s.t[s.n - 1])}</td></tr>`).join('') +
    `<tr><td colspan="9" class="muted">공통 시간축: ${S.grid.hz} Hz, ${S.grid.N.toLocaleString()}점, ${fmtT(S.grid.t[0])} ~ ${fmtT(S.grid.t[S.grid.N - 1])}</td></tr>`;
  $('#infoMeta').insertAdjacentHTML('beforeend', `<p class="hint" id="drawDiag">그리기 상태: 그리기 ${DIAG.draws.toLocaleString()}번 · 겹친 요청 합침 ${DIAG.merged.toLocaleString()} · 빠진 선 다시 그림 ${DIAG.retried.toLocaleString()} · 다시 그려도 실패 ${DIAG.failed.toLocaleString()} · 오류 뒤 탭 복구 ${DIAG.rebuilt.toLocaleString()} · 탭 열 때 고쳐 그림 ${DIAG.tabFix.toLocaleString()}` +
    (DIAG.errors.length ? '<br>최근 오류: ' + esc(DIAG.errors.slice(-5).join(' / ')) : '') + '</p>');
}

function recompute() { computeEvents(); computeModes(); computeQuality(); showTab(curTab); }


/* ================= 화면 (macOS 스타일): 테마 · 개요 · 타임라인 · 연동 커서 · 시험점 · 단축키 ================= */
/* ---- 테마: 자동(시스템) / 라이트 / 다크. 그래프 색도 맞춤 ---- */
const isDark = () => document.documentElement.dataset.theme === 'dark';
const FG = () => isDark() ? '#e8e8ed' : '#1d1d1f';   // 그래프 위 검은 표시는 테마에 맞춰
function applyTheme() {
  const t = loadLS('fta.theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  for (const b of $$('#themeSeg button')) b.classList.toggle('on', b.dataset.theme === t);
}
/* 범례 위치: 그래프 안 오른쪽 위(tr) / 왼쪽 위(tl) / 그래프 밖(out, 그래프마다 원래 자리) */
function placeLegend(L, dark, line) {
  const pos = S.cfg.legendPos || 'tr';
  if (L.legend && L.legend._keep) { delete L.legend._keep; return; }      // 칸이 여러 개라 그래프 안에 두면 선을 가림 → 아래에 둠
  if (pos === 'out' || L.showlegend === false) return;
  const dom = (L.xaxis && L.xaxis.domain) || [0, 1];
  const title = L.legend && L.legend.title ? Object.assign({}, L.legend.title, { side: 'top' }) : undefined;
  L.legend = Object.assign({}, L.legend, { orientation: 'v', x: pos === 'tl' ? dom[0] + 0.01 : dom[1] - 0.01, xanchor: pos === 'tl' ? 'left' : 'right', y: 0.99, yanchor: 'top',
    bgcolor: dark ? 'rgba(44,44,46,0.82)' : 'rgba(255,255,255,0.86)', bordercolor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)', borderwidth: 1 });
  if (title) L.legend.title = title;
}
/* macOS 시스템 색 (라이트 · 다크): 그래프 선 순서 — 파랑 · 주황 · 초록 · 빨강 · 보라 · 청록 · 분홍 · 남색 · 갈색 · 민트 · 노랑 · 회색 (v0.45) */
const MAC_COLORS = SERIES_COLORS;     // Plotly 기본 색 순서도 같은 8색 (v0.47)
function themeLayout(L) {
  const dark = isDark(), fg = dark ? '#e5e5ea' : '#1d1d1f', grid = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)', line = dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.25)';
  L.paper_bgcolor = 'rgba(0,0,0,0)'; if (!L.plot_bgcolor) L.plot_bgcolor = 'rgba(0,0,0,0)';      // 바탕 지도 칸 색(geo.js)은 그대로
  if (!L.colorway) L.colorway = MAC_COLORS[dark ? 'dark' : 'light'];
  L.font = Object.assign({ family: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', size: 11 }, L.font || {}, { color: fg });
  L.hoverlabel = Object.assign({ bgcolor: dark ? 'rgba(44,44,46,0.96)' : 'rgba(255,255,255,0.97)', bordercolor: dark ? '#48484a' : '#d1d1d6', font: { color: fg, family: L.font.family, size: 11.5 } }, L.hoverlabel || {});
  placeLegend(L, dark, line);
  if (L.legend) L.legend.font = Object.assign({}, L.legend.font || {}, { color: fg });
  if (L.title && typeof L.title === 'object') L.title.font = Object.assign({}, L.title.font || {}, { color: fg });
  if (!Object.keys(L).some(k => /^[xy]axis\d*$/.test(k)) && !L.scene) { L.xaxis = {}; L.yaxis = {}; }
  for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k) && L[k]) {
    const a = L[k]; a.gridcolor = grid; a.zerolinecolor = dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)'; if (!a.linecolor || a.linecolor === '#c7c7cc' || a.linecolor === '#505055') a.linecolor = line;
    if (a.ticks === undefined) a.ticks = ''; if (a.title && typeof a.title === 'object') a.title.standoff = a.title.standoff ?? 6;
    if (!a._colored) { a.tickfont = Object.assign({}, a.tickfont || {}, { color: fg }); if (a.title && typeof a.title === 'object') a.title.font = Object.assign({}, a.title.font || {}, { color: fg }); }
  }
  if (L.scene) for (const k of ['xaxis', 'yaxis', 'zaxis']) { L.scene[k] = Object.assign({}, L.scene[k] || {}, { gridcolor: grid, color: fg, backgroundcolor: 'rgba(0,0,0,0)', showbackground: false }); }
  return L;
}

/* ---- 작업 순서 표시줄 (v0.46): 열기 → 열 지정 → 분석 → 결과 확인 → 보고서. 지금 할 일을 강조, 누르면 그 단계로 ---- */
function flowState() {
  const has = S.files.length > 0, done = !!(S.grid && S.ev);
  const n = done && typeof verdictRows === 'function' ? verdictCount(verdictRows()) : null, o = n ? verdictOverall(n) : '';
  const miss = has && !done ? $$('#mapReady .no').length : 0;
  const st = [
    { k: 'open', t: '자료 열기', d: has ? `${S.files.length}개 파일` : 'CSV · Excel', ok: has },
    { k: 'map', t: '열 지정 확인', d: !has ? '' : done ? '적용됨' : miss ? `없는 항목 ${miss}개` : '자동 지정됨', ok: done || (has && !miss && !!$('#mapReady .ok')), warn: miss > 0 },
    { k: 'run', t: '분석', d: done ? `이륙 ${S.ev.TO.length} · 착륙 ${S.ev.LD.length}` : has ? 'Ctrl+Enter' : '', ok: done },
    { k: 'res', t: '결과 확인', d: n ? (n.bad + n.hold + n.warn ? `확인 필요 ${n.bad + n.hold + n.warn}` : VD_ST[o][0]) : '', ok: done && !!S._seenRes, tone: o },
    { k: 'rep', t: '보고서', d: S._reported ? '만듦' : done ? '인쇄 · PDF' : '', ok: done && !!S._reported } ];
  const cur = st.findIndex(x => !x.ok); return { st, cur: cur < 0 ? st.length : cur };
}
function renderFlow() {
  const el = $('#flow'); if (!el) return; const { st, cur } = flowState();
  el.innerHTML = st.map((x, i) => `<button type="button" class="fstep${x.ok ? ' ok' : ''}${i === cur ? ' cur' : ''}${x.warn ? ' warn' : ''}${x.tone ? ' t-' + x.tone : ''}" data-flow="${x.k}"${i > cur && !x.ok && x.k !== 'open' && (x.k !== 'run' || !S.files.length) ? ' aria-disabled="true"' : ''}>`
    + `<i>${x.ok ? '✓' : i + 1}</i><span><b>${x.t}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</span></button>${i < st.length - 1 ? '<em class="fsep"></em>' : ''}`).join('');
  renderNavBadges();
}
function flowGo(k) {
  if (k === 'open') { $('#file').click(); return; }
  if (k === 'map') { showTab('map'); return; }
  if (k === 'run') { if (!$('#btnRun').disabled) $('#btnRun').click(); return; }
  if (!(S.grid && S.ev)) return;
  if (k === 'res') { showTab('ov'); const c = $('#ovVerdictCard'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (k === 'rep') $('#btnReport').click();
}
// 사이드바 탭 옆 상태 표시: 개요 = 판정에서 확인할 개수(색 = 종합 판정), 품질 = 경고 수
function renderNavBadges() {
  const put = (tab, txt, tone, tip) => { const b = $(`#tabs button[data-tab="${tab}"]`); if (!b) return; let e = b.querySelector('.nb');
    if (!txt) { if (e) e.hidden = true; return; }
    if (!e) { e = document.createElement('em'); b.insertBefore(e, b.querySelector('kbd')); }
    e.hidden = false; e.className = 'nb nb-' + tone; e.textContent = txt; e.title = tip; };
  const done = !!(S.grid && S.ev), n = done && typeof verdictRows === 'function' ? verdictCount(verdictRows()) : null;
  if (n) { const o = verdictOverall(n), k = n.bad + n.hold + n.warn; put('ov', k ? String(k) : '✓', o, `종합 판정: ${VD_ST[o][0]}${k ? ` · 확인 필요 ${k}개` : ''}`); } else put('ov', '');
  const Q = done && S.quality; put('info', Q && Q.summary.warn ? String(Q.summary.warn) : '', 'bad', Q ? `품질 경고 ${Q.summary.warn}개` : '');
}

/* ---- 사이드바 아래 요약 ---- */
function renderSideFoot() {
  renderFlow();
  const el = $('#sideFoot'); if (!el) return;
  const icdLine = typeof ICD !== 'undefined' && ICD.dict ? `<div class="row2"><span>ICD</span><b title="${esc(ICD.dict.files.map(x => x.name).join(', '))}">${ICD.dict.list.length.toLocaleString()}개</b></div>` : '';
  if (!S.files.length) { el.innerHTML = '<div>자료를 여세요</div><div class="hint">왼쪽 위 <b>열기</b> 또는 파일을 끌어다 놓기</div>' + icdLine; return; }
  const tot = S.files.reduce((a, F) => a + F.blob.size, 0), prof = loadLS('fta.profileCur', '');
  let h = `<div><b>${S.files.length}개 파일</b> · ${fmtSize(tot)}</div>`;
  if (S.grid) {
    const FL = flightList(), ft = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0);
    h += `<div>자료 ${fmtDur(S.grid.t[S.grid.N - 1] - S.grid.t[0])}</div><div>비행 ${FL.length}회 · ${hms(ft, 0)}</div>`;
    if (S.quality) h += `<div>품질 ${S.quality.summary.warn ? `<b style="color:var(--bad)">경고 ${S.quality.summary.warn}</b>` : '<b style="color:var(--ok)">경고 없음</b>'}${S.quality.summary.caution ? ` · 주의 ${S.quality.summary.caution}` : ''}</div>`;
  } else h += '<div class="hint">분석 전</div>';
  if (prof) h += `<div class="row2"><span>기체</span><b>${esc(prof)}</b></div>`;
  if (S.stanag) h += '<div class="row2"><span>형식</span><b>STANAG 4586</b></div>';
  el.innerHTML = h + icdLine;
}

/* ---- 보기 구간(타임라인 선택) ---- */
S.view = null; S.viewVer = 0; S.curT = NaN; S.marks = [];
function viewIdx() {
  const g = S.grid; if (!S.view) return { a: 0, b: g.N - 1 };
  return { a: Math.max(0, lowerBound(g.t, S.view[0]) - 1), b: Math.min(g.N - 1, lowerBound(g.t, S.view[1])) };
}
function setView(r, from) {
  S.view = r && r[1] - r[0] > 0.2 ? [Math.min(r[0], r[1]), Math.max(r[0], r[1])] : null;
  S.viewVer++;
  drawTimeline(); tsRangeIn();
  $('#tlInfo').innerHTML = S.view ? `구간 <b>${fmtT(S.view[0])} ~ ${fmtT(S.view[1])}</b> (${fmtDur(S.view[1] - S.view[0])}) — 모든 그래프에 적용 · 더블클릭/Esc = 전체`
    : '드래그 = 구간 선택(모든 그래프에 적용) · 클릭 = 커서 · 더블클릭 = 전체';
  if (from === 'ts' || from === 'init') return;     // 시간 그래프 확대에서 온 것은 그 그래프가 이미 그 구간, init = 분석 직후(방금 그림)
  if (curTab === 'ts') { S.tsRange = S.view; renderTs(); }
  else if (curTab === 'trk') renderTrack();
  else if (curTab === 'xy') renderXY();
  else if (curTab === 'ov') renderOverview();
}

/* ---- 연동 커서: 시간 그래프·개요·타임라인이 같은 시각을 가리킴 ---- */
let curRaf = 0;
function setCursorTime(t) {
  if (!S.grid || !isFinite(t)) return;
  S.curT = t;
  if (curRaf) return;
  curRaf = requestAnimationFrame(() => {
    curRaf = 0; const t = S.curT;
    drawTimeline();
    const mv = [S.sig.mode ? modeName(sigAt('mode', t)) : '', S.sig.sysmode ? '체계 ' + sysModeName(sigAt('sysmode', t)) : ''].filter(Boolean).join(' · ');
    $('#tlCur').innerHTML = `커서 <b>${fmtT(t)}</b>${mv ? ' · ' + esc(mv) : ''}`;
    updateNow(t);
    if (curTab === 'ov') updateOvCursor(t);
  });
}
const NOW_KEYS = ['alt_msl', 'alt_wgs', 'radalt', 'eas', 'cas', 'tas', 'gs', 'vs', 'aoa', 'aos', 'pitch', 'roll', 'hdg', 'nz', 'mach', 'oat', 'rpm', 'wow_n', 'wow_l', 'wow_r', 'brake'];
/* 커서 시각의 값: 타임라인 바로 아래 한 줄 (모든 탭) */
function updateNow(t) {
  const i = Math.max(0, Math.min(S.grid.N - 1, Math.round((t - S.grid.t[0]) / S.grid.dt)));
  const ph = PHASES[S.ev.ph[i]], nv = (k, v) => `<span class="nv"><i>${k}</i><b>${v}</b></span>`;
  let h = nv('시각', fmtT(t));
  if (S.sig.mode) h += nv('조종방식', `<span class="sw" style="background:${modeColor(sigAt('mode', t))}"></span>${esc(modeName(sigAt('mode', t)))}`);
  if (S.sig.sysmode) h += nv('체계모드', esc(sysModeName(sigAt('sysmode', t))));
  h += nv('비행구간', `<span class="sw" style="background:${ph[2]}"></span>${ph[1]}`);
  for (const k of NOW_KEYS) if (S.sig[k]) { const s = S.sig[k], v = sigAt(k, t); h += nv(esc(s.label), `${s.kind === 'disc' ? f(v, 0) : f(v, Math.abs(v) >= 100 ? 1 : 2)} ${esc(s.unit || '')}`); }
  $('#tlNow').innerHTML = h;
}
function updateOvCursor(t) {
  const d = $('#ovMap');
  if (d && d.data && d._curIdx !== undefined && S.sig.lat) plotOp(d, 'cur', () => d.data && d.data[d._curIdx] ? Plotly.restyle(d, { x: [[sigAt('lon', t)]], y: [[sigAt('lat', t)]] }, [d._curIdx]) : null);
}

/* ---- 개요 ---- */
function renderOverview() {
  const g = S.grid, V = g.v, FL = flightList(), Q = S.quality;
  const ft = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0);
  const TO = S.ev.TO, LD = S.ev.LD;
  const kp = (lab, val, sub = '', cls = '') => `<div class="${cls}"><span>${lab}</span><b>${val}</b>${sub ? `<i>${sub}</i>` : ''}</div>`;
  const maxSink = LD.length ? Math.max(...LD.map(e => isFinite(e.sink) ? e.sink : -Infinity)) : NaN;
  const nb = LD.reduce((a, e) => a + (e.bounce ? e.bounce.n : 0), 0);
  // v0.46: 맨 앞 = 시험 판정 (누르면 판정 요약으로). 다른 카드의 warn/bad 와 섞이지 않게 vk- 색 이름
  const vn = verdictCount(verdictRows()), vo = verdictOverall(vn), vk = vn.bad + vn.hold + vn.warn;
  const vcard = `<div class="vk vk-${vo}" role="button" tabindex="0" data-flow="res" title="눌러서 시험 판정 요약 보기"><span>시험 판정</span><b>${VD_ST[vo][0]}</b><i>${vk ? `확인 필요 ${vk} · ` : ''}적합 ${vn.ok} · 기준 없음 ${vn.na}</i></div>`;
  $('#ovKpis').innerHTML = vcard + kp('시험 시간', hms(g.t[g.N - 1] - g.t[0], 0), `${fmtClock(g.t[0])} ~ ${fmtClock(g.t[g.N - 1])}`) +
    kp('비행', `${FL.length}회`, `총 비행시간 ${hms(ft, 0)}`) +
    kp('이륙 지상활주 (브레이크 해제~이륙)', TO.length ? `${f(TO[0].rollGS, 0)} m` : '-', TO.length ? [TO.length > 1 ? `${TO.length}회 평균 ${f(TO.reduce((a, e) => a + e.rollGS, 0) / TO.length, 0)} m` : `${f(TO[0].rollT, 1)} s`,
      isFinite(TO[0].totGS) ? `이륙완료까지 ${f(TO[0].totGS, 0)} m` : '', rollRefTxt(TO[0]).ok ? '' : '⚠ ' + rollRefTxt(TO[0]).txt].filter(Boolean).join(' · ') : '', TO.some(e => !rollRefTxt(e).ok) ? 'warn' : '') +
    kp('착륙 지상활주', LD.length ? `${f(LD[0].rollGS, 0)} m` : '-', LD.length ? `접지 GS ${f(LD[0].pts.D.gs, 0)} km/h` : '') +
    kp('최대 접지 강하율', isFinite(maxSink) ? `${f(maxSink, 2)} m/s` : '-', `바운스 ${nb}회`, isFinite(maxSink) && maxSink > 2 ? 'warn' : '') +
    kp('데이터 품질', Q ? (Q.summary.warn ? `경고 ${Q.summary.warn}` : '양호') : '-', Q ? `주의 ${Q.summary.caution} · 점검 ${Q.summary.items}항목` : '', Q ? (Q.summary.warn ? 'bad' : Q.summary.caution ? 'warn' : 'good') : '');
  const { a, b } = viewIdx();
  // 비행경로 + 커서 점
  const md = $('#ovMap');
  if (V.lat && V.lon) {
    const idx = stepIdx(a, b, PATH_PTS), st = idx[1] - idx[0] || 1;
    const mtr = trackTraces(a, b, 'mode', st);      // 범례 = 비행조종방식. 경로 위 글씨(방식 이름·이착륙 이름)는 없음, 이착륙 점은 마우스를 올리면 이름 (v0.26)
    const data = [...rwyTraces(), ...mtr].map(t => mtr.includes(t) ? t : Object.assign(t, { showlegend: false }));     // v0.28: 이착륙 지점 표시 없음 (경로·활주로만)
    const t0 = isFinite(S.curT) ? S.curT : g.t[a];
    data.push({ type: 'scatter', mode: 'markers', name: '커서', x: [sigAt('lon', t0)], y: [sigAt('lat', t0)], hoverinfo: 'skip', showlegend: false,
      marker: { size: 15, color: 'rgba(0,122,255,.25)', line: { color: '#007aff', width: 2.5 } } });
    md._curIdx = data.length - 1;
    const lay = geoLayout(V.lat[a] || V.lat.find(isFinite)); lay.margin = { l: 60, r: 10, t: 6, b: 40 };
    Object.assign(lay, modeLegend(lay, '비행조종방식', true));
    mapImages(lay);
    drawPlot(md, data, lay);
  } else note(md, '위도·경도 열이 없습니다.');
  // 고도·속도 (시간 = 가로축): 왼쪽 세로축 = 고도, 오른쪽 = 속도 (칩으로 바꿈)
  if (!S.ovAxes) S.ovAxes = { L: [S.sig.alt_msl ? 'alt_msl' : S.sig.alt_wgs ? 'alt_wgs' : 'radalt', 'radalt'].filter((k, j, a) => S.sig[k] && a.indexOf(k) === j), R: [S.sig.eas ? 'eas' : 'cas', 'gs'].filter(k => S.sig[k]), ra: 1 };
  if (!S.ovAxes.ra && S.sig.radalt) { if (!S.ovAxes.L.includes('radalt') && !S.ovAxes.R.includes('radalt')) S.ovAxes.L.push('radalt'); S.ovAxes.ra = 1; saveLS('fta.ovAxes', S.ovAxes); }     // v0.26: 레이더 고도 함께
  const range = [g.t[a], g.t[b]];
  const ser = [], put = [];
  for (const sd of ['L', 'R']) S.ovAxes[sd].filter(k => S.sig[k]).forEach(k => { const ax = unitAxis(put, sd, k); put.push([k, ax]); ser.push(Object.assign(sigSeries(k, 'raw', null), { panel: 1, axis: ax })); });   // 단위가 다르면 좌2·우2 눈금
  // v0.27: 배경 = 체계모드만 (조종방식 띠·이벤트 이름 글씨 없음, 이벤트는 점선만)
  stackPlot($('#ovAlt'), ser, { height: 460, bands: false, sysBands: !!S.sig.sysmode, events: [], range: S.view ? range : null, legend: true });     // v0.28: 이벤트 점선도 없음
  { const colOf = Object.fromEntries(ser.map(x => [x.key, x.color])); axisChips($('#ovAxEd'), S.ovAxes, () => { saveLS('fta.ovAxes', S.ovAxes); renderOverview(); }, { color: k => colOf[k] }); }
  // 이착륙 카드
  const evs = [...TO.map(e => ['to', e]), ...LD.map(e => ['ld', e])].sort((x, y) => (x[1].pts.L || x[1].pts.D).t - (y[1].pts.L || y[1].pts.D).t);
  $('#ovEvents').innerHTML = evs.map(([ty, e]) => ty === 'to'
    ? `<div class="evcard" data-ev="to:${S.ev.TO.indexOf(e)}"><span class="t" style="color:#ff9500">▲ 이륙 #${e.k}</span> <span class="pill">${fmtT(e.pts.L.t)}</span>${e.rwy ? ` <span class="pill">${esc(e.rwy.label)}</span>` : ''}
       <div class="v">지상활주 <b>${f(e.rollGS, 1)} m</b> (${esc((rollRefTxt(e).ok ? '' : '⚠ ') + rollRefTxt(e).txt)}) · ${f(e.rollT, 1)} s${isFinite(e.totGS) ? ` · 이륙완료까지 ${f(e.totGS, 0)} m` : ''} · 이륙 GS ${f(e.pts.L.gs, 0)} km/h${isFinite(e.pts.L.along) ? ` · 시단 ${f(e.pts.L.along, 0)} m` : ''}</div></div>`
    : `<div class="evcard" data-ev="ld:${S.ev.LD.indexOf(e)}"><span class="t" style="color:#ff3b30">▼ 착륙 #${e.k}</span> <span class="pill">${fmtT(e.pts.D.t)}</span>${e.rwy ? ` <span class="pill">${esc(e.rwy.label)}</span>` : ''}
       <div class="v">강하율 <b>${f(e.sink, 2)} m/s</b> · 접지 GS ${f(e.pts.D.gs, 0)} km/h · 바운스 ${e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'}${isFinite(e.pts.D.along) ? ` · 시단 ${f(e.pts.D.along, 0)} m, 편차 ${f(e.pts.D.cross, 1)} m` : ''} · 활주 ${f(e.rollGS, 0)} m</div></div>`).join('')
    || '<div class="hint">이착륙이 없습니다 (WOW 확인).</div>';
  // 조종방식 요약
  if (S.modes) {
    const M = S.modes, tot = M.allTot || 1;
    $('#ovModes').innerHTML = '<table>' + M.values.map(v => { const s = M.stat[v]; return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</td>
      <td style="width:42%"><div style="height:7px;border-radius:4px;background:${modeColor(v)};width:${Math.max(2, 100 * s.tot / tot)}%"></div></td><td class="num">${hms(s.tot, 0)}</td><td class="num">${f(100 * s.tot / tot, 1)}%</td></tr>`; }).join('') + '</table>';
  } else $('#ovModes').innerHTML = '<div class="hint">비행조종방식 열이 없습니다.</div>';
  { const FH = flightSummaryHtml(); $('#ovFlights').innerHTML = FH || '<div class="hint">이륙이 없습니다 (지상 시험이거나 공중에서 시작한 자료).</div>'; $('#ovFlCopy').hidden = !FH; }
  // 체계모드: 모드별 유지 시간 + 구간별 시작·종료
  const SH = sysModeHtml();
  $('#ovSys').innerHTML = SH ? `<div class="hint" style="margin-bottom:6px">기록 ${fmtT(SH.M.t0)} ~ ${fmtT(SH.M.t1)} (${hms(SH.M.tot, 0)}) · 총 비행시간 ${hms(ft, 0)}. 위에서 아래로 = 수행한 순서, 비행 경과 = 첫 이륙(비행 시작) 기준. 흐린 행 = 비행 전·후. 행을 누르면 그 시각으로 커서가 갑니다.</div>
    <div style="max-height:420px;overflow:auto">${SH.seg}</div><details style="margin-top:8px"><summary>모드별 합계 (유지 시간 · 횟수)</summary>${SH.sum}</details>` : '<div class="hint">체계모드 열이 없습니다.</div>';
  renderMarks();
  // 품질
  if (Q) {
    const bad = Q.rows.filter(r => r.status !== '정상').slice(0, 6);
    $('#ovQuality').innerHTML = (bad.length ? '<table>' + bad.map(r => `<tr><td style="color:${r.status === '경고' ? 'var(--bad)' : 'var(--warn)'};font-weight:600">${r.status}</td><td>${esc(r.sig)}</td><td class="hint">${esc(r.note)}</td></tr>`).join('') + '</table>'
      : '<div style="color:var(--ok);font-weight:600">✔ 점검 항목 모두 정상</div>') + `<div class="hint" style="margin-top:6px">자세한 내용: 품질 · 분석 정보 (7)</div>` + cfgDiffHtml();
  }
  renderVerdict();
  if (isFinite(S.curT)) updateOvCursor(S.curT);
}

/* ---- 시험점 · 메모 (IADS 의 Test Point / Event Marker 처럼) ---- */
function addMark(t) {
  if (!S.grid) return;
  if (!isFinite(t)) t = S.view ? (S.view[0] + S.view[1]) / 2 : S.grid.t[0];
  const name = prompt(`시험점·메모 이름 (${fmtT(t)})`, `TP-${S.marks.length + 1}`);
  if (name === null) return;
  S.marks.push({ t, name: name.trim() || `TP-${S.marks.length + 1}` }); S.marks.sort((a, b) => a.t - b.t);
  afterMarks();
}
function afterMarks() { drawTimeline(); if (curTab === 'ov') renderMarks(); if (curTab === 'ts') renderTs(); }
function renderMarks() {
  const el = $('#ovMarks'); if (!el) return;
  el.innerHTML = S.marks.length ? '<table>' + S.marks.map((m, i) => `<tr><td class="num" style="width:110px">${fmtT(m.t)}</td><td><b>${esc(m.name)}</b>${S.sig.mode ? ` <span class="pill">${esc(modeName(sigAt('mode', m.t)))}</span>` : ''}</td>
    <td class="num" style="white-space:nowrap"><button class="btn sub" data-mk="go:${i}">이동</button> <button class="btn sub" data-mk="ren:${i}">이름</button> <button class="btn sub" data-mk="del:${i}">삭제</button></td></tr>`).join('') + '</table>'
    : '<div class="hint">아직 없습니다. 타임라인에서 커서를 놓고 <b>＋ 시험점</b>(또는 M 키)을 누르면 그 시각에 표시가 생기고, 모든 시간 그래프·보고서·분석 기록에 들어갑니다.</div>';
}

/* ---- 타임라인 (아래): 고도 윤곽 · 조종방식 띠 · 비행구간 띠 · 이착륙 · 시험점 · 선택 구간 · 커서 ---- */
let tl = { drag: null };
function tlX(t, w) { const g = S.grid, t0 = g.t[0], t1 = g.t[g.N - 1]; return (t - t0) / Math.max(1e-9, t1 - t0) * w; }
function tlT(x, w) { const g = S.grid, t0 = g.t[0], t1 = g.t[g.N - 1]; return t0 + Math.max(0, Math.min(1, x / w)) * (t1 - t0); }
function drawTimeline() {
  const cv = $('#tlCanvas'); if (!cv || !S.grid || !$('#timeline').classList.contains('on')) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const g = S.grid, dark = isDark(), mu = dark ? '#98989f' : '#86868b';
  c.fillStyle = dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.035)'; c.fillRect(0, 0, W, H);
  // 고도 윤곽 (0~34 px)
  const alt = g.v.alt_msl || g.v.alt_wgs || g.v.radalt;
  if (alt) {
    let mn = Infinity, mx = -Infinity; const st = Math.max(1, Math.floor(g.N / (W * 2)));
    for (let i = 0; i < g.N; i += st) { const v = alt[i]; if (isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } }
    c.beginPath(); c.moveTo(0, 34);
    for (let i = 0; i < g.N; i += st) { const v = alt[i]; if (!isFinite(v)) continue; c.lineTo(tlX(g.t[i], W), 34 - 30 * (v - mn) / Math.max(1, mx - mn)); }
    c.lineTo(W, 34); c.closePath(); c.fillStyle = dark ? 'rgba(10,132,255,.22)' : 'rgba(0,122,255,.14)'; c.fill();
    c.strokeStyle = dark ? 'rgba(10,132,255,.7)' : 'rgba(0,122,255,.55)'; c.lineWidth = 1; c.stroke();
  }
  // 조종방식 띠 (37~47) · 비행구간 띠 (49~54)
  if (S.modes) for (const sg of S.modes.segs) { c.fillStyle = modeColor(sg.val); c.fillRect(tlX(g.t[sg.s], W), 37, Math.max(1, tlX(g.t[sg.e] + g.dt, W) - tlX(g.t[sg.s], W)), 10); }
  let s0 = 0;
  for (let i = 1; i <= g.N; i++) if (i === g.N || S.ev.ph[i] !== S.ev.ph[s0]) { c.fillStyle = PHASES[S.ev.ph[s0]][2]; c.fillRect(tlX(g.t[s0], W), 49, Math.max(1, tlX(g.t[i - 1], W) - tlX(g.t[s0], W)), 5); s0 = i; }
  // 이착륙 (▲ ▼) · 시험점 (깃발)
  const tri = (x, up, col) => { c.fillStyle = col; c.beginPath(); if (up) { c.moveTo(x, 56); c.lineTo(x - 5, 64); c.lineTo(x + 5, 64); } else { c.moveTo(x, 64); c.lineTo(x - 5, 56); c.lineTo(x + 5, 56); } c.fill(); };
  for (const e of S.ev.TO) tri(tlX(e.pts.L.t, W), true, '#ff9500');
  for (const e of S.ev.LD) tri(tlX(e.pts.D.t, W), false, '#ff3b30');
  c.font = '10px -apple-system, sans-serif';
  for (const m of S.marks) { const x = tlX(m.t, W); c.strokeStyle = '#5e5ce6'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 56); c.stroke(); c.fillStyle = '#5e5ce6'; c.fillRect(x, 0, Math.min(90, c.measureText(m.name).width + 6), 12); c.fillStyle = '#fff'; c.fillText(m.name, x + 3, 9); }
  // 선택 구간 (밖은 어둡게)
  const r = tl.drag ? [tl.drag.t0, tl.drag.t1] : S.view;
  if (r) {
    const x0 = tlX(Math.min(r[0], r[1]), W), x1 = tlX(Math.max(r[0], r[1]), W);
    c.fillStyle = dark ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.62)'; c.fillRect(0, 0, x0, H); c.fillRect(x1, 0, W - x1, H);
    c.strokeStyle = '#007aff'; c.lineWidth = 1.5; c.strokeRect(x0, 0.75, Math.max(1, x1 - x0), H - 1.5);
  }
  // 커서
  if (isFinite(S.curT)) { const x = tlX(S.curT, W); c.strokeStyle = dark ? '#fff' : '#1d1d1f'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  // 시각 눈금 (양 끝)
  c.fillStyle = mu; c.fillText(fmtClock(g.t[0]) || '', 3, 33); const end = fmtClock(g.t[g.N - 1]) || ''; c.fillText(end, W - c.measureText(end).width - 3, 33);
}
function bindTimeline() {
  const cv = $('#tlCanvas');
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, w: r.width }; };
  cv.addEventListener('mousedown', e => { if (!S.grid) return; const p = pos(e); tl.drag = { x0: p.x, t0: tlT(p.x, p.w), t1: tlT(p.x, p.w) }; });
  window.addEventListener('mousemove', e => {
    if (!S.grid) return;
    if (tl.drag) { const p = pos(e); tl.drag.t1 = tlT(p.x, p.w); tl.drag.moved = Math.abs(p.x - tl.drag.x0) > 4; drawTimeline(); return; }
    if (e.target === cv) { const p = pos(e); setCursorTime(tlT(p.x, p.w)); }
  });
  window.addEventListener('mouseup', () => {
    if (!tl.drag) return;
    const d = tl.drag; tl.drag = null;
    if (d.moved) setView([d.t0, d.t1]); else { setCursorTime(d.t0); drawTimeline(); }
  });
  cv.addEventListener('dblclick', () => setView(null));
  window.addEventListener('resize', () => drawTimeline());
}

/* ---- 메뉴 · 단축키 ---- */
function bindChrome() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-menu]');
    for (const m of $$('.menu.open')) if (!b || m !== b.parentNode) m.classList.remove('open');
    if (b) { b.parentNode.classList.toggle('open'); return; }
    if (e.target.closest('.pop button')) for (const m of $$('.menu.open')) m.classList.remove('open');
  });
  $('#themeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; saveLS('fta.theme', b.dataset.theme); applyTheme(); if (S.grid) showTab(curTab); drawTimeline(); });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (loadLS('fta.theme', 'auto') === 'auto') { applyTheme(); if (S.grid) showTab(curTab); } });
  $('#btnRun').addEventListener('click', () => $('#btnApply').click());
  $('#tlAll').addEventListener('click', () => setView(null));
  $('#tlMark').addEventListener('click', () => addMark(S.curT));
  $('#ovEvents').addEventListener('click', e => { const c = e.target.closest('[data-ev]'); if (!c) return; showTab('evt'); $('#evtSel').value = c.dataset.ev; renderEvt(); });
  $('#ovSys').addEventListener('click', e => { const r = e.target.closest('tr[data-t]'); if (r) setCursorTime(+r.dataset.t); });
  $('#ovMarks').addEventListener('click', e => {
    const b = e.target.closest('[data-mk]'); if (!b) return;
    const [op, i] = b.dataset.mk.split(':'), m = S.marks[+i];
    if (op === 'del') S.marks.splice(+i, 1);
    if (op === 'ren') { const n = prompt('이름', m.name); if (n !== null) m.name = n.trim() || m.name; }
    if (op === 'go') { setCursorTime(m.t); setView([m.t - 30, m.t + 30]); return; }
    afterMarks();
  });
  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'select', 'textarea'].includes(tag)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); $('#file').click(); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); if (!$('#btnApply').disabled) $('#btnApply').click(); return; }
    if (mod) return;
    if (e.key === 'Escape') { for (const m of $$('.menu.open')) m.classList.remove('open'); if (S.view) setView(null); return; }
    if ((e.key === 'm' || e.key === 'M') && S.grid) { addMark(S.curT); return; }
    if (/^[1-9]$/.test(e.key)) { const b = $$('#tabs button:not([data-tab=icd])')[+e.key - 1]; if (b && !b.disabled) showTab(b.dataset.tab); }
    if (e.key === 'i' || e.key === 'I') showTab('icd');
  });
}

/* ---------- 탭 ---------- */
let curTab = 'map';
function showTab(t, again) {
  curTab = t;
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.tab === t);
  const nb = $(`#tabs button[data-tab="${t}"] span`); if (nb) $('#pageTitle').textContent = nb.textContent;
  renderSideFoot();
  for (const s of $$('section.tab')) s.classList.toggle('on', s.id === 'tab-' + t);
  { const d3 = $('#trk3d'); if (t !== 'trk' && d3 && d3.data) { Plotly.purge(d3); d3._pq = null; } }
  { const dx = $('#xyPlot'); if (t !== 'xy' && dx && dx._is3d && dx.data) { Plotly.purge(dx); dx._pq = null; } }      // 교차 그래프 3D 도 (v0.31)      // 3D(WebGL 그림판)는 비행경로 탭을 떠나면 비움 (v0.29)
  if (t === 'icd') renderIcd();
  if (t === 'tool') renderTool();
  if (!S.grid) return;
  if (t === 'ts') { renderTsControls(); renderTs(); }
  if (t === 'ov') { renderOverview(); if (!S._seenRes) { S._seenRes = true; renderFlow(); } }
  if (t === 'trk') renderTrack();
  if (t === 'xy') renderXY();
  if (t === 'evt') { const v = $('#evtSel').value; renderEvtSelect(); if (v && $(`#evtSel option[value="${v}"]`)) $('#evtSel').value = v; renderEvt(); }
  if (t === 'evt') renderTdDisp();
  if (t === 'info') { renderInfo(); renderQuality(); renderModeTimes(); renderModes(); renderLink(); }
  setTimeout(() => checkTab(t, again), 400);
}

/* ---------- 내보내기 ---------- */
const safeName = n => String(n || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150);
function download(name, text, type = 'text/csv') {
  saveBlob(name, new Blob([type === 'text/csv' ? '\uFEFF' + text : text], { type: type + ';charset=utf-8' }));      // 저장 위치 묻기 창이 떠도 실패하지 않게 (pptx.js saveBlob)
  uxEv('exp');
}
const base = () => (S.files[0]?.name || 'data').replace(/\.[^.]+$/, '');
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !isFinite(+s)) s = "'" + s;     // Excel 수식으로 읽히지 않게
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const gridHead = k => S.sig[k].label + (S.sig[k].unit ? `[${S.sig[k].unit}]` : '');   // 공통 시간축 CSV 열 이름 (분석 기록 grid.columns 와 같음)
function exportGrid() {
  const g = S.grid, keys = Object.keys(g.v);
  const parts = ['\uFEFF' + ['time_abs_s', 'time', 'phase', ...keys.map(gridHead)].map(csvCell).join(',') + '\n'];
  let buf = [];
  for (let i = 0; i < g.N; i++) {
    buf.push([g.t[i].toFixed(4), fmtT(g.t[i]), PHASES[S.ev.ph[i]][0], ...keys.map(k => isFinite(g.v[k][i]) ? +g.v[k][i].toFixed(HIGH_PREC.has(k) ? 8 : 4) : '')].join(','));
    if (buf.length === 20000) { parts.push(buf.join('\n') + '\n'); buf = []; }
  }
  if (buf.length) parts.push(buf.join('\n') + '\n');
  saveBlob(`${base()}_grid_${g.hz}Hz.csv`, new Blob(parts, { type: 'text/csv;charset=utf-8' }));
}
function metaLines() {
  return ['[분석 정보]', `프로그램,비행시험 데이터 분석기 ${APP_VERSION}`, `분석 시각,${new Date().toISOString()}`, `프로파일,${csvCell(loadLS('fta.profileCur', '') || '-')}`,
    ...S.files.map(F => ['파일', F.name, F.blob.size + ' B', 'SHA-256 ' + (F.sha256 || '-'), '시간 열 ' + (F.tcol || '-'), '보정 ' + (F.toff || 0) + ' s'].map(csvCell).join(',')), ''];
}
function exportEvents() {
  const head = ['구분', '번호', '지점', '시각', '경과(s)', '위도', '경도', 'GS(km/h)', 'EAS(km/h)', 'RA(m)', 'MSL(m)', '시단거리(m)', '중심선편차(m 우+)', '조종방식', '활주시간(s)', '활주거리GS(m)', '활주거리직선(m)', '공중구간거리GS(m)', '강하율(m/s)', '바운스(회)'];
  const lines = [...metaLines(), '[이착륙 결과]', head.join(',')];
  const pt = (ty, e, nm, p, extra = []) => { if (p) lines.push([ty, e.k, nm, fmtT(p.t), f(p.t - S.t0, 3), f(p.lat, 7), f(p.lon, 7), f(p.gs, 2), f(p.eas, 2), f(p.radalt, 2), f(p.alt_msl, 2), f(p.along, 1), f(p.cross, 2), modeName(p.mode), ...extra].map(csvCell).join(',')); };
  const RN = { brake: '이륙시작(브레이크해제)', mode: '이륙시작(자동이륙진입)', gs: '이륙시작(GS기준)' };
  for (const e of S.ev.TO) {
    for (const o of ['brake', 'mode', 'gs']) pt('이륙', e, RN[o] + (e.rollUsed === o ? '*' : ''), e.pts['r_' + o]);
    for (const [k, nm] of WHEELS) pt('이륙', e, nm + ' 떨어짐', e.wh[k]);
    pt('이륙', e, '이륙(모든바퀴공중)', e.pts.L, [f(e.rollT, 2), f(e.rollGS, 1), f(e.rollGeo, 1)]);
    pt('이륙', e, '이륙완료', e.pts.C, ['', '', '', f(e.airGS, 1)]);
  }
  for (const e of S.ev.LD) {
    pt('착륙', e, '접근기준높이', e.pts.A);
    pt('착륙', e, '접지', e.pts.D, ['', '', '', f(e.airGS, 1), f(e.sink, 2), e.bounce ? e.bounce.n : '']);
    for (const [k, nm] of WHEELS) pt('착륙', e, nm + ' 접지', e.wh[k]);
    pt('착륙', e, '활주끝', e.pts.E, [f(e.rollT, 2), f(e.rollGS, 1), f(e.rollGeo, 1)]);
  }
  download(`${base()}_events.csv`, lines.join('\n'));
}
function exportModes() {
  const M = S.modes, g = S.grid;
  const lines = [...metaLines(), '[조종방식별 요약]', ['기록값', '이름', '사용시간(s)', '전체%', '비행중%', '구간수', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(',')];
  for (const v of M.values) { const s = M.stat[v]; lines.push([v, modeName(v), f(s.tot, 2), f(100 * s.tot / M.allTot, 2), M.airTot ? f(100 * s.air / M.airTot, 2) : '', s.n, ...s.pc.map(x => f(x, 2))].map(csvCell).join(',')); }
  lines.push('', '[구간 목록]', ['No', '기록값', '이름', '시작', '끝', '시작경과(s)', '끝경과(s)', '지속(s)', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(','));
  M.segs.forEach((sg, k) => lines.push([k + 1, sg.val, modeName(sg.val), fmtT(g.t[sg.s]), fmtT(g.t[sg.e] + g.dt), f(g.t[sg.s] - S.t0, 2), f(g.t[sg.e] + g.dt - S.t0, 2), f(sg.dur, 2), ...sg.pc.map(c => f(c * g.dt, 2))].map(csvCell).join(',')));
  const FL = flightList();
  lines.push('', '[비행시간]', ['비행', '이륙', '접지', '비행시간', '비행시간(s)', '이륙시작', '착륙활주끝', '활주포함(s)'].map(csvCell).join(','));
  for (const fl of FL) lines.push([fl.k, fmtT(fl.t0), isFinite(fl.t1) ? fmtT(fl.t1) : '착륙 없음', isFinite(fl.t1) ? hms(fl.t1 - fl.t0, 1) : '', f(fl.t1 - fl.t0, 2), fmtT(fl.r0), isFinite(fl.r1) ? fmtT(fl.r1) : '', f(fl.r1 - fl.r0, 2)].map(csvCell).join(','));
  lines.push(['합계', '', '', hms(FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0), 1)].map(csvCell).join(','));
  lines.push('', '[조종방식별 사용 시각 - 전체 기록]', ['조종방식', '시작', '끝', '지속', '지속(s)'].map(csvCell).join(','));
  const g2 = S.grid, ivs = modeIntervals(g2.t[0], g2.t[g2.N - 1] + g2.dt);
  for (const v of M.values) for (const x of ivs.filter(x => x.val === v)) lines.push([modeName(v), fmtT(x.t0), fmtT(x.t1), hms(x.dur, 1), f(x.dur, 2)].map(csvCell).join(','));
  download(`${base()}_modes.csv`, lines.join('\n'));
}

/* ---------- 샘플 데이터 (가상) ---------- */
function makeSample() {
  // 행 기준 50 Hz. 각 신호는 다른 주기로만 값이 채워짐 (빈 칸 = 그 시각에 갱신 없음)
  const dt = 0.02, lat0 = 37.8638, lon0 = 127.1760, elev = 150, rwy = 31;
  let t = 0, x = 0, y = 0, h = 0, v = 0, hdg = 300, vs = 0, st = 'idle', ts = 0, mode = 1, bounce = -1, brake = 0, rs = null;
  const rnd = (s) => (Math.random() - 0.5) * 2 * s;
  const head = ['TIME_UTC', 'GPS_TOW_s', 'GPS_LAT_deg', 'GPS_LON_deg', 'GPS_ALT_WGS84_m', 'GPS_GND_SPD_kmh', 'ADC_ALT_MSL_m', 'ADC_EAS_kmh', 'RAD_ALT_m', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FLT_CTRL_MODE', 'AHRS_PITCH_deg', 'AHRS_ROLL_deg', 'AHRS_HDG_deg'];
  const FC = [0, 17, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], GP = [1, 2, 3, 4, 5];
  head[17] = 'ADC_TIME';
  const fcc = [FC.map(i => head[i]).join(',')], gps = [['GPS_TIME', ...GP.map(i => head[i])].join(',')];
  const go = (s) => { st = s; ts = t; };
  const toward = (a, b, r) => a + Math.max(-r * dt, Math.min(r * dt, b - a));
  let roll = 0, pitch = 0, k = 0;
  // eslint-disable-next-line no-unmodified-loop-condition -- st 는 go() 안에서 바뀜
  while (st !== 'done') {
    const e = t - ts;
    let tr = 0;   // turn rate deg/s
    switch (st) {
      case 'idle': mode = 1; v = 0; brake = 0; if (e > 20) go('taxi'); break;
      case 'taxi': mode = 1; brake = 1; v = toward(v, 4.2, 0.8); tr = (rwy - hdg + 360) % 360 > 2 && e > 15 ? 2 : 0; if (e > 50) go('hold'); break;
      case 'hold': mode = 2; brake = 0; v = toward(v, 0, 1.5); hdg = toward(hdg, rwy, 2); if (e > 12) { go('roll'); rs = [x, y]; } break;
      case 'roll': mode = 2; brake = 1; v += 2.4 * dt; pitch = v > 38 ? toward(pitch, 8, 3) : 0; if (v >= 42) { go('climb'); } break;
      case 'climb': mode = 3; v = toward(v, 55, 0.8); vs = toward(vs, 5, 2); pitch = toward(pitch, 9, 2); if (h > 300) go('lv1'); break;
      case 'lv1': mode = 4; vs = toward(vs, 0, 1); v = toward(v, 60, 0.5); pitch = toward(pitch, 2, 2); if (e > 40) go('turn1'); break;
      case 'turn1': mode = 5; tr = 3; if (e > 60) go('dw'); break;
      case 'dw': mode = 6; if (e > 147) go('turn2'); break;
      case 'turn2': mode = 7; tr = 3; vs = toward(vs, -2, 0.5); if (e > 60) go('final'); break;
      case 'final': mode = 8; v = toward(v, 40, 0.4); vs = toward(vs, h > 20 ? -3 : -0.8, 0.8); pitch = toward(pitch, h > 10 ? 2 : 5, 2);
        if (h <= 0.05) { h = 0; vs = 0; bounce = t; go('ldroll'); } break;
      case 'ldroll': mode = 9; brake = 0; v = toward(v, 0, 3); pitch = toward(pitch, 0, 3); if (v < 5.5) go('taxiin'); break;
      case 'taxiin': mode = 9; brake = 1; v = toward(v, 4, 0.8); tr = e > 10 && e < 40 ? 3 : 0; if (e > 45) go('stop'); break;
      case 'stop': mode = 1; brake = 0; v = toward(v, 0, 1.5); if (e > 15) go('done'); break;
    }
    hdg = (hdg + tr * dt + 360) % 360;
    roll = toward(roll, st === 'turn1' || st === 'turn2' ? 25 : 0, 8);
    h = Math.max(0, h + vs * dt);
    x += v * Math.sin(hdg * Math.PI / 180) * dt; y += v * Math.cos(hdg * Math.PI / 180) * dt;
    if (st === 'final') { x += 0.15 * Math.sin((rwy + 90) * Math.PI / 180) * dt; y += 0.15 * Math.cos((rwy + 90) * Math.PI / 180) * dt; }   // 측풍 편류
    const air = h > 0.05 || st === 'final';
    let wl = air ? 0 : 1, wr = wl, wn = air || pitch > 1.5 ? 0 : 1;
    if (bounce > 0) {
      if (t - bounce < 0.15) wr = 0;                                   // 좌 주륜 먼저 접지
      if (t - bounce > 0.3 && t - bounce < 0.5) wl = wr = 0;           // 접지 직후 튐(바운스)
    }
    const lat = lat0 + y / 111320, lon = lon0 + x / (111320 * Math.cos(lat0 * Math.PI / 180));
    const sod = 2 * 3600 + 15 * 60 + t;
    const hh = Math.floor(sod / 3600), mm = Math.floor(sod % 3600 / 60), ss = sod % 60;
    const r = new Array(head.length).fill('');
    r[0] = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`;
    if (k % 10 === 0) {   // GPS 5 Hz
      r[1] = (4 * 86400 + sod + 18).toFixed(1); r[2] = (lat + rnd(2e-6)).toFixed(7); r[3] = (lon + rnd(2e-6)).toFixed(7);
      r[4] = (elev + 25.4 + h + rnd(0.8)).toFixed(2); r[5] = Math.max(0, v * 3.6 + rnd(0.3)).toFixed(2);
    }
    if (k % 2 === 0) {    // 대기자료 25 Hz (자기 시간 열 ADC_TIME)
      r[17] = r[0];
      r[6] = (elev + h + rnd(0.3)).toFixed(2);
      const eas = v * 3.6 + 18 * Math.cos((hdg - rwy) * Math.PI / 180);
      r[7] = (eas < 40 ? 0 : eas + rnd(0.5)).toFixed(2);
    }
    if (k % 5 === 0 && h < 700) r[8] = (h + 0.4 + rnd(0.1)).toFixed(2);  // 레이더고도 10 Hz
    r[9] = wn; r[10] = wl; r[11] = wr;                                       // WOW 50 Hz
    if (k % 5 === 0) r[12] = brake;                                          // 브레이크 10 Hz
    if (k % 25 === 0) r[13] = mode;                                          // 조종방식 2 Hz
    r[14] = (pitch + rnd(0.1)).toFixed(2); r[15] = (roll + rnd(0.1)).toFixed(2); r[16] = hdg.toFixed(2);
    fcc.push(FC.map(i => r[i]).join(','));
    if (k % 10 === 0) { const g = sod + 18, gh = Math.floor(g / 3600), gm = Math.floor(g % 3600 / 60), gsx = g % 60;
      gps.push([`${String(gh).padStart(2, '0')}:${String(gm).padStart(2, '0')}:${gsx.toFixed(2).padStart(5, '0')}`, ...GP.map(i => r[i])].join(',')); }
    t += dt; k++;
  }
  // 샘플용 활주로: 이륙 시작 40 m 뒤 ~ 2400 m
  const c = Math.cos(lat0 * Math.PI / 180), ux = Math.sin(rwy * Math.PI / 180), uy = Math.cos(rwy * Math.PI / 180);
  const ll = (px, py) => [(lat0 + py / 111320).toFixed(7), (lon0 + px / (111320 * c)).toFixed(7)];
  const p1 = ll(rs[0] - 40 * ux, rs[1] - 40 * uy), p2 = ll(rs[0] + 2360 * ux, rs[1] + 2360 * uy);
  return { fcc: fcc.join('\n'), gps: gps.join('\n'), rwy: { rwy1Lat: p1[0], rwy1Lon: p1[1], rwy2Lat: p2[0], rwy2Lon: p2[1] } };
}

/* ---------- 이벤트 연결 ---------- */
function filesChanged(note) {
  S.sig = {}; S.grid = null; S.tsSel = null;
  guessMapping();
  renderMapping();
  $('#btnApply').disabled = $('#btnRun').disabled = !S.files.length;
  $('#timeline').classList.remove('on'); S.view = null; S.curT = NaN;
  S.marks = (S.pendingRecord && S.pendingRecord.marks) ? S.pendingRecord.marks.slice() : [];
  for (const b of $$('#tabs button')) b.disabled = !['map', 'icd', 'tool'].includes(b.dataset.tab);
  for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode', '#btnMlSend', '#btnMlCopy']) $(id).disabled = true;
  showTab('map');
  msg(note || '파일별 기본 시간 열과 항목별 열을 확인하고 "열 지정 적용 & 분석"을 누르세요.', 'ok');
}
function resetMapping() { S.map = {}; S.tmap = {}; S.extras = []; S.umap = {}; S.guess = {}; S.uDef = {}; }
async function addFile(name, blob, opts = {}) {
  const saved = loadLS('fta.mapping', {});
  const F = { name, blob, enc: opts.enc || S.cfg.enc, src: opts.src || null, headers: [], sample: [], cache: {}, tcol: '', toff: 0 };
  await parseFile(F);
  const old = S.files.findIndex(x => x.name === name);
  if (old >= 0) S.files[old] = F; else S.files.push(F);
  // 시간 열 · 보정값 기억
  F.tcol = (saved.ftime || []).find(h => F.headers.includes(h)) || '';
  F.toff = F.tcol && saved.foff && isFinite(saved.foff[F.tcol]) ? +saved.foff[F.tcol] : 0;
  F.toffMem = !!F.toff;                     // 이전 자료에서 기억한 보정 — 표·분석 메시지에 표시
  const rf = S.pendingRecord && S.pendingRecord.files.find(x => x.name === name);
  if (rf) { F.tcol = String(rf.timeColumn ?? ''); F.toff = +rf.timeOffset || 0; }
}
/* 샘플이 쓴 설정(활주로·자동이륙 방식·GPS_TIME −18 s 같은 시각 보정 기억·열 지정)이 실제 자료에 남지 않게: 샘플 전 상태로 되돌림 */
const SAMPLE_KEYS = ['fta.cfg', 'fta.mapping', 'fta.modeNames'];
function leaveSample() {
  const sn = S.sampleSnap; if (!sn) return false;
  for (const [k, v] of Object.entries(sn.ls)) { try { if (v === null) LS.removeItem(k); else LS.setItem(k, v); } catch (e) { /* 저장 공간 */ } }
  try { LS.removeItem('fta.sampleSnap'); } catch (e) { /* 저장 공간 */ }
  S.cfg = cleanCfg(Object.assign(JSON.parse(sn.cfg), { enc: S.cfg.enc })); S.modeNames = JSON.parse(sn.modeNames || '{}'); S.sampleSnap = null; S.res = null;
  const had = S.files.some(F => F.isSample);
  S.files = S.files.filter(F => !F.isSample); if (had) resetMapping();
  cfgToUI(); return true;
}
async function loadFiles(list) {
  uxEv('open');
  const leftSample = leaveSample();
  list = Array.from(list || []).filter(Boolean);
  const icdF = list.filter(f => /\.(accdb|mdb|accde|mde)$/i.test(f.name) || /icd.*\.json$/i.test(f.name));
  if (icdF.length) { list = list.filter(f => !icdF.includes(f)); showTab('icd'); await icdOpen(icdF); }
  if (!list.length) return;
  msg('읽는 중…');
  S.cfg.enc = $('#enc').value; saveLS('fta.cfg', S.cfg);
  const errs = [], notes = [];
  for (const fl of list) {
    if (!XL.isExcelName(fl.name)) { await addFile(fl.name, fl); continue; }
    try {                                    // Excel: 시트마다 CSV 로 바꿔 CSV 파일과 똑같이 다룸 (자료 있는 시트 모두)
      msg(`Excel 읽는 중: ${fl.name} (${fmtSize(fl.size)})…`); await sleep(10);
      const parts = await excelToFiles(fl);
      for (const p of parts) await addFile(p.name, p.blob, p.text ? {} : { enc: 'utf-8', src: { file: fl.name, size: fl.size, sheet: p.sheet, kind: p.kind } });
      if (parts.length > 1) notes.push(`${fl.name}: 시트 ${parts.length}개`);
    } catch (e) { errs.push(`${fl.name}: ${e.message}`); }
  }
  filesChanged();
  if (leftSample) notes.unshift('샘플 자료와 샘플 설정(활주로·시각 보정 등)을 치웠습니다');
  if (errs.length) msg('열지 못한 파일 — ' + errs.join(' · '), 'err');
  else if (notes.length) msg($('#msg').textContent + ' · ' + notes.join(' · '), 'ok');
}
/* 분석 기록·프로파일 파일 암호 (보안 · 잠금 설정에서 켬). 결과: 저장할 글 또는 null(취소) */
async function sealExport(text, kind) {
  if (!loadLS('fta.encFiles', false)) return text;
  const pw = await VAULT.askPassword({ title: '파일 암호 정하기', text: '이 파일을 열 때 넣을 암호입니다. 받는 사람에게는 파일과 다른 경로(전화 등)로 알려 주세요. 잊으면 열 수 없습니다.', confirm: true, check: true });
  if (!pw) { msg('저장을 취소했습니다.'); return null; }
  return VAULT.encryptFile(text, pw, kind);
}
async function readMaybeEncrypted(text, what) {
  const j = JSON.parse(text);
  if (!VAULT.isEncryptedFile(j)) return j;
  for (let i = 0; i < 5; i++) {
    const pw = await VAULT.askPassword({ title: `암호가 걸린 ${what} 파일`, text: i ? '암호가 맞지 않습니다. 다시 넣으세요.' : '파일을 만들 때 정한 암호를 넣으세요.' });
    if (!pw) return null;
    try { return JSON.parse(await VAULT.decryptFile(j, pw)); } catch (e) { /* 틀린 암호 */ }
  }
  throw new Error('암호가 5번 틀렸습니다.');
}
function bindLock() {
  $('#btnLock').addEventListener('click', () => VAULT.lockNow());
  $('#lockNow2').addEventListener('click', () => VAULT.lockNow());
  $('#lockPw').addEventListener('click', async () => { if (await VAULT.changePassword()) msg('앱 암호를 바꿨습니다. 저장 정보를 새 암호로 다시 암호화했습니다.', 'ok'); });
  const sel = $('#lockAuto'), m = VAULT.getAutoMin();
  if (![...sel.options].some(o => +o.value === m)) sel.insertAdjacentHTML('beforeend', `<option value="${m}">${m}분</option>`);
  sel.value = String(m); sel.addEventListener('change', () => VAULT.setAutoMin(sel.value));
  $('#encFiles').checked = !!loadLS('fta.encFiles', false);
  $('#encFiles').addEventListener('change', e => saveLS('fta.encFiles', e.target.checked));
}
function init() {
  loadState(); bindLock();
  { const sn = loadLS('fta.sampleSnap', null); if (sn && sn.ls && sn.cfg) { S.sampleSnap = sn; leaveSample(); } }
  applyTheme(); bindChrome(); bindTimeline(); renderSideFoot(); renderFiles(); bindIcd(); icdRestore(); bindGeo(); geoRestore(); bindDeck(); $('#btnDeck').addEventListener('click', renderDeckDlg); bindTool(); bindValid(); histLoad();
  $('#appVer').textContent = 'v' + APP_VERSION + ' · 오프라인';
  cfgToUI();
  $('#file').addEventListener('change', e => { loadFiles(e.target.files); e.target.value = ''; });
  $('#enc').addEventListener('change', () => { S.cfg.enc = $('#enc').value; saveLS('fta.cfg', S.cfg); msg('인코딩은 이후에 여는 파일부터 적용됩니다. 깨진 파일은 다시 여세요.', 'ok'); });
  document.body.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragover'); });
  document.body.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragover'); });
  document.body.addEventListener('drop', () => document.body.classList.remove('dragover'));
  document.body.addEventListener('drop', e => { e.preventDefault(); loadFiles(e.dataTransfer.files); });
  $('#btnClear').addEventListener('click', () => { const ls = leaveSample(); S.files = []; resetMapping(); filesChanged(ls ? '파일을 모두 뺐습니다. 샘플 설정도 원래대로 되돌렸습니다.' : '파일을 모두 뺐습니다.'); });
  $('#fileTable').addEventListener('click', e => {
    const b = e.target.closest('[data-fdel]'); if (!b) return;
    readMapping();
    S.files = S.files.filter((_, i) => i !== +b.dataset.fdel);
    resetMapping();      // 파일 번호가 바뀌므로 저장된 열 이름으로 다시 찾음
    filesChanged();
  });
  $('#fileTable').addEventListener('change', e => {
    if (e.target.dataset.ftime === undefined) return;
    readMapping(); const F = S.files[+e.target.dataset.ftime]; F._tc = null;
    for (const fd of FIELDS) { const u = unref(S.map[fd.key]); if (u && u.F === F) setAutoTmap(fd.key); }
    renderMapping();
  });
  for (const id of ['#mapShowAll', '#mapShowTime']) $(id).addEventListener('change', mapView);
  { const op = loadLS('fta.fsOpen', {});           // 설정 칸 펼침 상태 기억
    for (const d of $$('details.fs')) { if (op[d.dataset.fs] !== undefined) d.open = !!op[d.dataset.fs];
      d.addEventListener('toggle', () => { op[d.dataset.fs] = d.open; saveLS('fta.fsOpen', op); }); } }
  $('#mapTable').addEventListener('change', e => {
    if (e.target.dataset.res !== undefined) {             // 열 분해능 (icd.js)
      const u = unref(S.map[e.target.dataset.res]); if (!u) return;
      const v = parseFloat(e.target.value), T = resTab();
      if (isFinite(v) && v !== 0 && v !== 1) T[u.h] = v; else delete T[u.h];
      saveRes(); renderMapping(); return;
    }
    const k = e.target.dataset.map; if (k === undefined) return;
    readMapping();
    setAutoTmap(k);
    const u = unref(S.map[k]), fd = FIELD[k];
    if (u) {
      const H = headerInfo(u.h);
      S.guess[k] = { conf: '직접', why: ['직접 지정'].concat(H.unit ? [`이름의 단위 ${H.unit[1]}`] : []) };
      if (fd.qty) { S.umap[k] = H.unit && H.unit[0] === fd.qty ? H.unit[1] : defUnitOf(fd); S.uDef = S.uDef || {}; if (H.unit) delete S.uDef[k]; else S.uDef[k] = S.umap[k]; }
      // 다른 항목에 쓰이던 열이면 그쪽은 비움
      for (const fd2 of FIELDS) if (fd2.key !== k && S.map[fd2.key] === S.map[k]) { S.map[fd2.key] = ''; delete S.guess[fd2.key]; }
    } else delete S.guess[k];
    renderMapping();
  });
  $('#mapTable').addEventListener('click', e => {
    const b = e.target.closest('[data-resicd]'); if (!b) return;
    const u = unref(S.map[b.dataset.resicd]), k = parseFloat(b.dataset.k); if (!u || !ICD.idx || !isFinite(k) || !(icdResAll(u.h) || []).some(x => x.k === k)) { renderMapping(); return; }
    resTab()[u.h] = k; saveRes(); renderMapping(); msg(`${u.h}: ICD 분해능 ×${+k.toPrecision(6)} 을 넣었습니다. "열 지정 적용 & 분석" 으로 다시 계산하세요.`, 'ok');
  });
  $('#btnResImp').addEventListener('click', () => $('#resFile').click());
  $('#resFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      let src;
      if (/\.(accdb|mdb|accde|mde)$/i.test(fl.name)) src = await resAccessTables(fl);        // ESICD Access 파일 그대로 (v0.51.1)
      else {
        const x = await xlRead(fl);
        src = x.text ? await fl.text() : x.sheets.map(q => ({ name: q.name, rows: q.rows.map(r => (r || []).map(v => v ?? '')) })).filter(q => q.rows.length);
        if (!x.text && !src.length) throw new Error('자료가 있는 시트가 없습니다');
      }
      const R = resImport(src);
      renderMapping();
      msg(`분해능 표 "${fl.name}" (${R.tables.length ? `표 ${R.tables.join(', ')}` : `이름 열 ${R.nameCol} · 분해능 열 ${R.kCol}`}): ${R.n}개 이름의 분해능을 기억했습니다${S.files.length ? ` · 지금 파일의 열 ${R.hit.length}개에 적용${R.hit.length ? ` (${R.hit.slice(0, 5).join(', ')}${R.hit.length > 5 ? ' …' : ''})` : ''}` : ''}.`
        + (R.one ? ` 분해능 1 은 ${R.one}개 뺌.` : '') + (R.conf.length ? ` 같은 이름에 분해능이 달라 넣지 않음 ${R.conf.length}개 (${R.conf.slice(0, 4).join(', ')}) — 줄에 직접 넣으세요.` : '')
        + (R.off ? ` 오프셋이 있는 항목 ${R.off}개는 분해능만 넣었습니다.` : '') + (S.files.length ? ' "열 지정 적용 & 분석" 으로 다시 계산하세요.' : '') + (typeof src !== 'string' ? ' 다음에는 "분해능 표 내보내기" 로 저장한 작은 CSV 나 기체 프로필을 쓰면 원본을 다시 읽지 않아도 됩니다.' : ''), R.conf.length || R.off ? 'warn' : 'ok');
    } catch (er) { msg('분해능 표 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  $('#btnResExp').addEventListener('click', () => {
    const n = Object.keys(resTab()).length; if (!n) return msg('기억한 분해능이 없습니다.', 'err');
    download('resolution_table.csv', resExportCsv(), 'text/csv'); msg(`분해능 ${n}개를 resolution_table.csv 로 내보냈습니다.`, 'ok');
  });
  $('#resIcdOn').addEventListener('change', e => { S.cfg.resIcd = e.target.checked; saveLS('fta.cfg', S.cfg); renderMapping(); });
  $('#btnResIcd').addEventListener('click', () => {
    const R = resFromIcd();
    if (R.noDict) { msg('ICD 사전이 없습니다. 왼쪽 "ICD 사전" 에서 먼저 가져오세요.', 'err'); return; }
    saveRes(); renderMapping();
    const P = (ICD.dict.tables || []).filter(t => t.use === 'param' && t.roles), nmCol = [...new Set(P.map(t => t.roles.name || t.roles.id).filter(Boolean))].join('·') || '없음', kCol = [...new Set(P.map(t => t.roles.k).filter(Boolean))].join('·') || '없음';
    const why = `CSV 열 ${R.cols}개 중 ICD 이름과 같은 열 ${R.cols - R.miss.length}개 (ICD 이름 열: ${nmCol}, 분해능 열: ${kCol})${R.one.length ? ` · 분해능이 없거나 1 인 열 ${R.one.length}개` : ''}${R.conf.length ? ` · 메시지마다 분해능이 달라 넣지 않은 열 ${R.conf.length}개 (${R.conf.slice(0, 3).join(', ')} — 줄의 ICD 단추로 고르세요)` : ''}${R.miss.length ? ` · ICD 에 없는 열 ${R.miss.length}개 (예: ${R.miss.slice(0, 4).join(', ')})` : ''}`;
    msg(R.n ? `ICD 사전에서 분해능 ${R.n}개 열에 넣음: ${R.list.slice(0, 6).join(', ')}${R.n > 6 ? ' …' : ''}. ${why}. "열 지정 적용 & 분석" 으로 다시 계산하세요.` : `분해능을 넣은 열이 없습니다. ${why}. ICD 이름 열·분해능 열이 틀리면 왼쪽 'ICD 사전 → 표 구성 → 열 바꾸기' 에서 고치세요.`, R.n ? 'ok' : 'warn');
  });
  $('#resList').addEventListener('click', e => {
    if (e.target.id !== 'btnResClr') return;
    const used = new Set([...Object.values(S.map), ...S.extras].map(r => unref(r)).filter(Boolean).map(u => u.h)), T = resTab();
    for (const h of Object.keys(T)) if (used.has(h)) delete T[h];
    saveRes(); renderMapping(); msg('쓰는 열의 분해능을 모두 지웠습니다.', 'ok');
  });
  $('#btnReguess').addEventListener('click', () => {
    resetMapping(); guessMapping(true); renderMapping();
    const n = FIELDS.filter(fd => S.map[fd.key]).length;
    msg(`열 이름·단위·값으로 다시 판단했습니다: ${n}개 항목을 찾았습니다. 신뢰도 '보통'인 것은 확인하세요.`, 'ok');
  });
  $('#previewSel').addEventListener('change', renderPreview);
  $('#concatBox').addEventListener('change', () => { cfgFromUI(); resetMapping(); filesChanged(); });
  $('#btnSample').addEventListener('click', async () => {
    const smp = makeSample(); uxEv('open');
    if (!S.sampleSnap) { S.sampleSnap = { ls: Object.fromEntries(SAMPLE_KEYS.map(k => [k, LS.getItem(k)])), cfg: JSON.stringify(S.cfg), modeNames: JSON.stringify(S.modeNames) }; saveLS('fta.sampleSnap', S.sampleSnap); }
    S.files = []; resetMapping();
    await addFile('sample_fcc.csv', new Blob([smp.fcc]));
    await addFile('sample_gps.csv', new Blob([smp.gps]));
    for (const F of S.files) F.isSample = true;
    S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
    if (!allRunways().length) S.cfg.runways = [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '', n2: '' }];
    if (S.cfg.atoMode === '') S.cfg.atoMode = '2';
    saveLS('fta.cfg', S.cfg); cfgToUI();
    filesChanged('샘플 2개 파일(비행제어 50 Hz + GPS 5 Hz, GPS 시각이라 -18 s 보정)을 불러왔습니다. 샘플용 활주로·자동이륙 방식·시각 보정은 샘플에만 쓰고, 실제 자료를 열거나 파일을 모두 빼면 원래 설정으로 되돌립니다.');
    if (confirm('샘플 CSV 파일 2개도 내려받을까요? (취소해도 바로 시험할 수 있습니다)')) { download('sample_fcc.csv', smp.fcc); download('sample_gps.csv', smp.gps); }
  });
  $('#btnApply').addEventListener('click', runAnalysis);
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) showTab(b.dataset.tab); });
  $('#extraFilter').addEventListener('input', renderExtraList);
  $('#extraList').addEventListener('change', e => {
    const h = e.target.dataset.extra; if (!h) return;
    S.extras = e.target.checked ? [...new Set([...S.extras, h])] : S.extras.filter(x => x !== h);
  });
  $('#tsDraw').addEventListener('click', renderTs);
  $('#tsRangeGo').addEventListener('click', tsApplyRange);
  for (const id of ['#tsT0', '#tsT1']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') tsApplyRange(); });
  $('#tsRangeAll').addEventListener('click', () => { $('#tsRangeMsg').textContent = ''; $('#tsSeg').value = ''; if (S.modes) { S.tsModeSel = S.modes.values.slice(); for (const c of $$('[data-tsm]')) c.checked = true; } setView(null); });
  $('#tsSeg').addEventListener('change', e => tsPickSeg(e.target.value));
  $('#tab-ts').addEventListener('change', e => {
    if (e.target.id === 'tsFilter') return;
    if (e.target.dataset.panel !== undefined) { S.panels[e.target.dataset.panel] = +e.target.value; saveLS('fta.panels2', S.panels); }
    if (e.target.dataset.axis !== undefined) { S.axes[e.target.dataset.axis] = e.target.value; saveLS('fta.axes', S.axes); }
    if (e.target.id === 'tsXTop') { S.xTop = e.target.value; saveLS('fta.xTop', S.xTop); }
    if (e.target.id === 'tsXBot') { S.cfg.timeDisp = e.target.value; saveLS('fta.cfg', S.cfg); cfgToUI(); }
    if (e.target.matches('input, select')) renderTs();
  });
  $('#tsPanelReset').addEventListener('click', () => applyTsTemplate('기본'));
  $('#tsTpl').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (b) applyTsTemplate(b.dataset.tpl); });
  $('#tsFilter').addEventListener('input', () => { S.tsSel = S.tsSel.concat($$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts)).filter((k, i, a) => a.indexOf(k) === i && (!$(`[data-ts="${CSS.escape(k)}"]`) || $(`[data-ts="${CSS.escape(k)}"]`).checked)); renderTsControls(); });
  $('#tsAll').addEventListener('click', () => { for (const x of $$('[data-tsm]')) x.checked = true; renderTs(); });
  $('#tab-trk').addEventListener('change', renderTrack);
  $('#tab-xy').addEventListener('change', e => { if (!e.target.closest('#xyAxEd')) renderXY(); });
  $('#xyPresets').addEventListener('click', e => { const b = e.target.closest('[data-xy]'); if (!b) return; const [x, y] = b.dataset.xy.split(','); $('#xyX').value = x; S.xyAxes = { L: [y], R: [] }; saveLS('fta.xyAxes', S.xyAxes); renderXY(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-curclear],[data-curdel],[data-curcopy]'); if (!b) return;
    if (b.dataset.curclear) { const d = document.getElementById(b.dataset.curclear); d._cur = { pts: [] }; drawCursor(d); }
    if (b.dataset.curdel) { const [id, k] = b.dataset.curdel.split(':'); delCursor(document.getElementById(id), +k); }
    if (b.dataset.curcopy) copyTables(['#' + b.dataset.curcopy + 'CurTbl']);
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.curdelta === undefined) return;
    S.curDelta = e.target.value === 'first' ? 'first' : 'prev';
    for (const d of $$('.plot')) if (curList(d._cur).length) renderCursor(d);
  });
  $('#evtSel').addEventListener('change', renderEvt);
  $('#modeTable').addEventListener('change', e => {
    if (e.target.dataset.ato !== undefined) {
      S.cfg.atoMode = e.target.dataset.ato; saveLS('fta.cfg', S.cfg); cfgToUI(); recompute();
      msg(`자동이륙 방식을 "${modeName(+S.cfg.atoMode)}"(으)로 지정했습니다. 이륙 판정을 다시 계산했습니다.`, 'ok'); return;
    }
    const v = e.target.dataset.mname; if (v === undefined) return;
    if (e.target.value.trim()) S.modeNames[v] = e.target.value.trim(); else delete S.modeNames[v];
    saveLS('fta.modeNames', S.modeNames); setTimeout(() => { renderModeTimes(); renderModes(); }, 0);
  });
  $('#mtRange').addEventListener('change', renderModeTimes);
  $('#mtMin').addEventListener('input', renderModeTimes);
  $('#ovFlCopy').addEventListener('click', () => copyTables(['#ovFlTable']));
  $('#mtCopy').addEventListener('click', () => copyTables(['#mtFlights table', '#mtTable'].filter(id => $(id))));
  $('#btnExpGrid').addEventListener('click', exportGrid);
  $('#btnExpEv').addEventListener('click', exportEvents);
  $('#btnExpMode').addEventListener('click', exportModes);
  $('#btnRecSave').addEventListener('click', async () => { const t = await sealExport(JSON.stringify(analysisRecord(), null, 2), 'record'); if (t != null) download(`${base()}_record.json`, t, 'application/json'); });
  $('#btnReport').addEventListener('click', () => { S._reported = true; renderFlow(); return makeReport(); });
  $('#ovKpis').addEventListener('click', e => { if (e.target.closest('[data-flow]')) flowGo('res'); });
  $('#flow').addEventListener('click', e => { const b = e.target.closest('[data-flow]'); if (b && b.getAttribute('aria-disabled') !== 'true') flowGo(b.dataset.flow); });
  $('#btnRecOpen').addEventListener('click', () => $('#recFile').click());
  $('#recFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      const rec = await readMaybeEncrypted(await fl.text(), '분석 기록'); if (!rec) { e.target.value = ''; return; }
      if (rec.type !== 'flight-test-analysis-record') throw new Error('분석 기록 파일이 아닙니다.');
      await applyProfile(rec.profile);
      S.pendingRecord = rec;
      // 파일별 시간 열·보정은 기록 그대로
      for (const rf of rec.files) { const F = S.files.find(x => x.name === rf.name); if (F) { F.tcol = String(rf.timeColumn ?? ''); F.toff = +rf.timeOffset || 0; } }
      renderMapping();
      const need = rec.files.filter(rf => rf.used).map(rf => rf.name), have = S.files.map(F => F.name);
      const miss = need.filter(n => !have.includes(n));
      msg(`분석 기록(${rec.created.slice(0, 16).replace('T', ' ')}, 버전 ${rec.appVersion})의 설정을 적용했습니다. ` + (miss.length ? `기록의 파일을 여세요: ${miss.join(', ')}. ` : '') + '"열 지정 적용 & 분석"을 누르면 기록과 결과를 비교합니다.', 'ok');
    } catch (er) { msg('분석 기록 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  $('#profApply').addEventListener('click', () => { const n = $('#profSel').value, P = profiles(); if (!n || !P[n]) return msg('적용할 프로파일을 고르세요.', 'err'); applyProfile(P[n]); });
  $('#profSave').addEventListener('click', () => {
    const n = $('#profName').value.trim(); if (!n) return msg('프로파일 이름을 넣으세요(예: 기체 이름).', 'err');
    const P = profiles(); P[n] = currentProfile(n, true); saveLS('fta.profiles', P); saveLS('fta.profileCur', n); renderProfileUI();
    msg(`현재 설정을 프로파일 "${n}" (판 ${P[n].rev})으로 저장했습니다.`, 'ok');
  });
  $('#profDel').addEventListener('click', () => { const n = $('#profSel').value, P = profiles(); if (!n) return; delete P[n]; saveLS('fta.profiles', P); if (loadLS('fta.profileCur', '') === n) saveLS('fta.profileCur', ''); renderProfileUI(); msg(`프로파일 "${n}"을 지웠습니다.`, 'ok'); });
  $('#profExport').addEventListener('click', () => {
    const n = $('#profName').value.trim() || $('#profSel').value || '기체';
    sealExport(JSON.stringify(currentProfile(n), null, 2), 'profile').then(t => { if (t != null) download('aircraft_profile.json', t, 'application/json'); });
  });
  $('#profImport').addEventListener('click', () => $('#profFile').click());
  $('#profFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      const j = await readMaybeEncrypted(await fl.text(), '프로파일'); if (!j) { e.target.value = ''; return; }
      if (!j.cfg && !j.mapping) throw new Error('프로파일 파일이 아닙니다.');
      const n = j.name || fl.name.replace(/\.json$/i, '');
      j.name = n; const P = profiles(); P[n] = j; saveLS('fta.profiles', P);
      await applyProfile(j);
    } catch (er) { msg('프로파일 파일 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
  for (const el of $$('#tab-evt [data-cfg], #tab-info [data-cfg]')) el.addEventListener('change', () => { cfgFromUI(); if (S.grid) showTab(curTab); });   // 화면 설정: 바로 다시 계산
  $('#lkBox').addEventListener('click', e => { const tr = e.target.closest('tr[data-lkt]'); if (!tr) return; const t = +tr.dataset.lkt; S.tsRange = [t - 30, t + 30]; showTab('ts'); });
  $('#evtWindCopy').onclick = () => copyTables(['#evtWindTable']);
  $('[data-cfg=yZero]').addEventListener('change', e => { S.cfg.yZero = e.target.checked; saveLS('fta.cfg', S.cfg); if (S.grid) showTab(curTab); });
  $('[data-cfg=legendPos]').addEventListener('change', e => { S.cfg.legendPos = CFG_ENUM.legendPos.includes(e.target.value) ? e.target.value : 'tr'; saveLS('fta.cfg', S.cfg); if (S.grid) showTab(curTab); });
  $('#rwyAdd').addEventListener('click', () => { readRunwayUI(); S.cfg.runways.push({ name: '', lat1: '', lon1: '', lat2: '', lon2: '', n1: '', n2: '' }); renderRunwayUI(); });
  $('#rwyList').addEventListener('click', e => { const b = e.target.closest('[data-rwydel]'); if (!b) return; readRunwayUI(); S.cfg.runways.splice(+b.dataset.rwydel, 1); renderRunwayUI(); saveLS('fta.cfg', S.cfg); });
}
VAULT.ready(init);
