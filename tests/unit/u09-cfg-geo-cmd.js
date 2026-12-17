'use strict';
/* 단위 시험 묶음: cfg.js 옛 설정 · geo.js · cmdresp.js (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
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
};
