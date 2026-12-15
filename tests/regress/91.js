'use strict';
/* 회귀 사례 91 (0.90.2, 최종 검토 지적 — 그래프 읽기 개선)
 *  확인: 확대한 채 다시 그린 뒤에도 사건 이름표가 돌아옴 · CAS 열이 있어도 VR · V15m 판정 점이 그래프에 나옴 ·
 *        0.90 전에 저장한 칸 · 축 배치는 그때 기본값으로 이어짐 (새 사용자는 새 기본값) · 칸 고르기가 17칸 이상도 보여 줌. */
module.exports = {
  id: '91', title: '91 그래프 읽기 최종 검토 고침',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSample').click(); });
    await pg.waitForFunction(() => S.files.length === 2 && S.files.every(F => F.headers && F.headers.length), null, { timeout: 60000 });
    await pg.evaluate(() => runAnalysis());
    const w = ms => pg.waitForTimeout(ms);
    // 1. 사건 사이 빈 구간으로 확대 → 다시 그림(renderTs) → 전체 보기: 이름표가 돌아와야 함
    await pg.evaluate(() => { showTab('ts'); renderTs(); }); await w(900);
    const n0 = await pg.evaluate(() => $('#tsPlot').layout.annotations.filter(a => a.name === 'evLab').length);
    await pg.evaluate(() => { const ts = eventMarks().map(e => e.t).sort((a, b) => a - b); let g = [0, 0];
      for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > g[1] - g[0]) g = [ts[i - 1], ts[i]];
      const m = (g[0] + g[1]) / 2; return Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx(m - 3), tx(m + 3)] }); }); await w(900);
    await pg.evaluate(() => renderTs()); await w(900);
    await pg.evaluate(() => Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx($('#tsPlot')._sp.tAll[0]), tx($('#tsPlot')._sp.tAll[1])] })); await w(1200);
    const n1 = await pg.evaluate(() => $('#tsPlot').layout.annotations.filter(a => a.name === 'evLab').length);
    is('빈 구간 확대 · 다시 그림 · 전체 보기 뒤에도 사건 이름표가 처음만큼 나옴', [n0 > 0, n1 >= n0], [true, true]);
    // 2. CAS 열이 있으면 판정 속도는 CAS (그래프엔 EAS) → 점은 그래프에 있는 속도 선에
    const m = await pg.evaluate(async () => { S.sig.cas = S.sig.eas; showTab('evt'); const e = S.ev.TO[0]; S.evtSel = e; renderEvt(); await new Promise(r => setTimeout(r, 900));
      const d = $('#evtTs'), it = (d._sp.opt.marks || []).map(x => x.item.split(' (')[0]);
      const r = [it.filter(s => /VR|V15m/.test(s)).length, (d.data || []).filter(t => t.name === 'vdMark').length >= 2]; delete S.sig.cas; return r; });
    is('CAS 열이 있어도 이륙 그래프에 VR · V15m 점 2개 이상', [m[0] >= 2, m[1]], [true, true]);
    // 3. 0.90 전에 칸 하나만 바꿔 저장한 사용자: 나머지도 그때 기본값 (속도는 고도 칸 · 오른쪽 축) · 새 사용자는 새 기본값
    const lay = await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); saveLS('fta.panels2', { pitch: 2 }); loadState();
      const old = [panelOf('pitch'), panelOf('vs'), panelOf('eas'), axisOf('eas'), !!loadLS('fta.lay090', false)];
      localStorage.clear(); VAULT._testClear(); loadState(); const neu = [panelOf('eas'), axisOf('eas'), panelOf('vs')]; return { old, neu }; });
    is('0.90 전 저장 배치: 바꾼 칸 유지 · 나머지는 그때 기본값 · 한 번만 옮김 표시', lay.old, [2, 2, 1, 'R1', true]);
    is('새 사용자는 새 기본값 (속도 2칸 · 왼쪽 축 · 승강률 3칸)', lay.neu, [2, 'L1', 3]);
    // 4. 칸 고르기: 기본 17칸(경도)도 제대로 고른 값으로 보임
    const sel = await pg.evaluate(async () => { showTab('ts'); if (!S.tsSel.includes('lon')) S.tsSel.push('lon'); renderTs(); await new Promise(r => setTimeout(r, 600));
      const s = document.querySelector('select[data-panel="lon"]'); return s ? [s.value, panelOf('lon')] : null; });
    is('경도 칸 고르기가 17 을 보여 줌', sel, ['17', 17]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
