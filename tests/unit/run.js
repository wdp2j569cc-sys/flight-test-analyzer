'use strict';
const QUIET = process.env.FTA_QUIET === '1' || process.argv.includes('--quiet');     // 실패 줄 · 합계만 (npm run check)
/* 단위 시험 (v0.54, v0.55 에 사건 찾기 · 자세 · 한계 초과 · 판정 숫자 추가, 브라우저 없이 Node 만으로 몇 초): 자료를 인자로 받는 계산 함수를 손계산 값과 비교.
 * core.js · events.js · params.js · modea.js · verdict.js · redund.js · validity.js · limits.js · usar2.js · evtgeom.js · record.js · valid.js 를 index.html 과 같은 순서로 vm 안에 읽는다. 전역 S · 화면(document)은 일부러 두지 않음 —
 * 시험하는 함수가 S 나 화면을 건드리면 ReferenceError 로 바로 드러난다 (docs/architecture-review.md 안 B). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
// v0.68 (안 I): 판정 화면 이벤트를 tab-verdict.js 로 옮겨, 읽을 때도 document 가 없음 — 계산 파일이 화면을 건드리면 여기서 바로 오류
for (const f of ['core.js', 'runway.js', 'events.js', 'params.js', 'icd.js', 'geo.js', 'cfg.js', 'cmdresp.js', 'gnss.js', 'plan.js', 'valid.js', 'modea.js', 'verdict.js', 'redund.js', 'validity.js', 'limits.js', 'usar2.js', 'evtgeom.js', 'fuel.js', 'perf.js', 'record.js', 'pipeline.js', 'quality.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: path.join(ROOT, f) });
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
  is('hms · fmtDur: 반올림 올림수 (59.98 s → 00:01:00, 예전엔 00:00:60)', [X.hms(3839.98, 0), X.hms(59.98, 1), X.hms(-0.4, 0), X.fmtDur(59.96), X.fmtDur(3599.96), X.fmtDur(3839.6)], ['01:04:00', '00:01:00.0', X.hms(0, 0), '1분 0.0초', '1시간 0분 0초', '1시간 4분 0초']);
  is('enumTable: 0x58 → 88 · "58" 둘 다 이름', [X.enumTable('0x58 이륙중지')[88], X.enumTable('0x58 이륙중지')[58]], ['이륙중지', '이륙중지']);
  const tz = X.tzShiftOn([{ r: [36000, 36600] }, { r: [36003, 36590] }, { r: [3600, 4200] }]);
  is('tzShiftOn: 9시간 어긋난 파일만 따로 · +9시간 제안 · 나머지는 겹침', JSON.stringify(tz.map(z => [z.lone, z.h])), "[[false,null],[false,null],[true,9]]");
  is('tzShiftOn: 하루 넘김(dayShift) 빼고 셈 · 30분 단위 · 맞는 시간대 없으면 null', [X.tzShiftOn([{ r: [0, 600] }, { r: [86400 + 19800 - 3600 * 9, 86400 + 19800 - 3600 * 9 + 600], day: 86400 }])[1].h, X.tzShiftOn([{ r: [0, 600] }, { r: [200000, 200600] }], false)[1].h], [3.5, null]);
  is('tzShiftOn: 파일 1개 · 모두 겹침이면 경고 없음', [X.tzShiftOn([{ r: [0, 1] }])[0].lone, X.tzShiftOn([{ r: [0, 10] }, { r: [5, 20] }]).some(z => z.lone)], [false, false]);
  is('tzTxt: +9시간 · −5시간 30분', [X.tzTxt(9), X.tzTxt(-5.5)], ['+9시간', '−5시간 30분']);
}

section('core.js 활주로 목록 파일 (v0.61) — runwaysFromText · mergeRunways · runwaysToCsv');
{
  const csv = '\uFEFF# 메모 줄\nLat1,lon1,lat2,lon2,name,n1,n2\n37,127,37.0269495,127,"시험, A",36,18\n37,127,37,127,같은 점,,\n95,127,37.1,127,위도 밖,,\n\n';
  const r = X.runwaysFromText(csv);
  is('CSV: 머리줄 순서 · 대소문자 · 따옴표 안 쉼표 · BOM · # 메모 줄 → 1개, 두 끝 같은 점 · 위도 밖은 뺌', [r.list.length, r.list[0].name, r.list[0].n1, r.list[0].elev, r.bad], [1, '시험, A', '36', '', 2]);
  is('cleanCfg: 활주로마다 폭(v0.64)을 지킴 — v0.74.1 전에는 빠져 다시 열면 사라짐', X.cleanCfg({ runways: [Object.assign({}, RWY, { width: '60' })] }).runways[0].width, '60');
  is('CSV: 좌표 열 없으면 오류 · 빈 파일 오류 · JSON 깨짐 오류', [!!X.runwaysFromText('name,lat\nx,1').err, !!X.runwaysFromText('# 메모만').err, !!X.runwaysFromText('{x').err], [true, true, true]);
  const j = X.runwaysFromText(JSON.stringify({ cfg: { runways: [{ name: 'P', lat1: 37, lon1: 127, lat2: 37.01, lon2: 127, n1: '', n2: '' }] } }));
  is('JSON: 프로필 꼴 { cfg: { runways } } 도 읽음 (숫자 → 글자)', [j.list.length, j.list[0].lat2], [1, '37.01']);
  const cur = [{ name: '시험, A', lat1: '1', lon1: '1', lat2: '2', lon2: '2', n1: '36', n2: '18' }, { name: 'B', lat1: '37', lon1: '128', lat2: '37.01', lon2: '128', n1: '', n2: '' }];
  const m = X.mergeRunways(cur, [r.list[0], { name: 'C', lat1: '36', lon1: '127', lat2: '36.01', lon2: '127', n1: '', n2: '' }, Object.assign({}, cur[1], { name: 'B2' })]);
  is('mergeRunways: 같은 이름 · 방향 이름 → 바꿈, 같은 두 끝 좌표 → 바꿈, 나머지 → 더함', [m.list.length, m.added, m.replaced, m.list[0].lat2, m.list[1].name, m.list[2].name], [3, 1, 2, '37.0269495', 'B2', 'C']);
  const P = X.RWY_PRESET.map(X.rwyGeomOf).map(G => [G.label, Math.round(G.len), Math.round(G.hdg)]);
  is('내장 활주로 (논산 · 포천): 좌표 → 이름 · 길이 · 진북 방위', JSON.stringify(P), JSON.stringify([['포천 G-217 04/22', 1082, 35], ['논산 G-536 11L/29R', 1199, 103]]));
  { const old = { name: '논산 G-536', lat1: '36.2693', lon1: '127.1080', lat2: '36.2679', lon2: '127.1130', n1: '11R', n2: '29L', elev: '', width: '' }, mine = Object.assign({}, old, { lat1: '36.2694' });
    const M7 = X.migrateCfg({ cfgVer: 6, runways: [X.RWY_PRESET[1], old, mine] });
    is('0.84.1 설정 고치기: 예전 내장 논산 11R 만 지움 (고친 좌표 · 11L 은 그대로)', M7.runways.map(r => `${r.n1} ${r.lat1}`), ['11L 36.2707', '11R 36.2694']); }
  const back = X.runwaysFromText(X.runwaysToCsv(m.list));
  is('runwaysToCsv → runwaysFromText 왕복이 같음 (쉼표 든 이름 따옴표)', JSON.stringify(back.list), JSON.stringify(m.list.map(x => Object.fromEntries(X.RWY_KEYS.map(k => [k, String(x[k] ?? '')])))));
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

section('cfg.js 설정 표 CFG_SPEC (v0.57) — 표 하나에서 기본값 · 고를 값 · 범위 · 정리');
{
  const SP = X.CFG_SPEC, K = Object.keys(SP);
  is('키마다 기본값 있음 · 고를 값 목록에 기본값이 들어 있음 · 기본값이 범위 안', JSON.stringify([K.every(k => 'd' in SP[k]), K.filter(k => SP[k].e && !SP[k].e.includes(SP[k].d)), K.filter(k => SP[k].r && !(SP[k].d >= SP[k].r[0] && SP[k].d <= SP[k].r[1]))]), '[true,[],[]]');
  is('DEF_CFG · CFG_ENUM · CFG_LABEL · CMP_SKIP 이 표에서 나옴', [Object.keys(X.DEF_CFG).length === K.length, X.CFG_ENUM.legendPos.join(), X.CFG_LABEL.rollGs, X.CMP_SKIP.includes('legendPos') && X.CMP_SKIP.includes('theme') && !X.CMP_SKIP.includes('rollGs')], [true, 'tr,tl,out', 'GS 기준값(km/h)', true]);
  const c = X.cleanCfg({ figPt: 99, windH: 0.1, gustSec: 99, rtoGs: -3, legendPos: 'zz', rollGs: 'abc', atoMode: '0x52', excTable: 'x'.repeat(5000), tileUrl: 'javascript:alert(1)' });
  is('cleanCfg: 범위(그림 글자 40 · 풍속계 높이 5 ft · 돌풍 30 s · 0 미만 → 0) · 모르는 값 → 기본 · 글자 → 기본 · 16진 → 10진 · 글자 수 · 주소', [c.figPt, c.windH, c.gustSec, c.rtoGs, c.legendPos, c.rollGs, c.atoMode, c.excTable.length, c.tileUrl], [40, 1.524, 30, 0, 'tr', 30, '82', 4000, X.DEF_CFG.tileUrl]);
  is('바로 반영(live) · 판정 다시 그림(vd) 구분', [X.cfgLive('accToRoll'), X.cfgLive('rollGs'), X.cfgVd('sinkWarn'), X.cfgLive('sinkWarn'), X.cfgVd('nope')], [true, false, true, false, false]);
  is('0.86.1 바람 제한치 m/s → km/h: cfgVer 7 이하만 × 3.6 한 번 (0 은 그대로) · 최신 판은 그대로', [(m => [m.wlCross, m.wlHead, m.wlTail, m.cfgVer])(X.migrateCfg({ cfgVer: 7, wlCross: 8, wlHead: 15, wlTail: 0 })),
    X.migrateCfg({ cfgVer: 8, wlCross: 8 }).wlCross, X.migrateCfg(X.migrateCfg({ cfgVer: 7, wlCross: 8 })).wlCross].flat(), [28.8, 54, 0, 9, 8, 28.8]);
  is('0.92.6 풍속 단위 km/h → m/s: cfgVer 8 이하 · km/h(또는 없음)만 측풍 상한 ÷ 3.6 한 번 · m/s 는 그대로 · 두 번 읽어도 같음',
    [(m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, windUnit: 'kmh', accXwind: 36 })), (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, accXwind: 18 })),
      (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, windUnit: 'ms', accXwind: 10 })), X.migrateCfg(X.migrateCfg({ cfgVer: 8, windUnit: 'kmh', accXwind: 36 })).accXwind,
      (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 9, windUnit: 'kmh', accXwind: 36 })), X.DEF_CFG.windUnit].flat(),
    ['ms', 10, 'ms', 5, 'ms', 10, 10, 'kmh', 36, 'ms']);
  is('예전 설정 고치기: cfgVer 0 · 공통 시간축 10 Hz → 자동 · 강하율 구간 2 s → 1 s', (m => [m.gridHz, m.sinkWin, m.cfgVer])(X.migrateCfg({ gridHz: 10, sinkWin: 2 })), [0, 1, X.DEF_CFG.cfgVer]);
}

section('MATLAB 설정 기본값 표 (v0.60, matlab/fta_defaults.json)');
{
  // MATLAB 은 기록에 없는 설정을 이 표에서 읽음 — cfg.js 를 바꾸면 node scripts/matlab-defaults.js 로 다시 만들어야 함
  const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_defaults.json'), 'utf8')), D = JSON.parse(JSON.stringify(X.DEF_CFG));
  const diff = [...new Set([...Object.keys(M), ...Object.keys(D)])].filter(k => JSON.stringify(M[k]) !== JSON.stringify(D[k]));
  is('matlab/fta_defaults.json = cfg.js DEF_CFG (다른 키 없음)', diff, []);
  const MR = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_runways.json'), 'utf8')).runways;
  is('matlab/fta_runways.json = core.js RWY_PRESET (논산 · 포천, 다르면 node scripts/matlab-defaults.js)', JSON.stringify(MR), JSON.stringify(X.RWY_PRESET));
  const MS = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_style.json'), 'utf8')).sig, SC = X.SIG_COLOR, SP = X.SERIES_COLORS.light;
  is('0.77.2 matlab/fta_style.json = cfg.js 신호 고정 색 (다르면 node scripts/matlab-defaults.js)', JSON.stringify(MS), JSON.stringify(Object.fromEntries(Object.keys(SC).sort().map(k => [k, SP[SC[k]]]))));
  const MC = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_cmdpairs.json'), 'utf8')).pairs;
  is('0.94.2 matlab/fta_cmdpairs.json = cmdresp.js 명령 → 응답 짝 · 오차 이름 · 허용 키 (다르면 node scripts/matlab-defaults.js)', JSON.stringify(MC),
    JSON.stringify(Object.keys(X.CMD_ACT).map(cmd => ({ cmd, acts: X.CMD_ACT[cmd], name: X.CMD_ERR[cmd][0], tol: X.CMD_ERR[cmd][1] }))));
  const co = ['alt_msl', 'radalt', 'alt_wgs', 'gs', 'tas', 'cas', 'agl', 'eas'].map(k => SC[k]);
  is('0.77.2 같이 그리는 고도 · 속도 8신호는 서로 다른 색 · 정풍 ≠ 측풍', [new Set(co).size, SC.head !== SC.cross], [8, true]);
  // 0.77.4: 같은 칸에 그리는 신호끼리 색 구분 (OKLab ΔE×100, 색약 = Machado 2009 1형 · 2형 모의) — dataviz 색 검사와 같은 셈
  const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.substr(i, 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const MAC = { p: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    d: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
  const lab = ([r, g, b]) => { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * q, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * q, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * q]; };
  const sim = (h, k) => { const v = lin(h); return k ? MAC[k].map(r => Math.max(0, Math.min(1, r[0] * v[0] + r[1] * v[1] + r[2] * v[2]))) : v; };
  const dE = (a, b, k) => { const x = lab(sim(a, k)), y = lab(sim(b, k)); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const lum = h => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, cr = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const GRP = [['alt_msl', 'radalt', 'alt_wgs', 'agl'], ['gs', 'tas', 'cas', 'eas'], ['pitch', 'roll', 'hdg', 'q'], ['head', 'cross']], bad = [];
  for (const [mode, bg] of [['light', '#ffffff'], ['dark', '#262628']]) {
    const P = X.SERIES_COLORS[mode];
    for (const g of GRP) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = P[SC[g[i]]], b = P[SC[g[j]]], cv = Math.min(dE(a, b, 'p'), dE(a, b, 'd')), nv = dE(a, b);
      if (cv < 8 || nv < 15) bad.push(`${mode} ${g[i]}-${g[j]} 색약 ${cv.toFixed(1)} 정상 ${nv.toFixed(1)}`);
    }
    for (let i = 0; i < 8; i++) { if (cr(P[i], bg) < 3) bad.push(`${mode} ${P[i]} 대비 ${cr(P[i], bg).toFixed(2)}`); for (let j = i + 1; j < 8; j++) if (dE(P[i], P[j]) < 12) bad.push(`${mode} ${P[i]}-${P[j]} 정상 ${dE(P[i], P[j]).toFixed(1)}`); }
  }
  is('0.77.4 같은 칸 신호끼리 색약 ΔE ≥ 8 · 정상 ΔE ≥ 15, 8색 모두 정상 ΔE ≥ 12 · 바탕 대비 3:1 (라이트 · 다크)', bad, []);
  const badM = [];
  for (const [mode, bg] of [['light', '#ffffff'], ['dark', '#262628']]) {
    const M = X.MODE_COLORS[mode], P = X.SERIES_COLORS[mode];
    for (let i = 0; i < M.length; i++) {
      if (cr(M[i], bg) < 2) badM.push(`${mode} ${M[i]} 대비 ${cr(M[i], bg).toFixed(2)}`);
      for (let j = i + 1; j < M.length; j++) { const nv = dE(M[i], M[j]), cv = Math.min(dE(M[i], M[j], 'p'), dE(M[i], M[j], 'd')); if (nv < 15 || cv < 6) badM.push(`${mode} 구간 ${M[i]}-${M[j]} 정상 ${nv.toFixed(1)} 색약 ${cv.toFixed(1)}`); }
      for (const c of P) if (dE(M[i], c) < 12) badM.push(`${mode} 구간 ${M[i]} ↔ 선 ${c} 정상 ${dE(M[i], c).toFixed(1)}`);
    }
  }
  is('0.77.5 조종방식 구간 색: 구간끼리 정상 ΔE ≥ 15 · 색약 ΔE ≥ 6, 그래프 선 8색과 정상 ΔE ≥ 12, 바탕 대비 2:1 (라이트 · 다크)', badM, []);
  // M3: MATLAB 이 이름 앞부분 · 일부로 찾는 판정 항목이 HTML 판정 줄 만드는 코드에 그대로 있어야 함 (기록에 안 나오는 조건부 항목까지)
  const K = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_contract.json'), 'utf8')), src = ['verdict.js', 'limits.js', 'usar2.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  is('matlab/fta_contract.json 판정 항목 이름이 modea · limits · usar2 판정 줄에 모두 있음', K.verdictItems.filter(v => !src.includes(v.item)).map(v => v.item), []);
  // M5: usar2 예제(이륙 포기 · 복행 · 퍼포이징 · 지상 루프)가 지금 HTML 계산과 같음
  const { execFileSync } = require('child_process'); let ok = true; try { execFileSync(process.execPath, [path.join(ROOT, 'matlab', 'tests', 'make_usar2.js'), '--check'], { stdio: 'pipe' }); } catch (x) { ok = false; }
  is('matlab/examples/usar2_case.json · usar2_grid.csv = 지금 usar2.js 결과 (다르면 node matlab/tests/make_usar2.js)', ok, true);
}

section('events.js 사건 찾기 computeEventsOn(D) — 손계산');
// 비행 하나: 10 s 브레이크 해제 → 2 m/s² 가속 → 30 s 이륙(40 m/s) → RALT 3 m/s 상승 → 70~100 s 3 m/s 강하 → 100 s 접지(시단 +600 m) → 2 m/s² 감속 → 120 s 정지
// 착륙 활주 중 중심선 동쪽 5 m · 피치 25 s 부터 2 °/s · 대기속도(CAS) = GS × 1.1 · 연료 좌 100 + 우 150 kg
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
// v0.82.16: 바운스 세기 (events.js bounceCountOn, liftsTdsOn 에서 떼어 냄). 0/1 = 공중/지상 접지 기준
{
  const td = Int8Array.from([1, 0, 0, 1, 0, 1, 1]);
  is('바운스: 공중 2샘플 · 1샘플 → 2회, 가장 긴 공중 2', X.bounceCountOn(td, 0, 7, 10, 1), { nb: 2, mx: 2 });
  is('바운스: 최소 공중 2샘플이면 1회', X.bounceCountOn(td, 0, 7, 10, 2), { nb: 1, mx: 2 });
  is('바운스: 창(bw) 2샘플 안에서는 다시 닿지 않음 → 0회', X.bounceCountOn(td, 0, 7, 2, 1), { nb: 0, mx: 0 });
}
// 0.84.0: 이륙 그림 끝 = EOR + 216 m 와 높이 15 m 중 늦은 쪽 (짧은 활주로 · 논산 11R 에서 일찍 끊기던 것)
{
  const N = 100, g = { N, dt: 1, t: Array.from({ length: N }, (_, i) => i), v: {} }, dat = { grid: g, sig: {}, cfg: {} };
  const e = { type: 'to', R: 0, L: 10, C: -1, pts: {} };
  const F = len => ({ len, pos: i => ({ along: 100 * i, cross: 0 }) });        // 1 s 에 100 m
  const hOf = i => i <= 10 ? 0 : 2 * (i - 10);                               // 이륙 뒤 2 m/s 상승 → 15 m = 18 s
  const s = X.profRangeOn(dat, e, 0, N - 1, F(400), hOf), l = X.profRangeOn(dat, e, 0, N - 1, F(2000), hOf);
  is('이륙 그림: 짧은 활주로(400 m) → 높이 15 m 까지 (EOR + 216 m 뒤)', [s.b, s.bName], [18, '높이 15 m (EOR + 216 m 뒤)']);
  is('이륙 그림: 긴 활주로(2000 m) → 반대쪽 EOR + 216 m 그대로', [l.b, l.bName], [23, '반대쪽 EOR + 216 m']);
}
{
  const { g, D } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0], T = i => +g.t[i].toFixed(2);
  is('이륙 1 · 착륙 1', [ev.TO.length, ev.LD.length], [1, 1]);
  is('이륙: 시작 브레이크 해제 10 s · 이륙 30 s · 이륙완료(RALT 15.1 m) 35.1 s', [TO.rollUsed, TO.pts.R.t, TO.pts.L.t, T(TO.C)], ['brake', 10, 30, 35.1], 1e-9);
  is('이륙 지상활주 = ∫ 2(t−10) dt (10~30 s) = 400 m · 공중 = 40 m/s × 5.1 s = 204 m', [TO.rollGS, TO.airGS], [400, 204], 1e-6);
  is('이륙 지점 시단 거리 500 m · 방향 +1 · 활주로 "시험 36/18"', [TO.pts.L.along, TO.dir, TO.rwy.label], [500, 1, '시험 36/18'], 1e-3);
  is('착륙: 기준높이 통과 94.9 s · 접지 100 s · 강하율 3 m/s', [T(LD.A), LD.pts.D.t, LD.sink], [94.9, 100, 3], 1e-6);
  is('착륙 활주 끝(GS ≤ 30 km/h) 115.9 s · 거리 40·15.9 − 15.9² = 383.19 m', [T(LD.E), LD.rollGS], [115.9, 383.19], 1e-6);
  is('완전 정지(GS < 5 km/h 1 s) 119.4 s · 거리 40·19.4 − 19.4² = 399.64 m', [LD.stop.t, LD.stop.rollGS], [119.4, 399.64], 1e-6);
  is('접지점 시단 600 m · 활주 중 최대 중심선 편차 5 m · 바운스 0', [LD.pts.D.along, Math.abs(LD.maxCross), LD.bounce.n], [600, 5, 0], 0.01);
  is('지상/공중 상태: 0 s 지상 · 50 s 공중 · 130 s 지상', [ev.st[0], ev.st[500], ev.st[1300]], [1, 0, 1]);
  const ev2 = X.computeEventsOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { wowGlitch: 0.5 }) }));
  is('같은 자료 두 번 = 같은 결과 (전역 상태 없음)', [ev2.TO[0].rollGS, ev2.LD[0].rollGS], [400, 383.19], 1e-6);
}

section('limits.js 자세 · 한계 초과 (자료를 인자로)');
{
  const g = grid(60, (t, v, N) => { v.roll = new Float64Array(N); v.x = new Float64Array(N); for (let i = 0; i < N; i++) { v.roll[i] = i === 450 ? -7 : i === 470 ? 6 : 1; v.x[i] = t[i] >= 2 && t[i] < 3.5 ? 12 + (i === 25 ? 1 : 0) : t[i] >= 5 && t[i] < 5.5 ? 11 : 0; } });
  const tt = new Float64Array([0, 60]), c2 = v => sig(tt, new Float64Array([v, v]));
  const G = X.rwyGeomOf(RWY), e = { type: 'ld', pts: { D: { t: 50 } }, D: 500, A: 400, rwy: G, dir: 1 };
  const D = { grid: g, sig: { hdg: c2(10), pitch: c2(3), roll: c2(1), gs_n: c2(100), gs_e: c2(0) }, cfg: Object.assign({}, cfg0, { hdgVar: 2 }) };
  const a = X.evAttitudeOn(e, D);
  is('기수 10 + 편차 2 = 12° · 항적(GS 북 100, 동 0) 0° · 크랩 12° · 활주로와 12°', [a.hdg, a.trk, a.crab, a.hdgRwy, a.trkRwy], [12, 0, 12, 12, 0], 1e-9);
  is('접근(40~50 s) 최대 |롤| = −7° @ 45 s (부호 유지)', [a.maxRoll.v, a.maxRoll.t], [-7, 45], 1e-9);
  const lon = s => LO + s / (111320 * Math.cos(LA * Math.PI / 180));
  is('trackAtOn: GS 성분 없으면 위경도 ±1 s → 동쪽 이동 = 90°', X.trackAtOn({ grid: g, sig: { lat: c2(LA), lon: sig(tt, new Float64Array([lon(0), lon(600)])) }, cfg: cfg0 }, 30), 90, 1e-6);
  is('gridAbsMaxOn: 범위가 거꾸로면 NaN', X.gridAbsMaxOn(g, 'roll', 10, 5).v, NaN);
  const L = { key: 'x', lo: NaN, hi: 10, dur: 1, ph: 'all' }, r = X.excRunOn(L, g, null);
  is('excRunOn: > 10 이 1.5 s (2~3.5 s, 최대 13) → 1건 · 0.5 s 짜리는 1 s 미만이라 뺌', [r.n, r.eps[0].t0, r.eps[0].t1, r.eps[0].peak, r.eps[0].side], [1, 2, 3.5, 13, 'hi'], 1e-9);
  is('excRunOn: 공중만 보는데 내내 지상(st = 1) → 0건', X.excRunOn(Object.assign({}, L, { ph: 'air' }), g, new Int8Array(g.N).fill(1)).n, 0);
  const P = X.excParse('gs, , 100, 1, 공중, 주의\n없는항목, 1, 2\n# 주석');
  is('excParse: "gs,,100,1,공중,주의" → gs ≤ 100 · 1 s · 공중 · 주의 / 모르는 항목은 오류', [P.length, P[0].key, P[0].hi, P[0].dur, P[0].ph, P[0].lv, !!P[1].err], [2, 'gs', 100, 1, 'air', 'warn', true]);
  const R = X.excResultOn({ grid: g, cfg: { excTable: 'roll, -5, 5, 0' }, st: null });
  is('excResultOn: "roll, -5, 5" → 45 s −7° (아래) · 47 s 6° (위) 2건', [R.length, R[0].n, R[0].eps.map(x => x.side).join()], [1, 2, 'lo,hi']);
}

section('verdict.js 판정 숫자 (VR · 속도 · 방향 조종 · 중량)');
{
  const { D } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const rt = X.rotationTOn(TO, D);
  is('VR 시점: 활주 자세 0° + 3° 를 넘는 곳 = 25 + 3/2 = 26.5 s', rt.t, 26.5, 1e-9);
  const sT = X.evSpeedsOn(TO, D), sL = X.evSpeedsOn(LD, D), k = 3.6 * 1.1;
  is('VR = 2·16.5 m/s × 3.96 = 130.68 · VLOF = V15m = 40 × 3.96 = 158.4 km/h (CAS)', [sT.src, sT.vr, sT.vlof, sT.v15], ['cas', 33 * k, 40 * k, 40 * k], 1e-6);
  is('착륙: 기준높이 · 접근 최소 · 접지 = 158.4 km/h', [sL.vgate, sL.vapp, sL.vtd], [40 * k, 40 * k, 40 * k], 1e-6);
  const dc = X.dirCtlOn(LD, D);
  is('방향 조종: 접지 GS 144 → 50 % 72 km/h 는 110.1 s · 최대 편차 5 m', [dc.gs0, dc.gs50, +dc.t1.toFixed(2), dc.reached, Math.abs(dc.max)], [144, 72, 110.1, true, 5], 0.01);
  const W = X.acWeightAtOn(D, 50);
  is('중량 = 기준 1000 + 연료 좌 100 + 우 150 = 1250 kg', [W.w, W.parts.length], [1250, 2]);
  const W2 = X.acWeightAtOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { acBaseW: 0 }) }), 50);
  is('기준중량 없으면 NaN · 이유 표시', [W2.w, W2.why], [NaN, '기준중량 입력 필요']);
  // 0.91.0 (사용자): 총 중량 = 기준중량 + 임무장비 1~4 (비행마다 정해진 값, 입력) + 연료 3탱크 + 제빙액
  const W3 = X.acWeightAtOn(Object.assign({}, D, { cfg: Object.assign({}, D.cfg, { acPay1: 20, acPay2: 0, acPay3: 7.5, acPay4: 'x' }) }), 50);
  is('임무장비: 1000 + (20 + 7.5) + 연료 250 = 1277.5 kg · 넣은 칸만 항목 · 합', [W3.w, W3.payload, JSON.stringify(W3.pays.map(x => [x.k, x.n, x.v]))], [1277.5, 27.5, JSON.stringify([['acPay1', '임무장비 1', 20], ['acPay3', '임무장비 3', 7.5]])]);
  is('임무장비를 넣지 않으면 0 · 항목 없음 (전과 같은 값)', [W.payload, W.pays.length, W.w], [0, 0, 1250]);
  // 0.92.0 (사용자): 조종사가 넣은 임무장비 1~4 무게가 자료 열로 있으면 그 칸은 자료 값 (설정 값은 빼서 두 번 더하지 않음)
  { const g = D.grid, ps = (v) => ({ col: 'P', label: 'P', t: g.t, v: new Float64Array(g.t.length).fill(v), n: g.t.length, mdt: 1 });
    const W4 = X.acWeightAtOn(Object.assign({}, D, { sig: Object.assign({}, D.sig, { pay1: ps(55), pay4: ps(12) }), cfg: Object.assign({}, D.cfg, { acPay1: 20, acPay3: 7.5 }) }), 50);
    is('임무장비 자료 열: 1000 + 설정 3번 7.5 + 연료 250 + 자료 1번 55 + 4번 12 = 1324.5 kg (설정 1번 20 은 자료가 대신)',
      [W4.w, W4.payload, JSON.stringify(W4.pays.map(x => x.k)), JSON.stringify(W4.parts.map(x => [x.k, x.n, x.v]))],
      [1324.5, 7.5, JSON.stringify(['acPay3']), JSON.stringify([['fuel_l', '연료 좌', 100], ['fuel_r', '연료 우', 150], ['pay1', '임무장비 1 (자료)', 55], ['pay4', '임무장비 4 (자료)', 12]])]); }
  // 0.92.1 (사용자: 연료 · 제빙액이 다 있는데 '그 시각 값 없음'): 바뀔 때만 · 드물게 기록되는 중량 항목은 그 앞 마지막 값
  { const sg = (t, v) => ({ col: 'X', label: 'X', t: Float64Array.from(t), v: Float64Array.from(v), n: t.length, mdt: 1 });
    const sig = Object.assign({}, D.sig, { fuel_l: sg([0, 1, 2, 40, 41, 42], [100, 100, 100, 99, 99, 99]), deice: sg([0, 1, 2, 3, 120, 121], [20, 20, NaN, 20, 19, 19]),
      pay2: sg([10, 11], [33, 33]), pay3: sg([0, 1], [NaN, NaN]) });
    const W5 = X.acWeightAtOn(Object.assign({}, D, { sig, cfg: Object.assign({}, D.cfg, { acPay2: 5, acPay3: 7 }) }), 50);
    is('드문 기록: 연료 좌 99 (41 s 기록) · 제빙액 20 (3 s 기록) · 임무장비 2 자료 33 (입력 5 대신) · 3 자료 값 없음 → 입력 7 = 1000 + 99 + 150 + 20 + 33 + 7 = 1309',
      [W5.w, W5.why, JSON.stringify(W5.pays.map(x => x.k)), JSON.stringify(W5.held.map(x => [x.k, x.held]))], [1309, '', JSON.stringify(['acPay3']), JSON.stringify([['fuel_l', 42], ['deice', 3], ['pay2', 11]])]);
    const W6 = X.acWeightAtOn(Object.assign({}, D, { sig: Object.assign({}, D.sig, { deice: sg([300, 301], [20, 20]) }) }), 50);
    is('앞뒤로 값이 없으면 계산하지 않고 빠진 항목 이름을 알림 (뒤 첫 값은 120 s 안만)', [W6.w, W6.why], [NaN, '그 시각 앞뒤로 값 없음: 제빙액']); }
  // v0.74.1 (§27 안 3): 판정 줄 전체가 자료 D 만으로 — S · 화면 없이
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const VR = X.verdictRowsOn(Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 1, caution: 0 } } })), st = it => (VR.find(r => r.item.startsWith(it)) || {}).st;
  is('verdictRowsOn: 약속 항목 VR · V15m · 접근 속도 · 강하율 · 이륙 중량 · 착륙 중량 줄이 있음 (S 없이)', ['기수 들기 속도 VR', '15 m 높이 속도 V15m', '접근 속도', '접지 강하율', '이륙 중량', '착륙 중량'].map(k => VR.some(r => r.item.startsWith(k))), [true, true, true, true, true, true]);
  is('verdictRowsOn 판정: VR 130.7 ≥ VS1 120 적합 · V15m 158.4 ≥ 1.2 VS1 144 적합 · 접근 158.4 ≥ VREF 140 적합 · 활주 400 ≤ 450 적합 · 이륙 중량 1250 > 1200 부적합 · 강하율 3 > 2 부적합 · 착륙 중량 1250 ≤ 1300 적합 · 품질 경고 1 → 주의',
    ['기수 들기', '15 m 높이', '접근 속도', '지상활주 거리', '이륙 중량', '접지 강하율', '착륙 중량', '데이터 품질'].map(st), ['ok', 'ok', 'ok', 'ok', 'bad', 'bad', 'ok', 'warn']);
  is('verdictRowsOn: 기억 함수(D.unc · att · dyn · exc)를 주어도 같은 줄', JSON.stringify(X.verdictRowsOn(Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 1, caution: 0 } },
    unc: e => X.eventUncOn(D, e), att: e => X.evAttitudeOn(e, D), dyn: e => X.ldDynOn(e, D), exc: () => X.excResultOn(D) }))) === JSON.stringify(VR), true);
  is('rollRefTxtOn: 브레이크 해제 못 찾고 GS 기준이면 경고 · 브레이크 열 없음', [X.rollRefTxtOn({ rollUsed: 'gs' }, { cfg: { rollGs: 30, rollRef: 'brake' }, sig: {} }).ok, X.rollRefTxtOn({ rollUsed: 'gs' }, { cfg: { rollGs: 30, rollRef: 'brake' }, sig: {} }).txt],
    [false, '브레이크 해제를 찾지 못해 GS > 30 km/h부터 (브레이크 열 없음)']);
}

// 0.90.1 판정 지점 표시 (설계 2026-12-15 그래프 읽기): 판정 줄 → 그래프 위 점 · 이름표. 지점 · 신호가 없으면 뺌
{
  const { D, g } = FL, ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const D2 = Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 0, caution: 0 } }, sig: Object.assign({}, D.sig, { nz: sig(g.t, g.t.map(() => 1)) }) });
  const M = X.vdMarksOn(D2, LD), MT = X.vdMarksOn(D2, TO);
  is('vdMarksOn 착륙: 접지 강하율(레이더 고도) · 접지 하중 nz 2개, 접지 시각, 글에 측정 · 기준 · 판정 이름',
    [M.map(m => m.key).sort().join(), M.every(m => Math.abs(m.t - LD.pts.D.t) < 1e-9), M.every(m => /측정 /.test(m.text) && /기준 /.test(m.text) && / · (적합|주의|부적합|기준 없음|판정 보류)$/.test(m.text))],
    ['nz,radalt', true, true]);
  is('vdMarksOn 강하율: 판정 줄과 같은 값 · 판정 (3 > 2 부적합 → ✖)', (() => { const m = M.find(x => x.key === 'radalt'), r = X.verdictRowsOn(D2).find(x => x.type === 'ld' && x.item.startsWith('접지 강하율'));
    return [m.st, r.st, m.text.includes(`측정 ${r.val} m/s`), m.text[0]]; })(), ['bad', 'bad', true, '✖']);
  is('vdMarksOn 이륙: VR (기수 들기 26.5 s) · V15m (이륙완료) 2개, 대기속도 열(CAS)', [MT.map(m => m.key).join(), MT[0].t, MT[1].t === TO.pts.C.t], ['cas,cas', 26.5, true], 1e-9);
  const sg3 = Object.assign({}, D2.sig); delete sg3.radalt; delete sg3.vs;
  let M3 = null, err = '';
  try { M3 = X.vdMarksOn(Object.assign({}, D2, { sig: sg3 }), LD); } catch (x) { err = String(x); }
  is('vdMarksOn: 레이더 고도 · 수직 속도 열 없음 → 강하율 점 없음 · 오류 없음', [err, M3 && M3.some(m => /강하율/.test(m.item)), M3 && M3.length], ['', false, 1]);
  is('vdMarksOn: 이벤트 없음 → 빈 목록', X.vdMarksOn(D2, null), []);
  const sg4 = Object.assign({}, D2.sig); delete sg4.pitch; let M4 = null, err4 = '';
  try { M4 = X.vdMarksOn(Object.assign({}, D2, { sig: sg4 }), TO); } catch (x) { err4 = String(x); }
  is('vdMarksOn: 피치각 열 없음 → VR 점 없음 · 오류 없음 (V15m 은 그대로)', [err4, M4 && M4.map(m => m.item.slice(0, 2)).join()], ['', '15']);
}

// 0.90.1 그래프 아래 한 줄 요약 rangeSummaryOn (verdict.js): 최고 고도 · 최대 대기속도 · 구간 안 사건의 판정 수
{
  const { D, g } = FL, ev = X.computeEventsOn(D);
  const c2 = Object.assign({}, D.cfg, { accRule: 'simple', acVs1: 120, acVs0: 100, acVref: 140, accToRoll: 450, acMtow: 1200, acMlw: 1300, sinkUsar: 2 });
  const D2 = Object.assign({}, D, { cfg: c2, ev, quality: { summary: { warn: 0, caution: 0 } } });
  const VR = X.verdictRowsOn(D2).filter(r => r.type), n = st => VR.filter(r => r.st === st).length;
  is('rangeSummaryOn 전체 구간: 레이더 고도 최고 90 · CAS 최대 158 · 판정 수 (두 사건 모두 안)', X.rangeSummaryOn(D2, [g.t[0], g.t[g.N - 1]]),
    `이 구간: 최고 레이더 고도 90 · 최대 CAS 158 · 판정 ${n('bad') ? `부적합 ${n('bad')} · ` : ''}주의 ${n('warn')} · 확인 필요 ${n('hold')}`);
  is('rangeSummaryOn 이륙 전 10 s: 모두 0 · 판정 0', X.rangeSummaryOn(D2, [0, 10]), '이 구간: 최고 레이더 고도 0 · 최대 CAS 0 · 판정 주의 0 · 확인 필요 0');
  const sgA = Object.assign({}, D2.sig, { alt_msl: Object.assign(sig(g.t, g.t.map(t => 1000 + 20 * t)), { unit: 'm' }) });
  is('rangeSummaryOn: 해발 고도 있으면 그것 · 천 단위 쉼표 · 단위', X.rangeSummaryOn(Object.assign({}, D2, { sig: sgA }), [0, 100]).split(' · ')[0], '이 구간: 최고 고도 3,000 m');
  is('rangeSummaryOn: 고도 · 속도 열 없음 → 판정만', X.rangeSummaryOn(Object.assign({}, D2, { sig: {}, ev: { TO: [], LD: [] } }), [0, 10]), '이 구간: 판정 주의 0 · 확인 필요 0');
}

section('redund.js · validity.js 신호 고치기 한 곳 sigFixOn (v0.74.1, 검토 §27 안 4) — 손계산');
{
  // 고도 #1 = 100, #2 = 200 (0~30 s, 1 Hz). #1 유효 비트가 10~19 s 동안 0(무효) → 빼고, 그동안 자동 모드는 #2
  const T = Float64Array.from({ length: 31 }, (_, i) => i), mk = (v, extra) => sig(T, new Float64Array(31).fill(v), Object.assign({ kind: 'cont', label: 'ALT', col: 'f: ALT' }, extra));
  const bit = sig(T, Float64Array.from(T, t => t >= 10 && t < 20 ? 0 : 1), { kind: 'disc', label: '유효 비트', col: 'f: ALT_VALID' });
  const S0 = { alt_msl: mk(100, { col: 'f: ALT1' }), 'c2:alt_msl': mk(200, { col: 'f: ALT2' }), 'v:bit': bit };
  const cfg = { valAct: 'drop', frzSec: 0, raMax: 0, redRule: '', maxGap: 0, valOk: '', tOffset: 0 };
  const D = { sig: S0, cfg, grid: null, vbOf: { alt_msl: { vk: 'v:bit', h: 'ALT_VALID' } }, pairs: { alt_msl: { r1: 'r1', r2: 'r2', fam: 'ADS', auto: true } }, map: { alt_msl: 'r1' } };
  const X1 = X.sigFixOn(D), A = X1.put.alt_msl, val = t => A.v[Array.from(A.t).indexOf(t)];
  is('sigFixOn: 유효 비트로 #1 의 10~19 s 10개를 빼고 → 그동안 #2(200), 앞뒤는 #1(100) · 샘플 31개', [X1.vb.alt_msl.dropped, X1.vb.alt_msl.applied, A.n, val(9), val(10), val(19), val(20)], [10, true, 31, 100, 200, 200, 100]);
  is('sigFixOn: 사용 계통 구간 #1 → #2 → #1 (전환 2회) · 바뀐 신호 put = 합친 고도 · #1 원본 신호', [X1.red.alt_msl.segs.map(g => g.ch).join(), X1.red.alt_msl.sw.length, Object.keys(X1.put).sort().join()], ['1,2,1', 2, 'alt_msl,c1:alt_msl']);
  is('sigFixOn: 받은 신호 표는 그대로 (S.sig 는 runAnalysis 가 put 으로 한 번만 바꿈)', [S0.alt_msl.n, Object.keys(S0).length, S0.alt_msl.vbCut], [31, 3, undefined]);
  is('순서가 결과를 바꿈: 유효 비트를 안 빼고 합치면 #1 만 (그래서 순서를 sigFixOn 한 곳에서 정함)', X.redundancyOn(D).red.alt_msl.segs.map(g => g.ch).join(), '1');
  const RA = X.validityOn({ sig: { radalt: mk(700, {}) }, cfg: Object.assign({}, cfg, { raMax: 610 }), grid: null, vbOf: {} });
  is('validityOn: 레이더 고도 상한 610 m 넘는 700 m 31개 모두 뺌 · 결과표 raCut', [RA.raCut.radalt.dropped, RA.put.radalt.n], [31, 0]);
}

section('evtgeom.js 이착륙 그림 구간 · 이륙 정보 · 바람 (v0.65, 안 G) — 손계산');
{
  // 이륙: 10 s 브레이크 해제 → 2 m/s² 가속 → 30 s 이륙(40 m/s, 시단 500 m) → RALT 3 m/s. 방식 0 → 15 s 부터 자동이륙(82). 바람 동쪽에서 10 (풍속계 10 m)
  const sF = x => x < 10 ? 100 : x < 30 ? 100 + (x - 10) ** 2 : 500 + 40 * (x - 30);
  const g = grid(120, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt', 'mode', 'wspd', 'wdir']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = (x < 10 ? 0 : x < 30 ? 2 * (x - 10) : 40) * 3.6; [v.lat[i], v.lon[i]] = at(sF(x)); v.radalt[i] = x < 30 ? 0 : 3 * (x - 30);
      v.mode[i] = x < 15 ? 0 : 82; v.wspd[i] = 10; v.wdir[i] = 90; } });
  const G = X.rwyGeomOf(RWY), T = i => +g.t[i].toFixed(2);
  const cfg = Object.assign({}, cfg0, { winBefore: 30, winAfter: 30, toRef: 'radalt', windH: 10, windAdsH: 0, gustSec: 3, gsBridge: 10 });
  const dat = { grid: g, sig: {}, cfg }, e = { type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: G, dir: 1 };
  const A = X.atoSegOn(dat, e);
  is('atoSegOn: 자동이륙(82) 구간 = 15 s ~ 자료 끝', [T(A.a), A.b], [15, g.N - 1]);
  const P = X.evtPlotRangeOn(dat, e);
  is('evtPlotRangeOn 이륙: 자동이륙 시작 15 s → 반대쪽 EOR + 216 m (시단 3216 m = 97.9 s)', [P.from, P.to, T(P.i0), T(P.i1)], ['자동이륙 시작', '반대쪽 EOR + 216 m', 15, 97.9], 0.11);
  { const SP = X.sideSpecOn(dat, e);      // 0.85.0 (§35 안 D): 그림 기준선 · 높이 기준 한 곳 (화면 · 기록 side · MATLAB fg_side)
    is('sideSpecOn 이륙: 활주로 좌표 · 기준선 3000 + 216 m · EOR 0 / 3000 · 15 m · RALT 만 (AGL 없음 · 경고 없음)', [SP.frame, SP.ref.x, SP.ref.label, SP.eor.map(Math.round).join(), SP.h15, SP.height.ralt, SP.height.agl, SP.height.warn],
      ['runway', 3216, 'EOR + 216 m', '0,3000', 15, true, null, false], 1e-6);
    const gw = Object.assign({}, g, { v: Object.assign({}, g.v, { alt_wgs: Float64Array.from(g.v.radalt, x => 180 + x) }) }); delete gw.v.radalt;
    const W1 = X.sideSpecOn({ grid: gw, sig: {}, cfg }, e).height, W2 = X.sideSpecOn({ grid: gw, sig: {}, cfg }, Object.assign({}, e, { rwy: Object.assign({}, G, { elev: 180 }) })).height;
    is('sideSpecOn: RALT 없고 중앙점 고도 추정 → 경고 · 활주로 설정에 넣으면 경고 없음', [W1.agl.est, W1.warn, W2.agl.src, W2.warn], [true, true, '활주로 설정', false]);
    const R = X.sideRecOn(Object.assign({ ev: { TO: [e], LD: [] } }, dat), e);
    is('sideRecOn (기록 side): refX · h15 · warn · 활주로 길이', [R.refX, R.h15, R.warn, R.runway.len, R.frame], [3216, 15, false, 3000, 'runway']); }
  const TI = X.toInfoOn(dat, e);
  is('toInfoOn: 기준점 자동이륙 시작 · 지상활주 ∫2(t−10) (15~30 s) = 375 m · RALT 15 m(35 s) 까지 575 m · 기준점 시단 125 m', [TI.aName, TI.main.gs, T(TI.r15.i), TI.r15.gs, TI.hold.along], ['자동이륙 시작', 375, 35, 575, 125], 1e-3);
  const P2 = X.evtPlotRangeOn({ grid: g, sig: {}, cfg: Object.assign({}, cfg, { atoMode: '' }) }, Object.assign({}, e));
  is('자동이륙 값 없으면 이륙대기(브레이크 해제 10 s)부터', [P2.from, T(P2.i0)], ['이륙대기', 10]);
  const W = X.acWinOn(dat, e);
  is('acWinOn 이륙: 브레이크 해제 10 s → 50 ft(RALT 15.24 m = 35.1 s 칸)', [W.aName, T(W.a), W.bName, T(W.b)], ['브레이크 해제 (이륙시작)', 10, '50 ft', 35.1]);
  const AW = X.acWindOn(dat, e);
  is('acWindOn: 동쪽 바람 10 · 활주로 0° → 측풍 평균 +10 · 정풍 평균 0 (풍속계 10 m = 보정 없음)', [AW.crossSrc, AW.cross.mean, AW.head.mean, AW.hd], ['meas', 10, 0, 0], 1e-9);
  const e2 = { type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: null, dir: 0 };
  const RW = X.evtRwyOn(dat, e2);
  is('evtRwyOn: 판정 활주로 없으면 dat.rws(없으면 설정 활주로)에서 그림용 활주로 · 방향 +1', [RW.G.label, RW.dir, RW.disp], ['시험 36/18', 1, true]);
  // v0.66 (검토 F1): 판정 활주로가 없을 때 그림용 활주로(10° 돌아간 활주로)는 그림 좌표에만 — 바람 기준 방위 · 측풍은 활주 방향(0°) 그대로
  const R10 = X.rwyGeomOf({ name: '돈', lat1: LA, lon1: LO, lat2: LA + 3000 * Math.cos(10 * Math.PI / 180) / 111320, lon2: LO + 3000 * Math.sin(10 * Math.PI / 180) / (111320 * Math.cos(LA * Math.PI / 180)) });
  const mk = rws => Object.assign({}, dat, { rws }), e3 = () => ({ type: 'to', R: 100, L: 300, C: 351, pts: { r_brake: { i: 100 } }, rwy: null, dir: 0 });
  const Fd = X.evtFrameOn(mk([R10]), e3(), 100, 400), W10 = X.acWindOn(mk([R10]), e3()), W0 = X.acWindOn(mk([]), e3());
  is('F1: 그림 좌표는 그림용 활주로 10° · 바람 기준 방위는 활주 방향 0° · 측풍 평균 10 (그림용 활주로가 있든 없든 같음)', [Math.round(Fd.hdg), Math.round(W10.hd), W10.cross.mean, W0.cross.mean], [10, 0, 10, 10], 1e-6);
  const PR = X.evtPlotRangeOn(mk([R10]), e3()), PJ = X.evtPlotRangeOn(dat, e);
  is('F3: 그림용 활주로로 그린 구간은 그 활주로를 돌려줌 (기록 plotRange.runway) · 판정 활주로면 null', [PR.rwy && PR.rwy.label, PJ.rwy], ['돈 01/19', null]);
  { const ee = e3(), a1 = X.acWindOn(dat, ee), a2 = X.acWindOn(dat, ee), a3 = X.acWindOn(Object.assign({}, dat, { cfg: Object.assign({}, cfg, { gustSec: 5 }) }), ee);
    is('F5: 같은 자료 · 설정이면 바람 계산을 다시 쓰고(같은 객체) · gustSec 이 바뀌면 새로 계산 · 기억은 JSON 에 안 나옴', [a1 === a2, a3 !== a1, JSON.stringify(ee).includes('_acw')], [true, true, false]); }
  { const ee = e3(), r0 = X.evtRwyOn(mk([]), ee), r1 = X.evtRwyOn(mk([R10]), ee);
    is('F6: 활주로 목록이 바뀌면 그림용 활주로를 다시 고름 (없음 → 10° 활주로)', [r0, r1 && r1.G.label], [null, '돈 01/19']); }
  is('I′: modea 측풍 판정 vdXwindOn(돌풍) · xwSpdOn(평균) 이 자료 D 만으로 = 10 · 10', [X.vdXwindOn(e3(), dat), X.xwSpdOn(e3(), dat)], [10, 10], 1e-6);
  // 착륙: 시단 −600 m 에서 40 m/s 로 진입 · 20 s 접지(시단 200 m) · RALT 3 m/s 강하 · 30 s 정지
  const lF = x => x < 20 ? -600 + 40 * x : x < 30 ? 200 + 40 * (x - 20) - 2 * (x - 20) ** 2 : 400;
  const gl = grid(40, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = (x < 20 ? 40 : x < 30 ? 40 - 4 * (x - 20) : 0) * 3.6; [v.lat[i], v.lon[i]] = at(lF(x)); v.radalt[i] = x < 20 ? 3 * (20 - x) : 0; } });
  const el = { type: 'ld', A: 150, D: 200, E: 290, stop: { i: 300 }, pts: {}, rwy: G, dir: 1 };
  const PL = X.evtPlotRangeOn({ grid: gl, sig: {}, cfg }, el), Tl = i => +gl.t[i].toFixed(2);
  is('evtPlotRangeOn 착륙: 진입 EOR − 216 m (시단 −216 m = 9.6 s) → 정지 30 s', [PL.from, PL.to, Tl(PL.i0), Tl(PL.i1)], ['진입 EOR − 216 m', '정지', 9.6, 30], 0.11);
}

section('evtgeom.js 이착륙 공통 시간축 (v0.77) — 기준 · 눈금 간격 (MATLAB fttick · fta_evtaxis 와 같은 표, fta_selftest 도 같은 값)');
{
  const st = [4, 9, 9.1, 30, 39.44, 71.1, 100, 400, 2000].map(X.timeStepOf);
  is('timeStepOf: 구간 4 · 9 · 9.1 · 30 · 39.44 · 71.1 · 100 · 400 · 2000 s → 간격 0.5 · 1 · 2 · 5 · 5 · 10 · 15 · 60 · 300 s', st, [0.5, 1, 2, 5, 5, 10, 15, 60, 300]);
  const R1 = X.relTickVals(-11.6, 59.5), R2 = X.relTickVals(-28.86, 10.58);
  is('relTickVals 이륙 예제 [−11.6, 59.5] → 10 s 간격 −10 … 50', [R1.step, ...R1.vals], [10, -10, 0, 10, 20, 30, 40, 50]);
  is('relTickVals 착륙 예제 [−28.86, 10.58] → 5 s 간격 −25 … 10', [R2.step, ...R2.vals], [5, -25, -20, -15, -10, -5, 0, 5, 10]);
  const e = { type: 'to', pts: { R: { t: 100 }, L: { t: 118 } } }, eL = { type: 'ld', pts: { D: { t: 500 } } };
  is('evtT0On: 이륙 = 이륙시작 · 없으면 이륙 · 착륙 = 접지', [X.evtT0On(e).name, X.evtT0On(e).t, X.evtT0On({ type: 'to', pts: { L: { t: 118 } } }).label, X.evtT0On(eL).t],
    ['이륙시작', 100, '이륙 기준 시간 [s] (− 이전 · + 이후)', 500]);
}
section('record.js 분석 기록 조립 recordOn · MATLAB 약속 (v0.69, 검토 §26)');
{
  const J = x => JSON.stringify(x), C = require('../contract');
  const rec = X.recordOn({ a: () => 1, b: () => undefined, c: () => { throw new Error('없음 x'); }, d: miss => { miss.push({ field: 'd.e', error: '안쪽' }); return { e: null }; } }, { appVersion: '9.9.9', created: 'T' });
  is('recordOn: 차례 type · appVersion · created · 조각 · missing, undefined 칸은 안 넣음, 오류 조각은 null', J(Object.keys(rec)), J(['type', 'appVersion', 'created', 'a', 'c', 'd', 'missing']));
  is('recordOn: 오류 · 조각 안쪽 오류(miss 인자)가 missing 에 { field, error } 로', J(rec.missing), J([{ field: 'c', error: '없음 x' }, { field: 'd.e', error: '안쪽' }]));
  is('recordOn: 오류 없으면 missing = []', J(X.recordOn({ a: () => 0 }, { appVersion: '1', created: 'T' }).missing), '[]');
  const ex = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'examples', f), 'utf8'));
  const EX = ['sample_record.json', 'v44_record.json', 'usar_record.json', 'weight_record.json', 'red_record.json', 'long_record.json'].map(ex);
  is('예제 기록 6개 (v0.35~0.44 · 0.89.1 긴 샘플): 그 버전까지 생긴 약속 경로가 모두 있음', J(EX.map(r => C.fieldsMissing(r))), J(EX.map(() => [])));
  const v44 = EX[1], parts = Object.fromEntries(['testInfo', 'profile', 'results', 'verdict', 'criteria', 'traces', 'columnRes'].map(k => [k, () => v44[k]]));
  is('recordOn 으로 다시 모은 v0.44 기록: 0.44.3 이면 빠진 것 없음', C.contractMissing(X.recordOn(parts, { appVersion: '0.44.3', created: 'T' })), []);
  is('같은 조각을 0.69.0 기록이라 하면 그 뒤 생긴 것만 빠짐 (takeoffInfo 0.50 · plotRange 0.65)',
    J(C.fieldsMissing(X.recordOn(parts, { appVersion: '0.69.0', created: 'T' })).filter(p => !/^results\.(takeoffs|landings)\[\]\.plotRange\./.test(p)).sort()),
    J(['results.landings[].plotRange', 'results.takeoffs[].plotRange', 'results.takeoffs[].takeoffInfo']));
  is('경로 걷기: 부모가 null 이면 그 아래는 안 봄 (plotRange.runway = null)', C.fieldsMissing({ appVersion: '0.69.0', results: { takeoffs: [{ plotRange: { runway: null } }] } }, { fields: { 'results.takeoffs[].plotRange.runway': '0.67.0', 'results.takeoffs[].plotRange.runway.label': '0.67.0' } }), []);
  const EXF = ['fuel_record.json', 'perf_record.json', 'gnss_record.json', 'plan_record.json', 'cmdresp_record.json'].map(ex);     // v0.74 연료 · v0.75 비행 성능 · v0.78 GNSS · v0.79 시험 계획 예제 (기록 칸 일부만 — 이름 검사에만)
  is('연료 · 비행 성능 · GNSS · 시험 계획 · 명령 추종 예제 기록: results.fuel · perf · gnss · plan · cmdresp 약속 경로 모두 있음', J(EXF.map((r, i) => C.fieldsMissing(r).filter(p => p.startsWith(['results.fuel', 'results.perf', 'results.gnss', 'results.plan', 'results.cmdresp'][i])))), J([[], [], [], [], []]));
  is('MATLAB 코드가 읽는 기록 이름 ⊆ 약속 fields ∪ notRecord (자체 시험 빼고 .m 전부, 연료 · 비행 성능 예제 포함)', J(C.matlabUnknownNames([...EX.slice(0, 5), ...EXF])), '{}');
}

section('record.js 결과 칸 resultsOn(D, X) — 자료만으로 (v0.71, 검토 §26 2단계)');
{
  const J = x => JSON.stringify(x), C = require('../contract'), { D: D0 } = FL;
  const sigL = Object.fromEntries(Object.entries(D0.sig).map(([k, s]) => [k, Object.assign({}, s, { label: k.toUpperCase(), unit: k === 'gs' ? 'km/h' : '', col: k })]));
  const ev = X.computeEventsOn(D0), D = Object.assign({}, D0, { sig: sigL, cfg: Object.assign({}, X.DEF_CFG, D0.cfg, { tOffset: 9 * 3600 }), ev, rws: [], posFill: null, modes: null, quality: null });
  const Xs = { dynamics: () => undefined, modeName: v => '방식 ' + v,       // v0.73.1: unc · speeds · attitude 는 X 에서 빠짐 (resultsOn 이 D 로 계산)
    redundancy: () => null, dataValidity: () => null, exceedances: () => null, rejectGoAround: () => [] };
  const miss = [], R = X.resultsOn(D, Xs, miss), TO = ev.TO[0], LD = ev.LD[0];
  is('이륙 1 · 착륙 1 · 비행 1 (이륙 ~ 접지 시간) · 계산 오류 없음', J([R.takeoffs.length, R.landings.length, R.flights.length, R.flights[0].duration, miss]), J([1, 1, 1, +(LD.pts.D.t - TO.pts.L.t).toFixed(4), []]));
  is('지점: 이륙 시각 · 행 번호 · 시계 (tOffset 9 h) · 불확도 = eventUncOn 넷째 자리', J([R.takeoffs[0].liftoff.t, R.takeoffs[0].liftoff.i, R.takeoffs[0].liftoff.clock, R.takeoffs[0].rollU, R.landings[0].sinkU]), J([+TO.pts.L.t.toFixed(4), TO.pts.L.i, X.hms(TO.pts.L.t + 9 * 3600), +X.eventUncOn(D, TO).rollU.toFixed(4), +X.eventUncOn(D, LD).sinkU.toFixed(4)]));
  { const sT = X.evSpeedsOn(TO, D), sL = X.evSpeedsOn(LD, D), aT = X.evAttitudeOn(TO, D), r4 = x => isFinite(x) ? +x.toFixed(4) : null, r3 = x => isFinite(x) ? +x.toFixed(3) : null;
    is('속도 · 자세 기록 칸 = evSpeedsOn · evAttitudeOn (v0.73.1, X 없이 D 만)', J([R.takeoffs[0].speeds.vlof, R.takeoffs[0].speeds.v15, R.landings[0].speeds.vtd, R.takeoffs[0].attitude.pitch, R.takeoffs[0].attitude.track, 'maxPitch' in R.landings[0].attitude]), J([r4(sT.vlof), r4(sT.v15), r4(sL.vtd), r3(aT.pitch), r3(aT.trk), false]));
    is('속도 기록 값이 실제로 있음 (GS · CAS 자료로 이륙 · 접지 속도 > 0)', J([R.takeoffs[0].speeds.vlof > 0, R.landings[0].speeds.vtd > 0]), J([true, true])); }
  is('공통 시간축 열 이름 = 신호 이름[단위] (MATLAB fta_read_grid)', [R.grid.columns.gs, R.grid.columns.lat, R.grid.points], ['GS[km/h]', 'LAT', D.grid.N]);
  is('그림 구간 · 바람 · 이륙 정보는 D 만으로 (evtgeom)', J([R.takeoffs[0].plotRange.i0 < R.takeoffs[0].plotRange.i1, R.landings[0].plotRange.i0 < R.landings[0].plotRange.i1, typeof R.takeoffs[0].wind, 'takeoffInfo' in R.takeoffs[0]]), J([true, true, 'object', true]));
  const rec = X.recordOn({ testInfo: () => ({ no: '', date: '', ac: '', site: '' }), profile: () => ({ cfg: {} }), results: m => X.resultsOn(D, Xs, m), verdict: () => [] }, { appVersion: '0.71.0', created: 'T' });
  is('recordOn + resultsOn 기록: results 아래 MATLAB 약속 경로가 다 있음 (speeds 속까지, v0.73.1)', C.fieldsMissing(rec).filter(p => p.startsWith('results.')), []);
  const m2 = [], R2 = X.resultsOn(D, Object.assign({}, Xs, { dynamics: () => { throw new Error('동역학 없음'); } }), m2);
  is('X 계산 하나가 오류: 그 칸만 null · missing 에 그 경로', J([R2.landings[0].dynamics, R2.takeoffs[0].attitude !== null, m2.map(x => x.field)]), J([null, true, ['results.landings[0].dynamics']]));
}

section('valid.js 불확도 eventUncOn(D, e) · record.js 시험 정보 testInfoOn (v0.72, 검토 §26 2단계) — 손계산');
{
  const J = x => JSON.stringify(x), { D: D0 } = FL, D = Object.assign({}, D0, { cfg: Object.assign({}, X.DEF_CFG, D0.cfg) }), ev = X.computeEventsOn(D), TO = ev.TO[0], LD = ev.LD[0];
  const c = D.cfg, S12 = Math.sqrt(12), dt = D.grid.dt, Pw = 0.1;          // WOW 좌·우 기록 주기 0.1 s
  const uT = X.eventUncOn(D, TO), uL = X.eventUncOn(D, LD);
  is('시각 불확도 tU = 2 × WOW 주기 ÷ √12', [uT.tU, uL.tU], [2 * Pw / S12, 2 * Pw / S12]);
  const v0 = Math.abs(TO.pts.R.gs) / 3.6, v1 = Math.abs(TO.pts.L.gs) / 3.6;
  const roll = [0.1 * v0 / S12, Pw * v1 / S12, Math.hypot(v0, v1) * dt / S12, c.uGs / 3.6 * TO.rollT];
  is('이륙 거리 불확도 rollU = 2 √(시작 · 끝 · 시간축 · GS 정확도²) (이륙 시작 = 브레이크 주기)', uT.rollU, 2 * Math.hypot(...roll), 1e-9);
  is('착륙 강하율 불확도 sinkU = 2 √2 uHt ÷ sinkWin · 이륙에는 없음', [uL.sinkU, uT.sink], [2 * Math.SQRT2 * c.uHt / c.sinkWin, null]);
  is('이벤트를 고치지 않음 (_unc 캐시는 S 쪽 eventUnc 만)', [TO._unc, LD._unc], [undefined, undefined]);
  const noGs = Object.assign({}, D, { grid: Object.assign({}, D.grid, { v: Object.assign({}, D.grid.v, { gs: undefined }) }) });
  is('GS 없는 시간축: gsGapOn 은 빈 공백 (예전 gsGap 과 같음)', J(X.gsGapOn(noGs.grid, c, TO.R, TO.L)), J({ filled: 0, lost: 0 }));
  is('시험 정보: 정해진 칸만 · <>&" 빼고 · 80자', J(X.testInfoOn({ no: 'A<1>&"2', date: 'x'.repeat(90), zz: '버림' })), J(Object.fromEntries(X.TI_FIELDS.map(([k]) => [k, k === 'no' ? 'A12' : k === 'date' ? 'x'.repeat(80) : '']))));
  is('시험 정보: 저장값이 없거나 이상해도 빈 칸 (null · 숫자 · 글자)', [null, 5, 'abc'].map(r => Object.values(X.testInfoOn(r)).join('')), ['', '', '']);
}

section('core.js 상태 신호 구간 modeSegsOn (v0.73.1, 검토 §27 안 1 — fuel.js · sysModeStats 가 같이 씀)');
{
  const J = x => JSON.stringify(x), sg = { t: [0, 1, 2, 3, NaN, 5, 6], v: [1, 1, 3, 3, 9, 1, NaN], n: 7 };
  is('값이 바뀌는 곳에서 나눔 · 끝 = 다음 값 시작 · 빈 값 건너뜀', J(X.modeSegsOn(sg).map(g => [g.v, g.t0, g.t1])), J([[1, 0, 2], [3, 2, 5], [1, 5, 5]]));
  is('신호 없음 · 빈 신호 → 빈 목록', J([X.modeSegsOn(null), X.modeSegsOn({ t: [], v: [], n: 0 })]), J([[], []]));
}

section('gnss.js GNSS 품질 · 나쁜 구간 · 위치 불확도 (v0.78.0) — 손계산');
{
  // 10 Hz, 20 s (200 칸): 위성 12 · HDOP 0.9 가 기본. 5.0 ~ 7.0 s 위성 4 (2 s), 12.0 ~ 12.5 s HDOP 3 (0.5 s, 최소 1 s 보다 짧음), 15.0 ~ 18.0 s HDOP 2.5 (3 s)
  const N = 200, dt = 0.1, t = Float64Array.from({ length: N }, (_, i) => i * dt);
  const ns = new Float64Array(N).fill(12), hd = new Float64Array(N).fill(0.9);
  for (let i = 50; i < 70; i++) ns[i] = 4;
  for (let i = 120; i < 125; i++) hd[i] = 3;
  for (let i = 150; i < 180; i++) hd[i] = 2.5;
  hd[100] = NaN;                                                                         // 빈칸은 판단에서 빠짐 (위성 수로는 좋음)
  const cfg = Object.assign({}, X.DEF_CFG), D = { grid: { N, dt, t, v: { nsat: ns, hdop: hd } }, cfg };
  const G = X.gnssOn(D);
  is('나쁜 구간 2곳 (위성 4개 2 s · HDOP 2.5 3 s), 0.5 s 짧은 구간은 빠짐', JSON.stringify(G.segs.map(x => [x.t0, x.t1, x.dur, x.satMin, x.hdopMax].map(v => +v.toFixed(6)))), JSON.stringify([[5, 7, 2, 4, 0.9], [15, 18, 3, 12, 2.5]]));
  is('전체: 위성 최소 4 · HDOP 최대 3 · 나쁜 시간 5 s · 값 있는 칸 100 %', [G.satMin, G.hdopMax, +G.badDur.toFixed(6), G.cover], [4, 3, 5, 1]);
  const W = X.gnssWinOn(D, 140, 190);
  is('창 14 ~ 19 s: HDOP 최대 2.5 → 위치 σ = 1.5 × 2.5 = 3.75 m · 나쁜 3 s', [W.hdopMax, W.satMin, +W.badDur.toFixed(6), +W.uPos.toFixed(6)], [2.5, 12, 3, 3.75]);
  is('창 0 ~ 4 s: HDOP 0.9 < 1 → 위치 σ = 1.5 m 그대로', +X.gnssWinOn(D, 0, 40).uPos.toFixed(6), 1.5);
  is('HDOP 열만 (HDOP 2.5 구간 1곳) · 위성 수 열만 (위성 4 구간 1곳) 있어도 됨, 둘 다 없으면 null', [X.gnssOn({ grid: { N, dt, t, v: { hdop: hd } }, cfg }).segs.length, X.gnssOn({ grid: { N, dt, t, v: { nsat: ns } }, cfg }).segs.length, X.gnssOn({ grid: { N, dt, t, v: {} }, cfg }), X.gnssWinOn({ grid: { N, dt, t, v: {} }, cfg }, 0, 9)], [1, 1, null, null]);
  const R = X.gnssRecOn(D);
  is('기록 results.gnss: 구간 2 · 기준 6 / 2 / 1 s', [R.segs.length, R.minSat, R.maxHdop, R.minDur, R.badDur], [2, 6, 2, 1, 5]);
}

section('plan.js 시험 계획 대비 실적 (v0.79.0) — 손계산');
{
  const J = x => JSON.stringify(x);
  const p = X.planParse('# 설명 줄\n시험점,고도(m),속도(km/h),시간(s),고도허용,속도허용,조종방식\nA,1000,200,,,,\nB;1500;250;20;50;10;3\nC,abc,200\n');
  is('계획 읽기: 머리 이름으로 칸 찾기 · 쉼표 · 세미콜론 · # 줄 · 숫자 아닌 줄은 오류', J([p.pts.map(x => [x.id, x.alt, x.spd, x.dur, x.altTol, x.spdTol, x.mode]), p.errs.length]),
    J([[['A', 1000, 200, null, null, null, null], ['B', 1500, 250, 20, 50, 10, 3]], 1]));
  is('영문 머리 (alt_tol 을 alt 보다 먼저) · 고도 칸 없으면 오류 · 빈 글 → 점 없음', J([X.planParse('id,alt,eas,alt_tol\nX,10,20,5').pts[0].altTol, X.planParse('id,eas\nX,1').errs.length, X.planParse('').pts.length]), J([5, 1, 0]));
  // 1 Hz 600 s: 0 ~ 100 지상, 공중 고도 1000 (100 ~ 300 s) → 1500 (300 ~ 600 s), EAS 200 → 250 (420 s 부터)
  const N = 601, t = Float64Array.from({ length: N }, (_, i) => i), st = new Int8Array(N).map((_, i) => i < 100 ? 1 : 0);
  const alt = Float64Array.from(t, x => x < 300 ? 1000 : 1500), eas = Float64Array.from(t, x => x < 420 ? 200 : 250), mode = Float64Array.from(t, x => x < 450 ? 3 : 5);
  const plan = '시험점,고도,속도,시간,조종방식\nA,1000,200,60,\nB,1500,250,60,3\nC,1500,250,60,\nD,3000,300,10,';
  const D = { grid: { N, dt: 1, t, v: { alt_msl: alt, eas, mode } }, st, cfg: Object.assign({}, X.DEF_CFG, { testPlan: plan }) };
  const P = X.planOn(D), row = id => P.rows.find(r => r.id === id);
  is('A: 공중 100 ~ 300 s (200 s, 지상 칸 뺌) → 완료 · 평균 1000 / 200', J([row('A').status, row('A').best.dur, row('A').best.t0, row('A').best.alt, row('A').best.spd]), J(['완료', 200, 100, 1000, 200]));
  is('B: 조종방식 3 인 420 ~ 450 s 만 (30 s < 60 s) → 부족 · C: 방식 무관 420 ~ 601 s → 완료', J([row('B').status, row('B').best.dur, row('C').status, row('C').best.dur]), J(['부족', 30, '완료', 181]));
  is('D: 상자에 안 들어감 → 미실시 · 가장 가까운 k = max(1500/30, 50/5) = 50 · 합계 완료 2 부족 1 미실시 1', J([row('D').status, row('D').near.k, P.done, P.short, P.none]), J(['미실시', 50, 2, 1, 1]));
  is('속도 신호: EAS 없으면 CAS · 설정 planSpd = tas 인데 없으면 신호 없음', J([X.planSigs({ v: { alt_wgs: 1, cas: 1 } }, { planSpd: 'auto' }), X.planOn({ grid: D.grid, st, cfg: Object.assign({}, D.cfg, { planSpd: 'tas' }) }).rows[0].status]),
    J([{ h: 'alt_wgs', v: 'cas' }, '신호 없음']));
  const R = X.planRecOn(D);
  is('기록 results.plan: 4점 · 신호 · A 완료 t0 100 · 계획 없음 → null', J([R.points.length, R.altSignal, R.spdSignal, R.points[0].status, R.points[0].t0, X.planRecOn({ grid: D.grid, st, cfg: X.DEF_CFG })]), J([4, 'alt_msl', 'eas', '완료', 100, null]));
}

section('fuel.js 연료 소모율 L/h → kg/h · 비행 전체 · 체계모드 · 연료량 감소 (v0.73) — 손계산');
{
  const J = x => JSON.stringify(x), a = 594.5418 / (800 * 800);
  is('VCF: 15 °C = 1, 35 °C = exp(−a·20·(1 + 0.8·a·20)), a = 594.5418/800²', [X.fuelVcfOn(800, 15), X.fuelVcfOn(800, 35)], [1, Math.exp(-a * 20 * (1 + 0.8 * a * 20))], 1e-12);
  const dr = (X.fuelRhoOn(800, 25) - X.fuelRhoOn(800, 5)) / 20;
  is('밀도 기울기 (5 ~ 25 °C) 가 공개 근사식 −0.81 kg/m³/°C 와 같은 크기 (−0.70 ~ −0.85)', dr > -0.85 && dr < -0.70, true);
  // 1 시간: 유량 360 L/h, 연료 온도 T, 좌·우 탱크가 각 144 kg 씩 줄어듦, 조종방식 82(자동이륙) → 83(자동착륙), 체계모드 1 · 3 · 1
  const mk = (o = {}) => {
    const T = 3600, dt = 1, N = (T + 120) / dt + 1, t = Float64Array.from({ length: N }, (_, i) => i * dt - 60), v = {};     // 자료는 −60 ~ 3660 s
    v.ff = new Float64Array(N).fill(360); v.fuel_t = new Float64Array(N).fill(o.T ?? 15);
    const drop = o.drop ?? 288;
    v.fuel_l = Float64Array.from(t, x => 500 - drop / 2 * x / T); v.fuel_r = Float64Array.from(t, x => 400 - drop / 2 * x / T);
    if (o.gap) for (let i = 1000; i <= 1100; i++) v.ff[i] = NaN;
    if (o.spike) v.fuel_l[62] = 1500;     // t = 2 s (비행 시작 0 s 의 앞뒤 5 s 창 안)
    if (o.noTemp) delete v.fuel_t; if (o.noFF) delete v.ff;
    const g = { N, dt, hz: 1, t, v }, raw = f => ({ t, v: Float64Array.from(t, f), n: N });
    // 조종방식: 이륙 전 지상 점검에서 자동이륙(82)을 잠깐 켰다 끔 (o.toggle: −55 ~ −50 s) → 0 ~ 1800 자동이륙 · 1800 ~ 3600 자동착륙
    const mf = x => o.toggle && x >= -55 && x < -50 ? 82 : x < 0 ? 80 : x < 1800 ? 82 : x < 3600 ? 83 : 96;
    const sg = o.noMode ? {} : { mode: raw(mf) }; if (!o.noMode) v.mode = Float64Array.from(t, mf);
    sg.sysmode = raw(x => x < 1200 ? 1 : x < 2400 ? 3 : 1);
    // 이착륙 사건 (공통 시간축 칸 i = t + 60): 활주 시작 5 s · 이륙 60 s · 접지 3540 s · 정지 3590 s
    const at = x => ({ i: x + 60, t: x }), EV = { TO: [{ type: 'to', R: 65, L: 120, pts: { R: at(5), L: at(60) } }], LD: [{ type: 'ld', D: 3600, E: 3650, pts: { D: at(3540), E: at(3590) } }] };
    return { grid: g, sig: sg, cfg: Object.assign({}, X.DEF_CFG, { atoMode: '82', aldMode: '83' }, o.cfg || {}), ev: o.ev === undefined ? EV : o.ev };
  };
  const F = X.fuelOn(mk()), fl = F.rows[0], m1 = F.rows.find(r => r.v === 1), m3 = F.rows.find(r => r.v === 3);
  is('15 °C · 360 L/h · ρ15 800 → 비행 전체 288 kg/h · 1 시간 288 kg · 자료 비율 1', [fl.kgh, fl.kg, fl.t, fl.cover], [288, 288, 3600, 1], 1e-9);
  is('비행 전체 = 첫 이륙에 이어진 82 구간 시작 ~ 마지막 착륙에 이어진 83 구간 끝 (설정 값)', J([fl.name, F.window.how, F.window.t0, F.window.t1]), J(['비행 전체', 'mode', 0, 3600]));
  const Ft = X.fuelOn(mk({ toggle: true })), D0 = mk({ toggle: true }), A0 = X.atoSegOn(D0, D0.ev.TO[0]);
  is('이륙 전 지상 점검에서 자동이륙을 잠깐 켰다 꺼도 시작은 이륙에 이어진 구간 (0 s, 예전 방식이면 −55 s) = 이착륙 탭 atoSegOn', J([Ft.window.t0, Ft.rows[0].t, D0.grid.t[A0.a]]), J([0, 3600, 0]));
  const Fh = X.fuelOn(mk({ cfg: { aldMode: '99' } }));
  is('자동착륙 값이 착륙 근처에 없음 → 끝은 착륙 정지 3590 s (근거 mixed)', J([Fh.window.how, Fh.window.t0, Fh.window.t1]), J(['mixed', 0, 3590]));
  const Fa = X.fuelOn(mk({ ev: null }));
  is('이착륙 사건이 없으면 기록 전체의 첫 82 ~ 마지막 83 (근거 modeAll)', J([Fa.window.how, Fa.window.t0, Fa.window.t1]), J(['modeAll', 0, 3600]));
  is('연료량 감소: 좌+우 288 kg · 차이 0 · 게이지로 본 ρ15 = 800', [fl.gauge, fl.diff, F.rho15Gauge], [288, 0, 800], 1e-6);
  is('체계모드 1 은 두 구간을 한 줄로 (자료 전체에서 2520 s · 201.6 kg), 3 은 1200 s · 96 kg', [m1.n, m1.t, m1.kg, m3.t, m3.kg], [2, 2520, 201.6, 1200, 96], 1e-6);
  is('체계모드 이름은 이름표 (001 = 지상, 011 = 임무)', [m1.name, m3.name], ['지상', '임무']);
  const F35 = X.fuelOn(mk({ T: 35 }));
  is('연료 온도 35 °C: kg/h = 360 × ρ(35) / 1000 · 평균 온도 35 · 밀도 ρ(35)', [F35.rows[0].kgh, F35.rows[0].T, F35.rows[0].rho], [360 * X.fuelRhoOn(800, 35) / 1000, 35, X.fuelRhoOn(800, 35)], 1e-9);
  const Fn = X.fuelOn(mk({ noTemp: true }));
  is('온도 열 없음: 15 °C 로 계산 · 온도 칸 NaN · 밀도 = ρ15', [Fn.tempSig, Fn.rows[0].kgh, Fn.rows[0].T, Fn.rows[0].rho], [false, 288, NaN, 800], 1e-9);
  const Fg = X.fuelOn(mk({ gap: true }));
  is('유량 빈칸 101 샘플: 그 앞뒤 102 s 를 빼고 적분 · 자료 비율 (3600−102)/3600 · 평균 kg/h 는 288 그대로', [Fg.rows[0].cover, Fg.rows[0].kgh, Fg.rows[0].kg], [(3600 - 102) / 3600, 288, 288 * (3600 - 102) / 3600], 1e-9);
  is('게이지 튐 한 샘플(+1000 kg)은 앞뒤 5 s 중앙값에서 빠짐 (중앙값이 한 샘플 옮겨 가 0.08 kg 이내)', X.fuelOn(mk({ spike: true })).rows[0].gauge, 288, 0.081);
  { // 0.89.1: 연료량 파일이 먼저 끝나 끝 칸이 비면 창 안에서 값 있는 마지막 칸으로 당김 (긴 샘플 20 Hz: 끝 0.15 s 빈 칸)
    const t = Float64Array.from({ length: 11 }, (_, i) => i), q = Float64Array.from(t, x => x >= 9 ? NaN : 100 - x);
    const g = { N: 11, dt: 1, t, v: { fuel_l: q } }, c = { fuelGaugeWin: 5 };
    is('연료량 끝 칸 빈 칸: t 10 → 값 있는 마지막 8 s (92) · t 20 (창 5 s 밖) → NaN · t 5 → 창 3 s 로 줄여 중앙값 95', [X.fuelGaugeAtOn(g, c, 10), X.fuelGaugeAtOn(g, c, 20), X.fuelGaugeAtOn(g, c, 5)], [92, NaN, 95], 1e-12);
  }
  const Fx = X.fuelOn(mk({ drop: 300 }));
  is('연료량 감소 300 kg: 차이 +12 kg (+4.17 %) · 게이지로 본 ρ15 833.3 (설정은 꺼 둠 → 계산은 800)', [Fx.rows[0].diff, Fx.rows[0].diffPct, Fx.rho15Gauge, Fx.rho15, Fx.rhoSrc], [12, 100 * 12 / 288, 300 / 360 * 1000, 800, 'cfg'], 1e-6);
  const Fy = X.fuelOn(mk({ drop: 300, cfg: { fuelRhoGauge: true } }));
  is('설정 "연료량으로 본 ρ15 쓰기" 켜면 그 값으로 → 유량계 300 kg · 차이 0', [Fy.rho15, Fy.rhoSrc, Fy.rows[0].kg, Fy.rows[0].diff], [300 / 360 * 1000, 'gauge', 300, 0], 1e-6);
  const Fe = X.fuelOn(mk({ noMode: true, ev: { TO: [{ pts: { R: { t: 10 } } }], LD: [{ pts: { E: { t: 3500 } } }] } }));
  is('조종방식 신호 없음: 첫 이륙 활주 시작 ~ 마지막 착륙 정지 (10 ~ 3500 s)', [Fe.window.how, Fe.rows[0].t, Fe.rows[0].kg], ['event', 3490, 288 * 3490 / 3600], 1e-6);
  const Fz = X.fuelOn(mk({ noMode: true, ev: null }));
  is('조종방식 · 이착륙 둘 다 없음: 비행 전체 줄 없이 체계모드 줄만', J([Fz.window.how, Fz.rows.map(r => r.kind)]), J(['none', ['mode', 'mode']]));
  const Fm = X.fuelOn(mk({ cfg: { atoMode: '', aldMode: '' } }));
  is('설정이 비면 조종방식 이름표의 "자동이륙"(0x52 = 82) · "자동착륙"(0x53 = 83) 값', J([Fm.window.how, Fm.window.ato, Fm.window.ald]), J(['mode', 82, 83]));
  const g0 = mk(); delete g0.grid.v.fuel_l; delete g0.grid.v.fuel_r;
  const Fq = X.fuelOn(g0);
  is('탱크 열 없음: 게이지 · 차이 NaN, 유량 표는 그대로', [Fq.gaugeSig, Fq.rows[0].gauge, Fq.rows[0].kg], [false, NaN, 288], 1e-9);
  is('유량 열 없음 → null', X.fuelOn(mk({ noFF: true })), null);
}

section('perf.js 비행 성능: 대기 상태 · 순항 · 상승 · 하강 · 엔진 추세 (v0.75) — 손계산');
{
  const Ts = h => 288.15 - 0.0065 * h, dl = h => Math.pow(1 - 2.25577e-5 * h, 5.25588), th = h => Ts(h) / 288.15;
  is('표준대기 1000 m: T 281.65 K · δ 0.88699 · σ 0.90746', [X.isaTempK(1000), X.isaDelta(1000), X.isaDelta(1000) / (X.isaTempK(1000) / 288.15)], [281.65, 0.886993, 0.907463], 1e-5);
  is('밀도고도: 표준일 σ(1500 m) → 1500 m · σ = 1 → 0', [X.isaDensAlt(dl(1500) / th(1500)), X.isaDensAlt(1)], [1500, 0], 1e-3);
  const mkA = (h, oat) => ({ N: 1, dt: 1, t: [0], v: Object.assign({ alt_msl: [h] }, oat === undefined ? {} : { oat: [oat] }) });
  const A1 = X.atmosOn(mkA(1000, 18.5)), sg1 = dl(1000) / (291.65 / 288.15);
  is('1000 m · 외기 18.5 °C: 표준대기 +10 °C · θ 291.65/288.15 · σ = δ/θ · 밀도고도 > 1000 m', [A1.isaDev[0], A1.theta[0], A1.sigma[0], A1.densAlt[0] > 1300], [10, 291.65 / 288.15, sg1, true], 1e-9);
  is('같은 σ 를 v0.35 isaSigma(1000, 18.5) 도 낸다 (식 차이 1e-4 안)', X.isaSigma(1000, 18.5), sg1, 1e-4);
  const A0 = X.atmosOn(mkA(1000));
  is('외기 열 없음: 표준 온도로 σ · 온도 차 NaN', [A0.oat, A0.sigma[0], A0.isaDev[0]], [false, dl(1000) / th(1000), NaN], 1e-9);
  is('고도 열 없음 → atmosOn · perfOn null', [X.atmosOn({ N: 1, v: {} }), X.perfOn({ grid: { N: 1, v: {} }, cfg: X.DEF_CFG })], [null, null]);
  const Te = X.perfTasOn({ N: 1, v: { eas: [180] } }, A1);
  is('TAS 열 없으면 EAS ÷ √σ', [Te.v[0], Te.src], [180 / Math.sqrt(sg1), 'EAS ÷ √σ'], 1e-9);
  const Rd = X.perfRocOn({ N: 11, dt: 0.5, t: [], v: { alt_msl: Float64Array.from({ length: 11 }, (_, i) => 100 + i) } });
  is('수직 속도 열 없으면 기압고도 ±1 s 미분 (0.5 s 마다 1 m → 2 m/s)', [Rd.v[5], Rd.tape, isNaN(Rd.v[0])], [2, false, true], 1e-9);

  // 비행: 0 ~ 1200 s 상승 dh/dt = 5 − 0.002 h (h = 2500(1 − e^(−0.002t))), 1201 ~ 2399 s 순항 (TAS 180 · GS 200 · 36 kg/h · 연료 좌우 50 + 50),
  // 2400 ~ 2700 s 하강 −3 m/s (TAS 160). 스로틀 90 / 60 / 20, 회전수 = 2000 √θ · 토크 = 100 δ (보정하면 2000 · 100)
  const mk = (o = {}) => {
    const N = 2701, t = Float64Array.from({ length: N }, (_, i) => i), v = {}, F = n => new Float64Array(N);
    const h1 = 2500 * (1 - Math.exp(-2.4));
    v.alt_msl = Float64Array.from(t, x => x <= 1200 ? 2500 * (1 - Math.exp(-0.002 * x)) : x < 2400 ? h1 : h1 - 3 * (x - 2400));
    v.vs = Float64Array.from(t, (x, i) => x <= 1200 ? 5 - 0.002 * v.alt_msl[i] : x < 2400 ? 0 : -3);
    v.tas = Float64Array.from(t, x => x <= 1200 ? 150 : x < 2400 ? 180 : 160); v.gs = Float64Array.from(t, x => x <= 1200 ? 140 : x < 2400 ? 200 : 150);
    v.ff_kg = F().fill(36); v.fuel_l = F().fill(50); v.fuel_r = F().fill(50);
    v.thr = Float64Array.from(t, x => x <= 1200 ? 90 : x < 2400 ? 60 : 20);
    v.rpm = Float64Array.from(t, (x, i) => 2000 * Math.sqrt(th(v.alt_msl[i]))); v.trq = Float64Array.from(t, (x, i) => 100 * dl(v.alt_msl[i]));
    if (o.oat !== undefined) v.oat = Float64Array.from(v.alt_msl, h => Ts(h) - 273.15 + o.oat);
    return { grid: { N, dt: 1, hz: 1, t, v }, sig: {}, cfg: Object.assign({}, X.DEF_CFG, o.cfg || {}), st: null };
  };
  const P = X.perfOn(mk()), C = P.cruise.segs;
  is('순항 1 구간 (상승 끝 TAS 150 은 폭 5 km/h 넘어 끊김 → 1201 ~ 2399 s)', [C.length, C[0].t0, C[0].t1], [1, 1201, 2399]);
  is('비항속거리 공기 180/36 = 5 · 땅 200/36 km/kg', [C[0].srAir, C[0].srGnd, P.cruise.best.tas], [5, 200 / 36, 180], 1e-9);
  is('남은 연료 100 kg → 항속 시간 100/36 h · 항속 거리 × GS 200', [C[0].fuel, C[0].endur, C[0].range], [100, 100 / 36, 100 / 36 * 200], 1e-9);
  const K = P.climb;
  is('상승 구간 1 (상승률 > 1 m/s: h < 2000 → 0 ~ 804 s) · 칸 150 m 가 0 ~ 2100 m 까지 14 칸', [K.segs.length, K.segs[0].t0, K.segs[0].t1, K.bins.length, K.bins[0].lo, K.bins[13].hi], [1, 0, 804, 14, 0, 2100]);
  is('직선 맞춤 상승률 = 5 − 0.002 h → 실용 상승한도 (5 − 0.508)/0.002 = 2246 m · 절대 2500 m · 자료(2100 m) 위로 외삽', [K.fit.c0, K.fit.c1, K.fit.service, K.fit.absolute, K.fit.extrap], [5, -0.002, 2246, 2500, true], 1e-6);
  is('하강 1 구간: 강하율 3 m/s · 활공비 (160/3.6)/3', [K.descent.length, K.descent[0].rate, K.descent[0].glide], [1, 3, 160 / 3.6 / 3], 1e-9);
  const E = P.engine;
  is('엔진: 스로틀 20 · 60 · 90 세 칸 · 보정 회전수 2000 · 보정 토크 100 (고도가 달라도 같음)', E.flatMap(x => [x.thr, x.rpmC, x.trqC]), [20, 2000, 100, 60, 2000, 100, 90, 2000, 100], 1e-6);
  const Ph = X.perfOn(mk({ oat: 15 })), b0 = Ph.climb.bins[0];
  is('외기 표준 +15 °C: 온도 차 평균 15 · 수직 속도(테이프라인) × T표준/T시험 = 표준일 상승률 → 같은 칸이 더 작아짐', [Ph.atm.isaDevMean, b0.rocStd < b0.rocTape, b0.rocStd / b0.rocTape], [15, true, Ts(b0.h) / (Ts(b0.h) + 15)], 2e-4);
  const Pw = X.perfOn(mk({ cfg: { perfWref: 1000 } }));
  is('기준 중량을 넣었지만 중량(기준중량 · 연료 신호) 없음 → 중량 환산 안 함', [Pw.climb.fit.weighted, Pw.climb.fit.service], [false, 2246], 1e-6);
  const R = X.perfRecOn(mk());
  is('기록 results.perf: 칸 · 숫자 4자리', [R.tasSource, R.rocSource, R.cruise.length, R.bestCruise, R.climb.ceiling.service, R.climb.ceiling.extrapolated, R.descent.length, R.engine.length, R.atmosphere.isaDevMean],
    ['TAS 열', '수직 속도 열', 1, 180, 2246, true, 1, 3, null], 1e-9);
}

section('pipeline.js 다시 계산 순서 (v0.82)');
{
  const P = c => X.pipePlan(c);
  is('새 자료: 모든 단계를 표 순서대로', P({ data: true }), ['events', 'fuel', 'perf', 'derived', 'tools', 'cmdresp', 'modes', 'quality']);
  is('자동이륙 방식(atoMode) 바꿈: 이착륙 → 연료 · 성능 → 계산 신호(식이 ff_kg 를 볼 수 있음) → 모드 → 품질 (도구 초기화는 안 함)', P({ cfg: ['atoMode'] }), ['events', 'fuel', 'perf', 'derived', 'cmdresp', 'modes', 'quality']);
  is('0.94.0: 계산 신호를 다시 만들면 명령 오차 e:* 도 다시 · 조종방식 전환 기준(mtWin) → 전환 표만 · 허용 오차(cmdTolAlt) → 다시 그리기만', [P({ cfg: ['mtWin'] }), P({ cfg: ['cmdTolAlt'] })].map(x => x.join()), ['cmdresp', '']);
  is('v0.82.3: 사용자 식 → 계산 신호만 · 성능 입력(cruVs) → 성능 · 계산 신호(v0.82.7: 식이 p:* 를 볼 수 있음) · 공역 → 품질만', [P({ cfg: ['formulas'] }), P({ cfg: ['cruVs'] }), P({ cfg: ['airspaces'] })].map(x => x.join()), ['derived,cmdresp', 'perf,derived,cmdresp', 'quality']);
  { const sp = vm.runInContext('CFG_SPEC', ctx), perfK = Object.keys(sp).filter(k => /^성능:/.test(sp[k].l || '')), st = X.PIPE_STAGES, onStage = new Set(st.flatMap(s => s.cfg)), memoK = new Set(Object.values(X.PIPE_MEMOS).flat());
    is('성능 단계 키 = cfg.js 의 \'성능:\' 설정 전부', st.find(s => s.name === 'perf').cfg.slice().sort(), perfK.sort());
    // 설정 키 분류 일관성: 단계를 다시 돌리는 키는 화면에서 바로 반영(live · view)이거나 지정 화면(atoMode · formulas)에서만 바뀜 — 다시 분석 알림 키와 섞이지 않음
    is('단계 키는 모두 live · view 이거나 지정 화면 키 (atoMode · formulas)', [...onStage].filter(k => !(sp[k] && (sp[k].live || sp[k].view)) && !['atoMode', 'formulas'].includes(k)), []);
    is('기억 키는 모두 CFG_SPEC 에 있음', [...memoK].filter(k => !(k in sp)), []); }
  is('판정 기준 키(accToRoll)만 바꿈: 다시 돌릴 단계 없음 (화면만 다시 그림)', P({ cfg: ['accToRoll'] }), []);
  is('빈 변경 · 없는 변경: 없음', JSON.stringify([P({}), P(null)]), '[[],[]]');
  const S0 = X.PIPE_STAGES, names = S0.map(s => s.name), spec = vm.runInContext('CFG_SPEC', ctx);
  is('단계 표: 이름 겹침 없음 · after 는 앞 단계만 · cfg 키는 모두 CFG_SPEC 에 있음 (사용자 식 formulas 는 cfg.js cleanCfg 가 따로 다룸)',
    [new Set(names).size === names.length, S0.every((s, i) => s.after.every(a => names.indexOf(a) > -1 && names.indexOf(a) < i)), S0.every(s => s.cfg.every(k => k in spec || k === 'formulas'))], [true, true, true]);
  const log = [], st = [{ name: 'a', after: [], cfg: ['x'], run: () => log.push('a') }, { name: 'b', after: ['a'], cfg: [], run: () => log.push('b') }, { name: 'c', after: [], cfg: ['y'], run: () => log.push('c') }];
  is('recalc: 고른 단계만 표 순서대로 부르고 이름을 돌려줌', JSON.stringify([X.recalc({ cfg: ['x'] }, st), log]), '[["a","b"],["a","b"]]');
  // v0.82.1 계산 기억: 각 계산이 실제로 읽는 설정 키(Proxy 로 추적) ⊆ PIPE_MEMOS 표 — 빠뜨리면 설정을 바꿔도 낡은 결과가 남음
  const M = X.PIPE_MEMOS, used = (D, fn) => { const u = new Set(); fn(Object.assign({}, D, { cfg: new Proxy(D.cfg, { get: (o, k) => { if (typeof k === 'string') u.add(k); return o[k]; } }) })); return u; };
  const { D: F0 } = FL, DF = Object.assign({}, F0, { cfg: Object.assign({}, X.DEF_CFG, F0.cfg, { excTable: 'roll, -5, 5, 0' }) }), evF = X.computeEventsOn(DF);
  const gL = grid(40, () => {}), tL = new Float64Array(300).map((_, i) => 5 + i * 0.1), eL = { type: 'ld', pts: { D: { t: 5 } }, D: 50, E: 250, stop: null, bounce: { n: 1 }, rwy: X.rwyGeomOf(RWY), dir: 1 };
  const DL = { grid: gL, sig: { pitch: sig(tL, tL.map((t, i) => 3 * Math.sin(i / 6))), hdg: sig(tL, tL.map((t, i) => (350 + i / 5) % 360)) }, cfg: Object.assign({}, X.DEF_CFG, cfg0), st: null };
  const R = { unc: new Set(), att: new Set(), dyn: new Set(), exc: new Set(), acw: new Set() }, put = (n, u) => u.forEach(k => R[n].add(k));
  for (const e of [...evF.TO, ...evF.LD]) { put('unc', used(DF, d => X.eventUncOn(d, e))); put('att', used(DF, d => X.evAttitudeOn(e, d))); put('dyn', used(DF, d => X.ldDynOn(e, d))); }
  put('dyn', used(DL, d => X.ldDynOn(eL, d))); put('att', used(DL, d => X.evAttitudeOn(eL, d))); put('exc', used(DF, d => X.excResultOn(d)));
  for (const e of [...evF.TO, ...evF.LD]) put('acw', used(DF, d => X.acWindCalc(d, e)));
  is('계산 기억 표 PIPE_MEMOS: 불확도 · 자세 · 착륙 거동 · 한계 초과 · 이착륙 바람이 읽는 설정 키가 모두 표에 있음', Object.keys(R).map(n => [...R[n]].filter(k => !M[n].includes(k)).join() || 'ok'), ['ok', 'ok', 'ok', 'ok', 'ok']);
  is('바람 기억 표 acw: 이착륙 바람 계산이 읽는 키 = 표 (빠진 것도 남는 것도 없음)', [...R.acw].sort(), [...M.acw].sort());
  is('착륙 거동이 자기 편차 hdgVar 를 읽음 (0.82.0 까지 기억 키에서 빠짐)', R.dyn.has('hdgVar'), true);
  let n = 0; const own = {}, fn = () => ++n, c = Object.assign({}, X.DEF_CFG), D1 = { grid: gL, sig: {}, cfg: c, st: null };
  X.pipeMemo(own, 'unc', D1, fn); X.pipeMemo(own, 'unc', D1, fn); const a = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { accToRoll: 1 }) }), fn); const b = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }) }), fn); const d = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }), grid: grid(1, () => {}) }), fn); const e = n;
  X.pipeMemoDrop(own); X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }), grid: grid(1, () => {}) }), fn);
  is('pipeMemo: 같으면 기억 · 표 밖 키(accToRoll)는 기억 · uGs 바꿈 → 다시 · 시간축 바뀜 → 다시 · 버림 → 다시', [a, b, d, e, n], [1, 1, 2, 3, 4]);
}

section('validity.js 값 고정 검사와 시간축 (v0.82.5, 기술 부채 §31 안 2)');
{
  // GS 10 km/h (느림) 가 1 s 비었을 때: 시간축 없음 → 공백 기준 max(5 × 0.1, 0.2) = 0.5 s 라 보간 안 함 → 움직임 판단 못 해 '움직임' 으로 봄.
  // 시간축 간격 1 s 를 주면 기준 2 s 라 이어서 10 km/h → '멈춤'. 그래서 분석은 시간축 없이 부름 (처음 · 다시 분석 같은 기준)
  const tt = Float64Array.from({ length: 41 }, (_, i) => i * 0.1).filter(t => t < 1.5 || t > 2.5), gs = sig(tt, tt.map(() => 10), { mdt: 0.1 });
  const Dz = { sig: { gs }, cfg: { maxGap: 0 }, grid: null }, D1 = Object.assign({}, Dz, { grid: { dt: 1 } });
  is('frzMovingOn: 시간축 없음 → 움직임으로 봄 · 시간축 1 s → 멈춤 (시간축에 따라 다름)', [X.frzMovingOn(Dz, 'alt_msl', 2), X.frzMovingOn(D1, 'alt_msl', 2)], [true, false]);
}

section('core.js 접지 목표 상자 tdBoxOn (v0.82.4, 기술 부채 §31 안 1)');
{
  const B = (c, x, y) => { const b = X.tdBoxOn(c, x, y); return [b.on, b.inside]; };
  is('조준점 300 ± 150, ± 10: 400 / 5 안 · 460 / 0 밖 · 300 / −11 밖', [B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 400, 5), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 460, 0), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 300, -11)].map(String), ['true,true', 'true,false', 'true,false']);
  is('상자 크기 0 → 상자 없음 · 안/밖 없음 (조준점 0 이어도 크기가 있으면 상자 있음)', [B({ gsAim: 300, tdBoxAlong: 0, tdBoxCross: 10 }, 300, 0), B({ gsAim: 0, tdBoxAlong: 50, tdBoxCross: 10 }, 20, 0), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, NaN, 0)].map(String), ['false,', 'true,true', 'true,']);
}

section('quality.js 데이터 품질 점검 qualityOn(D) (v0.82.6, 기술 부채 §31 안 3)');
{
  // GS 100 Hz 20 s: 100 + 0.01·i 로 오르다 5~7 s 공백 (2 s) · 12 s 에 1600 (범위 밖 + 튐)
  const tt = [], vv = []; for (let i = 0; i <= 2000; i++) { const t = i / 100; if (t > 5 && t < 7) continue; tt.push(t); vv.push(i === 1200 ? 1600 : 100 + i * 0.01); }
  const gs = sig(Float64Array.from(tt), Float64Array.from(vv), { kind: 'cont', label: 'GS', hz: 100, mdt: 0.01, missT: 0, back: 0, dup: 0 });
  const g = grid(20, (t, v) => { v.gs = new Float64Array(t.length).fill(100); });
  const D = { grid: g, sig: { gs }, cfg: Object.assign({}, X.DEF_CFG), ev: { TO: [], LD: [], st: new Int8Array(g.N) }, emptySig: ['빈 열 (X)'] };
  const Q = X.qualityOn(D), r = Q.rows[0];
  is('신호 줄: GS · 범위 밖 1개 (경고) · 공백 1곳 2 s · 튐 1개', [r.sig, r.status, /범위 밖 1개/.test(r.note), /공백 1곳, 합 2\.\d s, 최대 2\.\d s/.test(r.note), /튐 1개/.test(r.note)], ['GS', '경고', true, true, true]);
  is('값 0개 열은 경고 줄 · 합계 = 경고 2 · 주의 0', [Q.rows.some(x => x.sig === '빈 열 (X)' && x.status === '경고'), Q.summary.warn, Q.summary.caution], [true, 2, 0]);
  const Q2 = X.qualityOn(Object.assign({}, D, { icdLim: k => k === 'gs' ? [0, 150, 'km/h'] : null, extra: [add => add('교차', '추가 점검', '-', '주의', '시험')], fmt: t => 'T' + t }));
  is('ICD 범위 · 덧붙인 점검 · 시각 글 fmt 를 D 로 받음', [/ICD 범위 0~150 km\/h 밖/.test(Q2.rows[0].note), Q2.rows.some(x => x.sig === '추가 점검'), /처음 T12/.test(Q2.rows[0].note)], [true, true, true]);
}

section('전역 S · 화면 없이 돎');
throwsNoS('vm 안에 S 와 document 가 없음 (시험한 함수가 쓰지 않았다는 뜻)', () => { if (vm.runInContext('typeof S', ctx) !== 'undefined' || vm.runInContext('typeof document', ctx) !== 'undefined') throw new Error('S 있음'); });

section('cfg.js 예전 설정 옮기기 · 설정 정리 분기 (v0.82.11, 기술 부채 §32 안 1)');
{
  const M = X.migrateCfg({ rwy1Lat: '36.1', rwy1Lon: '127.1', rwy2Lat: '36.2', rwy2Lon: '127.2', rwy1Name: '18', rwy2Name: '36', modeTable: '0x20 노브' });
  is('cfgVer 0: 시간 뒤집힘 허용 · 활주로 한 쌍 → 목록 · 옛 칸 지움 · 직접 고친 모드표에 0x10 점검 한 번', [M.tReverse, JSON.stringify(M.runways), 'rwy1Lat' in M, M.modeTable, M.cfgVer],
    [true, JSON.stringify([{ name: '', lat1: '36.1', lon1: '127.1', lat2: '36.2', lon2: '127.2', n1: '18', n2: '36' }]), false, '0x10 점검\n0x20 노브', X.DEF_CFG.cfgVer]);
  is('0.21.0 기본 모드표 → 지금 기본표 · 이미 0x10 이 있으면 그대로 · 이미 최신이면 손대지 않음',
    [X.migrateCfg({ modeTable: X.OLD_MODE_TABLE }).modeTable === X.DEF_CFG.modeTable, X.migrateCfg({ modeTable: '16 점검\n0x20 노브' }).modeTable, X.migrateCfg({ cfgVer: X.DEF_CFG.cfgVer, gridHz: 10, sinkWin: 2 }).gridHz],
    [true, '16 점검\n0x20 노브', 10]);
  is('활주로 목록이 이미 있으면 옛 한 쌍으로 덮지 않음 · 객체가 아니면 빈 설정', [X.migrateCfg({ rwy1Lat: '1', runways: [{ name: 'A' }] }).runways[0].name, X.migrateCfg(null).cfgVer], ['A', X.DEF_CFG.cfgVer]);
  const k = X.cleanCfg({ acVs1: 100, acVref: 0 }), k2 = X.cleanCfg({ acVs1: 100, acSpdKmh: true });
  is('v0.42 이전 기체 속도 kt → km/h (acSpdKmh 없을 때 한 번), 0 은 그대로 · 기수 방위 보정은 늘 0', [k.acVs1, k.acVref, k.acSpdKmh, k2.acVs1, X.cleanCfg({ hdgVar: 7 }).hdgVar], [185.2, 0, true, 100, 0]);
  const c = X.cleanCfg({ modeTable: '0x52 <b>자동</b>', tileUrl: '  ', tileAttr: '<i>OSM</i>', gcsLat: '36.5abc', maKeys: ['gs', 'bad key!', 7], runways: [null, 'x', { name: '<a>', lat1: '1x' }] });
  is('표의 태그 글자 · 빈 타일 주소 → 끔 · 이름 태그 · 좌표 숫자만 · 그래프 키 거름 · 활주로 객체만', [c.modeTable, c.tileUrl, c.tileAttr, c.gcsLat, c.maKeys.join(), c.runways.length, c.runways[0].name, c.runways[0].lat1],
    ['0x52 b자동/b', '', 'iOSM/i', '36.5', 'gs,7', 1, 'a', '1']);
  const t = X.cleanCfg({ formulas: [{ name: 'a b', unit: '<x>', expr: 'gs*2' }, 3], corr: { a: '5', b: '', c: 'x' }, steady: { crit: [{ k: 'gs', tol: '2', on: 1 }], minDur: 'x', sameMode: 1 },
    trackPairs: [{ cmd: 'c', act: 'a', band: '1', stepMin: '' }, null] });
  is('사용자 식 · 보정 · 안정 구간 · 명령 추종 설정 정리', [JSON.stringify(t.formulas), JSON.stringify(t.corr), t.steady.crit[0].tol, t.steady.minDur, t.steady.air, t.steady.sameMode, t.trackPairs.length, t.trackPairs[0].band, t.trackPairs[0].stepMin],
    [JSON.stringify([{ name: 'a_b', unit: 'x', expr: 'gs*2', on: true }]), JSON.stringify({ a: 5, b: '', c: '' }), 2, 10, true, true, 1, 1, '']);
}

/* geo.js 지도 처음 범위 (0.84.3, §35 안 A · §34 안 2): 포천 04 · 논산 11L 좌표로 같은 비행 */
section('geo.js geoRangeOn · mapsInRange (0.84.3)');
{
  const R = X.RWY_PRESET.map(r => X.rwyGeomOf(r)), [P, N] = R;
  // 활주로 시단 1 에서 방향대로 활주 + 상승 3 km (같은 모양 비행을 두 비행장 위에)
  const fly = G => { const lat = [], lon = [], c = Math.cos(G.la1 * Math.PI / 180), h = G.hdg * Math.PI / 180;
    for (let s = 0; s <= G.len + 3000; s += 50) { lat.push(G.la1 + s * Math.cos(h) / 111320); lon.push(G.lo1 + s * Math.sin(h) / (111320 * c)); } return { lat, lon }; };
  const o = { nearM: 5000, frac: 0.54, minHalfM: 400 }, inR = (r, G) => [G.lo1, G.lo2].every(x => x > r.x[0] && x < r.x[1]) && [G.la1, G.la2].every(y => y > r.y[0] && y < r.y[1]);
  const size = (r, lat) => [(r.x[1] - r.x[0]) * 111320 * Math.cos(lat * Math.PI / 180), (r.y[1] - r.y[0]) * 111320];
  const out = [P, N].map(G => { const F = fly(G), r = X.geoRangeOn(F.lat, F.lon, 0, F.lat.length - 1, R, o), [w, hgt] = size(r, G.la1); return [inR(r, G), inR(r, G === P ? N : P), Math.max(w, hgt) < 10000]; });
  is('포천 04 · 논산 11L 위 같은 비행: 자기 활주로는 보이고 · 다른 비행장(약 180 km)은 빠짐 · 범위 10 km 안', out.flat(), [true, false, true, true, false, true]);
  const one = X.geoRangeOn([37.86], [127.17], 0, 0, [], o), [w1, h1] = size(one, 37.86);
  is('점 하나: 반폭 최소 400 m (가로 · 세로 800 m)', [Math.round(w1), Math.round(h1)], [800, 800]);
  is('위치 없음 → null · 범위 모름 → 지도 모두', [X.geoRangeOn([NaN], [NaN], 0, 0, R, o), X.mapsInRange([1, 2], null, null).length], [null, 2]);
  const F = fly(P), r = X.geoRangeOn(F.lat, F.lon, 0, F.lat.length - 1, R, o);
  is('받아 둔 지도: 포천 범위와 겹치는 것만 (논산 지도는 뺌)', X.mapsInRange([{ w: 127.1, e: 127.3, s: 37.8, n: 37.95, id: 'p' }, { w: 127.0, e: 127.2, s: 36.2, n: 36.3, id: 'n' }], r.x, r.y).map(m => m.id), ['p']);
}

