'use strict';
/* 0.90.8: 연료 탱크 규칙 HTML ↔ MATLAB 직접 대조용 예제 (기술 부채 §37 항목 1)
 *   node matlab/tests/make_fueltanks.js          → examples/fueltanks_rule.json 을 덮어씀
 *   node matlab/tests/make_fueltanks.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML params.js fuelTanksOn 으로 탱크 열 조합 32가지 × 연료량 열 이름 몇 가지 × 합성 여부를 계산해 쓴다.
 * MATLAB fta_selftest 가 private/fueltanks.m 결과를 이 파일과 한 줄씩 비교한다. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..', '..'), EX = path.join(ROOT, 'matlab', 'examples');
const ctx = vm.createContext({ console, Math, Set, Map, Float64Array, Int8Array, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt });
for (const f of ['core.js', 'params.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: path.join(ROOT, f) });
const fuelTanksOn = vm.runInContext('fuelTanksOn', ctx);
const KS = ['fuel_l', 'fuel_c', 'fuel_r', 'fuel', 'deice'];
const NAMES = ['', 'PFMU1 FUEL QTY', 'FUS TANK QTY', '연료량 동체', 'TOTAL FUEL QTY [kg]', 'TOT_FUEL', '총 연료량', '연료량 합계', 'FUEL TOTALIZER', 'FUSELAGE TOTAL'];
const cases = [];
for (let m = 0; m < 32; m++) {
  const has = KS.filter((_, i) => m >> i & 1), h = k => has.includes(k);
  for (const name of NAMES) for (const synth of [false, true]) {
    if (synth && name) continue;          // 합성 여부는 이름 없는 경우만
    const R = fuelTanksOn(h, { fuelName: name, fuelSynth: synth });
    cases.push({ has, name, synth, fusFromFuel: R.fusFromFuel, fuelTotal: R.fuelTotal, tanks: R.tanks, gauge: R.gauge, sum: R.sum, isSynth: R.synth, weight: R.weight.map(w => w[0]), names: R.weight.map(w => w[1]) });
  }
}
// 0.92.0: 임무장비 자료 열 pay1~4 (중량 항목 끝, 번호 차례)
for (const has of [['pay1'], ['fuel_l', 'fuel_r', 'pay3', 'pay1'], ['fuel_l', 'fuel_c', 'fuel_r', 'deice', 'pay1', 'pay2', 'pay3', 'pay4'], ['fuel', 'deice', 'pay4']]) {
  const h = k => has.includes(k), R = fuelTanksOn(h, {});
  cases.push({ has, name: '', synth: false, fusFromFuel: R.fusFromFuel, fuelTotal: R.fuelTotal, tanks: R.tanks, gauge: R.gauge, sum: R.sum, isSynth: R.synth, weight: R.weight.map(w => w[0]), names: R.weight.map(w => w[1]) });
}
const json = JSON.stringify({ note: 'HTML params.js fuelTanksOn 결과 (make_fueltanks.js 가 만듦)', cases }, null, 1) + '\n', fj = path.join(EX, 'fueltanks_rule.json');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(fj) && fs.readFileSync(fj, 'utf8') === json;
  console.log(same ? '연료 탱크 규칙 예제: HTML 결과와 같음' : '연료 탱크 규칙 예제가 지금 HTML 결과와 다름. node matlab/tests/make_fueltanks.js 로 다시 만드세요'); process.exit(same ? 0 : 1);
}
fs.writeFileSync(fj, json);
console.log(`examples/fueltanks_rule.json: ${cases.length} 경우 (동체로 옮김 ${cases.filter(c => c.fusFromFuel).length} · 합계로 봄 ${cases.filter(c => c.fuelTotal).length})`);
