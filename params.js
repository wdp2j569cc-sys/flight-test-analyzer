// @ts-check
'use strict';
/* 비행 파라미터 사전과 열 자동 판단
 * CSV 1행 열 이름(+ 앞부분 값)을 보고 어떤 파라미터인지 점수로 판단한다.
 *  - 이름: 열 이름을 낱말로 나눠(밑줄·공백·CamelCase) 사전의 약어·영문·한글 이름과 비교
 *  - 단위: [deg] (kt) _ft 같은 표시, KCAS→kt 처럼 이름에 숨은 단위
 *  - 값: 앞부분 값의 범위(위도 ±90, WOW 0/1, 받음각 ±90 …)
 * 점수가 10 이상인 것만 고르고(이름이 확실히 맞거나, 일반 이름+단위+값이 모두 맞을 때), 열 하나는 항목 하나에만 쓴다.
 */

/* 단위: 기준 단위로 바꾸는 [곱, 더함] */
const UNITS = {
  speed:  { base: 'km/h', list: { 'km/h': [1, 0], kt: [1.852, 0], 'm/s': [3.6, 0], mph: [1.609344, 0] } },
  len:    { base: 'm',    list: { m: [1, 0], ft: [0.3048, 0], km: [1000, 0] } },
  vspeed: { base: 'm/s',  list: { 'm/s': [1, 0], 'ft/min': [0.00508, 0], 'm/min': [1 / 60, 0], 'ft/s': [0.3048, 0], 'm/s (+아래)': [-1, 0] } },
  angle:  { base: '°',    list: { deg: [1, 0], rad: [180 / Math.PI, 0] } },
  temp:   { base: '°C',   list: { '°C': [1, 0], K: [1, -273.15], '°F': [5 / 9, -32 * 5 / 9] } },
  accel:  { base: 'g',    list: { g: [1, 0], 'm/s²': [1 / 9.80665, 0], 'm/s² (+아래)': [-1 / 9.80665, 0] } },
  rot:    { base: 'rpm·%', list: { 'rpm·%': [1, 0], 'rad/s': [60 / (2 * Math.PI), 0] } },
  flow:   { base: 'L/h',  list: { 'L/h': [1, 0], 'L/min': [60, 0], 'gal/h': [3.785411784, 0] } },     // 연료 유량 (체적, v0.73). US 갤런
};
/* 단위 표기 → [종류, 단위] */
const UNIT_WORDS = {
  kt: ['speed', 'kt'], kts: ['speed', 'kt'], knot: ['speed', 'kt'], knots: ['speed', 'kt'], kn: ['speed', 'kt'],
  kmh: ['speed', 'km/h'], kph: ['speed', 'km/h'], kmph: ['speed', 'km/h'], 'km/h': ['speed', 'km/h'], mps: ['speed', 'm/s'], 'm/s': ['speed', 'm/s'], mph: ['speed', 'mph'],
  ft: ['len', 'ft'], feet: ['len', 'ft'], km: ['len', 'km'], m: ['len', 'm'], meter: ['len', 'm'], meters: ['len', 'm'],
  fpm: ['vspeed', 'ft/min'], 'ft/min': ['vspeed', 'ft/min'], ftmin: ['vspeed', 'ft/min'], 'm/min': ['vspeed', 'm/min'],
  deg: ['angle', 'deg'], degree: ['angle', 'deg'], degrees: ['angle', 'deg'], '°': ['angle', 'deg'], 도: ['angle', 'deg'], rad: ['angle', 'rad'],
  degc: ['temp', '°C'], '°c': ['temp', '°C'], '℃': ['temp', '°C'], c: ['temp', '°C'], celsius: ['temp', '°C'], degf: ['temp', '°F'], '°f': ['temp', '°F'], kelvin: ['temp', 'K'],
  g: ['accel', 'g'], 'm/s2': ['accel', 'm/s²'], 'm/s²': ['accel', 'm/s²'],
  k: ['temp', 'K'], degk: ['temp', 'K'], '°k': ['temp', 'K'], 'ft/s': ['vspeed', 'ft/s'], fps: ['vspeed', 'ft/s'], 'ft/sec': ['vspeed', 'ft/s'],
  rpm: ['rot', 'rpm·%'], 'rad/s': ['rot', 'rad/s'], 'rad/sec': ['rot', 'rad/s'],
  lph: ['flow', 'L/h'], 'l/h': ['flow', 'L/h'], 'l/hr': ['flow', 'L/h'], 'liter/hour': ['flow', 'L/h'], 'litre/hour': ['flow', 'L/h'], lpm: ['flow', 'L/min'], 'l/min': ['flow', 'L/min'], gph: ['flow', 'gal/h'], 'gal/h': ['flow', 'gal/h'], 'gal/hr': ['flow', 'gal/h'],
};
const MID_UNIT = ['kt', 'kts', 'knot', 'knots', 'kmh', 'kph', 'mps', 'mph', 'ft', 'feet', 'fpm', 'deg', 'rad', 'degc', 'degf'];
/* 이름에 숨은 단위 (KCAS = kt, ALT_FT …) */
const IMPLIED_UNIT = { kcas: ['speed', 'kt'], kias: ['speed', 'kt'], ktas: ['speed', 'kt'], keas: ['speed', 'kt'], kgs: ['speed', 'kt'] };

/* 파라미터 사전
 * strong: 확실한 이름 (낱말이 같으면 +12, 한글은 포함되면 +12, 배열은 모든 낱말이 있어야 함)
 * weak: 일반 이름 (+5)   neg: 있으면 다른 것 (−10)   range: 그럴듯한 값 범위(기준 단위로)
 */
/* 0.93.0 명령(지상 → 비행체) 열: 이름 낱말 + 명령 낱말이 함께 있으면 강한 이름 (예: ALT_CMD · CMD_HDG · Commanded_Altitude · TGT_SPD · 고도명령) */
const CMD_TOK = ['cmd', 'cmnd', 'command', 'commanded', 'tgt', 'target', 'dmd', 'demand', 'ref', 'sel', 'selected', 'set', 'setpoint', 'sp', 'req', 'request', 'bug'];
const cmdSyn = (names, ko) => [...names.flatMap(n => CMD_TOK.flatMap(c => [[n, c], n + c, c + n])), ...ko.flatMap(k => [k + '명령', k + '지령', '목표' + k, k + '목표'])];
const CMD_NEG = ['err', 'error', 'diff', 'delta', 'type', 'valid', 'vld', 'flag', 'status', 'limit', 'lim', 'max', 'min', '오차', '형식'];
/** 신호 항목 (열 이름 판단 · 단위 · 범위)
 * @typedef {object} Param
 * @property {string} key 신호 키 (alt_msl 등) @property {string} label 화면 이름 @property {string} [qty] 물리량 (UNITS 키, 없으면 단위 없음)
 * @property {string} kind cont · disc 등 @property {string} group 묶음 @property {number[]} [range] 값 범위
 * @property {(string | string[])[]} [strong] @property {(string | string[])[]} [weak] @property {(string | string[])[]} [neg]
 * @property {string} [defUnit] 기본 단위 @property {string} [unit] 고정 단위 글 @property {boolean} [bin] @property {boolean} [modeLike]
 */
