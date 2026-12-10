'use strict';
/* ---------- 분석 도구 ----------
 * ① 계산 채널(수식)  ② 안정 구간·시험점 평균  ③ 명령 추종 성능(오차·계단 응답)
 * ④ 바람 추정·표준 조건 보정 이착륙 거리  ⑤ 여러 비행 비교·추세(이력) */
const D2R = Math.PI / 180, R2D = 180 / Math.PI, G0 = 9.80665;
const TOOL = { sub: 'calc', steady: null, track: null, corr: null, hist: [] };

/* ==================== ① 계산 채널: 안전한 수식 해석기 ==================== */
/* 수식 → 나무. 변수 = 신호 이름(alt_msl, eas …), [열 이름] 은 추가 신호, 앞에서 만든 계산 채널 이름도 씀 */
function fxParse(src) {
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_가-힣][\w가-힣]*)|(\[[^\]]+\])|(<=|>=|==|!=|&&|\|\||[-+*\/^%(),?:<>!]))/y;
  const toks = []; let m; re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex;
    if (!(m = re.exec(src))) { if (/^\s*$/.test(src.slice(at))) break; throw new Error(`알 수 없는 글자: "${src.slice(at).trim().slice(0, 8)}"`); }
    toks.push(m[1] !== undefined ? { k: 'n', v: +m[1] } : m[2] !== undefined ? { k: 'id', v: m[2] } : m[3] !== undefined ? { k: 'id', v: m[3].slice(1, -1).trim(), br: true } : { k: 'op', v: m[4] });
  }
  let p = 0;
  const peek = v => toks[p] && toks[p].k === 'op' && toks[p].v === v, eat = v => { if (!peek(v)) throw new Error(`"${v}" 가 필요합니다`); p++; };
  const bin = (next, ops) => () => { let a = next(); while (toks[p] && toks[p].k === 'op' && ops.includes(toks[p].v)) { const o = toks[p++].v; a = { t: 'b', o, a, b: next() }; } return a; };
  const prim = () => {
    const k = toks[p++]; if (!k) throw new Error('수식이 끝났습니다');
    if (k.k === 'n') return { t: 'n', v: k.v };
    if (k.k === 'op' && k.v === '(') { const e = tern(); eat(')'); return e; }
    if (k.k === 'op' && (k.v === '-' || k.v === '+' || k.v === '!')) return { t: 'u', o: k.v, a: pow() };
    if (k.k === 'id') {
      if (!k.br && peek('(')) { p++; const args = []; if (!peek(')')) { args.push(tern()); while (peek(',')) { p++; args.push(tern()); } } eat(')'); return { t: 'c', f: k.v, args }; }
      return { t: 'v', v: k.v };
    }
    throw new Error(`"${k.v}" 를 여기에 쓸 수 없습니다`);
  };
  const pow = () => { const a = prim(); if (peek('^')) { p++; return { t: 'b', o: '^', a, b: unary() }; } return a; };
  const unary = () => (peek('-') || peek('!')) ? { t: 'u', o: toks[p++].v, a: unary() } : pow();
  const mul = bin(unary, ['*', '/', '%']), add = bin(mul, ['+', '-']), cmp = bin(add, ['<', '>', '<=', '>=', '==', '!=']), and = bin(cmp, ['&&']), or = bin(and, ['||']);
  const tern = () => { const c = or(); if (peek('?')) { p++; const a = tern(); eat(':'); return { t: 'q', c, a, b: tern() }; } return c; };
  const e = tern();
  if (p < toks.length) throw new Error(`"${toks[p].v}" 앞에서 수식이 끝나야 합니다`);
  return e;
}
const FX_EL = { abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, log: Math.log, ln: Math.log, log10: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sind: x => Math.sin(x * D2R), cosd: x => Math.cos(x * D2R), tand: x => Math.tan(x * D2R), asind: x => Math.asin(x) * R2D, acosd: x => Math.acos(x) * R2D, atand: x => Math.atan(x) * R2D,
  deg: x => x * R2D, rad: x => x * D2R, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign,
  wrap180: x => ((x + 180) % 360 + 360) % 360 - 180, wrap360: x => (x % 360 + 360) % 360,
  atan2: (y, x) => Math.atan2(y, x), atan2d: (y, x) => Math.atan2(y, x) * R2D, pow: Math.pow, hypot: Math.hypot, min: Math.min, max: Math.max,
  clip: (x, a, b) => Math.min(Math.max(x, a), b), where: (c, a, b) => (c ? a : b), isnan: x => (isNaN(x) ? 1 : 0) };
const FX_HELP = [['기본', '+ − × ÷ ^(거듭제곱) %, 비교 < > <= >= == !=, && || !, 조건 ? 참 : 거짓'],
  ['함수', 'abs sqrt exp log log10 · sin cos tan (라디안) · sind cosd tand asind atand atan2d (도) · deg rad · min max pow hypot clip(x,하,상) where(조건,a,b) · wrap180 wrap360'],
  ['시간 함수', 'deriv(x) 시간 미분(/s) · integ(x) 시간 적분 · smooth(x, 초) 이동 평균 · lag(x, 초) 시간 밀기 · unwrap(x) 각도 360° 이어 붙이기'],
  ['변수', 't 경과 초 · dt 공통 시간축 간격 · pi · g0 (9.80665) · 신호 이름 · [열 이름] (추가 신호)']];
function fxVars() {
  const g = S.grid, out = {};
  if (!g) return out;
  for (const k of Object.keys(g.v)) {
    out[k] = k;
    const s = S.sig[k];
    if (k.startsWith('x:')) { const u = unref(k.slice(2)); if (u) out[u.h] = k; }
    if (s && s.label) out[s.label] = out[s.label] || k;
    if (k.startsWith('f:') && !(k.slice(2) in out) && !g.v[k.slice(2)]) out[k.slice(2)] = k;   // 기본 신호 이름은 가리지 않음
  }
  return out;
}
function fxEval(node, ctx) {
  const N = ctx.N, isA = x => typeof x !== 'number';
  const map1 = (a, fn) => { if (!isA(a)) return fn(a); const o = new Float64Array(N); for (let i = 0; i < N; i++) o[i] = fn(a[i]); return o; };
  const mapN = (args, fn) => { if (!args.some(isA)) return fn(...args); const o = new Float64Array(N), v = new Array(args.length); for (let i = 0; i < N; i++) { for (let j = 0; j < args.length; j++) v[j] = isA(args[j]) ? args[j][i] : args[j]; o[i] = fn(...v); } return o; };
  const vec = a => { if (isA(a)) return a; const o = new Float64Array(N); o.fill(a); return o; };
  const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b, '^': Math.pow,
    '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b),
    '&&': (a, b) => +(!!a && !!b), '||': (a, b) => +(!!a || !!b) };
  const ev = n => {
    switch (n.t) {
      case 'n': return n.v;
      case 'v': {
        if (n.v === 't') { const o = new Float64Array(N); for (let i = 0; i < N; i++) o[i] = ctx.T[i] - ctx.T[0]; return o; }
        if (n.v === 'dt') return ctx.dt; if (n.v === 'pi') return Math.PI; if (n.v === 'g0') return G0;
        const k = Object.hasOwn(ctx.vars, n.v) ? ctx.vars[n.v] : null; if (!k || !Object.hasOwn(ctx.V, k)) throw new Error(`신호 "${n.v}" 가 없습니다`);
        ctx.used.add(k); return ctx.V[k];
      }
      case 'u': { const a = ev(n.a); return map1(a, n.o === '-' ? x => -x : n.o === '!' ? x => +!x : x => x); }
      case 'b': return mapN([ev(n.a), ev(n.b)], OPS[n.o]);
      case 'q': return mapN([ev(n.c), ev(n.a), ev(n.b)], (c, a, b) => (c ? a : b));
      case 'c': {
        const f = n.f.toLowerCase(), A = n.args.map(ev);
        if (f === 'deriv') { const x = vec(A[0]), o = new Float64Array(N); for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); o[i] = (x[b] - x[a]) / ((b - a) * ctx.dt); } return o; }
        if (f === 'integ') { const x = vec(A[0]), o = new Float64Array(N); let s = 0; for (let i = 1; i < N; i++) { const d = (x[i] + x[i - 1]) / 2 * ctx.dt; if (isFinite(d)) s += d; o[i] = s; } return o; }
        if (f === 'smooth') { const x = vec(A[0]), w = Math.max(1, Math.round((+A[1] || 1) / ctx.dt)), h = w >> 1, o = new Float64Array(N); let s = 0, c = 0;
          for (let i = 0; i < Math.min(N, h); i++) if (isFinite(x[i])) { s += x[i]; c++; }
          for (let i = 0; i < N; i++) { const add = i + h, rem = i - h - 1; if (add < N && isFinite(x[add])) { s += x[add]; c++; } if (rem >= 0 && isFinite(x[rem])) { s -= x[rem]; c--; } o[i] = c ? s / c : NaN; } return o; }
        if (f === 'lag') { const x = vec(A[0]), k = Math.round((+A[1] || 0) / ctx.dt), o = new Float64Array(N); for (let i = 0; i < N; i++) { const j = i - k; o[i] = j >= 0 && j < N ? x[j] : NaN; } return o; }
        if (f === 'unwrap') { const x = vec(A[0]), o = new Float64Array(N);
          let off = 0, prev = NaN;
          for (let i = 0; i < N; i++) { const v = x[i];
          if (isFinite(v) && isFinite(prev)) { const d = v - prev;
          if (d > 180) off -= 360;
          else if (d < -180) off += 360; } if (isFinite(v)) prev = v;
          o[i] = v + off; } return o; }
        const fn = Object.hasOwn(FX_EL, f) ? FX_EL[f] : null; if (!fn) throw new Error(`함수 "${n.f}" 는 없습니다`);
        return mapN(A, fn);
      }
    }
  };
  return ev(node);
}
function derivedAdd(key, v, label, unit, col) {
  const g = S.grid, arr = Float64Array.from(v);
  let n = 0; for (const x of arr) if (isFinite(x)) n++;
  g.v[key] = arr;
  S.sig[key] = { t: g.t, v: arr, kind: 'cont', label, unit: unit || '', labels: {}, n: g.N, mdt: g.dt, hz: g.hz, maxGap: g.dt, missT: 0, back: 0, dup: 0, col, tcol: '공통 시간축', file: '-', derived: true, valid: n };
}
/* 연료 소모 (v0.73): 표 자료 S.fuel 과 계산 신호 ff_kg (kg/h). 분석 때 이착륙을 찾은 뒤 한 번 더 부름 (비행 전체 구간의 대체 기준이 이착륙) */
function fuelDat() { return Object.assign(dataOf(), { ev: S.ev || null, sysName: sysModeName }); }
function fuelRefresh() {
  const g = S.grid; S.fuel = null; if (!g) return;
  if (S.sig.ff_kg && S.sig.ff_kg.derived) { delete S.sig.ff_kg; delete g.v.ff_kg; }
  if (!g.v.ff) return;
  const F = S.fuel = fuelOn(fuelDat());
  derivedAdd('ff_kg', fuelKghOn(g, F.rho15), '연료 유량 (질량)', 'kg/h', `연료 유량 × 밀도(ρ15 ${f(F.rho15, 1)} kg/m³, 연료 온도 보정)`);
}
/* 계산 채널 + 바람 채널을 S.sig·공통 시간축에 더함 (분석할 때마다, 수식을 바꿀 때마다) */
function computeDerived() {
  const g = S.grid; if (!g) return;
  for (const k of Object.keys(S.sig)) if (S.sig[k].derived) { delete S.sig[k]; delete g.v[k]; }
  const add = derivedAdd;
  windChannels(add);
  fuelRefresh();
  perfRefresh();
  TOOL.fxErr = {};
  for (const fm of S.cfg.formulas || []) {
    if (!fm || !fm.name || !fm.expr || fm.on === false) continue;
    try {
      const ctx = { N: g.N, T: g.t, dt: g.dt, V: g.v, vars: fxVars(), used: new Set() };
      let r = fxEval(fxParse(fm.expr), ctx);
      if (typeof r === 'number') { const o = new Float64Array(g.N); o.fill(r); r = o; }
      add('f:' + fm.name, r, fm.name, fm.unit, `계산: ${fm.expr}`);
    } catch (e) { TOOL.fxErr[fm.name] = e.message; }
  }
  if (TOOL.steady && !TOOL.steady.out.concat(TOOL.steady.crit.map(c => c.k)).every(k => S.sig[k])) TOOL.steady = null;
  if (TOOL.track && !(S.sig[TOOL.track.P.cmd] && S.sig[TOOL.track.P.act])) TOOL.track = null;
}