/* vault.js: 잠금 화면은 브라우저 시험이 다루고, 여기서는 화면 없이 암호 세기 · 파일 암호화만 (Node webcrypto) */
section('cmdresp.js 명령 추종 오차 · 조종방식 전환 과도응답 (0.94.0)');
{
  const C = Object.assign({}, X.DEF_CFG);
  const g = grid(10, (t, v, N) => { v.alt_msl = t.map(x => 100 + x); v.cmd_alt = new Float64Array(N).fill(100); v.hdg = new Float64Array(N).fill(359); v.cmd_hdg = new Float64Array(N).fill(2); v.cmd_spd = new Float64Array(N).fill(50); });
  const E = X.cmdErrOn({ grid: g, sig: { alt_msl: { unit: 'm' }, hdg: { unit: '°' } }, cfg: C, st: null });
  const ea = E.find(e => e.key === 'e:alt'), eh = E.find(e => e.key === 'e:hdg');
  is('오차 신호: 고도 · 방위만 (속도 명령은 응답 속도 열이 없어 뺌) · 이름 · 단위 · 허용 오차 = 설정 기본값', [E.map(e => e.key).join(), ea.label, ea.unit, ea.tol, eh.tol], ['e:alt,e:hdg', '고도 오차 (응답 − 명령)', 'm', 15, 3]);
  is('고도 오차 = 응답 − 명령 (t 초에 t m) · 방위 359° − 2° = −3° (±180° 로 감음)', [ea.arr[0], ea.arr[50], ea.arr[100], eh.arr[0]], [0, 5, 10, -3], 1e-9);
  is('0.94.2 ang180 한 곳 (core.js): 181 → −179 · −181 → 179 · 180 → 180 · −180 → 180 · 540 → 180 · 빈 값 NaN', [X.ang180(181), X.ang180(-181), X.ang180(180), X.ang180(-180), X.ang180(540), X.ang180(NaN)], [-179, 179, 180, 180, 180, NaN]);
  const st = X.cmdErrStatOn(ea, null), st2 = X.cmdErrStatOn(Object.assign({}, ea, { tol: 5 }), null);
  is('오차 통계: 칸 수 · 최대 10 m · 허용 15 m 안 100 % · 허용 5 m 안 51/101', [st.n, st.max, st.inPct, st2.inPct], [101, 10, 100, 100 * 51 / 101], 1e-9);
  is('허용 오차 0 · 빈 값 → 띠 없음 (0)', [X.cmdTolOn(Object.assign({}, C, { cmdTolAlt: 0 }), 'cmd_alt'), X.cmdTolOn(Object.assign({}, C, { cmdTolAlt: 'x' }), 'cmd_alt'), X.cmdTolOn(C, 'cmd_mode')], [0, 0, 0]);
  is('빈 자료 · 시간축 없음 → 오차 신호 없음', [X.cmdErrOn({ grid: grid(1, () => {}), sig: {}, cfg: C }).length, X.cmdErrOn({ grid: null, cfg: C }).length], [0, 0]);
  // 조종방식 전환: 1 → 2 (20 s), 30 s 에 0.5 s 동안 3 (짧게 튐, 무시). 피치는 전환 뒤 +5° 에서 시정수 2 s 로 돌아옴, 방위 358° → 3° (5° 변화)
  const gm = grid(60, (t, v, N) => { v.mode = t.map(x => x < 20 ? 1 : x >= 30 && x < 30.5 ? 3 : 2); v.pitch = t.map(x => x < 20 ? 2 : 2 + 5 * Math.exp(-(x - 20) / 2));
    v.nz = t.map(x => Math.abs(x - 21) < 0.05 ? 1.3 : 1); v.hdg = t.map(x => x < 20 ? 358 : 3); });
  const D = c => ({ grid: gm, sig: {}, cfg: Object.assign({}, C, c), st: new Uint8Array(gm.N) });
  const M = X.modeTransOn(D({})), r = M.rows[0];
  is('전환 1개 (0.5 s 튄 값 무시) · 1 → 2 · 20 s · 공중 · 창 30 s', [M.rows.length, r.from, r.to, r.t0, r.air, r.dur, r.cut], [1, 1, 2, 20, true, 30.1, false], 1e-6);
  is('최대 변화: 수직 가속도 +0.3 g · 피치 +5° · 방위 +5° (358 → 3) · 롤 열 없음', [r.d_nz, r.d_pitch, r.d_hdg, r.d_roll, r.set_roll], [0.3, 5, 5, undefined, null], 1e-6);
  is('피치 정착 = 5·e^(−x/2) 가 1° 로 줄 때 (2 ln 5 = 3.22 s → 칸 3.3 s) · 정착함', [r.set_pitch, r.ok_pitch], [3.3, true], 0.11);
  is('판정: 기준 없음 → 빈칸 · 피치 상한 4° → 부적합 · 6° → 적합', [r.vd, X.modeTransOn(D({ mtPitch: 4 })).rows[0].vd, X.modeTransOn(D({ mtPitch: 6 })).rows[0].vd], ['', '부적합', '적합']);
  is('짧은 값 무시 0 s → 튄 값도 전환 (1→2, 2→3, 3→2)', X.modeTransOn(D({ mtMin: 0 })).rows.map(x => x.from + '>' + x.to).join(), '1>2,2>3,3>2');
  const g2 = grid(60, (t, v) => { v.mode = t.map(x => x < 20 ? 1 : x < 40 ? 2 : 1); }), M2 = X.modeTransOn({ grid: g2, sig: {}, cfg: C, st: null });
  is('다음 전환이 창 안 → 그 앞에서 끊음 (20 s) · 지상/공중 모름 → null', [M2.rows.length, M2.rows[0].dur, M2.rows[0].cut, M2.rows[1].t0, M2.rows[0].air], [2, 20, true, 40, null], 1e-6);
  is('조종방식 열 없음 → 전환 없음', X.modeTransOn({ grid: g, sig: {}, cfg: C }).rows.length, 0);
  // 0.94.1 기록 results.cmdresp (MATLAB fta_cmdresp 와 비교)
  const RC = X.cmdRespRecOn(D({ mtPitch: 4 })), rr = RC.modeTrans.rows[0];
  is('기록: 명령 짝 없음 · 조종방식 있음 → 오차 [] · 전환 1 줄 (숫자 4자리 · 없는 열 null · 정착 · 판정)', [RC.errors.length, rr.from, rr.to, rr.dPitch, rr.dRoll, rr.setRoll, rr.okPitch, rr.verdict, RC.modeTrans.win],
    [0, 1, 2, 5, null, null, true, '부적합', 30]);
  const RE = X.cmdRespRecOn({ grid: g, sig: { alt_msl: { unit: 'm' } }, cfg: C, st: null });
  is('기록: 조종방식 열 없음 → modeTrans null · 고도 오차 통계 (n 101 · 최대 10 · 허용 안 100 %)', [RE.modeTrans, RE.errors[0].key, RE.errors[0].n, RE.errors[0].max, RE.errors[0].inPct, RE.errors[0].unit], [null, 'e:alt', 101, 10, 100, 'm']);
  is('기록: 명령 짝도 조종방식도 없음 → null (기록에 칸 없음)', X.cmdRespRecOn({ grid: grid(1, () => {}), sig: {}, cfg: C, st: null }), null);
  // 0.94.2 공중 정의 한 곳 (cmdAirOn) · 분석 도구 '명령 추종 성능' (trackOn) 과 기록 통계가 같은 수
  const sk = (n, f) => { const q = new Int8Array(n); for (let i = 0; i < n; i++) q[i] = f(i); return q; };
  const stU = sk(g.N, () => -1), stM = sk(g.N, i => i < 30 ? -1 : i < 60 ? 1 : 0);
  is('공중 칸: 상태를 하나도 모름(WOW 없음) → 모든 칸 · 미상 · 지상 칸은 뺌 (41 칸)', [X.cmdAirOn(stU), X.cmdAirOn(null), X.cmdErrStatOn(ea, stU).n, X.cmdErrStatOn(ea, stM).n], [null, null, 101, 41]);
  const P0 = { cmd: 'cmd_alt', act: 'alt_msl', band: 15, wrap: false, air: true, mode: '' }, T1 = X.trackOn({ grid: g, st: stM }, P0), S1 = X.cmdErrStatOn(ea, stM);
  is('명령 추종 성능 = 기록 통계 (칸 수 · RMS · |최대| · 허용 안 %) · 최대는 부호 있음 · 평균', [T1.all.n, T1.all.rms, Math.abs(T1.all.max), T1.all.inBand, T1.all.max, T1.all.mean], [S1.n, S1.rms, S1.max, S1.inPct, 10, 8], 1e-9);
  is('명령 추종 성능: 비행 중만 끔 → 모든 칸 · 허용 0 → 허용 안 % 없음 · 응답 열 없음 → null', [X.trackOn({ grid: g, st: stM }, Object.assign({}, P0, { air: false })).all.n, X.trackOn({ grid: g, st: stM }, Object.assign({}, P0, { band: 0 })).all.inBand,
    X.trackOn({ grid: g, st: stM }, Object.assign({}, P0, { act: 'cas' }))], [101, NaN, null]);
  const gq = grid(40, (t, v) => { v.mode = t.map(x => x < 20 ? 1 : 2); v.cmd_alt = t.map(x => x < 10 ? 100 : 110); v.alt_msl = t.map(x => x < 10 ? 100 : 110 - 10 * Math.exp(-(x - 10))); });
  const TQ = X.trackOn({ grid: gq, st: null }, { cmd: 'cmd_alt', act: 'alt_msl', band: 1, wrap: false, air: true, mode: '' }), s0 = TQ.steps[0];
  is('명령 추종 성능: 조종방식별 2 줄 · 계단 1개 (100 → 110 m, 1차 응답 상승시간 ln 9 = 2.2 s · 오버슈트 0)', [TQ.byMode.map(x => x.v).join(), TQ.steps.length, s0.d, s0.over], ['1,2', 1, 10, 0], 1e-9);
  is('계단 상승시간 ≈ 2.2 s · 정착시간 (±1 m) ≈ ln 10 = 2.3 s', [s0.rise, s0.settle], [2.2, 2.4], 0.15);
}

