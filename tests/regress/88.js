'use strict';
/* 회귀 사례 88 (0.90.0, 사용자: 그래프를 사람들이 바로 읽고 해석하기 쉽게 — 설계 docs/superpowers/specs/2026-12-15-graph-readability-design.md)
 *  확인: 시간 그래프 '기본' · 이착륙 그래프는 한 칸에 단위 하나 (오른쪽 축 없음). 사용자가 바꾼 축은 그대로. */
module.exports = {
  id: '88', title: '88 그래프 읽기: 한 칸 한 단위',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSample').click(); });
    await pg.waitForFunction(() => S.files.length === 2 && S.files.every(F => F.headers && F.headers.length), null, { timeout: 60000 });
    await pg.evaluate(() => runAnalysis());
    const unitsOk = sel => pg.evaluate(id => {
      const sp = document.getElementById(id)._sp, by = {};
      for (const x of sp.series.filter(x => !['along', 'cross', 'dist'].includes(x.key))) (by[x.panel] = by[x.panel] || []).push(x);
      return Object.values(by).map(ps => [ps.every(x => (x.axis || 'L1') === 'L1'), new Set(ps.map(x => x.unit || '')).size === 1, ps.map(x => x.key).join()])
        .filter(([a, b]) => !(a && b)).map(r => r[2]);
    }, sel);
    await pg.evaluate(async () => { showTab('ts'); applyTsTemplate('기본'); await new Promise(r => setTimeout(r, 600)); });
    is('시간 그래프 기본: 칸마다 왼쪽 축 하나 · 단위 하나 (어긋난 칸 없음)', await unitsOk('tsPlot'), []);
    await pg.evaluate(async () => { showTab('evt'); await new Promise(r => setTimeout(r, 800)); });
    is('이착륙 그래프: 칸마다 왼쪽 축 하나 · 단위 하나 (시단 거리 칸 빼고)', await unitsOk('evtTs'), []);
    const user = await pg.evaluate(async () => { showTab('ts'); S.axes = { eas: 'R1' }; renderTs(); await new Promise(r => setTimeout(r, 600));
      return $('#tsPlot')._sp.series.find(x => x.key === 'eas').axis; });
    is('사용자가 바꾼 축(eas → 오른쪽)은 그대로', user, 'R1');
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
