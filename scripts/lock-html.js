'use strict';
/* 배포판 잠그기: FTA_LOCK_PW=<공유 암호> node scripts/lock-html.js [단일 HTML] [출력 파일]
 * 단일 HTML(npm run single 결과) 전체를 AES-256-GCM 으로 암호화해, 암호를 넣어야 열리는 HTML 하나로 만든다
 * (dist/flight-test-analyzer-<버전>-locked.html). 키는 암호에서 PBKDF2-SHA256 600,000회로 만듦.
 * 여는 쪽: 암호 → 키 → 복호화 → 그 자리에 앱을 씀(document.write). '이 PC 에서 기억'을 켜면 암호가 아니라 풀린 키만 남김.
 * 암호는 저장소에 두지 않는다 (환경변수로만 받음). 같은 암호라도 만들 때마다 솔트·IV 가 새로 생김. */
const fs = require('fs'), path = require('path'), { webcrypto: wc } = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const src = path.resolve(process.argv[2] || path.join(ROOT, 'dist', `flight-test-analyzer-${ver}.html`));
const out = path.resolve(process.argv[3] || src.replace(/\.html$/i, '') + '-locked.html');
const pw = process.env.FTA_LOCK_PW || '', ITER = +process.env.FTA_LOCK_ITER || 600000;
if (pw.length < 12) { console.error('FTA_LOCK_PW 에 12자 이상 공유 암호를 넣으세요.'); process.exit(1); }
const b64 = u => Buffer.from(u).toString('base64');

(async () => {
  const salt = wc.getRandomValues(new Uint8Array(16)), iv = wc.getRandomValues(new Uint8Array(12));
  const base = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const raw = await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, 256);
  const key = await wc.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const ct = await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, fs.readFileSync(src));
  const box = JSON.stringify({ salt: b64(salt), iv: b64(iv), it: ITER, ct: b64(new Uint8Array(ct)) });
  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>비행시험 데이터 분석기 ${ver} (잠김)</title>
<style>
  :root { color-scheme: light dark; --bg: #f2f2f7; --panel: #fff; --ink: #1c1c1e; --muted: #6e6e73; --soft: rgba(118,118,128,.12); --accent: #1a73e8; --bad: #d70015; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f1419; --panel: #1a2129; --ink: #e6edf3; --muted: #9aa7b4; --soft: rgba(118,118,128,.24); --accent: #4da3ff; --bad: #ff6b6b; } }
  html, body { margin: 0; min-height: 100%; background: var(--bg); color: var(--ink); font: 15px/1.5 -apple-system, "Segoe UI", "Malgun Gothic", system-ui, sans-serif; }
  form { max-width: 380px; margin: 0 auto; padding: 90px 20px 20px; display: flex; flex-direction: column; gap: 12px; }
  h1 { font-size: 21px; margin: 0; text-align: center; }
  p { margin: 0; color: var(--muted); font-size: 13.5px; text-align: center; }
  input[type=password] { height: 44px; border: 0; border-radius: 10px; background: var(--soft); color: var(--ink); font-size: 16px; padding: 0 12px; }
  label { display: flex; gap: 8px; align-items: center; font-size: 13.5px; color: var(--muted); }
  button { height: 44px; border: 0; border-radius: 10px; background: var(--accent); color: #fff; font-size: 16px; font-weight: 600; cursor: pointer; }
  button:disabled { opacity: .5; }
  #msg { color: var(--bad); min-height: 1.4em; }
</style>
</head>
<body>
<form id="f" hidden>
  <h1>🔒 비행시험 데이터 분석기 ${ver}</h1>
  <p>배포용 공유 암호를 넣어야 열립니다.</p>
  <input type="password" id="pw" autocomplete="current-password" aria-label="공유 암호" required autofocus>
  <label><input type="checkbox" id="keep"> 이 PC 에서 기억 (다음부터 공유 암호를 묻지 않음)</label>
  <button id="go">열기</button>
  <p id="msg" role="alert"></p>
</form>
<script id="box" type="application/json">${box}</script>
<script>
/* 배포판 잠금: 프로그램 전체가 AES-256-GCM 으로 잠겨 있고, 공유 암호(PBKDF2-SHA256)로 푼 뒤 그 자리에 엽니다.
   '기억'을 켜면 암호가 아니라 풀린 키만 이 PC(localStorage)에 남김. 새 판(솔트가 다름)이면 남은 키는 버리고 다시 물음 */
(function () {
  var box = JSON.parse(document.getElementById('box').textContent), K = 'ftadist.key', S = window.crypto && crypto.subtle;
  var b64 = function (s) { var t = atob(s), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
  var hex = function (u) { return Array.prototype.map.call(new Uint8Array(u), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); };
  function open(raw) {
    return S.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
      .then(function (k) { return S.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, k, b64(box.ct)); })
      .then(function (pt) {
        var html = new TextDecoder().decode(pt);
        return new Promise(function (r) { if (document.readyState === 'complete') r(); else addEventListener('load', function () { r(); }); })
          .then(function () { document.open(); document.write(html); document.close(); });
      });
  }
  function ask(m) { document.getElementById('f').hidden = false; document.getElementById('msg').textContent = m || ''; document.getElementById('pw').focus(); }
  document.getElementById('f').onsubmit = function (e) {
    e.preventDefault();
    var btn = document.getElementById('go'), pw = document.getElementById('pw').value, keep = document.getElementById('keep').checked;
    btn.disabled = true; btn.textContent = '여는 중…';
    S.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) { return S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(box.salt), iterations: box.it }, k, 256); })
      .then(function (raw) { return open(raw).then(function () { try { if (keep) localStorage.setItem(K, box.salt + ':' + hex(raw)); } catch (er) { } }); })
      .then(null, function (er) { btn.disabled = false; btn.textContent = '열기'; ask(er && er.name === 'OperationError' ? '암호가 맞지 않습니다.' : '열지 못했습니다: ' + ((er && er.message) || er)); });
  };
  if (!S) { ask('이 브라우저에서는 잠금을 풀 수 없습니다. Chrome 또는 Edge 최신판으로 여세요.'); document.getElementById('go').disabled = true; return; }
  var saved = null; try { saved = localStorage.getItem(K); } catch (er) { }
  if (saved && saved.split(':')[0] === box.salt) {
    var h = saved.split(':')[1], u = new Uint8Array(h.length / 2);
    for (var i = 0; i < u.length; i++) u[i] = parseInt(h.substr(i * 2, 2), 16);
    open(u).then(null, function () { try { localStorage.removeItem(K); } catch (er) { } ask(); });
  } else ask();
})();
</script>
</body>
</html>
`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`잠근 배포판: ${path.relative(process.cwd(), out)} (${(html.length / 1048576).toFixed(1)} MB, PBKDF2 ${ITER}회)`);
})().catch(e => { console.error(e); process.exit(1); });
