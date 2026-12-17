'use strict';
/* 단위 시험 묶음: core.js 기초 · 활주로 목록 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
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
};
