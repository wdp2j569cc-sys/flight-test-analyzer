'use strict';
const QUIET = process.env.FTA_QUIET === '1' || process.argv.includes('--quiet');     // 실패 줄 · 합계만 (npm run check)
/* 회귀 시험: node tests/run.js  (또는 npm test)
 * 정답을 아는 가상 자료로 판정·거리·시간·자정 넘김·파일 분할·여러 시간 열·공백·순서 뒤섞임·구분자·재현 확인을 검사한다.
 * v0.68 (docs/architecture-review.md 안 J): 사례는 tests/regress/NN.js 한 파일씩. 이 파일은 실행기 · 공통 검사(analyze · checkCore · contractMissing)만.
 *   node tests/run.js           모든 사례 (ORDER 순서 — 브라우저 저장소를 이어 쓰는 사례가 있어 순서를 지킴)
 *   node tests/run.js 72 67     그 사례만 (앞 사례 자료가 필요하면 needs 사례도 같이) · npm test -- 72 도 같음
 *   node tests/run.js --list    사례 목록
 *   node tests/run.js --jobs 4  v0.82.12: 사례를 ORDER 순서 그대로 이어진 묶음 4개로 나눠 프로세스 4개에서 동시에 (묶음 안 순서 · needs 는 지킴).
 *                               모든 사례를 돌릴 때 기본 (CPU 수만큼, 최대 4). 사례를 고르면 한 프로세스. --jobs 1 · FTA_JOBS=1 이면 예전처럼 한 프로세스.
 *                               묶음 크기는 지난 실행의 사례별 시간(tests/reliability/out/regress-times.json)으로 맞춤.
 *                               결과는 한 프로세스로 돌린 것과 순서 · 값까지 같음 (0.82.12 에 FTA_REGRESS_DUMP 로 비교) */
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
let cur = '', curId = '';
const near = (name, got, exp, tol) => results.push({ id: curId, c: cur, name, got, exp, tol, ok: typeof got === 'number' && isFinite(got) && Math.abs(got - exp) <= tol });
const is = (name, got, exp) => results.push({ id: curId, c: cur, name, got, exp, tol: '=', ok: JSON.stringify(got) === JSON.stringify(exp) });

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
      record: analysisRecord(), pend: pendingChanges(),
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

/* v0.60 · v0.69: MATLAB 패키지가 읽는 기록 필드 · 판정 항목(matlab/fta_contract.json)이 기록에 다 있는지 — 빠진 이름 목록 (tests/contract.js).
 * when: 이 기록에서 확인할 판정 묶음 ('always' 기본 · 'wind' 측풍 · 'usar' Part 2 · 'usarWind' · 'weight' 중량) */
const { contractMissing } = require('./contract');

