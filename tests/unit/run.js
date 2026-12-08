'use strict';
/* 단위 시험 (v0.54, 브라우저 없이 Node 만으로 몇 초): 자료를 인자로 받는 계산 함수를 손계산 값과 비교.
 * core.js · usar2.js 를 index.html 과 같은 순서로 vm 안에 읽는다. 전역 S · 화면(document)은 일부러 두지 않음 —
 * 시험하는 함수가 S 나 화면을 건드리면 ReferenceError 로 바로 드러난다 (docs/architecture-review.md 안 B). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'usar2.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const X = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), ctx) });     // X.distGSOn → vm 안 함수

let pass = 0, fail = 0, cur = '';
const near = (a, b, tol) => (typeof b === 'number' && Number.isNaN(b)) ? Number.isNaN(a) : Math.abs(a - b) <= tol;
function is(name, got, want, tol = 1e-9) {
  const ok = Array.isArray(want) ? Array.isArray(got) && got.length === want.length && want.every((w, i) => typeof w === 'number' ? near(got[i], w, tol) : got[i] === w)
    : typeof want === 'number' ? near(got, want, tol) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}: ${JSON.stringify(got)}${ok ? '' : `  (기대 ${JSON.stringify(want)})`}`);
}
const section = t => { cur = t; console.log(`\n■ ${t}`); };
const throwsNoS = (name, fn) => { try { fn(); is(name, 'ok', 'ok'); } catch (e) { is(name, String(e.message), 'ok'); } };

// 시험 자료 만들기: dt 0.1 s 시간축 · 북쪽으로 놓인 3000 m 활주로 (위도 1° = 111320 m 이라 시단 거리 = 그대로 m)
const DT = 0.1;
function grid(T, fill) { const N = Math.round(T / DT) + 1, t = new Float64Array(N), v = {}; for (let i = 0; i < N; i++) t[i] = i * DT; fill(t, v, N); return { N, dt: DT, hz: 10, t, v }; }
const LA = 37, LO = 127, RWY = { name: '시험', lat1: LA, lon1: LO, lat2: LA + 3000 / 111320, lon2: LO };
const at = s => [LA + s / 111320, LO];
const cfg0 = { rollGs: 30, stopGs: 30, fullStopGs: 5, brakeRel: 1, gsBridge: 10, atoMode: '82', rtoMode: '', rtoGs: 60, gaMode: '', gaMaxH: 60, gaClimb: 30, porpAmp: 2, hdgVar: 0, maxGap: 0,
  runways: [RWY], modeTable: '0x51 고속활주\n0x52 자동이륙\n0x54 복행\n0x58 이륙중지' };
const sig = (t, v, extra = {}) => Object.assign({ t, v, n: t.length, mdt: t.length > 1 ? t[1] - t[0] : 0 }, extra);

section('core.js 기초 계산 (자료를 인자로)');
{
  // GS 적분: 72 km/h(20 m/s) 10 s = 200 m, 가운데 3 s 공백은 gsBridge(10 s) 안이라 직선으로 이음 → 그대로 200 m
  const g = grid(10, (t, v, N) => { v.gs = new Float64Array(N).fill(72); for (let i = 40; i < 70; i++) v.gs[i] = NaN; });
  is('distGSOn: 20 m/s × 10 s, 3 s 공백 이음 = 200 m', X.distGSOn(g, { gsBridge: 10 }, 0, g.N - 1), 200, 1e-9);
  const w = X.gsWalkOn(g, { gsBridge: 10 }, 0, g.N - 1); is('gsWalkOn: 이은 시간 3 s (30칸 × 0.1 s) · 잃은 시간 0', [w.filled, w.lost], [3, 0], 1e-9);
  is('distGSOn: gsBridge 1 s 면 공백(3 s)은 거리에서 빠짐 = 200 − 62 = 138 m', X.distGSOn(g, { gsBridge: 1 }, 0, g.N - 1), 138, 1e-9);
  const G = X.rwyGeomOf(RWY);
  is('rwyGeomOf: 길이 3000 m · 방위 0° · 번호 36/18', [G.len, G.hdg, G.n1, G.n2], [3000, 0, '36', '18'], 1e-6);
  const p = X.rwyPos(G, ...at(700), 1), q = X.rwyPos(G, ...at(700), -1);
  is('rwyPos: 1→2 방향 시단 거리 700 · 반대 방향 2300', [p.along, q.along], [700, 2300], 1e-6);
  is('runwaysOf · pickRunwayIn: 활주로 위 점 → 그 활주로, 5 km 밖 → 없음', [X.pickRunwayIn(X.runwaysOf(cfg0), ...at(100)).label, X.pickRunwayIn(X.runwaysOf(cfg0), LA + 0.05, LO)], ['시험 36/18', null]);
  const g2 = grid(10, (t, v, N) => { v.lat = new Float64Array(N); v.lon = new Float64Array(N).fill(LO); for (let i = 0; i < N; i++) v.lat[i] = at(3000 - 50 * t[i])[0]; });
  is('rwyDirOn: 2번 끝 → 1번 끝으로 움직이면 −1', X.rwyDirOn(g2, G, 10, 80), -1);
  const s = sig(new Float64Array([0, 1, 2, 10]), new Float64Array([0, 10, 20, 100]));
  is('sampleAt: 보간 0.5 s → 5 · 공백(8 s > 5 × 1 s) 안 → NaN · 시간축 밖 → NaN', [X.sampleAt(s, 0.5, { maxGap: 0 }, { dt: 0.1 }), X.sampleAt(s, 5, { maxGap: 0 }, { dt: 0.1 }), X.sampleAt(s, 11, { maxGap: 0 }, { dt: 0.1 })], [5, NaN, NaN]);
  is('sampleAt: maxGap 10 s 면 공백도 보간 → 60', X.sampleAt(s, 6, { maxGap: 10 }, { dt: 0.1 }), 60, 1e-9);
  is('parseTimeU · hms: 12:34:56.5 ↔ 45296.5 s', [X.parseTimeU('12:34:56.5', 1), X.hms(45296.5, 1)], [45296.5, '12:34:56.5']);
  is('enumTable: 0x58 → 88 · "58" 둘 다 이름', [X.enumTable('0x58 이륙중지')[88], X.enumTable('0x58 이륙중지')[58]], ['이륙중지', '이륙중지']);
}

section('usar2.js 이륙 포기 detectRTO(D) — 손계산');
{
  // 브레이크 해제 10 s · 자동이륙(82) 2 m/s² → 30 s 이륙중지(88) 4 m/s² → 40 s 정지. 시작점 = 시단 + 100 m. 60 s 부터 고속활주(81, 최대 70 km/h)
  const g = grid(100, (t, v, N) => { for (const k of ['gs', 'mode', 'brake', 'lat', 'lon']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; let gs = 0, s = 0, m = 80;
      if (x >= 10 && x < 30) { gs = 2 * (x - 10); s = (x - 10) ** 2; m = 82; } else if (x >= 30 && x < 40) { gs = 40 - 4 * (x - 30); s = 400 + 40 * (x - 30) - 2 * (x - 30) ** 2; m = 88; } else if (x >= 40) { s = 600; m = 88; }
      if (x >= 60) { m = 81; const y = x - 60; gs = y < 10 ? 1.944 * y : y < 20 ? 19.44 - 1.944 * (y - 10) : 0; }
      v.gs[i] = gs * 3.6; v.mode[i] = m; v.brake[i] = x >= 10 ? 1 : 0; [v.lat[i], v.lon[i]] = at(100 + s); } });
  const cas = sig(g.t, g.v.gs.map(x => x * 1.1));                 // 대기속도 = GS × 1.1 (바람 없는 가정)
  const D = { grid: g, sig: { cas, lat: sig(g.t, g.v.lat) }, cfg: cfg0, st: new Int8Array(g.N).fill(1) };
  const R = X.detectRTO(D), r = R[0], T = i => +g.t[i].toFixed(2);
  is('1건 (고속활주 0x51 은 자동이륙 · 이륙중지 방식이 없어 뺌)', R.length, 1);
  is('시작 브레이크 해제 10 s · 결심 이륙중지 방식 30 s · 정지 39.7 s (GS < 5 km/h 1 s)', [r.aBy, T(r.a), r.dBy, T(r.d), r.sName, T(r.s)], ['브레이크 해제', 10, '이륙중지 방식 진입', 30, '정지', 39.7]);
  is('결심 GS 144 km/h · 대기속도 158.4 km/h (× 1.1)', [r.vDec, r.asDec], [144, 158.4], 1e-9);
  is('가속-정지 거리 = 400 + 40·9.7 − 2·9.7² = 599.82 m', r.asd, 599.82, 1e-6);
  is('정지 거리 = 40·9.7 − 2·9.7² = 199.82 m', r.stopDist, 199.82, 1e-6);
  is('평균 감속도 = (144 − 4.32)/3.6/9.7 = 4.0 m/s²', r.decel, (144 - 4.32) / 3.6 / 9.7, 1e-9);
  is('남은 활주로 = 3000 − (100 + 599.82) = 2300.18 m · 방향 +1 · 중심선 편차 0', [r.remain, r.dir, r.maxCross], [2300.18, 1, 0], 1e-6);
  const D2 = Object.assign({}, D, { grid: Object.assign({}, g, { v: Object.assign({}, g.v, { mode: undefined }) }) });
  const R2 = X.detectRTO(D2);
  is('방식 신호 없으면 고속활주(70 km/h ≥ 60)도 잡고 둘 다 "추정"', [R2.length, R2.every(x => x.est)], [2, true]);
  is('지상 상태(st) 없으면 빈 목록', X.detectRTO(Object.assign({}, D, { st: null })).length, 0);
}

section('usar2.js 복행 detectGA(D) — 손계산');
{
  // RALT: 150 m 에서 3 m/s 강하 → 40 s 복행 방식(84) 30 m → 45 s 최저 25 m → 4 m/s 상승 · 80 s 165 m → 125 s 최저 30 m(방식 없음) → 2 m/s 상승. GS 216 km/h
  const hf = x => x < 40 ? 150 - 3 * x : x < 45 ? 30 - (x - 40) : x < 80 ? 25 + 4 * (x - 45) : x < 125 ? 165 - 3 * (x - 80) : x < 180 ? 30 + 2 * (x - 125) : 140;
  const g = grid(200, (t, v, N) => { for (const k of ['gs', 'mode', 'radalt']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { v.gs[i] = 216; v.radalt[i] = hf(t[i]); v.mode[i] = t[i] >= 40 && t[i] < 60 ? 84 : 85; } });
  const D = { grid: g, sig: {}, cfg: cfg0, st: new Int8Array(g.N).fill(0) };
  const A = X.detectGA(D), T = i => i >= 0 ? +g.t[i].toFixed(1) : null;
  is('2건', A.length, 2);
  is('#1 복행 방식 40 s 30 m → 최저 45 s 25 m · 손실 5 m · +30 m 는 52.5 s', [A[0].by, T(A[0].ini), T(A[0].m), A[0].hIni, A[0].hMin, A[0].loss, T(A[0].k2)], ['복행 방식 진입', 40, 45, 30, 25, 5, 52.5], 1e-6);
  is('#1 수평 60 m/s × 7.5 s = 450 m · 구배 30/450 = 6.667 %', [A[0].dist, A[0].grad], [450, 100 * 30 / 450], 1e-6);
  is('#2 높이로 찾음 125 s 30 m → 140 s · 900 m · 3.333 % · 시작 높이 없음', [A[1].by.slice(0, 5), T(A[1].m), A[1].hMin, T(A[1].k2), A[1].dist, A[1].grad, A[1].hIni], ['높이로 찾', 125, 30, 140, 900, 100 * 30 / 900, NaN], 1e-6);
  const st = new Int8Array(g.N).fill(0); st.fill(1, 1240, 1260);
  is('최저점에서 땅에 닿으면 복행 아님 → 1건', X.detectGA(Object.assign({}, D, { st })).length, 1);
  // RALT 없으면 고도 − 지상(st = 1 동안) 중앙값
  const g3 = Object.assign({}, g, { v: { gs: g.v.gs, alt_msl: g.v.radalt.map(h => h + 100) } }), st3 = new Int8Array(g.N).fill(0); st3.fill(1, 0, 5);
  const B = X.detectGA({ grid: g3, sig: {}, cfg: Object.assign({}, cfg0, { gaMode: '' }), st: st3 });
  is('RALT 없으면 해발 고도 − 지상 고도 중앙값으로 높이', [B.length > 0, /해발 고도 − 지상 249\.4 m/.test(B[0] && B[0].hsrc)], [true, true]);
}

section('usar2.js 착륙 퍼포이징 · 지상 루프 ldDynOn(e, D)');
{
  const g = grid(40, () => {}), G = X.rwyGeomOf(RWY), T0 = 5, n = 300, tt = new Float64Array(n), pv = new Float64Array(n), hv = new Float64Array(n);
  for (let i = 0; i < n; i++) { const x = i * 0.1; tt[i] = T0 + x; pv[i] = x <= 12 ? 3 * Math.sin(2 * Math.PI * x / 4) : 0; hv[i] = (350 + (x < 5 ? 0 : x < 10 ? 8 * (x - 5) : 40)) % 360; }
  const e = { type: 'ld', pts: { D: { t: T0 } }, D: 50, E: 250, stop: null, bounce: { n: 1 }, rwy: G, dir: 1 };
  const d = X.ldDynOn(e, { grid: g, sig: { pitch: sig(tt, pv), hdg: sig(tt, hv) }, cfg: cfg0, st: null });
  is('3·sin 3주기 → 확정 오르내림 5번 = 2주기 · 최대 6°', [d.porp.swings, d.porp.cycles, d.porp.maxPP], [5, 2, 6], 1e-9);
  is('기수 350° 에서 8 °/s 로 30° 까지 (360° 넘김) → 변화율 8 °/s · 활주로(0°) 방향 차이 최대 30°', [d.gloop.rate, d.gloop.dev], [8, 30], 1e-6);
  const d2 = X.ldDynOn(e, { grid: g, sig: { pitch: sig(tt, tt.map((_, i) => Math.max(0, 5 - i * 0.1))) }, cfg: cfg0, st: null });
  is('접지 뒤 기수 내림 한 번(5° → 0°)은 0번 · 기수 신호 없으면 지상 루프 없음', [d2.porp.swings, d2.gloop], [0, null]);
  is('착륙 아니면 null', X.ldDynOn({ type: 'to' }, { grid: g }), null);
}

section('전역 S · 화면 없이 돎');
throwsNoS('vm 안에 S 와 document 가 없음 (시험한 함수가 쓰지 않았다는 뜻)', () => { if (vm.runInContext('typeof S', ctx) !== 'undefined' || vm.runInContext('typeof document', ctx) !== 'undefined') throw new Error('S 있음'); });

console.log(`\n합계: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
