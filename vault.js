// @ts-check
'use strict';
/* vault.js — 앱 잠금 + 이 PC 에 저장하는 정보 암호화 (v0.30)
 * - 처음 열 때 앱 암호를 정하고, 열 때마다 잠금을 풂. 암호를 잊으면 저장 정보는 복구할 수 없음(초기화 후 다시 설정).
 * - 저장 정보(설정·활주로·공역·지도 서버, 열 지정, 조종방식 이름, 프로파일, 그림 배치, 발표 자료 구성, ICD 사전)를
 *   암호에서 유도한 키(PBKDF2-SHA256 600,000회, 16바이트 솔트)로 AES-256-GCM 암호화해 보관. 키는 메모리에만 있고 저장하지 않음.
 *   암호화하지 않는 것: 화면 밝기(fta.theme), 잠금 설정·틀린 횟수(ftalock.*).
 * - 잠그면 페이지를 새로 읽지 않고 화면만 가림(열어 둔 큰 자료·분석 결과는 그대로). 쓰지 않은 채 정한 시간이 지나면 자동 잠금.
 * - 분석 기록·프로파일 파일은 저장할 때 따로 정한 암호로 잠글 수 있음(VAULT.encryptFile / decryptFile).
 * - 앱 본체(app.js)는 VAULT.ready(init) 로 잠금을 푼 뒤에 시작하고, 저장은 LS.getItem / setItem / removeItem 으로 함. */
