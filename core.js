'use strict';
/* ==================== 기초 계산 (v0.53, app.js 에서 떼어 냄) ====================
 * 화면(DOM)을 건드리지 않는 기초 함수: 글자 · 숫자 · 시각 읽기와 표시, 거리(위경도 · GS 적분), 활주로 좌표, 원본 신호 보간.
 * 다른 파일은 이 파일 함수만 기대고 app.js 화면 함수에는 기대지 않게 하는 것이 목표 (docs/architecture-review.md 안 A).
 * 전역 상태 S (app.js) 는 부를 때만 읽음 — 이 파일은 맨 먼저 읽히고, 읽힐 때 다른 파일을 부르지 않는다.
 * v0.54 (안 B): 자료를 인자로 받는 판(…On · …In · sampleAt)을 두고, 예전 이름은 S 를 넘기는 껍데기.
 *   자료 묶음 D = { grid, sig, cfg, st } (dataOf() 가 지금 S 에서 만듦) — 이것만 받는 함수는 브라우저 없이 Node 에서 시험된다 (tests/unit). */
/* 지금 분석 자료 묶음 (판정 · 탐지 함수에 넘김) */
function dataOf() { return { grid: S.grid, sig: S.sig, cfg: S.cfg, st: S.ev ? S.ev.st : null, at: sigAt }; }
/* D 에서 신호 key 의 t 시각 값. D.at (지금 화면 자료 = sigAt, 위치 보강 포함) 이 있으면 그것, 없으면 원본 보간 */
function atOn(D, key, t) { return D.at ? D.at(key, t) : sampleAt(D.sig[key], t, D.cfg, D.grid); }

/* ---------- 글자 · 숫자 표시 ---------- */
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function f(v, d = 1) { return (v === null || v === undefined || !isFinite(v)) ? '-' : Number(v).toFixed(d); }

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
  const ev = parseFloat(r.elev), wd = parseFloat(r.width);
  return { la1, lo1, la2, lo2, en, len, u, hdg, n1, n2, elev: isFinite(ev) ? ev : NaN, width: wd > 0 && wd < 1000 ? wd : NaN, label: r.name ? `${r.name} ${n1}/${n2}` : `${n1}/${n2}` };
}
/* 활주로 폭 (v0.64, 사용자 요청): 활주로마다 넣은 폭, 비우면 설정 rwyWidth (기본 45 m) */
function rwyWidthOf(G, cfg) { return G && G.width > 0 ? G.width : Math.max(1, +(cfg && cfg.rwyWidth) || 45); }
function runwaysOf(cfg) { return (cfg.runways || []).map(rwyGeomOf).filter(Boolean); }
/* 활주로 목록 파일 (v0.61, 사용자 요청: 시험 비행장 활주로를 파일로 넣기). 비행장 좌표는 코드에 넣지 않고 파일 → 설정(localStorage · 프로필)에만.
 * CSV: 머리줄 name,lat1,lon1,lat2,lon2,n1,n2,elev (순서 · 대소문자 상관없음, lat1 · lon1 · lat2 · lon2 는 꼭), '#' 로 시작하는 줄은 메모.
 * JSON: 배열 · { runways: [...] } · 프로필({ cfg: { runways } }). 좌표가 범위 밖이거나 두 끝이 10 m 안이면 그 줄은 뺌(bad). */
