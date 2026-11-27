'use strict';
/* 가짜 ESICD (Access ICD) 표 만들기 — 회귀 시험용.
 *   node tests/icd_fixture.js <출력 폴더> [채움 파라미터 수]
 * 표마다 TSV 하나(1행 = 열이름:형, T 글자 · M 긴 글 · L 정수 · D 실수)를 쓰고,
 * Jackcess(Java)로 .accdb 를 만든다(tests/fixtures/esicd_sample.accdb 는 이렇게 만든 것).
 * 시험 CSV 의 열 이름(ICD_RENAME)은 이름만으로는 무엇인지 알 수 없게 지었고, ICD 설명·단위·열거값으로 알아내야 한다. */
const fs = require('fs'), path = require('path');

const ICD_RENAME = { GPS_LAT: 'NV_P1', GPS_LON: 'NV_P2', GPS_GS_KT: 'NV_VG', ALT_MSL_FT: 'AD_HB', EAS_KMH: 'AD_VE', RAD_ALT: 'RA_HT',
  WOW_NLG: 'LG_S1', WOW_LMG: 'LG_S2', WOW_RMG: 'LG_S3', BRAKE_REL: 'BK_RL', FCS_MODE: 'FC_MD' };
const ICD_MODES = { 1: '지상대기', 2: '자동이륙', 3: '상승', 4: '강하·접근', 5: '자동착륙', 6: '경로점비행', 7: '선회대기', 8: '복행', 9: '비상귀환' };
// [ID, 메시지, 약어, 설명, 형, LSB, 오프셋, 단위, 최소, 최대, 열거 그룹]
const KEY_PARAMS = [
  ['P-0101', 'M01', 'NV_P1', '항법 위도 (INS/GPS 혼합)', 'S32', 1e-7, 0, 'deg', -90, 90, ''],
  ['P-0102', 'M01', 'NV_P2', '항법 경도 (INS/GPS 혼합)', 'S32', 1e-7, 0, 'deg', -180, 180, ''],
  ['P-0105', 'M01', 'NV_VG', '대지 속도 Ground Speed', 'U16', 0.01, 0, 'kt', 0, 300, ''],
  ['P-0201', 'M02', 'AD_HB', '기압 고도', 'S16', 1, 0, 'ft', -1000, 30000, ''],
  ['P-0202', 'M02', 'AD_VE', '등가 대기속도 EAS', 'U16', 0.1, 0, 'km/h', 0, 120, ''],        // 일부러 좁게: 범위 밖 점검 시험
  ['P-0301', 'M03', 'RA_HT', '전파 고도계 높이', 'U16', 0.1, 0, 'm', 0, 1500, ''],
  ['P-0401', 'M04', 'LG_S1', '전륜 WOW (지상=1)', 'BIT', 1, 0, '', 0, 1, 'WOW'],
  ['P-0402', 'M04', 'LG_S2', '좌 주륜 WOW (지상=1)', 'BIT', 1, 0, '', 0, 1, 'WOW'],
  ['P-0403', 'M04', 'LG_S3', '우 주륜 WOW (지상=1)', 'BIT', 1, 0, '', 0, 1, 'WOW'],
  ['P-0410', 'M04', 'BK_RL', '브레이크 해제 신호', 'BIT', 1, 0, '', 0, 1, 'BRK'],
  ['P-0501', 'M05', 'FC_MD', '비행조종방식', 'U8', 1, 0, '', 1, 9, 'FCMODE'],
  ['P-0502', 'M05', 'FC_AA', '받음각 (AOA)', 'S16', 0.01, 0, 'deg', -20, 40, ''],
];
function tsv(head, rows) { return head.join('\t') + '\n' + rows.map(r => r.map(x => x === null || x === undefined ? '' : String(x)).join('\t')).join('\n') + '\n'; }
function write(dir, nFill = 3000) {
  fs.mkdirSync(dir, { recursive: true });
  const sys = ['NAV', 'ADC', 'RALT', 'LG', 'FCC', 'ENG', 'EO', 'DL', 'PWR', 'HYD'];
  fs.writeFileSync(path.join(dir, 'TB_REVISION.tsv'), tsv(['REV:T', 'REV_DATE:T', 'NOTE:M'], [['A', '2025-03-01', '최초'], ['B', '2026-02-10', '시험용 가짜 ICD']]));
  fs.writeFileSync(path.join(dir, 'TB_MESSAGE.tsv'), tsv(['MSG_ID:T', 'MSG_NAME:T', 'SYSTEM:T', 'RATE_HZ:D'],
    sys.map((s, i) => [`M${String(i + 1).padStart(2, '0')}`, `${s} STATUS`, s, [10, 25, 10, 50, 5, 20, 10, 1, 2, 2][i]])));
  const rows = KEY_PARAMS.map(p => p.slice());
  for (let i = 0; i < nFill; i++) {                   // 채움 파라미터 (실제 ICD 크기 흉내)
    const s = sys[i % sys.length], k = String(i).padStart(5, '0');
    rows.push([`Q-${k}`, `M${String((i % sys.length) + 1).padStart(2, '0')}`, `${s}_X${k}`, `${s} 예비 파라미터 ${k}`, i % 3 ? 'U16' : 'S32', i % 7 ? 0.01 : 1, 0, ['', 'V', 'A', 'degC', '%'][i % 5], 0, 100, i % 50 === 0 ? 'ONOFF' : '']);
  }
  fs.writeFileSync(path.join(dir, 'TB_PARAMETER.tsv'), tsv(['PARAM_ID:T', 'MSG_ID:T', 'MNEMONIC:T', 'DESCRIPTION:M', 'DATA_TYPE:T', 'LSB:D', 'OFFSET:D', 'UNIT:T', 'MIN_VAL:D', 'MAX_VAL:D', 'ENUM_GRP:T'], rows));
  const en = [];
  for (const [v, n] of Object.entries(ICD_MODES)) en.push(['FCMODE', +v, n]);
  en.push(['WOW', 0, '공중'], ['WOW', 1, '지상'], ['BRK', 0, '제동'], ['BRK', 1, '해제'], ['ONOFF', 0, 'OFF'], ['ONOFF', 1, 'ON']);
  fs.writeFileSync(path.join(dir, 'TB_ENUM.tsv'), tsv(['ENUM_GRP:T', 'RAW_VALUE:L', 'ENUM_TEXT:T'], en));
}
module.exports = { ICD_RENAME, ICD_MODES, KEY_PARAMS, write };
if (require.main === module) write(process.argv[2], +(process.argv[3] || 3000));
