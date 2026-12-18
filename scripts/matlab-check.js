'use strict';
/* MATLAB 패키지 점검 한 번에 (matlab.yml 과 같은 단계):
 *   예제 · 기본값 표가 지금 HTML 계산과 같은지 → Octave 자체 시험 → HTML↔MATLAB 연동 e2e
 *   npm run matlab            → 처음 실패에서 멈춤
 * Octave 가 없으면 그 단계는 '건너뜀' 으로 알리고 끝 코드 1 (빠뜨린 줄 모르고 커밋하지 않게). */
const { spawnSync } = require('child_process'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const has = c => spawnSync('sh', ['-c', `command -v ${c}`]).status === 0;
const node = a => [process.execPath, a, {}];
const STEPS = [
  ['MATLAB 문법 (Octave 전용 꼴)', ...node(['scripts/matlab-lint.js'])],
  ['기본값 표 (cfg.js)', ...node(['scripts/matlab-defaults.js', '--check'])],
  ['USAR2 예제', ...node(['matlab/tests/make_usar2.js', '--check'])],
  ['연료 예제', ...node(['matlab/tests/make_fuel.js', '--check'])],
  ['성능 예제', ...node(['matlab/tests/make_perf.js', '--check'])],
  ['GNSS 예제', ...node(['matlab/tests/make_gnss.js', '--check'])],
  ['연료 탱크 규칙 예제', ...node(['matlab/tests/make_fueltanks.js', '--check'])],
  ['시험 계획 예제', ...node(['matlab/tests/make_plan.js', '--check'])],
  ['명령 추종 예제', ...node(['matlab/tests/make_cmdresp.js', '--check'])],
  ['긴 샘플 예제', ...node(['matlab/tests/make_long.js', '--check'])],
  ['공문서 표기 (MATLAB 글)', ...node(['matlab/tests/ofc_check.js'])],
  ['Octave 자체 시험', has('xvfb-run') ? 'xvfb-run' : 'octave-cli',
    [...(has('xvfb-run') ? ['-a', '-s', '-screen 0 1600x1000x24', 'octave-cli'] : []), '--eval', 'ok = fta_selftest(); exit(~ok)'],
    { cwd: path.join(ROOT, 'matlab'), need: 'octave-cli' }],
  ['HTML↔MATLAB 연동', ...node(['matlab/tests/link_e2e.js'])]
];
const done = [];
let bad = 0;
for (const [name, cmd, a, o] of STEPS) {
  if (o.need && !has(o.need)) { done.push(`건너뜀 ${name} (${o.need} 없음)`); bad = 1; continue; }
  const t0 = Date.now();
  console.log(`\n━━ ${name} ━━`);
  const r = spawnSync(cmd, a, { cwd: o.cwd || ROOT, stdio: 'inherit' });
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  done.push(`${r.status === 0 ? '통과' : '실패'}  ${name} (${sec} s)`);
  if (r.status !== 0) { console.log('\n' + done.join('\n') + `\n\n✗ ${name} 에서 멈춤`); process.exit(r.status || 1); }
}
console.log('\n' + done.join('\n') + (bad ? '\n\n△ 건너뛴 단계가 있음' : '\n\n✓ 모두 통과'));
process.exit(bad);
