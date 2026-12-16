'use strict';
/* 회귀 사례 57 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '57', title: "57 v0.39: 중량 = 기준중량 + 연료 좌·중앙·우 + 제빙액 (kg) · 최대이륙중량 · 설계착륙중량 · 중량 보정 자동",
  async run(T) {
    const { path, fs, makeFlight, RUNWAYS, URL, is, contractMissing, browser, base } = T;
    let r;
    {
      // 연료 좌·우 = 100 − 0.01 t, 중앙 50, 제빙액 20 − 0.005 t (kg, 1 Hz). 이륙 시작 60 s → 99.4×2 + 50 + 19.7 = 268.5, 접지 400 s → 96×2 + 50 + 18 = 260
      const base = makeFlight(), FL = t => 100 - 0.01 * t, DI = t => 20 - 0.005 * t;
      const mk = (head, cols) => head + ',' + base.head + '\n' + base.rows.map(([t, r]) => (Math.abs(t - Math.round(t)) < 1e-6 ? cols(t) : cols(t).replace(/[^,]+/g, '')) + ',' + r).join('\n') + '\n';
      const csv = mk('FUEL_L_KG,FUEL_CTR_KG,FUEL_R_KG,DEICE_QTY_KG', t => [FL(t), 50, FL(t), DI(t)].map(x => x.toFixed(3)).join(','));
      const csvKo = mk('좌측연료량,중앙연료량,우측연료량,제빙액량', t => [FL(t), 50, FL(t), DI(t)].map(x => x.toFixed(3)).join(','));
      const csvTot = mk('FUEL_QTY', t => (2 * FL(t) + 50).toFixed(3));
      // 0.90.4: 동체 탱크 (좌 + 우 + 동체 = 총 연료량). 한글 · 영문 열 이름
      const csvFus = mk('좌측 연료탱크 연료량,우측 연료탱크 연료량,동체 연료탱크 연료량', t => [FL(t), FL(t), 50].map(x => x.toFixed(3)).join(','));
      const csvFusE = mk('FUEL_QTY_L,FUEL_QTY_R,FUEL_QTY_FUS', t => [FL(t), FL(t), 50].map(x => x.toFixed(3)).join(','));
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, csvKo, csvTot, csvFus, csvFusE, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        const open = async (txt, nm) => { S.files = []; await loadFiles([new File([txt], nm)]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
        const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
        const row = (ev, re) => verdictRows().find(q => q.ev === ev && re.test(q.item)), st = (ev, re) => { const q = row(ev, re); return q ? [q.val, q.st] : null; };
        await open(csv, 'w.csv');
        o.map = ['fuel_l', 'fuel_c', 'fuel_r', 'deice', 'fuel'].map(k => !S.sig[k] ? null : /합성/.test(S.sig[k].label) ? '합성' : S.sig[k].col.replace(/^.*: /, ''));
        o.nobase = [st('이륙 #1', /이륙 중량/), /기준중량 입력 필요/.test(row('이륙 #1', /이륙 중량/).basis)];
        set('acBaseW', 1000);
        const wt = evWeight(S.ev.TO[0]), wl = evWeight(S.ev.LD[0]);
        o.w = [+wt.w.toFixed(3), +wl.w.toFixed(3), wt.parts.map(x => x.n)];
        o.nolim = [st('이륙 #1', /이륙 중량/), row('착륙 #1', /착륙 중량/).lim];
        set('acMtow', 1300); set('acMlw', 1300); o.ok = [st('이륙 #1', /이륙 중량/), st('착륙 #1', /착륙 중량/)];
        set('acMtow', 1250); set('acMlw', 1255); o.over = [st('이륙 #1', /이륙 중량/), st('착륙 #1', /착륙 중량/), /과중량 착륙/.test(row('착륙 #1', /착륙 중량/).basis)];
        // 중량 보정: 시험 중량 비우면 자료 값, 환산 중량 1300, 지수 2
        S.cfg.corr = Object.assign({}, S.cfg.corr || {}, { wT: '', wS: 1300, nWtTO: 2 }); const c1 = correctEvent(S.ev.TO[0]);
        S.cfg.corr.wT = 1100; const c2 = correctEvent(S.ev.TO[0]); S.cfg.corr.wT = '';
        o.corr = [+c1.kWt.toFixed(6), c1.wTsrc, +c2.kWt.toFixed(6), c2.wTsrc];
        const R = analysisRecord(); o.rec = [R.criteria.aircraft.baseWeight, R.results.takeoffs[0].speeds.weight.w, R.results.landings[0].speeds.weight.parts, R.corr[0].wT];
        o.recJson = JSON.stringify(R);
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(300); const tt = $('#tab-evt').innerText;
        o.card = [/전체 중량[^\n]*1268\.5/.test(tt), /최대이륙중량 대비[^\n]*101\.5 %/.test(tt), /연료 동체[^\n]*50\.0/.test(tt)];
        set('critSet', 'faa'); o.faa = st('이륙 #1', /이륙 중량/); set('critSet', 'usar');
        // 한글 열 이름 · 연료 전체 열만
        await open(csvKo, 'ko.csv'); o.ko = ['fuel_l', 'fuel_c', 'fuel_r', 'deice'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null).concat(+evWeight(S.ev.TO[0]).w.toFixed(3));
        await open(csvTot, 'tot.csv'); { const W = evWeight(S.ev.TO[0]); o.tot = [S.sig.fuel && S.sig.fuel.col.replace(/^.*: /, ''), !!S.sig.fuel_l, W.parts.map(x => x.n), +W.w.toFixed(3)]; }
        for (const [txt, nm] of [[csvFus, 'fus.csv'], [csvFusE, 'fusE.csv']]) { await open(txt, nm); const W = evWeight(S.ev.TO[0]);
          (o.fus = o.fus || []).push([['fuel_l', 'fuel_r', 'fuel_c'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null), W.parts.map(x => x.n), +W.w.toFixed(3)]);
          (o.tot3 = o.tot3 || []).push([!!S.sig.fuel && /총 연료량/.test(S.sig.fuel.label), +sigAt('fuel', S.t0 + 60).toFixed(3), +sigAt('fuel', S.t0 + 400).toFixed(3)]); }
        o.cfg = [cleanCfg({}).acBaseW, cleanCfg({ acBaseW: 'x' }).acBaseW];
        return o; }, [csv, csvKo, csvTot, csvFus, csvFusE, RUNWAYS]);
      is('열 자동 지정: FUEL_L_KG·FUEL_CTR_KG·FUEL_R_KG·DEICE_QTY_KG → 좌·중앙·우·제빙액 (전체 연료 열로는 안 감, 총 연료량은 합성)', r.map, ['FUEL_L_KG', 'FUEL_CTR_KG', 'FUEL_R_KG', 'DEICE_QTY_KG', '합성']);
      is('기준중량 없음 → 이륙 중량 기준 없음 · "기준중량 입력 필요"', r.nobase, [[null, 'na'], true]);
      is('중량: 이륙 시작(60 s) 1000 + 99.4×2 + 50 + 19.7 = 1268.5 · 접지(400 s) 1000 + 96×2 + 50 + 18 = 1260', r.w, [1268.5, 1260, ['연료 좌', '연료 동체', '연료 우', '제빙액']]);
      is('최대이륙중량·설계착륙중량 없음 → 기준 없음 · 입력 필요', r.nolim, [[1268.5, 'na'], '설계착륙중량 입력 필요']);
      is('MTOW·MLW 1300 → 모두 적합', r.ok, [[1268.5, 'ok'], [1260, 'ok']]);
      is('MTOW 1250 → 이륙 중량 부적합 · MLW 1255 → 착륙 중량 주의(과중량 착륙)', r.over, [[1268.5, 'bad'], [1260, 'warn'], true]);
      is('중량 보정: 시험 중량 비우면 자료(1268.5) → (1300/1268.5)² · 직접 입력 1100 → (1300/1100)²', r.corr,
        [+((1300 / 1268.5) ** 2).toFixed(6), '자료 (기준중량 + 임무장비 + 연료 + 제빙액)', +((1300 / 1100) ** 2).toFixed(6), '직접 입력']);
      is('분석 기록: 기준중량 · 이벤트 중량 · 탱크별 값 · 보정 시험 중량', r.rec, [1000, 1268.5, { fuel_l: 96, fuel_c: 50, fuel_r: 96, deice: 18 }, 1268.5]);
      is('이착륙 상세: 전체 중량 1268.5 · 최대이륙중량 대비 101.5 % · 연료 동체 50.0', r.card, [true, true, true]);
      is('FAA 기준 세트에서도 중량 판정은 그대로', r.faa, [1268.5, 'bad']);
      is('한글 열 이름(좌측연료량·중앙연료량·우측연료량·제빙액량) 자동 지정 · 같은 중량', r.ko, ['좌측연료량', '중앙연료량', '우측연료량', '제빙액량', 1268.5]);
      is('동체 탱크: 좌측 + 우측 + 동체 연료탱크 연료량을 모두 더함 (1000 + 99.4×2 + 50 = 1248.8, 한글 · 영문 열 이름)', r.fus, [
        [['좌측 연료탱크 연료량', '우측 연료탱크 연료량', '동체 연료탱크 연료량'], ['연료 좌', '연료 동체', '연료 우'], 1248.8],
        [['FUEL_QTY_L', 'FUEL_QTY_R', 'FUEL_QTY_FUS'], ['연료 좌', '연료 동체', '연료 우'], 1248.8]]);
      is('총 연료량 신호 = 좌 + 우 + 동체 (GS 처럼 합성): 60 s 99.4×2 + 50 = 248.8 · 400 s 96×2 + 50 = 242, 중량에 두 번 더하지 않음', r.tot3, [[true, 248.8, 242], [true, 248.8, 242]]);
      is('탱크별 열이 없고 연료량 전체(FUEL_QTY)만 → 그것으로 (1000 + 248.8)', r.tot, ['FUEL_QTY', false, ['연료 전체'], 1248.8]);
      is('설정 정리: 기준중량 기본 0, 글자 → 0', r.cfg, [0, 0]);
      const tmp = path.join(require('os').tmpdir(), 'fta_wt_rec.json'); fs.writeFileSync(tmp, r.recJson);
      let py = ''; try { py = require('child_process').execFileSync('python3', [path.join(__dirname, '..', '..', 'matlab', 'tests', 'usar_check.py'), tmp], { encoding: 'utf-8' }); } catch (x) { py = String(x.stdout || x.message); }
      is('Python(usar_check.py): 중량 판정 포함 모두 같음', /모두 같음/.test(py) && /중량/.test(py), true);
      is('MATLAB 이 읽는 중량 판정 항목 (fta_contract.json) 모두 있음', contractMissing(JSON.parse(r.recJson), ['weight']), []);
      if (!/모두 같음/.test(py)) console.log(py);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
