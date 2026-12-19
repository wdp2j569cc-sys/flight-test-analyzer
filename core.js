// @ts-check
'use strict';
/* ==================== 기초 계산 (v0.53, app.js 에서 떼어 냄) ====================
 * 화면(DOM)을 건드리지 않는 기초 함수: 글자 · 숫자 · 시각 읽기와 표시, 거리(위경도 · GS 적분), 활주로 좌표, 원본 신호 보간.
 * 다른 파일은 이 파일 함수만 기대고 app.js 화면 함수에는 기대지 않게 하는 것이 목표 (docs/architecture-review.md 안 A).
 * 전역 상태 S (app.js) 는 부를 때만 읽음 — 이 파일은 맨 먼저 읽히고, 읽힐 때 다른 파일을 부르지 않는다.
 * v0.54 (안 B): 자료를 인자로 받는 판(…On · …In · sampleAt)을 두고, 예전 이름은 S 를 넘기는 껍데기.
 *   자료 묶음 D = { grid, sig, cfg, st } (dataOf() 가 지금 S 에서 만듦) — 이것만 받는 함수는 브라우저 없이 Node 에서 시험된다 (tests/unit). */
/* 지금 분석 자료 묶음 (판정 · 탐지 함수에 넘김) */
/* 각도 차를 (−180, 180] ° 로 감음 (0.94.2: limits · 명령 오차 · 사용자 식이 같이 씀, MATLAB private/ang180.m 과 같음) */
const ang180 = d => { if (!isFinite(d)) return NaN; d = ((d % 360) + 540) % 360 - 180; return d === -180 ? 180 : d; };
/** 계산 함수가 받는 자료 한 묶음 (v0.54~, 화면 전역 S 대신 이것만 읽음 → Node 단위 시험 · MATLAB 과 같은 값)
 * @typedef {object} Sig 원본 신호 한 개
 * @property {Float64Array} t 시각 [s] @property {Float32Array | Float64Array} v 값 (기준 단위) @property {number} [mdt] 중앙 표본 간격 [s] @property {number} [n] 표본 수
 * @property {string} [kind] cont · disc @property {boolean} [deduped] 같은 값 줄 뺌 @property {boolean} [derived] 계산 신호 (원본 아님)
 *
 * @typedef {object} Grid 공통 시간축
 * @property {Float64Array} t 시각 [s] @property {number} N 칸 수 @property {number} dt 간격 [s] @property {number} [hz]
 * @property {Record<string, Float32Array | Float64Array>} v 신호별 값 @property {string[]} [keys]
 *
 * @typedef {object} FtaData
 * @property {Grid} grid @property {Record<string, Sig>} sig @property {Record<string, any>} cfg 분석 설정 (DEF_CFG 키)
 * @property {any} [st] 비행 단계 @property {(key: string, t: number) => number} [at] 시각 값 (화면 보강 포함)
 * @property {any} [ev] 이착륙 · 사건 @property {any} [quality] 품질 점검 결과
 * @property {(r: any) => string} [fmt] 품질 점검 값 글 (화면이 넘김, 없으면 qualityFmt)
 * @property {((add: Function) => void)[]} [extra] 품질 점검 더할 줄 (이중 계통 · 유효 비트, 화면이 넘김)
 * @property {(e: any) => any} [unc] 이착륙 불확도 기억 @property {(e: any) => any} [att] 자세 기억
 * @property {(e: any) => any} [dyn] 동특성 기억 @property {(e: any) => any} [exc] 한계 초과 기억
 */
/** @returns {FtaData} */
function dataOf() { return { grid: S.grid, sig: S.sig, cfg: S.cfg, st: S.ev ? S.ev.st : null, at: sigAt }; }
/* D 에서 신호 key 의 t 시각 값. D.at (지금 화면 자료 = sigAt, 위치 보강 포함) 이 있으면 그것, 없으면 원본 보간 */
/** @param {FtaData} D @param {string} key @param {number} t @returns {number} */
function atOn(D, key, t) { return D.at ? D.at(key, t) : sampleAt(D.sig[key], t, D.cfg, D.grid); }

