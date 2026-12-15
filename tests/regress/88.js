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
    // Task 2: 선 끝 이름 (칸 안 신호 2~4개) — 그 선의 보이는 구간 마지막 값 높이 (±14 px)
    const endLab = () => pg.evaluate(() => {
      const div = $('#tsPlot'), fl = div._fullLayout, sp = div._sp, A = (div.layout.annotations || []).filter(a => /^endLab:/.test(a.name || ''));
      const r = shownRange(div) || sp.tAll, H = fl._size.h, t0 = fl._size.t;
      return A.map(a => { const k = a.name.slice(7), x = sp.series.find(s => s.key === k), ax = fl['yaxis' + (x.ax === 'y' ? '' : x.ax.slice(1))];
        let i = lowerBound(x.T, r[1]); if (i >= x.T.length || x.T[i] > r[1]) i--; while (i > 0 && !isFinite(x.Y[i])) i--;
        const py = ax._offset + ax.l2p(x.Y[i]), pa = t0 + (1 - a.y) * H;
        const n = A.filter(b => sp.series.find(s => s.key === b.name.slice(7)).panel === x.panel).length;
        return { k, txt: a.text.replace(/<[^>]+>/g, ''), panel: x.panel, d: Math.abs(py - pa) - 13 * (n - 1) };
      });
    });
    await pg.evaluate(async () => { S.axes = {}; applyTsTemplate('기본'); await new Promise(r => setTimeout(r, 600)); });
    const E1 = await endLab(), sp2 = E1.filter(e => e.k === 'eas' || e.k === 'gs');
    is('속도 칸 선 끝 이름 2개 (대기속도 EAS · Ground Speed)', [sp2.length, sp2.some(e => /EAS/.test(e.txt)), sp2.some(e => /Ground Speed/.test(e.txt))], [2, true, true]);
    is('선 끝 이름 높이 = 그 선 마지막 값 (±14 px, 값이 겹친 선은 13 px 씩 밀어 둠)', E1.filter(e => e.d > 14).map(e => e.k), []);
    is('신호 하나인 칸(수직 속도 없음 · 방식)은 선 끝 이름 없음', E1.some(e => e.k === 'mode'), false);
    await pg.evaluate(async () => { const r = $('#tsPlot')._sp.tAll; Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx(r[0]), tx((r[0] + r[1]) / 2)] }); await new Promise(res => setTimeout(res, 900)); });
    const E2 = await endLab();
    is('확대 뒤에도 선 끝 이름이 새 구간 마지막 값 높이 (±14 px)', [E2.length > 0, E2.filter(e => e.d > 14).map(e => e.k)], [true, []]);
    const many = await pg.evaluate(async () => { S.panels = { alt_msl: 1, radalt: 1, alt_wgs: 1, eas: 1, gs: 1, pitch: 1 }; tsSelSet(['alt_msl', 'radalt', 'alt_wgs', 'eas', 'gs', 'pitch']); renderTs();
      await new Promise(r => setTimeout(r, 700)); const A = $('#tsPlot').layout.annotations || [];
      const p1 = $('#tsPlot')._sp.series.filter(x => x.panel === 1).map(x => x.key);
      return [A.filter(a => /^endLab:/.test(a.name || '') && p1.includes(a.name.slice(7))).length, A.some(a => a.name === 'sigLeg')]; });
    is('한 칸 신호 6개: 그 칸은 선 끝 이름 대신 오른쪽 범례', many, [0, true]);
    // Task 3: 사건 이름표 가로 · 겹침 없음 · 자료 칸 위 띠 (그래프 안을 덮지 않음)
    const evl = () => pg.evaluate(() => {
      const div = $('#tsPlot'), fl = div._fullLayout, A = div.layout.annotations || [], box = [];
      A.forEach((a, k) => { if (a.name !== 'evLab') return; const el = div.querySelector(`.annotation[data-index="${k}"]`); if (el) box.push([a.textangle || 0, el.getBoundingClientRect()]); });
      const top = div.getBoundingClientRect().top + fl._size.t;
      let hit = 0; for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { const p = box[i][1], q = box[j][1]; if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) hit++; }
      return [box.length > 0, box.every(b => b[0] === 0), hit, box.every(b => b[1].bottom <= top + 1)];
    });
    await pg.evaluate(async () => { S.panels = {}; S.marks = []; applyTsTemplate('기본'); $('#tsEvents').checked = true; renderTs(); await new Promise(r => setTimeout(r, 700)); });
    is('사건 이름표: 있음 · 가로 · 겹침 0 · 자료 칸 위', await evl(), [true, true, 0, true]);
    await pg.evaluate(async () => { const t0 = S.ev.TO[0].pts.L.t; S.marks = [0, 20, 40, 60, 80].map((d, k) => ({ t: t0 + 30 + d, name: `시험점 ${k + 1}` })); renderTs(); await new Promise(r => setTimeout(r, 700)); });
    is('시험점 5개가 20 s 간격으로 몰려도 이름표 겹침 0', await evl(), [true, true, 0, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
