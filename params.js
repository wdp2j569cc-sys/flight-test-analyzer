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
  len:    { base: 'm',    list: { m: [1, 0], ft: [0.3048, 0] } },
  vspeed: { base: 'm/s',  list: { 'm/s': [1, 0], 'ft/min': [0.00508, 0], 'm/min': [1 / 60, 0] } },
  angle:  { base: '°',    list: { deg: [1, 0], rad: [180 / Math.PI, 0] } },
  temp:   { base: '°C',   list: { '°C': [1, 0], K: [1, -273.15], '°F': [5 / 9, -32 * 5 / 9] } },
  accel:  { base: 'g',    list: { g: [1, 0], 'm/s²': [1 / 9.80665, 0] } },
};
/* 단위 표기 → [종류, 단위] */
const UNIT_WORDS = {
  kt: ['speed', 'kt'], kts: ['speed', 'kt'], knot: ['speed', 'kt'], knots: ['speed', 'kt'], kn: ['speed', 'kt'],
  kmh: ['speed', 'km/h'], kph: ['speed', 'km/h'], kmph: ['speed', 'km/h'], 'km/h': ['speed', 'km/h'], mps: ['speed', 'm/s'], 'm/s': ['speed', 'm/s'], mph: ['speed', 'mph'],
  ft: ['len', 'ft'], feet: ['len', 'ft'], m: ['len', 'm'], meter: ['len', 'm'], meters: ['len', 'm'],
  fpm: ['vspeed', 'ft/min'], 'ft/min': ['vspeed', 'ft/min'], ftmin: ['vspeed', 'ft/min'], 'm/min': ['vspeed', 'm/min'],
  deg: ['angle', 'deg'], degree: ['angle', 'deg'], degrees: ['angle', 'deg'], '°': ['angle', 'deg'], 도: ['angle', 'deg'], rad: ['angle', 'rad'],
  degc: ['temp', '°C'], '°c': ['temp', '°C'], '℃': ['temp', '°C'], c: ['temp', '°C'], celsius: ['temp', '°C'], degf: ['temp', '°F'], '°f': ['temp', '°F'], kelvin: ['temp', 'K'],
  g: ['accel', 'g'], 'm/s2': ['accel', 'm/s²'], 'm/s²': ['accel', 'm/s²'],
};
/* 이름에 숨은 단위 (KCAS = kt, ALT_FT …) */
const IMPLIED_UNIT = { kcas: ['speed', 'kt'], kias: ['speed', 'kt'], ktas: ['speed', 'kt'], keas: ['speed', 'kt'], kgs: ['speed', 'kt'] };

/* 파라미터 사전
 * strong: 확실한 이름 (낱말이 같으면 +12, 한글은 포함되면 +12, 배열은 모든 낱말이 있어야 함)
 * weak: 일반 이름 (+5)   neg: 있으면 다른 것 (−10)   range: 그럴듯한 값 범위(기준 단위로)
 */
const PARAMS = [
  // ── 핵심(이착륙·조종방식 판정에 씀)
  { key: 'alt_msl', label: '해발/기압 고도', qty: 'len', kind: 'cont', group: 'core', range: [-500, 20000],
    strong: ['msl', 'baro', 'baroalt', 'palt', 'pressalt', 'pressurealt', 'altbaro', 'altp', 'hp', 'altmsl', ['press', 'alt'], ['pressure', 'altitude'], '기압고도', '해발고도', '해발', '고도msl'],
    weak: ['alt', 'altitude', 'height', '고도'], neg: ['eng', 'engine', 'shp', 'power', 'rad', 'ra', 'ralt', 'radar', 'wgs', 'wgs84', 'hae', 'ellip', 'ellipsoid', 'gps', 'gnss', 'agl', 'rate', 'dot', 'cmd', 'sel', 'tgt', 'target', 'bug', '레이더', '전파', '타원체', '변화율', '목표'] },
  { key: 'alt_wgs', label: 'WGS-84 고도', qty: 'len', kind: 'cont', group: 'core', range: [-500, 20000],
    strong: ['wgs', 'wgs84', 'hae', 'ellipsoid', 'gpsalt', 'gnssalt', ['gps', 'alt'], ['gnss', 'alt'], ['gps', 'height'], '타원체고', 'gps고도'],
    weak: [], neg: ['rad', 'ralt', 'radar', 'rate', 'dot', 'msl'] },
  { key: 'eas', label: '대기속도 EAS', qty: 'speed', kind: 'cont', group: 'core', range: [-5, 2000],
    strong: ['eas', 'keas', 'vequiv', 'veas', ['equivalent', 'airspeed'], '등가대기속도', '등가속도'],
    weak: ['airspeed', 'aspd', '대기속도'], neg: ['gs', 'ground', 'gnd', 'tas', 'true', 'cas', 'ias', 'kcas', 'kias', 'cmd', 'sel', 'tgt', 'target', 'bug', 'rate', '지상', '진대기', '목표'] },
  { key: 'gs', label: 'Ground Speed', qty: 'speed', kind: 'cont', group: 'core', range: [-5, 2000],
    strong: ['gs', 'gspd', 'gndspd', 'gndspeed', 'groundspeed', 'gnd_spd', ['ground', 'speed'], ['gnd', 'spd'], ['gnd', 'speed'], '지상속도', '대지속도'],
    weak: [['gps', 'speed'], ['gps', 'spd'], ['gnss', 'speed']], neg: ['air', 'eas', 'cas', 'ias', 'tas', 'vertical', 'vs', '대기'] },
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
    weak: ['fcs', 'afcs', 'autopilot', 'ap', 'state', 'phase'], neg: ['time', 'gps', 'nav', 'fix', 'sat', 'eng', 'engine', 'radar', '시간'] },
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
    neg: ['rate', 'r', 'dot', 'cmd', 'sel', 'bug', 'tgt', 'track', 'trk', 'damper', 'trim', 'stick', 'pedal', '레이트', '각속도', '명령'] },
  { key: 'vs', label: '수직 속도', qty: 'vspeed', kind: 'cont', group: 'extra', range: [-200, 200],
    strong: ['vs', 'vspd', 'vsi', 'hdot', 'vvi', 'roc', 'rod', 'vz', 'vspeed', ['vertical', 'speed'], ['vert', 'spd'], ['vert', 'speed'], ['v', 'speed'], ['climb', 'rate'], ['vertical', 'velocity'], '수직속도', '상승률', '강하율', '승강률'],
    weak: [], neg: ['cmd', 'sel', 'tgt', 'target', '목표'] },
  { key: 'nz', label: '수직 하중계수 Nz', qty: 'accel', kind: 'cont', group: 'extra', range: [-10, 15],
    strong: ['nz', 'nzcg', 'gload', 'az', ['load', 'factor'], ['normal', 'accel'], ['vertical', 'accel'], ['g', 'load'], '하중계수', '수직가속도', '수직하중'], weak: [], neg: ['nx', 'ny', 'ax', 'ay', 'cmd'] },
  { key: 'oat', label: '외기 온도', qty: 'temp', kind: 'cont', group: 'extra', range: [-90, 80],
    strong: ['oat', 'sat', 'tat', 'airtemp', ['outside', 'air', 'temp'], ['static', 'air', 'temp'], ['air', 'temp'], '외기온도', '외부온도', '대기온도', '기온'], weak: ['temp', 'temperature', '온도'],
    neg: ['eng', 'engine', 'oil', 'egt', 'itt', 'tot', 'fuel', 'cht', 'batt', 'battery', 'cabin', 'cpu', 'box', 'gps', 'gnss', 'num', 'nsat', 'count', 'cnt', 'used', 'vis', '엔진', '오일', '배기', '연료', '배터리', '위성'] },
  { key: 'rpm', label: '엔진 회전수', kind: 'cont', group: 'extra',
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
];

