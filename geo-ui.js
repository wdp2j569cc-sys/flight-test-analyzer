'use strict';
/* 지도 바탕 · 공역 화면 (0.90.9 에 geo.js 에서 떼어 냄, 기술 부채 §37 항목 8: 계산과 화면 나누기)
 * geo.js = 좌표 읽기 · 공역 도형 · 그래프에 올릴 것 · 공역 이탈 점검 · KML · GeoJSON 읽기 (화면 없음)
 * 이 파일 = 바탕 지도 타일 받기 · 파일 가져오기(FileReader · Image) · 지도 그림 저장 · 비행경로 탭 왼쪽 카드 */
/* ---------- 바탕 지도: 타일 받아 한 장으로 ---------- */
const lon2px = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
const lat2px = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 256 * 2 ** z; };
function loadImg(src) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('불러오지 못함: ' + src)); im.src = src; });
}
/* 범위 [서, 동, 남, 북] 를 타일로 받아 경위도 등간격 그림으로 (가로 최대 maxW 픽셀) */
async function fetchTiles(b, url, maxZ = 19, maxW = 3000, onProg) {
  b = Object.assign({}, b, { n: Math.min(b.n, 85.05), s: Math.max(b.s, -85.05) });
  if (!(b.n > b.s)) throw new Error('메르카토르 지도 범위(±85°) 밖입니다.');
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
    GEO.imgs.push(m); await geoSaveImgs(); cfgSet({ mapBg: 'on' });
    msg(`지도를 받았습니다: ${m.px[0]}×${m.px[1]} 픽셀, 확대 단계 ${m.z}${m.fail ? `, 받지 못한 조각 ${m.fail}개` : ''}. "지도 파일로 저장"하면 인터넷 없는 PC 에서도 씁니다.`, 'ok');
    geoRefresh();
  } catch (e) { msg(e.message, 'err'); }
  finally { GEO.busy = false; }
}

