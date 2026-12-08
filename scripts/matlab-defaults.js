'use strict';
/* MATLAB 패키지의 설정 기본값 표 만들기 (v0.60, docs/architecture-review.md 안 M2):
 * cfg.js 의 DEF_CFG 를 matlab/fta_defaults.json 으로 쓴다. MATLAB 은 기록에 없는 설정을 이 표에서 읽어(private/cfgv.m)
 * HTML 과 같은 기본값으로 계산한다. cfg.js 를 바꾸면 `node scripts/matlab-defaults.js` 로 다시 만든다
 * (안 만들면 npm test 의 단위 시험이 '기본값 표가 cfg.js 와 다름' 으로 알려 줌).
 *   node scripts/matlab-defaults.js           → 파일 씀
 *   node scripts/matlab-defaults.js --check   → 다르면 끝 코드 1 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'matlab', 'fta_defaults.json');
function defaults() {
  const ctx = vm.createContext({ console, Math, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt, Set, Map });
  for (const f of ['core.js', 'params.js', 'geo.js', 'cfg.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const D = JSON.parse(JSON.stringify(vm.runInContext('DEF_CFG', ctx)));
  return Object.fromEntries(Object.keys(D).sort().map(k => [k, D[k]]));
}
const text = () => JSON.stringify(defaults(), null, 1) + '\n';
module.exports = { defaults, text, OUT };
if (require.main === module) {
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text();
    console.log(same ? 'matlab/fta_defaults.json = cfg.js DEF_CFG' : 'matlab/fta_defaults.json 이 cfg.js 와 다름 — node scripts/matlab-defaults.js');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(OUT, text()); console.log('썼음:', path.relative(ROOT, OUT), Object.keys(defaults()).length + '개');
}