section('vault.js 암호 세기 · 파일 암호화 (v0.82.11, 기술 부채 §32 안 1)');

// 0.89.0: 열 이름 단위가 이 항목의 양에도 있는 표기면 그 양으로 (수직 속도 'VS_m/s' 를 속도 쪽 m/s 로 읽어 감점하던 것)
{ const P = X.PARAMS.find(x => x.key === 'vs'), E = X.PARAMS.find(x => x.key === 'eas'), st = X.colStats([['0.1'], ['0.2'], ['-0.3']], 0);
  is('수직 속도 VS_m/s: 단위 맞음 (+3) · 자동 인식 점수 10 이상', [X.scoreColumn(P, X.headerInfo('ADC_VS_m/s'), st).sc >= 10, [...X.unitAs(P, X.headerInfo('ADC_VS_m/s')).unit].join()], [true, 'vspeed,m/s']);
  is('대기속도 EAS_m/s 는 그대로 속도 단위', [...X.unitAs(E, X.headerInfo('ADC_EAS_m/s')).unit], ['speed', 'm/s']); }


section('params.js 열 이름 판단: 시간 열 · 기본 단위 (0.94.9, 구조 검토 §40 안 2)');
{
  is('guessTimeCol: UTC > TIME > 그 밖 시간 열 > GPS · TOW, WEEK 는 안 고름', [X.guessTimeCol(['GPS_TOW', 'TIME', 'UTC_TIME', 'EAS']), X.guessTimeCol(['GPS_TOW', 'TIME', 'EAS']), X.guessTimeCol(['GPS_TOW', 'ADC_TIME']), X.guessTimeCol(['GPS_TOW', 'GPS_WEEK', 'GPS_TIME']), X.guessTimeCol(['GPS_WEEK', 'EAS'])], ['UTC_TIME', 'TIME', 'ADC_TIME', 'GPS_TIME', '']);
  is('guessTimeCol: SOD · DATETIME · 시각 (0.94.7)', [X.guessTimeCol(['SOD', 'ALT']), X.guessTimeCol(['DATETIME', 'FLAP']), X.guessTimeCol(['시각', '고도']), X.guessTimeCol(['SODIUM'])], ['SOD', 'DATETIME', '시각', '']);
  const fd = X.FIELDS.find(x => x.qty), u0 = Object.keys(X.UNITS[fd.qty].list)[0];
  is('defUnitOf: 양 없는 항목은 빈 글 · 기본 단위가 목록에 없으면 첫 단위', [X.defUnitOf({}), X.defUnitOf({ qty: fd.qty, defUnit: '없는단위' }), X.defUnitOf({ qty: fd.qty, defUnit: u0 })], ['', u0, u0]);
}

