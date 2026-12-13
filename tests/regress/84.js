'use strict';
/* 회귀 사례 84 (v0.81.0): 공문서 표기 (행정업무의 운영 및 혁신에 관한 규정 · 행정업무운영 편람) — 화면 · 보고서.
 *  날짜 2026. 12. 4. (앞 0 없음), 시각 24시각제 13:05, 쌍점은 앞말에 붙임(기준: 값), 물결표는 앞뒤 붙임(09:00~11:00),
 *  보고서 항목 기호 1. → 가. → 1), 본문 끝 "끝.". 줄표(—) 대신 쉼표 · 마침표, 명령형 '~할 것' 쓰지 않음 (쉬운 공문서 길잡이). 다시 읽는 자료(분석 기록 · CSV · 프로필)는 ISO 2026-12-04 그대로. 실행기: tests/run.js */
const RULES = [[/\d{4}-\d{2}-\d{2}/g, 'ISO 날짜'], [/\S[ \t]+:(?=\s|$)/g, '쌍점 앞 띄움'], [/\S[ \t]+[~～]|[~～][ \t]+\S/g, '물결표 띄움'], [/오전|오후/g, '12시각제'], [/[—―]/g, '줄표 (쉼표 · 마침표로)'], [/(?:하|쓸|볼|넣을|확인할|고를) 것(?=[.\s]|$)(?! 같)/g, '명령형 ~할 것'], [/몇 ?일|되요|[할일]께|바래요|생각치/g, '맞춤법']];
const badIn = t => { const out = []; for (const [re, k] of RULES) { re.lastIndex = 0; let m; while ((m = re.exec(t))) out.push(k + ' «' + t.slice(Math.max(0, m.index - 14), m.index + 20).replace(/\s+/g, ' ') + '»'); } return out; };
module.exports = {
  id: '84', title: '84 공문서 표기: 날짜 2026. 12. 4. · 24시각제 · 쌍점 · 물결표 붙여 씀 (모든 탭 · 보고서) · 보고서 항목 1. 가. 1) · 끝.',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = { tabs: {} }, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
      cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      S.testInfo = testInfoOn({ no: 'FT-084', date: '2026-12-04', ac: '1호기' }); saveLS('fta.testInfo', S.testInfo);
      // 보이는 글 (입력 칸 값 · 그래프 눈금(브라우저 · Plotly 가 그림) 빼고)
      const shown = () => { const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const p = n.parentElement; if (p && p.getClientRects().length && !p.closest('script,style,.js-plotly-plot,textarea,pre') && n.data.trim()) out.push(n.data); } return out; };
      for (const [tab, sub] of [['ov'], ['ts'], ['trk'], ['evt'], ['info'], ['xy'], ['verdict'], ['tool', 'perf'], ['tool', 'plan'], ['tool', 'valid']]) {
        try { showTab(tab); if (sub) { TOOL.sub = sub; renderTool(); } } catch (e) { continue; }
        await wait(900); o.tabs[tab + (sub ? ':' + sub : '')] = shown();
      }
      o.tiSum = $('#tiSum') ? $('#tiSum').textContent : null;
      o.d = [ofcDate('2026-12-04'), ofcDate('2026-01-05T13:07'), ofcDate(new Date(2026, 11, 4, 9, 5), true), ofcDate('2026. 12. 4.'), ofcDate('12월 첫 주'), ofcDate(''), ofcDate('2026-12-04T13:07', true)];
      return o;
    });
    for (const [k, v] of Object.entries(r.tabs)) { const b = [].concat(...v.map(badIn)); is(`화면 ${k}: 공문서 표기에 어긋난 곳 0`, b.slice(0, 6), []); }
    is('ofcDate: ISO → 2026. 12. 4. · 24시각제 · 이미 맞으면 그대로 · 날짜 아닌 글 그대로', r.d, ['2026. 12. 4.', '2026. 1. 5.', '2026. 12. 4. 09:05', '2026. 12. 4.', '12월 첫 주', '', '2026. 12. 4. 13:07']);
    is('시험 정보 요약: 시험 일자 2026. 12. 4.', r.tiSum && r.tiSum.includes('2026. 12. 4.'), true);
    // 보고서
    const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
    await rp.waitForFunction(() => document.getElementById('rptEnd'), null, { timeout: 90000 });
    const R = await rp.evaluate(() => {
      const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const p = n.parentElement; if (p && !p.closest('script,style,.bar') && n.data.trim()) out.push(n.data); }
      const h = [...document.querySelectorAll('h2,h3')].map(x => [x.tagName, x.textContent]);
      const last = [...document.body.children].filter(e => e.textContent.trim()).pop();
      return { txt: out, h, end: last && last.textContent.trim(), ti: document.querySelector('.ti') ? document.querySelector('.ti').textContent : '' };
    });
    is('보고서: 공문서 표기에 어긋난 곳 0', [].concat(...R.txt.map(badIn)).slice(0, 6), []);
    const h2 = R.h.filter(x => x[0] === 'H2').map(x => x[1]);
    is('보고서 큰 제목 1. 2. 3. … 빠짐 없이 차례대로', h2.length >= 5 && h2.every((t, i) => t.startsWith((i + 1) + '. ')), true);
    let ok3 = true, k = 0; for (const [tg, t] of R.h) { if (tg === 'H2') k = 0; else if (!t.startsWith('가나다라마바사아자차카타파하'[k++] + '. ')) ok3 = false; }
    is('보고서 작은 제목 가. 나. 다. … (큰 제목마다 새로)', [ok3, R.h.some(x => x[0] === 'H3')], [true, true]);
    is('보고서 본문 끝 "끝."', R.end, '끝.');
    is('보고서 시험 정보: 시험 일자 2026. 12. 4.', R.ti.includes('2026. 12. 4.'), true);
    is('보고서 작성 시각: 2026. M. D. HH:MM (24시각제)', R.txt.some(t => /^\d{4}\. \d{1,2}\. \d{1,2}\. \d{2}:\d{2} · 비행시험/.test(t.trim())), true);
    await rp.close();
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
