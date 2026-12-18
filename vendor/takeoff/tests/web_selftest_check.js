#!/usr/bin/env node
// web_selftest_check.js : HTML판 [자체 점검] 사례(web/selftest_cases.json, MATLAB 값)를 지금 엔진이 그대로 내는지
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'web', 'takeoff_engine.js'));
const T = require(path.join(__dirname, '..', 'web', 'selftest_cases.json'));
const nv = (v) => (v === null || v === undefined || (Array.isArray(v) && !v.length) ? NaN : v);
const Tests = [0, 1, 2].map((k) => (T.tests[k] || []).map((r) => E.normRow(r)));
const Cfg = E.defaultCfg(), Ms = E.buildModels(E.factoryRef(), Cfg);
const same = (a, b) => { a = nv(a); b = nv(b); return (isNaN(a) && isNaN(b)) || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); };
let bad = 0;
T.cases.forEach((c) => {
  const C = Object.assign({}, c.C, { QNH: nv(c.C.QNH) });
  const R = E.verdict(Ms, Tests, Cfg, C, true);
  const ok = same(R.Distance, c.Distance) && same(R.MaxW, c.MaxW) && same(R.ASD, c.ASD);
  if (!ok) bad++;
  console.log((ok ? '통과 ' : '틀림 ') + c.name, R.Distance, nv(c.Distance), R.MaxW, nv(c.MaxW));
});
console.log(`web_selftest_check : ${T.cases.length}개 중 ${T.cases.length - bad}개 통과`);
process.exit(bad ? 1 : 0);