section('icd.js ICD 해석 (0.94.9, 화면을 icd-ui.js 로 떼어 Node 에서 시험, 구조 검토 §40 안 3)');
{
  is('icdNum: 0,25 · 1,024 · 1/1024 · 2^-7 · 180/2^15 · 0x10 · 빈 칸', [X.icdNum('0,25'), X.icdNum('1,024'), X.icdNum('1/1024'), X.icdNum('2^-7'), X.icdNum('180/2^15'), X.icdNum('0x10'), X.icdNum('')], [0.25, 1024, 1 / 1024, 1 / 128, 180 / 32768, 16, NaN]);
  const t = X.icdTableFrom2d('PARAM_SIGNAL', 'a.csv', [['ICD 목록 2026'], ['Field Name', 'Description', 'Unit', 'LSB', 'Min', 'Max'], ['ADC_EAS', '등가 대기속도', 'kt', '0.125', '0', '400'], ['ADC_ALT', '기압 고도', 'ft', '1', '-1000', '50000'], ['INS_HDG', '기수 방위', 'deg', '180/2^15', '0', '360']]);
  X.icdClassify(t);
  is('icdTableFrom2d · icdClassify: 제목 줄 건너뛰고 머리줄 2번째 · 3행 · 이름 · 단위 · LSB 역할 · 파라미터 표', [t.headRow, t.rows, t.roles.name, t.roles.unit, t.roles.k, t.use], [2, 3, 'Field Name', 'Unit', 'LSB', 'param']);
  const r = X.resTableParse('Field Name,Resolution\nADC_EAS,0.125\nADC_ALT,1\nBAD,abc\nADC_EAS,0.25\nINS_HDG,1/1024\n');
  is('resTableParse: 분해능 1 은 빼고 · 읽지 못한 값 1 · 이름이 겹치는데 값이 다르면 충돌로 뺌', [JSON.stringify(r.map), r.one, r.bad, JSON.stringify(r.conf)], [JSON.stringify({ INS_HDG: 1 / 1024 }), 1, 1, '["ADC_EAS"]']);
  is('icdUnitless: 없음 · % · enum 은 단위 없음, kt 는 단위', [X.icdUnitless('없음'), X.icdUnitless('%'), X.icdUnitless('enum'), X.icdUnitless('kt')], [true, true, true, false]);
}

