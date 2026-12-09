'use strict';
/* 회귀 사례 62 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '62', title: "62 v0.44: 열 분해능 — 직접 입력 · ICD 사전에서 같은 이름 불러오기 · 원시 카운트 × 분해능 · 기억 · 기록",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      // RALT_CNT = 레이더 고도 원시 카운트 (m / 0.25), ALT_X = 고도 공학값 그대로(소수)
      const base = makeFlight();
      const csv = 'RALT_CNT,ALT_X,' + base.head + '\n' + base.rows.map(([t, row]) => {
        const h = t < 80 ? 0 : t < 400 ? Math.min(100, (t - 80) * 2) : 0; return Math.round(h / 0.25) + ',' + (h + 0.37).toFixed(2) + ',' + row; }).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
        const chg = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        S.files = []; await loadFiles([new File([A], 'res.csv')]); S.cfg.runways = RW; cfgToUI();
        S.map.radalt = ref(0, 'RALT_CNT'); S.umap.radalt = 'm'; renderMapping(); await runAnalysis();
        const at = t => +sigAt('radalt', S.t0 + t).toFixed(2);
        o.raw = [at(130), $$('[data-res="radalt"]').length, $('[data-res="radalt"]').value, !!$('[data-resicd]')];
        // 직접 입력 0.25
        chg('[data-res="radalt"]', '0.25');
        o.typed = [resTab().RALT_CNT, loadLS('fta.mapping', {}).res, /표본 .*→/.test($('#mapTable').innerText), /RALT_CNT ×0\.25/.test($('#resList').innerText)];
        await runAnalysis(); o.scaled = [at(130), S.sig.radalt.col.includes('분해능×0.25'), analysisRecord().columnRes];
        // 소수가 있는 열에 넣으면 알림
        S.map.alt_msl = ref(0, 'ALT_X'); renderMapping(); chg('[data-res="alt_msl"]', '2');
        o.frac = /소수가 있음/.test($('#mapTable').innerText);
        chg('[data-res="alt_msl"]', ''); o.cleared = resTab().ALT_X === undefined;
        // 1 은 적용 안 함
        chg('[data-res="radalt"]', '1'); o.one = resTab().RALT_CNT === undefined;
        // ICD 사전: 이름이 같은 항목 (괄호 단위 달라도), 비슷한 이름은 안 씀
        ICD.dict = { files: [], list: [{ n: 'RALT_CNT', id: 'R1', d: 'Radar altitude', u: 'm', k: 0.25 }, { n: 'ALT', id: 'A9', d: 'alt', u: 'm', k: 0.5 }, { n: 'GS_MS', id: 'G1', d: 'gs', u: 'm/s', k: 1 }] }; icdIndex(); renderMapping();
        const b0 = $('[data-resicd="radalt"]');
        o.btn = [b0 && b0.textContent, icdResOf('RALT_CNT (m)'), isNaN(icdResOf('FCC.RALT_CNT')), isNaN(icdResOf('GS_MS'))];
        b0.click(); o.one2 = [resTab().RALT_CNT, !$('[data-resicd="radalt"]')];
        chg('[data-res="radalt"]', ''); $('#btnResIcd').click(); o.bulk = [resTab().RALT_CNT, resTab().ALT_X === undefined, /분해능 1개 열/.test(document.body.innerText)];
        // 기억: 다음 파일 (S.res 비우고 저장값에서)
        S.res = null; o.mem = resTab().RALT_CNT;
        // 모두 지우기
        renderMapping(); $('#btnResClr').click(); o.clr = [Object.keys(resTab()).length, $('#resList').innerText];
        o.clean = Object.keys(cleanRes({ a: 0.25, b: 0, c: 'x', d: 1e12, e: -2 }));
        ICD.dict = null; ICD.idx = null;
        return o; }, [csv, RUNWAYS]);
      is('분해능 비움 → 원시 카운트 그대로 (130 s 100 m → 400) · 칸 있음 · ICD 단추 없음', r.raw, [400, 1, '', false]);
      is('직접 입력 0.25 → 열 이름별 저장 · 표본 범위 알림 · 적용 목록', r.typed, [0.25, { RALT_CNT: 0.25 }, true, true]);
      is('분석: 400 × 0.25 = 100 m · 신호 열 이름에 분해능 표시 · 분석 기록 columnRes', r.scaled, [100, true, { RALT_CNT: 0.25 }]);
      is('소수가 있는 열(이미 공학값)에 넣으면 알림', r.frac, true);
      is('비우면 지움 · 1 은 넣지 않음', [r.cleared, r.one], [true, true]);
      is('ICD 단추: 같은 이름 항목의 0.25 · 괄호 단위만 다른 이름도 같음 · "FCC.RALT_CNT" 처럼 조각만 맞는 것과 분해능 1 은 안 씀', r.btn, ['ICD 0.25', 0.25, true, true]);
      is('ICD 단추 누르면 0.25 들어가고 단추 사라짐', r.one2, [0.25, true]);
      is('ICD 사전에서 모두 불러오기: 같은 이름만 (ALT_X ≠ ALT) · 알림', r.bulk, [0.25, true, true]);
      is('다음 파일에도 기억 (fta.mapping.res)', r.mem, 0.25);
      is('모두 지우기', r.clr, [0, '']);
      is('저장값 정리: 0 · 글자 · 너무 큰 값 빼기, 음수 배율은 허용', r.clean, ['a', 'e']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
