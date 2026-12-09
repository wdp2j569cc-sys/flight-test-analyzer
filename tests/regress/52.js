'use strict';
/* 회귀 사례 52 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '52', title: "52 v0.32: 시간대(한국 +9 h) 시각 축 · 내보내는 그림 글자 겹침 정리 · 보고서 쪽 배치 · CSV 저장 · 개요·이착륙 탭 배치",
  async run(T) {
    const { fs, makeFlight, clock, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 }, timezoneId: 'Asia/Seoul', acceptDownloads: true }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'z.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = {}, g = S.grid, t0 = g.t[0];
        // ① 시각 축: 화면 눈금 = fmtT 와 같은 시각 (지역 시간대 +9 h 로 밀리지 않음), 되돌림 일치
        o.tz = new Date(0).getTimezoneOffset();
        showTab('ts'); await sleep(700);
        const tk = () => [...$('#tsPlot').querySelectorAll('.xtick text')].map(x => x.textContent);
        for (let w = 0; w < 30 && new Set(tk()).size < 2; w++) await sleep(100);
        const ticks = tk(), lo = fmtT(t0).slice(0, 8), hi = fmtT(g.t[g.N - 1]).slice(0, 8);
        o.ticks = ticks.length > 1 && ticks.every(x => x >= lo.slice(0, 5) && x <= hi); o.tdbg = [ticks.slice(0, 3), lo, hi];
        o.rt = ['clock', 'hms'].map(m => { const k = S.cfg.timeDisp; S.cfg.timeDisp = m; const d = fromTx(tx(t0 + 123.45)) - (t0 + 123.45); S.cfg.timeDisp = k; return Math.abs(d) < 1e-6; });
        await Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx(t0 + 100), tx(t0 + 200)] }); await sleep(300);
        o.zoom = (shownRange($('#tsPlot')) || []).map(t => +(t - t0).toFixed(1));
        // ② 내보내는 그림: 쌓은 칸의 세로축 이름 → 칸 위 가로 글자, 칸끼리 안 겹침, 범례는 가로축 이름 아래
        showTab('evt'); await sleep(900);
        const L = figLayout($('#evtTs'), 1000, 650, { placeIn: REPORT_IN, keepTitle: true }).lay;
        const ys = Object.keys(L).filter(k => /^yaxis\d*$/.test(k)), titled = ys.filter(k => L[k].title && L[k].title.text);
        const doms = [...new Set(ys.filter(k => !L[k].overlaying).map(k => JSON.stringify(L[k].domain)))].map(x => JSON.parse(x)).sort((a, b) => a[0] - b[0]);
        o.stack = [titled.length, (L.annotations || []).filter(a => /\[|방식|WOW|피치/.test(a.text || '') && a.yanchor === 'bottom').length >= 3, doms.every((d, i) => !i || d[0] > doms[i - 1][1] + 0.01)];
        const P = figLayout($('#evtProf'), 1000, 640, { placeIn: REPORT_IN, keepTitle: true }), Lp = P.lay, ph = 640 - Lp.margin.t - Lp.margin.b;
        o.leg = [Lp.legend.orientation, -Lp.legend.y * ph > P.px * 2.5, Lp.margin.b > 100];
        const T = figLayout($('#evtTrk'), 640, 720, { placeIn: REPORT_IN * 0.62 }).lay; o.map = [T.xaxis.constrain, T.legend.orientation];
        // ③ 개요·이착륙 탭 배치: 짧은 카드는 두 줄로 쌓고, 긴 결과 표 옆에 프로필·바람·지도
        o.ov = [!!$('#ovEvents').closest('.stack2'), !!$('#ovModes').closest('.stack2'), !!$('#ovQuality').closest('.stack2 .col')];
        o.evt = ['#evtProf', '#evtWind', '#evtTrk'].map(id => $(id).closest('.col') && $(id).closest('.row') === $('#evtKpi').closest('.row'));
        return o; }, csv);
      is('시각 축 눈금이 fmtT 시각 범위 안 (Asia/Seoul, 9시간 밀림 없음)', [r.tz, r.ticks], [-540, true]); if (!r.ticks) console.log(r.tdbg);
      is('tx → fromTx 되돌림 일치 (시각·경과)', r.rt, [true, true]);
      is('확대한 범위(100~200 s)를 그대로 읽음', r.zoom, [100, 200]);
      is('내보내는 시간 그래프: 세로축 이름 0개 → 칸 위 가로 이름, 칸 사이 띄움', r.stack, [0, true, true]);
      is('내보내는 측면 프로필: 범례 가로 · 가로축 이름 아래 · 아래 여백 늘림', r.leg, ['h', true, true]);
      is('내보내는 위치 지도: 폭 전체(범위 넓힘) · 범례 아래', r.map, ['range', 'h']);
      is('개요 탭: 이착륙·조종방식·품질 카드를 두 줄로 쌓음', r.ov, [true, true, true]);
      is('이착륙 탭: 결과 표 옆에 측면 프로필·바람·지도', r.evt, [true, true, true]);
      // ④ 보고서: 쪽마다 강제 넘김 없음, 지도는 주요 지점 표 옆
      const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
      await rp.waitForFunction(() => document.querySelector('h1'), null, { timeout: 60000 });
      const rh = await rp.evaluate(() => [document.querySelectorAll('.row2 figure.half img').length, /page-break-before:always/.test(document.querySelector('style').textContent), document.querySelectorAll('figure img').length]);
      is('보고서: 지도는 주요 지점 표 옆 · 쪽 강제 넘김 없음 · 그림 있음', [rh[0] >= 1, rh[1], rh[2] >= 5], [true, false, true]); await rp.close();
      // ⑤ CSV 저장: 실제 내려받기, 한글 깨짐 막는 BOM, 안내 글
      const [dl] = await Promise.all([pg.waitForEvent('download'), pg.evaluate(() => download('t52_export.csv', 'a,b\n1,가', 'text/csv'))]);
      const fs2 = require('fs'), fp = await dl.path(), buf = fs2.readFileSync(fp);
      is('CSV 내보내기: 파일 이름 · UTF-8 BOM · 내용 · 안내', [dl.suggestedFilename(), buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF, buf.slice(3).toString('utf8'), await pg.evaluate(() => /저장: t52_export\.csv/.test($('#msg') ? $('#msg').textContent : document.body.innerText))], ['t52_export.csv', true, 'a,b\n1,가', true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
