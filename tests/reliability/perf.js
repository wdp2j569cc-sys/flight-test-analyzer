'use strict';
/* 동적 시험 — 성능·부하·메모리: node tests/reliability/perf.js
 *  1) 확장성: 1·3·6·12시간 자료(50 Hz, 430초 비행을 이어 붙임)의 분석 시간·메모리 → 길이에 비례하는지
 *  2) 12시간 부하: 이착륙 100회 남짓을 모두 같은 값으로 판정하는지
 *  3) 누수: 같은 분석 5번 반복 뒤 힙 증가
 *  4) 화면 반응: 탭마다 그리는 시간 */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const { makeFlight, EXPECT: X } = require('../cases');
const URL = 'file://' + path.resolve(__dirname, '..', '..', 'index.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-perf-'));
const results = []; const ok = (name, cond, info = '') => results.push({ name, ok: !!cond, info });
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
  const browser = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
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
      const tabs = {}; for (const t of ['ov', 'ts', 'trk', 'xy', 'evt', 'mode', 'info']) { const a = performance.now(); showTab(t); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); tabs[t] = Math.round(performance.now() - a); }
      const rolls = S.ev.TO.map(e => e.rollGS), lds = S.ev.LD.map(e => e.rollGS);
      return { ta, heap: (m1 - m0) / 1048576, hz: S.grid.hz, N: S.grid.N, nTO: S.ev.TO.length, nLD: S.ev.LD.length, rollMin: Math.min(...rolls), rollMax: Math.max(...rolls), ldMin: Math.min(...lds), ldMax: Math.max(...lds), tabs, msg: $('#msg').textContent.slice(0, 80) };
    });
    // 반복 분석 누수 (12시간만)
    if (h === 12) {
      const leak = await page.evaluate(async () => { const hs = []; for (let k = 0; k < 5; k++) { await runAnalysis(); window.gc(); hs.push(performance.memory.usedJSHeapSize / 1048576); } return hs; });
      r.leak = leak;
    }
    r.h = h; r.size = info.size; r.flights = info.n; r.errs = errs; scal.push(r);
    await page.close();
    fs.rmSync(file);
  }
  await browser.close();
  console.log('■ 성능·부하·메모리');
  console.log('  길이  파일(MB)  공통시간축          분석(s)  힙 증가(MB)  이착륙   탭 그리기(ms)');
  for (const r of scal) console.log(`  ${String(r.h).padStart(3)} h  ${(r.size / 1048576).toFixed(0).padStart(7)}  ${String(r.hz).padStart(5)} Hz × ${String(r.N).padStart(9)}  ${(r.ta / 1000).toFixed(1).padStart(6)}  ${r.heap.toFixed(0).padStart(10)}   ${r.nTO}/${r.nLD}   ${Object.entries(r.tabs).map(([k, v]) => k + ' ' + v).join(', ')}`);
  for (const r of scal) {
    ok(`${r.h} h: JS 오류 없음`, r.errs.length === 0, r.errs.join(' | '));
    ok(`${r.h} h: 이륙·착륙 ${r.flights}회 모두 판정`, r.nTO === r.flights && r.nLD === r.flights, `${r.nTO}/${r.nLD}`);
    ok(`${r.h} h: 모든 이륙 지상활주 = ${X.rollDist} m ± 1%`, Math.abs(r.rollMin - X.rollDist) < X.rollDist * 0.01 && Math.abs(r.rollMax - X.rollDist) < X.rollDist * 0.01, `${r.rollMin.toFixed(1)}~${r.rollMax.toFixed(1)}`);
    ok(`${r.h} h: 모든 착륙 지상활주 = ${X.ldRollDist.toFixed(1)} m ± 1%`, Math.abs(r.ldMin - X.ldRollDist) < X.ldRollDist * 0.01 && Math.abs(r.ldMax - X.ldRollDist) < X.ldRollDist * 0.01, `${r.ldMin.toFixed(1)}~${r.ldMax.toFixed(1)}`);
    ok(`${r.h} h: 분석 60 s 안`, r.ta < 60000, `${(r.ta / 1000).toFixed(1)} s`);
    ok(`${r.h} h: 탭마다 3 s 안`, Object.values(r.tabs).every(v => v < 3000), JSON.stringify(r.tabs));
  }
  const a = scal[0], z = scal[scal.length - 1];
  ok(`확장성: 12 h 분석 시간 ≤ 1 h 의 ${(z.h / a.h * 1.5).toFixed(0)}배 (선형의 1.5배 이내)`, z.ta <= a.ta * z.h / a.h * 1.5, `${(a.ta / 1000).toFixed(1)} s → ${(z.ta / 1000).toFixed(1)} s`);
  const L = z.leak; ok(`누수: 12 h 분석 5회 반복 힙 증가 < 10%`, L && (L[4] - L[0]) / L[0] < 0.1, L ? L.map(x => x.toFixed(0)).join(' → ') + ' MB' : '');
  for (const x of results) console.log(`  ${x.ok ? 'PASS' : 'FAIL'}  ${x.name}${x.info ? '  (' + x.info + ')' : ''}`);
  const fail = results.filter(x => !x.ok).length;
  console.log(`\n합계: ${results.length - fail} 통과 / ${fail} 실패`);
  fs.writeFileSync(path.join(__dirname, 'out', 'perf.json'), JSON.stringify(scal.map(({ errs, ...r }) => r), null, 1));
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
