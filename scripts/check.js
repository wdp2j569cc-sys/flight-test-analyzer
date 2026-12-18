'use strict';
/* 커밋 전 HTML 신뢰성 시험 한 번에 (CLAUDE.md 순서): static → unit+회귀 → fuzz → e2e
 *   npm run check                    → 실패 줄 · 합계만 보임 (FTA_QUIET=1), 처음 실패에서 멈춤
 *   npm run check -- --accept-html   → static 에 그대로 넘김
 *   npm run check -- --verbose       → 모든 줄 보임 */
const { spawnSync } = require('child_process'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2), verbose = args.includes('--verbose');
const env = { ...process.env, FTA_QUIET: verbose ? '' : '1' };
const STEPS = [
  ['static', ['tests/reliability/static.js', ...args.filter(a => a !== '--verbose')]],
  ['unit', ['tests/unit/run.js']],
  ['이륙거리 판정 묶음', ['tests/takeoff.js']],
  ['회귀', ['tests/run.js']],
  ['fuzz', ['tests/reliability/fuzz.js']],
  ['e2e', ['tests/reliability/e2e.js']]
];
const done = [];
for (const [name, a] of STEPS) {
  const t0 = Date.now();
  console.log(`\n━━ ${name} ━━`);
  const r = spawnSync(process.execPath, a, { cwd: ROOT, env, stdio: 'inherit' });
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  done.push(`${r.status === 0 ? '통과' : '실패'}  ${name} (${sec} s)`);
  if (r.status !== 0) { console.log('\n' + done.join('\n') + `\n\n✗ ${name} 에서 멈춤`); process.exit(r.status || 1); }
}
console.log('\n' + done.join('\n') + '\n\n✓ 모두 통과 — 커밋해도 됨');
