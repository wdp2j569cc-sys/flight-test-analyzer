'use strict';
/* 회귀 사례 63 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '63', title: "63 v0.44.2: ESICD \"Field Name\" · \"Resolution\" — 제목 줄 · 같은 이름 여러 메시지 · 모든 CSV 열 · 그래프 값 · 이중 계통 #2",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      // ESICD 식 표: 맨 위 제목 줄, 열 = Msg / Word / Field Name / Description / Units / Resolution / Min / Max
      const icd = ['ESICD Rev A - Radar altimeter,,,,,,,',
        'Msg,Word,Field Name,Description,Units,Resolution,Min,Max',
        'M01,1,RALT_CNT,Radar altitude,m,,0,1500',            // 같은 이름 첫 줄은 분해능 빈칸
        'M02,3,RALT_CNT,Radar altitude,m,0.25,0,1500',
        'M02,4,RALT2_CNT,Radar altitude #2,m,0.5,0,1500',
        'M03,1,TEMP_X,Temp,degC,1,-60,80',
        'M03,2,AUX_CNT,Aux,-,2^-2,,'].join('\n') + '\n';
      const base = makeFlight();
      const csv = 'RALT_CNT,RALT2_CNT,AUX_CNT,TEMP_X,' + base.head + '\n' + base.rows.map(([t, row]) => {
        const h = t < 80 ? 0 : t < 400 ? Math.min(100, (t - 80) * 2) : 0;
        return [Math.round(h / 0.25), Math.round(h / 0.5), 40, 15].join(',') + ',' + row; }).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([I, A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
        await icdOpen([new File([I], 'esicd.csv')]);
        const t = ICD.tables[0];
        o.tab = [t.headRow, t.use, t.roles.name, t.roles.k, t.roles.desc, t.roles.unit, ICD.dict.list.length, ICD.dict.ver];
        o.res = ['RALT_CNT', 'ralt_cnt', 'RALT_CNT (m)', 'RALT2_CNT', 'AUX_CNT', 'TEMP_X', 'NOPE'].map(h => { const k = icdResOf(h); return isFinite(k) ? k : null; });
        S.files = []; await loadFiles([new File([A], 'flt.csv')]); S.cfg.runways = RW; cfgToUI();
        S.map.radalt = ref(0, 'RALT_CNT'); S.umap.radalt = 'm'; renderMapping();
        o.btn = $('[data-resicd="radalt"]') ? $('[data-resicd="radalt"]').textContent : null;
        $('#btnResIcd').click();   // 열 지정 안 한 열(RALT2_CNT · AUX_CNT)도
        o.bulk = [resTab().RALT_CNT, resTab().RALT2_CNT, resTab().AUX_CNT, resTab().TEMP_X, /ICD 이름 열: Field Name, 분해능 열: Resolution/.test(document.body.innerText)];
        S.extras = [ref(0, 'AUX_CNT')]; renderMapping(); await runAnalysis();
        const at = (k, s) => +sigAt(k, S.t0 + s).toFixed(2);
        o.val = [at('radalt', 130), at('x:' + ref(0, 'AUX_CNT'), 130)];
        // 그래프에 쓰는 값 = 분해능을 곱한 값
        showTab('ts'); await sleep(300);
        const d = $('#tsPlot') && $('#tsPlot').data ? $('#tsPlot').data.find(x => /레이더/.test(x.name || '')) : null;
        o.plot = d ? Math.max(...Array.from(d.y).filter(isFinite)) : null;
        // 이중 계통: #2 열은 그 열의 분해능 (0.5)
        o.c2 = S.sig['c2:radalt'] ? at('c2:radalt', 130) : 'none';
        ICD.dict = null; ICD.idx = null; ICD.all = null; ICD.tables = [];
        return o; }, [icd, csv, RUNWAYS]);
      is('ESICD 표: 제목 줄 건너 2째 줄이 머리줄 · 파라미터 표 · 이름 = Field Name · 분해능 = Resolution · 설명 · 단위 · 5항목 · 사전 ver 2', r.tab,
        [2, 'param', 'Field Name', 'Resolution', 'Description', 'Units', 5, 2]);
      is('분해능 찾기: 같은 이름 둘이면 분해능 있는 것 0.25 · 대소문자·괄호 단위 무시 · #2 0.5 · 2^-2 = 0.25 · 1 과 없는 이름은 없음', r.res, [0.25, 0.25, 0.25, 0.5, 0.25, null, null]);
      is('줄 단추 ICD 0.25', r.btn, 'ICD 0.25');
      is('모두 불러오기: 열 지정 안 한 열까지 · 1 은 안 넣음 · 알림에 ICD 이름 열·분해능 열', r.bulk, [0.25, 0.5, 0.25, undefined, true]);
      is('계산 값 = CSV 값 × 분해능: 레이더 400 × 0.25 = 100 m · 추가 열 40 × 0.25 = 10', r.val, [100, 10]);
      is('그래프 값도 곱한 값 (레이더 최대 100)', r.plot, 100);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