const RWY_KEYS = ['name', 'lat1', 'lon1', 'lat2', 'lon2', 'n1', 'n2', 'elev', 'width'];      // width = 활주로 폭 m (v0.64, 비우면 설정 rwyWidth)
function runwaysFromText(text) {
  const t = String(text ?? '').replace(/^\uFEFF/, '').trim(); let rows = [];
  if (/^[[{]/.test(t)) {
    let j; try { j = JSON.parse(t); } catch (x) { return { list: [], bad: 0, err: 'JSON 형식이 아닙니다' }; }
    rows = Array.isArray(j) ? j : j && Array.isArray(j.runways) ? j.runways : j && j.cfg && Array.isArray(j.cfg.runways) ? j.cfg.runways : [];
  } else {
    const split = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if ((ch === ',' || ch === '\t' || ch === ';') && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
    const lines = t.split(/\r?\n/).filter(l => l.trim() && !/^\s*#/.test(l));
    if (!lines.length) return { list: [], bad: 0, err: '활주로 줄이 없습니다' };
    const head = split(lines[0]).map(h => h.toLowerCase()), idx = RWY_KEYS.map(k => head.indexOf(k));
    if ([1, 2, 3, 4].some(i => idx[i] < 0)) return { list: [], bad: 0, err: '머리줄에 lat1 · lon1 · lat2 · lon2 열이 없습니다' };
    rows = lines.slice(1).map(l => { const c = split(l); return Object.fromEntries(RWY_KEYS.map((k, i) => [k, idx[i] >= 0 ? c[idx[i]] ?? '' : ''])); });
  }
  const list = []; let bad = 0;
  for (const r of rows.slice(0, 200)) {
    if (!r || typeof r !== 'object') { bad++; continue; }
    const o = Object.fromEntries(RWY_KEYS.map(k => [k, String(r[k] ?? '').trim()])), la = [+o.lat1, +o.lat2], lo = [+o.lon1, +o.lon2];
    if (o.lat1 === '' || o.lon1 === '' || o.lat2 === '' || o.lon2 === '' || !la.every(x => Math.abs(x) <= 90) || !lo.every(x => Math.abs(x) <= 180) || !rwyGeomOf(o)) { bad++; continue; }
    list.push(o);
  }
  return { list, bad, err: list.length || bad ? '' : '활주로 줄이 없습니다' };
}
/* 시험 비행장 활주로 (v0.62, 사용자 요청 — 회사 PC 는 DRM 때문에 활주로 파일을 못 읽어 HTML 안에 넣음). 설정 > 활주로 '논산 · 포천 활주로 넣기' 단추.
 * 출처: OurAirports 공개 자료 (2026-12-08). 좌표는 소수 넷째 자리(약 ±10 m) — 중심선 편차 · 남은 활주로 판정 전에 측량값으로 고칠 것.
 * 좌표로 잰 길이(공표): 포천 04/22 1082 m (1109 m), 논산 11L/29R 1199 m (1200 m). 0.84.1: 논산 11R/29L(475 m)은 쓰지 않아 뺌. elev(중앙점 WGS84 고도)는 공개 자료에 없어 비움(자료로 추정). */
const RWY_PRESET = [
  { name: '포천 G-217', lat1: '37.8625', lon1: '127.1710', lat2: '37.8705', lon2: '127.1780', n1: '04', n2: '22', elev: '', width: '' },
  { name: '논산 G-536', lat1: '36.2707', lon1: '127.1070', lat2: '36.2682', lon2: '127.1200', n1: '11L', n2: '29R', elev: '', width: '' },
];
/* 0.84.1 (사용자: 논산은 긴 활주로 11L 만 씀): 내장에서 뺀 활주로. 예전에 단추로 넣어 저장된 것은 설정을 불러올 때(migrateCfg) · 단추를 누를 때 지움.
 * 이름 · 방향 이름 · 두 끝 좌표가 모두 같은 것만 (사용자가 고친 것은 그대로) */
const RWY_RETIRED = [{ name: '논산 G-536', lat1: '36.2693', lon1: '127.1080', lat2: '36.2679', lon2: '127.1130', n1: '11R', n2: '29L' }];
function dropRetiredRunways(list) {
  const k = r => ['name', 'n1', 'n2', 'lat1', 'lon1', 'lat2', 'lon2'].map(x => String(r && r[x] != null ? r[x] : '').trim()).join('|'), bad = new Set(RWY_RETIRED.map(k));
  const out = (list || []).filter(r => !bad.has(k(r)));
  return { list: out, removed: (list || []).length - out.length };
}
function mergeRunways(cur, add) {          // 같은 이름 · 방향 이름(또는 같은 두 끝 좌표)이면 바꿈, 아니면 뒤에 붙임 (최대 50개)
  const key = r => `${String(r.name || '').trim().toLowerCase()}|${String(r.n1 || '').trim().toLowerCase()}|${String(r.n2 || '').trim().toLowerCase()}`;
  const pos = r => [r.lat1, r.lon1, r.lat2, r.lon2].map(Number).join(',');
  const list = (cur || []).map(r => Object.assign({}, r)); let added = 0, replaced = 0;
  for (const r of add || []) {
    const i = list.findIndex(x => key(x) === key(r) || pos(x) === pos(r));
    if (i >= 0) { list[i] = Object.assign({}, r); replaced++; } else if (list.length < 50) { list.push(Object.assign({}, r)); added++; }
  }
  return { list, added, replaced };
}
function runwaysToCsv(rs) {
  const q = v => { const x = String(v ?? ''); return /[",;\t\n]/.test(x) ? `"${x.replace(/"/g, '')}"` : x; };
  return '# 활주로 목록 (비행시험 분석기 설정 > 활주로). 위경도 = WGS-84 도 (1번 끝 → 2번 끝), n1 = 1→2 방향 이름, elev = 중앙점 WGS84 고도(m), width = 활주로 폭(m), 빈칸 = 자동\n'
    + RWY_KEYS.join(',') + '\n' + (rs || []).map(r => RWY_KEYS.map(k => q(r[k])).join(',')).join('\n') + '\n';
}
function allRunways() { return runwaysOf(S.cfg); }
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
function pickRunwayIn(rws, lat, lon) {
  let best = null, bx = 300;
  for (const G of rws) {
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
function rwyDirOn(grid, G, i0, i1) {
  const { lat, lon } = grid.v;
  if (!G || !lat || !lon || i0 < 0 || i1 < 0) return 1;
  const N = grid.N, w = Math.round(10 / grid.dt);
  const near = (i, d) => { for (let k = 0; k <= w; k++) { const j = i + d * k; if (j >= 0 && j < N && isFinite(lat[j]) && isFinite(lon[j])) return j; } return -1; };
  if (i1 <= i0) i1 = Math.min(N - 1, i0 + Math.round(3 / grid.dt));
  const p = near(i0, -1) >= 0 ? near(i0, -1) : near(i0, 1), q = near(i1, 1) >= 0 ? near(i1, 1) : near(i1, -1);
  if (p < 0 || q < 0 || p === q) return 1;
  const a = rwyPos(G, lat[p], lon[p], 1).along, b = rwyPos(G, lat[q], lon[q], 1).along;
  return isFinite(a) && isFinite(b) && b < a ? -1 : 1;
}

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
  if (isNaN(d)) return '';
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
