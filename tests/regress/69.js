'use strict';
/* 회귀 사례 69 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '69', title: "69 v0.51: 분해능 표 CSV 가져오기 · 내보내기 (ESICD 정리표) · 기체 프로필 판 번호",
  async run(T) {
    const { path, fs, makeFlight, X, RUNWAYS, FIX, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), H = base.head.split(','), iRA = H.indexOf('RAD_ALT');
      // 레이더 고도 열을 원시 카운트(÷0.25)로, 열 이름은 'RAD_ALT' 그대로
      const csv = base.head + '\n' + base.rows.map(([, row]) => { const c = row.split(','); c[iRA] = Math.round(+c[iRA] / 0.25); return c.join(','); }).join('\n') + '\n';
      // ESICD 정리표: 제목 줄 + 머리줄(Field Name · Resolution · Units · Offset · Message), 괄호 단위 이름, 분해능 1, 메시지마다 다른 이름, 세미콜론 아님
      const tbl = '﻿ESICD 정리표 (fta_esicd)\n\nMessage,Field Name,Resolution,Units,Offset\nM1,rad_alt (m),0.25,m,0\nM1,EAS,1,km/h,0\nM2,PITCH,0.01,deg,0\nM3,PITCH,0.02,deg,0\nM4,"FUEL, L",0.5,kg,10\nM4,BAD,x,,\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, T, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        S.files = []; await loadFiles([new File([A], 'raw.csv')]); S.cfg.runways = RW; cfgToUI();
        o.btn = [!!$('#btnResImp') && !$('#btnResImp').hidden, !!$('#btnResExp')];
        const P = resTableParse(T);
        o.parse = [P.nameCol, P.kCol, Object.keys(P.map).sort().join('|'), P.conf.join('|'), P.one, P.bad, P.off];
        // 파일 선택으로 가져오기 (실제 단추 경로)
        const dt = new DataTransfer(); dt.items.add(new File([T], 'esicd_res.csv', { type: 'text/csv' })); const inp = $('#resFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
        await new Promise(res => { const w = () => resTab().RAD_ALT ? res() : setTimeout(w, 50); setTimeout(w, 50); });
        o.tab = [resTab()['rad_alt (m)'], resTab().RAD_ALT, resTab().PITCH === undefined, resTab()['FUEL, L'], resTab().EAS === undefined];
        o.ui = $('[data-res="radalt"]') ? +$('[data-res="radalt"]').value : null;
        { const m = $('#msg').textContent; o.msg = /2개 이름/.test(m) && /열 1개에 적용 \(RAD_ALT\)/.test(m) && /달라 넣지 않음 1개 \(PITCH\)/.test(m) && /오프셋/.test(m); }
        await runAnalysis();
        o.val = Math.max(...S.sig.radalt.v) < 2000;         // 원시 카운트 그대로면 4배
        // 내보내기 → 지우고 → 다시 가져오기 = 같음
        const X = resExportCsv(); o.exp = [X.startsWith('﻿Field Name,Resolution'), /"FUEL, L",0\.5/.test(X)];
        const srt = o2 => JSON.stringify(Object.entries(o2).sort()), before = srt(resTab()); S.res = {}; saveRes(); resImport(X); o.round = srt(resTab()) === before;
        o.saved = loadLS('fta.mapping', {}).res.RAD_ALT;
        // 이름 · 분해능 두 열만 (머리줄 없음)
        o.plain = resTableParse('A1,0.5\nB2,2\n').map;
        let err = ''; try { resTableParse('just text\nno numbers\n'); } catch (e) { err = e.message; } o.err = /이름 열과 분해능 열/.test(err);
        // 프로필 판 번호: 저장할 때마다 +1, 분석 기록에 프로필 이름 · 판 · 분해능
        $('#profName').value = '시험기'; $('#profSave').click(); $('#profName').value = '시험기'; $('#profSave').click();
        const pf = profiles()['시험기']; o.rev = [pf.rev, pf.mapping.res.RAD_ALT, /판 2/.test($('#profInfo').textContent)];
        const R = analysisRecord(); o.rec = [R.profile.name, R.profile.rev, R.profile.mapping.res.RAD_ALT];
        return o; }, [csv, tbl, RUNWAYS]);
      is('열 지정 옵션에 분해능 표 가져오기 · 내보내기 단추', r.btn, [true, true]);
      is('ESICD 정리표 읽기: 제목 줄 건너 머리줄 · 이름/분해능 열 · 분해능 1 뺌 · 메시지마다 다른 PITCH 뺌 · 글자 1 · 오프셋 1', r.parse, ['Field Name', 'Resolution', 'FUEL, L|rad_alt (m)', 'PITCH', 1, 1, 1]);
      is('가져오기: ICD 이름 · 대소문자 · 괄호 단위만 다른 파일 열(RAD_ALT)에도 넣음 · PITCH · EAS 안 넣음', r.tab, [0.25, 0.25, true, 0.5, true]);
      is('열 지정 표 분해능 칸 · 알림', [r.ui, r.msg], [0.25, true]);
      is('분석: 원시 카운트 × 0.25', r.val, true);
      is('내보내기 CSV (BOM · 머리줄 · 따옴표) → 다시 가져오면 같음 · 열 지정 저장값에 들어감', [...r.exp, r.round, r.saved], [true, true, true, 0.25]);
      is('머리줄 없는 두 열 표 · 못 읽는 표는 오류', [r.plain, r.err], [{ A1: 0.5, B2: 2 }, true]);
      is('기체 프로필 판 번호: 두 번 저장 → 판 2 · 분해능 포함 · 화면 표시', r.rev, [2, 0.25, true]);
      is('분석 기록: 프로필 이름 · 판 · 분해능', r.rec, ['시험기', 2, 0.25]);
      // v0.51.1: ESICD Access 파일(.accdb) 그대로 가져오기
      const acc = fs.readFileSync(path.join(FIX, 'esicd_sample.accdb')).toString('base64');
      const ra = await pg.evaluate(async b => {
        S.res = {}; saveRes();
        const u8 = Uint8Array.from(atob(b), c => c.charCodeAt(0)), t0 = performance.now();
        const dt = new DataTransfer(); dt.items.add(new File([u8], 'ESICD.accdb')); const inp = $('#resFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
        await new Promise(res => { const w = () => resTab().NV_P1 || /분해능 표 오류/.test($('#msg').textContent) ? res() : setTimeout(w, 50); setTimeout(w, 50); });
        const T = resTab(), m = $('#msg').textContent;
        return [T.NV_P1, T.RA_HT, T.AD_VE, T.LG_S1 === undefined, T.AD_HB === undefined, Object.keys(T).length > 2000, /TB_PARAMETER/.test(m), !ICD.idx, Math.round(performance.now() - t0) < 20000];
      }, acc);
      is('ESICD Access(.accdb) 그대로: 이름 · LSB 표만 읽어 분해능 (1 · BIT 뺌) · 알림에 표 이름 · ICD 사전은 안 만듦', ra, [1e-7, 0.1, 0.1, true, true, true, true, true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