/** @type {Param[]} */
const PARAMS = [
  // ── 핵심(이착륙·조종방식 판정에 씀)
  { key: 'alt_msl', label: '해발/기압 고도', qty: 'len', kind: 'cont', group: 'core', range: [-500, 20000],
    strong: ['msl', 'baro', 'baroalt', 'palt', 'pressalt', 'pressurealt', 'altbaro', 'altp', 'hp', 'altmsl', ['press', 'alt'], ['pressure', 'altitude'], '기압고도', '해발고도', '해발', '고도msl'],
    weak: ['alt', 'altitude', 'height', '고도'], neg: ['eng', 'engine', 'shp', 'power', 'rad', 'ra', 'ralt', 'radar', 'wgs', 'wgs84', 'hae', 'ellip', 'ellipsoid', 'gps', 'gnss', 'agl', 'rate', 'dot', 'cmd', 'sel', 'tgt', 'target', 'bug', '레이더', '전파', '타원체', '변화율', '목표'] },
  { key: 'alt_wgs', label: 'WGS-84 고도', qty: 'len', kind: 'cont', group: 'core', range: [-500, 20000],
    strong: ['wgs', 'wgs84', 'hae', 'ellipsoid', 'gpsalt', 'gnssalt', ['gps', 'alt'], ['gnss', 'alt'], ['gps', 'height'], '타원체고', 'gps고도'],
    weak: [], neg: ['rad', 'ralt', 'radar', 'rate', 'dot', 'msl'] },
  { key: 'eas', label: '대기속도 EAS', qty: 'speed', kind: 'cont', group: 'core', range: [-5, 2000],
    strong: ['eas', 'keas', 'vequiv', 'veas', ['equivalent', 'airspeed'], ['ads', 'airspeed'], ['adc', 'airspeed'], ['ads', 'aspd'], ['adc', 'aspd'], '등가대기속도', '등가속도'],     // ADS 1 Airspeed (대기자료 계통, v0.28)
    weak: ['airspeed', 'aspd', '대기속도'], neg: ['gs', 'ground', 'gnd', 'tas', 'true', 'cas', 'ias', 'kcas', 'kias', 'cmd', 'sel', 'tgt', 'target', 'bug', 'rate', '지상', '진대기', '목표'] },
  { key: 'gs', label: 'Ground Speed', qty: 'speed', kind: 'cont', group: 'core', range: [-5, 2000],
    strong: ['gs', 'gspd', 'gndspd', 'gndspeed', 'groundspeed', 'gnd_spd', ['ground', 'speed'], ['gnd', 'spd'], ['gnd', 'speed'], '지상속도', '대지속도'],
    weak: [['gps', 'speed'], ['gps', 'spd'], ['gnss', 'speed']], neg: ['air', 'eas', 'cas', 'ias', 'tas', 'vertical', 'vs', '대기'] },
  { key: 'gs_n', label: 'North Velocity (GS 북쪽 성분)', qty: 'speed', defUnit: 'm/s', kind: 'cont', group: 'core', range: [-2000, 2000],
    strong: ['uground', ['u', 'ground'], ['ground', 'north'], ['gnd', 'north'], ['vel', 'north'], ['velocity', 'north'], ['speed', 'north'], ['spd', 'north'], ['vel', 'n'], ['velocity', 'n'],
      'vnorth', 'velnorth', 'northvel', 'northvelocity', 'veln', 'nvel', 'vn', 'v_n', '북쪽속도', '북향속도', '북방향속도'], weak: [['north', 'v']], neg: ['wind', 'air', 'cmd', 'east', 'down', 'up', 'vertical', '동쪽', '동향'] },
  { key: 'gs_e', label: 'East Velocity (GS 동쪽 성분)', qty: 'speed', defUnit: 'm/s', kind: 'cont', group: 'core', range: [-2000, 2000],
    strong: ['vground', ['v', 'ground'], ['ground', 'east'], ['gnd', 'east'], ['vel', 'east'], ['velocity', 'east'], ['speed', 'east'], ['spd', 'east'], ['vel', 'e'], ['velocity', 'e'],
      'veast', 'veleast', 'eastvel', 'eastvelocity', 'vele', 'evel', 've', 'v_e', '동쪽속도', '동향속도', '동방향속도'], weak: [['east', 'v']], neg: ['wind', 'air', 'cmd', 'north', 'down', 'up', 'vertical', '북쪽', '북향'] },
  { key: 'lat', label: '위도', qty: 'angle', kind: 'cont', group: 'core', range: [-90, 90],
    strong: ['lat', 'latitude', 'lat_deg', '위도'], weak: [], neg: ['lateral', 'accel', 'acc', 'ny', 'dev', 'error', 'cmd', '가속'] },
  { key: 'lon', label: '경도', qty: 'angle', kind: 'cont', group: 'core', range: [-180, 360],
    strong: ['lon', 'long', 'lng', 'longitude', '경도'], weak: [], neg: ['longitudinal', 'accel', 'acc', 'nx', 'trim', 'stick', 'cmd', '가속'] },
  { key: 'radalt', label: '레이더 고도계', qty: 'len', kind: 'cont', group: 'core', range: [-5, 3000],
    strong: ['ralt', 'radalt', 'radaralt', 'ra', 'agl', ['radar', 'alt'], ['radio', 'alt'], ['rad', 'alt'], '전파고도', '레이더고도', '전파고도계', '레이더고도계'],
    weak: ['radar', '레이더'], neg: ['rate', 'cmd', 'sel', 'tgt', 'bug', 'dh', 'mda'] },
  { key: 'wow_n', label: 'WOW 전륜', kind: 'disc', group: 'core', bin: true,
    strong: [['wow', 'nose'], ['wow', 'nlg'], ['wow', 'front'], ['wow', 'ng'], ['wow', 'n'], ['squat', 'nose'], ['squat', 'nlg'], ['weight', 'nose'], '전륜wow', 'wow전륜', '전륜접지'],
    weak: [], neg: [] },
  { key: 'wow_l', label: 'WOW 좌 주륜', kind: 'disc', group: 'core', bin: true,
    strong: [['wow', 'lmg'], ['wow', 'left'], ['wow', 'lh'], ['wow', 'l'], ['wow', 'lg'], ['squat', 'left'], ['squat', 'lmg'], ['weight', 'left'], '좌주륜', '좌측주륜', '좌wow', 'wow좌'],
    weak: ['wow', 'squat', 'wonw', ['weight', 'wheels'], ['weight', 'wheel'], '접지신호'], neg: ['nose', 'nlg', 'front', 'right', 'rmg', 'rh', '전륜', '우'] },
  { key: 'wow_r', label: 'WOW 우 주륜', kind: 'disc', group: 'core', bin: true,
    strong: [['wow', 'rmg'], ['wow', 'right'], ['wow', 'rh'], ['wow', 'r'], ['wow', 'rg'], ['squat', 'right'], ['squat', 'rmg'], ['weight', 'right'], '우주륜', '우측주륜', '우wow', 'wow우'],
    weak: [], neg: [] },
  { key: 'brake', label: '브레이크 해제 신호', kind: 'disc', group: 'core', bin: true,
    strong: ['brake', 'brk', 'brakes', 'brakerel', 'brkrel', 'parkbrake', '브레이크'], weak: [], neg: ['pressure', 'press', 'psi', 'temp', '압력', '온도'] },
  { key: 'mode', label: '비행조종방식', kind: 'disc', group: 'core', modeLike: true,
    strong: ['mode', 'fcsmode', 'afcsmode', 'apmode', 'flcmode', 'ctrlmode', 'fltmode', ['fcs', 'mode'], ['flt', 'mode'], ['ctrl', 'mode'], ['control', 'mode'], ['flight', 'mode'], '비행조종방식', '조종방식', '비행모드', '조종모드', '모드'],
    weak: ['fcs', 'afcs', 'autopilot', 'ap', 'state', 'phase'], neg: ['time', 'gps', 'nav', 'fix', 'sat', 'eng', 'engine', 'radar', '시간', 'egi', 'ins', 'sys', 'system', 'sysmode', '체계', '시스템', 'cmd', 'command', 'commanded', 'req', 'request', '명령'] },
  { key: 'sysmode', label: '체계모드', kind: 'disc', group: 'core', modeLike: true,
    strong: ['sysmode', 'systemmode', 'sysmd', 'vehmode', ['sys', 'mode'], ['system', 'mode'], ['veh', 'mode'], ['vehicle', 'mode'], '체계모드', '시스템모드', '체계상태'], weak: ['sys', 'system', '체계'],
    neg: ['time', 'gps', 'nav', 'egi', 'ins', 'eng', 'engine', 'radar', 'fcs', 'flight', 'ctrl', 'control', '조종', '시간', 'cmd', 'command', 'commanded', '명령'] },
  { key: 'time2', label: '보조 시간 (참고용)', kind: 'cont', group: 'core',
    strong: ['tow', 'gpstow', 'gpstime', 'gpssec', 'gpsweek', ['gps', 'time'], ['gps', 'tow'], ['gps', 'sec'], 'gps시간', 'gps시각'], weak: [], neg: [] },
  // ── 추가 비행 파라미터 (있으면 찾아서 그래프·X-Y·보고서에 씀)
  { key: 'cas', label: '대기속도 CAS/IAS', qty: 'speed', kind: 'cont', group: 'extra', range: [-5, 2000],
    strong: ['cas', 'ias', 'kcas', 'kias', 'vcas', 'vias', 'vc', ['calibrated', 'airspeed'], ['indicated', 'airspeed'], '지시대기속도', '교정대기속도', '지시속도'],
    weak: [], neg: ['cmd', 'sel', 'tgt', 'target', 'bug', 'rate', 'eas', 'tas', '목표'] },
  { key: 'tas', label: '진대기속도 TAS', qty: 'speed', kind: 'cont', group: 'extra', range: [-5, 2500],
    strong: ['tas', 'ktas', 'vtas', 'vt', ['true', 'airspeed'], '진대기속도'], weak: [], neg: ['heading', 'hdg', 'track', 'trk', 'cmd'] },
  { key: 'mach', label: '마하수', kind: 'cont', group: 'extra', range: [0, 5],
    strong: ['mach', 'mn', 'machno', '마하', '마하수'], weak: [], neg: ['cmd', 'sel', 'tgt'] },
  { key: 'aoa', label: '받음각 AOA', qty: 'angle', kind: 'cont', group: 'extra', range: [-90, 90],
    strong: ['aoa', 'alpha', 'alfa', 'aoadeg', ['angle', 'attack'], '받음각', '영각'], weak: [], neg: ['rate', 'dot', 'cmd', 'limit', 'max', 'tgt', 'vane2'] },
  { key: 'aos', label: '옆미끄럼각 AOS', qty: 'angle', kind: 'cont', group: 'extra', range: [-90, 90],
    strong: ['aos', 'beta', 'sideslip', 'ssa', ['side', 'slip'], ['angle', 'sideslip'], '옆미끄럼각', '옆미끄럼', '측활각'], weak: [], neg: ['rate', 'dot', 'cmd'] },
  { key: 'pitch', label: '피치각', qty: 'angle', kind: 'cont', group: 'extra', range: [-90, 90],
    strong: ['pitch', 'theta', 'pitchangle', 'ptch', ['pitch', 'att'], ['pitch', 'angle'], '피치각', '피치', '키놀이각', '키놀이'], weak: [],
    neg: ['rate', 'q', 'dot', 'trim', 'stick', 'cmd', 'command', 'tgt', 'acc', 'accel', 'link', 'servo', '레이트', '각속도', '명령'] },
  { key: 'roll', label: '롤각', qty: 'angle', kind: 'cont', group: 'extra', range: [-180, 180],
    strong: ['roll', 'phi', 'bank', 'rollangle', ['roll', 'att'], ['roll', 'angle'], ['bank', 'angle'], '롤각', '옆놀이각', '경사각', '롤'], weak: [],
    neg: ['rate', 'p', 'dot', 'trim', 'stick', 'cmd', 'command', 'tgt', 'acc', 'accel', 'out', 'servo', '레이트', '각속도', '명령'] },
  { key: 'hdg', label: '기수 방위 (Heading)', qty: 'angle', kind: 'cont', group: 'extra', range: [-180, 360],
    strong: ['hdg', 'heading', 'psi', 'yaw', 'thdg', 'mhdg', ['true', 'heading'], ['mag', 'heading'], ['yaw', 'angle'], '기수방위', '방위각', '방위', '기수각'], weak: [],
    neg: ['rate', 'r', 'dot', 'cmd', 'sel', 'bug', 'tgt', 'track', 'trk', 'damper', 'trim', 'stick', 'pedal', 'press', 'pressure', 'oil', 'fuel', 'hyd', 'tire', '레이트', '각속도', '명령'] },
  { key: 'vs', label: '수직 속도', qty: 'vspeed', kind: 'cont', group: 'extra', range: [-200, 200],
    strong: ['vs', 'vspd', 'vsi', 'hdot', 'vvi', 'roc', 'rod', 'vz', 'vspeed', ['vertical', 'speed'], ['vert', 'spd'], ['vert', 'speed'], ['v', 'speed'], ['climb', 'rate'], ['vertical', 'velocity'], '수직속도', '상승률', '강하율', '승강률'],
    weak: [], neg: ['cmd', 'sel', 'tgt', 'target', '목표'] },
  { key: 'nz', label: '수직 하중계수 Nz', qty: 'accel', kind: 'cont', group: 'extra', range: [-10, 15],
    strong: ['nz', 'nzcg', 'gload', 'az', ['load', 'factor'], ['normal', 'accel'], ['vertical', 'accel'], ['g', 'load'], '하중계수', '수직가속도', '수직하중'], weak: [], neg: ['nx', 'ny', 'ax', 'ay', 'cmd'] },
  { key: 'oat', label: '외기 온도', qty: 'temp', kind: 'cont', group: 'extra', range: [-90, 80],
    strong: ['oat', 'sat', 'tat', 'airtemp', ['outside', 'air', 'temp'], ['static', 'air', 'temp'], ['air', 'temp'], '외기온도', '외부온도', '대기온도', '기온'], weak: ['temp', 'temperature', '온도'],
    neg: ['eng', 'engine', 'oil', 'egt', 'itt', 'tot', 'fuel', 'cht', 'batt', 'battery', 'cabin', 'cpu', 'box', 'gps', 'gnss', 'num', 'nsat', 'count', 'cnt', 'used', 'vis', '엔진', '오일', '배기', '연료', '배터리', '위성'] },
  { key: 'rpm', label: '엔진 회전수', qty: 'rot', kind: 'cont', group: 'extra',
    strong: ['rpm', 'n1', 'n2', 'ng', 'np', 'nr', 'nh', 'nl', ['eng', 'speed'], ['engine', 'speed'], '회전수', '엔진회전수'], weak: [], neg: ['cmd', 'limit', 'max', 'lim'] },
  { key: 'trq', label: '엔진 토크', kind: 'cont', group: 'extra',
    strong: ['trq', 'torque', 'tq', '토크'], weak: [], neg: ['cmd', 'limit', 'max', 'lim'] },
  { key: 'thr', label: '스로틀·파워 레버', kind: 'cont', group: 'extra',
    strong: ['tla', 'pla', 'throttle', 'thrtl', ['power', 'lever'], ['thrust', 'lever'], ['thr', 'lever'], '스로틀', '파워레버', '추력레버'], weak: [], neg: ['cmd'] },
  { key: 'elev', label: '승강타 변위', qty: 'angle', kind: 'cont', group: 'extra', range: [-60, 60],
    strong: ['elev', 'elevator', 'de', ['elev', 'pos'], ['elevator', 'pos'], ['elevator', 'defl'], '승강타'], weak: [], neg: ['trim', 'cmd', 'tab', 'elevation', 'stick'] },
  { key: 'ail', label: '도움날개 변위', qty: 'angle', kind: 'cont', group: 'extra', range: [-60, 60],
    strong: ['ail', 'aileron', 'da', ['ail', 'pos'], ['aileron', 'pos'], '도움날개', '보조익'], weak: [], neg: ['trim', 'cmd', 'tab', 'stick'] },
  { key: 'rud', label: '방향타 변위', qty: 'angle', kind: 'cont', group: 'extra', range: [-60, 60],
    strong: ['rud', 'rudder', 'dr', ['rud', 'pos'], ['rudder', 'pos'], '방향타'], weak: [], neg: ['trim', 'cmd', 'tab', 'pedal'] },
  // 모드 분석: 소모율·체공시간, 데이터링크
  { key: 'fuel', label: '연료량', kind: 'cont', group: 'extra',
    strong: ['fuel', 'fuelqty', 'fqty', ['fuel', 'qty'], ['fuel', 'quantity'], ['fuel', 'level'], ['fuel', 'remain'], ['fuel', 'rem'], '연료', '연료량', '잔여연료', '연료잔량'], weak: [],
    neg: ['flow', 'ff', 'press', 'pressure', 'temp', 'pump', 'valve', 'cmd', 'rate', 'used', 'filter', '유량', '압력', '온도',
      'l', 'r', 'c', 'left', 'right', 'center', 'centre', 'ctr', 'lh', 'rh', 'lt', 'rt', '좌', '우', '중앙', '센터', 'fus', 'fuse', 'fuselage', 'fsl', 'body', '동체'] },   // 탱크별 열은 아래 fuel_l·fuel_c·fuel_r (v0.39)
  // 중량 (v0.39): 연료 탱크별 · 제빙액 (kg). 전체 중량 = 기준중량(기체 제원) + 이 값들
  { key: 'fuel_l', label: '연료량 좌측', kind: 'cont', group: 'extra', range: [-1, 1e6],
    strong: [['fuel', 'l'], ['fuel', 'left'], ['fuel', 'lh'], ['fuel', 'lt'], ['left', 'fuel'], ['lh', 'fuel'], 'fuell', 'lfuel', '좌측연료', '좌연료', '연료좌', '연료좌측', '좌측연료량', '연료량좌측'],
        weak: [],
        neg: ['flow', 'ff', 'press', 'pressure', 'temp', 'pump', 'valve', 'cmd', 'rate', 'used', 'filter', 'sw', 'switch', 'fail', 'warn', 'low', '유량', '압력', '온도', '경고'] },
  { key: 'fuel_c', label: '연료량 동체(중앙)', kind: 'cont', group: 'extra', range: [-1, 1e6],      // 0.90.4: 동체 탱크 = 셋째 탱크 (총 연료량 = 좌 + 우 + 동체)
    strong: [['fuel', 'fus'], ['fuel', 'fuse'], ['fuel', 'fuselage'], ['fuel', 'fsl'], ['fuel', 'body'], ['fus', 'fuel'], ['fuselage', 'fuel'], ['body', 'fuel'], ['동체', '연료'],
      ['fuel', 'c'], ['fuel', 'center'], ['fuel', 'centre'], ['fuel', 'ctr'], ['center', 'fuel'], ['ctr', 'fuel'], 'fuelc', 'cfuel', '중앙연료', '센터연료', '연료중앙', '중앙연료량', '연료량중앙'],
        weak: [],
        neg: ['flow', 'ff', 'press', 'pressure', 'temp', 'pump', 'valve', 'cmd', 'rate', 'used', 'filter', 'sw', 'switch', 'fail', 'warn', 'low', '유량', '압력', '온도', '경고'] },
  { key: 'fuel_r', label: '연료량 우측', kind: 'cont', group: 'extra', range: [-1, 1e6],
    strong: [['fuel', 'r'], ['fuel', 'right'], ['fuel', 'rh'], ['fuel', 'rt'], ['right', 'fuel'], ['rh', 'fuel'], 'fuelr', 'rfuel', '우측연료', '우연료', '연료우', '연료우측', '우측연료량', '연료량우측'],
        weak: [],
        neg: ['flow', 'ff', 'press', 'pressure', 'temp', 'pump', 'valve', 'cmd', 'rate', 'used', 'filter', 'sw', 'switch', 'fail', 'warn', 'low', '유량', '압력', '온도', '경고'] },
  { key: 'deice', label: '제빙액 량', kind: 'cont', group: 'extra', range: [-1, 1e6],
    strong: ['deice', 'deicing', 'antiice', 'deicer', ['de', 'ice'], ['anti', 'ice'], ['ice', 'fluid'], ['deice', 'qty'], ['deice', 'fluid'], 'fpd', 'tks', '제빙', '제빙액', '제빙액량', '방빙액', '방빙액량', '방제빙액'],
    weak: [], neg: ['flow', 'press', 'pressure', 'temp', 'pump', 'valve', 'cmd', 'sw', 'switch', 'fail', 'warn', 'on', 'off', 'heat', 'det', 'detect', 'detector', '유량', '압력', '온도', '스위치', '경고', '감지'] },
  // 0.92.0 (사용자): 임무장비 1~4 무게 (kg, 조종사가 넣는 값이 자료에 기록됨). 열이 있으면 그 칸은 설정 입력 대신 자료 값으로 총 중량에 더함
  ...[1, 2, 3, 4].map(i => { const o = [1, 2, 3, 4].filter(j => j !== i).map(String);
    return { key: `pay${i}`, label: `임무장비 ${i} 무게 (조종사 입력)`, kind: 'cont', group: 'extra', range: [-1, 1e5],
      strong: [['payload', `${i}`], `payload${i}`, ['pld', `${i}`], `pld${i}`, ['pyld', `${i}`], `pyld${i}`, ['mission', 'equip', `${i}`], ['mission', 'eqp', `${i}`], ['msn', 'eqp', `${i}`], ['msn', 'equip', `${i}`],
        ['msn', 'eq', `${i}`], `msneqp${i}`, `임무장비${i}`, ['임무장비', `${i}`], `탑재장비${i}`, ['탑재장비', `${i}`]],
      weak: [], neg: [...o, ...o.map(j => `payload${j}`), 'cmd', 'sw', 'switch', 'status', 'stat', 'fail', 'pwr', 'power', 'volt', 'temp', 'mode', 'on', 'off', 'warn', '전원', '상태', '경고', '온도'] }; }),
  // 연료 소모 (v0.73, fuel.js): 엔진 연료 유량(체적) · 엔진 앞 연료 온도
  { key: 'ff', label: '연료 유량', qty: 'flow', kind: 'cont', group: 'extra', range: [-1, 1e5],
    strong: ['ff', 'fflow', 'fuelflow', 'engff', 'wf', ['fuel', 'flow'], ['fuel', 'rate'], ['fuel', 'consumption'], ['eng', 'ff'], ['engine', 'ff'], '연료유량', '연료소모율', '연료소모량', '연료흐름', '시간당연료소모량'], weak: [],
    neg: ['temp', 'temperature', 'press', 'pressure', 'qty', 'quantity', 'total', 'used', 'cmd', 'valve', 'pump', 'filter', '온도', '압력', '누적'] },
  { key: 'fuel_t', label: '연료 온도', qty: 'temp', kind: 'cont', group: 'extra', range: [-60, 150],
    strong: [['fuel', 'temp'], ['fuel', 'temperature'], ['fuel', 'tmp'], ['fuel', 't'], 'fueltemp', 'fueltmp', 'fuelt', 'ftemp', '연료온도'], weak: [],
    neg: ['flow', 'ff', 'press', 'pressure', 'qty', 'quantity', 'oil', 'egt', 'itt', 'tot', 'cmd', '유량', '압력', '오일'] },
  { key: 'batt', label: '배터리 잔량', kind: 'cont', group: 'extra',
    strong: ['batt', 'battery', 'soc', 'bat', ['batt', 'pct'], ['batt', 'level'], ['battery', 'level'], ['battery', 'remain'], ['state', 'charge'], '배터리', '배터리잔량', '전지잔량'], weak: [],
    neg: ['temp', 'curr', 'current', 'amp', 'cmd', 'cell', 'fail', 'warn', '온도', '전류'] },
  { key: 'rssi', label: '데이터링크 수신 세기', kind: 'cont', group: 'extra',
    strong: ['rssi', 'snr', 'linkq', 'lq', ['link', 'quality'], ['link', 'margin'], ['signal', 'strength'], ['rx', 'level'], ['link', 'rssi'], '수신세기', '신호세기', '링크품질', '수신감도'], weak: [],
    neg: ['cmd', 'gps', 'gnss', 'sat', 'cn0'] },
  // GNSS 품질 (v0.78.0, gnss.js): 위성 수 · HDOP (PDOP 만 있으면 PDOP — HDOP 보다 크거나 같아 보수적)
  { key: 'nsat', label: 'GNSS 위성 수', kind: 'cont', group: 'extra', range: [0, 99],
    strong: ['nsat', 'nsats', 'numsat', 'numsats', 'satnum', 'satcount', 'sats', 'numsv', 'nsv', 'svs', ['num', 'sat'], ['num', 'sats'],
        ['sat', 'count'], ['sat', 'num'], ['sat', 'used'], ['sats', 'used'], ['gps', 'sats'], ['gnss', 'sats'], ['gps', 'nsat'], ['sv', 'count'],
        ['sv', 'used'], ['num', 'sv'], '위성수', '사용위성수', '가시위성수'], weak: [],
    neg: ['snr', 'cn0', 'prn', 'elev', 'azim', 'az', 'id', 'cmd', '신호세기'] },
  { key: 'hdop', label: 'GNSS HDOP', kind: 'cont', group: 'extra', range: [0, 100],
    strong: ['hdop', ['gps', 'hdop'], ['gnss', 'hdop'], ['h', 'dop'], '수평정밀도저하'], weak: ['pdop', ['p', 'dop']],
    neg: ['vdop', 'gdop', 'tdop', 'cmd'] },
  { key: 'wspd', label: '풍속', qty: 'speed', kind: 'cont', group: 'extra', range: [-1, 400],
    strong: ['windspeed', 'windspd', 'wspd', 'wndspd', 'ws', ['wind', 'speed'], ['wind', 'spd'], ['wind', 'vel'], ['wind', 'velocity'], '풍속'], weak: [],
    neg: ['dir', 'direction', 'cmd', 'gust', 'max', '풍향'] },
  { key: 'wdir', label: '풍향 (불어오는 쪽)', qty: 'angle', kind: 'cont', group: 'extra', range: [-180, 360],
    strong: ['winddir', 'winddirection', 'wdir', 'wnddir', 'wd', ['wind', 'dir'], ['wind', 'direction'], ['wind', 'from'], '풍향'], weak: [],
    neg: ['speed', 'spd', 'vel', 'cmd', '풍속'] },
  // ── 명령 (지상 → 비행체, 0.93.0): 같은 양의 응답 신호와 같은 칸에 그려 명령 · 응답을 함께 봄 (그래프 기본 배치 plot.js · 보기 '명령 · 응답')
  { key: 'cmd_alt', label: '고도 명령', qty: 'len', kind: 'cont', group: 'cmd', range: [-500, 20000],
    strong: cmdSyn(['alt', 'altitude', 'height', 'hgt'], ['고도']), weak: [], neg: [...CMD_NEG, 'rate', 'dot', 'vs', 'mode'] },
  { key: 'cmd_spd', label: '속도 명령', qty: 'speed', kind: 'cont', group: 'cmd', range: [-5, 2500],
    strong: cmdSyn(['spd', 'speed', 'airspeed', 'aspd', 'ias', 'cas', 'eas', 'tas', 'gs', 'vel'], ['속도', '대기속도']), weak: [], neg: [...CMD_NEG, 'vertical', 'vs', 'rpm', 'eng', 'engine', 'mode', 'wind', 'turn', '수직'] },
  { key: 'cmd_vs', label: '수직 속도 명령', qty: 'vspeed', kind: 'cont', group: 'cmd', range: [-200, 200],
    strong: [...cmdSyn(['vs', 'vspd', 'hdot', 'roc', 'vz'], ['수직속도', '상승률', '강하율']), ['vertical', 'speed', 'cmd'], ['vertical', 'speed', 'command'], ['vertical', 'speed', 'commanded'], ['climb', 'rate', 'cmd']],
    weak: [], neg: [...CMD_NEG, 'mode'] },
  { key: 'cmd_hdg', label: '방위 명령 (Heading · Course)', qty: 'angle', kind: 'cont', group: 'cmd', range: [-180, 360],
    strong: cmdSyn(['hdg', 'heading', 'crs', 'course', 'trk', 'track', 'psi'], ['방위', '기수방위', '침로']), weak: [], neg: [...CMD_NEG, 'rate', 'turn', 'mode'] },
  { key: 'cmd_pitch', label: '피치 명령', qty: 'angle', kind: 'cont', group: 'cmd', range: [-90, 90],
    strong: cmdSyn(['pitch', 'theta', 'ptch'], ['피치', '피치각']), weak: [], neg: [...CMD_NEG, 'rate', 'q', 'trim', 'stick'] },
  { key: 'cmd_roll', label: '롤 명령', qty: 'angle', kind: 'cont', group: 'cmd', range: [-180, 180],
    strong: cmdSyn(['roll', 'phi', 'bank'], ['롤', '롤각', '경사각']), weak: [], neg: [...CMD_NEG, 'rate', 'p', 'trim', 'stick'] },
  { key: 'cmd_thr', label: '추력 · 스로틀 명령', kind: 'cont', group: 'cmd',
    strong: cmdSyn(['thr', 'throttle', 'thrtl', 'tla', 'pla', 'power', 'pwr', 'thrust', 'rpm'], ['스로틀', '추력', '출력']), weak: [], neg: [...CMD_NEG, 'mode'] },
  { key: 'cmd_elev', label: '승강타 명령', qty: 'angle', kind: 'cont', group: 'cmd', range: [-60, 60],
    strong: cmdSyn(['elev', 'elevator', 'de'], ['승강타']), weak: [], neg: [...CMD_NEG, 'trim', 'tab', 'elevation'] },
  { key: 'cmd_ail', label: '도움날개 명령', qty: 'angle', kind: 'cont', group: 'cmd', range: [-60, 60],
    strong: cmdSyn(['ail', 'aileron', 'da'], ['도움날개', '보조익']), weak: [], neg: [...CMD_NEG, 'trim', 'tab'] },
  { key: 'cmd_rud', label: '방향타 명령', qty: 'angle', kind: 'cont', group: 'cmd', range: [-60, 60],
    strong: cmdSyn(['rud', 'rudder', 'dr'], ['방향타']), weak: [], neg: [...CMD_NEG, 'trim', 'tab'] },
  { key: 'cmd_mode', label: '조종방식 명령 (코드)', kind: 'disc', group: 'cmd', modeLike: true,
    strong: cmdSyn(['mode', 'fltmode', 'apmode'], ['모드', '조종방식']), weak: [], neg: ['err', 'error', 'valid', 'vld', 'status', 'type', 'sys', 'system', 'eng', 'engine', '체계'] },
];

