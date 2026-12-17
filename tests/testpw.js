'use strict';
/* 자동 시험용 앱 암호: 시험 브라우저의 모든 페이지에 window.__FTA_TEST_PW 를 넣어 잠금 화면 없이 금고를 만들고/풀게 한다.
 * (PBKDF2 반복 수도 줄여 페이지를 빨리 엶 — 실제 사용은 600,000회.) goto·reload 는 잠금이 풀릴 때까지 기다린다.
 * 잠금 화면 자체를 시험할 때는 browser.rawNewContext() 를 쓴다 (tests/run.js 사례 49). */
const PW = 'Test-Vault-Pw#2026', ITER = 1000;
const init = `window.__FTA_TEST_PW = ${JSON.stringify(PW)}; window.__FTA_TEST_ITER = ${ITER};`;
/* 전역 상태 S 실행 중 확인 (tests/s-guard.js): 어긴 곳은 guardLog 에 모이고 run.js · e2e.js 가 실패로 셈. FTA_NO_GUARD=1 이면 끔 */
const GUARD = !process.env.FTA_NO_GUARD, guardLog = [];
const unlocked = () => typeof VAULT === 'undefined' || VAULT.isUnlocked();
function armPage(page) {
  for (const m of ['goto', 'reload']) {
    const f = page[m].bind(page);
    page[m] = async (...a) => { const r = await f(...a); await page.waitForFunction(unlocked, null, { timeout: 30000 }).catch(() => {}); return r; };
  }
  return page;
}
function armContext(ctx) {
  const np = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => armPage(await np(...a));
  if (!GUARD) return ctx.addInitScript(init).then(() => ctx);
  return ctx.exposeBinding('__ftaGuardReport', (src, m) => { guardLog.push(m); })
    .then(() => ctx.addInitScript(init + require('./s-guard').script)).then(() => ctx);
}
function arm(browser) {
  const nc = browser.newContext.bind(browser);
  browser.rawNewContext = nc;
  browser.newContext = async (...a) => armContext(await nc(...a));
  browser.newPage = async (...a) => { const ctx = await browser.newContext(...a); const p = await ctx.newPage(); const close = p.close.bind(p); p.close = async (...b) => { await close(...b); await ctx.close().catch(() => {}); }; return p; };
  return browser;
}
module.exports = { arm, PW, ITER, guardLog };