/* 기본 판정 검사 (모든 사례 공통) */
function checkCore(r, opt = {}) {
  is('JS 오류 없음', r.errs, []);
  if (r.error) { is('분석 성공', r.error, ''); return; }
  is('분석 직후 화면 설정 = 결과에 쓰인 설정 (다시 분석 알림 없음, v0.70)', r.pend, null);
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


/* 사례 순서 (예전 한 파일의 순서 그대로 — 10 분석 기록 재현은 1 의 기록을 써서 맨 끝) */
const ORDER = ["1","2","3","4","5","6","7","8","9","11","12","13","14","15","16","17","18","19","20","21","22","23","24","25","26","27","28","31","32","33","34","35","36","37","38","39","40","41","42","43","44","45","46","47","51","49","52","53","50","54","55","56","57","58","59","60","61","62","63","64","65","66","67","68","69","70","71","72","73","74","75","76","77","78","79","80","81","82","83","84","85","86","87","88","89","90","91","92","93","94","95","96","97","98","99","100","101","10"];
const CASES = Object.fromEntries(ORDER.map(id => [id, require(`./regress/${id.padStart(2, '0')}.js`)]));
function pick(argv) {
  const want = argv.filter(a => !a.startsWith('-'));
  if (!want.length) return ORDER;
  const bad = want.filter(id => !CASES[id]); if (bad.length) { console.error(`없는 사례: ${bad.join(', ')} (node tests/run.js --list)`); process.exit(2); }
  const set = new Set(), add = id => { if (set.has(id)) return; for (const n of CASES[id].needs || []) add(n); set.add(id); };
  want.forEach(add);
  return ORDER.filter(id => set.has(id));
}

const TIMES = path.join(__dirname, 'reliability', 'out', 'regress-times.json');
const argVal = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const ARGS = process.argv.slice(2).filter((a, i, A) => !a.startsWith('-') && !['--jobs', '--child'].includes(A[i - 1]));
/* ORDER 를 이어진 묶음 n 개로: 사례별 시간(없으면 1)의 합이 고르게 */
function chunks(ids, n, w) {
  const known = ids.map(id => w[id]).filter(x => x > 0).sort((a, b) => a - b), mid = known.length ? known[known.length >> 1] : 1, wt = id => w[id] > 0 ? w[id] : mid;
  const tot = ids.reduce((a, id) => a + wt(id), 0), out = [[]]; let acc = 0;
  for (const id of ids) { if (acc >= tot * out.length / n && out.length < n && out[out.length - 1].length) out.push([]); out[out.length - 1].push(id); acc += wt(id); }
  return out;
}
function printResults(R) {
  let last = '';
  for (const x of R) {
    if (QUIET && x.ok) continue;
    if (x.c !== last) { console.log('\n■ ' + x.c); last = x.c; }
    const g = typeof x.got === 'number' ? x.got.toFixed(3) : JSON.stringify(x.got);
    const e = typeof x.exp === 'number' ? `${x.exp.toFixed(3)} ±${x.tol}` : JSON.stringify(x.exp);
    console.log(`  ${x.ok ? 'PASS' : 'FAIL'}  ${x.name}: ${g}${x.ok ? '' : `  (기대 ${e})`}`);
  }
  const fail = R.filter(x => !x.ok).length;
  console.log(`\n합계: ${R.length - fail} 통과 / ${fail} 실패`);
  return fail;
}
async function parallel(ids, jobs) {
  const { spawn } = require('child_process'), os = require('os');
  let w = {}; try { w = JSON.parse(fs.readFileSync(TIMES, 'utf8')); } catch (e) { /* 처음: 사례 수로 나눔 */ }
  const parts = chunks(ids, jobs, w), t0 = Date.now();
  console.log(`회귀 ${ids.length}개 사례를 ${parts.length}개 프로세스로 나눠 돌림 (${parts.map(p => `${p[0]}~${p[p.length - 1]}`).join(' · ')})`);
  const outs = await Promise.all(parts.map((own, k) => new Promise(res => {
    const f = path.join(os.tmpdir(), `fta-regress-${process.pid}-${k}.json`);
    const ch = spawn(process.execPath, [__filename, '--child', f, ...own], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
    ch.on('exit', code => { let r = null; try { r = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); } catch (e) { /* 아래에서 오류 줄 */ }
      res(r || { results: [{ id: own[0], c: `묶음 ${k + 1} (${own[0]}~${own[own.length - 1]})`, name: '프로세스 오류', got: `종료 코드 ${code}`, exp: '결과 파일', tol: '=', ok: false }], times: {} }); });
  })));
  const R = outs.flatMap(o => o.results), times = Object.assign({}, w, ...outs.map(o => o.times));
  try { fs.mkdirSync(path.dirname(TIMES), { recursive: true }); fs.writeFileSync(TIMES, JSON.stringify(times)); } catch (e) { /* 시간 기록은 없어도 됨 */ }
  if (process.env.FTA_REGRESS_DUMP) fs.writeFileSync(process.env.FTA_REGRESS_DUMP, JSON.stringify(R));
  const fail = printResults(R);
  if (!QUIET) console.log(`(동시 ${parts.length}개, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(fail ? 1 : 0);
}

(async () => {
  if (process.argv.includes('--list')) { for (const id of ORDER) console.log(`${id.padStart(3)}  ${CASES[id].title}`); return; }
  const child = argVal('--child'), auto = ARGS.length ? 1 : Math.min(4, require('os').cpus().length);      // 모든 사례는 기본 동시 4개 (CPU 가 적으면 그만큼)
  const jobs = Math.max(1, Math.min(8, +(argVal('--jobs') || process.env.FTA_JOBS || auto) || 1));
  const ids = pick(ARGS), own = new Set(child ? ARGS : ids);      // 묶음은 자기 사례 + 앞 사례(needs) 를 돌리고, 결과는 자기 사례만
  if (!child && jobs > 1 && ids.length > 1) return parallel(ids, jobs);
  if (!child && ids.length < ORDER.length) console.log(`사례만 돌림: ${ids.join(' ')}`);
  const browser = require('./reliability/covhook').wrap(require('./testpw').arm(await chromium.launch()), 'run');
  const base = makeFlight();
  const main = [['flight.csv', toCsv(base)]];

  const T = { path, fs, makeFlight, makeStanag, toCsv, X, RUNWAYS, clock, ICD_RENAME, ICD_MODES, FIX, sortObj, b64, URL, near, is, analyze, contractMissing, checkCore, browser, base, main,
    cur: t => { cur = t; }, shared: {} };
  const times = {};
  for (const id of ids) {
    cur = CASES[id].title; curId = id; const t1 = Date.now();
    try { await CASES[id].run(T); } catch (e) { results.push({ id, c: cur, name: '사례 실행 중 오류', got: String(e && e.stack || e).slice(0, 400), exp: '오류 없음', tol: '=', ok: false }); }
    times[id] = Date.now() - t1;
    for (const m of require('./testpw').guardLog.splice(0)) results.push({ id, c: cur, name: '전역 상태 S 실행 중 확인', got: m, exp: '주인 파일만 씀', tol: '=', ok: false });
  }

  await browser.close();
  if (child) { fs.writeFileSync(child, JSON.stringify({ results: results.filter(x => own.has(x.id)), times: Object.fromEntries(Object.entries(times).filter(([id]) => own.has(id))) })); process.exit(0); }
  if (ids.length === ORDER.length) try { fs.mkdirSync(path.dirname(TIMES), { recursive: true }); fs.writeFileSync(TIMES, JSON.stringify(times)); } catch (e) { /* 없어도 됨 */ }
  if (process.env.FTA_REGRESS_DUMP) fs.writeFileSync(process.env.FTA_REGRESS_DUMP, JSON.stringify(results));
  process.exit(printResults(results) ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