section('params.js 연료 탱크 규칙 · 이중 계통 열 이름 · 파생 신호 (0.90.7, 구조 검토 §36)');
{
  const J = x => JSON.stringify(x);
  const KS = ['fuel_l', 'fuel_c', 'fuel_r', 'fuel', 'deice'], NM = { fuel_l: '연료 좌', fuel_c: '연료 동체', fuel_r: '연료 우', fuel: '연료 전체', deice: '제빙액' };
  let bad = [];
  for (let m = 0; m < 32; m++) {          // 32가지 조합을 규칙 글로 따로 계산해 비교
    const on = new Set(KS.filter((_, i) => m >> i & 1)), has = k => on.has(k), R = X.fuelTanksOn(has);
    const tanks = ['fuel_l', 'fuel_c', 'fuel_r'].filter(has), gauge = tanks.length ? tanks : has('fuel') ? ['fuel'] : [];
    const want = { fusFromFuel: has('fuel') && !has('fuel_c') && (has('fuel_l') || has('fuel_r')), fuelTotal: false, tanks, gauge, sum: ['fuel_l', 'fuel_r', 'fuel_c'].filter(has), synth: tanks.length >= 2,
      weight: gauge.concat(has('deice') ? ['deice'] : []).map(k => [k, NM[k]]) };
    if (J(R) !== J(want)) bad.push(`${[...on].join('+') || '없음'}: ${J(R)}`);
  }
  is('탱크 조합 32가지 (좌 · 동체 · 우 · 전체 · 제빙액 있고 없음): 동체로 옮김 · 합 · 게이지 · 중량 항목', bad, []);
  const has = k => ['fuel', 'deice'].includes(k);
  is('탱크 없이 전체 열 하나: 이름에 동체 · fus · body 가 있으면 동체 탱크, 합성한 총 연료량은 옮기지 않음',
    [X.fuelTanksOn(has, { fuelName: 'FUS TANK QTY' }).fusFromFuel, X.fuelTanksOn(has, { fuelName: '연료량 동체' }).fusFromFuel, X.fuelTanksOn(has, { fuelName: 'FUEL QTY' }).fusFromFuel,
      X.fuelTanksOn(k => k === 'fuel' || k === 'fuel_l', { fuelSynth: true }).fusFromFuel], [true, true, false, false]);
  const LR = k => ['fuel_l', 'fuel_r', 'fuel'].includes(k), mv = n => [X.fuelTanksOn(LR, { fuelName: n }).fusFromFuel, X.fuelTanksOn(LR, { fuelName: n }).fuelTotal];
  is('0.90.8 좌 · 우 + 전체 합계로 보이는 열(TOTAL · TOT_ · 총 연료량 · 합계)은 동체로 옮기지 않음, TOTALIZER · 동체 이름은 옮김',
    ['TOTAL FUEL QTY [kg]', 'TOT_FUEL', '총 연료량', '연료량 합계', 'FUEL TOTALIZER', 'FUSELAGE TOTAL', 'PFMU1 FUEL QTY'].map(n => J(mv(n))),
    [J([false, true]), J([false, true]), J([false, true]), J([false, true]), J([true, false]), J([true, false]), J([true, false])]);
  is('중량 항목 이름 (verdict wtPartsIn): 좌 · 동체 · 우 · 제빙액 차례', J(X.wtPartsIn({ fuel_r: 1, deice: 1, fuel: 1, fuel_l: 1, fuel_c: 1 })), J([['fuel_l', '연료 좌'], ['fuel_c', '연료 동체'], ['fuel_r', '연료 우'], ['deice', '제빙액']]));
  is('0.92.0 중량 항목: 임무장비 자료 열 pay1~4 는 연료 · 제빙액 뒤 (번호 차례)', J(X.wtPartsIn({ pay3: 1, fuel_l: 1, pay1: 1, deice: 1 })), J([['fuel_l', '연료 좌'], ['deice', '제빙액'], ['pay1', '임무장비 1 (자료)'], ['pay3', '임무장비 3 (자료)']]));
  { const PP = k => X.PARAMS.find(x => x.key === k), st = { numeric: true, num: 10, n: 10, mn: 0, mx: 150, int: false, distinct: 5 };
    const best = h => { const H = X.headerInfo(h); let b = null; for (const P of X.PARAMS) { const r = X.scoreColumn(P, H, st); if (r.sc >= 10 && (!b || r.sc > b.sc)) b = { k: P.key, sc: r.sc }; } return b && b.k; };
    is('0.92.0 임무장비 무게 열 이름 인식 (조종사 입력): PAYLOAD_1_WT · Payload2 · MSN_EQP_3 · 임무장비4 무게 · 임무장비 1 [kg]',
      ['PAYLOAD_1_WT [kg]', 'Payload2', 'MSN_EQP_3 [kg]', '임무장비4 무게', '임무장비 1 [kg]', 'PLD3_WT'].map(best), ['pay1', 'pay2', 'pay3', 'pay4', 'pay1', 'pay3']);
    is('0.92.0 임무장비 전원 · 상태 · 다른 번호 열은 무게로 보지 않음', ['PAYLOAD_1_PWR', 'PAYLOAD 2 STATUS', '임무장비1 전원'].map(best).map(k => /^pay/.test(k || '')), [false, false, false]);
    is('0.92.0 임무장비 항목 4개 · 이름', [1, 2, 3, 4].map(i => PP(`pay${i}`).label), ['임무장비 1 무게 (조종사 입력)', '임무장비 2 무게 (조종사 입력)', '임무장비 3 무게 (조종사 입력)', '임무장비 4 무게 (조종사 입력)']); }
  is('연료 게이지 키 (fuel.js fuelTankKeys): 탱크 우선, 없으면 전체 열', [J(X.fuelTankKeys({ v: { fuel: [1], fuel_r: [1] } })), J(X.fuelTankKeys({ v: { fuel: [1] } })), J(X.fuelTankKeys({ v: {} }))], [J(['fuel_r']), J(['fuel']), J([])]);
  const ch = h => { const c = X.chanOf(h); return c && [c.no, c.base]; };
  is('열 이름의 계통 번호 (params.js chanOf): PFMU1 · EECU2 · FLCC1 · 번호 없음', [J(ch('PFMU1 FUEL QTY')), J(ch('EECU2 엔진 회전수 [rpm]')), ch('FLCC1 피치각 [deg]')[0], ch('FUEL QTY')], [J([1, 'pfmu# fuel qty']), J([2, 'eecu# 엔진 회전수 [rpm]']), 1, null]);
  is('짝 열은 같은 base · 번호만 다름', [ch('PFMU1 FUEL QTY')[1] === ch('PFMU2 FUEL QTY')[1], ch('PFMU2 FUEL QTY')[0], ch('EECU1 엔진 회전수 [rpm]')[1] === ch('EECU2 엔진 회전수 [rpm]')[1]], [true, 2, true]);
  const sg = (col, t, v) => ({ col, label: col, t: Float64Array.from(t), v: Float64Array.from(v), n: t.length, mdt: 1 });
  const t5 = [0, 1, 2, 3, 4], cfg = { maxGap: 0 };
  const D1 = X.derivedSigsOn({ gs_n: sg('VN', t5, [3, 3, 3, 3, 3]), gs_e: sg('VE', [0.5, 1.5, 2.5, 3.5, 4.5], [4, 4, 4, 4, 4]) }, cfg);
  is('파생 신호: GS = √(N² + E²), E 는 시각으로 보간 (끝 밖 NaN)', [Array.from(D1.put.gs.v).slice(1).join(), isNaN(D1.put.gs.v[0]), D1.put.gs.col, J(D1.del)], ['5,5,5,5', true, '√(VN² + VE²)', '[]']);
  is('파생 신호: GS 열이 있으면 만들지 않음', J(X.derivedSigsOn({ gs: sg('GS', t5, t5), gs_n: sg('VN', t5, t5), gs_e: sg('VE', t5, t5) }, cfg)), J({ put: {}, del: [], notes: [] }));
  const sig2 = { fuel: sg('PFMU1 FUEL QTY', t5, [300, 300, 300, 300, 300]), fuel_l: sg('L', t5, [100, 90, 80, 70, 60]), fuel_r: sg('R', [0, 2, 4], [200, 180, 160]) };
  const D2 = X.derivedSigsOn(sig2, cfg);
  is('파생 신호: 좌 · 우와 함께 있는 연료량 열 → 동체 탱크, 총 연료량 = 좌 + 우 + 동체 (우는 보간)',
    [D2.put.fuel_c.col, D2.put.fuel_c.key, J(D2.del), D2.put.fuel.label, Array.from(D2.put.fuel.v).join(), D2.put.fuel.col, sig2.fuel.col],
    ['PFMU1 FUEL QTY', 'fuel_c', '[]', '총 연료량 (좌 + 우 + 동체 합성)', '600,580,560,540,520', 'L + R + PFMU1 FUEL QTY', 'PFMU1 FUEL QTY']);
  const D3 = X.derivedSigsOn({ fuel: sg('FUEL QTY', t5, t5), fuel_l: sg('L', t5, t5) }, cfg);
  is('파생 신호: 좌 + 연료량 열 → 동체로 옮기고 좌 + 동체 합', [D3.put.fuel_c.col, D3.put.fuel.label, Array.from(D3.put.fuel.v).join()], ['FUEL QTY', '총 연료량 (좌 + 동체 합성)', '0,2,4,6,8']);
  is('파생 신호: 연료량 열 하나뿐이면 그대로 (옮김 · 합성 없음)', J(X.derivedSigsOn({ fuel: sg('FUEL QTY', t5, t5) }, cfg)), J({ put: {}, del: [], notes: [] }));
  const D4 = X.derivedSigsOn({ fuel: sg('TOTAL FUEL QTY', t5, [9, 9, 9, 9, 9]), fuel_l: sg('L', t5, t5), fuel_r: sg('R', t5, t5) }, cfg);
  is('0.90.8 파생 신호: 합계 열 + 좌 · 우 → 옮기지 않고 총 연료량 = 좌 + 우, 품질 점검 알림 하나',
    [!!D4.put.fuel_c, D4.put.fuel.label, Array.from(D4.put.fuel.v).join(), D4.notes.length, D4.notes[0] && D4.notes[0].sig, D4.notes[0] && D4.notes[0].value],
    [false, '총 연료량 (좌 + 우 합성)', '0,2,4,6,8', 1, '연료량 (TOTAL FUEL QTY)', '좌 · 우 탱크 합으로 대신함']);
  is('0.90.8 동체로 옮긴 경우는 알림 없음', D2.notes.length, 0);
}

