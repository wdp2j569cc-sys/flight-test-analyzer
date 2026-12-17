'use strict';
/* 회귀 사례 64 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '64', title: "64 v0.44.3: 코드 검토로 고친 것 — 분해능 저장 유지 · 프로필 · 열거값 표 머리줄 · 구분자 · 메시지마다 다른 분해능 · 자편각 0 · 풍속 단위 왕복 · 사전 지우기",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const csv = 'ALT,RALT_CNT,' + makeFlight().head + '\n' + makeFlight().rows.map(([, row]) => '400,400,' + row).join('\n') + '\n';
      const r = await pg.evaluate(async ([A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
        S.files = []; await loadFiles([new File([A], 'k.csv')]); S.cfg.runways = RW; cfgToUI();
        S.map.radalt = ref(0, 'RALT_CNT'); S.map.alt_msl = ref(0, 'ALT'); renderMapping();
        // 1. 분석(열 지정 다시 저장) 뒤에도 분해능이 저장값에 남음 → 다시 열어도 그대로
        resTab().RALT_CNT = 0.25; saveRes(); readMapping();
        o.keep = [loadLS('fta.mapping', {}).res, (S.res = null, resTab().RALT_CNT)];
        o.prof = !!(currentProfile('x').mapping || {}).res && currentProfile('x').mapping.res.RALT_CNT;
        // 2. 프로필 적용 → 그 프로필의 분해능
        await applyProfile({ mapping: { res: { RALT_CNT: 0.5 } } }); o.apply = resTab().RALT_CNT;
        // 3. 열거값 표: 자료 줄('No')을 머리줄로 잡지 않음 · 제목 줄은 건너뜀
        o.head = [icdHeaderRow([['Enum Group', 'Value', 'Description'], ['BOOL', '0', 'No'], ['BOOL', '1', 'Yes']]),
          icdHeaderRow([['ICD title'], ['Field Name', 'Units', 'Resolution'], ['ALT', 'm', '0.25']])];
        // 4. 세미콜론 구분 + 소수점 쉼표 + 설명 안 쉼표
        const L = ['Field Name;Description;Units;Resolution;Min;Max', 'ALT;Altitude, baro;m;0,25;-1000,0;50000,0', 'SPD;Speed, cas;km/h;0,5;0,0;900,0', 'HDG;Heading, true;deg;0,01;0,0;360,0'];
        o.delim = icdDelim(L);
        await icdOpen([new File([L.join('\n') + '\n'], 'semi.csv')]); o.semi = [ICD.tables[0].roles.name, ICD.tables[0].roles.k, icdResOf('ALT')];
        // 5. 같은 이름이 메시지마다 다른 분해능 (1 · 0.25) → 하나로 정하지 않음, 줄에 고르는 단추 · 모두 불러오기에서 빼고 알림
        ICD.dict = { files: [], tables: [], list: [{ n: 'ALT', m: 'M01', k: 1 }, { n: 'ALT', m: 'M05', k: 0.25 }, { n: 'RALT_CNT', m: 'M02', k: 0.25 }] }; icdIndex();
        Object.keys(resTab()).forEach(h => { resTab()[h] = undefined; }); S.res = {}; renderMapping();
        const bs = $$('[data-resicd="alt_msl"]');
        o.conf = [isNaN(icdResOf('ALT')), icdResAll('ALT').length, bs.map(b => b.textContent), /메시지마다 다름/.test($('#mapTable').innerText)];
        $('#btnResIcd').click(); o.bulk = [resTab().ALT, resTab().RALT_CNT, /메시지마다 분해능이 달라 넣지 않은 열 1개/.test(document.body.innerText)];
        $('[data-resicd="alt_msl"]').click(); o.pick = resTab().ALT;
        // 6. 사전 지우기 → 남은 단추를 눌러도 안 들어감
        renderMapping(); const stale = $('[data-resicd="radalt"]') || (() => { const b = document.createElement('button'); b.dataset.resicd = 'radalt'; b.dataset.k = '0.25'; $('#mapTable').appendChild(b); return b; })();
        delete S.res.RALT_CNT; await icdClear(); stale.click(); o.cleared = [ICD.all, resTab().RALT_CNT];
        // 7. 자편각: 예전에 넣은 값도 0
        o.hdg = [cleanCfg({ hdgVar: 8 }).hdgVar, cleanCfg({}).hdgVar];
        // 8. 풍속 단위 왕복: 15 km/h → m/s → km/h = 15
        const sel = $('[data-cfg="windUnit"]'), acc = $('[data-cfg="accXwind"]'); sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true })); acc.value = 15; acc.dispatchEvent(new Event('change', { bubbles: true }));
        sel.value = 'ms'; sel.dispatchEvent(new Event('change', { bubbles: true })); const ms = S.cfg.accXwind;
        sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true })); o.wind = [ms, S.cfg.accXwind];
        o.cap = Object.keys(cleanRes(Object.fromEntries(Array.from({ length: 1200 }, (_, i) => ['C' + i, 0.5])))).length;
        return o; }, [csv, RUNWAYS]);
      is('분석·열 지정 저장 뒤에도 분해능 남음 · 다시 읽어도 0.25 · 프로필에 들어감', [r.keep, r.prof], [[{ RALT_CNT: 0.25 }, 0.25], 0.25]);
      is('프로필 적용 → 프로필의 분해능 0.5', r.apply, 0.5);
      is('머리줄: 열거값 표는 첫 줄 그대로 · 제목 줄은 건너 2째 줄', r.head, [0, 1]);
      is('구분자: 세미콜론 + 소수점 쉼표 + 설명 안 쉼표 → ; · Field Name · Resolution · 0,25 = 0.25', [r.delim, r.semi], [';', ['Field Name', 'Resolution', 0.25]]);
      is('메시지마다 다른 분해능: 하나로 정하지 않음 · 2개 · 줄 단추 0.25 (M05) 만 · 알림', r.conf, [true, 2, ['ICD 0.25 (M05)'], true]);
      is('모두 불러오기: 다른 열은 넣고 (RALT_CNT 0.25) 메시지마다 다른 ALT 는 빼고 알림 · 단추로 고르면 0.25', [r.bulk, r.pick], [[undefined, 0.25, true], 0.25]);
      is('ICD 사전 지우기 → 색인도 지움 · 남은 단추로 안 들어감', r.cleared, [null, undefined]);
      is('자편각: 예전에 넣은 8° 도 0 (진북)', r.hdg, [0, 0]);
      is('풍속 단위 왕복 15 km/h → 4.1667 m/s → 15 km/h', r.wind, [4.1667, 15]);
      is('분해능 저장 5000 열까지', r.cap, 1200);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
