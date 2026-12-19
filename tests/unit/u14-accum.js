'use strict';
/* 단위 시험 묶음: accum.js 이착륙 실측 누적 (0.98.0). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, grid, DT, at, RWY, cfg0 } = H;
section('accum.js 이착륙 실측 누적 (0.98.0) — 착륙 한 줄 · 저장 합치기 · JSON · 구간 통계 · 직선 맞춤 · 보고서 CSV · 비교 요약표 (0.98.1)');
{
  // 착륙: u13 과 같은 3° 경로 · 2 m/s² 감속 (외기 온도 15 °C, 중량 신호 없음)
  const xF = t => t <= 26 ? -1000 + 50 * t : 300 + 50 * (t - 26) - (t - 26) ** 2, vF = t => t <= 26 ? 50 : Math.max(0, 50 - 2 * (t - 26)), tan3 = Math.tan(3 * Math.PI / 180);
  const g = grid(70, (t, v, N) => { for (const k of ['gs', 'lat', 'lon', 'radalt', 'oat']) v[k] = new Float64Array(N);
    for (let i = 0; i < N; i++) { const x = t[i]; v.gs[i] = vF(x) * 3.6; [v.lat[i], v.lon[i]] = at(xF(x)); v.radalt[i] = Math.max(0, (300 - xF(x)) * tan3); v.oat[i] = 15; } });
  const cfg = Object.assign({}, cfg0, { gsAngle: 3, gsAim: 300, windH: 10, windAdsH: 0, gustSec: 3, gsBridge: 10 });
  const iA = Math.round((300 - 15 / tan3 + 1000) / 50 / DT), pt = i => ({ i, t: g.t[i] });
  const e = { type: 'ld', k: 2, A: iA, D: 260, E: 490, pts: { A: pt(iA), D: pt(260), E: pt(490) }, rwy: X.rwyGeomOf(RWY), dir: 1, sink: 2.6, nzPk: 1.31, airGS: 286, rollGS: 571, href: '레이더고도' };
  const D = { grid: g, sig: {}, cfg };
  const r = X.ldRowOn(D, e, { no: 'FT-7', date: '2026-12-01', ac: '2호기', k: 1, ver: '0.98.0', files: ['a.csv'] });
  is('ldRowOn: id · 날짜 · 호기 · 무인기 번호 · 사용 1', [r.id, r.date, r.tail, r.k, r.use], ['FT-7-LD2', '2026-12-01', '2호기', 1, 1]);
  is('ldRowOn: 기온 15 · 착륙활주 571 · 공중 286 · 착륙 거리 857 · 접지 하중 1.31', [r.t, r.roll, r.air, r.dist, r.nz], [15, 571, 286, 857, 1.31], 1e-9);
  is('ldRowOn: 중량 신호 없으면 중량 빈 값 · 강하율 = 50 tan 3° 근처', [isNaN(r.w), Math.abs(r.sink - 50 * tan3) < 0.2], [true, true]);
  is('ldRowOn: 이륙 사건 · 빈 사건은 null', [X.ldRowOn(D, { type: 'to' }, {}), X.ldRowOn(D, null, {})], [null, null]);
}
{
  const a = [{ id: 'A', k: 0, dist: 1 }], m = X.ldStoreMerge(a, [{ id: 'A', k: 0, dist: 2 }, { id: 'B', k: 1, dist: 3 }]);
  is('ldStoreMerge: 같은 id 는 고침 · 새 id 는 더함 · 원본 그대로', [m.added, m.updated, m.list.length, m.list[0].dist, a[0].dist], [1, 1, 2, 2, 1]);
  const J = X.ldStoreToJSON(m.list), back = X.ldStoreFromJSON(JSON.parse(JSON.stringify(J)));
  is('JSON 왕복: 형식 이름 · 줄 그대로', [J.format, J.version, back.rows.length, back.bad, back.err || ''], ['FtaLandingAccum', 1, 2, 0, '']);
  is('JSON 가져오기: 형식이 틀리면 err · 줄 없음', [!!X.ldStoreFromJSON({ format: 'x' }).err, X.ldStoreFromJSON(null).rows.length], [true, 0]);
  is('JSON 가져오기: id 없음 · 무인기 번호 3 은 버리고 셈', X.ldStoreFromJSON({ format: 'FtaLandingAccum', version: 1, rows: [{ id: 'A', k: 0 }, { k: 0 }, { id: 'C', k: 3 }] }).bad, 2);
}
{
  const row = (w, t, roll, use = 1) => [w, t, 0, 2, 0, roll, use, 0, 0, 0, NaN, 1, 10, NaN, NaN, NaN, 0, NaN];
  const data = { k: 0, names: ['A 무인기', 'B', 'C'], tests: [[row(1600, 20, 400), row(1700, 30, 450, 0)], [], [row(1500, 10, 380)]],
    info: [[['T1', '2026-12-01', '1호기', '', X.TKO_METHOD, ''], ['T2', '2026-12-02', '1호기', '', '줄자', '']], [], [['C1', '', '', '', '', '']]],
    dg: [[{ s0: 390, dm: 375, pct: 4, status: 'used', note: '사용' }, { s0: 440, dm: 420, pct: 4.76, status: 'unused', note: '사용 안 함' }], [], [{ s0: null, dm: null, pct: null, status: 'refError', note: '기준자료 오류' }]] };
  const T = X.toAccRows(data, 0);
  is('toAccRows: 18칸 → 이름 붙은 값 · 출처 (분석기 / 직접)', [T.length, T[0].id, T[0].w, T[0].roll, T[0].use, T[0].src, T[1].src, T[1].use], [2, 'T1', 1600, 400, 1, 'fta', 'hand', 0]);
  is('toAccRows: 엔진 진단 옮김 (환산 · 예측 · % · 판정)', [T[0].s0, T[0].dm, T[0].pct, T[0].status], [390, 375, 4, 'used']);
  const C = X.toAccRows(data, 2);
  is('toAccRows: 기준자료 오류 무인기 → 실측은 있고 예측 빈 값', [C[0].roll, isNaN(C[0].pct), C[0].status], [380, true, 'refError']);
  is('toAccRows: 줄 없는 무인기 · 자료 없음 → 빈 목록', [X.toAccRows(data, 1).length, X.toAccRows(null, 0).length], [0, 0]);
}
{
  const R = [{ w: 1599.9, t: 19, v: 10, use: 1 }, { w: 1600, t: 20, v: 20, use: 1 }, { w: 1650, t: 25, v: 30, use: 1 }, { w: 1650, t: 25, v: 99, use: 0 }, { w: NaN, t: 25, v: 5, use: 1 }];
  const B = X.accBinsOn(R, 'v', 100, 10, X.ACC_PICK.meas);
  is('accBinsOn: 경계 1599.9 → 1500 · 1600 → 1600 · 사용 0 · 중량 빈 값 빠짐', JSON.stringify(B.map(b => [b.wLo, b.tLo, b.n])), '[[1500,10,1],[1600,20,2]]');
  is('accBinsOn: 평균 · 표준편차(n−1) · 최소 · 최대 · n = 1 이면 표준편차 빈 값', [B[1].mean, B[1].sd, B[1].min, B[1].max, isNaN(B[0].sd)], [25, Math.SQRT2 * 5, 20, 30, true], 1e-12);
  is('accBinsOn: 빈 목록 → 빈 표', X.accBinsOn([], 'v', 100, 10, X.ACC_PICK.meas).length, 0);
  is('ACC_PICK.pred: 엔진이 사용한 줄만', [X.ACC_PICK.pred({ status: 'used' }), X.ACC_PICK.pred({ status: 'unused', use: 1 })], [true, false]);
  is('accFitOn: 점 2개면 null', X.accFitOn([{ x: 0, y: 1 }, { x: 1, y: 3 }], 'x', 'y'), null);
  const F = X.accFitOn([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }, { x: NaN, y: 9 }], 'x', 'y');
  is('accFitOn: y = 1 + 2x · 점 3 · r² 1 (빈 값 빠짐)', [F.a, F.b, F.n, F.r2], [1, 2, 3, 1], 1e-12);
}
{
  // 0.98.1 보고서 첨부 CSV
  const R = [{ id: 'T1', date: '2026-12-01', tail: '1호기', src: 'fta', use: 1, w: 1610, t: 21, pa: 30, head: 2, roll: 360, d15: 520, s0: 380, dm: 370, pct: 2.7, status: 'used', note: '' },
    { id: 'T2,a', date: '2026-12-02', tail: '=1+1', src: 'hand', use: 1, w: 1650, t: 22, pa: NaN, head: NaN, roll: 380, d15: NaN, s0: NaN, dm: NaN, pct: NaN, status: '', note: '' }];
  const L = X.accCsvOn('to', R, 100, 10, 'A 무인기').split('\n');
  is('accCsvOn: 머리 · 구간 폭 · 구간 표 머리 첫 칸', [L[0], L[1], L[2], L[3], L[6], L[7].split(',').slice(0, 5).join(',')],
    ['[이착륙 실측 누적]', '구분,이륙', '무인기,A 무인기', '중량 구간 kg,100', '[중량 · 기온 구간별]', '중량 하한 kg,중량 상한 kg,기온 하한 °C,기온 상한 °C,실측 지상활주 m n']);
  is('accCsvOn: 구간 1600 kg × 20 °C 한 줄 · 실측 n 2 평균 370 · 예측 대비 n 1 평균 2.7', L[8].split(',').slice(0, 7).concat(L[8].split(',').slice(14, 16)), ['1600', '1700', '20', '30', '2', '370', '14.1', '1', '2.7']);
  const i = L.indexOf('[시험별]');
  is('accCsvOn: 시험별 머리 · 출처 이름 · 빈 값은 빈 칸 · 쉼표 따옴표 · 수식 막기', [L[i + 1].split(',')[3], L[i + 2].split(',')[3], L[i + 3].startsWith('"T2,a",2026-12-02,\'=1+1,직접 입력,1,1650,22,,')],
    ['출처', '분석기', true]);
  const D = X.accCsvOn('ld', [], 50, 5, 'B').split('\n');
  is('accCsvOn: 착륙 · 빈 목록 → 표 머리만', [D[1], D.includes('[시험별]'), D[D.indexOf('[시험별]') + 1].split(',').length, D[D.length - 1]], ['구분,착륙', true, 13, '']);
}
{
  // 0.98.1 비행 비교 요약표
  is('vdOverallOf: 부적합 > 판정 보류 > 주의 > 적합 · 없으면 빈 값', [X.vdOverallOf([{ verdict: '적합' }, { verdict: '주의' }]), X.vdOverallOf([{ verdict: '판정 보류' }, { verdict: '부적합' }]),
    X.vdOverallOf([{ verdict: '기준 없음' }]), X.vdOverallOf(null)], ['주의', '부적합', '', '']);
  const H = [{ name: '3차', ti: { no: 'FT-3', date: '2026-12-01', ac: '2호기', site: 'X' }, overall: '적합', takeoffs: [{ k: 1, runway: '09', rollGS: 361.2, rollU: 4.1, rollTime: 14.2 }],
    landings: [{ k: 1, runway: '27', rollGS: 512, rollU: null, rollTime: 30, sink: 1.2, sinkU: 0.1, bounces: 0, touchdown: { along: 210, cross: -1.5 } }] }, { name: '빈', takeoffs: [], landings: [] }];
  const L = X.histSumCsvOn(H).split('\n');
  is('histSumCsvOn: 머리 17칸 · 이륙 줄 · 착륙 줄 · 이착륙 없는 이력은 줄 없음', [L[0].split(',').length, L[1], L[2], L.length],
    [17, '3차,FT-3,2026-12-01,2호기,X,이륙,1,09,361.2,4.1,14.2,,,,,,적합', '3차,FT-3,2026-12-01,2호기,X,착륙,1,27,512,,30,1.2,0.1,0,210,-1.5,적합', 4]);
  is('histKeyOf: 만든 시각 + 파일 · 만든 시각 없으면 빈 값', [X.histKeyOf({ created: '2026-12-01T00:00:00Z', files: ['a.csv', 'b.csv'] }), X.histKeyOf({ files: ['a'] })],
    ['2026-12-01T00:00:00Z|a.csv,b.csv', '']);
}
};
