'use strict';
/* 회귀 사례 92 (0.90.5, 사용자 요청)
 *  ① 0.90.4 전에 동체 탱크 열을 '연료량 전체'로 저장해 둔 경우에도 이륙 · 착륙 중량에 동체 연료량이 들어감 (저장 열 지정 옮김)
 *  ② 시간 그래프 세로축 제목에 언제나 신호 이름 (여러 신호 · 단위 없는 축 · 조종방식 축 포함), 조종방식 눈금 이름이 왼쪽 여백 안
 *  ③ 구간 고르기 한 카드: 체계모드 · 조종방식 체크 + 그 조합에 맞는 구간 목록 → 고르면 그 시간으로 */
module.exports = {
  id: '92', title: '92 저장된 동체 연료 열 · 축 제목 신호 이름 · 구간 고르기 한 카드',
  async run(T) {
    const { makeFlight, URL, is, browser, RUNWAYS } = T;
    const base = makeFlight(), FL = t => 100 - 0.01 * t;
    const mk = (head, cols) => head + ',' + base.head + '\n' + base.rows.map(([t, r]) => (Math.abs(t - Math.round(t)) < 1e-6 ? cols(t) : cols(t).replace(/[^,]+/g, '')) + ',' + r).join('\n') + '\n';
    const csv = mk('좌측 연료탱크 연료량,우측 연료탱크 연료량,동체 연료탱크 연료량', t => [FL(t), FL(t), 50].map(x => x.toFixed(3)).join(','));
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      // ① 예전 저장: 동체 탱크 열 → 연료량 전체(fuel)
      saveLS('fta.mapping', { map: { fuel_l: '좌측 연료탱크 연료량', fuel_r: '우측 연료탱크 연료량', fuel: '동체 연료탱크 연료량' } });
      S.files = []; await loadFiles([new File([csv], 'old.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('acBaseW', 1000);
      const W = evWeight(S.ev.TO[0]), row = verdictRows().find(q => /이륙 중량/.test(q.item));
      o.w = [S.sig.fuel_c && S.sig.fuel_c.col.replace(/^.*: /, ''), W.parts.map(x => x.n), +W.w.toFixed(3), row && row.val, !!S.sig.fuel && /총 연료량/.test(S.sig.fuel.label)];
      // ② 축 제목
      showTab('ts'); tsSelSet(['alt_msl', 'radalt', 'eas', 'gs', 'wow_n', 'wow_l', 'wow_r', 'brake', 'mode']); renderTsControls(); renderTs(); await sleep(900);
      const d = $('#tsPlot'), L = d.layout, sp = d._sp;
      o.ttl = Object.keys(L).filter(k => /^yaxis\d*$/.test(k)).map(k => { const id = k === 'yaxis' ? 'y' : 'y' + k.slice(5), t = ((L[k].title || {}).text || '').replace(/<[^>]+>/g, '');
        const ns = sp.series.filter(x => x.ax === id); return ns.length && ns.every(x => t.includes(x.name.slice(0, 2))); });
      const mt = (Object.values(L).find(a => a && a.ticktext) || {}).ticktext || [];
      o.marg = d._fullLayout.margin.l >= Math.ceil(Math.max(...mt.map(t => textW(String(t), 10)))) + 30;
      // ③ 구간 고르기 한 카드
      const card = $('#tsSegCard');
      o.card = [!!card && card.contains($('#tsModes')) && card.contains($('#tsSeg')) && card.contains($('#tsSys')), ![...$$('#tab-ts h2')].some(h => /구간 필터/.test(h.textContent))];
      const opts = () => [...$('#tsSeg').options].map(x => x.value).filter(Boolean);
      const all = opts(), v0 = S.modes.values[0], v1 = S.modes.values.find(v => v !== v0);
      const c = $(`[data-tsm="${v1}"]`); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); await sleep(700);
      const runs = [...$('#tsSeg').options].filter(x => /^r:/.test(x.value));
      o.filt = [all.includes('all'), runs.length > 0, runs.every(x => +x.dataset.m !== v1), !opts().includes('m:' + v1)];
      const pick = runs[0].value, R0 = S._tsRuns[+pick.slice(2)];
      $('#tsSeg').value = pick; $('#tsSeg').dispatchEvent(new Event('change', { bubbles: true })); await sleep(700);
      o.pick = [S.view[0] <= S.grid.t[R0.s] && S.view[1] >= S.grid.t[R0.e], S.tsModeSel.join() === String(R0.m), $('#tsSeg').value !== '' && S._tsRuns[+$('#tsSeg').value.slice(2)].s === R0.s];
      $('#tsAll').click(); await sleep(500); o.reset = tsKeepMask() === null;
      return o; }, [csv, RUNWAYS]);
    is('예전에 연료량 전체로 저장한 동체 탱크 열 → 동체 탱크 · 이륙 중량 1000 + 99.4×2 + 50 = 1248.8 (판정 표도) · 총 연료량 합성', r.w,
      ['동체 연료탱크 연료량', ['연료 좌', '연료 동체', '연료 우'], 1248.8, 1248.8, true]);
    is('시간 그래프 세로축 제목마다 그 축 신호 이름 (여럿 · 단위 없는 바퀴 · 조종방식 축)', r.ttl.every(Boolean) && r.ttl.length >= 4, true);
    is('조종방식 눈금 이름 + 축 제목이 왼쪽 여백 안', r.marg, true);
    is('구간 고르기 한 카드 (체계모드 · 조종방식 · 구간 목록), 따로 있던 구간 필터 카드 없음', r.card, [true, true]);
    is('조종방식 하나 빼면 구간 목록에서도 빠짐 (조합 전체 항목은 있음)', r.filt, [true, true, true, true]);
    is('구간 하나 고르면 그 시간으로 · 그 방식 자료만 · 목록에서 그 구간이 계속 골라져 있음', r.pick, [true, true, true]);
    is('전체 선택 → 필터 없음', r.reset, true);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
