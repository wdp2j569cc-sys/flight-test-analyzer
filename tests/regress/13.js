'use strict';
/* 회귀 사례 13 (v0.68 tests/run.js 에서 사례별로 떼어 냄. v0.78: GPS_Num_Sat → GNSS 위성 수). 실행기: tests/run.js */
module.exports = {
  id: '13', title: "13 열 이름 판단: 영문 계측 약어 (헷갈리는 열 포함)",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    const IDENT = [
      { file: 'fti_en.csv', cols: [
        ['Time (UTC)', '12:00:00.00'], ['IRIG_TIME', '331:12:00:00.000'], ['GPS_Lat_deg', '37.51'], ['GPS_Long_deg', '127.02'], ['GPS_Alt_WGS84_ft', '520.0'], ['GPS_GndSpd_kt', '0.2'],
        ['PressAlt_ft', '480'], ['RadarAlt_ft', '1.2'], ['KCAS', '0'], ['KTAS', '0'], ['Mach', '0.00'], ['AOA_deg', '2.1'], ['AOS_deg', '-0.3'], ['Pitch_Att_deg', '1.5'],
        ['Roll_Att_deg', '0.2'], ['Mag_Heading_deg', '312.0'], ['Pitch_Rate_dps', '0.01'], ['Vert_Speed_fpm', '0'], ['Nz_g', '1.00'], ['Ny_g', '0.01'], ['OAT_degC', '12.5'],
        ['GPS_Num_Sat', '9'], ['WOW_NLG', '1'], ['WOW_LMG', '1'], ['WOW_RMG', '1'], ['Brake_Release', '0'], ['FCS_Mode', '3'], ['Eng1_N1_pct', '62.0'], ['Eng1_Torque', '35.2'],
        ['TLA_deg', '20'], ['Elevator_Pos_deg', '-1.2'], ['Aileron_Pos_deg', '0.1'], ['Rudder_Pos_deg', '0.0'], ['Pitch_Stick_Cmd', '0.0'], ['Hdg_Bug_deg', '310'], ['Alt_Sel_ft', '5000']],
        expect: { lat: 'GPS_Lat_deg', lon: 'GPS_Long_deg', alt_wgs: 'GPS_Alt_WGS84_ft', gs: 'GPS_GndSpd_kt', alt_msl: 'PressAlt_ft', radalt: 'RadarAlt_ft', cas: 'KCAS', tas: 'KTAS', mach: 'Mach',
          aoa: 'AOA_deg', aos: 'AOS_deg', pitch: 'Pitch_Att_deg', roll: 'Roll_Att_deg', hdg: 'Mag_Heading_deg', vs: 'Vert_Speed_fpm', nz: 'Nz_g', oat: 'OAT_degC', wow_n: 'WOW_NLG',
          wow_l: 'WOW_LMG', wow_r: 'WOW_RMG', brake: 'Brake_Release', mode: 'FCS_Mode', rpm: 'Eng1_N1_pct', trq: 'Eng1_Torque', thr: 'TLA_deg', elev: 'Elevator_Pos_deg',
          ail: 'Aileron_Pos_deg', rud: 'Rudder_Pos_deg', nsat: 'GPS_Num_Sat', eas: '', cmd_hdg: 'Hdg_Bug_deg', cmd_alt: 'Alt_Sel_ft' },   // v0.78: GNSS 위성 수. 0.93.0: 선택 방위(bug) · 선택 고도 = 명령
        units: { alt_wgs: 'ft', gs: 'kt', alt_msl: 'ft', radalt: 'ft', cas: 'kt', tas: 'kt', vs: 'ft/min', oat: '°C', aoa: 'deg' } },
      { file: 'fti_ko.csv', cols: [
        ['시간', '12:00:00.00'], ['GPS시각', '43200.0'], ['위도', '37.51'], ['경도', '127.02'], ['기압고도(m)', '150'], ['레이더고도(m)', '0.4'], ['대기속도(km/h)', '0'],
        ['지상속도(km/h)', '0'], ['받음각(도)', '2.0'], ['옆미끄럼각(도)', '0.1'], ['피치각', '1.0'], ['롤각', '0.0'], ['기수방위', '31'], ['수직가속도(g)', '1.0'], ['외기온도(℃)', '15'],
        ['전륜WOW', '1'], ['좌주륜WOW', '1'], ['우주륜WOW', '1'], ['브레이크해제', '0'], ['비행조종방식', '1']],
        expect: { time2: 'GPS시각', lat: '위도', lon: '경도', alt_msl: '기압고도(m)', radalt: '레이더고도(m)', eas: '대기속도(km/h)', gs: '지상속도(km/h)', aoa: '받음각(도)', aos: '옆미끄럼각(도)',
          pitch: '피치각', roll: '롤각', hdg: '기수방위', nz: '수직가속도(g)', oat: '외기온도(℃)', wow_n: '전륜WOW', wow_l: '좌주륜WOW', wow_r: '우주륜WOW', brake: '브레이크해제', mode: '비행조종방식' },
        units: { alt_msl: 'm', eas: 'km/h', aoa: 'deg' } },
    ];
    for (const T of IDENT) {
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL);
      const text = T.cols.map(c => c[0]).join(',') + '\n' + [0, 1, 2].map(() => T.cols.map(c => c[1]).join(',')).join('\n') + '\n';
      const got = await page.evaluate(async ({ name, text }) => {
        await addFile(name, new Blob([text])); filesChanged();
        return { map: Object.fromEntries(FIELDS.map(fd => [fd.key, unref(S.map[fd.key])?.h || ''])), units: S.umap, conf: Object.fromEntries(Object.entries(S.guess).map(([k, g]) => [k, g.conf])) };
      }, { name: T.file, text });
      is(`${T.file}: JS 오류 없음`, errs, []);
      for (const [k, h] of Object.entries(T.expect)) is(`${T.file}: ${k} → ${h || '(없음)'}`, got.map[k], h);
      for (const [k, u] of Object.entries(T.units)) is(`${T.file}: ${k} 단위`, got.units[k], u);
      const wrong = Object.entries(got.map).filter(([k, h]) => h && T.expect[k] === undefined).map(([k, h]) => `${k}=${h}`);
      is(`${T.file}: 기대 밖 지정 없음`, wrong, []);
      await page.close();
    }

    Object.assign(T.shared, { IDENT });
  },
};
