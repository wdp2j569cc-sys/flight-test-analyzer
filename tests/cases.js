'use strict';
/* 정답을 계산으로 알 수 있는 가상 비행 자료 (회귀 시험용)
 *
 * 비행 (경과 t초 기준, 행 50 Hz):
 *   0~60   정지, 브레이크 걸림(BRAKE_REL=0), 50초에 자동이륙 방식(2) 진입
 *   60     브레이크 해제 → 2.0 m/s² 등가속 (북쪽으로 직진)
 *   80     40 m/s 도달 → 이륙(바퀴가 떨어짐). 지상활주 거리 = 40²/(2·2) = 400 m
 *   80~    5 m/s 상승 → 83 s 에 15 m (이륙완료), 140 s 에 300 m 수평
 *   300~400 3 m/s 강하 → 395 s 에 15 m (접근 기준), 400 s 접지 (강하율 3 m/s)
 *   400~   2.0 m/s² 감속 → GS 30 km/h(8.333 m/s) 미만은 415.83 s, 착륙 지상활주 거리 = (40² − 8.333²)/(2·2) = 382.64 m
 *   비행시간 = 400 − 80.02 = 319.98 s (WOW 는 80.02 s 첫 샘플에서 공중)
 * 활주로 A: 브레이크 해제 위치 100 m 뒤 ~ 3 km (북쪽, 이름 36/18) → 이륙 지점 시단 거리 ≈ 500.8 m
 * 활주로 B: 접지 위치 300 m 앞을 시단으로 3 km → 접지 지점 시단 거리 300 m
 */