(async () => {
  const { webcrypto } = require('crypto');
  const store = {}, vctx = vm.createContext({ console, Math, Set, Map, Array, Object, String, Number, JSON, Uint8Array, Promise, Date, Error, TextEncoder, TextDecoder, isFinite,
    btoa: x => Buffer.from(x, 'binary').toString('base64'), atob: x => Buffer.from(x, 'base64').toString('binary'), crypto: webcrypto,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } });
  vctx.window = vctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vault.js'), 'utf8'), vctx, { filename: path.join(ROOT, 'vault.js') });
  const V = vm.runInContext('VAULT', vctx), P = V.pwCheck;
  is('암호 세기: 9자 → 짧음 · 같은 글자 반복 → 단순 · 섞은 14자 → 통과', [P('Abcdefg1!').ok, /10자 이상/.test(P('Abcdefg1!').msg), P('aaaaaaaaaaaa').ok, P('Kx7#mQ2!vR9@pL').ok, P('Kx7#mQ2!vR9@pL').level >= 2], [false, true, false, true, true]);
  const pw = 'Kx7#mQ2!vR9@pL', box = JSON.parse(await V.encryptFile('{"a":1,"한":"글"}', pw, 'record'));
  is('파일 암호화: 형식 · 600,000회 · 같은 암호로 풀면 원문 그대로', [V.isEncryptedFile(box), box.kind, box.iter, box.ct.includes('한'), await V.decryptFile(box, pw)],
    [true, 'record', 600000, false, '{"a":1,"한":"글"}']);
  let wrong = 'no error'; try { await V.decryptFile(box, pw + 'x'); } catch (e) { wrong = 'error'; }
  is('틀린 암호 → 풀리지 않음 · 암호문 한 글자 바꾸면 풀리지 않음', [wrong, await V.decryptFile(Object.assign({}, box, { ct: (box.ct[0] === 'A' ? 'B' : 'A') + box.ct.slice(1) }), pw).then(() => 'opened', () => 'error')], ['error', 'error']);
  is('일반 JSON 은 암호 파일이 아님', [V.isEncryptedFile({ type: 'flight-test-analysis-record' }), V.isEncryptedFile(null)], [false, false]);
})().catch(e => { fail++; console.log('  ✖ vault 시험 오류: ' + e.message); }).finally(() => {
  console.log(`\n합계: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
});
