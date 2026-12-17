'use strict';
/* 전역 상태 S 실행 중 확인 (0.94.6, 시험 전용).
 * 정적 시험 8)은 'S.필드 =' 처럼 글자로 보이는 쓰기만 잡는다. `const c = S.cfg; c.x = 1` 처럼 다른 이름을 거친 쓰기는 못 본다.
 * 그래서 시험 브라우저에서만 app.js 가 만드는 S 를 Proxy 로 감싸, 실제로 값을 바꾼 함수가 어느 파일에 있는지 호출 스택으로 본다.
 *  - 규칙은 정적 시험과 같다: s-owner.json 에 있는 필드는 주인 파일만, 없는 필드는 처음 쓴 한 파일만. app.js 는 셈하지 않는다.
 *  - 스택 맨 위가 앱 파일이 아니면(시험 코드 · vendor/) 셈하지 않는다.
 *  - 평범한 객체 · 배열만 감싼다 (Float64Array · Blob · Map · DOM 은 그대로).
 *  - 단일 HTML(스크립트에 파일 이름이 없음)에서는 스스로 꺼진다. 실제 사용 화면에는 이 코드가 없다 (window.FTA_GUARD 가 없으면 S 는 그대로).
 * 어긴 곳은 window.__ftaGuardReport 로 시험 프로세스에 보내고, tests/run.js · e2e.js 가 실패로 센다. */
const OWNER = require('./reliability/s-owner.json');

function guardMain(OWNER) {
  const FILE = /\/([\w.-]+\.js):\d+:\d+\)?\s*$/;
  const seen = {}, sent = new Set(), first = {};
  let appFiles = null, nScripts = -1;
  const scan = () => new Set([...document.scripts].map(s => s.getAttribute('src') || '').filter(s => s && !s.includes('vendor/')).map(s => s.split('/').pop()));
  // 스크립트 수가 바뀔 때만 다시 셈 (0.94.6 처음 판은 app.js 를 읽을 때의 목록만 기억해 뒤 파일의 쓰기를 놓쳤음 → e2e 자체 점검)
  const apps = () => { const n = document.scripts.length; if (n !== nScripts) { nScripts = n; appFiles = scan(); } return appFiles; };
  function where() {
    const lim = Error.stackTraceLimit; Error.stackTraceLimit = 12;
    const st = new Error().stack.split('\n'); Error.stackTraceLimit = lim;
    for (const l of st) { const m = FILE.exec(l); if (m) return { file: m[1], line: l.trim() }; }
    return null;
  }
  function report(field, file, why, line) {
    const k = field + '|' + file; if (sent.has(k)) return; sent.add(k);
    const msg = `[S-guard] ${file}: S.${field} 쓰기 (${why}) ${line.replace(/^at\s+/, '').replace(/\((?:file|https?):\/\/.*\//, '(')}`;
    (window.__ftaGuardLog || (window.__ftaGuardLog = [])).push(msg);
    if (typeof window.__ftaGuardReport === 'function') window.__ftaGuardReport(msg).catch(() => {});
  }
  function check(field) {
    const w = where(); if (!w) return;
    const f = w.file; if (f === 'app.js' || !apps().has(f)) return;
    const own = OWNER[field];
    if (own) { if (!own.split(' ').includes(f)) report(field, f, `주인 ${own}`, w.line); return; }
    if (!first[field]) first[field] = f;
    else if (first[field] !== f) report(field, f, `먼저 ${first[field]} 가 씀`, w.line);
    seen[field] = 1;
  }
  const RAW = Symbol('raw'), cache = new WeakMap();
  const plain = v => v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
  const raw = v => (v && typeof v === 'object' && v[RAW]) || v;
  function wrap(o, field) {
    if (!plain(o) || o[RAW]) return o;          // 이미 감싼 것(원래 배열에 들어간 Proxy)은 그대로 → 같은 파일 비교(===)가 맞음
    let p = cache.get(o); if (p) return p;
    p = new Proxy(o, {
      get(t, k, r) { if (k === RAW) return t; const v = Reflect.get(t, k, r); return typeof k === 'symbol' ? v : wrap(v, field); },
      set(t, k, v) { check(field); return Reflect.set(t, k, raw(v)); },
      deleteProperty(t, k) { check(field); return Reflect.deleteProperty(t, k); },
      defineProperty(t, k, d) { check(field); if ('value' in d) d = Object.assign({}, d, { value: raw(d.value) }); return Reflect.defineProperty(t, k, d); },
    });
    cache.set(o, p); return p;
  }
  window.FTA_GUARD = S => {
    if (!apps().has('app.js')) return S;          // 단일 HTML: 스택에 파일 이름이 없음 → 끔
    return new Proxy(S, {
      get(t, k) { const v = t[k]; return typeof k === 'string' ? wrap(v, k) : v; },
      set(t, k, v) { if (typeof k === 'string') check(k); t[k] = raw(v); return true; },
      deleteProperty(t, k) { if (typeof k === 'string') check(k); return delete t[k]; },
    });
  };
}
const script = `(${guardMain.toString()})(${JSON.stringify(OWNER)});`;
module.exports = { script };
