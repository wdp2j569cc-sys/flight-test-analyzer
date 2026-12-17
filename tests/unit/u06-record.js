'use strict';
/* 단위 시험 묶음: record.js 분석 기록 · valid.js 불확도 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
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
};