const LAT0 = 37.5, LON0 = 127.0, DT = 0.02, END = 430;
const A = 2.0, VLO = 40, T_REL = 60, T_LO = T_REL + VLO / A, T_TD = 400;
const yAt = t => {            // 북쪽 이동 거리 (m)
  if (t <= T_REL) return 0;
  if (t <= T_LO) return 0.5 * A * (t - T_REL) ** 2;
  if (t <= T_TD) return 400 + VLO * (t - T_LO);
  const tt = Math.min(t - T_TD, VLO / A);
  return 400 + VLO * (T_TD - T_LO) + VLO * tt - 0.5 * A * tt * tt;
};
const vAt = t => t <= T_REL ? 0 : t <= T_LO ? A * (t - T_REL) : t <= T_TD ? VLO : Math.max(0, VLO - A * (t - T_TD));
const hAt = t => t <= T_LO ? 0 : t < 300 ? Math.min(5 * (t - T_LO), 300) : t < T_TD ? 3 * (T_TD - t) : 0;
const modeAt = t => t < 50 ? 1 : t <= T_LO ? 2 : t < 300 ? 3 : t < T_TD ? 4 : 5;
const latOf = y => LAT0 + y / 111320;
const Y_TD = yAt(T_TD);
const RUNWAYS = [
  { name: 'A', lat1: latOf(-100).toFixed(8), lon1: LON0, lat2: latOf(2900).toFixed(8), lon2: LON0, n1: '', n2: '' },
  { name: 'B', lat1: latOf(Y_TD - 300).toFixed(8), lon1: LON0, lat2: latOf(Y_TD + 2700).toFixed(8), lon2: LON0, n1: '', n2: '' },
];
const EXPECT = {
  rollStart: T_REL, liftoff: T_LO + DT, complete: T_LO + 3, rollDist: 400, airToComplete: 120,
  gate: 395, touchdown: T_TD, sink: 3, ldRollDist: (VLO ** 2 - (30 / 3.6) ** 2) / (2 * A), ldRollEnd: T_TD + (VLO - 30 / 3.6) / A,
  flight: T_TD - (T_LO + DT), toAlong: 100 + yAt(T_LO + DT), tdAlong: 300,
  modes: { 1: 50, 2: T_LO - 50, 3: 300 - T_LO, 4: T_TD - 300, 5: END - T_TD },   // 조종방식은 2 Hz 기록 → ±0.5 s
};
const clock = s => {
  s = ((Math.round(s * 100) / 100) % 86400 + 86400) % 86400;
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`;
};
/* opt: start(시각 초), bounce(접지 후 튐), noWow, twoTime(GPS 행 따로·시간 열 따로), delim, quote, imperial(GS kt·고도 ft), stanag(STANAG 4586 이름·SI 단위) */
const STANAG_MODE_OF = { 1: 0, 2: 21, 3: 11, 4: 19, 5: 0 };   // 생성 모드 → #106 값 (0 No Mode, 21 Launch, 11 Waypoint, 19 Autoland Engage)
const EPOCH0 = Date.UTC(2026, 10, 27, 9, 0, 0) / 1000;
function makeStanag() {
  const H = ['Time Stamp', 'Latitude', 'Longitude', 'U_Ground', 'V_Ground', 'Barometric Altitude', 'AGL Altitude', 'Indicated Airspeed', 'Angle of Attack', 'Phi', 'Theta', 'Psi',
    'Select Flight Path Control Mode', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL'];
  const rows = [], n = Math.round(END / DT), R = Math.PI / 180;
  for (let k = 0; k <= n; k++) {
    const t = +(k * DT).toFixed(2), h = hAt(t), v = vAt(t), y = yAt(t), r = new Array(H.length).fill('');
    r[0] = (EPOCH0 + t).toFixed(2);
    if (k % 10 === 0) { r[1] = (latOf(y) * R).toFixed(12); r[2] = (LON0 * R).toFixed(12); r[3] = v.toFixed(4); r[4] = '0'; }
    if (k % 2 === 0) { r[5] = (150 + h).toFixed(3); r[7] = v.toFixed(4); r[8] = (h > 0 ? 0.05 : 0).toFixed(4); r[9] = r[10] = r[11] = '0'; }
    if (k % 5 === 0) { r[6] = h.toFixed(3); r[16] = t >= T_REL && t < T_TD ? 1 : 0; }
    if (k % 25 === 0) r[12] = STANAG_MODE_OF[modeAt(t)];
    const on = h <= 0 ? 1 : 0; r[13] = r[14] = r[15] = on;
    rows.push([t, r.join(',')]);
  }
  return { head: H.join(','), rows, H };
}
function makeFlight(opt = {}) {
  const start = opt.start ?? 9 * 3600, d = opt.delim || ',';
  const H = ['TIME', 'GPS_TIME', 'GPS_LAT', 'GPS_LON', 'GPS_GS_KMH', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FCS_MODE'];
  if (opt.extra) H.push('TAS_KMH', 'HDG_DEG', 'ALT_CMD');   // 바람·추종 시험: 정풍 opt.wind km/h, 기수 북쪽, 고도 명령 150→450(80 s)→150(300 s)
  const rows = [];
  const n = Math.round(END / DT);
  for (let k = 0; k <= n; k++) {
    const t = +(k * DT).toFixed(2), h = hAt(t), v = vAt(t), y = yAt(t);
    const r = new Array(H.length).fill('');
    r[0] = clock(start + t);
    let on = h <= 0 ? 1 : 0, lm = on, rm = on;
    if (opt.bounce && t > T_TD + 0.3 && t < T_TD + 0.5) lm = rm = 0;
    if (!opt.noWow) { r[8] = on; r[9] = lm; r[10] = rm; }
    if (k % 2 === 0) { r[5] = ((150 + h) / (opt.imperial ? 0.3048 : 1)).toFixed(3); r[6] = (v * 3.6).toFixed(3); }
    if (k % 5 === 0) { r[7] = h.toFixed(3); r[11] = t >= T_REL && t < T_TD ? 1 : 0; }
    if (k % 25 === 0) r[12] = modeAt(t);
    if (opt.extra && k % 5 === 0) { r[13] = (v * 3.6 + (opt.wind || 0)).toFixed(3); r[14] = '0.0'; r[15] = t >= 80 && t < 300 ? '450' : '150'; }
    const gps = k % 10 === 0;
    if (gps) { r[1] = clock(start + t); r[2] = latOf(y).toFixed(8); r[3] = LON0.toFixed(8); r[4] = (v * 3.6 / (opt.imperial ? 1.852 : 1)).toFixed(4); }
    if (opt.twoTime && gps) {          // GPS 는 별도 행 + 자기 시간 열만 채움
      const g = new Array(H.length).fill(''); g[1] = r[1]; g[2] = r[2]; g[3] = r[3]; g[4] = r[4];
      r[1] = r[2] = r[3] = r[4] = '';
      rows.push([t, r], [t + 1e-6, g]);
    } else rows.push([t, r]);
  }
  if (opt.noWow) H.splice(8, 3, 'X1', 'X2', 'X3');
  if (opt.imperial) { H[4] = 'GPS_GS_KT'; H[5] = 'ALT_MSL_FT'; }
  if (opt.rename) H.forEach((h, i) => { if (opt.rename[h]) H[i] = opt.rename[h]; });   // ICD 시험: 알아보기 힘든 열 이름
  const q = x => opt.quote ? `"${x}"` : x;
  const head = H.map(q).join(d);
  return { head, rows: rows.map(([t, r]) => [t, r.join(d)]), H };
}
const toCsv = (f, rows = f.rows) => f.head + '\n' + rows.map(x => x[1]).join('\n') + '\n';

module.exports = { makeStanag, STANAG_MODE_OF, makeFlight, toCsv, EXPECT, RUNWAYS, clock, T_TD, T_LO };
