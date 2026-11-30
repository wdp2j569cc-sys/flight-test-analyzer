'use strict';
/* Excel 시험 자료 만들기 (한 번 만들어 tests/fixtures/excel/ 에 넣어 둠 — CI 에는 LibreOffice 가 없어서)
 *   node tests/excel_fixture.js
 * 필요: python3 + openpyxl (xlsx 쓰기), LibreOffice soffice (xlsx → xls(Excel 97) 바꾸기 — Excel 과 다른 독립 구현이 만든 진짜 BIFF8 파일)
 * 가상 비행(cases.js makeFlight)을 세 갈래로 나눔:
 *   FCC  : TIME, ALT_MSL, EAS_KMH, RAD_ALT, BRAKE_REL, FCS_MODE  → 시험에서 CSV 로 만듦
 *   GPS  : GPS_TIME, GPS_LAT, GPS_LON, GPS_GS_KMH                  → flight_gps.xlsx (시간 = Excel 시각 서식 hh:mm:ss.00)
 *   WOW  : TIME, WOW_NLG, WOW_LMG, WOW_RMG                          → flight_wow.xls  (시간 = Excel 시각 서식)
 *   flight_book.xlsx / .xls : 시트 FCC·GPS 두 개
 *   icd_tables.xlsx / .xls  : 가짜 ESICD 표 TB_PARAMETER(3012행, 한글 설명)·TB_ENUM
 *   html_table.xls (HTML 표를 .xls 이름으로), csv_text.xls (CSV 글을 .xls 이름으로) */
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const { makeFlight } = require('./cases');
const OUT = path.join(__dirname, 'fixtures', 'excel'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-xl-'));
const F = makeFlight(), H = F.H, ix = n => H.indexOf(n);
const part = cols => { const rows = []; for (const [, r] of F.rows) { const c = r.split(','); const t = c[ix(cols[0])]; if (!t || cols.slice(1).every(n => c[ix(n)] === '')) continue; rows.push(cols.map(n => c[ix(n)])); } return rows; };
const FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'], GPS = ['GPS_TIME', 'GPS_LAT', 'GPS_LON', 'GPS_GS_KMH'], WOW = ['TIME', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG'];
const spec = {
  'flight_gps.xlsx': [{ name: 'GPS', head: GPS, rows: part(GPS) }],
  'flight_wow.xlsx': [{ name: 'WOW', head: WOW, rows: part(WOW) }],
  'flight_book.xlsx': [{ name: 'FCC', head: FCC, rows: part(FCC) }, { name: 'GPS', head: GPS, rows: part(GPS) }],
};
const { write } = require('./icd_fixture'); const icdDir = path.join(TMP, 'icd'); write(icdDir, 3000);
const tsv = f => { const L = fs.readFileSync(path.join(icdDir, f), 'utf8').trim().split('\n').map(l => l.split('\t')); return { head: L[0].map(h => h.split(':')[0]), types: L[0].map(h => h.split(':')[1]), rows: L.slice(1) }; };
const P = tsv('TB_PARAMETER.tsv'), E = tsv('TB_ENUM.tsv');
spec['icd_tables.xlsx'] = [{ name: 'TB_PARAMETER', head: P.head, types: P.types, rows: P.rows }, { name: 'TB_ENUM', head: E.head, types: E.types, rows: E.rows }];
fs.writeFileSync(path.join(TMP, 'spec.json'), JSON.stringify(spec));
fs.writeFileSync(path.join(TMP, 'mk.py'), `
import json, sys, datetime, openpyxl
spec = json.load(open(sys.argv[1], encoding='utf-8'))
def tval(s):
    h, m, x = s.split(':'); sec = float(x); us = round((sec - int(sec)) * 1e6)
    return datetime.time(int(h), int(m), int(sec), us)
for fn, sheets in spec.items():
    wb = openpyxl.Workbook(); wb.remove(wb.active)
    for sh in sheets:
        ws = wb.create_sheet(sh['name']); ws.append(sh['head']); types = sh.get('types')
        for r in sh['rows']:
            row = []
            for j, v in enumerate(r):
                if v == '': row.append(None)
                elif ':' in v and sh['head'][j].endswith('TIME'): row.append(tval(v))
                elif types and types[j] in ('T', 'M'): row.append(v)
                else:
                    try: row.append(float(v) if any(ch in v for ch in '.eE') else int(v))
                    except ValueError: row.append(v)
            ws.append(row)
        for j, h in enumerate(sh['head']):
            if h.endswith('TIME'):
                for c in ws.iter_cols(min_col=j + 1, max_col=j + 1, min_row=2):
                    for cell in c: cell.number_format = 'hh:mm:ss.00'
    wb.save(sys.argv[2] + '/' + fn)
`);
execFileSync('python3', [path.join(TMP, 'mk.py'), path.join(TMP, 'spec.json'), OUT]);
// xlsx → xls (Excel 97-2003, BIFF8) — LibreOffice
for (const f of ['flight_wow.xlsx', 'flight_book.xlsx', 'icd_tables.xlsx']) {
  execFileSync('soffice', ['--headless', '--convert-to', 'xls:MS Excel 97', '--outdir', OUT, path.join(OUT, f)], { stdio: 'ignore', env: Object.assign({}, process.env, { HOME: TMP }) });
}
fs.unlinkSync(path.join(OUT, 'flight_wow.xlsx'));                     // WOW 는 xls 로만
// 이름만 .xls 인 HTML 표 · CSV 글 (FCC 앞 2000행)
const fr = part(FCC).slice(0, 2000);
fs.writeFileSync(path.join(OUT, 'html_table.xls'), `<html><head><meta charset="utf-8"></head><body><table><tr>${FCC.map(h => `<th>${h}</th>`).join('')}</tr>${fr.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</table></body></html>`);
fs.writeFileSync(path.join(OUT, 'csv_text.xls'), [FCC.join(','), ...fr.map(r => r.join(','))].join('\r\n') + '\r\n');
for (const f of fs.readdirSync(OUT)) console.log(f, fs.statSync(path.join(OUT, f)).size);
fs.rmSync(TMP, { recursive: true, force: true });
