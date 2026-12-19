'use strict';
const QUIET = process.env.FTA_QUIET === '1' || process.argv.includes('--quiet');     // 실패 줄 · 합계만 (npm run check)
/* 동적 시험 — 시스템(E2E) 시험: node tests/reliability/e2e.js
 * 사람이 쓰는 순서대로 모든 화면·버튼·메뉴를 눌러 보며, 어느 단계에서도 JS 오류가 없고 받은 파일이 비어 있지 않은지 확인한다.
 * (라이트·다크 두 번, 지도 타일은 시험용 서버 흉내)
 * v0.82.15: 라이트 · 다크는 서로 다른 브라우저 문맥(저장소 · 내려받기 따로)이라 동시에 돌림. --jobs 1 이나 FTA_JOBS=1 이면 하나씩 */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const { makeFlight, toCsv } = require('../cases');
const { tile } = require('../tiles');
const ROOT = path.resolve(__dirname, '..', '..'), URL = 'file://' + (process.env.FTA_HTML ? path.resolve(process.env.FTA_HTML) : path.join(ROOT, 'index.html'));   // FTA_HTML=단일 HTML 로도 시험
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-e2e-'));
const JOBS = process.argv.includes('--jobs') ? +process.argv[process.argv.indexOf('--jobs') + 1] : +(process.env.FTA_JOBS || 2);
const byTheme = {};

