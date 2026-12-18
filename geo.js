// @ts-check
'use strict';
/* ---------- 지도 바탕 · 활주로 · 비행 공역 ----------
 * 바탕 지도: (1) 지도 타일 서버(기본 Esri 위성영상, 폐쇄망이면 내부 지도 서버 주소)에서 지금 범위를 받아 한 장의 그림으로 만들고
 *            (2) 그 그림을 "지도 파일(.json)"로 저장해 인터넷 없는 PC 에서 씀, (3) 직접 가진 위성사진·지도 그림(PNG/JPG + 범위, 월드 파일, KML GroundOverlay)
 * 그림은 경위도 등간격(가로=경도, 세로=위도)으로 다시 투영해 평면 경로 그래프 바탕(layout.images)에 깐다.
 * 공역: 다각형(좌표 목록 — 도분초·10진수) 또는 원(중심·반경), 하한·상한 고도. KML·GeoJSON 가져오기. 비행 중 공역을 벗어났는지 점검. */

const GEO = { imgs: [], busy: false };
const TILE_PRESETS = [
  ['Esri 위성영상 (World Imagery)', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Esri, Maxar, Earthstar Geographics, and the GIS User Community', 19],
  ['Esri 지형도 (World Topo)', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', 'Esri, HERE, Garmin, USGS, NGA', 18],
];
const AS_COLORS = ['#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#30d158', '#ffd60a'];

/* ---------- 좌표 글 읽기 (도분초 · 10진수) ---------- */
function parseAngle(s, isLon) {
  s = String(s).trim();
  if (!s) return NaN;
  let sign = 1;
  // 반구: 앞이나 끝의 대문자 N S E W 만 (소문자 s 는 '초'로 씀: 37d30m15s)
  let m = s.match(/^([NSEW])\s*/);
  if (m) { if (m[1] === 'S' || m[1] === 'W') sign = -1; s = s.slice(m[0].length); }
  else if ((m = s.match(/\s*([NSEW])$/))) { if (m[1] === 'S' || m[1] === 'W') sign = -1; s = s.slice(0, s.length - m[0].length); }
  if (/^-/.test(s)) sign = -sign;
  s = s.replace(/^[-+]\s*/, '');
  const marked = /[°'"′″:]|deg|min|sec|\dd|\dm|\ds/i.test(s);
  const body = s.replace(/deg|min|sec|[dms°'"′″:]/gi, ' ').trim();
  if (!body || /[^\d.\s]/.test(body)) return NaN;
  const nums = body.split(/\s+/);
  if (nums.length > 3 || nums.some(x => !/^\d+(\.\d+)?$/.test(x))) return NaN;
  let d, mn = 0, sc = 0;
  if (nums.length === 1 && !marked && /^\d{6,7}(\.\d+)?$/.test(nums[0])) {          // 373015 / 1270510(.5): (D)DDMMSS
    const t = nums[0], dl = isLon && t.split('.')[0].length === 7 ? 3 : 2;
    d = +t.slice(0, dl); mn = +t.slice(dl, dl + 2); sc = +t.slice(dl + 2);
  } else if (nums.length === 1 && !marked && m && /^\d{4,5}(\.\d+)?$/.test(nums[0])) {   // 3730N: DDMM(.mm)
    const t = nums[0], dl = isLon && t.split('.')[0].length === 5 ? 3 : 2;
    d = +t.slice(0, dl); mn = +t.slice(dl);
  } else { d = +nums[0]; mn = nums[1] ? +nums[1] : 0; sc = nums[2] ? +nums[2] : 0; if (nums.length > 1 && !Number.isInteger(d)) return NaN; }
  if (mn >= 60 || sc >= 60) return NaN;                                   // 분·초는 60 미만
  const v = d + mn / 60 + sc / 3600;
  if (v > (isLon ? 180 : 90)) return NaN;
  return sign * v;
}
/* 한 줄 → [위도, 경도] (못 읽거나 범위 밖이면 null) */
function parseCoordLine(line) {
  let s = String(line).trim().replace(/[，]/g, ',').replace(/북위\s*/g, 'N').replace(/남위\s*/g, 'S').replace(/동경\s*/g, 'E').replace(/서경\s*/g, 'W');
  if (!s || /^[#/]/.test(s)) return null;
  if (/^-?\d+,\d+\s+-?\d+,\d+$/.test(s)) s = s.replace(/(\d),(\d)/g, '$1.$2');            // 37,5012 127,0321 (쉼표 소수점)
  const ok = (la, lo) => isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
  // 반구 글자(대문자)로 나눔: "37°30'15"N 127°05'10"E", "N37 30 15 E127 05 10", "373015N1270510E"
  let m = s.match(/^(.*?[NS])\s*[,;/ ]?\s*(.*?[EW])$/) || s.match(/^([NS].*?)\s*[,;/ ]?\s*([EW].*)$/);
  if (m) return ok(parseAngle(m[1], false), parseAngle(m[2], true));
  m = s.match(/^(.*?[EW])\s*[,;/ ]?\s*(.*?[NS])$/) || s.match(/^([EW].*?)\s*[,;/ ]?\s*([NS].*)$/);
  if (m) return ok(parseAngle(m[2], false), parseAngle(m[1], true));
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 6 && parts.every(x => /^\d+(\.\d+)?$/.test(x))) return ok(parseAngle(parts.slice(0, 3).join(' '), false), parseAngle(parts.slice(3).join(' '), true));   // 37 30 15 127 05 10
  if (parts.length === 4 && parts.every(x => /^\d+(\.\d+)?$/.test(x))) return ok(parseAngle(parts.slice(0, 2).join(' '), false), parseAngle(parts.slice(2).join(' '), true));   // 37 30.25 127 05.17
  if (parts.length < 2 || parts.length > 3) return null;
  let a = parseAngle(parts[0], true), b = parseAngle(parts[1], true);
  if (!isFinite(a) || !isFinite(b)) return null;
  // 세 값(경도,위도,고도)은 KML·GeoJSON 순서. 두 값은 위도,경도 — 단 첫 값이 90 을 넘으면 경도로 봄
  if (parts.length === 3 || (Math.abs(a) > 90 && Math.abs(b) <= 90)) [a, b] = [b, a];
  return ok(a, b);
}
function parseCoords(text) { return String(text || '').split(/\r?\n/).map(parseCoordLine).filter(Boolean); }

/* ---------- 공역 도형 ---------- */
const M_PER_DEG = 111320;
const AS_UNIT = { ft: 0.3048, m: 1 };
const RAD_UNIT = { NM: 1852, km: 1000, m: 1 };
function cleanAirspace(a) {
  if (!a || typeof a !== 'object') return null;
  const num = v => v === '' || v === null || v === undefined || !isFinite(+v) ? '' : +v, kind = ['poly', 'circle', 'line'].includes(a.kind) ? a.kind : 'poly';
  const pt = p => Array.isArray(p) && isFinite(+p[0]) && isFinite(+p[1]) ? [+p[0], +p[1]] : null;
  return { name: String(a.name ?? '').slice(0, 100), kind, pts: (Array.isArray(a.pts) ? a.pts : []).map(pt).filter(Boolean), c: pt(a.c) || undefined, r: num(a.r),
    ru: ['NM', 'km', 'm'].includes(a.ru) ? a.ru : 'NM', floor: num(a.floor), ceil: num(a.ceil), unit: a.unit === 'm' ? 'm' : 'ft', check: !!a.check && kind !== 'line', on: a.on !== false,
    color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color : undefined };
}
function cleanImg(m) {
  if (!m || typeof m !== 'object' || !/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(String(m.src || ''))) return null;
  const b = ['n', 's', 'e', 'w'].map(k => +m[k]); if (!b.every(isFinite) || b[0] <= b[1] || b[2] <= b[3]) return null;
  return { id: String(m.id || 'm' + Date.now() + Math.random()).slice(0, 40), name: String(m.name ?? '지도').slice(0, 100), src: m.src, n: b[0], s: b[1], e: b[2], w: b[3],
    attr: String(m.attr ?? '').slice(0, 200), on: m.on !== false, z: isFinite(+m.z) ? +m.z : undefined, px: Array.isArray(m.px) ? m.px.slice(0, 2).map(x => +x || 0) : undefined, made: m.made ? String(m.made).slice(0, 40) : undefined };
}
function airspaces() { return (S.cfg.airspaces || []).map(cleanAirspace).filter(a => a && a.on !== false); }
/* 공역 → 닫힌 다각형 [[위도, 경도], …] */
function asPolygon(a) {
  if (a.kind === 'circle') {
    const [la, lo] = a.c || [], r = (+a.r || 0) * (RAD_UNIT[a.ru] || 1852);
    if (!isFinite(la) || !isFinite(lo) || !(r > 0)) return [];
    const k = Math.max(0.01, Math.cos(la * Math.PI / 180)), out = [];
    for (let i = 0; i <= 96; i++) { const q = i / 96 * 2 * Math.PI; out.push([Math.max(-90, Math.min(90, la + r * Math.cos(q) / M_PER_DEG)), lo + r * Math.sin(q) / (M_PER_DEG * k)]); }
    return out;
  }
  const p = (a.pts || []).filter(x => isFinite(x[0]) && isFinite(x[1])).map(x => x.slice());
  for (let i = 1; i < p.length; i++) p[i][1] += 360 * Math.round((p[i - 1][1] - p[i][1]) / 360);      // 경도 ±180 넘는 다각형을 이어서
  if (p.length < 3 || a.kind === 'line') return p;
  const f0 = p[0], l0 = p[p.length - 1];
  return f0[0] === l0[0] && f0[1] === l0[1] ? p : [...p, f0];
}
const asLimits = a => ({ lo: a.floor === '' || a.floor === undefined || a.floor === null ? NaN : +a.floor * (AS_UNIT[a.unit] || 0.3048), hi: a.ceil === '' || a.ceil === undefined || a.ceil === null ? NaN : +a.ceil * (AS_UNIT[a.unit] || 0.3048) });
function asColor(a, i) { return a.color || AS_COLORS[i % AS_COLORS.length]; }
function hexA(c, al) { const m = /^#?([0-9a-f]{6})$/i.exec(c); if (!m) return c; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${al})`; }

/* 점이 다각형 안? (작은 영역: 경위도 그대로) */
function inPoly(la, lo, P) {
  lo += 360 * Math.round((P[0][1] - lo) / 360);
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [yi, xi] = P[i], [yj, xj] = P[j];
    if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/* 다각형 경계까지 최단 거리 (m) */
function distToPoly(la, lo, P) {
  lo += 360 * Math.round((P[0][1] - lo) / 360);
  const k = Math.cos(la * Math.PI / 180) * M_PER_DEG;
  let best = Infinity;
  for (let i = 1; i < P.length; i++) {
    const ax = (P[i - 1][1] - lo) * k, ay = (P[i - 1][0] - la) * M_PER_DEG, bx = (P[i][1] - lo) * k, by = (P[i][0] - la) * M_PER_DEG;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/* ---------- 그래프에 올릴 것 ---------- */
/* 활주로: 실제 폭의 띠 + 가운데 선 + 시단 이름 */
function rwyPolyTraces() {
  const out = [];
  for (const G of shownRunways()) {
    const w = rwyWidthOf(G, S.cfg);         // v0.64: 활주로마다 폭
    const k = Math.cos(G.la1 * Math.PI / 180);
    const ex = (G.lo2 - G.lo1) * k * M_PER_DEG, ny = (G.la2 - G.la1) * M_PER_DEG, L = Math.hypot(ex, ny) || 1;
    const px = -ny / L * w / 2, py = ex / L * w / 2;                 // 폭 방향 (m)
    const dLo = px / (k * M_PER_DEG), dLa = py / M_PER_DEG;
    out.push({ type: 'scatter', mode: 'lines', name: '활주로 ' + G.label, x: [G.lo1 + dLo, G.lo2 + dLo, G.lo2 - dLo, G.lo1 - dLo, G.lo1 + dLo], y: [G.la1 + dLa, G.la2 + dLa, G.la2 - dLa, G.la1 - dLa, G.la1 + dLa],
      fill: 'toself', fillcolor: G.est ? 'rgba(120,124,130,0.35)' : 'rgba(120,124,130,0.55)', line: { color: G.est ? '#8e8e93' : 'rgba(255,255,255,0.95)', width: LINE_W.ref, dash: G.est ? 'dash' : 'solid' }, hoverinfo: 'text',
      hovertext: G.est ? `활주로 ${G.label} · 이착륙 활주 경로로 추정 · ${f(G.len, 0)} m × ${w} m (자료 탭에서 실제 좌표를 등록하면 그것을 씀)` : `활주로 ${G.label} · ${f(G.len, 0)} m × ${w} m`, showlegend: false, meta: { geo: 1 } });
    out.push({ type: 'scatter', mode: 'lines', name: '활주로 중심선', x: [G.lo1, G.lo2], y: [G.la1, G.la2],      // v0.27: 경로 그림에 글씨 없음 — 시단 번호는 마우스를 올리면
      hovertext: [`활주로 ${esc(G.label)} 시단 ${esc(G.n1)}`, `활주로 ${esc(G.label)} 시단 ${esc(G.n2)}`], hoverinfo: 'text', line: { color: 'rgba(255,255,255,0.9)', width: LINE_W.aux, dash: 'dash' }, showlegend: false, meta: { geo: 1 } });
  }
  return out;
}
function airspaceTraces() {
  return airspaces().map((a, i) => {
    const P = asPolygon(a); if (P.length < (a.kind === 'line' ? 2 : 3)) return null;
    const c = asColor(a, i), L = asLimits(a);
    const lim = isFinite(L.lo) || isFinite(L.hi) ? ` · ${isFinite(L.lo) ? a.floor : '?'}~${isFinite(L.hi) ? a.ceil : '?'} ${a.unit || 'ft'}` : '';
    return { type: 'scatter', mode: 'lines', name: a.name || `공역 ${i + 1}`, x: P.map(p => p[1]), y: P.map(p => p[0]), fill: a.kind === 'line' ? 'none' : 'toself', fillcolor: hexA(c, 0.10),
      line: { color: c, width: LINE_W.data, dash: a.check ? 'solid' : 'dash' }, hoverinfo: 'text', hoveron: 'points+fills', hovertext: `${a.name || '공역'}${lim}`, showlegend: true, legendgroup: 'airspace', meta: { geo: 1 } };
  }).filter(Boolean);
}
/* 0.84.3 지도 처음 범위 한 규칙 (§35 안 A): 전체 궤적(fitGeoRange) · 이착륙 위치도(evtTrackPlot) 가 같이 씀. 전역 S 를 읽지 않음 (Node 단위 시험).
 * lat · lon: 위도 · 경도 배열, a~b 를 step 간격으로. rwys: 넣을 후보 활주로 (runwaysOf 모양: la1 lo1 la2 lo2).
 * o.nearM: 경로 네모에서 이 거리(m) 안에 끝이 있는 활주로만 (없으면 모두), o.frac: 반폭 = 폭 × frac, o.minHalfM: 반폭 최소(m).
 * 돌려줌: { x: [경도 두 끝], y: [위도 두 끝] } 또는 점이 없으면 null */
function geoRangeOn(lat, lon, a, b, rwys, o) {
  o = o || {};
  const st = Math.max(1, o.step || 1), near = o.nearM == null ? Infinity : o.nearM, frac = o.frac || 0.54, minH = o.minHalfM || 400;
  const lo = [], la = [];
  for (let i = a; i <= b; i += st) if (isFinite(lat[i]) && isFinite(lon[i])) { lo.push(lon[i]); la.push(lat[i]); }
  if (!lo.length) return null;
  const ky = 111320, kx = ky * Math.cos(la[0] * Math.PI / 180), mm = A => A.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [Infinity, -Infinity]);
  let [x0, x1] = mm(lo), [y0, y1] = mm(la);
  for (const R of rwys || []) {
    const d = (p, q) => Math.max(0, (x0 - q) * kx, (q - x1) * kx, (y0 - p) * ky, (p - y1) * ky);
    if (Math.min(d(R.la1, R.lo1), d(R.la2, R.lo2)) < near) { x0 = Math.min(x0, R.lo1, R.lo2); x1 = Math.max(x1, R.lo1, R.lo2); y0 = Math.min(y0, R.la1, R.la2); y1 = Math.max(y1, R.la1, R.la2); }
  }
  const pad = (u, v, k) => { const m = (u + v) / 2, h = Math.max((v - u) * frac, minH / k); return [m - h, m + h]; };
  return { x: pad(x0, x1, kx), y: pad(y0, y1, ky) };
}
/* 0.84.3 (§34 안 6): 받아 둔 지도 중 보이는 범위와 겹치는 것 (범위를 모르면 모두) */
function mapsInRange(imgs, xr, yr) {
  if (!xr || !yr) return imgs;
  return imgs.filter(m => m.w < Math.max(...xr) && m.e > Math.min(...xr) && m.s < Math.max(...yr) && m.n > Math.min(...yr));
}
/* 평면 경로 그래프용: 공역 → 활주로 순 (경로보다 아래) */
function rwyTraces() { return [...airspaceTraces(), ...rwyPolyTraces()]; }
// 0.94.16: 지도 출처는 40자 안팎에서 줄을 바꿈 (가로세로 비 고정으로 좁아진 지도 칸에서 눈금 글자와 겹치지 않게)
function mapAttrText(attr) {
  const words = ('지도 © ' + attr.join(' · ')).split(' '), lines = [''];
  for (const w of words) { const L = lines[lines.length - 1]; if (L && (L + ' ' + w).length > 40) lines.push(w); else lines[lines.length - 1] = L ? L + ' ' + w : w; }
  return lines.map(esc).join('<br>');
}
/* 바탕 지도 그림 (layout.images) — 좁은 것(해상도 높은 것)이 위 */
function mapImages(lay) {
  if (S.cfg.mapBg === 'off' || !GEO.imgs.length) return lay;
  const imgs = mapsInRange(GEO.imgs.filter(m => m.on !== false), lay.xaxis && lay.xaxis.range, lay.yaxis && lay.yaxis.range).sort((a, b) => (b.e - b.w) - (a.e - a.w));
  if (!imgs.length) return lay;      // 0.84.3: 비행 범위와 겹치는 지도가 없으면 바탕 · 어두운 배경 없음 (§34 안 6)
  lay.images = (lay.images || []).concat(imgs.map(m => ({ source: m.src, xref: 'x', yref: 'y', x: m.w, y: m.n, sizex: m.e - m.w, sizey: m.n - m.s, sizing: 'stretch',
    layer: 'below', opacity: +S.cfg.mapOpacity || 1, xanchor: 'left', yanchor: 'top' })));
  const attr = [...new Set(imgs.map(m => m.attr).filter(Boolean))];
  if (attr.length) (lay.annotations = lay.annotations || []).push({ name: 'mapAttr', xref: 'x domain', yref: 'y domain', x: 1, y: 0, xanchor: 'right', yanchor: 'bottom', showarrow: false,      // 0.94.16: 가로세로 비 고정으로 줄어든 지도 칸 구석 (종이 구석이면 눈금 글자와 겹침)
    text: mapAttrText(attr), font: { size: FIG_FONT.small, color: '#fff' }, bgcolor: 'rgba(0,0,0,0.45)', borderpad: 2 });
  lay.plot_bgcolor = '#20242a';
  if (lay.xaxis) lay.xaxis.showgrid = false; if (lay.yaxis) lay.yaxis.showgrid = false;
  return lay;
}
/* 3D: 공역 하한·상한 고리 */
function airspace3d(altLo) {
  const out = [];
  airspaces().forEach((a, i) => {
    const P = asPolygon(a), L = asLimits(a); if (P.length < 3) return;
    const c = asColor(a, i);
    for (const [z, nm] of /** @type {[number, string][]} */ ([[L.lo, '하한'], [L.hi, '상한']])) if (isFinite(z)) out.push({ type: 'scatter3d', mode: 'lines', name: `${a.name || '공역'} ${nm}`, x: P.map(p => p[1]), y: P.map(p => p[0]), z: P.map(() => z),
      line: { color: c, width: LINE_W.emph, dash: nm === '상한' ? 'solid' : 'dash' }, hoverinfo: 'name', showlegend: false });
    if (isFinite(L.hi)) for (let j = 0; j < P.length - 1; j += Math.max(1, Math.floor(P.length / 12))) out.push({ type: 'scatter3d', mode: 'lines', x: [P[j][1], P[j][1]], y: [P[j][0], P[j][0]],
      z: [isFinite(L.lo) ? L.lo : altLo, L.hi], line: { color: hexA(c, 0.5), width: LINE_W.ref }, hoverinfo: 'skip', showlegend: false });
  });
  return out;
}

/* ---------- 공역 이탈 점검 (비행 중: 위상이 지상이 아닐 때) ---------- */
function airspaceCheck() {
  const g = S.grid, V = g && g.v, out = [];
  if (!g || !V.lat || !V.lon || !S.ev) return out;
  const altK = V.alt_msl ? 'alt_msl' : V.alt_wgs ? 'alt_wgs' : null, ALT = altK ? V[altK] : null;
  const ground = new Set([PH.taxi, PH.to_roll, PH.ld_roll]);
  airspaces().filter(a => a.check && a.kind !== 'line').forEach(a => {
    const P = asPolygon(a); if (P.length < 4) return;
    const circ = a.kind === 'circle' ? (+a.r) * (RAD_UNIT[a.ru] || 1852) : 0;
    const L = asLimits(a);
    let nOut = 0, nAir = 0, firstOut = NaN, maxLat = 0, maxLatT = NaN, maxUp = 0, maxUpT = NaN, maxDn = 0, maxDnT = NaN, segs = 0, prev = false;
    for (let i = 0; i < g.N; i++) {
      if (ground.has(S.ev.ph[i])) { prev = false; continue; }
      const la = V.lat[i], lo = V.lon[i]; if (!isFinite(la) || !isFinite(lo)) continue;
      nAir++;
      let bad = false;
      if (circ) { const d = hav(la, lo, a.c[0], a.c[1]) - circ; if (d > 0) { bad = true; if (d > maxLat) { maxLat = d; maxLatT = g.t[i]; } } }
      else if (!inPoly(la, lo, P)) { bad = true; const d = distToPoly(la, lo, P); if (d > maxLat) { maxLat = d; maxLatT = g.t[i]; } }
      if (ALT && isFinite(ALT[i])) {
        if (isFinite(L.hi) && ALT[i] > L.hi) { bad = true; if (ALT[i] - L.hi > maxUp) { maxUp = ALT[i] - L.hi; maxUpT = g.t[i]; } }
        if (isFinite(L.lo) && ALT[i] < L.lo) { bad = true; if (L.lo - ALT[i] > maxDn) { maxDn = L.lo - ALT[i]; maxDnT = g.t[i]; } }
      }
      if (bad) { nOut++; if (!isFinite(firstOut)) firstOut = g.t[i]; if (!prev) segs++; }
      prev = bad;
    }
    out.push({ a, nAir, tOut: nOut * g.dt, segs, firstOut, maxLat, maxLatT, maxUp, maxUpT, maxDn, maxDnT, alt: altK });
  });
  return out;
}

function fromKML(doc) {
  const out = [];
  for (const pm of doc.getElementsByTagName('Placemark')) {
    const nm = ((pm.getElementsByTagName('name')[0] || {}).textContent || '').trim();
    const polys = [...pm.getElementsByTagName('Polygon'), ...pm.getElementsByTagName('LineString')];
    for (const pg of polys) {
      const isLine = pg.tagName === 'LineString';
      const c = (pg.getElementsByTagName('outerBoundaryIs')[0] || pg).getElementsByTagName('coordinates')[0]; if (!c) continue;
      const pts = c.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1])).map(p => [p[1], p[0]]);
      if (pts.length >= (isLine ? 2 : 3)) out.push({ name: nm, kind: isLine ? 'line' : 'poly', pts, check: !isLine });
    }
  }
  return out;
}
function fromGeoJSON(d) {
  const feats = d.type === 'FeatureCollection' ? d.features : d.type === 'Feature' ? [d] : [{ geometry: d, properties: {} }];
  const out = [];
  for (const ft of feats) {
    const gm = ft.geometry || {}, p = ft.properties || {};
    const rings = gm.type === 'Polygon' ? [gm.coordinates[0]] : gm.type === 'MultiPolygon' ? gm.coordinates.map(c => c[0]) : gm.type === 'LineString' ? [gm.coordinates] : [];
    for (const r of rings) out.push({ name: p.name || p.NAME || p.ident || '', kind: 'poly', pts: r.map(c => [c[1], c[0]]), check: true,
      floor: p.floor ?? p.lower ?? '', ceil: p.ceiling ?? p.ceil ?? p.upper ?? '', unit: p.unit || 'ft' });
  }
  return out;
}
function addAirspaces(list) {
  const add = [];
  for (const a0 of list) { const a = cleanAirspace(a0); if (a && ((a.pts.length >= (a.kind === 'line' ? 2 : 3)) || (a.kind === 'circle' && a.c && +a.r > 0))) add.push(a); }
  cfgPut('airspaces', (S.cfg.airspaces || []).map(cleanAirspace).filter(Boolean).concat(add));
  return add.length;
}

/* 바탕 지도 받기 · 지도 그림 · 공역 파일 가져오기 · 비행경로 탭 왼쪽 카드(화면)는 geo-ui.js (0.90.9, 기술 부채 §37 항목 8) */
