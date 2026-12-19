'use strict';
/* 동적 시험 — 성능·부하·메모리: node tests/reliability/perf.js
 *  1) 확장성: 1·3·6·12시간 자료(50 Hz, 430초 비행을 이어 붙임)의 분석 시간·메모리 → 길이에 비례하는지
 *  2) 12시간 부하: 이착륙 100회 남짓을 모두 같은 값으로 판정하는지
 *  3) 누수: 같은 분석 5번 반복 뒤 힙 증가
 *  4) 화면 반응: 탭마다 그리는 시간
 *  5) 24시간 · 2 GB 넘는 넓은 파일 (열 284개, 0.96.0): 분석 시간 · 가장 긴 멈춤 · 공통 시간축을 줄이지 않음 · 한계 초과는 원본 샘플 · 지문은 뒤에서
 *     FTA_PERF_NO_BIG=1 이면 건너뜀 (파일 3.3 GB 를 만들어 씀) */
process.env.FTA_NO_GUARD = process.env.FTA_NO_GUARD || '1';     // 0.96.0: 전역 상태 실행 중 확인(s-guard)은 S 접근마다 감시해 시간을 늘림. 성능은 실제 앱 그대로 잼
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const { writeLongFlight } = require('../longflight');
const { makeFlight, EXPECT: X } = require('../cases');
const URL = 'file://' + path.resolve(__dirname, '..', '..', 'index.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-perf-'));
const results = []; const ok = (name, cond, info = '') => results.push({ name, ok: !!cond, info });
const { execSync } = require('child_process');
/* 브라우저(Chromium) 프로세스 전체 RSS (MB) — typed array 자료는 JS 힙(usedJSHeapSize)에 잡히지 않으므로 프로세스 메모리로 봄 */
const chromeRss = () => { try { return execSync('ps -eo rss,args', { encoding: 'utf8' }).split('\n').filter(l => /chrom/i.test(l) && !/ps -eo/.test(l)).reduce((a, l) => a + (+l.trim().split(/\s+/)[0] || 0), 0) / 1024; } catch (e) { return NaN; } };
/* 분석이 붙잡고 있는 typed array 총 크기 (MB) */
const DATA_MB = `(() => { const seen = new Set(); let b = 0; const add = a => { if (a && a.buffer && !seen.has(a.buffer)) { seen.add(a.buffer); b += a.buffer.byteLength; } };
  if (S.grid) { add(S.grid.t); Object.values(S.grid.v).forEach(add); if (S.ev) { add(S.ev.st); add(S.ev.ph); } }
  Object.values(S.sig).forEach(x => { add(x.t); add(x.v); }); for (const F of S.files) Object.values(fileMem(F).cache).forEach(c => { add(c.t); add(c.v); });
  return b / 1048576; })()`;
