'use strict';
/* v0.75: 비행 성능 (perf.js) MATLAB 대조용 예제 만들기
 *   node matlab/tests/make_perf.js          → examples/perf_record.json · perf_grid.csv 를 덮어씀
 *   node matlab/tests/make_perf.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(perf.js perfRecOn, 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 계산해 fta_read 가 읽는 분석 기록
 * (비행 성능 · 열 이름 · 설정만)과 공통 시간축 CSV 를 씀. MATLAB fta_perf 가 같은 CSV 로 다시 계산해 fta_compare 로 기록
 * results.perf 와 비교한다 (fta_selftest).
 *
 * 비행 (공통 시간축 2 Hz, x = 0 ~ 3000 s, 절대 시각 40000 + x) — 모든 값은 CSV 와 같게 4자리로 반올림한 뒤 계산
 *   구간: 지상 0 ~ 100 · 이륙 활주 100 ~ 130 · 이륙 상승 130 ~ 145 · 비행 145 ~ 2700 · 최종 접근 2700 ~ 2800 · 착륙 활주 2800 ~ 2850 · 지상
 *   고도: 130 ~ 1330 s 상승 h = 2500(1 − e^(−0.002(x−130))) (상승률 5 − 0.002h, 수직 속도 열 없음 → 기압고도 미분)
 *         → 2400 s 까지 순항 (±0.4 m 흔들림) → 하강 −5 m/s → 2800 s 접지 뒤 0
 *   EAS 열만 (TAS = EAS ÷ √σ): 상승 TAS 150, 순항 TAS 180 (1330 ~ 1800) · 200 (1800 ~ 2400), 하강 160 km/h
 *   외기: 표준 + 8 + 1.5 sin(x/200) °C.  스로틀 10 / 90 / 60 / 70 / 20, 회전수 2000 √θ (1 + 0.01 sin(x/37)) · 토크 100 δ
 *   연료: 유량 300 L/h (상승 380) · 연료 온도 20 °C · 좌우 연료량이 유량계 소모대로 줄어듦. 기준중량 2900 kg + 임무장비 60 · 40 kg · 기준 중량 3500 kg (중량 환산) */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'geo.js', 'cfg.js', 'valid.js', 'verdict.js', 'evtgeom.js', 'fuel.js', 'perf.js', 'record.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.5, TX = 3000, N = Math.round(TX / DT) + 1, T0 = 40000;
