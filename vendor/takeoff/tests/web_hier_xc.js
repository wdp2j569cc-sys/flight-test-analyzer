// web_hier_xc.js : HTML판 엔진의 계층 보정·방식 비교·몬테카를로·예측 기록을 MATLAB(Octave) 결과와 대조
//   먼저 : octave --no-gui --eval "addpath('.'); addpath('tests'); web_hier_runner('tests/web_hier_matlab.json')"
//   node tests/web_hier_xc.js [tests/web_hier_matlab.json]
//   - 식이 같은지 : MATLAB 이 찾은 산포(th)를 그대로 넣어 계산한 값은 1e-8 (상대) 안에서 같아야 함
//   - 최적화까지 : 브라우저의 fminsearch(MATLAB 과 같은 방법) 와 Octave 의 fminsearch 는 방법이 달라
//                 판정 거리 0.5 m 안 (matlab_check 의 계층 허용치와 같음)
//   - 몬테카를로·예측 기록·확인값 : 기존 방식 보정으로 정확히 같아야 함 (난수까지 같은 식)
'use strict';
const fs = require('fs');
const path = require('path');
const E = require(path.join(__dirname, '..', 'web', 'takeoff_engine.js'));

const file = process.argv[2] || path.join(__dirname, 'web_hier_matlab.json');
const O = JSON.parse(fs.readFileSync(file, 'utf8'));
let nNum = 0, nBad = 0, worst = 0, worstAt = '';
const fails = [];
const num = v => (v === null || v === undefined) ? NaN : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : Number(v);
const arr = v => v === null || v === undefined ? [] : Array.isArray(v) ? v : [v];
function close(name, a, b, rel, abs) {
  a = num(a); b = num(b); nNum++;
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  if (a === b) return true;
  const d = Math.abs(a - b), r = d / Math.max(Math.abs(b), 1e-300);
  if (abs === undefined ? r <= rel : d <= abs) { if (abs === undefined && r > worst) { worst = r; worstAt = name; } return true; }
  nBad++; fails.push(`${name} : HTML ${a} / MATLAB ${b}`); return false;
}
function same(name, a, b) {
  nNum++;
  if (JSON.stringify(a) === JSON.stringify(b)) return true;
  nBad++; fails.push(`${name} : HTML ${JSON.stringify(a)} / MATLAB ${JSON.stringify(b)}`); return false;
}
const rows = X => arr(X).map(r => E.normRow(arr(r).map(num)));
const info = I => arr(I).map(r => arr(r).map(v => v === null ? '' : String(v)));
const Ref = E.factoryRef();
let hierMaxD = 0;

