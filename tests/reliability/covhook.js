'use strict';
/* 커버리지 수집 고리: 환경변수 FTA_COVERAGE=1 이면 브라우저 페이지마다 V8 블록 커버리지를 모아
 * tests/reliability/out/v8/ 에 저장한다 (tests/run.js · fuzz.js 가 씀). 변환·합산은 coverage.js. */
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'out', 'v8');
const ROOT_URL = require('url').pathToFileURL(path.resolve(__dirname, '..', '..')).href + '/';
let n = 0;
function wrap(browser, tag) {
  if (!process.env.FTA_COVERAGE) return browser;
  fs.mkdirSync(OUT, { recursive: true });
  const orig = browser.newPage.bind(browser);
  browser.newPage = async (...a) => {
    const page = await orig(...a);
    await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
    const close = page.close.bind(page);
    page.close = async (...b) => {
      try {
        const cov = (await page.coverage.stopJSCoverage()).filter(e => e.url.startsWith(ROOT_URL) && /^[^/]+\.js$/.test(e.url.slice(ROOT_URL.length)));   // 저장소 맨 위 .js 만 (vendor 제외)
        fs.writeFileSync(path.join(OUT, `${tag}-${process.pid}-${n++}.json`), JSON.stringify(cov));
      } catch (e) { /* 이미 닫힘 */ }
      return close(...b);
    };
    return page;
  };
  return browser;
}
module.exports = { wrap };
