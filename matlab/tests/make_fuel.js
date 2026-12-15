'use strict';
/* v0.74: 연료 소모 (fuel.js) MATLAB 대조용 예제 만들기
 *   node matlab/tests/make_fuel.js          → examples/fuel_record.json · fuel_grid.csv 를 덮어씀
 *   node matlab/tests/make_fuel.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(fuel.js fuelOn · record.js fuelRecOn, 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 계산해
 * fta_read 가 읽는 분석 기록(연료 · 이착륙 지점 · 공통 시간축 열 이름만)과 공통 시간축 CSV 를 씀.
 * MATLAB fta_fuel 이 같은 CSV 로 다시 계산해 fta_compare 로 기록 results.fuel 과 비교한다 (fta_selftest).
 *
 * 비행 (공통 시간축 2 Hz, x = 0 ~ 2400 s, 절대 시각 30000 + x)
 *   조종방식 (원본 1 Hz, x = k + 0.3): 1 지상 → 100 ~ 104 자동이륙(2)을 잠깐 켰다 끔 (지상 점검) → 250 ~ 400 자동이륙(2)
 *            → 400 임무(3) → 1900 ~ 2160 자동착륙(9) → 지상(1)
 *   체계모드 (원본 1 Hz, x = k + 0.3): 1 지상 → 300 이륙(2) → 400 임무(3) → 2000 착륙(4) → 2150 지상(1)
 *            공통 시간축은 직전 값 유지 → 구간 끝이 원본(HTML 체계모드 줄)과 0.2 s 다름
 *   이착륙: 활주 시작 300 · 이륙 330 · 이륙 완료 345 · 접지 2100 · 정지 2140
 *   유량: 지상 180 L/h, 공중 300 + 80·sin(2πx/600), 1200 ~ 1210 빈칸.  연료 온도 18 + 14·x/2400 + 2·sin(x/150), 800 ~ 805 빈칸
 *   연료량: 15 °C 밀도 805 로 계산한 실제 소모(설정 800 과 다름 → 차이 · 연료량으로 본 ρ15 ≈ 805) 를 좌 · 우 반씩, 좌에 ±0.3 kg 흔들림 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'geo.js', 'cfg.js', 'valid.js', 'evtgeom.js', 'fuel.js', 'record.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.5, TX = 2400, N = Math.round(TX / DT) + 1, T0 = 30000, RHO_TRUE = 805;
const r4 = v => Math.round(v * 1e4) / 1e4;
const modeOf = x => x < 100 ? 1 : x < 104 ? 2 : x < 250 ? 1 : x < 400 ? 2 : x < 1900 ? 3 : x < 2160 ? 9 : 1;
const sysOf = x => x < 300 ? 1 : x < 400 ? 2 : x < 2000 ? 3 : x < 2150 ? 4 : 1;
const ffOf = x => x >= 1200 && x < 1210 ? NaN : x < 300 || x >= 2150 ? 180 : r4(300 + 80 * Math.sin(2 * Math.PI * x / 600));
const tOf = x => x >= 800 && x < 805 ? NaN : r4(18 + 14 * x / 2400 + 2 * Math.sin(x / 150));
// 원본 1 Hz 상태 신호 (x = k + 0.3) 와 공통 시간축의 직전 값 유지
const raw = f => { const t = [], v = []; for (let k = 0; k + 0.3 <= TX; k++) { t.push(T0 + k + 0.3); v.push(f(k + 0.3)); } return { t: Float64Array.from(t), v: Float64Array.from(v), n: t.length }; };
const hold = s => Float64Array.from({ length: N }, (_, i) => { const x = i * DT + 1e-9; return x < 0.3 ? NaN : s.v[Math.floor(x - 0.3)]; });
const t = Float64Array.from({ length: N }, (_, i) => T0 + i * DT), xs = Array.from({ length: N }, (_, i) => i * DT);
const sMode = raw(modeOf), sSys = raw(sysOf);
const v = { ff: Float64Array.from(xs, ffOf), fuel_t: Float64Array.from(xs, tOf), mode: hold(sMode), sysmode: hold(sSys) };
// 실제 소모: ρ15 805 · 빈칸은 앞 값으로 메워 적분 (연료량 게이지는 빈칸 없이 줄어듦)
let K = 0, fPrev = 180, tPrev = 18; const L = new Float64Array(N), R = new Float64Array(N);
for (let i = 0; i < N; i++) {
  const f = isFinite(v.ff[i]) ? v.ff[i] : fPrev, T = isFinite(v.fuel_t[i]) ? v.fuel_t[i] : tPrev;
  if (i) K += (fPrev * X.fuelRhoOn(RHO_TRUE, tPrev) + f * X.fuelRhoOn(RHO_TRUE, T)) / 2000 * DT / 3600;
  fPrev = f; tPrev = T;
  L[i] = r4(900 - K / 2 + 0.3 * Math.sin(xs[i] * 7.3)); R[i] = r4(850 - K / 2);
}
v.fuel_l = L; v.fuel_r = R;
const cfg = Object.assign({}, X.DEF_CFG, { atoMode: '2', aldMode: '9', fuelRho15: 800, fuelGaugeWin: 5, fuelRhoGauge: false });
const ix = x => Math.round(x / DT), pt = x => ({ i: ix(x), t: T0 + x });
const ev = { TO: [{ type: 'to', k: 1, R: ix(300), L: ix(330), C: ix(345), pts: { R: pt(300), L: pt(330), C: pt(345) } }],
  LD: [{ type: 'ld', k: 1, A: -1, D: ix(2100), E: ix(2140), pts: { A: null, D: pt(2100), E: pt(2140) } }] };
const grid = { N, dt: DT, hz: 1 / DT, t, v };
const D = { grid, sig: { mode: sMode, sysmode: sSys }, cfg, ev };
const fuel = X.fuelRecOn(D);
const HEAD = { ff: '연료 유량[L/h]', fuel_t: '연료 온도[°C]', fuel_l: '연료량 좌[kg]', fuel_r: '연료량 우[kg]', mode: '비행조종방식', sysmode: '체계모드' };
const P = p => p ? { i: p.i, t: p.t } : null;
const rec = {
  type: 'flight-test-analysis-record', appVersion: '0.74.0', created: '2026-12-10T00:00:00.000Z',
  about: 'v0.74 연료 소모 MATLAB 대조 예제 — matlab/tests/make_fuel.js 가 HTML fuel.js 로 만듦 (기록 칸은 연료 · 이착륙 지점 · 열 이름만)',
  testInfo: { no: 'FT-FUEL-01' },
  profile: { cfg: Object.fromEntries(['atoMode', 'aldMode', 'fuelRho15', 'fuelGaugeWin', 'fuelRhoGauge', 'sysTable', 'modeTable', 'gsBridge'].map(k => [k, cfg[k]])) },
  results: {
    grid: { hz: grid.hz, dt: DT, points: N, start: T0, columns: HEAD },
    takeoffs: ev.TO.map(e => ({ k: e.k, rollStart: P(e.pts.R), liftoff: P(e.pts.L), complete: P(e.pts.C) })),
    landings: ev.LD.map(e => ({ k: e.k, gate: null, touchdown: P(e.pts.D), rollEnd: P(e.pts.E) })),
    flights: [], fuel,
  },
  verdict: [], missing: [],
};
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const keys = Object.keys(HEAD), cell = x => isFinite(x) ? +x.toFixed(4) : '';
let csv = '﻿' + ['time_abs_s', 'time', 'phase', ...keys.map(k => HEAD[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [t[i].toFixed(4), hms(t[i]), xs[i] >= 330 && xs[i] < 2100 ? '공중' : '지상', ...keys.map(k => cell(v[k][i]))].join(',') + '\n';
const json = JSON.stringify(rec, null, 2) + '\n', fj = path.join(EX, 'fuel_record.json'), fc = path.join(EX, 'fuel_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? '연료 예제: HTML 결과와 같음' : '연료 예제가 지금 HTML 결과와 다름 — node matlab/tests/make_fuel.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
const f0 = fuel.rows[0];
console.log(`examples/fuel_record.json · fuel_grid.csv: 비행 전체 ${fuel.window.basis} ${fuel.window.start} ~ ${fuel.window.end} · ${f0.kgh} kg/h · ${f0.kg} kg · 감소 ${f0.gaugeDrop} kg · 연료량으로 본 ρ15 ${fuel.rho15Gauge} · 줄 ${fuel.rows.length}`);
