'use strict';
/* 0.99.0 (사용자: 샘플을 더 자세히 · 약 5시간 · 5000 m · 임무 중 여러 조종방식 · 내려오는 상태정보와 통제명령): 5시간 임무 샘플.
 * 파일 5개: 비행제어 10 Hz, 통제명령(지상 → 비행체) 5 Hz, 상태정보(비행체 → 지상) 1 Hz, 엔진·연료 2 Hz, GNSS 5 Hz(GPS 시각 +18 s).
 * 비행: 지상대기 → 점검(조종면 작동 · 엔진 출력 점검) → 활주이동 → 자동이륙 → 점항법 상승(1500 m)
 *   → 노브 시험 카드(방위 · 고도 · 속도 계단, 경사 20/30/45° 선회, 피치 · 롤 이중 입력, 일정 상승 · 강하, 저속 비행)
 *   → 점항법 상승(3000 m) → 자동임무 장주 → 노브 상승(5000 m) → 점항법 순항(착빙 구간 · 제빙) → 카메라 유도 선회(4500 m)
 *   → 노브 사각 선회 · 속도 변화 → 점항법 강하(3000 m) → 자동임무 8자 비행 → 강하(2000 m) → 카메라 유도(GNSS 나쁨 90 s)
 *   → 자동귀환 장주 → 자동착륙 접근 → 30 m 복행 → 다시 장주 → 자동착륙 · 접지 → 활주중지 → 활주이동 → 비행종료.
 * 통제명령 값(고도 · 속도(EAS) · 수직 속도 · 방위 · 피치 · 롤 · 스로틀 · 조종면 · 조종방식)을 비행체가 늦게 따라가므로 명령 · 응답 비교가 됩니다.
 * 난수 씨앗 고정이라 언제 만들어도 같은 자료. makeSample · makeSampleLong(회귀 시험 기준)은 그대로 둔다. */
const MIS_MODES = { idle: 96, chk: 16, taxi: 80, ato: 82, knob: 32, wpt: 48, cam: 64, auto: 85, rtb: 86, ald: 83, ga: 84, stop: 87, end: 89 };
const MIS_W = { dt: 0.05, lat0: 37.8638, lon0: 127.1760, elev: 150, rwy: 310, D: Math.PI / 180, t0: 40 * 60 };
const misClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const misAng = (a, b) => ((a - b + 540) % 360) - 180;
const misStep = (cur, tgt, r) => cur + misClamp(tgt - cur, -r * MIS_W.dt, r * MIS_W.dt);
/* [단계, 조종방식, 체계모드] 순서대로 (복행 ga 는 final 에서 따로 감) */
const MIS_FLOW = [['idle', 'idle', 0], ['chk', 'chk', 1], ['taxi', 'taxi', 1], ['hold', 'ato', 2], ['roll', 'ato', 2], ['climb0', 'ato', 2],
  ['climb1', 'wpt', 2], ['knob1', 'knob', 3], ['climb3', 'wpt', 3], ['auto3', 'auto', 3], ['climb5', 'knob', 3], ['cruise5', 'wpt', 3],
  ['cam5', 'cam', 3], ['knob5', 'knob', 3], ['desc3', 'wpt', 3], ['fig8', 'auto', 3], ['desc2', 'wpt', 3], ['cam2', 'cam', 3],
  ['rtb', 'rtb', 3], ['final', 'ald', 4], ['ga', 'ga', 4], ['ldroll', 'ald', 4], ['stopr', 'stop', 1], ['taxiin', 'taxi', 1], ['stop', 'end', 0]];
const MIS_AIR = new Set(['climb0', 'climb1', 'knob1', 'climb3', 'auto3', 'climb5', 'cruise5', 'cam5', 'knob5', 'desc3', 'fig8', 'desc2', 'cam2', 'rtb', 'final', 'ga']);
/* 노브 시험 카드 (1500 m): [시작 s, 끝 s, 명령] — dh 는 기준 방위에 더하는 값 */
const MIS_CARD = [[120, 180, { dh: 30 }], [180, 240, { dh: -30 }], [300, 400, { alt: 1650 }], [480, 560, { eas: 230 }], [560, 640, { eas: 175 }],
  [660, 760, { rollOv: 20 }], [760, 840, { rollOv: -30 }], [840, 900, { rollOv: 45 }], [920, 922, { dp: 4 }], [922, 924, { dp: -4 }],
  [960, 962, { rollOv: 15 }], [962, 964, { rollOv: -15 }], [1000, 1060, { vsOv: 3 }], [1060, 1120, { vsOv: -3 }], [1200, 1320, { eas: 160 }]];

