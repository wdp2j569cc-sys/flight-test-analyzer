'use strict';
/* 동적 시험 — 장시간 무작위 조작(soak · monkey): node tests/reliability/soak.js
 * 사람이 마구 섞어 쓰는 조작(휠 확대·축소, 끌어 확대, 더블클릭, 마우스 이동, 탭 전환, 타임라인 구간, 테마, 축 칩, 창 크기)을
 * 정해진 씨앗(FTA_SEED)으로 무작위로 FTA_SOAK_N 번(기본 1500) 하고, 5 번마다 멈춰서 불변 조건을 확인한다.
 *  ① JS 오류 없음  ② 보이는 2D 그림마다: 자료가 있는 선 수 ≤ 실제로 그려진 선 수 (= 선이 사라지지 않음)
 *  ③ 2D 그림에 WebGL 그림판 없음  ④ 다시 그리기가 멈춘 채 남지 않음(busy)  ⑤ 끝에 메모리·DOM 이 크게 늘지 않음
 * 자료: 기본 = 실제형 12시간 비행 1회(열 64개, 20/10/5/1 Hz, tests/longflight.js, FTA_SOAK_H 로 길이).
 *       FTA_SOAK_DATA=pattern 이면 예전 자료(430 s 장주 비행을 FTA_SOAK_H 시간만큼, 50 Hz 13열). 실패하면 씨앗·몇 번째 조작·직전 조작 10개를 남겨 그대로 다시 재현할 수 있다. */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const { makeFlight, clock } = require('../cases');
const ROOT = path.resolve(__dirname, '..', '..'), URL = 'file://' + (process.env.FTA_HTML ? path.resolve(process.env.FTA_HTML) : path.join(ROOT, 'index.html'));
const N = +process.env.FTA_SOAK_N || 1500, SEED = +process.env.FTA_SEED || 20261204, DATA = process.env.FTA_SOAK_DATA || 'real', HOURS = +process.env.FTA_SOAK_H || (DATA === 'real' ? 12 : 1);
const { writeLongFlight } = require('../longflight');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-soak-'));

