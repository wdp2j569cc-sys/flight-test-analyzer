'use strict';
/* 비행시험 데이터 분석기 (초안)
 * - 브라우저만으로 동작 (오프라인). 그래프: vendor/plotly.min.js
 * - 신호마다 획득 주기가 달라 CSV 칸이 비어 있는 경우를 전제로, 신호별로 (시간, 값) 샘플을 따로 뽑는다.
 * - 그래프는 원본 샘플 그대로, 계산(이착륙·조종방식)은 공통 시간축으로 리샘플한 값으로 한다.
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* ---------- 정의 ---------- */
const FIELDS = [
  { key: 'alt_msl', label: '해발고도 (MSL)',     unit: 'm',    kind: 'cont' },
  { key: 'alt_wgs', label: '고도 (WGS-84)',      unit: 'm',    kind: 'cont' },
  { key: 'eas',     label: '대기속도 EAS',       unit: 'km/h', kind: 'cont' },
  { key: 'gs',      label: 'Ground Speed',       unit: 'km/h', kind: 'cont' },
  { key: 'lat',     label: '위도',               unit: '°',    kind: 'cont' },
  { key: 'lon',     label: '경도',               unit: '°',    kind: 'cont' },
  { key: 'radalt',  label: '레이더 고도계',      unit: 'm',    kind: 'cont' },
  { key: 'wow_n',   label: 'WOW 전륜',           unit: '',     kind: 'disc' },
  { key: 'wow_l',   label: 'WOW 좌 주륜',        unit: '',     kind: 'disc' },
  { key: 'wow_r',   label: 'WOW 우 주륜',        unit: '',     kind: 'disc' },
  { key: 'brake',   label: '브레이크 해제 신호', unit: '',     kind: 'disc' },
  { key: 'mode',    label: '비행조종방식',       unit: '',     kind: 'disc' },
  { key: 'time2',   label: '보조 시간 (참고용)', unit: 's',    kind: 'cont' },
];
const FIELD = Object.fromEntries(FIELDS.map(f => [f.key, f]));
const W = w => `(^|[^a-z])(${w})([^a-z]|$)`;      // 단어 경계 (밑줄 포함)
const GUESS = {
  time:    [/utc/i, new RegExp(W('time') + '|시간|시각', 'i')],
  time2:   [/gps.*(time|tow|sec)|gps.*시간/i],
  alt_msl: [new RegExp(W('msl|baro') + '|press.*alt|해발|기압고도', 'i')],
  alt_wgs: [new RegExp(W('wgs|wgs84|hae') + '|ellip|gps.*alt|타원체', 'i')],
  eas:     [new RegExp(W('eas') + '|equiv|등가', 'i'), new RegExp(W('ias|cas') + '|air.?speed|대기속도', 'i')],
  gs:      [new RegExp(W('gs|gnd.?spd') + '|ground.?sp|gnd.?sp|지상속도|대지속도', 'i')],
  lat:     [new RegExp(W('lat') + '|latitude|위도', 'i')],
  lon:     [new RegExp(W('lon|lng|long') + '|longitude|경도', 'i')],
  radalt:  [new RegExp(W('ra|ralt') + '|rad.?alt|radar|전파고도|레이더', 'i')],
  wow_n:   [/(wow|squat|wheel).*(nose|nlg|front|ng)|전륜/i],
  wow_l:   [/(wow|squat|wheel).*(lmg|left|lh|lg)|좌.*(주륜|wow)|(주륜|wow).*좌/i, new RegExp(W('wow') + '|weight.?on|squat', 'i')],
  wow_r:   [/(wow|squat|wheel).*(rmg|right|rh|rg)|우.*(주륜|wow)|(주륜|wow).*우/i],
  brake:   [/brake|brk|브레이크/i],
  mode:    [/mode|모드|조종/i],
};
const PHASES = [
  ['taxi',    '지상(택시·정지)',          '#9aa0a6'],
  ['to_roll', '이륙 지상활주',             '#e8710a'],
  ['to_air',  '이륙 상승(이륙완료까지)',   '#f9ab00'],
  ['air',     '비행',                      '#4285f4'],
  ['appr',    '최종 접근(기준높이~접지)',  '#a142f4'],
  ['ld_roll', '착륙 지상활주',             '#d93025'],
  ['unk',     '미상(WOW 없음)',            '#dadce0'],
];
const PH = Object.fromEntries(PHASES.map((p, i) => [p[0], i]));
const MODE_COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#17becf', '#bcbd22', '#7f7f7f', '#393b79', '#637939'];
const DEF_CFG = {
  enc: 'utf-8', headerRow: 1, skipRows: 0, tUnit: 1, timeDisp: 'elapsed', tOffset: 0,
  tVertical: true, tReverse: true, gridHz: 0, maxGap: 0, dedupe: false,
  wowGround: 1, debounce: 1.0, rollGs: 30, toRef: 'radalt', toHeight: 15, ldHeight: 15,
  stopGs: 30, sinkWin: 2, winBefore: 15, winAfter: 15,
  rollRef: 'brake', brakeRel: 1, atoMode: '', tdRef: 'mainAny', bounceWin: 3,
  rwy1Lat: '', rwy1Lon: '', rwy2Lat: '', rwy2Lon: '', rwy1Name: '', rwy2Name: '', cfgVer: 3,
};

const S = {
  files: [], map: {}, tmap: {}, extras: [],
  sig: {}, grid: null, ev: null, modes: null, t0: 0,
  cfg: (() => { const c = loadLS('fta.cfg', {}); if ((c.cfgVer || 0) < 2) c.tReverse = true; if ((c.cfgVer || 0) < 3 && c.gridHz === 10) c.gridHz = 0; c.cfgVer = 3; return Object.assign({}, DEF_CFG, c); })(),
  modeNames: loadLS('fta.modeNames', {}),
  tsSel: null, tsModeSel: null, tsRange: null,
};