/* ---------- 지도 그림·공역 파일 가져오기 ---------- */
const readAsDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function imgSize(src) { return new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res([0, 0]); im.src = src; }); }
/* 지도 파일 가져오기 조각 (0.90.9 geoImport 에서 떼어 냄, 기술 부채 §37 항목 7): 분석기 지도 · GeoJSON 공역 */
async function geoJsonFile(f, notes) {
  const d = JSON.parse(await f.text());
  if (d.type === 'flight-test-map' && Array.isArray(d.images)) { for (const m0 of d.images) { const m = cleanImg(m0); if (m) GEO.imgs.push(m); } if (d.airspaces) addAirspaces(d.airspaces); notes.push(`지도 파일 ${f.name}: 그림 ${d.images.length}장`); }
  else if (d.type === 'FeatureCollection' || d.type === 'Feature' || d.type === 'Polygon') { const k = addAirspaces(fromGeoJSON(d)); notes.push(`${f.name}: 공역 ${k}개`); }
  else throw new Error('알 수 없는 JSON');
}
/* KML: 공역 + GroundOverlay 지도 그림 (같이 고른 그림 파일을 찾아 넣음, 그 그림은 kmlRefs 에 적어 아래에서 다시 읽지 않음) */
async function geoKmlFile(f, byName, kmlRefs, notes) {
  const doc = new DOMParser().parseFromString(await f.text(), 'text/xml');
  const k = addAirspaces(fromKML(doc));
  for (const go of doc.getElementsByTagName('GroundOverlay')) {
    const href = (go.getElementsByTagName('href')[0] || {}).textContent || '', box = go.getElementsByTagName('LatLonBox')[0];
    const imf = byName[href.split(/[\\/]/).pop().toLowerCase()]; if (imf) kmlRefs.add(imf.name.toLowerCase());
    if (!box || !imf) { notes.push(`GroundOverlay ${href}: 그림 파일을 같이 고르세요`); continue; }
    const v = t => +((box.getElementsByTagName(t)[0] || {}).textContent);
    if (v('rotation')) notes.push('GroundOverlay 회전은 무시합니다');
    GEO.imgs.push({ id: 'm' + Date.now(), name: imf.name, src: await readAsDataURL(imf), n: v('north'), s: v('south'), e: v('east'), w: v('west'), attr: '' });
    notes.push(`지도 그림 ${imf.name}`);
  }
  if (k) notes.push(`${f.name}: 공역 ${k}개`);
}
async function geoImport(fileList) {
  const files = [...fileList], byName = Object.fromEntries(files.map(f => [f.name.toLowerCase(), f])), kmlRefs = new Set();
  const notes = [];
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (/\.json$/.test(n) || /\.geojson$/.test(n)) await geoJsonFile(f, notes);
      else if (/\.kml$/.test(n)) await geoKmlFile(f, byName, kmlRefs, notes);
      else if (/\.(csv|txt)$/.test(n)) {
        const pts = parseCoords(await f.text());
        if (pts.length >= 3) { addAirspaces([{ name: f.name.replace(/\.[^.]+$/, ''), kind: 'poly', pts, check: true }]); notes.push(`${f.name}: 공역 1개 (${pts.length}점)`); }
      } else if (/\.(png|jpe?g|webp|gif)$/.test(n)) {
        if (kmlRefs.has(n)) continue;                                      // KML GroundOverlay 가 가리키는 그림은 위에서 처리
        const base = n.replace(/\.[^.]+$/, ''), wf = files.find(g => new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.(pgw|jgw|pngw|jpgw|wld|tfw)$', 'i').test(g.name));
        const src = await readAsDataURL(f), [W, H] = await imgSize(src);
        let b = null;
        if (wf) {                                                           // 월드 파일 (경위도 단위일 때)
          const v = (await wf.text()).trim().split(/\s+/).map(Number);
          if (v[1] || v[2]) notes.push(`${wf.name}: 회전 항목은 무시합니다(북쪽이 위인 그림만 정확)`);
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
  await geoSaveImgs(); cfgSet();
  msg(notes.length ? notes.join(' · ') : '가져온 것이 없습니다.', notes.length ? 'ok' : 'err');
  geoRefresh();
}
function geoExportMap() {
  if (!GEO.imgs.length && !(S.cfg.airspaces || []).length) { msg('저장할 지도·공역이 없습니다.', 'err'); return; }
  download('flight_map.json', JSON.stringify({ type: 'flight-test-map', ver: 1, made: new Date().toISOString(), images: GEO.imgs, airspaces: S.cfg.airspaces || [] }), 'application/json');
}
async function geoSaveImgs() { if (typeof idbPut === 'function') await idbPut('mapimgs', GEO.imgs); }
async function geoRestore() { if (typeof idbGet === 'function') { const v = await idbGet('mapimgs'); if (Array.isArray(v)) GEO.imgs = v.map(cleanImg).filter(Boolean); } renderGeoUI(); }

/* ---------- 화면 (비행경로 탭 왼쪽 카드) ---------- */
function geoRefresh() {
  renderGeoUI();
  if (!S.grid) return;
  if (curTab === 'trk') renderTrack();
  if (curTab === 'ov') renderOverview();
  if (curTab === 'evt') renderEvt();
  if (S.ev) recalcUI({ cfg: ['airspaces'] }, () => { if (curTab === 'info') renderQuality(); });      // v0.82.3: 품질 단계만 (pipeline.js)
}
function renderGeoUI() {
  const el = $('#geoBox'); if (!el) return;
  const c = S.cfg, A = c.airspaces || [];
  const urlOpts = TILE_PRESETS.map(p => `<option value="${esc(p[1])}"${c.tileUrl === p[1] ? ' selected' : ''}>${esc(p[0])}</option>`).join('') + `<option value=""${TILE_PRESETS.some(p => p[1] === c.tileUrl) ? '' : ' selected'}>직접 입력 (내부 지도 서버)</option>`;
  el.innerHTML = `
    <h2>바탕 지도</h2>
    <label class="chk"><input type="checkbox" id="geoBgOn"${c.mapBg !== 'off' ? ' checked' : ''}> 지도 그림 깔기</label>
    <label class="chk">진하기 <input type="range" id="geoOpa" min="0.2" max="1" step="0.05" value="${+c.mapOpacity || 1}" style="width:110px;vertical-align:middle"></label>
    <div class="geoimgs">${GEO.imgs.length ? GEO.imgs.map((m, i) => `<div class="gi"><label><input type="checkbox" data-gimg="${i}"${m.on !== false ? ' checked' : ''}> ${esc(m.name || '지도')}</label> <span class="hint">${
        m.px ? esc(m.px.join('×')) : ''}</span> <button class="lnk" data-gdel="${i}" title="지우기">✕</button></div>`).join('') : '<div class="hint">지도 그림 없음</div>'}</div>
    <label class="chk" style="margin-top:4px">지도 주소 <select id="geoUrlSel" style="width:100%">${urlOpts}</select></label>
    <input type="text" id="geoUrl" value="${esc(c.tileUrl || '')}" placeholder="https://서버/{z}/{x}/{y}.png" style="width:100%;${TILE_PRESETS.some(p => p[1] === c.tileUrl) ? 'display:none' : ''}">
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:5px">
      <button class="btn sub" id="geoFetch" title="평면 경로 그래프에 지금 보이는 범위를 지도 서버에서 받아 한 장으로 만듭니다(인터넷 또는 내부 지도 서버 필요)">보이는 범위 지도 받기</button>
      <label class="btn sub" title="지도 파일(.json), 위성사진(PNG/JPG + 범위 또는 월드 파일 .pgw/.jgw), KML(GroundOverlay·공역), GeoJSON·CSV(공역)">가져오기<input type="file" id="geoFile" multiple hidden accept=".json,.geojson,.kml,.png,.jpg,.jpeg,.webp,.pgw,.jgw,.pngw,.jpgw,.wld,.tfw,.csv,.txt"></label>
      <button class="btn sub" id="geoSave" title="받은 지도 그림과 공역을 한 파일로 저장 (인터넷이 안 되는 PC 에서 가져오기)">지도 파일로 저장</button>
    </div>
    <p class="hint">폐쇄망 PC: 인터넷 되는 PC 에서 "지도 받기 → 지도 파일로 저장" 후 그 파일을 가져오세요. 지도 그림은 이 PC 에 저장되어 다음에도 씁니다.</p>
    <h2 style="margin-top:8px">활주로</h2>
    <label class="chk">폭 <input type="number" id="geoRwyW" value="${+c.rwyWidth || 45}" min="5" step="1" style="width:64px"> m <span class="hint">(위치는 자료 탭 분석 설정)</span></label>
    <label class="chk"><input type="checkbox" id="geoRwyAuto"${c.rwyAuto ? ' checked' : ''}> 등록한 활주로가 없으면 이착륙 활주 경로로 추정해 표시(점선)</label>
    ${!allRunways().length && S.grid && estRunways().length ? `<button class="btn sub" id="geoRwyReg" title="추정한 양 끝 좌표를 활주로로 등록합니다. 그 뒤로는 시단 거리·중심선 편차도 계산합니다(실측 좌표가 있으면 자료 탭에서 고치세요)">추정 활주로 ${estRunways().length}개 등록</button>` : ''}
    <h2 style="margin-top:8px">비행 공역 <button class="lnk" id="asAdd" style="float:right">＋ 추가</button></h2>
    ${A.length ? A.map(a => cleanAirspace(a) || cleanAirspace({})).map((a, i) => `<div class="asrow" style="border-left:4px solid ${esc(asColor(a, i))}">
      <label><input type="checkbox" data-ason="${i}"${a.on !== false ? ' checked' : ''}> <b>${esc(a.name || `공역 ${i + 1}`)}</b></label>
      <span class="hint">${esc(a.kind === 'circle' ? `원 ${a.r} ${a.ru}` : a.kind === 'line' ? `선 ${a.pts.length}점 (표시만)` : `${a.pts.length}점`)}${a.floor !== '' || a.ceil !== '' ? esc(` · ${a.floor === '' ? '-' : a.floor}~${a.ceil === '' ? '-' : a.ceil} ${
          a.unit}`) : ''}${a.check ? ' · 이탈 점검' : ''}</span>
      <span style="float:right"><button class="lnk" data-asedit="${i}">편집</button> <button class="lnk" data-asdel="${i}">✕</button></span></div>`).join('') : '<div class="hint">공역 없음. ＋ 추가를 누르거나 KML·GeoJSON 을 가져오세요</div>'}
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
    <div class="hint">${a.kind === 'circle' ? '중심 좌표 한 줄' : '꼭짓점 좌표 한 줄에 하나'}. 예: 37.5012, 127.0321 / 37°30'15"N 127°05'10"E / 373015N 1270510E / N37 30 15 E127 05 10</div>
    <textarea id="asPts" rows="6" style="width:100%;font-family:monospace;font-size:12px">${esc(ptsText)}</textarea>
    <label class="chk"><input type="checkbox" id="asCheckOn"${a.check ? ' checked' : ''}> 시험 공역 (벗어나면 품질 점검에 표시)</label>
    <button class="btn" id="asOk">저장</button> <button class="btn sub" id="asCancel">닫기</button> <span id="asErr" class="hint"></span></div>`;
}
function renderAsCheck() {
  const el = $('#asCheck'); if (!el) return;
  const R = S.grid ? airspaceCheck() : [];
  el.innerHTML = R.length
      ? `<h2 style="margin-top:8px">공역 이탈 점검 <span class="hint">(비행 중)</span></h2><table class="cur">${R.map(r => `<tr><td><b>${esc(r.a.name || '공역')}</b></td><td>${r.tOut ? `<span style="color:var(--bad)">벗어남 ${f(r.tOut, 1)} s (${r.segs}번)</span><br>처음 ${
          fmtT(r.firstOut)}${r.maxLat ? `<br>수평 최대 ${f(r.maxLat, 0)} m` : ''}${r.maxUp ? `<br>상한 초과 최대 ${f(r.maxUp, 0)} m` : ''}${r.maxDn ? `<br>하한 아래 최대 ${f(r.maxDn, 0)} m` : ''}` : '<span style="color:var(--ok)">벗어나지 않음</span>'}</td></tr>`).join('')}</table>`
      : '';
}
function bindGeo() {
  const box = $('#geoBox'); if (!box) return;
  box.addEventListener('change', async e => {
    const t = e.target, c = S.cfg;
    let o = {};
    if (t.id === 'geoBgOn') o = { mapBg: t.checked ? 'on' : 'off' };
    else if (t.id === 'geoOpa') o = { mapOpacity: +t.value };
    else if (t.id === 'geoUrlSel') { cfgSet({ tileUrl: t.value || '' }); renderGeoUI(); return; }
    else if (t.id === 'geoUrl') { cfgSet({ tileUrl: t.value.trim() }); return; }
    else if (t.id === 'geoRwyW') o = { rwyWidth: +t.value || 45 };
    else if (t.id === 'geoRwyAuto') o = { rwyAuto: t.checked };
    else if (t.id === 'geoFile') { if (t.files.length) await geoImport(t.files); t.value = ''; return; }
    else if (t.dataset.gimg !== undefined) { GEO.imgs[+t.dataset.gimg].on = t.checked; await geoSaveImgs(); }
    else if (t.dataset.ason !== undefined) { const i = +t.dataset.ason; cfgPut('airspaces', c.airspaces.map((a, j) => j === i ? Object.assign({}, a, { on: t.checked }) : a)); }
    else if (t.id === 'asKind') { const isC = t.value === 'circle'; $('#asRadBox').style.display = isC ? '' : 'none'; return; }
    else return;
    cfgSet(o); setTimeout(geoRefresh, 0);
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const c = S.cfg;
    if (b.id === 'geoFetch') return geoFetchMap($('#trkPlot'));
    if (b.id === 'geoRwyReg') {
      cfgSet({ runways: estRunways().map(r => ({ name: '추정', lat1: r.lat1.toFixed(7), lon1: r.lon1.toFixed(7), lat2: r.lat2.toFixed(7), lon2: r.lon2.toFixed(7), n1: '', n2: '' })) }, { rerun: true });
      renderRunwayUI();
      msg('추정 활주로를 등록했습니다. 시단 거리·중심선 편차를 계산하려면 다시 분석하세요(실측 좌표가 있으면 분석 설정에서 고치세요).', 'ok');
      renderGeoUI();
      return;
    }
    if (b.id === 'geoSave') return geoExportMap();
    if (b.dataset.gdel !== undefined) { if (!confirm('이 지도 그림을 지울까요?')) return; GEO.imgs.splice(+b.dataset.gdel, 1); await geoSaveImgs(); return geoRefresh(); }
    if (b.id === 'asAdd') { GEO.editing = (c.airspaces || []).length; return renderAsEditor(); }
    if (b.dataset.asedit !== undefined) { GEO.editing = +b.dataset.asedit; return renderAsEditor(); }
    if (b.dataset.asdel !== undefined) { if (!confirm('이 공역을 지울까요?')) return; const i = +b.dataset.asdel; cfgPut('airspaces', c.airspaces.filter((_, j) => j !== i)); GEO.editing = null; cfgSet(); return geoRefresh(); }
    if (b.id === 'asCancel') { GEO.editing = null; return renderAsEditor(); }
    if (b.id === 'asOk') {
      const kind = $('#asKind').value, pts = parseCoords($('#asPts').value);
      const a = { name: $('#asName').value.trim(), kind, floor: $('#asFloor').value, ceil: $('#asCeil').value, unit: $('#asUnit').value, check: $('#asCheckOn').checked, on: true };
      if (kind === 'circle') { a.c = pts[0]; a.r = +$('#asR').value; a.ru = $('#asRu').value; if (!a.c || !(a.r > 0)) { $('#asErr').textContent = '중심 좌표와 반경을 넣으세요.'; return; } }
      else { a.pts = pts; if (pts.length < 3) { $('#asErr').textContent = `꼭짓점을 3개 이상 넣으세요 (읽은 점 ${pts.length}개).`; return; } }
      const old = (c.airspaces || [])[GEO.editing];
      if (old && old.color) a.color = old.color;
      const A = (c.airspaces || []).slice(); A[GEO.editing] = a; cfgPut('airspaces', A); GEO.editing = null;
      cfgSet(); geoRefresh();
    }
  });
}