function writeLong(file, hours) {
  const F = makeFlight({ start: 0 }), per = 430, n = Math.max(1, Math.round(hours * 3600 / per));
  const out = fs.openSync(file, 'w'); fs.writeSync(out, F.head + '\n');
  for (let k = 0; k < n; k++) {
    const buf = [];
    for (const [t, row] of F.rows) { if (t >= per) continue; const c = row.split(','); c[0] = clock(9 * 3600 + k * per + t); if (c[1]) c[1] = c[0]; buf.push(c.join(',')); }
    fs.writeSync(out, buf.join('\n') + '\n');
  }
  fs.closeSync(out);
  return n;
}
/* 씨앗이 같으면 같은 순서 (mulberry32) */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* 보이는 2D 그림의 불변 조건 (페이지 안에서) */
const CHECK = () => {
  const out = [];
  const vis = d => d.offsetParent !== null && d.clientWidth > 0 && !d.dataset.note && d.data && d._fullLayout && !d._is3d;
  for (const d of document.querySelectorAll('.js-plotly-plot')) {
    if (d.id === 'trk3d' || !vis(d)) continue;
    const L = d._fullLayout, gl = d.querySelectorAll('canvas.gl-canvas').length;
    if (gl) out.push(`${d.id}: WebGL 그림판 ${gl}`);
    if (d._sp && d._sp.busy) out.push(`${d.id}: 다시 그리기 멈춤(busy)`);
    // 보이는 범위 안에 서로 다른 점이 2개 이상인 선 = 그려져 있어야 함
    let want = 0;
    for (const t of d._fullData || []) {
      if (t.visible !== true || !/lines/.test(t.mode || '') || t.type !== 'scatter' || !t.x || !t.y) continue;
      const xa = L[(t.xaxis || 'x').replace('x', 'xaxis')], ya = L[(t.yaxis || 'y').replace('y', 'yaxis')];
      if (!xa || !ya || !xa.range || !ya.range) continue;
      const x0 = Math.min(...xa.range.map(xa.r2l)), x1 = Math.max(...xa.range.map(xa.r2l)), y0 = Math.min(...ya.range.map(ya.r2l)), y1 = Math.max(...ya.range.map(ya.r2l));
      let p0 = null, ok = false;     // 서로 다른 점 2개 (한 자리에 모인 점 = 길이 0 선은 그릴 것 없음)
      for (let i = 0; i < t.x.length && !ok; i++) { const x = xa.d2l(t.x[i]), y = ya.d2l(t.y[i]); if (!(isFinite(x) && isFinite(y) && y !== null && t.y[i] !== null && x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue; if (!p0) p0 = [x, y]; else if (x !== p0[0] || y !== p0[1]) ok = true; }
      if (ok) want++;
    }
    const drawn = [...d.querySelectorAll('.scatterlayer .trace path.js-line')].filter(p => (p.getAttribute('d') || '').length > 8).length;
    if (drawn < want) {
      const got = new Set([...d.querySelectorAll('.scatterlayer .trace')].filter(g => { const p = g.querySelector('path.js-line'); return p && (p.getAttribute('d') || '').length > 8; }).map(g => { try { return g.__data__[0].trace.index; } catch (e) { return -1; } }));
      const miss = (d._fullData || []).filter(t => t.visible === true && /lines/.test(t.mode || '') && t.type === 'scatter' && !got.has(t.index)).map(t => {
        let pair = 0, inr = 0; const xa = L[(t.xaxis || 'x').replace('x', 'xaxis')], ya = L[(t.yaxis || 'y').replace('y', 'yaxis')];
        for (let i = 0; i < (t.x || []).length; i++) { const ok = v => v !== null && v !== undefined && isFinite(+v); if (ok(t.y[i]) && ok(xa.d2l(t.x[i]))) { inr++; if (i && ok(t.y[i - 1]) && ok(xa.d2l(t.x[i - 1]))) pair++; } }
        let dump = '';
        if (window.__soakDump) { const ins = []; const x0 = Math.min(...xa.range.map(xa.r2l)), x1 = Math.max(...xa.range.map(xa.r2l)), y0 = Math.min(...ya.range), y1 = Math.max(...ya.range);
          for (let i = 0; i < t.x.length; i++) { const x = xa.d2l(t.x[i]), y = +t.y[i]; if (t.y[i] !== null && x >= x0 && x <= x1 && y >= y0 && y <= y1) ins.push([i, +x.toFixed(1), +y.toFixed(1)]); }
          const g = [...d.querySelectorAll('.scatterlayer .trace')].find(g => { try { return g.__data__[0].trace.index === t.index; } catch (e) { return false; } });
          dump = ` [x범위 ${xa.range} 안 점 ${ins.length}: ${JSON.stringify(ins.slice(0, 6))}…${JSON.stringify(ins.slice(-3))} · 선 요소 ${g ? 'd=' + ((g.querySelector('path.js-line') || {}).getAttribute ? g.querySelector('path.js-line').getAttribute('d').slice(0, 120) : '없음') : '없음'} · line ${JSON.stringify(t.line)} · fill ${t.fill} · connectgaps ${t.connectgaps} · mode ${t.mode} · ax ${t.xaxis}/${t.yaxis}]`; }
        return `${t.name}(점 ${inr}, 이어진 쌍 ${pair}, y범위 ${ya.range.map(v => +(+v).toFixed(1))})${dump}`; });
      out.push(`${d.id}: 그려야 할 선 ${want}, 그려진 선 ${drawn} · 빠진 선: ${miss.join(', ')}`);
    }
  }
  return out;
};

(async () => {
  const file = path.join(TMP, 'soak.csv'), nFl = DATA === 'real' ? (writeLongFlight(file, HOURS), 1) : writeLong(file, HOURS);
  const browser = require('../testpw').arm(await chromium.launch({ args: ['--js-flags=--expose-gc'] }));
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = []; page.on('pageerror', e => errs.push(`${e.message}${(e.stack || '').split('\n').slice(1, 3).map(x => ' ' + x.trim().replace(/^.*\//, '')).join('')}`));
  page.on('dialog', d => d.accept()); page.on('popup', p => p.close().catch(() => {}));
  await page.goto(URL);
  if (process.env.FTA_SOAK_DUMP) await page.evaluate(() => { window.__soakDump = true; });
  await page.evaluate(() => (localStorage.clear(), VAULT._testClear()));
  await (await page.$('input[type=file]')).setInputFiles(file);
  await page.waitForFunction(() => S.files.length === 1, null, { timeout: 120000 });
  await page.click('#btnRun'); await page.waitForFunction(() => S.grid && !S.busy, null, { timeout: 180000 });
  const R = rng(SEED), pick = a => a[Math.floor(R() * a.length)], ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const TABS = ['ov', 'ts', 'trk', 'xy', 'evt', 'mode', 'info'];
  const tab = t => page.click(`#tabs button[data-tab=${t}]`);
  for (const t of TABS) { await tab(t); await page.waitForTimeout(300); }      // 한 바퀴 돌고 기준 메모리
  await tab('ov'); await page.waitForTimeout(500);
  const mem = () => page.evaluate(() => { if (window.gc) window.gc(); const by = {}; for (const d of document.querySelectorAll('.js-plotly-plot')) by[d.id] = d.getElementsByTagName('*').length; by._rest = document.getElementsByTagName('*').length - Object.values(by).reduce((x, y) => x + y, 0); return { by, heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0, dom: document.getElementsByTagName('*').length, plots: document.querySelectorAll('.js-plotly-plot').length }; });
  const m0 = await mem();
  /* 보이는 그림(3D 제외) 하나의 그림 칸 영역 (화면 좌표) */
  const area = () => page.evaluate(() => {
    const ds = [...document.querySelectorAll('.js-plotly-plot')].filter(d => d.offsetParent !== null && d._fullLayout && !d._is3d && !d.dataset.note);
    return ds.map(d => { const b = d.getBoundingClientRect(), s = d._fullLayout._size; return { id: d.id, x: b.left + s.l, y: b.top + s.t, w: s.w, h: s.h, top: b.top, bot: b.bottom }; })
      .filter(a => a.w > 20 && a.h > 20);
  });
  const log = [], fails = [], late = [];
  const A = {
    async wheel() { const as = await area(); if (!as.length) return 'wheel -'; const a = pick(as); await page.evaluate(id => document.getElementById(id).scrollIntoView({ block: 'center' }), a.id); const b = (await area()).find(x => x.id === a.id); if (!b) return 'wheel -';
      const x = b.x + R() * b.w, y = b.y + R() * b.h, k = ri(1, 6); await page.mouse.move(x, y);
      for (let i = 0; i < k; i++) { await page.mouse.wheel(0, (R() < 0.6 ? -1 : 1) * ri(60, 600)); if (R() < 0.5) await page.waitForTimeout(ri(0, 40)); }
      return `wheel ${a.id} ×${k}`; },
    async drag() { const as = await area(); if (!as.length) return 'drag -'; const a = pick(as); await page.evaluate(id => document.getElementById(id).scrollIntoView({ block: 'center' }), a.id); const b = (await area()).find(x => x.id === a.id); if (!b) return 'drag -';
      const x0 = b.x + R() * b.w * 0.8, y = b.y + b.h * (0.2 + R() * 0.6), w = 20 + R() * b.w * 0.4;
      await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move(x0 + w, y + (R() - 0.5) * 30, { steps: 4 }); await page.mouse.up(); return `drag ${a.id}`; },
    async dbl() { const as = await area(); if (!as.length) return 'dbl -'; const a = pick(as); await page.evaluate(id => document.getElementById(id).scrollIntoView({ block: 'center' }), a.id); const b = (await area()).find(x => x.id === a.id); if (!b) return 'dbl -';
      await page.mouse.dblclick(b.x + b.w * (0.2 + R() * 0.6), b.y + b.h * (0.2 + R() * 0.6)); return `dbl ${a.id}`; },
    async hover() { const as = await area(); if (!as.length) return 'hover -'; const b = pick(as); for (let i = 0; i < 6; i++) await page.mouse.move(b.x + R() * b.w, b.y + R() * b.h, { steps: 2 }); return `hover ${b.id}`; },
    async tab() { const t = pick(TABS); await tab(t); return `tab ${t}`; },
    async tabs() { const ts = [pick(TABS), pick(TABS), pick(TABS)]; for (const t of ts) await tab(t); return `tabs ${ts.join(',')}`; },     // 빠르게 연달아 (그리는 중 전환)
    async timeline() { const b = await page.evaluate(() => { const r = $('#tlCanvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      if (R() < 0.3) { await page.mouse.dblclick(b.x + b.w / 2, b.y + b.h / 2); return 'timeline 전체'; }
      const x0 = b.x + R() * b.w * 0.8; await page.mouse.move(x0, b.y + b.h / 2); await page.mouse.down(); await page.mouse.move(x0 + 10 + R() * b.w * 0.3, b.y + b.h / 2, { steps: 3 }); await page.mouse.up(); return 'timeline 구간'; },
    async theme() { const t = pick(['light', 'dark', 'auto']); await page.click(`#themeSeg button[data-theme=${t}]`); return `theme ${t}`; },
    async chip() { const r = await page.evaluate(() => {
        const eds = [...document.querySelectorAll('.axeds')].filter(e => e.offsetParent !== null && e.querySelector('select')); if (!eds.length) return '-';
        const e = eds[Math.floor(Math.random() * eds.length)];
        const rm = e.querySelectorAll('[data-rm]');
        if (rm.length > 3 && Math.random() < 0.5) { rm[Math.floor(Math.random() * rm.length)].click(); return e.id + ' 빼기'; }
        const ss = [...e.querySelectorAll('select')], s = ss[Math.floor(Math.random() * ss.length)], o = [...s.options].filter(x => x.value);
        if (!o.length) return '-'; s.value = o[Math.floor(Math.random() * o.length)].value; s.dispatchEvent(new Event('change', { bubbles: true })); return e.id + ' 넣기';
      }); return `chip ${r}`; },
    async resize() { const w = ri(1100, 1700), h = ri(750, 1000); await page.setViewportSize({ width: w, height: h }); return `resize ${w}×${h}`; },
  };
  await page.evaluate(s => { let a = s >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, SEED);
  const W = [['wheel', 30], ['drag', 8], ['dbl', 5], ['hover', 12], ['tab', 12], ['tabs', 5], ['timeline', 8], ['theme', 3], ['chip', 5], ['resize', 2]];
  const tot = W.reduce((a, w) => a + w[1], 0);
  const choose = () => { let x = R() * tot; for (const [k, w] of W) { if ((x -= w) < 0) return k; } return 'wheel'; };
  const count = {};
  const t0 = Date.now();
  for (let i = 1; i <= N; i++) {
    const k = choose(); count[k] = (count[k] || 0) + 1;
    let what; try { what = await A[k](); } catch (e) { what = `${k} (조작 실패: ${e.message.split('\n')[0]})`; }
    log.push(`${i} ${what}`); if (log.length > 10) log.shift();
    await page.waitForTimeout(ri(0, 120));
    if (i % 5 === 0 || i === N) {
      await page.waitForTimeout(700);        // 다시 그리기가 끝날 시간
      let bad = await page.evaluate(CHECK);
      if (bad.length) { await page.waitForTimeout(1500); const again = await page.evaluate(CHECK); if (!again.length) { late.push({ i, bad }); bad = []; } else bad = again; }   // 1.5 s 뒤 다시 봐서 그려졌으면 '늦게 그려짐'으로만 셈
      const e = errs.splice(0);
      if (bad.length || e.length) { fails.push({ i, bad, errs: e, last: log.slice() }); if (fails.length >= 20) break; }
    }
    if (i % 250 === 0) process.stdout.write(`  … ${i}/${N} 조작, 실패 ${fails.length}\n`);
  }
  for (const t of TABS) { await tab(t); await page.waitForTimeout(300); }
  await tab('ov'); await page.waitForTimeout(500);
  const m1 = await mem();
  const dg = await page.evaluate(() => typeof DIAG === 'undefined' ? null : DIAG);
  await browser.close();
  const sec = (Date.now() - t0) / 1000;
  console.log(`\n장시간 무작위 조작: 자료 ${DATA === 'real' ? '실제형 ' : '장주 반복 '}${HOURS} h(이착륙 ${nFl}회, ${(fs.statSync(file).size / 1048576).toFixed(0)} MB), 씨앗 ${SEED}, 조작 ${N}회, ${sec.toFixed(0)} s`);
  console.log('  조작 종류: ' + Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '));
  if (process.env.FTA_SOAK_DIAG) console.log('  DOM 그림별:', Object.keys(m1.by).map(k => `${k} ${m0.by[k] ?? '-'}→${m1.by[k]}`).join(', '));
  console.log(`  메모리: JS 힙 ${m0.heap.toFixed(0)} → ${m1.heap.toFixed(0)} MB, DOM ${m0.dom} → ${m1.dom}, 그림 ${m0.plots} → ${m1.plots}`);
  if (dg) console.log(`  그리기 안전장치: 그리기 ${dg.draws}번, 겹친 요청 합침 ${dg.merged}, 빠진 선 다시 그림 ${dg.retried}, 다시 그려도 실패 ${dg.failed}, 오류 뒤 탭 복구 ${dg.rebuilt}${dg.errors.length ? ' · 오류: ' + dg.errors.slice(-3).join(' / ') : ''}`);
  console.log(`  늦게 그려짐(1.5 s 안에 스스로 복구): ${late.length}번${late.length ? ' — ' + late.slice(0, 5).map(x => `조작 ${x.i} ${x.bad[0].replace(/ · 빠진 선.*/, '')}`).join(' / ') : ''}`);
  for (const f of fails) console.log(`  FAIL  조작 ${f.i}: ${[...f.bad, ...f.errs].join(' | ')}\n        직전: ${f.last.join(' / ')}`);
  const memOk = m1.heap < m0.heap * 1.5 + 20 && m1.dom < m0.dom * 1.5 + 500;
  console.log(`  ${memOk ? 'PASS' : 'FAIL'}  메모리·DOM 증가 < 50 %`);
  console.log(`  ${fails.length ? 'FAIL' : 'PASS'}  불변 조건 (오류 0 · 선 사라짐 0 · WebGL 0 · 멈춤 0), 확인 ${Math.ceil(N / 5)}번`);
  console.log(`\n합계: 실패 지점 ${fails.length}${fails.length >= 20 ? '+' : ''}개 / 조작 ${N}회`);
  process.exit(fails.length || !memOk ? 1 : 0);
})();