async function scenario(browser, theme) {
  const results = byTheme[theme] = []; let step = '';      // 테마마다 따로 (동시에 돌아도 단계 이름이 섞이지 않게)
  const ok = (name, cond, info = '') => results.push({ step, name, ok: !!cond, info });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage(); ctx.newPage = undefined;
  const errs = []; page.on('pageerror', e => errs.push(`[${step}] ${e.message}${(e.stack || '').split('\n').slice(1, 3).map(x => ' ' + x.trim().replace(/^.*\//, '')).join('')}`));
  if (process.env.FTA_CPU) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.FTA_CPU });
  page.on('dialog', d => d.type() === 'prompt' ? d.accept('37.92 37.80 127.10 127.26') : d.accept());
  page.on('popup', async p => { await p.waitForTimeout(500); await p.close().catch(() => {}); });
  await page.route('https://server.arcgisonline.com/**', r => { const m = r.request().url().match(/tile\/(\d+)\/(\d+)\/(\d+)/); r.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile(+m[1], +m[3], +m[2], 127.19, 37.87) }); });
  if (process.env.FTA_COVERAGE) await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
  const S = async (name, fn) => { step = `${theme}: ${name}`; const n0 = errs.length;
    await page.evaluate(() => { for (const m of $$('.menu.open')) m.classList.remove('open'); $('#deckDlg').classList.remove('on'); });
    try { await fn(); } catch (e) { ok(name, false, e.message.split('\n')[0]); return; } ok(name, errs.length === n0, errs.slice(n0).join(' | ')); };
  let lastDl = '';
  const dl = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), fn()]); const p = path.join(TMP, `${theme}_${Date.now()}_${d.suggestedFilename()}`); await d.saveAs(p); lastDl = p; return fs.statSync(p).size; };
  const each = async (sel, fn) => { const n = (await page.$$(sel)).length; for (let i = 0; i < n; i++) { const el = (await page.$$(sel))[i]; if (el) await fn(el, i); } };
  const js = sel => page.evaluate(s => $(s).click(), sel);
  const tab = t => page.click(`#tabs button[data-tab=${t}]`);
  const wait = ms => page.waitForTimeout(ms);

  await page.goto(URL);
  await page.evaluate(t => localStorage.setItem('fta.theme', JSON.stringify(t)), theme); await page.reload();
  // 전역 상태 S 실행 중 확인(tests/s-guard.js)이 정말 켜져 있는지: 앱 파일처럼 읽힌 시험용 파일이 S.cfg 를 바꾸면 잡아야 함 (단일 HTML 에서는 꺼짐)
  if (!process.env.FTA_HTML) await S('전역 상태 실행 중 확인 자체 점검', async () => {
    await page.evaluate(() => new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'tests/s-guard-probe.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }));
    await page.evaluate(() => sGuardProbe()); await wait(200);
    ok('일부러 만든 주인 밖 쓰기를 잡음', (await page.evaluate(() => window.__ftaGuardLog || [])).some(m => m.includes('s-guard-probe.js: S.cfg')));
  });
  await S('빈 화면 · 단축키', async () => { for (const k of ['1', 'i', '2', '9', 'Escape']) await page.keyboard.press(k); await tab('map'); });
  await S('샘플 열기 · 분석', async () => { await js('#btnSample'); await page.waitForFunction(() => S.files.length === 2); await page.click('#btnRun'); await page.waitForFunction(() => S.grid && !S.busy, null, { timeout: 60000 }); });
  await S('자료 탭: 다시 판단 · 미리보기 · 추가 신호, 분석 설정: 활주로 추가', async () => {
    await tab('map'); await page.click('#btnReguess'); await page.selectOption('#previewSel', { index: 1 }); await page.fill('#extraFilter', 'a'); await wait(200);
    const x = await page.$('#extraList input[type=checkbox]:not([disabled])'); if (x) await x.check();
    await tab('cfg'); await page.click('#rwyAdd'); await wait(100); const del = await page.$$('[data-rwydel]'); if (del.length) await del[del.length - 1].click();
  });
  await S('프로파일 저장·적용·내보내기·가져오기·삭제', async () => {
    await page.fill('#profName', 'E2E 기체'); await page.click('#profSave'); await page.selectOption('#profSel', 'E2E 기체'); await page.click('#profApply');
    const n = await dl(() => page.click('#profExport')); ok('프로파일 파일 크기 > 0', n > 0);
    await page.setInputFiles('#profFile', lastDl);
    await page.selectOption('#profSel', 'E2E 기체'); await page.click('#profDel');
  });
  await S('다시 분석 (Ctrl+Enter)', async () => { await page.keyboard.press('Control+Enter'); await page.waitForFunction(() => /분석 완료/.test($('#msg').textContent) && !S.busy, null, { timeout: 60000 }); });
  await S('개요: 축 칩 · 이벤트 카드', async () => {
    await tab('ov'); await wait(500);
    const sel = await page.$('#ovAxEd select'); if (sel) { const v = await sel.evaluate(s => [...s.options].map(o => o.value).filter(Boolean)[2]); if (v) await sel.selectOption(v); }
    const rm = await page.$('#ovAxEd [data-rm]'); if (rm) await rm.click();
    const card = await page.$('#ovEvents [data-ev], #ovEvents .click'); if (card) { await card.click(); await tab('ov'); }
  });
  await S('타임라인: 드래그 구간 · 시험점 · 전체', async () => {
    const b = await page.$eval('#tlCanvas', c => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    await page.mouse.move(b[0] + b[2] * 0.3, b[1] + b[3] * 0.5); await page.mouse.down(); await page.mouse.move(b[0] + b[2] * 0.6, b[1] + b[3] * 0.5, { steps: 5 }); await page.mouse.up();
    await page.mouse.click(b[0] + b[2] * 0.45, b[1] + b[3] * 0.5); await page.click('#tlMark'); await page.keyboard.press('m'); await page.click('#tlAll');
  });
  await S('시간 그래프: 템플릿 · 위 가로축 · 검색 · 칸/축 · 구간 통계 · 커서', async () => {
    await tab('ts'); await wait(500);
    await each('#tsTpl button', async b => { await b.click(); await wait(250); });
    for (const v of ['hms', 'elapsed', 'dist', 'clock', 'none']) { await page.selectOption('#tsXTop', v); await wait(200); }
    await page.fill('#tsFilter', 'WOW'); await wait(150); await page.fill('#tsFilter', '');
    for (const [i, v] of [[0, 2], [1, 3]]) { const el = (await page.$$('#tsSignals select'))[i]; if (el) { await el.selectOption({ index: v }); await wait(300); } }
    await page.click('#tsPanelReset');
    for (const id of ['#tsModeColor', '#tsEvents']) { await page.click(id); await wait(150); await page.click(id); }
    const st = await page.$('#tsStatCopy'); if (st) await st.click();
    await page.evaluate(() => Plotly.relayout($('#tsPlot'), { 'xaxis.range': [tx(S.grid.t[3000]), tx(S.grid.t[9000])] })); await wait(600);
    const cm = await page.$('.ptool input[value=cursor]'); if (cm) { await cm.check(); const bb = await page.$eval('#tsPlot', d => { const r = d.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); await page.mouse.click(bb[0] + bb[2] * 0.4, bb[1] + bb[3] * 0.3); await page.mouse.click(bb[0] + bb[2] * 0.6, bb[1] + bb[3] * 0.3); await page.$eval('.ptool input[value=label]', e => e.click()); }
  });
  await S('그래프 도구: 복사 · 발표용 PNG · PNG · SVG · 값 표시', async () => {
    await page.$eval('#tsPlot', d => copyPlot(d)); await wait(800);
    let n = await dl(() => page.$eval('#tsPlot', d => savePresPlot(d, 'half'))); ok('발표용 PNG > 10 KB', n > 10000);
    n = await dl(() => page.click('#tab-ts .ptool [data-img=svg]')); ok('SVG > 10 KB', n > 10000);
    await page.evaluate(() => { const d = $('#tsPlot'); const tr = d.data.findIndex(t => t.x && t.x.length > 10); if (tr >= 0) addLabel(d, { data: d.data[tr], curveNumber: tr, pointNumber: 5, x: d.data[tr].x[5], y: d.data[tr].y[5], xaxis: d._fullLayout.xaxis, yaxis: d._fullLayout.yaxis }); });
    await page.click('#tab-ts .ptool [data-lbclear]');
  });
  await S('비행경로: 색 · 고도 · 3D · 지도 받기 · 공역 편집 · 가져오기 · 지도 파일', async () => {
    await tab('trk'); await wait(600);
    for (const v of ['phase', 'alt', 'mode']) { await page.check(`input[name=trkColor][value=${v}]`); await wait(300); }
    await page.fill('#trkEx', '5'); await page.dispatchEvent('#trkEx', 'change'); await page.click('#trkEvents'); await page.click('#trkEvents');
    await page.click('#geoFetch'); await page.waitForFunction(() => GEO.imgs.length >= 1, null, { timeout: 60000 });
    await page.fill('#geoRwyW', '30'); await page.dispatchEvent('#geoRwyW', 'change');
    await page.click('#asAdd'); await page.fill('#asName', '시험 공역'); await page.fill('#asCeil', '1500'); await page.fill('#asPts', "37°48'N 127°08'E\n37°48'N 127°16'E\n37°54'N 127°16'E\n37°54'N 127°08'E"); await page.check('#asCheckOn'); await page.click('#asOk');
    await page.click('#asAdd'); await page.selectOption('#asKind', 'circle'); await page.fill('#asName', '관제권'); await page.fill('#asPts', '37.86, 127.18'); await page.fill('#asR', '5'); await page.click('#asOk');
    await page.click('[data-asedit="0"]'); await page.click('#asCancel');
    const gj = path.join(TMP, theme + '_as.geojson'); fs.writeFileSync(gj, JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'GJ', ceiling: 3000 }, geometry: { type: 'Polygon', coordinates: [[[127.1, 37.8], [127.3, 37.8], [127.3, 37.95], [127.1, 37.8]]] } }] }));
    const kml = path.join(TMP, theme + '_r.kml'); fs.writeFileSync(kml, '<kml><Placemark><name>route</name><LineString><coordinates>127.15,37.85,0 127.2,37.9,0</coordinates></LineString></Placemark><Placemark><name>K</name><Polygon><outerBoundaryIs><LinearRing><coordinates>127.1,37.8 127.2,37.8 127.2,37.9 127.1,37.8</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>');
    const csv = path.join(TMP, theme + '_pts.csv'); fs.writeFileSync(csv, '37.80,127.10\n37.80,127.30\n37.95,127.30\n');
    const png = path.join(TMP, theme + '_map.png'); fs.writeFileSync(png, tile(14, 13979, 6324, 127.19, 37.87));
    await page.setInputFiles('#geoFile', [gj, kml, csv]); await wait(400);
    await page.setInputFiles('#geoFile', [png]); await wait(400);
    const n = await dl(() => page.click('#geoSave')); ok('지도 파일 > 0', n > 1000);
    await page.setInputFiles('#geoFile', lastDl); await wait(300);
    await page.click('#geoBgOn'); await page.click('#geoBgOn'); await page.fill('#geoOpa', '0.6'); await page.dispatchEvent('#geoOpa', 'change');
    await page.selectOption('#geoUrlSel', ''); await page.fill('#geoUrl', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'); await page.dispatchEvent('#geoUrl', 'change');
    await page.evaluate(() => { const a = $$('[data-gdel]'); if (a.length > 1) a[a.length - 1].click(); }); await wait(300);
    await page.evaluate(() => { const a = $$('[data-asdel]'); if (a.length) a[a.length - 1].click(); }); await wait(300);
  });
  await S('교차 그래프: 프리셋 · 축 칩 · 색 · 선', async () => {
    await tab('xy'); await wait(500);
    for (let i = 0; i < 4; i++) { const b = (await page.$$('#xyPresets button'))[i]; if (b) { await b.click(); await wait(250); } }
    const sel = await page.$('#xyAxEd select'); if (sel) { await sel.selectOption({ index: 2 }); await wait(300); }
    for (const v of ['phase', 'time', 'mode']) { if (await page.$(`input[name=xyColor][value=${v}]`)) { await page.check(`input[name=xyColor][value=${v}]`); await wait(200); } }
    await page.click('#xyLines');
  });
  await S('이륙·착륙: 모든 이벤트', async () => { await tab('evt'); for (const v of await page.$$eval('#evtSel option', o => o.map(x => x.value))) { await page.selectOption('#evtSel', v); await wait(400); await page.click('#evtWindCopy'); }
    ok('이착륙 경로·높이 그림', await page.evaluate(() => $('#evtProf').data.length > 3)); ok('이착륙 바람 그림·표', await page.evaluate(() => $('#evtWind').data.length > 0 && !!$('#evtWindTable'))); });
  await S('세로축 0 부터 끄기·켜기', async () => { await tab('cfg'); await page.evaluate(() => { for (const d of $$('details.fs')) d.open = true; }); for (let k = 0; k < 2; k++) { await page.click('[data-cfg=yZero]'); await wait(300); } await tab('ts'); await wait(300); });
  await S('왼쪽·오른쪽 세로축 편집기 (시간 그래프·이착륙·고도 프로필·개요): 넣기 · 빼기 · 새 칸', async () => {
    const add = async (sel) => { const v = await page.$$eval(`${sel} option`, o => o.map(x => x.value).filter(Boolean)); if (v.length) { await page.selectOption(sel, v[v.length - 1]); await wait(400); } return v.length; };
    await tab('ts'); await wait(300);
    await page.evaluate(() => { $('#tsAxBox').open = true; }); await wait(200);
    ok('시간 그래프 편집기 칸 줄 있음', (await page.$$('#tsAxEd .axrow')).length > 0);
    await add('#tsAxEd [data-add="0|R"]'); await add('#tsAxEd [data-add="0|L"]'); await add('#tsAxEd [data-addrow]');
    const rm = await page.$('#tsAxEd [data-rm] >> nth=-1'); if (rm) { await rm.click(); await wait(400); }
    await tab('evt'); await wait(400); await add('#evtAxEd [data-add="0|R"]'); const er = await page.$('#evtAxEd [data-rm] >> nth=-1'); if (er) { await er.click(); await wait(400); }
    await tab('trk'); await wait(400); await add('#prAxEd [data-add="0|R"]'); ok('고도 프로필 오른쪽 축', await page.evaluate(() => !!$('#trkProf').layout.yaxis2));
    await tab('ov'); await wait(400); await add('#ovAxEd [data-add="0|R"]');
  });
  await S('이륙거리 판정 탭: 이착륙 탭에서 보내기 · 받기 · 다시 보내면 그 줄 고침', async () => {     // 0.95.0 TakeoffLearn
    await tab('evt'); await wait(300); const to = await page.$$eval('#evtSel option', o => o.map(x => x.value).filter(v => /^to:/.test(v)));
    ok('이륙 이벤트 있음', to.length > 0); await page.selectOption('#evtSel', to[0]); await wait(300);
    ok('이륙을 고르면 보내기 단추 보임', await page.evaluate(() => !$('#evtTko').hidden));
    await page.click('#evtTko'); await page.waitForFunction(() => /이륙거리 판정 \(.+\): 새 줄 1 · 고친 줄 0/.test($('#msg').textContent), null, { timeout: 20000 });
    const fr = page.frames().find(f => f !== page.mainFrame() && /TakeoffLearn|srcdoc/.test(f.url()));
    ok('TakeoffLearn 화면이 탭 안에 열림', !!fr);
    const st = fr && await fr.evaluate(() => { const S = window.__app.state(), k = S.UI.ac; return { n: S.Tests[k].length, row: S.Tests[k][S.Tests[k].length - 1], info: S.Info[k][S.Info[k].length - 1] }; });
    ok('받은 줄: 18칸 · 지상활주 > 0 · 사용 0 · 풍속 높이 10', st && st.row.length === 18 && st.row[5] > 0 && st.row[6] === 0 && st.row[12] === 10, JSON.stringify(st && st.row));
    ok('시험 기록: ID-TO1 · ISO 날짜 · 측정 방법 · 비고에 파일 이름', st && /-TO1$/.test(st.info[0]) && /^\d{4}-\d{2}-\d{2}$/.test(st.info[1]) && /GNSS/.test(st.info[4]) && /sample_fcc\.csv/.test(st.info[5]), JSON.stringify(st && st.info));
    await page.click('#tkoAll'); await page.waitForFunction(() => /고친 줄 [1-9]/.test($('#msg').textContent), null, { timeout: 20000 });
    ok('다시 보내면 새 줄이 아니라 그 줄을 고침', (await fr.evaluate(() => { const S = window.__app.state(); return S.Tests[S.UI.ac].length; })) === st.n);
    await page.evaluate(() => { $('#tkoPrev').closest('details').open = true; });
    ok('보낼 값 표', /시험 ID[\s\S]*-TO1/.test(await page.textContent('#tkoPrev')));
  });
  await S('이착륙 실측 누적 (0.98.0): 무인기 골라 이륙 보내기 · 착륙 저장 · 누적 화면 · 예측 대비 % = 엔진 · JSON 왕복', async () => {
    await tab('evt'); await wait(300); await page.selectOption('#evtAc', '1');
    const to = await page.$$eval('#evtSel option', o => o.map(x => x.value).filter(v => /^to:/.test(v))); await page.selectOption('#evtSel', to[0]); await wait(300);
    await page.click('#evtTko'); await page.waitForFunction(() => /이륙거리 판정 \(.+\): /.test($('#msg').textContent), null, { timeout: 20000 });
    const fr = page.frames().find(f => f !== page.mainFrame() && /TakeoffLearn|srcdoc/.test(f.url()));
    const nm = await fr.evaluate(() => window.__app.state().Ref[1].Name);
    ok('고른 무인기(두 번째)에 들어감 · 알림에 그 이름', (await fr.evaluate(() => window.__app.state().Tests[1].length)) >= 1 && (await page.textContent('#msg')).includes(nm));
    await page.evaluate(async () => {     // 예측 비교가 되는 가상 줄 (중량 · 기온 · 고도 · 정풍 · 경사 · 지상활주 · 사용 1)
      const f = await tkoFrame();
      f.contentWindow.postMessage({ type: 'fta-tko-add', ac: 1, quiet: true, rows: [{ row: [1600, 22, 0, 1.5, 0.3, 368, 1, 1, 0, 0, null, 1, 10, null, null, null, 0, null], info: ['E2E-ACC-1', '2026-12-01', '1호기', '', '줄자', ''] }] }, '*');
    });
    await wait(600);
    await tab('evt'); const ld = await page.$$eval('#evtSel option', o => o.map(x => x.value).filter(v => /^ld:/.test(v))); await page.selectOption('#evtSel', ld[0]); await wait(300);
    ok('착륙을 고르면 착륙 누적 단추 · 이륙 보내기 숨김', await page.evaluate(() => !$('#evtAcc').hidden && $('#evtTko').hidden));
    await page.click('#evtAcc'); ok('착륙 누적 저장 알림', /착륙 누적 \(.+\): 새 줄 1/.test(await page.textContent('#msg')));
    await tab('tool'); await page.click('#toolSeg [data-sub=accum]'); await page.click('#accKind [data-acck=to]');
    await page.waitForFunction(() => /비행시험 \d+줄/.test($('#accNote').textContent), null, { timeout: 20000 });
    const n = await fr.evaluate(() => window.__app.state().Tests[1].length);
    ok('이륙 누적: 줄 표 = 이륙거리 판정 표 전체', (await page.$$('#accRowTbl tr')).length - 1 === n);
    const want = await fr.evaluate(() => { const S = window.__app.state(), Dg = window.TakeoffEngine.corrFromTests(window.__app.models()[1], S.Tests[1], S.Cfg).Dg, i = S.Info[1].findIndex(q => q[0] === 'E2E-ACC-1'); return 100 * (Math.exp(Dg.r[i]) - 1); });
    const got = await page.$$eval('#accRowTbl tr', R => { const r = R.find(x => /E2E-ACC-1/.test(x.textContent)); return r ? r.children[11].textContent : ''; });
    ok('예측 대비 % = 엔진 corrFromTests (소수 1자리)', isFinite(want) && Math.abs(parseFloat(got) - want) <= 0.051, `${got} / ${want}`);
    ok('출처 칸: 분석기 · 직접 입력', /분석기/.test(await page.textContent('#accRowTbl')) && /직접 입력/.test(await page.textContent('#accRowTbl')));
    await page.check('#accFta'); await wait(300); ok('분석기 자료만 거르기', !/E2E-ACC-1/.test(await page.textContent('#accRowTbl')));
    await page.uncheck('#accFta'); await wait(300);
    await page.click('#accKind [data-acck=ld]'); await wait(400);
    ok('착륙 누적: 줄 1 (-LD)', (await page.$$('#accRowTbl tr')).length === 2 && /-LD1/.test(await page.textContent('#accRowTbl')));
    const sz = await dl(() => page.click('#accExp')); ok('착륙 누적 JSON 내보내기', sz > 0 && /FtaLandingAccum/.test(fs.readFileSync(lastDl, 'utf8')));
    await page.click('[data-accdel]'); await wait(300); ok('지우기 (확인 창) → 줄 없음', !(await page.$('#accRowTbl')));
    await page.setInputFiles('#accImp', lastDl); await wait(400); ok('JSON 가져오기 → 다시 1줄', (await page.$$('#accRowTbl tr')).length === 2);
    await dl(() => page.click('#accCsv')); const lc = fs.readFileSync(lastDl, 'utf8');
    ok('착륙 누적 표 CSV (0.98.1): 구분 · 구간 표 · 시험별 1줄', /구분,착륙/.test(lc) && /\[중량 · 기온 구간별\]/.test(lc) && /\n\[시험별\]\n시험 ID,/.test(lc) && /-LD1,/.test(lc));
    await page.click('#accKind [data-acck=to]'); await page.waitForFunction(() => /비행시험 \d+줄/.test($('#accNote').textContent), null, { timeout: 20000 });
    await dl(() => page.click('#accCsv')); const tc = fs.readFileSync(lastDl, 'utf8');
    ok('이륙 누적 표 CSV: 가상 줄 · 출처 · 예측 대비 칸', /구분,이륙/.test(tc) && /E2E-ACC-1,2026-12-01,1호기,직접 입력,1,1600,22,/.test(tc) && /예측 대비 %/.test(tc));
    const pn = await page.$$eval('#accP1, #accP2', D => D.filter(d => d.data).length);
    if (pn) { const pz = await dl(() => page.click('#accPng')); ok('그래프 PNG 저장 (0.98.1): PNG 파일', pz > 1000 && fs.readFileSync(lastDl).slice(1, 4).toString() === 'PNG'); await wait(2500); }
    else { await page.click('#accPng'); ok('그릴 점이 없으면 PNG 저장 안내', /저장할 그래프가 없습니다/.test(await page.textContent('#msg'))); }
    await page.evaluate(() => { saveLS('fta.accum.ac', 0); accAcFill(); });
    // 0.98.2 이륙거리 판정 화면 = 분석기 글씨 · 메뉴 띠 · 다크
    const sk = await fr.evaluate(() => ({ n: document.querySelectorAll('#fta-skin').length, fs: getComputedStyle(document.body).fontSize, nav: getComputedStyle(document.querySelector('nav')).flexDirection,
      app: getComputedStyle(document.querySelector('.app')).flexDirection, dark: document.documentElement.classList.contains('fta-dark') }));
    ok('이륙거리 판정 모양: 글씨 13px · 메뉴 위쪽 띠 · 모양 한 개 · 테마 따라감 (0.98.2)', sk.n === 1 && sk.fs === '13px' && sk.app === 'column' && sk.nav === 'row' && sk.dark === (theme === 'dark'), JSON.stringify(sk));
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme === 'dark' ? 'light' : 'dark'); await wait(300);
    ok('다크 · 라이트를 바꾸면 이륙거리 판정 화면도', (await fr.evaluate(() => document.documentElement.classList.contains('fta-dark'))) === (theme !== 'dark'));
    await page.evaluate(() => applyTheme()); await wait(300);
  });
  await S('이착륙: 성능 해석 6칸 (0.97.0, MATLAB fta_plot perf 와 같은 그림)', async () => {
    await tab('evt'); await wait(300);
    for (const ty of ['to', 'ld']) {
      const v = (await page.$$eval('#evtSel option', o => o.map(x => x.value))).find(x => x.startsWith(ty + ':')); if (!v) { ok(`${ty} 이벤트 있음`, false); continue; }
      await page.selectOption('#evtSel', v); await page.waitForFunction(() => { const d = $('#evtPerf'); return d && d._fullLayout && d._perf; }, null, { timeout: 20000 }); await wait(300);
      const r = await page.evaluate(() => { const d = $('#evtPerf'), L = d._fullLayout; return { ax: Object.keys(L).filter(k => /^xaxis\d*$/.test(k)).length, title: L.title.text, ann: L.annotations.map(a => a.text).join('|'), I: d._perf }; });
      ok(`${ty}: 6칸 · 제목`, r.ax === 6 && (ty === 'to' ? /이륙 #\d+ 성능 해석/ : /착륙 #\d+ 성능 해석/).test(r.title), `${r.ax} ${r.title}`);
      if (ty === 'to') ok('이륙: 속도 · 피치 · 높이–거리 · 가속도–속도 · 거리 · 바람 칸 · 평균 가속도 값', ['속도 – 시간', '피치각 – 시간', '높이 – 거리', '가속도 – 속도', '거리 – 시간', '바람'].every(x => r.ann.includes(x)) && r.I.accMean > 0, String(r.I.accMean));
      else ok('착륙: 접근 경로 · 강하율 · 속도 · 하중/피치 · 감속도–속도 · 바람 칸 · 감속도 · 착륙 거리', ['접근 경로', '강하율 – 시간', '속도 – 시간', '감속도 – 속도', '바람'].every(x => r.ann.includes(x)) && r.I.decMean > 0 && r.I.landingDist > r.I.rollGS, JSON.stringify([r.I.decMean, r.I.landingDist]));
    }
  });
  await S('이착륙: 접지점 분산 · 목표 상자 · 표 복사', async () => {
    await tab('evt'); await wait(300); await page.fill('[data-cfg=tdBoxAlong]', '200'); await page.dispatchEvent('[data-cfg=tdBoxAlong]', 'change'); await wait(300); await page.click('#tdCopy');
  });
  await S('시간 그래프: 시간 구간 · 조종방식 구간 · 전체', async () => {
    await tab('ts'); await wait(400);
    await page.fill('#tsT0', '60'); await page.fill('#tsT1', '+00:03:00'); await page.click('#tsRangeGo'); await wait(400);
    await page.fill('#tsT1', 'zz'); await page.press('#tsT1', 'Enter'); await wait(200);
    // 0.90.5: 구간 목록은 고른 조합을 따라 바뀜 → 고를 때마다 전체 선택으로 되돌리고 목록을 다시 읽음
    for (let i = 0; i < 6; i++) { await page.click('#tsAll'); await wait(300); const vs = (await page.$$eval('#tsSeg option', o => o.map(x => x.value))).filter(Boolean); if (i >= vs.length) break; await page.selectOption('#tsSeg', vs[i]); await wait(300); }
    await page.click('#tsAll'); await wait(300); await page.uncheck('#tsSegOnly'); const v1 = (await page.$$eval('#tsSeg option', o => o.map(x => x.value))).filter(Boolean)[0]; if (v1) { await page.selectOption('#tsSeg', v1); await wait(300); }
    await page.check('#tsSegOnly'); await page.click('#tsRangeAll'); await wait(400);
  });
  await S('교차 그래프: 깊이(Z) 3D · 색 구분 · 2D 로', async () => {
    await tab('xy'); await wait(400);
    const zs = (await page.$$eval('#xyZ option', o => o.map(x => x.value))).filter(Boolean);
    if (zs[0]) { await page.selectOption('#xyZ', zs[zs.length > 2 ? 2 : 0]); await wait(800);
      for (const v of ['phase', 'time', 'mode']) { await page.check(`input[name=xyColor][value=${v}]`); await wait(400); }
      await page.check('#xyLines'); await wait(400); await page.uncheck('#xyLines'); await wait(300);
      await tab('ts'); await wait(200); await tab('xy'); await wait(800); await page.selectOption('#xyZ', ''); await wait(500); }
  });
  await S('비행조종방식(품질·분석 정보 탭): 구간 · 짧은 구간 · 이름 · 복사', async () => {
    await tab('info'); await wait(400);
    for (const v of await page.$$eval('#mtRange option', o => o.map(x => x.value))) { await page.selectOption('#mtRange', v); await wait(200); }
    await page.fill('#mtMin', '5'); await page.dispatchEvent('#mtMin', 'change'); await page.click('#mtCopy');
    if (await page.$('[data-mname]')) { await page.fill('[data-mname]', '수동'); await page.dispatchEvent('[data-mname]', 'change'); await wait(300); }
  });
  await S('품질 · 분석 기록 저장/열기', async () => {
    await tab('info'); await wait(300);
    await page.fill('[data-cfg=gcsLat]', '37.5'); await page.fill('[data-cfg=gcsLon]', '127.0'); await page.dispatchEvent('[data-cfg=gcsLon]', 'change'); await wait(300);
    await page.fill('[data-cfg=linkGap]', '0.1'); await page.dispatchEvent('[data-cfg=linkGap]', 'change'); await wait(400);
    if (await page.$('#lkTable')) await page.click('#lkCopy');
    if (await page.$('#lkBox tr[data-lkt]')) { await page.click('#lkBox tr[data-lkt]'); await tab('info'); await wait(300); }
    await page.fill('[data-cfg=gcsLat]', ''); await page.fill('[data-cfg=gcsLon]', ''); await page.fill('[data-cfg=linkGap]', '1'); await page.dispatchEvent('[data-cfg=linkGap]', 'change'); await wait(300);
    const n = await dl(() => js('#btnRecSave')); ok('분석 기록 > 1 KB', n > 1000);
    await page.setInputFiles('#recFile', lastDl); await wait(500);
    await page.click('#btnRun'); await page.waitForFunction(() => /분석 완료/.test($('#msg').textContent) && !S.busy, null, { timeout: 60000 });
    ok('기록으로 다시 분석 → 재현 확인 일치', await page.evaluate(() => !!(S.repro && S.repro.ok)), await page.evaluate(() => S.repro ? S.repro.rows.filter(r => !r[4]).slice(0, 3).map(r => r.join(' ')).join(' | ') : '재현 결과 없음'));
  });
  await S('내보내기 CSV 3종', async () => {
    for (const id of ['#btnExpEv', '#btnExpMode', '#btnExpGrid']) { const n = await dl(() => js(id)); ok(`${id} > 0`, n > 100); }
  });
  await S('ICD: 열기 · 표 구성 · 검색 · 추가 신호 · 저장 · 지우기 · 가져오기', async () => {
    await tab('icd'); await page.setInputFiles('#icdFile', path.join(ROOT, 'tests', 'fixtures', 'esicd_sample.accdb')); await page.waitForFunction(() => ICD.dict && ICD.dict.list.length > 3000, null, { timeout: 60000 }); await wait(300);
    const ed = await page.$('[data-icded]'); if (ed) { await ed.click(); const rs = await page.$('[data-icdrole]'); if (rs) await rs.selectOption({ index: 1 }); await page.click('#icdRebuild'); await wait(300); }
    await page.selectOption('[data-icduse="1"]', 'param'); await wait(300); await page.selectOption('[data-icduse="1"]', 'none'); await wait(300);
    await page.fill('#icdQ', '고도'); await wait(300); await page.check('#icdOnlyCsv'); await wait(200); await page.uncheck('#icdOnlyCsv');
    const n = await dl(() => page.click('#icdSaveJson')); ok('ICD 사전 json > 10 KB', n > 10000);
    const j = lastDl;
    await page.click('#icdClear'); await wait(300); await page.setInputFiles('#icdFile', j); await page.waitForFunction(() => ICD.dict && ICD.dict.list.length > 3000);
    await page.setInputFiles('#icdFile', path.join(ROOT, 'tests', 'fixtures', 'icd_export_euckr.csv')); await page.waitForFunction(() => ICD.dict && ICD.dict.list.length < 100, null, { timeout: 30000 });
  });
  await S('분석 도구: 계산 채널 · 안정 구간 · 명령 추종 · 보정 · 비교', async () => {
    await tab('tool'); await page.click('#toolSeg [data-sub=calc]'); await wait(200);
    await each('[data-fex]', async b => { await b.click(); await wait(150); });
    await page.click('#fxAdd'); const ex = await page.$$('[data-fexpr]'); await ex[ex.length - 1].fill('smooth(deriv(alt_msl), 2) * 60'); await page.click('#fxApply'); await wait(200);
    const fv = await page.$('[data-fvar]'); if (fv) await fv.click();
    await page.click('[data-fdel="0"]'); await wait(200);
    await page.click('#toolSeg [data-sub=steady]'); await page.click('#scAdd'); await page.click('#scRun'); await wait(400);
    const row = await page.$('[data-sct]'); if (row) { await page.click('#scMark'); await page.click('#scCopy'); await row.click(); await tab('tool'); }
    await page.click('#toolSeg [data-sub=track]'); await page.click('#tpAdd'); await page.click('[data-tprun="0"]'); await wait(400); const tc = await page.$('#tpCopy'); if (tc) await tc.click();
    const st = await page.$('[data-tpst]'); if (st) await st.click();
    await page.click('#toolSeg [data-sub=corr]'); await wait(300);
    for (const [k, v] of [['wT', '1000'], ['wS', '1100'], ['slopeTO', '1'], ['windMan', '5'], ['windMan', '']]) { await page.fill(`[data-corr=${k}]`, v); await page.dispatchEvent(`[data-corr=${k}]`, 'change'); await wait(150); }
    await page.click('#corrCopy');
    await page.click('#toolSeg [data-sub=cmp]'); await page.fill('#cmpName', 'A'); await page.click('#cmpAdd'); await page.fill('#cmpName', 'B'); await page.click('#cmpAdd'); await wait(300);
    await page.selectOption('#cmpMetric', 'sink'); await page.selectOption('#cmpTrace', 'ld:eas'); await page.click('[data-hup="1"]'); await page.click('#cmpCopy');
    const n = await dl(() => page.click('#cmpExport')); ok('이력 파일 > 0', n > 100);
    await page.setInputFiles('#cmpFile', lastDl); await wait(300);
    ok('이력 파일 다시 가져오기 → 같은 기록 건너뜀 (0.98.1)', /이력 0개를 가져왔습니다 \(건너뜀: 이미 있는 기록 2개\)/.test(await page.textContent('#msg')), await page.textContent('#msg'));
    const dir = path.join(TMP, `${theme}_cmpdir`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'rec1.json'), await page.evaluate(async () => { await fileHashesReady(); return JSON.stringify(analysisRecord()); }));
    fs.writeFileSync(path.join(dir, 'other.json'), '{"a":1}'); fs.writeFileSync(path.join(dir, 'raw.csv'), 't,a\n0,1\n');
    await page.setInputFiles('#cmpDir', dir); await wait(500);
    ok('폴더에서 모두 가져오기: 분석 기록 1 · 다른 파일 2 건너뜀', /이력 1개를 가져왔습니다 \(건너뜀: 분석 기록이 아닌 파일 2개\)/.test(await page.textContent('#msg')) && (await page.$$('[data-hdel]')).length === 3, await page.textContent('#msg'));
    await page.setInputFiles('#cmpDir', dir); await wait(500); ok('같은 폴더 다시 → 이미 있는 기록 1 건너뜀', /이미 있는 기록 1개/.test(await page.textContent('#msg')) && (await page.$$('[data-hdel]')).length === 3);
    await dl(() => page.click('#cmpCsv')); const csv = fs.readFileSync(lastDl, 'utf8').replace(/^\uFEFF/, '').split('\n');
    ok('요약표 CSV: 머리 17칸 · 이륙 줄 · 착륙 줄 · 종합 판정 칸', csv[0].split(',').length === 17 && /^이름,시험 번호/.test(csv[0]) && csv.some(l => /,이륙,1,/.test(l)) && csv.some(l => /,착륙,1,/.test(l))
      && /,(적합|주의|부적합|판정 보류)$/.test(csv[1]), csv.slice(0, 2).join(' / '));
    while (await page.$('[data-hdel]')) { await page.click('[data-hdel]'); await wait(100); }
  });
  await S('검증 · 기존 방법 비교 · 사용성 측정 (v0.20)', async () => {
    await tab('evt'); ok('이착륙 상세에 불확도', /불확도 \(95 %/.test(await page.textContent('#evtKpi')));
    await tab('ov'); ok('개요에 기본값과 다른 설정', /기본값과 다른 판정 설정/.test(await page.textContent('#ovQuality')));
    await tab('tool'); await page.click('#toolSeg [data-sub=valid]'); await wait(200);
    await page.fill('#valMethod', '수작업'); await page.dispatchEvent('#valMethod', 'change');
    await page.fill('[data-vref="TO1.roll"]', '380'); await page.press('[data-vref="TO1.roll"]', 'Tab'); await wait(150);
    await page.fill('[data-vrefu="TO1.roll"]', '3'); await page.press('[data-vrefu="TO1.roll"]', 'Tab'); await wait(150);
    await page.fill('[data-valu="valUdist"]', '4'); await page.dispatchEvent('[data-valu="valUdist"]', 'change'); await wait(150);
    ok('검증 판정 표시', /합격|불합격/.test(await page.textContent('#valTable')));
    let n = await dl(() => page.click('#valTpl')); ok('기준값 양식 CSV', n > 50);
    await page.setInputFiles('#valFile', lastDl); await wait(200);
    n = await dl(() => page.click('#valCsv')); ok('검증 결과 CSV', n > 50);
    await page.click('#valCopy'); await page.click('#valHist'); await wait(300);
    ok('누적 표에 1회', /검증 1회/.test(await page.textContent('#tool-valid')));
    await page.click('#valClear'); await wait(150);
    await page.click('#toolSeg [data-sub=ux]'); await wait(200);
    await page.fill('#uxPid', 'P9'); await page.click('#uxStart'); await wait(300);
    await tab('ts'); await page.click('#uxBadge'); await wait(200);
    await page.click('[data-uxend="도움 받고 성공"]'); await wait(200);
    await page.fill('#uxManSec', '12:30'); await page.selectOption('#uxMethod', '기존 방법'); await page.fill('#uxManErr', '2'); await page.click('#uxManAdd'); await wait(200);
    for (let i = 0; i < 10; i++) await page.check(`input[name="sus${i}"][value="${i % 2 ? 1 : 5}"]`);
    await page.click('#susSave'); await wait(200); ok('SUS 100', /SUS 100/.test(await page.textContent('#susOut')));
    ok('기존 방법 대비 표', !!(await page.$('#uxRatio')));
    n = await dl(() => page.click('#uxJson')); ok('사용성 기록 JSON', n > 100);
    await page.click('#uxWipe'); await page.setInputFiles('#uxFile', lastDl); await wait(300);
    ok('기록 합치기 (과업 2 + SUS 1)', (await page.evaluate(() => [uxLoad().tasks.length, uxLoad().sus.length])).join() === '2,1');
    n = await dl(() => page.click('#uxCsv')); ok('사용성 기록 CSV', n > 100);
    await page.click('#uxCopy'); await js('[data-uxdel="0"]'); await page.click('#uxWipe'); await wait(150);
    await page.click('#toolSeg [data-sub=cmp]'); while (await page.$('[data-hdel]')) { await page.click('[data-hdel]'); await wait(100); }
  });
  await S('발표 자료: PowerPoint · ZIP', async () => {
    await page.click('#btnDeck'); await page.click('#deckNone'); await page.click('#deckAll');
    let n = await dl(() => page.click('#deckPptx')); ok('PowerPoint > 300 KB', n > 300000);
    await page.click('#btnDeck'); n = await dl(() => page.click('#deckZip')); ok('그림 ZIP > 300 KB', n > 300000);
    await page.click('#btnDeck'); await page.click('#deckCancel');
  });
  await S('그래프 모두 (PNG zip) · 그림 머리줄', async () => {     // 0.94.15
    const prev = await page.evaluate(() => Object.assign({}, testInfo()));
    await page.evaluate(() => { for (const [k, v] of [['no', 'FT 9/1'], ['date', '2026-12-04'], ['ac', '시험기'], ['op', '조종자갑']]) { const el = document.createElement('input'); el.dataset.ti = k; el.value = v; document.body.appendChild(el); el.dispatchEvent(new Event('input', { bubbles: true })); el.remove(); } });
    const st = await page.evaluate(() => figStamp(figName($('#evtWind'))));
    ok('머리줄: 시험 번호 · 공문서 날짜 · 기체 · 그림 이름', /^FT 9\/1 · 2026\. 12\. 4\. · 시험기 │ (이륙|착륙) #\d+ · 바람$/.test(st.left), st.left);
    ok('머리줄에 사람 이름 없음', !/조종자갑/.test(st.left + st.right));
    await page.click('#mExport [data-menu]'); const n = await dl(() => page.click('#btnFigZip'));
    const names = await page.evaluate(() => S._lastDeck.names || []);
    ok('그래프 zip > 300 KB, 파일 이름 = 시험 번호_순번_그림', n > 300000 && names.length >= 8 && names.every(x => /^FT_9_1_\d\d_[a-z0-9_]+\.png$/.test(x)), names.join(' '));
    ok('그래프 zip 에 이착륙 바람', names.some(x => /_wind\.png$/.test(x)));
    ok('그래프 zip 에 이착륙 성능 해석 6칸 (0.97.0)', names.some(x => /_perf\.png$/.test(x)));
    await page.evaluate(p => { for (const [k, v] of Object.entries(p)) { const el = document.createElement('input'); el.dataset.ti = k; el.value = v; document.body.appendChild(el); el.dispatchEvent(new Event('input', { bubbles: true })); el.remove(); } }, prev);
  });
  await S('내보낸 그림 글자 겹침 없음 (보고서 · 낱장 크기)', async () => {     // 0.94.16
    const r = await page.evaluate(async () => { const out = [];
      for (const id of ['tsPlot', 'trkPlot', 'evtWind', 'evtTs', 'evtProf', 'evtTrk']) { const d = $('#' + id); if (!d || !d.data || d.dataset.note) continue;
        for (const [w, h, o] of [[1000, 720, { placeIn: 6.5, keepTitle: true }], [1600, 820, { slot: 'full', stamp: figStamp(figName(d)) }]]) {
          const g = await figRender(d, w, h, o); if (!g) continue; const L = figOverlaps(g.gd); Plotly.purge(g.gd); g.gd.remove(); out.push(id + ' ' + w + ': ' + L.length + (L.length ? ' ' + JSON.stringify(L.slice(0, 3)) : '')); } }
      return out; });
    ok('그림 6종 × 2 크기: 글자 · 범례 겹침 0', r.length >= 8 && r.every(x => / 0$/.test(x)), r.join(' | '));
    const sc = [];      // 0.94.16: 화면 그래프 (1500 px 창)
    for (const t of ['ov', 'ts', 'trk', 'evt']) { await tab(t); await wait(2000);
      sc.push(...await page.evaluate(() => [...document.querySelectorAll('section.tab.on .js-plotly-plot')].filter(d => d.offsetParent && !d._is3d && d._fullLayout).map(d => { const L = figOverlaps(d); return d.id + ': ' + L.length + (L.length ? ' ' + JSON.stringify(L.slice(0, 3)) : ''); }))); }
    ok('화면 그래프: 글자 · 범례 겹침 0', sc.length >= 8 && sc.every(x => / 0$/.test(x)), sc.join(' | '));
    const vp = page.viewportSize();      // 0.95.2: 좁은 PC 창 (1000 · 1366 px) 에서도 화면 그래프 겹침 0
    for (const w of [1000, 1366]) { await page.setViewportSize({ width: w, height: vp ? vp.height : 900 }); await wait(900); const sw = [];
      for (const t of ['ov', 'ts', 'trk', 'evt']) { await tab(t); await wait(2000);
        sw.push(...await page.evaluate(() => [...document.querySelectorAll('section.tab.on .js-plotly-plot')].filter(d => d.offsetParent && !d._is3d && d._fullLayout).map(d => { const L = figOverlaps(d); return d.id + ' ' + d.clientWidth + ': ' + L.length + (L.length ? ' ' + JSON.stringify(L.slice(0, 3)) : ''); }))); }
      ok(`화면 그래프 ${w} px 창: 글자 · 범례 겹침 0`, sw.length >= 8 && sw.every(x => / 0$/.test(x)), sw.join(' | ')); }
    if (vp) await page.setViewportSize(vp);
  });
  await S('보고서', async () => { await page.click('#btnReport'); await page.waitForFunction(() => /보고서를 새 창에/.test($('#msg').textContent), null, { timeout: 60000 }); });
  await S('화면 밝기 전환 + 모든 탭', async () => {
    for (const th of ['dark', 'light', 'auto']) { await page.click(`#themeSeg [data-theme=${th}]`); for (const t of ['ov', 'ts', 'trk', 'xy', 'evt', 'info', 'tool', 'tko', 'icd', 'map']) { await tab(t); await wait(120); } }
  });
  await S('CSV + Excel(.xlsx·.xls) 섞어 열기 → 분석', async () => {
    await tab('map'); await page.click('#btnClear');
    const base = makeFlight(), H = base.H, ix = n => H.indexOf(n), FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'];
    const csv = path.join(TMP, theme + '_fcc.csv');
    fs.writeFileSync(csv, FCC.join(',') + '\n' + base.rows.map(([, r]) => r.split(',')).filter(c => FCC.slice(1).some(n => c[ix(n)] !== '')).map(c => FCC.map(n => c[ix(n)]).join(',')).join('\n') + '\n');
    const XD = path.join(ROOT, 'tests', 'fixtures', 'excel');
    await page.setInputFiles('#file', [csv, path.join(XD, 'flight_gps.xlsx'), path.join(XD, 'flight_wow.xls')]);
    await page.waitForFunction(() => S.files.length === 3, null, { timeout: 60000 });
    await page.evaluate(() => { S.cfg.atoMode = '2'; cfgToUI(); renderMapping(); });   // 시간 열·시각 보정은 손대지 않음 — 샘플의 GPS_TIME −18 s 가 남지 않아야 함 (v0.20.1)
    await page.click('#btnRun'); await page.waitForFunction(() => /분석 완료/.test($('#msg').textContent) && !S.busy, null, { timeout: 60000 });
    const r = await page.evaluate(() => [S.ev.TO.length, S.ev.LD.length, Math.round(S.ev.TO[0].rollGS), S.files.map(F => F.src ? F.src.kind : 'csv').join(','), S.ev.TO[0].rollUsed, +(S.ev.TO[0].pts.R.t - S.t0).toFixed(2), +(S.ev.TO[0].pts.L.t - S.t0).toFixed(2), S.cfg.rollRef, S.cfg.atoMode, S.cfg.rollGs, S.cfg.brakeRel, unref(S.map.gs) && unref(S.map.gs).h, S.umap.gs, unref(S.map.brake) && unref(S.map.brake).h]);
    ok('섞어 연 파일로 이착륙 1/1, 지상활주 ≈ 401 m, 종류 csv·xlsx·xls', r[0] === 1 && r[1] === 1 && Math.abs(r[2] - 401) <= 2 && r[3] === 'csv,xlsx,xls', JSON.stringify(r));
    await tab('icd'); await page.setInputFiles('#icdFile', path.join(XD, 'icd_tables.xlsx'));
    await page.waitForFunction(() => ICD.dict && ICD.dict.list.length === 3012 && ICD.dict.files[0].name === 'icd_tables.xlsx' && !ICD.busy, null, { timeout: 60000 });
    await page.setInputFiles('#icdFile', path.join(XD, 'icd_tables.xls'));
    await page.waitForFunction(() => ICD.dict && ICD.dict.list.length === 3012 && ICD.dict.files[0].name === 'icd_tables.xls', null, { timeout: 60000 });
    await tab('map'); await page.setInputFiles('#file', path.join(XD, 'html_table.xls')); await page.waitForFunction(() => S.files.some(F => /html_table/.test(F.name)), null, { timeout: 30000 });
  });
  await S('파일 모두 빼기', async () => { await tab('map'); await page.click('#btnClear'); });
  if (process.env.FTA_COVERAGE) {
    const cov = (await page.coverage.stopJSCoverage()).filter(e => /^file:.*\/flight-test-analyzer\/(?!vendor\/)[^/]+\.js$/.test(e.url));
    const D = path.join(__dirname, 'out', 'v8'); fs.mkdirSync(D, { recursive: true }); fs.writeFileSync(path.join(D, `e2e-${theme}-${process.pid}.json`), JSON.stringify(cov));
  }
  await ctx.close();
}

/* 0.96.1 큰 자료 (CI 용): 5시간 · 열 124개(약 300 MB) 넓은 파일. 분석 도중 창 크기 바꾸기 · 설정 바꿔 다시 계산(쉬면서) · 계산 실패 되돌리기 · 멈춤 시간 상한.
 * 24시간 3.2 GB 는 npm run perf (CI 에서 돌리지 않음). FTA_E2E_NO_BIG=1 이면 건너뜀 */
async function bigScenario(browser) {
  const results = byTheme.big = []; let step = '';
  const ok = (name, cond, info = '') => results.push({ step, name, ok: !!cond, info });
  const file = path.join(TMP, 'flight_5h_wide.csv'), info = require('../longflight').writeLongFlight(file, 5, 20261204, { extra: 60 });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } }), page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(`[${step}] ${e.message}`)); page.on('dialog', d => d.accept());
  const S = async (name, fn) => { step = `큰 자료: ${name}`; const n0 = errs.length;
    try { await fn(); } catch (e) { ok(name, false, e.message.split('\n')[0]); return; } ok(name, errs.length === n0, errs.slice(n0).join(' | ')); };
  const LT = 'window.__LT = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__LT.push(e.duration); }).observe({ entryTypes: ["longtask"] });';
  const maxLT = () => page.evaluate(() => { const a = window.__LT; window.__LT = []; return Math.max(0, ...a); });
  await page.goto(URL); await page.evaluate(LT);
  await S(`파일 열기 (${(info.size / 1048576).toFixed(0)} MB · 열 ${info.cols}개)`, async () => {
    await page.setInputFiles('#file', file); await page.waitForFunction(() => S.files.length === 1 && !$('#btnRun').disabled, null, { timeout: 120000 }); });
  await S('분석 도중 창 크기를 바꿔도 반쯤 만든 자료를 그리지 않음 · 끝나면 개요', async () => {
    await maxLT(); await page.evaluate(() => { $('#btnRun').click(); });
    await page.waitForFunction(() => anaLocked(), null, { timeout: 120000, polling: 10 });
    await page.setViewportSize({ width: 1300, height: 900 }); await page.evaluate(() => { window.dispatchEvent(new Event('resize')); showTab('ts'); renderInfo(); });
    const mid = await page.evaluate(() => ({ lock: anaLocked(), later: ANA_LATER.size }));
    await page.waitForFunction(() => S.ev && !S.busy, null, { timeout: 180000 });
    const r = await page.evaluate(() => ({ tab: curTab, lock: anaLocked(), later: ANA_LATER.size, hz: S.grid.hz, raw: S.grid.rawHz, N: S.grid.N, TO: S.ev.TO.length, LD: S.ev.LD.length }));
    const lt = await maxLT();
    ok('계산 중 그리기 요청은 미뤄짐 (탭 · 타임라인 · 자료 탭)', mid.lock && mid.later >= 2, JSON.stringify(mid));
    ok('분석 끝: 개요 탭 · 잠금 풀림 · 미룬 그리기 없음 · 이륙 1 · 접지 1 · 공통 시간축 = 원본', r.tab === 'ov' && !r.lock && r.later === 0 && r.TO === 1 && r.LD === 1 && r.hz >= r.raw, JSON.stringify(r));
    ok('분석 중 가장 긴 멈춤 3 s 안 (전역 상태 감시 켠 채)', lt < 3000, `${(lt / 1000).toFixed(2)} s`); });
  await S('설정 바꿔 다시 계산: 큰 자료는 쉬면서 · 잠금 · 끝나면 다시 그림', async () => {
    await maxLT();
    const r = await page.evaluate(async () => { const ev0 = S.ev; cfgSet({ atoMode: '2' }); const p = recompute(['atoMode']); const lock = anaLocked(), busy = S.busy; const plan = await p;
      return { lock, busy, plan, after: anaLocked() || S.busy, newEv: S.ev !== ev0, TO: S.ev.TO.length }; });
    const lt = await maxLT();
    ok('다시 계산: 도는 동안 잠금 · 끝나면 풀림 · 이착륙부터 품질까지 · 사건 새로', r.lock && r.busy && !r.after && r.newEv && r.plan[0] === 'events' && r.plan.includes('quality'), JSON.stringify(r));
    ok('다시 계산 중 가장 긴 멈춤 3 s 안', lt < 3000, `${(lt / 1000).toFixed(2)} s`); });
  await S('계산 도중 실패하면 분석 전 결과로 되돌림', async () => {
    const r = await page.evaluate(async () => { const g = S.grid, ev = S.ev, sig = S.sig, q = S.quality, keep = computeModes;
      window.computeModes = () => { throw new Error('시험용 실패'); };
      try { await runAnalysis(); } finally { window.computeModes = keep; }
      return { same: S.grid === g && S.ev === ev && S.sig === sig && S.quality === q, msg: $('#msg').textContent.slice(0, 20), lock: anaLocked(), busy: S.busy }; });
    ok('실패 뒤: 시간축 · 사건 · 신호 · 품질이 분석 전 그대로 · 오류 알림 · 잠금 풀림', r.same && /^오류: 시험용 실패/.test(r.msg) && !r.lock && !r.busy, JSON.stringify(r));
    await page.evaluate(() => { showTab('ts'); showTab('info'); showTab('ov'); }); });
  await S('원본 값 캐시: 위경도 · 시간 맞춤 열만 64비트, 나머지는 32비트', async () => {
    const r = await page.evaluate(() => { const C = Object.values(fileMem(S.files[0]).cache); return { f32: C.filter(c => c.v instanceof Float32Array).length, f64: C.filter(c => c.v instanceof Float64Array).length }; });
    ok('캐시 32비트 열이 대부분 (64비트는 위경도 · 큰 값 · 단위 변환 열)', r.f32 > r.f64 && r.f64 >= 2, JSON.stringify(r)); });
  await S('5시간 임무 샘플 (0.99.0): 파일 5개 · 명령 열 자동 지정 · 이륙 1 · 접지 1 · 복행 1 · 명령 튐 없음', async () => {
    await page.evaluate(() => { window.confirm = () => false; $('#btnSampleMission').click(); });
    await page.waitForFunction(() => S.files.length === 5 && S.files.every(F => F.isSample) && !$('#btnRun').disabled, null, { timeout: 120000 });
    const m = await page.evaluate(() => ['cmd_alt', 'cmd_spd', 'cmd_vs', 'cmd_hdg', 'cmd_thr', 'cmd_mode', 'mode', 'sysmode', 'rssi', 'deice'].filter(k => !S.map[k]));
    ok('통제명령 · 조종방식 · 체계모드 · 링크 · 제빙 열 모두 자동 지정', m.length === 0, m.join(', '));
    await page.evaluate(() => $('#btnRun').click()); await page.waitForFunction(() => S.ev && !S.busy && S.files.length === 5 && S.grid.N > 100000, null, { timeout: 180000 });
    const r = await page.evaluate(() => ({ h: (S.grid.t[S.grid.N - 1] - S.grid.t[0]) / 3600, TO: S.ev.TO.length, LD: S.ev.LD.length, GA: (S.ev.GA || []).length,
      modes: new Set(Array.from(S.sig.mode.v)).size, warn: S.quality.summary.warn, cmdSpike: S.quality.rows.filter(q => /명령/.test(q.sig) && /튐/.test(q.note)).length }));
    ok('약 5시간 · 이륙 1 · 접지 1 · 복행 1 · 조종방식 13가지 · 품질 경고 0 · 명령 튐 0', r.h > 4.8 && r.h < 5.2 && r.TO === 1 && r.LD === 1 && r.GA === 1 && r.modes === 13 && r.warn === 0 && r.cmdSpike === 0, JSON.stringify(r)); });
  await ctx.close(); fs.rmSync(file, { force: true });
}

