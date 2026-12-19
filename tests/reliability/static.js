'use strict';
/* 정적 시험: node tests/reliability/static.js
 *  1) 코딩 규칙 (ESLint: 결함 가능 규칙 · 보안 규칙)
 *  2) 코드 지표: 함수별 순환 복잡도, 중첩 깊이, 매개변수, 함수 길이
 *  3) 파일 사이 전역 이름 충돌 (모든 파일이 같은 전역 공간을 씀 — 뒤에 읽힌 파일이 앞 파일의 함수를 덮어씀)
 *  4) 화면 HTML 주입 경로 점검: innerHTML·outerHTML·document.write 에 들어가는 값마다 esc() 등으로 처리됐는지 추적
 *  5) 코드 실행 함수(eval · new Function · setTimeout 문자열) 사용
 *  6) 숨은 선택 의존 (v0.82.9): `typeof X === 'function'` 은 아래 OPTIONAL 에 이유가 있는 것만. 브라우저에서는 모든 파일이 있으므로
 *     화면 파일은 바로 부름 (파일이 빠지면 no-undef · 이 검사에서 잡힘). OPTIONAL 이름도 앱 파일 어딘가에 정의돼 있어야 함
 *  7) 긴 줄 (v0.82.10): 300자 넘는 줄 수가 LONG.max 를 넘으면 실패 (늘지 않게 · 줄면 max 를 낮춤, 0.92.5 부터 여유 LONG.slack 줄). 남은 것은 대부분 HTML · XML 템플릿 글자
 *  8) 전역 상태 주인 (v0.82.13, 0.94.5 부터 모든 필드): OWNER 의 S 필드는 주인 파일만, 나머지 필드는 한 파일만 바꿈. 다른 파일은 주인 파일의 함수(tsSelSet · viewSet · cfgPut 등)를 부름
 * 결과: tests/reliability/out/static.json, 화면 요약. 기준을 넘는 결함이 있으면 종료 코드 1. */
const fs = require('fs'), path = require('path');
const { Linter } = require('eslint');
const espree = require('espree');
const globals = require('globals');

const ROOT = path.resolve(__dirname, '..', '..');
const FILES = ['core.js', 'runway.js', 'events.js', 'vault.js', 'xls.js', 'params.js', 'icd.js', 'icd-ui.js', 'geo.js', 'geo-ui.js', 'cfg.js', 'cmdresp.js', 'figtidy.js', 'pptx.js', 'tools.js', 'gnss.js', 'plan.js', 'valid.js', 'tool-valid.js', 'modea.js', 'modea-ui.js', 'verdict.js', 'mapstate.js', 'redund.js', 'validity.js', 'limits.js', 'usar2.js', 'evtgeom.js', 'evperf.js', 'tkolink.js', 'accum.js', 'fuel.js', 'perf.js', 'tool-perf.js', 'tool-plan.js', 'tool-accum.js', 'tool-cmd.js', 'record.js', 'app.js', 'ingest.js', 'quality.js', 'mapping.js', 'report.js', 'pipeline.js', 'analyze.js', 'plot.js', 'plot-tools.js', 'modeview.js', 'tab-ts.js', 'tab-trk.js', 'tab-evt.js', 'tab-perf6.js', 'tab-verdict.js', 'tko-skin.js', 'tab-tko.js', 'shell.js', 'sample.js', 'sample-mission.js', 'main.js', 'mlink.js'];          // index.html 이 읽는 순서
const VENDOR_GLOBALS = { Plotly: 'readonly', readMdb: 'readonly', MDBReader: 'readonly', PPTX_TPL: 'readonly' };
const LIMITS = { complexity: 20, depth: 5, params: 6, lines: 150 };                          // 기준 (넘으면 '검토 필요')
// 0.95.4: 복잡도 기준(20) 넘는 함수 수의 상한. 늘면 실패, 줄면 이 숫자를 낮춤 (새 함수는 20 이하로)
const MAX_OVER = 86;
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });

