'use strict';
/* 연료 소모 (v0.73, docs/superpowers/specs/2026-12-10-fuel-flow-design.md)
 * 엔진 연료 유량(L/h, 체적)을 엔진 앞 연료 온도로 밀도 보정해 kg/h 로 바꾸고,
 * 비행 전체(자동이륙 ~ 자동착륙)와 체계모드별 평균 소모율 · 동체 연료량 감소분을 비교한다.
 * 계산만 (전역 S · 화면 없음). D = {grid, sig, cfg, ev, sysName?}
 *
 * 밀도: ASTM D1250 / API MPMS 11.1 제트 연료 표(Table 54B) 식
 *   ρ(T) = ρ15 × exp(−α15·ΔT·(1 + 0.8·α15·ΔT)),  α15 = K0 / ρ15²,  K0 = 594.5418, ΔT = T − 15 °C
 * ρ15 기본 800 kg/m³ (JP-8 규격 MIL-DTL-83133 범위 775 ~ 840). 급유한 연료의 성적서 값이 있으면 설정에 넣는다. */
const FUEL_K0 = 594.5418;
const FUEL_RHO_SPEC = [775, 840];
const FUEL_TANKS = ['fuel_l', 'fuel_c', 'fuel_r'];

function fuelVcfOn(rho15, T) {
  if (!isFinite(T) || !(rho15 > 0)) return 1;
  const a = FUEL_K0 / (rho15 * rho15), d = T - 15;
  return Math.exp(-a * d * (1 + 0.8 * a * d));
}
function fuelRhoOn(rho15, T) { return rho15 * fuelVcfOn(rho15, T); }

/* 공통 시간축의 kg/h (유량 빈칸은 NaN, 온도 열이 없으면 15 °C) */
function fuelKghOn(grid, rho15) {
  const ff = grid.v.ff, Tf = grid.v.fuel_t, out = new Float64Array(grid.N).fill(NaN);
  if (!ff) return out;
  for (let i = 0; i < grid.N; i++) {
    const q = ff[i]; if (!isFinite(q)) continue;
    out[i] = q * fuelRhoOn(rho15, Tf && isFinite(Tf[i]) ? Tf[i] : 15) / 1000;
  }
  return out;
}

/* 조종방식 값 후보: 설정 값(10진 글자) → 없으면 조종방식 이름표에서 이름이 같은 값들 (0x52 는 82 와 52 둘 다 후보, 자료에 있는 것을 씀) */
function fuelModeVals(cfg, key, name) {
  const s = String(cfg[key] ?? '').trim(); if (s !== '' && isFinite(+s)) return [+s];
  return Object.entries(enumTable(cfg.modeTable)).filter(([k, n]) => n === name && isFinite(+k)).map(([k]) => +k);
}
/* 비행 전체 구간 (v0.74: 이착륙 탭과 같은 방식, 사용자 결정)
 *   시작 = 첫 이륙에 이어진 자동이륙 구간의 시작: 이륙 순간부터 거꾸로, 활주 시작 120 s 앞까지에서 가장 가까운 자동이륙 값 → 그 연속 구간의 처음
 *          (설정 atoMode 가 있으면 evtgeom.js atoSegOn 과 같은 점)
 *   끝   = 마지막 착륙에 이어진 자동착륙 구간의 끝: 착륙 정지(없으면 접지)부터 거꾸로, 접지 120 s 앞까지에서 가장 가까운 자동착륙 값 → 그 연속 구간의 끝
 *          (끝 시각 = 다음 값이 시작한 공통 시간축 칸)
 *   못 찾은 쪽은 이륙 활주 시작 · 착륙 정지 (how: 'mode' 둘 다 방식, 'mixed' 한쪽만, 'event' 둘 다 사건).
 *   이착륙 사건이 없으면 기록 전체의 첫 자동이륙 ~ 마지막 자동착륙 ('modeAll'), 그것도 없으면 'none'. */
