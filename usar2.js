'use strict';
/* ==================== Part 2 (USAR = STANAG 4671) 2단계 (v0.52, 사용자 요청) ====================
 * ① 이륙 포기 (U1490(e) · U1492): 지상에서 가속하다(GS 가 rtoGs 이상) 이륙하지 않고 멈춘 것.
 *    방식 신호가 있으면 자동이륙(atoMode) 또는 이륙중지(rtoMode) 방식을 거친 것만 (고속활주 시험은 뺌).
 *    시작 = 브레이크 해제 → 자동이륙 방식 → GS 기준값, 결심 = 이륙중지 방식 진입(없으면 최대 GS 시점), 정지 = GS < fullStopGs 1 s.
 *    가속-정지 거리 · 정지 거리 · 평균 감속도 · 남은 활주로(정지점 → 진행 방향 활주로 끝) · 최대 중심선 편차.
 * ② 복행 (U1490(f) · USAR 77): 공중에서 낮게(gaMaxH 이하) 내려왔다가 땅에 닿지 않고 gaClimb 이상 다시 올라간 것,
 *    또는 복행 방식(gaMode) 진입. 시작 = 복행 방식 진입(없으면 최저점), 최저 높이 · 높이 손실 · 상승 구배(최저점 → +gaClimb, GS 기준 지면 구배).
 * ③ 착륙 튐 · 퍼포이징 · 지상 루프 (USAR 75(c)): 접지 → 정지(없으면 활주 끝)
 *    퍼포이징 = 피치각이 porpAmp° 넘게 오르내린 횟수(반복 2번 = 1주기), 지상 루프 = 기수 방위 변화율 · 활주로 방향과의 차이.
 * 높이 = 레이더 고도(없으면 고도 − 지상 고도 중앙값). 방식 값은 설정 칸, 비우면 조종방식 이름표에서 '이륙중지' · '복행' 이름을 찾음.
 * v0.54: 탐지 · 계산 함수는 자료 묶음 D = { grid, sig, cfg, st } (core.js dataOf) 만 받음 — 전역 S · 화면을 안 읽어 Node 에서 바로 시험 (tests/unit). */
function u2ModeSet(v, re, cfg) {
  const s = String(v ?? '').trim(), out = new Set();
  if (s !== '') { const x = /^0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : parseFloat(s); if (isFinite(x)) out.add(x); return out; }
  if (!re) return out;
  for (const [k, n] of Object.entries(enumTable(cfg.modeTable))) if (re.test(n)) out.add(+k);
  return out;
}
function u2Height(D) {
  const g = D.grid, V = g.v;
  if (V.radalt) return { f: i => V.radalt[i], src: 'RALT' };
  const alt = V.alt_wgs || V.alt_msl; if (!alt || !D.st) return null;
  const xs = []; for (let i = 0; i < g.N; i += Math.max(1, g.N >> 14)) if (D.st[i] === 1 && isFinite(alt[i])) xs.push(alt[i]);
  if (!xs.length) return null; xs.sort((a, b) => a - b); const g0 = xs[xs.length >> 1];
  return { f: i => alt[i] - g0, src: `${V.alt_wgs ? 'WGS84' : '해발'} 고도 − 지상 ${g0.toFixed(1)} m` };
}
function u2MaxCross(D, G, a, b, dir) {          // computeEvents 의 maxCross 와 같음 (위치 튐은 중앙값으로 무시)
  const V = D.grid.v; if (!G || !V.lat || !V.lon || a < 0 || b < a) return NaN;
  const cr = []; for (let i = a; i <= b; i++) cr.push(rwyPos(G, V.lat[i], V.lon[i], dir).cross);
  const hw = Math.max(2, Math.ceil(3 * ((D.sig.lat && D.sig.lat.mdt) || 0) / D.grid.dt)); let mx = 0, any = false;
  for (let i = 0; i < cr.length; i++) { const w = cr.slice(Math.max(0, i - hw), i + hw + 1).filter(isFinite).sort((p, q) => p - q); if (!w.length) continue; any = true;
    const x = w[w.length >> 1]; if (Math.abs(x) > Math.abs(mx)) mx = x; }
  return any ? mx : NaN;
}
const u2Edge = (V, set, a, b) => { if (!V || !set.size) return -1; for (let i = Math.max(1, a); i <= b; i++) if (set.has(V[i]) && !set.has(V[i - 1])) return i; return -1; };
const u2Seen = (V, set, a, b) => { if (!V || !set.size) return false; for (let i = a; i <= b; i++) if (set.has(V[i])) return true; return false; };
const u2As = D => D.sig.cas || D.sig.eas || null;            // 대기속도 신호 (modea.js asSrc 와 같은 순서: CAS → EAS)

