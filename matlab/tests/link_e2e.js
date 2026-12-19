'use strict';
/* HTML → MATLAB 파일 없이 보내기, 끝에서 끝까지 시험 (Octave 로):
 *   node matlab/tests/link_e2e.js
 * 1) Octave 에서 fta_app 를 열고 'HTML 에서 받기'(fta_receive) 로 기다림 (가상 화면 xvfb-run 필요)
 * 2) 받는 쪽 확인: GET(연결 확인) · OPTIONS(브라우저 사전 확인: CORS · 사설망 접근 머리)
 * 3) 브라우저(file:// 로 연 index.html)에서 예제 분석 → 'MATLAB 으로 바로 보내기' 누름
 * 4) Octave 창이 받은 자료로 목록·재계산 비교를 채웠는지, 파일이 하나도 생기지 않았는지 확인
 * 5) v0.74: 예제에 연료 열(유량 · 온도 · 좌우 연료량 · 체계모드)을 붙여, MATLAB fta_fuel 이 HTML 연료 표와 같은지
 * 6) v0.75: MATLAB fta_perf 가 HTML 비행 성능(기록 results.perf)과 같은지 (전송은 float32)
 * 7) 0.85.0: MATLAB fg_side 그림 기준이 HTML 기록 side 와 같은지 */
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const { arm } = require(path.join(ROOT, 'tests', 'testpw'));   // 시험용 앱 암호 (잠금 화면 없이)
const PORT = 52790;
const fails = [];
const ok = (name, c, info = '') => { console.log(`  ${c ? '통과' : '실패'}  ${name}${c ? '' : '  ' + info}`); if (!c) fails.push(name); };
const req = (method) => new Promise((res, rej) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, method, path: '/fta', headers: { Origin: 'null', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' } }, r => {
    let b = ''; r.on('data', c => (b += c)); r.on('end', () => res({ code: r.statusCode, h: r.headers, b }));
  });
  q.on('error', rej); q.end();
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-link-'));
  const script = path.join(work, 'recv.m');
  fs.writeFileSync(script, [
    `cd('${path.join(ROOT, 'matlab').replace(/'/g, "''")}');`,
    `app = fta_app([], 'Visible', 'on');`,
    `app.receive(120); st = app.state();`,
    `tk = regexp(st.cmpText, '(\\d+) 항목 중 (\\d+) 통과', 'tokens', 'once');`,
    `printf('RESULT events=%d cmp=%d title=%d\\n', numel(st.events), ~isempty(tk) && strcmp(tk{1}, tk{2}), ~isempty(st.title));`,
    `D = getappdata(app.fig, 'D'); [H, T] = fta_runways(D); k = find(strcmp({H.label}, '포천 G-217 04/22'), 1); t = T(strcmp({T.label}, '포천 G-217 04/22'));`,
    `printf('RUNWAY n=%d pocheon=%d lat1=%.4f d1=%.1f info=%d\\n', numel(H), ~isempty(k), H(k).lat1, t.d1, ~isempty(strfind(st.info, '포천 G-217 04/22')));`,
    `C = fta_recompute(D); [okc, T] = fta_compare(D, C, 'Quiet', true); if isa(T, 'table'), T = table2struct(T); end; fz = strncmp({T.event}, '연료', 6);`,
    `printf('FUEL n=%d pass=%d basis=%s rows=%d\\n', sum(fz), all([T(fz).pass]), C.fuel.window.basis, numel(C.fuel.rows));`,
    `for r = T(~[T.pass]), printf('FAILROW %s | %s | %g | %g\\n', r.event, r.item, r.html, r.matlab); end`,
    `pz = strncmp({T.event}, '성능', 6); printf('PERF n=%d pass=%d cru=%d clb=%d dsc=%d\\n', sum(pz), all([T(pz).pass]), numel(C.perf.cruise), numel(C.perf.climb.segments), numel(C.perf.descent));`,
    `mz = strncmp({T.event}, '명령 추종', 5) | strncmp({T.event}, '전환', 2) | strcmp({T.event}, '조종방식 전환'); printf('CMDR n=%d pass=%d tr=%d\\n', sum(mz), all([T(mz).pass]), numel(C.cmdresp.modeTrans.rows));`,
    `f2 = figure('Visible', 'off'); I1 = fta_draw_graph(f2, D, 'side', 'to', 1); I2 = fta_draw_graph(f2, D, 'side', 'ld', 1); printf('SIDE to=%d ld=%d warn=%d ref=%.1f\\n', isequal(I1.sideMatch, true), isequal(I2.sideMatch, true), I1.side.warn, I1.side.refX - I1.len);`,
    `R = fta_segments(D, 'Quiet', true); app.graph('seg'); gi = getappdata(app.fig, 'ginfo'); printf('SEG n=%d kind=%s panels=%d err=%d\\n', numel(R), gi.kind, numel(gi.panels), isfield(gi, 'error'));`,
    `close all;`].join('\n'));
  const oct = spawn('xvfb-run', ['-a', '-s', '-screen 0 1600x1000x24', 'octave-cli', '--quiet', script], { cwd: work });
  let out = ''; oct.stdout.on('data', d => (out += d)); oct.stderr.on('data', d => (out += d));
  const done = new Promise(r => oct.on('close', r));

  let ping = null;
  for (let i = 0; i < 120 && !ping; i++) { await sleep(500); try { ping = await req('GET'); } catch (e) { /* 아직 */ } }
  ok('MATLAB(Octave) 이 127.0.0.1 에서 기다림 · 연결 확인 응답', ping && JSON.parse(ping.b).ready === true, out.slice(-800));
  const pre = await req('OPTIONS');
  ok('브라우저 사전 확인(OPTIONS): CORS · 사설망 접근 허용 머리', pre.code === 204 && pre.h['access-control-allow-origin'] === '*' && pre.h['access-control-allow-private-network'] === 'true', JSON.stringify(pre.h));

  const b = arm(await chromium.launch()); const p = await b.newPage({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  const pe = []; let downloads = 0;
  p.on('pageerror', e => pe.push(e.message)); p.on('dialog', d => d.dismiss()); p.on('download', () => downloads++);
  await p.goto('file://' + (process.env.FTA_HTML ? path.resolve(process.env.FTA_HTML) : path.join(ROOT, 'index.html')));
  await p.evaluate(() => document.getElementById('btnSample').click());
  await p.waitForFunction(() => S.files.length === 2 && !document.getElementById('btnRun').disabled, null, { timeout: 120000 });
  // v0.74: 비행제어 파일에 연료 열을 붙여 다시 읽음 — 유량 300 ± 60 L/h · 연료 온도 20 → 30 °C · 좌우 연료량은 15 °C 밀도 805 로 줄어듦 · 체계모드 1 → 3 → 1
  await p.evaluate(async () => {
    const smp = makeSample(), L = smp.fcc.split('\n').filter(Boolean), n = L.length - 1; let K = 0, q0 = NaN;
    const rows = L.slice(1).map((ln, i) => { const ff = 300 + 60 * Math.sin(i / 5000), T = 20 + 10 * i / n, q = ff * fuelRhoOn(805, T) / 1000;
      if (i) K += (q0 + q) / 2 * 0.02 / 3600; q0 = q; return `${ln},${ff.toFixed(3)},${T.toFixed(3)},${(700 - K / 2).toFixed(4)},${(650 - K / 2).toFixed(4)},${i < n / 3 ? 1 : i < 2 * n / 3 ? 3 : 1}`; });
    S.files = []; resetMapping();
    await addFile('sample_fcc.csv', new Blob([[L[0] + ',FUEL_FLOW_LPH,FUEL_TEMP_C,FUEL_QTY_L_kg,FUEL_QTY_R_kg,SYS_MODE', ...rows].join('\n')]));
    await addFile('sample_gps.csv', new Blob([smp.gps]));
    for (const F of S.files) F.isSample = true;
    S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18; S.cfg.aldMode = '9'; cfgToUI(); filesChanged();
  });
  await p.evaluate(() => document.getElementById('btnRun').click());
  await p.waitForFunction(() => S.grid && S.ev && !S.busy, null, { timeout: 180000 }); await p.waitForTimeout(500);
  // v0.63: HTML 에서 '논산 · 포천 활주로 넣기' → 포천 1번 끝 위도를 측량값처럼 고침 → MATLAB 이 그 값을 받는지
  await p.evaluate(() => { document.getElementById('rwyPreset').click(); const k = S.cfg.runways.findIndex(r => r.name === '포천 G-217');
    document.querySelector(`[data-rwy="${k}:lat1"]`).value = '37.8627'; cfgFromUI(); });
  await p.click('#mExport [data-menu]'); await p.click('#btnMlSend');
  await p.waitForFunction(() => /보냈습니다|준비|읽지/.test(document.getElementById('msg').textContent), null, { timeout: 120000 });
  const m = await p.evaluate(() => [document.getElementById('msg').className, document.getElementById('msg').textContent]);
  ok('HTML: MATLAB 으로 보냄 (메뉴 단추) · 성공 안내 + 분석 뒤 활주로를 넣어 "다시 분석 · 활주로 목록" 알림 (v0.74.1)', /파일은 만들지 않았습니다/.test(m[1]) && /다시 분석.*활주로 목록/.test(m[1]), m.join(' | '));
  ok('HTML: 내려받기(파일) 없음 · JS 오류 없음', downloads === 0 && pe.length === 0, `${downloads} ${pe}`);
  await b.close();

  await done;
  const r = out.match(/RESULT events=(\d+) cmp=(\d) title=(\d)/);
  ok('MATLAB 창: 받은 자료로 이착륙 목록 · HTML↔MATLAB 비교 통과', r && +r[1] >= 2 && r[2] === '1' && r[3] === '1', out.slice(-1500));
  const w = out.match(/RUNWAY n=(\d+) pocheon=(\d) lat1=([\d.]+) d1=([\d.]+) info=(\d)/);
  ok('MATLAB fta_runways: HTML 에서 넣고 고친 활주로를 받음 (샘플 + 논산(11L) · 포천 2, 포천 1번 끝 37.8627 · 내장과 22 m) · 창 위에 표시',
    w && +w[1] === 1 + JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_runways.json'), 'utf8')).runways.length && w[2] === '1' && w[3] === '37.8627' && Math.abs(+w[4] - 22.3) < 0.2 && w[5] === '1', out.slice(-1500));
  const fu = out.match(/FUEL n=(\d+) pass=(\d) basis=(\w+) rows=(\d+)/);
  ok('MATLAB fta_fuel: HTML 연료 표와 같음 (밀도 · 구간 · 비행 전체 · 체계모드 줄, 근거 mode)', fu && +fu[1] >= 19 && fu[2] === '1' && fu[3] === 'mode' && +fu[4] === 3, out.slice(-1500));
  const pf = out.match(/PERF n=(\d+) pass=(\d) cru=(\d+) clb=(\d+) dsc=(\d+)/);
  ok('MATLAB fta_perf: HTML 비행 성능과 같음 (대기 · 순항 · 상승 · 하강 · 엔진, 상승 · 하강 구간 있음)', pf && +pf[1] >= 10 && pf[2] === '1' && +pf[4] >= 1 && +pf[5] >= 1, out.slice(-2500));
  const cm = out.match(/CMDR n=(\d+) pass=(\d) tr=(\d+)/);
  ok('0.94.1 MATLAB fta_cmdresp: HTML 조종방식 전환 표(기록 results.cmdresp)와 같음 (전환 여러 개, 전송은 float32)', cm && +cm[1] >= 20 && cm[2] === '1' && +cm[3] >= 2, out.slice(-2500));
  const sd = out.match(/SIDE to=(\d) ld=(\d) warn=(\d) ref=([\d.]+)/);
  ok('0.85.0 MATLAB fg_side: 이륙 · 착륙 그림 기준(EOR ± 216 m 선 · 15 m 선 · AGL 추정 경고)이 HTML 기록 side 와 같음', sd && sd[1] === '1' && sd[2] === '1' && sd[3] === '0' && sd[4] === '216.0', out.slice(-1500));
  const sg = out.match(/SEG n=(\d+) kind=(\w+) panels=(\d+) err=(\d)/);
  ok('0.90.6 MATLAB 구간 고르기: fta_segments 구간 여러 개 · 창 [그래프] 탭 구간 시간 그래프 (오류 없음)', sg && +sg[1] >= 2 && sg[2] === 'seg' && +sg[3] >= 4 && sg[4] === '0', out.slice(-1500));
  ok('MATLAB 쪽 작업 폴더에 파일 생기지 않음 (recv.m 만)', fs.readdirSync(work).join() === 'recv.m', fs.readdirSync(work).join());
  fs.rmSync(work, { recursive: true, force: true });
  console.log(fails.length ? `\n실패 ${fails.length}건` : '\nHTML → MATLAB 바로 보내기: 모두 통과');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