// ---------------------------------------------------------------- 자료별 : 묶음, 계층 학습, 판정
O.data.forEach(D => {
  const Tests = D.Tests.map(rows), Info = D.Info.map(info), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String));
  const Ms = E.buildModels(Ref, Cfg);
  const P = E.poolTests(Ms, Tests, Info, Cfg), Pm = D.pool;
  same(`${D.name}.pool.n`, P.n, Pm.n);
  same(`${D.name}.pool.ac`, P.ac, arr(Pm.ac)); same(`${D.name}.pool.row`, P.row, arr(Pm.row));
  same(`${D.name}.pool.sortie`, P.sortie, arr(Pm.sortie)); same(`${D.name}.pool.seg`, P.seg, arr(Pm.seg));
  same(`${D.name}.pool.tail`, P.tail, arr(Pm.tail)); same(`${D.name}.pool.tailKeys`, P.tailKeys, arr(Pm.tailKeys));
  P.ru.forEach((v, i) => close(`${D.name}.ru[${i}]`, v, arr(Pm.ru)[i], 1e-10));
  const W = E.checkInputs(Tests, Info, Cfg);
  same(`${D.name}.checkInputs`, W.lines, arr(D.checkLines)); same(`${D.name}.checkOk`, W.ok, D.checkOk);
  // 식 : MATLAB 산포 그대로
  const Hm = D.hier, thM = arr(Hm.th).map(num), terms = arr(Hm.terms);
  const KK = E.hierKernels(P, Cfg);
  same(`${D.name}.hier.names`, KK.names, arr(Hm.names));
  const Wc = P.W.reduce((a, b) => a + b, 0) / P.n, Tc = P.Teq.reduce((a, b) => a + b, 0) / P.n;
  const X = P.W.map((w, i) => { const x = [1]; if (terms.includes('w')) x.push(Math.log(w / Wc)); if (terms.includes('t')) x.push(Math.log((P.Teq[i] + 273.15) / (Tc + 273.15))); return x; });
  close(`${D.name}.hier.nll`, E.hierNLP(thM, P.ru, X, KK.Ks, KK.s0, KK.nu, Cfg.TestPriorDof, Cfg.TestPriorSD), Hm.nll, 1e-9);
  close(`${D.name}.hier.cv`, E.hierCV(P, P.ru, X, KK.Ks, thM), Hm.cvAt, 1e-9);
  const Hf = E.hierFit(P, Cfg, null, { fixed: { terms: terms, th: thM } });
  arr(Hm.beta).forEach((b, i) => close(`${D.name}.hier.beta[${i}]`, Hf.beta[i], b, 1e-8));
  same(`${D.name}.hier.dof`, Hf.dof, Hm.dof); same(`${D.name}.hier.model`, Hf.model, Hm.model);
  // 최적화까지 (브라우저 혼자)
  const Hj = E.hierFit(P, Cfg);
  same(`${D.name}.hier.terms(최적화)`, Hj.terms, terms);
  Hj.th.forEach((t, i) => close(`${D.name}.hier.th[${i}](최적화)`, t, thM[i], 0, 0.02));
  D.cases.forEach((c, ci) => {
    const nm = `${D.name}.case${ci}(${E.AC[c.k]} ${c.tail || '-'} ${c.date || '-'})`;
    const dd = E.parseDate(c.date).d;
    const C = { k: c.k, W: 1600, T: 25, PA: 150, QNH: NaN, RH: 40, Wind: 2, Slope: 0.4, Tail: c.tail, Date: dd, corrOn: true, Method: 'hier' };
    // 식 (MATLAB 산포)
    const Cr = E.hierCr(Hf, c.k, c.tail, dd);
    close(nm + '.m', Cr.m, c.m, 1e-8); close(nm + '.varM', Cr.varM, c.varM, 1e-8); same(nm + '.dof', Cr.dof, c.dof); same(nm + '.src', Cr.src, c.src);
    const R = E.verdict(Ms, Tests, Info, Cfg, C, true, Cr);
    close(nm + '.Distance', R.Distance, c.Distance, 1e-9); close(nm + '.MaxW', R.MaxW, c.MaxW, 1e-9); close(nm + '.ASD', R.ASD, c.ASD, 1e-9);
    close(nm + '.RecW', R.RecW, c.RecW, 1e-9);
    // 화면과 같은 길 (최적화 포함) : 0.5 m
    const R2 = E.verdict(Ms, Tests, Info, Cfg, C, false);
    hierMaxD = Math.max(hierMaxD, Math.abs(R2.Distance - num(c.Distance)));
    close(nm + '.Distance(최적화)', R2.Distance, c.Distance, 0, 0.5);
    same(nm + '.note', R2.CorrNote, c.note);
  });
});

// ---------------------------------------------------------------- 몬테카를로 (기존 보정 : 정확히)
{
  const D = O.data[0], Tests = D.Tests.map(rows), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String)); Cfg.MC_N = num(O.mcCfgN);
  const Ms = E.buildModels(Ref, Cfg);
  O.mc.forEach((c, i) => {
    const Pl = Object.assign({}, c.plan); ['W', 'T', 'Wind', 'PA', 'Slope', 'QNH', 'RH'].forEach(f => { if (f in Pl) Pl[f] = Array.isArray(Pl[f]) ? Pl[f].map(num) : num(Pl[f]); });
    const k = E.acIndex(Pl.Aircraft), Cr = E.legacyCorr(Ms, Tests, Cfg, k), R = E.predictMC(Ms[k], Cr, Pl, Cfg);
    Object.keys(c.R).forEach(f => close(`mc${i}.${f}`, R[f], c.R[f], 1e-9));
  });
  O.planErr.forEach((c, i) => {
    const Pl = Object.assign({}, c.plan); Object.keys(Pl).forEach(f => { if (f !== 'Aircraft') Pl[f] = Array.isArray(Pl[f]) ? Pl[f].map(num) : num(Pl[f]); });
    let msg = '';
    try { E.checkPlan(Pl, Ms[0], Cfg); } catch (e) { msg = e.message; }
    same(`planErr${i}`, msg, c.msg);
  });
}