const VAULT = (() => {
  const VK = 'ftalock.vault', CFG = 'ftalock.cfg', FAIL = 'ftalock.fail', ITER = 600000;
  const PLAIN = new Set(['fta.theme']);
  const secret = k => typeof k === 'string' && k.startsWith('fta.') && !PLAIN.has(k);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const readJSON = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => window.crypto && crypto.subtle;

  async function deriveKey(pw, salt, iter) {
    const base = await S().importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return S().deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function sealWith(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv: b64(iv), ct: b64(new Uint8Array(await S().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)))) };
  }
  async function openWith(key, box) { return dec.decode(await S().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct))); }

  /* 암호 강도: 길이·문자 종류로 추정(bits). 10자 이상 + 45 bits 이상이어야 씀. 반복·연속·흔한 말은 깎음 */
  const WEAK = /^(.)\1+$|0123|1234|2345|3456|4567|5678|6789|7890|9876|8765|7654|6543|5432|4321|qwer|wert|asdf|zxcv|pass|word|admin|love|abcd|1q2w|q1w2|flight|test/i;
  function pwCheck(pw) {
    pw = String(pw || ''); const L = [...pw].length; let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9가-힣]/.test(pw)) pool += 33; if (/[가-힣]/.test(pw)) pool += 2350;
    let bits = L * Math.log2(Math.max(pool, 1));
    if (WEAK.test(pw)) bits *= 0.5;
    if (new Set(pw).size <= L / 3) bits *= 0.6;
    const level = bits < 45 ? 0 : bits < 60 ? 1 : bits < 80 ? 2 : 3;
    return { ok: L >= 10 && bits >= 45, bits: Math.round(bits), level, label: ['약함', '보통', '강함', '매우 강함'][level],
      msg: L < 10 ? `10자 이상으로 정해 주세요 (지금 ${L}자)` : bits < 45 ? '너무 단순합니다. 영문 대·소문자, 숫자, 기호를 섞어 주세요' : '' };
  }

  /* ---------- 금고 ---------- */
  let cur = null, data = {}, dirty = false, timer = null, chain = Promise.resolve(), warned = false, unlocked = false, vbox = null;
  function persist() {
    clearTimeout(timer); timer = null;
    chain = chain.then(async () => {
      if (!cur || !dirty) return;
      dirty = false;
      const { key, salt, iter } = cur, box = await sealWith(key, JSON.stringify(data)), v = { v: 1, iter, salt: b64(salt), iv: box.iv, ct: box.ct };
      vbox = v;
      try { localStorage.setItem(VK, JSON.stringify(v)); }
      catch (e) { dirty = true; if (!warned) { warned = true; alert('저장 공간이 부족해 암호화 저장에 실패했습니다: ' + e.message); } }
      try { await idbAll('readwrite', st => st.put(v, VK)); } catch (e) { /* 사본만 못 씀 */ }
    }).catch(e => console.error('vault save', e));
    return chain;
  }
  const schedule = () => { dirty = true; clearTimeout(timer); timer = setTimeout(persist, 150); };
  /* 평문으로 남아 있던 저장 정보를 금고로 옮기고 평문은 지움 */
  function migratePlain() {
    let n = 0;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i); if (!secret(k)) continue;
      data[k] = localStorage.getItem(k);
      localStorage.removeItem(k); n++;
    }
    return n;
  }
  async function createVault(pw, iter = ITER) {
    if (await findVault()) throw new Error('이미 암호가 설정되어 있습니다. 페이지를 새로 열어 잠금을 푸세요.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    cur = { key: await deriveKey(pw, salt, iter), salt, iter }; data = {};
    migratePlain(); dirty = true; await persist();
  }
  /* 금고 찾기: localStorage, 없으면 IndexedDB 사본. (file:// 로 연 페이지를 새로고침하면 Chrome 이 가끔 localStorage 를
     한 번 비어 있게 보여 줌 — 이때 '처음 설정'으로 넘어가 새 암호로 덮어쓰지 않도록 사본으로 확인) */
  async function findVault() {
    const v = readJSON(VK, null); if (v && v.ct) return (vbox = v);
    try { let r = null; await idbAll('readonly', st => { const q = st.get(VK); q.onsuccess = () => { r = q.result; }; }); if (r && r.ct) return (vbox = r); } catch (e) { /* IndexedDB 없음 */ }
    return (vbox = null);
  }
  async function unlockVault(pw) {
    const v = vbox || await findVault(), salt = unb64(v.salt), iter = v.iter || ITER, key = await deriveKey(pw, salt, iter);
    data = JSON.parse(await openWith(key, v));           // 암호가 틀리면 여기서 예외
    cur = { key, salt, iter };
    if (migratePlain()) { dirty = true; await persist(); }
  }
  async function verify(pw) { const v = vbox || readJSON(VK, null); if (!v) return !!cur; await openWith(await deriveKey(pw, unb64(v.salt), v.iter || ITER), v); return true; }
  /* IndexedDB(fta/kv) 에 봉해 둔 값 전부: 암호를 바꿀 때 새 키로 다시 봉함 */
  function idbAll(mode, f) {
    return new Promise((res, rej) => {
      if (!window.indexedDB) { res([]); return; }
      const q = indexedDB.open('fta', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('kv');
      q.onerror = () => rej(q.error);
      q.onsuccess = () => { const db = q.result, tr = db.transaction('kv', mode), st = tr.objectStore('kv'), out = [];
        if (f) f(st); else { const c = st.openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out.push([x.key, x.value]); x.continue(); } }; }
        tr.oncomplete = () => { db.close(); res(out); }; tr.onerror = () => { db.close(); rej(tr.error); }; };
    });
  }
  async function changePassword(oldPw, newPw) {
    await persist(); await verify(oldPw);
    const old = cur.key, plain = [];
    for (const [k, v] of await idbAll('readonly')) if (v && v.ftaSealed) plain.push([k, await openWith(old, v)]);
    const salt = crypto.getRandomValues(new Uint8Array(16)), key = await deriveKey(newPw, salt, ITER), boxes = [];
    for (const [k, t] of plain) boxes.push([k, Object.assign({ ftaSealed: 1 }, await sealWith(key, t))]);
    await chain; cur = { key, salt, iter: ITER }; dirty = true;
    await idbAll('readwrite', st => { for (const [k, b] of boxes) st.put(b, k); });
    await persist();
  }
  function wipe() {
    vbox = null; localStorage.removeItem(VK); localStorage.removeItem(FAIL);
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (secret(k)) localStorage.removeItem(k); }
    try { indexedDB.deleteDatabase('fta'); } catch (e) { /* 없음 */ }
  }

  /* 앱이 쓰는 저장소: 민감 항목은 금고(메모리 + 암호화 보관), 나머지는 localStorage 그대로 */
  const LS = {
    getItem: k => secret(k) ? (cur && k in data ? data[k] : null) : localStorage.getItem(k),
    setItem: (k, v) => { if (!secret(k)) return localStorage.setItem(k, v); if (!cur) return; data[k] = String(v); schedule(); },
    removeItem: k => { if (!secret(k)) return localStorage.removeItem(k); if (!cur || !(k in data)) return; delete data[k]; schedule(); },
  };
  /* IndexedDB 에 넣는 큰 값(ICD 사전)도 같은 키로 봉함 */
  async function seal(obj) { if (!cur) throw new Error('잠겨 있습니다'); return Object.assign({ ftaSealed: 1 }, await sealWith(cur.key, JSON.stringify(obj))); }
  async function unseal(v) { if (!v || !v.ftaSealed) return v; if (!cur) return undefined; return JSON.parse(await openWith(cur.key, v)); }

  /* 파일 암호화 (분석 기록·프로파일): 파일마다 따로 정한 암호, 같은 600,000회 */
  async function encryptFile(text, pw, kind) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), key = await deriveKey(pw, salt, ITER), box = await sealWith(key, text);
    return JSON.stringify({ type: 'flight-test-analyzer-encrypted', kind, v: 1, iter: ITER, salt: b64(salt), iv: box.iv, ct: box.ct });
  }
  const isEncryptedFile = j => !!(j && j.type === 'flight-test-analyzer-encrypted' && j.ct);
  async function decryptFile(j, pw) { return openWith(await deriveKey(pw, unb64(j.salt), j.iter || ITER), j); }

  /* ---------- 화면 ---------- */
  const css = `
  #lock { position:fixed; inset:0; z-index:100000; background:#0f1419; color:#e6edf3; display:flex; align-items:center; justify-content:center; font:15px/1.5 -apple-system, "Segoe UI", "Malgun Gothic", system-ui, sans-serif; }
  #lock .box { width:100%; max-width:380px; padding:20px; }
  #lock h2 { margin:0 0 6px; font-size:21px; } #lock p { color:#9aa7b4; font-size:13px; margin:6px 0 14px; }
  #lock input[type=password] { width:100%; box-sizing:border-box; height:44px; border-radius:9px; border:1px solid #2a333d; background:#1a2129; color:#e6edf3; font-size:16px; padding:0 12px; margin-bottom:10px; }
  #lock button { width:100%; height:44px; border-radius:9px; border:0; background:#4da3ff; color:#fff; font-size:16px; font-weight:600; cursor:pointer; }
  #lock button:disabled { opacity:.5; cursor:default; }
  #lock .link { background:none; color:#9aa7b4; font-weight:400; font-size:13px; margin-top:16px; height:32px; }
  #lock .err { color:#ff6b6b; min-height:21px; font-size:13px; }
  .pwm { margin:-4px 0 10px; } .pwm i { display:block; height:5px; border-radius:3px; width:0; transition:width .2s; }
  .pwm span { display:block; font-size:12px; color:#9aa7b4; margin-top:3px; }
  #vdlg { position:fixed; inset:0; z-index:100001; background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; }
  #vdlg form { background:var(--panel, #fff); color:var(--ink, #202124); border-radius:12px; padding:18px 20px; width:360px; max-width:92vw; box-shadow:0 10px 40px rgba(0,0,0,.3); font-size:13px; }
  #vdlg h3 { margin:0 0 6px; font-size:16px; } #vdlg p { margin:4px 0 10px; color:var(--muted, #666); font-size:13px; }
  #vdlg input[type=password] { width:100%; box-sizing:border-box; height:38px; border-radius:8px; border:1px solid #bbb; padding:0 10px; font-size:16px; margin-bottom:8px; background:transparent; color:inherit; }
  #vdlg .row { display:flex; gap:8px; justify-content:flex-end; margin-top:8px; } #vdlg button { height:34px; padding:0 14px; border-radius:8px; border:1px solid #bbb; background:transparent; color:inherit; cursor:pointer; }
  #vdlg button.pri { background:#1a73e8; border-color:#1a73e8; color:#fff; } #vdlg .err { color:#d93025; min-height:19px; font-size:12px; }`;
  let styled = false;
  const addCss = () => { if (styled) return; styled = true; const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); };
  /** 잠금 화면 칸 (입력 · 단추 · 글, 모양은 id 로만 알 수 있어 any) @param {string} id @returns {any} */
  const $ = id => document.getElementById(id);
  const meterHtml = id => `<div id="${id}" class="pwm"><i></i><span></span></div>`;
  function bindMeter(input, m) {
    const upd = () => { const r = pwCheck(input.value); m.querySelector('i').style.width = input.value ? (25 + r.level * 25) + '%' : '0';
      m.querySelector('i').style.background = ['#ff6b6b', '#f5c451', '#5fd38d', '#2ecc71'][r.level];
      m.querySelector('span').textContent = input.value ? `강도: ${r.label}${r.msg ? ' (' + r.msg + ')' : ''}` : '10자 이상, 영문·숫자·기호를 섞으면 강해집니다'; };
    input.addEventListener('input', upd); upd();
  }
  function setInert(on) { for (const el of document.body.children) if (el.id !== 'lock' && el.id !== 'vdlg') { if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); } }
  function screen(html) {
    addCss(); let el = $('lock');
    if (!el) { el = document.createElement('div'); el.id = 'lock'; document.body.appendChild(el); }
    el.innerHTML = `<div class="box">${html}</div>`; setInert(true);
    const first = el.querySelector('input'); if (first) setTimeout(() => { if (!el.contains(document.activeElement)) first.focus(); }, 30);   // 이미 다른 칸에 입력 중이면 커서를 옮기지 않음
    return el;
  }
  function closeScreen() { const el = $('lock'); if (el) el.remove(); setInert(false); }
  const failState = () => readJSON(FAIL, { n: 0, until: 0 });

  let onReady = null;
  function done() { closeScreen(); unlocked = true; lastAct = Date.now(); if (onReady) { const f = onReady; onReady = null; f(); } }
  function showSetup() {
    const had = Object.keys(localStorage).some(secret);
    const el = screen(`<h2>비행시험 분석기 앱 암호 설정</h2>
      <p>설정·활주로·공역·프로파일·열 지정·ICD 사전을 이 암호로 암호화해 이 PC 에만 보관합니다.${had ? ' 지금까지 저장된 정보도 암호화로 옮깁니다.' : ''}<br><b style="color:#f5c451">암호를 잊으면 저장 정보를 복구할 수 없습니다.</b> (비행 자료 파일은 PC 에 그대로 있습니다)</p>
      <form id="lf"><input type="password" id="p1" autocomplete="new-password" placeholder="새 암호 (10자 이상)">${meterHtml('pm1')}
      <input type="password" id="p2" autocomplete="new-password" placeholder="암호 확인">
      <div class="err" id="le"></div><button id="lb">설정하고 시작</button></form>`);
    bindMeter($('p1'), $('pm1'));
    /** @type {HTMLFormElement} */ (el.querySelector('#lf')).onsubmit = async e => {
      e.preventDefault(); const a = $('p1').value, b = $('p2').value, ck = pwCheck(a);
      if (!ck.ok) { $('le').textContent = ck.msg; return; }
      if (a !== b) { $('le').textContent = '두 암호가 다릅니다.'; return; }
      $('lb').disabled = true; $('lb').textContent = '암호화 중…';
      try { await createVault(a); done(); } catch (err) { $('le').textContent = '설정 실패: ' + err.message; $('lb').disabled = false; $('lb').textContent = '설정하고 시작'; }
    };
  }
  function showUnlock(relock) {
    const el = screen(`<h2>비행시험 분석기</h2><p>${relock ? '잠겨 있습니다. 열어 둔 자료와 분석 결과는 그대로 있습니다. ' : ''}앱 암호를 입력하세요.</p>
      <form id="lf"><input type="password" id="p1" autocomplete="current-password" placeholder="암호">
      <div class="err" id="le"></div><button id="lb">잠금 해제</button></form>
      ${relock ? '' : '<button class="link" id="lr">암호를 잊었어요 (저장 정보 초기화)</button>'}`);
    const tick = () => {
      const f = failState(), left = Math.ceil((f.until - Date.now()) / 1000); if (!$('lb')) return;
      if (left > 0) { $('lb').disabled = true; $('le').textContent = `${f.n}회 틀림 · ${left}초 뒤 다시 시도`; setTimeout(tick, 1000); }
      else if ($('lb').textContent !== '확인 중…') $('lb').disabled = false;
    };
    tick();
    /** @type {HTMLFormElement} */ (el.querySelector('#lf')).onsubmit = async e => {
      e.preventDefault(); if (failState().until > Date.now()) return;
      $('lb').disabled = true; $('lb').textContent = '확인 중…'; $('le').textContent = '';
      try {
        const pw = $('p1').value;
        if (relock) { if (!await verify(pw)) throw new Error('x'); } else await unlockVault(pw);
        localStorage.removeItem(FAIL);
        if (!relock && !pwCheck(pw).ok) showUpgrade(pw); else done();
      } catch (err) {
        const f = failState(); f.n++; f.until = f.n >= 3 ? Date.now() + Math.min(300, 5 * 2 ** (f.n - 3)) * 1000 : 0;   // 3회부터 5 s, 10 s, 20 s … 최대 5분
        localStorage.setItem(FAIL, JSON.stringify(f));
        $('lb').textContent = '잠금 해제'; $('p1').value = ''; $('le').textContent = '암호가 맞지 않습니다.'; tick();
      }
    };
    const r = el.querySelector('#lr');
    if (r) r.onclick = () => {
      if (!confirm('저장한 설정·활주로·공역·프로파일·열 지정·ICD 사전이 모두 지워집니다. 계속할까요?')) return;
      if (!confirm('정말 초기화할까요? 되돌릴 수 없습니다.')) return;
      wipe(); showSetup();
    };
  }
  function showUpgrade(oldPw) {
    const el = screen(`<h2>암호를 강하게 바꿔 주세요</h2>
      <p>지금 암호(${[...oldPw].length}자)는 저장 정보를 빼낸 사람이 컴퓨터로 대입하면 짧은 시간에 풀릴 수 있습니다. <b style="color:#e6edf3">10자 이상, 영문·숫자·기호를 섞은 암호</b>를 권합니다.</p>
      <form id="uf"><input type="password" id="n1" autocomplete="new-password" placeholder="새 암호 (10자 이상)">${meterHtml('um1')}
      <input type="password" id="n2" autocomplete="new-password" placeholder="새 암호 확인">
      <div class="err" id="ue"></div><button id="ub">새 암호로 바꾸기</button></form><button class="link" id="ulater">나중에</button>`);
    bindMeter($('n1'), $('um1'));
    el.querySelector('#uf').onsubmit = async e => {
      e.preventDefault(); const a = $('n1').value, b = $('n2').value, ck = pwCheck(a);
      if (!ck.ok) { $('ue').textContent = ck.msg; return; } if (a !== b) { $('ue').textContent = '두 암호가 다릅니다.'; return; }
      $('ub').disabled = true; $('ub').textContent = '암호화 중…';
      try { await changePassword(oldPw, a); done(); } catch (err) { $('ue').textContent = '변경 실패: ' + err.message; $('ub').disabled = false; $('ub').textContent = '새 암호로 바꾸기'; }
    };
    el.querySelector('#ulater').onclick = done;
  }

  /* 작은 암호 입력 창 (파일 암호·암호 변경). 결과: 문자열 또는 null(취소) */
  function askPassword({ title, text = '', confirm: twice = false, check = false, old = false }) {
    addCss();
    return new Promise(res => {
      const d = document.createElement('div'); d.id = 'vdlg';
      d.innerHTML = `<form><h3>${E(title)}</h3>${text ? `<p>${E(text)}</p>` : ''}
        ${old ? '<input type="password" id="vo" autocomplete="current-password" placeholder="지금 암호">' : ''}
        <input type="password" id="v1" autocomplete="${twice ? 'new-password' : 'current-password'}" placeholder="${twice ? '새 암호 (10자 이상)' : '암호'}">${check ? meterHtml('vm') : ''}
        ${twice ? '<input type="password" id="v2" autocomplete="new-password" placeholder="암호 확인">' : ''}
        <div class="err" id="ve"></div><div class="row"><button type="button" id="vc">취소</button><button class="pri" id="vk">확인</button></div></form>`;
      document.body.appendChild(d);
      /** 묻는 창 칸 @param {string} sel @returns {any} */
      const q = sel => d.querySelector(sel);
      if (check) bindMeter(q('#v1'), q('#vm'));
      setTimeout(() => { if (!d.contains(document.activeElement)) (q('#vo') || q('#v1')).focus(); }, 30);
      const end = v => { d.remove(); res(v); };
      q('#vc').onclick = () => end(null);
      d.addEventListener('keydown', e => { if (e.key === 'Escape') end(null); });
      q('form').onsubmit = e => {
        e.preventDefault(); const a = q('#v1').value, er = q('#ve');
        if (check) { const ck = pwCheck(a); if (!ck.ok) { er.textContent = ck.msg; return; } }
        if (!a) { er.textContent = '암호를 넣으세요.'; return; }
        if (twice && a !== q('#v2').value) { er.textContent = '두 암호가 다릅니다.'; return; }
        end(old ? [q('#vo').value, a] : a);
      };
    });
  }

  /* ---------- 잠금 해제 뒤 ---------- */
  let lastAct = Date.now();
  const cfg = () => Object.assign({ autoMin: 15 }, readJSON(CFG, {}));
  function lockNow() { if (!unlocked) return; persist(); unlocked = false; showUnlock(true); }
  function watchIdle() {
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true, capture: true });
    setInterval(() => { const m = +cfg().autoMin; if (unlocked && m > 0 && Date.now() - lastAct > m * 60000) lockNow(); }, 15000);
    addEventListener('pagehide', () => { persist(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  }
  /* 시작: 잠금을 푼 뒤 f() (앱 초기화) */
  function ready(f) {
    onReady = f;
    const go = () => {
      if (!S()) { screen('<h2>⚠︎ 암호화를 쓸 수 없는 브라우저</h2><p>Chrome 또는 Edge 최신판으로 여세요.</p>'); return; }
      watchIdle();
      const tp = window.__FTA_TEST_PW;          // 자동 시험용: 화면 대신 이 암호로 만들거나 풂(맞는 암호여야 열림)
      findVault().then(v => {
        if (tp) { (v ? unlockVault(tp) : createVault(tp, +window.__FTA_TEST_ITER || ITER)).then(done, e => { showUnlock(); console.error('test unlock', e); }); return; }
        if (v) showUnlock(); else showSetup();
      });
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  return {
    ready, LS, seal, unseal, encryptFile, decryptFile, isEncryptedFile, askPassword, pwCheck, lockNow, persist,
    changePassword: async () => {
      const r = await askPassword({ title: '앱 암호 바꾸기', text: '저장 정보를 새 암호로 다시 암호화합니다.', confirm: true, check: true, old: true }); if (!r) return false;
      try { await changePassword(r[0], r[1]); return true; } catch (e) { alert('지금 암호가 맞지 않습니다.'); return false; }
    },
    getAutoMin: () => +cfg().autoMin,
    setAutoMin: m => localStorage.setItem(CFG, JSON.stringify(Object.assign(cfg(), { autoMin: Math.max(0, Math.min(240, +m || 0)) }))),
    isUnlocked: () => unlocked,
    _testClear: () => { data = {}; schedule(); },
  };
})();
const LS = VAULT.LS;