/* ① 이륙 포기 */
/* 이륙 포기 한 번 찾기의 단계 (0.94.4, detectRTO 에서 떼어 냄, 기술 부채 §39 항목 7, 계산 그대로)
 * rtoRun: 가속 시작 i 에서 공중 · 정지(stopGs 이하) · GS 빈 칸(gap 넘음)까지 → { j 끝, pk 최대 GS 칸, air 떠오름 }
 * rtoStart: 시작 = 브레이크 해제 → 자동이륙 방식 진입 → GS 기준값 (앞 60 s 안, w0 앞으로는 안 감)
 * rtoStop: d 뒤 30 s 안에서 GS < fullStopGs 가 1 s 이어지는 첫 칸 (없으면 -1) */
function rtoRun(st, gs, c, i, N, gap) {
  let j = i, pk = i, air = false, last = i;
  while (j < N - 1) {
    if (st[j] === 0) { air = true; break; }
    if (isFinite(gs[j])) { last = j; if (gs[j] <= c.stopGs) break; if (gs[j] > gs[pk]) pk = j; } else if (j - last > gap) break;
    j++;
  }
  return { j, pk, air };
}
function rtoStart(V, c, ato, w0, i) {
  const br = V.brake, rel = k => isFinite(br[k]) && Math.abs(br[k] - c.brakeRel) < 1e-9;
  if (br) for (let k = i; k > w0; k--) if (rel(k) && isFinite(br[k - 1]) && !rel(k - 1)) return { a: k, aBy: '브레이크 해제' };
  if (V.mode && ato.size) { const k = u2Edge(V.mode, ato, w0, i); if (k >= 0) return { a: k, aBy: '자동이륙 방식 진입' }; }
  return { a: i, aBy: 'GS 기준값' };
}
function rtoStop(gs, c, d, lim, hold, N) {
  const slow = q => gs[q] < c.fullStopGs;
  for (let k = d; k <= lim; k++) {
    if (!slow(k)) continue;
    let ok = true; for (let q = k; q < Math.min(N, k + hold); q++) if (!slow(q)) { ok = false; break; }
    if (ok) return k;
  }
  return -1;
}
function detectRTO(D) {
  const g = D.grid, V = g.v, N = g.N, c = D.cfg, st = D.st, gs = V.gs, dt = g.dt; if (!gs || !st) return [];
  const ato = u2ModeSet(c.atoMode, null, c), rto = u2ModeSet(c.rtoMode, /이륙\s*(중지|포기|중단)|reject|abort/i, c), modeOn = !!(V.mode && (ato.size || rto.size));
  const rws = runwaysOf(c), as = u2As(D);
  let prevEnd = 0; const vMin = Math.max(+c.rollGs || 0, +c.rtoGs || 0), out = [], hold = Math.max(1, Math.round(1 / dt)), gap = Math.max(1, Math.round((+c.gsBridge || 0) / dt));
  for (let i = 1; i < N; i++) {
    if (!(st[i] === 1 && gs[i] > c.rollGs && !(gs[i - 1] > c.rollGs) && st[i - 1] === 1)) continue;      // 지상에서 GS 가 기준값을 넘어 가속 시작
    const { j, pk, air } = rtoRun(st, gs, c, i, N, gap);
    const w0 = Math.max(1, i - Math.round(60 / dt), prevEnd + 1); prevEnd = j;      // 앞 구간(이륙·포기·활주)보다 앞으로는 안 감
    if (air || !(gs[pk] >= vMin) || !(gs[j] <= c.stopGs)) { i = j; continue; }
    const { a, aBy } = rtoStart(V, c, ato, w0, i);
    if (modeOn && !u2Seen(V.mode, ato, a, j) && !u2Seen(V.mode, rto, a, j)) { i = j; continue; }    // 자동이륙 · 이륙중지 방식이 아니면 (고속활주 등) 뺌
    const dm = V.mode ? u2Edge(V.mode, rto, a, j) : -1, d = dm >= 0 ? dm : pk;
    let s = rtoStop(gs, c, d, Math.min(N - 1, j + Math.round(30 / dt)), hold, N);
    const sName = s >= 0 ? '정지' : `GS < ${c.stopGs} km/h`; if (s < 0) s = j;
    const G = V.lat && V.lon ? pickRunwayIn(rws, V.lat[d], V.lon[d]) : null, dir = rwyDirOn(g, G, a, s);
    const ps = G ? rwyPos(G, V.lat[s], V.lon[s], dir) : { along: NaN }, remain = G && isFinite(ps.along) ? G.len - ps.along : NaN;
    const vd = gs[d], tS = g.t[s] - g.t[d];
    out.push({ type: 'rto', k: out.length + 1, a, aBy, d, dBy: dm >= 0 ? '이륙중지 방식 진입' : '최대 GS 시점 (감속 시작)', s, sName, pk, rwy: G, dir,
      vmax: gs[pk], vDec: vd, asDec: as ? sampleAt(as, g.t[d], c, g) : NaN, asd: distGSOn(g, c, a, s), stopDist: distGSOn(g, c, d, s), tStop: tS,
      decel: tS > 0 && isFinite(vd) ? (vd - (gs[s] || 0)) / 3.6 / tS : NaN, remain, maxCross: u2MaxCross(D, G, a, s, dir), est: !modeOn });
    i = j;
  }
  return out;
}

