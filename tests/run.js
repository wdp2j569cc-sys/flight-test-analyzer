'use strict';
/* 회귀 시험: node tests/run.js  (또는 npm test)
 * 정답을 아는 가상 자료로 판정·거리·시간·자정 넘김·파일 분할·여러 시간 열·공백·순서 뒤섞임·구분자·재현 확인을 검사한다. */
const path = require('path');
const { chromium } = require('playwright');
const { makeFlight, toCsv, EXPECT: X, RUNWAYS } = require('./cases');

const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const results = [];
let cur = '';
const near = (name, got, exp, tol) => results.push({ c: cur, name, got, exp, tol, ok: typeof got === 'number' && isFinite(got) && Math.abs(got - exp) <= tol });
const is = (name, got, exp) => results.push({ c: cur, name, got, exp, tol: '=', ok: JSON.stringify(got) === JSON.stringify(exp) });

/* 페이지에서 파일을 열고 열을 지정해 분석, 요약을 돌려받음 */
async function analyze(browser, files, { cfg = {}, map = true, record = null } = {}) {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.goto(URL);
  const out = await page.evaluate(async ({ files, cfg, map, RUNWAYS, record }) => {
    if (record) await applyProfile(record.profile);
    for (const [name, text] of files) await addFile(name, new Blob([text]));
    if (record) { S.pendingRecord = record; for (const rf of record.files) { const F = S.files.find(x => x.name === rf.name); if (F) { F.tcol = rf.timeColumn; F.toff = rf.timeOffset; } } }
    filesChanged();
    if (record && Object.keys(cfg).length) { Object.assign(S.cfg, cfg); cfgToUI(); }   // 기록을 연 뒤 설정을 바꾼 경우
    if (!record) {
      Object.assign(S.cfg, { runways: RUNWAYS, atoMode: '2', rollRef: 'brake' }, cfg);
      cfgToUI();
      for (const F of S.files) F.tcol = 'TIME';
      if (map) {
        const want = { lat: 'GPS_LAT', lon: 'GPS_LON', gs: 'GPS_GS_KMH', alt_msl: 'ALT_MSL', eas: 'EAS_KMH', radalt: 'RAD_ALT', wow_n: 'WOW_NLG', wow_l: 'WOW_LMG', wow_r: 'WOW_RMG', brake: 'BRAKE_REL', mode: 'FCS_MODE' };
        S.map = {}; S.tmap = {}; S.extras = [];
        for (const [k, h] of Object.entries(want)) { const r = findRef(h); S.map[k] = r; }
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
      quality: S.quality.summary, qrows: S.quality.rows.filter(r => r.status !== '정상').map(r => r.status + ' ' + r.sig + ': ' + r.note),
      repro: S.repro ? { ok: S.repro.ok, n: S.repro.n, diff: S.repro.rows.filter(r => !r[4]).map(r => r.join(' ')) } : null,
      record: analysisRecord(),
    };
  }, { files, cfg, map, RUNWAYS, record });
  out.errs = errs;
  await page.close();
  return out;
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
  for (const [v, sec] of Object.entries(X.modes)) near(`조종방식 ${v} 사용 시간 s`, r.modes && r.modes[v], sec, 0.6);
}

(async () => {
  const browser = await chromium.launch();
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

  cur = '10 분석 기록 재현 (기록 열기 → 같은 파일 → 결과 비교)';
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
