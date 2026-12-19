'use strict';
/* 그래프 공통: 색 · 레이아웃 · 시간 그래프 칸 · 그리기 안전장치 (v0.58, app.js 에서 떼어 냄). 그래프 위 도구(도구줄 · 값 표시 · 범례 자리 · 커서)는 plot-tools.js (0.94.4) */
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
function timeAxis(range) {
  const a = S.cfg.timeDisp === 'elapsed'
    ? { type: 'linear', title: { text: '경과시간 (s)' }, hoverformat: '.2f' }
    : { type: 'date', tickformat: '%H:%M:%S', hoverformat: '%H:%M:%S.%L', title: { text: S.cfg.timeDisp === 'clock' ? '시각' : '경과시간 (시:분:초)' } };
  if (range) a.range = range.map(tx);
  return a;
}
/* v0.77: 이착륙 그래프 가로축 — 기준(이륙시작 · 접지)부터 초로 눈금 (evtgeom.js evtT0On · relTickVals, MATLAB fta_evtaxis 와 같음)
 * 자료의 x 는 그대로 tx(t) (커서 · 확대 · 표가 그대로 동작), 눈금 자리와 글만 기준 초로 */
function relTicks(r, rel, minorStep) {      // 0.92.2: minorStep (초) 를 주면 보조 눈금 · 격자를 그 간격으로 (바람 그래프 1 s)
  const R = relTickVals(r[0] - rel.t, r[1] - rel.t), ms = minorStep > 0 ? minorStep : R.step / minorSub(R.step), mv = [];      // 0.87.0: 보조 눈금 자리
  for (let k = Math.ceil((r[0] - rel.t) / ms - 1e-9); k * ms <= r[1] - rel.t + 1e-9; k++) if (Math.abs(k * ms / R.step - Math.round(k * ms / R.step)) > 1e-6) mv.push(tx(rel.t + k * ms));
  return { tickmode: 'array', tickvals: R.vals.map(v => tx(rel.t + v)), ticktext: R.vals.map(v => String(v)), _step: R.step, _minorVals: mv };
}
function evtXAxis(rel, range, minorStep) {
  return Object.assign(timeAxis(range), relTicks(range, rel, minorStep), { title: { text: rel.label }, tickfont: { size: FIG_FONT.tick } });
}
function modeAtTimes(T, key = 'mode') {        // 각 시각의 조종방식(직전값). key = 'sysmode' 이면 체계모드 (0.88.0)
  const ms = S.sig[key], out = new Float64Array(T.length).fill(NaN);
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
/* 지점 이름표 단 (0.77.1): 세로 글 이름표가 화면에서 글 폭(약 16 px)보다 가까우면 다음 단으로 — 그 단의 앞 이름표와도 떨어진 가장 위 단 (MATLAB ftmarks 와 같은 생각) */
/* 0.90.0 (설계 2026-12-15): 사건 이름표는 가로 · 굵게, 자료 칸 위 띠에 단(16 px)을 나눠 겹치지 않게 (최대 4단, 넘치면 가장 먼저 비는 단).
 * 돌려주는 rows 만큼 위 여백을 늘린다. base = 위 가로축 (눈금 · 제목) 높이 */
const EVT_ROW = 16, EVT_ROWS = 4;
function evtLabelAnns(EV, r, div, base = 0, maxRows = EVT_ROWS) {
  const W = Math.max(200, ((div && div.clientWidth) || 900) - 160), span = Math.max(1e-9, r[1] - r[0]), ends = [], ann = [];
  let more = 0;
  EV.filter(e => e.t >= r[0] && e.t <= r[1]).forEach(e => {
    const w = textW(String(e.label), 11) * 1.08 + 10, cx = (e.t - r[0]) / span * W;
    const anchor = cx < w / 2 ? 'left' : cx > W - w / 2 ? 'right' : 'center', x0 = anchor === 'left' ? cx : anchor === 'right' ? cx - w : cx - w / 2;
    let k = ends.findIndex(x => x0 >= x + 4); if (k < 0) k = ends.length < maxRows ? ends.length : -1;
    if (k < 0) { more++; return; }      // 0.90.2: 줄이 다 차면 이름 생략 (선은 그대로, 확대하면 나옴)
    ends[k] = x0 + w;
    ann.push({ name: 'evLab', text: `<b>${esc(String(e.label))}</b>`, showarrow: false, font: { size: FIG_FONT.label, color: e.color }, xref: 'x', yref: 'paper', x: tx(e.t), y: 1, xanchor: anchor,
      yanchor: 'bottom', yshift: base + 2 + k * EVT_ROW, textangle: 0, bgcolor: isDark() ? 'rgba(28,28,30,0.8)' : 'rgba(255,255,255,0.85)', borderpad: 1 });
  });
  if (more) ann.push({ name: 'evMore', text: `이름표 ${more}개 생략 (확대하면 보임)`, showarrow: false, font: { size: FIG_FONT.note, color: MUT() }, xref: 'paper', yref: 'paper', x: 1, y: 1,
    xanchor: 'right', yanchor: 'bottom', yshift: base + 2 + maxRows * EVT_ROW });
  return { ann, rows: ends.length, more };
}
// 0.90.1 판정 지점 (verdict.js vdMarksOn): 그 신호 칸에 점(판정 색, 흰 테두리) + 화살표 이름표. 그 신호가 그래프에 없거나 구간 밖이면 뺌
/* 판정 지점 이름표 (그림용 짧은 글): '✔ 기수 들기 속도 VR: 측정 157.6 km/h · 기준 … · 적합' → '✔ VR 157.6 km/h' (판정은 색 · 기호로) */
function vdMarkShort(t) {
  const m = String(t).match(/^(\S+)\s+(.+?):\s*측정\s+(.+?)\s+·\s+기준/); if (!m) return t;
  const ab = m[2].match(/([A-Za-z][A-Za-z0-9]*)$/); return `${m[1]} ${ab ? ab[1] : m[2]} ${m[3]}`;
}
function markDeco(series, marks) {
  const tr = [], ann = [];
  for (const m of marks || []) {
    const x = series.find(s => s.key === m.key) || series.find(s => (m.alt || []).includes(s.key)); if (!x || !x.T || !x.T.length || m.t < x.T[0] || m.t > x.T[x.T.length - 1]) continue;
    let i = Math.min(x.T.length - 1, lowerBound(x.T, m.t)); if (i > 0 && m.t - x.T[i - 1] < x.T[i] - m.t) i--;
    const y = x.Y[i]; if (!isFinite(y)) continue;
    const col = ((VD_ST[m.st] || VD_ST.na)[1].match(/#[0-9a-f]{3,8}/i) || ['#8e8e93'])[0];
    tr.push({ type: 'scatter', mode: 'markers', name: 'vdMark', x: [tx(m.t)], y: [y], yaxis: x.ax, showlegend: false, hoverinfo: 'skip',
      marker: { size: 9, color: col, line: { color: '#fff', width: LINE_W.data } } });
    // 0.94.16: 화면도 짧게, 전체 글은 마우스를 올리면 (hovertext)
    ann.push({ name: 'vdMark', text: esc(vdMarkShort(m.text)), hovertext: esc(m.text), align: 'left', xref: 'x', yref: x.ax, x: tx(m.t), y, showarrow: true, arrowhead: 0, arrowcolor: col, ax: 0, ay: -30,
      font: { size: FIG_FONT.label }, bgcolor: isDark() ? 'rgba(28,28,30,0.9)' : 'rgba(255,255,255,0.92)', bordercolor: col, borderwidth: 1, borderpad: 2 });
  }
  return { tr, ann };
}
function eventMarks(only) {
  const out = [];
  const add = (p, label, color) => { if (p) out.push({ t: p.t, label, color }); };
  for (const e of (only ? [only] : S.ev.TO)) if (e.type === 'to') { add(e.pts.R, `이륙시작${e.k}`, EVC().R); add(e.pts.L, `이륙${e.k}`, EVC().L); add(e.pts.C, `이륙완료${e.k}`, EVC().C); }
  for (const e of (only ? [only] : S.ev.LD)) if (e.type === 'ld') { add(e.pts.A, `접근${e.k}`, EVC().A); add(e.pts.D, `접지${e.k}`, EVC().D); add(e.pts.E, `활주끝${e.k}`, EVC().E); }
  if (!only) for (const m of S.marks) out.push({ t: m.t, label: m.name, color: '#5e5ce6' });
  if (only) for (const [k, nm] of WHEELS) if (only.wh[k] && Math.abs(only.wh[k].t - (only.type === 'to' ? only.pts.L : only.pts.D).t) > 0.05) add(only.wh[k], nm, '#8e8e93');
  return out;
}
/* 그래프 자리에 안내문 표시 / 제거 (Plotly 상태를 깨지 않도록 purge 후) */
function note(div, t) { Plotly.purge(div); div._spBound = div._lbBound = false; div.innerHTML = t ? `<p class="muted">${esc(t)}</p>` : ''; div.dataset.note = '1'; }
function clearNote(div) { if (div.dataset.note) { div.innerHTML = ''; delete div.dataset.note; } }
/* ===== 시간 그래프: 시간 = 가로축(아래, 위 보조 눈금 선택), 칸마다 왼쪽·오른쪽 세로축 여러 개 ===== */
/* 그래프 선 색 SERIES_COLORS · 신호별 고정 색 SIG_COLOR 는 cfg.js (0.77.2 — MATLAB 색 표도 거기서 만듦) */
const seriesPal = () => SERIES_COLORS[isDark() ? 'dark' : 'light'];
/* 신호 고정 색 (0.77.2): 표에 있으면 그 색, 없으면 null (그래프마다 남은 색) */
function sigColor(key) { const k = SIG_COLOR[key]; return k == null ? null : seriesPal()[k]; }
const AX_LIST = ['L1', 'L2', 'L3', 'R1', 'R2', 'R3'], AX_NAME = { L1: '좌1', L2: '좌2', L3: '좌3', R1: '우1', R2: '우2', R3: '우3' };
// 0.90.0 (설계 2026-12-15 그래프 읽기): 한 칸에 단위 하나 · 모두 왼쪽 축 (두 축 겹침은 사용자가 고를 때만)
const DEFAULT_PANEL = { alt_msl: 1, alt_wgs: 1, radalt: 1, agl: 1, eas: 2, cas: 2, tas: 2, gs: 2, gs_n: 2, gs_e: 2, vs: 3, aoa: 4, aos: 4, pitch: 4, roll: 4, hdg: 5, nz: 6,
  wow_n: 7, wow_l: 7, wow_r: 7, brake: 7, mode: 8, sysmode: 9, mach: 10, oat: 11, rpm: 12, trq: 13, thr: 14, elev: 15, ail: 15, rud: 15, lat: 16, lon: 17, time2: 18,
  cmd_alt: 1, cmd_spd: 2, cmd_vs: 3, cmd_pitch: 4, cmd_roll: 4, cmd_hdg: 5, cmd_mode: 8, cmd_thr: 14, cmd_elev: 15, cmd_ail: 15, cmd_rud: 15,     // 0.93.0: 명령은 응답과 같은 칸
  'e:alt': 19, 'e:spd': 19, 'e:vs': 19, 'e:hdg': 19, 'e:pitch': 19, 'e:roll': 19, 'e:thr': 19, 'e:elev': 19, 'e:ail': 19, 'e:rud': 19 };     // 0.94.0: 명령 오차는 오차 칸 (보기 '명령 · 응답' 은 응답 바로 아래 칸마다)
const DEFAULT_AXIS = { 'e:spd': 'L2', 'e:vs': 'R1', 'e:hdg': 'R2', 'e:pitch': 'R2', 'e:roll': 'R2', 'e:elev': 'R2', 'e:ail': 'R2', 'e:rud': 'R2', 'e:thr': 'R3' };      // 없으면 'L1' (axisOf). 0.94.0 오차 칸은 단위별 축
const PANEL_MAX = 20;         // 칸 고르기 · 편집기 최대 칸 (기본 배치가 18칸까지 씀)
/* 0.90.2: 0.90 전에 칸 · 축을 바꿔 저장한 사용자는 바꾸지 않은 신호도 그때 기본값으로 둠 (새 기본값과 섞여 한 축에 단위가 섞이지 않게). 한 번만 옮김 */
const LAY_089 = { p: { alt_msl: 1, alt_wgs: 1, eas: 1, cas: 1, tas: 1, gs: 1, gs_n: 1, gs_e: 1, radalt: 1, vs: 2, aoa: 3, aos: 3, pitch: 3, roll: 3, hdg: 4, nz: 4, wow_n: 5, wow_l: 5, wow_r: 5,
  brake: 5, mode: 6, sysmode: 6, mach: 7, oat: 7, rpm: 8, trq: 8, thr: 8, elev: 9, ail: 9, rud: 9, lat: 10, lon: 10, time2: 11 },
  a: { eas: 'R1', cas: 'R1', tas: 'R1', gs: 'R1', gs_n: 'R1', gs_e: 'R1', vs: 'R1', pitch: 'R1', roll: 'R1', nz: 'R1', brake: 'R1', sysmode: 'R1', oat: 'R1', trq: 'R1', thr: 'R2', lon: 'R1' } };
function migrateLay090() {
  if (loadLS('fta.lay090', false)) return;
  const P = Object.assign({}, S.panels), A = Object.assign({}, S.axes);     // 사본을 고쳐 viewSet 으로 넣음 (S.panels · S.axes 주인 app.js)
  if (Object.keys(P).length || Object.keys(A).length) {
    for (const [k, v] of Object.entries(LAY_089.p)) { if (!(k in P)) P[k] = v; if (!(k in A)) A[k] = LAY_089.a[k] || 'L1'; }
    viewSet('panels', P); viewSet('axes', A);
  }
  saveLS('fta.lay090', true);
}
/* 이착륙 탭 시간 그래프 기본 배치: 키 → [칸, 축] (맨 아래 다음 칸 = 시단 거리·편차, 따로 붙음) */
const EVT_LAYOUT = { gs: [1, 'L1'], eas: [1, 'L1'], radalt: [2, 'L1'], alt_msl: [2, 'L1'], vs: [3, 'L1'], pitch: [4, 'L1'], aoa: [4, 'L1'], wow_n: [5, 'L1'], wow_l: [5, 'L1'], wow_r: [5, 'L1'], brake: [5, 'L1'], mode: [6, 'L1'] };
/* 보기 템플릿: 신호·칸·축을 한 번에 */
const TS_TEMPLATES = {
  '기본': { sel: ['alt_msl', 'eas', 'gs', 'radalt', 'vs', 'aoa', 'aos', 'pitch', 'roll', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode', 'sysmode'], panels: {}, axes: {} },
  '이착륙': { sel: ['gs', 'eas', 'radalt', 'alt_msl', 'vs', 'pitch', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'],
    panels: { gs: 1, eas: 1, radalt: 2, alt_msl: 2, vs: 3, pitch: 4, wow_n: 5, wow_l: 5, wow_r: 5, brake: 5, mode: 6 }, axes: {} },
  '자세·공력': { sel: ['eas', 'alt_msl', 'aoa', 'aos', 'pitch', 'roll', 'hdg', 'nz', 'mode'],
    panels: { alt_msl: 1, eas: 2, aoa: 3, aos: 3, pitch: 3, roll: 3, hdg: 4, nz: 5, mode: 6 }, axes: {} },
  '엔진·조종면': { sel: ['rpm', 'trq', 'thr', 'eas', 'elev', 'ail', 'rud', 'mode'],
    panels: { rpm: 1, trq: 2, thr: 3, eas: 4, elev: 5, ail: 5, rud: 5, mode: 6 }, axes: {} },
  // 0.93.0: 명령 · 응답 한 칸씩 (고도 · 속도 · 수직 속도 · 방위 · 피치 · 롤 · 추력 · 조종면 · 방식)
  '명령 · 응답': { sel: ['alt_msl', 'cmd_alt', 'e:alt', 'eas', 'cas', 'cmd_spd', 'e:spd', 'vs', 'cmd_vs', 'e:vs', 'hdg', 'cmd_hdg', 'e:hdg', 'pitch', 'cmd_pitch', 'e:pitch', 'roll', 'cmd_roll', 'e:roll',
      'thr', 'cmd_thr', 'elev', 'cmd_elev', 'ail', 'cmd_ail', 'rud', 'cmd_rud', 'mode', 'cmd_mode'],      // 0.94.0: 응답 칸 바로 아래 오차 칸 (허용 띠)
    panels: { alt_msl: 1, cmd_alt: 1, 'e:alt': 2, eas: 3, cas: 3, cmd_spd: 3, 'e:spd': 4, vs: 5, cmd_vs: 5, 'e:vs': 6, hdg: 7, cmd_hdg: 7, 'e:hdg': 8, pitch: 9, cmd_pitch: 9, 'e:pitch': 10,
      roll: 11, cmd_roll: 11, 'e:roll': 12, thr: 13, cmd_thr: 13, elev: 14, cmd_elev: 14, ail: 15, cmd_ail: 15, rud: 16, cmd_rud: 16, mode: 17, cmd_mode: 18 }, axes: {} },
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
  const km = cumKmOf();
  const i = Math.max(0, Math.min(g.N - 1, Math.round((t - g.t[0]) / g.dt)));
  return km[i] / 1000;
}
const SYS_VALS = new WeakMap();      // 0.94.6: 신호(S.sig 주인 analyze.js · tools.js)에 칸을 더하지 않음
function sysModeValues() {             // 체계모드 기록값 종류 (그래프 눈금)
  const s = S.sig.sysmode; if (!s) return [];
  if (SYS_VALS.has(s)) return SYS_VALS.get(s);
  const set = new Set(); for (let i = 0; i < s.v.length && set.size < 50; i++) if (isFinite(s.v[i])) set.add(s.v[i]);
  const v = [...set].sort((a, b) => a - b); SYS_VALS.set(s, v); return v;
}
function secTicks(r, fmt, rel) {
  const span = r[1] - r[0], steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800];
  const st = steps.find(s => span / s <= 9) || 21600;
  const vals = [], text = [];
  // v0.77: 이착륙 (rel) 은 위 눈금도 아래 공통 시간축 눈금과 같은 자리 (기준 + 간격의 배수)
  const at = rel ? relTickVals(r[0] - rel.t, r[1] - rel.t).vals.map(v => rel.t + v) : null;
  for (let t = at ? at[0] : Math.ceil(r[0] / st) * st, j = 0; at ? j < at.length : t <= r[1] + 1e-9; t = at ? at[++j] : t + st) {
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
    const base = { type: 'scatter', mode: 'lines', xaxis: 'x', yaxis: s.ax, connectgaps: false, meta: { name: s.name, unit: s.unit, key: s.key } ,
        ...(s.rank ? { text: Array.from(Y, i => i === null ? '' : discLabel(s.key, s.rank[i])), hovertemplate: `${esc(s.name)}: %{text}<extra></extra>` } : {}) };
    if (byMode && S.modes && S.sig.mode && s.key !== 'mode') {
      // 선 색 = 그 시각의 조종방식 (같은 축의 신호는 선 모양으로 구분)
      const md = modeAtTimes(R);
      for (const v of S.modes.values) {
        const { xs, ys, any } = splitByMode(X, Y, md, v);
        if (any) data.push(Object.assign({}, base, { name: `${s.name} · ${modeName(v)}`, x: xs, y: ys, line: { width: s.thin ? LINE_W.ref : LINE_W.data, color: modeColor(v), dash: s.dash, shape: s.disc ? 'hv' : 'linear' } }));
      }
    } else data.push(Object.assign(base, { name: s.name, x: X, y: Y, line: { width: s.thin ? LINE_W.ref : LINE_W.data, shape: s.disc ? 'hv' : 'linear', color: s.color, dash: s.dash } }));     // 0.77.4: 선 모양도 (전에는 축 제목 ┅ 만 있고 선은 실선)
  }
  return { data, reduced };
}
/* 선 하나를 조종방식 v 인 칸만 남겨 나눔 (앞 칸 하나를 붙여 끊기지 않게, 다른 방식 칸은 null) — 0.90.9 spTraces 에서 떼어 냄 */
function splitByMode(X, Y, md, v) {
  const xs = [], ys = []; let prev = false, any = false;
  for (let k = 0; k < X.length; k++) {
    const inn = md[k] === v;
    if (inn) { if (!prev && k > 0) { xs.push(X[k - 1]); ys.push(Y[k - 1]); } xs.push(X[k]); ys.push(Y[k]); any = true; } else if (prev) { xs.push(null); ys.push(null); }
    prev = inn;
  }
  return { xs, ys, any };
}
/* 자료의 최솟값 · 최댓값 (빈 칸 빼고, 없으면 [Infinity, -Infinity]) */
function finiteMinMax(Y) { let mn = Infinity, mx = -Infinity; for (const y of Y) if (isFinite(y)) { if (y < mn) mn = y; if (y > mx) mx = y; } return [mn, mx]; }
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
  if (div._wd > 2) { DIAG.failed++; div._wd = 0; msg('그림 일부가 그려지지 않았습니다. 그림 위 도구줄의 ↻ 다시 그리기를 누르세요.', 'err'); return; }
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
  { const g = new Set(); let n = 0; for (const t of data) if (t && t.name && t.showlegend !== false && !(t.legendgroup && g.has(t.legendgroup))) { n++; if (t.legendgroup) g.add(t.legendgroup); } layout._legN = n; }
  themeLayout(layout); if (MINOR_IDS.has(div.id)) minorAxes(layout);
  return plotOp(div, 'fig', () => Plotly.react(div, data, layout, plotConfig(div))).then(() => { bindLabelClick(div); return fitLegend(div); }).then(() => screenTidy(div));
}
/* 0.94.16: 세로축 이름이 칸 높이보다 길면 (좁은 화면) 글자를 75 % 까지 줄이고, 그래도 길면 끝을 '…' 로 */
function axTitleShrink(div) {
  const fl = div._fullLayout, upd = {}; if (!fl) return;
  for (const k of Object.keys(fl)) {
    if (!/^yaxis\d*$/.test(k)) continue; const ax = fl[k], t = ax.title && ax.title.text; if (!t || !ax._length) continue;
    const el = div.querySelector(`.${k.replace('axis', '')}title`), r = el && el.getBoundingClientRect(); if (!r || r.height < 2) continue;
    const room = ax._length + 16; if (r.height <= room) continue;
    const fs = (ax.title.font && ax.title.font.size) || FIG_FONT.label, sc = Math.max(0.75, room / r.height), plain = String(t).replace(/<[^>]+>/g, '');
    upd[k + '.title.font.size'] = Math.round(fs * sc * 10) / 10;
    if (room / r.height < 0.75) upd[k + '.title.text'] = esc([...plain].slice(0, Math.max(4, Math.floor(plain.length * room / (r.height * 0.75)) - 1)).join('') + '…');
  }
  if (Object.keys(upd).length) return Plotly.relayout(div, upd);
}
/* 0.94.16 (사용자 요청): 화면 그래프도 내보내기와 같은 글자 겹침 정리 (pptx.js figDeclutter). 사용자가 찍은 값 표시 · 커서 이름은 옮기지 않음 */
function screenTidy(div, again = true) {
  const fl = div && div._fullLayout;
  if (!fl || div._is3d || !div.offsetParent || !div.layout) return;
  if (div._m0L !== div.layout) { div._m0L = div.layout; div._m0 = Object.assign({}, fl.margin); }      // 처음 그린 여백 (확대해 다시 그려도 여백이 계속 늘지 않게)
  // 0.95.2: 창 크기가 바뀌면 Plotly 가 나중에 그래프 크기만 다시 맞춤(autosize) → 그때 정리도 다시 (안 하면 옛 폭 자리라 범례 · 이름표가 겹침)
  if (!div._rzTidy && div.on) { div._rzTidy = true; div.on('plotly_relayout', ev => { if (ev && ev.autosize) screenTidy(div); }); }
  return plotOp(div, 'tidy', () => figDeclutter(div, fl.width, fl.height, FIG_FONT.label, { screen: true, m0: div._m0 }).then(() => axTitleShrink(div)).catch(e => console.warn('글자 겹침 정리 못 함', e)))
    .then(() => legendRetry(div, again));
}
/* 0.95.2 (좁은 PC 창 겹침 시험): 정리한 뒤에도 범례가 글자와 겹치면 (칸 안 범례 위로 공역 이름표가 옮겨짐 · 위 범례가 두 줄로 늘어 눈금에 닿음)
 * 범례 자리를 다시 고르고 (칸 안 범례만) 한 번 더 정리 */
function legendRetry(div, again) {
  if (!again || !div._fullLayout || !div.offsetParent || !figOverlaps(div).some(p => p.includes('legend'))) return;
  return Promise.resolve(fitLegend(div)).then(() => screenTidy(div, false));
}
/* 0.87.0 (사용자 요청): 이착륙 탭 그래프 = 주 눈금 + 보조 눈금 · 보조 격자 (주 간격 1 · 5 배수 → 5칸, 2 배수 → 4칸).
 * 눈금을 직접 준 축(tickmode array)은 _minorVals 가 있을 때만 (이착륙 시간축 = relTicks), 상태 이름 축 · 겹친 축(overlaying)은 빼고 */
const MINOR_IDS = new Set(['evtProf', 'evtWind', 'evtTs', 'evtTrk']);
function minorSub(st) { const m = st / Math.pow(10, Math.floor(Math.log10(st) + 1e-9)); return Math.abs(m - 2) < 1e-6 ? 4 : 5; }
function minorAxes(lay) {
  const gc = isDark() ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.055)';
  for (const [k, ax] of Object.entries(lay)) {
    if (!/^[xy]axis\d*$/.test(k) || !ax || ax.visible === false || ax.minor || ax.type === 'category' || ax.overlaying) continue;
    const m = { ticks: 'outside', ticklen: 3, tickcolor: gc.replace('0.055', '0.35'), showgrid: ax.showgrid !== false, gridcolor: gc };
    if (ax.tickmode === 'array') { if (!ax._minorVals) continue; Object.assign(m, { tickmode: 'array', tickvals: ax._minorVals }); }
    else if (isFinite(ax.dtick) && ax.dtick > 0) m.dtick = ax.dtick / minorSub(ax.dtick);
    else if (ax.type === 'date') continue;
    ax.minor = m;
  }
}
/* 0.80.1: EVT_MERGE 초 안에 몰린 이벤트는 세로선 하나 · 이름 '이륙 · 이륙완료' (색 = 첫 이벤트) */
const EVT_MERGE = 2;
function evtMerge(evs) {
  const out = [];
  for (const e of [...evs].sort((a, b) => a.t - b.t)) {
    const p = out[out.length - 1];
    if (p && e.t - p.t0 <= EVT_MERGE) { if (e.label && !p.label.split(' · ').includes(e.label)) p.label = p.label ? `${p.label} · ${e.label}` : e.label; }
    else out.push(Object.assign({}, e, { t0: e.t, label: e.label || '' }));
  }
  return out;
}
const DASHES = ['solid', 'dot', 'dash', 'dashdot'], DASH_GLYPH = ['━', '┅', '╍', '─·'];
/* 0.80.1 잡음 큰 신호: 이웃 세 점의 2차 차분 평균 ÷ 값 범위(2~98 %)가 NOISY_R 보다 크면 (중심선 편차처럼 잡음이 신호를 덮는 것).
 * 이런 신호에 점선을 쓰면 무늬가 안 보이고 지저분해서, 같은 칸 2번째 선이라도 가는 실선 (LINE_W.ref) */
const NOISY_R = 0.2;
function noisyRatio(v) {
  const n = v ? v.length : 0; if (n < 20) return 0;
  const st = Math.max(1, Math.floor(n / 4000)), a = [];
  let d2 = 0, m = 0;
  for (let i = st; i + st < n; i += st) {
    const p = v[i - st], c = v[i], q = v[i + st];
    if (Number.isFinite(c)) a.push(c);
    if (Number.isFinite(p) && Number.isFinite(c) && Number.isFinite(q)) { d2 += Math.abs(q - 2 * c + p); m++; }
  }
  if (m < 10 || a.length < 10) return 0;
  a.sort((x, y) => x - y);
  const rg = a[Math.floor(0.98 * (a.length - 1))] - a[Math.floor(0.02 * (a.length - 1))];
  return rg > 0 ? d2 / m / rg : 0;
}
const NOISY = new WeakMap();
function sigNoisy(key) {
  const g = S.grid; if (!g || !g.v || !key || !g.v[key]) return false;
  const s = S.sig && S.sig[key]; if (s && (s.disc || s.rank)) return false;
  let C = NOISY.get(g); if (!C) NOISY.set(g, C = {});     // 0.94.6: 공통 시간축(S.grid 주인 ingest.js)에 칸을 더하지 않고 WeakMap
  if (!(key in C)) C[key] = noisyRatio(g.v[key]) > NOISY_R;
  return C[key];
}
/* v0.59: 세로축 제목(세로 글씨)이 칸 높이보다 길면 ① 글씨를 10.5 → 9 px ② 이름들이 같은 머리말(예: 'WOW ')로 시작하면 머리말은 한 번만 앞에
 * ③ 그래도 길면 이름마다 똑같이 줄여 '…'. 전체 이름은 그래프 위 축 칩과 마우스 올림 값에 그대로. 글자 폭은 한글 1 · 그 밖 0.57 글자 크기로 어림 */
function axTitleFit(names, unit, room, glyph) {
  for (const fs of [10.5, 9]) {
    const tw = s => [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x1100 ? fs : fs * 0.57), 0);
    const fixed = tw(unit) + (names.length - 1) * tw(' · ') + (glyph ? names.length * fs * 1.4 : 0);
    const fits = (N, fx = fixed) => fx + N.reduce((a, n) => a + tw(n), 0) <= room;
    if (fits(names)) return { names, fs, pre: '' };
    let N = names, pre = '', fx = fixed;
    if (names.length > 1) {
      const w0 = names[0].split(/(?<=\s)/); let k = 0;
      while (k < w0.length - 1 && names.every(n => n.split(/(?<=\s)/)[k] === w0[k])) k++;
      pre = w0.slice(0, k).join('');
      if (pre) { N = names.map(n => n.slice(pre.length)); fx += tw(pre); }
    }
    if (fits(N, fx)) return { names: N, fs, pre };
    if (fs > 9) continue;
    const each = Math.max(3 * fs, (room - fx) / N.length);
    return { names: N.map(n => { if (tw(n) <= each) return n; let s = ''; for (const ch of n) { if (tw(s + ch) > each - fs) break; s += ch; } return s + '…'; }), fs, pre };
  }
}
/* 0.90.0 선 끝 이름 (dataviz: 4개 이하는 선에 직접 이름). 칸마다 보이는 구간 r 의 마지막 유효값 높이, 13 px 안으로 붙으면 아래로 밀고
 * 칸 아래를 넘으면 위로. 글자는 잉크색, 선 모양 표시(━ ┅)만 선 색. again = 확대 뒤 다시 (오른쪽 축 여백은 이미 layout 에) */
const END_LAB_MAX = 4;
function labWid(t) { return [...String(t)].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 11 : 6.6), 0); }
function labCut(t, mx = 132) { t = String(t); if (labWid(t) <= mx) return t; let o = ''; for (const c of t) { if (labWid(o + c) > mx - 8) break; o += c; } return o + '…'; }
function endLabels(series, layout, r, nR, again) {
  const m = layout.margin, H = Math.max(1, layout.height - m.t - m.b), out = [], by = new Map(), GAP = 16;      // 0.90.2: 글자 상자 높이(약 15 px)보다 넓게
  for (const x of series) if (x._endLab && x.ax) { const k = x.panel ?? 99; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
  const xs = again ? ((layout.annotations || []).find(a => a.name === 'sigLeg' || /^endLab:/.test(a.name || '')) || {}).xshift : null;
  for (const ps of by.values()) {
    const it = [];
    for (const x of ps) {
      const ax = layout[x.ax === 'y' ? 'yaxis' : 'yaxis' + x.ax.slice(1)]; if (!ax || !ax.domain) continue;
      let i = Math.min(x.T.length - 1, lowerBound(x.T, r[1])); if (x.T[i] > r[1]) i--;
      while (i >= 0 && x.T[i] >= r[0] && !isFinite(x.Y[i])) i--;
      if (i < 0 || x.T[i] < r[0]) continue;
      const v = x.rank ? x.rank.indexOf(x.Y[i]) : x.Y[i];
      let rg = ax.range;
      if (!rg) { const [mn, mx] = finiteMinMax(x.Y), pd = (mx - mn) * 0.05 || 1; rg = [mn - pd, mx + pd]; }
      const f = Math.min(1, Math.max(0, (v - rg[0]) / ((rg[1] - rg[0]) || 1)));
      it.push({ x, py: (1 - (ax.domain[0] + f * (ax.domain[1] - ax.domain[0]))) * H, top: (1 - ax.domain[1]) * H, bot: (1 - ax.domain[0]) * H });
    }
    it.sort((a, b) => a.py - b.py);
    for (let k = 1; k < it.length; k++) if (it[k].py - it[k - 1].py < GAP) it[k].py = it[k - 1].py + GAP;
    const over = it.length ? it[it.length - 1].py - it[it.length - 1].bot : 0;
    if (over > 0) for (const a of it) a.py = Math.max(a.top, a.py - over);
    for (const a of it) {
      const x = a.x, g = DASH_GLYPH[Math.max(0, DASHES.indexOf(x.dash))];
      out.push({ name: 'endLab:' + x.key, text: `<span style="color:${x.color}">${g}</span> ${esc(labCut(x.name, x._cut))}`, showarrow: false, xref: 'paper', x: 1, xanchor: 'left',
        hovertext: labCut(x.name, x._cut) !== String(x.name) ? esc(x.name) : undefined,
        xshift: xs != null ? xs : nR ? 64 : 6, yref: 'paper', y: 1 - a.py / H, yanchor: 'middle', align: 'left', font: { size: FIG_FONT.label } });
    }
  }
  return out;
}
/* 신호 5개 이상인 칸: 칸 오른쪽 바깥 작은 범례 (0.79.2 · 0.90.0). 오른쪽 여백에 더할 폭을 돌려줌 — 0.90.9 stackPlot 에서 떼어 냄 */
function spSideLegend(legP, ann, o) {
  const wid = labWid, cut = labCut;
  const LW = Math.min(160, 30 + Math.max(...legP.flatMap(p => p.ps.map(x => wid(cut(x.name))))));
  for (const p of legP) {
    const room = Math.max(1, Math.floor((p.hi - p.lo) * o.plotH / 15)), list = p.ps.slice(0, room);
    const txt = list.map(x => `<span style="color:${o.modeColor ? (isDark() ? '#c7c7cc' : '#48484a') : x.color}">${DASH_GLYPH[Math.max(0, DASHES.indexOf(x.dash))]}</span> ${esc(cut(x.name))}`)
      .concat(p.ps.length > list.length ? [`… 외 ${p.ps.length - list.length}`] : []).join('<br>');
    ann.push({ name: 'sigLeg', text: txt, showarrow: false, xref: 'paper', yref: 'paper', x: 1, xshift: o.nR ? 64 : 6, y: p.hi, xanchor: 'left', yanchor: 'top', align: 'left', font: { size: FIG_FONT.label } });
  }
  return Math.max(LW, o.endW);
}
/* 판정 기준 띠 (0.80.2): 신호마다 crit = [{ lo, hi, color, label }] (자료 단위). 그 신호 축에 옅은 띠 + 오른쪽 끝 이름 — 0.90.9 stackPlot 에서 떼어 냄 */
function spCritBands(series, tr0, shapes, ann) {
  for (const x of series) for (const b of x.crit || []) {
    const [mn, mx] = finiteMinMax(x.Y);
    if (!isFinite(mn)) continue;
    const lo = isFinite(b.lo) ? b.lo : Math.min(mn, b.hi), hi = isFinite(b.hi) ? b.hi : Math.max(mx, b.lo);      // 끝없는 쪽은 자료 끝까지 (세로 범위를 넓히지 않게)
    if (!(hi > lo)) continue;
    shapes.push({ type: 'rect', xref: 'x', yref: x.ax, x0: tx(tr0[0]), x1: tx(tr0[1]), y0: lo, y1: hi, layer: 'below', fillcolor: b.color, line: { width: 0 }, name: 'crit' });
    if (b.label) ann.push({ name: 'crit', text: b.label, showarrow: false, font: { size: FIG_FONT.small, color: MUT() }, xref: 'x', yref: x.ax, x: tx(tr0[1]), y: isFinite(b.hi) ? b.hi : b.lo, xanchor: 'right', yanchor: b.ya || (isFinite(b.hi) ? 'top' : 'bottom') });
  }
}
/* 조종방식 배경 (opt.bands) · 체계모드 배경 + 아래 이름 (opt.sysBands) — 0.90.9 stackPlot 에서 떼어 냄 */
function spModeBands(opt, r0, shapes, ann) {
  const vband = (t0, t1) => ({ xref: 'x', yref: 'paper', x0: tx(t0), x1: tx(t1), y0: 0, y1: 1 });
  if (opt.bands && S.modes) {
    const segs = S.modes.segs.filter(sg => !opt.range || (S.grid.t[sg.e] >= opt.range[0] && S.grid.t[sg.s] <= opt.range[1]));
    for (const sg of segs.slice(0, 3000)) shapes.push(Object.assign({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: modeColor(sg.val), opacity: 0.11 }, vband(S.grid.t[sg.s], S.grid.t[sg.e] + S.grid.dt)));
  }
  if (opt.sysBands && sysModeStats()) {          // 체계모드 배경 + 아래쪽에 이름
    const M = sysModeStats(), span = Math.max(1e-9, r0[1] - r0[0]); let nl = 0;
    for (const sg of M.segs) {
      if (sg.t1 < r0[0] || sg.t0 > r0[1]) continue;
      shapes.push(Object.assign({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: sysColor(sg.v), opacity: 0.15 }, vband(sg.t0, sg.t1)));
      const w = Math.min(sg.t1, r0[1]) - Math.max(sg.t0, r0[0]);
      if (w > span * 0.035 && nl++ < 80) ann.push({ text: sysModeName(sg.v), showarrow: false, xref: 'x', yref: 'paper', x: tx(Math.max(sg.t0, r0[0]) + w / 2), y: 0.005, xanchor: 'center', yanchor: 'bottom',
        font: { size: FIG_FONT.label, color: sysColor(sg.v) }, bgcolor: isDark() ? 'rgba(28,28,30,0.7)' : 'rgba(255,255,255,0.75)' });
    }
  }
}
/* 0.95.3: stackPlot 을 단계별로 나눔 (그림 내용 그대로). C = 그리기 문맥 (layout · 축 차례 st · 색 usedOf 등) */
function spUsedColors(series) {      // 0.77.2: 표에 있는 신호는 고정 색 먼저. 같은 칸에 같은 색이 이미 있으면 뒤 신호는 남은 색
  const usedP = new Map(), usedOf = x => { const k = x.panel || 1; if (!usedP.has(k)) usedP.set(k, new Set()); return usedP.get(k); };
  for (const x of series) if (x.color) usedOf(x).add(x.color);
  for (const x of series) { const c = x.color ? null : sigColor(x.key), u = usedOf(x); if (c && !u.has(c)) { x.color = c; u.add(c); } }
  return usedOf;
}
function spLineStyle(C, P, sers, id) {      // 색 (남은 색부터) · 선 모양 (칸 전체에서 차례로). 9번째 신호부터는 색이 다시 돌아가므로 선 모양을 한 칸 밀어 같은 색 · 같은 모양이 겹치지 않게
  const { st, usedOf } = C;
  for (const x of sers) {
    x.ax = id; let lap = 0;
    if (!x.color) { const PL = seriesPal(), u = usedOf(x); let c = st.ci++; while (c < PL.length && u.has(PL[c])) c = st.ci++; x.color = PL[c % PL.length]; u.add(x.color); lap = Math.floor(c / PL.length); }
    x.dash = DASHES[(P.pj++ + lap) % DASHES.length]; x.thin = x.dash !== 'solid' && sigNoisy(x.key); if (x.thin) x.dash = 'solid';      // 0.80.1: 잡음 큰 신호는 점선 무늬가 안 보이므로 가는 실선
  }
}
function spAxTitle(sers, tf, unit, col, modeColor) {      // 축 제목: 신호 이름마다 그 선 색 + 선 모양(━ ┅ ╍) (v0.27). full = 자르지 않은 이름 (0.94.16: 내보내는 그림은 칸 위 가로 글로 옮김)
  const one = (x, nm) => sers.length > 1 ? `<span style="color:${modeColor ? col : x.color}">${DASH_GLYPH[Math.max(0, DASHES.indexOf(x.dash))]} ${esc(nm)}</span>` : esc(nm);
  const pre = tf.pre ? esc(tf.pre) : '';
  return { ttl: pre + sers.map((x, j) => one(x, tf.names[j])).join(' · ') + unit, full: pre + sers.map(x => one(x, x.name)).join(' · ') + unit };
}
function spRankAx(C, ax, R) {      // 상태 신호(조종방식 · 체계모드)는 값 대신 순번으로 그려 이름 눈금이 고르게 (v0.27). R = { sers, key, vs, nm, inner }
  R.sers.filter(x => x.key === R.key).forEach(x => { x.rank = R.vs; });
  ax.tickmode = 'array'; ax.tickvals = R.vs.map((_, i) => i); ax.ticktext = R.vs.map(R.nm); ax.range = [-0.4, Math.max(1, R.vs.length - 1) + 0.4];
  if (R.inner) { C.st.rankTW = Math.max(C.st.rankTW, ...ax.ticktext.map(t => textW(String(t), 10))); ax.automargin = true; ax.title.standoff = 6; }      // 0.90.5: 상태 이름 눈금 폭 → 왼쪽 여백
}
function spYRange(C, ax, sers, inner) {      // 세로축 범위: 상태 순번 · 0/1 신호 · 0 부터 보기 좋은 눈금
  if (sers.some(x => x.key === 'mode') && S.modes) spRankAx(C, ax, { sers, key: 'mode', vs: S.modes.values, nm: modeName, inner });
  else if (sers.some(x => x.key === 'sysmode') && S.sig.sysmode) spRankAx(C, ax, { sers, key: 'sysmode', vs: sysModeValues(), nm: sysModeName, inner });
  else if (sers.every(x => ['wow_n', 'wow_l', 'wow_r', 'brake'].includes(x.key))) { ax.range = [-0.2, 1.2]; ax.dtick = 1; }
  else if (S.cfg.yZero !== false) { const sc = niceSpan(sers, C.opt.range); if (sc) { ax._nice = sc; C.pNice.push(ax); } }
}
function spYAxis(C, P, a) {      // 칸 P 의 세로축 a (L1 · L2 … · R1 …) 하나
  const { st, pAx, xDom, AXW, opt } = C, left = a[0] === 'L';
  st.yi++;
  const id = st.yi === 1 ? 'y' : 'y' + st.yi, sers = P.ps.filter(x => (x.axis || 'L1') === a);
  spLineStyle(C, P, sers, id);
  const k = (left ? pAx[P.pi].L : pAx[P.pi].R).indexOf(a);
  const col = sers.length === 1 ? sers[0].color : (isDark() ? '#c7c7cc' : '#48484a');
  const unit = sers[0].unit && sers.every(x => x.unit === sers[0].unit) ? ` [${sers[0].unit}]` : '';
  const tf = axTitleFit(sers.map(x => x.name), unit, (P.hi - P.lo) * C.plotH + 12, sers.length > 1);     // 칸 사이 틈까지 조금 넘쳐도 됨
  // 0.90.5 (사용자): 축 제목에는 언제나 신호 이름 (선 끝 이름 · 오른쪽 범례가 있어도). 여럿이면 선 색 · 모양 표시
  const { ttl, full } = spAxTitle(sers, tf, unit, col, opt.modeColor);
  const ax = { domain: [P.lo, P.hi], side: left ? 'left' : 'right', title: { text: ttl, font: { size: tf.fs, color: col }, standoff: 2 }, _ttlFull: full !== ttl ? full : undefined, tickfont: { size: FIG_FONT.tick, color: col },
    zeroline: false, showline: true, linecolor: col, showgrid: !P.first, automargin: false, _colored: 1,
    fixedrange: true };      // 휠·드래그 확대는 시간축만 (세로축까지 확대되면 선이 칸 밖으로 밀려 사라진 것처럼 보임)
  if (k === 0) ax.anchor = 'x'; else { ax.anchor = 'free'; ax.position = left ? Math.max(0, xDom[0] - k * AXW) : Math.min(1, xDom[1] + k * AXW); }
  spYRange(C, ax, sers, left && k === 0);
  if (P.first) ax.overlaying = P.first; else { P.first = id; C.firstY.push(id); }
  C.layout[st.yi === 1 ? 'yaxis' : 'yaxis' + st.yi] = ax;
}
function spMargins(div, C, legP) {      // 왼쪽 = 상태 이름 눈금, 오른쪽 = 선 끝 이름 · 칸 오른쪽 범례
  const { layout, series, opt } = C;
  if (C.st.rankTW) layout.margin.l = Math.max(layout.margin.l, Math.ceil(C.st.rankTW) + 34);      // 0.90.5: 눈금 이름 + 축 제목 자리
  const cutW = Math.max(40, Math.min(132, 0.22 * (div.clientWidth || 900) - 30));      // 0.90.2: 좁은 화면은 이름을 더 짧게 (그림 폭을 지킴)
  for (const x of series) x._cut = cutW;
  const endW = series.some(x => x._endLab) ? Math.min(160, 30 + Math.max(...series.filter(x => x._endLab).map(x => labWid(labCut(x.name, cutW))))) : 0;
  if (!legP.length && endW) layout.margin.r += endW;
  if (legP.length) layout.margin.r += spSideLegend(legP, C.ann, { endW, nR: C.nR, plotH: C.plotH, modeColor: opt.modeColor });
}
function spXAxes(C, hasTop) {      // 아래 가로축 = 시간 (이착륙 = 공통 시간축, v0.77), 위 가로축 = 경과 시각 등
  const { layout, series, opt, xDom, firstY } = C;
  const tAll = [Math.min(...series.map(s => s.T[0])), Math.max(...series.map(s => s.T[s.T.length - 1]))];
  const ta = opt.rel ? evtXAxis(opt.rel, opt.range || tAll) : timeAxis(opt.range); ta.domain = xDom; ta.anchor = firstY[firstY.length - 1]; ta.showspikes = false;
  layout.xaxis = ta;
  const tr0 = opt.range || tAll;
  if (hasTop) layout.xaxis2 = Object.assign({ overlaying: 'x', side: 'top', anchor: firstY[0], showgrid: false, tickmode: 'array', domain: xDom, type: ta.type, range: [tx(tr0[0]), tx(tr0[1])], autorange: false, fixedrange: true, tickangle: 0,
    title: { text: XTOP_NAME[opt.xTop], font: { size: FIG_FONT.label }, standoff: 2 } }, secTicks(opt.range || tAll, opt.xTop, opt.rel));
  return tAll;
}
function spEvents(div, C, E) {      // 이벤트 세로선 + 이름 (가까운 이름은 단을 내려 겹치지 않게, v0.27). evLabels: false = 선만. E = { hasTop, mt, tAll }
  const { opt, shapes, ann, layout } = C, tAll = E.tAll;
  const vband = (t0, t1) => ({ xref: 'x', yref: 'paper', x0: tx(t0), x1: tx(t1), y0: 0, y1: 1 });
  const EV = evtMerge(opt.events || []);
  EV.forEach(e => shapes.push(Object.assign({ type: 'line', layer: 'below', opacity: 0.6, line: { color: e.color, width: LINE_W.aux, dash: 'dot' } }, vband(e.t, e.t))));     // 0.80.1: 자료 선 아래 · 흐리게
  if (opt.evLabels === false || !EV.length) return null;
  // 0.90.2: 위 띠는 전체 구간 · 지금 구간 중 많이 필요한 쪽으로 잡음 (확대한 채 다시 그려도 전체 보기 이름표가 들어감)
  const base = E.hasTop ? E.mt - 8 : 0, L = evtLabelAnns(EV, opt.range || tAll, div, base), F = opt.range ? evtLabelAnns(EV, tAll, div, base) : L;
  const cap = Math.max(1, F.more ? EVT_ROWS : F.rows, L.more ? EVT_ROWS : L.rows), hasMore = !!(F.more || L.more); ann.push(...L.ann);
  layout.margin.t += (cap + (hasMore ? 1 : 0)) * EVT_ROW + 2;
  return { EV, base, cap, note: hasMore };
}
function spPanels(series) {      // 칸 번호 순서대로 묶고, 칸마다 쓰는 세로축(좌1 · 좌2 … · 우1 …)
  const nums = [...new Set(series.map(x => x.panel ?? 99))].sort((a, b) => a - b);
  const panels = nums.map(n => series.filter(x => (x.panel ?? 99) === n));
  const pAx = panels.map(ps => { const u = [...new Set(ps.map(x => x.axis || 'L1'))]; return { L: u.filter(a => a[0] === 'L').sort(), R: u.filter(a => a[0] === 'R').sort() }; });
  return { panels, pAx };
}
function spAria(div, series, opt) {      // 0.90.2 접근성: 화면 읽기 프로그램이 그래프 이름을 읽음
  div.setAttribute('role', 'figure');
  div.setAttribute('aria-label', opt.ariaLabel || `그래프: ${[...new Set(series.map(x => x.name))].slice(0, 12).join(', ')}`);
}
function spYAxes(C, panels, gap) {      // 칸마다 세로축을 만들고, 오른쪽 범례를 둘 칸(legP)을 돌려줌
  const { opt, pAx } = C, np = panels.length, legP = [];
  // 0.79.2 (§29 안 5, MATLAB 'evtts' 와 같은 배치): 신호가 둘 이상인 칸은 오른쪽 바깥에 작은 범례 (선 모양 · 색 + 이름). 개요(opt.legend)는 위 한 줄 그대로
  // 0.90.0 (설계 2026-12-15): 신호 2~4개인 칸은 선 오른쪽 끝에 이름 (endLabels), 5개 이상만 오른쪽 범례
  const legOn = !opt.legend && panels.some(ps => ps.length > 1);
  for (const ps of panels) for (const x of ps) x._endLab = !opt.legend && ps.length >= 2 && ps.length <= END_LAB_MAX;
  panels.forEach((ps, pi) => {
    const hi = 1 - pi / np - (pi > 0 ? gap / 2 : 0), lo = 1 - (pi + 1) / np + (pi < np - 1 ? gap / 2 : 0);
    const P = { ps, pi, hi, lo, first: null, pj: 0 };      // 0.77.4: 선 모양은 칸 전체에서 차례로 (왼쪽 · 오른쪽 축 첫 선이 둘 다 실선이 되지 않게)
    for (const a of [...pAx[pi].L, ...pAx[pi].R]) spYAxis(C, P, a);
    alignNice(C.pNice.splice(0));
    if (legOn && ps.length > END_LAB_MAX) legP.push({ hi, lo, ps });
  });
  return legP;
}
function stackPlot(div, series, opt = {}) {
  if (!series.length) { note(div, '신호를 선택하세요.'); return; }
  clearNote(div);
  const { panels, pAx } = spPanels(series), np = panels.length;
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
  const C = { opt, series, layout, shapes, ann, pAx, xDom, AXW, nR, plotH: height - mt - mb, st: { yi: 0, ci: 0, rankTW: 0 }, usedOf: spUsedColors(series), firstY: [], pNice: [] };
  spMargins(div, C, spYAxes(C, panels, gap));
  const tAll = spXAxes(C, hasTop), firstY = C.firstY;
  spCritBands(series, opt.range || tAll, shapes, ann);      // 판정 기준 띠 (0.80.2)
  spModeBands(opt, opt.range || tAll, shapes, ann);      // 조종방식 · 체계모드 배경
  const evL = spEvents(div, C, { hasTop, mt, tAll });
  ann.push(...endLabels(series, layout, opt.range || tAll, nR));
  const MD = markDeco(series, opt.marks); ann.push(...MD.ann);
  spAria(div, series, opt);
  const { data, reduced } = spTraces(series, opt.range, opt.modeColor);
  div._sp = { series, opt, busy: false, shapes: shapes.slice(), ann: ann.slice(), tAll, topY: firstY[0], evL };
  topDummy(data, div._sp); bandLegend(data, div._sp); data.push(...MD.tr);
  const cdeco = cursorDeco(div._cur);
  layout.shapes = shapes.concat(cdeco.shapes); layout.annotations = ann.concat(cdeco.ann, div._labels || []);
  div._is3d = false; ensureToolbar(div, !!opt.cursorEl);
  if (opt.hint) opt.hint.textContent = reduced ? '긴 구간은 줄여서(구간별 최소·최대) 표시합니다. 확대하면 원본 샘플로 다시 그립니다.' : '';
  themeLayout(layout); if (MINOR_IDS.has(div.id)) minorAxes(layout);
  plotOp(div, 'fig', () => Plotly.react(div, data, layout, plotConfig(div))).then(() => spAfterDraw(div));
}
function spAfterDraw(div) {      // 그린 뒤: 커서 · 이름표 누르기 · 글자 정리, 처음 한 번만 누르기 · 가리키기 · 확대 처리 연결
  if (!div.data) return;
  renderCursor(div);
  bindLabelClick(div);
  screenTidy(div);
  if (div._spBound) return;
  div._spBound = true;
  div.on('plotly_click', ev => {
    const sp = div._sp; if (!sp || !sp.opt.cursorEl || S.clickMode !== 'cursor' || !ev.points || !ev.points.length) return;
    addCursor(div, fromTx(ev.points[0].x));
  });
  div.on('plotly_hover', ev => { const p = ev.points && ev.points[0]; if (p && div._sp) setCursorTime(fromTx(p.x)); });
  div.on('plotly_relayout', ev => {
    const sp = div._sp; if (!sp) return;
    let r;
    if (ev['xaxis.autorange']) r = sp.opt.range || null;
    else if (ev['xaxis.range[0]'] !== undefined) r = [fromTx(ev['xaxis.range[0]']), fromTx(ev['xaxis.range[1]'])].sort((a, b) => a - b);
    else if (ev['xaxis.range']) r = ev['xaxis.range'].map(fromTx).sort((a, b) => a - b);
    else return;
    clearTimeout(sp.wheelT); sp.wheelT = setTimeout(() => { if (div._sp !== sp) return; if (sp.busy) { sp.pending = r; return; } spRedraw(div, r); }, 90);     // 휠을 연달아 굴리면 마지막 범위로 한 번 (v0.29)
  });
}
function spRelabel(div, sp, r) {      // 확대한 구간에 맞춰 선 끝 이름 · 사건 이름표 다시 배치 (0.90.2)
  const rr = r || sp.opt.range || sp.tAll, el = endLabels(sp.series, div.layout, rr, 0, true), keep = a => !/^endLab:/.test(a.name || '');
  div.layout.annotations = (div.layout.annotations || []).filter(keep).concat(el); sp.ann = sp.ann.filter(keep).concat(el);
  if (!sp.evL) return;
  const { EV, base, cap, note: hasMore } = sp.evL; let P = evtLabelAnns(EV, rr, div, base, cap); if (P.more && !hasMore) P = evtLabelAnns(EV, rr, div, base, cap - 1);
  const L = P.ann, ke = a => a.name !== 'evLab' && a.name !== 'evMore';
  div.layout.annotations = div.layout.annotations.filter(ke).concat(L); sp.ann = sp.ann.filter(ke).concat(L);
}
/* 확대·축소·이동: 보이는 구간의 자료만 다시 그림. 그리는 중에 들어온 휠·드래그는 버리지 않고, 끝난 뒤 마지막 범위로 한 번 더 그림
 * (버리면 화면 범위는 넓어졌는데 자료는 이전 좁은 구간만 남아 그래프가 사라진 것처럼 보였음) */
function spRedraw(div, r) {
  const sp = div._sp; if (!sp) return;
  if (div.id === 'tsPlot') { setView(r, 'ts'); renderTsStats(sp.series, r); renderTsSummary(r); }
  const { data: rd, reduced: rRed } = spTraces(sp.series, r, sp.opt.modeColor);
  topDummy(rd, sp); bandLegend(rd, sp); rd.push(...markDeco(sp.series, sp.opt.marks).tr);
  if (sp.opt.rel) Object.assign(div.layout.xaxis, relTicks(r || sp.opt.range || sp.tAll, sp.opt.rel));      // 확대해도 기준 초 눈금
  if (div.layout.xaxis2 && sp.opt.xTop) { const rr = r || sp.tAll; Object.assign(div.layout.xaxis2, secTicks(rr, sp.opt.xTop, sp.opt.rel), { range: [tx(rr[0]), tx(rr[1])] }); }
  if (sp.opt.hint) sp.opt.hint.textContent = rRed ? '긴 구간은 줄여서(구간별 최소·최대) 표시합니다. 더 확대하면 원본 샘플로 그립니다.' : '원본 샘플 해상도로 표시 중';
  spRelabel(div, sp, r);
  sp.busy = true; sp.drawn = r;
  plotOp(div, 'fig', () => Plotly.react(div, rd, div.layout)).then(() => {
    sp.busy = false; screenTidy(div);
    if (sp.pending !== undefined) { const p = sp.pending; sp.pending = undefined; if (div._sp === sp && JSON.stringify(p) !== JSON.stringify(sp.drawn)) spRedraw(div, p); }
  }, () => { sp.busy = false; sp.pending = undefined; });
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
    for (const y of s.yIncl || []) if (isFinite(y)) { if (y < mn) mn = y; if (y > mx) mx = y; }      // 0.94.0: 오차 칸 허용 띠가 다 보이게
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
/* 체계모드 배경색 범례 (v0.63, 사용자 요청): 모드마다 보이지 않는 점 하나 = 범례 칸 (색 상자 + 이름) */
function bandLegend(data, sp) {
  const M = sp.opt.sysBands && sp.opt.legend ? sysModeStats() : null; if (!M) return;
  M.values.forEach((v, k) => data.push({ type: 'scatter', mode: 'markers', x: [null], y: [null], yaxis: sp.topY, hoverinfo: 'skip', name: /모드$/.test(sysModeName(v)) ? sysModeName(v) : `${sysModeName(v)}모드`,      // v0.64: '지상모드 · 이륙모드 …' (사용자 요청)
    legendrank: 2000 + k,
    marker: { symbol: 'square', size: 13, color: sysColor(v), opacity: 0.45, line: { color: sysColor(v), width: LINE_W.aux } } }));
}
/* 선택 구간 통계 (시험점 정상상태 평균 등): 그려진 신호마다 원본 샘플로 */
// 0.90.1 시간 그래프 아래 한 줄 요약 (verdict.js rangeSummaryOn): 보이는 구간 (확대 · 이동하면 다시)
function renderTsSummary(r) {
  const el = $('#tsSummary'), sp = $('#tsPlot')._sp; if (!el) return;
  el.textContent = sp && S.grid ? rangeSummaryOn(verdictData(), r || sp.tAll) : '';
}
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
  el.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><b>구간 통계</b><span class="pill">${fmtT(r[0])}~${fmtT(r[1])} · ${fmtDur(r[1] - r[0])}</span>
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
    `<select data-add="${ri}|${sd}" title="${sd === 'L' ? '왼쪽' : '오른쪽'} 세로축에 신호 넣기 (고르면 바로 그립니다)"><option value="">＋ 추가</option>${opt([...r.L, ...r.R])}</select></div>`;
  el.innerHTML = rows.map((r, ri) => `<div class="axrow">${r.title ? `<span class="axno">${esc(r.title)}</span>` : ''}<div class="axsides">${side(r, ri, 'L')}${side(r, ri, 'R')}</div></div>`).join('') +
    (cb.addRow ? `<div class="axed"><span class="axlab">＋ 새 칸</span><select data-addrow="1" title="아래에 새 칸을 만들고 그 왼쪽 세로축에 넣기"><option value="">신호 고르기</option>${opt([])}</select></div>` : '');
  el.onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; const [ri, sd, k] = b.dataset.rm.split('|'); cb.rm(+ri, sd, k); };
  el.onchange = e => { const s = e.target.closest('select'); if (!s || !s.value) return;
    if (s.dataset.addrow) cb.addRow(s.value); else { const [ri, sd] = s.dataset.add.split('|'); cb.add(+ri, sd, s.value); } };
}
/* 한 칸 하나의 축 모델 {L, R} (개요·교차 그래프·고도 프로필) */
/* 0.94.6: 받은 축 모델은 고치지 않고 새 모델을 onChange(새 모델) 로 넘김 — 부른 쪽이 주인 함수(viewSet 등)로 넣음 */
function axisChips(el, model, onChange, o) {
  const put = (sd, L) => onChange(Object.assign({}, model, { [sd]: L }));
  panelAxisEd(el, [model], { add: (ri, sd, k) => { const od = sd === 'L' ? 'R' : 'L'; onChange(Object.assign({}, model, { [sd]: model[sd].filter(x => S.sig[x] && x !== k).concat(k), [od]: model[od].filter(x => x !== k) })); },
    rm: (ri, sd, k) => put(sd, model[sd].filter(x => S.sig[x] && x !== k)) }, o);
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
