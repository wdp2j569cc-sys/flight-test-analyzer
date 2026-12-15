'use strict';
/* v0.78: GNSS 품질 (gnss.js) MATLAB 대조용 예제 만들기
 *   node matlab/tests/make_gnss.js          → examples/gnss_record.json · gnss_grid.csv 를 덮어씀
 *   node matlab/tests/make_gnss.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML 계산 함수(gnss.js gnssRecOn · gnssWinOn, record.js gnssEvtRec — 브라우저 없이 Node vm)로 손으로 만든 비행 하나를 계산해
 * fta_read 가 읽는 분석 기록(GNSS · 이착륙 지점 · 열 이름만)과 공통 시간축 CSV 를 씀.
 * MATLAB fta_gnss 가 같은 CSV 로 다시 계산해 fta_compare 로 기록과 비교한다 (fta_selftest).
 *
 * 공통 시간축 2 Hz, x = 0 ~ 1200 s, 절대 시각 40000 + x.  설정 기본값 (위성 6개 미만 · HDOP 2 초과 · 1 s 이상)
 *   위성 수 12 · HDOP 0.9 + 0.1·sin(x/40) 바탕에
 *   100 ~ 130 (이륙 활주) HDOP 1.4                       → 나쁘지 않음, 위치 σ = uPos × 1.4
 *   200 ~ 206 위성 5                                     → 나쁜 구간 6 s
 *   500 ~ 500.5 HDOP 2.5 (한 칸)                         → 0.5 s < 1 s 라 구간 아님
 *   705 ~ 730 HDOP 3.2 · 위성 7 (착륙 접지 710 ~ 정지 740) → 나쁜 구간 25 s, 활주 중 20 s
 *   900 ~ 910 두 열 모두 빈 칸                           → 판단 못 함 (cover < 1)
 *   1000 ~ 1100 HDOP 열만 빈 칸, 위성 4                   → 위성 수만으로 나쁨 100 s */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'geo.js', 'cfg.js', 'gnss.js', 'valid.js', 'evtgeom.js', 'record.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });

const DT = 0.5, TX = 1200, N = Math.round(TX / DT) + 1, T0 = 40000;
const r4 = v => Math.round(v * 1e4) / 1e4;
const xs = Array.from({ length: N }, (_, i) => i * DT), t = Float64Array.from(xs, x => T0 + x);
const satOf = x => x >= 900 && x < 910 ? NaN : x >= 200 && x < 206 ? 5 : x >= 705 && x < 730 ? 7 : x >= 1000 && x < 1100 ? 4 : 12;
const hdopOf = x => x >= 900 && x < 910 ? NaN : x >= 1000 && x < 1100 ? NaN : x >= 100 && x < 130 ? 1.4 : x >= 500 && x < 500.5 ? 2.5
  : x >= 705 && x < 730 ? 3.2 : r4(0.9 + 0.1 * Math.sin(x / 40));
const v = { nsat: Float64Array.from(xs, satOf), hdop: Float64Array.from(xs, hdopOf) };
const cfg = Object.assign({}, X.DEF_CFG);
const grid = { N, dt: DT, hz: 1 / DT, t, v };
const D = { grid, sig: {}, cfg };
const ix = x => Math.round(x / DT), pt = x => ({ i: ix(x), t: T0 + x });
const TO = [{ k: 1, R: ix(100), L: ix(130), C: ix(140), pts: { R: pt(100), L: pt(130), C: pt(140) } }];
const LD = [{ k: 1, D: ix(710), E: ix(740), pts: { D: pt(710), E: pt(740) } }];
const gnss = X.gnssRecOn(D);
const evg = (a, b) => X.gnssEvtRec({ gnss: X.gnssWinOn(D, a, b) });
const HEAD = { nsat: 'GNSS 위성 수', hdop: 'GNSS HDOP' };
const P = p => p ? { i: p.i, t: p.t } : null;
const rec = {
  type: 'flight-test-analysis-record', appVersion: '0.78.0', created: '2026-12-13T00:00:00.000Z',
  about: 'v0.78 GNSS 품질 MATLAB 대조 예제 — matlab/tests/make_gnss.js 가 HTML gnss.js 로 만듦 (기록 칸은 GNSS · 이착륙 지점 · 열 이름만)',
  testInfo: { no: 'FT-GNSS-01' },
  profile: { cfg: Object.fromEntries(['gnssMinSat', 'gnssMaxHdop', 'gnssMinDur', 'uPos'].map(k => [k, cfg[k]])) },
  results: {
    grid: { hz: grid.hz, dt: DT, points: N, start: T0, columns: HEAD },
    takeoffs: TO.map(e => ({ k: e.k, rollStart: P(e.pts.R), liftoff: P(e.pts.L), complete: P(e.pts.C), ...evg(e.R, e.L) })),
    landings: LD.map(e => ({ k: e.k, gate: null, touchdown: P(e.pts.D), rollEnd: P(e.pts.E), ...evg(e.D, e.E) })),
    flights: [], gnss,
  },
  verdict: [], missing: [],
};
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s - 3600 * h - 60 * m; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
const keys = Object.keys(HEAD), cell = x => isFinite(x) ? +x.toFixed(4) : '';
let csv = '﻿' + ['time_abs_s', 'time', 'phase', ...keys.map(k => HEAD[k])].join(',') + '\n';
for (let i = 0; i < N; i++) csv += [t[i].toFixed(4), hms(t[i]), xs[i] >= 130 && xs[i] < 710 ? '공중' : '지상', ...keys.map(k => cell(v[k][i]))].join(',') + '\n';
const json = JSON.stringify(rec, null, 2) + '\n', fj = path.join(EX, 'gnss_record.json'), fc = path.join(EX, 'gnss_grid.csv');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.existsSync(fc) && fs.readFileSync(fj, 'utf8') === json && fs.readFileSync(fc, 'utf8') === csv;
  console.log(same ? 'GNSS 예제: HTML 결과와 같음' : 'GNSS 예제가 지금 HTML 결과와 다름 — node matlab/tests/make_gnss.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json); fs.writeFileSync(fc, csv);
console.log(`examples/gnss_record.json · gnss_grid.csv: 구간 ${gnss.segs.length} · 나쁜 시간 ${gnss.badDur} s · cover ${gnss.cover} · 이륙 σ ${rec.results.takeoffs[0].gnss.uPos} m · 착륙 σ ${rec.results.landings[0].gnss.uPos} m (나쁨 ${rec.results.landings[0].gnss.badDur} s)`);
