'use strict';
const QUIET = process.env.FTA_QUIET === '1' || process.argv.includes('--quiet');     // 실패 줄 · 합계만 (npm run check)
/* 단위 시험 (v0.54, v0.55 에 사건 찾기 · 자세 · 한계 초과 · 판정 숫자 추가, 브라우저 없이 Node 만으로 몇 초): 자료를 인자로 받는 계산 함수를 손계산 값과 비교.
 * core.js · events.js · params.js · modea.js · verdict.js · redund.js · validity.js · limits.js · usar2.js · evtgeom.js · record.js · valid.js 를 index.html 과 같은 순서로 vm 안에 읽는다. 전역 S · 화면(document)은 일부러 두지 않음 —
 * 시험하는 함수가 S 나 화면을 건드리면 ReferenceError 로 바로 드러난다 (docs/architecture-review.md 안 B). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
// v0.68 (안 I): 판정 화면 이벤트를 tab-verdict.js 로 옮겨, 읽을 때도 document 가 없음 — 계산 파일이 화면을 건드리면 여기서 바로 오류
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'icd.js', 'geo.js', 'cfg.js', 'cmdresp.js', 'gnss.js', 'plan.js', 'valid.js', 'modea.js', 'verdict.js', 'redund.js', 'validity.js', 'limits.js', 'usar2.js', 'evtgeom.js', 'evperf.js', 'tkolink.js', 'accum.js', 'fuel.js', 'perf.js', 'record.js', 'pipeline.js', 'quality.js', 'sample-mission.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: path.join(ROOT, f) });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });     // X.distGSOn → vm 안 함수

let pass = 0, fail = 0, cur = '';
const near = (a, b, tol) => (typeof b === 'number' && Number.isNaN(b)) ? Number.isNaN(a) : Math.abs(a - b) <= tol;
function is(name, got, want, tol = 1e-9) {
  const ok = Array.isArray(want) ? Array.isArray(got) && got.length === want.length && want.every((w, i) => typeof w === 'number' ? near(got[i], w, tol) : got[i] === w)
    : typeof want === 'number' ? near(got, want, tol) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  if (QUIET && ok) return;
  if (QUIET && cur) { console.log(`\n■ ${cur}`); cur = ''; }
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `  (기대 ${JSON.stringify(want)})`}`);
}
const section = t => { cur = t; if (!QUIET) console.log(`\n■ ${t}`); };
const throwsNoS = (name, fn) => { try { fn(); is(name, 'ok', 'ok'); } catch (e) { is(name, String(e.message), 'ok'); } };

// 시험 자료 만들기: dt 0.1 s 시간축 · 북쪽으로 놓인 3000 m 활주로 (위도 1° = 111320 m 이라 시단 거리 = 그대로 m)
const DT = 0.1;
function grid(T, fill) { const N = Math.round(T / DT) + 1, t = new Float64Array(N), v = {}; for (let i = 0; i < N; i++) t[i] = i * DT; fill(t, v, N); return { N, dt: DT, hz: 10, t, v }; }
const LA = 37, LO = 127, RWY = { name: '시험', lat1: LA, lon1: LO, lat2: LA + 3000 / 111320, lon2: LO };
const at = s => [LA + s / 111320, LO];
const cfg0 = { rollGs: 30, stopGs: 30, fullStopGs: 5, brakeRel: 1, gsBridge: 10, atoMode: '82', rtoMode: '', rtoGs: 60, gaMode: '', gaMaxH: 60, gaClimb: 30, porpAmp: 2, hdgVar: 0, maxGap: 0,
  runways: [RWY], modeTable: '0x51 고속활주\n0x52 자동이륙\n0x54 복행\n0x58 이륙중지' };
const sig = (t, v, extra = {}) => Object.assign({ t, v, n: t.length, mdt: t.length > 1 ? t[1] - t[0] : 0 }, extra);
const FL = (() => {
  const gsF = x => x < 10 ? 0 : x < 30 ? 2 * (x - 10) : x < 100 ? 40 : x < 120 ? 40 - 2 * (x - 100) : 0;          // m/s
  const sF = x => x < 10 ? 100 : x < 30 ? 100 + (x - 10) ** 2 : x < 70 ? 500 + 40 * (x - 30) : x < 100 ? 600 - 40 * (100 - x) : x < 120 ? 600 + 40 * (x - 100) - (x - 100) ** 2 : 1000;
  const hF = x => x < 30 ? 0 : x < 60 ? 3 * (x - 30) : x < 70 ? 90 : x < 100 ? 3 * (100 - x) : 0;
  const E5 = 5 / (111320 * Math.cos(LA * Math.PI / 180));
  const g = grid(140, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt', 'wow_l', 'wow_r', 'brake', 'pitch', 'cas', 'fuel_l', 'fuel_r']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i];
      v.gs[i] = gsF(x) * 3.6; [v.lat[i], v.lon[i]] = at(sF(x)); if (x >= 100) v.lon[i] += E5; v.radalt[i] = hF(x);
      v.wow_l[i] = v.wow_r[i] = x < 30 || x >= 100 ? 1 : 0; v.brake[i] = x >= 10 ? 1 : 0; v.pitch[i] = x < 25 ? 0 : x < 35 ? 2 * (x - 25) : 0;
      v.cas[i] = v.gs[i] * 1.1; v.fuel_l[i] = 100; v.fuel_r[i] = 150; } });
  const DISC = new Set(['wow_l', 'wow_r', 'brake']);
  const S_ = Object.fromEntries(Object.keys(g.v).map(k => [k, sig(g.t, g.v[k], DISC.has(k) ? { kind: 'disc' } : {})]));
  const cfg = Object.assign({}, cfg0, { wowGround: 1, tdRef: 'mainAny', wowGlitch: 0, debounce: 0.5, bounceWin: 3, bounceMinAir: 0, toRef: 'radalt', toHeight: 15.1, rollRef: 'brake', atoMode: '',
    ldHeight: 15.1, sinkWin: 1, vrPitch: 3, apprWin: 3, acBaseW: 1000 });
  return { g, D: { grid: g, sig: S_, cfg } };
})();

/* 0.94.10 (구조 검토 §40 안 6): 시험 본문은 묶음 파일 tests/unit/u*.js 로 나눔. 이름 순서대로 돌림.
 *   node tests/unit/run.js            모든 묶음
 *   node tests/unit/run.js --only fuel   파일 이름 · 묶음 설명에 'fuel' 이 든 것만 (u07-calc 처럼) */
const H = { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT };
const ONLY = (i => i >= 0 ? process.argv[i + 1] : '')(process.argv.indexOf('--only'));
const PARTS = fs.readdirSync(__dirname).filter(f => /^u\d+-.*\.js$/.test(f)).sort()
  .filter(f => !ONLY || f.includes(ONLY) || fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n', 3).join(' ').includes(ONLY));
(async () => {
  for (const f of PARTS) {
    try { await require(path.join(__dirname, f))(H); } catch (e) { fail++; console.log(`  ✖ ${f} 시험 오류: ${e.message}`); }
  }
})().finally(() => {
  if (ONLY) console.log(`\n묶음만 돌림: ${PARTS.join(', ') || '(없음)'}`);
  console.log(`\n합계: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
});