/* ==================== ④-1 바람 추정 채널 ==================== */
/* 국제표준대기 밀도비 isaSigma 는 perf.js (v0.75) */
function tasArray() {
  const V = S.grid.v, N = S.grid.N;
  if (V.tas) return { v: V.tas, src: '진대기속도 열' };
  const E = V.eas || V.cas; if (!E) return null;
  const H = V.alt_msl || V.alt_wgs, O = V.oat, o = new Float64Array(N);
  for (let i = 0; i < N; i++) { const s = isaSigma(H ? H[i] : 0, O ? O[i] : NaN); o[i] = E[i] / Math.sqrt(s); }
  return { v: o, src: `${V.eas ? 'EAS' : 'CAS(≈EAS)'} → TAS (표준대기${O ? '·외기온도' : ''})` };
}
/* 대지 항적 (°, 북=0 시계방향): 위경도 ±1초 차분 */
function trackArray() {
  const g = S.grid, V = g.v; if (!V.lat || !V.lon) return null;
  const N = g.N, h = Math.max(1, Math.round(1 / g.dt)), o = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - h), b = Math.min(N - 1, i + h);
    const dn = (V.lat[b] - V.lat[a]) * 111320, de = (V.lon[b] - V.lon[a]) * 111320 * Math.cos(V.lat[i] * D2R);
    o[i] = Math.hypot(dn, de) > 0.5 ? (Math.atan2(de, dn) * R2D + 360) % 360 : NaN;
  }
  return o;
}
function windChannels(add) {
  const g = S.grid, V = g.v, N = g.N;
  const tas = tasArray(); if (!tas) return;
  if (!V.tas) add('w:tas', tas.v, 'TAS (계산)', 'km/h', tas.src);
  if (!V.hdg || !V.gs || !V.lat || !V.lon) return;
  const trk = trackArray(), ws = new Float64Array(N), wd = new Float64Array(N), wn = new Float64Array(N), we = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const T = tas.v[i], G = V.gs[i], tk = trk[i], hd = V.hdg[i] + (V.aos && isFinite(V.aos[i]) ? V.aos[i] : 0);   // 옆미끄럼각이 있으면 대기 속도 방향 = 기수방위 + β (AC 25-7D 9.5.2.3.4)
    if (!(T > 60) || !isFinite(G) || !isFinite(hd) || !isFinite(tk)) { wn[i] = we[i] = NaN; continue; }
    wn[i] = (G * Math.cos(tk * D2R) - T * Math.cos(hd * D2R)); we[i] = (G * Math.sin(tk * D2R) - T * Math.sin(hd * D2R));
  }
  const sm = x => fxEval({ t: 'c', f: 'smooth', args: [{ t: 'v', v: '_x' }, { t: 'n', v: 5 }] }, { N, T: g.t, dt: g.dt, V: { _x: x }, vars: { _x: '_x' }, used: new Set() });
  const n2 = sm(wn), e2 = sm(we);
  for (let i = 0; i < N; i++) { ws[i] = Math.hypot(n2[i], e2[i]); wd[i] = isFinite(ws[i]) ? (Math.atan2(-e2[i], -n2[i]) * R2D + 360) % 360 : NaN; }
  add('w:trk', trk, '대지 항적', '°', '위경도 변화로 계산');
  add('w:ws', ws, '풍속 (추정)', 'km/h', V.aos ? 'GS·항적 − TAS·(기수방위 + 옆미끄럼각) (5초 평균)' : 'GS·항적 − TAS·기수방위 (5초 평균, 옆미끄럼각 열 없음)');
  add('w:wd', wd, '풍향 (추정, 불어오는 쪽)', '°', 'GS·항적 − TAS·기수방위');
}

/* ==================== ② 안정 구간 ==================== */
const STEADY_DEF = [['alt_msl', 15, '고도 ± m'], ['eas', 5, 'EAS ± km/h'], ['cas', 5, 'CAS ± km/h'], ['hdg', 3, '기수방위 ± °'], ['roll', 3, '롤각 ± °'], ['pitch', 2, '피치각 ± °'], ['vs', 1, '수직속도 ± m/s']];
/* 모든 조건 신호의 (최대−최소) ≤ 2×허용 이 minDur 초 이상 이어진 구간 (단조 덱으로 O(N)) */
function findSteady(crit, minDur, opts = {}) {
  const g = S.grid, N = g.N, ground = new Set([PH.taxi, PH.to_roll, PH.ld_roll]);
  const ok = i => !(opts.air && S.ev && ground.has(S.ev.ph[i])) && crit.every(c => isFinite(c.Y[i]));
  const modeArr = opts.sameMode && S.grid.v.mode ? S.grid.v.mode : null;
  const reach = new Int32Array(N).fill(-1);
  const dq = crit.map(() => ({ mx: [], mn: [], hx: 0, hn: 0 }));
  let r = 0;
  for (let l = 0; l < N; l++) {
    if (r < l) { r = l; dq.forEach(d => { d.mx.length = d.mn.length = 0; d.hx = d.hn = 0; }); }
    if (!ok(l)) continue;
    const sameMode = i => !modeArr || modeArr[i] === modeArr[l];
    while (r < N && ok(r) && sameMode(r)) {
      let fits = true;
      for (let c = 0; c < crit.length; c++) {
        const d = dq[c], y = crit[c].Y[r];
        const mx = Math.max(y, d.hx < d.mx.length ? crit[c].Y[d.mx[d.hx]] : -Infinity), mn = Math.min(y, d.hn < d.mn.length ? crit[c].Y[d.mn[d.hn]] : Infinity);
        if (mx - mn > 2 * crit[c].tol) { fits = false; break; }
      }
      if (!fits) break;
      for (let c = 0; c < crit.length; c++) {
        const d = dq[c], Y = crit[c].Y, y = Y[r];
        while (d.mx.length > d.hx && Y[d.mx[d.mx.length - 1]] <= y) d.mx.pop(); d.mx.push(r);
        while (d.mn.length > d.hn && Y[d.mn[d.mn.length - 1]] >= y) d.mn.pop(); d.mn.push(r);
      }
      r++;
    }
    reach[l] = r - 1;
    for (const d of dq) { if (d.hx < d.mx.length && d.mx[d.hx] === l) d.hx++; if (d.hn < d.mn.length && d.mn[d.hn] === l) d.hn++; }
  }
  const segs = [], need = Math.round(minDur / g.dt);
  for (let i = 0; i < N;) { if (reach[i] >= 0 && reach[i] - i >= need) { segs.push([i, reach[i]]); i = reach[i] + 1; } else i++; }
  return segs;
}
function segStats(key, a, b) {
  const Y = S.grid.v[key]; let n = 0, s = 0, s2 = 0, mn = Infinity, mx = -Infinity;
  for (let i = a; i <= b; i++) { const y = Y[i]; if (!isFinite(y)) continue; n++; s += y; s2 += y * y; if (y < mn) mn = y; if (y > mx) mx = y; }
  const m = n ? s / n : NaN; return { n, mean: m, sd: n ? Math.sqrt(Math.max(0, s2 / n - m * m)) : NaN, min: mn, max: mx };
}

/* ==================== ③ 명령 추종 ==================== */
const CMD_WORDS = /(^|[^a-z])(cmd|command|ref|sel|set|tgt|target|dmd|demand|des|desired)([^a-z]|$)|명령|지령|설정|목표/i;
function trackingAnalysis(P) {
  const g = S.grid, V = g.v, C = V[P.cmd], Y = V[P.act]; if (!C || !Y) return null;
  const N = g.N, ground = new Set([PH.taxi, PH.to_roll, PH.ld_roll]), band = Math.abs(+P.band) || 0;
  const err = new Float64Array(N);
  for (let i = 0; i < N; i++) { let e = Y[i] - C[i]; if (P.wrap) e = ((e + 180) % 360 + 360) % 360 - 180; err[i] = e; }
  const use = i => isFinite(err[i]) && !(P.air && S.ev && ground.has(S.ev.ph[i])) && (P.mode === '' || P.mode === undefined || !V.mode || V.mode[i] === +P.mode);
  const stat = (a, b) => { let n = 0, s = 0, s2 = 0, mx = 0, inb = 0;
    for (let i = a; i <= b; i++) { if (!use(i)) continue;
    const e = err[i];
    n++;
    s += e;
    s2 += e * e;
    if (Math.abs(e) > Math.abs(mx)) mx = e;
    if (Math.abs(e) <= band) inb++; } return { n, t: n * g.dt, mean: n ? s / n : NaN, rms: n ? Math.sqrt(s2 / n) : NaN, max: mx, inBand: n ? inb / n * 100 : NaN }; };
  const all = stat(0, N - 1);
  const byMode = S.modes ? S.modes.values.map(v => { const segs = S.modes.segs.filter(s => s.val === v); let agg = { n: 0, s: 0, s2: 0, mx: 0, inb: 0 };
    for (const sg of segs) for (let i = sg.s; i <= sg.e; i++) { if (!use(i)) continue; const e = err[i]; agg.n++; agg.s += e; agg.s2 += e * e; if (Math.abs(e) > Math.abs(agg.mx)) agg.mx = e; if (Math.abs(e) <= band) agg.inb++; }
    return { v, n: agg.n, t: agg.n * g.dt, mean: agg.n ? agg.s / agg.n : NaN, rms: agg.n ? Math.sqrt(agg.s2 / agg.n) : NaN, max: agg.mx, inBand: agg.n ? agg.inb / agg.n * 100 : NaN }; }).filter(x => x.n) : [];
  // 명령 계단: 명령이 거의 일정한 구간(≥ hold 초)들 사이의 변화가 stepMin 이상
  const stepMin = +P.stepMin > 0 ? +P.stepMin : Math.max(band * 4, 1e-9), hold = +P.hold > 0 ? +P.hold : 3, eps = stepMin * 0.02;
  const plats = []; let s0 = -1;
  for (let i = 0; i < N; i++) {
    const c = C[i];
    if (!isFinite(c)) { if (s0 >= 0 && (i - 1 - s0) * g.dt >= hold) plats.push([s0, i - 1]); s0 = -1; continue; }
    if (s0 < 0) { s0 = i; continue; }
    let dc = c - C[s0]; if (P.wrap) dc = ((dc + 180) % 360 + 360) % 360 - 180;
    if (Math.abs(dc) > eps) { if ((i - 1 - s0) * g.dt >= hold) plats.push([s0, i - 1]); s0 = i; }
  }
  if (s0 >= 0 && (N - 1 - s0) * g.dt >= hold) plats.push([s0, N - 1]);
  const steps = [];
  for (let k = 1; k < plats.length; k++) {
    const [a0, a1] = plats[k - 1], [b0, b1] = plats[k], from = C[a1], to = C[b0];
    let d = to - from; if (P.wrap) d = ((d + 180) % 360 + 360) % 360 - 180;
    if (Math.abs(d) < stepMin || (b0 - a1) * g.dt > 30) continue;
    let ts = a1; for (let q = 0; q < Math.round(1 / g.dt) && !isFinite(Y[ts]); q++) ts = a1 - q - 1 >= a0 ? a1 - q - 1 : ts;   // 계단 직전 실제값이 비었으면 조금 앞 값
    if (!isFinite(Y[ts])) continue;
    if ((P.air && S.ev && [PH.taxi, PH.to_roll, PH.ld_roll].includes(S.ev.ph[a1])) || (P.mode !== '' && P.mode !== undefined && V.mode && V.mode[b0] !== +P.mode)) continue;
    const y0 = Y[ts], sgn = Math.sign(d), rel = i => { let e = Y[i] - to; if (P.wrap) e = ((e + 180) % 360 + 360) % 360 - 180; return e; };
    const full = -rel(ts);              // 실제값 기준 목표까지 남은 양
    if (!isFinite(full) || Math.abs(full) < Math.abs(d) * 1e-3) continue;
    let t10 = NaN, t90 = NaN, peak = 0, settle = ts;
    const tolS = Math.max(band, Math.abs(d) * 0.05);
    for (let i = ts; i <= b1; i++) {
      const e = rel(i); if (!isFinite(e)) continue;
      const prog = full ? 1 + e / full : 1;          // (y − y0)/(목표 − y0)
      if (!isFinite(t10) && prog >= 0.1) t10 = g.t[i]; if (!isFinite(t90) && prog >= 0.9) t90 = g.t[i];
      if (e * sgn > peak) peak = e * sgn;
      if (Math.abs(e) > tolS) settle = i;
    }
    let ss = 0, sn = 0; for (let i = Math.round(b1 - (b1 - b0) * 0.2); i <= b1; i++) { const e = rel(i); if (isFinite(e)) { ss += e; sn++; } }
    steps.push({ t: g.t[a1], from, to, d, rise: t90 - t10, over: Math.abs(d) ? peak / Math.abs(d) * 100 : NaN, settle: settle === b1 ? NaN : (g.t[settle] - g.t[ts]), sse: sn ? ss / sn : NaN, mode: V.mode ? V.mode[ts] : NaN, y0 });
  }
  return { P, err, all, byMode, steps, band };
}

