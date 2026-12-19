'use strict';
/* 단위 시험 묶음: sample-mission.js 5시간 임무 샘플 (0.99.0) · quality.js 튐 판정 (계단 명령은 튐 아님). 실행기: tests/unit/run.js */
module.exports = H => {
  const { X, is, section } = H;
  section('5시간 임무 샘플 (0.99.0) — 길이 · 최고 고도 · 조종방식 순서 · 체계모드 · 명령 · 상태정보 열 · 연료, 튐 판정');
  const s = X.makeSampleMission(), rows = t => t.split('\n'), cols = (t, n) => { const L = rows(t), j = L[0].split(',').indexOf(n); return L.slice(1).map(l => l.split(',')[j]); };
  is('길이 약 5시간 (4.7~5.1 h) · 파일 5개', [s.dur > 4.7 * 3600 && s.dur < 5.1 * 3600, ['fcc', 'cmd', 'stat', 'eng', 'gps'].every(k => typeof s[k] === 'string')], [true, true]);
  is('기록 주기: 비행제어 10 Hz · 통제명령 5 Hz · 상태정보 1 Hz · 엔진 2 Hz · GNSS 5 Hz (줄 수 ÷ 길이)',
    ['fcc', 'cmd', 'stat', 'eng', 'gps'].map(k => Math.round((rows(s[k]).length - 1) / s.dur)), [10, 5, 1, 2, 5]);
  const alt = cols(s.fcc, 'ADC_ALT_MSL_m').map(Number);
  is('최고 고도 5000 m (±30)', Math.abs(alt.reduce((a, b) => Math.max(a, b), 0) - 5000) < 30, true);
  const md = cols(s.fcc, 'FLT_CTRL_MODE').map(Number), seq = md.filter((m, i) => i === 0 || m !== md[i - 1]);
  is('조종방식 순서: 지상대기 → 점검 → 활주이동 → 자동이륙 → 점항법 · 노브 · 자동임무 · 카메라 유도 → 자동귀환 → 자동착륙 → 복행 → 자동착륙 → 활주중지 → 활주이동 → 비행종료', seq,
    [96, 16, 80, 82, 48, 32, 48, 85, 32, 48, 64, 32, 48, 85, 48, 64, 86, 83, 84, 86, 83, 87, 80, 89]);
  is('체계모드 0~4 모두', [...new Set(cols(s.fcc, 'SYS_MODE').map(Number))].sort(), [0, 1, 2, 3, 4]);
  const ch = rows(s.cmd)[0].split(',');
  is('통제명령 열: 고도 · 속도 · 수직 속도 · 방위 · 피치 · 롤 · 스로틀 · 조종면 · 조종방식 명령', ['ALT_CMD_m', 'SPD_CMD_kmh', 'VS_CMD_m/s', 'HDG_CMD_deg', 'PITCH_CMD_deg', 'ROLL_CMD_deg', 'THR_CMD_pct',
    'ELEV_CMD_deg', 'AIL_CMD_deg', 'RUD_CMD_deg', 'CMD_MODE'].every(n => ch.includes(n)), true);
  const cm = cols(s.cmd, 'CMD_MODE').map(Number), cmF = cm.findIndex(m => m === 82), mdF = md.findIndex(m => m === 82);
  is('조종방식 명령이 실제 조종방식보다 먼저 (자동이륙 0.5 s 늦게 따라감)', cmF / 5 < mdF / 10, true);
  const st = rows(s.stat)[0].split(',');
  is('상태정보 열: 전원 · 링크 · 경고 단어 · 임무장비 · 제빙', ['GEN_VOLT_V', 'LINK_RSSI_dBm', 'CAUTION_WORD', 'GMB_PAN_deg', 'DEICE_ON'].every(n => st.includes(n)), true);
  is('착빙 구간에 제빙 켜짐 · 주의 단어 1 (착빙)', [cols(s.stat, 'DEICE_ON').includes('1'), cols(s.stat, 'CAUTION_WORD').some(v => (+v & 1) === 1)], [true, true]);
  const fuel = cols(s.eng, 'FUEL_QTY_TOT_kg').map(Number);
  is('연료 430 kg → 착륙 뒤 40~110 kg', [Math.round(fuel[0]), fuel[fuel.length - 1] > 40 && fuel[fuel.length - 1] < 110], [430, true]);
  // 튐: 한 칸 튀었다 제자리로 = 튐, 계단 뒤 반대로 기우는 명령 = 튐 아님
  const sig = v => ({ v: Float64Array.from(v), t: Float64Array.from(v.map((_, i) => i)), n: v.length, kind: 'cont' });
  const ramp = Array.from({ length: 1000 }, (_, i) => i * 0.01);
  const spike = ramp.slice(); spike[500] += 5;
  const step = ramp.map((v, i) => i < 500 ? v : v + 4 - Math.min(i - 500, 4) * 0.5);
  is('튐 판정: 한 칸 튐 1개 · 계단 명령 0개', [X.qsSpikes('x', sig(spike)).spikes, X.qsSpikes('cmd_pitch', sig(step)).spikes], [1, 0]);
  is('튐 판정: 방위 명령 359.9 → 0.1 은 한 바퀴 (튐 아님)', X.qsSpikes('cmd_hdg', sig(Array.from({ length: 100 }, (_, i) => i === 50 ? 0.1 : 359.9 - (i % 2) * 0.01))).spikes, 0);
};