/* 열 이름 → 낱말·붙여쓴 이름·단위 */
function headerInfo(h) {
  let unit = null, ub = '';
  const keepTxt = [];
  for (const m of h.matchAll(/[\[(（]([^\])）]+)[\])）]/g)) {
    const bl = m[1].trim().toLowerCase(), w = UNIT_WORDS[bl.replace(/\s/g, '')] || UNIT_WORDS[bl.replace(/[^a-z°²/0-9가-힣]/g, '')];
    if (w && !ub) { ub = bl; unit = w; } else keepTxt.push(m[1]);           // 예) "Alt (MSL) [ft]" → 단위 ft, 낱말 msl
  }
  let s = h.replace(/[\[(（][^\])）]*[\])）]/g, ' ') + ' ' + keepTxt.join(' ');
  s = s.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2');
  const low = s.toLowerCase();
  const tokens = low.split(/[^a-z0-9가-힣°]+/).filter(Boolean);
  const more = [];
  for (const t of tokens) {
    const m = t.match(/^([a-z]+)(\d+)$/);
    if (m && !['n1', 'n2', 'wgs84', 'm2'].includes(t)) more.push(m[1]);
    const k = t.match(/^([가-힣]+)([a-z]+)$|^([a-z]+)([가-힣]+)$/);   // '고도ft' 같이 붙은 것
    if (k) more.push(...(k[1] ? [k[1], k[2]] : [k[3], k[4]]));
  }
  const toks = [...new Set([...tokens, ...more])];
  const compact = low.replace(/[^a-z0-9가-힣]/g, '');
  // 단위: 괄호 안 → 마지막 낱말 → 이름에 숨은 단위
  if (!unit && toks.length > 1) {
    const last = tokens[tokens.length - 1], two = tokens.slice(-2).join('');
    const w = UNIT_WORDS[two] || UNIT_WORDS[last];          // 'deg'+'c' → degC
    if (w && !(w[1] === 'm' && tokens.length < 2)) unit = w;
  }
  if (!unit) for (const t of tokens.slice(1, -1)) if (MID_UNIT.includes(t)) { unit = UNIT_WORDS[t]; break; }    // Altitude_ft_MSL 처럼 가운데 단위 (헷갈리는 m·c·g·k 는 빼고)
  if (!unit && /℃/.test(h)) unit = ['temp', '°C'];
  if (!unit) for (const t of toks) if (IMPLIED_UNIT[t]) { unit = IMPLIED_UNIT[t]; break; }
  if (!unit && /km\/h|㎞\/h/i.test(h)) unit = ['speed', 'km/h'];
  if (!unit && /m\/s\b/i.test(h)) unit = ['speed', 'm/s'];
  if (!unit && /ft\/min/i.test(h)) unit = ['vspeed', 'ft/min'];
  return { toks: new Set(toks), compact, unit, unitText: ub };
}
/* 앞부분 값 통계 */
function colStats(sample, ci) {
  let n = 0, num = 0, mn = Infinity, mx = -Infinity, int = true;
  const distinct = new Set();
  for (const r of sample) {
    const s = r[ci]; if (s === undefined) continue;
    const x = s.trim().replace(/"/g, ''); if (!x) continue;
    n++;
    const v = Number(/^-?\d+,\d+$/.test(x) ? x.replace(',', '.') : x);
    if (isFinite(v)) { num++; if (v < mn) mn = v; if (v > mx) mx = v; if (!Number.isInteger(v)) int = false; }
    if (distinct.size <= 50) distinct.add(x);
  }
  return { n, num, mn, mx, int, distinct: distinct.size, numeric: n > 0 && num / n > 0.95, values: [...distinct].slice(0, 6) };
}
function synHit(syn, H) {
  if (Array.isArray(syn)) return syn.every(w => H.toks.has(w) || (/[가-힣]/.test(w) && H.compact.includes(w)));
  if (/[가-힣]/.test(syn)) return H.compact.includes(syn);
  return H.toks.has(syn) || H.compact === syn;
}
/* 이중 계통 번호: ADS 1 / ADS 2, ADC1_… → 1 (없으면 0). 같은 항목이 계통마다 있으면 1번을 기본으로 (v0.28) */
const SENSOR_SRC = ['ads', 'adc', 'adiru', 'adu', 'adahrs', 'egi', 'ins', 'irs', 'ahrs'];
function sensorNo(H) {
  for (const t of H.toks) { const m = t.match(/^([a-z]+)([1-4])$/); if (m && SENSOR_SRC.includes(m[1])) return +m[2]; }
  if (SENSOR_SRC.some(w => H.toks.has(w))) for (const d of ['1', '2', '3', '4']) if (H.toks.has(d)) return +d;
  return 0;
}
/* 항목 P 에 대한 열 점수와 근거 */
/* 0.89.0: 열 이름의 단위가 이 항목의 양에도 있는 표기면 그 양의 단위로 본다 (수직 속도 'VS_m/s' 의 m/s 를 속도 km/h 쪽으로 읽어 감점하던 것) */
function unitAs(P, H) {
  if (!H || !H.unit || !P.qty || H.unit[0] === P.qty || !UNITS[P.qty] || !UNITS[P.qty].list[H.unit[1]]) return H;
  return Object.assign({}, H, { unit: [P.qty, H.unit[1]] });
}
function scoreColumn(P, H, st) {
  H = unitAs(P, H);
  let sc = 0; const why = [];
  const strong = P.strong.find(s => synHit(s, H)), weak = !strong && P.weak.find(s => synHit(s, H));
  if (strong) { sc += 12; why.push(`이름 '${[].concat(strong).join('+')}'`); }
  else if (weak) { sc += 5; why.push(`일반 이름 '${[].concat(weak).join('+')}'`); }
  else return { sc: -99 };
  const neg = P.neg.find(s => synHit(s, H));
  if (neg) { sc -= 10; why.push(`'${[].concat(neg).join('+')}' 포함(감점)`); }
  else if (P.group !== 'cmd') { const cw = CMD_TOK.find(w => H.toks.has(w)) || ['명령', '지령', '목표'].find(w => H.compact.includes(w)); if (cw) { sc -= 10; why.push(`명령 낱말 '${cw}' 포함(감점)`); } }     // 0.93.0: 명령 열은 응답 항목으로 고르지 않음
  const no = sensorNo(H);
  if (no === 1) { sc += 1; why.push('1번 계통(기본)'); } else if (no > 1) { sc -= 1; why.push(`${no}번 계통(예비)`); }
  if (H.unit) {
    if (P.qty && H.unit[0] === P.qty) { sc += 3; why.push(`단위 ${H.unit[1]}`); }
    else if (P.qty === 'len' && H.unit[0] === 'speed') { sc -= 6; why.push(`단위 ${H.unit[1]}(속도)`); }
    else if (P.qty && H.unit[0] !== P.qty) { sc -= 6; why.push(`단위 ${H.unit[1]} 맞지 않음`); }
    else if (!P.qty && P.kind === 'disc') sc -= 3;
  }
  if (st && st.n) {
    if (P.bin) { if (st.numeric && st.mn >= 0 && st.mx <= 1 && st.int) { sc += 3; why.push('값 0/1'); } else { sc -= 8; why.push(`값 ${st.values.slice(0, 3).join(',')}… (0/1 아님)`); } }
    else if (P.modeLike) { if ((st.numeric && st.int && st.distinct <= 40) || (!st.numeric && st.distinct <= 40)) { sc += 2; why.push(`값 ${st.distinct}종류`); } else { sc -= 6; why.push('값 종류가 너무 많음'); } }
    else if (P.range && st.numeric) {
      const k = H.unit && UNITS[H.unit[0]] && UNITS[H.unit[0]].list[H.unit[1]] ? UNITS[H.unit[0]].list[H.unit[1]] : [1, 0];
      const lo = st.mn * k[0] + k[1], hi = st.mx * k[0] + k[1];
      if (lo >= P.range[0] && hi <= P.range[1]) { sc += 2; why.push(`값 ${+st.mn.toFixed(3)}~${+st.mx.toFixed(3)}`); }
      else { sc -= 8; why.push(`값 ${+st.mn.toFixed(3)}~${+st.mx.toFixed(3)} (범위 밖)`); }
    } else if (P.kind === 'cont' && !st.numeric) { sc -= 8; why.push('숫자가 아님'); }
  }
  return { sc, why };
}

/* ---------- STANAG 4586 (무인기 지상통제 데이터 링크 인터페이스) ----------
 * 근거: STANAG 4586 Edition 2 (공개본) Annex B Appendix 1, §1.7.2 Units, 메시지 #101~#106 필드 표.
 *  - 단위는 SI: 모든 각도(위경도 포함) rad, 속도 m/s, 고도 m, 외기온도 K, 시간 = 1970-01-01 UTC 부터 초
 *  - W_Speed·Z_Body_Accel 은 +아래 → 부호를 바꿈. WOW 필드는 없음(기체 고유 자료로 받아야 함)
 * [필드 ID, 이름(붙여쓴 소문자), 항목, 단위, 우선순위 가점, 설명]   ctx = STANAG 파일일 때만 (일반 이름과 겹침)
 */
/** @type {[string, string[], string, string, number, string, string?][]} */
const STANAG_FIELDS = [
  ['0101.04', ['latitude'], 'lat', 'rad', 0, '#101 Inertial States'],
  ['0101.05', ['longitude'], 'lon', 'rad', 0, '#101 Inertial States'],
  ['0101.06', ['altitude'], '@alt', 'm', -1, '#101 Inertial States (Altitude Type 에 따름)'],
  ['0101.08', ['uspeed'], 'gs_n', 'm/s', 0, '#101 Inertial States, 북쪽 성분', 'ctx'],
  ['0101.09', ['vspeed'], 'gs_e', 'm/s', 0, '#101 Inertial States, 동쪽 성분', 'ctx'],
  ['0101.10', ['wspeed'], 'vs', 'm/s (+아래)', -1, '#101 Inertial States, +아래 → 부호 바꿈', 'ctx'],
  ['0101.14', ['phi'], 'roll', 'rad', 0, '#101 Inertial States (Euler)'],
  ['0101.15', ['theta'], 'pitch', 'rad', 0, '#101 Inertial States (Euler)'],
  ['0101.16', ['psi'], 'hdg', 'rad', 0, '#101 Inertial States (Euler yaw)', 'ctx'],
  ['0102.04', ['angleofattack'], 'aoa', 'rad', 0, '#102 Air and Ground Relative States'],
  ['0102.05', ['angleofsideslip'], 'aos', 'rad', 0, '#102 Air and Ground Relative States'],
  ['0102.06', ['trueairspeed'], 'tas', 'm/s', 0, '#102 Air and Ground Relative States'],
  ['0102.07', ['indicatedairspeed'], 'cas', 'm/s', 0, '#102 Air and Ground Relative States'],
  ['0102.08', ['outsideairtemp', 'outsideairtemperature'], 'oat', 'K', 0, '#102 Air and Ground Relative States'],
  ['0102.12', ['barometricaltitude'], 'alt_msl', 'm', 1, '#102 Air and Ground Relative States'],
  ['0102.13', ['barometricaltituderate'], 'vs', 'm/s', 1, '#102 Air and Ground Relative States (+위)'],
  ['0102.14', ['pressurealtitude'], 'alt_msl', 'm', 0, '#102 Air and Ground Relative States'],
  ['0102.15', ['aglaltitude'], 'radalt', 'm', 0, '#102 AGL 고도 (레이더 고도 대신 사용)'],
  ['0102.16', ['wgs84altitude'], 'alt_wgs', 'm', 0, '#102 Air and Ground Relative States'],
  ['0102.17', ['uground'], 'gs_n', 'm/s', 1, '#102 Air and Ground Relative States, 북쪽 성분'],
  ['0102.18', ['vground'], 'gs_e', 'm/s', 1, '#102 Air and Ground Relative States, 동쪽 성분'],
  ['0103.06', ['zbodyaccel'], 'nz', 'm/s² (+아래)', 0, '#103 Body-Relative Sensed States, +아래 → 부호 바꿈'],
  ['0104.12', ['powerlevel'], 'thr', null, 1, '#104 Vehicle Operating States (평균 스로틀 %)'],
  ['0105.07', ['enginepowersetting'], 'thr', null, 0, '#105 Engine Operating States (%)'],
  ['0105.08', ['enginespeed'], 'rpm', 'rad/s', 0, '#105 Engine Operating States'],
  ['0106.04', ['selectflightpathcontrolmode', 'flightpathcontrolmode'], 'mode', null, 0, '#106 Vehicle Operating Mode Report'],
];
/* STANAG 파일인지 판단할 때 쓰는 이름 (일반 CSV 에는 잘 안 나옴) */
const STANAG_MARKS = ['uspeed', 'vspeed', 'wspeed', 'phi', 'theta', 'psi', 'phidot', 'thetadot', 'psidot', 'angleofattack', 'angleofsideslip', 'uground', 'vground', 'uwind', 'vwind',
  'zbodyaccel', 'xbodyaccel', 'ybodyaccel', 'selectflightpathcontrolmode', 'altitudetype', 'cucsid', 'vehicleid', 'timestamp', 'aglaltitude', 'wgs84altitude', 'barometricaltitude',
  'altimetersetting', 'magneticvariation', 'landinggearstate', 'powerlevel'];
/* #106 Select Flight Path Control Mode 값 (Ed.2 표 B1-30) */
const STANAG_MODES = { 0: 'No Mode', 2: 'Flight Director (수동)', 11: 'Waypoint', 12: 'Loiter', 15: 'Autopilot', 16: 'Terrain Avoidance', 17: 'NavAid', 19: 'Autoland Engage', 20: 'Autoland Wave-off', 21: 'Launch', 22: 'Slave to Sensor' };
function stanagModeName(v) { return STANAG_MODES[v] || (v >= 32 && v <= 255 ? `기체 고유 ${v}` : null); }
const STANAG_PREFIX = /^(inertialstates|airandgroundrelativestates|bodyrelativesensedstates|vehicleoperatingstates|engineoperatingstates|vehicleoperatingmodereport|msg\d{2,4}|message\d{2,4}|m\d{3,4}|0?1\d{2}|\d{4})+/;
const STANAG_UNIT_SUFFIX = /(rad|rads|radps|deg|m|ms|mps|k|degk|pa|s|sec|pct|percent|ms2)$/;
/* 열 이름 → STANAG 필드 (없으면 null) */
function stanagMatch(h) {
  const id = h.match(/(?:^|[^0-9])0?(10[1-6])[._](\d{1,2})(?![0-9])/);
  if (id) { const fid = `0${id[1]}.${id[2].padStart(2, '0')}`; const e = STANAG_FIELDS.find(x => x[0] === fid); if (e) return { e, by: `필드 ID ${fid}` }; }
  const c0 = h.replace(/[\[(（][^\])）]*[\])）]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const c of [c0, c0.replace(STANAG_PREFIX, ''), c0.replace(STANAG_UNIT_SUFFIX, ''), c0.replace(STANAG_PREFIX, '').replace(STANAG_UNIT_SUFFIX, '')]) {
    if (!c) continue;
    const e = STANAG_FIELDS.find(x => x[1].includes(c));
    if (e) return { e, by: `이름 ${e[1][0]}` };
  }
  return null;
}
function isStanagName(h) {
  const c0 = h.replace(/[\[(（][^\])）]*[\])）]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const c = c0.replace(STANAG_PREFIX, '').replace(STANAG_UNIT_SUFFIX, '');
  return /(?:^|[^0-9])0?10[1-6][._]\d{1,2}(?![0-9])/.test(h) || STANAG_MARKS.includes(c0) || STANAG_MARKS.includes(c);
}
/* STANAG 후보 (파일이 STANAG 형식이면 ctx 필드·SI 기본 단위까지) */
function stanagCandidates(F, fi, refOf, exclude, skip) {
  const out = [], marks = F.headers.filter(isStanagName).length, isFile = marks >= 3;
  const typeCol = F.headers.findIndex(h => /altitudetype$/.test(h.toLowerCase().replace(/[^a-z0-9]/g, '')));
  F.headers.forEach((h, ci) => {
    const r = refOf(fi, h); if (exclude.has(r)) return;
    const m = stanagMatch(h); if (!m) return;
    let [fid, , key, unit, pri, note, ctx] = m.e;
    if (ctx && !isFile) return;
    const why = [`STANAG 4586 ${fid} ${note}`, m.by];
    if (key === '@alt') {                       // #101 Altitude: Altitude Type 열의 값으로 종류 결정
      if (typeCol < 0) { key = 'alt_msl'; why.push('Altitude Type 열 없음 → 기압고도로 봄'); pri -= 3; }
      else {
        const st = colStats(F.sample || [], typeCol), t = Math.round(st.mn);
        key = { 0: 'alt_msl', 1: 'alt_msl', 2: 'radalt', 3: 'alt_wgs' }[t] || 'alt_msl';
        why.push(`Altitude Type = ${t} (${['Pressure', 'Baro', 'AGL', 'WGS-84'][t] || '?'})`);
      }
    }
    if (skip.has(key)) return;
    const P = PARAMS.find(x => x.key === key);
    const H = unitAs(P, headerInfo(h));
    let llAuto = false;
    if (H.unit && P.qty && H.unit[0] === P.qty) { unit = H.unit[1]; why.push(`이름의 단위 ${unit}`); }   // 열 이름에 단위가 있으면 그것을 따름
    else if (!isFile && P.qty) {
      // STANAG 파일로 보기 어려운데 단위 표시도 없음: 위경도만 값으로 rad/deg 추정, 나머지는 일반 기본 단위
      if (key === 'lat' || key === 'lon') { unit = 'deg'; llAuto = true; why.push('단위 표시 없음 → 위도·경도 두 열의 값으로 deg/rad 판단'); }
      else { unit = Object.keys(UNITS[P.qty].list)[0]; why.push(`단위 표시 없음 → ${unit} 로 봄(다르면 바꾸세요)`); pri -= 2; }
    }
    let sc = 20 + pri;
    // STANAG 파일로 보기 어렵고 단위 표시도 없으면 '보통'까지만 (예: 일반 CSV 의 "Altitude" 가 ft 일 수 있음)
    if (!isFile && !(H.unit && P.qty && H.unit[0] === P.qty) && P.qty && key !== 'lat' && key !== 'lon') { sc = Math.min(sc, 13); why.push('일반 CSV 의 STANAG 이름 → 단위 확인 필요'); }
    const st = colStats(F.sample || [], ci);
    if (P.range && st.numeric) {
      const k = unit && P.qty && UNITS[P.qty].list[unit] ? UNITS[P.qty].list[unit] : [1, 0];
      const lo = Math.min(st.mn * k[0] + k[1], st.mx * k[0] + k[1]), hi = Math.max(st.mn * k[0] + k[1], st.mx * k[0] + k[1]);
      if (lo >= P.range[0] && hi <= P.range[1]) why.push(`값 ${+st.mn.toFixed(4)}~${+st.mx.toFixed(4)}${unit && unit !== UNITS[P.qty].base ? ` (${unit})` : ''}`);
      else { sc -= 12; why.push(`값 ${+st.mn.toFixed(4)}~${+st.mx.toFixed(4)} 범위 밖`); }
    }
    if (unit && P.qty && UNITS[P.qty].list[unit] && unit !== UNITS[P.qty].base) why.push(`${unit} → ${UNITS[P.qty].base} 변환`);
    out.push({ key, ref: r, sc, why, unit: P.qty ? unit : null, col: h, stanag: true, st, llAuto });
  });
  return { out, isFile };
}
/* 여러 파일의 열을 한꺼번에 판단. exclude: 시간 열 등 제외할 ref 집합. 반환: {key: {ref, sc, conf, why, unit}} */
function identifyColumns(files, exclude, refOf, skip = new Set()) {
  const cands = [];
  files.forEach((F, fi) => {
    if (!F.rep) return;
    const sg = stanagCandidates(F, fi, refOf, exclude, skip);
    cands.push(...sg.out);
    if (sg.isFile) files.stanag = true;
    F.headers.forEach((h, ci) => {
      const r = refOf(fi, h);
      if (exclude.has(r)) return;
      const H0 = headerInfo(h), st = colStats(F.sample || [], ci);
      // ICD 사전에 있는 열: 설명·약어를 이름처럼 보고, 단위는 ICD 단위 (열 이름 괄호 단위가 있으면 그것이 먼저)
      const EX = typeof icdFindEx === 'function' ? icdFindEx(h) : null, E = EX && EX.e;
      let HI = null, uBad = false;
      if (E) { HI = headerInfo(`${E.d || ''} ${E.n || ''}`.replace(/[\[(（][^\])）]*[\])）]/g, ' ')); const iu = icdUnit(E.u, E); uBad = !!E.u && !iu && !icdUnitless(E.u); HI.unit = (H0.unitText && H0.unit) || iu || null; }
      for (const P of PARAMS) {
        if (skip.has(P.key)) continue;
        let H = H0, r1 = (P.key !== 'time2' && TIME_LIKE.test(h) && !P.strong.some(s => synHit(s, H0))) ? { sc: -99 } : scoreColumn(P, H0, st);
        if (HI) {
          const r2 = scoreColumn(P, HI, st);
          if (r2.sc > -99) { r2.sc += EX.exact ? 3 : 0; r2.why.unshift(`ICD ${E.n || E.id}${EX.exact ? '' : ' (일부 일치)'}${E.d ? ` "${E.d}"` : ''}${E.u ? ` [${E.u}]` : ''}`);
            if (uBad && P.qty) { r2.sc = Math.min(r2.sc, 13); r2.why.push(`ICD 단위 "${E.u}" 를 모름 → 단위를 확인하세요`); } }
          if (r2.sc >= r1.sc) { r1 = r2; H = HI; }
        }
        const { sc, why } = r1;
        if (sc < 10) continue;
        // STANAG 파일인데 단위 표시가 없으면 SI 기본(rad·m/s·m·K)
        H = unitAs(P, H);
        let unit = H.unit && P.qty && H.unit[0] === P.qty ? H.unit[1] : null;
        if (!unit && sg.isFile && P.qty) { unit = { angle: 'rad', speed: 'm/s', len: 'm', temp: 'K', vspeed: 'm/s', accel: 'm/s²' }[P.qty] || null; if (unit) why.push(`STANAG 파일 → 기본 단위 ${unit}`); }
        if (sc >= 10) cands.push({ key: P.key, ref: r, sc, why, unit, col: h, st, llAuto: (P.key === 'lat' || P.key === 'lon') && !unit });
      }
    });
  });
  // 0.90.6: 이중 계통 열(EECU1/EECU2, PFMU1/PFMU2, EGI1/EGI2, FLCC1/FLCC2 …)은 #1 을 먼저 고르고, 고른 열의 다른 계통 짝은 다른 항목에 쓰지 않음 (redund.js 가 짝으로 묶음)
  const chOf = c => (c._ch === undefined ? (c._ch = chanOf(c.col)) : c._ch);
  cands.sort((a, b) => b.sc - a.sc || ((chOf(a) || { no: 1 }).no - (chOf(b) || { no: 1 }).no));
  const out = {}, usedRef = new Set(), usedBase = new Set();
  for (const c of cands) {
    const ch = chOf(c);
    if (out[c.key] || usedRef.has(c.ref) || (ch && usedBase.has(ch.base))) continue;
    out[c.key] = Object.assign(c, { conf: c.sc >= 14 ? '높음' : '보통' });
    usedRef.add(c.ref); if (ch) usedBase.add(ch.base);
  }
  const la = out.lat, lo = out.lon;
  if (la && lo && (la.llAuto || lo.llAuto)) {
    const mx = c => c.st && c.st.numeric ? Math.max(Math.abs(c.st.mn), Math.abs(c.st.mx)) : NaN;
    const rad = mx(la) <= Math.PI / 2 + 1e-9 && mx(lo) <= Math.PI + 1e-9 && !(la.unit === 'deg' && !la.llAuto) && !(lo.unit === 'deg' && !lo.llAuto);
    for (const c of [la, lo]) if (c.llAuto) { c.unit = rad ? 'rad' : 'deg'; c.why.push(rad ? '위도 |값| ≤ π/2, 경도 |값| ≤ π → rad 로 봄 (확인 필요)' : '값 범위로 deg'); if (rad) c.conf = '보통'; }
  } else for (const c of [la, lo]) if (c && c.llAuto) c.unit = 'deg';
  out._stanag = !!files.stanag;
  return out;
}
const TIME_LIKE = /(^|[^a-z])(time|utc|tow|irig|stamp|timestamp|sec|msec|date)([^a-z]|$)|시간|시각|일시/i;
/* 열 지정 항목 목록 · 키 → 항목 (v0.55 에 app.js 에서 옮김: limits.js 한계 초과 해석도 씀) */
const FIELDS = PARAMS.map(p => ({ key: p.key, label: p.label, unit: p.qty ? UNITS[p.qty].base : '', kind: p.kind, qty: p.qty || null, group: p.group, defUnit: p.defUnit || '' }));
const FIELD = Object.fromEntries(FIELDS.map(f => [f.key, f]));