/* ==================== ④-2 표준 조건 보정 ==================== */
const CORR_DEF = { wT: '', wS: '', paS: 0, tS: '', slopeTO: 0, slopeLD: 0, nWindTO: 1.85, nWindLD: 2.0, nWtTO: 2.0, nWtLD: 1.0, nRhoTO: 1.0, nRhoLD: 1.0, windMan: '' };
function corrCfg() { return Object.assign({}, CORR_DEF, S.cfg.corr || {}); }
function eventWind(e) {           // v0.35: AC 25-7D 구간(이륙: 브레이크 해제 → 50 ft, 착륙: 50 ft → 시험 끝) 평균, 10 m 보정 (app.js acWind)
  if (typeof acWind !== 'function' || !S.grid) return null;
  const A = acWind(e); if (!A.head && !A.cross) return null;
  return { head: A.head ? A.head.mean : NaN, cross: A.cross ? A.cross.mean : NaN, gust: A.cross ? A.cross.gust : NaN, t0: A.ta, t1: A.tb, rwyHdg: A.hd,
    headSrc: A.headSrc, crossSrc: A.crossSrc, win: `${A.W.aName} → ${A.W.bName}` };
}
function correctEvent(e) {
  const c = corrCfg(), g = S.grid, V = g.v, P = e.type === 'to' ? e.pts.L : e.pts.D;
  const S0 = e.rollGS, Vg = P.gs / 3.6;            // m/s
  const w = eventWind(e), man = c.windMan === '' ? NaN : +c.windMan;
  const Vw = (isFinite(man) ? man : w && isFinite(w.head) ? w.head : 0) / 3.6;
  const to = e.type === 'to';
  const kWind = Vg > 1 ? Math.pow((Vg + Vw) / Vg, to ? +c.nWindTO : +c.nWindLD) : 1;
  const acc = Vg * Vg / (2 * S0), sl = (to ? +c.slopeTO : +c.slopeLD) / 100;
  const kSlope = to ? acc / (acc + G0 * sl) : acc / (acc - G0 * sl);
  const H = V.alt_msl || V.alt_wgs, ia = to ? e.R : e.D, ib = to ? e.L : (e.E || e.D);
  let hs = 0, os = 0, n = 0, no = 0; for (let i = ia; i <= ib; i++) { if (H && isFinite(H[i])) { hs += H[i]; n++; } if (V.oat && isFinite(V.oat[i])) { os += V.oat[i]; no++; } }
  const hT = n ? hs / n : 0, oT = no ? os / no : NaN, sigT = isaSigma(hT, oT), sigS = isaSigma(+c.paS || 0, c.tS === '' ? NaN : +c.tS);
  const kRho = Math.pow(sigT / sigS, to ? +c.nRhoTO : +c.nRhoLD);
  const W = typeof evWeight === 'function' ? evWeight(e) : { w: NaN }, wT = +c.wT > 0 ? +c.wT : W.w, wS = +c.wS, kWt = wT > 0 && wS > 0 ? Math.pow(wS / wT, to ? +c.nWtTO : +c.nWtLD) : 1;
  return { e, S0, Vg: P.gs, wind: w, Vw: Vw * 3.6, windSrc: isFinite(man) ? '직접 입력' : w && isFinite(w.head) ? `AC 25-7D 구간 평균 10 m (${w.win}, ${fmtT(w.t0)}~${fmtT(w.t1)})` : '없음(0)',
    kWind, kSlope, kRho, kWt, wT, wTsrc: +c.wT > 0 ? '직접 입력' : isFinite(W.w) ? '자료 (기준중량 + 연료 + 제빙액)' : '없음', hT, oT, sigT, sigS, Sc: S0 * kWind * kSlope * kRho * kWt };
}

/* ==================== ⑤ 이력 · 비교 ==================== */
/* 분석 기록에 넣는 이착륙 부근 신호 (이륙 시각/접지 시각 기준 −40~+40 초, 5 Hz) */
function eventTraces() {
  const g = S.grid, V = g.v, keys = ['gs', 'eas', 'radalt', 'alt_msl', 'pitch', 'vs'].filter(k => V[k]), out = { to: [], ld: [] };
  const grab = (i0) => { const st = Math.max(1, Math.round(0.2 / g.dt)), w = Math.round(40 / g.dt), o = { t: [] }; for (const k of keys) o[k] = [];
    for (let i = Math.max(0, i0 - w); i <= Math.min(g.N - 1, i0 + w); i += st) { o.t.push(+(g.t[i] - g.t[i0]).toFixed(2)); for (const k of keys) o[k].push(isFinite(V[k][i]) ? +V[k][i].toFixed(3) : null); } return o; };
  for (const e of S.ev.TO) out.to.push(Object.assign({ k: e.k }, grab(e.L)));
  for (const e of S.ev.LD) out.ld.push(Object.assign({ k: e.k }, grab(e.D)));
  return out;
}
function histEntryFromRecord(rec, name) {
  const R = rec.results || {};
  return { id: 'h' + Date.now() + Math.random().toString(36).slice(2, 6), name: name || (rec.files || []).filter(x => x.used !== false).map(x => x.name).join(', ').slice(0, 60) || '기록',
    created: rec.created, files: (rec.files || []).map(x => x.name), clockStart: R.takeoffs && R.takeoffs[0] && R.takeoffs[0].liftoff ? R.takeoffs[0].liftoff.clock : '',
    takeoffs: R.takeoffs || [], landings: R.landings || [], flights: R.flights || [], modes: R.modes || {}, quality: R.quality, corr: rec.corr || null, traces: rec.traces || null, steady: rec.steady || null, validation: rec.validation || null };
}
function histClean(h) {
  if (!h || typeof h !== 'object') return null;
  const arr = x => Array.isArray(x) ? x.filter(y => y && typeof y === 'object') : [];
  const q = h.quality && typeof h.quality === 'object' ? { warn: +h.quality.warn || 0, caution: +h.quality.caution || 0, items: +h.quality.items || 0 } : null;
  return { id: String(h.id || 'h' + Date.now() + Math.random()).slice(0, 40), name: String(h.name ?? '기록').slice(0, 100), created: h.created ? String(h.created).slice(0, 40) : '',
    files: arr(h.files).length ? [] : (Array.isArray(h.files) ? h.files.map(x => String(x)).slice(0, 50) : []), clockStart: String(h.clockStart ?? '').slice(0, 20),
    takeoffs: arr(h.takeoffs), landings: arr(h.landings), flights: arr(h.flights), modes: h.modes && typeof h.modes === 'object' ? h.modes : {}, quality: q,
    corr: arr(h.corr), traces: h.traces && typeof h.traces === 'object' ? { to: arr(h.traces.to), ld: arr(h.traces.ld) } : null, steady: Array.isArray(h.steady) ? h.steady : null, validation: valClean(h.validation) };
}
async function histLoad() { TOOL.hist = ((await idbGet('history')) || []).map(histClean).filter(Boolean); }
async function histSave() { await idbPut('history', TOOL.hist); }

