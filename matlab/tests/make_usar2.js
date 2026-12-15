'use strict';
/* M5 (v0.60): v0.52 판정(이륙 포기 · 복행 · 착륙 퍼포이징 · 지상 루프) 독립 확인용 예제 만들기
 *   node matlab/tests/make_usar2.js          → examples/usar2_case.json · usar2_grid.csv 를 덮어씀
 *   node matlab/tests/make_usar2.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(usar2.js detectRTO · detectGA · ldDynOn, 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 분석해
 * 공통 시간축 CSV(fta_read_grid 형식)와 '설정 + HTML 결과' JSON 을 씀. MATLAB fta_usar2 · Python usar2_check.py 가
 * 같은 CSV 로 따로 다시 계산해 이 결과와 비교한다. 활주로는 HTML 설정에 넣는 것과 같은 꼴(cfg.runways: 이름 · 양 끝 위경도)
 * — 북쪽으로 놓인 3000 m (위도 37°). 남은 활주로 · 중심선 편차 · 복행 지점(시단 거리 · 편차) · 지상 루프 방향 차이가 이 활주로로 계산됨.
 *
 * 비행 (dt 0.1 s, 0 ~ 360 s)
 *   0 ~ 60   이륙 포기: t=10 브레이크 해제 · 자동이륙(0x52) 2 m/s² 가속 → t=30 이륙중지(0x58) 4 m/s² 감속 → t=40 정지
 *            1번 끝 + 100 m 에서 출발, 600 m 가며 중심선에서 오른쪽으로 4 m 까지 밀림 → 정지점 시단 700 m · 남은 활주로 2300 m
 *   60 ~ 90  고속활주(0x51, 최대 70 km/h) — 방식 신호로 빠져야 함
 *   100 ~ 115 이륙 활주 → t=115 이륙
 *   공중: 150 m 까지 상승 → 3 m/s 강하 → t=185 복행 방식(0x54) 30 m → t=190 최저 25 m → 4 m/s 상승 165 m
 *         → 3 m/s 강하 → t=270 최저 30 m (방식 신호 없음, 높이로 찾음) → 2 m/s 상승 70 m → 3.5 m/s 강하 → t=310 접지
 *         복행 최저점은 둘 다 시단 1000 m 위 (#1 은 중심선 왼쪽 6 m, #2 는 오른쪽 2 m), 접지는 시단 300 m
 *   310 ~ 330 착륙 활주 3 m/s² 감속, 피치 3·sin(2πx/4) 12 s (퍼포이징), 기수 350° → 8 °/s 로 30° (360° 넘김) */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
ctx.document = { addEventListener() {} };
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'geo.js', 'cfg.js', 'modea.js', 'verdict.js', 'limits.js', 'usar2.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
delete ctx.document;
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.1, T = 360, N = Math.round(T / DT) + 1, T0 = 7200, LA = 37, LO = 127, KX = 111320 * Math.cos(LA * Math.PI / 180);
const RWY = { name: '시험', lat1: LA, lon1: LO, lat2: +(LA + 3000 / 111320).toFixed(8), lon2: LO };
const t = new Float64Array(N), C = { gs: [], mode: [], brake: [], radalt: [], pitch: [], hdg: [], cas: [], st: [], lat: [], lon: [] };
const hAir = x => x < 145 ? 5 * (x - 115) : x < 185 ? 150 - 3 * (x - 145) : x < 190 ? 30 - (x - 185) : x < 225 ? 25 + 4 * (x - 190)
  : x < 270 ? 165 - 3 * (x - 225) : x < 290 ? 30 + 2 * (x - 270) : Math.max(0, 70 - 3.5 * (x - 290));
