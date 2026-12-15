'use strict';
/* v0.79: 시험 계획 대비 실적 (plan.js) MATLAB 대조용 예제 만들기
 *   node matlab/tests/make_plan.js          → examples/plan_record.json · plan_grid.csv 를 덮어씀
 *   node matlab/tests/make_plan.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(plan.js planRecOn, 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 계산해
 * fta_read 가 읽는 분석 기록(계획 · 열 이름만, 설정 testPlan 포함)과 공통 시간축 CSV 를 씀.
 * MATLAB fta_plan 이 같은 CSV · 기록 설정으로 다시 계산해 fta_compare 로 기록 results.plan 과 비교한다 (fta_selftest).
 *
 * 비행 (공통 시간축 2 Hz, x = 0 ~ 1500 s, 절대 시각 50000 + x)
 *   구간: 0 ~ 100 지상 → 100 ~ 1400 공중 → 지상.  조종방식 3, 800 ~ 1000 s 만 5
 *   고도  100 ~ 400 상승 0 → 1000 m, 400 ~ 700 1000 m (± 5 sin), 700 ~ 800 상승 → 1500, 800 ~ 1100 1500 m, 1100 ~ 1400 하강
 *   EAS  200 km/h, 550 ~ 650 220, 900 ~ 1000 260 (± 1 sin), 1003 ~ 1004 빈칸
 *   계획 (설정 testPlan, 기본 허용 30 m · 5 km/h · 10 s)
 *     TP-1 1000 m 200 km/h 60 s       → 400 ~ 550 완료
 *     TP-2 1000 m 220 km/h 120 s      → 550 ~ 650 (100 s) 부족
 *     TP-3 1500 m 260 km/h 60 s 방식 5 → 900 ~ 1000 완료 (방식 5 안)
 *     TP-4 1500 m 260 km/h 30 s 방식 3 → 방식 3 인 칸에는 260 이 없음 → 미실시
 *     TP-5 2500 m 200 km/h            → 미실시 (가장 가까운 칸)
 *     머리 다음 'X,abc,1' 줄 → 계획 읽기 오류 1 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'runway.js', 'params.js', 'geo.js', 'cfg.js', 'plan.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.5, TX = 1500, N = Math.round(TX / DT) + 1, T0 = 50000;
const r4 = v => Math.round(v * 1e4) / 1e4;
const xs = Array.from({ length: N }, (_, i) => i * DT), t = Float64Array.from(xs, x => T0 + x);
const phaseOf = x => x < 100 ? 'taxi' : x < 1400 ? 'air' : 'taxi';
const altOf = x => r4(x < 100 ? 0 : x < 400 ? (x - 100) / 300 * 1000 : x < 700 ? 1000 + 5 * Math.sin(x / 20) : x < 800 ? 1000 + (x - 700) * 5
  : x < 1100 ? 1500 + 5 * Math.sin(x / 25) : x < 1400 ? 1500 - (x - 1100) * 5 : 0);
const easOf = x => x >= 1003 && x < 1004 ? NaN : r4(x < 100 ? 0 : (x >= 550 && x < 650 ? 220 : x >= 900 && x < 1000 ? 260 : 200) + Math.sin(x / 7));
const modeOf = x => x >= 800 && x < 1000 ? 5 : 3;
const v = { alt_msl: Float64Array.from(xs, altOf), eas: Float64Array.from(xs, easOf), mode: Float64Array.from(xs, modeOf) };
const ph = xs.map(phaseOf), st = Int8Array.from(ph, p => (p === 'air' ? 0 : 1));
const PLAN = '# v0.79 예제 계획\n시험점,고도(m),속도(km/h),시간(s),고도허용(m),속도허용(km/h),조종방식\nTP-1,1000,200,60,,,\nTP-2,1000,220,120,,,\nTP-3,1500,260,60,,,5\nTP-4,1500,260,30,,,3\nTP-5,2500,200,,,,\nX,abc,1,,,,';
const cfg = Object.assign({}, X.DEF_CFG, { testPlan: PLAN });
const grid = { N, dt: DT, hz: 1 / DT, t, v };
const plan = X.planRecOn({ grid, cfg, st });
const HEAD = { alt_msl: '기압고도[m]', eas: 'EAS[km/h]', mode: '비행조종방식' };
const rec = {
  type: 'flight-test-analysis-record', appVersion: '0.79.0', created: '2026-12-13T00:00:00.000Z',
  about: 'v0.79 시험 계획 대비 실적 MATLAB 대조 예제 — matlab/tests/make_plan.js 가 HTML plan.js 로 만듦 (기록 칸은 계획 · 열 이름 · 설정만)',
  testInfo: { no: 'FT-PLAN-01' },
  profile: { cfg: Object.fromEntries(['testPlan', 'planAltTol', 'planSpdTol', 'planMinDur', 'planSpd'].map(k => [k, cfg[k]])) },
  results: { grid: { hz: grid.hz, dt: DT, points: N, start: T0, columns: HEAD }, takeoffs: [], landings: [], flights: [], plan },
  verdict: [], missing: [],
};
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const keys = Object.keys(HEAD), cell = x => isFinite(x) ? +x.toFixed(4) : '';
let csv = '﻿' + ['time_abs_s', 'time', 'phase', ...keys.map(k => HEAD[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [t[i].toFixed(4), hms(t[i]), ph[i], ...keys.map(k => cell(v[k][i]))].join(',') + '\n';
const json = JSON.stringify(rec, null, 2) + '\n', fj = path.join(EX, 'plan_record.json'), fc = path.join(EX, 'plan_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? '시험 계획 예제: HTML 결과와 같음' : '시험 계획 예제가 지금 HTML 결과와 다름 — node matlab/tests/make_plan.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
console.log(`examples/plan_record.json · plan_grid.csv: ${plan.points.map(p => `${p.id} ${p.status} ${p.best}s`).join(' · ')} · 오류 ${plan.errors.length}`);
