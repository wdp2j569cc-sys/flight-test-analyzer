'use strict';
/* 동적 시험 커버리지: node tests/reliability/coverage.js
 * 회귀 시험(tests/run.js)과 퍼징(fuzz.js)을 커버리지 수집 상태로 돌리고, V8 블록 커버리지를 구문·분기·함수 커버리지로 바꿔 합산한다.
 * 결과: out/coverage-summary.json, out/coverage-html/index.html */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const v8toIstanbul = require('v8-to-istanbul');
const libCov = require('istanbul-lib-coverage'), libReport = require('istanbul-lib-report'), reports = require('istanbul-reports');
const ROOT = path.resolve(__dirname, '..', '..'), OUT = path.join(__dirname, 'out'), V8 = path.join(OUT, 'v8');
(async () => {
  if (!process.argv.includes('--no-run')) {
    fs.rmSync(V8, { recursive: true, force: true });
    const env = Object.assign({}, process.env, { FTA_COVERAGE: '1' });
    for (const s of ['tests/run.js', 'tests/reliability/fuzz.js', 'tests/reliability/e2e.js']) {
      if (!fs.existsSync(path.join(ROOT, s))) continue;
      process.stdout.write(`실행: ${s} … `);
      try { const o = execFileSync('node', [s], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 }); console.log((o.match(/합계[^\n]*/g) || ['끝']).pop()); }
      catch (e) { console.log('실패 (종료 코드 ' + e.status + ')'); console.log((e.stdout || '').split('\n').filter(l => /FAIL|합계/.test(l)).join('\n')); }
    }
  }
  const map = libCov.createCoverageMap({});
  const files = fs.readdirSync(V8).filter(f => f.endsWith('.json'));
  for (const f of files) {
    for (const e of JSON.parse(fs.readFileSync(path.join(V8, f), 'utf8'))) {
      const p = path.join(ROOT, decodeURIComponent(new URL(e.url).pathname).split('/flight-test-analyzer/').pop());
      const conv = v8toIstanbul(p, 0, { source: e.source });
      await conv.load(); conv.applyCoverage(e.functions); map.merge(conv.toIstanbul());
    }
  }
  const ctx = libReport.createContext({ dir: path.join(OUT, 'coverage-html'), coverageMap: map, defaultSummarizer: 'flat' });
  reports.create('html').execute(ctx);
  const sum = {}, tot = libCov.createCoverageSummary();
  for (const f of map.files()) { const s = map.fileCoverageFor(f).toSummary(); tot.merge(s); sum[path.basename(f)] = s.toJSON(); }
  sum.total = tot.toJSON();
  fs.writeFileSync(path.join(OUT, 'coverage-summary.json'), JSON.stringify(sum, null, 1));
  console.log(`\n■ 동적 시험 커버리지 (브라우저 페이지 ${files.length}개 합산)`);
  console.log('  파일          구문(Statement)       분기(Branch)          함수(Function)');
  for (const [k, s] of Object.entries(sum)) console.log(`  ${k.padEnd(12)}  ${String(s.statements.pct + '%').padStart(7)} (${s.statements.covered}/${s.statements.total})`.padEnd(38) + `${String(s.branches.pct + '%').padStart(7)} (${s.branches.covered}/${s.branches.total})`.padEnd(22) + `${String(s.functions.pct + '%').padStart(7)} (${s.functions.covered}/${s.functions.total})`);
  // 한 번도 실행되지 않은 함수
  const miss = [];
  for (const f of map.files()) { const fc = map.fileCoverageFor(f).toJSON(); for (const [id, n] of Object.entries(fc.f)) if (!n) { const fn = fc.fnMap[id]; miss.push(`${path.basename(f)}:${fn.loc.start.line} ${fn.name}`); } }
  fs.writeFileSync(path.join(OUT, 'coverage-missed-functions.txt'), miss.join('\n') + '\n');
  console.log(`  실행되지 않은 함수 ${miss.length}개: out/coverage-missed-functions.txt`);
  console.log('  자세히: tests/reliability/out/coverage-html/index.html');
})();
