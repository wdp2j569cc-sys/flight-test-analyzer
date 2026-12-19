'use strict';
const QUIET = process.env.FTA_QUIET === '1' || process.argv.includes('--quiet');     // 실패 줄 · 합계만 (npm run check)
const SLOW_MS = process.env.FTA_COVERAGE ? 40000 : 20000;     // 0.96.1: 한 사례 시간 상한. 커버리지 계측은 약 2배 느리고, 시간이 망가져 24~33시간처럼 보이는 사례는 공통 시간축 220만 점(0.96.0)이라 계측 때만 넉넉히
/* 동적 시험 — 무작위 입력(퍼징)·차분 시험: node tests/reliability/fuzz.js [반복 배수]
 *  A. 망가진 CSV: 줄 삭제·중복·잘림, 쓰레기 값, 극단값, 시간 역순·음수, 열 이름 중복, BOM/CRLF … → 멈추지 않고 끝나며, 결과가 서로 맞아야 함(불변식)
 *  B. 수식 해석기: 무작위 산술식은 JavaScript 계산과 같아야 하고, 무작위 글자는 오류로만 끝나야 함(멈춤·충돌 없음)
 *  C. 좌표 글: 무작위 위경도를 6가지 표기로 써서 읽으면 원래 값
 *  D. 안정 구간 찾기: 무차별 계산과 같은 결과
 *  E. ICD 숫자·CSV 따옴표 나누기·시각 읽기: 무작위 값 왕복
 * 고정 씨앗(seed)이라 매번 같은 입력 → 실패하면 그대로 재현됨. */
const path = require('path');
const { chromium } = require('playwright');
const { makeFlight, toCsv, RUNWAYS } = require('../cases');
const URL = 'file://' + path.resolve(__dirname, '..', '..', 'index.html');
const K = +(process.argv.slice(2).find(a => !a.startsWith('-')) || 1);
let seed = 20261129; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ri = n => Math.floor(rnd() * n), pick = a => a[ri(a.length)];
const results = []; const ok = (name, cond, info = '') => results.push({ name, ok: !!cond, info });

/* ---- A. 망가진 CSV 만들기 ---- */
const GARBAGE = ['', 'NaN', 'nan', 'Infinity', '-Infinity', '1e309', '--', 'N/A', '<script>alert(1)</script>', '"', '""', '1,2', '0x1F', ' ', '9'.repeat(40), '-0', '+5', '.', 'TRUE', '１２'];
function mangle(F) {
  let rows = F.rows.map(([t, r]) => [t, r.split(',')]);
  const H = F.H.slice(), ops = [];
  const nOps = 1 + ri(5);
  for (let k = 0; k < nOps; k++) {
    const op = ri(12); ops.push(op);
    if (op === 0) { const a = ri(rows.length), n = ri(500); rows.splice(a, n); }                                          // 줄 묶음 삭제
    else if (op === 1) { for (let i = 0; i < 50; i++) { const a = ri(rows.length); rows.splice(a, 0, rows[a]); } }           // 중복 줄
    else if (op === 2) { for (let i = 0; i < 300; i++) { const r = rows[ri(rows.length)][1]; r[1 + ri(r.length - 1)] = pick(GARBAGE); } }   // 쓰레기 값
    else if (op === 3) { for (let i = 0; i < 20; i++) { const r = rows[ri(rows.length)][1]; r[1 + ri(r.length - 1)] = String((rnd() - 0.5) * 1e7); } }   // 튀는 큰 값
    else if (op === 4) { for (let i = 0; i < 30; i++) { const r = rows[ri(rows.length)][1]; r[0] = pick(GARBAGE); } }       // 시간 칸 망가짐
    else if (op === 5) { const a = ri(rows.length - 200); const seg = rows.splice(a, 200); rows.splice(ri(rows.length), 0, ...seg.reverse()); }   // 순서 뒤섞임
    else if (op === 6) { rows = rows.slice(0, 1 + ri(rows.length)); }                                                          // 중간에서 끝남
    else if (op === 7) { for (let i = 0; i < 20; i++) { const r = rows[ri(rows.length)][1]; r.length = ri(r.length); } }     // 칸 모자람
    else if (op === 8) { for (let i = 0; i < 20; i++) { const r = rows[ri(rows.length)][1]; r.push('x', 'y'); } }            // 칸 넘침
    else if (op === 9) { H[1 + ri(H.length - 1)] = H[1 + ri(H.length - 1)]; }                                                  // 열 이름 중복
    else if (op === 10) { const c = 1 + ri(H.length - 1); for (const [, r] of rows) r[c] = ''; }                               // 한 열 통째로 빔
    else if (op === 11) { for (let i = 0; i < 10; i++) { const r = rows[ri(rows.length)][1]; r[0] = '23:59:' + String(ri(60)).padStart(2, '0') + '.00'; } }   // 엉뚱한 시각
  }
  let txt = H.join(',') + '\n' + rows.map(([, r]) => r.join(',')).join('\n') + '\n';
  if (rnd() < 0.3) txt = '﻿' + txt;
  if (rnd() < 0.3) txt = txt.replace(/\n/g, '\r\n');
  return { txt, ops };
}

