'use strict';
/* MATLAB 예제(examples/sample_record.json · sample_grid.csv)를 지금 HTML 로 다시 만들기
 *   node matlab/tests/make_sample.js        → examples/ 두 파일을 덮어씀 (기대값은 tests/reference.py 로 다시 만듦)
 * HTML 내장 샘플 자료 + 예제 시험 정보 · 합격 기준으로 분석하고, 분석 기록과 공통 시간축 CSV 를 그대로 받음 */
const path = require('path'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const { arm } = require(path.join(ROOT, 'tests', 'testpw'));
const EX = path.join(ROOT, 'matlab', 'examples');
const INFO = { no: 'FT-SAMPLE-01', date: '2026-12-05', ac: '시제 1호기', site: '포천', op: '홍길동', purpose: 'MATLAB 연동 예제', author: '작성자', reviewer: '검토자', approver: '승인자' };
const ACC = { accToRoll: 450, accLdRoll: 400, accCross: 20, accBounce: 1, accXwind: 15, accRule: 'guard' };

(async () => {
  const b = arm(await chromium.launch()), p = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const pe = []; p.on('pageerror', e => pe.push(e.message)); p.on('dialog', d => d.dismiss());
  await p.goto('file://' + path.join(ROOT, 'index.html'));
  await p.evaluate(() => {          // 샘플 잡음 난수를 고정 (다시 만들어도 같은 파일)
    let a = 20261205; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    document.getElementById('btnSample').click(); });
  await p.waitForFunction(() => S.files.length === 2 && !document.getElementById('btnRun').disabled, null, { timeout: 120000 });
  await p.evaluate(([info, acc]) => { Object.assign(S.cfg, acc); saveLS('fta.cfg', S.cfg); cfgToUI(); S.testInfo = info; saveLS('fta.testInfo', info); }, [INFO, ACC]);
  await p.evaluate(() => document.getElementById('btnRun').click());
  await p.waitForFunction(() => S.grid && S.ev && !S.busy, null, { timeout: 180000 }); await p.waitForTimeout(500);
  const out = await p.evaluate(async () => {
    let grid = null; const keep = window.saveBlob; window.saveBlob = (name, blob) => { grid = blob; }; exportGrid(); window.saveBlob = keep;
    const rec = analysisRecord(); rec.created = '2026-12-05T00:00:00.000Z';   // 다시 만들어도 같은 파일
    return { rec: JSON.stringify(rec, null, 2), grid: await grid.text(), hz: S.grid.hz };
  });
  await b.close();
  if (pe.length) { console.error('JS 오류:', pe); process.exit(1); }
  fs.writeFileSync(path.join(EX, 'sample_record.json'), out.rec + '\n');
  fs.writeFileSync(path.join(EX, 'sample_grid.csv'), out.grid);
  console.log(`examples/sample_record.json · sample_grid.csv (${out.hz} Hz) 를 다시 만들었습니다.`);
})().catch(e => { console.error(e); process.exit(1); });