const r4 = v => Math.round(v * 1e4) / 1e4;
for (let i = 0; i < N; i++) {
  const x = i * DT; t[i] = x; let gs = 0, m = 80, br = x >= 10 ? 1 : 0, h = 0, p = 0, hd = 350, st = 1, al = 100, cr = 0;
  if (x >= 10 && x < 30) { gs = 2 * (x - 10); m = 82; al = 100 + (x - 10) ** 2; } else if (x >= 30 && x < 40) { gs = 40 - 4 * (x - 30); m = 88; al = 500 + 40 * (x - 30) - 2 * (x - 30) ** 2; } else if (x >= 40 && x < 60) { m = 88; al = 700; }
  else if (x >= 60 && x < 90) { m = 81; const y = x - 60; gs = (y < 10 ? 1.944 * y : y < 20 ? 19.44 - 1.944 * (y - 10) : 0); al = 700; }
  else if (x >= 90 && x < 115) { if (x >= 100) { m = 82; gs = 4 * (x - 100); p = x >= 112 ? 2 * (x - 112) : 0; al = 100 + 2 * (x - 100) ** 2; } else al = 100; }
  else if (x >= 115 && x < 310) { st = 0; gs = 60; h = hAir(x); p = 3; m = x >= 185 && x < 205 ? 84 : 85;
    if (x < 200) { al = 1000 + 60 * (x - 190); cr = -6; } else if (x < 290) { al = 1000 + 60 * (x - 270); cr = 2; } else al = 300 + 60 * (x - 310); }
  else if (x >= 310) { const y = x - 310; gs = Math.max(0, 60 - 3 * y); m = 85; p = y <= 12 ? 3 * Math.sin(2 * Math.PI * y / 4) : 0; hd = (350 + (y < 5 ? 0 : y < 10 ? 8 * (y - 5) : 40)) % 360; al = 300 + (y < 20 ? 60 * y - 1.5 * y * y : 600); }
  if (x < 60) cr = (al - 100) / 150;            // 이륙 포기: 600 m 가며 오른쪽 4 m
  C.gs.push(r4(gs * 3.6)); C.mode.push(m); C.brake.push(br); C.radalt.push(r4(h)); C.pitch.push(r4(p)); C.hdg.push(r4(hd)); C.cas.push(r4(gs * 3.6)); C.st.push(st);
  C.lat.push(+(LA + al / 111320).toFixed(8)); C.lon.push(+(LO + cr / KX).toFixed(8));
}
const cfg = Object.assign({}, X.DEF_CFG, { atoMode: '82', rtoMode: '', rtoGs: 60, brakeRel: 1, rollGs: 30, stopGs: 30, fullStopGs: 5, gsBridge: 10,
  gaMode: '', gaMaxH: 60, gaClimb: 30, gaGrad: 3.3, gaMinH: 0, acDh: 20, accAsd: 500, porpAmp: 2, porpCyc: 2, gloopRate: 5, gloopHdg: 20, hdgVar: 0, maxGap: 0, accCross: 3, rwyWidth: 45,
  modeTable: '0x50 지상\n0x51 고속활주\n0x52 자동이륙\n0x54 복행\n0x55 진입\n0x58 이륙중지', runways: [RWY] });