/* 열 이름 → 낱말·붙여쓴 이름·단위 */
function headerInfo(h) {
  let unit = null, ub = '';
  const br = h.match(/[\[(（]([^\])）]+)[\])）]/);
  if (br) ub = br[1].trim().toLowerCase();
  let s = h.replace(/[\[(（][^\])）]*[\])）]/g, ' ');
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
  if (ub) { const w = UNIT_WORDS[ub.replace(/\s/g, '')] || UNIT_WORDS[ub.replace(/[^a-z°²/0-9가-힣]/g, '')]; if (w) unit = w; }
  if (!unit && toks.length > 1) {
    const last = tokens[tokens.length - 1], two = tokens.slice(-2).join('');
    const w = UNIT_WORDS[two] || UNIT_WORDS[last];          // 'deg'+'c' → degC
    if (w && !(w[1] === 'm' && tokens.length < 2)) unit = w;
  }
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
    const v = Number(x);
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
/* 항목 P 에 대한 열 점수와 근거 */
function scoreColumn(P, H, st) {
  let sc = 0; const why = [];
  const strong = P.strong.find(s => synHit(s, H)), weak = !strong && P.weak.find(s => synHit(s, H));
  if (strong) { sc += 12; why.push(`이름 '${[].concat(strong).join('+')}'`); }
  else if (weak) { sc += 5; why.push(`일반 이름 '${[].concat(weak).join('+')}'`); }
  else return { sc: -99 };
  const neg = P.neg.find(s => synHit(s, H));
  if (neg) { sc -= 10; why.push(`'${[].concat(neg).join('+')}' 포함(감점)`); }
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
/* 여러 파일의 열을 한꺼번에 판단. exclude: 시간 열 등 제외할 ref 집합. 반환: {key: {ref, sc, conf, why, unit}} */
function identifyColumns(files, exclude, refOf, skip = new Set()) {
  const cands = [];
  files.forEach((F, fi) => {
    if (!F.rep) return;
    F.headers.forEach((h, ci) => {
      const r = refOf(fi, h);
      if (exclude.has(r)) return;
      const H = headerInfo(h), st = colStats(F.sample || [], ci);
      for (const P of PARAMS) {
        if (skip.has(P.key)) continue;
        if (P.key !== 'time2' && TIME_LIKE.test(h) && !P.strong.some(s => synHit(s, H))) continue;
        const { sc, why } = scoreColumn(P, H, st);
        if (sc >= 10) cands.push({ key: P.key, ref: r, sc, why, unit: H.unit && P.qty && H.unit[0] === P.qty ? H.unit[1] : null, col: h });
      }
    });
  });
  cands.sort((a, b) => b.sc - a.sc);
  const out = {}, usedRef = new Set();
  for (const c of cands) {
    if (out[c.key] || usedRef.has(c.ref)) continue;
    out[c.key] = Object.assign(c, { conf: c.sc >= 14 ? '높음' : '보통' });
    usedRef.add(c.ref);
  }
  return out;
}
const TIME_LIKE = /(^|[^a-z])(time|utc|tow|irig|stamp|timestamp|sec|msec|date)([^a-z]|$)|시간|시각|일시/i;