function loadLS(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
function saveLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function msg(t, cls = '') { const m = $('#msg'); m.textContent = t; m.className = cls; }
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
function parseFile(F) {
  let text = F.text;
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.split(/\r?\n/);
  const hi = Math.max(0, (S.cfg.headerRow | 0) - 1);
  const hl = lines[hi] || '';
  const delim = [',', ';', '\t'].map(d => [d, hl.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const split = l => (l.indexOf('"') < 0 ? l.split(delim) : splitQuoted(l, delim));
  const seen = {};
  F.headers = split(hl).map((h, i) => {
    let n = h.trim() || `col${i + 1}`;
    if (seen[n]) n = `${n} #${++seen[n]}`; else seen[n] = 1;
    return n;
  });
  F.rows = [];
  for (let i = hi + 1 + (S.cfg.skipRows | 0); i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() === '') continue;
    F.rows.push(split(l));
  }
  F.timeCache = {}; F._tc = null;
}

/* ---------- 시간/숫자 ---------- */
const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
function parseTime(s) {
  if (s === undefined) return NaN;
  s = s.trim().replace(/"/g, '');
  if (!s) return NaN;
  if (NUM_RE.test(s)) return parseFloat(s) * S.cfg.tUnit;
  let m;
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/)))   // DDD:HH:MM:SS(IRIG)
    return ((+m[1]) * 24 + (+m[2])) * 3600 + (+m[3]) * 60 + parseFloat(m[4]);
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/)))
    return (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3].replace(',', '.'));
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})[ T]+(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)/)))
    return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], 0) / 1000 + parseFloat(m[6]);
  return NaN;
}
function getTimeArray(F, ci) {
  if (F.timeCache[ci]) return F.timeCache[ci];
  const n = F.rows.length, a = new Float64Array(n);
  let add = 0, prev = NaN;
  for (let i = 0; i < n; i++) {
    let v = parseTime(F.rows[i][ci]);
    if (isFinite(v)) {
      if (isFinite(prev) && v + add < prev - 43200) add += 86400;   // 자정 넘김
      v += add; prev = v;
    }
    a[i] = v;
  }
  return (F.timeCache[ci] = a);
}
function num(s) {
  if (s === undefined) return NaN;
  s = s.trim();
  if (!s) return NaN;
  if (s[0] === '"') s = s.replace(/"/g, '').trim();
  return NUM_RE.test(s) ? parseFloat(s) : NaN;
}

/* ---------- 신호 추출 ---------- */
function extractSignal(F, ci, tci, kind, label, unit) {
  const tA = getTimeArray(F, tci), off = F.toff || 0;
  let T = [], V = [];
  const codes = {}, labels = {};
  let nextCode = 1, missT = 0;
  for (let i = 0; i < F.rows.length; i++) {
    const raw = F.rows[i][ci];
    if (raw === undefined) continue;
    const t = tA[i] + off;
    if (!isFinite(t)) { if (raw.trim()) missT++; continue; }
    let v = num(raw);
    if (isNaN(v)) {
      if (kind !== 'disc') continue;
      const s = raw.trim().replace(/"/g, '');
      if (!s) continue;
      const u = s.toUpperCase();
      if (u === 'TRUE' || u === 'ON') v = 1;
      else if (u === 'FALSE' || u === 'OFF') v = 0;
      else { if (!(s in codes)) { codes[s] = 1000 + nextCode++; labels[codes[s]] = s; } v = codes[s]; }
    }
    if (S.cfg.dedupe && V.length && v === V[V.length - 1]) continue;
    T.push(t); V.push(v);
  }
  // 시간 순 정렬
  let sorted = true;
  for (let i = 1; i < T.length; i++) if (T[i] < T[i - 1]) { sorted = false; break; }
  if (!sorted) {
    const idx = T.map((_, i) => i).sort((a, b) => T[a] - T[b]);
    T = idx.map(i => T[i]); V = idx.map(i => V[i]);
  }
  const t = Float64Array.from(T), v = Float64Array.from(V);
  const dts = [];
  let maxGap = 0;
  for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; if (d > 0) dts.push(d); if (d > maxGap) maxGap = d; }
  const sample = dts.length > 20000 ? dts.filter((_, i) => i % Math.ceil(dts.length / 20000) === 0) : dts;
  sample.sort((a, b) => a - b);
  const mdt = sample.length ? sample[sample.length >> 1] : NaN;
  return { t, v, kind, label, unit, labels, n: t.length, mdt, hz: 1 / mdt, maxGap, missT, col: `${F.name}: ${F.headers[ci]}`, tcol: F.headers[tci] + (off ? ` (${off > 0 ? '+' : ''}${off} s)` : ''), file: F.name };
}

/* ---------- 공통 시간축 ---------- */
function resample(sig, G, gridDt) {
  const out = new Float64Array(G.length).fill(NaN);
  const T = sig.t, V = sig.v, n = T.length;
  if (!n) return out;
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * (sig.mdt || 0), 2 * gridDt);
  let j = 0;
  for (let i = 0; i < G.length; i++) {
    const g = G[i];
    if (g < T[0]) continue;
    while (j < n - 1 && T[j + 1] <= g) j++;
    if (sig.kind === 'disc') {           // 직전값 유지
      if (g - T[j] <= Math.max(gap, 10) || j < n - 1) out[i] = V[j];
      continue;
    }
    if (j === n - 1) { if (g - T[j] <= gridDt * 0.5) out[i] = V[j]; continue; }
    const t0 = T[j], t1 = T[j + 1];
    if (t1 - t0 > gap) continue;
    out[i] = V[j] + (V[j + 1] - V[j]) * (g - t0) / (t1 - t0);
  }
  return out;
}
function buildGrid() {
  let ts = Infinity, te = -Infinity;
  for (const s of Object.values(S.sig)) if (s.n) { ts = Math.min(ts, s.t[0]); te = Math.max(te, s.t[s.n - 1]); }
  if (!isFinite(ts)) throw new Error('유효한 (시간, 값) 샘플이 없습니다. 시간 열 형식을 확인하세요.');
  // 0 = 자동: 가장 빠른 신호 주기(최대 50 Hz) — WOW 등 빠른 신호의 시점 분해능 유지
  let hz = +S.cfg.gridHz;
  if (!(hz > 0)) { const mx = Math.max(...Object.values(S.sig).map(s => isFinite(s.hz) ? s.hz : 0)); hz = Math.min(50, Math.max(1, Math.round(mx))) || 10; }
  let N = Math.floor((te - ts) * hz) + 1;
  if (N > 3e6) { hz = 3e6 / (te - ts); N = Math.floor((te - ts) * hz) + 1; msg(`데이터가 길어 공통 시간축을 ${hz.toFixed(2)} Hz로 낮췄습니다.`); }
  const G = new Float64Array(N);
  for (let i = 0; i < N; i++) G[i] = ts + i / hz;
  const v = {};
  for (const [k, s] of Object.entries(S.sig)) v[k] = resample(s, G, 1 / hz);
  S.grid = { t: G, dt: 1 / hz, hz, v, N };
  S.t0 = ts;
}

/* ---------- 거리 ---------- */
function hav(la1, lo1, la2, lo2) {
  const R = 6371008.8, r = Math.PI / 180;
  const a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function distGS(a, b) {        // GS 적분 (m)
  const gs = S.grid.v.gs; if (!gs || a < 0 || b < 0) return NaN;
  let d = 0;
  for (let i = a; i < b; i++) { const x = gs[i], y = gs[i + 1]; if (isFinite(x) && isFinite(y)) d += (x + y) / 2 / 3.6 * S.grid.dt; }
  return d;
}
function distGeo(a, b) {       // 위경도 직선거리 (m)
  const { lat, lon } = S.grid.v; if (!lat || !lon || a < 0 || b < 0) return NaN;
  return hav(lat[a], lon[a], lat[b], lon[b]);
}
function cumDist(a, b) {       // a부터 누적 거리 배열 (GS 적분)
  const gs = S.grid.v.gs, out = new Float64Array(b - a + 1);
  if (!gs) return out.fill(NaN);
  for (let i = a + 1; i <= b; i++) { const x = gs[i - 1], y = gs[i]; out[i - a] = out[i - a - 1] + (isFinite(x) && isFinite(y) ? (x + y) / 2 / 3.6 * S.grid.dt : 0); }
  return out;
}

/* ---------- 활주로 ---------- */
function rwyGeom() {
  const c = S.cfg, a = [c.rwy1Lat, c.rwy1Lon, c.rwy2Lat, c.rwy2Lon].map(parseFloat);
  if (!a.every(isFinite)) return null;
  const [la1, lo1, la2, lo2] = a, ky = 111320, kx = 111320 * Math.cos(la1 * Math.PI / 180);
  const en = (la, lo) => [(lo - lo1) * kx, (la - la1) * ky];
  const p2 = en(la2, lo2), len = Math.hypot(p2[0], p2[1]);
  if (len < 10) return null;
  const u = [p2[0] / len, p2[1] / len];
  const hdg = (Math.atan2(u[0], u[1]) * 180 / Math.PI + 360) % 360;
  const nm = h => String(Math.round(h / 10) % 36 || 36).padStart(2, '0');
  const n1 = c.rwy1Name || nm(hdg), n2 = c.rwy2Name || nm((hdg + 180) % 360);
  return { la1, lo1, la2, lo2, en, len, u, hdg, n1, n2 };
}
/* dir +1: 1번 끝 → 2번 끝 방향으로 사용, -1: 반대. along = 사용 시단에서 진행방향 거리, cross = 중심선 편차(진행방향 오른쪽 +) */
function rwyPos(G, lat, lon, dir) {
  if (!G || !isFinite(lat) || !isFinite(lon)) return { along: NaN, cross: NaN };
  const p = G.en(lat, lon), a = p[0] * G.u[0] + p[1] * G.u[1], x = p[0] * G.u[1] - p[1] * G.u[0];
  return dir > 0 ? { along: a, cross: x } : { along: G.len - a, cross: -x };
}
function rwyDir(G, i0, i1) {
  const { lat, lon } = S.grid.v;
  if (!G || !lat || i0 < 0 || i1 < 0) return 1;
  const a = rwyPos(G, lat[i0], lon[i0], 1).along, b = rwyPos(G, lat[i1], lon[i1], 1).along;
  return isFinite(a) && isFinite(b) && b < a ? -1 : 1;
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
    const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = isNaN(V.radalt[i]) ? -1 : (V.radalt[i] < 0.5 ? 1 : 0);
    Wh.ra = a; wk = ['ra']; wowSrc = '레이더고도<0.5m (WOW 대체)';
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
  const m = Math.max(1, Math.round(c.debounce / dt)), bw = Math.round(c.bounceWin / dt);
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
        let j = i; for (let k = Math.max(last + 1, i - bw); k < i; k++) if (tdC[k] === 1) { j = k; break; }
        let nb = 0, air = 0, mx = 0;
        for (let k = j + 1; k <= i; k++) { if (tdC[k] !== 1) { air++; if (tdC[k - 1] === 1) nb++; } else { mx = Math.max(mx, air); air = 0; } }
        tds.push(j); bounces.push({ n: nb, maxAir: mx * dt, confirm: i }); cur = 1; last = i;
      }
    }
  }
  // 지상/공중 상태와 비행구간
  const st = new Int8Array(N).fill(-1), ph = new Int8Array(N).fill(PH.unk);
  const evs = [...lifts.map(i => [i, 0]), ...tds.map(i => [i, 1])].sort((a, b) => a[0] - b[0]);
  let state = -1, p = 0;
  for (let i = 0; i < N; i++) {
    if (state < 0 && anyG[i] >= 0 && p === 0) state = init;
    while (p < evs.length && evs[p][0] === i) state = evs[p++][1];
    st[i] = state; ph[i] = state === 1 ? PH.taxi : state === 0 ? PH.air : PH.unk;
  }
  const H = V.radalt, alt = V.alt_msl || V.alt_wgs, gs = V.gs, G = rwyGeom();
  const snap = (i, dir) => {
    if (i < 0 || i >= N) return null;
    const o = { i, t: g.t[i], lat: V.lat?.[i], lon: V.lon?.[i], gs: gs?.[i], eas: V.eas?.[i], radalt: H?.[i],
      alt_msl: V.alt_msl?.[i], alt_wgs: V.alt_wgs?.[i], mode: V.mode?.[i], brake: V.brake?.[i] };
    for (const [k] of WHEELS) o[k] = V[k]?.[i];
    Object.assign(o, rwyPos(G, o.lat, o.lon, dir));
    return o;
  };
  const wheelEdge = (k, from, to, toVal, lastOne) => {      // 바퀴 k가 toVal로 바뀐 시점
    const a = Wh[k]; if (!a) return -1;
    let r = -1;
    for (let i = Math.max(1, from); i <= Math.min(N - 1, to); i++) if (a[i] === toVal && a[i - 1] === 1 - toVal) { r = i; if (!lastOne) break; }
    return r;
  };
  const maxCross = (a, b, dir) => {
    if (!G || !V.lat || a < 0 || b < a) return NaN;
    let mx = 0; for (let i = a; i <= b; i++) { const x = rwyPos(G, V.lat[i], V.lon[i], dir).cross; if (Math.abs(x) > Math.abs(mx)) mx = x; }
    return mx;
  };
  const ato = c.atoMode === '' || c.atoMode === null ? NaN : parseFloat(c.atoMode);
  const TO = lifts.map((L, k) => {
    const nextTD = tds.find(d => d > L) ?? N - 1;
    const prevTD = [...tds].reverse().find(d => d < L) ?? 0;
    const cand = {};
    if (V.brake) for (let i = L; i > prevTD + 1; i--) if (eq(V.brake[i], c.brakeRel) && isFinite(V.brake[i - 1]) && !eq(V.brake[i - 1], c.brakeRel)) { cand.brake = i; break; }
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
    const wh = {};
    for (const [wk_] of WHEELS) { const j = wheelEdge(wk_, R, L, 0, true); if (j >= 0) wh[wk_] = snap(j, dir); }
    const pts = { R: snap(R, dir), L: snap(L, dir), C: snap(C, dir) };
    for (const o of ['brake', 'mode', 'gs']) if (cand[o] !== undefined) pts['r_' + o] = snap(cand[o], dir);
    return {
      type: 'to', k: k + 1, R, L, C, href: useRA ? '레이더고도' : '해발고도 상승량', rollUsed: used || '없음', dir,
      rollGS: distGS(R, L), rollGeo: distGeo(R, L), airGS: distGS(L, C), airGeo: distGeo(L, C),
      totGS: distGS(R, C), totGeo: distGeo(R, C), rollT: (L - R) * dt, airT: C > 0 ? (C - L) * dt : NaN,
      maxCross: maxCross(R, L, dir), pts, wh,
    };
  });
  const LD = tds.map((D, k) => {
    const prevL = [...lifts].reverse().find(l => l < D) ?? 0;
    const nextL = lifts.find(l => l > D) ?? N - 1;
    const h = H ? (i => H[i]) : (alt ? (i => alt[i] - alt[D]) : null);
    let A = -1;
    if (h) { for (let i = D - 1; i > prevL; i--) { const x = h(i); if (isFinite(x) && x >= c.ldHeight) { A = i; break; } } }
    let E = D;
    if (gs) { let i = D; while (i < nextL - 1 && (!isFinite(gs[i]) || gs[i] > c.stopGs)) i++; E = i; }
    if (A > 0) for (let i = A; i < D; i++) ph[i] = PH.appr;
    for (let i = D; i <= E; i++) ph[i] = PH.ld_roll;
    const kk = Math.max(1, Math.round(c.sinkWin / dt));
    let sink = NaN;
    if (h && D - kk >= 0) { const a = h(D - kk), b = h(D); if (isFinite(a) && isFinite(b)) sink = (a - b) / (kk * dt); }
    const dir = rwyDir(G, A > 0 ? A : Math.max(0, D - Math.round(3 / dt)), E > D ? E : D);
    const wh = {};
    for (const [wk_] of WHEELS) { const j = wheelEdge(wk_, Math.max(prevL + 1, D - bw), E, 1, false); if (j >= 0) wh[wk_] = snap(j, dir); }
    return {
      type: 'ld', k: k + 1, A, D, E, href: H ? '레이더고도' : '해발고도(접지점 기준)', dir, bounce: bounces[k],
      airGS: distGS(A, D), airGeo: distGeo(A, D), rollGS: distGS(D, E), rollGeo: distGeo(D, E),
      totGS: distGS(A, E), rollT: (E - D) * dt, airT: A > 0 ? (D - A) * dt : NaN, sink,
      maxCross: maxCross(D, E, dir), pts: { A: snap(A, dir), D: snap(D, dir), E: snap(E, dir) }, wh,
    };
  });
  S.ev = { st, ph, lifts, tds, TO, LD, wowSrc, rwy: G };
}

