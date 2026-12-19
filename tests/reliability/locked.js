'use strict';
/* 잠근 배포판 시험: node tests/reliability/locked.js <잠근 HTML> (암호: FTA_LOCK_PW)
 * 내용이 보이지 않음 · 틀린 암호 거절 · 맞는 암호로 앱이 열리고 분석까지 됨 · '기억'을 켜면 다음엔 묻지 않음. */
const { chromium } = require('playwright'), path = require('path');
const file = path.resolve(process.argv[2] || ''), PW = process.env.FTA_LOCK_PW || '';
const res = []; const ok = (n, c, info = '') => { res.push(!!c); console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${info !== '' ? ': ' + info : ''}`); };
(async () => {
  console.log('■ 잠근 배포판 시험: ' + path.basename(file));
  const b = await chromium.launch(), ctx = await b.newContext(), p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + file);
  const src = await p.content();
  ok('잠금 화면만 보임 · 앱 코드·문구가 파일에 없음', await p.isVisible('#f #pw') && !/flight-test-analysis-record|function runAnalysis|Plotly/.test(src));
  await p.fill('#pw', PW + 'x'); await p.click('#go'); await p.waitForFunction(() => document.getElementById('msg').textContent);
  ok('틀린 암호 거절', (await p.textContent('#msg')) === '암호가 맞지 않습니다.');
  await p.fill('#pw', PW); await p.check('#keep'); const t = Date.now(); await p.click('#go');
  await p.waitForSelector('#lock #p1', { timeout: 30000 });
  ok('맞는 암호 → 앱 시작(앱 암호 설정 화면)', await p.evaluate(() => typeof Plotly === 'object' && typeof VAULT === 'object'), `${Date.now() - t} ms`);
  await p.fill('#p1', 'Gx7!kd9#Lq2v'); await p.fill('#p2', 'Gx7!kd9#Lq2v'); await p.click('#lb'); await p.waitForFunction(() => VAULT.isUnlocked());
  await p.evaluate(() => document.getElementById('btnSample').click()); await p.waitForFunction(() => S.files.length === 2 && !document.getElementById('btnRun').disabled, null, { timeout: 30000 });
  await p.evaluate(() => document.getElementById('btnRun').click()); await p.waitForFunction(() => S.grid && S.ev && !S.busy, null, { timeout: 60000 });
  ok('샘플 분석: 이륙 1 · 착륙 1', await p.evaluate(() => S.ev.TO.length === 1 && S.ev.LD.length === 1));
  await p.reload(); await p.waitForSelector('#lock #p1', { timeout: 30000 });
  ok("'이 PC 에서 기억' → 다시 열면 공유 암호 묻지 않음 (앱 암호만)", true);
  ok('JS 오류 없음', errs.length === 0, JSON.stringify(errs));
  await b.close();
  const f = res.filter(x => !x).length; console.log(`합계: ${res.length - f} 통과 / ${f} 실패`); process.exit(f ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