(async () => {
  const browser = require('./covhook').wrap(require('../testpw').arm(await chromium.launch()), 'fuzz');
  const t00 = Date.now();
  /* ---------- A ---------- */
  {
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.dismiss());
    await page.goto(URL);
    const N = 30 * K, base = makeFlight({ bounce: false });
    let done = 0, graceful = 0, slow = 0;
    for (let k = 0; k < N; k++) {
      const { txt, ops } = mangle(base);
      const t0 = Date.now();
      const r = await page.evaluate(async ({ txt, RUNWAYS }) => {
        S.files = []; S.grid = null; S.ev = null; S.sig = {};
        await addFile('fz.csv', new Blob([txt])); filesChanged(); for (const F of S.files) if (F.headers.includes('TIME')) F.tcol = 'TIME';
        Object.assign(S.cfg, { runways: RUNWAYS, atoMode: '2', rollRef: 'brake' });
        const want = { lat: 'GPS_LAT', lon: 'GPS_LON', gs: 'GPS_GS_KMH', alt_msl: 'ALT_MSL', eas: 'EAS_KMH', radalt: 'RAD_ALT', wow_n: 'WOW_NLG', wow_l: 'WOW_LMG', wow_r: 'WOW_RMG', brake: 'BRAKE_REL', mode: 'FCS_MODE' };
        S.map = {}; S.tmap = {}; S.extras = []; for (const [k, h] of Object.entries(want)) S.map[k] = findRef(h); renderMapping();
        await runAnalysis();
        const m = $('#msg').textContent;
        if (!S.ev) return { m, ev: false };
        const bad = [];
        const g = S.grid, chk = (c, s) => { if (!c) bad.push(s); };
        chk(g.N > 0 && g.t.every((t, i) => i === 0 || t > g.t[i - 1]), '시간축 단조');
        for (const e of S.ev.TO) { chk(e.R <= e.L, `TO${e.k} R≤L`); chk(e.C < 0 || e.C >= e.L, `TO${e.k} C≥L`); chk(!(e.rollGS < 0), `TO${e.k} 거리≥0`); chk(!(e.rollT < 0), `TO${e.k} 시간≥0`); }
        for (const e of S.ev.LD) { chk(e.A < 0 || e.A <= e.D, `LD${e.k} A≤D`); chk(e.D <= e.E, `LD${e.k} D≤E`); chk(!(e.rollGS < 0), `LD${e.k} 거리≥0`); chk(!(e.bounce && e.bounce.n < 0), 'bounce'); }
        for (const fl of flightList()) chk(!(fl.t1 - fl.t0 < 0), '비행시간≥0');
        if (S.modes) { const tot = S.modes.values.reduce((a, v) => a + S.modes.stat[v].tot, 0); chk(tot <= (g.t[g.N - 1] - g.t[0]) + 2 * g.dt + 1e-6, '조종방식 시간 합 ≤ 자료 길이'); }
        chk(S.quality && Array.isArray(S.quality.rows), '품질 점검');
        // 화면도 그려 봄
        for (const t of ['ov', 'ts', 'trk', 'xy', 'evt', 'info']) showTab(t);
        return { m, ev: true, bad };
      }, { txt, RUNWAYS });
      const dt = Date.now() - t0; if (dt > SLOW_MS) slow++;
      if (r.ev) { done++; if (r.bad.length) ok(`A${k} 불변식 [ops ${ops}]`, false, r.bad.join(', ')); }
      else if (/^오류:|열을|지정|시간 열/.test(r.m)) graceful++;
      else ok(`A${k} 알 수 없는 끝남 [ops ${ops}]`, false, r.m.slice(0, 120));
    }
    ok(`A 망가진 CSV ${N}개: JS 오류 없음`, errs.length === 0, errs.slice(0, 3).join(' | '));
    ok(`A 망가진 CSV: 분석 완료 ${done} + 안내 메시지로 끝남 ${graceful} = ${N}`, done + graceful === N);
    ok(`A ${SLOW_MS / 1000}초 넘게 걸린 경우 없음`, slow === 0, `${slow}회`);
    await page.close();
  }
  /* ---------- B·C·D·E: 같은 페이지에서 함수 단위 ---------- */
  {
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    const r = await page.evaluate(({ K, seed0 }) => {
      let seed = seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ri = n => Math.floor(rnd() * n), pick = a => a[ri(a.length)];
      const out = { B1: [0, 0, []], B2: [0, 0, []], B3: [0, 0, []], C: [0, 0, []], D: [0, 0, []], E1: [0, 0, []], E2: [0, 0, []], E3: [0, 0, []] };
      const rec = (k, good, info) => { out[k][0]++; if (good) out[k][1]++; else if (out[k][2].length < 5) out[k][2].push(info); };
      // B1: 산술식 차분 (해석기 vs JavaScript)
      const N = 3, ctx = { N, T: [0, 1, 2], dt: 1, V: { a: Float64Array.from([1.5, -2, 3]), b: Float64Array.from([0.5, 4, -7]) }, vars: { a: 'a', b: 'b' }, used: new Set() };
      const gen = d => { if (d > 3 || rnd() < 0.3) return pick(['a', 'b', String(+(rnd() * 10).toFixed(2)), '2']); const op = pick(['+', '-', '*', '/', '^']);
        return rnd() < 0.15 ? `-(${gen(d + 1)})` : rnd() < 0.15 ? `${pick(['abs', 'sqrt', 'min', 'max'])}(${gen(d + 1)}${rnd() < 0.5 ? '' : ', ' + gen(d + 1)})` : `(${gen(d + 1)} ${op} ${gen(d + 1)})`; };
      for (let k = 0; k < 1500 * K; k++) {
        let e = gen(0); e = e.replace(/(sqrt|abs)\(([^,()]*(?:\([^()]*\))*[^,()]*), [^)]*\)/g, '$1($2)');
        let mine, ref;
        try { mine = fxEval(fxParse(e), ctx); } catch (x) { mine = 'ERR ' + x.message; }
        try { ref = [0, 1, 2].map(i => Function('a', 'b', 'abs', 'sqrt', 'min', 'max', 'return ' + e.replace(/\^/g, '**'))(ctx.V.a[i], ctx.V.b[i], Math.abs, Math.sqrt, Math.min, Math.max)); } catch (x) { ref = 'ERR'; }
        if (ref === 'ERR') { rec('B1', true); continue; }   // JS 가 못 읽는 식(예: -a**b)은 건너뜀
        const m = typeof mine === 'number' ? [mine, mine, mine] : mine;
        const same = Array.isArray(ref) && m && m.length === 3 && ref.every((v, i) => (Number.isNaN(v) && Number.isNaN(m[i])) || v === m[i] || Math.abs(v - m[i]) <= 1e-9 * Math.max(1, Math.abs(v)));
        rec('B1', same, `${e} → ${JSON.stringify(Array.from(m || []))} vs ${JSON.stringify(ref)}`);
      }
      // B2: 무작위 글자 → 오류 또는 값, 멈춤 없음
      const CH = 'ab0123456789+-*/^%()?:<>=!&|,. [x]_가sinqrt';
      for (let k = 0; k < 2000 * K; k++) {
        const s = Array.from({ length: 1 + ri(25) }, () => CH[ri(CH.length)]).join('');
        const t0 = performance.now(); let okk = true;
        try { fxEval(fxParse(s), ctx); } catch (x) { okk = x instanceof Error && typeof x.message === 'string'; }
        rec('B2', okk && performance.now() - t0 < 200, s);
      }
      // B3: 모든 함수·연산자 정답표
      const TBL = [['sind(30)', 0.5], ['cosd(60)', 0.5], ['tand(45)', 1], ['asind(0.5)', 30], ['acosd(0.5)', 60], ['atand(1)', 45], ['deg(pi)', 180], ['rad(180)', Math.PI],
        ['wrap180(190)', -170], ['wrap180(-190)', 170], ['wrap360(-10)', 350], ['wrap360(725)', 5], ['atan2(1, 1)', Math.PI / 4], ['atan2d(1, -1)', 135], ['clip(5, 0, 3)', 3], ['clip(-1, 0, 3)', 0],
        ['where(1, 2, 3)', 2], ['where(0, 2, 3)', 3], ['isnan(0/0)', 1], ['isnan(1)', 0], ['2 < 3', 1], ['3 <= 3', 1], ['2 >= 3', 0], ['2 == 2', 1], ['2 != 2', 0], ['3 > 2', 1],
        ['1 && 0', 0], ['0 || 1', 1], ['!0', 1], ['7 % 3', 1], ['2 > 1 ? 10 : 20', 10], ['-2^2', -4], ['2^3^2', 512], ['hypot(3, 4)', 5], ['pow(2, 10)', 1024], ['log10(1000)', 3],
        ['exp(0)', 1], ['ln(1)', 0], ['round(2.5)', 3], ['floor(-1.5)', -2], ['ceil(1.2)', 2], ['sign(-3)', -1], ['min(3, 1, 2)', 1], ['max(3, 1, 2)', 3], ['abs(-2)', 2], ['g0', 9.80665]];
      for (const [e, want] of TBL) { let v; try { v = fxEval(fxParse(e), ctx); } catch (x) { v = x.message; } rec('B3', typeof v === 'number' && Math.abs(v - want) < 1e-9, `${e} → ${v} (기대 ${want})`); }
      // C: 좌표 표기 왕복
      const dms = (v, pos, neg, w) => { const h = v < 0 ? neg : pos, a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = (a - d - m / 60) * 3600; return [h, d, m, s, String(d).padStart(w, '0')]; };
      for (let k = 0; k < 1500 * K; k++) {
        const la = +((rnd() - 0.5) * 170).toFixed(6), lo = +((rnd() - 0.5) * 358).toFixed(6);
        const [hy, dy, my, sy, Dy] = dms(la, 'N', 'S', 2), [hx, dx, mx, sx, Dx] = dms(lo, 'E', 'W', 3);
        const fmts = [`${la}, ${lo}`, `${dy}°${my}'${sy.toFixed(3)}"${hy} ${dx}°${mx}'${sx.toFixed(3)}"${hx}`, `${hy}${dy} ${my} ${sy.toFixed(3)} ${hx}${dx} ${mx} ${sx.toFixed(3)}`,
          `${Dy}${String(my).padStart(2, '0')}${sy.toFixed(3).padStart(6, '0')}${hy} ${Dx}${String(mx).padStart(2, '0')}${sx.toFixed(3).padStart(6, '0')}${hx}`,
          `${dy}d${my}m${sy.toFixed(3)}s${hy} ${dx}d${mx}m${sx.toFixed(3)}s${hx}`, `${lo},${la},0`];
        for (const s of fmts) { const p = parseCoordLine(s); rec('C', p && Math.abs(p[0] - la) < 1e-5 && Math.abs(p[1] - lo) < 1e-5, `${s} → ${p}`); }
      }
      // D: 안정 구간 = 무차별 계산
      for (let k = 0; k < 200 * K; k++) {
        const n = 20 + ri(80), nc = 1 + ri(3), crit = [];
        for (let c = 0; c < nc; c++) { const Y = new Float64Array(n); let y = rnd() * 10; for (let i = 0; i < n; i++) { y += (rnd() - 0.5) * 2; Y[i] = rnd() < 0.05 ? NaN : y; } crit.push({ Y, tol: rnd() * 2 }); }
        const minDur = ri(15);
        const saved = S.grid; S.grid = { N: n, dt: 1, t: Float64Array.from({ length: n }, (_, i) => i), v: {} }; const savedEv = S.ev; S.ev = null;
        const got = findSteady(crit, minDur, {});
        const fits = (a, b) => crit.every(c => { let mn = Infinity, mx = -Infinity; for (let i = a; i <= b; i++) { if (!isFinite(c.Y[i])) return false; mn = Math.min(mn, c.Y[i]); mx = Math.max(mx, c.Y[i]); } return mx - mn <= 2 * c.tol; });
        const ref = []; for (let i = 0; i < n;) { let j = i - 1; while (j + 1 < n && fits(i, j + 1)) j++; if (j >= i && j - i >= minDur) { ref.push([i, j]); i = j + 1; } else i++; }
        S.grid = saved; S.ev = savedEv;
        rec('D', JSON.stringify(got) === JSON.stringify(ref), `${JSON.stringify(got)} vs ${JSON.stringify(ref)}`);
      }
      // E1: ICD 숫자
      for (let k = 0; k < 1500 * K; k++) {
        const v = +((rnd() - 0.5) * 10 ** ri(6)).toFixed(ri(5)), n = 1 + ri(15), a = +(rnd() * 360).toFixed(2);
        const cases = [[String(v), v], [String(v).replace('.', ','), String(v).includes('.') && !/^-?[1-9]\d{0,2},\d{3}$/.test(String(v).replace('.', ',')) ? v : null], [`${a}/2^${n}`, a / 2 ** n], [`2^-${n}`, 2 ** -n], ['0x' + Math.abs(Math.round(v)).toString(16), Math.abs(Math.round(v))]];
        for (const [s, want] of cases) if (want !== null) { const got = icdNum(s); rec('E1', Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${s} → ${got} (기대 ${want})`); }
      }
      // E2: CSV 따옴표 나누기 왕복
      for (let k = 0; k < 1500 * K; k++) {
        const fields = Array.from({ length: 1 + ri(8) }, () => Array.from({ length: ri(8) }, () => pick(['a', ',', '"', ' ', '1', '가', ';'])).join(''));
        const line = fields.map(x => /[",]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x).join(',');
        rec('E2', JSON.stringify(splitQuoted(line, ',')) === JSON.stringify(fields), `${line}`);
      }
      // E3: 시각 읽기
      for (let k = 0; k < 1500 * K; k++) {
        const h = ri(24), m = ri(60), s = ri(60), cs = ri(100), want = h * 3600 + m * 60 + s + cs / 100;
        const txt = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
        rec('E3', Math.abs(parseTime(txt) - want) < 1e-6, `${txt} → ${parseTime(txt)}`);
      }
      return out;
    }, { K, seed0: seed });
    const NAMES = { B1: '수식 해석기 = JavaScript 계산 (무작위 산술식)', B2: '수식 해석기: 무작위 글자 → 오류로만 끝남, 0.2초 안', B3: '수식 함수·연산자 정답표', C: '좌표 6가지 표기 왕복 (오차 < 1e-5°)', D: '안정 구간 = 무차별 계산', E1: 'ICD 숫자 (소수·쉼표·BNR·2^n·16진)', E2: 'CSV 따옴표 나누기 왕복', E3: '시각 HH:MM:SS.ss 읽기' };
    for (const [k, [n, good, ex]] of Object.entries(r)) ok(`${k} ${NAMES[k]}: ${good}/${n}`, good === n, ex.join(' | '));
    ok('B~E JS 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
  /* ---------- F. 망가진 Excel: 자르기·바이트 바꾸기 → 결과 또는 오류 메시지로만, 3초 안 ---------- */
  {
    const fs = require('fs'), XD = path.resolve(__dirname, '..', 'fixtures', 'excel');
    const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL);
    let n = 0, okN = 0, errN = 0, slow = 0, bad = [];
    for (const f of fs.readdirSync(XD)) {
      const orig = fs.readFileSync(path.join(XD, f));
      for (let k = 0; k < 8 * K; k++) {
        const buf = Buffer.from(orig);
        let cut = buf.length;
        if (k % 2 === 0) cut = 1 + ri(buf.length - 1);                                   // 자르기
        else for (let q = 0; q < 1 + ri(40); q++) buf[ri(buf.length)] = ri(256);      // 바이트 바꾸기
        const r = await page.evaluate(async ({ b64, f }) => {
          const file = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], f), t0 = performance.now();
          try { const parts = await Promise.race([excelToFiles(file), new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), 3000))]); return { ok: true, n: parts.length, ms: performance.now() - t0 }; }
          catch (e) { return { ok: false, msg: String(e && e.message), isErr: e instanceof Error, ms: performance.now() - t0 }; }
        }, { b64: buf.subarray(0, cut).toString('base64'), f });
        n++; if (r.ms > 3000 || r.msg === 'TIMEOUT') slow++;
        if (r.ok) okN++; else if (r.isErr) errN++; else bad.push(`${f}: ${r.msg}`);
      }
    }
    ok(`F 망가진 Excel ${n}개: 결과 ${okN} + 오류 메시지 ${errN}, 그 밖의 끝남 0`, bad.length === 0, bad.slice(0, 3).join(' | '));
    ok('F 3초 넘게 걸리거나 멈춘 경우 없음', slow === 0, `${slow}회`);
    ok('F JS 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.close();
  }
  await browser.close();
  console.log('■ 퍼징·차분 시험 (씨앗 고정, 배수 ' + K + ')');
  for (const x of results) if (!QUIET || !x.ok) console.log(`  ${x.ok ? 'PASS' : 'FAIL'}  ${x.name}${x.ok || !x.info ? '' : '\n        ' + x.info}`);
  const fail = results.filter(x => !x.ok).length;
  console.log(`\n합계: ${results.length - fail} 통과 / ${fail} 실패 (${((Date.now() - t00) / 1000).toFixed(0)} s)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
