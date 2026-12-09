'use strict';
/* 회귀 사례 15 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '15', title: "15 STANAG 이름 형식: 메시지 접두어 / 필드 ID",
  needs: ["13"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { makeFlight, toCsv, ICD_RENAME, URL, is, browser } = T;
    const { IDENT } = T.shared;
    let r;
    const SIDENT = [
      { file: 'stanag_prefix.csv', cols: [
        ['InertialStates.TimeStamp', '1795770000.00'], ['InertialStates.Latitude', '0.6545'], ['InertialStates.Longitude', '2.2165'], ['InertialStates.Altitude', '175.4'], ['InertialStates.AltitudeType', '3'],
        ['InertialStates.U_Speed', '0.1'], ['InertialStates.V_Speed', '0.0'], ['InertialStates.W_Speed', '0.0'], ['InertialStates.Phi', '0.01'], ['InertialStates.Theta', '0.02'], ['InertialStates.Psi', '0.54'],
        ['InertialStates.Phi_dot', '0.0'], ['AirAndGroundRelativeStates.AngleOfAttack', '0.03'], ['AirAndGroundRelativeStates.AngleOfSideslip', '0.00'], ['AirAndGroundRelativeStates.TrueAirspeed', '0'],
        ['AirAndGroundRelativeStates.IndicatedAirspeed', '0'], ['AirAndGroundRelativeStates.OutsideAirTemp', '288.15'], ['AirAndGroundRelativeStates.BarometricAltitude', '150'],
        ['AirAndGroundRelativeStates.BarometricAltitudeRate', '0'], ['AirAndGroundRelativeStates.AGLAltitude', '0.4'], ['AirAndGroundRelativeStates.U_Ground', '0.1'], ['AirAndGroundRelativeStates.V_Ground', '0.0'],
        ['BodyRelativeSensedStates.Z_Body_Accel', '-9.8'], ['EngineOperatingStates.EngineSpeed', '600'], ['VehicleOperatingModeReport.SelectFlightPathControlMode', '11']],
        expect: { lat: 'InertialStates.Latitude', lon: 'InertialStates.Longitude', alt_wgs: 'InertialStates.Altitude', alt_msl: 'AirAndGroundRelativeStates.BarometricAltitude',
          vs: 'AirAndGroundRelativeStates.BarometricAltitudeRate', gs_n: 'AirAndGroundRelativeStates.U_Ground', gs_e: 'AirAndGroundRelativeStates.V_Ground', roll: 'InertialStates.Phi',
          pitch: 'InertialStates.Theta', hdg: 'InertialStates.Psi', aoa: 'AirAndGroundRelativeStates.AngleOfAttack', aos: 'AirAndGroundRelativeStates.AngleOfSideslip',
          tas: 'AirAndGroundRelativeStates.TrueAirspeed', cas: 'AirAndGroundRelativeStates.IndicatedAirspeed', oat: 'AirAndGroundRelativeStates.OutsideAirTemp',
          radalt: 'AirAndGroundRelativeStates.AGLAltitude', nz: 'BodyRelativeSensedStates.Z_Body_Accel', rpm: 'EngineOperatingStates.EngineSpeed', mode: 'VehicleOperatingModeReport.SelectFlightPathControlMode' },
        units: { lat: 'rad', aoa: 'rad', hdg: 'rad', cas: 'm/s', oat: 'K', nz: 'm/s² (+아래)', rpm: 'rad/s', alt_wgs: 'm' } },
      { file: 'stanag_id.csv', cols: [['0101.01 Time Stamp', '1795770000.0'], ['0101.04', '0.6545'], ['0101.05', '2.2165'], ['0102.04', '0.03'], ['0102.05', '0.0'], ['0102.07', '0'], ['0102.17', '0.1'], ['0102.18', '0.0'], ['0106.04', '15']],
        expect: { lat: '0101.04', lon: '0101.05', aoa: '0102.04', aos: '0102.05', cas: '0102.07', gs_n: '0102.17', gs_e: '0102.18', mode: '0106.04' },
        units: { lat: 'rad', aoa: 'rad', cas: 'm/s' } },
      { file: 'plain_aoa.csv', cols: [['TIME', '12:00:00.00'], ['AOA', '2.1'], ['Latitude', '37.5'], ['Longitude', '127.0']],
        expect: { aoa: 'AOA', lat: 'Latitude', lon: 'Longitude' }, units: { aoa: 'deg', lat: 'deg', lon: 'deg' } },
    ];
    IDENT.push(...SIDENT);
    for (const T of SIDENT) {
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL);
      const text = T.cols.map(c => c[0]).join(',') + '\n' + [0, 1, 2].map(() => T.cols.map(c => c[1]).join(',')).join('\n') + '\n';
      const got = await page.evaluate(async ({ name, text }) => {
        await addFile(name, new Blob([text])); filesChanged();
        return { map: Object.fromEntries(FIELDS.map(fd => [fd.key, unref(S.map[fd.key])?.h || ''])), units: S.umap };
      }, { name: T.file, text });
      is(`${T.file}: JS 오류 없음`, errs, []);
      for (const [k, h] of Object.entries(T.expect)) is(`${T.file}: ${k} → ${h}`, got.map[k], h);
      for (const [k, u] of Object.entries(T.units)) is(`${T.file}: ${k} 단위`, got.units[k], u);
      const wrong = Object.entries(got.map).filter(([k, h]) => h && T.expect[k] === undefined).map(([k, h]) => `${k}=${h}`);
      is(`${T.file}: 기대 밖 지정 없음`, wrong, []);
      await page.close();
    }

    // ---- ICD 사전 ----
    const cryptic = [['flight_icd.csv', toCsv(makeFlight({ imperial: true, rename: ICD_RENAME }))]];
    const wantMap = { lat: 'NV_P1', lon: 'NV_P2', gs: 'NV_VG', alt_msl: 'AD_HB', eas: 'AD_VE', radalt: 'RA_HT', wow_n: 'LG_S1', wow_l: 'LG_S2', wow_r: 'LG_S3', brake: 'BK_RL', mode: 'FC_MD' };
    Object.assign(T.shared, { cryptic, wantMap });
  },
};
