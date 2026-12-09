'use strict';
/* 회귀 시험: node tests/run.js  (또는 npm test)
 * 정답을 아는 가상 자료로 판정·거리·시간·자정 넘김·파일 분할·여러 시간 열·공백·순서 뒤섞임·구분자·재현 확인을 검사한다. */
const path = require('path');
const { chromium } = require('playwright');
const fs = require('fs');
const { makeFlight, makeStanag, toCsv, EXPECT: X, RUNWAYS, clock } = require('./cases');
const { ICD_RENAME, ICD_MODES } = require('./icd_fixture');
const FIX = path.join(__dirname, 'fixtures');
const sortObj = o => Object.fromEntries(Object.entries(o).sort());
const b64 = f => [path.basename(f), fs.readFileSync(f).toString('base64')];

const URL = process.env.FTA_HTML ? 'file://' + path.resolve(process.env.FTA_HTML) : 'file://' + path.resolve(__dirname, '..', 'index.html');   // FTA_HTML=단일 HTML 로도 시험
const results = [];
let cur = '';
const near = (name, got, exp, tol) => results.push({ c: cur, name, got, exp, tol, ok: typeof got === 'number' && isFinite(got) && Math.abs(got - exp) <= tol });
const is = (name, got, exp) => results.push({ c: cur, name, got, exp, tol: '=', ok: JSON.stringify(got) === JSON.stringify(exp) });

/* 페이지에서 파일을 열고 열을 지정해 분석, 요약을 돌려받음 */
async function analyze(browser, files, { cfg = {}, map = true, record = null, icd = null, more = null, post = null, open = false } = {}) {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.goto(URL);
  const out = await page.evaluate(async ({ files, cfg, map, RUNWAYS, record, icd, more, open }) => {
    if (icd) await icdOpen(icd.map(([n, b]) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n)));
    if (record) await applyProfile(record.profile);
    const mk = ([n, t]) => new File([t && t.b64 ? Uint8Array.from(atob(t.b64), c => c.charCodeAt(0)) : t], n);
    if (open) await loadFiles(files.map(mk)); else for (const [name, text] of files) await addFile(name, new Blob([text]));
    if (record) { S.pendingRecord = record; for (const rf of record.files) { const F = S.files.find(x => x.name === rf.name); if (F) { F.tcol = rf.timeColumn; F.toff = rf.timeOffset; } } }
    filesChanged();
    if (record && Object.keys(cfg).length) { Object.assign(S.cfg, cfg); cfgToUI(); }   // 기록을 연 뒤 설정을 바꾼 경우
    if (!record) {
      Object.assign(S.cfg, { runways: RUNWAYS, atoMode: '2', rollRef: 'brake' }, cfg);
      cfgToUI();
      for (const F of S.files) if (F.headers.includes('TIME')) F.tcol = 'TIME';
      if (map) {
        const want = { lat: 'GPS_LAT', lon: 'GPS_LON', gs: 'GPS_GS_KMH', alt_msl: 'ALT_MSL', eas: 'EAS_KMH', radalt: 'RAD_ALT', wow_n: 'WOW_NLG', wow_l: 'WOW_LMG', wow_r: 'WOW_RMG', brake: 'BRAKE_REL', mode: 'FCS_MODE' };
        S.map = {}; S.tmap = {}; S.extras = [];
        for (const [k, h] of Object.entries(Object.assign(want, more && more.map))) { const r = findRef(h); S.map[k] = r; }
        if (more && more.extras) S.extras = more.extras.map(findRef);
      }
      renderMapping();
    }
    await runAnalysis();
    if (!S.ev) return { error: $('#msg').textContent };
    const rel = t => t - S.t0, TO = S.ev.TO[0], LD = S.ev.LD[0];
    return {
      msg: $('#msg').textContent,
      nTO: S.ev.TO.length, nLD: S.ev.LD.length,
      rollStart: TO && rel(TO.pts.R.t), liftoff: TO && rel(TO.pts.L.t), complete: TO && TO.pts.C && rel(TO.pts.C.t),
      rollDist: TO && TO.rollGS, rollGeo: TO && TO.rollGeo, airToComplete: TO && TO.airGS, toRunway: TO && TO.rwy && TO.rwy.label, toAlong: TO && TO.pts.L.along,
      gate: LD && LD.pts.A && rel(LD.pts.A.t), touchdown: LD && rel(LD.pts.D.t), sink: LD && LD.sink, bounces: LD && LD.bounce ? LD.bounce.n : 0,
      ldRollDist: LD && LD.rollGS, ldRollEnd: LD && rel(LD.pts.E.t), ldRunway: LD && LD.rwy && LD.rwy.label, tdAlong: LD && LD.pts.D.along, tdCross: LD && LD.pts.D.cross,
      flight: flightList().map(fl => fl.t1 - fl.t0),
      modes: S.modes ? Object.fromEntries(S.modes.values.map(v => [v, S.modes.stat[v].tot])) : null,
      modeNames: S.modes ? Object.fromEntries(S.modes.values.map(v => [v, modeName(v)])) : null, stanag: !!S.stanag,
      units: S.umap, gsLabel: S.sig.gs && S.sig.gs.label,
      quality: S.quality.summary, qrows: S.quality.rows.filter(r => r.status !== '정상').map(r => r.status + ' ' + r.sig + ': ' + r.note),
      repro: S.repro ? { ok: S.repro.ok, n: S.repro.n, diff: S.repro.rows.filter(r => !r[4]).map(r => r.join(' ')) } : null,
      record: analysisRecord(),
      map: Object.fromEntries(Object.entries(S.map).filter(([, x]) => x).map(([k, x]) => [k, unref(x).h])), conf: Object.fromEntries(Object.entries(S.guess || {}).map(([k, g]) => [k, g.conf])),
      asc: airspaceCheck().map(x => ({ name: x.a.name, tOut: x.tOut, segs: x.segs, maxLat: x.maxLat, maxUp: x.maxUp })),
      fileNames: S.files.map(F => F.name), fileSrc: S.files.map(F => F.src && F.src.kind), msgAll: $('#msg').textContent,
      icd: ICD.dict ? { n: ICD.dict.list.length, tables: ICD.dict.tables.map(t => `${t.name}:${t.use}`), mode: icdFind('FC_MD') && icdFind('FC_MD').e } : null,
    };
  }, { files, cfg, map, RUNWAYS, record, icd, more, post, open });
  if (post && !out.error) out.post = await page.evaluate(new Function('return (async () => {' + post + '})()'));
  out.errs = errs;
  await page.close();
  return out;
}

/* v0.60: MATLAB 패키지가 이름으로 읽는 기록 필드 · 판정 항목(matlab/fta_contract.json)이 기록에 다 있는지 — 빠진 이름 목록.
 * when: 이 기록에서 확인할 묶음 ('always' 기본 · 'wind' 측풍 · 'usar' Part 2 · 'usarWind' · 'weight' 중량) */
const CONTRACT = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'matlab', 'fta_contract.json'), 'utf8'));
function contractMissing(rec, when) {
  const C = CONTRACT, miss = [], has = (o, ks, p) => ks.forEach(k => { if (!o || !(k in o)) miss.push(p + k); });
  has(rec, C.record, ''); has(rec.profile, C.profile, 'profile.'); has(rec.results, C.results, 'results.');
  const R = rec.results || {};
  for (const [L, ks, pts] of [[R.takeoffs, C.takeoff, ['rollStart', 'liftoff', 'complete']], [R.landings, C.landing, ['gate', 'touchdown', 'rollEnd']]]) {
    for (const e of L || []) { has(e, ks, 'event.'); for (const p of pts) if (e[p]) has(e[p], C.point, p + '.'); has(e, ['plotRange'], 'event.'); has(e.plotRange, C.plotRange, 'plotRange.'); }
  }
  for (const v of rec.verdict || []) { has(v, C.verdictRow, 'verdict.'); if (!C.verdictValues.includes(v.verdict)) miss.push('판정 값 ' + v.verdict); }
  for (const it of C.verdictItems.filter(x => when.includes(x.when))) {
    const evOk = v => it.ev === '*' || (it.ev === 'to' ? v.ev.startsWith(C.eventNames.to) : it.ev === 'ld' ? v.ev.startsWith(C.eventNames.ld) : v.ev === it.ev);
    const itOk = v => it.match === 'prefix' ? v.item.startsWith(it.item) : v.item.includes(it.item);
    if (!(rec.verdict || []).some(v => evOk(v) && itOk(v))) miss.push(`판정 항목 ${it.ev} '${it.item}'`);
  }
  return [...new Set(miss)];
}

/* 기본 판정 검사 (모든 사례 공통) */
function checkCore(r, opt = {}) {
  is('JS 오류 없음', r.errs, []);
  if (r.error) { is('분석 성공', r.error, ''); return; }
  is('이륙·접지 횟수', [r.nTO, r.nLD], [1, 1]);
  if (!opt.noBrake) near('활주 시작(브레이크 해제) s', r.rollStart, X.rollStart, 0.11);
  near('이륙 시각 s', r.liftoff, X.liftoff, opt.liftTol || 0.03);
  near('지상활주 거리 m (GS 적분)', r.rollDist, X.rollDist, X.rollDist * 0.01 + (opt.distTol || 0));
  near('지상활주 거리 m (위경도)', r.rollGeo, X.rollDist, X.rollDist * 0.01 + (opt.distTol || 0));
  near('이륙완료 시각 s (RA 15 m)', r.complete, X.complete, 0.05 + (opt.liftTol || 0));
  near('접근 기준(15 m) 시각 s', r.gate, X.gate, 0.05);
  near('접지 시각 s', r.touchdown, X.touchdown, opt.tdTol || 0.03);
  near('접지 강하율 m/s', r.sink, X.sink, 0.1);
  near('착륙 지상활주 거리 m', r.ldRollDist, X.ldRollDist, X.ldRollDist * 0.01);
  near('착륙활주 끝 s', r.ldRollEnd, X.ldRollEnd, 0.06);
  near('비행시간 s', r.flight[0], X.flight, (opt.liftTol || 0.03) + (opt.tdTol || 0.03));
  is('이륙 활주로 자동 선택', r.toRunway, 'A 36/18');
  is('착륙 활주로 자동 선택', r.ldRunway, 'B 36/18');
  near('이륙 지점 시단 거리 m', r.toAlong, X.toAlong, 3 + (opt.distTol || 0));
  near('접지 지점 시단 거리 m', r.tdAlong, X.tdAlong, 3);
  near('접지 지점 중심선 편차 m', r.tdCross, 0, 0.5);
  if (!opt.skipModes) for (const [v, sec] of Object.entries(X.modes)) near(`조종방식 ${v} 사용 시간 s`, r.modes && r.modes[v], sec, 0.6);
}