const r4 = v => Math.round(v * 1e4) / 1e4;
const xs = Array.from({ length: N }, (_, i) => i * DT), t = Float64Array.from(xs, x => T0 + x);
const phaseOf = x => x < 100 ? 'taxi' : x < 130 ? 'to_roll' : x < 145 ? 'to_air' : x < 2700 ? 'air' : x < 2800 ? 'appr' : x < 2850 ? 'ld_roll' : 'taxi';
const H1 = 2500 * (1 - Math.exp(-2.4));
const altOf = x => x < 130 ? 0 : x <= 1330 ? 2500 * (1 - Math.exp(-0.002 * (x - 130))) : x < 2400 ? H1 + 0.4 * Math.sin(x / 13) : x < 2800 ? H1 - 5 * (x - 2400) : 0;
const tasOf = x => x < 100 ? 0 : x < 130 ? (x - 100) * 4 : x <= 1330 ? 150 : x < 1800 ? 180 : x < 2400 ? 200 : x < 2850 ? 160 : 10;
const Ts = h => 288.15 - 0.0065 * h, dl = h => Math.pow(1 - 2.25577e-5 * h, 5.25588);
const oatOf = x => Ts(altOf(x)) - 273.15 + 8 + 1.5 * Math.sin(x / 200);
const thrOf = x => x < 100 || x >= 2850 ? 10 : x <= 1330 ? 90 : x < 1800 ? 60 : x < 2400 ? 70 : 20;
const v = {};
v.alt_msl = Float64Array.from(xs, x => r4(altOf(x)));
v.oat = Float64Array.from(xs, x => r4(oatOf(x)));
v.eas = Float64Array.from(xs, (x, i) => { const th = (v.oat[i] + 273.15) / 288.15, sg = dl(v.alt_msl[i]) / th; return r4(tasOf(x) * Math.sqrt(sg)); });
v.gs = Float64Array.from(xs, x => r4(tasOf(x) + 15));
v.thr = Float64Array.from(xs, x => thrOf(x));
v.rpm = Float64Array.from(xs, (x, i) => r4(2000 * Math.sqrt((v.oat[i] + 273.15) / 288.15) * (1 + 0.01 * Math.sin(x / 37))));
v.trq = Float64Array.from(xs, (x, i) => r4(100 * dl(v.alt_msl[i])));
v.ff = Float64Array.from(xs, x => x >= 130 && x <= 1330 ? 380 : 300);
v.fuel_t = new Float64Array(N).fill(20);
const kg = X.fuelRhoOn(800, 20) / 1000;
let K = 0; v.fuel_l = new Float64Array(N); v.fuel_r = new Float64Array(N);
for (let i = 0; i < N; i++) { if (i) K += (v.ff[i - 1] + v.ff[i]) / 2 * kg * DT / 3600; v.fuel_l[i] = r4(400 - K / 2); v.fuel_r[i] = r4(380 - K / 2); }
const ph = xs.map(phaseOf), st = Int8Array.from(ph, p => (p === 'to_air' || p === 'air' || p === 'appr' ? 0 : 1));
const cfg = Object.assign({}, X.DEF_CFG, { fuelRho15: 800, fuelGaugeWin: 5, fuelRhoGauge: false, acBaseW: 2900, acPay1: 60, acPay3: 40, perfWref: 3500, cruMin: 120 });      // 0.91.0: 기준중량 2900 + 임무장비 60 + 40 = 예전 3000 과 같은 값
const grid = { N, dt: DT, hz: 1 / DT, t, v };
const sig = Object.fromEntries(['fuel_l', 'fuel_r'].map(k => [k, { t, v: v[k], n: N, kind: 'cont', mdt: DT }]));
const D = { grid, sig, cfg, st };
const perf = X.perfRecOn(D);
const HEAD = { alt_msl: '해발/기압 고도[m]', oat: '외기온도[°C]', eas: 'EAS[km/h]', gs: '대지속도[km/h]', thr: '스로틀·파워 레버', rpm: '엔진 회전수[rpm]', trq: '엔진 토크',
  ff: '연료 유량[L/h]', fuel_t: '연료 온도[°C]', fuel_l: '연료량 좌[kg]', fuel_r: '연료량 우[kg]' };
const PK = ['fuelRho15', 'fuelGaugeWin', 'fuelRhoGauge', 'acBaseW', 'acPay1', 'acPay2', 'acPay3', 'acPay4', 'cruVs', 'cruDv', 'cruDh', 'cruMin', 'clbMin', 'clbDur', 'clbBin', 'perfWref', 'engBin'];
const rec = {
  type: 'flight-test-analysis-record', appVersion: '0.75.0', created: '2026-12-10T00:00:00.000Z',
  about: 'v0.75 비행 성능 MATLAB 대조 예제 — matlab/tests/make_perf.js 가 HTML perf.js 로 만듦 (기록 칸은 비행 성능 · 열 이름 · 설정만)',
  testInfo: { no: 'FT-PERF-01' },
  profile: { cfg: Object.fromEntries(PK.map(k => [k, cfg[k]])) },
  results: { grid: { hz: grid.hz, dt: DT, points: N, start: T0, columns: HEAD }, takeoffs: [], landings: [], flights: [], perf },
  verdict: [], missing: [],
};
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const keys = Object.keys(HEAD), cell = x => isFinite(x) ? +x.toFixed(4) : '';
let csv = '﻿' + ['time_abs_s', 'time', 'phase', ...keys.map(k => HEAD[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [t[i].toFixed(4), hms(t[i]), ph[i], ...keys.map(k => cell(v[k][i]))].join(',') + '\n';
const json = JSON.stringify(rec, null, 2) + '\n', fj = path.join(EX, 'perf_record.json'), fc = path.join(EX, 'perf_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? '비행 성능 예제: HTML 결과와 같음' : '비행 성능 예제가 지금 HTML 결과와 다름 — node matlab/tests/make_perf.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
const C = perf.climb.ceiling || {};
console.log(`examples/perf_record.json · perf_grid.csv: 순항 ${perf.cruise.length} (최대 비항속 TAS ${perf.bestCruise}) · 상승 ${perf.climb.segments.length} · 칸 ${perf.climb.bins.length} · 실용 ${C.service} m · 절대 ${C.absolute} m (중량 환산 ${C.weightCorrected}) · 하강 ${perf.descent.length} · 엔진 ${perf.engine.length} · ISA 차 ${perf.atmosphere.isaDevMean}`);
