'use strict';
/* 단위 시험 묶음: usar2.js 이륙 포기 · 복행 · 착륙 동역학 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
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
};