const v = {}; for (const k of ['gs', 'mode', 'brake', 'radalt', 'pitch', 'hdg', 'cas', 'lat', 'lon']) v[k] = Float64Array.from(C[k]);
const grid = { N, dt: DT, hz: 10, t, v }, sg = k => ({ t, v: v[k], n: N, mdt: DT });
const D = { grid, sig: { pitch: sg('pitch'), hdg: sg('hdg'), cas: sg('cas'), gs: sg('gs'), lat: sg('lat'), lon: sg('lon') }, cfg, st: Int8Array.from(C.st) };
const iD = Math.round(310 / DT), iS = Math.round(330 / DT), GL = X.pickRunwayIn(X.runwaysOf(cfg), v.lat[iD], v.lon[iD]);
const e = { type: 'ld', pts: { D: { t: t[iD] } }, D: iD, E: N - 1, stop: { i: iS }, bounce: { n: 0 }, rwy: GL, dir: X.rwyDirOn(grid, GL, iD, iS) };
const R = X.detectRTO(D), A = X.detectGA(D), L = X.ldDynOn(e, D);
const n = x => (typeof x === 'number' && isFinite(x)) ? +x.toFixed(6) : null, ix = i => i >= 0 ? i + 1 : null;    // 행 번호는 1부터 (MATLAB 과 같게)
const out = {
  about: 'M5 v0.52 판정 독립 확인 예제 — matlab/tests/make_usar2.js 가 HTML usar2.js 로 만듦. 행 번호는 1부터, 속도 km/h, 높이 m.',
  grid: { hz: 10, dt: DT, points: N, start: T0, columns: { lat: '위도[°]', lon: '경도[°]', gs: 'Ground Speed[km/h]', mode: '비행조종방식', brake: '브레이크 해제 신호', radalt: '레이더 고도계[m]', pitch: '피치각[°]', hdg: '기수 방위[°]', cas: '대기속도 CAS[km/h]', st: '지상 상태 (1 = 지상)' } },
  cfg: Object.fromEntries(['atoMode', 'rtoMode', 'rtoGs', 'brakeRel', 'rollGs', 'stopGs', 'fullStopGs', 'gsBridge', 'gaMode', 'gaMaxH', 'gaClimb', 'gaGrad', 'gaMinH', 'acDh', 'accAsd',
    'porpAmp', 'porpCyc', 'gloopRate', 'gloopHdg', 'hdgVar', 'modeTable', 'accRule', 'accCross', 'rwyWidth', 'runways'].map(k => [k, cfg[k]])),
  landing: { touchdown: ix(iD), stop: ix(iS), end: ix(N - 1), bounces: 0 },      // 활주로 · 방향은 확인하는 쪽이 cfg.runways 와 위경도로 찾음
  html: {
    rto: R.map(r => ({ start: ix(r.a), startBy: r.aBy, decision: ix(r.d), decisionBy: r.dBy, stop: ix(r.s), stopBy: r.sName, peak: ix(r.pk), vmax: n(r.vmax), vDecision: n(r.vDec), asDecision: n(r.asDec),
      accelStop: n(r.asd), stopDist: n(r.stopDist), tStop: n(r.tStop), decel: n(r.decel), runway: r.rwy ? r.rwy.label : null, dir: r.dir, remain: n(r.remain), maxCross: n(r.maxCross), estimated: r.est })),
    ga: A.map(a => ({ start: ix(a.ini), startBy: a.by, min: ix(a.m), climbEnd: ix(a.k2), hStart: n(a.hIni), hMin: n(a.hMin), loss: n(a.loss), gradient: n(a.grad), dist: n(a.dist), tClimb: n(a.tClimb), vmin: n(a.vmin), runway: a.rwy ? a.rwy.label : null, along: n(a.along), cross: n(a.cross) })),
    dynamics: { runway: GL ? GL.label : null, dir: e.dir, porpoise: { swings: L.porp.swings, cycles: L.porp.cycles, maxPP: n(L.porp.maxPP), amp: L.porp.amp }, groundLoop: { maxRate: n(L.gloop.rate), maxDev: n(L.gloop.dev) } },
  },
};
// 판정 (usar2.js ldDynRowsOn · rtoGaRowsOn 과 같은 규칙, 활주로 없는 줄은 뺌) — vdUpper · vdLower 는 verdict.js 것 그대로
const V = [], st = s => ({ ok: '적합', bad: '부적합', warn: '주의', hold: '판정 보류', na: '기준 없음' })[s];
for (const r of R) {
  const nm = `이륙 포기 #${R.indexOf(r) + 1}`, lim = +cfg.accCross > 0 ? +cfg.accCross : r.rwy && +cfg.rwyWidth > 0 ? +cfg.rwyWidth / 2 : 0;
  V.push({ ev: nm, item: '가속-정지 거리', value: n(r.asd), st: st(X.vdUpper(r.asd, NaN, +cfg.accAsd, cfg.accRule)) });
  V.push({ ev: nm, item: '남은 활주로', value: n(r.remain), st: st(!r.rwy || !isFinite(r.remain) ? 'na' : r.remain >= 0 ? 'ok' : 'bad') });
  V.push({ ev: nm, item: '최대 중심선 편차', value: n(Math.abs(r.maxCross)), st: st(X.vdUpper(Math.abs(r.maxCross), NaN, lim, cfg.accRule)) });
}
for (const a of A) {
  const nm = `복행 #${A.indexOf(a) + 1}`, dh = +cfg.acDh;
  V.push({ ev: nm, item: '복행 시작 높이', value: n(a.hIni), st: st(dh > 0 && isFinite(a.hIni) ? (a.hIni >= dh ? 'ok' : 'warn') : 'na') });
  V.push({ ev: nm, item: '최저 높이', value: n(a.hMin), st: st(+cfg.gaMinH > 0 ? (a.hMin >= +cfg.gaMinH ? 'ok' : 'bad') : 'ok') });
  V.push({ ev: nm, item: '상승 구배', value: n(a.grad), st: st(isFinite(a.grad) ? X.vdLower(a.grad, NaN, +cfg.gaGrad, cfg.accRule) : 'hold') });
}
V.push({ ev: '착륙 #1', item: '퍼포이징', value: L.porp.cycles, st: st(L.porp.cycles >= (+cfg.porpCyc || 2) ? 'warn' : 'ok') });
V.push({ ev: '착륙 #1', item: '지상 루프 변화율', value: n(L.gloop.rate), st: st(+cfg.gloopRate > 0 ? (isFinite(L.gloop.rate) ? (L.gloop.rate > +cfg.gloopRate ? 'warn' : 'ok') : 'na') : 'na') });
V.push({ ev: '착륙 #1', item: '지상 루프 방향 차이', value: n(L.gloop.dev), st: st(+cfg.gloopHdg > 0 ? (L.gloop.dev > +cfg.gloopHdg ? 'warn' : 'ok') : 'na') });
out.html.verdict = V;

const cols = Object.keys(out.grid.columns), hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const phase = i => C.st[i] ? (C.gs[i] > 0 ? 'roll' : 'taxi') : 'air';
let csv = ['time_abs_s', 'time', 'phase', ...cols.map(k => out.grid.columns[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [(T0 + t[i]).toFixed(4), hms(T0 + t[i]), phase(i), ...cols.map(k => C[k][i])].join(',') + '\n';
const json = JSON.stringify(out, null, 2) + '\n', fj = path.join(EX, 'usar2_case.json'), fc = path.join(EX, 'usar2_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? 'usar2 예제: HTML 결과와 같음' : 'usar2 예제가 지금 HTML 결과와 다름 — node matlab/tests/make_usar2.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
console.log(`examples/usar2_case.json · usar2_grid.csv: 이륙 포기 ${R.length} · 복행 ${A.length} · 퍼포이징 ${L.porp.cycles}주기 · 지상 루프 ${n(L.gloop.rate)} °/s`);