/* ---------- 조종방식 ---------- */
function modeName(v) {
  if (!isFinite(v)) return '(없음)';
  return S.modeNames[v] || S.sig.mode?.labels?.[v] || `방식 ${v}`;
}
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
    for (let i = 0; i < F.rows.length && n < 50; i++) { const v = F.rows[i][ci]; if (v && v.trim()) { n++; if (/\d:\d{2}:\d{2}/.test(v)) ok++; } }
    if (n && ok === n) out.push(ci);
  });
  return (F._tc = out);
}
function prefixLen(a, b) { a = a.toUpperCase(); b = b.toUpperCase(); let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
function autoTime(F, ci) {
  const def = F.headers.indexOf(F.tcol), tcs = timeCols(F).filter(tc => tc !== ci);
  if (tcs.length <= 1) return tcs.length ? (def >= 0 ? def : tcs[0]) : def;
  const step = Math.max(1, Math.floor(F.rows.length / 20000));
  let best = def, bs = -1;
  for (const tc of tcs) {
    let cov = 0;
    for (let i = 0; i < F.rows.length; i += step) {
      const v = F.rows[i][ci]; if (v === undefined || !v.trim()) continue;
      const t = F.rows[i][tc]; if (t !== undefined && t.trim()) cov++;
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
const ref = (fi, h) => `${fi}::${h}`;
function unref(r) {
  if (!r) return null;
  const k = r.indexOf('::'), F = S.files[+r.slice(0, k)], h = r.slice(k + 2);
  if (!F) return null;
  const ci = F.headers.indexOf(h);
  return ci < 0 ? null : { F, fi: +r.slice(0, k), h, ci };
}
const refName = r => { const u = unref(r); return u ? `${u.F.name}: ${u.h}` : ''; };
function findRef(h) { const fi = S.files.findIndex(F => F.headers.includes(h)); return fi < 0 ? '' : ref(fi, h); }
function headerOptions(sel, noneLabel = '(없음)', onlyFi = -1) {
  const multi = S.files.length > 1;
  return `<option value="">${noneLabel}</option>` + S.files.map((F, fi) => {
    if (onlyFi >= 0 && fi !== onlyFi) return '';
    const opts = F.headers.map(h => { const r = ref(fi, h); return `<option value="${esc(r)}"${r === sel ? ' selected' : ''}>${esc(h)}</option>`; }).join('');
    return multi ? `<optgroup label="${esc(F.name)}">${opts}</optgroup>` : opts;
  }).join('');
}
function guessMapping() {
  const saved = loadLS('fta.mapping', {});
  // 파일별 기본 시간 열
  for (const F of S.files) {
    if (F.tcol && F.headers.includes(F.tcol)) continue;
    F.tcol = (saved.ftime || []).find(h => F.headers.includes(h))
      || GUESS.time.map(re => F.headers.find(h => re.test(h))).find(Boolean) || '';
  }
  const used = new Set();
  for (const [fi, F] of S.files.entries()) if (F.tcol) used.add(ref(fi, F.tcol));
  const valid = r => !!unref(r);
  for (const fd of FIELDS) {
    if (!valid(S.map[fd.key])) S.map[fd.key] = '';
    if (!valid(S.tmap[fd.key])) S.tmap[fd.key] = '';
    if (!S.map[fd.key] && saved.map?.[fd.key]) S.map[fd.key] = findRef(saved.map[fd.key]);
    if (!S.tmap[fd.key] && saved.tmap?.[fd.key] && S.map[fd.key]) {
      const u = unref(S.map[fd.key]); if (u.F.headers.includes(saved.tmap[fd.key])) S.tmap[fd.key] = ref(u.fi, saved.tmap[fd.key]);
    }
    if (S.map[fd.key]) used.add(S.map[fd.key]);
  }
  for (const fd of FIELDS) {
    if (S.map[fd.key]) continue;
    for (const re of GUESS[fd.key] || []) {
      let hit = '';
      for (const [fi, F] of S.files.entries()) { const h = F.headers.find(h => !used.has(ref(fi, h)) && re.test(h)); if (h) { hit = ref(fi, h); break; } }
      if (hit) { S.map[fd.key] = hit; used.add(hit); break; }
    }
  }
  for (const fd of FIELDS) if (S.map[fd.key] && !S.tmap[fd.key]) setAutoTmap(fd.key);
  S.extras = S.extras.filter(valid);
  for (const h of saved.extras || []) { const r = findRef(h); if (r && !S.extras.includes(r)) S.extras.push(r); }
}
function renderFiles() {
  $('#fileTable').innerHTML = S.files.length ? `<tr><th>파일</th><th class="num">행</th><th class="num">열</th><th>기본 시간 열</th><th>시각 보정(초)</th><th>시간 범위</th><th></th></tr>` +
    S.files.map((F, fi) => `<tr><td>${esc(F.name)}</td><td class="num">${F.rows.length.toLocaleString()}</td><td class="num">${F.headers.length}</td>
      <td><select data-ftime="${fi}"><option value="">(지정)</option>${F.headers.map(h => `<option${h === F.tcol ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></td>
      <td><input type="number" step="0.001" data-foff="${fi}" value="${F.toff || 0}"></td>
      <td class="muted">${F.range ? `${fmtT(F.range[0])} ~ ${fmtT(F.range[1])}` : ''}</td>
      <td><button class="btn sub" data-fdel="${fi}">빼기</button></td></tr>`).join('')
    : '<tr><td class="muted">위에서 CSV 파일을 여세요(여러 개를 한 번에 골라도 되고, 나눠서 추가해도 됩니다).</td></tr>';
  $('#previewSel').innerHTML = S.files.map((F, fi) => `<option value="${fi}">${esc(F.name)}</option>`).join('');
  $('#fileInfo').textContent = S.files.length ? `파일 ${S.files.length}개 · ${S.files.reduce((a, F) => a + F.rows.length, 0).toLocaleString()}행` : '';
}
function renderPreview() {
  const F = S.files[+$('#previewSel').value || 0];
  if (!F) { $('#preview').innerHTML = ''; return; }
  $('#preview').innerHTML = `<table><tr>${F.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${F.rows.slice(0, 8).map(r => `<tr>${F.headers.map((_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table>`;
}
function tmapOptions(key) {
  const u = unref(S.map[key]);
  return headerOptions(S.tmap[key], u ? `(그 파일의 기본 시간 열: ${u.F.tcol || '미지정'})` : '(기본 시간 열)', u ? u.fi : -2);
}
function renderMapping() {
  renderFiles();
  const rows = FIELDS.map(fd => {
    const sig = S.sig[fd.key];
    const info = sig ? `${sig.n.toLocaleString()}개 · ${f(sig.hz, sig.hz < 10 ? 2 : 1)} Hz` : '';
    return `<tr><td>${fd.label}${fd.unit ? ` <span class="muted">[${fd.unit}]</span>` : ''}</td>
      <td><select data-map="${fd.key}">${headerOptions(S.map[fd.key])}</select></td>
      <td><select data-tmap="${fd.key}">${tmapOptions(fd.key)}</select></td><td class="muted">${info}</td></tr>`;
  }).join('');
  $('#mapTable').innerHTML = `<tr><th>항목</th><th>값 열${S.files.length > 1 ? ' (파일: 열)' : ''}</th><th>이 항목의 시간 열</th><th>샘플 수 · 주기</th></tr>${rows}`;
  renderExtraList();
  renderPreview();
}
function renderExtraList() {
  const q = $('#extraFilter').value.trim().toLowerCase(), multi = S.files.length > 1;
  const items = [];
  for (const [fi, F] of S.files.entries()) for (const h of F.headers) {
    if (q && !h.toLowerCase().includes(q)) continue;
    const r = ref(fi, h);
    items.push(`<label class="chk"><input type="checkbox" data-extra="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> ${multi ? `<span class="muted">${esc(F.name)}:</span> ` : ''}${esc(h)}</label>`);
  }
  $('#extraList').innerHTML = items.join('') || '<span class="muted">없음</span>';
}
function readMapping() {
  for (const s of $$('[data-map]')) S.map[s.dataset.map] = s.value;
  for (const s of $$('[data-tmap]')) S.tmap[s.dataset.tmap] = s.value;
  for (const s of $$('[data-ftime]')) S.files[+s.dataset.ftime].tcol = s.value;
  for (const s of $$('[data-foff]')) S.files[+s.dataset.foff].toff = parseFloat(s.value) || 0;
  const name = r => unref(r)?.h || '';
  const prev = loadLS('fta.mapping', {});
  saveLS('fta.mapping', {
    map: Object.fromEntries(Object.entries(S.map).map(([k, r]) => [k, name(r)])),
    tmap: Object.fromEntries(Object.entries(S.tmap).map(([k, r]) => [k, name(r)])),
    extras: S.extras.map(name),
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
}
function cfgFromUI() {
  for (const el of $$('[data-cfg]')) {
    const k = el.dataset.cfg;
    if (el.type === 'checkbox') S.cfg[k] = el.checked;
    else if (typeof DEF_CFG[k] === 'number') S.cfg[k] = parseFloat(el.value) || 0;
    else S.cfg[k] = el.value;
  }
  if (!(S.cfg.gridHz >= 0)) S.cfg.gridHz = 0;
  if (S.cfg.headerRow < 1) S.cfg.headerRow = 1;
  saveLS('fta.cfg', S.cfg);
}

/* ---------- 분석 실행 ---------- */
function runAnalysis() {
  try {
    const prevHeader = S.cfg.headerRow, prevSkip = S.cfg.skipRows, prevUnit = S.cfg.tUnit;
    readMapping();
    cfgFromUI();
    if (prevHeader !== S.cfg.headerRow || prevSkip !== S.cfg.skipRows) { S.files.forEach(parseFile); guessMapping(); renderMapping(); readMapping(); }
    if (prevUnit !== S.cfg.tUnit) for (const F of S.files) F.timeCache = {};
    if (!S.files.length) throw new Error('CSV 파일을 여세요.');
    const timeIdx = (u, tref) => {
      const t = unref(tref);
      if (t && t.fi === u.fi) return t.ci;
      const ci = autoTime(u.F, u.ci);
      if (ci < 0) throw new Error(`"${u.F.name}" 파일의 기본 시간 열을 지정하세요.`);
      return ci;
    };
    S.sig = {};
    for (const fd of FIELDS) {
      const u = unref(S.map[fd.key]); if (!u) continue;
      S.sig[fd.key] = extractSignal(u.F, u.ci, timeIdx(u, S.tmap[fd.key]), fd.kind, fd.label, fd.unit);
    }
    for (const r of S.extras) {
      const u = unref(r); if (!u || Object.values(S.map).includes(r)) continue;
      S.sig['x:' + r] = extractSignal(u.F, u.ci, timeIdx(u, ''), 'cont', S.files.length > 1 ? `${u.h} (${u.F.name})` : u.h, '');
    }
    for (const [k, s] of Object.entries(S.sig)) if (!s.n) delete S.sig[k];
    if (!Object.keys(S.sig).length) throw new Error('값을 읽은 신호가 없습니다. 열 지정·시간 형식을 확인하세요.');
    // 파일별 시간 범위 · 겹침 확인 (시각 기준이 다르면 겹치지 않음)
    for (const F of S.files) F.range = null;
    for (const s of Object.values(S.sig)) { const F = S.files.find(x => x.name === s.file); if (F) F.range = F.range ? [Math.min(F.range[0], s.t[0]), Math.max(F.range[1], s.t[s.n - 1])] : [s.t[0], s.t[s.n - 1]]; }
    const used = S.files.filter(F => F.range);
    const noOv = used.filter(F => used.some(G => G !== F && (F.range[1] < G.range[0] || G.range[1] < F.range[0])));
    buildGrid();
    computeEvents();
    computeModes();
    if (!S.tsSel) S.tsSel = ['alt_msl', 'eas', 'gs', 'radalt', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'].filter(k => S.sig[k]);
    S.tsSel = S.tsSel.filter(k => S.sig[k]);
    if (!S.tsSel.length) S.tsSel = Object.keys(S.sig).slice(0, 4);
    S.tsModeSel = S.modes ? S.modes.values.slice() : null;
    S.tsRange = null;
    renderMapping();
    for (const b of $$('#tabs button')) b.disabled = false;
    for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode']) $(id).disabled = false;
    $('#btnExpMode').disabled = !S.modes;
    const n = S.ev.TO.length, l = S.ev.LD.length;
    msg(`분석 완료: 신호 ${Object.keys(S.sig).length}개, 공통 시간축 ${S.grid.hz} Hz × ${S.grid.N.toLocaleString()}점, 이륙 ${n}회 · 접지 ${l}회 (판정: ${S.ev.wowSrc})`
      + (WHEELS.some(([k]) => S.sig[k]) ? '' : ' — WOW 열이 없어 지상/공중 구분이 부정확할 수 있습니다.')
      + (S.ev.rwy ? `, 활주로 ${S.ev.rwy.n1}/${S.ev.rwy.n2} ${f(S.ev.rwy.len, 0)} m` : ''), 'ok');
    const miss = Object.values(S.sig).filter(s => s.missT > 0.05 * (s.n + s.missT));
    if (miss.length) msg($('#msg').textContent + ` ⚠ 값은 있는데 시간 칸이 비어 빠진 샘플이 많은 항목: ${miss.map(s => `${s.label}(${Math.round(100 * s.missT / (s.n + s.missT))}%)`).join(', ')} → 그 항목의 시간 열을 확인하세요.`, 'err');
    if (noOv.length) msg($('#msg').textContent + ` ⚠ 시간이 서로 겹치지 않는 파일이 있습니다(${noOv.map(F => F.name).join(', ')}). 파일별 시간 열·시각 보정을 확인하세요.`, 'err');
    showTab('ts');
  } catch (e) {
    console.error(e);
    msg('오류: ' + e.message, 'err');
  }
}

/* ---------- 그래프 공통 ---------- */
const tx = t => (S.cfg.timeDisp === 'clock' ? (t + S.cfg.tOffset) * 1000 : t - S.t0);
function fmtT(t) {
  if (!isFinite(t)) return '-';
  if (S.cfg.timeDisp !== 'clock') return f(t - S.t0, 2) + ' s';
  let x = ((t + S.cfg.tOffset) % 86400 + 86400) % 86400;
  const h = Math.floor(x / 3600), mi = Math.floor(x % 3600 / 60), s = x % 60;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}
function timeAxis(range) {
  const a = S.cfg.timeDisp === 'clock'
    ? { type: 'date', tickformat: '%H:%M:%S', hoverformat: '%H:%M:%S.%L', title: { text: '시각' } }
    : { type: 'linear', title: { text: '경과시간 (s)' }, hoverformat: '.2f' };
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
  return { key, name: s.label, unit: s.unit, T, Y, disc: s.kind === 'disc' };
}
function eventMarks(only) {
  const out = [];
  const add = (p, label, color) => { if (p) out.push({ t: p.t, label, color }); };
  for (const e of (only ? [only] : S.ev.TO)) if (e.type === 'to') { add(e.pts.R, `활주시작${e.k}`, '#188038'); add(e.pts.L, `이륙${e.k}`, '#e8710a'); add(e.pts.C, `이륙완료${e.k}`, '#f9ab00'); }
  for (const e of (only ? [only] : S.ev.LD)) if (e.type === 'ld') { add(e.pts.A, `접근${e.k}`, '#a142f4'); add(e.pts.D, `접지${e.k}`, '#d93025'); add(e.pts.E, `활주끝${e.k}`, '#5f6368'); }
  if (only) for (const [k, nm] of WHEELS) if (only.wh[k] && Math.abs(only.wh[k].t - (only.type === 'to' ? only.pts.L : only.pts.D).t) > 0.05) add(only.wh[k], nm, '#80868b');
  return out;
}
/* 그래프 자리에 안내문 표시 / 제거 (Plotly 상태를 깨지 않도록 purge 후) */
function note(div, t) { Plotly.purge(div); div.innerHTML = t ? `<p class="muted">${esc(t)}</p>` : ''; div.dataset.note = '1'; }
function clearNote(div) { if (div.dataset.note) { div.innerHTML = ''; delete div.dataset.note; } }
/* 여러 신호를 시간축을 공유해 쌓아 그림. 시간축 세로/가로 선택 */
function stackPlot(div, series, opt = {}) {
  const n = series.length;
  if (!n) { note(div, '신호를 선택하세요.'); return; }
  clearNote(div);
  const vert = S.cfg.tVertical, gap = 0.03;
  const data = [], shapes = [], ann = [];
  const layout = { margin: { l: 70, r: 20, t: vert ? 70 : 20, b: 50 }, showlegend: false, shapes, annotations: ann,
    hovermode: vert ? 'y unified' : 'x unified', hoversubplots: 'axis', dragmode: 'zoom' };
  series.forEach((s, k) => {
    const ax = k === 0 ? '' : String(k + 1);
    const lo = vert ? k / n : 1 - (k + 1) / n, hi = lo + 1 / n - gap;
    const TX = Array.from(s.T, tx);
    const Y = s.Y;
    const lbl = s.unit ? `${s.name} [${s.unit}]` : s.name;
    const tr = { type: Y.length > 15000 ? 'scattergl' : 'scatter', mode: 'lines', name: s.name,
      line: { width: 1.3, shape: s.disc ? 'hv' : 'linear', color: s.color || MODE_COLORS[k % MODE_COLORS.length] }, connectgaps: false };
    const valAx = { domain: [Math.max(0, lo + (vert ? gap / 2 : 0)), Math.min(1, hi + (vert ? gap / 2 : 0))], title: { text: lbl, font: { size: 11 } }, zeroline: false };
    if (s.key === 'mode' && S.modes) { valAx.tickmode = 'array'; valAx.tickvals = S.modes.values; valAx.ticktext = S.modes.values.map(modeName); if (S.cfg.tVertical) { valAx.tickangle = -90; valAx.tickfont = { size: 9 }; } }
    if (vert) { tr.x = Y; tr.y = TX; tr.xaxis = 'x' + ax; tr.yaxis = 'y'; layout['xaxis' + ax] = Object.assign(valAx, { anchor: 'y', side: 'top' }); }
    else { tr.x = TX; tr.y = Y; tr.xaxis = 'x'; tr.yaxis = 'y' + ax; layout['yaxis' + ax] = Object.assign(valAx, { anchor: 'x' }); }
    data.push(tr);
  });
  const ta = timeAxis(opt.range);
  if (vert) { if (S.cfg.tReverse) ta.autorange = opt.range ? undefined : 'reversed'; if (S.cfg.tReverse && ta.range) ta.range = ta.range.slice().reverse(); layout.yaxis = ta; }
  else { ta.anchor = 'y' + (n > 1 ? n : ''); layout.xaxis = ta; }
  const tRef = vert ? 'y' : 'x', oRef = vert ? 'x' : 'y';
  const band = (t0, t1, color, op) => shapes.push({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: color, opacity: op,
    [tRef + 'ref']: tRef, [oRef + 'ref']: 'paper', [tRef + '0']: tx(t0), [tRef + '1']: tx(t1), [oRef + '0']: 0, [oRef + '1']: 1 });
  if (opt.bands && S.modes) {
    const segs = S.modes.segs.filter(sg => !opt.range || (S.grid.t[sg.e] >= opt.range[0] && S.grid.t[sg.s] <= opt.range[1]));
    for (const sg of segs.slice(0, 3000)) band(S.grid.t[sg.s], S.grid.t[sg.e] + S.grid.dt, modeColor(sg.val), 0.13);
  }
  for (const e of (opt.events || [])) {
    shapes.push({ type: 'line', line: { color: e.color, width: 1.5, dash: 'dot' },
      [tRef + 'ref']: tRef, [oRef + 'ref']: 'paper', [tRef + '0']: tx(e.t), [tRef + '1']: tx(e.t), [oRef + '0']: 0, [oRef + '1']: 1 });
    ann.push({ text: e.label, showarrow: false, font: { size: 10, color: e.color }, [tRef + 'ref']: tRef, [oRef + 'ref']: 'paper',
      [tRef]: tx(e.t), [oRef]: vert ? 0 : 1, [vert ? 'xanchor' : 'yanchor']: vert ? 'left' : 'bottom', [vert ? 'yanchor' : 'xanchor']: vert ? 'bottom' : 'left', textangle: vert ? 0 : -90 });
  }
  layout.height = vert ? Math.max(650, window.innerHeight - 170) : Math.max(380, n * 150 + 80);
  Plotly.react(div, data, layout, { responsive: true, displaylogo: false, scrollZoom: true });
}

/* ---------- 2. 시간 그래프 ---------- */
function renderTsControls() {
  $('#tsSignals').innerHTML = Object.entries(S.sig).map(([k, s]) =>
    `<label class="chk" title="${esc(s.col)} · ${f(s.hz, 2)} Hz"><input type="checkbox" data-ts="${esc(k)}"${S.tsSel.includes(k) ? ' checked' : ''}> ${esc(s.label)} <span class="muted">${f(s.hz, s.hz < 10 ? 1 : 0)}Hz</span></label>`).join('');
  $('#tsModes').innerHTML = S.modes ? S.modes.values.map(v =>
    `<label class="chk"><input type="checkbox" data-tsm="${v}"${S.tsModeSel.includes(v) ? ' checked' : ''}> <span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</label>`).join('')
    : '<span class="muted">조종방식 열 없음</span>';
}
function renderTs() {
  S.tsSel = $$('[data-ts]').filter(x => x.checked).map(x => x.dataset.ts);
  if (S.modes) S.tsModeSel = $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm);
  const src = $('input[name=tsSrc]:checked').value;
  const filt = S.modes && S.tsModeSel.length < S.modes.values.length;
  const series = S.tsSel.map(k => {
    const s = sigSeries(k, src, S.tsRange);
    if (filt) {
      const md = modeAtTimes(s.T);
      const keep = new Set(S.tsModeSel);
      s.Y = Float64Array.from(s.Y, (y, i) => keep.has(md[i]) ? y : NaN);
    }
    return s;
  });
  stackPlot($('#tsPlot'), series, { bands: $('#tsBands').checked, events: $('#tsEvents').checked ? eventMarks() : [], range: S.tsRange });
  S.tsRange = null;
}

/* ---------- 3. 궤적 ---------- */
function trackTraces(a, b, colorBy, step = 1) {
  const g = S.grid, V = g.v, out = [];
  if (!V.lat || !V.lon) return out;
  const idx = [];
  for (let i = a; i <= b; i += step) idx.push(i);
  const alt = V.alt_msl || V.alt_wgs;
  const hover = i => `${fmtT(g.t[i])}<br>위도 ${f(V.lat[i], 6)} 경도 ${f(V.lon[i], 6)}<br>고도 ${f(alt?.[i], 1)} m · RA ${f(V.radalt?.[i], 1)} m<br>GS ${f(V.gs?.[i], 1)} · EAS ${f(V.eas?.[i], 1)} km/h<br>${esc(modeName(V.mode?.[i]))} · ${PHASES[S.ev.ph[i]][1]}`;
  const T = idx.length > 15000 ? 'scattergl' : 'scatter';
  if (colorBy === 'alt' && alt) {
    out.push({ type: T, mode: 'markers', x: idx.map(i => V.lon[i]), y: idx.map(i => V.lat[i]), text: idx.map(hover), hoverinfo: 'text',
      marker: { size: 4, color: idx.map(i => alt[i]), colorscale: 'Viridis', showscale: true, colorbar: { title: { text: '고도 m' } } }, name: '고도' });
    return out;
  }
  const groups = colorBy === 'phase'
    ? PHASES.map((p, pi) => ({ name: p[1], color: p[2], test: i => S.ev.ph[i] === pi }))
    : (S.modes ? S.modes.values.map(v => ({ name: modeName(v), color: modeColor(v), test: i => V.mode[i] === v })) : [{ name: '궤적', color: '#1a73e8', test: () => true }]);
  for (const gr of groups) {
    const x = [], y = [], tx_ = [];
    let prevIn = false, any = false;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], inn = gr.test(i);
      if (inn) {
        if (!prevIn && k > 0) { const j = idx[k - 1]; x.push(V.lon[j]); y.push(V.lat[j]); tx_.push(hover(j)); }   // 이어 그리기
        x.push(V.lon[i]); y.push(V.lat[i]); tx_.push(hover(i)); any = true;
      } else if (prevIn) { x.push(null); y.push(null); tx_.push(''); }
      prevIn = inn;
    }
    if (any) out.push({ type: T, mode: 'lines', x, y, text: tx_, hoverinfo: 'text', name: gr.name, line: { color: gr.color, width: 2.5 } });
  }
  return out;
}
function eventPointTraces(list) {
  const defs = { R: ['활주시작', 'triangle-up', '#188038'], L: ['이륙(WOW)', 'diamond', '#e8710a'], C: ['이륙완료', 'star', '#f9ab00'],
    A: ['접근 기준높이', 'triangle-down', '#a142f4'], D: ['접지', 'x', '#d93025'], E: ['착륙활주 끝', 'square', '#202124'] };
  const out = [];
  for (const [key, [nm, sym, col]] of Object.entries(defs)) {
    const ps = list.map(e => e.pts[key] ? [e, e.pts[key]] : null).filter(p => p && isFinite(p[1].lat));
    if (!ps.length) continue;
    out.push({ type: 'scatter', mode: 'markers+text', name: nm, x: ps.map(p => p[1].lon), y: ps.map(p => p[1].lat),
      text: ps.map(p => `${nm}${list.length > 1 ? p[0].k : ''}`), textposition: 'top right', textfont: { size: 10, color: col },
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
  const div = $('#trkPlot');
  if (!S.grid.v.lat || !S.grid.v.lon) { note(div, '위도·경도 열을 지정하세요.'); return; }
  clearNote(div);
  const colorBy = $('input[name=trkColor]:checked').value;
  const step = Math.max(1, Math.ceil(S.grid.N / 150000));
  const data = trackTraces(0, S.grid.N - 1, colorBy, step);
  data.unshift(...rwyTraces());
  if ($('#trkEvents').checked) data.push(...eventPointTraces([...S.ev.TO, ...S.ev.LD]));
  const lat0 = S.grid.v.lat.find(isFinite);
  Plotly.react(div, data, geoLayout(lat0), { responsive: true, displaylogo: false, scrollZoom: true });
}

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
  const c = S.cfg, g = S.grid, G = S.ev.rwy;
  const rowsK = [];
  const sec = t => rowsK.push(`<tr><th colspan="2">${t}</th></tr>`);
  const kv = (k, val, u = '') => rowsK.push(`<tr><td>${k}</td><td class="num">${val}${u ? ' ' + u : ''}</td></tr>`);
  const rwyName = G ? (e.dir > 0 ? G.n1 : G.n2) : '';
  const rp = p => p && isFinite(p.along) ? `${f(p.along, 1)} m / ${p.cross >= 0 ? '우' : '좌'} ${f(Math.abs(p.cross), 1)} m` : '-';
  const dt = (p, q) => p && q ? f(p.t - q.t, 2) + ' s' : '-';
  let keys, names, a, b;
  if (e.type === 'to') {
    $('#evtTitle').textContent = `이륙 #${e.k} 결과`;
    const RN = { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: `GS > ${c.rollGs} km/h` };
    sec('지상활주');
    kv('활주 시작 기준 (사용)', RN[e.rollUsed] || '찾지 못함(이륙 시점 사용)');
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
    kv('총 이륙거리 (활주시작~이륙완료)', `${f(e.totGS, 1)} / ${f(e.totGeo, 1)}`, 'm');
    kv('이륙완료 위도 / 경도', e.pts.C ? `${f(e.pts.C.lat, 6)} / ${f(e.pts.C.lon, 6)}` : '찾지 못함');
    if (G) {
      sec(`활주로 ${rwyName} 기준 (시단에서 거리 / 중심선 편차)`);
      kv('활주 시작', rp(e.pts.R)); kv('이륙', rp(e.pts.L)); kv('이륙완료', rp(e.pts.C));
      kv('이륙 시 남은 활주로', f(G.len - e.pts.L.along, 1), 'm');
      kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
    }
    keys = ['R', 'L', 'C']; names = ['활주시작', '이륙', '이륙완료'];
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
    kv(`접지 직전 ${c.sinkWin}s 평균 강하율`, f(e.sink, 2), 'm/s');
    kv('바운스(튐)', e.bounce && e.bounce.n ? `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중` : '없음');
    for (const [k, nm] of WHEELS) if (S.sig[k]) kv(`${nm} 접지`, e.wh[k] ? `${fmtT(e.wh[k].t)} (접지 +${f(e.wh[k].t - e.pts.D.t, 2)} s)` : '-');
    sec('착륙 지상활주');
    kv('끝 기준', `GS < ${c.stopGs} km/h`);
    kv('지상활주 시간', f(e.rollT, 2), 's');
    kv('지상활주 거리 (GS 적분 / 직선)', `${f(e.rollGS, 1)} / ${f(e.rollGeo, 1)}`, 'm');
    if (G) {
      sec(`활주로 ${rwyName} 기준 (시단에서 거리 / 중심선 편차)`);
      kv('접지 지점', rp(e.pts.D));
      for (const [k, nm] of WHEELS) if (e.wh[k]) kv(`└ ${nm} 접지 지점`, rp(e.wh[k]));
      kv('착륙활주 끝', rp(e.pts.E));
      kv('정지 후 남은 활주로', f(G.len - e.pts.E.along, 1), 'm');
      kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
    }
    keys = ['A', 'D', 'E']; names = ['접근 기준높이', '접지', '착륙활주 끝'];
    a = e.A > 0 ? e.A : e.D; b = e.E;
  }
  if (!G) rowsK.push(`<tr><td colspan="2" class="hint">1번 탭에서 활주로 양 끝 좌표를 넣으면 시단 거리·중심선 편차가 나옵니다.</td></tr>`);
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
  const tr = trackTraces(i0, i1, 'phase');
  if (tr.length) {
    tr.unshift(...rwyTraces());
    tr.push(...eventPointTraces([e]), ...wheelPointTraces(e));
    const lat0 = g.v.lat[e.type === 'to' ? e.L : e.D];
    const lay = Object.assign(geoLayout(lat0), { title: { text: '구간 위치 (색=비행구간)', font: { size: 12 } }, margin: { l: 70, r: 20, t: 40, b: 50 } });
    const lo = [], la = [];   // 활주로가 있어도 구간 위주로 확대
    for (let j = i0; j <= i1; j++) if (isFinite(g.v.lon[j])) { lo.push(g.v.lon[j]); la.push(g.v.lat[j]); }
    if (lo.length) { const pad = (x, y) => [x - (y - x) * 0.08 - 1e-5, y + (y - x) * 0.08 + 1e-5]; lay.xaxis.range = pad(Math.min(...lo), Math.max(...lo)); lay.yaxis.range = pad(Math.min(...la), Math.max(...la)); lay.yaxis.constrain = lay.xaxis.constrain = 'domain'; }
    clearNote($('#evtTrk'));
    Plotly.react($('#evtTrk'), tr, lay, { responsive: true, displaylogo: false, scrollZoom: true });
  } else note($('#evtTrk'), '위도·경도 없음');
  // 시간 그래프
  const keysTs = ['gs', 'eas', 'radalt', 'alt_msl', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'].filter(k => S.sig[k]);
  const series = keysTs.map(k => sigSeries(k, 'raw', range));
  const T = g.t.subarray(i0, i1 + 1);
  if (G && g.v.lat) {
    const pos = Array.from(T, (_, j) => rwyPos(G, g.v.lat[i0 + j], g.v.lon[i0 + j], e.dir));
    series.push({ key: 'along', name: `${rwyName} 시단에서 거리`, unit: 'm', T, Y: Float64Array.from(pos, p => p.along), color: '#202124' });
    series.push({ key: 'cross', name: '중심선 편차(우+)', unit: 'm', T, Y: Float64Array.from(pos, p => p.cross), color: '#c5221f' });
  } else if (g.v.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDist(i0, i1), off = cd[base - i0] || 0;
    series.push({ key: 'dist', name: e.type === 'to' ? '활주시작 기준 이동거리' : '접지 기준 이동거리', unit: 'm', T, Y: Float64Array.from(cd, x => x - off), color: '#202124' });
  }
  stackPlot($('#evtTs'), series, { bands: true, events: eventMarks(e), range });
}
function rwyTraces() {
  const G = S.ev && S.ev.rwy; if (!G) return [];
  return [{ type: 'scatter', mode: 'lines+text', name: '활주로', x: [G.lo1, G.lo2], y: [G.la1, G.la2], text: [G.n1, G.n2], textposition: 'middle left',
    textfont: { size: 13, color: '#3c4043' }, line: { color: '#80868b', width: 10 }, opacity: 0.45, hoverinfo: 'text',
    hovertext: [`활주로 ${G.n1} 시단`, `활주로 ${G.n2} 시단`] }];
}
function wheelPointTraces(e) {
  const out = [], sym = { wow_n: 'circle-open', wow_l: 'triangle-left-open', wow_r: 'triangle-right-open' };
  for (const [k, nm] of WHEELS) {
    const p = e.wh[k]; if (!p || !isFinite(p.lat)) continue;
    const lbl = `${nm} ${e.type === 'to' ? '떨어짐' : '접지'}`;
    out.push({ type: 'scatter', mode: 'markers', name: lbl, x: [p.lon], y: [p.lat], hoverinfo: 'text',
      hovertext: [`${lbl}<br>${fmtT(p.t)}<br>GS ${f(p.gs, 1)} km/h${isFinite(p.along) ? `<br>시단 ${f(p.along, 1)} m, 편차 ${f(p.cross, 1)} m` : ''}`],
      marker: { symbol: sym[k], size: 11, color: '#3c4043', line: { width: 2 } } });
  }
  return out;
}

/* ---------- 5. 조종방식 ---------- */
function renderModes() {
  const M = S.modes;
  if (!M) {
    for (const id of ['#modeTable', '#modePhase', '#modeSegs']) $(id).innerHTML = '';
    note($('#modeBar'), '비행조종방식 열을 지정하세요.'); note($('#modeGantt'), '');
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
  // 막대: 조종방식별 시간(비행구간별 누적)
  const names = M.values.map(modeName);
  const bars = PHASES.map((p, pi) => ({ type: 'bar', orientation: 'h', name: p[1], y: names, x: M.values.map(v => M.stat[v].pc[pi]), marker: { color: p[2] },
    hovertemplate: '%{y}<br>' + p[1] + ': %{x:.1f} s<extra></extra>' })).filter(t => t.x.some(x => x > 0));
  clearNote($('#modeBar')); clearNote($('#modeGantt'));
  Plotly.react($('#modeBar'), bars, { barmode: 'stack', margin: { l: 120, r: 20, t: 30, b: 40 }, title: { text: '조종방식별 사용 시간 (비행구간별)', font: { size: 13 } },
    xaxis: { title: { text: '시간 (s)' } }, yaxis: { autorange: 'reversed' }, legend: { orientation: 'h', y: -0.2 } }, { responsive: true, displaylogo: false });
  // 타임라인
  const g = S.grid, data = [];
  const alt = S.sig.alt_msl ? 'alt_msl' : S.sig.alt_wgs ? 'alt_wgs' : S.sig.radalt ? 'radalt' : null;
  if (alt) { const s = S.sig[alt]; data.push({ type: s.n > 15000 ? 'scattergl' : 'scatter', mode: 'lines', x: Array.from(s.t, tx), y: s.v, name: s.label, line: { color: '#5f6368', width: 1.2 }, xaxis: 'x', yaxis: 'y2' }); }
  for (const v of M.values) {
    const x = [], y = [];
    for (const sg of M.segs) if (sg.val === v) { x.push(tx(g.t[sg.s]), tx(g.t[sg.e] + g.dt), null); y.push(modeName(v), modeName(v), null); }
    data.push({ type: 'scatter', mode: 'lines', x, y, name: modeName(v), line: { color: modeColor(v), width: 16 }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  for (const [pi, p] of PHASES.entries()) {
    const x = [], y = [];
    let s0 = -1;
    for (let i = 0; i <= g.N; i++) {
      const inn = i < g.N && S.ev.ph[i] === pi;
      if (inn && s0 < 0) s0 = i;
      if (!inn && s0 >= 0) { x.push(tx(g.t[s0]), tx(g.t[i - 1] + g.dt), null); y.push('▶ 비행구간', '▶ 비행구간', null); s0 = -1; }
    }
    if (x.length) data.push({ type: 'scatter', mode: 'lines', x, y, name: p[1], line: { color: p[2], width: 16 }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  const cats = ['▶ 비행구간', ...names];
  Plotly.react($('#modeGantt'), data, {
    margin: { l: 120, r: 20, t: 30, b: 50 }, title: { text: '시간에 따른 조종방식과 비행구간', font: { size: 13 } }, showlegend: false, hovermode: 'closest',
    xaxis: timeAxis(), yaxis: { domain: [0, 0.68], type: 'category', categoryarray: cats.slice().reverse(), categoryorder: 'array' },
    yaxis2: { domain: [0.74, 1], anchor: 'x', title: { text: alt ? S.sig[alt].label + ' [m]' : '' } },
  }, { responsive: true, displaylogo: false, scrollZoom: true });
  // 조종방식 × 비행구간
  const usedPh = PHASES.map((p, pi) => pi).filter(pi => M.values.some(v => M.stat[v].pc[pi] > 0));
  $('#modePhase').innerHTML = `<tr><th>조종방식</th>${usedPh.map(pi => `<th class="num"><span class="sw" style="background:${PHASES[pi][2]}"></span>${PHASES[pi][1]}</th>`).join('')}<th class="num">합계</th></tr>` +
    M.values.map(v => `<tr><td><span class="sw" style="background:${modeColor(v)}"></span>${esc(modeName(v))}</td>${usedPh.map(pi => `<td class="num">${M.stat[v].pc[pi] ? f(M.stat[v].pc[pi], 1) : ''}</td>`).join('')}<td class="num">${f(M.stat[v].tot, 1)}</td></tr>`).join('');
  // 구간 목록
  $('#modeSegs').innerHTML = `<tr><th class="num">No</th><th>조종방식</th><th>시작</th><th>끝</th><th class="num">지속(s)</th><th>포함된 비행구간</th></tr>` +
    M.segs.slice(0, 5000).map((sg, k) => `<tr class="click" data-seg="${k}"><td class="num">${k + 1}</td><td><span class="sw" style="background:${modeColor(sg.val)}"></span>${esc(modeName(sg.val))}</td>
      <td>${fmtT(g.t[sg.s])}</td><td>${fmtT(g.t[sg.e] + g.dt)}</td><td class="num">${f(sg.dur, 1)}</td>
      <td>${sg.pc.map((c, pi) => c ? `${PHASES[pi][1]} ${f(c * g.dt, 1)}s` : '').filter(Boolean).join(', ')}</td></tr>`).join('');
}
function fmtDur(s) { if (!isFinite(s)) return '-'; const m = Math.floor(s / 60); return m ? `${m}분 ${f(s % 60, 1)}초` : `${f(s, 1)}초`; }

/* ---------- 6. 정보 ---------- */
function renderInfo() {
  $('#infoTable').innerHTML = `<tr><th>신호</th><th>값 열</th><th>시간 열</th><th class="num">샘플 수</th><th class="num">주기 (Hz)</th><th class="num">간격 중앙값 (s)</th><th class="num">최대 공백 (s)</th><th>시작</th><th>끝</th></tr>` +
    Object.values(S.sig).map(s => `<tr><td>${esc(s.label)}</td><td>${esc(s.col)}</td><td>${esc(s.tcol)}</td><td class="num">${s.n.toLocaleString()}</td>
      <td class="num">${f(s.hz, 2)}</td><td class="num">${f(s.mdt, 4)}</td><td class="num">${f(s.maxGap, 2)}</td><td>${fmtT(s.t[0])}</td><td>${fmtT(s.t[s.n - 1])}</td></tr>`).join('') +
    `<tr><td colspan="9" class="muted">공통 시간축: ${S.grid.hz} Hz, ${S.grid.N.toLocaleString()}점, ${fmtT(S.grid.t[0])} ~ ${fmtT(S.grid.t[S.grid.N - 1])}</td></tr>`;
}

function recompute() { computeEvents(); computeModes(); showTab(curTab); }

/* ---------- 탭 ---------- */
let curTab = 'map';
function showTab(t) {
  curTab = t;
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.tab === t);
  for (const s of $$('section.tab')) s.classList.toggle('on', s.id === 'tab-' + t);
  if (!S.grid) return;
  if (t === 'ts') { renderTsControls(); renderTs(); }
  if (t === 'trk') renderTrack();
  if (t === 'evt') { const v = $('#evtSel').value; renderEvtSelect(); if (v && $(`#evtSel option[value="${v}"]`)) $('#evtSel').value = v; renderEvt(); }
  if (t === 'mode') renderModes();
  if (t === 'info') renderInfo();
}

/* ---------- 내보내기 ---------- */
function download(name, text, type = 'text/csv') {
  const blob = new Blob([type === 'text/csv' ? '﻿' + text : text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const base = () => (S.files[0]?.name || 'data').replace(/\.[^.]+$/, '');
const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function exportGrid() {
  const g = S.grid, keys = Object.keys(g.v);
  const lines = [['time_abs_s', 'time_elapsed_s', 'phase', ...keys.map(k => S.sig[k].label + (S.sig[k].unit ? `[${S.sig[k].unit}]` : ''))].map(csvCell).join(',')];
  for (let i = 0; i < g.N; i++) lines.push([g.t[i].toFixed(4), (g.t[i] - S.t0).toFixed(4), PHASES[S.ev.ph[i]][0], ...keys.map(k => isFinite(g.v[k][i]) ? +g.v[k][i].toFixed(7) : '')].join(','));
  download(`${base()}_공통시간축_${g.hz}Hz.csv`, lines.join('\n'));
}
function exportEvents() {
  const head = ['구분', '번호', '지점', '시각', '경과(s)', '위도', '경도', 'GS(km/h)', 'EAS(km/h)', 'RA(m)', 'MSL(m)', '시단거리(m)', '중심선편차(m 우+)', '조종방식', '활주시간(s)', '활주거리GS(m)', '활주거리직선(m)', '공중구간거리GS(m)', '강하율(m/s)', '바운스(회)'];
  const lines = [head.join(',')];
  const pt = (ty, e, nm, p, extra = []) => { if (p) lines.push([ty, e.k, nm, fmtT(p.t), f(p.t - S.t0, 3), f(p.lat, 7), f(p.lon, 7), f(p.gs, 2), f(p.eas, 2), f(p.radalt, 2), f(p.alt_msl, 2), f(p.along, 1), f(p.cross, 2), modeName(p.mode), ...extra].map(csvCell).join(',')); };
  const RN = { brake: '활주시작(브레이크해제)', mode: '활주시작(자동이륙진입)', gs: '활주시작(GS기준)' };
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
  download(`${base()}_이착륙.csv`, lines.join('\n'));
}
function exportModes() {
  const M = S.modes, g = S.grid;
  const lines = ['[조종방식별 요약]', ['기록값', '이름', '사용시간(s)', '전체%', '비행중%', '구간수', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(',')];
  for (const v of M.values) { const s = M.stat[v]; lines.push([v, modeName(v), f(s.tot, 2), f(100 * s.tot / M.allTot, 2), M.airTot ? f(100 * s.air / M.airTot, 2) : '', s.n, ...s.pc.map(x => f(x, 2))].map(csvCell).join(',')); }
  lines.push('', '[구간 목록]', ['No', '기록값', '이름', '시작', '끝', '시작경과(s)', '끝경과(s)', '지속(s)', ...PHASES.map(p => p[1] + '(s)')].map(csvCell).join(','));
  M.segs.forEach((sg, k) => lines.push([k + 1, sg.val, modeName(sg.val), fmtT(g.t[sg.s]), fmtT(g.t[sg.e] + g.dt), f(g.t[sg.s] - S.t0, 2), f(g.t[sg.e] + g.dt - S.t0, 2), f(sg.dur, 2), ...sg.pc.map(c => f(c * g.dt, 2))].map(csvCell).join(',')));
  download(`${base()}_조종방식.csv`, lines.join('\n'));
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
  // 샘플용 활주로: 활주 시작 40 m 뒤 ~ 2400 m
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
  $('#btnApply').disabled = !S.files.length;
  for (const b of $$('#tabs button')) b.disabled = b.dataset.tab !== 'map';
  for (const id of ['#btnExpGrid', '#btnExpEv', '#btnExpMode']) $(id).disabled = true;
  showTab('map');
  msg(note || '파일별 기본 시간 열과 항목별 열을 확인하고 "열 지정 적용 & 분석"을 누르세요.', 'ok');
}
function resetMapping() { S.map = {}; S.tmap = {}; S.extras = []; }
function addFile(name, text) {
  const saved = loadLS('fta.mapping', {});
  const F = { name, text, headers: [], rows: [], timeCache: {}, tcol: '', toff: 0 };
  parseFile(F);
  const old = S.files.findIndex(x => x.name === name);
  if (old >= 0) S.files[old] = F; else S.files.push(F);
  // 시간 열 · 보정값 기억
  F.tcol = (saved.ftime || []).find(h => F.headers.includes(h)) || '';
  F.toff = F.tcol && saved.foff && isFinite(saved.foff[F.tcol]) ? saved.foff[F.tcol] : 0;
}
async function loadFiles(list) {
  list = Array.from(list || []).filter(Boolean);
  if (!list.length) return;
  msg('읽는 중…');
  S.cfg.enc = $('#enc').value; saveLS('fta.cfg', S.cfg);
  for (const fl of list) addFile(fl.name, new TextDecoder(S.cfg.enc).decode(await fl.arrayBuffer()));
  filesChanged();
}
function init() {
  cfgToUI();
  $('#file').addEventListener('change', e => { loadFiles(e.target.files); e.target.value = ''; });
  $('#enc').addEventListener('change', () => { S.cfg.enc = $('#enc').value; saveLS('fta.cfg', S.cfg); msg('인코딩은 이후에 여는 파일부터 적용됩니다. 깨진 파일은 다시 여세요.', 'ok'); });
  document.body.addEventListener('dragover', e => e.preventDefault());
  document.body.addEventListener('drop', e => { e.preventDefault(); loadFiles(e.dataTransfer.files); });
  $('#btnClear').addEventListener('click', () => { S.files = []; resetMapping(); filesChanged('파일을 모두 뺐습니다.'); });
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
  $('#mapTable').addEventListener('change', e => {
    const k = e.target.dataset.map; if (k === undefined) return;
    S.map[k] = e.target.value; setAutoTmap(k);
    $(`[data-tmap="${k}"]`).innerHTML = tmapOptions(k);
  });
  $('#previewSel').addEventListener('change', renderPreview);
  $('#btnSample').addEventListener('click', () => {
    const smp = makeSample();
    S.files = []; resetMapping();
    addFile('sample_fcc.csv', smp.fcc);
    addFile('sample_gps.csv', smp.gps);
    S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
    if (!rwyGeom()) Object.assign(S.cfg, smp.rwy);
    if (S.cfg.atoMode === '') S.cfg.atoMode = '2';
    saveLS('fta.cfg', S.cfg); cfgToUI();
    filesChanged('샘플 2개 파일(비행제어 50 Hz + GPS 5 Hz, GPS 시각이라 -18 s 보정)을 불러왔습니다. 샘플용 활주로 좌표와 자동이륙 방식(2)도 넣었습니다 — 실제 자료에서는 바꿔 주세요.');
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
  $('#tab-ts').addEventListener('change', e => { if (e.target.matches('input')) renderTs(); });
  $('#tsAll').addEventListener('click', () => { for (const x of $$('[data-tsm]')) x.checked = true; renderTs(); });
  $('#tab-trk').addEventListener('change', renderTrack);
  $('#evtSel').addEventListener('change', renderEvt);
  $('#modeTable').addEventListener('change', e => {
    if (e.target.dataset.ato !== undefined) {
      S.cfg.atoMode = e.target.dataset.ato; saveLS('fta.cfg', S.cfg); cfgToUI(); recompute();
      msg(`자동이륙 방식을 "${modeName(+S.cfg.atoMode)}"(으)로 지정했습니다. 이륙 판정을 다시 계산했습니다.`, 'ok'); return;
    }
    const v = e.target.dataset.mname; if (v === undefined) return;
    if (e.target.value.trim()) S.modeNames[v] = e.target.value.trim(); else delete S.modeNames[v];
    saveLS('fta.modeNames', S.modeNames); renderModes();
  });
  $('#modeSegs').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-seg]'); if (!tr) return;
    const sg = S.modes.segs[+tr.dataset.seg], g = S.grid, pad = Math.max(5, sg.dur * 0.1);
    S.tsRange = [g.t[sg.s] - pad, g.t[sg.e] + pad];
    showTab('ts');
  });
  $('#btnExpGrid').addEventListener('click', exportGrid);
  $('#btnExpEv').addEventListener('click', exportEvents);
  $('#btnExpMode').addEventListener('click', exportModes);
  $('#btnSaveMap').addEventListener('click', () => { if (S.files.length) readMapping(); cfgFromUI();
    download('분석설정.json', JSON.stringify({ mapping: loadLS('fta.mapping', {}), cfg: S.cfg, modeNames: S.modeNames }, null, 2), 'application/json'); });
  $('#btnLoadMap').addEventListener('click', () => $('#mapFile').click());
  $('#mapFile').addEventListener('change', async e => {
    const fl = e.target.files[0]; if (!fl) return;
    try {
      const j = JSON.parse(await fl.text());
      if (j.mapping) saveLS('fta.mapping', j.mapping);
      if (j.cfg) { S.cfg = Object.assign({}, DEF_CFG, j.cfg); saveLS('fta.cfg', S.cfg); cfgToUI(); }
      if (j.modeNames) { S.modeNames = j.modeNames; saveLS('fta.modeNames', S.modeNames); }
      if (S.files.length) { S.files.forEach(parseFile); resetMapping(); for (const F of S.files) F.tcol = ''; guessMapping(); renderMapping(); }
      msg('설정 파일을 불러왔습니다.', 'ok');
    } catch (er) { msg('설정 파일 오류: ' + er.message, 'err'); }
    e.target.value = '';
  });
}
init();