// ---------------------------------------------------------------- 예측 한 건 (기존 방식 : 정확히, 계층 : 0.5 m)
{
  const D = O.data[0], Tests = D.Tests.map(rows), Info = D.Info.map(info), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String)); Cfg.MC_N = num(O.log.mcN);
  const Pl = Object.assign({}, O.plan.plan); ['W', 'T', 'Wind', 'PA', 'Slope', 'QNH', 'RH'].forEach(f => { Pl[f] = Array.isArray(Pl[f]) ? Pl[f].map(num) : num(Pl[f]); });
  const Ej = E.predictPlan(Ref, Tests, Info, Cfg, Pl, 'legacy', O.plan.E.Issued), Em = O.plan.E;
  E.LOG_FIELDS.forEach(f => {
    if (f === 'Version') return;
    if (typeof Ej[f] === 'string') same('plan.' + f, Ej[f], Em[f] === null ? '' : Em[f]);
    else close('plan.' + f, Ej[f], Em[f], 1e-9);
  });
  const Eh = E.predictPlan(Ref, Tests, Info, Cfg, Pl, 'hier', '2026-06-30 09:00');
  ['P50_std', 'P95_std', 'Judge_day', 'MC_P95'].forEach(f => close('planHier.' + f, Eh[f], O.planHier[f], 0, 0.5));
  same('planHier.Src', Eh.Src, O.planHier.Src);
  // 확인값 : MATLAB 기록 내용을 그대로 넣으면 같은 확인값
}

// ---------------------------------------------------------------- 예측 기록 : 확인값·짝짓기·평가·요약·CSV
{
  const D = O.data[0], Tests = D.Tests.map(rows), Info = D.Info.map(info), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String)); Cfg.MC_N = num(O.log.mcN);
  const Log = E.logFromJSON({ format: 'TakeoffLearnLog', Log: O.log.Log });
  Log.forEach((x, i) => same(`log${i}.Hash`, E.logHash(x), O.log.Log[i].Hash));
  const V = E.predLogVerify(Log);
  same('log.verify', [V.ok, V.n, V.text], [O.log.verify.ok, O.log.verify.n, O.log.verify.text]);
  const Lt = Log.map(x => Object.assign({}, x)); Lt[2].W += 1;
  const Vt = E.predLogVerify(Lt);
  same('log.tamper', [Vt.ok, Vt.bad, Vt.text], [O.log.tamper.ok, arr(O.log.tamper.bad), O.log.tamper.text]);
  const Va = E.predLogVerify(Log, 'ffff0000'), Vb = E.predLogVerify(Log, Log[3].Hash.slice(0, 10).toUpperCase());
  same('log.anchorBad', [Va.ok, Va.text], [O.log.anchorBad.ok, O.log.anchorBad.text]);
  same('log.anchorOk', [Vb.ok, Vb.text], [O.log.anchorOk.ok, O.log.anchorOk.text]);
  const Ms = E.buildModels(Ref, Cfg);
  const cmp = (tag, L2, Lm, Rm) => {
    L2.forEach((x, i) => {
      const m = Lm[i];
      ['Matched', 'MatchKey', 'Flag', 'Basis'].forEach(f => same(`${tag}${i}.${f}`, x[f], m[f]));
      ['Act_W', 'Act_T', 'Act_PA', 'Act_Sm', 'Act_RH', 'Act_S0', 'Err_pct', 'Z', 'PIT', 'Covered'].forEach(f => close(`${tag}${i}.${f}`, x[f], m[f], 1e-9));
    });
    const R = E.predLogSummary(L2, Cfg);
    same(tag + '.sum.text', R.text, Rm.text); same(tag + '.sum.alarm', R.alarm, Rm.alarm);
    same(tag + '.sum.pit', R.pitHist, arr(Rm.pitHist)); same(tag + '.sum.n', [R.n, R.nFlagged, R.nCovered], [Rm.n, Rm.nFlagged, Rm.nCovered]);
    close(tag + '.sum.bias', R.bias, Rm.bias, 1e-9); close(tag + '.sum.rms', R.rms, Rm.rms, 1e-9);
    R.cusumHi.forEach((v, i) => close(`${tag}.cusumHi[${i}]`, v, arr(Rm.cusumHi)[i], 1e-9));
  };
  const L2 = E.predLogLatest(E.predLogScore(Log, Ms, Tests, Info, Cfg));
  cmp('eval', L2, O.log.eval, O.log.sum);
  const Tlong = Tests.map(X => X.map(x => x.slice()));
  const P = E.poolTests(Ms, Tests, Info, Cfg), ord = P.date.map((_, i) => i).sort((a, b) => P.date[a] - P.date[b] || a - b);
  const Dt = E.testDates(Tests, Info), cut = P.date[ord[29]];
  Tlong.forEach((X, k) => X.forEach((x, i) => { if (Dt[k][i] > cut) x[E.COL.Ground] = Math.round(x[E.COL.Ground] * 1.06); }));
  const L3 = E.predLogLatest(E.predLogScore(Log, Ms, Tlong, Info, Cfg));
  cmp('evalLong', L3, O.log.evalLong, O.log.sumLong);
  // CSV : MATLAB 평가 결과를 그대로 넣어 같은 글
  const Lm = E.logFromJSON({ format: 'TakeoffLearnLog', Log: O.log.eval });
  same('log.csv', E.predLogCsv(Lm), O.log.csv.replace(/\r?\n$/, '\r\n'));
  // JSON 왕복 (화면의 기록 파일) : 확인값 유지
  const back = E.logFromJSON(JSON.parse(JSON.stringify(E.logToJSON(L3))));
  same('log.json.roundtrip', E.predLogVerify(back).ok, true);
}

