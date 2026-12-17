'use strict';
/* 0.89.0 (사용자: 샘플 자료를 더 길고 모든 자료가 들어가게): 긴 샘플 — 약 80분 비행, 사전(params.js)의 거의 모든 열.
 * 파일 3개: 비행제어 20 Hz(대기자료 10 Hz · 자세 · WOW · 조종면 · 조종방식 · 체계모드 · 풍속), 엔진·연료 2 Hz, GNSS 5 Hz(GPS 시각 +18 s).
 * 비행: 대기 → 활주이동 → 자동이륙 → 점항법 상승 → 임무(노브 · 점항법 · 자동임무 선회 · 카메라 유도 상승 · 노브 순항)
 *       → 자동귀환 장주 → 자동착륙 접근 → 30 m 에서 복행 → 장주 한 번 더 → 자동착륙 · 접지(좌 주륜 먼저 · 튐) → 활주중지 → 활주이동 → 비행종료.
 * 조종방식 값은 기본 이름표(modeTable, 0x52 = 자동이륙 …), 체계모드 값은 기본 sysTable(0 대기 · 1 지상 · 2 이륙 · 3 임무 · 4 착륙).
 * 바람 320° 에서 20 km/h (정풍 약 19.7 · 오른쪽 측풍 약 3.5 km/h), 임무 중 GNSS 위성 수 · HDOP 나쁜 구간 90 s.
 * 난수는 씨앗 고정이라 언제 만들어도 같은 자료. 기존 makeSample()(회귀 시험 기준)은 그대로 둔다. */
