'use strict';
/* HTML → MATLAB 파일 없이 보내기, 끝에서 끝까지 시험 (Octave 로):
 *   node matlab/tests/link_e2e.js
 * 1) Octave 에서 fta_app 를 열고 'HTML 에서 받기'(fta_receive) 로 기다림 (가상 화면 xvfb-run 필요)
 * 2) 받는 쪽 확인: GET(연결 확인) · OPTIONS(브라우저 사전 확인: CORS · 사설망 접근 머리)
 * 3) 브라우저(file:// 로 연 index.html)에서 예제 분석 → 'MATLAB 으로 바로 보내기' 누름
 * 4) Octave 창이 받은 자료로 목록·재계산 비교를 채웠는지, 파일이 하나도 생기지 않았는지 확인 */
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
  await p.evaluate(() => document.getElementById('btnRun').click());
  await p.waitForFunction(() => S.grid && S.ev, null, { timeout: 180000 }); await p.waitForTimeout(500);
  await p.click('#mExport [data-menu]'); await p.click('#btnMlSend');
  await p.waitForFunction(() => /보냈습니다|준비|읽지/.test(document.getElementById('msg').textContent), null, { timeout: 120000 });
  const m = await p.evaluate(() => [document.getElementById('msg').className, document.getElementById('msg').textContent]);
  ok('HTML: MATLAB 으로 보냄 (메뉴 단추) · 성공 안내', m[0] === 'ok' && /파일은 만들지 않았습니다/.test(m[1]), m.join(' | '));
  ok('HTML: 내려받기(파일) 없음 · JS 오류 없음', downloads === 0 && pe.length === 0, `${downloads} ${pe}`);
  await b.close();

  await done;
  const r = out.match(/RESULT events=(\d+) cmp=(\d) title=(\d)/);
  ok('MATLAB 창: 받은 자료로 이착륙 목록 · HTML↔MATLAB 비교 통과', r && +r[1] >= 2 && r[2] === '1' && r[3] === '1', out.slice(-1500));
  ok('MATLAB 쪽 작업 폴더에 파일 생기지 않음 (recv.m 만)', fs.readdirSync(work).join() === 'recv.m', fs.readdirSync(work).join());
  fs.rmSync(work, { recursive: true, force: true });
  console.log(fails.length ? `\n실패 ${fails.length}건` : '\nHTML → MATLAB 바로 보내기: 모두 통과');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