/* ---------- 글자 · 숫자 표시 ---------- */
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function f(v, d = 1) {      // 0.87.0: 반올림해서 0 이면 '-0.0' 대신 '0.0'
  if (v === null || v === undefined || !isFinite(v)) return '-';
  const s = Number(v).toFixed(d); return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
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
/* 시간대가 달라 보이는 파일 (0.94.7). R = 파일(묶음)마다 { r: [시작, 끝] 초, day: 자정 맞춤으로 옮긴 초 }.
 * 다른 어느 파일과도 겹치지 않으면 lone. 그 파일을 30분 단위로 ±14시간 옮겨(자정 맞춤을 켜면 ±1일도 함께) 나머지 파일 범위와
 * 짧은 쪽 길이의 절반 이상 겹치면 그 시간 h 를 제안 (가장 많이 겹치는 것, 같으면 덜 옮기는 것). 없으면 h = null */
function tzShiftOn(R, dayAlign = true) {
  const hit = (x, y) => x[1] >= y[0] && y[1] >= x[0], ov = (x, y) => Math.max(0, Math.min(x[1], y[1]) - Math.max(x[0], y[0]));
  const lone = R.map((a, i) => R.length > 1 && !R.some((b, j) => j !== i && hit(a.r, b.r)));
  return R.map((a, i) => {
    if (!lone[i]) return { lone: false, h: null };
    const T = R.filter((_, j) => j !== i && !lone[j]), U = T.length ? T : R.filter((_, j) => j !== i);
    const u = [Math.min(...U.map(b => b.r[0])), Math.max(...U.map(b => b.r[1]))], d = a.day || 0, raw = [a.r[0] - d, a.r[1] - d];
    const need = 0.5 * Math.max(1, Math.min(raw[1] - raw[0], u[1] - u[0]));
    let best = null;
    for (let q = -28; q <= 28; q++) {
      if (!q) continue;
      for (const k of dayAlign ? [-1, 0, 1] : [0]) {
        const s = q * 1800 + k * 86400, o = ov([raw[0] + s, raw[1] + s], u);
        if (o >= need && (!best || o > best.o + 1e-6 || (Math.abs(o - best.o) <= 1e-6 && Math.abs(q) < Math.abs(best.q)))) best = { o, q };
      }
    }
    return { lone: true, h: best ? best.q / 2 : null };
  });
}
function tzTxt(h) { const a = Math.abs(h), m = Math.round((a % 1) * 60); return `${h < 0 ? '−' : '+'}${Math.floor(a)}시간${m ? ` ${m}분` : ''}`; }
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
function gsWalkOn(grid, cfg, a, b, each) {
  const gs = grid.v.gs, dt = grid.dt, mx = Math.round((+cfg.gsBridge || 0) / dt);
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
/* 접지 목표 상자 (v0.82.4, 기술 부채 §31 안 1): 판정 줄 · 접지점 분산 표 · 착륙 그림이 같은 판단을 쓰도록 한 곳.
 * 상자 = 조준점(gsAim) ± tdBoxAlong (시단 거리), ± tdBoxCross (중심선 편차). 두 크기가 모두 0 보다 커야 상자 있음 (on).
 * 상자가 없으면 inside = null (판정 '해당 없음', 표 '-', 그림 상자 없음). MATLAB private/ftbox.m 같은 규칙 */
function tdBoxOn(cfg, along, cross) {
  const aim = +cfg.gsAim || 0, bl = +cfg.tdBoxAlong || 0, bc = +cfg.tdBoxCross || 0, on = bl > 0 && bc > 0;
  return { on, aim, bl, bc, inside: on && isFinite(along) && isFinite(cross) ? Math.abs(along - aim) <= bl && Math.abs(cross) <= bc : null };
}
function distGSOn(grid, cfg, a, b) {
  if (!grid.v.gs || a < 0 || b < 0) return NaN;
  let d = 0; const r = gsWalkOn(grid, cfg, a, b, (i, j, x) => { d += x; }); return r.none ? NaN : d;
}
function gsWalk(a, b, each) { return gsWalkOn(S.grid, S.cfg, a, b, each); }
function distGS(a, b) { return distGSOn(S.grid, S.cfg, a, b); }
function gsGapOn(grid, cfg, a, b) { return grid.v.gs && a >= 0 && b >= 0 ? gsWalkOn(grid, cfg, a, b) : { filled: 0, lost: 0 }; }
function gsGap(a, b) { return gsGapOn(S.grid, S.cfg, a, b); }

function distGeoOn(grid, a, b) {       // 위경도 직선거리 (m)
  const { lat, lon } = grid.v; if (!lat || !lon || a < 0 || b < 0) return NaN;
  return hav(lat[a], lon[a], lat[b], lon[b]);
}
function distGeo(a, b) { return distGeoOn(S.grid, a, b); }
function cumDistOn(grid, cfg, a, b) {       // a부터 누적 거리 배열 (GS 적분)
  const gs = grid.v.gs, out = new Float64Array(b - a + 1);
  if (!gs) return out.fill(NaN);
  let acc = 0, last = a;
  gsWalkOn(grid, cfg, a, b, (i, j, x) => { for (let k = last + 1; k < j; k++) out[k - a] = k <= i ? acc : acc + x * (k - i) / (j - i); acc += x; out[j - a] = acc; last = j; });
  for (let k = last + 1; k <= b; k++) out[k - a] = acc;
  return out;
}
function cumDist(a, b) { return cumDistOn(S.grid, S.cfg, a, b); }

/* 활주로 함수는 runway.js (0.84.2) */

/* 원본 샘플 값(연속값=선형보간, 상태값=직전값) */
function sampleAt(s, t, cfg, grid) {         // 신호 하나(s = S.sig[key])의 t 시각 값. 보간 안 하는 공백 = maxGap (없으면 샘플 간격 5배 · 시간축 2칸)
  if (!s || !s.n || !isFinite(t)) return NaN;
  const j = lowerBound(s.t, t);
  if (j < s.n && s.t[j] === t) return s.v[j];
  if (s.kind === 'disc') return j > 0 ? s.v[j - 1] : NaN;
  if (j === 0 || j >= s.n) return NaN;
  const t0 = s.t[j - 1], t1 = s.t[j], gap = cfg.maxGap > 0 ? cfg.maxGap : Math.max(5 * (s.mdt || 0), 2 * (grid ? grid.dt : 0.1));
  if (t1 - t0 > gap && !(s.deduped && s.v[j - 1] === s.v[j])) return NaN;
  return s.v[j - 1] + (s.v[j] - s.v[j - 1]) * (t - t0) / (t1 - t0);
}
function sigAt(key, t) {
  const s = S.sig[key]; if (!s || !s.n || !isFinite(t)) return NaN;
  if (S.posFill && S.posFill.grid === S.grid && (key === 'lat' || key === 'lon')) { const p = posAt(key, t); if (isFinite(p)) return p; }
  return sampleAt(s, t, S.cfg, S.grid);
}
/* 원본 샘플에서 상태가 isNew 로 바뀐 시각들 (바뀐 뒤 첫 샘플 시각) */
function rawEdgesIn(s, t0, t1, isNew) {
  const out = []; if (!s) return out;
  for (let j = Math.max(1, lowerBound(s.t, t0)); j < s.n && s.t[j] <= t1; j++) if (isNew(s.v[j]) && !isNew(s.v[j - 1])) out.push(s.t[j]);
  return out;
}

/* 지상 레이더고도: GS 가 느릴 때(<15 kt 정도) RA 의 하위 5 % 값, 0~3 m 범위만 인정 */
function raGround(ra, gs) {
  const x = []; for (let i = 0; i < ra.length; i += Math.max(1, ra.length >> 16)) if (isFinite(ra[i]) && (!gs || (isFinite(gs[i]) && gs[i] < 8))) x.push(ra[i]);
  if (x.length < 10) return 0; x.sort((a, b) => a - b); const p = x[Math.floor(x.length * 0.05)];
  return p > 0 && p < 3 ? p : 0;
}

/* ---------- 시각 표시 ---------- */
function hms(x, d = 2) {
  if (!isFinite(x)) return '-';
  const neg = x < 0, q = Math.pow(10, d); x = Math.round(Math.abs(x) * q) / q;   // 먼저 표시 자리까지 반올림 (59.98 s → '00:01:00', 예전엔 '00:00:60')
  const h = Math.floor(x / 3600), mi = Math.floor(x % 3600 / 60), s = x - 3600 * h - 60 * mi;
  return `${neg && x > 0 ? '-' : ''}${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${s.toFixed(d).padStart(d ? 3 + d : 2, '0')}`;
}
function fmtT(t) {
  if (!isFinite(t)) return '-';
  if (S.cfg.timeDisp === 'clock') return hms(((t + S.cfg.tOffset) % 86400 + 86400) % 86400);
  if (S.cfg.timeDisp === 'hms') return '+' + hms(t - S.t0);
  return f(t - S.t0, 2) + ' s';
}

/* 공문서 날짜 표기 (v0.81, 행정업무운영 편람): 연 · 월 · 일 대신 마침표, 앞 0 없음 '2026. 12. 4.', 시각은 24시각제 '13:05'.
 * x = Date · ISO 글('2026-12-04', '2026-12-04T04:05:00Z' → 지역 시각) · 이미 '2026. 12. 4.' 꼴. 날짜 꼴이 아니면 받은 글 그대로 (시험 정보 칸은 아무 글이나 쓸 수 있음).
 * 다시 읽는 자료(분석 기록 · CSV · 프로필 JSON)는 ISO 그대로 두고 화면 · 보고서에 보일 때만 이것을 씀 */
function ofcDate(x, withTime) {
  const p2 = n => String(n).padStart(2, '0');
  let d = x instanceof Date ? x : null;
  if (!d) {
    const s = String(x ?? '').trim(), m = s.match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?:(?:T|\s+)(\d{1,2}):(\d{2}))?/);
    if (!m) return s;
    if (/T\d.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) d = new Date(s);
    else return `${+m[1]}. ${+m[2]}. ${+m[3]}.` + (withTime && m[4] ? ` ${p2(m[4])}:${m[5]}` : '');
  }
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.` + (withTime ? ` ${p2(d.getHours())}:${p2(d.getMinutes())}` : '');
}

/* ---------- 찾기 ---------- */
/* 상태 신호(방식 · 체계모드)의 원본 샘플에서 값이 바뀌는 곳마다 나눈 구간 (v0.73.1: fuel.js · ingest.js sysModeStats 가 같이 씀). 끝 = 다음 값이 시작한 시각 (마지막은 마지막 샘플) */
function modeSegsOn(s) {
  const segs = []; let cur = null;
  if (!s || !s.n) return segs;
  for (let i = 0; i < s.t.length; i++) {
    const v = s.v[i], t = s.t[i]; if (!isFinite(v) || !isFinite(t)) continue;
    if (!cur || v !== cur.v) { if (cur) cur.t1 = t; cur = { v, t0: t, t1: t }; segs.push(cur); } else cur.t1 = t;
  }
  return segs;
}
/* 0.96.1 (빠짐 없는 분석): 공통 시간축 칸 [i0, i1] 시간 구간의 봉우리. 원본 샘플과 공통 시간축 값 중 큰 쪽 (공통 시간축은 원본과 시각이 어긋나 보간으로 봉우리를 깎을 수 있음).
 * abs = |값| 최대 (부호 그대로), 아니면 최댓값. 계산 신호 · 레이더 고도 상한으로 비운 신호는 공통 시간축만. 돌려줌 { v, t } */
/** @param {FtaData & {raCut?: any}} D @param {string} key @param {number} i0 @param {number} i1 @param {boolean} [abs] */
function sigPeakOn(D, key, i0, i1, abs = false) {
  const g = D.grid, V = g && g.v[key], m = { v: NaN, t: NaN };
  if (!V || !(i1 >= i0) || i0 < 0) return m;
  const big = y => isFinite(y) && !(abs ? Math.abs(y) <= Math.abs(m.v) : y <= m.v);
  const b = Math.min(i1, g.N - 1);
  for (let i = i0; i <= b; i++) if (big(V[i])) { m.v = V[i]; m.t = g.t[i]; }
  const s = D.sig && D.sig[key];
  if (s && s.n && !s.derived && !(D.raCut && D.raCut[key])) {
    const t1 = g.t[b];
    for (let j = lowerBound(s.t, g.t[i0]); j < s.n && s.t[j] <= t1; j++) if (big(s.v[j]) && s.v[j] !== m.v) { m.v = s.v[j]; m.t = s.t[j]; }
  }
  return m;
}
function lowerBound(T, x) { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < x) lo = m + 1; else hi = m; } return lo; }

/* ---------- 저장 (LS = vault.js: 민감 항목은 암호화 보관) ---------- */
function loadLS(k, d) { try { return JSON.parse(LS.getItem(k)) || d; } catch (e) { return d; } }
function saveLS(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) {} }   // LS: vault.js (민감 항목은 암호화 보관)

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

/* ---------- 작은 도구 ---------- */
const sleep = ms => new Promise(r => { setTimeout(r, ms); });
function stepIdx(a, b, max) { const st = Math.max(1, Math.ceil((b - a + 1) / max)), idx = []; for (let i = a; i <= b; i += st) idx.push(i); return idx; }
function fmtSize(b) { return b >= 1 << 30 ? f(b / (1 << 30), 2) + ' GB' : b >= 1 << 20 ? f(b / (1 << 20), 1) + ' MB' : f(b / 1024, 0) + ' KB'; }
function fmtClock(t) { return isFinite(t) ? hms(((t + S.cfg.tOffset) % 86400 + 86400) % 86400) : null; }
function fmtDur(s) { if (!isFinite(s)) return '-'; s = Math.round(s * 10) / 10; if (s >= 3600) s = Math.round(s); const h = Math.floor(s / 3600),
    m = Math.floor(s % 3600 / 60), x = Math.round((s - 3600 * h - 60 * m) * 10) / 10; return h ? `${h}시간 ${m}분 ${f(x, 0)}초` : m ? `${m}분 ${f(x, 1)}초`
    : `${f(x, 1)}초`; }
const safeName = n => String(n || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150);
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !isFinite(+s)) s = "'" + s;     // Excel 수식으로 읽히지 않게
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
