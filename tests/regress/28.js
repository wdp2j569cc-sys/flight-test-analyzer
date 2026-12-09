'use strict';
/* 회귀 사례 28 · 29 · 30 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '28', title: "28 · 29 · 30 CSV · Excel 섞어 쓰기 (28 CSV + Excel · 29 시트 여러 개 · 30 ICD 사전 Excel)",
  needs: ["15"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { path, fs, makeFlight, FIX, sortObj, b64, URL, is, analyze, checkCore, browser, base } = T;
    const { cryptic, wantMap } = T.shared;
    let r;
    // ---- CSV · Excel 섞어 쓰기 ----
    {
      const XD = path.join(FIX, 'excel'), xf = f => [f, { b64: fs.readFileSync(path.join(XD, f)).toString('base64') }];
      const base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
      const FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'];
      const fccCsv = FCC.join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).filter(c => FCC.slice(1).some(n => c[ix(n)] !== '')).map(c => FCC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
      T.cur('28 CSV + Excel(.xlsx·.xls) 섞어 열기 (FCC = CSV, GPS = xlsx, WOW = xls, 시간 = Excel 시각 서식)');
      r = await analyze(browser, [['fcc.csv', fccCsv], xf('flight_gps.xlsx'), xf('flight_wow.xls')], { open: true });
      checkCore(r);
      is('파일 3개 (CSV·xlsx·xls)', [r.fileNames, r.fileSrc], [['fcc.csv', 'flight_gps.xlsx', 'flight_wow.xls'], [null, 'xlsx', 'xls']]);
      is('분석 기록에 원본 Excel', r.record.files.map(f => f.source ? `${f.source.file}|${f.source.kind}` : '-'), ['-', 'flight_gps.xlsx|xlsx', 'flight_wow.xls|xls']);

      T.cur('29 시트 여러 개(FCC·GPS) 통합 문서 + 이름만 .xls 인 HTML·CSV');
      for (const book of ['flight_book.xlsx', 'flight_book.xls']) {
        const wowCsv = ['TIME', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG'].join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).map(c => ['TIME', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG'].map(n => c[ix(n)]).join(',')).join('\n') + '\n';
        r = await analyze(browser, [xf(book), ['wow.csv', wowCsv]], { open: true });
        checkCore(r);
        is(`${book}: 시트 2개를 파일 2개로`, r.fileNames, [`${book} [FCC]`, `${book} [GPS]`, 'wow.csv']);
      }
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
      const dis = await pg.evaluate(async files => { const out = {}; for (const [n, b] of files) { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n); const parts = await excelToFiles(f); const t = await parts[0].blob.text(); out[n] = [parts.length, parts[0].text ? 'text' : parts[0].kind, t.split('\n')[0], t.split('\n')[3]]; } return out; },
        ['html_table.xls', 'csv_text.xls'].map(f => [f, fs.readFileSync(path.join(XD, f)).toString('base64')]));
      is('HTML 표를 .xls 이름으로', dis['html_table.xls'], [1, 'html', 'TIME,ALT_MSL,EAS_KMH,RAD_ALT,BRAKE_REL,FCS_MODE', '09:00:00.08,150.000,0.000']);
      is('CSV 글을 .xls 이름으로 → 그냥 CSV', dis['csv_text.xls'].slice(0, 2), [1, 'text']);
      // Excel 날짜·시각 수 → 글
      const dt = await pg.evaluate(() => [xlDateText(0.375 + 0.02 / 86400, 'time', false), xlDateText(45000.5, 'datetime', false), xlDateText(45000, 'date', false), xlDateText(1.5, 'elapsed', false),
        xlDateText(0.999999999, 'time', false), xlDateText(43000.25, 'datetime', true), xlFmtKind('hh:mm:ss.00'), xlFmtKind('yyyy-mm-dd hh:mm'), xlFmtKind('0.00'), xlFmtKind('[h]:mm:ss'), xlFmtKind('"m"0.0'), xlFmtKind('General')]);
      is('Excel 날짜·시각 변환', dt, ['09:00:00.02', '2023-03-15 12:00:00', '2023-03-15', '129600', '23:59:59.9999', '2021-09-23 06:00:00', 'time', 'datetime', null, 'elapsed', null, null]);
      is('JS 오류 없음 (Excel 변환)', pe, []); await pg.close();

      T.cur('30 ICD 사전을 Excel(.xlsx·.xls, 표 = 시트)로');
      for (const f of ['icd_tables.xlsx', 'icd_tables.xls']) {
        r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(XD, f))] });
        is(`${f}: 표 쓰임 (파라미터·열거값)`, r.icd && r.icd.tables, ['TB_PARAMETER:param', 'TB_ENUM:enum']);
        is(`${f}: 파라미터 3012개`, r.icd && r.icd.n, 3012);
        is(`${f}: 열 11개 모두 판단`, sortObj(r.map), sortObj(wantMap));
        is(`${f}: 조종방식 이름(열거값)`, r.modeNames && r.modeNames[2], '자동이륙');
      }
    }

  },
};
