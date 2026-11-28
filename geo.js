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
  let sign = /[SW]|남위|서경/i.test(s) || /^-/.test(s) ? -1 : 1;
  const body = s.replace(/[NSEW]|북위|남위|동경|서경/gi, ' ').replace(/^[-+]/, '').trim();
  const nums = body.match(/\d+(?:\.\d+)?/g);
  if (!nums) return NaN;
  let v;
  if (nums.length === 1 && /^\d{6,7}(\.\d+)?$/.test(nums[0]) && !/[°.]/.test(body.replace(/\.\d+$/, ''))) {      // 373015 / 1270510(.5): (D)DDMMSS
    const t = nums[0], dl = isLon ? (t.split('.')[0].length === 7 ? 3 : 2) : 2;
    v = +t.slice(0, dl) + +t.slice(dl, dl + 2) / 60 + +t.slice(dl + 2) / 3600;
  } else if (nums.length === 1 && /^\d{4,5}(\.\d+)?$/.test(nums[0]) && /[NSEW]/i.test(s)) {                  // 3730N: DDMM
    const t = nums[0], dl = isLon ? (t.split('.')[0].length === 5 ? 3 : 2) : 2;
    v = +t.slice(0, dl) + +t.slice(dl) / 60;
  } else v = +nums[0] + (nums[1] ? +nums[1] / 60 : 0) + (nums[2] ? +nums[2] / 3600 : 0);
  return sign * v;
}
/* 한 줄 → [위도, 경도] */
function parseCoordLine(line) {
  const s = line.trim().replace(/[，]/g, ',').replace(/북위/g, 'N').replace(/남위/g, 'S').replace(/동경/g, 'E').replace(/서경/g, 'W');
  if (!s || /^[#/]/.test(s)) return null;
  // 반구 글자가 있으면 그것으로 나눔: "37°30'15"N 127°05'10"E", "N37 30 15 E127 05 10", "373015N1270510E"
  let m = s.match(/^(.*?[NS])\s*[,;/ ]?\s*(.*?[EW])\s*$/i) || s.match(/^([NS].*?)\s*[,;/ ]?\s*([EW].*)$/i);
  if (m) {
    const la = parseAngle(m[1], false), lo = parseAngle(m[2], true);
    return isFinite(la) && isFinite(lo) ? [la, lo] : null;
  }
  m = s.match(/^(.*?[EW])\s*[,;/ ]?\s*(.*?[NS])\s*$/i);
  if (m) { const lo = parseAngle(m[1], true), la = parseAngle(m[2], false); return isFinite(la) && isFinite(lo) ? [la, lo] : null; }
  // 10진수 두 개 (쉼표·띄어쓰기). 첫 값이 90을 넘으면 경도,위도 순으로 봄 (KML 순서)
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  if (parts.length < 2) return null;
  let a = parseAngle(parts[0], false), b = parseAngle(parts[1], true);
  if (!isFinite(a) || !isFinite(b)) return null;
  if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
  return [a, b];
}
function parseCoords(text) { return String(text || '').split(/\r?\n/).map(parseCoordLine).filter(Boolean); }

/* ---------- 공역 도형 ---------- */
const M_PER_DEG = 111320;
const AS_UNIT = { ft: 0.3048, m: 1 };
const RAD_UNIT = { NM: 1852, km: 1000, m: 1 };
function airspaces() { return (S.cfg.airspaces || []).filter(a => a && a.on !== false); }
/* 공역 → 닫힌 다각형 [[위도, 경도], …] */
function asPolygon(a) {
  if (a.kind === 'circle') {
    const [la, lo] = a.c || [], r = (+a.r || 0) * (RAD_UNIT[a.ru] || 1852);
    if (!isFinite(la) || !isFinite(lo) || !(r > 0)) return [];
    const k = Math.cos(la * Math.PI / 180), out = [];
    for (let i = 0; i <= 96; i++) { const q = i / 96 * 2 * Math.PI; out.push([la + r * Math.cos(q) / M_PER_DEG, lo + r * Math.sin(q) / (M_PER_DEG * k)]); }
    return out;
  }
  const p = (a.pts || []).filter(x => isFinite(x[0]) && isFinite(x[1]));
  if (p.length < 3) return p;
  const f0 = p[0], l0 = p[p.length - 1];
  return f0[0] === l0[0] && f0[1] === l0[1] ? p : [...p, f0];
}
const asLimits = a => ({ lo: a.floor === '' || a.floor === undefined || a.floor === null ? NaN : +a.floor * (AS_UNIT[a.unit] || 0.3048), hi: a.ceil === '' || a.ceil === undefined || a.ceil === null ? NaN : +a.ceil * (AS_UNIT[a.unit] || 0.3048) });
function asColor(a, i) { return a.color || AS_COLORS[i % AS_COLORS.length]; }
function hexA(c, al) { const m = /^#?([0-9a-f]{6})$/i.exec(c); if (!m) return c; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${al})`; }

/* 점이 다각형 안? (작은 영역: 경위도 그대로) */
function inPoly(la, lo, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [yi, xi] = P[i], [yj, xj] = P[j];
    if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/* 다각형 경계까지 최단 거리 (m) */
function distToPoly(la, lo, P) {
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
  const w = Math.max(1, +S.cfg.rwyWidth || 45), out = [];
  for (const G of allRunways()) {
    const k = Math.cos(G.la1 * Math.PI / 180);
    const ex = (G.lo2 - G.lo1) * k * M_PER_DEG, ny = (G.la2 - G.la1) * M_PER_DEG, L = Math.hypot(ex, ny) || 1;
    const px = -ny / L * w / 2, py = ex / L * w / 2;                 // 폭 방향 (m)
    const dLo = px / (k * M_PER_DEG), dLa = py / M_PER_DEG;
    out.push({ type: 'scatter', mode: 'lines', name: '활주로 ' + G.label, x: [G.lo1 + dLo, G.lo2 + dLo, G.lo2 - dLo, G.lo1 - dLo, G.lo1 + dLo], y: [G.la1 + dLa, G.la2 + dLa, G.la2 - dLa, G.la1 - dLa, G.la1 + dLa],
      fill: 'toself', fillcolor: 'rgba(120,124,130,0.55)', line: { color: 'rgba(255,255,255,0.95)', width: 1.2 }, hoverinfo: 'text', hovertext: `활주로 ${G.label} · ${f(G.len, 0)} m × ${w} m`, showlegend: false, meta: { geo: 1 } });
    out.push({ type: 'scatter', mode: 'lines+text', name: '활주로 중심선', x: [G.lo1, G.lo2], y: [G.la1, G.la2], text: [G.n1, G.n2], textposition: ['bottom center', 'top center'],
      textfont: { size: 13, color: FG() }, line: { color: 'rgba(255,255,255,0.9)', width: 1, dash: 'dash' }, hoverinfo: 'skip', showlegend: false, meta: { geo: 1 } });
  }
  return out;
}
function airspaceTraces() {
  return airspaces().map((a, i) => {
    const P = asPolygon(a); if (P.length < 3) return null;
    const c = asColor(a, i), L = asLimits(a);
    const lim = isFinite(L.lo) || isFinite(L.hi) ? ` · ${isFinite(L.lo) ? a.floor : '?'}~${isFinite(L.hi) ? a.ceil : '?'} ${a.unit || 'ft'}` : '';
    return { type: 'scatter', mode: 'lines', name: a.name || `공역 ${i + 1}`, x: P.map(p => p[1]), y: P.map(p => p[0]), fill: 'toself', fillcolor: hexA(c, 0.10),
      line: { color: c, width: 2, dash: a.check ? 'solid' : 'dash' }, hoverinfo: 'text', hoveron: 'points+fills', hovertext: `${a.name || '공역'}${lim}`, showlegend: true, legendgroup: 'airspace', meta: { geo: 1 } };
  }).filter(Boolean);
}
/* 평면 경로 그래프용: 공역 → 활주로 순 (경로보다 아래) */
function rwyTraces() { return [...airspaceTraces(), ...rwyPolyTraces()]; }
/* 바탕 지도 그림 (layout.images) — 좁은 것(해상도 높은 것)이 위 */
function mapImages(lay) {
  if (S.cfg.mapBg === 'off' || !GEO.imgs.length) return lay;
  const imgs = GEO.imgs.filter(m => m.on !== false).sort((a, b) => (b.e - b.w) - (a.e - a.w));
  lay.images = (lay.images || []).concat(imgs.map(m => ({ source: m.src, xref: 'x', yref: 'y', x: m.w, y: m.n, sizex: m.e - m.w, sizey: m.n - m.s, sizing: 'stretch',
    layer: 'below', opacity: +S.cfg.mapOpacity || 1, xanchor: 'left', yanchor: 'top' })));
  const attr = [...new Set(imgs.map(m => m.attr).filter(Boolean))];
  if (attr.length) (lay.annotations = lay.annotations || []).push({ xref: 'paper', yref: 'paper', x: 1, y: 0, xanchor: 'right', yanchor: 'bottom', showarrow: false,
    text: '지도 © ' + esc(attr.join(' · ')), font: { size: 9, color: '#fff' }, bgcolor: 'rgba(0,0,0,0.45)', borderpad: 2 });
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
    for (const [z, nm] of [[L.lo, '하한'], [L.hi, '상한']]) if (isFinite(z)) out.push({ type: 'scatter3d', mode: 'lines', name: `${a.name || '공역'} ${nm}`, x: P.map(p => p[1]), y: P.map(p => p[0]), z: P.map(() => z),
      line: { color: c, width: 3, dash: nm === '상한' ? 'solid' : 'dash' }, hoverinfo: 'name', showlegend: false });
    if (isFinite(L.hi)) for (let j = 0; j < P.length - 1; j += Math.max(1, Math.floor(P.length / 12))) out.push({ type: 'scatter3d', mode: 'lines', x: [P[j][1], P[j][1]], y: [P[j][0], P[j][0]],
      z: [isFinite(L.lo) ? L.lo : altLo, L.hi], line: { color: hexA(c, 0.5), width: 1.5 }, hoverinfo: 'skip', showlegend: false });
  });
  return out;
}

/* ---------- 공역 이탈 점검 (비행 중: 위상이 지상이 아닐 때) ---------- */
function airspaceCheck() {
  const g = S.grid, V = g && g.v, out = [];
  if (!g || !V.lat || !V.lon || !S.ev) return out;
  const altK = V.alt_msl ? 'alt_msl' : V.alt_wgs ? 'alt_wgs' : null, ALT = altK ? V[altK] : null;
  const ground = new Set([PH.taxi, PH.to_roll, PH.ld_roll]);
  airspaces().filter(a => a.check).forEach(a => {
    const P = asPolygon(a); if (P.length < 4) return;
    const L = asLimits(a);
    let nOut = 0, nAir = 0, firstOut = NaN, maxLat = 0, maxLatT = NaN, maxUp = 0, maxUpT = NaN, maxDn = 0, maxDnT = NaN, segs = 0, prev = false;
    for (let i = 0; i < g.N; i++) {
      if (ground.has(S.ev.ph[i])) { prev = false; continue; }
      const la = V.lat[i], lo = V.lon[i]; if (!isFinite(la) || !isFinite(lo)) continue;
      nAir++;
      let bad = false;
      if (!inPoly(la, lo, P)) { bad = true; const d = distToPoly(la, lo, P); if (d > maxLat) { maxLat = d; maxLatT = g.t[i]; } }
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

/* ---------- 바탕 지도: 타일 받아 한 장으로 ---------- */
const lon2px = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
const lat2px = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 256 * 2 ** z; };
function loadImg(src) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('불러오지 못함: ' + src)); im.src = src; });
}
/* 범위 [서, 동, 남, 북] 를 타일로 받아 경위도 등간격 그림으로 (가로 최대 maxW 픽셀) */
async function fetchTiles(b, url, maxZ = 19, maxW = 3000, onProg) {
  let z = maxZ;
  while (z > 1 && (lon2px(b.e, z) - lon2px(b.w, z) > maxW || ((Math.floor(lon2px(b.e, z) / 256) - Math.floor(lon2px(b.w, z) / 256) + 1) * (Math.floor(lat2px(b.s, z) / 256) - Math.floor(lat2px(b.n, z) / 256) + 1)) > 400)) z--;
  const x0 = Math.floor(lon2px(b.w, z) / 256), x1 = Math.floor(lon2px(b.e, z) / 256), y0 = Math.floor(lat2px(b.n, z) / 256), y1 = Math.floor(lat2px(b.s, z) / 256);
  const mosaic = document.createElement('canvas'); mosaic.width = (x1 - x0 + 1) * 256; mosaic.height = (y1 - y0 + 1) * 256;
  const mc = mosaic.getContext('2d');
  const jobs = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
  let done = 0, fail = 0, lastErr = '';
  const worker = async () => {
    while (jobs.length) {
      const [x, y] = jobs.shift();
      const src = url.replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{-y}', 2 ** z - 1 - y);
      try { const im = await loadImg(src); mc.drawImage(im, (x - x0) * 256, (y - y0) * 256); } catch (e) { fail++; lastErr = e.message; }
      done++; if (onProg) onProg(done, done + jobs.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (fail === done) throw new Error(`지도 타일을 하나도 받지 못했습니다(${lastErr}). 인터넷이 안 되는 PC 라면 인터넷 되는 PC 에서 지도를 받아 "지도 파일로 저장" 후 가져오세요.`);
  // 메르카토르 → 경위도 등간격 (줄마다 옮겨 그림)
  const W = Math.round(lon2px(b.e, z) - lon2px(b.w, z)), latc = (b.n + b.s) / 2;
  const H = Math.max(2, Math.round(W * (b.n - b.s) / ((b.e - b.w) * Math.cos(latc * Math.PI / 180))));
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const oc = out.getContext('2d'), sx = lon2px(b.w, z) - x0 * 256;
  for (let r = 0; r < H; r++) {
    const la = b.n - (r + 0.5) / H * (b.n - b.s), sy = lat2px(la, z) - y0 * 256;
    oc.drawImage(mosaic, sx, Math.max(0, Math.floor(sy)), W, 1, 0, r, W, 1);
  }
  let src;
  try { src = out.toDataURL('image/jpeg', 0.88); } catch (e) { throw new Error('지도 서버가 그림 복사를 허용하지 않습니다(CORS). 다른 지도 주소를 쓰세요.'); }
  return { src, w: b.w, e: b.e, s: b.s, n: b.n, z, px: [W, H], fail, tiles: done };
}
/* 지금 평면 경로 그래프에 보이는 범위(없으면 비행 전체) */
function currentBounds(div) {
  const L = div && div._fullLayout;
  if (L && L.xaxis && L.yaxis) { const [w, e] = L.xaxis.range, [s, n] = L.yaxis.range; if ([w, e, s, n].every(isFinite)) return { w: Math.min(w, e), e: Math.max(w, e), s: Math.min(s, n), n: Math.max(s, n) }; }
  const V = S.grid && S.grid.v; if (!V || !V.lat) return null;
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (let i = 0; i < S.grid.N; i += 5) { const a = V.lat[i], o = V.lon[i]; if (isFinite(a) && isFinite(o)) { s = Math.min(s, a); n = Math.max(n, a); w = Math.min(w, o); e = Math.max(e, o); } }
  const p = Math.max(n - s, e - w) * 0.1 + 0.002;
  return { w: w - p, e: e + p, s: s - p, n: n + p };
}
async function geoFetchMap(div) {
  if (GEO.busy) return;
  const b = currentBounds(div); if (!b) { msg('위경도가 있는 분석 결과가 필요합니다.', 'err'); return; }
  const pr = TILE_PRESETS.find(p => p[1] === S.cfg.tileUrl) || [null, S.cfg.tileUrl, S.cfg.tileAttr || '', 19];
  if (!/\{z\}/.test(pr[1]) || !/\{x\}/.test(pr[1])) { msg('지도 주소에 {z} {x} {y} 가 있어야 합니다.', 'err'); return; }
  GEO.busy = true;
  try {
    const m = await fetchTiles(b, pr[1], pr[3] || 19, 3000, (d, t) => msg(`지도 받는 중… ${d}/${t} 조각`));
    m.name = `${(pr[0] || '지도').split(' (')[0]} z${m.z} ${b.s.toFixed(3)},${b.w.toFixed(3)}`; m.attr = pr[2] || S.cfg.tileAttr || ''; m.made = new Date().toISOString(); m.id = 'm' + Date.now();
    GEO.imgs.push(m); await geoSaveImgs(); S.cfg.mapBg = 'on'; saveLS('fta.cfg', S.cfg);
    msg(`지도를 받았습니다: ${m.px[0]}×${m.px[1]} 픽셀, 확대 단계 ${m.z}${m.fail ? `, 받지 못한 조각 ${m.fail}개` : ''}. "지도 파일로 저장"하면 인터넷 없는 PC 에서도 씁니다.`, 'ok');
    geoRefresh();
  } catch (e) { msg(e.message, 'err'); }
  finally { GEO.busy = false; }
}

/* ---------- 지도 그림·공역 파일 가져오기 ---------- */
const readAsDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function imgSize(src) { return new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res([0, 0]); im.src = src; }); }
async function geoImport(fileList) {
  const files = [...fileList], byName = Object.fromEntries(files.map(f => [f.name.toLowerCase(), f]));
  const notes = [];
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (/\.json$/.test(n) || /\.geojson$/.test(n)) {
        const d = JSON.parse(await f.text());
        if (d.type === 'flight-test-map' && Array.isArray(d.images)) { for (const m of d.images) { m.id = m.id || 'm' + Date.now() + Math.random(); GEO.imgs.push(m); } if (d.airspaces) addAirspaces(d.airspaces); notes.push(`지도 파일 ${f.name}: 그림 ${d.images.length}장`); }
        else if (d.type === 'FeatureCollection' || d.type === 'Feature' || d.type === 'Polygon') { const k = addAirspaces(fromGeoJSON(d)); notes.push(`${f.name}: 공역 ${k}개`); }
        else throw new Error('알 수 없는 JSON');
      } else if (/\.kml$/.test(n)) {
        const doc = new DOMParser().parseFromString(await f.text(), 'text/xml');
        const k = addAirspaces(fromKML(doc));
        for (const go of doc.getElementsByTagName('GroundOverlay')) {
          const href = (go.getElementsByTagName('href')[0] || {}).textContent || '', box = go.getElementsByTagName('LatLonBox')[0];
          const imf = byName[href.split(/[\\/]/).pop().toLowerCase()];
          if (!box || !imf) { notes.push(`GroundOverlay ${href}: 그림 파일을 같이 고르세요`); continue; }
          const v = t => +((box.getElementsByTagName(t)[0] || {}).textContent);
          if (v('rotation')) notes.push('GroundOverlay 회전은 무시합니다');
          GEO.imgs.push({ id: 'm' + Date.now(), name: imf.name, src: await readAsDataURL(imf), n: v('north'), s: v('south'), e: v('east'), w: v('west'), attr: '' });
          notes.push(`지도 그림 ${imf.name}`);
        }
        if (k) notes.push(`${f.name}: 공역 ${k}개`);
      } else if (/\.(csv|txt)$/.test(n)) {
        const pts = parseCoords(await f.text());
        if (pts.length >= 3) { addAirspaces([{ name: f.name.replace(/\.[^.]+$/, ''), kind: 'poly', pts, check: true }]); notes.push(`${f.name}: 공역 1개 (${pts.length}점)`); }
      } else if (/\.(png|jpe?g|webp|gif)$/.test(n)) {
        if (files.some(g => /\.kml$/i.test(g.name))) continue;            // KML 과 같이 고른 그림은 위에서 처리
        const base = n.replace(/\.[^.]+$/, ''), wf = files.find(g => new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.(pgw|jgw|pngw|jpgw|wld|tfw)$', 'i').test(g.name));
        const src = await readAsDataURL(f), [W, H] = await imgSize(src);
        let b = null;
        if (wf) {                                                           // 월드 파일 (경위도 단위일 때)
          const v = (await wf.text()).trim().split(/\s+/).map(Number);
          if (v.length >= 6 && Math.abs(v[4]) <= 180 && Math.abs(v[5]) <= 90) { const w = v[4] - v[0] / 2, n2 = v[5] - v[3] / 2; b = { w, n: n2, e: w + v[0] * W, s: n2 + v[3] * H }; }
          else notes.push(`${wf.name}: 경위도(도) 단위가 아닌 월드 파일은 쓰지 못합니다`);
        }
        if (!b) {
          const t = prompt(`${f.name} 의 범위를 넣으세요: 북 남 서 동 (도, 띄어쓰기)\n예) 37.92 37.80 127.10 127.26`, '');
          const v = (t || '').trim().split(/[\s,]+/).map(Number);
          if (v.length !== 4 || !v.every(isFinite)) { notes.push(`${f.name}: 범위를 넣지 않아 건너뜀`); continue; }
          b = { n: Math.max(v[0], v[1]), s: Math.min(v[0], v[1]), w: Math.min(v[2], v[3]), e: Math.max(v[2], v[3]) };
        }
        GEO.imgs.push(Object.assign({ id: 'm' + Date.now(), name: f.name, src, attr: '' }, b)); notes.push(`지도 그림 ${f.name}`);
      }
    } catch (e) { notes.push(`${f.name}: ${e.message}`); }
  }
  await geoSaveImgs(); saveLS('fta.cfg', S.cfg);
  msg(notes.length ? notes.join(' · ') : '가져온 것이 없습니다.', notes.length ? 'ok' : 'err');
  geoRefresh();
}
function fromKML(doc) {
  const out = [];
  for (const pm of doc.getElementsByTagName('Placemark')) {
    const nm = ((pm.getElementsByTagName('name')[0] || {}).textContent || '').trim();
    const polys = [...pm.getElementsByTagName('Polygon'), ...pm.getElementsByTagName('LineString')];
    for (const pg of polys) {
      const c = (pg.getElementsByTagName('outerBoundaryIs')[0] || pg).getElementsByTagName('coordinates')[0]; if (!c) continue;
      const pts = c.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1])).map(p => [p[1], p[0]]);
      if (pts.length >= 3) out.push({ name: nm, kind: 'poly', pts, check: true });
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
      floor: p.floor ?? p.lower ?? '', ceil: p.ceiling ?? p.upper ?? '', unit: p.unit || 'ft' });
  }
  return out;
}
function addAirspaces(list) {
  S.cfg.airspaces = S.cfg.airspaces || [];
  let k = 0;
  for (const a of list) if (a && ((a.pts && a.pts.length >= 3) || a.kind === 'circle')) { S.cfg.airspaces.push(Object.assign({ unit: 'ft', floor: '', ceil: '', on: true }, a)); k++; }
  return k;
}
function geoExportMap() {
  if (!GEO.imgs.length && !(S.cfg.airspaces || []).length) { msg('저장할 지도·공역이 없습니다.', 'err'); return; }
  download('flight_map.json', JSON.stringify({ type: 'flight-test-map', ver: 1, made: new Date().toISOString(), images: GEO.imgs, airspaces: S.cfg.airspaces || [] }), 'application/json');
}
async function geoSaveImgs() { if (typeof idbPut === 'function') await idbPut('mapimgs', GEO.imgs); }
async function geoRestore() { if (typeof idbGet === 'function') { const v = await idbGet('mapimgs'); if (Array.isArray(v)) GEO.imgs = v; } renderGeoUI(); }

