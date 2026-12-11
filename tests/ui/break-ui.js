'use strict';
/* 화면 최악 자료 점검 (개발용, CI 아님) — node tests/ui/break-ui.js [출력 폴더] [상태…]
 * 상태: demo (내장 예제) · worst (실제형 1시간 비행 + 긴 열 이름 · 한글 열 이름 · 추가 열 120개 · 긴 파일 이름)
 *       · empty (지상에서만 30 s — 이착륙 0) · many (같은 열 구성 12개 파일 이어 붙여 이착륙 12회)
 * 자료는 사람이 쓰는 길(파일 열기 #file → 분석)로 넣고, 탭마다 폭 1500 · 1024 · 390(아이폰) · 다크에서
 *   ① 페이지 가로 넘침 ② 화면 밖으로 나간 요소(가로 스크롤 상자 안은 뺌) ③ 잘렸는데 전체를 볼 길(title)이 없는 글 을 재고 스크린샷을 남긴다. */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const { makeFlight, toCsv, RUNWAYS } = require('../cases');
const { writeLongFlight } = require('../longflight');
const ROOT = path.resolve(__dirname, '..', '..'), URL = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'fta-break-ui'));
const ONLY = process.argv.slice(3);
const FIX = path.join(OUT, 'fixtures'); fs.mkdirSync(FIX, { recursive: true });

/* ---------- 최악 자료 (실제로 나올 법한 값만) ---------- */
const LONG_NAME = {   // ICD 원문 · 한글 설명을 그대로 열 이름으로 쓰는 기록기가 실제로 있음
  ENG_FF_LPH: 'ENG_FF_LPH (엔진 연료 유량, 터빈식 유량계 FT-2 보정계수 1.0213 적용)',
  OAT_C: 'OAT_C [ADS 1 외기온도 · 총온 보정 후]',
  FUEL_QTY_KG: 'FUEL_QTY_KG_TOTAL_LH_RH_CTR_TANK_SUM_GAUGE_FILTERED_1HZ',
  DL_RSSI_DBM: 'DL_RSSI_DBM_PRIMARY_C_BAND_GDT_ANTENNA_SECTOR_AUTO',
};
function worstFixture() {
  const raw = path.join(FIX, 'raw.csv');
  writeLongFlight(raw, 1, 20261211);
  const lines = fs.readFileSync(raw, 'utf8').split('\n');
  const head = lines[0].split(',').map(h => LONG_NAME[h] || h);
  const EXTRA = [];
  for (let i = 1; i <= 40; i++) EXTRA.push(`SG_WING_ROOT_${i % 2 ? 'LH' : 'RH'}_UPPER_SPAR_CAP_STRAIN_${String(i).padStart(3, '0')}_UE`);
  for (let i = 1; i <= 40; i++) EXTRA.push(`좌측 주날개 뿌리 상부 스파 캡 변형률 게이지 #${i} (με)`);
  for (let i = 1; i <= 40; i++) EXTRA.push(`TC_EXH_COLLECTOR_CYL${(i % 4) + 1}_POST_TURBO_${i}_DEGC`);
  const out = [head.concat(EXTRA).join(',')];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const ex = k % 20 === 1 ? EXTRA.map((_, j) => (j < 80 ? (120 + 30 * Math.sin(k / 3000 + j)).toFixed(1) : (640 + j).toFixed(1))) : EXTRA.map(() => '');
    out.push(lines[k] + ',' + ex.join(','));
  }
  fs.unlinkSync(raw);
  const f = path.join(FIX, '2026-12-11_KUS-FT 시험비행 제17차 (RTO 포함) 원본자료_ADS 이중계통_v3 최종_수정본.csv');
  fs.writeFileSync(f, out.join('\n') + '\n');
  return [f];
}
function emptyFixture() {
  const F = makeFlight(), rows = F.rows.filter(([t]) => t < 30);
  const f = path.join(FIX, 'ground_run_only.csv'); fs.writeFileSync(f, toCsv(F, rows)); return [f];
}
function manyFixture() {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const F = makeFlight({ start: 8 * 3600 + i * 600 });
    const f = path.join(FIX, `touch_and_go_${String(i + 1).padStart(2, '0')}.csv`); fs.writeFileSync(f, toCsv(F)); out.push(f);
  }
  return out;
}
const STATES = { demo: null, worst: worstFixture, empty: emptyFixture, many: manyFixture };