const clock = s => { s = ((s % 86400) + 86400) % 86400; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(2).padStart(5, '0')}`; };
/* 430초 비행을 n 번 이어 붙인 CSV (시각 열은 자정을 넘김) */
function writeLong(file, hours) {
  const F = makeFlight({ start: 0 }), per = 430, n = Math.round(hours * 3600 / per);
  const out = fs.openSync(file, 'w'); fs.writeSync(out, F.head + '\n');
  const t0 = 20 * 3600;
  for (let k = 0; k < n; k++) {
    const buf = [];
    for (const [t, row] of F.rows) { if (t >= per) continue; const c = row.split(','); c[0] = clock(t0 + k * per + t); if (c[1]) c[1] = c[0]; buf.push(c.join(',')); }
    fs.writeSync(out, buf.join('\n') + '\n');
  }
  fs.closeSync(out);
  return { n, size: fs.statSync(file).size };
}
(async () => {
  const browser = require('../testpw').arm(await chromium.launch({ args: ['--js-flags=--expose-gc'] }));
  const scal = [];
  for (const h of [1, 3, 6, 12]) {
    const file = path.join(TMP, `long_${h}h.csv`), info = writeLong(file, h);
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    await page.setInputFiles('#file', file); await page.waitForFunction(() => S.files.length === 1 && !$('#btnApply').disabled, null, { timeout: 120000 });
    const r = await page.evaluate(async () => {
      for (const F of S.files) F.tcol = 'TIME';
      const want = { lat: 'GPS_LAT', lon: 'GPS_LON', gs: 'GPS_GS_KMH', alt_msl: 'ALT_MSL', eas: 'EAS_KMH', radalt: 'RAD_ALT', wow_n: 'WOW_NLG', wow_l: 'WOW_LMG', wow_r: 'WOW_RMG', brake: 'BRAKE_REL', mode: 'FCS_MODE' };
      S.map = {}; S.tmap = {}; S.extras = []; for (const [k, h] of Object.entries(want)) S.map[k] = findRef(h); S.cfg.atoMode = '2'; renderMapping();
      window.gc(); const m0 = performance.memory.usedJSHeapSize;
      const t0 = performance.now(); await runAnalysis(); const ta = performance.now() - t0;
      window.gc(); const m1 = performance.memory.usedJSHeapSize;
      const idle = ms => new Promise(r => setTimeout(r, ms)); await idle(1500);       // 분석 끝의 개요 그리기가 끝난 뒤, 사람이 탭을 바꾸는 것처럼 하나씩
      const tabs = {}; for (const t of ['ov', 'ts', 'trk', 'xy', 'evt', 'info']) { showTab('map'); await idle(400); const a = performance.now(); showTab(t); await new Promise(r => requestAnimationFrame(r)); tabs[t] = Math.round(performance.now() - a);   // 화면이 바뀔 때까지
        if (t === 'trk') { while (!S._t3dDone && performance.now() - a < 30000) await idle(20); tabs.trk3d = Math.round(S._t3dDone - a); } }
      const rolls = S.ev.TO.map(e => e.rollGS), lds = S.ev.LD.map(e => e.rollGS);
      return { ta, heap: (m1 - m0) / 1048576, dataMB: 0, hz: S.grid.hz, N: S.grid.N, nTO: S.ev.TO.length, nLD: S.ev.LD.length, rollMin: Math.min(...rolls), rollMax: Math.max(...rolls), ldMin: Math.min(...lds), ldMax: Math.max(...lds), tabs, msg: $('#msg').textContent.slice(0, 80) };
    });
    // 반복 분석 누수 (12시간만)
    r.dataMB = await page.evaluate(DATA_MB);
    if (h === 12) {
      const leak = [];
      for (let k = 0; k < 5; k++) { await page.evaluate(async () => { await runAnalysis(); window.gc(); }); await page.waitForTimeout(500); leak.push({ heap: await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576), data: await page.evaluate(DATA_MB), rss: chromeRss() }); }
      r.leak = leak;
    }
    r.h = h; r.size = info.size; r.flights = info.n; r.errs = errs; scal.push(r);
    await page.close();
    fs.rmSync(file);
  }
  // 실제형 12시간 비행 1회: 열 64개 · 기록 주기 20/10/5/1 Hz · ADS 1/2 · RALT_alitu (tests/longflight.js), 열 지정은 자동 판단 그대로
  let real = null;
  { const file = path.join(TMP, 'flight_12h_real.csv'), info = writeLongFlight(file, 12);
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    await page.setInputFiles('#file', file); await page.waitForFunction(() => S.files.length === 1 && !$('#btnApply').disabled, null, { timeout: 120000 });
    real = await page.evaluate(async () => {
      window.gc(); const m0 = performance.memory.usedJSHeapSize;
      const t0 = performance.now(); await runAnalysis(); const ta = performance.now() - t0;
      window.gc(); const m1 = performance.memory.usedJSHeapSize;
      const idle = ms => new Promise(r => setTimeout(r, ms)); await idle(1500);
      const tabs = {}; for (const t of ['ov', 'ts', 'trk', 'xy', 'evt', 'info']) { showTab('map'); await idle(400); const a = performance.now(); showTab(t); await new Promise(r => requestAnimationFrame(r)); tabs[t] = Math.round(performance.now() - a);
        if (t === 'trk') { while (!S._t3dDone && performance.now() - a < 30000) await idle(20); tabs.trk3d = Math.round(S._t3dDone - a); } }
      const col = k => S.sig[k] ? S.sig[k].col.replace(/^.*: /, '') : null, g0 = S.grid.t[0];
      const heaps = []; for (let k = 0; k < 3; k++) { await runAnalysis(); window.gc(); heaps.push(performance.memory.usedJSHeapSize / 1048576); }
      return { ta, heap: (m1 - m0) / 1048576, hz: S.grid.hz, N: S.grid.N, nSig: Object.keys(S.sig).length, map: ['eas', 'aoa', 'radalt', 'sysmode'].map(col),
        nTO: S.ev.TO.length, nLD: S.ev.LD.length, tLO: S.ev.TO[0] ? S.ev.TO[0].pts.L.t - g0 : NaN, tTD: S.ev.LD[0] ? S.ev.LD[0].pts.D.t - g0 : NaN, tabs, heaps };
    });
    real.dataMB = await page.evaluate(DATA_MB); real.size = info.size; real.cols = info.cols; real.gen = info; real.errs = errs;
    await page.close(); fs.rmSync(file);
  }
  // 24시간 · 2 GB 넘는 넓은 파일 (사용자 주 사용, 0.96.0): 실제형 비행 + 분석에 안 쓰는 계측 열 220개
  let big = null;
  if (!process.env.FTA_PERF_NO_BIG) {
    const file = path.join(TMP, 'flight_24h_wide.csv'), info = writeLongFlight(file, 24, 20261204, { extra: 220 });
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    await page.evaluate(() => { window.__LT = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__LT.push(e.duration); }).observe({ entryTypes: ['longtask'] }); });
    await page.setInputFiles('#file', file); await page.waitForFunction(() => S.files.length === 1 && !$('#btnApply').disabled, null, { timeout: 600000 });
    big = await page.evaluate(async () => {
      window.__LT = [];
      const t0 = performance.now(); await runAnalysis(); const ta = performance.now() - t0;
      const lt = window.__LT.slice(), hashBusy = !!S.files[0]._hashP;
      const th = performance.now(); await fileHashesReady(); const tHash = performance.now() - th;
      const idle = ms => new Promise(r => setTimeout(r, ms)); await idle(1500);
      const tabs = {}; for (const t of ['ov', 'ts', 'trk', 'evt', 'info']) { showTab('map'); await idle(400); const a = performance.now(); showTab(t); await new Promise(r => requestAnimationFrame(r)); tabs[t] = Math.round(performance.now() - a);
        if (t === 'trk') { while (!S._t3dDone && performance.now() - a < 30000) await idle(20); tabs.trk3d = Math.round(S._t3dDone - a); } }
      // 원본 20 Hz 신호(AOA)에 한 샘플짜리 봉우리를 넣고 한계 초과 판정: 원본 샘플로 잡는지
      const k = 'aoa', s = S.sig[k], i = s.n >> 1; s.v[i] = 99; pipeMemoDrop(S);
      cfgSet({ excTable: `${k}, , 90, 0` }); const R = excResult()[0];
      const g0 = S.grid.t[0];
      return { ta, maxLT: Math.max(0, ...lt), nLT: lt.length, hashBusy, tHash, sha: S.files[0].sha256 || '', hz: S.grid.hz, rawHz: S.grid.rawHz, N: S.grid.N, nSig: Object.keys(S.sig).length,
        nTO: S.ev.TO.length, nLD: S.ev.LD.length, tLO: S.ev.TO[0] ? S.ev.TO[0].pts.L.t - g0 : NaN, tTD: S.ev.LD[0] ? S.ev.LD[0].pts.D.t - g0 : NaN, tabs,
        exc: { n: R.n, raw: !!R.raw, peak: R.eps[0] ? R.eps[0].peak : NaN, at: R.eps[0] ? +(R.eps[0].t0 - s.t[i]).toFixed(6) : NaN } };
    });
    big.dataMB = await page.evaluate(DATA_MB); big.rss = chromeRss(); big.size = info.size; big.cols = info.cols; big.gen = info; big.errs = errs;
    await page.close(); fs.rmSync(file);
  }
  await browser.close();
  console.log('■ 성능·부하·메모리');
  console.log('  길이  파일(MB)  공통시간축          분석(s)  자료 배열(MB)  이착륙   탭 그리기(ms)');
  for (const r of scal) console.log(`  ${String(r.h).padStart(3)} h  ${(r.size / 1048576).toFixed(0).padStart(7)}  ${String(r.hz).padStart(5)} Hz × ${String(r.N).padStart(9)}  ${(r.ta / 1000).toFixed(1).padStart(6)}  ${r.dataMB.toFixed(0).padStart(12)}   ${r.nTO}/${r.nLD}   ${Object.entries(r.tabs).map(([k, v]) => k + ' ' + v).join(', ')}`);
  for (const r of scal) {
    ok(`${r.h} h: JS 오류 없음`, r.errs.length === 0, r.errs.join(' | '));
    ok(`${r.h} h: 이륙·착륙 ${r.flights}회 모두 판정`, r.nTO === r.flights && r.nLD === r.flights, `${r.nTO}/${r.nLD}`);
    ok(`${r.h} h: 모든 이륙 지상활주 = ${X.rollDist} m ± 1%`, Math.abs(r.rollMin - X.rollDist) < X.rollDist * 0.01 && Math.abs(r.rollMax - X.rollDist) < X.rollDist * 0.01, `${r.rollMin.toFixed(1)}~${r.rollMax.toFixed(1)}`);
    ok(`${r.h} h: 모든 착륙 지상활주 = ${X.ldRollDist.toFixed(1)} m ± 1%`, Math.abs(r.ldMin - X.ldRollDist) < X.ldRollDist * 0.01 && Math.abs(r.ldMax - X.ldRollDist) < X.ldRollDist * 0.01, `${r.ldMin.toFixed(1)}~${r.ldMax.toFixed(1)}`);
    ok(`${r.h} h: 분석 60 s 안`, r.ta < 60000, `${(r.ta / 1000).toFixed(1)} s`);
    ok(`${r.h} h: 탭마다 화면 바뀜 3 s 안`, Object.entries(r.tabs).every(([k, v]) => k === 'trk3d' || v < 3000), JSON.stringify(r.tabs));
    ok(`${r.h} h: 3D 경로까지 5 s 안 (그래픽 카드 없는 소프트웨어 렌더링)`, r.tabs.trk3d < 5000, `${r.tabs.trk3d} ms`);
  }
  { const r = real, I = r.gen;
    console.log(`  실제형 12 h 비행 1회: 파일 ${(r.size / 1048576).toFixed(0)} MB · 열 ${r.cols}개 · 신호 ${r.nSig}개 · ${r.hz} Hz × ${r.N} · 분석 ${(r.ta / 1000).toFixed(1)} s · 자료 배열 ${r.dataMB.toFixed(0)} MB · 탭 ${Object.entries(r.tabs).map(([k, v]) => `${k} ${v}`).join(', ')} ms`);
    ok('실제형 12 h: JS 오류 없음', r.errs.length === 0, r.errs.join(' | '));
    ok('실제형 12 h: 열 자동 판단 (ADS 1 Airspeed · ADS 1_AOA · RALT_alitu · SYS_MODE)', JSON.stringify(r.map) === JSON.stringify(['ADS 1 Airspeed', 'ADS 1_AOA', 'RALT_alitu', 'SYS_MODE']), JSON.stringify(r.map));
    ok('실제형 12 h: 이륙 1 · 접지 1, 이륙·접지 시각 = 생성값 ± 0.2 s', r.nTO === 1 && r.nLD === 1 && Math.abs(r.tLO - I.tLO) <= 0.2 && Math.abs(r.tTD - I.tTD) <= 0.2, `${r.nTO}/${r.nLD}, 이륙 ${r.tLO.toFixed(2)} (${I.tLO.toFixed(2)}), 접지 ${r.tTD.toFixed(2)} (${I.tTD.toFixed(2)})`);
    ok('실제형 12 h: 분석 60 s 안', r.ta < 60000, `${(r.ta / 1000).toFixed(1)} s`);
    ok('실제형 12 h: 탭마다 화면 바뀜 3 s 안', Object.entries(r.tabs).every(([k, v]) => k === 'trk3d' || v < 3000), JSON.stringify(r.tabs));
    ok('실제형 12 h: 분석 3회 반복 JS 힙 증가 < 10%', (r.heaps[2] - r.heaps[0]) / r.heaps[0] < 0.1, r.heaps.map(x => x.toFixed(0)).join(' → ') + ' MB');
  }
  if (big) { const r = big, I = r.gen;
    console.log(`  24 h 넓은 파일: ${(r.size / 1073741824).toFixed(2)} GB · 열 ${r.cols}개 · 신호 ${r.nSig}개 · ${r.hz} Hz (원본 최대 ${r.rawHz} Hz) × ${r.N} · 분석 ${(r.ta / 1000).toFixed(1)} s · 가장 긴 멈춤 ${(r.maxLT / 1000).toFixed(2)} s · 지문 뒤에서 ${(r.tHash / 1000).toFixed(1)} s 더 · 자료 배열 ${r.dataMB.toFixed(0)} MB · 브라우저 ${r.rss.toFixed(0)} MB · 탭 ${Object.entries(r.tabs).map(([k, v]) => `${k} ${v}`).join(' ')} ms`);
    ok('24 h 넓은 파일: JS 오류 없음', r.errs.length === 0, r.errs.join(' | '));
    ok('24 h 넓은 파일: 2 GB 넘음 · 열 284개', r.size > 2 * 1073741824 && r.cols === 284, `${(r.size / 1073741824).toFixed(2)} GB · ${r.cols}`);
    ok('24 h 넓은 파일: 분석 40 s 안 (파일 지문은 기다리지 않음)', r.ta < 40000 && r.hashBusy, `${(r.ta / 1000).toFixed(1)} s · 분석 끝에 지문 계산 중 ${r.hashBusy}`);
    ok('24 h 넓은 파일: 분석 중 가장 긴 멈춤 2.5 s 안 (단계 사이 쉼)', r.maxLT < 2500, `${(r.maxLT / 1000).toFixed(2)} s · ${r.nLT}번`);
    ok('24 h 넓은 파일: 파일 지문(SHA-256) 끝남', /^[0-9a-f]{64}$/.test(r.sha), r.sha.slice(0, 12));
    ok('24 h 넓은 파일: 공통 시간축 = 원본 최대 주기 (줄이지 않음)', r.hz >= r.rawHz, `${r.hz} / ${r.rawHz} Hz`);
    ok('24 h 넓은 파일: 이륙 1 · 접지 1, 시각 = 생성값 ± 0.2 s', r.nTO === 1 && r.nLD === 1 && Math.abs(r.tLO - I.tLO) <= 0.2 && Math.abs(r.tTD - I.tTD) <= 0.2, `${r.nTO}/${r.nLD}, 이륙 ${r.tLO.toFixed(2)} (${I.tLO.toFixed(2)}), 접지 ${r.tTD.toFixed(2)} (${I.tTD.toFixed(2)})`);
    ok('24 h 넓은 파일: 한 샘플 봉우리도 한계 초과로 잡음 (원본 샘플 판정)', r.exc.n === 1 && r.exc.raw && r.exc.peak === 99 && r.exc.at === 0, JSON.stringify(r.exc));
    ok('24 h 넓은 파일: 탭마다 화면 바뀜 3 s 안', Object.entries(r.tabs).every(([k, v]) => k === 'trk3d' || v < 3000), JSON.stringify(r.tabs));
  }
  const a = scal[0], z = scal[scal.length - 1];
  ok(`확장성: 12 h 분석 시간 ≤ 1 h 의 ${(z.h / a.h * 1.5).toFixed(0)}배 (선형의 1.5배 이내)`, z.ta <= a.ta * z.h / a.h * 1.5, `${(a.ta / 1000).toFixed(1)} s → ${(z.ta / 1000).toFixed(1)} s`);
  const L = z.leak;
  ok('누수: 12 h 분석 5회 반복 — 자료 배열 크기 그대로', L && Math.abs(L[4].data - L[0].data) < 1, L ? L.map(x => x.data.toFixed(0)).join(' → ') + ' MB' : '');
  ok('누수: 12 h 분석 5회 반복 — JS 힙 증가 < 10%', L && (L[4].heap - L[0].heap) / L[0].heap < 0.1, L ? L.map(x => x.heap.toFixed(0)).join(' → ') + ' MB' : '');
  ok('누수: 12 h 분석 5회 반복 — 브라우저 메모리(RSS) 2회째부터 증가 < 15%', L && (L[4].rss - L[1].rss) / L[1].rss < 0.15, L ? L.map(x => x.rss.toFixed(0)).join(' → ') + ' MB' : '');
  for (const x of results) console.log(`  ${x.ok ? 'PASS' : 'FAIL'}  ${x.name}${x.info ? '  (' + x.info + ')' : ''}`);
  const fail = results.filter(x => !x.ok).length;
  console.log(`\n합계: ${results.length - fail} 통과 / ${fail} 실패`);
  fs.writeFileSync(path.join(__dirname, 'out', 'perf.json'), JSON.stringify({ scal: scal.map(({ errs, ...r }) => r), real: (({ errs, ...r }) => r)(real), big: big && (({ errs, ...r }) => r)(big) }, null, 1));
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