const src = Object.fromEntries(FILES.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const parse = code => espree.parse(code, { ecmaVersion: 2024, sourceType: 'script', loc: true, range: true });

/* ---- 3) 전역 이름 ---- */
const topNames = {};
for (const f of FILES) {
  for (const n of parse(src[f]).body) {
    const names = n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration' ? [n.id.name] : n.type === 'VariableDeclaration' ? n.declarations.flatMap(d => d.id.type === 'Identifier' ? [d.id.name] : []) : [];
    for (const x of names) (topNames[x] = topNames[x] || []).push(`${f}:${n.loc.start.line}`);
  }
}
const collisions = Object.entries(topNames).filter(([, w]) => w.length > 1);

/* ---- 1·2) ESLint ---- */
const sharedOf = f => Object.fromEntries(Object.entries(topNames).filter(([, w]) => w.some(x => !x.startsWith(f + ':'))).map(([k]) => [k, 'writable']));   // 다른 파일이 만든 이름만
const RULES_DEFECT = {
  'no-undef': 'error', 'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }], 'no-unreachable': 'error', 'no-fallthrough': 'error',
  'no-dupe-keys': 'error', 'no-dupe-else-if': 'error', 'no-duplicate-case': 'error', 'no-self-compare': 'error', 'no-self-assign': 'error', 'no-loss-of-precision': 'error',
  'use-isnan': 'error', 'valid-typeof': 'error', 'no-unsafe-finally': 'error', 'no-cond-assign': ['error', 'except-parens'], 'no-constant-condition': ['error', { checkLoops: false }],
  'no-redeclare': 'error', 'no-shadow-restricted-names': 'error', 'no-sparse-arrays': 'error', 'no-unsafe-negation': 'error', 'no-compare-neg-zero': 'error', 'no-func-assign': 'error',
  'no-inner-declarations': 'error', 'no-irregular-whitespace': 'error', 'no-unmodified-loop-condition': 'error', 'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
  'array-callback-return': 'error', 'no-async-promise-executor': 'error', 'no-promise-executor-return': 'error', 'no-unsafe-optional-chaining': 'error', 'no-empty-character-class': 'error',
  'no-invalid-regexp': 'error', 'no-control-regex': 'off', 'no-misleading-character-class': 'error', 'no-useless-backreference': 'error', 'no-unused-private-class-members': 'error',
  'no-empty': ['warn', { allowEmptyCatch: true }], 'no-shadow': ['warn', { builtinGlobals: false, hoist: 'never' }],
};
const RULES_SECURITY = { 'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error', 'no-script-url': 'error' };
const RULES_METRIC = { complexity: ['warn', 0], 'max-depth': ['warn', LIMITS.depth], 'max-params': ['warn', LIMITS.params], 'max-lines-per-function': ['warn', { max: LIMITS.lines, skipBlankLines: true, skipComments: true }] };
const linter = new Linter({ configType: 'flat' });
const cfg = (rules, f) => [{ linterOptions: { reportUnusedDisableDirectives: 'off' }, languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: Object.assign({}, globals.browser, VENDOR_GLOBALS, sharedOf(f)) }, rules }];

const lint = {}, fnStats = [];
for (const f of FILES) {
  const def = linter.verify(src[f], cfg(Object.assign({}, RULES_DEFECT, RULES_SECURITY), f), f);
  const met = linter.verify(src[f], cfg(RULES_METRIC, f), f);
  lint[f] = def.map(m => ({ line: m.line, rule: m.ruleId, sev: m.severity === 2 ? 'error' : 'warn', msg: m.message }));
  for (const m of met) {
    if (m.ruleId === 'complexity') { const c = +(m.message.match(/complexity of (\d+)/) || [])[1]; const nm = (m.message.match(/^(.*?) has a complexity/) || [])[1] || '?'; fnStats.push({ file: f, line: m.line, name: nm, complexity: c }); }
    else lint[f].push({ line: m.line, rule: m.ruleId, sev: 'metric', msg: m.message });
  }
}