/* ---------- 재기 ---------- */
function measure() {
  const W = innerWidth, ctx = el => { const id = el.id ? '#' + el.id : ''; const c = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; const p = el.closest('[id]'); return `${el.tagName.toLowerCase()}${id}${c}${p && p !== el ? ` (in #${p.id})` : ''} “${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}”`; };
  const scrollerAnc = el => { for (let a = el.parentElement; a && a !== document.body && a.tagName !== 'MAIN'; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll)/.test(s.overflowX)) return a; } return null; };
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && el.offsetParent !== null; };
  const all = [...document.querySelectorAll('body *')].filter(e => !e.closest('.js-plotly-plot, svg, canvas, #breakUiBar') && vis(e));
  // 화면 밖 또는 자기 카드(.card) 밖으로 나간 요소 — .app 이 overflow:hidden 이라 페이지 가로 넘침으로는 안 보임
  const out = all.filter(e => { const r = e.getBoundingClientRect(), c = e.parentElement && e.parentElement.closest('.card'); const lim = Math.min(W, c ? c.getBoundingClientRect().right : W);
    return r.right > lim + 1 && !scrollerAnc(e) && getComputedStyle(e).position !== 'fixed'; });
  // 가장 바깥 요소만 (안에 든 것은 같은 원인)
  const outer = out.filter(e => !out.some(o => o !== e && o.contains(e)));
  const clipped = all.filter(e => { const s = getComputedStyle(e); return s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !e.title && !e.closest('[title]'); });
  // 글자 줄 수로 셈 (높이로 세면 같은 줄의 더 높은 단추에 맞춰 늘어난 단추까지 걸림)
  const lines = e => { const rg = document.createRange(); rg.selectNodeContents(e); const tops = new Set(); for (const r of rg.getClientRects()) if (r.width > 1) tops.add(Math.round(r.top / 4)); return tops.size; };
  const wraps = all.filter(e => e.matches('.badge, .chip, button, .btn, th') && !e.matches('.fstep') && e.getClientRects().length && (e.textContent || '').trim().length < 40 && lines(e) > 2);
  return { pageOver: document.documentElement.scrollWidth - W, out: outer.slice(0, 8).map(e => `${ctx(e)} → 오른쪽 끝 ${Math.round(e.getBoundingClientRect().right)} px (화면 ${W})`),
    clipped: clipped.slice(0, 8).map(ctx), wraps: wraps.slice(0, 6).map(ctx), nan: [...document.querySelectorAll('td, .num, .kpi, b')].filter(e => vis(e) && /(^|\s)(NaN|undefined|Infinity|null)(\s|$)/.test(e.textContent)).slice(0, 6).map(ctx) };
}

