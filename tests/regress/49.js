'use strict';
/* 회귀 사례 49 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '49', title: "49 앱 잠금 · 저장 정보 암호화 (v0.30): 처음 암호 설정 · 평문 옮기고 지움 · IndexedDB 봉함 · 틀린 암호 · 잠가도 자료 유지 · 암호 변경 · 파일 암호",
  async run(T) {
    const { URL, is, browser, main } = T;
    let r;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    {
      const ctx = await browser.rawNewContext(); let pg = await ctx.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.accept());
      await pg.addInitScript(() => { if (!localStorage.getItem('ftalock.vault') && !sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); localStorage.setItem('fta.cfg', JSON.stringify({ tileUrl: 'https://tiles.example/SECRET-AREA/{z}/{x}/{y}.png' })); localStorage.setItem('fta.theme', JSON.stringify('dark')); } });
      await pg.goto(URL);
      const rawIdb = () => pg.evaluate(() => new Promise(res => { const q = indexedDB.open('fta', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('history'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }));
      await pg.evaluate(() => new Promise(res => { const q = indexedDB.open('fta', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const tr = q.result.transaction('kv', 'readwrite'); tr.objectStore('kv').put([{ id: 'h1', name: 'SECRET-FLIGHT', takeoffs: [], landings: [] }], 'history'); tr.oncomplete = () => { q.result.close(); res(); }; }; }));
      is('처음 열면 암호 설정 화면 · 앱은 아직 시작 안 함', [await pg.isVisible('#lock #p2'), await pg.evaluate(() => VAULT.isUnlocked())], [true, false]);
      await pg.fill('#p1', 'abcdefgh'); await pg.fill('#p2', 'abcdefgh'); await pg.click('#lb');
      const weak = await pg.textContent('#le');
      await pg.fill('#p1', 'password1234'); await pg.fill('#p2', 'password1234'); await pg.click('#lb');
      const weak2 = await pg.textContent('#le');
      is('짧은 암호 · 흔한 암호 거절', [/10자/.test(weak), /단순/.test(weak2)], [true, true]);
      const PW1 = 'Rk8#vT2!mQ9z';
      await pg.fill('#p1', PW1); await pg.fill('#p2', PW1 + 'x'); await pg.click('#lb');
      is('확인 암호가 다르면 거절', await pg.textContent('#le'), '두 암호가 다릅니다.');
      await pg.fill('#p2', PW1); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked()); await sleep(600);
      const st = await pg.evaluate(() => ({ keys: Object.keys(localStorage).sort(), plain: JSON.stringify(localStorage).includes('SECRET'), tile: S.cfg.tileUrl, hist: TOOL.hist.map(h => h.name), v: JSON.parse(localStorage.getItem('ftalock.vault')) }));
      const idb1 = await rawIdb();
      is('평문 설정은 금고로 옮기고 지움 · 화면 밝기만 평문', [st.keys, st.plain, st.tile.includes('SECRET-AREA')], [['fta.theme', 'ftalock.vault'], false, true]);
      is('금고 형식: AES-GCM · PBKDF2 600,000회 · 솔트 16바이트', [st.v.v, st.v.iter, atob(st.v.salt).length, atob(st.v.iv).length], [1, 600000, 16, 12]);
      is('IndexedDB 의 이전 평문(비행 이력)은 읽은 뒤 봉해 다시 저장', [st.hist, !!(idb1 && idb1.ftaSealed), JSON.stringify(idb1).includes('SECRET')], [['SECRET-FLIGHT'], true, false]);
      await pg.evaluate(() => document.getElementById('btnSample').click()); await sleep(1500);
      await pg.click('#btnLock');
      is('잠그면 잠금 화면 · 뒤 화면 조작 막음 · 연 자료 유지', [await pg.isVisible('#lock #p1'), await pg.evaluate(() => document.querySelector('main').closest('[inert]') !== null), await pg.evaluate(() => S.files.length)], [true, true, 2]);
      for (let i = 0; i < 3; i++) { await pg.fill('#p1', 'Wrong-pass-' + i); await pg.click('#lb'); await pg.waitForFunction(() => document.getElementById('lb').textContent === '잠금 해제'); }
      const fail = await pg.evaluate(() => JSON.parse(localStorage.getItem('ftalock.fail')));
      is('틀린 암호 3번 → 잠금 유지 · 5초 기다림', [fail.n, fail.until > Date.now(), await pg.isDisabled('#lb'), await pg.evaluate(() => VAULT.isUnlocked())], [3, true, true, false]);
      await pg.evaluate(() => localStorage.setItem('ftalock.fail', JSON.stringify({ n: 3, until: 0 }))); await sleep(1100);
      await pg.fill('#p1', PW1); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked());
      is('맞는 암호로 풀면 자료 그대로 · 틀린 횟수 지움', [await pg.evaluate(() => S.files.length), await pg.evaluate(() => localStorage.getItem('ftalock.fail'))], [2, null]);
      const PW2 = 'Zt5$wP1@nL7c';
      const chg = pg.evaluate(() => VAULT.changePassword());
      await pg.waitForSelector('#vdlg'); await pg.fill('#vo', 'not-the-old-one'); await pg.fill('#v1', PW2); await pg.fill('#v2', PW2); await pg.click('#vk');
      is('지금 암호가 틀리면 바꾸지 않음', await chg, false);
      const chg2 = pg.evaluate(() => VAULT.changePassword());
      await pg.waitForSelector('#vdlg'); await pg.fill('#vo', PW1); await pg.fill('#v1', PW2); await pg.fill('#v2', PW2); await pg.click('#vk');
      is('암호 바꾸기 성공 · 솔트 새로', [await chg2, await pg.evaluate(s => JSON.parse(localStorage.getItem('ftalock.vault')).salt !== s, st.v.salt)], [true, true]);
      await pg.click('#btnLock'); await pg.fill('#p1', PW1); await pg.click('#lb'); await pg.waitForFunction(() => document.getElementById('lb').textContent === '잠금 해제');
      const oldNo = await pg.evaluate(() => VAULT.isUnlocked());
      await pg.evaluate(() => localStorage.removeItem('ftalock.fail')); await pg.fill('#p1', PW2); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked());
      const kept = await pg.evaluate(async ([p1, p2]) => { const v = JSON.parse(localStorage.getItem('ftalock.vault')); let oldOk = true; try { await VAULT.decryptFile(v, p1); } catch (e) { oldOk = false; }
        const d = JSON.parse(await VAULT.decryptFile(v, p2)), h = await new Promise(res => { const q = indexedDB.open('fta', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('history'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; });
        return [oldOk, d['fta.cfg'].includes('SECRET-AREA'), !!h.ftaSealed, (await VAULT.unseal(h))[0].name]; }, [PW1, PW2]);
      is('옛 암호 거절 · 저장된 금고는 새 암호로 풀림 · 비행 이력(IndexedDB)도 새 키로 다시 봉함', [oldNo, ...kept], [false, false, true, true, 'SECRET-FLIGHT']);
      await pg.evaluate(() => localStorage.removeItem('ftalock.vault')); await pg.reload(); await pg.waitForSelector('#lock #lb');
      const lbTxt = await pg.textContent('#lb'); await pg.fill('#p1', PW2); await pg.click('#lb'); await pg.waitForFunction(() => VAULT.isUnlocked()); await sleep(300);
      is('localStorage 의 금고가 안 보여도 IndexedDB 사본으로 잠금 해제 (처음 설정으로 덮어쓰지 않음)', [lbTxt, await pg.evaluate(() => S.cfg.tileUrl.includes('SECRET-AREA'))], ['잠금 해제', true]);
      // 파일 암호
      const fr = await pg.evaluate(async () => { const t = await VAULT.encryptFile('{"type":"flight-test-analysis-record","x":"SECRET-REC"}', 'File-pw#9876', 'record'); return { t, j: JSON.parse(t) }; });
      is('암호 건 분석 기록 파일: 내용 안 보임 · 표시 있음', [fr.t.includes('SECRET'), fr.j.type, fr.j.kind, fr.j.iter], [false, 'flight-test-analyzer-encrypted', 'record', 600000]);
      const rd = pg.evaluate(t => readMaybeEncrypted(t, '분석 기록').then(r => r && r.x), fr.t);
      await pg.waitForSelector('#vdlg'); await pg.fill('#v1', 'nope-nope-1'); await pg.click('#vk');
      await pg.waitForFunction(() => /맞지 않습니다/.test(document.querySelector('#vdlg p') ? document.querySelector('#vdlg p').textContent : '')); await pg.fill('#v1', 'File-pw#9876'); await pg.click('#vk');
      is('틀린 파일 암호 → 다시 물음 → 맞는 암호로 열림', await rd, 'SECRET-REC');
      is('암호 안 건 파일은 그대로 읽음', await pg.evaluate(() => readMaybeEncrypted('{"a":1}', 'x').then(r => r.a)), 1);
      const exp = pg.evaluate(async () => { saveLS('fta.encFiles', true); return sealExport('{"q":"SECRET-PROF"}', 'profile'); });
      await pg.waitForSelector('#vdlg'); await pg.fill('#v1', 'Prof-pw#2468x'); await pg.fill('#v2', 'Prof-pw#2468x'); await pg.click('#vk');
      const et = await exp;
      is('"내보낼 때 암호 걸기" 켜면 프로파일 파일도 암호화', [JSON.parse(et).type === 'flight-test-analyzer-encrypted', et.includes('SECRET')], [true, false]);
      is('JS 오류 없음', pe, []); await ctx.close();
      // 잊음 → 초기화 (새 창: 금고와 저장 정보가 있는 상태로 시작)
      const ctx2 = await browser.rawNewContext(), pg2 = await ctx2.newPage(); const pe2 = []; pg2.on('pageerror', e => pe2.push(e.message)); pg2.on('dialog', d => d.accept());
      await pg2.addInitScript(v => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', 1); localStorage.setItem('ftalock.vault', JSON.stringify(v)); localStorage.setItem('fta.theme', '"dark"'); localStorage.setItem('fta.cfg', '{}'); } }, JSON.parse(fr.t));
      await pg2.goto(URL); await pg2.click('#lr'); await pg2.waitForSelector('#lock #p2');
      is('암호를 잊었어요 → 두 번 확인 → 저장 정보 모두 지우고 설정 화면', await pg2.evaluate(() => Object.keys(localStorage).filter(k => k !== 'fta.theme')), []);
      is('JS 오류 없음 (초기화)', pe2, []); await ctx2.close();
    }

  },
};
