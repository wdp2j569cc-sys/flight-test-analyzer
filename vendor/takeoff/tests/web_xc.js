#!/usr/bin/env node
// web_xc.js : HTML판 계산 엔진(web/takeoff_engine.js)을 MATLAB/Octave 결과와 대조
//   node tests/web_xc.js [사례.json] [MATLAB결과.json]
//   기본 : tests/xc_cases.json + tests/xc_matlab.json (cross_check.py / xc_runner.m 이 만든 300 사례)
//   사례 파일에 tableExact 가 있으면 그 값, 없으면 false (xc_runner.m 과 같음)
'use strict';
const fs = require('fs');
const path = require('path');
const E = require(path.join(__dirname, '..', 'web', 'takeoff_engine.js'));

const here = __dirname;
const casesFile = process.argv[2] || path.join(here, 'xc_cases.json');
const outFile = process.argv[3] || path.join(here, 'xc_matlab.json');
const cases = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
const mat = JSON.parse(fs.readFileSync(outFile, 'utf8'));

const arr = (v) => (v === null || v === undefined) ? [] : (Array.isArray(v) ? v : [v]);
// 글 비교 : 11자리 넘는 숫자(비정상 외삽값)는 앞 9자리만 봄 (부동소수 끝자리 차이)
const sameText = (a, b) => a === b || String(a).replace(/\d{11,}/g, (m) => m.slice(0, 9) + '#' + m.length) ===
                                       String(b).replace(/\d{11,}/g, (m) => m.slice(0, 9) + '#' + m.length);
const nv = (v) => (v === null || v === undefined) ? NaN : v;
let worst = 0, worstWhere = '', fails = 0, checks = 0;

function cmp(a, b, where, tol) {
  const bNull = b === null;            // jsonencode 는 NaN·Inf 를 모두 null 로 씀
  a = nv(a); b = nv(b);
  if (bNull && !Number.isFinite(a)) { checks++; return; }
  checks++;
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    if (a === b) return;
    if (!Number.isFinite(a) && !Number.isFinite(b) && !(Number.isNaN(a) || Number.isNaN(b))) return;
    fails++; if (fails < 15) console.log('다름', where, a, b); return;
  }
  const rel = Math.abs(a - b) / Math.max(1, Math.abs(b));
  if (rel > worst) { worst = rel; worstWhere = where; }
  if (rel > (tol || 1e-9)) { fails++; if (fails < 15) console.log('다름', where, a, b, rel); }
}
function cmpArr(a, b, where, tol) {
  a = arr(a); b = arr(b);
  if (a.length !== b.length) { fails++; console.log('길이 다름', where, a.length, b.length); return; }
  for (let i = 0; i < a.length; i++) cmp(a[i], b[i], where + '[' + i + ']', tol);
}