/* ---- 4) HTML 주입 경로 ---- */
const SAFE_CALL = new Set(['esc', 'xesc', 'f', 'fmtT', 'fmtClock', 'hms', 'fmtDur', 'fmtSize', 'modeColor', 'hexA', 'icdMsg', 'Number', 'parseInt', 'parseFloat', 'isFinite', 'toFixed', 'toPrecision', 'toLocaleString',
  'round', 'floor', 'ceil', 'abs', 'min', 'max', 'sqrt', 'hypot', 'sign', 'trunc', 'headerOptions', 'tmapOptions', 'sigOpts', 'steadyTable', 'trackResultHtml', 'inp', 'cell', 'chips', 'kv', 'kp', 'row', 'pt', 'fig', 'cfgRow', 'opt']);
// 위 목록의 '…Options·…Table·…Html' 처럼 HTML 을 만드는 함수는 그 함수 안에서 같은 점검을 따로 받음 (아래 sinks 에 같이 잡힘)
const SAFE_MEMBER = new Set(['length', 'n', 'k', 'size', 'hz', 'N', 'dt', 'id', 'i', 'cols', 'rows']);
const sinks = [], unknown = [];
function txt(f, n) { return src[f].slice(n.range[0], n.range[1]).replace(/\s+/g, ' ').slice(0, 110); }
function classify(f, n, fnMap) {
  if (!n) return;
  switch (n.type) {
    case 'Literal': return;
    case 'TemplateLiteral': n.expressions.forEach(e => classify(f, e, fnMap)); return;
    case 'BinaryExpression': if (n.operator === '+') { classify(f, n.left, fnMap); classify(f, n.right, fnMap); } return;     // 비교·산술 결과는 숫자/불
    case 'ConditionalExpression': classify(f, n.consequent, fnMap); classify(f, n.alternate, fnMap); return;
    case 'LogicalExpression': classify(f, n.left, fnMap); classify(f, n.right, fnMap); return;
    case 'UnaryExpression': case 'UpdateExpression': return;
    case 'CallExpression': {
      const c = n.callee, name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '';
      if (SAFE_CALL.has(name)) return;
      if (name === 'join' || name === 'concat' || name === 'slice' || name === 'trim') { classify(f, c.object, fnMap); n.arguments.forEach(a => classify(f, a, fnMap)); return; }
      if (name === 'map' || name === 'flatMap' || name === 'filter') { classify(f, c.object.type === 'Identifier' ? null : c.object.type === 'CallExpression' ? c.object : null, fnMap); const cb = n.arguments[0];
        if (cb && /Function/.test(cb.type)) { if (cb.body.type === 'BlockStatement') walkReturns(f, cb.body, fnMap); else classify(f, cb.body, fnMap); } return; }
      if (name === 'replace' && c.object) { classify(f, c.object, fnMap); return; }
      if (name === 'repeat') return;
      if (c.type === 'Identifier' && fnMap[c.name]) return;           // 이 파일의 함수: 그 안의 HTML 은 따로 점검
      unknown.push({ file: f, line: n.loc.start.line, expr: txt(f, n) }); return;
    }
    case 'MemberExpression': if (!n.computed && SAFE_MEMBER.has(n.property.name)) return; unknown.push({ file: f, line: n.loc.start.line, expr: txt(f, n) }); return;
    case 'ArrayExpression': n.elements.forEach(e => classify(f, e, fnMap)); return;
    default: unknown.push({ file: f, line: n.loc.start.line, expr: txt(f, n) });
  }
}
function walkReturns(f, node, fnMap) { if (!node || typeof node !== 'object') return; if (node.type === 'ReturnStatement') return classify(f, node.argument, fnMap); if (/Function/.test(node.type)) return;
  for (const k in node) { const v = node[k]; if (k === 'parent' || k === 'loc' || k === 'range') continue; if (Array.isArray(v)) v.forEach(x => walkReturns(f, x, fnMap)); else if (v && typeof v.type === 'string') walkReturns(f, v, fnMap); } }