// ---------------------------------------------------------------- 작은 함수들
O.sha.forEach((c, i) => same(`sha${i}`, E.sha256(c.s), c.h));
{
  const c = O.cusum, r = E.cusum(arr(c.z).map(num), c.K, c.H);
  same('cusum.at', [r.at, r.dir], [c.at, c.dir]); r.hi.forEach((v, i) => close(`cusum.hi[${i}]`, v, arr(c.hi)[i], 1e-12));
  r.lo.forEach((v, i) => close(`cusum.lo[${i}]`, v, arr(c.lo)[i], 1e-12));
}
[[-2.3, 4], [0.7, 12], [1.5, Infinity]].forEach((a, i) => close(`tcdf${i}`, E.tcdf(a[0], a[1]), arr(O.stat.tcdf)[i], 1e-12));
[[0.4, 3], [-1.9, 25], [1, Infinity]].forEach((a, i) => close(`tlogpdf${i}`, E.tlogpdf(a[0], a[1]), arr(O.stat.tlogpdf)[i], 1e-12));
[[3, 20, 0.05], [0, 5, 0.1], [7, 40, 0.05]].forEach((a, i) => close(`binom${i}`, E.binomUpper(a[0], a[1], a[2]), arr(O.stat.binom)[i], 1e-12));
{
  const r = E.rand2(12345, 5), z = E.randn2(r.st, 4);
  same('rand2.u', r.u, arr(O.rng.u).map(num)); same('rand2.st', [r.st, z.st], [O.rng.st, O.rng.st2]);
  z.z.forEach((v, i) => close(`randn2[${i}]`, v, arr(O.rng.z)[i], 1e-14));
  same('rand2(0)', E.rand2(0, 3).u, arr(O.rng.u0).map(num));
  const q = E.quant(arr(O.quant.x).map(num), arr(O.quant.p).map(num));
  q.forEach((v, i) => close(`quant[${i}]`, v, arr(O.quant.q)[i], 0, 0));
}
O.dates.forEach((c, i) => { const r = E.parseDate(c.s); same(`date${i}(${c.s})`, [Number.isNaN(r.d) ? null : r.d, r.bad], [c.d === null ? null : num(c.d), c.bad]); });