/* ==================== 화면 ==================== */
const SUBS = [['calc', '계산 채널'], ['steady', '안정 구간 · 시험점'], ['track', '명령 추종 성능'], ['corr', '바람 · 표준 조건 보정'], ['fuel', '연료 소모'], ['perf', '비행 성능'], ['cmp', '비행 비교 · 추세'], ['valid', '검증 · 기존 방법 비교'], ['ux', '사용성 측정']];
function renderTool() {
  $('#toolSeg').innerHTML = SUBS.map(([k, n]) => `<button data-sub="${k}"${TOOL.sub === k ? ' class="on"' : ''}>${n}</button>`).join('');
  for (const [k] of SUBS) $('#tool-' + k).style.display = TOOL.sub === k ? '' : 'none';
  const need = !S.grid && TOOL.sub !== 'cmp' && TOOL.sub !== 'ux';
  $('#toolNeed').style.display = need ? '' : 'none';
  if (need) return;
  ({ calc: renderCalc, steady: renderSteady, track: renderTrackPerf, corr: renderCorr, fuel: renderFuel, perf: renderPerf, cmp: renderCmp, valid: renderValid, ux: renderUx })[TOOL.sub]();
}
const sigOpts = (sel, filter = () => true, none = '') => (none ? `<option value="">${none}</option>` : '') + Object.keys(S.sig).filter(filter).map(k => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(S.sig[k].label)}${S.sig[k].unit ? ` [${esc(S.sig[k].unit)}]` : ''}</option>`).join('');

/* ---- ① ---- */
const FX_EXAMPLES = [['지형 높이', 'm', 'alt_msl - radalt'], ['GS − EAS', 'km/h', 'gs - eas'], ['수직속도 (고도 미분)', 'm/s', 'smooth(deriv(alt_msl), 2)'], ['에너지 고도', 'm', 'alt_msl + (eas/3.6)^2 / (2*g0)'],
  ['선회율', '°/s', 'smooth(deriv(unwrap(hdg)), 2)'], ['비행경로각', '°', 'atand(deriv(alt_msl) / (gs/3.6))']];
function renderCalc() {
  const F = S.cfg.formulas || (S.cfg.formulas = []);
  const vars = fxVars();
  $('#tool-calc').innerHTML = `<div class="card"><h2>계산 채널 <span class="hint">수식으로 새 신호를 만들어 시간 그래프·X-Y·개요·통계에서 씁니다. 공통 시간축에서 계산하고, 기체 프로파일에 같이 저장됩니다.</span></h2>
    <table class="mt"><tr><th>사용</th><th>이름</th><th>단위</th><th style="width:45%">수식</th><th>결과</th><th></th></tr>
    ${F.map((fm, i) => { const s = S.sig['f:' + fm.name], er = TOOL.fxErr && TOOL.fxErr[fm.name];
      return `<tr><td><input type="checkbox" data-fon="${i}"${fm.on !== false ? ' checked' : ''}></td><td><input type="text" data-fname="${i}" value="${esc(fm.name)}" style="width:130px"></td>
      <td><input type="text" data-funit="${i}" value="${esc(fm.unit || '')}" style="width:60px"></td><td><input type="text" data-fexpr="${i}" value="${esc(fm.expr)}" style="width:100%;font-family:monospace"></td>
      <td>${er ? `<span style="color:var(--bad)">${esc(er)}</span>` : s ? (() => { const st = segStats('f:' + fm.name, 0, S.grid.N - 1); return `<span class="hint">${f(st.min, 3)} ~ ${f(st.max, 3)} · 평균 ${f(st.mean, 3)}</span>`; })() : ''}</td>
      <td><button class="lnk" data-fdel="${i}">✕</button></td></tr>`; }).join('')}</table>
    <div style="margin:8px 0;display:flex;gap:6px;flex-wrap:wrap"><button class="btn" id="fxApply">계산</button><button class="btn sub" id="fxAdd">＋ 새 채널</button>
      <span class="hint" style="align-self:center">예:</span>${FX_EXAMPLES.map(([n, u, x], i) => `<button class="btn sub" data-fex="${i}" title="${esc(x)}">${n}</button>`).join('')}</div>
    <table class="cur">${FX_HELP.map(([a, b]) => `<tr><th>${a}</th><td class="hint">${esc(b)}</td></tr>`).join('')}</table>
    <h3 style="margin:10px 0 4px;font-size:12px">쓸 수 있는 신호 (누르면 마지막 수식 칸에 넣음)</h3>
    <div class="chips">${Object.keys(S.sig).map(k => { const nm = /^[A-Za-z_가-힣][\w가-힣]*$/.test(k) ? k : k.startsWith('f:') ? k.slice(2) : `[${(unref(k.slice(2)) || {}).h || S.sig[k].label}]`; return `<button class="chip" data-fvar="${esc(nm)}" title="${esc(S.sig[k].label)}">${esc(nm)}</button>`; }).join(' ')}</div>
    ${Object.keys(vars).length ? '' : ''}</div>`;
}
/* ---- ② ---- */
function steadyCfg() {
  const c = S.cfg.steady || {};
  return { crit: c.crit || STEADY_DEF.filter(([k]) => S.sig[k]).slice(0, 4).map(([k, tol]) => ({ k, tol, on: ['alt_msl', 'eas', 'cas', 'hdg'].includes(k) })), minDur: c.minDur || 10, air: c.air !== false, sameMode: !!c.sameMode,
    out: c.out || ['alt_msl', 'eas', 'gs', 'aoa', 'aos', 'pitch', 'roll', 'nz', 'rpm', 'trq', 'thr', 'oat'].filter(k => S.sig[k]) };
}
function renderSteady() {
  const c = steadyCfg(), R = TOOL.steady;
  $('#tool-steady').innerHTML = `<div class="row"><div class="card" style="width:330px;flex:none"><h2>안정 구간 조건</h2>
    <p class="hint">고른 신호가 모두 ±허용 범위 안에서 정해진 시간 이상 유지된 구간을 찾습니다 (성능·트림 시험점).</p>
    <table class="cur">${c.crit.map((x, i) => `<tr><td><input type="checkbox" data-scon="${i}"${x.on ? ' checked' : ''}></td><td><select data-sck="${i}" style="width:150px">${sigOpts(x.k)}</select></td><td>± <input type="number" data-sctol="${i}" value="${esc(x.tol)}" step="0.1" style="width:60px"></td><td><button class="lnk" data-scdel="${i}">✕</button></td></tr>`).join('')}</table>
    <button class="lnk" id="scAdd">＋ 조건 추가</button>
    <label class="chk">최소 지속 시간 <input type="number" id="scMin" value="${esc(c.minDur)}" min="1" step="1" style="width:60px"> 초</label>
    <label class="chk"><input type="checkbox" id="scAir"${c.air ? ' checked' : ''}> 비행 중만 (지상활주 제외)</label>
    <label class="chk"><input type="checkbox" id="scMode"${c.sameMode ? ' checked' : ''}> 같은 조종방식 안에서만</label>
    <h2 style="margin-top:8px">평균 낼 신호</h2><div class="scroll" style="max-height:160px">${Object.keys(S.sig).map(k => `<label class="chk"><input type="checkbox" data-sout="${esc(k)}"${c.out.includes(k) ? ' checked' : ''}> ${esc(S.sig[k].label)}</label>`).join('')}</div>
    <button class="btn" id="scRun" style="margin-top:8px">찾기</button></div>
    <div class="fill"><div class="card"><h2>안정 구간 ${R ? `${R.segs.length}개` : ''} ${R && R.segs.length ? '<button class="btn sub" id="scMark" style="float:right">시험점으로 표시</button><button class="btn sub" id="scCopy" style="float:right;margin-right:6px">표 복사</button>' : ''}</h2>
      <div style="overflow:auto">${R ? steadyTable(R) : '<span class="muted">조건을 정하고 "찾기"를 누르세요.</span>'}</div></div>
      <div class="card"><div id="scPlot" class="plot" style="height:430px"></div></div></div></div>`;
  if (R) drawSteadyPlot(R);
}
function steadyTable(R) {
  if (!R.segs.length) return '<span class="muted">조건을 만족하는 구간이 없습니다. 허용 범위를 넓히거나 최소 시간을 줄여 보세요.</span>';
  return `<table id="scTable"><tr><th>#</th><th>시작</th><th>끝</th><th class="num">길이 (s)</th><th>조종방식</th>${R.out.map(k => `<th class="num">${esc(S.sig[k].label)}${S.sig[k].unit ? ` [${esc(S.sig[k].unit)}]` : ''}<br><span class="hint">평균 ± 표준편차</span></th>`).join('')}</tr>
    ${R.rows.map((r, i) => `<tr class="click" data-sct="${i}"><td>${i + 1}</td><td>${fmtT(r.t0)}</td><td>${fmtT(r.t1)}</td><td class="num">${f(r.dur, 1)}</td><td>${esc(r.mode)}</td>${r.st.map(s => `<td class="num">${f(s.mean, 2)} <span class="hint">± ${f(s.sd, 2)}</span></td>`).join('')}</tr>`).join('')}</table>`;
}
function runSteady() {
  const c = steadyCfg(), g = S.grid;
  const crit = c.crit.filter(x => x.on && S.grid.v[x.k]).map(x => ({ Y: g.v[x.k], tol: +x.tol }));
  if (!crit.length) { msg('조건 신호를 하나 이상 고르세요.', 'err'); return; }
  const segs = findSteady(crit, +c.minDur, { air: c.air, sameMode: c.sameMode });
  const out = c.out.filter(k => g.v[k]);
  TOOL.steady = { segs, out, crit: c.crit.filter(x => x.on), rows: segs.map(([a, b]) => ({ a, b, t0: g.t[a], t1: g.t[b], dur: (b - a) * g.dt, mode: g.v.mode ? modeName(g.v.mode[a]) : '-', st: out.map(k => segStats(k, a, b)) })) };
  msg(`안정 구간 ${segs.length}개를 찾았습니다.`, 'ok');
}
function drawSteadyPlot(R) {
  const g = S.grid, keys = R.crit.map(x => x.k).filter(k => g.v[k]).slice(0, 3), idx = stepIdx(0, g.N - 1, 8000);
  const data = keys.map((k, j) => ({ type: 'scatter', mode: 'lines', name: S.sig[k].label, x: idx.map(i => tx(g.t[i])), y: idx.map(i => g.v[k][i]), yaxis: j ? 'y' + (j + 1) : 'y', line: { width: 2, color: seriesPal()[j % 8] } }));
  const shapes = R.rows.map(r => ({ type: 'rect', xref: 'x', yref: 'paper', x0: tx(r.t0), x1: tx(r.t1), y0: 0, y1: 1, fillcolor: 'rgba(52,199,89,0.18)', line: { width: 0 } }));
  const ann = R.rows.map((r, i) => ({ xref: 'x', yref: 'paper', x: tx((r.t0 + r.t1) / 2), y: 1, yanchor: 'bottom', showarrow: false, text: String(i + 1), font: { size: 10, color: '#248a3d' } }));
  const lay = { margin: { l: 70, r: 70, t: 24, b: 50 }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 }, shapes, annotations: ann, xaxis: timeAxis([g.t[0], g.t[g.N - 1]]),
    yaxis: { title: { text: keys[0] ? S.sig[keys[0]].label : '' } } };
  if (keys[1]) lay.yaxis2 = { overlaying: 'y', side: 'right', title: { text: S.sig[keys[1]].label } };
  if (keys[2]) { lay.yaxis3 = { overlaying: 'y', side: 'right', anchor: 'free', position: 1, showticklabels: false }; }
  drawPlot($('#scPlot'), data, lay);
}
/* ---- ③ ---- */
function trackPairs() {
  if (S.cfg.trackPairs && S.cfg.trackPairs.length) return S.cfg.trackPairs;
  // 명령 열 자동 짝: 이름에 cmd/ref/sel/명령 이 있는 추가 신호 ↔ 같은 물리량 신호
  const out = [];
  for (const k of Object.keys(S.sig)) {
    if (!k.startsWith('x:')) continue;
    const h = (unref(k.slice(2)) || {}).h || ''; if (!CMD_WORDS.test(h)) continue;
    const H = headerInfo(h.replace(CMD_WORDS, ' '));
    let best = null, bs = 4;
    for (const P of PARAMS) { if (!S.sig[P.key]) continue; const r = scoreColumn(P, H, null); if (r.sc > bs) { bs = r.sc; best = P.key; } }
    if (best) out.push({ cmd: k, act: best, band: best === 'alt_msl' ? 15 : best === 'hdg' ? 3 : best === 'eas' || best === 'cas' ? 5 : 1, wrap: best === 'hdg', air: true, mode: '' });
  }
  return out;
}
function renderTrackPerf() {
  const P = trackPairs(), R = TOOL.track, modes = S.modes ? S.modes.values : [];
  const cand = S.files.flatMap((F, fi) => isRep(F) ? F.headers.filter(h => CMD_WORDS.test(h) && !S.sig['x:' + ref(fi, h)] && !Object.values(S.map).includes(ref(fi, h))) : []);
  $('#tool-track').innerHTML = `<div class="card"><h2>명령 추종 성능 <span class="hint">명령(지령)값과 실제값의 오차(평균·RMS·최대·허용범위 안 비율)를 조종방식별로, 명령 계단마다 응답(상승시간 10→90%, 오버슈트, 정착시간, 정상상태 오차)을 계산합니다.</span></h2>
    <table class="cur"><tr><th>명령</th><th>실제</th><th>허용 ±</th><th>계단 최소</th><th>각도(360° 감기)</th><th>비행 중만</th><th>조종방식</th><th></th></tr>
    ${P.map((x, i) => `<tr><td><select data-tpc="${i}" style="width:170px">${sigOpts(x.cmd)}</select></td><td><select data-tpa="${i}" style="width:170px">${sigOpts(x.act)}</select></td>
      <td><input type="number" data-tpb="${i}" value="${esc(x.band)}" step="0.1" style="width:60px"></td><td><input type="number" data-tps="${i}" value="${esc(x.stepMin || '')}" placeholder="자동" step="0.1" style="width:60px"></td>
      <td><input type="checkbox" data-tpw="${i}"${x.wrap ? ' checked' : ''}></td><td><input type="checkbox" data-tpair="${i}"${x.air !== false ? ' checked' : ''}></td>
      <td><select data-tpm="${i}"><option value="">모두</option>${modes.map(v => `<option value="${v}"${String(x.mode) === String(v) ? ' selected' : ''}>${esc(modeName(v))}</option>`).join('')}</select></td>
      <td><button class="btn sub" data-tprun="${i}">계산</button> <button class="lnk" data-tpdel="${i}">✕</button></td></tr>`).join('')}</table>
    <button class="lnk" id="tpAdd">＋ 짝 추가</button>
    ${cand.length ? `<p class="hint">불러오지 않은 명령 열 후보: ${esc(cand.slice(0, 20).join(', '))}. 자료 탭 "추가 신호"에서 체크하고 다시 분석하세요.</p>` : ''}
    ${!P.length && !cand.length ? '<p class="hint">명령 신호(이름에 CMD·REF·SEL·명령 등)가 없습니다. 자료 탭 추가 신호에서 명령 열을 체크하거나, 계산 채널로 만든 뒤 짝을 추가하세요.</p>' : ''}</div>
    ${R ? trackResultHtml(R) : ''}`;
  if (R) drawTrackPlot(R);
}
function trackResultHtml(R) {
  const P = R.P, u = S.sig[P.act].unit || '', row = (nm, s) => `<tr><td>${esc(nm)}</td><td class="num">${f(s.t, 1)}</td><td class="num">${f(s.mean, 3)}</td><td class="num">${f(s.rms, 3)}</td><td class="num">${f(s.max, 3)}</td><td class="num">${f(s.inBand, 1)}</td></tr>`;
  return `<div class="card"><h2>${esc(S.sig[P.act].label)} ← ${esc(S.sig[P.cmd].label)} <button class="btn sub" id="tpCopy" style="float:right">표 복사</button></h2>
    <div class="row"><div class="fill"><h3 style="font-size:12px">오차 = 실제 − 명령 [${esc(u)}]</h3><table id="tpStat"><tr><th>구간</th><th class="num">시간 (s)</th><th class="num">평균</th><th class="num">RMS</th><th class="num">최대</th><th class="num">±${R.band} 안 (%)</th></tr>
      ${row('전체', R.all)}${R.byMode.map(s => row(modeName(s.v), s)).join('')}</table></div>
    <div class="fill"><h3 style="font-size:12px">명령 계단 응답 ${R.steps.length}개</h3>${R.steps.length ? `<table id="tpSteps"><tr><th>시각</th><th>명령 변화</th><th class="num">상승시간 (s)</th><th class="num">오버슈트 (%)</th><th class="num">정착시간 (s)</th><th class="num">정상상태 오차</th><th>조종방식</th></tr>
      ${R.steps.map(s => `<tr class="click" data-tpst="${s.t}"><td>${fmtT(s.t)}</td><td>${f(s.from, 1)} → ${f(s.to, 1)}</td><td class="num">${f(s.rise, 2)}</td><td class="num">${f(s.over, 1)}</td><td class="num">${isFinite(s.settle) ? f(s.settle, 1) : '정착 안 함'}</td><td class="num">${f(s.sse, 3)}</td><td>${S.modes ? esc(modeName(s.mode)) : '-'}</td></tr>`).join('')}</table>` : '<span class="hint">계단이 없습니다 (계단 최소값을 줄여 보세요).</span>'}
    <p class="hint">상승시간: 계단 크기의 10%→90% 도달. 오버슈트: 목표를 넘은 최대량 / 계단 크기. 정착시간: 마지막으로 ±max(허용, 계단의 5%) 를 벗어난 때까지. 정상상태 오차: 다음 계단 전 마지막 20% 평균.</p></div></div>
    <div id="tpPlot" class="plot" style="height:420px"></div></div>`;
}
function drawTrackPlot(R, range) {
  const g = S.grid, P = R.P, idx = range ? stepIdx(lowerBound(g.t, range[0]), Math.min(g.N - 1, lowerBound(g.t, range[1])), 8000) : stepIdx(0, g.N - 1, 8000);
  const data = [{ type: 'scatter', mode: 'lines', name: S.sig[P.cmd].label + ' (명령)', x: idx.map(i => tx(g.t[i])), y: idx.map(i => g.v[P.cmd][i]), line: { width: 2, dash: 'dash', color: seriesPal()[7] } },
    { type: 'scatter', mode: 'lines', name: S.sig[P.act].label + ' (실제)', x: idx.map(i => tx(g.t[i])), y: idx.map(i => g.v[P.act][i]), line: { width: 2, color: seriesPal()[0] } },
    { type: 'scatter', mode: 'lines', name: '오차', x: idx.map(i => tx(g.t[i])), y: idx.map(i => R.err[i]), yaxis: 'y2', line: { width: 1, color: '#ff375f' } }];
  const shapes = R.steps.map(s => ({ type: 'line', xref: 'x', yref: 'paper', x0: tx(s.t), x1: tx(s.t), y0: 0, y1: 1, line: { color: '#8e8e93', width: 1, dash: 'dot' } }));
  drawPlot($('#tpPlot'), data, { margin: { l: 70, r: 70, t: 20, b: 50 }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.2 }, shapes,
    xaxis: timeAxis(range || [g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: S.sig[P.act].label + (S.sig[P.act].unit ? ` [${S.sig[P.act].unit}]` : '') }, domain: [0.32, 1] },
    yaxis2: { title: { text: '오차' }, domain: [0, 0.26], anchor: 'x', zeroline: true } });
}
/* ---- ④ ---- */
/* ---- 연료 소모 (v0.73) ---- */
const FUEL_BASIS = { mode: '첫 이륙에 이어진 자동이륙 구간 시작 ~ 마지막 착륙에 이어진 자동착륙 구간 끝 (이착륙 탭과 같은 방식)', mixed: '자동이륙 · 자동착륙 중 한쪽만 이착륙에 이어져 있어, 다른 쪽은 이륙 활주 시작 · 착륙 정지', event: '이착륙에 이어진 자동이륙 · 자동착륙을 못 찾아 첫 이륙 활주 시작 ~ 마지막 착륙 정지', modeAll: '이착륙 사건이 없어 기록 전체의 첫 자동이륙 ~ 마지막 자동착륙', none: '자동이륙 · 자동착륙도 이착륙도 못 찾아 비행 전체 줄 없음' };
function fuelHtml(F, id = 'fuelTbl') {
  const pct = x => isFinite(x) ? `${x > 0 ? '+' : ''}${f(x, 1)} %` : '-', w = F.window;
  const lo = 100 * (FUEL_RHO_SPEC[0] / F.rho15 - 1), hi = 100 * (FUEL_RHO_SPEC[1] / F.rho15 - 1);
  const head = `<div class="hint" style="margin:0 0 6px">15 °C 밀도 <b>${f(F.rho15, 1)} kg/m³</b> (${F.rhoSrc === 'gauge' ? '연료량 감소로 구한 값' : '설정 값'})` +
    ` · JP-8 규격 범위 ${FUEL_RHO_SPEC[0]} ~ ${FUEL_RHO_SPEC[1]} 끝값이면 소모량 ${pct(lo)} ~ ${pct(hi)}` +
    `${isFinite(F.rho15Gauge) ? ` · 연료량 감소로 구한 15 °C 밀도 ${f(F.rho15Gauge, 1)} kg/m³ (게이지 정확도에 따름, 참고)` : ''}` +
    ` · 연료 온도 ${F.tempSig ? '열로 보정' : '열이 없어 15 °C 로 봄'}${F.gaugeSig ? '' : ' · 연료량 열이 없어 감소분 비교 없음'}<br>` +
    `비행 전체: ${FUEL_BASIS[w.how]}${isFinite(w.t0) ? ` (${fmtT(w.t0)} ~ ${fmtT(w.t1)})` : ''}. 체계모드가 여러 번이면 합쳐서 평균 = 소모량 합 ÷ 유량 자료 시간 합.</div>`;
  const tr = x => `<tr${x.kind === 'flight' ? ' style="font-weight:600"' : ''}><td>${x.kind === 'mode' ? `<span class="sw" style="background:${sysColor(x.v)}"></span>` : ''}${esc(x.name)}</td>` +
    `<td class="num">${hms(x.t, 0)}</td><td class="num">${isFinite(x.cover) ? f(100 * x.cover, 1) + ' %' : '-'}</td><td class="num">${f(x.lph, 1)}</td>` +
    `<td class="num">${f(x.T, 1)}</td><td class="num">${f(x.rho, 1)}</td><td class="num"><b>${f(x.kgh, 1)}</b></td><td class="num">${f(x.kg, 2)}</td>` +
    `<td class="num">${f(x.gauge, 2)}</td><td class="num">${f(x.diff, 2)}</td><td class="num">${pct(x.diffPct)}</td></tr>`;
  return head + `<table id="${id}"><tr><th>구간</th><th class="num">시간</th><th class="num" title="유량 값이 있는 시간 비율">유량 자료</th><th class="num">평균 L/h</th>` +
    `<th class="num">평균 연료 온도 °C</th><th class="num">밀도 kg/m³</th><th class="num">평균 kg/h</th><th class="num">유량계 소모 kg</th>` +
    `<th class="num" title="구간 시작 · 끝의 좌+우(+중앙) 연료량 차 (앞뒤 중앙값)">연료량 감소 kg</th><th class="num">차이 kg (감소 − 유량계)</th><th class="num">차이 %</th></tr>` +
    F.rows.map(tr).join('') + '</table>';
}
function renderFuel() {
  const F = S.fuel, el = $('#tool-fuel');
  el.innerHTML = `<div class="card"><h2>연료 소모 <span class="hint">엔진 연료 유량(L/h)을 연료 온도로 밀도 보정한 kg/h · 비행 전체와 체계모드별 평균 · 동체 연료량 감소와 비교</span>` +
    (F ? ' <button class="btn sub" id="fuelCopy">표 복사</button>' : '') + '</h2>' +
    (F ? fuelHtml(F) + '<div class="hint">kg/h 는 시간 그래프 신호 "연료 유량 (질량)" 으로도 볼 수 있습니다. 15 °C 밀도 · 비행 전체 기준은 1번 탭 분석 설정 "연료 소모 (JP-8)" 에서 바꿉니다.</div>'
      : '<div class="hint">연료 유량 열이 없습니다. 1번 탭 열 지정에서 "연료 유량" 항목(L/h)을 고르고 다시 분석하세요. 연료 온도 · 연료량 좌/우 열이 있으면 밀도 보정과 감소분 비교도 합니다.</div>') + '</div>';
  const b = $('#fuelCopy'); if (b) b.onclick = () => copyTables(['#fuelTbl']);
}
/* 비행 성능 (v0.75): 계산은 perf.js perfOn — 여기는 S.perf 와 계산 신호 p:isaDev · p:densAlt · p:sigma (외기온도 열이 있을 때) */
function perfRefresh() {
  const g = S.grid; S.perf = null; if (!g) return;
  for (const k of ['p:isaDev', 'p:densAlt', 'p:sigma']) if (S.sig[k] && S.sig[k].derived) { delete S.sig[k]; delete g.v[k]; }
  S.perf = perfOn(dataOf()); if (!S.perf || !S.perf.A.oat) return;
  const A = S.perf.A;
  derivedAdd('p:isaDev', A.isaDev, '표준대기 온도 차', '°C', '외기온도 − 표준대기 온도 (기압고도로 봄)');
  derivedAdd('p:densAlt', A.densAlt, '밀도고도', 'm', '기압고도 · 외기온도 → 표준대기에서 같은 밀도인 고도');
  derivedAdd('p:sigma', A.sigma, '밀도비 σ', '', '기압비 δ ÷ 온도비 θ');
}
const PERF_INPUTS = [['cruVs', '순항 |상승률| ≤', 'm/s'], ['cruDv', 'TAS 폭 ≤', 'km/h'], ['cruDh', '고도 폭 ≤', 'm'], ['cruMin', '최소', 's'],
  ['clbMin', '상승 · 하강 |상승률| >', 'm/s'], ['clbDur', '최소', 's'], ['clbBin', '고도 칸', 'm'], ['perfWref', '기준 중량', 'kg (0 = 환산 안 함)'], ['engBin', '엔진 스로틀 묶음 폭', '']];
function perfTbl(id, head, rows) {
  return `<div style="overflow:auto"><table id="${id}"><tr>${head.map(h => `<th${h[1] ? ' class="num"' : ''}>${h[0]}</th>`).join('')}</tr>` +
    rows.map(r => `<tr>${r.map((x, i) => `<td${head[i][1] ? ' class="num"' : ''}>${x}</td>`).join('')}</tr>`).join('') + '</table></div>';
}
function renderPerf() {
  const P = S.perf, el = $('#tool-perf'), c = S.cfg, N = '<span class="muted">없음</span>';
  const inp = ([k, lab, u]) => `<label class="chk">${lab} <input type="number" data-perf="${k}" value="${esc(c[k])}" step="any" style="width:64px"> <span class="hint">${u}</span></label>`;
  if (!P) { el.innerHTML = '<div class="card"><h2>비행 성능</h2><div class="hint">해발/기압 고도 열이 없습니다. 1번 탭 열 지정에서 고도를 고르고 다시 분석하세요.</div></div>'; return; }
  const a = P.atm, C = P.cruise, K = P.climb, F = K.fit, hm = t => fmtT(t);
  const atm = a.oat ? `외기온도 열 있음 · 공중 표준대기 온도 차 평균 <b>${f(a.isaDevMean, 1)} °C</b> (${f(a.isaDevMin, 1)} ~ ${f(a.isaDevMax, 1)}) · 최고 밀도고도 <b>${f(a.densAltMax, 0)} m</b>. 시간 그래프 신호 "표준대기 온도 차" · "밀도고도" · "밀도비 σ" 로도 볼 수 있습니다.`
    : '외기온도 열이 없어 표준대기 온도로 봅니다 (온도 차 · 밀도고도 신호 없음, 상승률 표준일 환산 없음).';
  el.innerHTML = `<div class="card"><h2>비행 성능 <span class="hint">대기 상태 · 순항 · 상승 · 하강 · 엔진 추세 (고도 = 기압고도로 봄, 판정 기준서 10l)</span> <button class="btn sub" id="perfCopy">표 복사</button></h2>
    <div class="hint">${atm}<br>TAS: ${esc(P.tasSrc || '없음 (TAS · EAS · CAS 열 필요)')} · 상승률: ${esc(P.rocSrc || '없음')}</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px">${PERF_INPUTS.map(inp).join('')}</div></div>
    <div class="card"><h2>순항 성능 · 항속 <span class="hint">안정 순항 구간마다 · 비항속거리 = 속도 ÷ 연료 kg/h · 항속 = 구간 끝 남은 연료 ÷ kg/h (예비 연료 안 뺌)</span></h2>
      ${C.segs.length ? perfTbl('perfCru', [['구간'], ['시간 s', 1], ['기압고도 m', 1], ['밀도고도 m', 1], ['ISA 차 °C', 1], ['TAS km/h', 1], ['GS km/h', 1], ['연료 kg/h', 1], ['<b>비항속 공기 km/kg</b>', 1], ['비항속 땅 km/kg', 1], ['남은 연료 kg', 1], ['항속 시간 h', 1], ['항속 거리 km', 1], ['중량 kg', 1], ['스로틀', 1], ['회전수', 1], ['토크', 1]],
        C.segs.map(x => [`${hm(x.t0)} ~ ${hm(x.t1)}${x === C.best ? ' <b>(최대 비항속)</b>' : ''}`, f(x.dur, 0), f(x.hp, 0), f(x.densAlt, 0), f(x.isaDev, 1), f(x.tas, 1), f(x.gs, 1), f(x.kgh, 1), `<b>${f(x.srAir, 3)}</b>`, f(x.srGnd, 3), f(x.fuel, 1), f(x.endur, 2), f(x.range, 0), f(x.w, 0), f(x.thr, 1), f(x.rpm, 0), f(x.trq, 1)]))
        + '<div id="perfCruPlot" class="plot" style="height:300px"></div>' : `<div class="hint">${N} — 공중에서 |상승률| · TAS 폭 · 고도 폭 조건이 최소 시간 넘게 이어진 구간이 없습니다.</div>`}</div>
    <div class="card"><h2>상승 성능 <span class="hint">상승 구간을 기압고도 칸으로 나눠 평균 · 표준일 = 테이프라인 × T표준/T시험 · 직선 맞춤으로 실용(0.508 m/s) · 절대(0) 상승한도</span></h2>
      ${K.bins.length ? perfTbl('perfClb', [['고도 칸 m'], ['시간 s', 1], ['평균 고도 m', 1], ['상승률 (테이프라인) m/s', 1], ['<b>표준일 m/s</b>', 1], ['중량 환산 m/s', 1], ['TAS km/h', 1], ['ISA 차 °C', 1], ['중량 kg', 1]],
        K.bins.map(b => [`${f(b.lo, 0)} ~ ${f(b.hi, 0)}`, f(b.sec, 0), f(b.h, 0), f(b.rocTape, 2), `<b>${f(b.rocStd, 2)}</b>`, f(b.rocW, 2), f(b.tas, 1), f(b.isaDev, 1), f(b.w, 0)]))
        + `<div class="hint" style="margin:6px 0">${F ? `상승률 = ${f(F.c0, 3)} ${F.c1 < 0 ? '−' : '+'} ${f(Math.abs(F.c1) * 1000, 3)} × 고도(km)${F.weighted ? ' (중량 환산 값으로)' : ''} → 실용 상승한도 <b>${f(F.service, 0)} m</b> · 절대 상승한도 <b>${f(F.absolute, 0)} m</b>${F.extrap ? ` <span class="warn">자료 고도(${f(F.hTop, 0)} m) 위로 외삽 — 참고값</span>` : ''}` : '고도 칸이 3개 넘어야 상승한도를 맞춥니다.'}
          · 상승 구간 ${K.segs.length}개 (${K.segs.map(s => `${hm(s.t0)} ${f(s.h0, 0)} → ${f(s.h1, 0)} m`).join(', ')})</div><div id="perfClbPlot" class="plot" style="height:340px"></div>`
        : `<div class="hint">${N} — 상승률이 기준 넘게 최소 시간 이어진 구간이 없습니다.</div>`}</div>
    <div class="card"><h2>하강 성능</h2>${K.descent.length ? perfTbl('perfDsc', [['구간'], ['시간 s', 1], ['고도 m', 1], ['강하율 m/s', 1], ['TAS km/h', 1], ['활공비 (TAS ÷ 강하율)', 1], ['스로틀', 1], ['회전수', 1]],
        K.descent.map(x => [`${hm(x.t0)} ~ ${hm(x.t1)}`, f(x.dur, 0), `${f(x.h0, 0)} → ${f(x.h1, 0)}`, f(x.rate, 2), f(x.tas, 1), f(x.glide, 1), f(x.thr, 1), f(x.rpm, 0)])) : `<div class="hint">${N}</div>`}</div>
    <div class="card"><h2>엔진 출력 추세 <span class="hint">공중 · 스로틀이 고정된 칸만 스로틀 값으로 묶음 · 보정 회전수 = N/√θ · 보정 토크 = Q/δ — 비행 비교로 같은 스로틀의 보정 값이 줄면 엔진 변화 의심</span></h2>
      ${P.engine.length ? perfTbl('perfEng', [['스로틀', 1], ['시간 s', 1], ['평균 기압고도 m', 1], ['ISA 차 °C', 1], ['회전수', 1], ['<b>보정 회전수</b>', 1], ['토크', 1], ['<b>보정 토크</b>', 1]],
        P.engine.map(x => [f(x.thr, 1), f(x.sec, 0), f(x.hp, 0), f(x.isaDev, 1), f(x.rpm, 0), `<b>${f(x.rpmC, 0)}</b>`, f(x.trq, 1), `<b>${f(x.trqC, 1)}</b>`]))
        + '<div class="row"><div class="fill"><div id="perfEngRpm" class="plot" style="height:280px"></div></div><div class="fill"><div id="perfEngTrq" class="plot" style="height:280px"></div></div></div>'
        : `<div class="hint">${N} — 스로틀 열과 회전수 · 토크 열이 있어야 합니다.</div>`}</div>`;
  $('#perfCopy').onclick = () => copyTables(['#perfCru', '#perfClb', '#perfDsc', '#perfEng'].filter(x => $(x)));
  drawPerfPlots();
}
function drawPerfPlots() {
  const P = S.perf, K = P.climb, F = K.fit, col = seriesPal(), L = (x, y) => ({ margin: { l: 60, r: 20, t: 10, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 }, xaxis: { title: { text: x } }, yaxis: { title: { text: y } } });
  if ($('#perfCruPlot')) drawPlot($('#perfCruPlot'), [{ type: 'scatter', mode: 'markers', name: '순항 구간', x: P.cruise.segs.map(s => s.tas), y: P.cruise.segs.map(s => s.srAir), text: P.cruise.segs.map(s => `${fmtT(s.t0)} · ${f(s.hp, 0)} m`), marker: { size: 10, color: col[0] } }],
    L('TAS (km/h)', '비항속거리 (km/kg)'));
  if ($('#perfClbPlot')) {
    const tr = [{ type: 'scatter', mode: 'markers', name: '고도 칸 표준일', x: K.bins.map(b => b.rocStd), y: K.bins.map(b => b.h), marker: { size: 9, color: col[0] } },
      { type: 'scatter', mode: 'markers', name: '테이프라인', x: K.bins.map(b => b.rocTape), y: K.bins.map(b => b.h), marker: { size: 7, color: col[2], symbol: 'diamond-open' } }];
    if (F) { const top = isFinite(F.absolute) ? F.absolute : F.hTop; tr.push({ type: 'scatter', mode: 'lines', name: '직선 맞춤', x: [F.c0, F.c0 + F.c1 * top], y: [0, top], line: { color: col[1], width: 2, dash: 'dot' } });
      if (isFinite(F.service)) tr.push({ type: 'scatter', mode: 'markers+text', name: '실용 상승한도', x: [PERF_SERVICE_ROC], y: [F.service], text: [`${f(F.service, 0)} m`], textposition: 'middle right', marker: { size: 10, color: col[3], symbol: 'x' } }); }
    drawPlot($('#perfClbPlot'), tr, L('상승률 (m/s)', '기압고도 (m)'));
  }
  if ($('#perfEngRpm')) {
    const E = P.engine, x = E.map(e => e.thr);
    drawPlot($('#perfEngRpm'), [{ type: 'scatter', mode: 'lines+markers', name: '보정 회전수', x, y: E.map(e => e.rpmC), line: { color: col[0], width: 2 } }, { type: 'scatter', mode: 'markers', name: '회전수', x, y: E.map(e => e.rpm), marker: { color: col[2], symbol: 'circle-open', size: 8 } }], L('스로틀', '회전수'));
    drawPlot($('#perfEngTrq'), [{ type: 'scatter', mode: 'lines+markers', name: '보정 토크', x, y: E.map(e => e.trqC), line: { color: col[0], width: 2 } }, { type: 'scatter', mode: 'markers', name: '토크', x, y: E.map(e => e.trq), marker: { color: col[2], symbol: 'circle-open', size: 8 } }], L('스로틀', '토크'));
  }
}
function renderCorr() {
  const c = corrCfg(), V = S.grid.v, tas = V.tas ? 'TAS 열' : V['w:tas'] ? S.sig['w:tas'].col : null;
  const evs = [...S.ev.TO, ...S.ev.LD].sort((a, b) => (a.pts.L || a.pts.D).t - (b.pts.L || b.pts.D).t);
  TOOL.corr = evs.map(correctEvent);
  const inp = (k, lab, unit, step = 'any', w = 70) => `<label class="chk">${lab} <input type="number" data-corr="${k}" value="${esc(c[k])}" step="${step}" style="width:${w}px"> <span class="hint">${unit}</span></label>`;
  $('#tool-corr').innerHTML = `<div class="row"><div class="card cfg" style="width:330px;flex:none"><h2>보정 조건</h2>
    <fieldset><legend>바람</legend><div class="hint">기본: <b>AC 25-7D 9.5.2.3 구간 평균</b>(이륙: 브레이크 해제 → 50 ft, 착륙: 50 ft → 시험 끝), 10 m 높이 보정. 정풍·옆바람 = 풍속·풍향 열 → 기체 계산 바람 → TAS − GS(정풍만) 순서로 쓸 수 있는 것${tas ? ` (TAS: ${esc(tas)})` : ' (대기속도 열이 없어 기체 계산 불가)'}. 이착륙 탭 바람 그래프와 같은 값.</div>
      ${inp('windMan', '정풍 직접 입력 (+정풍)', 'km/h, 비우면 추정값')}</fieldset>
    <fieldset><legend>중량</legend>${inp('wT', '시험 중량 (비우면 자료: 기준중량 + 연료 + 제빙액)', 'kg')}${inp('wS', '환산(표준) 중량', 'kg')}</fieldset>
    <fieldset><legend>기준 대기</legend>${inp('paS', '기준 기압고도', 'm')}${inp('tS', '기준 기온', '°C, 비우면 표준대기')}<div class="hint">시험 밀도: 활주 중 평균 고도${V.oat ? '·외기온도' : '(표준 기온)'}로 계산</div></fieldset>
    <fieldset><legend>활주로 경사 (진행 방향 오르막 +)</legend>${inp('slopeTO', '이륙', '%')}${inp('slopeLD', '착륙', '%')}</fieldset>
    <fieldset><legend>보정 지수 (기체 자료로 정하세요)</legend>${inp('nWindTO', '바람 (이륙)', '')}${inp('nWindLD', '바람 (착륙)', '')}${inp('nWtTO', '중량 (이륙)', '')}${inp('nWtLD', '중량 (착륙)', '')}${inp('nRhoTO', '밀도 (이륙)', '')}${inp('nRhoLD', '밀도 (착륙)', '')}</fieldset>
    <p class="hint">S표준 = S시험 × ((Vg+Vw)/Vg)^n바람 × a/(a ± g·경사) × (σ시험/σ표준)^n밀도 × (W표준/W시험)^n중량. Vg = 이륙/접지 대지속도, Vw = 정풍, a = Vg²/(2S).</p></div>
    <div class="fill"><div class="card"><h2>표준 조건 보정 지상활주 거리 <button class="btn sub" id="corrCopy" style="float:right">표 복사</button></h2>
      <div style="overflow:auto"><table id="corrTable"><tr><th>구분</th><th class="num">측정 (m)</th><th class="num">대지속도 Vg (km/h)</th><th class="num">정풍 (km/h)</th><th>바람 근거</th><th class="num">옆바람 (km/h)</th>
        <th class="num">×바람</th><th class="num">×경사</th><th class="num">밀도비 σ시험/σ표준</th><th class="num">×밀도</th><th class="num" title="직접 입력이 없으면 기준중량 + 연료 + 제빙액 (이륙 시작 · 접지 시각)">시험 중량 (kg)</th><th class="num">×중량</th><th class="num"><b>보정 (m)</b></th><th class="num">변화</th></tr>
      ${TOOL.corr.map(r => `<tr><td>${r.e.type === 'to' ? '이륙' : '착륙'} #${r.e.k}</td><td class="num">${f(r.S0, 1)}</td><td class="num">${f(r.Vg, 1)}</td><td class="num">${f(r.Vw, 1)}</td><td class="hint">${esc(r.windSrc)}</td>
        <td class="num">${r.wind && isFinite(r.wind.cross) ? f(r.wind.cross, 1) + (r.wind.cross > 0 ? ' (오른쪽에서)' : ' (왼쪽에서)') : '-'}</td><td class="num">${f(r.kWind, 4)}</td><td class="num">${f(r.kSlope, 4)}</td>
        <td class="num">${f(r.sigT, 4)} / ${f(r.sigS, 4)}</td><td class="num">${f(r.kRho, 4)}</td><td class="num" title="${esc(r.wTsrc)}">${f(r.wT, 1)}</td><td class="num">${f(r.kWt, 4)}</td><td class="num"><b>${f(r.Sc, 1)}</b></td><td class="num">${f((r.Sc / r.S0 - 1) * 100, 1)} %</td></tr>`).join('')}</table></div>
      <p class="hint">${V['w:ws'] ? '풍속·풍향(추정) 채널이 시간 그래프 신호 목록에 있습니다.' : '기수방위 열이 있으면 풍속·풍향 채널도 만듭니다.'} 보정 모델은 단순 모델입니다(판정 기준서 10d 참고).</p></div>
      <div class="card"><div id="corrPlot" class="plot" style="height:360px"></div></div></div></div>`;
  drawCorrPlot();
}
function drawCorrPlot() {
  const g = S.grid, V = g.v; if (!V['w:ws']) { note($('#corrPlot'), '기수방위·대지속도·위경도가 있어야 바람 시간 그래프를 그립니다.'); return; }
  clearNote($('#corrPlot'));
  const idx = stepIdx(0, g.N - 1, 6000);
  drawPlot($('#corrPlot'), [{ type: 'scatter', mode: 'lines', name: '풍속 (km/h)', x: idx.map(i => tx(g.t[i])), y: idx.map(i => V['w:ws'][i]), line: { color: '#0a84ff' } },
    { type: 'scatter', mode: 'markers', name: '풍향 (°)', x: idx.map(i => tx(g.t[i])), y: idx.map(i => V['w:wd'][i]), yaxis: 'y2', marker: { size: 3, color: '#ff9f0a' } }],
  { margin: { l: 60, r: 60, t: 20, b: 50 }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.25 }, xaxis: timeAxis([g.t[0], g.t[g.N - 1]]), yaxis: { title: { text: '풍속 (km/h)' } },
    yaxis2: { title: { text: '풍향 (°, 불어오는 쪽)' }, overlaying: 'y', side: 'right', range: [0, 360], dtick: 90 } });
}
/* ---- ⑤ ---- */
const CMP_METRICS = [['toRoll', '이륙 지상활주 (m)', h => h.takeoffs.map(x => x.rollGS)], ['ldRoll', '착륙 지상활주 (m)', h => h.landings.map(x => x.rollGS)], ['sink', '접지 강하율 (m/s)', h => h.landings.map(x => x.sink)],
  ['toGS', '이륙 GS (km/h)', h => h.takeoffs.map(x => x.liftoff && x.liftoff.gs)], ['tdGS', '접지 GS (km/h)', h => h.landings.map(x => x.touchdown && x.touchdown.gs)],
  ['tdAlong', '접지 시단 거리 (m)', h => h.landings.map(x => x.touchdown && x.touchdown.along)], ['flight', '비행시간 (s)', h => h.flights.map(x => x.duration)],
  ['toCorr', '보정 이륙 지상활주 (m)', h => (h.corr || []).filter(x => x.type === 'to').map(x => x.Sc)], ['ldCorr', '보정 착륙 지상활주 (m)', h => (h.corr || []).filter(x => x.type === 'ld').map(x => x.Sc)]];
function renderCmp() {
  const H = TOOL.hist, sel = TOOL.cmpMetric || 'toRoll', tr = TOOL.cmpTrace || 'to:gs';
  const val = (h, k) => { const m = CMP_METRICS.find(x => x[0] === k); return m ? m[2](h).filter(v => v !== null && v !== undefined && isFinite(v)) : []; };
  const stat = k => { const a = H.flatMap(h => val(h, k)); if (!a.length) return null; const m = a.reduce((s, v) => s + v, 0) / a.length; return { n: a.length, m, sd: Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)), mn: Math.min(...a), mx: Math.max(...a) }; };
  $('#tool-cmp').innerHTML = `<div class="card"><h2>비행 비교 · 추세 <span class="hint">분석 결과를 이력에 모아 시험 회차별로 비교합니다. 이력은 이 PC 에 저장됩니다.</span></h2>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <input type="text" id="cmpName" placeholder="이름 (예: 3차 시험 2호기)" style="width:220px" value="${S.grid ? esc(base()) : ''}"><button class="btn" id="cmpAdd"${S.grid ? '' : ' disabled'}>지금 분석을 이력에 추가</button>
      <label class="btn sub">분석 기록(.json) 가져오기<input type="file" id="cmpFile" accept=".json" multiple hidden></label>
      <button class="btn sub" id="cmpExport"${H.length ? '' : ' disabled'}>이력 파일로 저장</button><button class="btn sub" id="cmpCopy"${H.length ? '' : ' disabled'}>표 복사</button></div>
    <div style="overflow:auto;margin-top:8px">${H.length ? `<table id="cmpTable"><tr><th>#</th><th>이름</th><th>첫 이륙</th>${CMP_METRICS.map(m => `<th class="num">${m[1]}</th>`).join('')}<th>품질</th><th></th></tr>
      ${H.map((h, i) => `<tr><td>${i + 1}</td><td>${esc(h.name)}<br><span class="hint">${esc((h.files || []).join(', ').slice(0, 60))}</span></td><td>${esc(h.clockStart || '')}</td>${CMP_METRICS.map(m => `<td class="num">${val(h, m[0]).map(v => f(v, m[0] === 'sink' ? 2 : 1)).join(' / ') || '-'}</td>`).join('')}
        <td>${h.quality ? esc(`경고 ${h.quality.warn} · 주의 ${h.quality.caution}`) : '-'}</td><td><button class="lnk" data-hup="${i}" title="위로">▲</button><button class="lnk" data-hdel="${i}">✕</button></td></tr>`).join('')}
      <tr><th colspan="3">평균 ± 표준편차 (n)</th>${CMP_METRICS.map(m => { const s = stat(m[0]); return `<th class="num">${s ? `${f(s.m, 1)} ± ${f(s.sd, 1)} (${s.n})` : '-'}</th>`; }).join('')}<th colspan="2"></th></tr></table>`
      : '<span class="muted">이력이 없습니다. 분석 후 "지금 분석을 이력에 추가" 하거나, 저장해 둔 분석 기록(.json)을 여러 개 가져오세요.</span>'}</div></div>
    ${H.length ? `<div class="row"><div class="card fill"><h2>추세 <select id="cmpMetric">${CMP_METRICS.map(m => `<option value="${m[0]}"${m[0] === sel ? ' selected' : ''}>${m[1]}</option>`).join('')}</select></h2><div id="cmpTrend" class="plot" style="height:380px"></div></div>
      <div class="card fill"><h2>이착륙 겹쳐 보기 <select id="cmpTrace">${['to', 'ld'].flatMap(ty => ['gs', 'eas', 'radalt', 'alt_msl', 'pitch', 'vs'].map(k => `<option value="${ty}:${k}"${`${ty}:${k}` === tr ? ' selected' : ''}>${ty === 'to' ? '이륙' : '착륙'} · ${k}</option>`)).join('')}</select>
        <span class="hint">0 s = ${tr.startsWith('to') ? '이륙(모든 바퀴 공중)' : '접지'}</span></h2><div id="cmpOver" class="plot" style="height:380px"></div></div></div>` : ''}`;
  if (H.length) drawCmp();
}
function drawCmp() {
  const H = TOOL.hist, m = CMP_METRICS.find(x => x[0] === ($('#cmpMetric').value || 'toRoll'));
  const xs = [], ys = [], txt = [];
  H.forEach((h, i) => m[2](h).forEach((v, j) => { if (v !== null && v !== undefined && isFinite(v)) { xs.push(`${i + 1}. ${h.name}`); ys.push(v); txt.push(`#${j + 1}`); } }));
  const mean = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : NaN;
  drawPlot($('#cmpTrend'), [{ type: 'scatter', mode: 'lines+markers', x: xs, y: ys, text: txt, name: m[1], marker: { size: 9 } }],
    { margin: { l: 70, r: 20, t: 20, b: 90 }, hovermode: 'closest', showlegend: false, yaxis: { title: { text: m[1] } }, xaxis: { type: 'category', tickangle: -20 },
      shapes: isFinite(mean) ? [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: mean, y1: mean, line: { dash: 'dash', color: '#8e8e93' } }] : [],
      annotations: isFinite(mean) ? [{ xref: 'paper', x: 1, y: mean, xanchor: 'right', yanchor: 'bottom', showarrow: false, text: `평균 ${f(mean, 1)}`, font: { size: 11, color: '#8e8e93' } }] : [] });
  const [ty, k] = ($('#cmpTrace').value || 'to:gs').split(':'), data = [];
  H.forEach((h, i) => ((h.traces && h.traces[ty]) || []).forEach(t => { if (t[k]) data.push({ type: 'scatter', mode: 'lines', name: `${i + 1}. ${h.name} #${t.k}`, x: t.t, y: t[k], line: { width: 2, color: seriesPal()[data.length % 8] } }); }));
  if (data.length) { clearNote($('#cmpOver')); drawPlot($('#cmpOver'), data, { margin: { l: 70, r: 20, t: 20, b: 50 }, hovermode: 'x unified', legend: { orientation: 'h', y: -0.22 }, xaxis: { title: { text: '기준 시각부터 (s)' } }, yaxis: { title: { text: k } },
    shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: 0, x1: 0, y0: 0, y1: 1, line: { color: '#ff3b30', dash: 'dot' } }] }); }
  else note($('#cmpOver'), '이 신호의 이착륙 기록이 없습니다 (v0.17 이후 분석 기록에만 들어 있음).');
}

