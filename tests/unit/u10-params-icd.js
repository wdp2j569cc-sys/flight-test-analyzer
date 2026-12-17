'use strict';
/* 단위 시험 묶음: params.js · icd.js · vault.js (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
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
};
