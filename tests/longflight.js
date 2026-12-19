'use strict';
/* 12시간 장기 체공 무인기 비행시험 가상 자료 (CSV) — node tests/longflight.js [출력.csv] [시간] [씨앗] [더 붙일 열 수]
 * 실제 비행시험 자료처럼: 열 64개, 기록 주기가 열마다 다름(20 / 10 / 5 / 1 Hz, 느린 열은 빈 칸), 이중 계통 ADS 1·2, RALT_alitu(1500 m 위는 빈 칸).
 * 비행: 지상 활주 → 이륙 → 6000 m 상승 → 진출 → 시험점(고도 바꾸기·360° 선회·속도 바꾸기·옆미끄럼) 반복 + 경주로 선회
 *       → 귀환(활주로 남쪽 15 km 접근 시작점) → 600 m 강하 → 3° 최종 접근 → 접지(활주로 시단 부근) → 감속 → 지상 활주.
 * 활주로: 시단 (37.5, 127.0), 방위 0°(북쪽), 표고 150 m. 같은 씨앗이면 같은 파일. */
const fs = require('fs');

const LAT0 = 37.5, LON0 = 127.0, ELEV = 150, DT = 0.05;      // 20 Hz
const M_LAT = 111320, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);
const D2R = Math.PI / 180, G0 = 9.80665;
const clock = s => { s = ((s % 86400) + 86400) % 86400; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* 열: [이름, 기록 주기(20 Hz 틱 간격: 1=20 Hz, 2=10 Hz, 4=5 Hz, 20=1 Hz)] */
const COLS = [
  ['TIME', 1],
  ['PITCH_DEG', 1], ['ROLL_DEG', 1], ['YAW_RATE_DPS', 1], ['PITCH_RATE_DPS', 1], ['ROLL_RATE_DPS', 1], ['NX_G', 1], ['NY_G', 1], ['NZ_G', 1],
  ['ELEV_DEG', 1], ['AIL_L_DEG', 1], ['AIL_R_DEG', 1], ['RUD_DEG', 1], ['WOW_NLG', 1], ['WOW_LMG', 1], ['WOW_RMG', 1],
  ['ADS 1 Airspeed', 2], ['ADS 2 Airspeed', 2], ['ADS 1_AOA', 2], ['ADS 2_AOA', 2], ['ADS 1_AOS', 2], ['ADS 2_AOS', 2], ['ADS 1_Pstatic', 2], ['ADS 2_Pstatic', 2],
  ['ADS 1 Mach', 2], ['ADS 2 Mach', 2], ['ALT_MSL', 2], ['VS_MPS', 2], ['HDG_DEG', 2],
  ['RALT_alitu', 4], ['BRAKE_REL', 4], ['ENG_RPM', 4], ['ENG_MAP_KPA', 4], ['ENG_EGT1_C', 4], ['ENG_EGT2_C', 4], ['ENG_CHT1_C', 4], ['ENG_CHT2_C', 4], ['ENG_FF_LPH', 4],
  ['ENG_OILP_KPA', 4], ['ENG_OILT_C', 4], ['PROP_PITCH_DEG', 4], ['THR_LVR_PCT', 4], ['FLAP_DEG', 4],
  ['GPS_TIME', 20], ['GPS_LAT', 20], ['GPS_LON', 20], ['GPS_GS_KMH', 20], ['GPS_ALT', 20], ['GPS_NSAT', 20], ['ADS 1_TAT', 20], ['ADS 2_TAT', 20], ['OAT_C', 20],
  ['WIND_SPD_KMH', 20], ['WIND_DIR_DEG', 20], ['FUEL_QTY_KG', 20], ['BUS_V', 20], ['BUS_A', 20], ['BATT_V', 20], ['HYD_P_KPA', 20], ['DL_RSSI_DBM', 20],
  ['FCS_MODE', 20], ['SYS_MODE', 20], ['GEAR_DN', 20], ['AVB_TEMP_C', 20],
];
const CI = Object.fromEntries(COLS.map(([n], i) => [n, i]));

/* 시험점 순서 (순항 중 20 분마다 하나): 수평 · 고도 +500 · 360° 선회 · 속도 바꾸기 · 옆미끄럼 · 고도 −500 */
const TP = ['level', 'climb', 'turn', 'speed', 'slip', 'descend'];
const WP = [[35000, 45000], [80000, 50000]];      // 시험 공역 경주로 A · B (활주로 시단 기준 동·북 m)

function writeLongFlight(file, hours = 12, seed = 20261204, { extra = 0 } = {}) {      // extra: 분석에 안 쓰는 계측 열을 더 붙임 (2 GB 넘는 넓은 파일 시험, 0.96.0)
  const XN = Array.from({ length: extra }, (_, j) => `AUX_${String(j + 1).padStart(3, '0')}`);
  const XP = (() => { const R2 = rng(seed + 7), a = []; for (let j = 0; j < 4096; j++) a.push((R2() * 2000 - 1000).toFixed(3)); return a; })();
  let xk = 0;
  const R = rng(seed), nz = (a = 1) => (R() + R() + R() - 1.5) * a;     // 좁은 잡음
  const TOTAL = hours * 3600, CRUISE_ALT = 6000, V_R = 42, V_CR = 65, V_APP = 38;
  // 진출·귀환 시간을 빼고 남는 시간이 순항(시험점·경주로)
  const st = { ph: 'parked', v: 0, h: 0, vs: 0, hdg: 0, x: -400, y: -60, bank: 0, slip: 0, fuel: 520, tPh: 0, tgtH: CRUISE_ALT, tgtV: V_CR, tp: -1 };
  const out = fs.openSync(file, 'w');
  fs.writeSync(out, COLS.map(c => c[0]).concat(XN).join(',') + '\n');
  const t0 = 6 * 3600 + 30 * 60;                                       // 06:30 시작
  const n = Math.round(TOTAL / DT);
  let buf = [], pathBack = false, done = false, prevBank = 0, prevPitch = 0, prevHdg = 0, tTD = null, tLO = null;
  const setPh = (p, t) => { st.ph = p; st.tPh = t; };
  const toward = (cur, tgt, rate) => cur + Math.max(-rate * DT, Math.min(rate * DT, tgt - cur));
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
  for (let k = 0; k <= n; k++) {
    const t = k * DT, tr = t - st.tPh;
    let turnRate = 0;                                          // °/s
    const remain = TOTAL - t;
    switch (st.ph) {
      case 'parked': st.v = 0; if (t >= 240) setPh('taxi', t); break;
      case 'taxi': {                                           // 활주로 시단까지 (동쪽 → 북쪽으로 돌아 정렬)
        const tx = 0, ty = -60, dx = tx - st.x, dy = ty - st.y, d = Math.hypot(dx, dy);
        st.hdg = toward(st.hdg, (Math.atan2(dx, dy) / D2R + 360) % 360, 8);
        st.v = toward(st.v, d > 30 ? 6 : Math.max(0.8, d * 0.2), 1);
        if (d < 3) { st.v = 0; st.x = 0; st.y = -60; st.hdg = 0; setPh('hold', t); }
        break;
      }
      case 'hold': st.v = 0; st.hdg = 0; if (tr > 90) setPh('roll', t); break;
      case 'roll': st.v += 2.2 * DT; st.hdg = nz(0.02); if (st.v >= V_R) { tLO = t; setPh('climb', t); } break;
      case 'climb':
        st.vs = toward(st.vs, Math.min(6, (st.tgtH - st.h) * 0.02), 0.5); st.v = toward(st.v, 55, 0.3); st.hdg = toward(st.hdg, 30, 1);
        if (st.h >= CRUISE_ALT - 5) { st.vs = 0; setPh('outbound', t); }
        break;
      case 'outbound': {                                       // 시험 공역 A 점으로
        const dx = WP[0][0] - st.x, dy = WP[0][1] - st.y, e = angDiff((Math.atan2(dx, dy) / D2R + 360) % 360, st.hdg);
        turnRate = Math.max(-3, Math.min(3, e * 0.1)); st.hdg = (st.hdg + turnRate * DT + 360) % 360;
        st.vs = (CRUISE_ALT - st.h) * 0.05; st.v = toward(st.v, V_CR, 0.3);
        if (Math.hypot(dx, dy) < 1500) { setPh('cruise', t); st.tp = -1; st.wp = 1; }
        break;
      }
      case 'cruise': {
        const slot = Math.floor(tr / 1200), inSlot = tr - slot * 1200;
        if (slot !== st.tp) { st.tp = slot; st.tpStart = t; }
        const kind = TP[slot % TP.length];
        // 경주로: 시험 공역의 A ↔ B 를 오감 (도착 1.5 km 전에 다음 점으로), 360° 선회 시험점은 그 자리에서 왼쪽으로 한 바퀴
        { const w = WP[st.wp], dx = w[0] - st.x, dy = w[1] - st.y; if (Math.hypot(dx, dy) < 1500) st.wp = 1 - st.wp;
          const e = angDiff((Math.atan2(WP[st.wp][0] - st.x, WP[st.wp][1] - st.y) / D2R + 360) % 360, st.hdg);
          turnRate = kind === 'turn' && inSlot >= 300 && inSlot < 420 ? -3 : Math.max(-3, Math.min(3, e * 0.1)); }
        if (kind === 'climb' && inSlot < 900) st.tgtH = CRUISE_ALT + 500; else if (kind === 'descend' && inSlot < 900) st.tgtH = CRUISE_ALT - 500; else st.tgtH = CRUISE_ALT;
        st.tgtV = kind === 'speed' && inSlot >= 120 && inSlot < 840 ? V_CR + 18 * Math.sin((inSlot - 120) / 720 * 2 * Math.PI) : V_CR;
        st.slip = kind === 'slip' && inSlot >= 300 && inSlot < 600 ? 6 * Math.sin((inSlot - 300) / 300 * 2 * Math.PI) : 0;
        st.vs = toward(st.vs, Math.max(-5, Math.min(5, (st.tgtH - st.h) * 0.02)), 0.3);
        st.v = toward(st.v, st.tgtV, 0.4);
        st.hdg = (st.hdg + turnRate * DT + 360) % 360;
        // 남은 시간이 귀환 비행 + 접근에 필요한 시간이 되면 귀환
        const dHome = Math.hypot(st.x, st.y + 15000), need = dHome / (V_CR + 4) + 1800;
        if (remain < need + 900) setPh('return', t);
        break;
      }
      case 'return': {                                         // 활주로 남쪽 15 km (접근 시작점) 으로
        const fx = 0, fy = -15000, dx = fx - st.x, dy = fy - st.y, d = Math.hypot(dx, dy);
        const brg = (Math.atan2(dx, dy) / D2R + 360) % 360, e = angDiff(brg, st.hdg);
        turnRate = Math.max(-3, Math.min(3, e * 0.1)); st.hdg = (st.hdg + turnRate * DT + 360) % 360;
        const tgtH = Math.min(CRUISE_ALT, 600 + d * 0.06);       // 거리에 맞춰 강하
        st.vs = toward(st.vs, Math.max(-6, Math.min(2, (tgtH - st.h) * 0.02)), 0.3); st.v = toward(st.v, d < 8000 ? 45 : V_CR, 0.3);
        if (d < 400) setPh('final', t);
        break;
      }
      case 'final': {                                          // 중심선(x = 0)에 붙여 3° 강하
        const e = angDiff(Math.max(-30, Math.min(30, -st.x * 0.05)), st.hdg);
        turnRate = Math.max(-3, Math.min(3, e * 0.2)); st.hdg = (st.hdg + turnRate * DT + 360) % 360;
        const dTD = 250 - st.y, gs = Math.max(0, dTD) * Math.tan(3 * D2R);
        st.v = toward(st.v, V_APP, 0.3);
        // 3° 활강 경로를 따라가고(높으면 더 내려가고 낮으면 덜), 8 m 아래에서 플레어 → 접지 강하율 약 0.6 m/s
        const vsT = st.h > 8 ? -st.v * Math.tan(3 * D2R) + Math.max(-1.5, Math.min(1.5, (gs - st.h) * 0.08)) : -0.5 - st.h * 0.12;
        st.vs = toward(st.vs, vsT, st.h > 8 ? 0.5 : 1.5);
        if (st.h <= 0.02) { st.h = 0; st.vs = 0; tTD = t; setPh('rollout', t); }
        break;
      }
      case 'rollout': st.v = Math.max(5, st.v - 1.8 * DT); st.hdg = toward(st.hdg, 0, 1); if (st.v <= 5.01) setPh('taxiin', t); break;
      case 'taxiin': if (tr < 70) st.hdg = toward(st.hdg, 90, 5); st.v = tr < 120 ? 5 : toward(st.v, 0, 1); if (tr > 160) setPh('end', t); break;
      case 'end': st.v = 0; done = true; break;
    }
    if (st.h < 300 && (st.ph === 'climb' || st.ph === 'final')) st.slip = 0;
    // 적분
    const air = ['climb', 'outbound', 'cruise', 'return', 'final'].includes(st.ph);
    if (air) st.h = Math.max(0, st.h + st.vs * DT);
    const T = 288.15 - 0.0065 * (ELEV + st.h), sig = Math.pow(T / 288.15, 4.2559), P = 101325 * Math.pow(T / 288.15, 5.2559);
    const wSpd = air ? 8 + st.h / 600 : 3, wDir = 270 + 20 * Math.sin(t / 7200);   // 바람 (m/s, 부는 쪽에서)
    const tas = air ? st.v / Math.sqrt(sig) : st.v;
    const wx = -wSpd * Math.sin(wDir * D2R), wy = -wSpd * Math.cos(wDir * D2R);
    const vx = tas * Math.sin(st.hdg * D2R) + (air ? wx : 0), vy = tas * Math.cos(st.hdg * D2R) + (air ? wy : 0);
    st.x += vx * DT; st.y += vy * DT;
    const gsMs = Math.hypot(vx, vy);
    const bankTgt = air ? Math.atan(tas * turnRate * D2R / G0) / D2R : 0; st.bank = toward(st.bank, bankTgt, 5);
    const aoa = air || (st.ph === 'roll' && st.v > V_R - 5) ? Math.min(12, 2.2 * Math.pow(V_CR / Math.max(st.v, 30), 2)) : 0;
    const gam = air ? Math.asin(Math.max(-0.2, Math.min(0.2, st.vs / Math.max(tas, 1)))) / D2R : 0;
    const pitch = gam + aoa + (st.ph === 'roll' ? 0 : 0);
    const wow = !air && st.h <= 0 ? 1 : 0;
    const nzG = air ? 1 / Math.cos(st.bank * D2R) + (st.ph === 'final' ? 0 : 0) : 1;
    const thr = { parked: 0, taxi: 12, hold: 5, roll: 100, climb: 92, outbound: 70, cruise: 62 + (st.tgtV - V_CR) * 1.2 + st.vs * 3, return: 45 + st.vs * 4, final: 30, rollout: 0, taxiin: 10, end: 0 }[st.ph];
    const thrC = Math.max(0, Math.min(100, thr));
    const rpm = st.ph === 'parked' || st.ph === 'end' ? 0 : 1800 + thrC * 38;
    const ff = rpm ? 4 + thrC * 0.42 : 0; st.fuel = Math.max(0, st.fuel - ff * 0.72 / 3600 * DT);
    const sysm = st.ph === 'parked' ? '000' : st.ph === 'taxi' || st.ph === 'hold' || st.ph === 'taxiin' || st.ph === 'end' ? '001' : st.ph === 'roll' || st.ph === 'climb' ? '010' : st.ph === 'final' || st.ph === 'rollout' ? '100' : '011';
    const fcs = st.ph === 'parked' || st.ph === 'taxi' || st.ph === 'hold' ? 1 : st.ph === 'roll' || st.ph === 'climb' ? 2 : st.ph === 'final' ? 4 : st.ph === 'rollout' || st.ph === 'taxiin' || st.ph === 'end' ? 5 : 3;
    const brakeRel = tLO !== null && (tTD === null) ? 1 : st.ph === 'roll' ? 1 : 0;
    const lat = LAT0 + st.y / M_LAT, lon = LON0 + st.x / M_LON;
    const r = new Array(COLS.length).fill('');
    const put = (nm, v, d) => { r[CI[nm]] = typeof v === 'string' ? v : v.toFixed(d); };
    put('TIME', clock(t0 + t));
    put('PITCH_DEG', pitch + nz(0.08), 2); put('ROLL_DEG', st.bank + nz(0.1), 2);
    put('YAW_RATE_DPS', (angDiff(st.hdg, prevHdg) / DT) + nz(0.05), 3); put('PITCH_RATE_DPS', (pitch - prevPitch) / DT + nz(0.05), 3); put('ROLL_RATE_DPS', (st.bank - prevBank) / DT + nz(0.05), 3);
    put('NX_G', (st.ph === 'roll' ? 0.22 : st.ph === 'rollout' ? -0.18 : 0) + nz(0.01), 3); put('NY_G', st.slip * -0.01 + nz(0.01), 3); put('NZ_G', nzG + nz(air ? 0.04 : 0.01), 3);
    put('ELEV_DEG', -2 - aoa * 0.4 + nz(0.2), 2); put('AIL_L_DEG', st.bank * 0.15 + nz(0.1), 2); put('AIL_R_DEG', -st.bank * 0.15 + nz(0.1), 2); put('RUD_DEG', st.slip * 1.5 + nz(0.1), 2);
    put('WOW_NLG', String(wow && !(st.ph === 'roll' && st.v > V_R - 3) ? 1 : 0)); put('WOW_LMG', String(wow)); put('WOW_RMG', String(wow));
    if (k % 2 === 0) {
      const eas = st.v * 3.6;
      put('ADS 1 Airspeed', Math.max(0, eas + nz(0.4)), 2); put('ADS 2 Airspeed', Math.max(0, eas + 1.2 + nz(0.5)), 2);
      put('ADS 1_AOA', aoa + nz(0.1), 2); put('ADS 2_AOA', aoa + 0.3 + nz(0.12), 2); put('ADS 1_AOS', st.slip + nz(0.1), 2); put('ADS 2_AOS', st.slip - 0.2 + nz(0.12), 2);
      put('ADS 1_Pstatic', P / 100 + nz(0.05), 2); put('ADS 2_Pstatic', P / 100 + 0.3 + nz(0.05), 2);
      put('ADS 1 Mach', tas / Math.sqrt(1.4 * 287.05 * T), 4); put('ADS 2 Mach', tas / Math.sqrt(1.4 * 287.05 * T) + 0.001, 4);
      put('ALT_MSL', ELEV + st.h + nz(0.5), 1); put('VS_MPS', st.vs + nz(0.05), 2); put('HDG_DEG', (st.hdg + 360) % 360, 2);
    }
    if (k % 4 === 0) {
      if (st.h < 1500) put('RALT_alitu', Math.max(0, st.h + nz(0.15)), 2);
      put('BRAKE_REL', String(brakeRel)); put('ENG_RPM', rpm + (rpm ? nz(8) : 0), 0); put('ENG_MAP_KPA', rpm ? 35 + thrC * 0.6 * Math.max(0.45, P / 101325) + nz(0.3) : P / 1000, 1);
      put('ENG_EGT1_C', rpm ? 450 + thrC * 3.2 + nz(2) : 40, 1); put('ENG_EGT2_C', rpm ? 455 + thrC * 3.1 + nz(2) : 40, 1);
      put('ENG_CHT1_C', rpm ? 120 + thrC * 0.8 + nz(0.5) : 35, 1); put('ENG_CHT2_C', rpm ? 122 + thrC * 0.8 + nz(0.5) : 35, 1);
      put('ENG_FF_LPH', ff + (ff ? nz(0.2) : 0), 2); put('ENG_OILP_KPA', rpm ? 280 + rpm * 0.03 + nz(1) : 0, 1); put('ENG_OILT_C', rpm ? 85 + thrC * 0.15 + nz(0.3) : 30, 1);
      put('PROP_PITCH_DEG', rpm ? 12 + st.v * 0.25 : 0, 1); put('THR_LVR_PCT', thrC, 1); put('FLAP_DEG', st.ph === 'roll' || (st.ph === 'climb' && st.h < 300) ? 10 : st.ph === 'final' ? 20 : 0, 0);
    }
    if (k % 20 === 0) {
      put('GPS_TIME', clock(t0 + t)); put('GPS_LAT', lat + nz(2e-7), 8); put('GPS_LON', lon + nz(2e-7), 8); put('GPS_GS_KMH', gsMs * 3.6 + nz(0.1), 3); put('GPS_ALT', ELEV + st.h + 28 + nz(1.5), 1);
      put('GPS_NSAT', String(12 + Math.round(nz(1.5)))); const tat = T - 273.15 + tas * tas / 2010;
      put('ADS 1_TAT', tat + nz(0.1), 2); put('ADS 2_TAT', tat + 0.4 + nz(0.1), 2); put('OAT_C', T - 273.15 + nz(0.1), 2);
      put('WIND_SPD_KMH', wSpd * 3.6, 1); put('WIND_DIR_DEG', wDir % 360, 1); put('FUEL_QTY_KG', st.fuel, 2);
      put('BUS_V', 28.1 + nz(0.05), 2); put('BUS_A', 42 + (rpm ? 6 : 0) + nz(0.5), 2); put('BATT_V', 25.6 + (rpm ? 1.2 : 0) + nz(0.03), 2);
      put('HYD_P_KPA', rpm ? 20500 + nz(40) : 0, 0); put('DL_RSSI_DBM', -55 - 20 * Math.log10(1 + Math.hypot(st.x, st.y) / 1000) + nz(1), 1);
      put('FCS_MODE', String(fcs)); put('SYS_MODE', sysm); put('GEAR_DN', '1'); put('AVB_TEMP_C', 35 - (air ? st.h / 400 : 0) + nz(0.2), 1);
    }
    prevBank = st.bank; prevPitch = pitch; prevHdg = st.hdg;
    if (extra) { for (let j = 0; j < extra; j++) r.push(XP[(xk = (xk + 2654435761) >>> 0) & 4095]); }
    buf.push(r.join(','));
    if (buf.length >= 20000) { fs.writeSync(out, buf.join('\n') + '\n'); buf = []; }
    if (done && st.ph === 'end' && t - st.tPh > 60) break;
  }
  if (buf.length) fs.writeSync(out, buf.join('\n') + '\n');
  fs.closeSync(out);
  return { cols: COLS.length + extra, size: fs.statSync(file).size, tLO, tTD, end: st.ph, dur: tTD };
}
module.exports = { writeLongFlight, LONG_COLS: COLS.map(c => c[0]), LONG_RWY: { lat: LAT0, lon: LON0, hdg: 0, elev: ELEV } };

if (require.main === module) {
  const f = process.argv[2] || 'flight-12h.csv', h = +process.argv[3] || 12, s = +process.argv[4] || 20261204, x = +process.argv[5] || 0;
  const t = Date.now(), r = writeLongFlight(f, h, s, { extra: x });
  console.log(`${f}: ${h} h, 열 ${r.cols}개, ${(r.size / 1048576).toFixed(0)} MB, 이륙 ${clock(6.5 * 3600 + r.tLO)}, 접지 ${r.tTD !== null ? clock(6.5 * 3600 + r.tTD) : '없음'}, 마지막 단계 ${r.end}, ${((Date.now() - t) / 1000).toFixed(1)} s`);
}