// ---------------------------------------------------------------- 기준자료 편집 규칙 (RefTable) · 판정표
if (O.ref) {
  const RT = E.RefTable, A0 = E.factoryRef()[0];
  const nums = v => arr(v).map(num);
  function cmpRef(name, r, m) {
    same(`ref.${name}.text`, [r.err || '', r.msg || '', r.ask || ''], [m.err, m.msg, m.ask]);
    if (r.i !== undefined) same(`ref.${name}.i`, r.i + 1, num(m.i));
    const A = r.A;
    ['Weight', 'Temp', 'VWeight', 'VLOF'].forEach(f => same(`ref.${name}.${f}`, arr(A[f]).map(Number), nums(m[f])));
    same(`ref.${name}.PAlt`, RT.pAlt(A), nums(m.PAlt));
    const d = A.Distance.map(E.num), d15 = RT.d15(A), md = nums(m.Distance), m15 = nums(m.D15);
    same(`ref.${name}.n`, [d.length, d15.length], [md.length, m15.length]);
    d.forEach((v, i) => close(`ref.${name}.D[${i}]`, v, md[i], 0, 0)); d15.forEach((v, i) => close(`ref.${name}.D15[${i}]`, v, m15[i], 0, 0));
  }
  const R = {}, M = {};
  arr(O.ref).forEach(m => { M[m.name] = m; });
  R.setAxes1 = RT.setAxes(A0, [1475, 1525, 1600], [15, 25, 30], [1000, 0]);
  R.setAxesP = RT.setAxes(A0, [1475, 1525], [15, 25], [0, 0]);
  R.setAxesW = RT.setAxes(A0, [-1, 2], [15, 25], [0]);
  R.setAxesT = RT.setAxes(A0, [1, 2], [15, 15], [0]);
  R.setAxesPA = RT.setAxes(A0, [1, 2], [15, 25], [9999]);
  const A1 = R.setAxes1.A;
  R.altAdd = RT.altChange(A1, 'add', 0, 2000);
  R.altSet = RT.altChange(R.altAdd.A, 'set', 2, 500);
  R.altDel = RT.altChange(R.altSet.A, 'del', 0, NaN);
  R.altDel1 = RT.altChange(A0, 'del', 0, NaN);
  R.altDup = RT.altChange(A1, 'add', 0, 0);
  R.altNaN = RT.altChange(A1, 'add', 0, NaN);
  R.vlof = RT.setVlof(A0, [1600, 1500], [130, 120]);
  R.vlofEmpty = RT.setVlof(A0, [], []);
  R.vlofN = RT.setVlof(A0, [1, 2], [3]);
  R.vlofW = RT.setVlof(A0, [0], [1]);
  R.vlofV = RT.setVlof(A0, [1], [-1]);
  R.cell1 = RT.setCell(A1, 'ground', 1, 2, 1, '412.5');
  R.cell15 = RT.setCell(A1, 'd15', 0, 0, 0, 500);
  R.cellNeg = RT.setCell(A1, 'ground', 0, 0, 0, '-3');
  R.cellBlank = RT.setCell(A0, 'ground', 0, 0, 0, '');
  Object.keys(R).forEach(k => { const m = M[k]; if (!m) { same(`ref.${k}`, 'MATLAB 결과 있음', '없음'); return; }
    if (!('i' in R[k]) || m.err) R[k].i = undefined;
    if (R[k].err) R[k].A = R[k].A || A0;
    cmpRef(k, R[k], m); });
  arr(O.refCsv).forEach((c, q) => {
    const X = RT.readCsv('\ufeff' + c.text), MX = arr(c.X).map(r => arr(r).map(num));
    same(`refCsv${q}.rows`, X.length, MX.length);
    X.forEach((r, i) => r.forEach((v, j) => close(`refCsv${q}.X[${i}][${j}]`, v, MX[i][j], 0, 0)));
    cmpRef(c.out.name, RT.importRows(A0, X), c.out);
  });
  same('ref.csvText', RT.csvText(RT.toRows(R.altSet.A)), O.refText.csv);
  same('ref.isFactory', [RT.isFactory(A0, 0) ? 1 : 0, RT.isFactory(A1, 0) ? 1 : 0], nums(O.refText.factory));
  same('ref.numList', RT.numList([1475, 0.5, -3, 1e6, 1234567]), O.refText.numList);
  // 판정표 : 같은 판정 (MATLAB 보정 Cr 그대로) 으로 격자·글이 같은지
  const D = O.data.find(d => d.name === 'drift'), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String)); Cfg.CompareCurrent = 'hier';
  const Ms = E.buildModels(Ref, Cfg), C = Object.assign({}, O.table.C);
  ['W', 'T', 'PA', 'QNH', 'RH', 'Wind', 'Slope', 'Date'].forEach(f => { C[f] = num(C[f]); }); C.k = 0;
  const Cr = Object.assign({}, O.table.Cr);
  ['n', 'm', 's2', 'varM', 'dof', 'extra', 'Wc', 'Tc', 'deff', 'sb', 'sw', 'aref'].forEach(f => { Cr[f] = num(Cr[f]); });
  Cr.beta = nums(Cr.beta); Cr.terms = arr(Cr.terms).map(String);
  Cr.XtXi = arr(Cr.XtXi).map(r => nums(r)); if (Cr.beta.length === 1) Cr.XtXi = [nums(O.table.Cr.XtXi)];
  const Rv = E.verdict(Ms, D.Tests.map(rows), D.Info.map(info), Cfg, C, true, Cr);
  const txt = E.verdictTableText(Ms[0], Rv, Cfg, Ref[0].Name, C);
  same('table.text', txt, O.table.text);
  // 같은 Cr 로 내 학습 보정도 0.5 m 안인지 (계층 학습 포함)
  const Rh = E.verdict(Ms, D.Tests.map(rows), D.Info.map(info), Cfg, C, true);
  close('table.hierDistance', Rh.Distance, Rv.Distance, 0, 0.5);
}

