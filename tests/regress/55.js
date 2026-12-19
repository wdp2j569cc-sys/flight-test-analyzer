'use strict';
/* 회귀 사례 55 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '55', title: "55 v0.37: 커서 A·B·C … 계속 더하기 (시간 그래프 · 이착륙 전체 그래프 · 이착륙 바람) · 표 열 늘어남",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      await pg.evaluate(() => { (localStorage.clear(), VAULT._testClear()); document.getElementById('btnSample').click(); });
      await pg.waitForFunction(() => S.files.length === 2 && !document.getElementById('btnRun').disabled, null, { timeout: 120000 });
      await pg.evaluate(() => document.getElementById('btnRun').click()); await pg.waitForFunction(() => S.ev && !S.busy, null, { timeout: 120000 });
      const r = await pg.evaluate(async () => {
        const o = {}, ths = id => [...document.querySelectorAll(`#${id}CurTbl tr:first-child th`)].map(x => x.textContent.replace('✕', '').trim());
        o.names = [0, 1, 25, 26, 27, 51].map(curName);
        o.legacy = [curList({ A: 5, B: 9 }), curList({ A: 5 }), curList(null)];
        showTab('ts'); await sleep(1500);
        const d = $('#tsPlot'), t0 = S.grid.t[0], tt = [100, 200, 300, 400, 500].map(x => t0 + x);
        S.clickMode = 'cursor'; d._cur = { pts: [] };
        for (const t of tt) addCursor(d, t);
        await d._pq.run; await sleep(100);
        const sp = d._sp, s0 = sp.series[0], v = tt.map(t => seriesAt(s0, t));
        const cells = [...document.querySelectorAll('#tsPlotCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(s0.name)).querySelectorAll('td.num');
        o.ts = { n: curList(d._cur).length, th: ths('tsPlot'), lines: d.layout.shapes.length - sp.shapes.length,
          val: [...cells].slice(0, 5).map(c => c.textContent).join() === v.map(x => f(x, Math.abs(x) >= 1000 ? 1 : 3)).join(),
          dPrev: cells[5].textContent === f(v[1] - v[0], 3) && cells[8].textContent === f(v[4] - v[3], 3) };
        S.curDelta = 'first'; renderCursor(d);
        const c2 = [...document.querySelectorAll('#tsPlotCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(s0.name)).querySelectorAll('td.num');
        o.ts.first = [ths('tsPlot').slice(6), c2[8].textContent === f(v[4] - v[0], 3)];
        S.curDelta = 'prev';
        document.querySelector('[data-curdel="tsPlot:1"]').click(); await sleep(200);
        o.ts.del = [curList(d._cur).map(t => t - t0), ths('tsPlot').slice(1, 5)];
        document.querySelector('[data-curclear="tsPlot"]').click(); await sleep(200); await d._pq.run;
        o.ts.clear = [curList(d._cur).length, d.layout.shapes.length === sp.shapes.length];
        for (let k = 0; k < CUR_MAX + 2; k++) addCursor(d, t0 + 10 + k);
        o.ts.max = curList(d._cur).length; d._cur = { pts: [] }; drawCursor(d);
        // 이착륙: 전체 그래프 · 바람
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(2500);
        const E = $('#evtTs'), Wd = $('#evtWind'), e = S.ev.TO[0];
        for (const x of [-5, 0, 5, 10]) addCursor(E, e.pts.L.t + x);
        o.evtTs = [curList(E._cur).length, ths('evtTs').length];
        const ws = Wd._cx.series, wt = [e.pts.R.t, e.pts.L.t, e.pts.C ? e.pts.C.t : e.pts.L.t + 3];
        for (const t of wt) addCursor(Wd, t);
        await Wd._pq.run; await sleep(100);
        const wrow = [...document.querySelectorAll('#evtWindCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(ws[0].name)).querySelectorAll('td.num');
        o.wind = { th: ths('evtWind'), lines: Wd.layout.shapes.filter(x => x.type === 'line' && x.yref === 'paper' && !x.line.dash && CUR_COLS.includes(x.line.color)).length,
          val: wrow[1].textContent === f(seriesAt(ws[0], wt[1]), 3), rows: document.querySelectorAll('#evtWindCurTbl tr').length === ws.length + 2 + (S.sig.mode ? 1 : 0) + (S.sig.sysmode ? 1 : 0),
          tbl: !!$('#evtWindTable'), toolbar: !!Wd.parentNode.querySelector('.ptool input[value=cursor]') };
        renderEvtWind(e, e.R - 100, e.L + 100); o.wind.keep = curList(Wd._cur).length;
        $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(1500); o.wind.reset = curList(Wd._cur).length;
        Wd.scrollIntoView({ block: 'center' }); await sleep(300);
        return o; });
      // 실제 마우스로 바람 그래프 누르기 (커서 모드)
      const bb = await pg.$eval('#evtWind', d => { const r = d.querySelector('.nsewdrag').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
      await pg.mouse.click(bb[0] + bb[2] * 0.33, bb[1] + bb[3] * 0.5); await pg.waitForTimeout(400);
      const bb2 = await pg.$eval('#evtWind', d => { const r = d.querySelector('.nsewdrag').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
      await pg.mouse.click(bb2[0] + bb2[2] * 0.66, bb2[1] + bb2[3] * 0.5); await pg.waitForTimeout(400);
      const click = await pg.evaluate(() => [curList($('#evtWind')._cur).length, ($('#evtWind')._labels || []).length]);
      is('커서 이름 A … Z, AA, AB … AZ', r.names, ['A', 'B', 'Z', 'AA', 'AB', 'AZ']);
      is('예전 커서 {A, B} 도 읽음', r.legacy, [[5, 9], [5], []]);
      is('시간 그래프: 커서 5개 → 표 A~E + Δ 4칸, 세로선 5개', [r.ts.n, r.ts.th, r.ts.lines], [5, ['신호', 'A', 'B', 'C', 'D', 'E', 'Δ (B − A)', 'Δ (C − B)', 'Δ (D − C)', 'Δ (E − D)'], 5]);
      is('표 값 = 그 시각 신호 값, Δ = 바로 앞 커서와 차이', [r.ts.val, r.ts.dPrev], [true, true]);
      is('Δ 기준 = 커서 A 로 바꾸면 B − A … E − A', r.ts.first, [['Δ (B − A)', 'Δ (C − A)', 'Δ (D − A)', 'Δ (E − A)'], true]);
      is('✕ 로 B 빼기 → 남은 커서 4개 이름 다시 A~D', r.ts.del, [[100, 300, 400, 500], ['A', 'B', 'C', 'D']]);
      is('커서 지우기 → 0개 · 세로선 없음', r.ts.clear, [0, true]);
      is('커서는 최대 52개 (AZ)', r.ts.max, 52);
      is('이착륙 전체 그래프: 커서 4개 → 표 열 1 + 4 + Δ 3', r.evtTs, [4, 8]);
      is('이착륙 바람: 커서 3개 → 표 A~C + Δ 2, 세로선 3, 값 = 그린 선 값, 행 = 그린 선 수 + 시각·조종방식', [r.wind.th, r.wind.lines, r.wind.val, r.wind.rows], [['신호', 'A', 'B', 'C', 'Δ (B − A)', 'Δ (C − B)'], 3, true, true]);
      is('이착륙 바람: 커서 고르는 도구 · AC 25-7D 표 그대로', [r.wind.toolbar, r.wind.tbl], [true, true]);
      is('같은 이벤트를 다시 그려도 커서 유지, 다른 이벤트로 바꾸면 비움', [r.wind.keep, r.wind.reset], [3, 0]);
      is('바람 그래프를 마우스로 두 번 누름 → 커서 2개 (값 표시는 안 생김)', click, [2, 0]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