const LONG_MODES = { idle: 96, taxi: 80, ato: 82, knob: 32, wpt: 48, cam: 64, auto: 85, rtb: 86, ald: 83, ga: 84, stop: 87, end: 89 };
function makeSampleLong() {
  let seed = 20261215;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  const rnd = s => (rand() - 0.5) * 2 * s, D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
  const dt = 0.05, lat0 = 37.8638, lon0 = 127.1760, elev = 150, rwy = 310, M = LONG_MODES;
  const ws = 20 / 3.6, wdir = 320, wx = -ws * Math.sin(wdir * D), wy = -ws * Math.cos(wdir * D);
  const ux = Math.sin(rwy * D), uy = Math.cos(rwy * D), rx = Math.cos(rwy * D), ry = -Math.sin(rwy * D);
  const fccH = ['TIME_UTC', 'ADC_TIME', 'ADC_ALT_MSL_m', 'ADC_EAS_kmh', 'ADC_CAS_kmh', 'ADC_TAS_kmh', 'ADC_MACH', 'ADC_AOA_deg', 'ADC_AOS_deg', 'ADC_VS_m/s', 'ADC_OAT_C',
    'RAD_ALT_m', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FLT_CTRL_MODE', 'SYS_MODE', 'AHRS_PITCH_deg', 'AHRS_ROLL_deg', 'AHRS_HDG_deg', 'AHRS_NZ_g',
    'SURF_ELEV_deg', 'SURF_AIL_deg', 'SURF_RUD_deg', 'WIND_SPD_kmh', 'WIND_DIR_deg'];
  const engH = ['TIME_UTC', 'ENG_RPM', 'ENG_TRQ_pct', 'THR_LEVER_pct', 'FUEL_FLOW_LPH', 'FUEL_TEMP_C', 'FUEL_QTY_L_kg', 'FUEL_QTY_C_kg', 'FUEL_QTY_R_kg', 'FUEL_QTY_TOT_kg', 'DEICE_QTY_L', 'PAYLOAD_1_WT_kg', 'PAYLOAD_2_WT_kg', 'PAYLOAD_3_WT_kg', 'PAYLOAD_4_WT_kg', 'BATT_SOC_pct', 'LINK_RSSI_dBm'];
  const gpsH = ['GPS_TIME', 'GPS_TOW_s', 'GPS_LAT_deg', 'GPS_LON_deg', 'GPS_ALT_WGS84_m', 'GPS_GND_SPD_kmh', 'GPS_VEL_N_kmh', 'GPS_VEL_E_kmh', 'GPS_NUM_SATS', 'GPS_HDOP'];
  const fcc = [fccH.join(',')], eng = [engH.join(',')], gps = [gpsH.join(',')];
  const clk = s => { const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`; };
  // 상태
  let t = 0, ts = 0, st = 'idle', x = 0, y = 0, h = 0, v = 0, hdg = 300, vs = 0, pitch = 0, roll = 0, rate = 0, brake = 0, mode = M.idle, sys = 0;
  let rs = null, bounce = -1, tdT = -1, gaDone = false, wps = [], wpi = 0, hT = 0, vT = 0, eng0 = false, p = 0, trq = 0, rpm = 0;
  const PAYLOAD_SAMPLE = ['45.0', '0.0', '22.5', '8.0'];      // 0.92.0 조종사가 넣은 임무장비 1~4 무게 (kg, 비행 중 그대로)
  let fl = 150, fr = 150, fc = 60, ftmp = 12, deice = 15, batt = 100, k = 0, knobCmd = 0;
  const go = s => { st = s; ts = t; };
  const P = (a, b) => [rs[0] + a * ux + b * rx, rs[1] + a * uy + b * ry];     // 활주 시작점 기준 (앞 a m · 오른쪽 b m)
  const pattern = first => (first ? [] : [P(4000, 0)]).concat([P(3000, 3500), P(-5000, 3500), P(-9000, 1800), P(-7500, 0)]);
  const MC = () => P(15000, 6000);                                             // 임무 구역 가운데
  const steer = (tx_, ty_) => { const b = Math.atan2(tx_ - x, ty_ - y) / D; return clamp(angDiff(b, hdg) * 0.4, -3, 3); };
  const reach = (w, r = 450) => Math.hypot(w[0] - x, w[1] - y) < r;
  // 임무 단계: [이름, 조종방식, 길이 s]
  const MIS = [['knob1', M.knob, 360], ['wpt1', M.wpt, 600], ['auto', M.auto, 720], ['cam', M.cam, 300], ['knob2', M.knob, 360], ['wpt2', M.wpt, 360]];
  let mi = -1;
  // eslint-disable-next-line no-unmodified-loop-condition -- st 는 go() 안에서 바뀜
  while (st !== 'done') {
    const e = t - ts, hw = ws * Math.cos((wdir - hdg) * D);
    let air = h > 0.05 || ['climb', 'out', 'mis', 'rtb', 'final', 'ga'].includes(st);
    rate = 0;
    switch (st) {
      case 'idle': mode = M.idle; sys = 0; v = 0; brake = 0; if (e > 20) eng0 = true; if (e > 45) go('taxi'); break;
      case 'taxi': mode = M.taxi; sys = 1; brake = 1; v += clamp(4.2 - v, -0.8 * dt, 0.8 * dt); rate = Math.abs(angDiff(rwy, hdg)) > 2 && e > 15 ? 2 : 0; if (e > 50) go('hold'); break;
      case 'hold': mode = M.ato; sys = 2; brake = 0; v += clamp(-v, -1.5 * dt, 1.5 * dt); rate = clamp(angDiff(rwy, hdg), -2, 2); if (e > 12) { go('roll'); rs = [x, y]; } break;
      case 'roll': mode = M.ato; sys = 2; brake = 1; v += 2.4 * dt; pitch = v > 38 ? pitch + clamp(8 - pitch, -3 * dt, 3 * dt) : 0;
        if (v >= 42) { v += hw; go('climb'); air = true; } break;
      case 'climb': sys = 2; mode = h < 150 ? M.ato : M.wpt; vT = 55; hT = elev + 1500; if (h > 300) sys = 3; if (h > 400) { go('out'); wps = [MC()]; wpi = 0; } break;
      case 'out': sys = 3; mode = M.wpt; vT = 60; hT = elev + 1350; rate = steer(...wps[0]); if (reach(wps[0], 2500)) { mi = 0; go('mis'); } break;
      case 'mis': {
        sys = 3; const [nm, md, du] = MIS[mi]; mode = md; const c = MC();
        if (nm === 'knob1') { vT = 58; hT = elev + 1350; if (Math.floor(e / 60) !== knobCmd) knobCmd = Math.floor(e / 60); rate = clamp(angDiff((knobCmd % 2 ? 60 : -60) + Math.atan2(c[0] - x, c[1] - y) / D, hdg) * 0.3, -3, 3); }
        if (nm === 'wpt1' || nm === 'wpt2') { vT = 62; hT = elev + (nm === 'wpt1' ? 1350 : 1500); if (!wps.length || e < dt) { const R = 3000; wps = [[c[0] + R, c[1] + R], [c[0] + R, c[1] - R], [c[0] - R, c[1] - R], [c[0] - R, c[1] + R]]; wpi = 0; }
          rate = steer(...wps[wpi]); if (reach(wps[wpi])) wpi = (wpi + 1) % wps.length; }
        if (nm === 'auto') { vT = 55; hT = elev + 1650; const d = Math.hypot(c[0] - x, c[1] - y); rate = d > 2200 ? steer(...c) : clamp(v / 1500 / D + (d - 1500) * 0.002, 0, 3); }
        if (nm === 'cam') { vT = 45; hT = elev + 1950; rate = 1.2 * Math.sin(e / 25); }
        if (nm === 'knob2') { vT = 60; hT = elev + 1350; rate = e % 120 < 90 ? 0 : clamp(angDiff(Math.atan2(c[0] - x, c[1] - y) / D, hdg) * 0.3, -3, 3); }
        if (e > du) { mi++; wps = []; if (mi >= MIS.length) { go('rtb'); wps = pattern(true); wpi = 0; } else ts = t; }
        break; }
      case 'rtb': mode = M.rtb; sys = wpi > 0 ? 4 : 3; vT = wpi > 1 ? 48 : 60; hT = elev + (wpi > 0 ? 420 : 900); rate = steer(...wps[wpi]);
        if (reach(wps[wpi], wpi === wps.length - 1 ? 300 : 500)) { wpi++; if (wpi >= wps.length) go('final'); } break;
      case 'final': {
        mode = M.ald; sys = 4; vT = 42; v += clamp(vT - v, -0.5 * dt, 0.5 * dt); const TD = P(350, 0), along = (x - TD[0]) * ux + (y - TD[1]) * uy, xt = (x - rs[0]) * rx + (y - rs[1]) * ry;
        const crab = -Math.asin(clamp((wx * rx + wy * ry) / Math.max(v, 20), -0.5, 0.5)) / D;      // 측풍 편류를 없애는 크랩각
        rate = clamp(angDiff(rwy + crab + clamp(-xt * 0.06, -30, 30), hdg) * 0.5, -3, 3);
        const hg = -along * Math.tan(3 * D); hT = NaN;
        vs += clamp((h > 8 ? clamp(-v * Math.tan(3 * D) + 0.08 * (hg - h), -5, 1) : -0.6) - vs, -1 * dt, 1 * dt);
        pitch += clamp((h > 8 ? 2 : 5) - pitch, -2 * dt, 2 * dt);
        if (!gaDone && h < 30) { gaDone = true; go('ga'); wps = pattern(false); wpi = 0; }
        if (h <= 0.05 && along > -200) { h = 0; vs = 0; bounce = t; tdT = t; v = Math.hypot(v * Math.sin(hdg * D) + wx, v * Math.cos(hdg * D) + wy); go('ldroll'); }
        break; }
      case 'ga': mode = M.ga; sys = 4; vT = 55; hT = elev + 420; rate = steer(...wps[wpi]); if (reach(wps[wpi], 500)) { wpi++; if (wpi >= wps.length) go('final'); }
        if (e > 40) mode = M.rtb; break;
      case 'ldroll': mode = M.ald; sys = 4; brake = 0; v += clamp(-v, -3 * dt, 3 * dt); pitch += clamp(-pitch, -3 * dt, 3 * dt); if (v < 6) go('stopr'); break;
      case 'stopr': mode = M.stop; sys = 1; v += clamp(-v, -1.5 * dt, 1.5 * dt); if (e > 6) go('taxiin'); break;
      case 'taxiin': mode = M.taxi; sys = 1; brake = 1; v += clamp(4 - v, -0.8 * dt, 0.8 * dt); rate = e > 10 && e < 40 ? 3 : 0; if (e > 55) go('stop'); break;
      case 'stop': mode = M.end; sys = 0; brake = 0; v += clamp(-v, -1.5 * dt, 1.5 * dt); if (e > 10) eng0 = false; if (e > 30) go('done'); break;
    }
    if (st === 'ldroll') air = false;      // 접지한 칸부터 지상 (대기속도가 한 칸 튀지 않게)
    // 공중: 속도 · 고도 목표 따라가기
    if (air && st !== 'final' && h > 0.05 || st === 'climb' || st === 'ga') {
      v += clamp(vT - v, -0.5 * dt, 0.5 * dt);
      if (isFinite(hT)) vs += clamp(clamp((hT - elev - h) * 0.04, -6, st === 'ga' ? 6 : 5) - vs, -1 * dt, 1 * dt);
      pitch += clamp(2 + vs * 1.2 - pitch, -2 * dt, 2 * dt);
    }
    hdg = (hdg + rate * dt + 360) % 360;
    const rollCmd = air ? clamp(Math.atan(v * rate * D / 9.81) / D, -35, 35) : 0;
    roll += clamp(rollCmd - roll, -8 * dt, 8 * dt);
    h = Math.max(0, h + vs * dt);
    let gx = v * Math.sin(hdg * D), gy = v * Math.cos(hdg * D);
    if (air && h > 0.05) { gx += wx; gy += wy; }
    x += gx * dt; y += gy * dt;
    const gsK = Math.hypot(gx, gy) * 3.6;
    // 엔진 · 연료
    const pT = !eng0 ? 0 : st === 'idle' || st === 'stop' || st === 'stopr' || st === 'hold' ? 0.08 : st === 'taxi' || st === 'taxiin' ? 0.18 : st === 'roll' ? 1 : st === 'ldroll' ? 0.05
      : clamp(0.42 + (v - 50) * 0.02 + vs * 0.09, 0.15, 1);
    p += clamp(pT - p, -0.5 * dt, 0.5 * dt); trq += clamp(5 + 95 * p - trq, -20 * dt, 20 * dt); rpm += clamp((eng0 ? 1400 + 1100 * p : 0) - rpm, -400 * dt, 400 * dt);
    const hm = elev + h, oat = 4 - 6.5 * hm / 1000, ffL = rpm > 300 ? 22 + 210 * p : 0;
    ftmp += (oat + 8 - ftmp) * dt / 1200;
    const a = 594.5418 / (800 * 800), dT = ftmp - 15, rho = 800 * Math.exp(-a * dT * (1 + 0.8 * a * dT)), kg = ffL * rho / 1000 / 3600 * dt;
    fl -= 0.4 * kg; fr -= 0.4 * kg; fc -= 0.2 * kg;
    if (st === 'mis' && MIS[mi][0] === 'auto' && oat < 0) deice = Math.max(0, deice - 0.006 * dt);
    if (eng0) batt -= 0.25 / 60 * dt * (rpm > 300 ? 0.6 : 1);
    // 대기자료
    const sig = Math.exp(-hm / 9042), tasK = air ? v * 3.6 : v * 3.6 + hw * 3.6, easK = tasK * Math.sqrt(sig);
    const aoa = air ? clamp(4 + (55 - v) * 0.35 + vs * 0.2, -2, 14) : pitch;
    const nz = air ? 1 / Math.cos(roll * D) : 1 + (tdT > 0 && t - tdT < 0.25 ? 0.45 : 0);
    let wl = air && h > 0.05 ? 0 : 1, wr = wl, wn = (air && h > 0.05) || pitch > 1.5 ? 0 : 1;
    if (st === 'climb' && h <= 0.05) wl = wr = wn = 0;
    if (bounce > 0) { if (t - bounce < 0.15) wr = 0; if (t - bounce > 0.3 && t - bounce < 0.5) wl = wr = 0; }
    const sod = 2 * 3600 + 15 * 60 + t, r = new Array(fccH.length).fill('');
    r[0] = clk(sod);
    if (k % 2 === 0) {      // 대기자료 10 Hz
      r[1] = r[0]; r[2] = (hm + rnd(0.3)).toFixed(2); r[3] = Math.max(0, easK + rnd(0.5)).toFixed(2);
      r[4] = Math.max(0, easK * (1.004 + hm / 2e5) + rnd(0.5)).toFixed(2); r[5] = Math.max(0, tasK + rnd(0.5)).toFixed(2);
      r[6] = Math.max(0, (tasK + rnd(0.5)) / 3.6 / (340.3 - 0.004 * hm)).toFixed(4); r[7] = (easK < 60 ? 0 : aoa + rnd(0.15)).toFixed(2); r[8] = (easK < 60 ? 0 : rnd(0.4) + roll * 0.02).toFixed(2);
      r[9] = (vs + rnd(0.05)).toFixed(3); r[10] = (oat + rnd(0.1)).toFixed(2);
      r[22] = (-(1.5 + 0.4 * (aoa - 4)) + rnd(0.2)).toFixed(2); r[23] = clamp(0.2 * (rollCmd - roll) + rnd(0.2), -15, 15).toFixed(2); r[24] = (rnd(0.3) + (air ? 0 : 0.1 * rate)).toFixed(2);
    }
    if (k % 2 === 0) r[11] = (h + 0.4 + rnd(0.1)).toFixed(2);
    r[12] = wn; r[13] = wl; r[14] = wr;
    if (k % 2 === 0) r[15] = brake;
    if (k % 10 === 0) { r[16] = mode; r[17] = sys; }
    r[18] = (pitch + rnd(0.1)).toFixed(2); r[19] = (roll + rnd(0.1)).toFixed(2); r[20] = ((hdg + rnd(0.08) + 360) % 360).toFixed(2); r[21] = (nz + rnd(0.02)).toFixed(3);
    if (k % 20 === 0 && easK > 80) { r[25] = (ws * 3.6 + rnd(1.5)).toFixed(1); r[26] = ((wdir + rnd(4) + 360) % 360).toFixed(1); }
    fcc.push(r.join(','));
    if (k % 10 === 0) {     // 엔진 · 연료 2 Hz (연료량은 자세에 따라 출렁임)
      const sl = clamp(roll * 0.04, -1.5, 1.5), dist = Math.hypot(x, y) / 1000;
      eng.push([r[0], rpm.toFixed(0), (rpm > 300 ? trq : 0).toFixed(1), (p * 100).toFixed(1), (ffL + (ffL ? rnd(2) : 0)).toFixed(1), ftmp.toFixed(2),
        (fl - sl + rnd(0.3)).toFixed(2), (fc + rnd(0.2)).toFixed(2), (fr + sl + rnd(0.3)).toFixed(2), (fl + fc + fr + rnd(0.4)).toFixed(2), deice.toFixed(3), ...PAYLOAD_SAMPLE, batt.toFixed(2),
        (-42 - 20 * Math.log10(1 + dist) + rnd(2)).toFixed(1)].join(','));
    }
    if (k % 4 === 0) {      // GNSS 5 Hz, GPS 시각(UTC + 18 s). 임무 노브2 중 90 s 위성 수 · HDOP 나쁨
      const bad = st === 'mis' && MIS[mi][0] === 'knob2' && e > 60 && e < 150, lat = lat0 + y / 111320, lon = lon0 + x / (111320 * Math.cos(lat0 * D));
      const nr = bad ? 3 : 1, g = sod + 18;
      gps.push([clk(g), (4 * 86400 + g).toFixed(2), (lat + rnd(2e-6 * nr)).toFixed(7), (lon + rnd(2e-6 * nr)).toFixed(7), (elev + 25.4 + h + rnd(0.8 * nr)).toFixed(2),
        Math.max(0, gsK + rnd(0.3)).toFixed(2), (gy * 3.6 + rnd(0.3)).toFixed(2), (gx * 3.6 + rnd(0.3)).toFixed(2), bad ? 4 + Math.floor(rand() * 2) : 11 + Math.floor(rand() * 3), (bad ? 3.5 + rand() * 2.5 : 0.8 + rand() * 0.3).toFixed(2)].join(','));
    }
    t += dt; k++;
  }
  const c = Math.cos(lat0 * D), ll = (px, py) => [(lat0 + py / 111320).toFixed(7), (lon0 + px / (111320 * c)).toFixed(7)];
  const p1 = ll(rs[0] - 40 * ux, rs[1] - 40 * uy), p2 = ll(rs[0] + 2360 * ux, rs[1] + 2360 * uy);
  return { fcc: fcc.join('\n'), eng: eng.join('\n'), gps: gps.join('\n'), dur: t, rwy: { rwy1Lat: p1[0], rwy1Lon: p1[1], rwy2Lat: p2[0], rwy2Lon: p2[1] } };
}
