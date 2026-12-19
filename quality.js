// @ts-check
'use strict';
/* 데이터 품질 점검 (v0.82.6, 기술 부채 §31 안 3 — mapping.js computeQuality 에서 떼어 냄, 점검 내용 그대로).
 * qualityOn(D) 는 자료만 읽음: D = dataOf() + { ev, modes, emptySig, fmt(시각 → 글), icdLim(k) → [lo, hi, 단위] | null,
 * airspace() → 공역 점검 줄, extra: [add 를 받는 점검 함수] }. 전역 S · 화면을 읽지 않아 Node 단위 시험으로 확인.
 * 화면 쪽 computeQuality (mapping.js) 가 S 로 D 를 만들어 부름. */
const LIMITS = { lat: [-90, 90], lon: [-180, 180], eas: [-20, 1500], gs: [-20, 1500], alt_msl: [-500, 20000], alt_wgs: [-500, 20000], radalt: [-5, 3000],
  wow_n: [0, 1], wow_l: [0, 1], wow_r: [0, 1], brake: [0, 1], cas: [-20, 1500], tas: [-20, 2500], mach: [-0.05, 5], aoa: [-90, 90], aos: [-90, 90],
  pitch: [-90, 90], roll: [-180, 180], hdg: [-180, 360], vs: [-200, 200], nz: [-10, 15], oat: [-90, 80] };
const CIRCULAR = new Set(['hdg', 'wdir', 'roll', 'lon', 'trk', 'cmd_hdg', 'cmd_roll']);      // 0.99.0 방위 · 롤 명령도
const qualityFmt = t => isFinite(t) ? f(t, 1) + ' s' : '-';      // fmt 를 안 주면 (시험) 초
/* 신호 하나 점검의 단계 (0.94.4, qualitySignalRowOn 에서 떼어 냄, 기술 부채 §39 항목 7, 점검 그대로)
 * qsGaps: 공백 · 주기 흔들림 (레이더 고도 측정 상한 넘어 뺀 구간은 rcN 으로 따로) · qsRange: 물리 범위(LIMITS) 밖
 * qsIcd: ICD 최소 · 최대 밖 · qsSpikes: 앞뒤로 크게 튀었다 돌아오는 점 */