(async () => {
  const browser = require('../testpw').arm(await chromium.launch({ env: Object.assign({}, process.env, { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }) }));
  const report = [];
  for (const [name, mk] of Object.entries(STATES)) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    const files = mk ? mk() : null;
    for (const vp of [{ w: 1500, h: 950, theme: 'light' }, { w: 1024, h: 768, theme: 'light' }, { w: 390, h: 844, theme: 'light', mobile: true }, { w: 1500, h: 950, theme: 'dark' }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
      const page = await ctx.newPage(); const errs = [];
      page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.accept());
      await page.route('https://server.arcgisonline.com/**', r => r.abort());
      await page.goto(URL);
      await page.evaluate(t => localStorage.setItem('fta.theme', JSON.stringify(t)), vp.theme); await page.reload();
      // 상태 표시줄 (개발용 — 앱에는 없음)
      const bar = () => page.evaluate(s => { let b = document.getElementById('breakUiBar'); if (!b) { b = document.createElement('div'); b.id = 'breakUiBar'; b.style.cssText = 'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:99999;background:#e5e5ea;color:#111;border-radius:999px;padding:3px 10px;font:12px system-ui;opacity:.85;pointer-events:none'; document.body.appendChild(b); } b.textContent = s; }, `${name} · ${vp.w}px · ${vp.theme}`);
      try {
        if (!files) { await page.evaluate(() => $('#btnSample').click()); await page.waitForFunction(() => S.files.length >= 1, null, { timeout: 60000 }); }
        else {
          if (name === 'many') await page.evaluate(() => { const c = $('[data-cfg=concatSame]'); if (!c.checked) { c.click(); } });
          await page.setInputFiles('#file', files); await page.waitForFunction(n => S.files.length >= 1 && !S.busy, files.length, { timeout: 120000 });
          await page.waitForTimeout(500);
        }
        await page.waitForFunction(() => !$('#btnRun').disabled, null, { timeout: 60000 });
        await page.click('#btnRun');
        await page.waitForFunction(() => S.grid && !S.busy, null, { timeout: 180000 });
        await page.waitForTimeout(800);
      } catch (e) { errs.push('열기 · 분석: ' + e.message.split('\n')[0]); }
      const views = [['map', null], ['ov', null], ['ts', null], ['trk', null], ['evt', null], ['info', null], ['tool', 'fuel'], ['tool', 'perf'], ['tool', 'cmp']];
      for (const [tab, sub] of views) {
        const id = `${name}_${vp.w}_${vp.theme}_${tab}${sub ? '-' + sub : ''}`;
        try {
          const dis = await page.$eval(`#tabs button[data-tab=${tab}]`, b => b.disabled);
          if (dis) { report.push({ id, skip: '탭 꺼짐' }); continue; }
          await page.evaluate(t => showTab(t), tab);
          if (sub) await page.evaluate(s => { const b = document.querySelector(`#toolSeg [data-sub=${s}]`); if (b) b.click(); }, sub);
          await page.waitForTimeout(tab === 'trk' || tab === 'ov' || tab === 'ts' ? 1500 : 600);
          await bar();
          const m = await page.evaluate(measure);
          await page.screenshot({ path: path.join(OUT, id + '.png'), fullPage: vp.w === 390 || tab === 'map' || tab === 'evt' || tab === 'tool' || tab === 'info' });
          report.push(Object.assign({ id }, m));
        } catch (e) { report.push({ id, err: e.message.split('\n')[0] }); }
      }
      if (errs.length) report.push({ id: `${name}_${vp.w}_${vp.theme}`, jsErrors: errs.slice(0, 5) });
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  for (const r of report) {
    const bad = r.err || r.jsErrors || r.pageOver > 0 || (r.out && r.out.length) || (r.clipped && r.clipped.length) || (r.wraps && r.wraps.length) || (r.nan && r.nan.length);
    if (!bad) continue;
    console.log(`\n■ ${r.id}`);
    if (r.err) console.log('  오류', r.err);
    if (r.jsErrors) console.log('  JS 오류', r.jsErrors.join(' | '));
    if (r.pageOver > 0) console.log(`  페이지 가로 넘침 ${r.pageOver} px`);
    for (const x of r.out || []) console.log('  넘침', x);
    for (const x of r.clipped || []) console.log('  잘림(볼 길 없음)', x);
    for (const x of r.wraps || []) console.log('  줄바꿈된 버튼 · 칩', x);
    for (const x of r.nan || []) console.log('  NaN · undefined 표시', x);
  }
  console.log(`\n스크린샷 · report.json: ${OUT}`);
})();