function misRng(seed) {
  let s = seed;
  const rand = () => { s = (s + 0x6D2B79F5) | 0; let z = Math.imul(s ^ (s >>> 15), 1 | s); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  return { rand, rnd: a => (rand() - 0.5) * 2 * a };
}
/* 바람: 600 m 아래는 지상풍 320° 20 km/h, 위로 갈수록 세지고(5000 m 에서 60 km/h) 290° 쪽으로 돎 */
function misWind(hm) { const f = misClamp((hm - 600) / 4400, 0, 1); return { s: (20 + 40 * f) / 3.6, d: 320 - 30 * f }; }
const misSig = hm => Math.pow(1 - 2.2558e-5 * hm, 4.2559);
/* 활주 시작점 기준 (앞 a m · 오른쪽 b m) */
function misP(q, a, b) { const D = MIS_W.D, r = MIS_W.rwy; return [q.rs[0] + a * Math.sin(r * D) + b * Math.cos(r * D), q.rs[1] + a * Math.cos(r * D) - b * Math.sin(r * D)]; }
const misCtr = (q, nm) => ({ c1: misP(q, -6000, -14000), c2: misP(q, -26000, -14000), c3: misP(q, -48000, -4000) })[nm];
function misAim(q, c, pt) { c.hdg = (Math.atan2(pt[0] - q.x, pt[1] - q.y) / MIS_W.D + 360) % 360; return Math.hypot(pt[0] - q.x, pt[1] - q.y); }
function misGo(q, c, nm) {
  const f = MIS_FLOW.find(r => r[0] === nm);
  q.st = nm; q.ts = q.t; q.wps = null; q.wpi = 0; q.hb = NaN; c.mode = MIS_MODES[f[1]]; q.sys = f[2];
}
function misNext(q, c) { const i = MIS_FLOW.findIndex(r => r[0] === q.st); misGo(q, c, MIS_FLOW[i + 1][0]); }
/* 점 목록 따라가기 (점 번호 base + i) */
function misWps(q, c, mk, base, r = 600) {
  if (!q.wps) q.wps = mk();
  const d = misAim(q, c, q.wps[q.wpi]); c.wpt = base + q.wpi;
  if (d < r) q.wpi = (q.wpi + 1) % q.wps.length;
}
/* 기준 방위: 구역 가운데에서 R 밖으로 나가면 가운데로 돌림 (시험 구역 안에서 왕복) */
function misHb(q, ctr, R) { const b = (Math.atan2(ctr[0] - q.x, ctr[1] - q.y) / MIS_W.D + 360) % 360; if (!isFinite(q.hb) || Math.hypot(ctr[0] - q.x, ctr[1] - q.y) > R) q.hb = b; return q.hb; }
/* 선회 비행(카메라 유도): 시계 방향, 반지름 R */
function misOrbit(q, c, ctr, R) {
  const d = misAim(q, c, ctr), brg = c.hdg; c.hdg = (brg - 90 + misClamp((d - R) * 0.03, -40, 40) + 360) % 360; c.bank = 30;
  c.pan = misAng(brg, q.hdg); c.tilt = -Math.atan2(q.h, Math.max(d, 1)) / MIS_W.D; c.zoom = 4; c.rec = 1;
}
const misPattern = (q, first) => (first ? [] : [misP(q, 4000, 0)]).concat([misP(q, 3000, 3500), misP(q, -5000, 3500), misP(q, -9000, 1800), misP(q, -7500, 0)]);

/* ── 지상 단계 ── */
const MIS_GND = {
  idle: (q, c, e) => { q.v = 0; q.brake = 0; q.pT = 0.08; if (e > 20) q.eng = true; if (e > 60) misNext(q, c); },
  chk: (q, c, e) => {
    q.v = 0; q.brake = 0; q.pT = e > 100 && e < 130 ? 0.65 : 0.08; const w = Math.sin(2 * Math.PI * (e - 10) / 8) * 15;
    if (e >= 10 && e < 34) c.elev = w; if (e >= 34 && e < 58) c.ail = w; if (e >= 58 && e < 82) c.rud = w;
    if (e > 150) misNext(q, c);
  },
  taxi: (q, c, e) => {
    q.brake = 1; q.pT = 0.18; q.flap = 10; q.v = misStep(q.v, 4.2, 0.8);
    q.rate = e >= 20 && e < 35 ? 3 : e >= 60 && e < 75 ? -3 : e > 90 && Math.abs(misAng(MIS_W.rwy, q.hdg)) > 2 ? 2 * Math.sign(misAng(MIS_W.rwy, q.hdg)) : 0;
    if (e > 110) misNext(q, c);
  },
  hold: (q, c, e) => { q.brake = 0; q.pT = 0.08; q.v = misStep(q.v, 0, 1.5); q.rate = misClamp(misAng(MIS_W.rwy, q.hdg), -2, 2); if (e > 12) { misNext(q, c); q.rs = [q.x, q.y]; } },
  roll: (q, c) => {
    q.brake = 1; q.pT = 1; q.v += 2.4 * MIS_W.dt; q.pitch = q.v > 38 ? misStep(q.pitch, 8, 3) : 0; c.hdg = MIS_W.rwy;
    if (q.v >= 42) { const w = misWind(MIS_W.elev); q.v += w.s * Math.cos((w.d - q.hdg) * MIS_W.D); misNext(q, c); }
  },
  ldroll: (q, c) => { q.brake = 0; q.pT = 0.05; q.v = misStep(q.v, 0, 3); q.pitch = misStep(q.pitch, 0, 3); if (q.v < 6) misNext(q, c); },
  stopr: (q, c, e) => { q.flap = 0; q.pT = 0.08; q.v = misStep(q.v, 0, 1.5); if (e > 6) misNext(q, c); },
  taxiin: (q, c, e) => { q.brake = 1; q.pT = 0.18; q.v = misStep(q.v, 4, 0.8); q.rate = e > 10 && e < 40 ? 3 : 0; if (e > 55) misNext(q, c); },
  stop: (q, c, e) => { q.brake = 0; q.pT = 0.08; q.v = misStep(q.v, 0, 1.5); if (e > 10) q.eng = false; if (e > 30) q.st = 'done'; },
};
/* ── 공중 단계: 명령(c)만 정하고 움직임은 misFly ── */
function misKnob1(q, c, e) {
  const ctr = misCtr(q, 'c1'), hb = misHb(q, ctr, 5000); c.alt = 1500; c.eas = 200; c.bank = 25;
  let dh = 0;
  for (const [a, b, o] of MIS_CARD) if (e >= a && e < b) { Object.assign(c, o); if (o.dh) dh = o.dh; }
  c.hdg = (hb + dh + 360) % 360;
  if (e > 1500) misNext(q, c);
}
const MIS_AIRF = {
  climb0: (q, c) => { c.alt = MIS_W.elev + 1500; c.eas = 198; c.hdg = MIS_W.rwy; c.bank = 15; if (q.h > 150) misNext(q, c); },
  climb1: (q, c) => { q.sys = q.h > 300 ? 3 : 2; q.flap = q.h > 200 ? 0 : 10; c.alt = 1500; c.eas = 200; c.wpt = 1; if (misAim(q, c, misCtr(q, 'c1')) < 3000) misNext(q, c); },
  knob1: misKnob1,
  climb3: (q, c, e) => { c.alt = 3000; c.eas = 200; c.wpt = 2; const d = misAim(q, c, misCtr(q, 'c2')); if ((Math.abs(q.hm - 3000) < 15 && d < 8000) || e > 1800) misNext(q, c); },
  auto3: (q, c, e) => {
    c.alt = 3000; c.eas = 210; const m = misCtr(q, 'c2');
    misWps(q, c, () => [[m[0] + 4000, m[1] + 1500], [m[0] + 4000, m[1] - 1500], [m[0] - 4000, m[1] - 1500], [m[0] - 4000, m[1] + 1500]], 101);
    if (e > 2700) misNext(q, c);
  },
  climb5: (q, c, e) => { c.alt = 5000; c.eas = 190; c.bank = 20; c.hdg = misHb(q, misCtr(q, 'c3'), 8000); if (Math.abs(q.hm - 5000) < 15 || e > 1800) misNext(q, c); },
  cruise5: (q, c, e) => {
    c.alt = 5000; c.eas = 190; const m = misCtr(q, 'c3'); q.ice = e >= 1500 && e < 2100;
    misWps(q, c, () => [0, 1, 2, 3, 4].map(i => [m[0] + 15000 * Math.sin(i * 72 * MIS_W.D), m[1] + 15000 * Math.cos(i * 72 * MIS_W.D)]), 201, 900);
    if (e > 4200) { q.ice = false; misNext(q, c); }
  },
  cam5: (q, c, e) => { c.alt = 4500; c.eas = 170; misOrbit(q, c, misCtr(q, 'c3'), 2500); if (e > 1800) misNext(q, c); },
  knob5: (q, c, e) => {
    if (!isFinite(q.hb)) q.hb = Math.round(q.hdg / 10) * 10;
    c.alt = 4500; c.eas = e >= 300 && e < 420 ? 220 : e >= 420 && e < 540 ? 160 : 190; c.hdg = (q.hb + 90 * Math.min(4, Math.floor(e / 180))) % 360;
    if (e > 900) misNext(q, c);
  },
  desc3: (q, c, e) => { c.alt = 3000; c.eas = 200; c.wpt = 3; misAim(q, c, misCtr(q, 'c2')); if (Math.abs(q.hm - 3000) < 15 || e > 1500) misNext(q, c); },
  fig8: (q, c, e) => {
    c.alt = 3000; c.eas = 200; const m = misCtr(q, 'c2'), K = [[0, 0], [3, 2], [6, 0], [3, -2], [0, 0], [-3, 2], [-6, 0], [-3, -2]];
    misWps(q, c, () => K.map(([a, b]) => [m[0] + a * 1000, m[1] + b * 1000]), 301, 400);
    if (e > 1800) misNext(q, c);
  },
  desc2: (q, c, e) => { c.alt = 2000; c.eas = 190; c.wpt = 4; const d = misAim(q, c, misCtr(q, 'c1')); if ((Math.abs(q.hm - 2000) < 15 && d < 6000) || e > 1500) misNext(q, c); },
  cam2: (q, c, e) => {
    c.alt = 2000; c.eas = 160; misOrbit(q, c, misCtr(q, 'c1'), 2000); q.bad = e >= 400 && e < 490;
    if (e > 1200) { q.bad = false; misNext(q, c); q.wps = misPattern(q, true); }
  },
  rtb: (q, c) => {
    q.sys = q.wpi > 0 ? 4 : 3; q.flap = q.wpi > 1 ? 10 : 0; c.eas = q.wpi > 1 ? 170 : 210; c.alt = MIS_W.elev + (q.wpi > 0 ? 420 : 900); c.wpt = 401 + q.wpi;
    if (misAim(q, c, q.wps[q.wpi]) < (q.wpi === q.wps.length - 1 ? 300 : 500)) { q.wpi++; if (q.wpi >= q.wps.length) misNext(q, c); }
  },
  ga: (q, c, e) => {
    q.flap = 10; c.eas = 198; c.alt = MIS_W.elev + 420; c.wpt = 501 + q.wpi; if (!q.wps) q.wps = misPattern(q, false);
    if (misAim(q, c, q.wps[q.wpi]) < 500) { q.wpi++; if (q.wpi >= q.wps.length) { misGo(q, c, 'final'); return; } }
    if (e > 40) c.mode = MIS_MODES.rtb;
  },
};
/* 자동착륙 접근 (3° 활공각 · 크랩각 · 30 m 에서 한 번 복행 · 접지 때 좌 주륜 먼저) */
function misFinal(q, c) {
  const D = MIS_W.D, r = MIS_W.rwy, ux = Math.sin(r * D), uy = Math.cos(r * D), rx = Math.cos(r * D), ry = -Math.sin(r * D), w = misWind(MIS_W.elev);
  const wx = -w.s * Math.sin(w.d * D), wy = -w.s * Math.cos(w.d * D), TD = misP(q, 350, 0);
  const along = (q.x - TD[0]) * ux + (q.y - TD[1]) * uy, xt = (q.x - q.rs[0]) * rx + (q.y - q.rs[1]) * ry;
  q.flap = 20; q.v = misStep(q.v, 42, 0.5);
  const crab = -Math.asin(misClamp((wx * rx + wy * ry) / Math.max(q.v, 20), -0.5, 0.5)) / D;
  c.hdg = (r + crab + misClamp(-xt * 0.06, -30, 30) + 360) % 360; q.rate = misClamp(misAng(c.hdg, q.hdg) * 0.5, -3, 3);
  const hg = -along * Math.tan(3 * D), vsT = q.h > 8 ? misClamp(-q.v * Math.tan(3 * D) + 0.08 * (hg - q.h), -5, 1) : -0.6;
  q.vs = misStep(q.vs, vsT, 1); q.pitch = misStep(q.pitch, q.h > 8 ? 2 : 5, 2);
  c.alt = MIS_W.elev + Math.max(0, hg); c.vs = vsT; c.eas = 42 * 3.6 * Math.sqrt(misSig(q.hm)); c.wpt = 0;
  if (!q.gaDone && q.h < 30) { q.gaDone = true; misGo(q, c, 'ga'); return; }
  if (q.h <= 0.05 && along > -200) { q.h = 0; q.vs = 0; q.bounce = q.t; q.tdT = q.t; q.v = Math.hypot(q.v * Math.sin(q.hdg * D) + wx, q.v * Math.cos(q.hdg * D) + wy); misGo(q, c, 'ldroll'); }
}
/* 공중 움직임: 명령을 늦게 따라감 (경사 → 선회율, 고도 오차 → 수직 속도, EAS → TAS) */
function misFly(q, c) {
  const D = MIS_W.D, sig = misSig(q.hm);
  const rollT = isFinite(c.rollOv) ? c.rollOv : misClamp(misAng(c.hdg, q.hdg) * 1.2, -c.bank, c.bank);
  c.roll = rollT; q.roll = misStep(q.roll, rollT, 10);
  q.rate = 9.81 * Math.tan(q.roll * D) / Math.max(q.v, 20) / D;
  const vsT = isFinite(c.vsOv) ? c.vsOv : misClamp((c.alt - q.hm) * 0.03, -6, 5.5 * (1 - q.hm / 9000));
  c.vs = vsT; q.vs = misStep(q.vs, vsT + 0.8 * q.v * Math.sin(c.dp * D), c.dp ? 3 : 1);
  q.v = misStep(q.v, c.eas / 3.6 / Math.sqrt(sig), 0.5);
  c.thr = 100 * misClamp(0.30 + 0.010 * (q.v - 50) + 0.07 * q.vs + 0.10 * q.hm / 5000 + 0.3 * (q.nz - 1) + 0.05 * (c.eas / 3.6 / Math.sqrt(sig) - q.v), 0.08, 1);
  q.pT = c.thr / 100;
  const pitchT = q.aoa + Math.asin(misClamp(q.vs / Math.max(q.v, 20), -0.5, 0.5)) / D + c.dp;
  c.pitch = pitchT; q.pitch = misStep(q.pitch, pitchT, 4);
}
/* 자세 · 위치 적분 */
function misKin(q, fly) {
  const D = MIS_W.D, dt = MIS_W.dt;
  if (!fly) { const rc = q.air ? misClamp(Math.atan(q.v * q.rate * D / 9.81) / D, -35, 35) : 0; q.roll = misStep(q.roll, rc, 8); }
  q.hdg = (q.hdg + q.rate * dt + 360) % 360; q.h = Math.max(0, q.h + q.vs * dt); q.hm = MIS_W.elev + q.h;
  let gx = q.v * Math.sin(q.hdg * D), gy = q.v * Math.cos(q.hdg * D);
  if (q.air && q.h > 0.05) { const w = misWind(q.hm); gx -= w.s * Math.sin(w.d * D); gy -= w.s * Math.cos(w.d * D); }
  q.gx = gx; q.gy = gy; q.x += gx * dt; q.y += gy * dt;
}
/* 엔진 · 연료 · 전원 */
function misEngine(q) {
  const dt = MIS_W.dt, p = q.eng ? q.pT : 0;
  q.p = misStep(q.p, p, 0.3); q.trq = misStep(q.trq, 5 + 95 * q.p, 20); q.rpm = misStep(q.rpm, q.eng ? 1400 + 1100 * q.p : 0, 400);
  q.oat = 12 - 6.5 * q.hm / 1000; q.ffL = q.rpm > 300 ? 20 + 140 * q.p : 0; q.ftmp += (q.oat + 8 - q.ftmp) * dt / 1200;
  const a = 594.5418 / 640000, dT = q.ftmp - 15, rho = 800 * Math.exp(-a * dT * (1 + 0.8 * a * dT)), kg = q.ffL * rho / 1000 / 3600 * dt;
  q.fl -= 0.4 * kg; q.fr -= 0.4 * kg; q.fc -= 0.2 * kg;
  if (q.ice) q.deice = Math.max(0, q.deice - 0.004 * dt);
  q.cht += (90 + 80 * q.p + 0.3 * q.oat - q.cht) * dt / (q.rpm > 300 ? 120 : 600); q.oilT += ((q.rpm > 300 ? 60 + 40 * q.p : q.oat) - q.oilT) * dt / 400;
  q.batt = q.rpm > 1200 ? Math.min(98, q.batt + 0.02 * dt) : Math.max(0, q.batt - (q.eng ? 0.004 : 0.002) * dt);
}
/* 대기자료 · 하중 */
function misAir(q) {
  const sig = misSig(q.hm), w = misWind(q.hm), hw = w.s * Math.cos((w.d - q.hdg) * MIS_W.D);
  q.tasK = q.air ? q.v * 3.6 : Math.max(0, q.v + hw) * 3.6; q.easK = q.tasK * Math.sqrt(sig);
  q.nz = q.air ? 1 / Math.cos(q.roll * MIS_W.D) : 1 + (q.tdT > 0 && q.t - q.tdT < 0.25 ? 0.45 : 0);
  const em = Math.max(q.easK / 3.6, 20);
  q.aoa = q.air ? misClamp(1 + 3 * (55 / em) ** 2 * q.nz, -2, 14) : q.pitch;
}

/* 열 이름 */
const MIS_FCC_H = ['TIME_UTC', 'ADC_ALT_MSL_m', 'ADC_EAS_kmh', 'ADC_CAS_kmh', 'ADC_TAS_kmh', 'ADC_MACH', 'ADC_AOA_deg', 'ADC_AOS_deg', 'ADC_VS_m/s', 'ADC_OAT_C', 'RAD_ALT_m',
  'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FLAP_deg', 'FLT_CTRL_MODE', 'SYS_MODE', 'AHRS_PITCH_deg', 'AHRS_ROLL_deg', 'AHRS_HDG_deg',
  'BODY_RATE_P_dps', 'BODY_RATE_Q_dps', 'BODY_RATE_R_dps', 'ACC_NX_g', 'ACC_NY_g', 'AHRS_NZ_g', 'SURF_ELEV_deg', 'SURF_AIL_deg', 'SURF_RUD_deg', 'WIND_SPD_kmh', 'WIND_DIR_deg'];
const MIS_CMD_H = ['TIME_UTC', 'CMD_SEQ', 'CMD_MODE', 'ALT_CMD_m', 'SPD_CMD_kmh', 'VS_CMD_m/s', 'HDG_CMD_deg', 'PITCH_CMD_deg', 'ROLL_CMD_deg', 'THR_CMD_pct',
  'ELEV_CMD_deg', 'AIL_CMD_deg', 'RUD_CMD_deg', 'WPT_ID', 'GMB_PAN_CMD_deg', 'GMB_TILT_CMD_deg', 'ZOOM_CMD', 'REC_CMD'];
const MIS_STAT_H = ['TIME_UTC', 'GEN_VOLT_V', 'BUS_VOLT_V', 'BUS_AMP_A', 'INS_STAT', 'GNSS_FIX', 'LINK_RSSI_dBm', 'LINK_QUAL_pct', 'LINK_DELAY_ms', 'CAUTION_WORD', 'WARNING_WORD',
  'EO_PWR', 'IR_PWR', 'GMB_PAN_deg', 'GMB_TILT_deg', 'CAM_ZOOM', 'REC_ON', 'PITOT_HEAT', 'ICE_DET', 'DEICE_ON', 'NAV_LIGHT', 'STROBE', 'XPDR_CODE', 'FCC_TEMP_C', 'CPU_LOAD_pct'];
const MIS_ENG_H = ['TIME_UTC', 'ENG_RPM', 'ENG_TRQ_pct', 'THR_LEVER_pct', 'FUEL_FLOW_LPH', 'FUEL_TEMP_C', 'FUEL_QTY_L_kg', 'FUEL_QTY_C_kg', 'FUEL_QTY_R_kg', 'FUEL_QTY_TOT_kg', 'DEICE_QTY_L',
  'PAYLOAD_1_WT_kg', 'PAYLOAD_2_WT_kg', 'PAYLOAD_3_WT_kg', 'PAYLOAD_4_WT_kg', 'BATT_SOC_pct', 'OIL_TEMP_C', 'OIL_PRESS_bar', 'CHT_C', 'EGT_C'];
const MIS_GPS_H = ['GPS_TIME', 'GPS_TOW_s', 'GPS_LAT_deg', 'GPS_LON_deg', 'GPS_ALT_WGS84_m', 'GPS_GND_SPD_kmh', 'GPS_VEL_N_kmh', 'GPS_VEL_E_kmh', 'GPS_NUM_SATS', 'GPS_HDOP'];
const misClk = s => { const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`; };
const misF = (v, n) => v.toFixed(n);

function misWow(q) {
  let wl = q.air && q.h > 0.05 ? 0 : 1, wr = wl;
  const wn = (q.air && q.h > 0.05) || q.pitch > 1.5 ? 0 : 1;
  if (q.bounce > 0) { if (q.t - q.bounce < 0.15) wr = 0; if (q.t - q.bounce > 0.3 && q.t - q.bounce < 0.5) wl = wr = 0; }
  return [q.st === 'climb0' && q.h <= 0.05 ? 0 : wn, wl, wr];
}
function misFccRow(q, c, R, clk) {
  const { rnd } = R, D = MIS_W.D, gnd = q.easK < 60, hm = q.hm, w = misWind(hm), ww = misWow(q);
  const P = (q.roll - q.pr) / 0.1, Q = (q.pitch - q.pp) / 0.1 * Math.cos(q.roll * D), Rr = q.rate * Math.cos(q.roll * D), nx = (q.v - q.pv) / 0.1 / 9.81 + Math.sin(q.pitch * D);
  q.pr = q.roll; q.pp = q.pitch; q.pv = q.v;
  const surf = [-(1.5 + 0.4 * (q.aoa - 4)) + 0.8 * (c.pitch - q.pitch), 0.25 * (c.roll - q.roll), q.air ? 0.1 * Rr : 0.1 * q.rate];
  if (!q.air) { surf[0] = c.elev; surf[1] = c.ail; surf[2] = c.rud + 0.1 * q.rate; }
  c.elev = surf[0]; c.ail = surf[1]; c.rud = surf[2];
  return [clk, misF(hm + rnd(0.3), 2), misF(Math.max(0, q.easK + rnd(0.5)), 2), misF(Math.max(0, q.easK * (1.004 + hm / 2e5) + rnd(0.5)), 2), misF(Math.max(0, q.tasK + rnd(0.5)), 2),
    misF(Math.max(0, q.tasK / 3.6 / (20.05 * Math.sqrt(273.15 + q.oat))), 4), misF(gnd ? 0 : q.aoa + rnd(0.15), 2), misF(gnd ? 0 : rnd(0.4) + q.roll * 0.02, 2),
    misF(q.vs + rnd(0.05), 3), misF(q.oat + rnd(0.1), 2), q.h < 1500 ? misF(q.h + 0.4 + rnd(0.1), 2) : '', ...ww, q.brake, q.flap, q.mode, q.sys,
    misF(q.pitch + rnd(0.1), 2), misF(q.roll + rnd(0.1), 2), misF((q.hdg + rnd(0.08) + 360) % 360, 2), misF(P + rnd(0.3), 2), misF(Q + rnd(0.3), 2), misF(Rr + rnd(0.2), 2),
    misF(nx + rnd(0.01), 3), misF(rnd(0.01), 3), misF(q.nz + rnd(0.02), 3), misF(surf[0] + rnd(0.2), 2), misF(misClamp(surf[1] + rnd(0.2), -15, 15), 2), misF(surf[2] + rnd(0.3), 2),
    q.k % 20 === 0 && q.easK > 80 ? misF(w.s * 3.6 + rnd(1.5), 1) : '', q.k % 20 === 0 && q.easK > 80 ? misF((w.d + rnd(4) + 360) % 360, 1) : ''].join(',');
}
function misCmdRow(q, c, clk) {
  const key = [c.mode, Math.round(c.alt), Math.round(c.eas), Math.round(c.hdg), c.wpt, c.rec].join('|');
  if (key !== q.cmdKey) { q.cmdKey = key; q.seq++; }
  return [clk, q.seq, c.mode, misF(c.alt, 1), misF(c.eas, 1), misF(c.vs, 2), misF(c.hdg, 1), misF(c.pitch, 2), misF(c.roll, 2), misF(q.thrC, 1),
    misF(c.elev, 2), misF(c.ail, 2), misF(c.rud, 2), c.wpt, misF(c.pan, 1), misF(c.tilt, 1), c.zoom, c.rec].join(',');
}
function misStatRow(q, c, R, clk) {
  const { rnd } = R, dist = Math.hypot(q.x, q.y) / 1000, gen = q.rpm > 1200, cam = c.rec === 1, qual = misClamp(100 - Math.max(0, dist - 45) * 3 + rnd(2), 5, 100);
  const fuel = q.fl + q.fc + q.fr, caut = (q.ice ? 1 : 0) | (fuel < 80 ? 2 : 0) | (qual < 70 ? 4 : 0) | (q.bad ? 8 : 0);
  const amp = 14 + (cam ? 6 : 0) + (q.ice ? 12 : 0) + (q.oat < 5 && q.air ? 4 : 0) + rnd(0.5);
  q.pan = misStep(q.pan, c.pan, 30); q.tilt = misStep(q.tilt, c.tilt, 30);
  return [clk, misF(gen ? 28.2 + rnd(0.1) : 0, 2), misF(gen ? 28.0 + rnd(0.1) : 24.6 - 0.02 * (100 - q.batt) + rnd(0.05), 2), misF(q.eng ? amp : 3 + rnd(0.2), 1),
    q.t < 120 ? 0 : q.bad ? 2 : 1, q.bad ? 2 : 3, misF(-40 - 20 * Math.log10(1 + dist) + rnd(2), 1), misF(qual, 0), misF(35 + dist * 0.6 + rnd(3), 0), caut, 0,
    ...misStatSw(q, c, R)].join(',');
}
/* 상태정보 뒤쪽: 임무장비 · 가열 · 등화 · 응답기 · 비행제어 컴퓨터 */
function misStatSw(q, c, R) {
  const { rnd } = R, cam = c.rec === 1;
  return [q.air ? 1 : 0, q.air && q.oat < 0 ? 1 : 0, misF(c.pan + rnd(0.2), 1), misF(c.tilt + rnd(0.2), 1), c.zoom, c.rec, q.air && q.oat < 5 ? 1 : 0, q.ice ? 1 : 0, q.ice ? 1 : 0,
    q.eng ? 1 : 0, q.air ? 1 : 0, 3401, misF(35 + 0.2 * q.oat + 5 * q.p + rnd(0.3), 1), misF(38 + (cam ? 12 : 0) + (q.air ? 6 : 0) + rnd(4), 0)];
}
function misEngRow(q, R, clk) {
  const { rnd } = R, sl = misClamp(q.roll * 0.04, -1.5, 1.5), on = q.rpm > 300;
  return [clk, misF(q.rpm, 0), misF(on ? q.trq : 0, 1), misF(q.p * 100, 1), misF(q.ffL + (q.ffL ? rnd(2) : 0), 1), misF(q.ftmp, 2),
    misF(q.fl - sl + rnd(0.3), 2), misF(q.fc + rnd(0.2), 2), misF(q.fr + sl + rnd(0.3), 2), misF(q.fl + q.fc + q.fr + rnd(0.4), 2), misF(q.deice, 3), '45.0', '0.0', '22.5', '8.0',
    misF(q.batt, 2), misF(q.oilT, 1), misF(on ? 2 + 3 * q.rpm / 2500 + rnd(0.05) : 0, 2), misF(q.cht, 1), misF(on ? 450 + 350 * q.p + rnd(3) : q.oat, 0)].join(',');
}
function misGpsRow(q, R, sod) {
  const { rand, rnd } = R, D = MIS_W.D, lat = MIS_W.lat0 + q.y / 111320, lon = MIS_W.lon0 + q.x / (111320 * Math.cos(MIS_W.lat0 * D)), nr = q.bad ? 3 : 1, g = sod + 18;
  return [misClk(g), misF(4 * 86400 + g, 2), misF(lat + rnd(2e-6 * nr), 7), misF(lon + rnd(2e-6 * nr), 7), misF(MIS_W.elev + 25.4 + q.h + rnd(0.8 * nr), 2),
    misF(Math.max(0, Math.hypot(q.gx, q.gy) * 3.6 + rnd(0.3)), 2), misF(q.gy * 3.6 + rnd(0.3), 2), misF(q.gx * 3.6 + rnd(0.3), 2),
    q.bad ? 4 + Math.floor(rand() * 2) : 11 + Math.floor(rand() * 3), misF(q.bad ? 3.5 + rand() * 2.5 : 0.8 + rand() * 0.3, 2)].join(',');
}
function misState() {
  return { t: 0, k: 0, ts: 0, st: 'idle', x: 0, y: 0, h: 0, hm: MIS_W.elev, v: 0, hdg: 300, vs: 0, pitch: 0, roll: 0, rate: 0, brake: 0, mode: MIS_MODES.idle, sys: 0, flap: 0,
    rs: null, bounce: -1, tdT: -1, gaDone: false, wps: null, wpi: 0, hb: NaN, eng: false, p: 0, pT: 0, trq: 0, rpm: 0, ffL: 0, air: false, nz: 1, aoa: 0, easK: 0, tasK: 0,
    fl: 170, fr: 170, fc: 90, ftmp: 12, deice: 15, batt: 96, cht: 12, oilT: 12, oat: 12, ice: false, bad: false, seq: 0, cmdKey: '', pr: 0, pp: 0, pv: 0, gx: 0, gy: 0, pan: 0, tilt: 0, thrC: 0 };
}
/* 한 칸 (0.05 s) */
function misTick(q, c) {
  const e = q.t - q.ts;
  Object.assign(c, { rollOv: NaN, vsOv: NaN, dp: 0, bank: 30, elev: 0, ail: 0, rud: 0, pan: 0, tilt: -20, zoom: 1, rec: 0 });
  q.rate = 0;
  if (MIS_GND[q.st]) MIS_GND[q.st](q, c, e); else if (q.st === 'final') misFinal(q, c); else MIS_AIRF[q.st](q, c, e);
  if (!MIS_AIR.has(q.st)) { c.alt = q.hm; c.eas = 0; c.vs = 0; c.pitch = q.pitch; c.roll = 0; if (q.st !== 'roll') c.hdg = q.hdg; }
  q.air = q.st !== 'ldroll' && (q.h > 0.05 || MIS_AIR.has(q.st));
  const fly = MIS_AIR.has(q.st) && q.st !== 'final';
  if (fly) misFly(q, c);
  if (q.st === 'final') { c.roll = misClamp(Math.atan(q.v * q.rate * MIS_W.D / 9.81) / MIS_W.D, -35, 35); c.pitch = q.pitch; c.thr = 100 * misClamp(0.25 + 0.06 * q.vs, 0.05, 1); q.pT = c.thr / 100; }
  q.thrC = misStep(q.thrC, MIS_AIR.has(q.st) ? c.thr : q.pT * 100, 40); q.pT = q.thrC / 100;      // 스로틀 명령은 초당 40 %p 로 바뀜
  misKin(q, fly); misEngine(q); misAir(q);
  if (q.mode !== c.mode && q.t - q.ts >= 0.5) q.mode = c.mode;
}
function makeSampleMission() {
  const R = misRng(20261219), q = misState(), c = { mode: MIS_MODES.idle, alt: MIS_W.elev, eas: 0, vs: 0, hdg: 300, pitch: 0, roll: 0, thr: 0, wpt: 0 };
  const out = { fcc: [MIS_FCC_H.join(',')], cmd: [MIS_CMD_H.join(',')], stat: [MIS_STAT_H.join(',')], eng: [MIS_ENG_H.join(',')], gps: [MIS_GPS_H.join(',')] };
  misGo(q, c, 'idle'); q.mode = c.mode;
  while (q.st !== 'done') {
    misTick(q, c);
    const sod = MIS_W.t0 + q.t, clk = misClk(sod);
    if (q.k % 2 === 0) out.fcc.push(misFccRow(q, c, R, clk));
    if (q.k % 4 === 0) { out.cmd.push(misCmdRow(q, c, clk)); out.gps.push(misGpsRow(q, R, sod)); }
    if (q.k % 10 === 0) out.eng.push(misEngRow(q, R, clk));
    if (q.k % 20 === 0) out.stat.push(misStatRow(q, c, R, clk));
    q.t += MIS_W.dt; q.k++;
  }
  const D = MIS_W.D, ux = Math.sin(MIS_W.rwy * D), uy = Math.cos(MIS_W.rwy * D), cl = Math.cos(MIS_W.lat0 * D);
  const ll = (px, py) => [(MIS_W.lat0 + py / 111320).toFixed(7), (MIS_W.lon0 + px / (111320 * cl)).toFixed(7)];
  const p1 = ll(q.rs[0] - 40 * ux, q.rs[1] - 40 * uy), p2 = ll(q.rs[0] + 2360 * ux, q.rs[1] + 2360 * uy);
  return { fcc: out.fcc.join('\n'), cmd: out.cmd.join('\n'), stat: out.stat.join('\n'), eng: out.eng.join('\n'), gps: out.gps.join('\n'), dur: q.t,
    rwy: { rwy1Lat: p1[0], rwy1Lon: p1[1], rwy2Lat: p2[0], rwy2Lon: p2[1] } };
}