/* ② 복행 */
/* 높이 H.f(k) 칸 a ~ b 에서 (0.90.9 detectGA 에서 떼어 냄, 기술 부채 §37 항목 7, 계산 그대로)
 * hLowest: 가장 낮은 칸 (같으면 앞, 빈 칸은 건너뜀, 시작 칸이 비면 처음 숫자 칸) · hNoneBelow: hm 보다 낮은 칸이 없음 · hHighest: 가장 높은 값 (없으면 -Infinity) */
function hLowest(H, a, b) { let m = a; for (let k = a; k <= b; k++) { const x = H.f(k); if (isFinite(x) && !(x >= H.f(m))) m = k; } return m; }
function hNoneBelow(H, hm, a, b) { for (let k = a; k <= b; k++) { const x = H.f(k); if (isFinite(x) && x < hm) return false; } return true; }
function hHighest(H, a, b) { let v = -Infinity; for (let k = a; k <= b; k++) { const x = H.f(k); if (x > v) v = x; } return v; }
function detectGA(D) {
  const g = D.grid, V = g.v, N = g.N, c = D.cfg, st = D.st, dt = g.dt, H = st && u2Height(D); if (!H) return [];
  const gam = u2ModeSet(c.gaMode, /복행|go\s*-?\s*around|balk/i, c), hMax = +c.gaMaxH || 60, climb = +c.gaClimb || 30, desc = 15;
  const w60 = Math.round(60 / dt), w5 = Math.max(1, Math.round(5 / dt)), out = [], rws = runwaysOf(c), s = u2As(D);
  const add = (ini, m, by) => {
    let k2 = -1; for (let k = m; k < Math.min(N, m + w60 * 2); k++) { if (st[k] === 1) break; const x = H.f(k); if (isFinite(x) && x >= H.f(m) + climb) { k2 = k; break; } }
    const hIni = ini >= 0 ? H.f(ini) : NaN, hMin = H.f(m), dist = k2 > 0 ? distGSOn(g, c, m, k2) : NaN;
    let vmin = NaN;
    if (s) for (let j = lowerBound(s.t, g.t[ini >= 0 ? ini : m]); j < s.n && s.t[j] <= g.t[k2 > 0 ? k2 : m]; j++) if (isFinite(s.v[j]) && !(s.v[j] >= vmin)) vmin = s.v[j];
    const G = V.lat && V.lon ? pickRunwayIn(rws, V.lat[m], V.lon[m]) : null, dir = rwyDirOn(g, G, Math.max(0, m - w60), m), pm = G ? rwyPos(G, V.lat[m], V.lon[m], dir) : { along: NaN, cross: NaN };
    out.push({ type: 'ga', k: out.length + 1, ini, by, m, k2, hIni, hMin, loss: isFinite(hIni) ? hIni - hMin : NaN, grad: dist > 0 ? (H.f(k2) - hMin) / dist * 100 : NaN, dist,
      tClimb: k2 > 0 ? g.t[k2] - g.t[m] : NaN, vmin, rwy: G, along: pm.along, cross: pm.cross, hsrc: H.src });
  };
  // 공중 구간마다
  for (let p = 0; p < N; ) {
    if (st[p] !== 0) { p++; continue; }
    let q = p; while (q < N - 1 && st[q + 1] === 0) q++;
    const used = [];
    // (가) 복행 방식 진입
    if (V.mode && gam.size) for (let i = p + 1; i <= q; i++) if (gam.has(V.mode[i]) && !gam.has(V.mode[i - 1])) {
      const m = hLowest(H, i, Math.min(q, i + w60));
      add(i, m, '복행 방식 진입'); used.push(m);
    }
    // (나) 높이로: 낮은 최저점 + 앞에서 내려옴 + 뒤에서 다시 올라감 (땅에 닿지 않음)
    for (let m = p + w5; m <= q - 1; m++) {
      const hm = H.f(m); if (!(isFinite(hm) && hm <= hMax)) continue;
      if (!hNoneBelow(H, hm, Math.max(p, m - w5), Math.min(q, m + w5))) continue;
      const pre = hHighest(H, Math.max(p, m - w60), m - 1), post = hHighest(H, m + 1, Math.min(q, m + 2 * w60));
      if (!(pre >= hm + desc && post >= hm + climb)) continue;
      if (!used.some(u => Math.abs(u - m) <= w60)) { add(-1, m, '높이로 찾음 (방식 신호 없음: 최저점 기준)'); used.push(m); }
      m += w60;
    }
    p = q + 1;
  }
  out.sort((x, y) => x.m - y.m); out.forEach((x, i) => { x.k = i + 1; });
  return out;
}

