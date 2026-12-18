'use strict';
/* 회귀 사례 89 (0.90.1, 설계 docs/superpowers/specs/2026-12-15-graph-readability-design.md: 분석 빠르게)
 *  확인: 이착륙 그래프에 판정 지점(점 + 이름표 '측정 · 기준 · 판정')이 판정 표와 같은 값으로 나오고, 신호가 없으면 점 없이 넘어감. */
module.exports = {
  id: '89', title: '89 판정 지점 표시',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSample').click(); });
    await pg.waitForFunction(() => S.files.length === 2 && S.files.every(F => F.headers && F.headers.length), null, { timeout: 60000 });
    await pg.evaluate(() => runAnalysis());
    const look = () => pg.evaluate(async () => {
      showTab('evt'); $('#evtSel').value = 'ld:0'; renderEvt(); await new Promise(r => setTimeout(r, 900));
      const d = $('#evtTs'), A = (d.layout.annotations || []).filter(a => a.name === 'vdMark'), P = d.data.filter(x => x.name === 'vdMark');
      const row = verdictRows().find(r => r.type === 'ld' && r.idx === 0 && r.item.startsWith('접지 강하율'));
      const sink = A.find(a => /접지 강하율/.test(a.hovertext));      // 0.94.16: 화면 글은 짧게, 전체 글은 hovertext
      return { n: A.length, pts: P.reduce((s, x) => s + x.x.length, 0), size: P.length ? P[0].marker.size : 0, line: P.length ? P[0].marker.line.width : 0,
        sink: sink ? sink.hovertext : '', want: row ? `측정 ${row.val} ${row.unit}` : '?', st: row ? VD_ST[row.st][0] : '?', arrow: A.every(a => a.showarrow === true) };
    });
    const r = await look();
    is('착륙 그래프: 판정 지점 이름표 · 점 있음 (점 = 이름표 수, 지름 9 · 흰 테두리 2)', [r.n > 0, r.pts, r.size, r.line, r.arrow], [true, r.n, 9, 2, true]);
    is('접지 강하율 이름표 = 판정 표 값 · 판정 이름', [r.sink.includes(r.want), r.sink.endsWith(r.st), /기준 /.test(r.sink)], [true, true, true]);
    const r2 = await pg.evaluate(async () => {
      const keep = { radalt: S.sig.radalt, vs: S.sig.vs }; delete S.sig.radalt; delete S.sig.vs;
      let err = ''; try { renderEvt(); await new Promise(r => setTimeout(r, 700)); } catch (x) { err = String(x); }
      const A = ($('#evtTs').layout.annotations || []).filter(a => a.name === 'vdMark');
      Object.assign(S.sig, keep); for (const k of Object.keys(keep)) if (!keep[k]) delete S.sig[k];
      return [err, A.some(a => /강하율/.test(a.hovertext))];
    });
    is('레이더 고도 · 수직 속도 열 없음 → 강하율 점 없음 · 오류 없음', r2, ['', false]);
    // 0.90.1 Task 8: 그래프 아래 한 줄 요약 (확대하면 바뀜) · 보고서 시간 그래프 그림 설명
    const sm = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); showTab('ts'); await w(900); const d = $('#tsPlot'), s1 = ($('#tsSummary') || {}).textContent || '';
      const a = d._sp.tAll; await Plotly.relayout(d, { 'xaxis.range': [tx(a[0]), tx(a[0] + (a[1] - a[0]) * 0.1)] }); await w(1200);
      return [s1, ($('#tsSummary') || {}).textContent || ''];
    });
    is('시간 그래프 아래 한 줄 요약: 이 구간: … · 확대하면 바뀜', [sm[0].startsWith('이 구간: '), /판정 /.test(sm[0]), sm[1].startsWith('이 구간: '), sm[1] !== sm[0]], [true, true, true, true]);
    const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
    await rp.waitForFunction(() => document.getElementById('rptEnd'), null, { timeout: 90000 });
    const caps = await rp.evaluate(() => [...document.querySelectorAll('figcaption')].map(x => x.textContent).filter(t => /시간 그래프/.test(t)));
    await rp.close();
    is('보고서 이착륙 시간 그래프 그림 설명에 이 구간: 요약', [caps.length > 0, caps.every(t => /이 구간: /.test(t))], [true, true]);
    // 0.90.1 Task 7: 품질 점검의 시각 있는 항목(GNSS 나쁜 구간) 누름 → 시간 그래프 그 구간 ±30 s, 위성 수 · HDOP 신호 더함
    await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSampleLong').click(); });
    await pg.waitForFunction(() => S.files.length === 3 && !$('#btnRun').disabled, null, { timeout: 120000 });
    await pg.evaluate(() => runAnalysis());
    const g = await pg.evaluate(async () => {
      showTab('data'); renderQuality(); const b = $('#qualityBox [data-tsgo]'); if (!b) return { none: true };
      const [t0, t1] = b.dataset.tsgo.split(':').map(Number); b.click(); await new Promise(r => setTimeout(r, 900));
      return { title: b.title, tab: S.view && S.view.tab, vis: !!$('#tsPlot').offsetParent, r: shownRange($('#tsPlot')), want: [t0 - 30, t1 + 30], sel: ['nsat', 'hdop'].map(k => S.tsSel.includes(k)) };
    });
    is('품질 점검 GNSS 나쁜 구간에 그래프 단추 (제목 안내)', [!g.none, g.title], [true, '눌러서 그 구간 그래프 보기']);
    is('누르면 시간 그래프 · 범위 = 구간 ±30 s · 위성 수 · HDOP 고름', [g.vis, Math.abs((g.r || [])[0] - g.want[0]) < 0.1, Math.abs((g.r || [])[1] - g.want[1]) < 0.1, g.sel], [true, true, true, [true, true]]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