/* ---------- 화면 (비행경로 탭 왼쪽 카드) ---------- */
function geoRefresh() {
  renderGeoUI();
  if (!S.grid) return;
  if (curTab === 'trk') renderTrack();
  if (curTab === 'ov') renderOverview();
  if (curTab === 'evt') renderEvt();
  if (S.ev) { computeQuality(); if (curTab === 'info') renderQuality(); }
}
function renderGeoUI() {
  const el = $('#geoBox'); if (!el) return;
  const c = S.cfg, A = c.airspaces || [];
  const urlOpts = TILE_PRESETS.map(p => `<option value="${esc(p[1])}"${c.tileUrl === p[1] ? ' selected' : ''}>${esc(p[0])}</option>`).join('') + `<option value=""${TILE_PRESETS.some(p => p[1] === c.tileUrl) ? '' : ' selected'}>직접 입력 (내부 지도 서버)</option>`;
  el.innerHTML = `
    <h2>바탕 지도</h2>
    <label class="chk"><input type="checkbox" id="geoBgOn"${c.mapBg !== 'off' ? ' checked' : ''}> 지도 그림 깔기</label>
    <label class="chk">진하기 <input type="range" id="geoOpa" min="0.2" max="1" step="0.05" value="${+c.mapOpacity || 1}" style="width:110px;vertical-align:middle"></label>
    <div class="geoimgs">${GEO.imgs.length ? GEO.imgs.map((m, i) => `<div class="gi"><label><input type="checkbox" data-gimg="${i}"${m.on !== false ? ' checked' : ''}> ${esc(m.name || '지도')}</label> <span class="hint">${m.px ? m.px.join('×') : ''}</span> <button class="lnk" data-gdel="${i}" title="지우기">✕</button></div>`).join('') : '<div class="hint">지도 그림 없음</div>'}</div>
    <label class="chk" style="margin-top:4px">지도 주소 <select id="geoUrlSel" style="width:100%">${urlOpts}</select></label>
    <input type="text" id="geoUrl" value="${esc(c.tileUrl || '')}" placeholder="https://서버/{z}/{x}/{y}.png" style="width:100%;${TILE_PRESETS.some(p => p[1] === c.tileUrl) ? 'display:none' : ''}">
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:5px">
      <button class="btn sub" id="geoFetch" title="평면 경로 그래프에 지금 보이는 범위를 지도 서버에서 받아 한 장으로 만듭니다(인터넷 또는 내부 지도 서버 필요)">보이는 범위 지도 받기</button>
      <label class="btn sub" title="지도 파일(.json), 위성사진(PNG/JPG + 범위 또는 월드 파일 .pgw/.jgw), KML(GroundOverlay·공역), GeoJSON·CSV(공역)">가져오기<input type="file" id="geoFile" multiple hidden accept=".json,.geojson,.kml,.png,.jpg,.jpeg,.webp,.pgw,.jgw,.pngw,.jpgw,.wld,.csv,.txt"></label>
      <button class="btn sub" id="geoSave" title="받은 지도 그림과 공역을 한 파일로 — 인터넷이 안 되는 PC 에서 가져오기">지도 파일로 저장</button>
    </div>
    <p class="hint">폐쇄망 PC: 인터넷 되는 PC 에서 "지도 받기 → 지도 파일로 저장" 후 그 파일을 가져오세요. 지도 그림은 이 PC 에 저장되어 다음에도 씁니다.</p>
    <h2 style="margin-top:8px">활주로</h2>
    <label class="chk">폭 <input type="number" id="geoRwyW" value="${+c.rwyWidth || 45}" min="5" step="1" style="width:64px"> m <span class="hint">(위치는 자료 탭 분석 설정)</span></label>
    <h2 style="margin-top:8px">비행 공역 <button class="lnk" id="asAdd" style="float:right">＋ 추가</button></h2>
    ${A.length ? A.map((a, i) => `<div class="asrow" style="border-left:4px solid ${asColor(a, i)}">
      <label><input type="checkbox" data-ason="${i}"${a.on !== false ? ' checked' : ''}> <b>${esc(a.name || `공역 ${i + 1}`)}</b></label>
      <span class="hint">${a.kind === 'circle' ? `원 ${a.r} ${a.ru || 'NM'}` : `${(a.pts || []).length}점`}${a.floor !== '' || a.ceil !== '' ? ` · ${a.floor === '' ? '-' : a.floor}~${a.ceil === '' ? '-' : a.ceil} ${a.unit || 'ft'}` : ''}${a.check ? ' · 이탈 점검' : ''}</span>
      <span style="float:right"><button class="lnk" data-asedit="${i}">편집</button> <button class="lnk" data-asdel="${i}">✕</button></span></div>`).join('') : '<div class="hint">공역 없음 — ＋ 추가 또는 KML·GeoJSON 가져오기</div>'}
    <div id="asEd"></div>
    <div id="asCheck"></div>`;
  renderAsEditor(); renderAsCheck();
}
function renderAsEditor() {
  const el = $('#asEd'); if (!el) return;
  const i = GEO.editing; if (i === undefined || i === null) { el.innerHTML = ''; return; }
  const a = (S.cfg.airspaces || [])[i] || { name: '', kind: 'poly', pts: [], unit: 'ft', floor: '', ceil: '', check: true, ru: 'NM' };
  const ptsText = a.kind === 'circle' ? (a.c ? `${a.c[0]}, ${a.c[1]}` : '') : (a.pts || []).map(p => `${+p[0].toFixed(6)}, ${+p[1].toFixed(6)}`).join('\n');
  el.innerHTML = `<div class="rwy">
    <label class="chk">이름 <input type="text" id="asName" value="${esc(a.name || '')}" style="width:150px"></label>
    <label class="chk">모양 <select id="asKind"><option value="poly"${a.kind !== 'circle' ? ' selected' : ''}>다각형 (꼭짓점 목록)</option><option value="circle"${a.kind === 'circle' ? ' selected' : ''}>원 (중심 + 반경)</option></select></label>
    <label class="chk">하한 <input type="number" id="asFloor" value="${esc(a.floor ?? '')}" style="width:70px"> 상한 <input type="number" id="asCeil" value="${esc(a.ceil ?? '')}" style="width:70px">
      <select id="asUnit"><option${a.unit !== 'm' ? ' selected' : ''}>ft</option><option${a.unit === 'm' ? ' selected' : ''}>m</option></select> <span class="hint">해발</span></label>
    <label class="chk" id="asRadBox" style="${a.kind === 'circle' ? '' : 'display:none'}">반경 <input type="number" id="asR" value="${esc(a.r ?? '')}" step="0.1" style="width:70px">
      <select id="asRu">${['NM', 'km', 'm'].map(u => `<option${(a.ru || 'NM') === u ? ' selected' : ''}>${u}</option>`).join('')}</select></label>
    <div class="hint">${a.kind === 'circle' ? '중심 좌표 한 줄' : '꼭짓점 좌표 한 줄에 하나'} — 37.5012, 127.0321 / 37°30'15"N 127°05'10"E / 373015N 1270510E / N37 30 15 E127 05 10</div>
    <textarea id="asPts" rows="6" style="width:100%;font-family:monospace;font-size:11.5px">${esc(ptsText)}</textarea>
    <label class="chk"><input type="checkbox" id="asCheckOn"${a.check ? ' checked' : ''}> 시험 공역 — 벗어나면 품질 점검에 표시</label>
    <button class="btn" id="asOk">저장</button> <button class="btn sub" id="asCancel">닫기</button> <span id="asErr" class="hint"></span></div>`;
}
function renderAsCheck() {
  const el = $('#asCheck'); if (!el) return;
  const R = S.grid ? airspaceCheck() : [];
  el.innerHTML = R.length ? `<h2 style="margin-top:8px">공역 이탈 점검 <span class="hint">(비행 중)</span></h2><table class="cur">${R.map(r => `<tr><td><b>${esc(r.a.name || '공역')}</b></td><td>${r.tOut ? `<span style="color:var(--bad)">벗어남 ${f(r.tOut, 1)} s (${r.segs}번)</span><br>처음 ${fmtT(r.firstOut)}${r.maxLat ? `<br>수평 최대 ${f(r.maxLat, 0)} m` : ''}${r.maxUp ? `<br>상한 초과 최대 ${f(r.maxUp, 0)} m` : ''}${r.maxDn ? `<br>하한 아래 최대 ${f(r.maxDn, 0)} m` : ''}` : '<span style="color:var(--ok)">벗어나지 않음</span>'}</td></tr>`).join('')}</table>` : '';
}
function bindGeo() {
  const box = $('#geoBox'); if (!box) return;
  box.addEventListener('change', async e => {
    const t = e.target, c = S.cfg;
    if (t.id === 'geoBgOn') c.mapBg = t.checked ? 'on' : 'off';
    else if (t.id === 'geoOpa') c.mapOpacity = +t.value;
    else if (t.id === 'geoUrlSel') { if (t.value) { c.tileUrl = t.value; } else { c.tileUrl = ''; } saveLS('fta.cfg', c); renderGeoUI(); return; }
    else if (t.id === 'geoUrl') { c.tileUrl = t.value.trim(); saveLS('fta.cfg', c); return; }
    else if (t.id === 'geoRwyW') c.rwyWidth = +t.value || 45;
    else if (t.id === 'geoFile') { if (t.files.length) await geoImport(t.files); t.value = ''; return; }
    else if (t.dataset.gimg !== undefined) { GEO.imgs[+t.dataset.gimg].on = t.checked; await geoSaveImgs(); }
    else if (t.dataset.ason !== undefined) c.airspaces[+t.dataset.ason].on = t.checked;
    else if (t.id === 'asKind') { const isC = t.value === 'circle'; $('#asRadBox').style.display = isC ? '' : 'none'; return; }
    else return;
    saveLS('fta.cfg', c); geoRefresh();
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const c = S.cfg;
    if (b.id === 'geoFetch') return geoFetchMap($('#trkPlot'));
    if (b.id === 'geoSave') return geoExportMap();
    if (b.dataset.gdel !== undefined) { if (!confirm('이 지도 그림을 지울까요?')) return; GEO.imgs.splice(+b.dataset.gdel, 1); await geoSaveImgs(); return geoRefresh(); }
    if (b.id === 'asAdd') { GEO.editing = (c.airspaces || []).length; return renderAsEditor(); }
    if (b.dataset.asedit !== undefined) { GEO.editing = +b.dataset.asedit; return renderAsEditor(); }
    if (b.dataset.asdel !== undefined) { if (!confirm('이 공역을 지울까요?')) return; c.airspaces.splice(+b.dataset.asdel, 1); GEO.editing = null; saveLS('fta.cfg', c); return geoRefresh(); }
    if (b.id === 'asCancel') { GEO.editing = null; return renderAsEditor(); }
    if (b.id === 'asOk') {
      const kind = $('#asKind').value, pts = parseCoords($('#asPts').value);
      const a = { name: $('#asName').value.trim(), kind, floor: $('#asFloor').value, ceil: $('#asCeil').value, unit: $('#asUnit').value, check: $('#asCheckOn').checked, on: true };
      if (kind === 'circle') { a.c = pts[0]; a.r = +$('#asR').value; a.ru = $('#asRu').value; if (!a.c || !(a.r > 0)) { $('#asErr').textContent = '중심 좌표와 반경을 넣으세요.'; return; } }
      else { a.pts = pts; if (pts.length < 3) { $('#asErr').textContent = `꼭짓점을 3개 이상 넣으세요 (읽은 점 ${pts.length}개).`; return; } }
      const old = (c.airspaces || [])[GEO.editing];
      if (old && old.color) a.color = old.color;
      c.airspaces = c.airspaces || []; c.airspaces[GEO.editing] = a; GEO.editing = null;
      saveLS('fta.cfg', c); geoRefresh();
    }
  });
}