// ---------------------------------------------------------------- 방식 비교 (전체 결과 파일에만 있음)
arr(O.compare).forEach(c => {
  const D = O.data.find(d => d.name === c.name), Tests = D.Tests.map(rows), Info = D.Info.map(info), Cfg = E.defaultCfg();
  Cfg.Events = arr(D.Events).map(r => arr(r).map(String));
  const t0 = Date.now(), C = E.compareMethods(Ref, Tests, Info, Cfg), sec = (Date.now() - t0) / 1000;
  same(`compare.${c.name}.mode`, C.mode, c.mode); same(`compare.${c.name}.n`, [C.n, C.nOut], [c.n, c.nOut]);
  same(`compare.${c.name}.decision`, C.decision, c.decision);
  const rm = arr(c.rows);
  same(`compare.${c.name}.rows`, C.rows.map(r => r.id), rm.map(r => r.id));
  C.rows.forEach((r, i) => { close(`compare.${c.name}.L[${i}]`, r.L.Dc, rm[i].L, 1e-9); close(`compare.${c.name}.H[${i}]`, r.H.Dc, rm[i].H, 0, 0.5); });
  ['rms', 'bias', 'margin', 'logscore'].forEach(f => { close(`compare.${c.name}.legacy.${f}`, C.legacy[f], c.legacy[f], 1e-9); close(`compare.${c.name}.hier.${f}`, C.hier[f], c.hier[f], 0, 0.002); });
  same(`compare.${c.name}.nExceed`, [C.legacy.nExceed, C.hier.nExceed], [c.legacy.nExceed, c.hier.nExceed]);
  close(`compare.${c.name}.gain`, C.paired.gain, c.paired.gain, 0, 0.01);
  console.log(`  방식 비교 ${c.name} : 브라우저 계산 ${sec.toFixed(1)} 초 (Octave ${num(c.sec).toFixed(0)} 초), 결론 ${C.decision} / MATLAB ${c.decision}`);
});

console.log(`web_hier_xc : 숫자·글 ${nNum}개 비교, 다름 ${nBad}, 식 대조 가장 큰 상대 차이 ${worst.toExponential(2)} (${worstAt}), 계층 판정 거리(최적화 포함) 가장 큰 차이 ${hierMaxD.toFixed(3)} m`);
if (nBad) { console.log(fails.slice(0, 40).join('\n')); process.exit(1); }
