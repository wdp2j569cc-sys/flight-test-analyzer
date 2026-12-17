'use strict';
/* 단위 시험 묶음: vault.js 파일 암호화 (비동기, 0.94.10 나눔). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = async H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
  const { webcrypto } = require('crypto');
  const store = {}, vctx = vm.createContext({ console, Math, Set, Map, Array, Object, String, Number, JSON, Uint8Array, Promise, Date, Error, TextEncoder, TextDecoder, isFinite,
    btoa: x => Buffer.from(x, 'binary').toString('base64'), atob: x => Buffer.from(x, 'base64').toString('binary'), crypto: webcrypto,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } });
  vctx.window = vctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vault.js'), 'utf8'), vctx, { filename: path.join(ROOT, 'vault.js') });
  const V = vm.runInContext('VAULT', vctx), P = V.pwCheck;
  is('암호 세기: 9자 → 짧음 · 같은 글자 반복 → 단순 · 섞은 14자 → 통과', [P('Abcdefg1!').ok, /10자 이상/.test(P('Abcdefg1!').msg), P('aaaaaaaaaaaa').ok, P('Kx7#mQ2!vR9@pL').ok, P('Kx7#mQ2!vR9@pL').level >= 2], [false, true, false, true, true]);
  const pw = 'Kx7#mQ2!vR9@pL', box = JSON.parse(await V.encryptFile('{"a":1,"한":"글"}', pw, 'record'));
  is('파일 암호화: 형식 · 600,000회 · 같은 암호로 풀면 원문 그대로', [V.isEncryptedFile(box), box.kind, box.iter, box.ct.includes('한'), await V.decryptFile(box, pw)],
    [true, 'record', 600000, false, '{"a":1,"한":"글"}']);
  let wrong = 'no error'; try { await V.decryptFile(box, pw + 'x'); } catch (e) { wrong = 'error'; }
  is('틀린 암호 → 풀리지 않음 · 암호문 한 글자 바꾸면 풀리지 않음', [wrong, await V.decryptFile(Object.assign({}, box, { ct: (box.ct[0] === 'A' ? 'B' : 'A') + box.ct.slice(1) }), pw).then(() => 'opened', () => 'error')], ['error', 'error']);
  is('일반 JSON 은 암호 파일이 아님', [V.isEncryptedFile({ type: 'flight-test-analysis-record' }), V.isEncryptedFile(null)], [false, false]);
};
