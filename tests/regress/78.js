'use strict';
/* 회귀 사례 78 (0.77.3): 이착륙 탭 요약 카드 = 판정 항목 (기준 없음 포함, 개요 판정 표와 같은 항목) · 카드를 누르면 개요 판정 표의 그 줄. 실행기: tests/run.js */
module.exports = {
  id: '78', title: '78 이착륙 탭 요약 카드 = 판정 항목 (기준 없음까지) · 누르면 개요 판정 표의 그 줄 (숨은 줄이면 전체로)',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
      cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      const V = verdictRows(), ORD = { bad: 0, hold: 1, warn: 2, ok: 3, na: 4 };
      for (const [ty, nm] of [['to', 'to'], ['ld', 'ld']]) {
        showTab('evt'); $('#evtSel').value = `${ty}:0`; renderEvt(); await wait(300);
        const C = $$('#evtVd .vt'), want = V.filter(x => x.type === ty && x.idx === 0 && x.val !== null);
        o[nm] = { n: C.length, want: want.length, items: C.map(c => c.querySelector('span').textContent).sort().join('|') === want.map(x => x.item).sort().join('|'),
          sorted: C.map(c => ORD[V[+c.dataset.vdrow.split(':')[2]].st]).every((v, k, a) => !k || a[k - 1] <= v), na: want.filter(x => x.st === 'na').length,
          naCard: C.filter(c => /기준 없음/.test(c.querySelector('i').textContent)).length, go: C.every(c => c.getAttribute('role') === 'button' && c.tabIndex === 0) };
      }
      // 기준 없음 카드 누름 → 개요, 처음 보기('판정 있음')에서 숨은 줄이 전체로 바뀌어 보임 · 같은 항목
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await wait(200);
      const na = $$('#evtVd .vt').find(c => /기준 없음/.test(c.querySelector('i').textContent));
      const n = +na.dataset.vdrow.split(':')[2]; o.f0 = $('#vdTable') ? $('#vdTable').dataset.f : null;
      na.click(); await wait(300);
      const tr = $$('#vdTable tr.vdr')[n];
      o.click = [curTab, $('#vdTable').dataset.f, getComputedStyle(tr).display !== 'none', tr.classList.contains('vdflash'), tr.children[1].textContent === V[n].item];
      // 키보드 (Enter)
      showTab('evt'); renderEvt(); await wait(200); const k = $$('#evtVd .vt')[0]; k.focus();
      k.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(200); o.key = curTab;
      return o;
    });
    is('이륙 #1: 카드 = 판정 표의 이 이륙 항목 전부 (기준 없음 포함) · 확인할 것부터 · 누를 수 있음', [r.to.n === r.to.want, r.to.items, r.to.sorted, r.to.naCard === r.to.na, r.to.na > 0, r.to.go], [true, true, true, true, true, true]);
    is('착륙 #1: 카드 = 판정 표 항목 · 순서 · 기준 없음 카드 수', [r.ld.n === r.ld.want, r.ld.items, r.ld.sorted, r.ld.naCard === r.ld.na], [true, true, true, true]);
    is('기준 없음 카드 누름 → 개요 판정 표 · 처음 보기(판정 있음)가 전체로 바뀌어 그 줄이 보이고 반짝 · 같은 항목', [r.f0, ...r.click], ['judged', 'ov', 'all', true, true, true]);
    is('카드에서 Enter → 개요', r.key, 'ov');
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