(async () => {
  const browser = require('./reliability/covhook').wrap(require('./testpw').arm(await chromium.launch()), 'run');
  const base = makeFlight();
  const main = [['flight.csv', toCsv(base)]];
  let r;

  cur = '1 기본 (주기 50/25/10/5/2 Hz 혼합)';
  r = await analyze(browser, main); checkCore(r);
  is('품질 경고·주의 없음', [r.quality.warn, r.quality.caution, r.qrows], [0, 0, []]);
  const rec1 = r.record;

  cur = '2 접지 후 바운스';
  r = await analyze(browser, [['bounce.csv', toCsv(makeFlight({ bounce: true }))]]); checkCore(r);
  is('바운스 횟수', r.bounces, 1);

  cur = '3 자정 넘김 (23:56 시작, 한 파일)';
  const night = makeFlight({ start: 23 * 3600 + 56 * 60 });
  r = await analyze(browser, [['night.csv', toCsv(night)]]); checkCore(r);

  cur = '4 자정에서 나뉜 두 파일 (열 같음 → 이어 붙임 + 다음 날 맞춤)';
  const cut = night.rows.findIndex(x => x[1].startsWith('00:00:00.00'));
  r = await analyze(browser, [['night_b.csv', toCsv(night, night.rows.slice(cut))], ['night_a.csv', toCsv(night, night.rows.slice(0, cut))]]); checkCore(r);
  is('자정 맞춤 안내', /자정 넘김 맞춤: night_b\.csv \+1일/.test(r.msg), true);

  cur = '5 시간 열 두 개 (GPS 는 별도 행·GPS_TIME 만)';
  r = await analyze(browser, [['two_time.csv', toCsv(makeFlight({ twoTime: true }))]]); checkCore(r);
  is('시간 칸 빔 경고 없음', r.qrows.filter(x => /시간 칸 빔/.test(x)), []);

  cur = '6 10초 자료 공백 (순항 중)';
  r = await analyze(browser, [['gap.csv', toCsv(base, base.rows.filter(x => x[0] < 200 || x[0] >= 210))]]); checkCore(r);
  is('공백 경고', r.qrows.some(x => /경고 .*공백 1곳, 합 10\.0/.test(x)), true);

  cur = '7 행 순서 뒤섞임';
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shuf = base.rows.slice(); for (let i = shuf.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuf[i], shuf[j]] = [shuf[j], shuf[i]]; }
  r = await analyze(browser, [['shuffled.csv', toCsv(base, shuf)]]); checkCore(r);
  is('시간 역순 경고', r.qrows.some(x => /시간 역순/.test(x)), true);

  cur = '8 구분자 ; + 따옴표 열 이름';
  r = await analyze(browser, [['semicolon.csv', toCsv(makeFlight({ delim: ';', quote: true }))]]); checkCore(r);

  cur = '9 WOW 없음 (레이더 고도 < 0.5 m 로 대체)';
  r = await analyze(browser, [['nowow.csv', toCsv(makeFlight({ noWow: true }))]], { cfg: {} });
  is('JS 오류 없음', r.errs, []);
  near('이륙 시각 s (RA 0.5 m)', r.liftoff, 80 + 0.5 / 5, 0.12);
  near('접지 시각 s (RA 0.5 m)', r.touchdown, 400 - 0.5 / 3, 0.12);

  cur = '11 열 자동 판단 + 단위 변환 (기본 자료, 열 지정 없이)';
  r = await analyze(browser, main, { map: false }); checkCore(r);
  cur = '12 GS 는 kt, 고도는 ft (열 이름에서 단위 판단 → km/h·m 로 변환)';
  r = await analyze(browser, [['imperial.csv', toCsv(makeFlight({ imperial: true }))]], { map: false }); checkCore(r, { distTol: 0.5 });

  cur = '13 열 이름 판단: 영문 계측 약어 (헷갈리는 열 포함)';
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
        ail: 'Aileron_Pos_deg', rud: 'Rudder_Pos_deg', eas: '' },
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

  cur = '14 STANAG 4586 형식 (rad·m/s, U/V 성분, epoch 시간, 열 지정 없이)';
  r = await analyze(browser, [['stanag.csv', toCsv(makeStanag())]], { map: false }); checkCore(r, { skipModes: true });
  is('STANAG 파일로 판단', r.stanag, true);
  is('위경도 단위 rad', [r.units.lat, r.units.lon], ['rad', 'rad']);
  is('GS 를 U·V 성분으로 합성', r.gsLabel, 'Ground Speed (북·동 성분 합성)');
  is('조종방식 이름 = #106 값 이름', [r.modeNames[21], r.modeNames[11], r.modeNames[19]], ['Launch', 'Waypoint', 'Autoland Engage']);
  near('조종방식 Launch(21) 사용 시간 s', r.modes && r.modes[21], X.modes[2], 0.6);

  cur = '15 STANAG 이름 형식: 메시지 접두어 / 필드 ID';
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
  cur = '16 ICD 없이: 알아보기 힘든 열 이름은 거의 못 찾음 (대조군)';
  r = await analyze(browser, cryptic, { map: false });
  is('고도·속도·WOW·조종방식 못 찾음', ['alt_msl', 'eas', 'gs', 'wow_n', 'mode'].filter(k => r.map[k]), []);

  cur = '17 ICD 사전 (Access .accdb 바로 읽기) → 열 자동 판단·단위·조종방식 이름·범위 점검';
  r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(FIX, 'esicd_sample.accdb'))] });
  checkCore(r);
  is('ICD 표 쓰임 자동 판단', r.icd && r.icd.tables, ['TB_ENUM:enum', 'TB_MESSAGE:none', 'TB_PARAMETER:param', 'TB_REVISION:none']);
  is('ICD 파라미터 수', r.icd && r.icd.n, 3012);
  is('열 11개 모두 ICD 설명으로 판단', sortObj(r.map), sortObj(wantMap));
  is('신뢰도 모두 높음', Object.keys(wantMap).filter(k => r.conf[k] !== '높음'), []);
  is('ICD 단위 (ft·kt·km/h·m·deg)', [r.units.alt_msl, r.units.gs, r.units.eas, r.units.radalt, r.units.lat], ['ft', 'kt', 'km/h', 'm', 'deg']);
  is('조종방식 이름 = ICD 열거값', [1, 2, 3, 4, 5].map(v => r.modeNames[v]), [1, 2, 3, 4, 5].map(v => ICD_MODES[v]));
  is('ICD 범위 밖 검출 (EAS 최대 120 km/h)', r.qrows.filter(x => /ICD 범위/.test(x)).map(x => x.split(':')[0]), ['주의 대기속도 EAS']);
  is('분석 기록에 ICD', r.record.icd && [r.record.icd.files[0].name, r.record.icd.params], ['esicd_sample.accdb', 3012]);

  cur = '18 ICD 표를 CSV 로 내보낸 파일 (EUC-KR, 한글 열 이름, 열거값이 한 칸에)';
  r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(FIX, 'icd_export_euckr.csv'))] });
  checkCore(r);
  is('열 11개 모두 판단', sortObj(r.map), sortObj(wantMap));
  is('한 칸 열거값 "1:지상대기, 2:자동이륙…"', r.icd && r.icd.mode && [r.icd.mode[1], r.icd.mode[2]], ['지상대기', '자동이륙']);
  is('조종방식 이름', r.modeNames[2], '자동이륙');

  cur = '19 비행 공역 이탈 점검 (다각형: 북쪽 경계·상한 1000 ft)';
  {
    const as = [{ name: '시험공역', kind: 'poly', pts: [[37.49, 126.99], [37.49, 127.01], [37.58, 127.01], [37.58, 126.99]], floor: '', ceil: '1000', unit: 'ft', check: true, on: true },
      { name: '넓은 원', kind: 'circle', c: [37.55, 127.0], r: 20, ru: 'NM', floor: '', ceil: '', unit: 'ft', check: true, on: true }];
    r = await analyze(browser, [['flight.csv', toCsv(makeFlight())]], { cfg: { airspaces: as } });
    const A = r.asc && r.asc[0], B = r.asc && r.asc[1];
    // 상한(304.8 m) 초과: 고도 150+h > 304.8 → 110.96 s ~ 348.4 s, 북쪽 경계(37.58°): 292.64 s 이후 → 이탈 110.96 s ~ 접지 400 s
    near('이탈 시간 s', A && A.tOut, 400 - (80 + 154.8 / 5), 0.2);
    is('이탈 횟수', A && A.segs, 1);
    near('상한 초과 최대 m (450 − 304.8)', A && A.maxUp, 145.2, 0.6);
    near('수평 최대 이탈 m (13200 − 8905.6)', A && A.maxLat, 13200 - (37.58 - 37.5) * 111320, 45);
    is('반경 20 NM 원 안 → 이탈 없음', B && B.tOut, 0);
    is('품질 점검에 공역 행', r.qrows.filter(x => /^주의 시험공역/.test(x)).length, 1);
  }
  {
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    const got = await page.evaluate(() => ["37°30'15\"N 127°05'10\"E", '373015N 1270510E', 'N37 30 15 E127 05 10', '북위 37 30 15 동경 127 05 10', '37.504167, 127.086111', '127.086111,37.504167,0', '3730.25N 12705.1667E']
      .map(parseCoordLine).map(x => x && x.map(v => +v.toFixed(4))));
    for (const [i, x] of got.entries()) is(`좌표 읽기 ${i + 1}`, x, [37.5042, 127.0861]);
    is('JS 오류 없음 (좌표)', errs, []);
    await page.close();
  }

  cur = '20 위성지도 받기: 메르카토르 타일 → 경위도 등간격 (시험 타일의 표시선 위치)';
  {
    const { tile } = require('./tiles');
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route('https://tiles.test/**', rt => { const m = rt.request().url().match(/(\d+)\/(\d+)\/(\d+)\.png/); rt.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(+m[1], +m[2], +m[3], 127.0, 37.5) }); });
    await page.goto(URL);
    const g = await page.evaluate(async () => {
      const m = await fetchTiles({ w: 126.95, e: 127.06, s: 37.44, n: 37.56 }, 'https://tiles.test/{z}/{x}/{y}.png', 16, 1500);
      const im = new Image(); im.src = m.src; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, red = [], blue = [];
      const row = Math.floor(H * 0.2), col = Math.floor(W * 0.8);
      for (let i = 0; i < W; i++) { const o = (row * W + i) * 4; if (d[o] > 180 && d[o + 1] < 90 && d[o + 2] < 90) red.push(i); }
      for (let j = 0; j < H; j++) { const o = (j * W + col) * 4; if (d[o + 2] > 180 && d[o] < 90) blue.push(j); }
      const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
      return { lon: m.w + (avg(red) + 0.5) / W * (m.e - m.w), lat: m.n - (avg(blue) + 0.5) / H * (m.n - m.s), pxLon: (m.e - m.w) / W, pxLat: (m.n - m.s) / H, ratio: (W / H) / (((m.e - m.w) * Math.cos(37.5 * Math.PI / 180)) / (m.n - m.s)) };
    });
    near('경도 127.0 표시선 위치 (°)', g.lon, 127.0, 2 * g.pxLon);
    near('위도 37.5 표시선 위치 (°)', g.lat, 37.5, 2 * g.pxLat);
    near('가로·세로 비율 = 실제 거리 비율', g.ratio, 1, 0.01);
    is('JS 오류 없음 (지도)', errs, []);
    await page.close();
  }

  cur = '21 발표 자료 PowerPoint (.pptx) 구조';
  {
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    const b64 = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.getContext('2d').fillRect(10, 10, 50, 30);
      const src = c.toDataURL('image/png');
      const blob = await buildPptx([{ cover: true, title: '표지 & <시험>', lines: ['한 줄'] }, { title: '그림', img: { src, w: 160, h: 90 } }, { title: '표', table: { head: ['가', '나'], rows: [['1', '2']] } },
        { title: '그림+표', img: { src, w: 160, h: 90 }, table: { head: ['항목', '값'], rows: [['a', 'b']] } },
        { title: '긴 표 \uFFFE', table: { head: ['#'], rows: Array.from({ length: 40 }, (_, i) => [String(i)]) } }], { footer: '바닥글' });
      const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s);
    });
    const buf = Buffer.from(b64, 'base64'), names = [];
    let o = buf.readUInt32LE(buf.length - 6), n = buf.readUInt16LE(buf.length - 12);       // 중앙 디렉터리
    for (let i = 0; i < n; i++) { const L = buf.readUInt16LE(o + 28), E = buf.readUInt16LE(o + 30), C = buf.readUInt16LE(o + 32); names.push(buf.slice(o + 46, o + 46 + L).toString()); o += 46 + L + E + C; }
    is('슬라이드 4장 + 긴 표 3장', names.filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x)).length, 7);
    const allXml = (() => { let p = 0, t = ''; while (p < buf.length && buf.readUInt32LE(p) === 0x04034b50) { const sz = buf.readUInt32LE(p + 18), L = buf.readUInt16LE(p + 26), E = buf.readUInt16LE(p + 28), nm = buf.slice(p + 30, p + 30 + L).toString(); if (/\.xml$/.test(nm)) t += buf.slice(p + 30 + L + E, p + 30 + L + E + sz).toString(); p += 30 + L + E + sz; } return t; })();
    is('좌표가 모두 정수 (EMU)', (allXml.match(/\b(?:x|y|cx|cy)="[0-9]+\.[0-9]/g) || []).length, 0);
    is('XML 에 쓸 수 없는 글자 없음', /\uFFFE/.test(allXml), false);
    is('그림 2장', names.filter(x => /^ppt\/media\//.test(x)).length, 2);
    is('필수 파일', ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml'].every(x => names.includes(x)), true);
    const s1 = (() => { let p = 0; while (p < buf.length) { if (buf.readUInt32LE(p) !== 0x04034b50) break; const sz = buf.readUInt32LE(p + 18), L = buf.readUInt16LE(p + 26), E = buf.readUInt16LE(p + 28), nm = buf.slice(p + 30, p + 30 + L).toString(); if (nm === 'ppt/slides/slide1.xml') return buf.slice(p + 30 + L + E, p + 30 + L + E + sz).toString(); p += 30 + L + E + sz; } return ''; })();
    is('특수문자 이스케이프', s1.includes('표지 &amp; &lt;시험&gt;'), true);
    is('JS 오류 없음 (pptx)', errs, []);
    await page.close();
  }

  // ---- 분석 도구 ----
  const toolFlight = [['flight_tool.csv', toCsv(makeFlight({ extra: true, wind: 10 }))]];
  const toolMore = { map: { tas: 'TAS_KMH', hdg: 'HDG_DEG' }, extras: ['ALT_CMD'] };
  cur = '22 계산 채널 (수식)';
  r = await analyze(browser, toolFlight, { more: toolMore, cfg: { formulas: [
      { name: '지형', unit: 'm', expr: 'alt_msl - radalt' }, { name: 'vs2', unit: 'm/s', expr: 'smooth(deriv(alt_msl), 1)' },
      { name: '거리', unit: 'm', expr: 'integ(gs / 3.6)' }, { name: '명령오차', unit: 'm', expr: 'alt_msl - [ALT_CMD]' }, { name: '조건', expr: 'alt_msl > 300 ? 1 : 0' },
      { name: '틀림', expr: 'alt_msl +' }, { name: '없는것', expr: 'foo * 2' }] },
    post: `const at = (k, t) => S.grid.v['f:' + k][lowerBound(S.grid.t, S.grid.t[0] + t)];
      return { terr: at('지형', 200), vs: at('vs2', 110), dist: at('거리', 429.9), err: at('명령오차', 200), cond: [at('조건', 50), at('조건', 200)], errs: TOOL.fxErr, inTs: !!S.sig['f:지형'] && Object.keys(S.sig).includes('f:vs2') };` });
  checkCore(r);
  near('alt_msl − radalt (공중) m', r.post.terr, 150, 0.05);
  near('smooth(deriv(alt_msl)) 상승 중 m/s', r.post.vs, 5, 0.05);
  near('integ(gs/3.6) 끝까지 이동 거리 m (400 + 12800 + 400)', r.post.dist, 13600, 20);
  near('[추가 신호] 참조: 고도 − 고도 명령 (순항) m', r.post.err, 0, 0.05);
  is('조건식 ? :', r.post.cond, [0, 1]);
  is('수식 오류 표시', Object.keys(r.post.errs || {}).sort(), ['없는것', '틀림']);
  is('계산 채널이 신호 목록에', r.post.inTs, true);

  cur = '23 안정 구간 찾기 (고도 ±15 m · EAS ±5 km/h · 20초 이상, 비행 중)';
  r = await analyze(browser, toolFlight, { more: toolMore, cfg: { steady: { crit: [{ k: 'alt_msl', tol: 15, on: true }, { k: 'eas', tol: 5, on: true }], minDur: 20, air: true, sameMode: false, out: ['alt_msl', 'eas'] } },
    post: `runSteady(); return TOOL.steady.rows.map(r => ({ t0: r.t0 - S.t0, t1: r.t1 - S.t0, alt: r.st[0].mean }));` });
  is('구간 1개', r.post && r.post.length, 1);
  // 고도 420~450 m 인 구간: 상승 중 420 m(134 s) ~ 강하 중 420 m(310 s)
  near('시작 s', r.post && r.post[0] && r.post[0].t0, 134, 0.1);
  near('끝 s', r.post && r.post[0] && r.post[0].t1, 310, 0.1);

  cur = '24 명령 추종: 고도 명령 계단 150→450 m (80 s), 450→150 m (300 s)';
  r = await analyze(browser, toolFlight, { more: toolMore,
    post: `const k = Object.keys(S.sig).find(x => x.startsWith('x:') && /ALT_CMD/.test(x)); const P = trackPairs()[0];
      const R = trackingAnalysis({ cmd: k, act: 'alt_msl', band: 15, wrap: false, air: false, mode: '' });
      return { auto: P ? [P.cmd === k, P.act] : null, steps: R.steps.map(s => ({ t: s.t - S.t0, rise: s.rise, over: s.over, settle: s.settle, sse: s.sse })) };` });
  is('명령 열 자동 짝 (ALT_CMD ↔ 고도)', r.post.auto, [true, 'alt_msl']);
  is('계단 2개', r.post.steps.length, 2);
  const [s1, s2] = r.post.steps;
  near('계단1 시각 s (명령 10 Hz: 직전 샘플)', s1 && s1.t, 80, 0.11); near('계단1 상승시간 s (86→134)', s1 && s1.rise, 48, 0.1); near('계단1 오버슈트 %', s1 && s1.over, 0, 0.01);
  near('계단1 정착시간 s (±15 m: 137 s)', s1 && s1.settle, 57, 0.1); near('계단1 정상상태 오차 m', s1 && s1.sse, 0, 0.01);
  near('계단2 상승시간 s (310→390)', s2 && s2.rise, 80, 0.1); near('계단2 정착시간 s (395 s)', s2 && s2.settle, 95, 0.1);

  cur = '25 바람 추정 · 표준 조건 보정 (정풍 10 km/h, 기수 북쪽)';
  r = await analyze(browser, toolFlight, { more: toolMore, cfg: { corr: { slopeTO: 1, wT: 1000, wS: 1100 } },
    post: `const R = [...S.ev.TO, ...S.ev.LD].map(correctEvent); const g = S.grid, i = lowerBound(g.t, S.t0 + 200);
      // AC 25-7D 9.5.2.3 독립 계산: 구간(이륙 브레이크 해제 → RA 50 ft, 착륙 RA 50 ft → 정지) · 10 m 보정 (10/(h+2))^(1/7) · 사다리꼴 적분 평균
      const ind = e => { const V = g.v, hd = acWind(e).hd, ra = V.radalt; let a, b;
        if (e.type === 'to') { a = e.R; b = e.L; while (!(ra[b] >= 15.24)) b++; } else { b = e.stop ? e.stop.i : e.E; a = e.D - 1; while (!(ra[a] >= 15.24)) a--; }
        const v = (i, k) => { const x = V['w:ws'][i] * Math.cos((V['w:wd'][i] - hd) * Math.PI / 180); return k ? x * Math.pow(10 / Math.max(1.524, Math.max(0, ra[i]) + 2), 1 / 7) : x; };
        const avg = k => { let s = 0, d = 0; for (let i = a; i < b; i++) { const p = v(i, k), q = v(i + 1, k); if (isFinite(p) && isFinite(q)) { s += (p + q) / 2; d++; } } return s / d; };
        return { a, b, c10: avg(true), raw: avg(false), win: acWin(e) }; };
      // 돌풍: 측정 열(풍속계 5 m)에 측풍 20 km/h + 구간 가운데 4 s 동안 +15 km/h → 평균 = (20 + 15·4/T)·k, 3 s 가운데 이동평균 최대 = 35·k, k = (10/5)^(1/7)
      const e = S.ev.TO[0], A0 = acWind(e), N = g.N, hd = A0.hd, ws = new Float64Array(N).fill(20), wd = new Float64Array(N).fill((hd + 90) % 360);
      const tm = (A0.ta + A0.tb) / 2; for (let j = 0; j < N; j++) if (Math.abs(g.t[j] - tm) < 2 - 1e-9) ws[j] = 35;
      g.v.wspd = ws; g.v.wdir = wd; S.cfg.windH = 5;
      const A1 = acWind(e), T = A1.tb - A1.ta, n35 = ws.filter((x, j) => x === 35 && j >= A1.W.a && j <= A1.W.b).length;
      const gust = { mean: A1.cross.mean, gust: A1.cross.gust, src: A1.crossSrc, k: Math.pow(2, 1 / 7), exp: (20 + 15 * n35 * g.dt / T), T, verdict: vdXwind(e) };
      S.cfg.gustSec = 5; gust.gust5 = acWind(e).cross.gust; S.cfg.gustSec = 3; S.cfg.windH = 10; delete g.v.wspd; delete g.v.wdir;
      return { gust, ws: g.v['w:ws'][i], wd: g.v['w:wd'][i], rows: R.map(x => ({ type: x.e.type, S0: x.S0, Vg: x.Vg, Vw: x.Vw, kWind: x.kWind, kSlope: x.kSlope, kRho: x.kRho, kWt: x.kWt, Sc: x.Sc, sigT: x.sigT, ind: ind(x.e) })) };` });
  const TO = r.post.rows.find(x => x.type === 'to'), LD = r.post.rows.find(x => x.type === 'ld');
  near('풍속 추정 km/h (순항)', r.post.ws, 10, 0.2);
  near('풍향 추정 ° (북에서)', ((r.post.wd + 180) % 360) - 180, 0, 1);
  is('이륙 바람 구간 = 브레이크 해제(이륙시작) ~ 레이더 고도 50 ft (AC 25-7D 9.5.2.3.5)', [TO.ind.win.a, TO.ind.win.b, TO.ind.win.ok], [TO.ind.a, TO.ind.b, true]);
  near('이륙 정풍 = AC 구간 사다리꼴 평균 · 10 m 보정 (독립 계산)', TO.Vw, TO.ind.c10, 0.01);
  near('보정 전 구간 평균 = 실제 정풍 10 km/h (바람 추정 확인)', TO.ind.raw, 10, 0.3);
  is('10 m 보정: 지면 근처 값이 커짐 (높이 2~17 m → ×1.0~1.26)', TO.Vw > TO.ind.raw && TO.Vw < TO.ind.raw * 1.26, true);
  near('×바람 = ((Vg+Vw)/Vg)^1.85', TO.kWind, Math.pow((TO.Vg + TO.Vw) / TO.Vg, 1.85), 1e-6);
  const aTO = (TO.Vg / 3.6) ** 2 / (2 * TO.S0);
  near('×경사 1% = a/(a+g·0.01)', TO.kSlope, aTO / (aTO + 9.80665 * 0.01), 1e-6);
  near('×중량 = (1100/1000)^2', TO.kWt, 1.21, 1e-9);
  near('밀도비 (150 m 표준대기)', TO.sigT, Math.pow(1 - 2.25577e-5 * 150, 5.25588) * 101325 / (287.05287 * (288.15 - 0.0065 * 150)) / 1.225, 1e-3);
  near('보정 거리 = 곱', TO.Sc, TO.S0 * TO.kWind * TO.kSlope * TO.kRho * TO.kWt, 1e-6);
  is('착륙 바람 구간 = 레이더 고도 50 ft ~ 완전 정지(또는 활주 끝)', [LD.ind.win.a, LD.ind.win.b, LD.ind.win.ok], [LD.ind.a, LD.ind.b, true]);
  near('착륙 정풍 = AC 구간 평균 · 10 m 보정 (독립 계산)', LD.Vw, LD.ind.c10, 0.01);
  near('착륙 보정 전 구간 평균 = 실제 정풍 10 km/h', LD.ind.raw, 10, 0.3);
  { const G = r.post.gust;
    is('측정 풍속·풍향 열이 있으면 측풍은 측정 열 사용', G.src, 'meas');
    near('측풍 평균 = ∫V dt / T (4 s 돌풍 포함) × (10/5)^(1/7)', G.mean, G.exp * G.k, 0.01);
    near('돌풍 = 3 s 가운데 이동평균 최대 = 35 × (10/5)^(1/7)', G.gust, 35 * G.k, 0.01);
    near('돌풍 5 s 이동평균 = (35·4 + 20·1)/5 × k (평균 시간이 길면 작아짐)', G.gust5, (35 * 4 + 20 * 1) / 5 * G.k, 0.2);
    near('판정 "최대 측풍" = 돌풍 포함 값', G.verdict, 35 * G.k, 0.01); }
  near('×바람 착륙 = ((Vg+Vw)/Vg)^2', LD.kWind, Math.pow((LD.Vg + LD.Vw) / LD.Vg, 2), 1e-6);

  cur = '26 비행 비교 · 추세 (이력)';
  r = await analyze(browser, toolFlight, { more: toolMore,
    post: `const a = histEntryFromRecord(analysisRecord(), 'A'), b = histEntryFromRecord(JSON.parse(JSON.stringify(analysisRecord())), 'B');
      TOOL.hist = [a, b]; TOOL.sub = 'cmp'; showTab('tool'); await new Promise(r => setTimeout(r, 300));
      return { rows: $$('#cmpTable tr').length, traces: a.traces.to[0].t.length, over: ($('#cmpOver').data || []).length, trend: ($('#cmpTrend').data || [{ y: [] }])[0].y.length, corr: a.corr.length };` });
  is('비교 표 (머리 + 2 + 평균)', r.post.rows, 4);
  is('이착륙 겹쳐 보기 선 2개', r.post.over, 2);
  is('추세 점 2개', r.post.trend, 2);
  is('기록에 이착륙 부근 신호 (±40 s, 5 Hz)', r.post.traces, 401);
  is('기록에 보정 결과', r.post.corr, 2);
  is('JS 오류 없음', r.errs, []);

  // ---- 독립 검토에서 나온 문제 (다시 생기지 않게) ----
  cur = '27 검토 지적: 지저분한 실제 자료';
  {
    const edit = (fn, F = makeFlight()) => { const H = F.H, ix = n => H.indexOf(n); return toCsv(F, F.rows.map(([t, row]) => { const a = row.split(','); fn(t, a, ix); return [t, a.join(',')]; })); };
    r = await analyze(browser, [['f.csv', toCsv(makeFlight())]], { more: { map: { lon: null } } });
    is('위도만 지정(경도 없음) → 멈추지 않음', [r.error || '', r.nTO, r.nLD], ['', 1, 1]);
    r = await analyze(browser, [['f.csv', toCsv(makeFlight({ delim: ';' })).replace(/(\d)\.(\d)/g, '$1,$2')]]);
    near('쉼표 소수점(; 구분) 이륙 활주 m', r.rollDist, X.rollDist, X.rollDist * 0.01);
    r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t >= 397.5 && t < 397.7) { a[ix('WOW_LMG')] = 1; a[ix('WOW_RMG')] = 1; } })]]);
    near('접지 2.5 s 전 공중 깜박임(0.2 s) → 접지 시각 s', r.touchdown, X.touchdown, 0.03);
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (Math.abs(t - 400) < 0.6 && rnd() < 0.3) for (const n of ['WOW_LMG', 'WOW_RMG']) a[ix(n)] = 1 - +a[ix(n)]; })]]);
    near('접지 순간 WOW 떨림 → 착륙활주 m', r.ldRollDist, X.ldRollDist, 5);
    r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t > 70 && t < 73) for (const n of ['GPS_LAT', 'GPS_LON', 'GPS_GS_KMH', 'GPS_TIME']) a[ix(n)] = ''; })]]);
    near('활주 중 GPS 3초 끊김 → 활주 거리 m', r.rollDist, X.rollDist, X.rollDist * 0.01);
    is('GS 보간 표시', r.qrows.some(x => /활주 중 GS 공백/.test(x)), true);
    r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t > 59 && t < 81) a[ix('GPS_GS_KMH')] = ''; })]]);
    is('활주 내내 GS 없음 → 거리 없음 + 경고', [r.rollDist, r.qrows.some(x => /경고 이륙 #1 활주 중 GS 공백/.test(x))], [null, true]);
    r = await analyze(browser, [['f.csv', edit((t, a, ix) => { for (const n of ['WOW_NLG', 'WOW_LMG', 'WOW_RMG']) if (a[ix(n)] !== '') a[ix(n)] = a[ix(n)] === '1' ? 'GND' : 'AIR'; })]]);
    is('글자 WOW (GND/AIR)', [r.nTO, r.nLD], [1, 1]);
    const F1 = makeFlight(); r = await analyze(browser, [['f.csv', toCsv(F1, F1.rows.filter(([t]) => t <= 405))]]);
    is('착륙활주 중 자료 끝 → 표시', r.qrows.some(x => /착륙 #1 활주 끝/.test(x)), true);
    r = await analyze(browser, [['c.csv', toCsv(makeFlight())], ['d.csv', toCsv(makeFlight({ start: 9 * 3600 + 430 + 3600 }))]]);
    near('1시간 떨어진 두 파일: 조종방식 5 시간 s (30+30)', r.modes && r.modes[5], 60, 3);
    r = await analyze(browser, [['a_20h.csv', toCsv(makeFlight({ start: 20 * 3600 }))], ['b_09h.csv', toCsv(makeFlight({ start: 9 * 3600 }))]]);
    is('20:00 파일 다음 09:00 파일 → +1일', /b_09h\.csv \+1일/.test(r.msg), true);
    r = await analyze(browser, [['f.csv', toCsv(makeFlight())]], { cfg: { dedupe: true } });
    near('같은 값 반복 제외 → 착륙활주 m', r.ldRollDist, X.ldRollDist, X.ldRollDist * 0.01);
  }
  {
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    const g = await page.evaluate(async () => {
      const id = async (cols, rows) => { S.files = []; S.map = {}; S.guess = {}; await addFile('x.csv', new Blob([cols.join(',') + '\n' + rows.map(r => r.join(',')).join('\n') + '\n'])); filesChanged();
        return Object.fromEntries(['lat', 'lon', 'alt_msl', 'pitch'].map(k => [k, S.map[k] ? `${unref(S.map[k]).h}|${S.umap[k]}|${S.guess[k] && S.guess[k].conf}` : '-'])); };
      const o = {};
      o.uk = await id(['Time', 'Latitude', 'Longitude'], [['1', '51.5', '-1.75'], ['2', '51.5', '-1.74']]);
      o.alt = await id(['Time', 'Altitude'], [['1', '1000'], ['2', '10500']]);
      o.br = await id(['Time', 'Alt (MSL) [ft]'], [['1', '1000'], ['2', '1200']]);
      ICD.dict = { files: [], list: [{ n: 'PITCH', id: 'P1', d: 'Pitch attitude', u: 'deg', lo: -90, hi: 90 }] }; icdIndex();
      o.icd = await id(['Time', 'Pitch Rate', 'PITCH'], [['1', '0.1', '2.0'], ['2', '0.2', '2.5']]);
      o.num = ['0,5', '180/2^15', '0x10'].map(icdNum);
      o.dms = ['37d30m15s 127d05m10s', "37°75'00\"N 127°00'00\"E"].map(x => parseCoordLine(x) && parseCoordLine(x).map(v => +v.toFixed(4)));
      window.__x = 0; S.cfg.airspaces = [];
      addAirspaces(fromGeoJSON({ type: 'Feature', properties: { unit: '<img src=x onerror="window.__x=1">', color: 'red" x="' }, geometry: { type: 'Polygon', coordinates: [[[127, 37], [127.1, 37], [127.1, 37.1], [127, 37]]] } }));
      renderGeoUI(); TOOL.hist = [histClean({ name: 'h', quality: { warn: '<img src=x onerror="window.__x=2">' } })]; TOOL.sub = 'cmp'; renderTool();
      await new Promise(r => setTimeout(r, 300)); o.xss = window.__x;
      return o;
    });
    is('영국 경도 −1.75 → deg (rad 로 오판 안 함)', g.uk.lon.split('|')[1], 'deg');
    is('일반 CSV "Altitude"(단위 없음) → 신뢰도 보통', g.alt.alt_msl.split('|')[2], '보통');
    is('"Alt (MSL) [ft]" → ft', g.br.alt_msl.split('|')[1], 'ft');
    is('ICD: "Pitch Rate" 는 PITCH 가 아님', g.icd.pitch.split('|')[0], 'PITCH');
    is('ICD 숫자: 0,5 · 180/2^15 · 0x10', g.num, [0.5, 180 / 32768, 16]);
    is('도분초 s(초) · 분 75 거부', g.dms, [[37.5042, 127.0861], null]);
    is('가져온 공역·이력의 HTML 실행 안 됨', g.xss, 0);
    is('JS 오류 없음 (검토 항목)', errs, []);
    await page.close();
  }

  // ---- CSV · Excel 섞어 쓰기 ----
  {
    const XD = path.join(FIX, 'excel'), xf = f => [f, { b64: fs.readFileSync(path.join(XD, f)).toString('base64') }];
    const base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
    const FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'];
    const fccCsv = FCC.join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).filter(c => FCC.slice(1).some(n => c[ix(n)] !== '')).map(c => FCC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
    cur = '28 CSV + Excel(.xlsx·.xls) 섞어 열기 (FCC = CSV, GPS = xlsx, WOW = xls, 시간 = Excel 시각 서식)';
    r = await analyze(browser, [['fcc.csv', fccCsv], xf('flight_gps.xlsx'), xf('flight_wow.xls')], { open: true });
    checkCore(r);
    is('파일 3개 (CSV·xlsx·xls)', [r.fileNames, r.fileSrc], [['fcc.csv', 'flight_gps.xlsx', 'flight_wow.xls'], [null, 'xlsx', 'xls']]);
    is('분석 기록에 원본 Excel', r.record.files.map(f => f.source ? `${f.source.file}|${f.source.kind}` : '-'), ['-', 'flight_gps.xlsx|xlsx', 'flight_wow.xls|xls']);

    cur = '29 시트 여러 개(FCC·GPS) 통합 문서 + 이름만 .xls 인 HTML·CSV';
    for (const book of ['flight_book.xlsx', 'flight_book.xls']) {
      const wowCsv = ['TIME', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG'].join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).map(c => ['TIME', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG'].map(n => c[ix(n)]).join(',')).join('\n') + '\n';
      r = await analyze(browser, [xf(book), ['wow.csv', wowCsv]], { open: true });
      checkCore(r);
      is(`${book}: 시트 2개를 파일 2개로`, r.fileNames, [`${book} [FCC]`, `${book} [GPS]`, 'wow.csv']);
    }
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
    const dis = await pg.evaluate(async files => { const out = {}; for (const [n, b] of files) { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n); const parts = await excelToFiles(f); const t = await parts[0].blob.text(); out[n] = [parts.length, parts[0].text ? 'text' : parts[0].kind, t.split('\n')[0], t.split('\n')[3]]; } return out; },
      ['html_table.xls', 'csv_text.xls'].map(f => [f, fs.readFileSync(path.join(XD, f)).toString('base64')]));
    is('HTML 표를 .xls 이름으로', dis['html_table.xls'], [1, 'html', 'TIME,ALT_MSL,EAS_KMH,RAD_ALT,BRAKE_REL,FCS_MODE', '09:00:00.08,150.000,0.000']);
    is('CSV 글을 .xls 이름으로 → 그냥 CSV', dis['csv_text.xls'].slice(0, 2), [1, 'text']);
    // Excel 날짜·시각 수 → 글
    const dt = await pg.evaluate(() => [xlDateText(0.375 + 0.02 / 86400, 'time', false), xlDateText(45000.5, 'datetime', false), xlDateText(45000, 'date', false), xlDateText(1.5, 'elapsed', false),
      xlDateText(0.999999999, 'time', false), xlDateText(43000.25, 'datetime', true), xlFmtKind('hh:mm:ss.00'), xlFmtKind('yyyy-mm-dd hh:mm'), xlFmtKind('0.00'), xlFmtKind('[h]:mm:ss'), xlFmtKind('"m"0.0'), xlFmtKind('General')]);
    is('Excel 날짜·시각 변환', dt, ['09:00:00.02', '2023-03-15 12:00:00', '2023-03-15', '129600', '23:59:59.9999', '2021-09-23 06:00:00', 'time', 'datetime', null, 'elapsed', null, null]);
    is('JS 오류 없음 (Excel 변환)', pe, []); await pg.close();

    cur = '30 ICD 사전을 Excel(.xlsx·.xls, 표 = 시트)로';
    for (const f of ['icd_tables.xlsx', 'icd_tables.xls']) {
      r = await analyze(browser, cryptic, { map: false, icd: [b64(path.join(XD, f))] });
      is(`${f}: 표 쓰임 (파라미터·열거값)`, r.icd && r.icd.tables, ['TB_PARAMETER:param', 'TB_ENUM:enum']);
      is(`${f}: 파라미터 3012개`, r.icd && r.icd.n, 3012);
      is(`${f}: 열 11개 모두 판단`, sortObj(r.map), sortObj(wantMap));
      is(`${f}: 조종방식 이름(열거값)`, r.modeNames && r.modeNames[2], '자동이륙');
    }
  }

  // ---- v0.20 검증·사용성 ----
  cur = '31 결과 불확도 (표본 주기·센서 정확도 → ± 95 %)';
  r = await analyze(browser, main, { post: `
    const e = S.ev.TO[0], l = S.ev.LD[0], ue = eventUnc(e), ul = eventUnc(l);
    return { P: [sigPeriod('wow_l'), sigPeriod('brake'), sigPeriod('gs'), S.grid.dt], v: [e.pts.R.gs, e.pts.L.gs, l.pts.D.gs, l.pts.E.gs], rollT: [e.rollT, l.rollT],
      U: [ue.rollU, ue.tU, ul.rollU, ul.tU, ul.sinkU], chk: ue.chk && ue.chk.ok, notes: [...ue.notes, ...ul.notes], rows: evtUncRows(e).length,
      rec: analysisRecord().results.landings[0], diff: cfgDiff().map(x => x.k), html: (renderOverview(), 0) || /기본값과 다른 판정 설정 [0-9]+개/.test($('#ovQuality').innerHTML) };` });
  checkCore(r);
  {
    const p = r.post, [Pw, Pb, Pg, dt] = p.P, ms = x => Math.abs(x) / 3.6, s12 = Math.sqrt(12);
    const U = c => 2 * Math.sqrt(c.reduce((a, x) => a + x * x, 0));
    const toU = U([Pb * ms(p.v[0]) / s12, Pw * ms(p.v[1]) / s12, Math.hypot(ms(p.v[0]), ms(p.v[1])) * dt / s12, 0.36 / 3.6 * p.rollT[0]]);
    const ldU = U([Pw * ms(p.v[2]) / s12, Pg * ms(p.v[3]) / s12, Math.hypot(ms(p.v[2]), ms(p.v[3])) * dt / s12, 0.36 / 3.6 * p.rollT[1]]);
    near('이륙 지상활주 U (따로 계산한 값과 같음)', p.U[0], toU, 1e-9);
    near('착륙 지상활주 U (따로 계산한 값과 같음)', p.U[2], ldU, 1e-9);
    near('이륙·접지 시각 U = 2 × 0.02/√12', p.U[1], 2 * 0.02 / s12, 1e-6);
    near('강하율 U = 2 × √2 × 0.15 / 1 s (v0.31 구간 1 s)', p.U[4], 2 * Math.SQRT2 * 0.15 / 1, 1e-9);
    is('U 가 참값을 덮음 (|이륙 거리 − 400| ≤ U, |착륙 거리 − 참값| ≤ U)', [Math.abs(r.rollDist - X.rollDist) <= p.U[0], Math.abs(r.ldRollDist - X.ldRollDist) <= p.U[2]], [true, true]);
    is('GS 적분 ↔ 직선거리 일치 · 경고 없음', [p.chk, p.notes], [true, []]);
    is('상세 표에 불확도 행', p.rows >= 6, true);
    is('분석 기록에 불확도', [typeof p.rec.rollU, typeof p.rec.tU, typeof p.rec.sinkU], ['number', 'number', 'number']);
    is('기본값과 다른 설정 목록 (atoMode)', [p.diff, p.html], [['atoMode'], true]);
  }
  r = await analyze(browser, main, { cfg: { uGs: 3.6 }, post: `return eventUnc(S.ev.TO[0]).roll[3][1];` });
  near('GS 센서 3.6 km/h → 거리 성분 = 1 m/s × 활주 시간', r.post, X.liftoff - X.rollStart, 0.15);

  cur = '32 검증 — 기존 방법과 비교 (차이·En·합격, 누적 통계)';
  r = await analyze(browser, main, { post: `
    const L = S.ev.TO[0], D = S.ev.LD[0], out = {};
    renderValid();
    out.keys = valItems().map(x => x.key);
    VAL.method = '수작업';
    VAL.ref = { 'TO1.roll': { v: '400', U: '' }, 'LD1.roll': { v: String(${X.ldRollDist}), U: '' }, 'LD1.sink': { v: '3', U: '' }, 'TO1.time': { v: fmtClock(L.pts.L.t - 0.02), U: '' }, 'FL1.dur': { v: '5:19.98', U: '' } };
    out.rows = valRows().filter(x => isFinite(x.ref)).map(x => [x.key, +x.d.toFixed(3), x.ok]);
    VAL.ref['TO1.roll'] = { v: '430', U: '2' };
    const bad = valRows().find(x => x.key === 'TO1.roll'); out.bad = [+bad.d.toFixed(2), +bad.En.toFixed(2), bad.ok];
    // 자정 걸침: 프로그램 00:00:00.005, 기존 23:59:59.995 → +0.01 s
    const off = S.cfg.tOffset; S.cfg.tOffset = -(((L.pts.L.t) % 86400 + 86400) % 86400) + 0.005; VAL.ref['TO1.time'] = { v: '23:59:59.995', U: '' };
    out.wrap = +valRows().find(x => x.key === 'TO1.time').d.toFixed(4); S.cfg.tOffset = off; VAL.ref['TO1.time'] = { v: fmtClock(L.pts.L.t - 0.02), U: '' };
    const rec = analysisRecord(); out.recN = rec.validation.rows.length; out.method = rec.validation.method;
    const h = histClean(histEntryFromRecord(JSON.parse(JSON.stringify(rec)), 'x')); TOOL.hist = [h, h];
    const st = valStats(valHistRows()); out.st = { n: st.dist.n, pass: st.dist.pass, bias: +st.dist.bias.toFixed(2) };
    out.csv = valImportCsv(valTemplateCsv().replace('LD1.sink,착륙 #1 접지 강하율,3,', 'LD1.sink,착륙 #1 접지 강하율,2.9,0.2'));
    out.imp = VAL.ref['LD1.sink'];
    out.evil = valClean({ method: '<b>', rows: [{ kind: 'dist', key: 'x', name: '<img>', d: 'abc' }, { kind: 'nope' }] });
    renderValid(); out.html = $('#valTable').rows.length;
    return out;` });
  is('JS 오류 없음', r.errs, []);
  is('검증 항목', r.post.keys, ['TO1.time', 'TO1.roll', 'LD1.time', 'LD1.sink', 'LD1.roll', 'FL1.dur']);
  is('참값을 기존 값으로 → 모두 합격', r.post.rows.map(x => x[2]), [true, true, true, true, true]);
  is('시각 차이 = +0.02 s (기존이 한 샘플 빠름)', r.post.rows.find(x => x[0] === 'TO1.time')[1], 0.02);
  is('30 m 어긋난 값 → 불합격 (En > 1)', [r.post.bad[0] < -29, r.post.bad[1] > 1, r.post.bad[2]], [true, true, false]);
  is('자정 걸친 시각 차이', r.post.wrap, 0.01);
  is('분석 기록에 검증 (5항목, 방법)', [r.post.recN, r.post.method], [5, '수작업']);
  is('누적: 이력 2회 × 거리 2항목', r.post.st.n, 4);
  is('CSV 가져오기 (값·불확도)', [r.post.csv >= 1, r.post.imp], [true, { v: '2.9', U: '0.2' }]);
  is('이력 검증값 정리 (모르는 종류 버림, 글자 수 → null)', [r.post.evil.rows.length, r.post.evil.rows[0].d, r.post.evil.method], [1, null, '<b>']);
  is('검증 표 그림 (머리 + 6행)', r.post.html, 7);

  cur = '33 사용성 측정 (과업 시간·횟수, SUS, 기존 방법 대비)';
  {
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.accept()); await pg.goto(URL);
    const u = await pg.evaluate(async () => {
      const o = {};
      o.sus = [susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), susScore([4, 2, 4, 2, 4, 2, 4, 2, 4]), susScore([6, 1, 5, 1, 5, 1, 5, 1, 5, 1])];
      o.grade = [susGrade(90), susGrade(70), susGrade(40)];
      const d = { tasks: [
        { pid: 'P1', method: '이 프로그램', task: 'T1 x', sec: 300, result: '성공', err: 1 }, { pid: 'P2', method: '이 프로그램', task: 'T1 x', sec: 500, result: '도움 받고 성공', err: 3 },
        { pid: 'P1', method: '기존 방법', task: 'T1 x', sec: 1200, result: '성공' }, { pid: 'P2', method: '기존 방법', task: 'T1 x', sec: 1000, result: '실패' }], sus: [{ method: '이 프로그램', score: 80 }, { method: '이 프로그램', score: 70 }] };
      const sm = uxSummary(uxClean(d));
      o.sum = sm.tasks.map(t => [t.method, t.n, t.med, t.ok, t.help, t.err]); o.ratio = sm.ratio.map(x => +x.r.toFixed(3)); o.susSt = sm.sus.map(x => [x.n, x.mean, +x.sd.toFixed(2)]);
      // 실제 흐름: 과업 시작 → 파일 열기 → 설정 바꿔 분석 2번 → 오류 → 끝
      LS.removeItem('fta.ux'); showTab('tool'); TOOL.sub = 'ux'; renderTool();
      $('#uxStart').click();
      o.badge = !!$('#uxBadge');
      $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
      S.cfg.toHeight = 20; await runAnalysis(); msg('시험 오류', 'err');
      showTab('tool'); TOOL.sub = 'ux'; renderTool(); $('[data-uxend="성공"]').click();
      const t = uxLoad().tasks[0]; o.task = [t.method, t.result, t.open, t.run >= 2, t.cfg, t.err >= 1]; o.badgeGone = !$('#uxBadge');
      o.evil = uxClean({ tasks: [{ pid: '<script>', method: 'x', task: 'T', sec: 'nan' }, { pid: '<i>', method: '기존 방법', task: '<b>T</b>', sec: 5, result: '??', run: 'x' }] }).tasks;
      o.csv = uxCsv().split('\n')[0];
      return o;
    });
    is('SUS 점수 (100·50·0·답 빠짐·범위 밖)', u.sus.map(x => x === null ? null : x), [100, 50, 0, null, null]);
    is('SUS 해석', u.grade, ['아주 좋음', '평균 이상', '나쁨']);
    is('과업 요약 (방법별 n·중앙값·성공·도움·오류)', u.sum, [['기존 방법', 2, 1100, 1, 0, 0], ['이 프로그램', 2, 400, 1, 1, 2]]);
    is('기존 방법 대비 시간 비율 (400 ÷ 1100)', u.ratio, [0.364]);
    is('SUS 통계', u.susSt, [[2, 75, 7.07]]);
    is('과업 중 표시 / 끝나면 사라짐', [u.badge, u.badgeGone], [true, true]);
    is('과업 중 횟수 (파일 열기·분석·설정 바꿈·오류)', u.task, ['이 프로그램', '성공', 1, true, 1, true]);
    is('가져온 기록 정리 (시간 없음 버림, 꺾쇠 제거, 결과·숫자 정리)', u.evil.map(t => [t.pid, t.method, t.task, t.result, t.run]), [['i', '기존 방법', 'bT/b', '실패', 0]]);
    is('기록 CSV 머리', u.csv, '종류,참가자,방법,과업,시작,걸린 시간(초),결과,분석 실행,설정 바꿈,오류 메시지,파일 열기,내보내기,SUS');
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '34 샘플 설정이 실제 자료에 남지 않음 (GPS_TIME −18 s · 샘플 활주로) + 기억된 시각 보정 표시';
  {
    const XD = path.join(FIX, 'excel'), base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
    const FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'];
    const fcc = FCC.join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).filter(c => FCC.slice(1).some(n => c[ix(n)] !== '')).map(c => FCC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
    const files = [['fcc.csv', fcc], ...['flight_gps.xlsx', 'flight_wow.xls'].map(f => [f, fs.readFileSync(path.join(XD, f)).toString('base64')])];
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const mk = `const mk = ([n, t]) => new File([n.endsWith('.csv') ? t : Uint8Array.from(atob(t), c => c.charCodeAt(0))], n);`;
    const run = async () => pg.evaluate(async () => { await runAnalysis(); const e = S.ev.TO[0], l = S.ev.LD[0];
      return { toff: S.files.map(F => F.toff), roll: e.rollGS, ld: l.rollGS, rwy: S.ev.rwys.map(G => G.label), ato: S.cfg.atoMode, msg: $('#msg').textContent }; });
    // ① 샘플 → 실제 자료 열기
    await pg.evaluate(async () => { (localStorage.clear(), VAULT._testClear()); $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
    await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
    const r1 = await run();
    is('샘플 뒤 실제 자료: 시각 보정 0 (샘플 −18 s 안 남음)', r1.toff, [0, 0, 0]);
    near('샘플 뒤 실제 자료: 이륙 지상활주 m', r1.roll, X.rollDist, X.rollDist * 0.01);
    near('샘플 뒤 실제 자료: 착륙 지상활주 m', r1.ld, X.ldRollDist, X.ldRollDist * 0.01);
    is('샘플 활주로·자동이륙 방식 안 남음', [r1.rwy, r1.ato], [[], '']);
    // ② 샘플을 연 채 창을 닫았다가 다시 열기
    await pg.evaluate(async () => { $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
    await pg.reload();
    is('샘플 연 채 닫고 다시 열면 샘플 전 설정', await pg.evaluate(() => [S.cfg.runways.length, S.cfg.atoMode, (loadLS('fta.mapping', {}).foff || {}).GPS_TIME ?? null, LS.getItem('fta.sampleSnap')]), [0, '', 0, null]);   // GPS_TIME 0 = ① 실제 자료가 남긴 값 (샘플의 −18 아님)
    // ③ 사용자가 넣은 보정은 기억되고, 다음 파일에는 "기억된 값" 으로 보임
    await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
    await pg.evaluate(() => { const el = $('[data-foff="1"]'); el.value = '1.5'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await run();
    await pg.evaluate(() => $('#btnClear').click());
    await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
    const r3 = await run();
    is('기억된 보정 적용 + 분석 메시지에 표시', [r3.toff, /flight_gps\.xlsx \+1\.5 s\(기억된 값\)/.test(r3.msg)], [[0, 1.5, 0], true]);
    is('파일 표에 "기억된 값"', await pg.evaluate(() => { showTab('map'); renderFiles(); return /기억된 값/.test($('#fileTable').textContent); }), true);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '35 GPS_WEEK·GPS_TIME·EGI_MODE·TIME 이 섞인 자료 (시간 열 기준이 서로 다름)';
  {
    const DAY0 = Date.UTC(2026, 10, 29) / 1000, WEEK = Math.round((DAY0 - 315964800) / 604800), base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
    const tod = t => 9 * 3600 + t, tow = t => 2 * 86400 + tod(t) + 18;          // 화요일, GPS 시각 = UTC + 18 s
    const TF = { clock: (t, c) => c[0], iso: t => new Date((DAY0 + 2 * 86400 + tod(t)) * 1000).toISOString().replace('T', ' ').replace('Z', ''), unix: t => (DAY0 + 2 * 86400 + tod(t)).toFixed(2),
      gpsabs: t => (WEEK * 604800 + tow(t)).toFixed(2), boot: t => (1234.5 + t).toFixed(2) };
    const GF = { tow: t => tow(t).toFixed(2), towms: t => (tow(t) * 1000).toFixed(0), clock: (t, c) => c[1] };
    const one = (tf, gf) => ['GPS_WEEK,GPS_TIME,EGI_MODE,TIME,' + H.slice(2).join(','), ...base.rows.map(([t, r]) => { const c = r.split(','), g = c[1] !== ''; return [g ? WEEK : '', g ? GF[gf](t, c) : '', g ? 3 : '', TF[tf](t, c), ...c.slice(2)].join(','); })].join('\n') + '\n';
    const FC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FCS_MODE'];
    const fcc = FC.join(',') + '\n' + base.rows.map(([, r]) => r.split(',')).map(c => FC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
    const gps = 'GPS_WEEK,GPS_TIME,EGI_MODE,GPS_LAT,GPS_LON,GPS_GS_KMH\n' + base.rows.filter(([, r]) => r.split(',')[1] !== '').map(([t, r]) => { const c = r.split(','); return [WEEK, tow(t).toFixed(2), 3, c[2], c[3], c[4]].join(','); }).join('\n') + '\n';
    const fccUnix = fcc.replace(/^(\d\d):(\d\d):([\d.]+)/gm, (m, h, mi, s) => (DAY0 + 2 * 86400 + h * 3600 + mi * 60 + +s).toFixed(2));
    const cases = [['clock', 'tow'], ['iso', 'tow'], ['unix', 'tow'], ['gpsabs', 'tow'], ['boot', 'tow'], ['clock', 'towms'], ['unix', 'clock']].map(([a, b]) => [`한 파일 TIME=${a} · GPS_TIME=${b}`, [['egi.csv', one(a, b)]], a === 'gpsabs' ? 18 : 0])
      .concat([['파일 분리: FCC 시각 + GPS 주 초(−18 s)', [['fcc.csv', fcc], ['gps.csv', gps]], 0], ['파일 분리: GPS 주 초(−18 s) + FCC 유닉스 초', [['gps.csv', gps], ['fcc.csv', fccUnix]], 0]]);
    for (const [name, files, t0] of cases) {
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (files) => { (localStorage.clear(), VAULT._testClear()); await loadFiles(files.map(([n, t]) => new File([t], n)));
        Object.assign(S.cfg, { atoMode: '2', rollRef: 'brake' }); cfgToUI(); for (const F of S.files) if (F.name === 'gps.csv') F.toff = -18; renderMapping(); await runAnalysis();
        return { ok: !!S.ev, tcol: S.files.find(F => F.name !== 'gps.csv').tcol, msg: $('#msg').textContent, to: S.ev && S.ev.TO[0] && S.ev.TO[0].rollGS, ld: S.ev && S.ev.LD[0] && S.ev.LD[0].rollGS, t0: S.ev && ((S.t0 % 86400) + 86400) % 86400 }; }, files);
      is(`${name}: 분석됨 · 기본 시간 열 TIME`, [r.ok, r.tcol], [true, 'TIME']);
      if (!r.ok) { console.log('   ', r.msg.slice(0, 200)); await pg.close(); continue; }
      near(`${name}: 이륙 지상활주 m`, r.to, X.rollDist, X.rollDist * 0.01);
      near(`${name}: 착륙 지상활주 m`, r.ld, X.ldRollDist, X.ldRollDist * 0.01);
      near(`${name}: 자료 시작 시각`, r.t0, (name.includes('boot') ? 1234.5 : 9 * 3600) + t0, 0.05);
      is(`${name}: JS 오류 없음`, pe, []); await pg.close();
    }
    // 그래도 자료 길이가 3일을 넘으면 오류 메시지가 시간 열별 첫 값을 알려 줌
    const pg = await browser.newPage(); await pg.goto(URL);
    const m = await pg.evaluate(() => { S.sig = { a: { n: 2, t: [100, 101], tcol: 'TIME' }, b: { n: 2, t: [5e5, 5e5 + 1], tcol: 'GPS_TIME' } };
      try { buildGrid(); return ''; } catch (e) { return e.message; } });
    is('3일 넘는 자료 → 시간 열별 첫 값 안내', /자료 길이가 139시간.*시간 열별 첫 값: TIME 00:01:40\.000, GPS_TIME 5일 18:53:20/.test(m), true);
    await pg.close();
  }

  cur = '36 비행조종방식(0x16진)·체계모드(2진) 이름표 + 내보내는 그림 글자 크기 하나로';
  {
    const base = makeFlight(), H = base.H, mi = H.indexOf('FCS_MODE');
    const HEX = { 1: '0x60', 2: '0x52', 3: '0x55', 4: '0x53', 5: '0x50' }, SYS = { 1: '001', 2: '010', 3: '011', 4: '100', 5: '001' };
    let cur5 = 1;
    const mk = (fm, sm) => ['EGI_MODE,SYS_MODE,' + H.join(','), ...base.rows.map(([, r]) => { const c = r.split(','); if (c[mi] !== '') cur5 = +c[mi]; const m = c[mi] === '' ? '' : fm(+c[mi]); c[mi] = m; return ['3', sm(cur5), ...c].join(','); })].join('\n') + '\n';
    const variants = [['0x16진 · 2진 글자', mk(v => HEX[v], v => SYS[v])], ['10진(82) · 10진(2)', mk(v => parseInt(HEX[v], 16), v => parseInt(SYS[v], 2))], ['16진 숫자만(52) · 2진 글자', mk(v => HEX[v].slice(2), v => SYS[v])]];
    for (const [name, csv] of variants) {
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]);
        S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const segs = S.modes.values.map(v => modeName(v)), sys = [...new Set(Array.from(S.sig.sysmode.v))].map(sysModeName);
        return { map: [S.map.mode, S.map.sysmode], segs, sys, nTO: S.ev.TO.length, cur: (() => { S.tsSel = ['alt_msl', 'mode', 'sysmode']; showTab('ts'); return null; })() }; }, csv);
      is(`${name}: 열 판단 (EGI_MODE 는 조종방식 아님)`, r.map, ['0::FCS_MODE', '0::SYS_MODE']);
      is(`${name}: 비행조종방식 이름`, r.segs.sort(), ['자동이륙', '자동임무', '자동착륙', '지상대기', '활주이동']);
      is(`${name}: 체계모드 이름`, r.sys.sort(), ['이륙', '임무', '지상', '착륙']);
      await pg.waitForTimeout(400);
      const ax = await pg.evaluate(() => { const L = $('#tsPlot').layout; return Object.values(L).filter(a => a && a.ticktext).map(a => a.ticktext.join('/')); });
      is(`${name}: 시간 그래프 눈금에 이름`, ax.some(t => /자동이륙/.test(t)) && ax.some(t => /임무/.test(t) && /착륙/.test(t) && !/자동/.test(t)), true);
      is(`${name}: JS 오류 없음`, pe, []); await pg.close();
    }
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = [];
      $('[data-cfg=atoMode]').value = '0x52'; $('[data-cfg=rollRef]').value = 'mode'; $('[data-cfg=figPt]').value = '12'; await runAnalysis(); S.cfg = cleanCfg(S.cfg);
      const out = { ato: S.cfg.atoMode, roll: S.ev.TO[0].rollGS, rollRef: S.ev.TO[0].rollUsed };
      showTab('ts'); await sleep(400);
      const sizes = (lay) => { const s = new Set(); const walk = (o, inF) => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (k === 'size' && inF && typeof v === 'number') s.add(v); else if (v && typeof v === 'object') walk(v, /font$/i.test(k)); } }; walk(lay, false); return [...s]; };
      for (const [id, w, h, opt] of [['#tsPlot', 1600, 840, {}], ['#tsPlot', 800, 820, { slot: 'half' }], ['#tsPlot', 1000, 600, { placeIn: 1000 / 96, keepTitle: true }], ['#tsPlot', 1000, 500, { placeIn: REPORT_IN, keepTitle: true }]]) {
        const { lay, px } = figLayout($(id), w, h, { placeIn: opt.placeIn ?? slotIn(w, h, opt.slot), keepTitle: !!opt.keepTitle });
        const inch = opt.placeIn ?? slotIn(w, h, opt.slot);
        (out.fig = out.fig || []).push({ n: sizes(lay).length, pt: +(px / (w / inch) * 72).toFixed(2), screen: sizes($(id).layout).length });
      }
      out.png = (await presImage($('#tsPlot'), 1600, 840) || '').slice(0, 22); out.svg = (await presImage($('#tsPlot'), 800, 400, { format: 'svg', placeIn: 800 / 96 }) || '').slice(0, 18);
      return out; }, variants[0][1]);
    is('자동이륙 방식 0x52 입력 → 82', r.ato, '82');
    is('자동이륙 방식 진입 기준으로 지상활주 시작', r.rollRef, 'mode');
    is('내보낸 그림: 글자 크기 한 가지 (화면은 여러 가지)', r.fig.map(x => [x.n, x.screen > 1]), r.fig.map(() => [1, true]));
    is('내보낸 그림: 놓일 크기에서 12 pt (±0.05)', r.fig.map(x => Math.abs(x.pt - 12) <= 0.05), [true, true, true, true]);
    is('PNG·SVG 만들어짐', [r.png, r.svg], ['data:image/png;base64,', 'data:image/svg+xml']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '37 휠 확대·축소: 시간 그래프는 시간축만 (세로축이 같이 확대되어 선이 사라지던 문제) + 그리는 중 들어온 범위도 다시 그림';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
    await pg.evaluate(async () => { (localStorage.clear(), VAULT._testClear()); $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
    const yr = id => pg.evaluate(id => { const L = $(id)._fullLayout; return { x: L.xaxis.range.map(String), y: Object.keys(L).filter(k => /^yaxis\d*$/.test(k)).map(k => L[k].range.map(v => +(+v).toFixed(3))), fixed: Object.keys(L).filter(k => /^yaxis\d*$/.test(k)).every(k => L[k].fixedrange) }; }, id);
    for (const [tab, id] of [['ts', '#tsPlot'], ['ov', '#ovAlt'], ['evt', '#evtTs'], ['info', '#modeGantt']]) {
      await pg.evaluate(t => { setView(null); showTab(t); }, tab); await pg.waitForTimeout(900);
      await pg.$eval(id, e => e.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(300);
      const b0 = await yr(id), box = await pg.$eval(id, e => { const qs = [...e.querySelectorAll('.nsewdrag')].map(x => x.getBoundingClientRect()).filter(q => q.y > 0 && q.y + q.height < innerHeight); const q = qs[qs.length >> 1]; return { x: q.x + q.width * 0.4, y: q.y + q.height * 0.3 }; });
      await pg.mouse.move(box.x, box.y); for (let i = 0; i < 5; i++) { await pg.mouse.wheel(0, -200); await pg.waitForTimeout(60); }
      await pg.waitForTimeout(900);
      const b1 = await yr(id);
      is(`${id}: 휠 → 시간축만 바뀜 (세로축 고정)`, [b0.fixed, JSON.stringify(b1.x) !== JSON.stringify(b0.x), id !== '#modeGantt' ? true : JSON.stringify(b1.y) === JSON.stringify(b0.y)], [true, true, true]);
    }
    // 그리는 중에 연달아 들어온 범위: 마지막 범위의 자료가 그려짐
    const r = await pg.evaluate(async () => { setView(null); showTab('ts'); await sleep(600); const d = $('#tsPlot'), t0 = S.grid.t[0];
      d.emit('plotly_relayout', { 'xaxis.range[0]': tx(t0 + 100), 'xaxis.range[1]': tx(t0 + 110) });
      d.emit('plotly_relayout', { 'xaxis.range[0]': tx(t0 + 50), 'xaxis.range[1]': tx(t0 + 400) });
      await sleep(800); const xs = d.data.filter(t => t.xaxis !== 'x2' && t.x && t.x.length).map(t => [fromTx(t.x[0]) - t0, fromTx(t.x[t.x.length - 1]) - t0]);
      return [Math.max(...xs.map(x => x[0])), Math.min(...xs.map(x => x[1]))]; });
    is('그리는 중 들어온 범위(50~400 s)로 다시 그림', r[0] <= 51 && r[1] >= 399, true);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '38 체계모드 시작·종료·유지 시간 + 경로 범례(조종방식) + 이륙거리 브레이크 해제부터 + GS = 북·동 속도 합성 + 0x10 점검';
  {
    const base = makeFlight(), H0 = base.H, gi = H0.indexOf('GPS_GS_KMH'), bi = H0.indexOf('BRAKE_REL'), th = 0.6;
    const sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
    const mk = (nN, nE, { k = 1, noBrake = false } = {}) => {
      const H = ['SYS_MODE', ...H0.map((h, i) => i === gi ? nN : h)]; H.splice(gi + 2, 0, nE);
      const rows = base.rows.map(([t, r], j) => { const c = r.split(','), g = c[gi];
        const v = g === '' ? NaN : +g / 3.6, N = g === '' ? '' : (v * Math.cos(th) / k).toFixed(4), E = g === '' ? '' : (v * Math.sin(th) / k).toFixed(4);
        c[gi] = N; c.splice(gi + 1, 0, E); return [j % 25 === 0 ? sysAt(t) : '', ...c].join(','); });
      let head = H;
      if (noBrake) { const x = H.indexOf('BRAKE_REL'); head = H.filter((_, i) => i !== x); return head.join(',') + '\n' + rows.map(r => r.split(',').filter((_, i) => i !== x).join(',')).join('\n') + '\n'; }
      return head.join(',') + '\n' + rows.join('\n') + '\n';
    };
    void bi;
    const variants = [['NORTH_VELOCITY · EAST_VELOCITY', mk('NORTH_VELOCITY', 'EAST_VELOCITY'), 'm/s'], ['VEL_N · VEL_E', mk('VEL_N', 'VEL_E'), 'm/s'], ['VN · VE', mk('VN', 'VE'), 'm/s'],
      ['NorthVel · EastVel', mk('NorthVel', 'EastVel'), 'm/s'], ['VEL_N [kt] · VEL_E [kt]', mk('VEL_N [kt]', 'VEL_E [kt]', { k: 1.852 / 3.6 }), 'kt'], ['북쪽속도 · 동쪽속도', mk('북쪽속도', '동쪽속도'), 'm/s']];
    for (const [name, csv, unit] of variants) {
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        return { map: [S.map.gs || '', !!S.map.gs_n, !!S.map.gs_e], u: [S.umap.gs_n, S.umap.gs_e], lab: S.sig.gs && S.sig.gs.label, roll: S.ev.TO[0] && S.ev.TO[0].rollGS, used: S.ev.TO[0] && S.ev.TO[0].rollUsed,
          ld: S.ev.LD[0] && S.ev.LD[0].rollGS }; }, csv);
      is(`${name}: 북·동 성분 열 찾음, GS 열 없음`, r.map, ['', true, true]);
      is(`${name}: 단위 (이름에 없으면 m/s)`, r.u, [unit, unit]);
      is(`${name}: GS = √(북² + 동²) 합성`, /합성/.test(r.lab || ''), true);
      near(`${name}: 이륙 지상활주 (브레이크 해제~이륙) m`, r.roll, 400, 2);
      is(`${name}: 지상활주 시작 = 브레이크 해제`, r.used, 'brake');
      near(`${name}: 착륙 지상활주 m`, r.ld, 382.64, 3);
      is(`${name}: JS 오류 없음`, pe, []); await pg.close();
    }
    // 개요: 체계모드 표 · 경로 범례 · 이륙거리 글 / 보고서 표 / 브레이크 없을 때 경고 / 0x10 점검
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      showTab('ov'); await sleep(500);
      const M = sysModeStats(), out = {};
      out.segs = M.segs.map(g => [sysModeName(g.v), +(g.t0 - M.t0).toFixed(2), +(g.t1 - M.t0).toFixed(2)]);
      out.sum = M.values.map(v => [sysModeName(v), +M.stat[v].tot.toFixed(2), M.stat[v].n]);
      out.tot = +M.tot.toFixed(2);
      out.card = [$('#ovSys').querySelectorAll('tr[data-t]').length, /유지 시간/.test($('#ovSys').textContent), /72\.6%/.test($('#ovSys').textContent)];
      $('#ovSys').querySelectorAll('tr[data-t]')[3].click(); out.cur = +(S.curT - M.t0).toFixed(2);
      const L = $('#ovMap').layout, D = $('#ovMap').data;
      out.ovLeg = [L.showlegend, L.legend.title.text.trim(), D.filter(t => t.showlegend !== false).map(t => t.name).sort()];
      out.modes = S.modes.values.map(modeName).sort();
      showTab('trk'); await sleep(600);
      const T = $('#trkPlot').layout; out.trkLeg = [T.showlegend, T.legend.title.text];
      out.kpi = $('#ovKpis').textContent; out.ev = $('#ovEvents').textContent;
      const rep = sysModeHtml(1000, false); out.rep = [(rep.seg.match(/<tr data-t/g) || []).length, /합계/.test(rep.sum)];
      out.n10 = modeName(16); out.mig = cleanCfg(migrateCfg({ modeTable: OLD_MODE_TABLE })).modeTable.startsWith('0x10 점검');
      out.keep = cleanCfg({ modeTable: '0x20 내 이름' }).modeTable;
      return out; }, variants[0][1]);
    is('체계모드 구간 (이름, 시작 s, 종료 s)', r.segs, [['대기', 0, 20], ['지상', 20, 60], ['이륙', 60, 83], ['임무', 83, 395], ['착륙', 395, 430]]);
    is('체계모드별 유지 시간 · 횟수', r.sum, [['대기', 20, 1], ['지상', 40, 1], ['이륙', 23, 1], ['임무', 312, 1], ['착륙', 35, 1]]);
    is('체계모드 합계 = 기록 길이', r.tot, 430);
    is('개요 체계모드 카드: 구간 5행 · 유지 시간 · 임무 72.6 %', r.card, [5, true, true]);
    is('구간 행 누르면 커서가 그 시작으로', r.cur, 83);
    is('개요 지도 범례 = 비행조종방식만', r.ovLeg, [true, '비행조종방식', r.modes]);
    is('비행경로 탭 범례 제목', r.trkLeg, [true, '비행조종방식']);
    is('개요 KPI: 브레이크 해제~이륙 · 이륙완료까지 거리', /브레이크 해제~이륙/.test(r.kpi) && /이륙완료까지 \d+ m/.test(r.kpi), true);
    is('이착륙 카드: 브레이크 해제부터', /브레이크 해제부터/.test(r.ev), true);
    is('보고서 체계모드 표 (구간 5행 · 합계)', r.rep, [5, true]);
    is('비행조종방식 0x10 = 점검', r.n10, '점검');
    is('예전 기본 이름표 → 0x10 점검 추가 / 사용자가 고친 표는 그대로', [r.mig, r.keep], [true, '0x20 내 이름']);
    is('JS 오류 없음', pe, []); await pg.close();
    const pg2 = await browser.newPage(); const pe2 = []; pg2.on('pageerror', e => pe2.push(e.message)); pg2.on('dialog', d => d.dismiss()); await pg2.goto(URL);
    const w = await pg2.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'nb.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis(); showTab('ov'); await sleep(300);
      return { used: S.ev.TO[0].rollUsed, warn: $('#ovKpis').querySelector('.warn') ? $('#ovKpis').querySelector('.warn').textContent : '', ev: $('#ovEvents').textContent }; }, mk('VEL_N', 'VEL_E', { noBrake: true }));
    is('브레이크 열 없음 → GS 기준으로 대신 + 경고', [w.used, /브레이크 해제를 찾지 못해/.test(w.warn), /⚠/.test(w.ev)], ['gs', true, true]);
    is('JS 오류 없음 (브레이크 없음)', pe2, []); await pg2.close();
  }

  cur = '39 자동 맞춤: 단위 없는 북·동 속도 단위(위경도 이동 속도와 비교) · 브레이크 해제 값 반대(0/1) · 직접 고친 이름표에 0x10 점검';
  {
    const base = makeFlight(), H0 = base.H, gi = H0.indexOf('GPS_GS_KMH'), bi = H0.indexOf('BRAKE_REL');
    const mk = ({ k = 3.6, inv = false } = {}) => {     // k = km/h → 기록 단위 나눗수 (3.6 = m/s, 1.852 = kt, 1 = km/h)
      const H = H0.map((h, i) => i === gi ? 'VEL_N' : h); H.splice(gi + 1, 0, 'VEL_E');
      return H.join(',') + '\n' + base.rows.map(([, r]) => { const c = r.split(','), g = c[gi];
        c[gi] = g === '' ? '' : (+g * 0.8 / k).toFixed(4); c.splice(gi + 1, 0, g === '' ? '' : (+g * 0.6 / k).toFixed(4));
        const b = c[bi + 1]; if (inv && b !== '') c[bi + 1] = b === '1' ? '0' : '1'; return c.join(','); }).join('\n') + '\n';
    };
    const run = async (csv, pre) => { const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, pre]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping();
        if (pre) { $('[data-unit=gs_n]').value = pre; $('[data-unit=gs_e]').value = pre; }
        await runAnalysis(); const e = S.ev.TO[0];
        return { u: [S.umap.gs_n, S.umap.gs_e], roll: e && e.rollGS, used: e && e.rollUsed, rel: e && [e.brakeRel, e.brakeAuto], msg: $('#msg').textContent, ld: S.ev.LD[0] && S.ev.LD[0].rollGS,
          ev: $('#ovEvents').textContent }; }, [csv, pre]);
      await pg.close(); return [r, pe]; };
    for (const [name, k, exp] of [['kt 로 기록', 1.852, 'kt'], ['km/h 로 기록', 1, 'km/h'], ['mph 로 기록', 1.609344, 'mph']]) {
      const [r, pe] = await run(mk({ k }));
      is(`${name} (이름에 단위 없음): 단위 자동 → ${exp}`, r.u, [exp, exp]);
      is(`${name}: 분석 메시지에 알림`, r.msg.includes(`속도 단위 자동: VEL_N·VEL_E 열 이름에 단위가 없어 m/s 로 읽었더니`) && r.msg.includes(` ${exp} 로 바꿨습니다`), true);
      near(`${name}: 이륙 지상활주 m`, r.roll, 400, 2); near(`${name}: 착륙 지상활주 m`, r.ld, 382.64, 3);
      is(`${name}: JS 오류 없음`, pe, []);
    }
    { const [r, pe] = await run(mk());
      is('m/s 로 기록: 그대로 m/s, 알림 없음', [r.u, /속도 단위/.test(r.msg)], [['m/s', 'm/s'], false]); near('m/s: 이륙 지상활주 m', r.roll, 400, 2); is('m/s: JS 오류 없음', pe, []); }
    { const [r, pe] = await run(mk(), 'kt');
      is('사용자가 단위를 직접 고르면 자동으로 바꾸지 않음', r.u, ['kt', 'kt']); is('직접 고른 단위: JS 오류 없음', pe, []); }
    { const [r, pe] = await run(mk({ inv: true }));
      is('브레이크 0/1 반대 기록: 해제 값 0 자동, 브레이크 해제 기준', [r.rel, r.used], [[0, true], 'brake']);
      near('브레이크 반대: 이륙 지상활주 m', r.roll, 400, 2);
      is('브레이크 반대: 카드에 자동 표시, 경고 없음', /해제 값 0 자동/.test(r.ev) && !/⚠/.test(r.ev), true); is('브레이크 반대: JS 오류 없음', pe, []); }
    { const [r] = await run(mk());
      is('브레이크 정상 기록: 해제 값 1 (자동 아님)', r.rel, [1, false]); }
    const pg = await browser.newPage(); await pg.goto(URL);
    const c = await pg.evaluate(() => [cleanCfg(migrateCfg({ cfgVer: 4, modeTable: '0x20 내 이름' })).modeTable, cleanCfg(migrateCfg({ cfgVer: 5, modeTable: '0x20 내 이름' })).modeTable,
      cleanCfg(migrateCfg({ cfgVer: 4, modeTable: '0x10 내 점검\n0x20 노브' })).modeTable, (() => { localStorage.setItem('fta.cfg', JSON.stringify({ cfgVer: 4, modeTable: '0x20 A' })); return 1; })()]);
    await pg.reload(); const c2 = await pg.evaluate(() => [S.cfg.modeTable, S.cfg.cfgVer]); await pg.close();
    is('직접 고친 이름표(예전 설정)에 0x10 점검 추가 / 새 설정·이미 있으면 그대로', c.slice(0, 3), ['0x10 점검\n0x20 내 이름', '0x20 내 이름', '0x10 내 점검\n0x20 노브']);
    is('저장된 예전 설정을 열면 0x10 추가, 설정 버전 6', c2, ['0x10 점검\n0x20 A', 6]);
  }

  cur = '40 범례 그래프 안(왼쪽·오른쪽 위) · 개요 경로에 조종방식 이름 · 고도-속도에 체계모드 · 활주로(등록 없으면 활주 경로로 추정) 경로·이착륙 그림에';
  {
    const base = makeFlight(), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
    const csv = 'SYS_MODE,' + base.head + '\n' + base.rows.map(([t, r], j) => (j % 25 === 0 ? sysAt(t) : '') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      showTab('ov'); await sleep(600); const o = {};
      const leg = id => { const L = $(id)._fullLayout.legend; return [+L.x.toFixed(2), L.xanchor, L.yanchor, L.orientation]; };
      o.tr = [leg('#ovMap'), leg('#ovAlt')];
      const D = $('#ovMap').data; o.lab = D.filter(t => /text/.test(t.mode || '')).map(t => t.name);      // v0.27: 경로 위 글씨 없음 (활주로 번호도 마우스를 올릴 때만)
      o.ovRwy = D.filter(t => /활주로 .*\(추정\)/.test(t.name || '')).length;
      const A = $('#ovAlt').layout; o.sysAnn = A.annotations.filter(a => ['대기', '지상', '이륙', '임무', '착륙'].includes(a.text)).map(a => a.text);
      o.sysRect = A.shapes.filter(s => s.type === 'rect' && s.opacity === 0.15).length;
      const E = estRunways().map(rwyGeomOf); o.est = E.map(G => [Math.round(G.len), G.n1 + '/' + G.n2, +((G.lo1 + G.lo2) / 2).toFixed(5)]);
      const sel = $('[data-cfg=legendPos]'); sel.value = 'tl'; sel.dispatchEvent(new Event('change')); await sleep(600);
      o.tl = leg('#ovMap'); o.tlAlt = leg('#ovAlt');
      showTab('trk'); await sleep(900); o.trk = [leg('#trkPlot'), $('#trkPlot').data.filter(t => /\(추정\)/.test(t.name || '')).length];
      sel.value = 'out'; sel.dispatchEvent(new Event('change')); await sleep(900); o.out = $('#trkPlot')._fullLayout.legend.x > 1;
      sel.value = 'tr'; sel.dispatchEvent(new Event('change'));
      showTab('evt'); await sleep(900);
      const T = $('#evtTrk'), X = T._fullLayout.xaxis.range, rw = T.data.find(t => /\(추정\)/.test(t.name || ''));
      o.evt = [!!rw, rw ? rw.x.every(x => x >= X[0] && x <= X[1]) : false];
      S.cfg.rwyAuto = false; showTab('trk'); await sleep(700); o.off = $('#trkPlot').data.filter(t => /활주로/.test(t.name || '')).length;
      S.cfg.rwyAuto = true; renderGeoUI(); await sleep(50); const b = $('#geoRwyReg'); o.btn = !!b; if (b) b.click(); await sleep(100);
      o.reg = S.cfg.runways.map(x => x.name); await runAnalysis(); o.after = [shownRunways().every(G => !G.est), S.ev.TO[0].rwy ? 1 : 0, isFinite(S.ev.TO[0].pts.L.along)];
      return o; }, csv);
    is('범례 = 지도 안 오른쪽 위 · 고도-속도는 그래프 위 한 줄 (v0.27, 선을 가리지 않게)', r.tr.map(x => x.slice(1)), [['right', 'top', 'v'], ['left', 'bottom', 'h']]);
    is('범례 = 그래프 안 왼쪽 위 (설정 바꾸면 바로, 시간 그래프는 위 한 줄 그대로)', [r.tl.slice(1), r.tlAlt.slice(1), r.trk[0].slice(1)], [['left', 'top', 'v'], ['left', 'bottom', 'h'], ['left', 'top', 'v']]);
    is('범례 = 그래프 밖 (예전)', r.out, true);
    is('개요 경로 위에 조종방식·이착륙 글씨 없음 (범례에만)', r.lab, []);
    is('고도-속도에 체계모드 띠 5개 + 이름', [r.sysRect, r.sysAnn], [5, ['대기', '지상', '이륙', '임무', '착륙']]);
    is('추정 활주로: 이륙·착륙 활주 경로 2곳, 길이(활주 400 · 382.64 m + 앞뒤 100 m), 방향 18/36, 경로 위', r.est.map((x, i) => [Math.abs(x[0] - [600, 582.64][i]) < 5, ['18/36', '36/18'].includes(x[1]), Math.abs(x[2] - 127) < 1e-5]), [[true, true, true], [true, true, true]]);
    is('추정 활주로가 개요 지도 · 비행경로 탭에', [r.ovRwy, r.trk[1]], [2, 2]);
    is('이착륙 탭 위치도에 활주로가 다 보임', r.evt, [true, true]);
    is('추정 끄면 활주로 없음', r.off, 0);
    is('추정 활주로 등록 → 이후 등록 활주로로 시단 거리 계산', [r.btn, r.reg, r.after], [true, ['추정', '추정'], [true, 1, true]]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '41 검토 결함 조치: 설정 이전 한 번만 · 예전 프로파일 활주로 · 표시용 설정은 재현 차이 아님 · GS 끊긴 착륙활주 끝 · 지상 RA 0 아님 · 큰 군집 활주로 추정 · 동시 읽기 = 한 번에 읽기';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    await pg.evaluate(() => { (localStorage.clear(), VAULT._testClear()); localStorage.setItem('fta.cfg', JSON.stringify({ cfgVer: 5, modeTable: '0x20 노브\n0x52 자동이륙' })); });
    await pg.reload();
    const base = makeFlight(), lines = base.rows.map(([, r]) => r);
    // GS·위치가 접지 1 초 뒤 끊기고, 지상에 10 분 더 있음
    const cut = lines.map((r, j) => { const c = r.split(','), t = base.rows[j][0]; if (t > 401) { c[2] = c[3] = c[4] = ''; } return c.join(','); });
    const last = lines[lines.length - 1].split(',');
    for (let t = 431; t <= 1030; t++) { const c = last.slice(); c[0] = c[1] = clock(9 * 3600 + t); c[2] = c[3] = c[4] = ''; cut.push(c.join(',')); }
    const csvGap = base.head + '\n' + cut.join('\n') + '\n';
    // 레이더고도 지상 0.8 m, WOW 없음
    const ra = makeFlight({ noWow: true }), csvRa = ra.head + '\n' + ra.rows.map(([, r]) => { const c = r.split(','); if (c[7] !== '') c[7] = (+c[7] + 0.8).toFixed(3); return c.join(','); }).join('\n') + '\n';
    const r = await pg.evaluate(async ([csvGap, csvRa, csvMain]) => {
      const o = {};
      o.keep = [S.cfg.modeTable, S.cfg.cfgVer];
      await applyProfile({ cfg: { rwy1Lat: '37.5', rwy1Lon: '127', rwy2Lat: '37.52', rwy2Lon: '127', gridHz: 10, tReverse: false } });
      o.prof = [S.cfg.runways.length, S.cfg.gridHz, S.cfg.tReverse];
      (localStorage.clear(), VAULT._testClear()); S.cfg = cleanCfg(migrateCfg({})); S.cfg.runways = []; cfgToUI();
      await loadFiles([new File([csvMain], 'm.csv')]); cfgToUI(); renderMapping(); await runAnalysis();
      { const F = flightSummary()[0]; showTab('ov'); await sleep(300);
        o.fs = [flightSummary().length, Math.abs(F.toRoll - 400) < 2, Math.abs(F.ldRoll - 382.64) < 3, F.up > 0 && F.dn > 0, F.hAgl > 100, !!$('#ovFlTable'), $('#ovFlTable').rows.length];
        showTab('map'); o.ready = $$('#mapReady span').map(x => x.className); o.hidT = !$('#mapTable').classList.contains('tcols') === !FIELDS.some(fd => S.map[fd.key] && S.tmap[fd.key]);
        $('#mapShowTime').checked = true; mapView(); o.showT = $('#mapTable').classList.contains('tcols');
        o.optHid = $$('#mapTable tr.opt').every(tr => tr.classList.contains('hide')) && $$('#mapTable tr.opt').length > 0;
        $('#mapShowAll').checked = true; mapView(); o.optShow = $$('#mapTable tr.opt.hide').length; $('#mapShowAll').checked = $('#mapShowTime').checked = false; mapView(); }
      const rec = analysisRecord(); S.cfg.timeDisp = 'hms'; S.cfg.mapOpacity = 0.5; const cmp = compareRecord(rec); o.cmp = [cmp.ok, cmp.rows.filter(x => !x[4]).length];
      delete rec.profile.cfg.rwyWidth; o.cmpOld = compareRecord(rec).ok;
      S.cfg.timeDisp = 'clock'; S.cfg.mapOpacity = DEF_CFG.mapOpacity;
      S.files = []; resetMapping(); await loadFiles([new File([csvGap], 'g.csv')]); renderMapping(); await runAnalysis();
      const L = S.ev.LD[0]; o.gap = L ? [+(L.pts.E.t - L.pts.D.t).toFixed(1), !!L.rollTrunc] : null;
      S.files = []; resetMapping(); await loadFiles([new File([csvRa], 'r.csv')]); renderMapping(); await runAnalysis();
      o.ra = [S.ev.TO.length, S.ev.LD.length, /지상 0\.8m/.test(S.ev.wowSrc || '')];
      // 큰 군집: 같은 활주로를 200 번 오감 (점 16만 개 이상)
      { const g = S.grid; let ok = true; try { const keep = S.ev.TO; S.ev.TO = Array.from({ length: 200 }, () => keep[0]); S.cfg.rwyAuto = true; S._estRwy = null; estRunways(); S.ev.TO = keep; } catch (e) { ok = e.message; } o.big = ok; }
      return o; }, [csvGap, csvRa, base.head + '\n' + lines.join('\n') + '\n']);
    is('개요 비행별 요약: 1회 · 이륙 400 m · 착륙 382.64 m · 상승/강하율 · 최대 고도 · 표', r.fs, [1, true, true, true, true, true, 2]);
    is('열 지정 준비 표시: 6개 모두 찾음 (✓)', r.ready, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
    is('항목별 시간 열은 접어 두고(전용 시간 열을 쓰는 항목이 있으면 펼침) 체크하면 보임 · 못 찾은 추가 항목은 숨기고 체크하면 보임', [r.hidT, r.showT, r.optHid, r.optShow], [true, true, true, 0]);
    is('저장된 새 설정(cfgVer 6)은 다시 열어도 이름표 그대로', r.keep, ['0x20 노브\n0x52 자동이륙', 6]);
    is('예전 프로파일(cfgVer 없음): 활주로 옮김 · gridHz 10→자동 · tReverse 켬', r.prof, [1, 0, true]);
    is('표시용 설정(시간 표시·지도 투명도)만 바꾸면 재현 확인 일치', r.cmp, [true, 0]);
    is('예전 기록에 없던 설정이 기본값이면 같음', r.cmpOld, true);
    is('GS 가 끊기면 착륙활주 끝 = 마지막 GS (10 분 지상 전체가 아님) · 끝 못 봄 표시', r.gap && [r.gap[0] < 3, r.gap[1]], [true, true]);
    is('WOW 없고 지상 RA 0.8 m: 이착륙 찾음 · 지상 값 표시', r.ra, [1, 1, true]);
    is('큰 군집 활주로 추정 오류 없음', r.big, true);
    is('JS 오류 없음', pe, []); await pg.close();
  }
  {
    // 동시 읽기(Worker) 와 한 번에 읽기 결과가 같음: 8 MB 넘는 파일, 자정 넘김, 문자 코드
    const n = 330000, L = ['TIME,ALT_MSL,FCS_MODE,TXT'];
    for (let k = 0; k < n; k++) { const t = 23 * 3600 + 59 * 60 + k * 0.01; L.push(`${clock(t % 86400)},${(100 + Math.sin(k / 500) * 50).toFixed(4)},${1 + (k >> 15)},${['AA', 'BB', 'CC'][(k >> 14) % 3]}`); }
    const big = L.join('\n') + '\n';
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
    const r = await pg.evaluate(async big => {
      (localStorage.clear(), VAULT._testClear()); const run = async nw => { S.noWorkers = nw; S.files = []; resetMapping(); await loadFiles([new File([big], 'big.csv')]); renderMapping();
        S.map.alt_msl = ref(0, 'ALT_MSL'); S.map.mode = ref(0, 'TXT'); renderMapping(); await runAnalysis();
        const s = S.sig.alt_msl;
        return { mode: S.readMode, n: s.n, t0: s.t[0], t1: s.t[s.n - 1], sum: Array.from(s.v).reduce((a, b) => a + b, 0), m: Array.from(S.sig.mode.v.slice(-3)).join() + '/' + S.sig.mode.v[0], txt: S.modes.values.map(v => modeName(v)).join(), sha: S.files[0].sha256, size: big.length }; };
      const a = await run(false), b = await run(true); S.noWorkers = false; return [a, b]; }, big);
    const [a, b] = r;
    is('큰 파일은 동시 읽기 / 끄면 한 번에 읽기', [/동시 읽기/.test(a.mode), b.mode], [true, '한 번에 읽기']);
    is('동시 읽기 = 한 번에 읽기 (개수·자정 넘김 시간·값 합·문자 코드·SHA-256)', [a.n, a.t0, a.t1, a.sum.toFixed(6), a.m, a.txt, a.sha], [b.n, b.t0, b.t1, b.sum.toFixed(6), b.m, b.txt, b.sha]);
    is('자정 넘김: 마지막 시각 > 86400', a.t1 > 86400, true);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '42 접지점 분산 · 자료 끊김·데이터링크 (모드 분석 탭은 v0.31 에서 지움)';
  {
    const base = makeFlight(), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
    // 연료 100 − t/100 (36 /h), 수신 세기 −40 − 북쪽거리/200, 200~205 s GPS 끊김
    const y = t => (t <= 60 ? 0 : t <= 80 ? (t - 60) ** 2 : t <= 400 ? 400 + 40 * (t - 80) : 400 + 40 * 320 + 40 * Math.min(t - 400, 20) - Math.min(t - 400, 20) ** 2);
    const csv = 'SYS_MODE,FUEL_QTY_KG,LINK_RSSI_DBM,' + base.head + '\n' + base.rows.map(([t, r], j) => { const c = r.split(','); if (t > 200 && t < 205) c[1] = c[2] = c[3] = c[4] = '';
      return (j % 25 === 0 ? sysAt(t) : '') + ',' + (j % 50 === 0 ? (100 - t / 100).toFixed(4) : '') + ',' + (j % 10 === 0 ? (-40 - y(t) / 200).toFixed(2) : '') + ',' + c.join(','); }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const o = { map: [!!S.sig.sysmode, !!S.sig.fuel, !!S.sig.rssi] };
      showTab('evt'); await sleep(500);
      const D = tdDispersion(); o.td = [D.pts.length, Math.round(D.pts[0].along), Math.abs(D.pts[0].cross) < 1, D.pts[0].inside, +D.inPct.toFixed(0), !!$('#tdTable'), $('#tdPlot').data.length];
      showTab('info'); await sleep(500);
      const L = linkGaps(); const g = L.gaps.find(x => x.k === 'lat');
      o.gcs = L.G.by; o.gap = g ? [+g.dur.toFixed(1), +g.dist.toFixed(1), g.air] : null;
      o.lkPlot = $('#lkPlot').data.map(t => t.name);
      o.rep = [/접지점 분산/.test(tdReportHtml()), typeof modeReportHtml, typeof maCompute, !!$('#tab-mode'), !!$('#tabs [data-tab=mode]')];
      return o; }, [csv, RUNWAYS]);
    is('연료·수신 세기·체계모드 열 자동 판단', r.map, [true, true, true]);
    is('접지점 분산: 1회, 시단 300 m, 중심선 0, 목표 상자 안 100 %, 표·그림', r.td, [1, 300, true, true, 100, true, 1]);
    is('지상국 = 첫 이륙 시작점', r.gcs, '첫 이륙 시작점');
    is('GPS 5 s 끊김: 길이 ≈ 5.2 s, 지상국 거리 5.2 km, 공중', r.gap && [Math.abs(r.gap[0] - 5.2) < 0.3, Math.abs(r.gap[1] - 5.2) < 0.1, r.gap[2]], [true, true, true]);
    is('수신 세기 대 거리 그림 + 끊김 표시', r.lkPlot, ['데이터링크 수신 세기', '자료 끊김']);
    is('보고서 접지점 분산 · 모드 분석 탭·함수 없음', r.rep, [true, 'undefined', 'undefined', false, false]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '43 세로축 0 부터·칸 맞춤 · 휠 확대 · 레이더 고도 함께 · 이착륙 경로(왼쪽→오른쪽)+높이 · 정풍·측풍 성분';
  {
    const base = makeFlight({ extra: true, wind: 20 });
    // 풍속·풍향 열(1 Hz): 30 km/h, 090 에서 → 북쪽으로 달리는 기체에는 정풍 0, 측풍 +30 (오른쪽에서)
    const csv = 'WIND_SPD_KMH,WIND_DIR_DEG,' + base.head.replace('RAD_ALT', 'RALT_altitude') + '\n' +
      base.rows.map(([t, r], j) => (j % 50 === 0 ? '30,90' : ',') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'w.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const o = { map: [S.sig.radalt && S.sig.radalt.col, !!S.sig.wspd, !!S.sig.wdir] };
      showTab('ov'); await sleep(500);
      const d = $('#ovAlt'), L = d.layout, cells = a => Math.round((a.range[1] - a.range[0]) / a.dtick);
      o.ovL = S.ovAxes.L.slice();
      o.ovY = [L.yaxis.range[0], L.yaxis2.range[0], cells(L.yaxis), cells(L.yaxis2), L.yaxis.range[1] >= 450, L.yaxis2.range[1] >= 180];
      const y0 = JSON.stringify([L.yaxis.range, L.yaxis2.range]);
      await Plotly.relayout(d, { 'xaxis.range': [tx(S.grid.t[0] + 200), tx(S.grid.t[0] + 200.5)] }); await sleep(600);       // 휠로 크게 확대한 것과 같음
      o.zoom = [JSON.stringify([d.layout.yaxis.range, d.layout.yaxis2.range]) === y0, d.data.filter(t => t.x && t.x.length > 1).length >= 3];
      S.cfg.yZero = false; renderOverview(); await sleep(400);
      o.off = [$('#ovAlt').layout.yaxis.dtick === undefined, $('#ovAlt').layout.yaxis.autorange !== false];
      S.cfg.yZero = true;
      showTab('ts'); await sleep(500);
      const sp = $('#tsPlot')._sp.series, pa = k => (sp.find(x => x.key === k) || {}).panel, ax = k => (sp.find(x => x.key === k) || {}).ax;
      o.ts = [pa('radalt') === pa('alt_msl'), ax('radalt') === ax('alt_msl')];
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(600);
      const P = $('#evtProf').data, mk = nm => P.find(t => t.name === nm && t.yaxis === 'y');
      o.toX = ['이륙시작', '이륙', '이륙완료'].map(nm => Math.round(mk(nm).x[0]));
      o.toPlan = [P.some(t => t.yaxis === 'y' && t.mode === 'lines' && t.x.length > 50), $('#evtProf').layout.xaxis.range[0] <= mk('이륙시작').x[0], Math.abs(mk('이륙').y[0]) < 1];
      const ra = P.find(t => /^RALT/.test(t.name)), ag = P.find(t => /^AGL|− 지면/.test(t.name));
      o.toH = [!!ra && ra.yaxis === 'y2', !!ag && ag.yaxis === 'y2', /EOR \+ 216 m|높이 15 m/.test($('#evtProf')._prof.bName), P.filter(t => t.yaxis === 'y2').length === 2];
      const e = S.ev.TO[0], g = S.grid, i0 = Math.max(0, e.R - Math.round(S.cfg.winBefore / g.dt)), i1 = Math.min(g.N - 1, e.C + Math.round(S.cfg.winAfter / g.dt));
      const W = evtWind(e, i0, i1), tL = e.pts.L.t;
      const k10 = i => Math.pow(10 / Math.max(1.524, Math.max(0, g.v.radalt[i]) + 2), 1 / 7);     // 기체 값 10 m 보정 (센서 지상 높이 2 m)
      o.windTO = [Math.round(W.hd), +windAt(W, tL, 'meas', 0).toFixed(1), +windAt(W, tL, 'meas', 1).toFixed(1), +(windAt(W, tL, 'est', 0) / k10(e.L)).toFixed(1), +windAt(W, tL, 'est', 1).toFixed(1), +(windAt(W, tL, 'tg') / k10(e.L)).toFixed(1)];
      const A = acWind(e); o.acTO = [A.crossSrc, +A.cross.mean.toFixed(2), +A.cross.gust.toFixed(2), A.W.ok, $('#evtWind').layout.shapes.some(s => s.type === 'rect' && s.yref === 'paper'), /AFM 표기/.test($('#evtWindTbl').textContent), /Gust included/.test($('#evtWindTbl').textContent)];
      o.windTbl = [$$('#evtWindTable tr').length, $('#evtWind').data.filter(d => !d._scaled).length, /풍속·풍향 열/.test($('#evtWindTbl').textContent)];
      $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(600);
      const Q = $('#evtProf').data;
      { const q = Q.find(t => /^RALT/.test(t.name)); o.ld = [Math.round(Q.find(t => t.name === '접지' && t.yaxis === 'y').x[0]), Q.some(t => /활공각/.test(t.name)), Q.filter(t => t.yaxis === 'y2').length === 2, q.x[0] >= -216 && q.x[0] < -211, Q.find(t => t.name === '접지' && t.yaxis === 'y').x[0] < Q.find(t => t.name === '착륙활주 끝' && t.yaxis === 'y').x[0]]; }
      const e2 = S.ev.LD[0], W2 = evtWind(e2, e2.A - 750, e2.E + 750);
      o.windLD = [+windAt(W2, e2.pts.D.t, 'meas', 1).toFixed(1), +(windAt(W2, e2.pts.D.t, 'tg') / k10(e2.D)).toFixed(1)];
      const A2 = acWind(e2); o.acLD = [A2.W.aName, A2.W.b === (e2.stop ? e2.stop.i : e2.E), +A2.cross.mean.toFixed(2), A2.ta < e2.pts.D.t, A2.tb >= e2.pts.E.t];
      return o; }, [csv, RUNWAYS]);
    is('레이더 고도 열 이름 RALT_altitude · 풍속 · 풍향 자동 판단', r.map, ['w.csv: RALT_altitude', true, true]);
    is('개요 왼쪽 축에 레이더 고도 함께', r.ovL.includes('radalt'), true);
    is('개요 고도·속도 세로축: 둘 다 0 부터, 칸 수 같음, 최대값 포함', [r.ovY[0], r.ovY[1], r.ovY[2] === r.ovY[3], r.ovY[4], r.ovY[5]], [0, 0, true, true, true]);
    is('시간축을 0.5 s 로 확대해도 세로축 그대로, 선이 그려짐', r.zoom, [true, true]);
    is('"세로축 0 부터" 끄면 자동 범위', r.off, [true, true]);
    is('시간 그래프 기본: 레이더 고도 = 고도와 같은 칸·같은 축', r.ts, [true, true]);
    is('이륙 경로: 진행 거리(시단 기준) 이륙시작 100 → 이륙 501 → 이륙완료 > 이륙 (왼쪽 → 오른쪽)', [r.toX[0], Math.abs(r.toX[1] - Math.round(X.toAlong)) <= 1, r.toX[2] > r.toX[1]], [100, true, true]);
    is('이륙 평면: 경로 선 · 가로축은 브레이크 해제(이륙시작)부터 · 중심선 편차 0', r.toPlan, [true, true, true]);
    is('높이 칸: RALT · AGL 둘만 (v0.50), 반대쪽 EOR + 216 m (활주로 없으면 15 m) 에서 끝', r.toH, [true, true, true, true]);
    is('바람(이륙): 기준 방위 0°, 측정 정풍 0·측풍 +30, 공중 추정 정풍 20·측풍 0, TAS−GS 20', [r.windTO[0] % 360, Math.abs(r.windTO[1]) < 0.5, Math.abs(r.windTO[2] - 30) < 0.5, Math.abs(r.windTO[3] - 20) < 1, Math.abs(r.windTO[4]) < 1, Math.abs(r.windTO[5] - 20) < 0.5], [0, true, true, true, true, true]);
    is('바람(이륙): 기체 값은 10 m 보정 뒤 다시 나누면 정풍 20 · TAS−GS 20 (위 줄), 측정 열은 풍속계 10 m 라 그대로', true, true);
    is('바람 표 8행(머리 + 지점 4(50 ft 포함) + AC 구간 평균 + 돌풍 + AFM 표기) · 그림 선 6개(+ 돌풍 이동평균) · 출처 표시', r.windTbl, [8, 6, true]);
    is('AC 25-7D(이륙): 측정 열 사용 · 구간 평균 측풍 +30 · 돌풍 +30(일정한 바람) · 50 ft 찾음 · 구간 띠 · AFM 표기 줄', r.acTO, ['meas', 30, 30, true, true, true, true]);
    is('AC 25-7D(착륙): 구간 = 50 ft → 시험 끝(완전 정지, 없으면 착륙활주 끝), 평균 측풍 +30, 접지 전 시작 · 활주 끝까지', r.acLD, ['50 ft', true, 30, true, true]);
    is('착륙 경로: 접지 시단 300 m · 활공각 선 없음 · 높이 칸 둘만 · 진입 EOR 216 m 앞부터 · 접지 → 활주끝 왼쪽 → 오른쪽', r.ld, [300, false, true, true, true]);
    is('바람(착륙): 측풍 +30, TAS−GS 정풍 20', [Math.abs(r.windLD[0] - 30) < 0.5, Math.abs(r.windLD[1] - 20) < 0.5], [true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '44 경로 그림 글씨 없음 · 개요 고도-속도 = 체계모드만 · 모든 그래프 왼쪽/오른쪽 세로축 바로 넣기 · 체계모드 순서표 · 식별성(축 제목 색·상태 눈금 고르게·이벤트 이름 겹침)';
  {
    const base = makeFlight({ extra: true }), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
    const csv = 'SYS_MODE,' + base.head + '\n' + base.rows.map(([t, r], j) => (j % 25 === 0 ? sysAt(t) : '') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 's.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = {}, pick = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      const noText = id => $(id).data.filter(t => /text/.test(t.mode || '')).length;
      showTab('ov'); await sleep(500);
      const A = $('#ovAlt').layout;
      o.ov = [A.shapes.filter(x => x.type === 'rect' && x.opacity === 0.11).length, A.shapes.filter(x => x.type === 'rect' && x.opacity === 0.15).length,
        A.annotations.filter(a => a.textangle === -90).length, A.shapes.filter(x => x.type === 'line' && x.line && x.line.dash === 'dot').length > 0];
      o.ovChip = /inset/.test($('#ovAxEd .chip').style.boxShadow);
      // 체계모드 순서표
      o.seq = $$('#ovSys .seqT tr').slice(1).map(tr => tr.cells[1].textContent.trim());
      o.pre = $$('#ovSys tr.seq-pre').length; o.bar = $$('#ovSys .seqbar span').length; o.det = !!$('#ovSys details');
      o.el = $$('#ovSys tr.seqev').map(tr => tr.cells[tr.cells.length - 1].textContent);
      o.rep = (() => { const H = sysModeHtml(1000, false); return [/비행 시작/.test(H.seg), /seqbar/.test(H.seg)]; })();
      o.path = [noText('#ovMap')];
      showTab('trk'); await sleep(900); o.path.push(noText('#trkPlot'));
      // 고도 프로필: 오른쪽 세로축에 EAS
      pick($('#prAxEd [data-add="0|R"]'), 'eas'); await sleep(900);
      o.prof = [!!$('#trkProf').layout.yaxis2, $('#trkProf').data.some(t => /오른쪽 축/.test(t.name || '') && t.yaxis === 'y2'), JSON.parse(LS.getItem('fta.prAxes')).R];
      showTab('evt'); await sleep(900); o.path.push(noText('#evtTrk'));
      { const dv = document.createElement('div'); dv.style.width = '900px'; document.body.appendChild(dv); const t = S.ev.TO[0].pts.L.t;
        stackPlot(dv, [Object.assign(sigSeries('gs', 'raw', null), { panel: 1, axis: 'L1' })], { events: [{ t, label: 'A', color: '#000' }, { t: t + 0.5, label: 'B', color: '#000' }, { t: t + 200, label: 'C', color: '#000' }] });
        await sleep(400); o.stag = dv.layout.annotations.filter(a => a.textangle === -90).map(a => a.y); Plotly.purge(dv); document.body.removeChild(dv); }
      pick($('#evtAxEd [data-add="0|R"]'), 'hdg'); await sleep(900);
      o.evt = [S.evtLay && S.evtLay.hdg, JSON.parse(LS.getItem('fta.evtLay') || '{}').hdg, $('#evtTs').data.some(t => t.meta && t.meta.key === 'hdg')];
      $('#evtAxEd [data-rm$="|brake"]').click(); await sleep(900); o.evtRm = [S.evtLay.brake === undefined, $('#evtTs').data.some(t => t.meta && t.meta.key === 'brake')];
      // 시간 그래프: 칸 1 오른쪽에 기수방위(단위 다름 → 우2), 왼쪽에 브레이크(단위 다름 → 좌2), × 로 빼기, 새 칸
      showTab('ts'); await sleep(700);
      o.tsRows = $$('#tsAxEd .axrow').length;
      pick($('#tsAxEd [data-add="0|R"]'), 'hdg'); await sleep(700);
      o.addR = [S.tsSel.includes('hdg'), panelOf('hdg') === panelOf('alt_msl'), axisOf('hdg'), $('#tsPlot').data.some(t => t.meta && t.meta.key === 'hdg'), $('[data-ts="hdg"]').checked];
      pick($('#tsAxEd [data-add="0|R"]'), 'tas'); await sleep(700); o.same = axisOf('tas');       // km/h = EAS 와 같은 눈금
      pick($('#tsAxEd [data-add="0|L"]'), 'brake'); await sleep(700); o.addL = [axisOf('brake'), panelOf('brake') === panelOf('alt_msl')];
      $('#tsAxEd [data-rm$="|hdg"]').click(); await sleep(700);
      o.rm = [S.tsSel.includes('hdg'), $('#tsPlot').data.some(t => t.meta && t.meta.key === 'hdg'), $('[data-ts="hdg"]').checked];
      const free = Object.keys(S.sig).find(k => !S.tsSel.includes(k)), pmax = Math.max(...S.tsSel.map(panelOf));
      pick($('#tsAxEd [data-addrow]'), free); await sleep(700);
      o.row = [$$('#tsAxEd .axrow').length - o.tsRows, panelOf(free) === pmax + 1, axisOf(free)];
      const L = $('#tsPlot').layout, axes = Object.keys(L).filter(k => /^yaxis/.test(k)).map(k => L[k]);
      const sy = axes.find(a => a.ticktext && a.ticktext.includes('임무'));
      o.rank = sy ? [sy.tickvals, sy.ticktext] : null;
      o.ttl = axes.some(a => /<span style="color:#/.test(a.title.text));
      o.chip = $$('#tsAxEd .chip').every(c => /inset/.test(c.style.boxShadow));
      const t0 = $('#tsPlot').data.find(t => t.meta && t.meta.key === 'sysmode'); o.hov = t0 ? [t0.y.every(v => v === null || (v >= 0 && v <= 4)), t0.text.includes('임무')] : null;
      // 프로파일로 저장된 이착륙 배치 받기 (잘못된 축은 버림)
      await applyProfile({ evtLay: { gs: [2, 'R1'], bad: [1, 'X9'], aoa: [99, 'L2'] } }); o.prf = S.evtLay;
      o.gl = figTraces([{ type: 'scattergl', x: [1], y: [1] }, { type: 'scatter' }], 9).map(t => t.type);
      return o; }, csv);
    is('경로 그림(개요·비행경로·이착륙)에 글씨 없음', r.path, [0, 0, 0]);
    is('개요 고도-속도: 조종방식 띠 0, 체계모드 띠 5, 이벤트 이름 글씨 0, 이벤트 점선 없음 (v0.28)', r.ov, [0, 5, 0, false]);
    is('개요 축 칩 = 선 색 표시', r.ovChip, true);
    is('체계모드 순서표: 수행 순서대로 + 이륙(비행 시작)·접지(비행 종료) 시각 끼움', r.seq, ['대기', '지상', '이륙', '▲ 이륙 #1 — 비행 시작', '임무', '착륙', '▼ 접지 #1 — 비행 종료']);
    is('순서표: 비행 전 흐린 행 2 · 순서 막대 5칸 · 모드별 합계는 접어 둠', [r.pre, r.bar, r.det], [2, 5, true]);
    is('순서표 비행 경과: 비행 시작 T+0, 비행 종료 T+00:05:20', r.el, ['T+00:00:00', 'T+00:05:20']);
    is('보고서 순서표 (막대 없이)', r.rep, [true, false]);
    is('고도 프로필 오른쪽 세로축에 EAS 바로 그림 · 저장', r.prof, [true, true, ['eas']]);
    is('이벤트 이름: 가까우면 단을 내림, 멀면 맨 위', r.stag, [1, 0.8, 1]);
    is('이착륙 시간 그래프: 칸 1 오른쪽에 기수방위 넣기 → 바로 그림 · 저장', r.evt, [[1, 'R1'], [1, 'R1'], true]);
    is('이착륙 시간 그래프: × 로 브레이크 빼기', r.evtRm, [true, false]);
    is('시간 그래프 편집기: 칸마다 한 줄', r.tsRows >= 3, true);
    is('칸 1 오른쪽에 기수방위(°) → 같은 칸 우2 · 바로 그림 · 신호 목록 체크', r.addR, [true, true, 'R2', true, true]);
    is('단위가 같으면 같은 눈금 (TAS → EAS 의 우1)', r.same, 'R1');
    is('칸 1 왼쪽에 브레이크(단위 다름) → 다른 칸에서 옮겨 와 좌2', r.addL, ['L2', true]);
    is('× 로 빼면 그림·목록에서 빠짐', r.rm, [false, false, false]);
    is('＋ 새 칸 → 맨 아래 새 칸 왼쪽', r.row, [1, true, 'L1']);
    is('체계모드 눈금 = 순번 0~4 (값 000·001·010·011·100 이어도 고르게)', r.rank, [[0, 1, 2, 3, 4], ['대기', '지상', '이륙', '임무', '착륙']]);
    is('체계모드 선 = 순번 · 마우스 올리면 이름', r.hov, [true, true]);
    is('한 축에 여럿이면 축 제목 이름마다 선 색', r.ttl, true);
    is('칩마다 선 색 표시', r.chip, true);
    is('프로파일의 이착륙 배치 받기 (잘못된 축 버림, 칸 1~16)', r.prf, { gs: [2, 'R1'], aoa: [16, 'L2'] });
    is('내보내는 그림은 WebGL 없이 (scattergl → scatter, v0.27.1)', r.gl, ['scatter', 'scatter']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '45 휠 확대 때 선이 사라지던 문제(WebGL 판 부족) · 개요 이착륙 지점·점선 없음 · ADS 1/2 대기속도·받음각 · RALT 이름';
  {
    // 사용자 자료 꼴: ADS 2 가 먼저 나와도 ADS 1 을 기본으로, 레이더 고도 RALT_alitu
    const base = makeFlight();
    const H = base.head.split(','), ie = H.indexOf('EAS_KMH'), ir = H.indexOf('RAD_ALT');
    H[ie] = 'ADS 1 Airspeed'; H[ir] = 'RALT_alitu';
    const head = 'ADS 2 Airspeed,ADS 2_AOA,ADS 1_AOA,' + H.join(',');
    const csv = head + '\n' + base.rows.map(([, r]) => { const c = r.split(','); const e = c[ie]; return [e === '' ? '' : (+e + 3).toFixed(2), e === '' ? '' : '3.5', e === '' ? '' : '3.0', ...c].join(','); }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'ads.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = { map: ['eas', 'aoa', 'radalt'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null) };
      showTab('ov'); await sleep(500);
      o.ovMap = $('#ovMap').data.filter(t => /markers/.test(t.mode || '') && t.name !== '커서').length;
      const A = $('#ovAlt').layout; o.ovLines = A.shapes.filter(x => x.type === 'line' && x.line && x.line.dash === 'dot').length;
      o.ovEas = $('#ovAlt').data.some(t => t.meta && t.meta.key === 'eas' && t.y.some(v => v > 100));
      // 휠 확대·축소를 거듭해도 2D 그림은 WebGL 없이 (판 16개 넘으면 오래된 판의 선이 사라졌음)
      const tabs = ['ov', 'ts', 'trk', 'xy', 'evt'];
      for (let k = 0; k < 3; k++) for (const t of tabs) { showTab(t); await sleep(250); }
      const zoom = async id => { const d = $(id), x = d._fullLayout.xaxis.range.slice(), m = (x[0] + x[1]) / 2;
        for (let i = 0; i < 12; i++) { const w = (x[1] - x[0]) * (i % 2 ? 0.8 : 0.3); await Plotly.relayout(d, { 'xaxis.range[0]': m - w / 2, 'xaxis.range[1]': m + w / 2 }); await sleep(60); } };
      showTab('ov'); await sleep(300); await zoom('#ovAlt');
      const plots = $$('.js-plotly-plot').filter(d => d.id !== 'trk3d');
      o.gl = plots.map(d => (d.data || []).filter(t => /gl$/.test(t.type || '')).length).reduce((a, b) => a + b, 0);
      o.glCanvas = $$('.js-plotly-plot').filter(d => d.id !== 'trk3d').reduce((n, d) => n + d.querySelectorAll('canvas.gl-canvas').length, 0);
      o.lines = $('#ovAlt').data.filter(t => t.meta && t.y && t.y.some(v => v !== null && isFinite(v))).length;
      o.path = $('#ovMap').data.filter(t => t.mode === 'lines' && t.x.length > 50).length > 0;
      return o; }, csv);
    is('ADS 1 Airspeed = 대기속도, ADS 1_AOA = 받음각 (ADS 2 가 앞에 있어도 1번 계통), RALT_alitu = 레이더 고도', r.map, ['ADS 1 Airspeed', 'ADS 1_AOA', 'RALT_alitu']);
    is('개요 지도에 이착륙 지점 표시 없음 · 고도-속도에 이벤트 점선 없음', [r.ovMap, r.ovLines], [0, 0]);
    is('개요 고도-속도 오른쪽 축에 대기속도 선', r.ovEas, true);
    is('탭 여러 번 오가고 휠 확대 12번 뒤에도 2D 그림 WebGL 0 (선 · 그림판)', [r.gl, r.glCanvas], [0, 0]);
    is('확대 뒤에도 고도-속도 선이 그려져 있음 · 개요 경로 선 있음', [r.lines >= 3, r.path], [true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '46 그리기 안전장치: 겹친 요청 합치기 · 빠진 선 다시 그림 · 그리기 오류 뒤 탭 복구(반복 제한) · ↻ 다시 그리기 · 휠 모아 그리기 · 3D 비우기';
  {
    const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'g.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = {}, D = () => Object.assign({}, DIAG), drawn = d => d.querySelectorAll('.scatterlayer .trace path.js-line').length;
      showTab('ov'); await sleep(600); const div = $('#ovAlt');
      // ① 한 그림에 그리기 요청 6번을 한꺼번에 → 마지막 것으로 그려지고 중간 요청은 합쳐짐
      { const tmp = document.createElement('div'); tmp.style.width = '600px'; document.body.appendChild(tmp); const m0 = DIAG.merged;
        for (let i = 1; i <= 6; i++) drawPlot(tmp, [{ type: 'scatter', mode: 'lines', x: [0, 1, 2], y: [i, i + 1, i] }], { title: { text: 'T' + i } });
        await sleep(500); o.merge = [tmp.layout.title.text, DIAG.merged - m0 >= 3, tmp.data[0].y[0]]; Plotly.purge(tmp); document.body.removeChild(tmp); }
      // ② 선이 그려지지 않은 상태(경로 비움)를 만들고 감시 → 다시 그려 선 복구
      { const r0 = DIAG.retried; for (const e of div.querySelectorAll('.scatterlayer .trace path.js-line')) e.setAttribute('d', '');
        o.miss0 = linesMissing(div) > 0; watchDraw(div); await sleep(600); o.watch = [DIAG.retried - r0 >= 1, linesMissing(div) <= 0]; }
      // ②-1 한 자리에 모인 선(정지 구간, 길이 0)은 '빠진 선'으로 보지 않음 (v0.29 장시간 시험에서 찾은 오탐)
      { const tmp = document.createElement('div'); tmp.style.width = '600px'; document.body.appendChild(tmp);
        await Plotly.newPlot(tmp, [{ type: 'scatter', mode: 'lines', x: [0, 0, 0], y: [150, 150, 150] }], { xaxis: { range: [0, 0.16] }, yaxis: { range: [0, 160] } });
        o.still = linesMissing(tmp); Plotly.purge(tmp); document.body.removeChild(tmp); }
      // ③ 그리기 오류 → 그 그림 비우고 탭을 다시 그려 복구, 오류 기록
      { const b0 = DIAG.rebuilt; rebuildAt = [];
        await plotOp(div, 'fig', () => { throw new Error('시험용 그리기 오류'); }); await sleep(900);
        o.fail = [DIAG.rebuilt - b0, DIAG.errors.some(e => /시험용 그리기 오류/.test(e)), !!$('#ovAlt').data, linesMissing($('#ovAlt')) <= 0 && drawn($('#ovAlt')) > 0]; }
      // ④ 오류가 계속 나도 10 초에 3 번만 복구 (끝없이 다시 그리지 않음)
      { const b0 = DIAG.rebuilt; rebuildAt = [];
        for (let i = 0; i < 5; i++) { await plotOp($('#ovMap'), 'fig', () => { throw new Error('반복 오류'); }); await sleep(30); }
        await sleep(900); o.guard = DIAG.rebuilt - b0; rebuildAt = []; showTab('ov'); await sleep(600); }
      // ⑤ 도구줄 ↻ 다시 그리기
      { const old = $('#ovAlt')._fullLayout; $('#ovAlt')._tb.querySelector('[data-redraw]').click(); await sleep(900);
        o.redraw = [$('#ovAlt')._fullLayout !== old, drawn($('#ovAlt')) > 0, linesMissing($('#ovAlt')) <= 0]; }
      // ⑥ 휠을 빠르게 10 번 (기다리지 않고) → 마지막 범위로 그려지고 선 있음
      { const d = $('#ovAlt'), ax = d._fullLayout.xaxis, x = ax.range.map(ax.r2l), m = (x[0] + x[1]) / 2; let last;
        for (let i = 0; i < 10; i++) { const w = (x[1] - x[0]) * (0.9 - i * 0.07); last = [m - w / 2, m + w / 2]; Plotly.relayout(d, { 'xaxis.range[0]': ax.l2r(last[0]), 'xaxis.range[1]': ax.l2r(last[1]) }); }
        await sleep(1200); const A2 = d._fullLayout.xaxis, g = A2.range.map(A2.r2l); o.wheel = [Math.abs(g[0] - last[0]) < 2 && Math.abs(g[1] - last[1]) < 2, drawn(d) > 0, linesMissing(d) <= 0, !d._sp.busy]; }
      // ⑦ 3D(WebGL) 는 비행경로 탭을 떠나면 비움
      showTab('trk'); await sleep(1500); o.t3 = [!!$('#trk3d').data]; showTab('ov'); await sleep(300); o.t3.push(!$('#trk3d').data, $('#trk3d').querySelectorAll('canvas').length);
      // ⑧ 정보 탭에 그리기 상태
      showTab('info'); await sleep(200); o.info = /그리기 상태: 그리기 [\d,]+번/.test($('#drawDiag').textContent) && /반복 오류/.test($('#drawDiag').textContent);
      return o; }, csv);
    is('그리기 요청 6번 한꺼번에 → 마지막 그림(T6) · 중간 요청 합침', r.merge, ['T6', true, 6]);
    is('선이 빠진 상태를 감시가 찾아 다시 그림 → 선 복구', [r.miss0, ...r.watch], [true, true, true]);
    is('한 자리에 모인 선(정지 구간)은 빠진 선 아님', r.still, 0);
    is('그리기 오류 → 탭 1번 다시 그려 복구 · 오류 기록 · 선 있음', r.fail, [1, true, true, true]);
    is('오류가 5번 계속돼도 복구는 3번까지 (끝없이 다시 그리지 않음)', r.guard, 3);
    is('↻ 다시 그리기: 새로 그림 · 선 있음', r.redraw, [true, true, true]);
    is('휠 10번 빠르게 → 마지막 범위 · 선 있음 · 그리는 중 표시 남지 않음', r.wheel, [true, true, true, true]);
    is('3D 경로: 비행경로 탭에서 그리고, 떠나면 비움(WebGL 그림판 반납)', r.t3, [true, true, 0]);
    is('정보 탭에 그리기 상태·최근 오류 표시', r.info, true);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '47 한 바퀴 도는 신호(기수 방위)의 0°/360° 넘나듦은 튐 아님 · 진짜 튐은 그대로 찾음';
  {
    const base = makeFlight({ extra: true }), H = base.head.split(','), ih = H.indexOf('HDG_DEG');
    let j = 0; const rows = base.rows.map(([t, r]) => { const c = r.split(','); if (c[ih] !== '') { j++; c[ih] = j === 500 ? '90.0' : (j % 2 ? '359.9' : '0.1'); } return c.join(','); });
    const csv = base.head + '\n' + rows.join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'h.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const q = S.quality.rows.find(x => x.item === '신호' && x.sig === S.sig.hdg.label); return q.note; }, csv);
    is('359.9° ↔ 0.1° 를 오가는 기수 방위: 튐 1개(가운데 90° 한 점만)', (r.match(/튐 (\d+)개/) || [])[1], '1');
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '51 v0.31 화면: 타임라인 위 · 커서 값 줄 · 시간 그래프 시간 구간·조종방식 구간 · 교차 그래프 Z축(3D) · 탭 갔다 오면 다시 그림 · 모드 분석 탭 없음';
  {
    const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = {}, g = S.grid;
      // ① 타임라인이 탭 내용(main) 위, 커서 값 줄이 타임라인 바로 아래
      const tl = $('#timeline'), mn = document.querySelector('main');
      o.tl = [!!(tl.compareDocumentPosition(mn) & Node.DOCUMENT_POSITION_FOLLOWING), $('#tlNow').parentNode === tl || tl.contains($('#tlNow'))];
      // v0.56 배치: 알림은 작업 순서 옆 한 줄(누르면 펼침) · 자료/ICD/품질 탭은 타임라인 숨김 · 시간 그래프 편집 · 시험 정보는 접는 칸
      { const vis = () => getComputedStyle($('#timeline')).display !== 'none', m = $('#msg');
        showTab('map'); await sleep(100); const a = vis(); showTab('info'); await sleep(100); const b = vis(); showTab('ts'); await sleep(300); const c = vis();
        const one = getComputedStyle(m).whiteSpace; m.click(); const two = getComputedStyle(m).whiteSpace; m.click();
        o.ui = [$('#msg').parentNode.classList.contains('flowbar'), a, b, c, one, two, $('#tsAxBox').contains($('#tsAxEd')), $('#tiBox').contains($('#testInfo')), /칸 · 신호 \d+개/.test($('#tsAxSum').textContent)]; }
      showTab('ts'); await sleep(500); setCursorTime(g.t[0] + 200); await sleep(200); o.now = [/시각/.test($('#tlNow').textContent) && !/마우스/.test($('#tlNow').textContent), /조종방식/.test($('#tlNow').textContent)];
      // ② 시간 구간: 경과 초 / +시:분:초 / 시각
      $('#tsT0').value = '100'; $('#tsT1').value = '+00:02:30'; $('#tsRangeGo').click(); await sleep(500);
      o.r1 = S.view && S.view.map(t => +(t - S.t0).toFixed(2));
      $('#tsT0').value = fmtT(S.t0 + 300); $('#tsT1').value = fmtT(S.t0 + 310); $('#tsRangeGo').click(); await sleep(500);
      o.r2 = S.view && S.view.map(t => +(t - S.t0).toFixed(2));
      o.xr = $('#tsPlot')._fullLayout.xaxis.range.map(fromTx).map(t => +(t - S.t0).toFixed(1));
      $('#tsT0').value = 'abc'; $('#tsRangeGo').click(); o.bad = /읽지 못했습니다/.test($('#tsRangeMsg').textContent);
      // ③ 조종방식 구간: 방식 4 (300~400 s) 전체 · 구간 하나 · 필터
      $('#tsSeg').value = 'm:4'; $('#tsSeg').dispatchEvent(new Event('change', { bubbles: true })); await sleep(500);
      o.m4 = [S.view.map(t => Math.round(t - S.t0)), S.tsModeSel.slice(), $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm)];
      const k3 = S.modes.segs.findIndex(sg => sg.val === 3);
      $('#tsSeg').value = 's:' + k3; $('#tsSeg').dispatchEvent(new Event('change', { bubbles: true })); await sleep(500);
      o.s3 = [Math.round(S.view[0] - S.t0) <= 80, Math.round(S.view[1] - S.t0) >= 300, S.tsModeSel.join()];
      $('#tsRangeAll').click(); await sleep(500);
      o.all = [S.view, S.tsModeSel.length === S.modes.values.length, $('#tsT0').value === fmtT(g.t[0])];
      // ④ 교차 그래프 Z축: 3D → 탭 떠나면 비움 → 돌아오면 다시 → 없음이면 2D
      showTab('xy'); await sleep(400);
      $('#xyZ').value = 'gs'; $('#xyZ').dispatchEvent(new Event('change', { bubbles: true })); await sleep(800);
      const d = $('#xyPlot'); o.z = [d._is3d, d.data[0].type, d.data.every(t => t.z && t.z.length === t.x.length), d._fullLayout.scene.zaxis.title.text.includes(S.sig.gs.label)];
      showTab('ts'); await sleep(300); o.zLeave = !!d.data;
      showTab('xy'); await sleep(800); o.zBack = [d._is3d, !!d.data && d.data.length > 0];
      $('#xyZ').value = ''; $('#xyZ').dispatchEvent(new Event('change', { bubbles: true })); await sleep(600);
      o.z2 = [d._is3d, d.data[0].type, !!d.querySelector('.main-svg')];
      // ⑤ 이착륙 탭: 그림을 지워 놓고 다른 탭 갔다 오면 다시 그림 (checkTab)
      showTab('evt'); await sleep(600); const w = $('#evtWind'); Plotly.purge(w);
      showTab('ts'); await sleep(200); showTab('evt'); await sleep(1500);
      o.evt = [!!w.querySelector('.main-svg'), !!w.data && w.data.length > 0];
      // ⑥ 모드 분석 탭 없음, 조종방식 이름표는 품질·분석 정보 탭에
      o.noMode = [!!$('#tab-mode'), !!$('#tabs [data-tab=mode]')];
      showTab('info'); await sleep(500); o.info = [$$('#modeTable [data-mname]').length, $$('#mtTable tr').length > 1, !!$('#modeGantt').data];
      return o; }, csv);
    is('타임라인 = 탭 위, 커서 값 줄은 타임라인 안', r.tl, [true, true]);
    is('커서 값 줄: 시각·조종방식', r.now, [true, true]);
    is('v0.56 배치: 알림 = 작업 순서 옆 한 줄(누르면 펼침) · 타임라인 숨김(자료 · 품질 탭) · 편집 칸 · 시험 정보 접힘', r.ui, [true, false, false, true, 'nowrap', 'normal', true, true, true]);
    is('시간 구간: 100 s ~ +00:02:30 → 100 ~ 150 s', r.r1, [100, 150]);
    is('시간 구간: 시각 꼴 300 ~ 310 s, 그래프 가로축도 그 구간', [r.r2, r.xr], [[300, 310], [300, 310]]);
    is('못 읽는 시간은 알림', r.bad, true);
    is('조종방식 4 모든 구간 → 300~400 s(±여유) · 필터 = 4 만', [Math.abs(r.m4[0][0] - 298) <= 2, Math.abs(r.m4[0][1] - 402) <= 2, r.m4[1], r.m4[2]], [true, true, [4], [4]]);
    is('구간 하나(방식 3: 80~300 s) → 그 구간 · 필터 = 3', r.s3, [true, true, '3']);
    is('전체 → 구간 풀림 · 필터 모두 · 입력 칸 = 처음', r.all, [null, true, true]);
    is('Z축 고르면 3D (scatter3d, z 값, z 축 이름)', r.z, [true, 'scatter3d', true, true]);
    is('3D 는 탭 떠나면 비우고 돌아오면 다시 그림', [r.zLeave, r.zBack], [false, [true, true]]);
    is('Z 없음 → 2D 로 돌아옴', r.z2, [false, 'scatter', true]);
    is('이착륙 바람 그림을 지워도 탭 갔다 오면 다시 그림', r.evt, [true, true]);
    is('모드 분석 탭 없음', r.noMode, [false, false]);
    is('품질·분석 정보 탭: 조종방식 이름표·시각표·시간 그림', [r.info[0] > 0, r.info[1], r.info[2]], [true, true, true]);
    // ICD 파일을 읽는 중에 또 넣으면 끝난 뒤 이어서 읽음 (예전엔 두 번째 파일을 말없이 무시 — CI E2E 에서 발견, v0.31.1)
    const XD = path.join(FIX, 'excel'), icdF = ['icd_tables.xlsx', 'icd_tables.xls'].map(n => b64(path.join(XD, n)));
    const q = await pg.evaluate(async F => { const mk = ([n, b]) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n);
      const p1 = icdOpen([mk(F[0])]), p2 = icdOpen([mk(F[1])]); await Promise.all([p1, p2]);
      return [ICD.dict && ICD.dict.list.length, ICD.dict && ICD.dict.files[0].name, ICD.busy]; }, icdF);
    is('ICD 를 읽는 중에 다른 파일을 넣으면 이어서 읽음 (나중 파일이 사전)', q, [3012, 'icd_tables.xls', false]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '49 앱 잠금 · 저장 정보 암호화 (v0.30): 처음 암호 설정 · 평문 옮기고 지움 · IndexedDB 봉함 · 틀린 암호 · 잠가도 자료 유지 · 암호 변경 · 파일 암호';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  {
    const ctx = await browser.rawNewContext(); let pg = await ctx.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.accept());
    await pg.addInitScript(() => { if (!localStorage.getItem('ftalock.vault') && !sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); localStorage.setItem('fta.cfg', JSON.stringify({ tileUrl: 'https://tiles.example/SECRET-AREA/{z}/{x}/{y}.png' })); localStorage.setItem('fta.theme', JSON.stringify('dark')); } });
    await pg.goto(URL);
    const rawIdb = () => pg.evaluate(() => new Promise(res => { const q = indexedDB.open('fta', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('history'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }));
    await pg.evaluate(() => new Promise(res => { const q = indexedDB.open('fta', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const tr = q.result.transaction('kv', 'readwrite'); tr.objectStore('kv').put([{ id: 'h1', name: 'SECRET-FLIGHT', takeoffs: [], landings: [] }], 'history'); tr.oncomplete = () => { q.result.close(); res(); }; }; }));
    is('처음 열면 암호 설정 화면 · 앱은 아직 시작 안 함', [await pg.isVisible('#lock #p2'), await pg.evaluate(() => VAULT.isUnlocked())], [true, false]);
    await pg.fill('#p1', 'abcdefgh'); await pg.fill('#p2', 'abcdefgh'); await pg.click('#lb');
    const weak = await pg.textContent('#le');
    await pg.fill('#p1', 'password1234'); await pg.fill('#p2', 'password1234'); await pg.click('#lb');
    const weak2 = await pg.textContent('#le');
    is('짧은 암호 · 흔한 암호 거절', [/10자/.test(weak), /단순/.test(weak2)], [true, true]);
    const PW1 = 'Rk8#vT2!mQ9z';
    await pg.fill('#p1', PW1); await pg.fill('#p2', PW1 + 'x'); await pg.click('#lb');
    is('확인 암호가 다르면 거절', await pg.textContent('#le'), '두 암호가 다릅니다.');
    await pg.fill('#p2', PW1); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked()); await sleep(600);
    const st = await pg.evaluate(() => ({ keys: Object.keys(localStorage).sort(), plain: JSON.stringify(localStorage).includes('SECRET'), tile: S.cfg.tileUrl, hist: TOOL.hist.map(h => h.name), v: JSON.parse(localStorage.getItem('ftalock.vault')) }));
    const idb1 = await rawIdb();
    is('평문 설정은 금고로 옮기고 지움 · 화면 밝기만 평문', [st.keys, st.plain, st.tile.includes('SECRET-AREA')], [['fta.theme', 'ftalock.vault'], false, true]);
    is('금고 형식: AES-GCM · PBKDF2 600,000회 · 솔트 16바이트', [st.v.v, st.v.iter, atob(st.v.salt).length, atob(st.v.iv).length], [1, 600000, 16, 12]);
    is('IndexedDB 의 이전 평문(비행 이력)은 읽은 뒤 봉해 다시 저장', [st.hist, !!(idb1 && idb1.ftaSealed), JSON.stringify(idb1).includes('SECRET')], [['SECRET-FLIGHT'], true, false]);
    await pg.evaluate(() => document.getElementById('btnSample').click()); await sleep(1500);
    await pg.click('#btnLock');
    is('잠그면 잠금 화면 · 뒤 화면 조작 막음 · 연 자료 유지', [await pg.isVisible('#lock #p1'), await pg.evaluate(() => document.querySelector('main').closest('[inert]') !== null), await pg.evaluate(() => S.files.length)], [true, true, 2]);
    for (let i = 0; i < 3; i++) { await pg.fill('#p1', 'Wrong-pass-' + i); await pg.click('#lb'); await pg.waitForFunction(() => document.getElementById('lb').textContent === '잠금 해제'); }
    const fail = await pg.evaluate(() => JSON.parse(localStorage.getItem('ftalock.fail')));
    is('틀린 암호 3번 → 잠금 유지 · 5초 기다림', [fail.n, fail.until > Date.now(), await pg.isDisabled('#lb'), await pg.evaluate(() => VAULT.isUnlocked())], [3, true, true, false]);
    await pg.evaluate(() => localStorage.setItem('ftalock.fail', JSON.stringify({ n: 3, until: 0 }))); await sleep(1100);
    await pg.fill('#p1', PW1); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked());
    is('맞는 암호로 풀면 자료 그대로 · 틀린 횟수 지움', [await pg.evaluate(() => S.files.length), await pg.evaluate(() => localStorage.getItem('ftalock.fail'))], [2, null]);
    const PW2 = 'Zt5$wP1@nL7c';
    const chg = pg.evaluate(() => VAULT.changePassword());
    await pg.waitForSelector('#vdlg'); await pg.fill('#vo', 'not-the-old-one'); await pg.fill('#v1', PW2); await pg.fill('#v2', PW2); await pg.click('#vk');
    is('지금 암호가 틀리면 바꾸지 않음', await chg, false);
    const chg2 = pg.evaluate(() => VAULT.changePassword());
    await pg.waitForSelector('#vdlg'); await pg.fill('#vo', PW1); await pg.fill('#v1', PW2); await pg.fill('#v2', PW2); await pg.click('#vk');
    is('암호 바꾸기 성공 · 솔트 새로', [await chg2, await pg.evaluate(s => JSON.parse(localStorage.getItem('ftalock.vault')).salt !== s, st.v.salt)], [true, true]);
    await pg.click('#btnLock'); await pg.fill('#p1', PW1); await pg.click('#lb'); await pg.waitForFunction(() => document.getElementById('lb').textContent === '잠금 해제');
    const oldNo = await pg.evaluate(() => VAULT.isUnlocked());
    await pg.evaluate(() => localStorage.removeItem('ftalock.fail')); await pg.fill('#p1', PW2); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked());
    const kept = await pg.evaluate(async ([p1, p2]) => { const v = JSON.parse(localStorage.getItem('ftalock.vault')); let oldOk = true; try { await VAULT.decryptFile(v, p1); } catch (e) { oldOk = false; }
      const d = JSON.parse(await VAULT.decryptFile(v, p2)), h = await new Promise(res => { const q = indexedDB.open('fta', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('history'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; });
      return [oldOk, d['fta.cfg'].includes('SECRET-AREA'), !!h.ftaSealed, (await VAULT.unseal(h))[0].name]; }, [PW1, PW2]);
    is('옛 암호 거절 · 저장된 금고는 새 암호로 풀림 · 비행 이력(IndexedDB)도 새 키로 다시 봉함', [oldNo, ...kept], [false, false, true, true, 'SECRET-FLIGHT']);
    await pg.evaluate(() => localStorage.removeItem('ftalock.vault')); await pg.reload(); await pg.waitForSelector('#lock #lb');
    const lbTxt = await pg.textContent('#lb'); await pg.fill('#p1', PW2); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked()); await sleep(300);
    is('localStorage 의 금고가 안 보여도 IndexedDB 사본으로 잠금 해제 (처음 설정으로 덮어쓰지 않음)', [lbTxt, await pg.evaluate(() => S.cfg.tileUrl.includes('SECRET-AREA'))], ['잠금 해제', true]);
    // 파일 암호
    const fr = await pg.evaluate(async () => { const t = await VAULT.encryptFile('{"type":"flight-test-analysis-record","x":"SECRET-REC"}', 'File-pw#9876', 'record'); return { t, j: JSON.parse(t) }; });
    is('암호 건 분석 기록 파일: 내용 안 보임 · 표시 있음', [fr.t.includes('SECRET'), fr.j.type, fr.j.kind, fr.j.iter], [false, 'flight-test-analyzer-encrypted', 'record', 600000]);
    const rd = pg.evaluate(t => readMaybeEncrypted(t, '분석 기록').then(r => r && r.x), fr.t);
    await pg.waitForSelector('#vdlg'); await pg.fill('#v1', 'nope-nope-1'); await pg.click('#vk');
    await pg.waitForFunction(() => /맞지 않습니다/.test(document.querySelector('#vdlg p') ? document.querySelector('#vdlg p').textContent : '')); await pg.fill('#v1', 'File-pw#9876'); await pg.click('#vk');
    is('틀린 파일 암호 → 다시 물음 → 맞는 암호로 열림', await rd, 'SECRET-REC');
    is('암호 안 건 파일은 그대로 읽음', await pg.evaluate(() => readMaybeEncrypted('{"a":1}', 'x').then(r => r.a)), 1);
    const exp = pg.evaluate(async () => { saveLS('fta.encFiles', true); return sealExport('{"q":"SECRET-PROF"}', 'profile'); });
    await pg.waitForSelector('#vdlg'); await pg.fill('#v1', 'Prof-pw#2468x'); await pg.fill('#v2', 'Prof-pw#2468x'); await pg.click('#vk');
    const et = await exp;
    is('"내보낼 때 암호 걸기" 켜면 프로파일 파일도 암호화', [JSON.parse(et).type === 'flight-test-analyzer-encrypted', et.includes('SECRET')], [true, false]);
    is('JS 오류 없음', pe, []); await ctx.close();
    // 잊음 → 초기화 (새 창: 금고와 저장 정보가 있는 상태로 시작)
    const ctx2 = await browser.rawNewContext(), pg2 = await ctx2.newPage(); const pe2 = []; pg2.on('pageerror', e => pe2.push(e.message)); pg2.on('dialog', d => d.accept());
    await pg2.addInitScript(v => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('ftalock.vault', JSON.stringify(v)); localStorage.setItem('fta.theme', '"dark"'); localStorage.setItem('fta.cfg', '{}'); } }, JSON.parse(fr.t));
    await pg2.goto(URL); await pg2.click('#lr'); await pg2.waitForSelector('#lock #p2');
    is('암호를 잊었어요 → 두 번 확인 → 저장 정보 모두 지우고 설정 화면', await pg2.evaluate(() => Object.keys(localStorage).filter(k => k !== 'fta.theme')), []);
    is('JS 오류 없음 (초기화)', pe2, []); await ctx2.close();
  }

  cur = '52 v0.32: 시간대(한국 +9 h) 시각 축 · 내보내는 그림 글자 겹침 정리 · 보고서 쪽 배치 · CSV 저장 · 개요·이착륙 탭 배치';
  {
    const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 }, timezoneId: 'Asia/Seoul', acceptDownloads: true }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'z.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = {}, g = S.grid, t0 = g.t[0];
      // ① 시각 축: 화면 눈금 = fmtT 와 같은 시각 (지역 시간대 +9 h 로 밀리지 않음), 되돌림 일치
      o.tz = new Date(0).getTimezoneOffset();
      showTab('ts'); await sleep(700);
      const tk = () => [...$('#tsPlot').querySelectorAll('.xtick text')].map(x => x.textContent);
      for (let w = 0; w < 30 && new Set(tk()).size < 2; w++) await sleep(100);
      const ticks = tk(), lo = fmtT(t0).slice(0, 8), hi = fmtT(g.t[g.N - 1]).slice(0, 8);
      o.ticks = ticks.length > 1 && ticks.every(x => x >= lo.slice(0, 5) && x <= hi); o.tdbg = [ticks.slice(0, 3), lo, hi];
      o.rt = ['clock', 'hms'].map(m => { const k = S.cfg.timeDisp; S.cfg.timeDisp = m; const d = fromTx(tx(t0 + 123.45)) - (t0 + 123.45); S.cfg.timeDisp = k; return Math.abs(d) < 1e-6; });
      await Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx(t0 + 100), tx(t0 + 200)] }); await sleep(300);
      o.zoom = (shownRange($('#tsPlot')) || []).map(t => +(t - t0).toFixed(1));
      // ② 내보내는 그림: 쌓은 칸의 세로축 이름 → 칸 위 가로 글자, 칸끼리 안 겹침, 범례는 가로축 이름 아래
      showTab('evt'); await sleep(900);
      const L = figLayout($('#evtTs'), 1000, 650, { placeIn: REPORT_IN, keepTitle: true }).lay;
      const ys = Object.keys(L).filter(k => /^yaxis\d*$/.test(k)), titled = ys.filter(k => L[k].title && L[k].title.text);
      const doms = [...new Set(ys.filter(k => !L[k].overlaying).map(k => JSON.stringify(L[k].domain)))].map(x => JSON.parse(x)).sort((a, b) => a[0] - b[0]);
      o.stack = [titled.length, (L.annotations || []).filter(a => /\[|방식|WOW|피치/.test(a.text || '') && a.yanchor === 'bottom').length >= 3, doms.every((d, i) => !i || d[0] > doms[i - 1][1] + 0.01)];
      const P = figLayout($('#evtProf'), 1000, 640, { placeIn: REPORT_IN, keepTitle: true }), Lp = P.lay, ph = 640 - Lp.margin.t - Lp.margin.b;
      o.leg = [Lp.legend.orientation, -Lp.legend.y * ph > P.px * 2.5, Lp.margin.b > 100];
      const T = figLayout($('#evtTrk'), 640, 720, { placeIn: REPORT_IN * 0.62 }).lay; o.map = [T.xaxis.constrain, T.legend.orientation];
      // ③ 개요·이착륙 탭 배치: 짧은 카드는 두 줄로 쌓고, 긴 결과 표 옆에 프로필·바람·지도
      o.ov = [!!$('#ovEvents').closest('.stack2'), !!$('#ovModes').closest('.stack2'), !!$('#ovQuality').closest('.stack2 .col')];
      o.evt = ['#evtProf', '#evtWind', '#evtTrk'].map(id => $(id).closest('.col') && $(id).closest('.row') === $('#evtKpi').closest('.row'));
      return o; }, csv);
    is('시각 축 눈금이 fmtT 시각 범위 안 (Asia/Seoul, 9시간 밀림 없음)', [r.tz, r.ticks], [-540, true]); if (!r.ticks) console.log(r.tdbg);
    is('tx → fromTx 되돌림 일치 (시각·경과)', r.rt, [true, true]);
    is('확대한 범위(100~200 s)를 그대로 읽음', r.zoom, [100, 200]);
    is('내보내는 시간 그래프: 세로축 이름 0개 → 칸 위 가로 이름, 칸 사이 띄움', r.stack, [0, true, true]);
    is('내보내는 측면 프로필: 범례 가로 · 가로축 이름 아래 · 아래 여백 늘림', r.leg, ['h', true, true]);
    is('내보내는 위치 지도: 폭 전체(범위 넓힘) · 범례 아래', r.map, ['range', 'h']);
    is('개요 탭: 이착륙·조종방식·품질 카드를 두 줄로 쌓음', r.ov, [true, true, true]);
    is('이착륙 탭: 결과 표 옆에 측면 프로필·바람·지도', r.evt, [true, true, true]);
    // ④ 보고서: 쪽마다 강제 넘김 없음, 지도는 주요 지점 표 옆
    const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
    await rp.waitForFunction(() => document.querySelector('h1'), null, { timeout: 60000 });
    const rh = await rp.evaluate(() => [document.querySelectorAll('.row2 figure.half img').length, /page-break-before:always/.test(document.querySelector('style').textContent), document.querySelectorAll('figure img').length]);
    is('보고서: 지도는 주요 지점 표 옆 · 쪽 강제 넘김 없음 · 그림 있음', [rh[0] >= 1, rh[1], rh[2] >= 5], [true, false, true]); await rp.close();
    // ⑤ CSV 저장: 실제 내려받기, 한글 깨짐 막는 BOM, 안내 글
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.evaluate(() => download('t52_export.csv', 'a,b\n1,가', 'text/csv'))]);
    const fs2 = require('fs'), fp = await dl.path(), buf = fs2.readFileSync(fp);
    is('CSV 내보내기: 파일 이름 · UTF-8 BOM · 내용 · 안내', [dl.suggestedFilename(), buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF, buf.slice(3).toString('utf8'), await pg.evaluate(() => /저장: t52_export\.csv/.test($('#msg') ? $('#msg').textContent : document.body.innerText))], ['t52_export.csv', true, 'a,b\n1,가', true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '53 v0.33: 값 표시 화살표 자동 배치 · 시험 판정 요약(합격 기준·불확도 판정 규칙) · 시험 정보·서명란 · 보고서·발표 자료';
  {
    const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
      const o = {};
      // ① 화살표: 그림 네 모서리 지점 → 이름표가 칸 안으로
      const div = document.createElement('div'); div.style.cssText = 'width:600px;height:400px;position:fixed;left:0;top:0'; document.body.appendChild(div);
      const x = Array.from({ length: 101 }, (_, i) => i), y = x.map(v => Math.sin(v / 10) * 10);
      await Plotly.newPlot(div, [{ x, y, mode: 'lines' }], { margin: { l: 50, r: 20, t: 20, b: 40 }, xaxis: { range: [0, 100] }, yaxis: { range: [-12, 12] } });
      const xa = div._fullLayout.xaxis, ya = div._fullLayout.yaxis, T = 'TEST 12.34 kt';
      const inside = a => { const b = lblBox(div, a); return !!b && b[0] >= -1 && b[2] <= xa._length + 1 && b[1] >= -1 && b[3] <= ya._length + 1; };
      o.lbl = [[100, 11.5], [0, -11.5], [100, -11.5], [0, 11.5]].map(([px, py]) => { const a = { x: px, y: py, xref: 'x', yref: 'y', text: T, showarrow: true }; Object.assign(a, placeLabel(div, a, [])); return inside(a); });
      { const a1 = { x: 50, y: 0, xref: 'x', yref: 'y', text: 'A 1.00', showarrow: true }; Object.assign(a1, placeLabel(div, a1, []));
        const a2 = { x: 51, y: 0, xref: 'x', yref: 'y', text: 'B 2.00', showarrow: true }; Object.assign(a2, placeLabel(div, a2, [a1]));
        const b1 = lblBox(div, a1), b2 = lblBox(div, a2); o.ov = !(b1[0] < b2[2] && b2[0] < b1[2] && b1[1] < b2[3] && b2[1] < b1[3]); }
      Plotly.purge(div); document.body.removeChild(div);
      // ② 판정: 기준 없음 → 넉넉 → 빡빡 → 불확도 걸침 → 측정값만 비교
      const e = S.ev.TO[0], U = eventUnc(e).rollU, v = e.rollGS, st = () => verdictRows().find(q => q.ev === '이륙 #1' && /지상활주 거리/.test(q.item)).st;
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      o.vd = [st()]; set('accToRoll', Math.ceil(v * 2)); o.vd.push(st()); set('accToRoll', Math.floor(v / 2)); o.vd.push(st());
      const mid = +(v + U / 2).toFixed(1); set('accToRoll', mid); o.vd.push(st()); set('accRule', 'simple'); o.vd.push(st()); set('accRule', 'guard');
      o.saved = loadLS('fta.cfg', {}).accToRoll === mid;
      set('accToRoll', Math.floor(v / 2)); await sleep(200);
      o.card = [!!$('#ovVerdictCard'), /부적합/.test($('#ovVerdict').innerText), $$('#vdTable [data-vdgo]').length > 0];
      // ③ 시험 정보 저장 · 분석 기록 · 표 복사
      const ti = document.querySelector('[data-ti="no"]'); ti.value = 'FT-053'; ti.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
      o.ti = testInfo().no; const rec = analysisRecord(); o.rec = [rec.testInfo.no, rec.verdict.length > 0];
      const tsv = verdictTsv(verdictRows()); o.tsv = /부적합/.test(tsv) && tsv.split('\n').length > 3;
      // ④ 항목 누름 → 이착륙 탭 그 사건
      showTab('ov'); await sleep(300); $('#vdTable [data-vdgo^="ld"]').click(); await sleep(400);
      o.go = [curTab, $('#evtSel').value];
      showTab('ov'); return o; }, csv);
    is('화살표 자동 배치: 그림 네 모서리 지점의 이름표가 칸 안', r.lbl, [true, true, true, true]);
    is('화살표 자동 배치: 가까운 두 이름표가 겹치지 않음', r.ov, true);
    is('판정: 기준 없음 → 넉넉 → 빡빡 → 불확도 걸침(판정 보류) → 측정값만 비교(적합)', r.vd, ['na', 'ok', 'bad', 'hold', 'ok']);
    is('합격 기준은 바로 저장', r.saved, true);
    is('개요 판정 카드: 종합 부적합 · 항목 링크', r.card, [true, true, true]);
    is('시험 정보 저장 · 분석 기록에 시험 정보·판정 · 표 복사', [r.ti, r.rec, r.tsv], ['FT-053', ['FT-053', true], true]);
    is('판정 항목 누름 → 이착륙 탭 그 착륙', r.go, ['evt', 'ld:0']);
    const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
    await rp.waitForFunction(() => document.querySelector('h1'), null, { timeout: 60000 });
    const rh = await rp.evaluate(() => { const t = document.body.innerText, h2 = [...document.querySelectorAll('h2')].map(q => q.textContent);
      return [/FT-053/.test(t), !!document.querySelector('.sign'), /승인/.test(t), /부적합/.test(t), h2.findIndex(q => /판정/.test(q)) < h2.findIndex(q => /비행시간/.test(q))]; });
    is('보고서: 시험 정보 · 서명란 · 판정 요약이 앞에', rh, [true, true, true, true, true]); await rp.close();
    is('발표 자료 항목에 판정 요약', await pg.evaluate(() => DECK_ITEMS.some(([k]) => k === 'verdict')), true);
    // v0.33.1: MATLAB 연동 — 분석 기록의 공통 시간축 열 이름표 = CSV 머리줄, 지점 행 번호 = 공통 시간축 번호
    const gx = await pg.evaluate(async () => { const rec = analysisRecord(), G = rec.results.grid; let head = null; const keep = saveBlob;
      window.saveBlob = async (n, b) => { head = (await b.text()).split('\n')[0].replace(/^\uFEFF/, ''); }; exportGrid(); await sleep(300); window.saveBlob = keep;
      return [G.dt === S.grid.dt, Object.keys(G.columns).length === Object.keys(S.grid.v).length && Object.values(G.columns).every(h => head.includes(h)),
        rec.results.takeoffs[0].rollStart.i === S.ev.TO[0].R && rec.results.takeoffs[0].liftoff.i === S.ev.TO[0].L, rec.results.landings[0].touchdown.i === S.ev.LD[0].D && rec.results.landings[0].rollEnd.i === S.ev.LD[0].E]; });
    is('분석 기록: 공통 시간축 dt · 열 이름표 = CSV 머리줄 · 이륙·착륙 지점 행 번호', gx, [true, true, true, true]);
    // v0.34: MATLAB 으로 파일 없이 보내기 — FTA1 자료 꼴, 127.0.0.1 전송(가짜 MATLAB 수신기), 클립보드 글자
    {
      const http = require('http'), zlib = require('zlib');
      const parse = buf => { const hl = buf.readUInt32LE(4), H = JSON.parse(buf.subarray(8, 8 + hl).toString('utf8')), off = Math.ceil((8 + hl) / 8) * 8; return { magic: buf.subarray(0, 4).toString(), H, off, data: buf.subarray(off) }; };
      let got = null, opt = 0;
      const srv = http.createServer((q, s) => { const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Allow-Headers': 'Content-Type', 'Connection': 'close' };
        if (q.method === 'OPTIONS') { opt++; s.writeHead(204, cors); return s.end(); }
        const parts = []; q.on('data', c => parts.push(c)); q.on('end', () => { got = Buffer.concat(parts); s.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); s.end(JSON.stringify({ ok: true, takeoffs: 1, landings: 1 })); }); });
      await new Promise(res => srv.listen(0, '127.0.0.1', res));
      const port = srv.address().port;
      const m = await pg.evaluate(async port => { saveLS('fta.mlPort', port); const pl = mlPayload();
        let s = ''; for (let i = 0; i < pl.length; i += 32768) s += String.fromCharCode.apply(null, pl.subarray(i, i + 32768));
        const ok = await mlSend(), msgOk = [$('#msg').className, /파일은 만들지 않았습니다/.test($('#msg').textContent)];
        const clip = await mlClipText();
        const cols = Object.keys(S.grid.v), gs = Array.from(S.grid.v.gs.subarray(0, 5)), lat = Array.from(S.grid.v.lat.subarray(0, 3));
        return { b64: btoa(s), ok, msgOk, clip, N: S.grid.N, cols, gs, lat, t0: S.grid.t[0], ph: Array.from(S.ev.ph.subarray(0, 3)), nTO: S.ev.TO.length, btn: [$('#btnMlSend').disabled, $('#btnMlCopy').disabled] }; }, port);
      const P = parse(Buffer.from(m.b64, 'base64')), G = P.H.grid;
      const sz = G.columns.reduce((a, c) => a + G.N * (c.dtype === 'f8' ? 8 : 4), 0);
      const col = k => { let o = 0; for (const c of G.columns) { const w = c.dtype === 'f8' ? 8 : 4; if (c.key === k) return [...Array(Math.min(G.N, 5)).keys()].map(i => w === 8 ? P.data.readDoubleLE(o + i * 8) : P.data.readFloatLE(o + i * 4)); o += G.N * w; } };
      is('MATLAB 자료 꼴: FTA1 · 종류 · 행 수 · 열(시각·구간·신호 전부) · 크기 · 8바이트 맞춤 · 기록 포함', [P.magic, P.H.type, G.N === m.N, G.columns.map(c => c.key).join() === ['time_abs_s', 'phase', ...m.cols].join(), P.data.length === sz, P.off % 8, P.H.record.type, P.H.record.results.takeoffs.length === m.nTO],
        ['FTA1', 'fta-matlab', true, true, true, 0, 'flight-test-analysis-record', true]);
      is('MATLAB 자료 값: 시각 f8 · 구간 번호 · GS f4 · 위도 f8 그대로', [col('time_abs_s')[0] === m.t0, col('phase').slice(0, 3).join() === m.ph.join(), col('gs').every((v, i) => Math.abs(v - m.gs[i]) <= Math.abs(m.gs[i]) * 1e-6 + 1e-9), col('lat').slice(0, 3).join() === m.lat.join(), G.columns.find(c => c.key === 'lat').dtype],
        [true, true, true, true, 'f8']);
      is('MATLAB 으로 바로 보내기: 127.0.0.1 로 같은 자료 도착 · 성공 안내 · 버튼 켜짐', [m.ok, got && got.length === Buffer.from(m.b64, 'base64').length && parse(got).data.equals(P.data), m.msgOk, m.btn], [true, true, ['ok', true], [false, false]]);
      const zt = m.clip.match(/^FTA1Z:(\d+):/), zb = zlib.inflateSync(Buffer.from(m.clip.slice(zt[0].length), 'base64'));
      is('MATLAB 용 복사: FTA1Z:크기: + base64(zlib) → 같은 자료', [!!zt, +zt[1] === zb.length, parse(zb).data.equals(P.data)], [true, true, true]);
      await new Promise(res => srv.close(res));
      const off = await pg.evaluate(async () => [await mlSend(), $('#msg').className, /받을 준비가 되어 있지 않습니다/.test($('#msg').textContent)]);
      is('MATLAB 이 기다리지 않을 때: 실패 · 무엇을 먼저 할지 안내', off, [false, 'err', true]);
      await pg.evaluate(() => LS.removeItem('fta.mlPort'));
    }
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '50 접지 판정 (v0.31): WOW 없을 때 nz 충격으로 접지 시각 보정 · 접지 하중(하드랜딩 의심) · 완전 정지 · 착륙거리 · 강하율 주의/경고 · 예전 sinkWin 2 → 1';
  {
    // WOW 없음 + NZ 열: 1 g, 400.10 ~ 400.30 s 에 1.9 g (접지 충격)
    const f = makeFlight({ noWow: true }), csv = 'NZ,' + f.head + '\n' + f.rows.map(([t, r]) => (t >= 400.1 && t <= 400.3 ? '1.9' : '1.0') + ',' + r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'nz.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const e = S.ev.LD[0], o = {};
      o.td = [S.ev.LD.length, +e.pts.D.t.toFixed(2) - S.grid.t[0], /nz 충격/.test(S.ev.wowSrc)];
      o.nz = [+e.nzPk.toFixed(2), e.stop && +(e.stop.t - S.grid.t[0]).toFixed(2), e.stop && +e.stop.totGS.toFixed(0), e.stop && +e.stop.rollGS.toFixed(0)];
      o.q = JSON.stringify(S.quality).includes('하드랜딩 의심');
      showTab('evt'); $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(500);
      const txt = $('#tab-evt').innerText;
      o.card = [/하드랜딩 의심/.test(txt), /완전 정지/.test(txt), /USAR 75 방식/.test(txt), /강하율[^\n]*경고/.test(txt)];
      o.tag = [sinkTag(1.0), sinkTag(2.0).includes('주의'), sinkTag(3.2).includes('경고')];
      o.mig = [migrateCfg({ cfgVer: 5, sinkWin: 2 }).sinkWin, migrateCfg({ cfgVer: 5, sinkWin: 1.5 }).sinkWin, migrateCfg({ cfgVer: 6, sinkWin: 2 }).sinkWin, cleanCfg({}).sinkWin];
      return o; }, [csv, RUNWAYS]);
    is('WOW 없이 레이더 고도로 찾은 접지를 nz 충격 첫 샘플(400.10 s)로 보정 · 출처 표시', [r.td[0], Math.abs(r.td[1] - 400.1) <= 0.03, r.td[2]], [1, true, true]);
    is('접지 하중 1.9 g → 하드랜딩 의심 (품질 점검)', [r.nz[0], r.q], [1.9, true]);
    is('완전 정지: GS < 5 km/h 1 s → 419.3 s, 착륙거리(기준높이 395 s ~ 정지) ≈ 600 m, 접지~정지 ≈ 400 m', [r.nz[1] != null && Math.abs(r.nz[1] - 419.31) < 0.3, r.nz[2] != null && Math.abs(r.nz[2] - 599.5) < 6, r.nz[3] != null && Math.abs(r.nz[3] - 399.5) < 4], [true, true, true]);
    is('착륙 카드: 하드랜딩 의심 · 완전 정지 · 착륙거리(USAR 75) · 강하율 3 m/s 경고(Part 2 7 ft/s)', r.card, [true, true, true, true]);
    is('강하율 꼬리표: 1.0 없음 · 2.0 주의(≥1.83) · 3.2 경고(≥2.13)', r.tag, ['', true, true]);
    is('예전 설정 sinkWin 2 → 1 (직접 바꾼 1.5 와 새 설정은 그대로), 기본 1', r.mig, [1, 1.5, 2, 1]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '54 v0.36: 성긴 위경도 채우기 (속도 적분 + 위치 맞춤 · 3차 에르미트 · 직선)';
  {
    const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear());
      // 반지름 150 m 원 선회, 40 m/s: 속도·방위 10 Hz, 위치 2 s (현 80 m → 직선이면 가운데가 약 5.3 m 안쪽)
      const R = 150, v = 40, w = v / R, m = 111194.93, ml = m * Math.cos(37 * Math.PI / 180);
      const pos = t => [37 + R * Math.sin(w * t) / m, 127 + R * (1 - Math.cos(w * t)) / ml];
      const run = async ({ mode = 'auto', vel = 'hdg', hdgOff = 0, gsK = 1, posDt = 2, hole = null }) => {
        let a = 'TIME,GS_KMH,HDG,VN_KMH,VE_KMH\n';
        for (let i = 0; i <= 1200; i++) { const t = 0.5 + 0.1 * i, h = w * t; a += `${t.toFixed(2)},${(v * 3.6 * gsK).toFixed(4)},${((h * 180 / Math.PI + hdgOff) % 360).toFixed(5)},${(v * 3.6 * Math.cos(h)).toFixed(5)},${(v * 3.6 * Math.sin(h)).toFixed(5)}\n`; }
        let c = 'TIME,LAT,LON\n', fix = [];
        for (let t = 2; t <= 120 + 1e-9; t += posDt) { if (hole && t > hole[0] && t < hole[1]) continue; const q = pos(t); fix.push([t, +q[0].toFixed(9), +q[1].toFixed(9)]); c += `${+t.toFixed(3)},${q[0].toFixed(9)},${q[1].toFixed(9)}\n`; }
        S.files = []; await addFile('spd.csv', new Blob([a])); await addFile('pos.csv', new Blob([c])); filesChanged();
        for (const F of S.files) F.tcol = 'TIME';
        S.cfg.posFill = mode; cfgToUI();
        S.map = { lat: findRef('LAT'), lon: findRef('LON') };
        if (vel === 'hdg') Object.assign(S.map, { gs: findRef('GS_KMH'), hdg: findRef('HDG') });
        if (vel === 'ne') Object.assign(S.map, { gs_n: findRef('VN_KMH'), gs_e: findRef('VE_KMH') });
        if (vel === 'gsOnly') S.map.gs = findRef('GS_KMH');
        S.tmap = {}; renderMapping(); await runAnalysis();
        const G = S.grid; let mx = 0, holeN = 0, holeAll = 0;
        for (let i = 0; i < G.N; i++) {
          const t = G.t[i]; if (t < 2 || t > 120) continue;
          if (hole && t > hole[0] + 2 && t < hole[1] - 2) { holeAll++; if (!isFinite(G.v.lat[i])) holeN++; continue; }
          if (!isFinite(G.v.lat[i])) continue;
          const q = pos(t); mx = Math.max(mx, Math.hypot((G.v.lat[i] - q[0]) * m, (G.v.lon[i] - q[1]) * ml));
        }
        const fx = fix.slice(1, 6).map(([t, la, lo]) => Math.hypot((sigAt('lat', t) - la) * m, (sigAt('lon', t) - lo) * ml));
        return { rec: analysisRecord().results.positionFill, note: /성긴 위경도 \d+구간/.test($('#msg').textContent), mx: +mx.toFixed(3), fill: S.posFill ? [S.posFill.src, S.posFill.dr, S.posFill.hermite] : null, fixErr: Math.max(...fx), hole: [holeN, holeAll] };
      };
      return { off: await run({ mode: 'off' }), hdg: await run({}), ne: await run({ vel: 'ne' }), crab: await run({ hdgOff: 5 }), none: await run({ vel: 'gsOnly' }), slow: await run({ vel: 'none' }),
        bad: await run({ gsK: 3 }), fast: await run({ posDt: 0.2 }), hole: await run({ hole: [60, 80] }),
        cfg: [cleanCfg({ posFill: 'x' }).posFill, cleanCfg({}).posFill] };
    });
    is('직선(posFill off): 원 선회 현 가운데 오차 ≈ 5.3 m (80²/(8·150))', [r.off.fill, Math.abs(r.off.mx - 80 * 80 / 8 / 150) < 0.3], [null, true]);
    is('GS × 방위 적분 + 위치 맞춤: 오차 < 0.05 m, 모든 구간 적분 방식', [r.hdg.mx < 0.05, r.hdg.fill[0], r.hdg.fill[2]], [true, 'hdg', 0]);
    is('북·동 속도 적분: 오차 < 0.05 m', [r.ne.mx < 0.05, r.ne.fill[0], r.ne.fill[2]], [true, 'ne', 0]);
    is('방위가 항적과 5° 다름(옆바람 크랩): 위치에 맞춰 오차 < 0.6 m', [r.crab.mx < 0.6, r.crab.fill[2]], [true, 0]);
    is('방위가 없음(GS 만) → 3차 에르미트: 오차 < 1.6 m (직선 5.3 m; 가운데 구간 ≈ 0.4 m, 첫 구간은 한쪽 세 점이라 ≈ 1.4 m)', [r.none.fill[0], r.none.fill[1], r.none.mx < 1.6], ['', 0, true]);
    is('위치뿐(공통 시간축 1 Hz, 간격의 절반보다 촘촘하지 않음) → 채우지 않음', r.slow.fill, null);
    is('속도가 위치와 3배 다름 → 적분 안 쓰고 에르미트', [r.bad.fill[1], r.bad.fill[2] > 0, r.bad.mx < 1.6], [0, true, true]);
    is('위치 점 자체는 그대로 (지점 값 오차 < 1 mm)', [r.hdg.fixErr < 1e-3, r.none.fixErr < 1e-3, r.bad.fixErr < 1e-3], [true, true, true]);
    is('위치가 5 Hz(0.2 s)면 채우지 않음', r.fast.fill, null);
    is('20 s 끊김(자동 한도 10 s 초과)은 채우지 않고 비워 둠', [r.hole.hole[0] === r.hole.hole[1], r.hole.hole[1] > 100], [true, true]);
    is('설정 posFill: 모르는 값 → auto, 기본 auto', r.cfg, ['auto', 'auto']);
    is('분석 기록·안내에 채운 방식 (없으면 null)', [r.hdg.rec, r.hdg.note, r.none.rec.method, r.off.rec, r.off.note], [{ method: 'GS × 방위 적분 + 위치 맞춤', integrated: 59, hermite: 0 }, true, '3차 에르미트', null, false]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '55 v0.37: 커서 A·B·C … 계속 더하기 (시간 그래프 · 이착륙 전체 그래프 · 이착륙 바람) · 표 열 늘어남';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    await pg.evaluate(() => { (localStorage.clear(), VAULT._testClear()); document.getElementById('btnSample').click(); });
    await pg.waitForFunction(() => S.files.length === 2 && !document.getElementById('btnRun').disabled, null, { timeout: 120000 });
    await pg.evaluate(() => document.getElementById('btnRun').click()); await pg.waitForFunction(() => S.ev, null, { timeout: 120000 });
    const r = await pg.evaluate(async () => {
      const o = {}, ths = id => [...document.querySelectorAll(`#${id}CurTbl tr:first-child th`)].map(x => x.textContent.replace('✕', '').trim());
      o.names = [0, 1, 25, 26, 27, 51].map(curName);
      o.legacy = [curList({ A: 5, B: 9 }), curList({ A: 5 }), curList(null)];
      showTab('ts'); await sleep(1500);
      const d = $('#tsPlot'), t0 = S.grid.t[0], tt = [100, 200, 300, 400, 500].map(x => t0 + x);
      S.clickMode = 'cursor'; d._cur = { pts: [] };
      for (const t of tt) addCursor(d, t);
      await d._pq.run; await sleep(100);
      const sp = d._sp, s0 = sp.series[0], v = tt.map(t => seriesAt(s0, t));
      const cells = [...document.querySelectorAll('#tsPlotCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(s0.name)).querySelectorAll('td.num');
      o.ts = { n: curList(d._cur).length, th: ths('tsPlot'), lines: d.layout.shapes.length - sp.shapes.length,
        val: [...cells].slice(0, 5).map(c => c.textContent).join() === v.map(x => f(x, Math.abs(x) >= 1000 ? 1 : 3)).join(),
        dPrev: cells[5].textContent === f(v[1] - v[0], 3) && cells[8].textContent === f(v[4] - v[3], 3) };
      S.curDelta = 'first'; renderCursor(d);
      const c2 = [...document.querySelectorAll('#tsPlotCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(s0.name)).querySelectorAll('td.num');
      o.ts.first = [ths('tsPlot').slice(6), c2[8].textContent === f(v[4] - v[0], 3)];
      S.curDelta = 'prev';
      document.querySelector('[data-curdel="tsPlot:1"]').click(); await sleep(200);
      o.ts.del = [curList(d._cur).map(t => t - t0), ths('tsPlot').slice(1, 5)];
      document.querySelector('[data-curclear="tsPlot"]').click(); await sleep(200); await d._pq.run;
      o.ts.clear = [curList(d._cur).length, d.layout.shapes.length === sp.shapes.length];
      for (let k = 0; k < CUR_MAX + 2; k++) addCursor(d, t0 + 10 + k);
      o.ts.max = curList(d._cur).length; d._cur = { pts: [] }; drawCursor(d);
      // 이착륙: 전체 그래프 · 바람
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(2500);
      const E = $('#evtTs'), Wd = $('#evtWind'), e = S.ev.TO[0];
      for (const x of [-5, 0, 5, 10]) addCursor(E, e.pts.L.t + x);
      o.evtTs = [curList(E._cur).length, ths('evtTs').length];
      const ws = Wd._cx.series, wt = [e.pts.R.t, e.pts.L.t, e.pts.C ? e.pts.C.t : e.pts.L.t + 3];
      for (const t of wt) addCursor(Wd, t);
      await Wd._pq.run; await sleep(100);
      const wrow = [...document.querySelectorAll('#evtWindCurTbl tr')].find(tr => tr.firstChild.textContent.startsWith(ws[0].name)).querySelectorAll('td.num');
      o.wind = { th: ths('evtWind'), lines: Wd.layout.shapes.filter(x => x.type === 'line' && x.yref === 'paper' && !x.line.dash && CUR_COLS.includes(x.line.color)).length,
        val: wrow[1].textContent === f(seriesAt(ws[0], wt[1]), 3), rows: document.querySelectorAll('#evtWindCurTbl tr').length === ws.length + 2 + (S.sig.mode ? 1 : 0) + (S.sig.sysmode ? 1 : 0),
        tbl: !!$('#evtWindTable'), toolbar: !!Wd.parentNode.querySelector('.ptool input[value=cursor]') };
      renderEvtWind(e, e.R - 100, e.L + 100); o.wind.keep = curList(Wd._cur).length;
      $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(1500); o.wind.reset = curList(Wd._cur).length;
      Wd.scrollIntoView({ block: 'center' }); await sleep(300);
      return o; });
    // 실제 마우스로 바람 그래프 누르기 (커서 모드)
    const bb = await pg.$eval('#evtWind', d => { const r = d.querySelector('.nsewdrag').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    await pg.mouse.click(bb[0] + bb[2] * 0.33, bb[1] + bb[3] * 0.5); await pg.waitForTimeout(400);
    const bb2 = await pg.$eval('#evtWind', d => { const r = d.querySelector('.nsewdrag').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    await pg.mouse.click(bb2[0] + bb2[2] * 0.66, bb2[1] + bb2[3] * 0.5); await pg.waitForTimeout(400);
    const click = await pg.evaluate(() => [curList($('#evtWind')._cur).length, ($('#evtWind')._labels || []).length]);
    is('커서 이름 A … Z, AA, AB … AZ', r.names, ['A', 'B', 'Z', 'AA', 'AB', 'AZ']);
    is('예전 커서 {A, B} 도 읽음', r.legacy, [[5, 9], [5], []]);
    is('시간 그래프: 커서 5개 → 표 A~E + Δ 4칸, 세로선 5개', [r.ts.n, r.ts.th, r.ts.lines], [5, ['신호', 'A', 'B', 'C', 'D', 'E', 'Δ (B − A)', 'Δ (C − B)', 'Δ (D − C)', 'Δ (E − D)'], 5]);
    is('표 값 = 그 시각 신호 값, Δ = 바로 앞 커서와 차이', [r.ts.val, r.ts.dPrev], [true, true]);
    is('Δ 기준 = 커서 A 로 바꾸면 B − A … E − A', r.ts.first, [['Δ (B − A)', 'Δ (C − A)', 'Δ (D − A)', 'Δ (E − A)'], true]);
    is('✕ 로 B 빼기 → 남은 커서 4개 이름 다시 A~D', r.ts.del, [[100, 300, 400, 500], ['A', 'B', 'C', 'D']]);
    is('커서 지우기 → 0개 · 세로선 없음', r.ts.clear, [0, true]);
    is('커서는 최대 52개 (AZ)', r.ts.max, 52);
    is('이착륙 전체 그래프: 커서 4개 → 표 열 1 + 4 + Δ 3', r.evtTs, [4, 8]);
    is('이착륙 바람: 커서 3개 → 표 A~C + Δ 2, 세로선 3, 값 = 그린 선 값, 행 = 그린 선 수 + 시각·조종방식', [r.wind.th, r.wind.lines, r.wind.val, r.wind.rows], [['신호', 'A', 'B', 'C', 'Δ (B − A)', 'Δ (C − B)'], 3, true, true]);
    is('이착륙 바람: 커서 고르는 도구 · AC 25-7D 표 그대로', [r.wind.toolbar, r.wind.tbl], [true, true]);
    is('같은 이벤트를 다시 그려도 커서 유지, 다른 이벤트로 바꾸면 비움', [r.wind.keep, r.wind.reset], [3, 0]);
    is('바람 그래프를 마우스로 두 번 누름 → 커서 2개 (값 표시는 안 생김)', click, [2, 0]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '56 v0.38: 기준 세트 Part 2 (USAR) — 기체 제원 · 51(a)(b) VR·V15m · 73 VREF · 75(a) 접근 속도 · 233(a)(b) · 473(d) 강하율 · Python 재계산';
  {
    // 가상 비행: 2 m/s² 가속, 80 s 이륙(40 m/s = 144 km/h), 83 s 15 m, 395 s 접근 15 m, 400 s 접지(강하율 3 m/s). 피치: 78 s 부터 2 °/s → +1° = 78.5 s (37 m/s = 133.2 km/h)
    const base = makeFlight({ extra: true, wind: 0 }), P = t => (t < 78 ? 0 : Math.min(10, 2 * (t - 78))) * (t < 300 ? 1 : 0);
    const csv = 'PITCH_DEG,' + base.head + '\n' + base.rows.map(([t, r]) => P(t).toFixed(3) + ',' + r).join('\n') + '\n';
    const csvNoP = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, csvNoP, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      await loadFiles([new File([csv], 'usar.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const V = () => verdictRows(), row = (ev, re) => V().find(q => q.ev === ev && re.test(q.item)), st = (ev, re) => { const q = row(ev, re); return q ? [q.val, q.st] : null; };
      o.map = [S.sig.pitch ? S.sig.pitch.col : null, asSrc(), S.cfg.critSet, usarOn()];
      o.empty = [st('기체 제원', /VREF/), row('이륙 #1', /VR/).lim, row('이륙 #1', /V15m/).st];         // 제원 없음 → 기준 없음
      o.sink = [st('착륙 #1', /강하율/)[1], /USAR 473\(d\)/.test(row('착륙 #1', /강하율/).basis), sinkLim()];
      // 단발 VS1 110, VS0 100, VREF 135 (km/h)
      set('acVs1', 110); set('acVs0', 100); set('acVref', 135);
      const sp = evSpeeds(S.ev.TO[0]);
      o.sp = [+sp.vr.toFixed(2), +(sp.tR - S.t0).toFixed(2), +sp.vlof.toFixed(2), +sp.v15.toFixed(2)];
      o.single = [st('이륙 #1', /VR/), row('이륙 #1', /VR/).lim, st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim, st('기체 제원', /VREF/), row('기체 제원', /VREF/).lim, st('착륙 #1', /접근 속도/)];
      set('acVs1', 122); o.v15bad = [st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim];
      // 다발: VMC 128, VS1 110 → VR ≥ max(134.4, 121) = 134.4 (133.2 부적합), V15m ≥ max(140.8, 132) = 140.8 (144 적합), VREF ≥ max(128, 130) = 130
      set('acEng', 'multi'); set('acVs1', 110); set('acVmc', 128);
      o.multi = [st('이륙 #1', /VR/), row('이륙 #1', /VR/).lim, st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim, row('기체 제원', /VREF/).lim];
      set('acVref', 125); o.vref70 = [st('기체 제원', /VREF/), st('착륙 #1', /접근 속도/)];
      set('acVref', 150); o.vref80 = [st('기체 제원', /VREF/), st('착륙 #1', /접근 속도/)];
      const dc = dirCtl(S.ev.LD[0]); o.dir = [st('착륙 #1', /방향 조종/), row('착륙 #1', /방향 조종/).lim, dc && dc.reached, dc && +(dc.t1 - S.t0).toFixed(1)];
      o.lims = [usarLims({ acEng: 'single', acVs0: 100 }).xw.v, usarLims({ acEng: 'multi', acVs1: 110 }).vr.need, usarLims({ acEng: 'single', acVs0: 100, acVmc: 150 }).vref.v];
      o.rec = (() => { const R = analysisRecord(); return [R.criteria.set, R.criteria.limits, R.criteria.aircraft.VMC, +R.results.takeoffs[0].speeds.vr.toFixed(2), +R.results.landings[0].speeds.vapp.toFixed(2), R.results.landings[0].speeds.dirCtl.reached]; })();
      o.recJson = JSON.stringify(analysisRecord());
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(300); const tt = $('#tab-evt').innerText;
      $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(300); const tl = $('#tab-evt').innerText;
      o.card = [/기수 들기 VR[^\n]*133\.2/.test(tt), /V15m[^\n]*144/.test(tt), /USAR 75 방식/.test(tl), /USAR 233\(b\)/.test(tl)];
      renderVerdict(); o.head = /표준감항인증기준 Part 2/.test($('#ovVerdict').innerText);
      { const keep = window.acWindOn; window.acWindOn = () => ({ cross: { mean: 30, gust: 35 } }); const x30 = row('착륙 #1', /측풍 실증/);   // 30 km/h ≥ 0.2×100 = 20
        window.acWindOn = () => ({ cross: { mean: -10, gust: 12 } }); const x10 = row('착륙 #1', /측풍 실증/); window.acWindOn = keep;
        o.xw = [x30 && [x30.val, x30.st, x30.lim], x10 && [x10.val, x10.st, /실증 자료로는 못 씀/.test(x10.basis)]];
        set('windUnit', 'ms'); window.acWindOn = () => ({ cross: { mean: 30, gust: 35 } }); const m30 = row('착륙 #1', /측풍 실증/); window.acWindOn = keep;
        o.xwMs = [m30 && [m30.val, m30.st, m30.lim], S.cfg.accXwind]; set('windUnit', 'kmh'); o.xwKmh = S.cfg.accXwind; }
      // FAA 로 바꾸면 USAR 줄 없음 · 강하율 근거 AC 25-7
      set('critSet', 'faa');
      o.faa = [!!row('이륙 #1', /VR/), !!row('기체 제원', /VREF/), /AC 25-7/.test(row('착륙 #1', /강하율/).basis), sinkLim(), analysisRecord().criteria.set];
      set('critSet', 'usar');
      o.saved = [loadLS('fta.cfg', {}).acVmc, loadLS('fta.cfg', {}).acEng];
      o.cfg = [cleanCfg({ critSet: 'x', acEng: 'y' }).critSet, cleanCfg({ critSet: 'x', acEng: 'y' }).acEng, cleanCfg({ acVs1: 'abc' }).acVs1, cleanCfg({}).sinkUsar];
      // 피치 열 없음 → VR 판정 보류 (VLOF 참고)
      S.files = []; await loadFiles([new File([csvNoP], 'nop.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const q = V().find(x => x.ev === '이륙 #1' && /VR/.test(x.item)); o.nop = [q.st, /VLOF 144(\.\d)? km\/h/.test(q.basis)];
      return o; }, [csv, csvNoP, RUNWAYS]);
    is('피치 열 자동 지정 · 대기속도 EAS 사용 · 기본 기준 세트 Part 2', r.map, ['usar.csv: PITCH_DEG', 'eas', 'usar', true]);
    is('기체 제원 없음 → VREF 기준 없음 · VR "VS1 입력 필요" · V15m 기준 없음', r.empty, [[null, 'na'], 'VS1 입력 필요', 'na']);
    is('강하율 3 m/s > 7 ft/s(2.13) → 부적합, 근거 USAR 473(d)', r.sink, ['bad', true, 2.13]);
    is('VR = 피치 +1° 시점 78.5 s → 37 m/s = 133.2 km/h · VLOF = V15m = 40 m/s = 144 km/h', [Math.abs(r.sp[0] - 133.2) < 0.1, Math.abs(r.sp[1] - 78.5) < 0.03, Math.abs(r.sp[2] - 144) < 0.1, Math.abs(r.sp[3] - 144) < 0.1], [true, true, true, true]);
    is('단발 VS1 110 km/h: VR ≥ 110 적합 · V15m ≥ 132 적합 · VREF 135 ≥ 1.3×100 = 130 적합 · 접근 144 ≥ 135 적합', r.single,
      [[133.2, 'ok'], '≥ 110 (VS1)', [144, 'ok'], '≥ 132 (1.20 VS1)', [135, 'ok'], '≥ 130 (1.30 VS0)', [144, 'ok']]);
    is('단발 VS1 122: V15m ≥ 146.4 → 144 부적합', r.v15bad, [[144, 'bad'], '≥ 146.4 (1.20 VS1)']);
    is('다발 VMC 128 · VS1 110: VR ≥ 134.4 → 133.2 부적합 · V15m ≥ 140.8 적합 · VREF ≥ 130', r.multi,
      [[133.2, 'bad'], '≥ 134.4 (1.05 VMC, 1.10 VS1)', [144, 'ok'], '≥ 140.8 (1.10 VMC, 1.20 VS1)', '≥ 130 (VMC, 1.30 VS0)']);
    is('VREF 125 < 130 → USAR 73 부적합 (접근 144 ≥ 125 적합)', r.vref70, [[125, 'bad'], [144, 'ok']]);
    is('VREF 150 → 73 적합 · 접근 144 < 150 부적합', r.vref80, [[150, 'ok'], [144, 'bad']]);
    is('233(b): 접지 ~ GS 50 %(410 s) 중심선 편차 0 ≤ 활주로 폭 절반 22.5 m → 적합', r.dir, [[0, 'ok'], '≤ 22.5 m (활주로 폭 절반)', true, 410]);
    is('기준 속도: 233(a) 0.2×100 = 20 · 다발 VMC 없음 → 입력 필요 · 단발도 VMC 있으면 73 에 넣음(150)', r.lims, [20, 'VMC 입력 필요', 150]);
    is('분석 기록: 기준 세트 · 기준 속도 · 이착륙 속도', r.rec, ['USAR', { vr: 134.4, v15: 140.8, vref: 130, xw: 20 }, 128, 133.2, 144, true]);
    is('이착륙 상세: VR 133.2 · V15m 144 · USAR 75 방식 · 233(b)', r.card, [true, true, true, true]);
    is('판정 요약 머리에 기준 세트', r.head, true);
    is('233(a): 측풍 30 km/h ≥ 0.2 VS0 = 20 → 실증(적합) · 10 km/h → 기준 없음(실증 자료로 못 씀)', r.xw, [[30, 'ok', '≥ 20 (0.20 VS0)'], [10, 'na', true]]);
    is('풍속 단위 m/s: 측풍 30 km/h → 8.3 m/s ≥ 5.56 m/s (= 20 km/h) · 측풍 상한 0 은 그대로', [r.xwMs, r.xwKmh], [[[8.3, 'ok', '≥ 5.56 (0.20 VS0 = 20 km/h)'], 0], 0]);
    is('FAA 로 바꾸면 USAR 줄 없음 · 강하율 근거 AC 25-7 · 한계 3.05', r.faa, [false, false, true, 3.05, 'FAA']);
    is('기체 제원은 바로 저장 (fta.cfg)', r.saved, [128, 'multi']);
    is('설정 정리: 모르는 기준 세트·엔진 → 기본, 글자 → 0, 설계 제한 강하속도 기본 2.13', r.cfg, ['usar', 'single', 0, 2.13]);
    is('피치 열 없음 → VR 판정 보류, 이륙 순간 속도 VLOF 참고', r.nop, ['hold', true]);
    // Python 독립 구현으로 같은 판정인지
    const tmp = path.join(require('os').tmpdir(), 'fta_usar_rec.json'); fs.writeFileSync(tmp, r.recJson);
    let py = ''; try { py = require('child_process').execFileSync('python3', [path.join(__dirname, '..', 'matlab', 'tests', 'usar_check.py'), tmp], { encoding: 'utf-8' }); } catch (x) { py = String(x.stdout || x.message); }
    is('Python(usar_check.py) 재계산과 판정이 모두 같음', /모두 같음/.test(py), true);
    is('MATLAB 이 읽는 Part 2 판정 항목 (fta_contract.json: VR · V15m · 접근 속도 · VREF) 모두 있음', contractMissing(JSON.parse(r.recJson), ['always', 'usar']), []);
    if (!/모두 같음/.test(py)) console.log(py);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '57 v0.39: 중량 = 기준중량 + 연료 좌·중앙·우 + 제빙액 (kg) · 최대이륙중량 · 설계착륙중량 · 중량 보정 자동';
  {
    // 연료 좌·우 = 100 − 0.01 t, 중앙 50, 제빙액 20 − 0.005 t (kg, 1 Hz). 이륙 시작 60 s → 99.4×2 + 50 + 19.7 = 268.5, 접지 400 s → 96×2 + 50 + 18 = 260
    const base = makeFlight(), FL = t => 100 - 0.01 * t, DI = t => 20 - 0.005 * t;
    const mk = (head, cols) => head + ',' + base.head + '\n' + base.rows.map(([t, r]) => (Math.abs(t - Math.round(t)) < 1e-6 ? cols(t) : cols(t).replace(/[^,]+/g, '')) + ',' + r).join('\n') + '\n';
    const csv = mk('FUEL_L_KG,FUEL_CTR_KG,FUEL_R_KG,DEICE_QTY_KG', t => [FL(t), 50, FL(t), DI(t)].map(x => x.toFixed(3)).join(','));
    const csvKo = mk('좌측연료량,중앙연료량,우측연료량,제빙액량', t => [FL(t), 50, FL(t), DI(t)].map(x => x.toFixed(3)).join(','));
    const csvTot = mk('FUEL_QTY', t => (2 * FL(t) + 50).toFixed(3));
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([csv, csvKo, csvTot, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const open = async (txt, nm) => { S.files = []; await loadFiles([new File([txt], nm)]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
      const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const row = (ev, re) => verdictRows().find(q => q.ev === ev && re.test(q.item)), st = (ev, re) => { const q = row(ev, re); return q ? [q.val, q.st] : null; };
      await open(csv, 'w.csv');
      o.map = ['fuel_l', 'fuel_c', 'fuel_r', 'deice', 'fuel'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null);
      o.nobase = [st('이륙 #1', /이륙 중량/), /기준중량 입력 필요/.test(row('이륙 #1', /이륙 중량/).basis)];
      set('acBaseW', 1000);
      const wt = evWeight(S.ev.TO[0]), wl = evWeight(S.ev.LD[0]);
      o.w = [+wt.w.toFixed(3), +wl.w.toFixed(3), wt.parts.map(x => x.n)];
      o.nolim = [st('이륙 #1', /이륙 중량/), row('착륙 #1', /착륙 중량/).lim];
      set('acMtow', 1300); set('acMlw', 1300); o.ok = [st('이륙 #1', /이륙 중량/), st('착륙 #1', /착륙 중량/)];
      set('acMtow', 1250); set('acMlw', 1255); o.over = [st('이륙 #1', /이륙 중량/), st('착륙 #1', /착륙 중량/), /과중량 착륙/.test(row('착륙 #1', /착륙 중량/).basis)];
      // 중량 보정: 시험 중량 비우면 자료 값, 환산 중량 1300, 지수 2
      S.cfg.corr = Object.assign({}, S.cfg.corr || {}, { wT: '', wS: 1300, nWtTO: 2 }); const c1 = correctEvent(S.ev.TO[0]);
      S.cfg.corr.wT = 1100; const c2 = correctEvent(S.ev.TO[0]); S.cfg.corr.wT = '';
      o.corr = [+c1.kWt.toFixed(6), c1.wTsrc, +c2.kWt.toFixed(6), c2.wTsrc];
      const R = analysisRecord(); o.rec = [R.criteria.aircraft.baseWeight, R.results.takeoffs[0].speeds.weight.w, R.results.landings[0].speeds.weight.parts, R.corr[0].wT];
      o.recJson = JSON.stringify(R);
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(300); const tt = $('#tab-evt').innerText;
      o.card = [/전체 중량[^\n]*1268\.5/.test(tt), /최대이륙중량 대비[^\n]*101\.5 %/.test(tt), /연료 중앙[^\n]*50\.0/.test(tt)];
      set('critSet', 'faa'); o.faa = st('이륙 #1', /이륙 중량/); set('critSet', 'usar');
      // 한글 열 이름 · 연료 전체 열만
      await open(csvKo, 'ko.csv'); o.ko = ['fuel_l', 'fuel_c', 'fuel_r', 'deice'].map(k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null).concat(+evWeight(S.ev.TO[0]).w.toFixed(3));
      await open(csvTot, 'tot.csv'); { const W = evWeight(S.ev.TO[0]); o.tot = [S.sig.fuel && S.sig.fuel.col.replace(/^.*: /, ''), !!S.sig.fuel_l, W.parts.map(x => x.n), +W.w.toFixed(3)]; }
      o.cfg = [cleanCfg({}).acBaseW, cleanCfg({ acBaseW: 'x' }).acBaseW];
      return o; }, [csv, csvKo, csvTot, RUNWAYS]);
    is('열 자동 지정: FUEL_L_KG·FUEL_CTR_KG·FUEL_R_KG·DEICE_QTY_KG → 좌·중앙·우·제빙액 (전체 연료 열로는 안 감)', r.map, ['FUEL_L_KG', 'FUEL_CTR_KG', 'FUEL_R_KG', 'DEICE_QTY_KG', null]);
    is('기준중량 없음 → 이륙 중량 기준 없음 · "기준중량 입력 필요"', r.nobase, [[null, 'na'], true]);
    is('중량: 이륙 시작(60 s) 1000 + 99.4×2 + 50 + 19.7 = 1268.5 · 접지(400 s) 1000 + 96×2 + 50 + 18 = 1260', r.w, [1268.5, 1260, ['연료 좌', '연료 중앙', '연료 우', '제빙액']]);
    is('최대이륙중량·설계착륙중량 없음 → 기준 없음 · 입력 필요', r.nolim, [[1268.5, 'na'], '설계착륙중량 입력 필요']);
    is('MTOW·MLW 1300 → 모두 적합', r.ok, [[1268.5, 'ok'], [1260, 'ok']]);
    is('MTOW 1250 → 이륙 중량 부적합 · MLW 1255 → 착륙 중량 주의(과중량 착륙)', r.over, [[1268.5, 'bad'], [1260, 'warn'], true]);
    is('중량 보정: 시험 중량 비우면 자료(1268.5) → (1300/1268.5)² · 직접 입력 1100 → (1300/1100)²', r.corr,
      [+((1300 / 1268.5) ** 2).toFixed(6), '자료 (기준중량 + 연료 + 제빙액)', +((1300 / 1100) ** 2).toFixed(6), '직접 입력']);
    is('분석 기록: 기준중량 · 이벤트 중량 · 탱크별 값 · 보정 시험 중량', r.rec, [1000, 1268.5, { fuel_l: 96, fuel_c: 50, fuel_r: 96, deice: 18 }, 1268.5]);
    is('이착륙 상세: 전체 중량 1268.5 · 최대이륙중량 대비 101.5 % · 연료 중앙 50.0', r.card, [true, true, true]);
    is('FAA 기준 세트에서도 중량 판정은 그대로', r.faa, [1268.5, 'bad']);
    is('한글 열 이름(좌측연료량·중앙연료량·우측연료량·제빙액량) 자동 지정 · 같은 중량', r.ko, ['좌측연료량', '중앙연료량', '우측연료량', '제빙액량', 1268.5]);
    is('탱크별 열이 없고 연료량 전체(FUEL_QTY)만 → 그것으로 (1000 + 248.8)', r.tot, ['FUEL_QTY', false, ['연료 전체'], 1248.8]);
    is('설정 정리: 기준중량 기본 0, 글자 → 0', r.cfg, [0, 0]);
    const tmp = path.join(require('os').tmpdir(), 'fta_wt_rec.json'); fs.writeFileSync(tmp, r.recJson);
    let py = ''; try { py = require('child_process').execFileSync('python3', [path.join(__dirname, '..', 'matlab', 'tests', 'usar_check.py'), tmp], { encoding: 'utf-8' }); } catch (x) { py = String(x.stdout || x.message); }
    is('Python(usar_check.py): 중량 판정 포함 모두 같음', /모두 같음/.test(py) && /중량/.test(py), true);
    is('MATLAB 이 읽는 중량 판정 항목 (fta_contract.json) 모두 있음', contractMissing(JSON.parse(r.recJson), ['weight']), []);
    if (!/모두 같음/.test(py)) console.log(py);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '58 v0.40: 이중 계통 #1·#2 — 짝 찾기 · 선택 신호 · #1 끊김 자동 · 고정 · 시각 지정 · 계통 간 차이 · 이착륙 중 전환 · 기록';
  {
    // ADS1 = EAS, ADS2 = EAS + off (km/h, 10 Hz). 선택 신호 ADS_SEL: swAt 초부터 2. PITCH#1 = 0.5, PITCH#2 = 0.7 (°). RPM_1·RPM_2 = 엔진 두 대 (짝 아님)
    const base = makeFlight();
    const mk = ({ off = 3, swAt = 200, sel = true, hole = null }) => {
      const H = ['ADS1_EAS_KMH', 'ADS2_EAS_KMH', ...(sel ? ['ADS_SEL'] : []), 'PITCH#1', 'PITCH#2', 'RPM_1', 'RPM_2'];
      return H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => {
        if (Math.round(t * 50) % 5) return H.map(() => '').join(',') + ',' + row;
        const v = (t <= 60 ? 0 : t <= 80 ? 2 * (t - 60) : t <= 400 ? 40 : Math.max(0, 40 - 2 * (t - 400))) * 3.6;
        const a = hole && t > hole[0] && t < hole[1] ? '' : v.toFixed(3);
        return [a, (v + off).toFixed(3), ...(sel ? [t < swAt ? 1 : 2] : []), '0.5', '0.7', '2000', '2100'].join(',') + ',' + row; }).join('\n') + '\n';
    };
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, B, C, D, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const open = async (txt, nm) => { S.files = []; await loadFiles([new File([txt], nm)]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
      const rel = t => +(t - S.t0).toFixed(2), segs = k => S.red[k] ? S.red[k].segs.map(g => g.ch) : null;
      o.chan = ['ADS1_IAS', 'ADS 2 IAS', 'EGI_2_LAT', 'IAS#2', 'IAS (#1)', 'GPS2Lat', '계통1 고도', 'RPM_1', 'ENG1_RPM', 'N1', 'WOW_LMG'].map(h => { const c = chanOf(h); return c ? `${c.fam}${c.no}` : null; });
      await open(A, 'a.csv');
      o.pairs = Object.fromEntries(Object.entries(S.redPairs).map(([k, P]) => [k, [unref(P.r1).h, unref(P.r2).h, P.fam]]));
      o.selA = [segs('eas'), S.red.eas && S.red.eas.sw.length, S.red.eas && rel(S.red.eas.sw[0].t), /선택 신호 ADS_SEL/.test(S.red.eas.src), +S.red.eas.sw[0].jump.toFixed(2)];
      o.valA = [+sigAt('eas', S.t0 + 150).toFixed(2), +sigAt('eas', S.t0 + 250).toFixed(2), +sigAt('c1:eas', S.t0 + 250).toFixed(2), +sigAt('c2:eas', S.t0 + 150).toFixed(2), S.sig['c1:eas'].label, S.sig['c2:eas'].label];
      o.pitch = [segs('pitch'), /자동 \(선택 신호 없음/.test(S.red.pitch.src), +sigAt('pitch', S.t0 + 100).toFixed(2)];
      o.diffA = [+Math.abs(S.red.eas.diff.max).toFixed(2), S.red.eas.diff.tol, S.quality.rows.filter(q => q.item === '계통 간 차이' && /대기속도/.test(q.sig)).map(q => q.status)[0],
        S.quality.rows.some(q => q.item === '이중 계통' && /전환 1회/.test(q.value)), S.quality.rows.some(q => q.item === '이착륙 중 계통 전환')];
      o.ev = [S.ev.TO.length, S.ev.LD.length];
      const R = analysisRecord(); o.rec = [Object.keys(R.results.redundancy).sort(), R.results.redundancy.eas.switches.length, R.results.redundancy.eas.segments.map(g => g.ch), !!R.results.grid.columns['c2:eas']];
      o.csv = Object.keys(S.grid.v).map(gridHead).includes('대기속도 EAS #2[km/h]');
      showTab('data'); o.ui = [$$('#redBox [data-red2]').length, $$('#redBox [data-redmode]').length, /ADS2_EAS_KMH/.test($('#redBox').innerText)];
      await open(B, 'b.csv'); o.evsw = S.quality.rows.filter(q => q.item === '이착륙 중 계통 전환').map(q => [q.value, q.status]);
      await open(C, 'c.csv'); o.auto = [segs('eas'), S.red.eas.sw.map(x => rel(x.t) > 149 && rel(x.t) < 161), +sigAt('eas', S.t0 + 155).toFixed(2), +sigAt('eas', S.t0 + 170).toFixed(2)];
      setRedRule('ADS', 'mode', '2'); await runAnalysis(); o.fix2 = [segs('eas'), +sigAt('eas', S.t0 + 100).toFixed(2), /#2 고정/.test(S.red.eas.src)];
      setRedRule('ADS', 'mode', 'sw'); setRedRule('ADS', 'sw', '2, 100=1, ' + fmtT(S.t0 + 300).replace(/\.\d+$/, '') + '=2'); await runAnalysis();
      o.sw = [segs('eas'), S.red.eas.sw.map(x => Math.round(rel(x.t))), +sigAt('eas', S.t0 + 50).toFixed(2), +sigAt('eas', S.t0 + 200).toFixed(2)];
      setRedRule('ADS', 'mode', 'auto');
      await open(D, 'd.csv'); o.diffD = S.quality.rows.filter(q => q.item === '계통 간 차이' && /대기속도/.test(q.sig)).map(q => q.status);
      const sel = $('#redBox [data-red2="eas"]'); sel.value = 'none'; sel.dispatchEvent(new Event('change', { bubbles: true })); await runAnalysis();
      o.none = [!!S.red.eas, !!S.sig['c2:eas'], loadLS('fta.mapping', {}).map2.eas];
      o.cfg = [cleanCfg({ redRule: 'x'.repeat(3000) }).redRule.length, redRule('ZZ').mode];
      return o; }, [mk({}), mk({ swAt: 70 }), mk({ sel: false, hole: [150, 160] }), mk({ off: 15 }), RUNWAYS]);
    is('계통 번호 읽기: ADS1·ADS2·EGI2·#2·#1·GPS2·계통1 / RPM_1·ENG1·N1·WOW 는 아님', r.chan, ['ADS1', 'ADS2', 'EGI2', '#2', '#1', 'GPS2', '계통1', null, null, null, null]);
    is('짝: 대기속도 ADS1↔ADS2 (ADS) · 피치 PITCH#1↔PITCH#2 (#) · 엔진 RPM 은 짝 아님', r.pairs, { eas: ['ADS1_EAS_KMH', 'ADS2_EAS_KMH', 'ADS'], pitch: ['PITCH#1', 'PITCH#2', '#'] });
    is('선택 신호 ADS_SEL: 200 s 에 #1 → #2, 전환 순간 값 차 +3', r.selA, [[1, 2], 1, 200, true, 3]);
    is('계산 신호 = 150 s #1(144) · 250 s #2(147), 원본 #1·#2 따로 (250 s #1 144 · 150 s #2 147)', r.valA, [144, 147, 144, 147, '대기속도 EAS #1', '대기속도 EAS #2']);
    is('피치: 선택 신호 없음 → 자동 #1 만 (0.5)', r.pitch, [[1], true, 0.5]);
    is('계통 간 차이 3 km/h < 허용 9.26 → 정상 · 품질에 전환 1회 · 이착륙 중 전환 없음', r.diffA, [3, 9.26, '정상', true, false]);
    is('이착륙 판정은 그대로 (이륙 1 · 착륙 1)', r.ev, [1, 1]);
    is('분석 기록: 이중 계통 (대기속도·피치) · 전환 · 구간 · 공통 시간축에 #2 열', r.rec, [['eas', 'pitch'], 1, [1, 2], true]);
    is('공통 시간축 CSV 에 "대기속도 EAS #2" 열', r.csv, true);
    is('자료 탭 이중 계통 칸: 항목 2줄 · 묶음 2개 · #2 열 이름', r.ui, [2, 2, true]);
    is('70 s(이륙 중) 전환 → 이착륙 중 계통 전환 주의', r.evsw, [['이륙 #1', '주의']]);
    is('선택 신호 없음 + #1 150~160 s 끊김 → 그동안 #2 (155 s 147), 뒤로 #1 (170 s 144)', r.auto, [[1, 2, 1], [true, true], 147, 144]);
    is('#2 고정 → 모두 #2 (100 s 147)', r.fix2, [[2], 147, true]);
    is('시각 지정 "2, 100=1, (300 s 시각)=2" → #2 · #1 · #2, 전환 100 · 300 s (50 s #2 = 0 + 3, 200 s #1 = 144)', r.sw, [[2, 1, 2], [100, 300], 3, 144]);
    is('두 계통 15 km/h 차이 → 계통 간 차이 주의', r.diffD, ['주의']);
    is('짝 바꾸기 "이중 계통 아님" → 합치지 않음 · 열 지정과 같이 저장', r.none, [false, false, 'none']);
    is('설정 정리: 계통 규칙 글 2000자까지 · 모르는 묶음은 자동', r.cfg, [2000, 'auto']);
    is('JS 오류 없음', pe, []); await pg.close();
  }
  cur = '59 v0.41: 유효 비트 · 값 고정 — 열 찾기 · 무효 빼기 → 이중 계통 #2 · SSM · 반대 설정 안전장치 · 표시만 · 값 고정 · 이착륙 중 · 기록';
  {
    // ADS1 EAS (유효 비트 ADS1_EAS_VALID: 150~160 s · 405~407 s 0), ADS2 EAS = +3 (ADS2_SSM = 3), PITCH_DEG = 0.5 + 0.3 sin t, 200~210 s · 402~410 s 는 2.0 으로 멈춤 (10 Hz)
    const base = makeFlight();
    const mk = () => {
      const H = ['ADS1_EAS_KMH', 'ADS1_EAS_VALID', 'ADS2_EAS_KMH', 'ADS2_SSM', 'PITCH_DEG'];
      return H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => {
        if (Math.round(t * 50) % 5) return H.map(() => '').join(',') + ',' + row;
        const v = (t <= 60 ? 0 : t <= 80 ? 2 * (t - 60) : t <= 400 ? 40 : Math.max(0, 40 - 2 * (t - 400))) * 3.6, nz = 0.01 * Math.sin(t * 7);
        const bad = (t > 150 && t < 160) || (t > 405 && t < 407), frz = (t >= 200 && t <= 210) || (t >= 402 && t <= 410);
        return [(v + nz).toFixed(3), bad ? 0 : 1, (v + 3 + nz).toFixed(3), 3, frz ? '2.000' : (0.5 + 0.3 * Math.sin(t)).toFixed(3)].join(',') + ',' + row; }).join('\n') + '\n';
    };
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const open = async () => { S.files = []; await loadFiles([new File([A], 'v.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
      const rel = t => +(t - S.t0).toFixed(1), q = (it, re) => S.quality.rows.filter(x => x.item === it && re.test(x.sig)).map(x => [x.value, x.status]);
      o.rest = ['ADS1_EAS_VALID', 'ADS1_VALID', 'ADS1_SSM', 'EAS 유효', 'EAS유효', 'IAS_STATUS[-]', 'STATIC_P', 'VALID', 'FLAP_POS'].map(h => vbRest(h));
      await open();
      o.map = [unref(S.map.eas).h, unref(S.map.pitch).h, Object.fromEntries(Object.entries(S.vbOf).map(([k, x]) => [k, x.h])), vbOkTxt('ADS2_SSM'), vbOkTxt('ADS1_EAS_VALID')];
      o.vb = [S.vb.eas.segs.map(g => [rel(g.t0), rel(g.t1)]), S.vb.eas.applied, S.vb.eas.dropped, S.vb['c2:eas'].segs.length, S.vb.eas.vals];
      o.red = [S.red.eas.segs.map(g => g.ch), +sigAt('eas', S.t0 + 155).toFixed(1), +sigAt('eas', S.t0 + 170).toFixed(1), +sigAt('eas', S.t0 + 406).toFixed(1)];
      o.frz = [Object.keys(S.frz), S.frz.pitch.runs.map(g => [rel(g.t0), rel(g.t1), g.v]), +sigAt('pitch', S.t0 + 205).toFixed(2), !S.frz.eas && !S.frz.gs];
      o.q = [q('유효 비트', /대기속도 EAS$/), q('이착륙 중 무효', /대기속도/), q('값 고정', /피치/), q('이착륙 중 값 고정', /피치/), q('이착륙 중 계통 전환', /대기속도/).length];
      o.ev = [S.ev.TO.length, S.ev.LD.length];
      const R = analysisRecord().results.dataValidity; o.rec = [Object.keys(R.valid).sort(), R.valid.eas.col, R.valid.eas.segments.length, R.valid['c2:eas'].ok, R.frozen.pitch.n, R.validAct, R.frozenSec];
      showTab('data'); o.ui = [$$('#vbBox [data-vb2]').length, $$('#vbBox [data-vbok]').map(x => x.value), !!$('#vbAddKey')];
      S.cfg.frzAct = 'drop'; cfgToUI(); await runAnalysis(); o.frzDrop = [S.frz.pitch.dropped > 150, isNaN(sigAt('pitch', S.t0 + 205)), +sigAt('pitch', S.t0 + 199.9).toFixed(2) !== 2];
      S.cfg.frzAct = 'mark'; S.cfg.frzSec = 0; cfgToUI(); await runAnalysis(); o.frzOff = Object.keys(S.frz).length;
      S.cfg.frzSec = 5; S.cfg.valAct = 'mark'; cfgToUI(); await runAnalysis(); o.mark = [S.vb.eas.applied, S.red.eas.segs.map(g => g.ch), +sigAt('eas', S.t0 + 155).toFixed(1), q('유효 비트', /대기속도 EAS$/)[0]];
      S.cfg.valAct = 'drop'; cfgToUI(); setVbOk('ADS1_EAS_VALID', '0'); await runAnalysis();
      o.flip = [S.vb.eas.flip, S.vb.eas.applied, S.red.eas.segs.map(g => g.ch), q('유효 비트', /대기속도 EAS$/)];
      setVbOk('ADS1_EAS_VALID', ''); const sel = $('#vbBox [data-vb2="eas"]'); sel.value = 'none'; sel.dispatchEvent(new Event('change', { bubbles: true })); await runAnalysis();
      o.none = [!S.vbOf.eas, !!S.vbOf['c2:eas'], loadLS('fta.mapping', {}).mapv.eas, S.red.eas.segs.map(g => g.ch)];
      o.cfg = [cleanCfg({ valAct: 'x', frzAct: 'y', valOk: 'z'.repeat(3000) }).valAct, cleanCfg({ frzAct: 'y' }).frzAct, cleanCfg({ valOk: 'z'.repeat(3000) }).valOk.length];
      return o; }, [mk(), RUNWAYS]);
    is('유효 비트 열 이름: 나머지 낱말 (ADS1_EAS · ADS1 · ADS1 · EAS · EAS · IAS) / STATIC_P · VALID 만 · FLAP_POS 는 아님', r.rest, [['ads1', 'eas'], ['ads1'], ['ads1'], ['eas'], ['eas'], ['ias'], null, null, null]);
    is('열 찾기: EAS = ADS1, #2 = ADS2 · 유효 비트 ADS1_EAS_VALID · ADS2_SSM (SSM 유효 값 3, 그 밖 1) · 피치는 없음', r.map, ['ADS1_EAS_KMH', 'PITCH_DEG', { eas: 'ADS1_EAS_VALID', 'c2:eas': 'ADS2_SSM' }, '3', '1']);
    is('#1 무효 150.1~160 s · 405.1~407 s (비트 샘플 기준 = 9.9 + 1.9 s), 계산에서 뺌, #2 는 모두 유효 · 비트 값 0·1', [r.vb[0], r.vb[1], r.vb[2] > 100, r.vb[3], r.vb[4]], [[[150.1, 160], [405.1, 407]], true, true, 0, [0, 1]]);
    is('이중 계통 자동: #1 무효 동안 #2 → 155 s 147 · 170 s 144 · 406 s #2', [r.red[0], r.red[1], r.red[2], Math.abs(r.red[3] - (40 - 2 * 6) * 3.6 - 3) < 0.2], [[1, 2, 1, 2, 1], 147, 144, true]);
    is('값 고정: 피치 200~210 s · 402~410 s (2.0) · 표시만이라 값 그대로 · 매끈한 EAS/GS 는 보지 않음', r.frz, [['pitch'], [[200, 210, 2], [402, 410, 2]], 2, true]);
    is('품질: 유효 비트 주의 · 착륙 중 무효 경고 · 값 고정 주의 · 착륙 중 값 고정 경고 · 착륙 중 계통 전환', r.q,
      [[['무효 11.8초 (2곳)', '주의']], [['착륙 #1', '경고']], [['2곳 · 18.0초', '주의']], [['착륙 #1', '경고']], 1]);
    is('이착륙 판정은 그대로 (이륙 1 · 착륙 1)', r.ev, [1, 1]);
    is('분석 기록 dataValidity: 항목 · 열 · 구간 · SSM 유효 값 · 값 고정 · 설정', r.rec, [['c2:eas', 'eas'], 'ADS1_EAS_VALID', 2, [3], 2, 'drop', 5]);
    is('자료 탭 칸: 유효 비트 줄 2 · 유효 값 1·3 · 다른 항목 지정 칸', r.ui, [2, ['1', '3'], true]);
    is('값 고정 "계산에서 뺌" → 첫 샘플 뒤를 빼 205 s 값 없음 · 앞은 그대로', r.frzDrop, [true, true, true]);
    is('값 고정 0 s → 끔', r.frzOff, 0);
    is('유효 비트 "표시만" → 빼지 않음 · #1 만 · 155 s 144 · 품질에는 무효 표시', r.mark, [false, [1], 144, ['무효 11.8초 (2곳)', '주의']]);
    is('유효 값을 0 으로 잘못 넣으면 (95 % 넘게 무효) → 적용 안 함 · 경고', r.flip, [true, false, [1], [['거의 모두 무효 — 적용 안 함', '경고']]]);
    is('"유효 비트 안 씀" → EAS #1 은 안 봄 (#2 비트는 그대로) · 열 지정과 같이 저장', r.none, [true, true, 'none', [1]]);
    is('설정 정리: 모르는 값 → 빼기 · 표시만, 유효 값 글 2000자까지', r.cfg, ['drop', 'mark', 2000]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '60 v0.42: 이착륙 자세 · 크랩각 · 한계 초과 — 피치·롤·기수 · 궤적 · 활주로 · 자편각 · 판정 · 목록 해석 · 구간 · 기록';
  {
    // 북쪽으로 가는 비행 (궤적 0°). PITCH = 1, 76~84 s 1→9, 84~90 s 9, 그 뒤 5, 395 s 부터 4. ROLL = 390~400 s 3, 400~402 s 1.5, 그 밖 0. HDG = 5 (10 Hz)
    const base = makeFlight();
    const pAt = t => t < 76 ? 1 : t < 84 ? 1 + (t - 76) : t < 90 ? 9 : t < 395 ? 5 : 4, rAt = t => t >= 390 && t < 400 ? 3 : t >= 400 && t < 402 ? 1.5 : 0;
    const H = ['PITCH_DEG', 'ROLL_DEG', 'HDG_DEG'];
    const csv = H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => Math.round(t * 50) % 5 ? ',,,' + row : [pAt(t).toFixed(3), rAt(t).toFixed(3), '5.000'].join(',') + ',' + row).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      S.files = []; await loadFiles([new File([A], 'att.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
      const n = x => isFinite(x) ? +(+x).toFixed(2) : null, vr = re => verdictRows().filter(x => re.test(x.item)).map(x => [x.ev, x.val, x.lim, x.st]);
      const L = S.ev.LD[0], T = S.ev.TO[0], aL = evAttitude(L), aT = evAttitude(T);
      o.map = ['pitch', 'roll', 'hdg'].map(k => unref(S.map[k]) && unref(S.map[k]).h);
      o.to = [n(aT.pitch), n(aT.roll), n(aT.maxPitch.v), n(aT.trk), n(aT.crab)];
      o.ld = [n(aL.pitch), n(aL.roll), n(aL.hdg), n(aL.trk), n(aL.crab), n(aL.maxRoll.v), isFinite(aL.rwy), n(aL.hdgRwy - aL.trkRwy)];
      o.vd0 = [vr(/^이륙 순간|^접지 (피치|롤|크랩)/).map(x => x[3]), vr(/^한계/).length];
      cfgToUI(); S.cfg.loPitchMax = '10'; S.cfg.loRollMax = '5'; S.cfg.tdPitchMin = '5'; S.cfg.tdPitchMax = '12'; S.cfg.tdRollMax = '2'; S.cfg.tdCrabMax = '3';
      o.vd1 = vr(/^이륙 순간|^접지 (피치|롤|크랩)/);
      S.cfg.hdgVar = -3; o.var = [n(evAttitude(L).hdg), n(evAttitude(L).crab), vr(/크랩/)[0][3]];
      S.cfg.hdgVar = 0;
      S.cfg.excTable = '# 시험\n대기속도 EAS, , 140, 1, 공중\n해발, , 400\n고도, , 400\n피치각, 0, 8, 0, 전체, 주의\n없는항목, 1, 2\nnz, 0, 3\n롤각, -1, 1, 0, 지상\n롤각, 2, 1\n피치각, , 100, , 하늘';
      cfgToUI(); const R = excResult(); o.parse = R.map(x => [x.line, x.key, x.lo, x.hi, x.dur, x.ph, x.lv, x.err || '']);
      o.eps = R.map(x => (x.eps || []).map(y => [Math.round(y.t0 - S.t0), Math.round(y.t1 - S.t0), y.side, n(y.peak)]));
      o.vdx = vr(/./).filter(x => x[0] === '한계 초과').map(x => [x[1], x[3]]);
      o.over = verdictOverall(verdictCount());
      const rec = analysisRecord().results; o.rec = [Object.keys(rec.landings[0].attitude).length, n(rec.landings[0].attitude.crab), rec.exceedances.length, rec.exceedances[0].count, !!rec.exceedances[2].error];
      showTab('evt'); S.evSel = 'ld:0'; if (typeof renderEvt === 'function') renderEvt(); o.evt = /크랩각/.test($('#tab-evt').innerText) && /지면 궤적 방향/.test($('#tab-evt').innerText);
      o.cfg = [cleanCfg({ tdCrabMax: '3<b>', hdgVar: 999, excTable: 'x'.repeat(5000) }).tdCrabMax, cleanCfg({ hdgVar: 999 }).hdgVar, cleanCfg({ excTable: 'x'.repeat(5000) }).excTable.length];
      return o; }, [csv, RUNWAYS]);
    is('열 찾기: 피치 · 롤 · 기수 방위', r.map, ['PITCH_DEG', 'ROLL_DEG', 'HDG_DEG']);
    is('이륙 순간 (80 s): 피치 5 · 롤 0 · 이륙~이륙완료(83 s) 최대 피치 8 · 궤적 0° · 크랩 +5°', r.to, [5.02, 0, 8, 0, 5]);
    is('접지 (400 s): 피치 4 · 롤 1.5 · 기수 5 · 궤적 0 · 크랩 +5 · 접근 최대 롤 3 · 활주로 방향 있음 · (기수−활주로) − (궤적−활주로) = 크랩', r.ld, [4, 1.5, 5, 0, 5, 3, true, 5]);
    is('기준 비움 → 자세 줄 5개 모두 값만 (판정 없음) · 한계 초과 목록 없음 → 줄 없음', r.vd0, [['na', 'na', 'na', 'na', 'na'], 0]);
    is('기준: 이륙 피치 5 ≤ 10 적합 · 롤 0 ≤ 5 · 접지 피치 4 < 하한 5 부적합 · 롤 1.5 ≤ 2 · 크랩 5 > 3 부적합', r.vd1,
      [['이륙 #1', 5, '≤ 10°', 'ok'], ['이륙 #1', 0, '≤ 5°', 'ok'], ['착륙 #1', 4, '5 ~ 12°', 'bad'], ['착륙 #1', 1.5, '≤ 2°', 'ok'], ['착륙 #1', 5, '≤ 3°', 'bad']]);
    is('자편각 −3° → 기수 2° · 크랩 2° ≤ 3 적합', r.var, [2, 2, 'ok']);
    is('목록 해석: 이름·키 · 빈 최소 · 지속 · 구간 · 판정 / 여러 개와 맞는 "고도" · 모르는 항목 · 최소 > 최대 · 모르는 구간은 오류', r.parse.map(x => [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7].replace(/ \(.*$/, '')]),
      [[2, 'eas', null, 140, 1, 'air', 'bad', ''], [3, 'alt_msl', null, 400, 0, 'all', 'bad', ''], [4, '', null, 400, 0, 'all', 'bad', '항목 "고도" 이 여러 개와 맞음'], [5, 'pitch', 0, 8, 0, 'all', 'warn', ''], [6, '', 1, 2, 0, 'all', 'bad', '항목 "없는항목" 을 모름'],
       [7, 'nz', 0, 3, 0, 'all', 'bad', ''], [8, 'roll', -1, 1, 0, 'ground', 'bad', ''], [9, 'roll', 2, 1, 0, 'all', 'bad', '최소 > 최대'], [10, 'pitch', null, 100, 0, 'all', 'bad', '구간 "하늘" 을 모름']]);
    is('초과 구간: EAS 144 > 140 공중 80~400 s · 해발 > 400 m (고도 > 250 m) 130~317 s · 피치 > 8 83~90 s · 지상 롤 1.5 > 1 400~402 s', r.eps,
      [[[80, 400, 'hi', 144]], [[130, 317, 'hi', 450]], [], [[83, 90, 'hi', 9]], [], [], [[400, 402, 'hi', 1.5]], [], []]);
    is('판정 요약 한계 초과 줄: 횟수·최대 · 판정(부적합/주의) · 오류 줄 판정 보류 · 열 없는 nz 는 판정 없음', r.vdx,
      [['1회 · 최대 144', 'bad'], ['1회 · 최대 450', 'bad'], [null, 'hold'], ['1회 · 최대 9', 'warn'], [null, 'hold'], [null, 'na'], ['1회 · 최대 1.5', 'bad'], [null, 'hold'], [null, 'hold']]);
    is('종합 판정 부적합', r.over, 'bad');
    is('분석 기록: 접지 자세 9항목 · 크랩 5 · 한계 초과 9줄 · EAS 1회 · 오류 표시', r.rec, [9, 5, 9, 1, true]);
    is('이착륙 상세에 자세 칸 (크랩각 · 지면 궤적 방향)', r.evt, true);
    is('설정 정리: 자세 기준은 숫자만 · 자편각은 늘 0 (진북, v0.44.3) · 목록 4000자', r.cfg, ['3', 0, 4000]);
    is('JS 오류 없음', pe, []); await pg.close();
  }



  cur = '61 v0.43: 단위 — 기체 제원 km/h (예전 kt 설정 ×1.852) · 풍속 km/h·m/s · 표시';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const old = cleanCfg({ acVs0: 55, acVs1: 60, acVmc: 0, acVref: 75 }), neu = cleanCfg({ acVs0: 100, acSpdKmh: true }), again = cleanCfg(old);
      o.mig = [old.acVs0, old.acVs1, old.acVmc, old.acVref, old.acSpdKmh, neu.acVs0, again.acVs0];
      o.wu = [cleanCfg({}).windUnit, cleanCfg({ windUnit: 'x' }).windUnit, cleanCfg({ windUnit: 'ms' }).windUnit];
      o.lbl = [...document.querySelectorAll('label')].filter(l => /VS0 착륙형상|VREF 기준/.test(l.textContent)).map(l => /km\/h CAS/.test(l.textContent));
      const sel = document.querySelector('[data-cfg="windUnit"]'), acc = document.querySelector('[data-cfg="accXwind"]');
      acc.value = 36; acc.dispatchEvent(new Event('change', { bubbles: true }));
      sel.value = 'ms'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      o.ms = [S.cfg.windUnit, S.cfg.accXwind, [...document.querySelectorAll('.wu')].every(x => x.textContent === 'm/s'), windU().u, +wnd(36).toFixed(2)];
      sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      o.kmh = [S.cfg.accXwind, document.querySelector('.wu').textContent];
      return o; });
    is('예전(kt) 설정 → km/h ×1.852 (0 은 그대로) · 표시 붙음 · 이미 km/h 면 그대로 · 두 번 정리해도 한 번만', r.mig, [101.9, 111.1, 0, 138.9, true, 100, 101.9]);
    is('풍속 단위: 기본 km/h · 모르는 값 → km/h · m/s', r.wu, ['kmh', 'kmh', 'ms']);
    is('기체 제원 칸 이름 km/h CAS', r.lbl, [true, true]);
    is('m/s 로 바꾸면 측풍 상한 36 km/h → 10 m/s · 단위 글자 · 36 km/h = 10 m/s', r.ms, ['ms', 10, true, 'm/s', 10]);
    is('km/h 로 되돌리면 36 · 단위 글자 km/h', r.kmh, [36, 'km/h']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '62 v0.44: 열 분해능 — 직접 입력 · ICD 사전에서 같은 이름 불러오기 · 원시 카운트 × 분해능 · 기억 · 기록';
  {
    // RALT_CNT = 레이더 고도 원시 카운트 (m / 0.25), ALT_X = 고도 공학값 그대로(소수)
    const base = makeFlight();
    const csv = 'RALT_CNT,ALT_X,' + base.head + '\n' + base.rows.map(([t, row]) => {
      const h = t < 80 ? 0 : t < 400 ? Math.min(100, (t - 80) * 2) : 0; return Math.round(h / 0.25) + ',' + (h + 0.37).toFixed(2) + ',' + row; }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
      const chg = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      S.files = []; await loadFiles([new File([A], 'res.csv')]); S.cfg.runways = RW; cfgToUI();
      S.map.radalt = ref(0, 'RALT_CNT'); S.umap.radalt = 'm'; renderMapping(); await runAnalysis();
      const at = t => +sigAt('radalt', S.t0 + t).toFixed(2);
      o.raw = [at(130), $$('[data-res="radalt"]').length, $('[data-res="radalt"]').value, !!$('[data-resicd]')];
      // 직접 입력 0.25
      chg('[data-res="radalt"]', '0.25');
      o.typed = [resTab().RALT_CNT, loadLS('fta.mapping', {}).res, /표본 .*→/.test($('#mapTable').innerText), /RALT_CNT ×0\.25/.test($('#resList').innerText)];
      await runAnalysis(); o.scaled = [at(130), S.sig.radalt.col.includes('분해능×0.25'), analysisRecord().columnRes];
      // 소수가 있는 열에 넣으면 알림
      S.map.alt_msl = ref(0, 'ALT_X'); renderMapping(); chg('[data-res="alt_msl"]', '2');
      o.frac = /소수가 있음/.test($('#mapTable').innerText);
      chg('[data-res="alt_msl"]', ''); o.cleared = resTab().ALT_X === undefined;
      // 1 은 적용 안 함
      chg('[data-res="radalt"]', '1'); o.one = resTab().RALT_CNT === undefined;
      // ICD 사전: 이름이 같은 항목 (괄호 단위 달라도), 비슷한 이름은 안 씀
      ICD.dict = { files: [], list: [{ n: 'RALT_CNT', id: 'R1', d: 'Radar altitude', u: 'm', k: 0.25 }, { n: 'ALT', id: 'A9', d: 'alt', u: 'm', k: 0.5 }, { n: 'GS_MS', id: 'G1', d: 'gs', u: 'm/s', k: 1 }] }; icdIndex(); renderMapping();
      const b0 = $('[data-resicd="radalt"]');
      o.btn = [b0 && b0.textContent, icdResOf('RALT_CNT (m)'), isNaN(icdResOf('FCC.RALT_CNT')), isNaN(icdResOf('GS_MS'))];
      b0.click(); o.one2 = [resTab().RALT_CNT, !$('[data-resicd="radalt"]')];
      chg('[data-res="radalt"]', ''); $('#btnResIcd').click(); o.bulk = [resTab().RALT_CNT, resTab().ALT_X === undefined, /분해능 1개 열/.test(document.body.innerText)];
      // 기억: 다음 파일 (S.res 비우고 저장값에서)
      S.res = null; o.mem = resTab().RALT_CNT;
      // 모두 지우기
      renderMapping(); $('#btnResClr').click(); o.clr = [Object.keys(resTab()).length, $('#resList').innerText];
      o.clean = Object.keys(cleanRes({ a: 0.25, b: 0, c: 'x', d: 1e12, e: -2 }));
      ICD.dict = null; ICD.idx = null;
      return o; }, [csv, RUNWAYS]);
    is('분해능 비움 → 원시 카운트 그대로 (130 s 100 m → 400) · 칸 있음 · ICD 단추 없음', r.raw, [400, 1, '', false]);
    is('직접 입력 0.25 → 열 이름별 저장 · 표본 범위 알림 · 적용 목록', r.typed, [0.25, { RALT_CNT: 0.25 }, true, true]);
    is('분석: 400 × 0.25 = 100 m · 신호 열 이름에 분해능 표시 · 분석 기록 columnRes', r.scaled, [100, true, { RALT_CNT: 0.25 }]);
    is('소수가 있는 열(이미 공학값)에 넣으면 알림', r.frac, true);
    is('비우면 지움 · 1 은 넣지 않음', [r.cleared, r.one], [true, true]);
    is('ICD 단추: 같은 이름 항목의 0.25 · 괄호 단위만 다른 이름도 같음 · "FCC.RALT_CNT" 처럼 조각만 맞는 것과 분해능 1 은 안 씀', r.btn, ['ICD 0.25', 0.25, true, true]);
    is('ICD 단추 누르면 0.25 들어가고 단추 사라짐', r.one2, [0.25, true]);
    is('ICD 사전에서 모두 불러오기: 같은 이름만 (ALT_X ≠ ALT) · 알림', r.bulk, [0.25, true, true]);
    is('다음 파일에도 기억 (fta.mapping.res)', r.mem, 0.25);
    is('모두 지우기', r.clr, [0, '']);
    is('저장값 정리: 0 · 글자 · 너무 큰 값 빼기, 음수 배율은 허용', r.clean, ['a', 'e']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '63 v0.44.2: ESICD "Field Name" · "Resolution" — 제목 줄 · 같은 이름 여러 메시지 · 모든 CSV 열 · 그래프 값 · 이중 계통 #2';
  {
    // ESICD 식 표: 맨 위 제목 줄, 열 = Msg / Word / Field Name / Description / Units / Resolution / Min / Max
    const icd = ['ESICD Rev A - Radar altimeter,,,,,,,',
      'Msg,Word,Field Name,Description,Units,Resolution,Min,Max',
      'M01,1,RALT_CNT,Radar altitude,m,,0,1500',            // 같은 이름 첫 줄은 분해능 빈칸
      'M02,3,RALT_CNT,Radar altitude,m,0.25,0,1500',
      'M02,4,RALT2_CNT,Radar altitude #2,m,0.5,0,1500',
      'M03,1,TEMP_X,Temp,degC,1,-60,80',
      'M03,2,AUX_CNT,Aux,-,2^-2,,'].join('\n') + '\n';
    const base = makeFlight();
    const csv = 'RALT_CNT,RALT2_CNT,AUX_CNT,TEMP_X,' + base.head + '\n' + base.rows.map(([t, row]) => {
      const h = t < 80 ? 0 : t < 400 ? Math.min(100, (t - 80) * 2) : 0;
      return [Math.round(h / 0.25), Math.round(h / 0.5), 40, 15].join(',') + ',' + row; }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([I, A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
      await icdOpen([new File([I], 'esicd.csv')]);
      const t = ICD.tables[0];
      o.tab = [t.headRow, t.use, t.roles.name, t.roles.k, t.roles.desc, t.roles.unit, ICD.dict.list.length, ICD.dict.ver];
      o.res = ['RALT_CNT', 'ralt_cnt', 'RALT_CNT (m)', 'RALT2_CNT', 'AUX_CNT', 'TEMP_X', 'NOPE'].map(h => { const k = icdResOf(h); return isFinite(k) ? k : null; });
      S.files = []; await loadFiles([new File([A], 'flt.csv')]); S.cfg.runways = RW; cfgToUI();
      S.map.radalt = ref(0, 'RALT_CNT'); S.umap.radalt = 'm'; renderMapping();
      o.btn = $('[data-resicd="radalt"]') ? $('[data-resicd="radalt"]').textContent : null;
      $('#btnResIcd').click();   // 열 지정 안 한 열(RALT2_CNT · AUX_CNT)도
      o.bulk = [resTab().RALT_CNT, resTab().RALT2_CNT, resTab().AUX_CNT, resTab().TEMP_X, /ICD 이름 열: Field Name, 분해능 열: Resolution/.test(document.body.innerText)];
      S.extras = [ref(0, 'AUX_CNT')]; renderMapping(); await runAnalysis();
      const at = (k, s) => +sigAt(k, S.t0 + s).toFixed(2);
      o.val = [at('radalt', 130), at('x:' + ref(0, 'AUX_CNT'), 130)];
      // 그래프에 쓰는 값 = 분해능을 곱한 값
      showTab('ts'); await sleep(300);
      const d = $('#tsPlot') && $('#tsPlot').data ? $('#tsPlot').data.find(x => /레이더/.test(x.name || '')) : null;
      o.plot = d ? Math.max(...Array.from(d.y).filter(isFinite)) : null;
      // 이중 계통: #2 열은 그 열의 분해능 (0.5)
      o.c2 = S.sig['c2:radalt'] ? at('c2:radalt', 130) : 'none';
      ICD.dict = null; ICD.idx = null; ICD.all = null; ICD.tables = [];
      return o; }, [icd, csv, RUNWAYS]);
    is('ESICD 표: 제목 줄 건너 2째 줄이 머리줄 · 파라미터 표 · 이름 = Field Name · 분해능 = Resolution · 설명 · 단위 · 5항목 · 사전 ver 2', r.tab,
      [2, 'param', 'Field Name', 'Resolution', 'Description', 'Units', 5, 2]);
    is('분해능 찾기: 같은 이름 둘이면 분해능 있는 것 0.25 · 대소문자·괄호 단위 무시 · #2 0.5 · 2^-2 = 0.25 · 1 과 없는 이름은 없음', r.res, [0.25, 0.25, 0.25, 0.5, 0.25, null, null]);
    is('줄 단추 ICD 0.25', r.btn, 'ICD 0.25');
    is('모두 불러오기: 열 지정 안 한 열까지 · 1 은 안 넣음 · 알림에 ICD 이름 열·분해능 열', r.bulk, [0.25, 0.5, 0.25, undefined, true]);
    is('계산 값 = CSV 값 × 분해능: 레이더 400 × 0.25 = 100 m · 추가 열 40 × 0.25 = 10', r.val, [100, 10]);
    is('그래프 값도 곱한 값 (레이더 최대 100)', r.plot, 100);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '64 v0.44.3: 코드 검토로 고친 것 — 분해능 저장 유지 · 프로필 · 열거값 표 머리줄 · 구분자 · 메시지마다 다른 분해능 · 자편각 0 · 풍속 단위 왕복 · 사전 지우기';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const csv = 'ALT,RALT_CNT,' + makeFlight().head + '\n' + makeFlight().rows.map(([, row]) => '400,400,' + row).join('\n') + '\n';
    const r = await pg.evaluate(async ([A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); S.cfg.resIcd = true; S.res = null; const o = {};
      S.files = []; await loadFiles([new File([A], 'k.csv')]); S.cfg.runways = RW; cfgToUI();
      S.map.radalt = ref(0, 'RALT_CNT'); S.map.alt_msl = ref(0, 'ALT'); renderMapping();
      // 1. 분석(열 지정 다시 저장) 뒤에도 분해능이 저장값에 남음 → 다시 열어도 그대로
      resTab().RALT_CNT = 0.25; saveRes(); readMapping();
      o.keep = [loadLS('fta.mapping', {}).res, (S.res = null, resTab().RALT_CNT)];
      o.prof = !!(currentProfile('x').mapping || {}).res && currentProfile('x').mapping.res.RALT_CNT;
      // 2. 프로필 적용 → 그 프로필의 분해능
      await applyProfile({ mapping: { res: { RALT_CNT: 0.5 } } }); o.apply = resTab().RALT_CNT;
      // 3. 열거값 표: 자료 줄('No')을 머리줄로 잡지 않음 · 제목 줄은 건너뜀
      o.head = [icdHeaderRow([['Enum Group', 'Value', 'Description'], ['BOOL', '0', 'No'], ['BOOL', '1', 'Yes']]),
        icdHeaderRow([['ICD title'], ['Field Name', 'Units', 'Resolution'], ['ALT', 'm', '0.25']])];
      // 4. 세미콜론 구분 + 소수점 쉼표 + 설명 안 쉼표
      const L = ['Field Name;Description;Units;Resolution;Min;Max', 'ALT;Altitude, baro;m;0,25;-1000,0;50000,0', 'SPD;Speed, cas;km/h;0,5;0,0;900,0', 'HDG;Heading, true;deg;0,01;0,0;360,0'];
      o.delim = icdDelim(L);
      await icdOpen([new File([L.join('\n') + '\n'], 'semi.csv')]); o.semi = [ICD.tables[0].roles.name, ICD.tables[0].roles.k, icdResOf('ALT')];
      // 5. 같은 이름이 메시지마다 다른 분해능 (1 · 0.25) → 하나로 정하지 않음, 줄에 고르는 단추 · 모두 불러오기에서 빼고 알림
      ICD.dict = { files: [], tables: [], list: [{ n: 'ALT', m: 'M01', k: 1 }, { n: 'ALT', m: 'M05', k: 0.25 }, { n: 'RALT_CNT', m: 'M02', k: 0.25 }] }; icdIndex();
      Object.keys(resTab()).forEach(h => { resTab()[h] = undefined; }); S.res = {}; renderMapping();
      const bs = $$('[data-resicd="alt_msl"]');
      o.conf = [isNaN(icdResOf('ALT')), icdResAll('ALT').length, bs.map(b => b.textContent), /메시지마다 다름/.test($('#mapTable').innerText)];
      $('#btnResIcd').click(); o.bulk = [resTab().ALT, resTab().RALT_CNT, /메시지마다 분해능이 달라 넣지 않은 열 1개/.test(document.body.innerText)];
      $('[data-resicd="alt_msl"]').click(); o.pick = resTab().ALT;
      // 6. 사전 지우기 → 남은 단추를 눌러도 안 들어감
      renderMapping(); const stale = $('[data-resicd="radalt"]') || (() => { const b = document.createElement('button'); b.dataset.resicd = 'radalt'; b.dataset.k = '0.25'; $('#mapTable').appendChild(b); return b; })();
      delete S.res.RALT_CNT; await icdClear(); stale.click(); o.cleared = [ICD.all, resTab().RALT_CNT];
      // 7. 자편각: 예전에 넣은 값도 0
      o.hdg = [cleanCfg({ hdgVar: 8 }).hdgVar, cleanCfg({}).hdgVar];
      // 8. 풍속 단위 왕복: 15 km/h → m/s → km/h = 15
      const sel = $('[data-cfg="windUnit"]'), acc = $('[data-cfg="accXwind"]'); acc.value = 15; acc.dispatchEvent(new Event('change', { bubbles: true }));
      sel.value = 'ms'; sel.dispatchEvent(new Event('change', { bubbles: true })); const ms = S.cfg.accXwind;
      sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true })); o.wind = [ms, S.cfg.accXwind];
      o.cap = Object.keys(cleanRes(Object.fromEntries(Array.from({ length: 1200 }, (_, i) => ['C' + i, 0.5])))).length;
      return o; }, [csv, RUNWAYS]);
    is('분석·열 지정 저장 뒤에도 분해능 남음 · 다시 읽어도 0.25 · 프로필에 들어감', [r.keep, r.prof], [[{ RALT_CNT: 0.25 }, 0.25], 0.25]);
    is('프로필 적용 → 프로필의 분해능 0.5', r.apply, 0.5);
    is('머리줄: 열거값 표는 첫 줄 그대로 · 제목 줄은 건너 2째 줄', r.head, [0, 1]);
    is('구분자: 세미콜론 + 소수점 쉼표 + 설명 안 쉼표 → ; · Field Name · Resolution · 0,25 = 0.25', [r.delim, r.semi], [';', ['Field Name', 'Resolution', 0.25]]);
    is('메시지마다 다른 분해능: 하나로 정하지 않음 · 2개 · 줄 단추 0.25 (M05) 만 · 알림', r.conf, [true, 2, ['ICD 0.25 (M05)'], true]);
    is('모두 불러오기: 다른 열은 넣고 (RALT_CNT 0.25) 메시지마다 다른 ALT 는 빼고 알림 · 단추로 고르면 0.25', [r.bulk, r.pick], [[undefined, 0.25, true], 0.25]);
    is('ICD 사전 지우기 → 색인도 지움 · 남은 단추로 안 들어감', r.cleared, [null, undefined]);
    is('자편각: 예전에 넣은 8° 도 0 (진북)', r.hdg, [0, 0]);
    is('풍속 단위 왕복 15 km/h → 4.1667 m/s → 15 km/h', r.wind, [4.1667, 15]);
    is('분해능 저장 5000 열까지', r.cap, 1200);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '65 v0.46: 운용성 — 작업 순서 표시줄 · 판정 거르기 · 사이드바 상태 표시 · 시험 판정 카드';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      const flow = () => $$('#flow .fstep').map(b => (b.classList.contains('ok') ? 'ok' : b.classList.contains('cur') ? 'cur' : '-') + (b.getAttribute('aria-disabled') ? 'x' : ''));
      o.f0 = flow();
      $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); });
      o.f1 = flow();
      // 3단계 '분석' 누르면 분석
      $('#flow [data-flow="run"]').click(); await new Promise(res => { const w = () => S.ev && !S.busy ? res() : setTimeout(w, 50); w(); }); await sleep(300);
      o.f2 = [flow(), curTab, /확인 필요 \d/.test($('#flow [data-flow="res"]').textContent)];
      const n = verdictCount(verdictRows()), k = n.bad + n.hold + n.warn;
      o.badge = [$('#tabs [data-tab="ov"] .nb').textContent, $('#tabs [data-tab="ov"] .nb').className, String(k), 'nb nb-' + verdictOverall(n)];
      o.kpi = [$('#ovKpis > div').querySelector('span').textContent, $('#ovKpis > div b').textContent === VD_ST[verdictOverall(n)][0]];
      const vis = () => $$('#vdTable tr.vdr').filter(tr => getComputedStyle(tr).display !== 'none').map(tr => tr.dataset.st);
      const all = vis().length;
      $('#ovVerdict [data-vdf="issue"]').click(); const iss = vis();
      $('#ovVerdict [data-vdf="ok"]').click(); const ok = vis();
      $('#ovVerdict [data-vdf="ok"]').click(); const back = vis().length;          // 같은 단추 다시 = 전체
      $('#ovVerdict [data-vdf="issue"]').click(); renderVerdict(); const kept = [$('#vdTable').dataset.f, $('#ovVerdict [data-vdf="issue"]').classList.contains('on')];
      o.filt = [all === n.ok + n.warn + n.bad + n.hold + n.na, iss.length === k && iss.every(s => ['bad', 'hold', 'warn'].includes(s)), ok.length === n.ok && ok.every(s => s === 'ok'), back === all, kept];
      // 보고서용 판정 표는 거르지 않음 (단추 없음)
      o.rep = [/data-vdf/.test(verdictHtml(verdictRows(), { report: true })), /data-f=/.test(verdictHtml(verdictRows(), { report: true }))];
      // 시험 판정 카드 → 판정 요약 / 5단계 보고서
      showTab('ts'); $('#ovKpis .vk') && showTab('ov'); $('#ovKpis .vk').click(); o.card = curTab;
      window.open = () => null;   // 팝업 막힘 → 알림만
      $('#flow [data-flow="rep"]').click(); await sleep(100); o.f3 = flow();
      return o; });
    is('작업 순서: 처음 = 1단계만 할 수 있음', r.f0, ['cur', '-x', '-x', '-x', '-x']);
    is('파일 연 뒤: 열기 ✓ · 열 지정 자동 ✓ · 다음 = 분석', r.f1, ['ok', 'ok', 'cur', '-x', '-x']);
    is('분석 단계 누르면 분석 → 개요 · 결과 확인 ✓ · 다음 = 보고서 · 확인 필요 개수', r.f2, [['ok', 'ok', 'ok', 'ok', 'cur'], 'ov', true]);
    is('사이드바 개요 표시 = 확인 필요 개수 · 색 = 종합 판정', [r.badge[0], r.badge[1]], [r.badge[2] === '0' ? '✓' : r.badge[2], r.badge[3]]);
    is('개요 첫 카드 = 시험 판정', r.kpi, ['시험 판정', true]);
    is('판정 거르기: 전체 · 확인 필요만 · 적합만 · 다시 누르면 전체 · 다시 그려도 유지', r.filt, [true, true, true, true, ['issue', true]]);
    is('보고서 판정 표에는 거르기 단추 없음', r.rep, [false, false]);
    is('시험 판정 카드 → 개요 판정', r.card, 'ov');
    is('보고서 만들면 5단계 ✓', r.f3, ['ok', 'ok', 'ok', 'ok', 'ok']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '66 v0.47: 그래프 선 색 — 검사한 8색 · 라이트/다크 같은 순서 · 9번째부터 선 모양 바꿈';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
      const cols = () => $('#tsPlot').data.filter(d => d.type === 'scatter' && d.line && d.name && !/^(이|접|착)/.test(d.name)).map(d => d.line.color);
      showTab('ts'); await sleep(400); const L = cols();
      $('#themeSeg [data-theme="dark"]').click(); await sleep(600); const D = cols();
      $('#themeSeg [data-theme="light"]').click(); await sleep(300);
      o.pal = [SERIES_COLORS.light.length, SERIES_COLORS.dark.length, MAC_COLORS === SERIES_COLORS];
      // 처음 그린 선 색 = 팔레트 앞쪽 (라이트) · 다크에서는 같은 칸의 다크 색
      o.first = [L[0], D[0], SERIES_COLORS.light.indexOf(L[0]) === SERIES_COLORS.dark.indexOf(D[0]) && SERIES_COLORS.light.indexOf(L[0]) >= 0];
      o.inPal = [L.filter(c => SERIES_COLORS.light.includes(c)).length > 3, D.filter(c => SERIES_COLORS.dark.includes(c)).length > 3, D.every(c => !SERIES_COLORS.light.includes(c) || SERIES_COLORS.dark.includes(c))];
      // 9번째 신호: 같은 색이 돌아오면 선 모양이 다름
      const div = document.createElement('div'); div.style.width = '800px'; document.body.appendChild(div);
      const T = Float64Array.from({ length: 50 }, (_, i) => i), ser = Array.from({ length: 10 }, (_, i) => ({ key: 'k' + i, panel: 1, axis: 'L1', name: 'S' + i, unit: 'm', T, Y: Float64Array.from(T, t => t + i) }));
      stackPlot(div, ser, {}); await sleep(200);
      o.lap = [ser[0].color === ser[8].color, ser[0].dash !== ser[8].dash, ser[1].color === ser[9].color, ser[1].dash !== ser[9].dash];
      div.remove(); return o; });
    is('팔레트 8색 · 라이트/다크 · Plotly 기본 순서 = 같은 팔레트', r.pal, [8, 8, true]);
    is('첫 선: 라이트/다크가 같은 칸의 색', r.first[2], true);
    is('시간 그래프 선 = 팔레트 색 · 다크에서는 다크 색', r.inPal, [true, true, true]);
    is('9 · 10번째 신호: 1 · 2번째와 같은 색이면 선 모양이 다름', r.lap, [true, true, true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '67 v0.50: 이착륙 — 경로 구간(이륙대기 ~ 반대 EOR + 216 m · 진입 EOR − 216 m ~ 정지) · AGL · RALT · 이륙 정보 · 바람 m/s · ÷10 선 · 제한 빨간선 · ICD 자동 끔';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      o.icdDef = [DEF_CFG.resIcd, $('#btnResIcd').hidden];
      $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
      const g = S.grid, V = g.v;
      // AGL: 활주로 중앙점 고도 입력 → 그 값, 비우면 자료 추정
      const est = rwyElev(S.ev.TO[0]);
      S.cfg.runways[0].elev = '170.5'; renderRunwayUI(); await runAnalysis();
      const e = S.ev.TO[0], inp = rwyElev(e);
      o.agl = [est.src, Math.abs(est.v - 175) < 1.5, inp.v, inp.src, e.rwy.elev];
      Object.assign(S.cfg, { wlCross: 8, wlHead: 15, wlTail: 5 });
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(700);
      const P = $('#evtProf')._prof, D = $('#evtProf').data, F = evtFrame(e, 0, g.N - 1);
      const ag = D.find(t => /^AGL/.test(t.name));
      o.to = [P.aName, P.bName, P.a === (atoSeg(e) || { a: e.pts.r_brake.i }).a, F.pos(P.b).along >= F.len + 216, F.pos(P.b - 1).along < F.len + 216, D.filter(t => t.yaxis === 'y2').map(t => t.name.split(' ')[0]).join('|'), /170\.5/.test(ag.name)];
      // AGL 값 = WGS84 − 170.5
      o.aglVal = Math.abs(ag.y[0] - (V.alt_wgs[P.a] - 170.5)) < 1e-6;
      // 이륙 정보
      const TI = toInfo(e), mains = ['wow_l', 'wow_r'].map(k => e.wh[k].t);
      o.info = [TI.aName, TI.main.t === Math.max(...mains), Math.abs(TI.main.gs - distGS(TI.a, TI.main.i)) < 1e-9, V.radalt[TI.r15.i] >= 15 && V.radalt[TI.r15.i - 1] < 15,
        Math.abs(TI.hold.along - rwyPos(e.rwy, V.lat[TI.a], V.lon[TI.a], e.dir).along) < 1e-9, /이륙 정보/.test($('#tab-evt').innerText), /기준점 \(자동이륙 시작\) ↔ 활주로 EOR/.test($('#tab-evt').innerText)];
      const R = analysisRecord().results.takeoffs[0];
      o.rec = [!!R.takeoffInfo.mainOff, !!R.takeoffInfo.ralt15, !!R.takeoffInfo.holdToEor, R.agl.elev, R.agl.src];
      // 바람 그래프: m/s · 대기속도 ÷ 10 (두 칸, 범례 하나) · 제한 빨간 선 4개
      const W = $('#evtWind'), WL = W.layout, sc = W.data.filter(d => /대기속도 × 10/.test(d.name));
      o.wind = [/m\/s/.test(WL.yaxis.title.text), /m\/s/.test(WL.yaxis2.title.text), sc.length, sc.filter(d => d.showlegend).length,
        WL.shapes.filter(s => s.line && s.line.color === '#ff3b30').map(s => s.y0).sort((a, b) => a - b).join(','), W.data.some(d => /RALT × 10/.test(d.name))];
      // 착륙: 진입 EOR − 216 m ~ 착륙활주 끝(정지 없음) · RALT ÷ 10
      $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(700);
      const l = S.ev.LD[0], Q = $('#evtProf')._prof, F2 = evtFrame(l, 0, g.N - 1), W2 = $('#evtWind');
      o.ld = [Q.aName, F2.pos(Q.a).along >= -216, F2.pos(Q.a - 1).along < -216, Q.b === (l.stop ? l.stop.i : l.E),
        W2.data.filter(d => /RALT × 10/.test(d.name)).length, W2.data.filter(d => /대기속도 × 10/.test(d.name)).length];
      const rd = W2.data.find(d => /RALT × 10/.test(d.name)), mid = Math.round(rd.y.length / 2);
      o.raScale = Math.abs(rd.customdata[mid] - rd.y[mid] * 10) < 1e-9 && Math.max(...rd.y.filter(isFinite)) < 61;
      // ICD 자동 조회: 기본 끔 → 줄 단추 없음, 켜면 단추 보임
      showTab('map'); o.icd = [S.cfg.resIcd, $$('[data-resicd]').length, $('#btnResIcd').hidden];
      $('#resIcdOn').checked = true; $('#resIcdOn').dispatchEvent(new Event('change')); o.icdOn = [S.cfg.resIcd, $('#btnResIcd').hidden];
      o.clean = [cleanCfg({ wlCross: -3 }).wlCross, cleanCfg({ wlHead: 500 }).wlHead, cleanCfg({ runways: [{ lat1: 1, lon1: 2, lat2: 1.01, lon2: 2, elev: '12.5<' }] }).runways[0].elev];
      return o; });
    is('ICD 분해능 자동 조회: 기본 끔 · 불러오기 단추 숨김', r.icdDef, [false, true]);
    is('AGL 기준: 비우면 자료 추정(약 175 m) · 활주로 설정 170.5 입력하면 그 값', r.agl, ['자료 추정 (지상 활주 WGS84 − RALT)', true, 170.5, '활주로 설정', 170.5]);
    is('이륙 경로: 자동이륙 시작 (v0.63, 예전 이륙대기) → 반대쪽 EOR + 216 m 처음 넘는 점 · 높이 칸 RALT · AGL · 이름에 중앙 고도', r.to, ['자동이륙 시작', '반대쪽 EOR + 216 m', true, true, true, 'RALT|AGL', true]);
    is('AGL = WGS84 고도 − 활주로 중앙 170.5 m', r.aglVal, true);
    is('이륙 정보: 기준점 (v0.64 자동이륙 시작, 예전 브레이크 해제) · 주륜 좌·우 모두 떨어진 시각 · GS 적분 거리 · RALT 15 m 첫 점 · 기준점 ↔ EOR 거리 · 화면 표시', r.info, ['자동이륙 시작', true, true, true, true, true, true]);
    is('분석 기록: 이륙 정보 · AGL 기준', r.rec, [true, true, true, 170.5, '활주로 설정']);
    is('바람 그래프: m/s · 대기속도 × 10 두 칸(범례 1) · 빨간 선 −8,−5,8,15 · 이륙은 RALT 없음', r.wind, [true, true, 2, 1, '-8,-5,8,15', false]);
    is('착륙: 진입 EOR − 216 m 넘는 점부터 · 정지(없으면 활주 끝)까지 · RALT × 10 · 대기속도 × 10 각 두 칸', r.ld, ['진입 EOR − 216 m', true, true, true, 2, 2]);
    is('RALT ÷ 10 로 그림 (마우스 글 = × 10 값)', r.raScale, true);
    is('열 지정 표: ICD 줄 단추 없음 · 켜면 불러오기 단추 보임', [r.icd, r.icdOn], [[false, 0, true], [true, false]]);
    is('설정 정리: 제한치 음수 → 0 · 100 넘으면 100 · 활주로 고도 숫자만', r.clean, [0, 100, '12.5']);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '68 v0.49: 레이더 고도계 측정 상한 610 m — 넘는 값은 분석 자료에서 뺌';
  {
    const base = makeFlight(), H = base.head.split(','), iRA = H.indexOf('RAD_ALT');
    // 200~260 s: 레이더 고도가 650~900 m (참값 아님) — 그 밖은 원래 값
    const bad = t => t >= 200 && t < 260;
    const csv = base.head + '\n' + base.rows.map(([t, row]) => { if (!bad(t)) return row; const c = row.split(','); c[iRA] = (650 + (t - 200) * 4).toFixed(2); return c.join(','); }).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      S.files = []; await loadFiles([new File([A], 'ra.csv')]); S.cfg.runways = RW; cfgToUI();
      o.def = [S.cfg.raMax, +$('[data-cfg="raMax"]').value];
      await runAnalysis();
      const s = S.sig.radalt, g = S.grid, V = g.v, at = t => V.radalt[Math.round((S.t0 + t - g.t[0]) / g.dt)];
      o.sig = [Math.max(...s.v) <= 610, S.raCut.radalt.dropped > 0, S.raCut.radalt.segs.length, +S.raCut.radalt.segs[0].t0.toFixed(0) - +S.t0.toFixed(0)];
      o.grid = [isNaN(at(200)), isNaN(at(230)), isNaN(at(259.9)), isFinite(at(150)), isFinite(at(300)), Array.from(V.radalt).every(v => !(v > 610))];
      o.ev = [S.ev.TO.length, S.ev.LD.length];
      o.q = S.quality.rows.some(q => q.item === '레이더 고도 측정 상한' && /610 m 초과/.test(q.value));
      const R = analysisRecord(); o.rec = !!(R.results.dataValidity && R.results.dataValidity.radaltMax && R.results.dataValidity.radaltMax.radalt.limit === 610);
      // 상한 0 = 끔 → 값 그대로
      const el = $('[data-cfg="raMax"]'); el.value = 0; el.dispatchEvent(new Event('change', { bubbles: true })); cfgFromUI(); await runAnalysis();
      o.off = [S.cfg.raMax, Math.max(...S.sig.radalt.v) > 610, Object.keys(S.raCut).length];
      o.clean = [cleanCfg({ raMax: -5 }).raMax, cleanCfg({}).raMax, cleanCfg({ raMax: 'x' }).raMax];
      return o; }, [csv, RUNWAYS]);
    is('설정 기본 610 m · 화면 칸', r.def, [610, 610]);
    is('신호: 610 m 넘는 샘플 뺌 · 1곳 · 200 s 부터', r.sig, [true, true, 1, 200]);
    is('공통 시간축: 뺀 구간(200~260 s)은 보간 없이 비움 · 밖은 값 있음 · 610 넘는 값 없음', r.grid, [true, true, true, true, true, true]);
    is('이착륙 그대로 찾음', r.ev, [1, 1]);
    is('품질 탭 · 분석 기록에 남김', [r.q, r.rec], [true, true]);
    is('상한 0 = 끔 → 값 그대로', r.off, [0, true, 0]);
    is('설정 정리: 음수 → 0 · 없으면 610 · 글자 → 610', r.clean, [0, 610, 610]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '69 v0.51: 분해능 표 CSV 가져오기 · 내보내기 (ESICD 정리표) · 기체 프로필 판 번호';
  {
    const base = makeFlight(), H = base.head.split(','), iRA = H.indexOf('RAD_ALT');
    // 레이더 고도 열을 원시 카운트(÷0.25)로, 열 이름은 'RAD_ALT' 그대로
    const csv = base.head + '\n' + base.rows.map(([, row]) => { const c = row.split(','); c[iRA] = Math.round(+c[iRA] / 0.25); return c.join(','); }).join('\n') + '\n';
    // ESICD 정리표: 제목 줄 + 머리줄(Field Name · Resolution · Units · Offset · Message), 괄호 단위 이름, 분해능 1, 메시지마다 다른 이름, 세미콜론 아님
    const tbl = '﻿ESICD 정리표 (fta_esicd)\n\nMessage,Field Name,Resolution,Units,Offset\nM1,rad_alt (m),0.25,m,0\nM1,EAS,1,km/h,0\nM2,PITCH,0.01,deg,0\nM3,PITCH,0.02,deg,0\nM4,"FUEL, L",0.5,kg,10\nM4,BAD,x,,\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async ([A, T, RW]) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      S.files = []; await loadFiles([new File([A], 'raw.csv')]); S.cfg.runways = RW; cfgToUI();
      o.btn = [!!$('#btnResImp') && !$('#btnResImp').hidden, !!$('#btnResExp')];
      const P = resTableParse(T);
      o.parse = [P.nameCol, P.kCol, Object.keys(P.map).sort().join('|'), P.conf.join('|'), P.one, P.bad, P.off];
      // 파일 선택으로 가져오기 (실제 단추 경로)
      const dt = new DataTransfer(); dt.items.add(new File([T], 'esicd_res.csv', { type: 'text/csv' })); const inp = $('#resFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
      await new Promise(res => { const w = () => resTab().RAD_ALT ? res() : setTimeout(w, 50); setTimeout(w, 50); });
      o.tab = [resTab()['rad_alt (m)'], resTab().RAD_ALT, resTab().PITCH === undefined, resTab()['FUEL, L'], resTab().EAS === undefined];
      o.ui = $('[data-res="radalt"]') ? +$('[data-res="radalt"]').value : null;
      { const m = $('#msg').textContent; o.msg = /2개 이름/.test(m) && /열 1개에 적용 \(RAD_ALT\)/.test(m) && /달라 넣지 않음 1개 \(PITCH\)/.test(m) && /오프셋/.test(m); }
      await runAnalysis();
      o.val = Math.max(...S.sig.radalt.v) < 2000;         // 원시 카운트 그대로면 4배
      // 내보내기 → 지우고 → 다시 가져오기 = 같음
      const X = resExportCsv(); o.exp = [X.startsWith('﻿Field Name,Resolution'), /"FUEL, L",0\.5/.test(X)];
      const srt = o2 => JSON.stringify(Object.entries(o2).sort()), before = srt(resTab()); S.res = {}; saveRes(); resImport(X); o.round = srt(resTab()) === before;
      o.saved = loadLS('fta.mapping', {}).res.RAD_ALT;
      // 이름 · 분해능 두 열만 (머리줄 없음)
      o.plain = resTableParse('A1,0.5\nB2,2\n').map;
      let err = ''; try { resTableParse('just text\nno numbers\n'); } catch (e) { err = e.message; } o.err = /이름 열과 분해능 열/.test(err);
      // 프로필 판 번호: 저장할 때마다 +1, 분석 기록에 프로필 이름 · 판 · 분해능
      $('#profName').value = '시험기'; $('#profSave').click(); $('#profName').value = '시험기'; $('#profSave').click();
      const pf = profiles()['시험기']; o.rev = [pf.rev, pf.mapping.res.RAD_ALT, /판 2/.test($('#profInfo').textContent)];
      const R = analysisRecord(); o.rec = [R.profile.name, R.profile.rev, R.profile.mapping.res.RAD_ALT];
      return o; }, [csv, tbl, RUNWAYS]);
    is('열 지정 옵션에 분해능 표 가져오기 · 내보내기 단추', r.btn, [true, true]);
    is('ESICD 정리표 읽기: 제목 줄 건너 머리줄 · 이름/분해능 열 · 분해능 1 뺌 · 메시지마다 다른 PITCH 뺌 · 글자 1 · 오프셋 1', r.parse, ['Field Name', 'Resolution', 'FUEL, L|rad_alt (m)', 'PITCH', 1, 1, 1]);
    is('가져오기: ICD 이름 · 대소문자 · 괄호 단위만 다른 파일 열(RAD_ALT)에도 넣음 · PITCH · EAS 안 넣음', r.tab, [0.25, 0.25, true, 0.5, true]);
    is('열 지정 표 분해능 칸 · 알림', [r.ui, r.msg], [0.25, true]);
    is('분석: 원시 카운트 × 0.25', r.val, true);
    is('내보내기 CSV (BOM · 머리줄 · 따옴표) → 다시 가져오면 같음 · 열 지정 저장값에 들어감', [...r.exp, r.round, r.saved], [true, true, true, 0.25]);
    is('머리줄 없는 두 열 표 · 못 읽는 표는 오류', [r.plain, r.err], [{ A1: 0.5, B2: 2 }, true]);
    is('기체 프로필 판 번호: 두 번 저장 → 판 2 · 분해능 포함 · 화면 표시', r.rev, [2, 0.25, true]);
    is('분석 기록: 프로필 이름 · 판 · 분해능', r.rec, ['시험기', 2, 0.25]);
    // v0.51.1: ESICD Access 파일(.accdb) 그대로 가져오기
    const acc = fs.readFileSync(path.join(FIX, 'esicd_sample.accdb')).toString('base64');
    const ra = await pg.evaluate(async b => {
      S.res = {}; saveRes();
      const u8 = Uint8Array.from(atob(b), c => c.charCodeAt(0)), t0 = performance.now();
      const dt = new DataTransfer(); dt.items.add(new File([u8], 'ESICD.accdb')); const inp = $('#resFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
      await new Promise(res => { const w = () => resTab().NV_P1 || /분해능 표 오류/.test($('#msg').textContent) ? res() : setTimeout(w, 50); setTimeout(w, 50); });
      const T = resTab(), m = $('#msg').textContent;
      return [T.NV_P1, T.RA_HT, T.AD_VE, T.LG_S1 === undefined, T.AD_HB === undefined, Object.keys(T).length > 2000, /TB_PARAMETER/.test(m), !ICD.idx, Math.round(performance.now() - t0) < 20000];
    }, acc);
    is('ESICD Access(.accdb) 그대로: 이름 · LSB 표만 읽어 분해능 (1 · BIT 뺌) · 알림에 표 이름 · ICD 사전은 안 만듦', ra, [1e-7, 0.1, 0.1, true, true, true, true, true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '70 v0.52: 이륙 포기(U1490(e) · U1492) · 복행(U1490(f) · USAR 77) · 착륙 퍼포이징 · 지상 루프(USAR 75(c)) · 대기속도 교정 완료 표시';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
      // 표본 비행: 이륙 포기 · 복행 없음 (오탐 없음), 착륙 동역학 계산됨, 기록에 rejectGoAround 없음
      const l0 = S.ev.LD[0], d0 = ldDyn(l0);
      o.sample = [S.ev.RTO.length, S.ev.GA.length, !!d0.porp, !!d0.gloop, 'rejectGoAround' in analysisRecord().results, !!analysisRecord().results.landings[0].dynamics];
      // 교정 완료 표시 (기본 켬) → 끄면 교정 전
      const vr = () => verdictRows().filter(x => /접근 속도/.test(x.item)).map(x => /교정 완료 \(USAR 1323\)/.test(x.basis) ? '완료' : /교정 전/.test(x.basis) ? '전' : '?')[0];
      o.cal = [DEF_CFG.asCal, vr()]; S.cfg.asCal = false; o.cal.push(vr()); S.cfg.asCal = true;
      const G = S.ev.TO[0].rwy, keep = { grid: S.grid, ev: S.ev }, cfg0 = Object.assign({}, S.cfg);
      const mk = (T, fn) => { const dt = 0.1, N = Math.round(T / dt) + 1, t = new Float64Array(N), v = {}; for (let i = 0; i < N; i++) t[i] = i * dt; fn(t, v, N); return { N, dt, hz: 10, t, v }; };
      const at = s => [G.la1 + (G.la2 - G.la1) * s / G.len, G.lo1 + (G.lo2 - G.lo1) * s / G.len];
      // ① 이륙 포기: 브레이크 해제 t=10 · 자동이륙(0x52) → 2 m/s² 가속 → t=30 이륙중지(0x58) · 4 m/s² 감속 → t=40 정지. 시작점 = 활주로 1번 끝 + 100 m
      //    그 뒤 t=60~ 고속활주(0x51, 최대 70 km/h)는 빼야 함
      S.grid = mk(100, (t, v, N) => { for (const k of ['gs', 'mode', 'brake', 'lat', 'lon']) v[k] = new Float64Array(N);
        for (let i = 0; i < N; i++) { const x = t[i]; let gs = 0, s = 0, m = 80;
          if (x >= 10 && x < 30) { gs = 2 * (x - 10); s = (x - 10) ** 2; m = 82; } else if (x >= 30 && x < 40) { gs = 40 - 4 * (x - 30); s = 400 + 40 * (x - 30) - 2 * (x - 30) ** 2; m = 88; } else if (x >= 40) { s = 600; m = 88; }
          if (x >= 60) { m = 81; const y = x - 60; gs = y < 10 ? 1.944 * y : y < 20 ? 19.44 - 1.944 * (y - 10) : 0; }
          v.gs[i] = gs * 3.6; v.mode[i] = m; v.brake[i] = x >= 10 ? 1 : 0; [v.lat[i], v.lon[i]] = at(100 + s); } });
      Object.assign(S.cfg, { atoMode: '82', rtoMode: '', rtoGs: 60, brakeRel: 1, rollGs: 30, stopGs: 30, fullStopGs: 5, accAsd: 0 });
      S.ev = { st: new Int8Array(S.grid.N).fill(1), TO: [], LD: [] }; extraEvents();
      const R1 = S.ev.RTO[0], g = S.grid, T = i => +g.t[i].toFixed(2);
      o.rto = [S.ev.RTO.length, R1.aBy, T(R1.a), R1.dBy, T(R1.d), R1.sName, T(R1.s), +R1.vDec.toFixed(1), +R1.vmax.toFixed(1), R1.est, R1.dir];
      o.rtoNum = [Math.abs(R1.asd - 600) < 1, Math.abs(R1.stopDist - 200) < 1, Math.abs(R1.decel - 4) < 0.05, Math.abs(R1.remain - (G.len - 700)) < 2, Math.abs(R1.maxCross) < 0.5];
      S.cfg.accAsd = 500; let V = verdictRows().filter(x => x.ev === '이륙 포기 #1');
      o.rtoRows = V.map(x => x.st).join(','); o.rtoBasis = V.every(x => /USAR U1490\(e\) · U1492/.test(x.basis));
      S.cfg.accAsd = 700; o.rtoAsdOk = verdictRows().find(x => x.ev === '이륙 포기 #1' && /가속-정지/.test(x.item)).st;
      // 방식 신호 없으면 추정 (고속활주도 이륙 포기로 잡힘: 70 km/h ≥ 60)
      delete S.grid.v.mode; extraEvents(); o.rtoNoMode = [S.ev.RTO.length, S.ev.RTO.every(x => x.est)];
      // ② 복행: RALT 150 m 에서 3 m/s 강하 → t=40 복행 방식(0x54) 30 m → t=45 최저 25 m → 4 m/s 상승 (GS 216 km/h)
      //    t=80 165 m → 3 m/s 강하 → t=125 최저 30 m (방식 신호 없음) → 2 m/s 상승
      const hf = x => x < 40 ? 150 - 3 * x : x < 45 ? 30 - (x - 40) : x < 80 ? 25 + 4 * (x - 45) : x < 125 ? 165 - 3 * (x - 80) : x < 180 ? 30 + 2 * (x - 125) : 140;
      S.grid = mk(200, (t, v, N) => { for (const k of ['gs', 'mode', 'radalt']) v[k] = new Float64Array(N);
        for (let i = 0; i < N; i++) { v.gs[i] = 216; v.radalt[i] = hf(t[i]); v.mode[i] = t[i] >= 40 && t[i] < 60 ? 84 : 85; } });
      Object.assign(S.cfg, { gaMode: '', gaMaxH: 60, gaClimb: 30, gaGrad: 3.3, gaMinH: 0, acDh: 20 });
      S.ev = { st: new Int8Array(S.grid.N).fill(0), TO: [], LD: [] }; extraEvents();
      const A = S.ev.GA, G2 = S.grid;
      o.ga = A.map(a => [a.by.slice(0, 5), a.ini >= 0 ? +G2.t[a.ini].toFixed(1) : null, +G2.t[a.m].toFixed(1), +a.hMin.toFixed(2), isFinite(a.loss) ? +a.loss.toFixed(2) : null, +G2.t[a.k2].toFixed(1), +a.dist.toFixed(1), +a.grad.toFixed(3)]);
      V = verdictRows(); o.gaRows = ['복행 #1', '복행 #2'].map(n => V.filter(x => x.ev === n).map(x => x.st).join(','));
      o.gaBasis = V.filter(x => /^복행/.test(x.ev)).every(x => /USAR U1490\(f\)|USAR 77/.test(x.basis));
      S.cfg.gaGrad = 4; o.gaGrad4 = verdictRows().filter(x => /상승 구배/.test(x.item)).map(x => x.st).join(',');
      S.cfg.gaMinH = 28; o.gaMinH = verdictRows().filter(x => /최저 높이/.test(x.item)).map(x => x.st).join(',');
      const rec = rtoGaRec(); o.gaRec = [rec.ga.length, rec.ga[0].gradient, rec.ga[1].hStart];
      // 땅에 닿으면(지상 구간) 복행 아님: 최저점 근처를 지상으로
      S.ev.st.fill(1, Math.round(124 / 0.1), Math.round(126 / 0.1)); extraEvents(); o.gaTouch = S.ev.GA.length;
      // ③ 퍼포이징 · 지상 루프: 표본 착륙 접지 T0 부터 피치 3·sin(2πt/4) 3주기 + 기수 6 °/s 로 30° 돌아감
      S.grid = keep.grid; S.ev = keep.ev; Object.assign(S.cfg, cfg0);
      const e = { type: 'ld', k: 9, pts: { D: { t: l0.pts.D.t } }, D: l0.D, E: lowerBound(S.grid.t, l0.pts.D.t + 20), stop: null, bounce: { n: 1 }, rwy: l0.rwy, dir: l0.dir };
      const T0 = e.pts.D.t, rh = e.dir > 0 ? e.rwy.hdg : (e.rwy.hdg + 180) % 360, n = 300, tt = new Float64Array(n), pv = new Float64Array(n), hv = new Float64Array(n);
      for (let i = 0; i < n; i++) { const x = i * 0.1; tt[i] = T0 + x; pv[i] = x <= 12 ? 3 * Math.sin(2 * Math.PI * x / 4) : 0; hv[i] = (rh + (x < 5 ? 0 : x < 10 ? 6 * (x - 5) : 30) + 360) % 360; }
      const sp = S.sig.pitch, sh = S.sig.hdg;
      S.sig.pitch = Object.assign({}, sp, { t: tt, v: pv, n }); S.sig.hdg = Object.assign({}, sh || {}, { t: tt, v: hv, n });
      const d = ldDyn(e);
      o.dyn = [d.porp.swings, d.porp.cycles, +d.porp.maxPP.toFixed(1), +d.gloop.rate.toFixed(2), +d.gloop.dev.toFixed(1)];
      const rows = []; ldDynRows((ev, ee, item, val, U, unit, lim, st, basis) => rows.push([item.split(':')[0], st, /USAR 75\(c\)/.test(basis)]), '착륙 #9', e);
      o.dynRows = rows;
      // 기수 내림 한 번(5° → 0°)은 퍼포이징 아님
      for (let i = 0; i < n; i++) pv[i] = Math.max(0, 5 - i * 0.1); e._dyn = null; o.derot = ldDyn(e).porp.swings;
      S.sig.pitch = sp; if (sh) S.sig.hdg = sh; else delete S.sig.hdg;
      // 설정 정리 · 화면
      o.clean = [cleanCfg({ rtoMode: '0x58' }).rtoMode, cleanCfg({ gaMode: '0X54' }).gaMode, cleanCfg({ porpAmp: -1 }).porpAmp, cleanCfg({ gaGrad: 'x' }).gaGrad];
      await runAnalysis(); showTab('evt'); $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(300);
      o.ui = [/퍼포이징/.test($('#tab-evt').innerText), /지상 루프/.test($('#tab-evt').innerText), !!$('[data-cfg="rtoMode"]'), !!$('[data-cfg="asCal"]') && $('[data-cfg="asCal"]').checked];
      return o; });
    is('표본 비행: 이륙 포기 0 · 복행 0 · 착륙 퍼포이징·지상 루프 계산 · 기록에 rejectGoAround 없음 · landings.dynamics 있음', r.sample, [0, 0, true, true, false, true]);
    is('대기속도 교정 완료(USAR 1323) 기본 켬 → 근거 "교정 완료", 끄면 "교정 전"', r.cal, [true, '완료', '전']);
    is('이륙 포기: 1건(고속활주 0x51 뺌) · 시작 브레이크 해제 10 s · 결심 이륙중지 방식 30 s · 정지 39.7 s · 결심 GS 144 · 방식 신호 있음 · 1→2 방향',
      r.rto, [1, '브레이크 해제', 10, '이륙중지 방식 진입', 30, '정지', 39.7, 144, 144, false, 1]);
    is('이륙 포기 손계산: 가속-정지 600 m · 정지 거리 200 m · 감속 4 m/s² · 남은 활주로 = 길이 − 700 m · 중심선 편차 0', r.rtoNum, [true, true, true, true, true]);
    is('이륙 포기 판정 줄: 결심속도 정보 · 가속-정지 600 > 500 부적합 · 남은 활주로 적합 · 중심선(폭 절반) 적합 · 근거 U1490(e) · U1492', [r.rtoRows, r.rtoBasis], ['na,bad,ok,ok', true]);
    is('가속-정지 상한 700 m → 적합', r.rtoAsdOk, 'ok');
    is('방식 신호 없으면 고속활주도 잡고 "추정" 표시', r.rtoNoMode, [2, true]);
    is('복행 2건: (1) 방식 40 s 30 m → 최저 45 s 25 m · 손실 5 m · +30 m 52.5 s · 450 m · 6.667 % (2) 높이로 125 s 30 m → 140 s · 900 m · 3.333 %',
      r.ga, [['복행 방식', 40, 45, 25, 5, 52.5, 450, 6.667], ['높이로 찾', null, 125, 30, null, 140, 900, 3.333]]);
    is('복행 판정 줄: #1 시작 높이 30 ≥ DH 20 적합 · 최저 적합 · 구배 적합 / #2 시작 높이 없음 · 최저 · 구배 3.333 ≥ 3.3', r.gaRows, ['ok,ok,ok', 'na,ok,ok']);
    is('복행 근거 U1490(f) · USAR 77', r.gaBasis, true);
    is('구배 하한 4 % → #1 적합 · #2 부적합', r.gaGrad4, 'ok,bad');
    is('최저 높이 하한 28 m → #1(25) 부적합 · #2(30) 적합', r.gaMinH, 'bad,ok');
    is('분석 기록 rejectGoAround.ga: 2건 · 구배 · 방식 없으면 시작 높이 null', r.gaRec, [2, 6.6667, null]);
    is('최저점에서 땅에 닿으면 복행 아님 (1건만)', r.gaTouch, 1);
    is('퍼포이징: 3·sin 3주기 → 확정 오르내림 5번 = 2주기 · 최대 6° · 지상 루프 6 °/s · 활주로 방향 차이 30°', r.dyn, [5, 2, 6, 6, 30]);
    is('75(c) 줄: 퍼포이징 2주기 ≥ 2 주의 · 변화율 6 ≤ 10 적합 · 방향 차이 30 > 15 주의 · 근거 USAR 75(c)', r.dynRows, [['퍼포이징', 'warn', true], ['지상 루프', 'ok', true], ['지상 루프', 'warn', true]]);
    is('접지 뒤 기수 내림 한 번은 퍼포이징 0번', r.derot, 0);
    is('설정 정리: 16진 방식 값 → 10진 · 음수 → 0 · 글자 → 기본', r.clean, ['88', '84', 0, 3.3]);
    is('화면: 착륙 상세에 퍼포이징 · 지상 루프 · 설정 칸 · 교정 완료 칸 켜짐', r.ui, [true, true, true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '71 v0.61: 활주로 파일 가져오기 · 내보내기 (설정 > 활주로)';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      S.cfg.runways = [{ name: '기존', lat1: '35', lon1: '128', lat2: '35.01', lon2: '128', n1: '', n2: '' }]; renderRunwayUI();
      const put = async text => { const dt = new DataTransfer(); dt.items.add(new File([text], 'runways.csv')); const inp = $('#rwyFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change')); await new Promise(res => setTimeout(res, 200)); };
      await put('# 시험 비행장\nname,lat1,lon1,lat2,lon2,n1,n2,elev\n시험장 A,37.0000,127.0000,37.0100,127.0000,36,18,\n시험장 B,36.0000,127.0000,36.0000,127.0120,09L,27R,30.5\n시험장 C,99,127,37,127,,,\n');
      o.list = S.cfg.runways.map(x => `${x.name} ${x.n1}/${x.n2}`); o.msg = /활주로 2개를 넣었습니다 \(새로 2 · 바꿈 0 · 좌표가 틀려 뺀 줄 1\)/.test($('#msg').textContent);
      o.ui = [$$('#rwyList .rwy').length, $('[data-rwy="2:lon2"]').value, $('[data-rwy="2:elev"]').value];
      o.saved = loadLS('fta.cfg', {}).runways.length;
      o.geo = runwaysOf(S.cfg).map(G => [Math.round(G.len), Math.round(G.hdg), G.label]);
      await put('name,lat1,lon1,lat2,lon2,n1,n2,elev\n시험장 A,37.0000,127.0000,37.0200,127.0000,36,18,\n');     // 같은 이름 · 방향 → 바꿈
      o.repl = [S.cfg.runways.length, Math.round(runwaysOf(S.cfg)[1].len), /바꿈 1/.test($('#msg').textContent)];
      await put('x,y\n1,2\n'); o.bad = [$('#msg').className, S.cfg.runways.length];
      $('#rwyPreset').click(); await new Promise(res => setTimeout(res, 100)); o.pre = [S.cfg.runways.length, S.cfg.runways.slice(-3).map(x => `${x.name} ${x.n1}/${x.n2}`), /논산 · 포천 활주로 3개를 넣었습니다 \(새로 3 · 바꿈 0\)/.test($('#msg').textContent)];
      $('#rwyPreset').click(); await new Promise(res => setTimeout(res, 100)); o.pre.push(S.cfg.runways.length, /바꿈 3/.test($('#msg').textContent), loadLS('fta.cfg', {}).runways.length);
      S.cfg.runways = S.cfg.runways.slice(0, 3); renderRunwayUI();
      let csv = ''; const keep = window.download; window.download = (n, t) => { csv = n + '\n' + t; }; $('#rwyExport').click(); window.download = keep;
      o.exp = [csv.split('\n')[0], csv.includes('name,lat1,lon1,lat2,lon2,n1,n2,elev'), runwaysFromText(csv.slice(csv.indexOf('\n') + 1)).list.length];
      return o;
    });
    is('CSV 가져오기: 기존 1 + 새로 2 (위도 99 줄은 뺌) · 알림 · 화면 칸 · 저장', [r.list, r.msg, r.ui, r.saved], [['기존 /', '시험장 A 36/18', '시험장 B 09L/27R'], true, [3, '127.0120', '30.5'], 3]);
    is('넣은 활주로 계산: A 북쪽 1113 m · B 동쪽 1081 m', r.geo, [[1113, 0, '기존 36/18'], [1113, 0, '시험장 A 36/18'], [1081, 90, '시험장 B 09L/27R']]);
    is('같은 이름 · 방향 이름 → 바꿈 (개수 그대로, 길이 2226 m)', r.repl, [3, 2226, true]);
    is('좌표 열 없는 파일 → 오류 알림 · 목록 그대로', r.bad, ['err', 3]);
    is('내장 활주로 단추: 논산 · 포천 3개 더함 → 다시 누르면 바꿈 (개수 그대로) · 저장', r.pre, [6, ['포천 G-217 04/22', '논산 G-536 11L/29R', '논산 G-536 11R/29L'], true, 6, true, 6]);
    is('내보내기 CSV: 파일 이름 · 머리줄 · 다시 읽으면 3개', r.exp, ['runways.csv', true, 3]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '72 v0.63: 이착륙 평면 경로 = 활주로 · 자동이륙 방식 구간만 · 착륙 목표 상자 · 개요 체계모드 범례';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), L = smp.fcc.split('\n'), n = L.length;
      const fcc = L.map((x, k) => k === 0 ? x + ',SYS_MODE' : x ? x + ',' + (k < n * 0.3 ? 1 : k < n * 0.8 ? 3 : 4) : x).join('\n');
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' }], atoMode: '2', gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 });
      cfgToUI(); filesChanged(); await runAnalysis();
      const lay = () => $('#evtProf').layout, dat = () => $('#evtProf').data;
      showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await new Promise(res => setTimeout(res, 300));
      const e = S.ev.TO[0], A = atoSeg(e), M = S.grid.v.mode, PR = $('#evtProf')._prof;
      o.ato = [!!A, M[A.a] === 2, M[A.a - 1] !== 2, PR.a === A.a, PR.aName, PR.bName];
      const plan = dat().filter(t => t.yaxis === 'y' && t.mode === 'lines');
      o.plan = [plan.map(t => t.name), plan.every(t => t.x.filter(v => v !== null).length > 0)];
      const rect = lay().shapes.find(sh => sh.type === 'rect' && sh.yref === 'y');
      o.rwy = [!!rect, Math.round(rect.x1 - rect.x0), lay().annotations.filter(a => a.yref === 'y').map(a => a.text), dat().some(t => /^활주로 샘플 03\/21 \(2400 × 45 m\)$/.test(t.name))];
      const keep = [e.rwy, e._dispRwy]; e.rwy = null; delete e._dispRwy; renderSideProfile(e, 0, S.grid.N - 1); await new Promise(res => setTimeout(res, 300));
      o.disp = [lay().shapes.some(sh => sh.type === 'rect' && sh.yref === 'y'), /그림용/.test(lay().annotations.find(a => /평면 경로/.test(a.text)).text)];
      S.cfg.runways = []; const ra = S.cfg.rwyAuto; S.cfg.rwyAuto = false; delete e._dispRwy; renderSideProfile(e, 0, S.grid.N - 1); await new Promise(res => setTimeout(res, 300)); o.none = /활주로 없음/.test(lay().annotations.find(a => /평면 경로/.test(a.text)).text);
      [e.rwy, e._dispRwy] = keep; S.cfg.rwyAuto = ra; S.cfg.runways = [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' }];
      $('#evtSel').value = 'ld:0'; renderEvt(); await new Promise(res => setTimeout(res, 300));
      const gl = dat().find(t => /^활공각/.test(t.name)) || null, box = lay().shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 150);
      o.ld = [gl, !!box && [box.x1, box.y0, box.y1], lay().xaxis.range[1] >= 2400];
      showTab('ov'); await new Promise(res => setTimeout(res, 300));
      const sl = $('#ovAlt').data.filter(t => t.legendrank >= 2000), SM = sysModeStats();
      o.ov = [sl.map(t => t.name), sl.map(t => t.marker.color).join() === SM.values.map(sysColor).join(), $('#ovAlt').layout.showlegend];
      return o;
    });
    is('이륙 그림 구간: 자동이륙 방식(2)이 처음 켜진 점부터 (활주이동 1 은 뺌) → 반대쪽 EOR + 216 m', r.ato, [true, true, true, true, '자동이륙 시작', '반대쪽 EOR + 216 m']);
    is('이륙 평면 경로 = 자동이륙 방식 선만', r.plan, [['방식 2'], true]);
    is('평면 경로에 활주로 (2400 m) · 양 끝 번호 03 · 21 · 범례 칸', r.rwy, [true, 2400, ['<b>03</b>', '<b>21</b>'], true]);
    is('판정 활주로가 없어도 가까운 활주로를 그림용으로 그림 · 제목에 표시', r.disp, [true, true]);
    is('활주로가 하나도 없으면 제목에 "활주로 없음"', r.none, true);
    is('착륙: 활공각 선은 그대로 없음 (v0.50 사용자 결정) · 목표 상자 150~450 m ±10 m · 활주로 끝까지 보임', r.ld, [null, [450, -10, 10], true]);
    is('개요 고도 · 속도: 체계모드 범례 3칸 (v0.64 이름 = 지상모드 …) · 배경색과 같은 색', r.ov, [['지상모드', '임무모드', '착륙모드'], true, true]);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '73 v0.64: 활주로 폭 · 이착륙 탭 모든 그래프 = 그림 구간 · 중심선 편차 ± 40 m';
  {
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }], atoMode: '2', rwyWidth: 45, timeDisp: 'elapsed' });
      cfgToUI(); renderRunwayUI();
      const inp = $('[data-rwy="0:width"]'); o.ui = [!!inp, inp && inp.placeholder]; inp.value = '30'; cfgFromUI(); o.saved = [S.cfg.runways[0].width, loadLS('fta.cfg', {}).runways[0].width];
      o.geo = [runwaysOf(S.cfg)[0].width, rwyWidthOf(runwaysOf(S.cfg)[0], S.cfg), rwyWidthOf(rwyGeomOf(Object.assign({}, S.cfg.runways[0], { width: '' })), S.cfg)];
      o.csv = [runwaysToCsv(S.cfg.runways).split('\n')[2], runwaysFromText(runwaysToCsv(S.cfg.runways)).list[0].width];
      filesChanged(); await runAnalysis(); showTab('evt');
      const range = sel => { const L = $(sel).layout; return L.xaxis.range; };
      for (const [k, ty] of [['to:0', 'to'], ['ld:0', 'ld']]) {
        $('#evtSel').value = k; renderEvt(); await wait(400);
        const e = ty === 'to' ? S.ev.TO[0] : S.ev.LD[0], PR = $('#evtProf')._prof, t0 = S.grid.t[PR.a], t1 = S.grid.t[PR.b], L = $('#evtProf').layout;
        const rect = L.shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 0);
        const ts = $('#evtTs').layout.xaxis.range.map(x => +x), w = $('#evtWind').data.filter(d => d.x && d.x.length).map(d => [d.x[0], d.x[d.x.length - 1]]);
        const near = (a, b) => Math.abs(a - b) < 0.05;
        o[ty] = [PR.aName, rect ? rect.y1 - rect.y0 : null, L.yaxis.range, L.yaxis.fixedrange,
          near(ts[0], tx(t0)) && near(ts[1], tx(t1)),
          w.every(([a, b]) => near(+a, tx(t0)) && near(+b, tx(t1))),
          $('#evtTrk').data.filter(d => /이륙시작|이륙\(WOW\)|접지/.test(d.name)).every(d => true),
          (S.ev.TO[0].pts.R.t < t0) === ($('#evtTrk').data.every(d => d.name !== '이륙시작'))];
        if (ty === 'to') o.toInfo = [toInfo(e).aName, toInfo(e).a === atoSeg(e).a, /기준점 \(자동이륙 시작\)/.test($('#evtKpi').textContent)];
      }
      S.cfg.runways[0].width = ''; S.cfg.rwyWidth = 50; cfgToUI(); renderRunwayUI(); await runAnalysis(); showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await wait(300);
      const r2 = $('#evtProf').layout.shapes.find(sh => sh.type === 'rect' && sh.yref === 'y' && sh.x0 === 0); o.def = r2.y1 - r2.y0;
      return o;
    });
    is('활주로 칸에 폭 입력 → 설정 · 저장', [r.ui, r.saved], [[true, '비우면 설정값'], ['30', '30']]);
    is('활주로 폭: 입력 30 m · 비우면 설정 rwyWidth 45 m', r.geo, [30, 30, 45]);
    is('활주로 CSV 에 width 열 · 다시 읽으면 30', r.csv, ['샘플,' + r.csv[0].split(',').slice(1, 5).join(',') + ',03,21,,30', '30']);
    is('이륙: 자동이륙 시작 · 활주로 폭 30 m 로 그림 · 편차 축 ± 40 고정 · 시간 그래프 · 바람 그래프 = 같은 구간 · 구간 밖 지점(이륙시작) 위치도에서 뺌', r.to, ['자동이륙 시작', 30, [-40, 40], true, true, true, true, true]);
    is('착륙: 진입 EOR − 216 m · 활주로 폭 30 m · 편차 축 ± 40 · 시간 · 바람 그래프 = 같은 구간', r.ld, ['진입 EOR − 216 m', 30, [-40, 40], true, true, true, true, true]);
    is('이륙 정보 기준점 = 자동이륙 시작 (활주이동 제외) · 화면 이름', r.toInfo, ['자동이륙 시작', true, true]);
    is('폭을 비우면 설정 활주로 폭 50 m', r.def, 50);
    is('JS 오류 없음', pe, []); await pg.close();
  }

  cur = '10 분석 기록 재현 (기록 열기 → 같은 파일 → 결과 비교)';
  is('MATLAB 이 이름으로 읽는 기록 필드 · 판정 항목 (matlab/fta_contract.json) 모두 있음', contractMissing(rec1, ['always']), []);
  r = await analyze(browser, main, { record: rec1 });
  is('재현 확인 일치', r.repro && r.repro.ok, true);
  if (r.repro && !r.repro.ok) console.log(r.repro.diff.slice(0, 10));
  r = await analyze(browser, main, { record: rec1, cfg: { toHeight: 20 } });
  is('설정이 다르면 차이 검출', r.repro && !r.repro.ok && r.repro.diff.some(x => /toHeight/.test(x)), true);

  await browser.close();
  // 결과 표
  let last = '';
  for (const x of results) {
    if (x.c !== last) { console.log('\n■ ' + x.c); last = x.c; }
    const g = typeof x.got === 'number' ? x.got.toFixed(3) : JSON.stringify(x.got);
    const e = typeof x.exp === 'number' ? `${x.exp.toFixed(3)} ±${x.tol}` : JSON.stringify(x.exp);
    console.log(`  ${x.ok ? 'PASS' : 'FAIL'}  ${x.name}: ${g}${x.ok ? '' : `  (기대 ${e})`}`);
  }
  const fail = results.filter(x => !x.ok).length;
  console.log(`\n합계: ${results.length - fail} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
