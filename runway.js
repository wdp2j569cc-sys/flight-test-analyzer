// @ts-check
'use strict';
/* ==================== 활주로 (0.84.2, core.js 에서 떼어 냄, docs/architecture-review.md §35 안 B) ====================
 * 활주로 모양 · 내장 비행장(논산 11L · 포천) · 목록 파일 · 이벤트 위치에서 활주로 고르기 · 시단 기준 좌표. 함수 이름은 그대로. */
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
/* 추정 활주로 기억 (0.94.6): 분석 결과 S.ev 에 칸을 더하지 않고 여기 WeakMap 에 (S.ev 주인은 ingest.js) */
const EST_RWY = new WeakMap();
function estRunwaysDrop() { if (S.ev) EST_RWY.delete(S.ev); }
function estRunways() {
  const ev = S.ev, V = S.grid && S.grid.v; if (!ev || !V || !V.lat || !V.lon) return [];
  if (EST_RWY.has(ev)) return EST_RWY.get(ev);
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
  EST_RWY.set(ev, out); return out;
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
/* 0.85.1 (사용자: 논산 이륙 그림이 반대쪽 시단 기준 · 편차 3519 m): 이륙 시작 후보(브레이크 풀림 · 자동이륙 방식)는 활주로 위일 때만.
 *  활주로 위 = 중심선 ± (폭 / 2 + 30 m), 시단 앞뒤 200 m 안. 위치를 모르면 위로 봄. 이륙 방향은 이륙 직전 TO_DIR_SEC 초 움직임으로 */
const RWY_ON = { cross: 30, end: 200 }, TO_DIR_SEC = 10;
function onRunwayOn(G, lat, lon, cfg) {
  if (!G || !isFinite(lat) || !isFinite(lon)) return true;
  const p = rwyPos(G, lat, lon, 1);
  return Math.abs(p.cross) <= rwyWidthOf(G, cfg) / 2 + RWY_ON.cross && p.along >= -RWY_ON.end && p.along <= G.len + RWY_ON.end;
}
function toDirFrom(grid, R, L) { return Math.max(R, L - Math.round(TO_DIR_SEC / grid.dt)); }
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