const FUEL_LINK = 120;
function fuelSegNear(g, vals, from, lo) {          // from 부터 lo 까지 거꾸로 가장 가까운 vals 칸 → 그 연속 구간 [a, b]
  const V = g.v.mode; if (!V || !vals.length || !(from >= 0)) return null;
  const is = i => vals.some(x => Math.abs(V[i] - x) < 1e-9);
  let j = Math.min(from, g.N - 1); while (j >= lo && !is(j)) j--; if (j < lo) return null;
  let a = j, b = j; while (a > 0 && is(a - 1)) a--; while (b < g.N - 1 && is(b + 1)) b++;
  return { a, b, v: V[j] };
}
function fuelWindowOn(D) {
  const As = fuelModeVals(D.cfg, 'atoMode', '자동이륙'), Bs = fuelModeVals(D.cfg, 'aldMode', '자동착륙'), g = D.grid, n = Math.round(FUEL_LINK / g.dt);
  const ev = D.ev, TO = ev ? ev.TO.filter(e => e.pts.R || e.pts.L) : [], LD = ev ? ev.LD.filter(e => e.pts.E || e.pts.D) : [];
  if (TO.length && LD.length) {
    const e0 = TO[0], e1 = LD[LD.length - 1];
    const A = fuelSegNear(g, As, e0.L, Math.max(0, Math.min(e0.R, e0.L) - n)), B = fuelSegNear(g, Bs, e1.E > e1.D ? e1.E : e1.D, Math.max(0, e1.D - n));
    const p0 = e0.pts.R || e0.pts.L, p1 = e1.pts.E || e1.pts.D;
    const t0 = A ? g.t[A.a] : p0.t, t1 = B ? g.t[Math.min(B.b + 1, g.N - 1)] : p1.t;
    const how = A && B ? 'mode' : A || B ? 'mixed' : 'event', ato = A ? A.v : As[0] ?? NaN, ald = B ? B.v : Bs[0] ?? NaN;
    if (t1 > t0) return { t0, t1, how, ato, ald };
  }
  const segs = modeSegsOn(D.sig.mode);
  const a = segs.find(s => As.includes(s.v)), b = [...segs].reverse().find(s => Bs.includes(s.v));
  const ato = a ? a.v : As[0] ?? NaN, ald = b ? b.v : Bs[0] ?? NaN;
  if (!TO.length && !LD.length && a && b && b.t1 > a.t0) return { t0: a.t0, t1: b.t1, how: 'modeAll', ato, ald };
  return { t0: NaN, t1: NaN, how: 'none', ato, ald };
}