(async () => {
  const t0 = Date.now();
  // 로캘이 없는 리눅스(LANG 비어 있음)에서는 한글 파일 이름이 'download' 로 바뀌므로 UTF-8 로캘로 띄움
  const browser = require('../testpw').arm(await chromium.launch({ env: Object.assign({}, process.env, { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }) }));
  const THEMES = process.env.FTA_E2E_ONLY_BIG ? [] : ['light', 'dark'];      // FTA_E2E_ONLY_BIG=1: 큰 자료 단계만 (0.96.1)
  if (JOBS > 1) await Promise.all(THEMES.map(th => scenario(browser, th)));
  else for (const th of THEMES) await scenario(browser, th);
  if (!process.env.FTA_E2E_NO_BIG) await bigScenario(browser);
  const results = [...THEMES, 'big'].flatMap(th => byTheme[th] || []);      // 보고는 늘 라이트 → 다크 → 큰 자료 순서
  await browser.close();
  for (const m of require('../testpw').guardLog) if (!m.includes('s-guard-probe.js')) results.push({ ok: false, step: '전역 상태 S 실행 중 확인', name: m });
  console.log('■ 시스템(E2E) 시험');
  let last = '';
  for (const r of results) { if (r.step !== last) last = r.step; if (!QUIET || !r.ok) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  [${r.step.split(':')[0]}] ${r.name}${r.ok || !r.info ? '' : '\n        ' + r.info.slice(0, 400)}`); }
  const fail = results.filter(x => !x.ok).length;
  console.log(`\n합계: ${results.length - fail} 통과 / ${fail} 실패 (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
