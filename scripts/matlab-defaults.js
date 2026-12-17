'use strict';
/* MATLAB 패키지의 설정 기본값 표 만들기 (v0.60, docs/architecture-review.md 안 M2):
 * cfg.js 의 DEF_CFG 를 matlab/fta_defaults.json 으로 쓴다. MATLAB 은 기록에 없는 설정을 이 표에서 읽어(private/cfgv.m)
 * HTML 과 같은 기본값으로 계산한다. cfg.js 를 바꾸면 `node scripts/matlab-defaults.js` 로 다시 만든다
 * (안 만들면 npm test 의 단위 시험이 '기본값 표가 cfg.js 와 다름' 으로 알려 줌).
 *   node scripts/matlab-defaults.js           → 파일 씀
 *   node scripts/matlab-defaults.js --check   → 다르면 끝 코드 1
 * 0.77.2: 신호별 고정 색(cfg.js SIG_COLOR · SERIES_COLORS 라이트)도 matlab/fta_style.json 으로 — MATLAB private/ftstyle.m 이 읽음
 * 0.94.2: 명령 → 응답 짝 · 오차 이름 · 허용 오차 키(cmdresp.js CMD_ACT · CMD_ERR)도 matlab/fta_cmdpairs.json 으로 — MATLAB fta_cmdresp 가 읽음
 * v0.63: 내장 활주로(runway.js RWY_PRESET, 논산 · 포천)도 matlab/fta_runways.json 으로 — MATLAB fta_runways() 가 읽음 (한 곳에서만 고침) */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'matlab', 'fta_defaults.json'), OUT_RWY = path.join(ROOT, 'matlab', 'fta_runways.json'), OUT_STY = path.join(ROOT, 'matlab', 'fta_style.json'),
  OUT_CMD = path.join(ROOT, 'matlab', 'fta_cmdpairs.json');
let CTX = null;
function ctx() {
  if (CTX) return CTX;
  CTX = vm.createContext({ console, Math, Array, Object, String, Number, JSON, isFinite, parseFloat, parseInt, Set, Map });
  for (const f of ['core.js', 'runway.js', 'params.js', 'geo.js', 'cfg.js', 'cmdresp.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), CTX, { filename: f });
  return CTX;
}
function defaults() {
  const D = JSON.parse(JSON.stringify(vm.runInContext('DEF_CFG', ctx())));
  return Object.fromEntries(Object.keys(D).sort().map(k => [k, D[k]]));
}
function runways() { return JSON.parse(JSON.stringify(vm.runInContext('RWY_PRESET', ctx()))); }
function style() {
  const P = vm.runInContext('SERIES_COLORS', ctx()).light, C = vm.runInContext('SIG_COLOR', ctx());
  return Object.fromEntries(Object.keys(C).sort().map(k => [k, P[C[k]]]));
}
function cmdPairs() {
  const A = vm.runInContext('CMD_ACT', ctx()), E = vm.runInContext('CMD_ERR', ctx());
  return Object.keys(A).map(cmd => ({ cmd, acts: A[cmd].slice(), name: E[cmd][0], tol: E[cmd][1] }));
}
const textCmd = () => JSON.stringify({ about: 'HTML 명령 → 응답 짝 (cmdresp.js CMD_ACT · CMD_ERR, 응답은 앞에 있는 것부터) — scripts/matlab-defaults.js 가 만듦, 손으로 고치지 마세요',
  pairs: cmdPairs() }, null, 1) + '\n';
const textSty = () => JSON.stringify({ about: 'HTML 그래프 신호별 고정 색 (cfg.js SIG_COLOR · SERIES_COLORS 라이트) — scripts/matlab-defaults.js 가 만듦, 손으로 고치지 말 것', sig: style() }, null, 1) + '\n';
const text = () => JSON.stringify(defaults(), null, 1) + '\n';
const textRwy = () => JSON.stringify({ about: 'HTML 내장 활주로 (runway.js RWY_PRESET, 설정 > 활주로 > 논산 · 포천 활주로 넣기) — scripts/matlab-defaults.js 가 만듦, 손으로 고치지 말 것. 공개 자료(OurAirports) 좌표, 약 ±10 m — 측량값은 HTML 활주로 칸에 넣으면 분석 기록으로 MATLAB 에 옴',
  runways: runways() }, null, 1) + '\n';
module.exports = { defaults, runways, style, cmdPairs, text, textRwy, textSty, textCmd, OUT, OUT_RWY, OUT_STY, OUT_CMD };
if (require.main === module) {
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text(), sameR = fs.existsSync(OUT_RWY) && fs.readFileSync(OUT_RWY, 'utf8') === textRwy();
    console.log(same ? 'matlab/fta_defaults.json = cfg.js DEF_CFG' : 'matlab/fta_defaults.json 이 cfg.js 와 다름 — node scripts/matlab-defaults.js');
    console.log(sameR ? 'matlab/fta_runways.json = runway.js RWY_PRESET' : 'matlab/fta_runways.json 이 runway.js 와 다름 — node scripts/matlab-defaults.js');
    const sameS = fs.existsSync(OUT_STY) && fs.readFileSync(OUT_STY, 'utf8') === textSty();
    console.log(sameS ? 'matlab/fta_style.json = cfg.js SIG_COLOR' : 'matlab/fta_style.json 이 cfg.js 와 다름 — node scripts/matlab-defaults.js');
    const sameC = fs.existsSync(OUT_CMD) && fs.readFileSync(OUT_CMD, 'utf8') === textCmd();
    console.log(sameC ? 'matlab/fta_cmdpairs.json = cmdresp.js CMD_ACT · CMD_ERR' : 'matlab/fta_cmdpairs.json 이 cmdresp.js 와 다름 — node scripts/matlab-defaults.js');
    process.exit(same && sameR && sameS && sameC ? 0 : 1);
  }
  fs.writeFileSync(OUT, text()); fs.writeFileSync(OUT_RWY, textRwy()); fs.writeFileSync(OUT_STY, textSty()); fs.writeFileSync(OUT_CMD, textCmd());
  console.log('썼음:', path.relative(ROOT, OUT), Object.keys(defaults()).length + '개 ·', path.relative(ROOT, OUT_RWY), runways().length + '개');
}