for (const f of FILES) {
  const ast = parse(src[f]), fnMap = {};
  (function collect(n) { if (!n || typeof n !== 'object') return; if (n.type === 'FunctionDeclaration') fnMap[n.id.name] = 1; if (n.type === 'VariableDeclarator' && n.init && /Function/.test(n.init.type)) fnMap[n.id.name] = 1;
    for (const k in n) { if (k === 'loc' || k === 'range') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v.type === 'string') collect(v); } })(ast);
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    const sinkAssign = n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && !n.left.computed && /^(innerHTML|outerHTML)$/.test(n.left.property.name);
    const sinkCall = n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && /^(write|insertAdjacentHTML)$/.test(n.callee.property.name);
    if (sinkAssign || sinkCall) {
      sinks.push({ file: f, line: n.loc.start.line, kind: sinkAssign ? n.left.property.name : n.callee.property.name });
      const before = unknown.length;
      classify(f, sinkAssign ? n.right : n.arguments[n.arguments.length - 1], fnMap);
      for (let i = before; i < unknown.length; i++) unknown[i].sink = `${f}:${n.loc.start.line}`;
    }
    for (const k in n) { if (k === 'loc' || k === 'range') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
  })(ast);
  // HTML 을 돌려주는 도우미 함수 안의 템플릿도 점검
  (function walkFns(n) {
    if (!n || typeof n !== 'object') return;
    if ((n.type === 'FunctionDeclaration' || (n.type === 'VariableDeclarator' && n.init && /Function/.test(n.init.type))) && /(Html|Table|Options|Opts|Chips|row|kv|kp|cell|inp|fig|pt)$/.test((n.id && n.id.name) || '')) {
      const body = n.type === 'FunctionDeclaration' ? n.body : n.init.body;
      const before = unknown.length;
      if (body.type === 'BlockStatement') walkReturns(f, body, fnMap); else classify(f, body, fnMap);
      for (let i = before; i < unknown.length; i++) unknown[i].sink = `${f}:${n.loc.start.line} (${n.id.name}())`;
    }
    for (const k in n) { if (k === 'loc' || k === 'range') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(walkFns); else if (v && typeof v.type === 'string') walkFns(v); }
  })(ast);
}

/* ---- 4-1) 검토 기준 목록: 사람이 하나씩 확인한 값(파일|식). 새로 생긴 값만 다시 검토 대상으로 ---- */
const REVIEWED = path.join(__dirname, 'html-reviewed.json');
const key = u => `${u.file}|${u.expr}`;
if (process.argv.includes('--accept-html')) fs.writeFileSync(REVIEWED, JSON.stringify({ note: '정적 시험 HTML 주입 경로: 사람이 검토해 문제없다고 본 값 (숫자·고정 문구·escape 된 조각). 새 값이 생기면 static.js 가 실패하고, 검토 뒤 --accept-html 로 갱신', reviewed: [...new Set(unknown.map(key))].sort() }, null, 1));
const base = fs.existsSync(REVIEWED) ? new Set(JSON.parse(fs.readFileSync(REVIEWED, 'utf8')).reviewed) : new Set();
const newHtml = unknown.filter(u => !base.has(key(u)));

