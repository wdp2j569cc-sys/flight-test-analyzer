'use strict';
/* 0.94.1: 명령 추종 오차 · 조종방식 전환 과도응답 (cmdresp.js) MATLAB 대조용 예제 만들기
 *   node matlab/tests/make_cmdresp.js          → examples/cmdresp_record.json · cmdresp_grid.csv 를 덮어씀
 *   node matlab/tests/make_cmdresp.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(cmdresp.js cmdRespRecOn — 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 계산해
 * fta_read 가 읽는 분석 기록(명령 추종 · 열 이름만)과 공통 시간축 CSV 를 씀. MATLAB fta_cmdresp 가 같은 CSV 로 다시 계산해 비교 (fta_selftest).
 *
 * 공통 시간축 5 Hz, x = 0 ~ 600 s, 절대 시각 50000 + x. 공중 60 ~ 540 s (구간 air), 나머지 지상 (taxi).
 *   고도: 명령 100 → 300 m (100 s), 응답은 시정수 10 s 로 따라감 · 속도: 명령 180 km/h, CAS 180 + 6·sin(x/30), 400 ~ 410 s 명령 빈 칸
 *   방위: 응답 358° + 0.1x (360° 넘음), 명령 357° + 0.1x + 3·sin(x/25) → 오차 1 − 3·sin(x/25) (감음) · 피치 명령 2°
 *   조종방식 1 → 2 (150 s, 피치 +5° 에서 시정수 2 s 로 돌아옴 · 수직 가속도 +0.4 g 봉우리) · 200 ~ 200.6 s 3 (짧게 튐, 무시)
 *     → 4 (300 s, 롤 0 → 20° 시정수 1.5 s) → 2 (310 s, 창 10 s 에서 끊김) → 5 (450 s, 롤 20 → 0°)
 *   설정: 피치 변화 상한 4° (150 s 전환 부적합) · 롤 변화 상한 25° */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Uint8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'geo.js', 'cfg.js', 'cmdresp.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.2, TX = 600, N = Math.round(TX / DT) + 1, T0 = 50000;
const r4 = v => Math.round(v * 1e4) / 1e4;
const xs = Array.from({ length: N }, (_, i) => r4(i * DT)), t = Float64Array.from(xs, x => T0 + x);
const ex = (x, a, tau) => x >= a ? Math.exp(-(x - a) / tau) : 1;
const F = fn => Float64Array.from(xs, x => { const v = fn(x); return isFinite(v) ? r4(v) : NaN; });
const v = {
  alt_msl: F(x => x < 100 ? 100 + 0.5 * Math.sin(x / 7) : 300 - 200 * ex(x, 100, 10)),
  cmd_alt: F(x => x < 100 ? 100 : 300),
  cas: F(x => 180 + 6 * Math.sin(x / 30)),
  cmd_spd: F(x => x >= 400 && x < 410 ? NaN : 180),
  hdg: F(x => (358 + 0.1 * x) % 360),
  cmd_hdg: F(x => ((357 + 0.1 * x + 3 * Math.sin(x / 25)) % 360 + 360) % 360),
  pitch: F(x => x >= 150 && x < 300 ? 2 + 5 * ex(x, 150, 2) : 2),
  cmd_pitch: F(() => 2),
  roll: F(x => x >= 300 && x < 450 ? 20 * (1 - ex(x, 300, 1.5)) : x >= 450 ? 20 * ex(x, 450, 1.5) : 0),
  nz: F(x => 1 + 0.4 * Math.exp(-(((x - 150) / 0.5) ** 2))),
  mode: F(x => x < 150 ? 1 : x >= 200 && x < 200.6 ? 3 : x < 300 ? 2 : x < 310 ? 4 : x < 450 ? 2 : 5),
};
const airAt = x => x >= 60 && x < 540;
const st = Uint8Array.from(xs, x => airAt(x) ? 0 : 1);
const cfg = Object.assign({}, X.DEF_CFG, { mtPitch: 4, mtRoll: 25 });
const grid = { N, dt: DT, hz: 1 / DT, t, v };
const UNIT = { alt_msl: 'm', cmd_alt: 'm', cas: 'km/h', cmd_spd: 'km/h', hdg: '°', cmd_hdg: '°', pitch: '°', cmd_pitch: '°', roll: '°', nz: 'g', mode: '' };
const sig = Object.fromEntries(Object.keys(v).map(k => [k, { unit: UNIT[k] }]));
const D = { grid, sig, cfg, st };
const cmdresp = X.cmdRespRecOn(D);
const HEAD = { alt_msl: '고도[m]', cmd_alt: '고도 명령[m]', cas: '대기속도 CAS[km/h]', cmd_spd: '속도 명령[km/h]', hdg: '방위[°]', cmd_hdg: '방위 명령[°]',
  pitch: '피치[°]', cmd_pitch: '피치 명령[°]', roll: '롤[°]', nz: '수직 가속도[g]', mode: '조종방식' };
const rec = {
  type: 'flight-test-analysis-record', appVersion: '0.94.1', created: '2026-12-17T00:00:00.000Z',
  about: '0.94.1 명령 추종 · 조종방식 전환 MATLAB 대조 예제 — matlab/tests/make_cmdresp.js 가 HTML cmdresp.js 로 만듦 (기록 칸은 명령 추종 · 열 이름만)',
  testInfo: { no: 'FT-CMD-01' },
  profile: { cfg: Object.fromEntries(Object.keys(cfg).filter(k => /^(cmdTol|mt)[A-Z]/.test(k)).map(k => [k, cfg[k]])) },
  results: { grid: { hz: grid.hz, dt: DT, points: N, start: T0, columns: HEAD }, takeoffs: [], landings: [], flights: [], cmdresp },
  verdict: [], missing: [],
};
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const keys = Object.keys(HEAD), cell = x => isFinite(x) ? +x.toFixed(4) : '';
let csv = '\uFEFF' + ['time_abs_s', 'time', 'phase', ...keys.map(k => HEAD[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [t[i].toFixed(4), hms(t[i]), airAt(xs[i]) ? 'air' : 'taxi', ...keys.map(k => cell(v[k][i]))].join(',') + '\n';
const json = JSON.stringify(rec, null, 2) + '\n', fj = path.join(EX, 'cmdresp_record.json'), fc = path.join(EX, 'cmdresp_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? '명령 추종 예제: HTML 결과와 같음' : '명령 추종 예제가 지금 HTML 결과와 다름 (node matlab/tests/make_cmdresp.js 로 다시 만드세요)'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
const M = cmdresp.modeTrans;
console.log(`examples/cmdresp_record.json · cmdresp_grid.csv: 오차 ${cmdresp.errors.map(e => `${e.key} rms ${e.rms} 안 ${e.inPct}%`).join(' · ')} | 전환 ${M.rows.map(r => `${r.from}>${r.to}@${r.t0 - T0} ${r.verdict || '-'}`).join(' ')}`);