/* ---------- 이벤트 ---------- */
function bindTool() {
  const root = $('#tab-tool');
  root.addEventListener('click', async e => {
    const b = e.target.closest('button, tr.click'); if (!b) return;
    const c = S.cfg;
    if (b.dataset.sub) { TOOL.sub = b.dataset.sub; return renderTool(); }
    // ①
    if (b.id === 'fxAdd') { readCalc(); (c.formulas = c.formulas || []).push({ name: `채널${c.formulas.length + 1}`, unit: '', expr: '', on: true }); return renderCalc(); }
    if (b.dataset.fex !== undefined) { const [n, u, x] = FX_EXAMPLES[+b.dataset.fex]; readCalc(); (c.formulas = c.formulas || []).push({ name: n.replace(/[^\w가-힣]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, ''), unit: u, expr: x, on: true }); return applyFx(); }
    if (b.dataset.fdel !== undefined) { readCalc(); c.formulas.splice(+b.dataset.fdel, 1); return applyFx(); }
    if (b.id === 'fxApply') { readCalc(); return applyFx(); }
    if (b.dataset.fvar) { const ins = $$('[data-fexpr]'); const el = ins[ins.length - 1]; if (el) { el.value += (el.value && !/[\s(+\-*/,]$/.test(el.value) ? ' ' : '') + b.dataset.fvar; el.focus(); } return; }
    // ②
    if (b.id === 'scAdd') { readSteady(); const sc = steadyCfg(); sc.crit.push({ k: Object.keys(S.sig)[0], tol: 1, on: true }); c.steady = sc; return renderSteady(); }
    if (b.dataset.scdel !== undefined) { readSteady(); c.steady.crit.splice(+b.dataset.scdel, 1); return renderSteady(); }
    if (b.id === 'scRun') { readSteady(); runSteady(); cfgSet(); return renderSteady(); }
    if (b.id === 'scCopy') return copyTables(['#scTable']);
    if (b.id === 'scMark') { TOOL.steady.rows.forEach((r, i) => S.marks.push({ t: (r.t0 + r.t1) / 2, name: `안정 ${i + 1} (${f(r.dur, 0)} s)` })); renderMarks && renderMarks(); drawTimeline(); msg(`시험점 ${TOOL.steady.rows.length}개를 표시했습니다 (타임라인·시간 그래프·보고서).`, 'ok'); return; }
    if (b.dataset.sct !== undefined) { const r = TOOL.steady.rows[+b.dataset.sct]; setView([r.t0 - (r.t1 - r.t0) * 0.5, r.t1 + (r.t1 - r.t0) * 0.5], 'tool'); showTab('ts'); return; }
    // ③
    if (b.id === 'tpAdd') { readTrack(); (c.trackPairs = trackPairs().slice()).push({ cmd: Object.keys(S.sig)[0], act: Object.keys(S.sig)[1] || Object.keys(S.sig)[0], band: 1, wrap: false, air: true, mode: '' }); return renderTrackPerf(); }
    if (b.dataset.tpdel !== undefined) { readTrack(); c.trackPairs.splice(+b.dataset.tpdel, 1); TOOL.track = null; return renderTrackPerf(); }
    if (b.dataset.tprun !== undefined) { readTrack(); cfgSet(); TOOL.track = trackingAnalysis(c.trackPairs[+b.dataset.tprun]); if (!TOOL.track) msg('명령·실제 신호를 고르세요.', 'err'); return renderTrackPerf(); }
    if (b.id === 'tpCopy') return copyTables(['#tpStat', '#tpSteps'].filter(x => $(x)));
    if (b.dataset.tpst) { const t = +b.dataset.tpst; drawTrackPlot(TOOL.track, [t - 10, t + 40]); return; }
    // ④
    if (b.id === 'corrCopy') return copyTables(['#corrTable']);
    // ⑤
    if (b.id === 'cmpAdd') { const rec = analysisRecord(); TOOL.hist.push(histClean(histEntryFromRecord(rec, $('#cmpName').value.trim() || base()))); await histSave(); msg('지금 분석을 이력에 넣었습니다.', 'ok'); return renderCmp(); }
    if (b.dataset.hdel !== undefined) { if (!confirm('이 이력을 지울까요?')) return; TOOL.hist.splice(+b.dataset.hdel, 1); await histSave(); return renderCmp(); }
    if (b.dataset.hup !== undefined) { const i = +b.dataset.hup; if (i > 0) { [TOOL.hist[i - 1], TOOL.hist[i]] = [TOOL.hist[i], TOOL.hist[i - 1]]; await histSave(); } return renderCmp(); }
    if (b.id === 'cmpExport') return download('비행시험_이력.json', JSON.stringify({ type: 'flight-test-history', ver: 1, items: TOOL.hist }), 'application/json');
    if (b.id === 'cmpCopy') return copyTables(['#cmpTable']);
  });
  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.perf !== undefined) { const k = t.dataset.perf, x = parseFloat(t.value); cfgSet({ [k]: isFinite(x) ? x : DEF_CFG[k] }); t.value = S.cfg[k]; perfRefresh(); setTimeout(renderPerf, 0); return; }
    if (t.dataset.corr !== undefined) { cfgSet({ corr: Object.assign(corrCfg(), { [t.dataset.corr]: t.value === '' ? '' : t.value }) }); setTimeout(renderCorr, 0); return; }
    if (t.id === 'cmpMetric' || t.id === 'cmpTrace') { TOOL.cmpMetric = $('#cmpMetric').value; TOOL.cmpTrace = $('#cmpTrace').value; return drawCmp(); }
    if (t.id === 'cmpFile') {
      let n = 0;
      for (const fl of t.files) { try { const d = JSON.parse(await fl.text());
        if (d.type === 'flight-test-history' && Array.isArray(d.items)) { const it = d.items.map(histClean).filter(Boolean); TOOL.hist.push(...it); n += it.length; }
        else if (d.type === 'flight-test-analysis-record') { TOOL.hist.push(histClean(histEntryFromRecord(d, fl.name.replace(/\.json$/i, '')))); n++; } } catch (x) { msg(`${fl.name}: ${x.message}`, 'err'); } }
      t.value = ''; await histSave(); msg(`이력 ${n}개를 가져왔습니다.`, 'ok'); return renderCmp();
    }
    if (t.dataset.fon !== undefined) { readCalc(); return applyFx(); }
  });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.fexpr !== undefined) { readCalc(); applyFx(); } });
}
function readCalc() {
  S.cfg.formulas = $$('[data-fname]').map((el, i) => ({ name: el.value.trim().replace(/[^\w가-힣]/g, '_'), unit: $(`[data-funit="${i}"]`).value.trim(), expr: $(`[data-fexpr="${i}"]`).value.trim(), on: $(`[data-fon="${i}"]`).checked }));
}
function applyFx() {
  cfgSet(); computeDerived(); renderCalc();
  const er = Object.entries(TOOL.fxErr || {});
  msg(er.length ? `수식 오류: ${er.map(([n, m]) => `${n}: ${m}`).join(' / ')}` : `계산 채널 ${(S.cfg.formulas || []).filter(x => x.on !== false && x.expr).length}개를 만들었습니다. 시간 그래프·X-Y 의 신호 목록에 있습니다.`, er.length ? 'err' : 'ok');
}
function readSteady() {
  const c = steadyCfg();
  c.crit = $$('[data-sck]').map((el, i) => ({ k: el.value, tol: +$(`[data-sctol="${i}"]`).value || 0, on: $(`[data-scon="${i}"]`).checked }));
  c.minDur = +$('#scMin').value || 10; c.air = $('#scAir').checked; c.sameMode = $('#scMode').checked;
  c.out = $$('[data-sout]').filter(x => x.checked).map(x => x.dataset.sout);
  S.cfg.steady = c;
}
function readTrack() {
  S.cfg.trackPairs = $$('[data-tpc]').map((el, i) => ({ cmd: el.value, act: $(`[data-tpa="${i}"]`).value, band: +$(`[data-tpb="${i}"]`).value || 0, stepMin: $(`[data-tps="${i}"]`).value,
    wrap: $(`[data-tpw="${i}"]`).checked, air: $(`[data-tpair="${i}"]`).checked, mode: $(`[data-tpm="${i}"]`).value }));
}