/* ---- 5) 코드 실행 함수 ---- */
const execUse = [];
for (const f of FILES) src[f].split('\n').forEach((l, i) => { if (/\beval\s*\(|new Function\s*\(|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/.test(l)) execUse.push(`${f}:${i + 1}`); });

/* ---- 지표 ---- */
const loc = Object.fromEntries(FILES.map(f => { const L = src[f].split('\n'); const code = L.filter(l => l.trim() && !/^\s*(\/\/|\/\*|\*)/.test(l)).length; const com = L.filter(l => /^\s*(\/\/|\/\*|\*)/.test(l) || /\/\/ |\/\* /.test(l)).length; return [f, { lines: L.length, code, comment: com }]; }));
const cx = fnStats.map(x => x.complexity).sort((a, b) => a - b);
const pct = q => cx[Math.min(cx.length - 1, Math.floor(q * cx.length))];
const over = fnStats.filter(x => x.complexity > LIMITS.complexity).sort((a, b) => b.complexity - a.complexity);
// 6) 숨은 선택 의존: 남겨 둘 이유가 있는 것만 (Node 계산 문맥 = tests/unit · matlab/tests/make_*.js 가 일부 파일만 읽음)
const OPTIONAL = {
  'geo-ui.js:idbPut': 'icd.js 는 Node 계산 문맥(단위 · MATLAB 예제)에 없음', 'geo-ui.js:idbGet': 'icd.js 는 Node 계산 문맥에 없음',
  'params.js:icdFindEx': 'icd.js 는 Node 계산 문맥에 없음', 'redund.js:colStats': 'redund.js 만 읽는 문맥 대비 (params.js)',
  'redund.js:fieldConv': 'report.js 는 Node 계산 문맥에 없음', 'validity.js:colStats': 'validity.js 만 읽는 문맥 대비 (params.js)',
  'valid.js:gnssWinOn': 'make_fuel · make_perf 는 gnss.js 없이 valid.js 를 읽음', 'ingest.js:Worker': '브라우저 기능 확인 (Worker 없는 환경)' };
const BROWSER_OPT = new Set(['Worker']), optSeen = new Set(), hidden = [];
for (const f of FILES) src[f].split('\n').forEach((l, i) => { for (const m of l.matchAll(/typeof\s+([A-Za-z_$][\w$]*)\s*===\s*'function'/g)) {
  const k = `${f}:${m[1]}`; if (OPTIONAL[k]) optSeen.add(k); else hidden.push(`${f}:${i + 1} ${m[1]}`); } });
const defined = n => FILES.some(f => new RegExp(`^(async\\s+)?function\\s+${n}\\b|^(const|let|var)\\s+${n}\\b`, 'm').test(src[f]));
for (const k of Object.keys(OPTIONAL)) { const n = k.split(':')[1];
  if (!optSeen.has(k)) hidden.push(`${k} — OPTIONAL 목록에만 있고 코드에는 없음 (목록에서 빼세요)`);
  else if (!BROWSER_OPT.has(n) && !defined(n)) hidden.push(`${k} — 앱 파일 어디에도 정의가 없음`); }
// 7) 긴 줄: 늘지 않게 (손댈 때 나누고 max 를 낮춤)
// 0.92.5: 43 → 11줄로 나눔 (템플릿 ${ 뒤에서만 줄 바꿈, 글 그대로). 여유 5줄
const LONG = { len: 300, max: 16, slack: 5 }, longLines = [];
for (const f of FILES) src[f].split('\n').forEach((l, i) => { if (l.length > LONG.len) longLines.push(`${f}:${i + 1} (${l.length}자)`); });
const longOver = longLines.length > LONG.max;
// 8) 전역 상태 주인 (v0.82.13 → 0.94.5 모든 필드): S 필드를 바꾸는 쓰기(S.필드 = · S.필드[키] = · S.필드.x.y = · delete S.필드… · S.필드….push( · splice( · Object.assign(S.필드)는
//    (S.grid 는 만들기 · 비우기 ingest.js, 계산 신호 열 더하기 · 빼기 tools.js)
//    (S.files 는 목록 · 사용자가 정한 시간 열 · 보정 main.js, 연 파일 정보(머리줄 · 행 수 · 시간 열 맞춤 tshift) ingest.js. 읽기 기억 · 시각 맞춤 결과는 0.94.11 부터 ingest.js WeakMap fileMem · fileAlign)
//    OWNER 에 있으면 그 파일만, 없으면 한 파일만. app.js 는 S 를 만들고 저장값을 다시 읽는 곳이라 셈하지 않음. 다른 파일은 주인 파일의 함수(viewSet · cfgPut · derivedDrop …)를 부름
const OWNER = require('./s-owner.json'), ownerBad = [];     // 주인 표 — 실행 중 확인(tests/s-guard.js)도 같은 표를 씀
const S_WRITE = /\bS\.([A-Za-z_$][\w$]*)(?:\.[\w$]+|\[[^\]]*\])*\s*(?:=(?!=)|\+=|-=|\*=|\|\|=|&&=|\?\?=|\+\+|--)|\bdelete\s+S\.([A-Za-z_$][\w$]*)|\bS\.([A-Za-z_$][\w$]*)(?:\.[\w$]+|\[[^\]]*\])*\.(?:push|splice|pop|shift|unshift)\(|Object\.assign\(S\.([A-Za-z_$][\w$]*)\b/g;
const sWriters = {};      // 필드 → { 파일: 첫 줄 }
for (const f of FILES) { if (f === 'app.js') continue; src[f].split('\n').forEach((l, i) => { const c = l.replace(/\/\/.*$/, '');
  for (const m of c.matchAll(S_WRITE)) { const k = m[1] || m[2] || m[3] || m[4]; const w = sWriters[k] || (sWriters[k] = {}); if (!(f in w)) w[f] = i + 1; } }); }
for (const [k, w] of Object.entries(sWriters)) {
  const own = OWNER[k] ? OWNER[k].split(' ') : null, fs_ = Object.keys(w);
  if (own) { for (const f of fs_) if (!own.includes(f)) ownerBad.push(`${f}:${w[f]} S.${k} 쓰기 (주인 ${OWNER[k]})`); }
  else if (fs_.length > 1) ownerBad.push(`S.${k} 를 여러 파일이 씀: ${fs_.map(f => `${f}:${w[f]}`).join(' · ')} (한 파일을 주인으로 정해 OWNER 에 넣고 나머지는 주인 함수로)`);
}
const sFields = Object.keys(sWriters).length;
// 9) 층 방향 (0.94.9, 구조 검토 §40 안 4): 계산 · 상태 파일은 화면 파일의 전역 이름을 부르지 않는다.
//    ESLint 범위 분석으로 그 파일 안에서 풀리지 않는 '전역 참조' 만 셈 (짧은 지역 이름 겹침을 피함). 부를 수 있는 곳: 같은 층 · app.js(정의 · 전역 상태 S) · pipeline.js(다시 계산 순서 · 계산 기억)
const LAYER_CALC = ['core.js', 'runway.js', 'events.js', 'vault.js', 'xls.js', 'params.js', 'geo.js', 'cfg.js', 'cmdresp.js', 'gnss.js', 'plan.js', 'valid.js', 'modea.js', 'verdict.js',
  'redund.js', 'validity.js', 'limits.js', 'usar2.js', 'evtgeom.js', 'evperf.js', 'tkolink.js', 'accum.js', 'fuel.js', 'perf.js', 'record.js', 'quality.js', 'mapstate.js', 'ingest.js', 'icd.js'];
const LAYER_OK = new Set([...LAYER_CALC, 'app.js', 'pipeline.js']);
const LAYER_WHY = {        // 이유 있는 예외: 전역 상태 주인 함수 (주인 표 s-owner.json 의 쓰는 곳이 화면 파일에 있음)
  'geo.js:cfgPut': '설정 S.cfg 주인 함수 (mapping.js)', 'mapstate.js:fileTimeCol': '파일 목록 S.files 주인 함수 (main.js)' };
const topOf = Object.fromEntries(Object.entries(topNames).map(([n, w]) => [n, w[0].split(':')[0]]));
const layerBad = [], layerSeen = new Set();
for (const f of LAYER_CALC) {
  const g = require('eslint-scope').analyze(parse(src[f]), { ecmaVersion: 2024, sourceType: 'script' }).globalScope;
  for (const r of g.through) { const n = r.identifier.name, d = topOf[n];
    if (!d || LAYER_OK.has(d)) continue;
    if (LAYER_WHY[`${f}:${n}`]) { layerSeen.add(`${f}:${n}`); continue; }
    layerBad.push(`${f}:${r.identifier.loc.start.line} ${n} (${d})`); }
}
// 10. JSDoc 형식 검사 (0.94.13): 계산 · 상태 파일은 맨 위 '// @ts-check' 필수, TypeScript 검사기(tsc, tsconfig.json)로 오류 0
const tsNoCheck = LAYER_CALC.filter(f => !/^\/\/ @ts-check\b/.test(src[f]));
const tsRun = require('child_process').spawnSync(process.execPath, [path.join(path.dirname(require.resolve('typescript/package.json')), require('typescript/package.json').bin.tsc), '-p', path.join(ROOT, 'tsconfig.json'), '--pretty', 'false'], { cwd: ROOT, encoding: 'utf8' });
const tsBad = (tsRun.stdout + tsRun.stderr).split('\n').filter(l => /error TS\d+/.test(l));
if (tsRun.status !== 0 && !tsBad.length) tsBad.push(`tsc 실행 실패 (끝 코드 ${tsRun.status}): ${(tsRun.stderr || tsRun.stdout).slice(0, 300)}`);
// 11. 그래프 공통 양식 (0.94.14): 글자 크기 · 선 굵기 숫자를 그래프 코드에 직접 쓰지 않음 → cfg.js FIG_FONT · LINE_W (0 = 선 없음은 괜찮음)
const figBad = [];
for (const f of FILES.filter(x => x !== 'cfg.js')) src[f].split('\n').forEach((l, i) => {
  if (/(?:tick|text)?font: \{ (?:[^{}]*?, )?size: \d/.test(l)) figBad.push(`${f}:${i + 1} 글자 크기 숫자 (FIG_FONT 쓰기)`);
  if (/line: \{[^{}]*?width: (?!0\b)\d/.test(l) || /(?:msize: [\d.]+|mode: 'lines'), width: \d/.test(l)) figBad.push(`${f}:${i + 1} 선 굵기 숫자 (LINE_W 쓰기)`);
});
const errors = Object.entries(lint).flatMap(([f, ms]) => ms.filter(m => m.sev === 'error').map(m => ({ file: f, ...m })));
const warns = Object.entries(lint).flatMap(([f, ms]) => ms.filter(m => m.sev === 'warn').map(m => ({ file: f, ...m })));
const metricMsgs = Object.entries(lint).flatMap(([f, ms]) => ms.filter(m => m.sev === 'metric').map(m => ({ file: f, ...m })));
const result = { when: new Date().toISOString(), files: FILES, loc, limits: LIMITS,
  functions: { n: fnStats.length, mean: +(cx.reduce((a, b) => a + b, 0) / cx.length).toFixed(2), median: pct(0.5), p90: pct(0.9), max: cx[cx.length - 1], over: over.length, overList: over },
  lint: { errors, warns, metric: metricMsgs }, collisions, optional: [...optSeen], hidden, longLines: { n: longLines.length, max: LONG.max }, ownerBad, sinks: sinks.length, unknownHtml: unknown, newHtml, execUse };
fs.writeFileSync(path.join(OUT, 'static.json'), JSON.stringify(result, null, 1));

console.log('■ 정적 시험');
console.log(`  대상 ${FILES.length}개 파일, ${Object.values(loc).reduce((a, x) => a + x.lines, 0)}줄 (코드 ${Object.values(loc).reduce((a, x) => a + x.code, 0)}), 함수 ${fnStats.length}개`);
console.log(`  코딩 규칙 위반: 오류 ${errors.length}, 경고 ${warns.length}`);
for (const e of errors.slice(0, 40)) console.log(`    ✖ ${e.file}:${e.line} [${e.rule}] ${e.msg}`);
for (const e of warns.slice(0, 20)) console.log(`    △ ${e.file}:${e.line} [${e.rule}] ${e.msg}`);
console.log(`  순환 복잡도: 평균 ${result.functions.mean}, 중앙 ${result.functions.median}, 90% ${result.functions.p90}, 최대 ${result.functions.max}, 기준(${LIMITS.complexity}) 초과 ${over.length}개`);
for (const o of over.slice(0, 30)) console.log(`    · ${o.file}:${o.line} ${o.name} = ${o.complexity}`);
const overCap = over.length > MAX_OVER;
console.log(`  복잡도 상한: 기준 초과 ${over.length}개 / 상한 ${MAX_OVER}개 → ${overCap ? '✖ 늘었음 (새로 넘은 함수를 나누세요)' : over.length < MAX_OVER ? `통과 (줄었으니 MAX_OVER 를 ${over.length} 로 낮추세요)` : '통과'}`);
console.log(`  기타 지표 초과(깊이 ${LIMITS.depth}·매개변수 ${LIMITS.params}·길이 ${LIMITS.lines}): ${metricMsgs.length}건`);
for (const m of metricMsgs.slice(0, 30)) console.log(`    · ${m.file}:${m.line} [${m.rule}] ${m.msg}`);
console.log(`  파일 사이 전역 이름 충돌: ${collisions.length}건`); for (const [n, w] of collisions) console.log(`    ✖ ${n}: ${w.join(', ')}`);
console.log(`  HTML 주입 지점 ${sinks.length}곳 · 자동으로 escape 확인 못 한 값 ${unknown.length}개 → 사람 검토 끝난 값 ${unknown.length - newHtml.length}개, 새로 검토할 값 ${newHtml.length}개`);
for (const u of newHtml) console.log(`    ✖ ${u.file}:${u.line} ${u.expr}  (${u.sink})`);
console.log(`  코드 실행 함수(eval·new Function 등): ${execUse.length ? execUse.join(', ') : '없음'}`);
console.log(`  숨은 선택 의존(typeof X === 'function'): 이유 있는 것 ${optSeen.size}곳, 목록 밖 ${hidden.length}곳`); for (const h of hidden) console.log(`    ✖ ${h}`);
console.log(`  ${LONG.len}자 넘는 줄: ${longLines.length}줄 (기준 ${LONG.max}줄 이하${longLines.length < LONG.max - LONG.slack ? ' · 줄었으면 LONG.max 를 낮추세요' : ''})`);
if (longOver) for (const l of longLines.slice(0, 20)) console.log(`    ✖ ${l}`);
console.log(`  전역 상태 주인 밖 쓰기 (S 필드 ${sFields}개 · 주인을 정한 필드 ${Object.keys(OWNER).length}개, 나머지는 한 파일만): ${ownerBad.length}곳`); for (const b of ownerBad) console.log(`    ✖ ${b}`);
console.log(`  층 방향 (계산 · 상태 파일 ${LAYER_CALC.length}개 → 화면 파일 부름): ${layerBad.length}곳, 이유 있는 예외 ${layerSeen.size}곳`); for (const b of [...new Set(layerBad)]) console.log(`    ✖ ${b}`);
console.log(`  JSDoc 형식 검사 (계산 · 상태 파일 ${LAYER_CALC.length}개 @ts-check): 빠진 파일 ${tsNoCheck.length} · 형식 오류 ${tsBad.length}`); for (const b of [...tsNoCheck.map(f => `${f}: 맨 위에 // @ts-check 없음`), ...tsBad.slice(0, 30)]) console.log(`    ✖ ${b}`);
console.log(`  그래프 공통 양식 (글자 크기 FIG_FONT · 선 굵기 LINE_W, 숫자 직접 씀): ${figBad.length}곳`); for (const b of figBad.slice(0, 30)) console.log(`    ✖ ${b}`);
process.exit(overCap || figBad.length || tsNoCheck.length || tsBad.length || layerBad.length || errors.length || collisions.length || hidden.length || longOver || ownerBad.length || newHtml.length || execUse.length ? 1 : 0);