function qsGaps(D, k, s) {
  const T = s.t, Y = s.v, n = s.n, gapT = Math.max(5 * (s.mdt || 0), 0.5), o = { gaps: 0, gapSum: 0, longest: 0, longAt: NaN, jit: 0, normal: 0, rcN: 0 };
  // 0.89.0: 레이더 고도 측정 상한(raMax)을 넘어 뺀 구간은 공백으로 치지 않음 (높이 올라가면 늘 생기는 헛경고)
  const rc = D.raCut && D.raCut[k] ? D.raCut[k].segs : null;
  for (let i = 1; i < n; i++) {
    const d = T[i] - T[i - 1];
    if (d > gapT && rc && rc.some(g => g.t0 >= T[i - 1] - 1e-9 && g.t1 <= T[i] + 1e-9)) { o.rcN++; continue; }
    if (d > gapT && !(s.deduped && Y[i] === Y[i - 1])) { o.gaps++; o.gapSum += d; if (d > o.longest) { o.longest = d; o.longAt = T[i - 1]; } }
    else if (d > 0 && !s.deduped) { o.normal++; if (d < 0.5 * s.mdt || d > 1.5 * s.mdt) o.jit++; }
  }
  return o;
}
function qsRange(k, s) {
  const lim = LIMITS[k]; let oor = 0, firstOor = NaN;
  if (lim) for (let i = 0; i < s.n; i++) if (s.v[i] < lim[0] || s.v[i] > lim[1]) { oor++; if (!isFinite(firstOor)) firstOor = s.t[i]; }
  return { lim, oor, firstOor };
}
function qsIcd(D, k, s) {      // ICD 최소 · 최대 (ICD 단위 → 분석 단위로 바꿔 비교)
  const icdLim = D.icdLim ? D.icdLim(k) : null, o = { icdLim, icdOor: 0, icdAt: NaN, icdMax: NaN };      // [lo, hi, 단위] (화면 쪽 qualityIcdLim)
  if (!icdLim) return o;
  const [lo, hi] = icdLim, tol = (hi - lo) * 1e-6, mid = (lo + hi) / 2;
  for (let i = 0; i < s.n; i++) {
    const y = s.v[i]; if (!(y < lo - tol || y > hi + tol)) continue;
    o.icdOor++; if (!isFinite(o.icdAt)) o.icdAt = s.t[i];
    if (!isFinite(o.icdMax) || Math.abs(y - mid) > Math.abs(o.icdMax - mid)) o.icdMax = y;
  }
  return o;
}
function qsSpikes(k, s) {      // 튐: 차분의 상위 1% 크기의 10배 넘게 튀었다 돌아오는 점 (0.99.0: 앞뒤 값 차이가 튄 크기의 절반 아래여야 함. 계단 명령은 튐 아님)
  const Y = s.v, n = s.n, o = { spikes: 0, spikeAt: NaN };
  if (!(s.kind === 'cont' && n > 20)) return o;
  // 방위·풍향·롤각·경도는 한 바퀴 도는 값: 359.9° → 0.1° 는 0.2° 차이 (튐 아님, v0.29)
  const dif = CIRCULAR.has(k) ? (p, q) => ((p - q + 540) % 360) - 180 : (p, q) => p - q;
  const st = Math.max(1, Math.floor(n / 20000)), ds = [];
  for (let i = 1; i < n; i += st) ds.push(Math.abs(dif(Y[i], Y[i - 1])));
  ds.sort((p, q) => p - q);
  const thr = 10 * (ds[Math.floor(ds.length * 0.99)] || ds[ds.length - 1] || 0);
  if (thr > 0) for (let i = 1; i < n - 1; i++) {
    const a = dif(Y[i], Y[i - 1]), b = dif(Y[i + 1], Y[i]);
    if (Math.abs(a) > thr && Math.abs(b) > thr && Math.sign(a) !== Math.sign(b) && Math.abs(dif(Y[i + 1], Y[i - 1])) < 0.5 * Math.min(Math.abs(a), Math.abs(b))) { o.spikes++; if (!isFinite(o.spikeAt)) o.spikeAt = s.t[i]; }
  }
  return o;
}
/* 신호 하나 점검 → 표 한 줄 (시간 칸 빔 · 범위 · 역순 · 중복 · 공백 · 흔들림 · 튐 · ICD 범위) */
function qualitySignalRowOn(D, k, s) {
  const fmt = D.fmt || qualityFmt, n = s.n;
  const { gaps, gapSum, longest, longAt, jit, normal, rcN } = qsGaps(D, k, s), { lim, oor, firstOor } = qsRange(k, s);
  const { icdLim, icdOor, icdAt, icdMax } = qsIcd(D, k, s), { spikes, spikeAt } = qsSpikes(k, s);
  const missP = s.missT / Math.max(1, n + s.missT) * 100, jitP = normal ? jit / normal * 100 : 0;
  const issues = [];
  let st = '정상';
  const bump = lv => { if (lv === '경고' || (lv === '주의' && st === '정상')) st = lv; };
  if (missP > 5) { issues.push(`시간 칸 빔 ${f(missP, 1)}%`); bump('경고'); } else if (s.missT) { issues.push(`시간 칸 빔 ${s.missT}개`); bump('주의'); }
  if (oor) { issues.push(`범위 밖 ${oor}개 (${lim[0]}~${lim[1]}, 처음 ${fmt(firstOor)})`); bump('경고'); }
  if (s.back) { issues.push(`시간 역순 ${s.back}곳 (정렬해서 사용)`); bump('경고'); }
  if (s.dup) { issues.push(`같은 시각 중복 ${s.dup}개`); bump('주의'); }
  if (gaps) { issues.push(`공백 ${gaps}곳, 합 ${f(gapSum, 1)} s, 최대 ${f(longest, 1)} s (${fmt(longAt)})`); bump(longest > 5 ? '경고' : '주의'); }
  if (rcN) issues.push(`측정 상한 넘어 뺀 구간 ${rcN}곳 (공백 아님)`);
  if (jitP > 10) { issues.push(`주기 흔들림 ${f(jitP, 0)}%`); bump('주의'); }
  if (spikes) { issues.push(`튐 ${spikes}개 (처음 ${fmt(spikeAt)})`); bump('주의'); }
  if (icdOor) { issues.push(`ICD 범위 ${+icdLim[0].toPrecision(6)}~${+icdLim[1].toPrecision(6)}${icdLim[2] ? ' ' + icdLim[2] : ''} 밖 ${icdOor.toLocaleString()}개 (처음 ${fmt(icdAt)}, 가장 먼 값 ${+icdMax.toPrecision(6)})`); bump('주의'); }
  return { item: '신호', sig: s.label, value: `${n.toLocaleString()}개 · ${f(s.hz, 2)} Hz`, status: st, note: issues.join(' / ') || '이상 없음' };
}
function qcRollOn(D, add, fmt) {     // 이착륙 활주 중 GS 공백 · GS 적분 ↔ 위치 직선거리
  const g = D.grid;
  for (const e of [...D.ev.TO, ...D.ev.LD]) {
    const gp = e.type === 'to' ? gsGapOn(g, D.cfg, e.R, e.L) : gsGapOn(g, D.cfg, e.D, e.E);
    if (gp.filled || gp.lost) add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 활주 중 GS 공백`, gp.none ? 'GS 값 없음' : `직선 보간 ${f(gp.filled, 1)} s${gp.lost ? ` · 빠짐 ${f(gp.lost, 1)} s` : ''}`, gp.lost ? '경고' : '주의',
      gp.none ? '활주 동안 GS 가 하나도 없어 GS 적분 거리를 계산하지 못했습니다. 위경도 직선거리를 쓰세요.' : gp.lost ? `${D.cfg.gsBridge} 초보다 긴 공백은 거리에서 빠졌습니다. 위경도 직선거리와 비교하세요.` : `GS 가 끊긴 동안 앞뒤 값을 직선으로 이어 적분했습니다 (최대 ${D.cfg.gsBridge} 초).`);
    if (!isFinite(e.rollGS) || !isFinite(e.rollGeo) || e.rollGeo < 20) continue;
    const dp = (e.rollGS - e.rollGeo) / e.rollGeo * 100;
    add('교차', `${e.type === 'to' ? '이륙' : '착륙'} #${e.k} 지상활주 거리`, `GS 적분 ${f(e.rollGS, 1)} m / 직선 ${f(e.rollGeo, 1)} m (${dp > 0 ? '+' : ''}${f(dp, 1)}%)`,
      Math.abs(dp) > 5 ? '주의' : '정상', Math.abs(dp) > 5 ? 'GS 단위·시간 보정·위치 잡음 또는 휘어진 활주를 확인하세요.' : 'GS 적분과 위치 변화가 맞음');
  }
}
function qcGnssOn(D, add, fmt) {     // GNSS 위성 수 · HDOP 나쁜 구간 (활주와 겹치면 경고)
  // v0.78.0 GNSS 품질 (gnss.js, 위성 수 · HDOP 열이 있을 때): 나쁜 구간이 이착륙 활주와 겹치면 경고 (위치로 본 거리 · 접지 위치에 영향)
  const GQ = gnssOn(D);
  if (GQ) {
    const nv = (x, d) => isFinite(x) ? f(x, d) : '-', rolls = [...D.ev.TO.map(e => [e.R, e.L, `이륙 #${e.k}`]), ...D.ev.LD.map(e => [e.D, e.E, `착륙 #${e.k}`])];
    add('GNSS', '위성 수 · HDOP (자료 전체)', `위성 최소 ${nv(GQ.satMin, 0)} · HDOP 최대 ${nv(GQ.hdopMax, 1)} (평균 ${nv(GQ.hdopMean, 2)}) · 값 있는 칸 ${f(100 * GQ.cover, 0)}%`,
      GQ.segs.length ? '주의' : '정상', GQ.segs.length ? `나쁜 구간 ${GQ.segs.length}곳, 합 ${f(GQ.badDur, 1)} s (위성 < ${GQ.minSat} 또는 HDOP > ${GQ.maxHdop}, ${D.cfg.gnssMinDur} s 이상)` : `위성 ${GQ.minSat}개 이상 · HDOP ${GQ.maxHdop} 이하 유지`);
    for (const x of GQ.segs.slice(0, 30)) {
      const hit = rolls.filter(([a, b]) => isFinite(a) && isFinite(b) && x.s <= Math.max(a, b) && x.e >= Math.min(a, b)).map(r => r[2]);
      add('GNSS', `나쁜 구간 ${fmt(x.t0)}~${fmt(x.t1)}`, `${f(x.dur, 1)} s · 위성 최소 ${nv(x.satMin, 0)} · HDOP 최대 ${nv(x.hdopMax, 1)}`, hit.length ? '경고' : '주의',
        hit.length ? `${hit.join(' · ')} 활주와 겹침: 위경도로 본 직선거리 · 접지 위치를 믿기 어렵습니다 (GS 적분 거리를 쓰세요). 위치 불확도는 HDOP 만큼 커집니다.`
          : '이 동안 위치 · 위경도로 계산한 값(경로 · 공역)을 조심하세요.',
        { t0: x.t0, t1: x.t1, keys: ['nsat', 'hdop'].filter(k => D.sig[k]) });      // 0.90.1: 눌러서 그 구간 그래프
    }
    if (GQ.segs.length > 30) add('GNSS', `나쁜 구간 나머지 ${GQ.segs.length - 30}곳`, '', '주의', '분석 기록 results.gnss 에 모두 있습니다.');
  }
}
function qcWowRadaltOn(D, add, fmt) {     // WOW ↔ 레이더 고도
  const g = D.grid, V = D.grid.v;
  if (V.radalt && D.ev) {
    let onHigh = 0, airLow = 0;
    for (let i = 0; i < g.N; i++) {
      const r = V.radalt[i]; if (!isFinite(r)) continue;
      if (D.ev.st[i] === 1 && r > 5) onHigh++;
      if (D.ev.st[i] === 0 && r < 0.3 && isFinite(V.gs?.[i]) && V.gs[i] > 60) airLow++;
    }
    add('교차', 'WOW ↔ 레이더 고도', `지상인데 RA > 5 m: ${f(onHigh * g.dt, 1)} s · 공중인데 RA < 0.3 m: ${f(airLow * g.dt, 1)} s`,
      onHigh * g.dt > 2 || airLow * g.dt > 5 ? '주의' : '정상', onHigh * g.dt > 2 || airLow * g.dt > 5 ? 'WOW 값(접지=?)·레이더 고도 오프셋을 확인하세요.' : 'WOW와 레이더 고도가 맞음');
  }
}
function qcAltRefOn(D, add, fmt) {     // 해발고도 ↔ WGS-84 고도
  const g = D.grid, V = D.grid.v;
  if (V.alt_msl && V.alt_wgs) {
    let n = 0, m = 0, m2 = 0;
    for (let i = 0; i < g.N; i += 5) { const d = V.alt_wgs[i] - V.alt_msl[i]; if (isFinite(d)) { n++; m += d; m2 += d * d; } }
    if (n) { m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m)); add('교차', '해발고도 ↔ WGS-84 고도', `차이 평균 ${f(m, 1)} m, 표준편차 ${f(sd, 1)} m`, sd > 30 ? '주의' : '정상', sd > 30 ? '두 고도의 차이가 크게 흔들립니다(기압고도 설정·GPS 품질 확인).' : '평균 차이는 지오이드 높이 등 고정 차이'); }
  }
}
function qcWowFlipsOn(D, add, fmt) {     // WOW 변화 횟수 (떨림)
  for (const [k, nm] of WHEELS) {
    const s = D.sig[k]; if (!s) continue;
    let tr = 0; for (let i = 1; i < s.n; i++) if (s.v[i] !== s.v[i - 1]) tr++;
    const exp = 2 * Math.max(1, D.ev.TO.length + D.ev.LD.length);
    add('교차', `WOW ${nm} 변화 횟수`, `${tr}회 (이착륙 ${D.ev.TO.length + D.ev.LD.length}회)`, tr > exp + 10 ? '주의' : '정상', tr > exp + 10 ? '센서 떨림이 많습니다. 유지시간(디바운스) 설정을 확인하세요.' : '');
  }
}
function qcModeGapOn(D, add, fmt) {     // 비행 중 조종방식 기록 없음
  const g = D.grid, V = D.grid.v;
  if (D.modes && V.mode) {
    let miss = 0; for (let i = 0; i < g.N; i++) if (D.ev.st[i] === 0 && !isFinite(V.mode[i])) miss++;
    if (miss) add('교차', '비행 중 조종방식 기록 없음', `${f(miss * g.dt, 1)} s`, '주의', '조종방식 시간표 합계가 비행시간보다 짧아집니다.');
  }
}
function qcAirspaceOn(D, add, fmt) {     // 공역 이탈
  for (const r of D.airspace ? D.airspace() : []) add('공역', r.a.name || '공역', r.tOut ? `벗어남 ${f(r.tOut, 1)} s (${r.segs}번)` : '벗어나지 않음', r.tOut ? '주의' : '정상',
    r.tOut
        ? [`처음 ${fmt(r.firstOut)}`, r.maxLat ? `수평 최대 ${f(r.maxLat, 0)} m (${fmt(r.maxLatT)})` : '', r.maxUp ? `상한 초과 최대 ${f(r.maxUp, 0)} m (${fmt(r.maxUpT)})` : '', r.maxDn ? `하한 아래 최대 ${f(r.maxDn, 0)} m (${fmt(r.maxDnT)})` : ''].filter(Boolean).join(' · ')
        : `비행 중 ${f(r.nAir * D.grid.dt, 0)} s 점검${r.alt ? (r.alt === 'alt_wgs' ? ' (WGS-84 타원체고로 비교: 해발과 수십 m 차이 가능)' : '') : ' (고도 없음: 수평만)'}`);
}
function qcEmptyOn(D, add, fmt) {     // 값 0개 열
  for (const x of D.emptySig || []) add('신호', x, '값 0개', '경고', '이 열에서 숫자로 읽은 값이 없습니다(소수점 쉼표·글자·빈 칸?). 열 지정과 CSV 형식을 확인하세요.');
  for (const x of D.sigNote || []) add('신호', x.sig, x.value, '주의', x.msg);      // 0.90.8: 파생 신호 알림 (params.js derivedSigsOn notes)
}
function qcLandingOn(D, add, fmt) {     // 착륙 접지 하중 · 바운스 · 활주 끝
  for (const e of D.ev.LD) { const c = D.cfg;
    if (e.nzPk >= c.nzHard) add('교차', `착륙 #${e.k} 접지 하중`, `nz ${f(e.nzPk, 2)} g`, '주의', `접지 하중이 ${c.nzHard} g 이상입니다(하드랜딩 의심).`);
    if (e.bounce && e.bounce.maxAir > 1) add('교차', `착륙 #${e.k} 바운스`, `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중`, '주의', '1초 넘게 공중에 뜬 바운스입니다. WOW·레이더 고도로 실제 접지인지 확인하세요.');
    if (e.rollTrunc) add('교차', `착륙 #${e.k} 활주 끝`, '판정 못 함', '주의', `자료가 끝났거나 GS 가 없어 ${D.cfg.stopGs} km/h 아래로 내려간 때를 찾지 못했습니다. 착륙 지상활주 거리·시간은 실제보다 짧을 수 있습니다.`);
  }
}
const QC_CHECKS = [qcRollOn, qcGnssOn, qcWowRadaltOn, qcAltRefOn, qcWowFlipsOn, qcModeGapOn, qcAirspaceOn, qcEmptyOn, qcLandingOn];
/* 0.96.1 (대용량): 신호 하나 · 점검 묶음 하나마다 멈출 수 있는 판 (analyze.js 가 사이사이 화면에 양보). 결과는 qualityOn 과 같음 */
/** @param {FtaData} D */
function* qualitySteps(D) {
  const rows = [], fmt = D.fmt || qualityFmt, add = (item, sig, value, status, note = '', go) => rows.push(Object.assign({ item, sig, value, status, note }, go ? { go } : {}));
  for (const [k, s] of Object.entries(D.sig)) if (!s.derived) { rows.push(qualitySignalRowOn(D, k, s)); yield; }
  for (const fn of QC_CHECKS) { fn(D, add, fmt); yield; }     // v0.82.12 (기술 부채 §32 안 4): 점검 묶음마다 함수 하나, 순서 = 화면 · 기록 줄 순서
  for (const fx of D.extra || []) fx(add);        // 이중 계통 · 유효 비트 (redund.js redQuality · validity.js vbQuality, 화면 쪽이 넘김)
  const warn = rows.filter(r => r.status === '경고').length, caution = rows.filter(r => r.status === '주의').length;
  return { rows, summary: { warn, caution, items: rows.length } };
}
/** @param {FtaData} D */
function qualityOn(D) { const it = qualitySteps(D); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