let nCase = 0, strFails = 0;
for (let c = 0; c < cases.length; c++) {
  const K = cases[c], O = mat[c];
  const Cfg = E.mergeCfg(K.cfg);
  Cfg.TableExact = K.tableExact === undefined ? false : !!K.tableExact;
  const refs = arr(K.refs);
  const Ref = refs.map((A) => {
    const B = Object.assign({}, A);
    (A.drop ? arr(A.drop) : []).forEach((f) => { delete B[f]; });
    B.Weight = arr(B.Weight); B.Temp = arr(B.Temp); B.Distance = arr(B.Distance);
    if ('PAlt' in B) B.PAlt = arr(B.PAlt);
    if ('VWeight' in B) B.VWeight = arr(B.VWeight);
    if ('VLOF' in B) B.VLOF = arr(B.VLOF);
    return B;
  });
  const Ms = E.buildModels(Ref, Cfg);
  const tests = arr(K.tests);
  const Tests = Ref.map((_, k) => {
    const t = tests[k];
    if (!t || t.n === 0) return [];
    const x = arr(t.x), n = t.n, nc = x.length / n, rows = [];
    for (let i = 0; i < n; i++) { const r = []; for (let j = 0; j < nc; j++) r.push(nv(x[i + n * j])); rows.push(r); }
    return rows;
  });
  const okM = Ms.map((m) => m.ok);
  cmpArr(okM.map(Number), arr(O.ok).map(Number), `c${c}.ok`);
  const k = K.target - 1, M = Ms[k];
  if (!M.ok) { nCase++; continue; }
  if (M.Base.Name !== O.model) { fails++; console.log('모델 다름', c, M.Base.Name, O.model); }
  cmp(M.N, O.N, `c${c}.N`);
  cmpArr(M.wLim, O.wLim, `c${c}.wLim`);
  cmpArr(M.tRange, O.tRange, `c${c}.tRange`);
  const cf = E.corrFromTests(M, Tests[k], Cfg, !!K.allowTrend), Cr = cf.Cr, Dg = cf.Dg;
  const notes = arr(O.note);
  Dg.note.forEach((s, i) => { if (s !== notes[i]) { strFails++; if (strFails < 10) console.log('글 다름', c, i, s, '|', notes[i]); } });
  cmpArr(Dg.Sstd, O.Sstd, `c${c}.Sstd`);
  cmpArr(Dg.Teq, O.Teq, `c${c}.Teq`);
  cmpArr(Dg.r, O.r, `c${c}.r`);
  cmpArr(Dg.used.map(Number), arr(O.used), `c${c}.used`);
  cmp(Cr.n, O.n, `c${c}.n`); cmp(Cr.m, O.m, `c${c}.m`); cmp(Cr.s2, O.s2, `c${c}.s2`);
  cmp(Cr.dof, O.dof, `c${c}.dof`); cmp(Cr.varM, O.varM, `c${c}.varM`); cmp(Cr.deff, O.deff, `c${c}.deff`);
  cmp(Cr.aref, O.aref, `c${c}.aref`);
  if (Cr.model !== O.cmodel) { strFails++; console.log('보정 모델 다름', c, Cr.model, O.cmodel); }
  const q = K.query, W = arr(q.W), T = arr(q.T), PA = arr(q.PA);
  const C0 = E.emptyCorr();
  cmpArr(W.map((w, i) => E.judgeDistance(M.Base, w, T[i], Cfg, C0, PA[i])), O.Dj0, `c${c}.Dj0`);
  Cr.on = Cr.n > 0;
  cmpArr(W.map((w, i) => E.judgeDistance(M.Base, w, T[i], Cfg, Cr, PA[i])), O.Dj1, `c${c}.Dj1`);
  const CL = E.legacyCorr(Ms, Tests, Cfg, k);
  cmp(Number(CL.on), O.Lon, `c${c}.Lon`); cmp(CL.m, O.Lm, `c${c}.Lm`); cmp(CL.varM, O.LvarM, `c${c}.LvarM`);
  cmp(CL.dof, O.Ldof, `c${c}.Ldof`); cmp(CL.s2, O.Ls2, `c${c}.Ls2`);
  if (CL.src !== (O.Lsrc || '')) { strFails++; console.log('출처 다름', c, CL.src, O.Lsrc); }
  cmpArr(W.map((w, i) => E.judgeDistance(M.Base, w, T[i], Cfg, CL, PA[i])), O.Dj2, `c${c}.Dj2`);
  const Env = { PA: K.env.PA, Wind: K.env.Wind, Slope: K.env.Slope };
  cmpArr(W.map((w) => E.dayDistance(M, w, T[0], Env, Cfg, CL).D), O.Dday, `c${c}.Dday`);
  cmp(E.findMaxWeight((w) => E.dayDistance(M, w, T[0], Env, Cfg, CL).D, M.wLim[1], M.wLim[0], Cfg), O.RecW, `c${c}.RecW`, 1e-12);
  cmpArr(W.map((w) => E.vlofAt(M, w, Cfg)), O.vlof, `c${c}.vlof`);
  if (O.extra) {                      // web_xc_runner.m 이 더 낸 판정 결과 (표 값 그대로·습도·QNH·가속-정지)
    const X = O.extra;
    const R = E.verdict(Ms, Tests, Cfg, Object.assign({ k: k, corrOn: true }, K.verdict));
    cmp(R.Distance, X.Distance, `c${c}.Distance`); cmp(R.RecW, X.RecW, `c${c}.vRecW`, 1e-12);
    cmp(R.MaxW, X.MaxW, `c${c}.MaxW`, 1e-12); cmp(R.MaxT, X.MaxT, `c${c}.MaxT`, 1e-12);
    cmp(R.ASD, X.ASD, `c${c}.ASD`); cmp(R.AS.ASD0, X.ASD0, `c${c}.ASD0`); cmp(R.DA, X.DA, `c${c}.DA`);
    cmp(R.D15, X.D15, `c${c}.D15`); cmp(R.D15T, X.D15T, `c${c}.D15T`);
    cmp(Number(R.OutOfRange), X.OutOfRange, `c${c}.OOR`); cmp(Number(R.Good), X.Good, `c${c}.Good`);
    const V = E.verdictView(R, Cfg);
    ['limW', 'limT', 'asd', 'd15', 'rec', 'corr'].forEach((f) => {
      if (!sameText(V[f], X['v_' + f] || '')) { strFails++; if (strFails < 20) console.log('화면 글 다름', c, f, V[f], '|', X['v_' + f]); }
    });
    const tv = E.testsView(M, Tests[k], Cfg, 'X');
    if (!sameText(tv, X.testsView)) { strFails++; if (strFails < 20) console.log('시험 요약 다름', c, JSON.stringify(tv), '|', JSON.stringify(X.testsView)); }
  }
  nCase++;
}
console.log(`web_xc : ${nCase} 사례, 숫자 ${checks}개 비교, 가장 큰 상대 차이 ${worst.toExponential(2)} (${worstWhere}), ` +
            `숫자 다름 ${fails}, 글 다름 ${strFails}`);
process.exit(fails || strFails ? 1 : 0);