/* ③ 착륙 튐 · 퍼포이징 · 지상 루프 (USAR 75(c)). e = 착륙 이벤트(pts.D.t · D · E · stop · bounce · rwy · dir) */
function ldDynOn(e, D) {
  if (!e || e.type !== 'ld' || !D.grid) return null;
  const g = D.grid, c = D.cfg, t0 = e.pts.D.t, b = e.stop ? e.stop.i : e.E > e.D ? e.E : Math.min(g.N - 1, e.D + Math.round(5 / g.dt)), t1 = Math.min(g.t[b], t0 + 30);
  const o = { t0, t1, bounce: e.bounce ? e.bounce.n : 0, porp: null, gloop: null };
  const p = D.sig.pitch, A = +c.porpAmp || 2;
  if (p) {   // 히스테리시스 극값: 극값에서 A° 넘게 반대로 가면 그 극값 확정. 확정된 극값 둘 사이 = 오르내림 한 번 (접지 뒤 기수 내림 한 번은 0번)
    let ext = NaN, last = NaN, hi = -Infinity, lo = Infinity, dirn = 0, n = 0, pp = 0;
    const turn = (nd, v) => { if (isFinite(last)) { n++; pp = Math.max(pp, Math.abs(ext - last)); } last = ext; ext = v; dirn = nd; };
    for (let j = lowerBound(p.t, t0); j < p.n && p.t[j] <= t1; j++) {
      const v = p.v[j]; if (!isFinite(v)) continue;
      if (dirn > 0) { if (v > ext) ext = v; else if (ext - v >= A) turn(-1, v); }
      else if (dirn < 0) { if (v < ext) ext = v; else if (v - ext >= A) turn(1, v); }
      else { hi = Math.max(hi, v); lo = Math.min(lo, v); if (hi - v >= A) { dirn = -1; ext = v; } else if (v - lo >= A) { dirn = 1; ext = v; } }
    }
    o.porp = { swings: n, cycles: Math.floor(n / 2), maxPP: pp, amp: A };
  }
  const h = D.sig.hdg;
  if (h) {
    const ts = [], hs = []; let off = 0, prev = NaN;
    for (let j = lowerBound(h.t, t0); j < h.n && h.t[j] <= t1; j++) { let v = h.v[j]; if (!isFinite(v)) continue; if (isFinite(prev)) { const d = v + off - prev; if (d > 180) off -= 360; else if (d < -180) off += 360; } v += off; prev = v; ts.push(h.t[j]); hs.push(v); }
    let rate = NaN, dev = NaN; const w = 0.5;
    for (let k = 0, q = 0; k < ts.length; k++) { while (q < ts.length && ts[q] < ts[k] + w) q++; const r = q - 1; if (r > k && ts[r] - ts[k] > 0.2) { const x = Math.abs((hs[r] - hs[k]) / (ts[r] - ts[k])); if (!(x <= rate)) rate = x; } }
    const G = e.rwy; if (G) { const rh = e.dir > 0 ? G.hdg : (G.hdg + 180) % 360; for (const v of hs) { const d = Math.abs(((v + (+c.hdgVar || 0) - rh) % 360 + 540) % 360 - 180); if (!(d <= dev)) dev = d; } }
    o.gloop = { rate, dev };
  }
  return o;
}
function ldDyn(e) {               // 화면 · 판정용: 지금 자료로, 같은 시간축 · 설정이면 다시 계산하지 않음
  if (!e || e.type !== 'ld' || !S.grid) return null;
  return pipeMemo(e, 'dyn', dataOf(), D => ldDynOn(e, D));     // v0.82.1: 기억 규칙은 pipeline.js (전에는 hdgVar 를 바꿔도 지상 루프 방위 편차가 그대로)
}