/* ==================== 이중 계통 열 이름 (0.90.7 에 redund.js 에서 옮김: 열 인식 · 이중 계통이 같이 씀) ====================
 * 같은 항목이 계통마다 열로 내려옴: ADS1_IAS / ADS2_IAS, EGI 1 Lat / EGI 2 Lat, EECU1 · PFMU1 · FLCC1 / …2, IAS#1 / IAS#2 */
const RED_FAM = ['eecu', 'fadec', 'ecu', 'emu', 'pfmu', 'fmu', 'flcc', 'flcs', 'dfcc', 'ads', 'adc', 'adiru', 'adu', 'adahrs', 'egi', 'ins', 'irs', 'ahrs', 'gps', 'gnss', 'lrra', 'radalt', 'ra', 'fcc', 'fcs', 'vms', 'mc', 'dl', 'ch', 'chan', 'channel', 'sys', '계통', '채널'];
const RED_FAM_RE = new RegExp(`(^|[^a-z가-힣])(${RED_FAM.join('|')})\\s*[#_\\-. ]?\\s*([1-4])(?![0-9])`, 'i');
/* 열 이름의 계통 번호: {no, fam, base} (base = 번호를 # 로 바꾼 이름, 짝 비교용) */
function chanOf(h) {
  h = String(h || '');
  let m = h.match(RED_FAM_RE);
  if (m) { const at = m.index + m[1].length, s = h.slice(at, at + m[0].length - m[1].length);
    return { no: +m[3], fam: m[2].toUpperCase(), base: (h.slice(0, at) + s.replace(/[1-4]$/, '#') + h.slice(at + s.length)).toLowerCase() }; }
  m = h.match(/#\s*([1-4])(?![0-9])/);
  if (m) return { no: +m[1], fam: '#', base: (h.slice(0, m.index) + '#?' + h.slice(m.index + m[0].length)).toLowerCase() };
  return null;
}

/* ==================== 연료 탱크 규칙 한 곳 (0.90.7, 구조 검토 §36 안 A) ====================
 * has(k) = 그 신호(또는 열)가 있는지. 열 지정 · 신호 합성 · 중량 · 연료 소모 · MATLAB(private/fueltanks.m)이 이 규칙만 씀.
 *  ① fusFromFuel: '연료량'(fuel) 이 있고 동체 탱크가 없으며, 열 이름(opt.fuelName)에 동체 · fus · body 가 있거나
 *     좌 · 우 탱크가 있고 이름이 전체 합계(TOTAL · TOT · 합계 · 총 연료)로 보이지 않으면 → 그 열은 동체(중앙) 탱크.
 *     이미 합성한 총 연료량(opt.fuelSynth)은 옮기지 않음. 0.90.8: 합계 열을 옮기면 좌 + 우가 두 번 더해짐 (fuelTotal = 합계로 봄)
 *  ② tanks: 있는 탱크 (좌 · 동체 · 우 차례). gauge: 연료량 합에 쓰는 키 = tanks, 없으면 전체 열 fuel
 *  ③ synth: 탱크가 둘 이상이면 총 연료량 = 그 합 (따로 지정한 전체 열보다 먼저). sum = 합 차례 (좌 · 우 · 동체, 이름표 · 시간축 기준)
 *  ④ weight: 중량 항목 [키, 이름] = gauge + 제빙액 + 임무장비 자료 열 pay1~4   (이륙 · 착륙 중량 = 기준중량 + 설정 임무장비(자료 열 없는 칸) + 이 항목 합) */
const FUEL_TANK_KEYS = ['fuel_l', 'fuel_c', 'fuel_r'];
const FUEL_PART_NAME = { fuel_l: '연료 좌', fuel_c: '연료 동체', fuel_r: '연료 우', fuel: '연료 전체', deice: '제빙액', pay1: '임무장비 1 (자료)', pay2: '임무장비 2 (자료)', pay3: '임무장비 3 (자료)', pay4: '임무장비 4 (자료)' };
const PAY_SIG_KEYS = ['pay1', 'pay2', 'pay3', 'pay4'];      // 0.92.0 조종사가 넣은 임무장비 무게 열
const FUEL_SUM_KEYS = ['fuel_l', 'fuel_r', 'fuel_c'];
const FUEL_TANK_SHORT = { fuel_l: '좌', fuel_c: '동체', fuel_r: '우' };
const FUEL_FUS_RE = /동체|fus|body/i, FUEL_TOTAL_RE = /(^|[^a-z])tot(al)?([^a-z]|$)|합계|총\s*연료|^\s*총/i;
function fuelTanksOn(has, opt = {}) {
  const nm = opt.fuelName || '', byName = FUEL_FUS_RE.test(nm), fuelTotal = !!(has('fuel') && !byName && FUEL_TOTAL_RE.test(nm));
  const fusFromFuel = !!(has('fuel') && !has('fuel_c') && !opt.fuelSynth && (byName || ((has('fuel_l') || has('fuel_r')) && !fuelTotal)));
  const tanks = FUEL_TANK_KEYS.filter(k => has(k)), gauge = tanks.length ? tanks : has('fuel') ? ['fuel'] : [];
  return { fusFromFuel, fuelTotal, tanks, gauge, sum: FUEL_SUM_KEYS.filter(k => has(k)), synth: tanks.length >= 2, weight: [...gauge, ...(has('deice') ? ['deice'] : []), ...PAY_SIG_KEYS.filter(k => has(k))].map(k => [k, FUEL_PART_NAME[k]]) };
}

/* 파생 신호 (0.90.7, 구조 검토 §36 안 C) — 계산만, 전역 S 를 읽지 않음: sig → { put: {키: 신호}, del: [키], notes: [{ sig, value, msg }] }
 *  notes (0.90.8): 연료량 열을 탱크 합으로 대신했으면 품질 점검 '주의' 줄로 알림
 *  ① GS 합성: GS 가 없고 북 · 동 성분이 있으면 √(N² + E²) (STANAG 등)
 *  ② 연료 탱크 규칙 (params.js fuelTanksOn): 좌 · 우 탱크가 있는 '연료량' 열 → 동체(중앙) 탱크, 탱크가 둘 이상이면 총 연료량 = 그 합
 * 다른 신호 값은 시각으로 보간 (sampleAt, grid = 지난 시간축 · 없으면 null) */
function derivedSigsOn(sig, cfg, grid = null) {
  const put = {}, del = [], has = k => !del.includes(k) && !!(put[k] || sig[k]), get = k => put[k] || sig[k], at = (k, t) => sampleAt(get(k), t, cfg, grid);
  if (!has('gs') && has('gs_n') && has('gs_e')) {
    const N = get('gs_n'), E = get('gs_e');
    put.gs = Object.assign({}, N, { v: Float64Array.from(N.t, (t, i) => Math.hypot(N.v[i], at('gs_e', t))), label: 'Ground Speed (북·동 성분 합성)', col: `√(${N.col}² + ${E.col}²)`, missT: 0, back: 0, dup: 0 });
  }
  const F0 = sig.fuel, notes = [];
  if (fuelTanksOn(has, { fuelName: F0 && F0.col }).fusFromFuel) { put.fuel_c = Object.assign({}, get('fuel'), { key: 'fuel_c', label: '연료량 동체(중앙)' }); del.push('fuel'); }
  const T = fuelTanksOn(has);
  if (T.synth) {
    const K = T.sum, A = get(K[0]);
    put.fuel = Object.assign({}, A, { v: Float64Array.from(A.t, (t, i) => K.reduce((a, k, j) => a + (j ? at(k, t) : A.v[i]), 0)), key: 'fuel',
      label: `총 연료량 (${K.map(k => FUEL_TANK_SHORT[k]).join(' + ')} 합성)`, col: K.map(k => get(k).col).join(' + '), missT: 0, back: 0, dup: 0 });
    const j = del.indexOf('fuel'); if (j >= 0) del.splice(j, 1);
    if (F0 && !put.fuel_c) notes.push({ sig: `연료량 (${F0.col})`, value: `${K.map(k => FUEL_TANK_SHORT[k]).join(' · ')} 탱크 합으로 대신함`,
      msg: '이 열은 전체 합계로 보거나 동체 탱크가 따로 있어 동체 탱크로 보지 않았습니다. 총 연료량 · 중량은 탱크 열의 합으로 계산합니다. 이 열이 동체 탱크이면 열 지정에서 연료량 동체로 지정하세요.' });
  }
  return { put, del, notes };
}

/* ---------- 열 이름 판단: 시간 열 · 기본 단위 (0.94.9, 구조 검토 §40 안 2: app.js · mapping.js 에서 옮김. 열 지정 상태 mapstate.js 가 화면 파일을 부르지 않게) ---------- */
const defUnitOf = fd => fd.qty ? (fd.defUnit && UNITS[fd.qty].list[fd.defUnit] ? fd.defUnit : Object.keys(UNITS[fd.qty].list)[0]) : '';   // 열 이름에 단위가 없을 때
const W = w => `(^|[^a-z])(${w})([^a-z]|$)`;      // 단어 경계 (밑줄 포함)
const GUESS = { time: [/utc/i, new RegExp(W('time|sod|datetime|date_?time|timestamp|time_?stamp|sec_?of_?day|seconds_?of_?day') + '|시간|시각', 'i')] };     // 0.94.7: SOD · DATETIME · TIMESTAMP
function guessTimeCol(hs) {       // UTC > TIME(그대로) > 그 밖의 시간 열 > GPS·TOW·WEEK (GPS 주 초는 날짜·윤초가 달라 기본으로는 안 고름)
  const sc = h => /utc/i.test(h) ? 4 : /^\W*time\W*$/i.test(h) ? 3 : /gps|tow|week|egi|ins/i.test(h) ? 1 : 2;
  let best = '', bs = 0;
  for (const h of hs) if (GUESS.time.some(re => re.test(h)) && !/week/i.test(h) && sc(h) > bs) { bs = sc(h); best = h; }
  return best;
}