/* 동체 연료량 합 (탱크별 열이 있으면 그 합, 없으면 연료량 전체 열) */
function fuelTankKeys(grid) { const k = FUEL_TANKS.filter(x => grid.v[x]); return k.length ? k : grid.v.fuel ? ['fuel'] : []; }
function fuelGaugeAtOn(grid, cfg, t) {
  const ks = fuelTankKeys(grid); if (!ks.length || !isFinite(t)) return NaN;
  // 자료 끝에 걸리면 창을 양쪽 같게 줄임 (한쪽만 잘리면 줄어드는 연료량의 중앙값이 안쪽으로 치우침)
  // 0.89.1: 끝은 연료량 값이 있는 처음 · 마지막 칸 (연료량 파일이 먼저 끝나 빈 칸이면 창 안에서 그 칸으로 당김)
  const has = i => ks.every(k => isFinite(grid.v[k][i]));
  let a = 0, z = grid.N - 1; while (a < z && !has(a)) a++; while (z > a && !has(z)) z--;
  if (!has(a)) return NaN;
  const W = +cfg.fuelGaugeWin || 0, tA = grid.t[a], tB = grid.t[z];
  if (t < tA - W - 1e-9 || t > tB + W + 1e-9) return NaN;
  t = Math.min(Math.max(t, tA), tB);
  const t0 = grid.t[0], dt = grid.dt, w = Math.max(0, Math.min(W, t - tA, tB - t));
  const i0 = Math.max(0, Math.floor((t - w - t0) / dt - 1e-9)), i1 = Math.min(grid.N - 1, Math.ceil((t + w - t0) / dt + 1e-9));
  const xs = [];
  for (let i = i0; i <= i1; i++) {
    const ti = grid.t[i]; if (ti < t - w - 1e-9 || ti > t + w + 1e-9) continue;
    let s = 0, ok = true; for (const k of ks) { const x = grid.v[k][i]; if (!isFinite(x)) { ok = false; break; } s += x; }
    if (ok) xs.push(s);
  }
  if (!xs.length) return NaN;
  xs.sort((a, b) => a - b); const m = xs.length >> 1;
  return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

/* [t0, t1] 안의 적분 (공통 시간축 사다리꼴, 양 끝 중 하나라도 빈 구간은 뺌) */
function fuelIntegrate(grid, kgh, vcf, t0, t1) {
  const ff = grid.v.ff, Tf = grid.v.fuel_t, dt = grid.dt, g0 = grid.t[0];
  const r = { t: Math.max(0, t1 - t0), tOk: 0, kg: 0, L: 0, L15: 0, Tsum: 0, rhoSum: 0 };
  const i0 = Math.max(0, Math.ceil((t0 - g0) / dt - 1e-9)), i1 = Math.min(grid.N - 1, Math.floor((t1 - g0) / dt + 1e-9));
  for (let i = i0; i < i1; i++) {
    const a = kgh[i], b = kgh[i + 1]; if (!isFinite(a) || !isFinite(b)) continue;
    const h = (grid.t[i + 1] - grid.t[i]) / 3600;
    r.tOk += grid.t[i + 1] - grid.t[i];
    r.kg += (a + b) / 2 * h; r.L += (ff[i] + ff[i + 1]) / 2 * h; r.L15 += (ff[i] * vcf[i] + ff[i + 1] * vcf[i + 1]) / 2 * h;
    const Ta = Tf && isFinite(Tf[i]) ? Tf[i] : 15, Tb = Tf && isFinite(Tf[i + 1]) ? Tf[i + 1] : 15;
    r.Tsum += (Ta + Tb) / 2 * (grid.t[i + 1] - grid.t[i]);
  }
  return r;
}

function fuelSysName(D, v) {
  if (typeof D.sysName === 'function') return D.sysName(v);
  const s = D.sig.sysmode;
  return (s && s.labels && s.labels[v]) || enumTable(D.cfg.sysTable)[v] || `모드 ${v}`;
}

/* 표 자료. 유량 열이 없으면 null */
function fuelOn(D) {
  const g = D.grid, c = D.cfg; if (!g || !g.v.ff) return null;
  const rho15Cfg = +c.fuelRho15 > 0 ? +c.fuelRho15 : 800, Tf = g.v.fuel_t, tempSig = !!Tf;
  const vcfOf = rho => { const a = new Float64Array(g.N); for (let i = 0; i < g.N; i++) a[i] = fuelVcfOn(rho, Tf && isFinite(Tf[i]) ? Tf[i] : 15); return a; };
  const vcf = vcfOf(rho15Cfg);
  const win = fuelWindowOn(D), hasG = fuelTankKeys(g).length > 0;
  const gaugeDrop = (segs) => { if (!hasG) return NaN; let s = 0; for (const [a, b] of segs) { const d = fuelGaugeAtOn(g, c, a) - fuelGaugeAtOn(g, c, b); if (!isFinite(d)) return NaN; s += d; } return s; };
  // 게이지로 본 ρ15: 비행 전체 감소(kg) ÷ 15 °C 체적(L) × 1000
  let rho15Gauge = NaN;
  if (isFinite(win.t0)) {
    // 15 °C 체적 환산(VCF)이 ρ15 에 조금 기대므로 몇 번 되풀이해 맞춤 (설정 값과 상관없이 같은 답)
    const gd = gaugeDrop([[win.t0, win.t1]]);
    if (gd > 0) for (let it = 0, rho = rho15Cfg; it < 4; it++) {
      const r0 = fuelIntegrate(g, fuelKghOn(g, rho), it ? vcfOf(rho) : vcf, win.t0, win.t1); if (!(r0.L15 > 0)) break;
      rho = rho15Gauge = gd / r0.L15 * 1000; if (!(rho > 600 && rho < 1000)) break;
    }
  }
  const useG = !!c.fuelRhoGauge && isFinite(rho15Gauge) && rho15Gauge >= 600 && rho15Gauge <= 1000;
  const rho15 = useG ? rho15Gauge : rho15Cfg, kgh = fuelKghOn(g, rho15);
  const row = (name, kind, v, segs) => {
    const acc = { t: 0, tOk: 0, kg: 0, L: 0, Tsum: 0 };
    for (const [a, b] of segs) { const r = fuelIntegrate(g, kgh, vcf, a, b); acc.t += r.t; acc.tOk += r.tOk; acc.kg += r.kg; acc.L += r.L; acc.Tsum += r.Tsum; }
    const h = acc.tOk / 3600, gauge = gaugeDrop(segs), T = acc.tOk > 0 ? acc.Tsum / acc.tOk : NaN;
    const diff = gauge - acc.kg;
    return { name, kind, v, n: segs.length, t: acc.t, cover: acc.t > 0 ? acc.tOk / acc.t : NaN, lph: h > 0 ? acc.L / h : NaN, kgh: h > 0 ? acc.kg / h : NaN,
      kg: acc.kg, T: tempSig ? T : NaN, rho: tempSig ? fuelRhoOn(rho15, T) : rho15, gauge, diff, diffPct: acc.kg > 0 && isFinite(diff) ? 100 * diff / acc.kg : NaN };
  };
  const rows = [];
  if (isFinite(win.t0)) rows.push(row('비행 전체', 'flight', null, [[win.t0, win.t1]]));
  const segs = modeSegsOn(D.sig.sysmode), vals = [...new Set(segs.map(s => s.v))].sort((a, b) => a - b);
  for (const v of vals) rows.push(row(fuelSysName(D, v), 'mode', v, segs.filter(s => s.v === v).map(s => [s.t0, s.t1])));
  return { rho15, rho15Cfg, rho15Gauge, rhoSrc: useG ? 'gauge' : 'cfg', tempSig, gaugeSig: hasG, window: win, rows };
}
