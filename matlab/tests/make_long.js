'use strict';
/* v0.89.1: 긴 샘플 (모든 열, 약 76분) 을 MATLAB 예제로 만들기
 *   node matlab/tests/make_long.js          → examples/long_record.json · long_grid_<Hz>Hz.csv 를 덮어씀
 *   node matlab/tests/make_long.js --check  → 다시 만든 값이 파일과 같은지만 봄 (다르면 종료 코드 1)
 * HTML '긴 샘플 (모든 열)' 버튼 (sample.js makeSampleLong, 난수 고정) 을 그대로 눌러 분석하고,
 * '분석 기록 저장' · '공통 시간축 CSV' 와 같은 내용을 받음. 원본은 20 Hz 이지만 파일이 커지지 않게 공통 시간축은 HZ 로.
 * MATLAB: D = fta_read('examples/long_record.json', 'auto'); C = fta_recompute(D); fta_compare(D, C) */
const path = require('path'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const { arm } = require(path.join(ROOT, 'tests', 'testpw'));
const EX = path.join(ROOT, 'matlab', 'examples');
const HZ = 5;
const INFO = { no: 'FT-LONG-01', date: '2026-12-15', ac: '시제 1호기', site: '포천', op: '홍길동', purpose: '긴 샘플 MATLAB 예제 (모든 열)', author: '작성자', reviewer: '검토자', approver: '승인자' };
const ACC = { accToRoll: 450, accLdRoll: 400, accCross: 20, accBounce: 1, accXwind: 4.1667, accRule: 'guard', gridHz: HZ };
const CHECK = process.argv.includes('--check');
const norm = s => s.replace(/"appVersion": "[^"]*"/g, '"appVersion": ""');

(async () => {
  const b = arm(await chromium.launch()), p = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const pe = []; p.on('pageerror', e => pe.push(e.message)); p.on('dialog', d => d.dismiss());   // CSV 내려받기 물음 → 아니요
  await p.goto('file://' + path.join(ROOT, 'index.html'));
  await p.evaluate(() => {
    let a = 20261215; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    document.getElementById('btnSampleLong').click(); });
  await p.waitForFunction(() => S.files.length === 3 && !document.getElementById('btnRun').disabled, null, { timeout: 180000 });
  await p.evaluate(([info, acc]) => { Object.assign(S.cfg, acc); saveLS('fta.cfg', S.cfg); cfgToUI(); S.testInfo = info; saveLS('fta.testInfo', info); }, [INFO, ACC]);
  await p.evaluate(() => document.getElementById('btnRun').click());
  await p.waitForFunction(() => S.grid && S.ev && !S.busy, null, { timeout: 300000 }); await p.waitForTimeout(800);
  const out = await p.evaluate(async () => {
    let grid = null; const keep = window.saveBlob; window.saveBlob = (name, blob) => { grid = blob; }; exportGrid(); window.saveBlob = keep;
    const rec = analysisRecord(); rec.created = '2026-12-15T00:00:00.000Z'; if (rec.profile) rec.profile.saved = rec.created;   // 다시 만들어도 같은 파일
    return { rec: JSON.stringify(rec, null, 2), grid: await grid.text(), hz: S.grid.hz, n: S.grid.N, to: S.ev.TO.length, ld: S.ev.LD.length };
  });
  await b.close();
  if (pe.length) { console.error('JS 오류:', pe); process.exit(1); }
  if (out.hz !== HZ || out.to !== 1 || out.ld !== 1) { console.error(`예상과 다름: ${out.hz} Hz · 이륙 ${out.to} · 착륙 ${out.ld}`); process.exit(1); }
  const fr = path.join(EX, 'long_record.json'), fg = path.join(EX, `long_grid_${HZ}Hz.csv`);
  const rec = out.rec + '\n';
  if (CHECK) {
    const bad = [];
    if (!fs.existsSync(fr) || norm(fs.readFileSync(fr, 'utf8')) !== norm(rec)) bad.push('long_record.json');
    if (!fs.existsSync(fg) || fs.readFileSync(fg, 'utf8') !== out.grid) bad.push(path.basename(fg));
    if (bad.length) { console.error(`긴 샘플 예제가 지금 HTML 결과와 다릅니다: ${bad.join(', ')} (node matlab/tests/make_long.js 로 다시 만드세요)`); process.exit(1); }
    console.log(`긴 샘플 예제 = 지금 HTML 결과 (${out.n} 행, ${HZ} Hz)`); return;
  }
  fs.writeFileSync(fr, rec);
  fs.writeFileSync(fg, out.grid);
  console.log(`examples/long_record.json · ${path.basename(fg)} (${out.n} 행, ${HZ} Hz) 를 다시 만들었습니다.`);
})().catch(e => { console.error(e); process.exit(1); });