/* 판정 줄 (verdict.js verdictRowsOn 이 부름) — 자료 D 만 읽음 (D.dyn 이 있으면 화면 기억) */
function ldDynRowsOn(row, nm, e, D) {
  const d = D.dyn ? D.dyn(e) : ldDynOn(e, D); if (!d) return; const c = D.cfg, us = usarOn(c);
  const bs = us ? 'USAR 75(c) 튐 · 퍼포이징 · 지상 루프 경향 없음' : '착륙 안정성';
  if (d.porp) row({ ev: nm, e, item: `퍼포이징: 피치 ±${d.porp.amp}° 넘는 오르내림 (접지 → ${e.stop ? '정지' : '활주 끝'})`, val: d.porp.cycles, U: NaN, unit: '주기', lim: `< ${+c.porpCyc || 2}주기`,
    st: d.porp.cycles >= (+c.porpCyc || 2) ? 'warn' : 'ok', basis: `${bs} · 오르내림 ${d.porp.swings}번, 최대 ${f(d.porp.maxPP, 1)}° (설정)`, d: 0 });
  if (d.gloop) {
    const lr = +c.gloopRate, lh = +c.gloopHdg;
    row({ ev: nm, e, item: '지상 루프: 활주 중 최대 기수 방위 변화율', val: d.gloop.rate, U: NaN, unit: '°/s', lim: lr > 0 ? `≤ ${lr} °/s` : '-', st: lr > 0 ? (isFinite(d.gloop.rate) ? (d.gloop.rate > lr ? 'warn' : 'ok') : 'na') : 'na', basis: `${bs} (설정, 0.5 s 기울기)`, d: 1 });
    if (isFinite(d.gloop.dev)) row({ ev: nm, e, item: '지상 루프: 활주 중 기수 − 활주로 방향 최대', val: d.gloop.dev, U: NaN, unit: '°', lim: lh > 0 ? `≤ ${lh}°` : '-', st: lh > 0 ? (d.gloop.dev > lh ? 'warn' : 'ok') : 'na', basis: `${bs} (설정)`, d: 1 });
  }
}
function rtoGaRowsOn(row, R, D) {
  if (!D.ev) return; const c = D.cfg, us = usarOn(c), g = D.grid, rule = c.accRule || 'guard';
  for (const r of D.ev.RTO || []) {
    const nm = `이륙 포기 #${r.k}`, bs = us ? 'USAR U1490(e) · U1492 이륙 포기' : '이륙 포기 시험';
    const info = `${r.aBy} ${fmtT(g.t[r.a])} → 결심(${r.dBy}) ${fmtT(g.t[r.d])} → ${r.sName} ${fmtT(g.t[r.s])}${r.est ? ' · 방식 신호 없음(추정)' : ''}`;
    row({ ev: nm, e: null, item: `결심 속도 (GS · 대기속도) · 최대 GS ${f(r.vmax, 1)} km/h`, val: r.vDec, U: NaN, unit: 'km/h', lim: '-', st: 'na', basis: `${bs} · ${info}${isFinite(r.asDec) ? ` · 대기속도 ${f(r.asDec, 1)} km/h` : ''}`, d: 1 });
    row({ ev: nm, e: null, item: '가속-정지 거리 (이륙 시작 → 정지, GS 적분)', val: r.asd, U: NaN, unit: 'm', lim: +c.accAsd > 0 ? `≤ ${c.accAsd} m` : '-', st: vdUpper(r.asd, NaN, +c.accAsd, rule), basis: `${bs} · 정지 거리(결심 → 정지) ${f(r.stopDist, 0)} m · 평균 감속도 ${f(r.decel, 2)} m/s² (${f(r.tStop, 1)} s)` });
    row({ ev: nm, e: null, item: '정지점 → 진행 방향 활주로 끝 (남은 활주로)', val: r.remain, U: NaN, unit: 'm', lim: r.rwy ? '≥ 0 m (활주로 안에서 정지)' : '활주로 없음', st: !r.rwy || !isFinite(r.remain) ? 'na' : r.remain >= 0 ? 'ok' : 'bad', basis: `${bs}${r.rwy ? ` · ${r.rwy.label}` : ''}` });
    const lim = +c.accCross > 0 ? +c.accCross : r.rwy ? (r.rwy.width > 0 ? r.rwy.width : +c.rwyWidth > 0 ? +c.rwyWidth : 0) / 2 : 0;      // v0.64: 활주로마다 폭
    row({ ev: nm, e: null, item: '최대 중심선 편차 (이륙 시작 → 정지)', val: isFinite(r.maxCross) ? Math.abs(r.maxCross) : NaN, U: NaN, unit: 'm', lim: lim > 0 ? `≤ ${lim} m${+c.accCross > 0 ? '' : ' (활주로 폭 절반)'}` : '-', st: vdUpper(Math.abs(r.maxCross), NaN, lim, rule), basis: `${bs} · 방향 유지` });
  }
  for (const a of D.ev.GA || []) {
    const nm = `복행 #${a.k}`, bs = us ? 'USAR U1490(f) 자동 복행' : '복행 시험', dh = +c.acDh;
    const when = `${a.by}${a.ini >= 0 ? ` ${fmtT(g.t[a.ini])}` : ''} · 최저 ${fmtT(g.t[a.m])}${isFinite(a.along) ? ` (시단 거리 ${f(a.along, 0)} m)` : ''} · 높이 ${a.hsrc}`;
    row({ ev: nm, e: null, item: '복행 시작 높이', val: a.hIni, U: NaN, unit: 'm', lim: dh > 0 ? `≥ 결심 고도 ${dh} m` : '-', st: dh > 0 && isFinite(a.hIni) ? (a.hIni >= dh ? 'ok' : 'warn') : 'na', basis: `${bs} · ${when}`, d: 1 });
    row({ ev: nm, e: null, item: '최저 높이 (땅에 닿지 않음)', val: a.hMin, U: NaN, unit: 'm', lim: +c.gaMinH > 0 ? `≥ ${c.gaMinH} m` : '> 0 m (접지 없음)',
      st: +c.gaMinH > 0 ? (a.hMin >= +c.gaMinH ? 'ok' : 'bad') : 'ok', basis: `${bs} · 높이 손실 ${f(a.loss, 1)} m${isFinite(a.vmin) ? ` · 최소 대기속도 ${f(a.vmin, 1)} km/h` : ''}`, d: 1 });
    row({ ev: nm, e: null, item: `상승 구배 (최저점 → +${+c.gaClimb || 30} m, 지면 기준)`, val: a.grad, U: NaN, unit: '%', lim: +c.gaGrad > 0 ? `≥ ${c.gaGrad} %` : '-', st: isFinite(a.grad) ? vdLower(a.grad, NaN, +c.gaGrad, rule) : 'hold',
      basis: isFinite(a.grad) ? `${us ? 'USAR 77 보크랜딩 상승 구배 (기준값은 설정 값이니 원문과 대조)' : '상승 구배'} · 수평 ${f(a.dist, 0)} m · ${f(a.tClimb, 1)} s · GS 기준이라 바람 영향 포함` : `+${+c.gaClimb || 30} m 까지 올라가지 않음 (자료 끝)`, d: 2 });
  }
}
/* 분석 기록 */
function rtoGaRec() {
  if (!S.ev) return null; const g = S.grid, r = x => isFinite(x) ? +(+x).toFixed(4) : null, t = i => i >= 0 ? r(g.t[i]) : null;
  return { rto: (S.ev.RTO || []).map(x => ({ k: x.k, start: t(x.a), startBy: x.aBy, decision: t(x.d), decisionBy: x.dBy, stop: t(x.s), stopBy: x.sName, vmax: r(x.vmax), vDecision: r(x.vDec), asDecision: r(x.asDec),
      accelStop: r(x.asd), stopDist: r(x.stopDist), decel: r(x.decel), remain: r(x.remain), maxCross: r(x.maxCross), runway: x.rwy ? x.rwy.label : null, estimated: x.est })),
    ga: (S.ev.GA || []).map(x => ({ k: x.k, start: t(x.ini), startBy: x.by, min: t(x.m), hStart: r(x.hIni), hMin: r(x.hMin), loss: r(x.loss), gradient: r(x.grad), dist: r(x.dist), vmin: r(x.vmin), along: r(x.along), height: x.hsrc })) };
}
function ldDynRec(e) {
  const d = ldDyn(e), r = x => isFinite(x) ? +(+x).toFixed(4) : null; if (!d) return null;
  return { bounces: d.bounce, porpoise: d.porp && { swings: d.porp.swings, cycles: d.porp.cycles, maxPP: r(d.porp.maxPP), amp: d.porp.amp }, groundLoop: d.gloop && { maxRate: r(d.gloop.rate), maxDev: r(d.gloop.dev) } };
}
function extraEvents() {
  if (!S.ev || !S.grid) return;
  const D = dataOf();
  try { S.ev.RTO = detectRTO(D); } catch (x) { S.ev.RTO = []; console.error(x); }
  try { S.ev.GA = detectGA(D); } catch (x) { S.ev.GA = []; console.error(x); }
}
