'use strict';
/* 4. 이착륙 상세 · 5. 조종방식 · 비행시간표 · 6. 정보 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 4. 이착륙 상세 ---------- */
function renderEvtSelect() {
  const opts = [...S.ev.TO.map((e, i) => `<option value="to:${i}">이륙 #${e.k}  (${fmtT(e.pts.L.t)})</option>`),
    ...S.ev.LD.map((e, i) => `<option value="ld:${i}">착륙 #${e.k}  (${fmtT(e.pts.D.t)})</option>`)];
  $('#evtSel').innerHTML = opts.join('') || '<option value="">WOW 변화가 없습니다</option>';
}
function renderEvt() {
  const v = $('#evtSel').value;
  $('#evtTko').hidden = !/^to:/.test(v); $('#evtAcc').hidden = !/^ld:/.test(v); $('#evtAcW').hidden = !v; accAcFill();
  if (!v) { $('#evtKpi').innerHTML = ''; $('#evtVd').innerHTML = ''; return; }
  const [ty, i] = v.split(':');
  const e = ty === 'to' ? S.ev.TO[+i] : S.ev.LD[+i];
  const g = S.grid, G = e.rwy;
  const rowsK = [];
  const sec = t => rowsK.push(`<tr><th colspan="2">${t}</th></tr>`);
  const kv = (k, val, u = '') => rowsK.push(`<tr><td>${k}</td><td class="num">${val}${u ? ' ' + u : ''}</td></tr>`);
  const rwyName = G ? (e.dir > 0 ? G.n1 : G.n2) : '';
  const rp = p => p && isFinite(p.along) ? `${f(p.along, 1)} m / ${p.cross >= 0 ? '우' : '좌'} ${f(Math.abs(p.cross), 1)} m` : '-';
  // v0.82.13 (기술 부채 §32 안 5): 결과 표 · 지점 표 · 위치도 · 시간 그래프를 함수로 나눔 (화면 그대로)
  const K = { sec, kv, rp, rwyName };
  let keys, names;
  if (e.type === 'to') { evtKpiTo(e, K); keys = ['R', 'L', 'C']; names = ['이륙시작', '이륙', '이륙완료']; }
  else { evtKpiLd(e, K); keys = ['A', 'D', 'E']; names = ['접근 기준높이', '접지', '착륙활주 끝']; }
  if (!G) rowsK.push(`<tr><td colspan="2" class="hint">${allRunways().length ? '이 이벤트 위치 근처(중심선 300 m 이내)에 등록된 활주로가 없습니다.' : '분석 설정에서 활주로 양 끝 좌표를 넣으면 시단 거리·중심선 편차가 나옵니다.'}</td></tr>`);
  rowsK.push(...evtUncRows(e));
  $('#evtKpi').innerHTML = rowsK.join('');
  $('#evtVd').innerHTML = evtVdTiles(e);
  evtPtsTable(e, keys, names, G);
  // 창 범위
  // v0.64 (사용자 요청): 이착륙 탭의 모든 그래프 = 경로 · 높이 그림 구간 (이륙: 자동이륙 시작 → 반대쪽 EOR + 216 m, 착륙: 진입 EOR − 216 m → 정지)
  const { i0, i1 } = evtPlotRange(e);      // v0.65: evtgeom.js evtPlotRangeOn — 분석 기록 plotRange 와 같은 함수
  const range = [g.t[i0], g.t[i1]];
  evtTrackPlot(e, i0, i1);
  evtTsPlot(e, i0, i1, range, G, rwyName);
  renderSideProfile(e, i0, i1);
  renderEvtWind(e, i0, i1);
  renderEvtPerf(e);      // 0.97.0: 성능 해석 6칸 (MATLAB fta_plot 'perf' 와 같은 그림)
}
function evtWeightSec(e, sec, kv) {     // 중량 (이륙 시작 · 접지 시각): 이륙 · 착륙 같은 표
  const c = S.cfg;
{ const Wt = evWeight(e); if (Wt.parts.length || Wt.base > 0) { sec(`중량 (${e.type === 'to' ? '이륙 시작' : '접지'} 시각, kg)`);
  kv('전체 중량 = 기준중량 + 임무장비 + 연료 + 제빙액', isFinite(Wt.w) ? `<b>${f(Wt.w, 1)}</b>` : Wt.why); kv('기준중량 (기체 제원)', Wt.base > 0 ? f(Wt.base, 1) : '입력 필요');
  for (const x of Wt.pays) kv(`└ ${x.n} (입력)`, f(x.v, 1));
  for (const x of Wt.parts) kv(`└ ${x.n}`, isFinite(x.held) ? `${f(x.v, 1)} <span class="hint">(그 시각 기록이 없어 ${esc(fmtT(x.held))} 기록 값)</span>` : f(x.v, 1));      // 0.92.1
  const lim = +(e.type === 'to' ? c.acMtow : c.acMlw); if (lim > 0 && isFinite(Wt.w)) kv(e.type === 'to' ? '최대이륙중량 대비' : '설계착륙중량 대비', `${f(Wt.w / lim * 100, 1)} % (여유 ${f(lim - Wt.w, 1)} kg)`); } }
}
function evtKpiTo(e, K) {     // 이륙 결과 표
  const { sec, kv, rp, rwyName } = K, c = S.cfg, g = S.grid, G = e.rwy;
  $('#evtTitle').textContent = `이륙 #${e.k} 결과`;
  const RN = { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: `GS > ${c.rollGs} km/h` };
  { const TI = toInfo(e), dd = x => `<b>${f(x.gs, 1)}</b> / ${f(x.geo, 1)}`;
    sec(`이륙 정보 (${TI.aName} 기준, GS 적분 / 위경도 직선, m)`);
    kv(`기준점 (${TI.aName}) 시각`, fmtT(g.t[TI.a]));
    kv(`지상활주 거리 (${TI.main.src} 떨어질 때까지, ${fmtT(TI.main.t)})`, dd(TI.main), 'm');
    kv(`RALT ${PROF_H} m 도달 거리${TI.r15 ? ` (${fmtT(TI.r15.t)})` : ''}`, TI.r15 ? dd(TI.r15) : S.sig.radalt ? `RALT ${PROF_H} m 못 찾음` : '레이더 고도 열 없음', TI.r15 ? 'm' : '');
    kv(`기준점 (${TI.aName}) ↔ 활주로 EOR`, TI.hold ? `${TI.hold.end} 끝에서 활주로 방향 <b>${f(TI.hold.along, 1)}</b> m · 직선 ${f(TI.hold.direct, 1)} m · 중심선 ${TI.hold.cross >= 0 ? '우' : '좌'} ${f(Math.abs(TI.hold.cross), 1)} m` : '활주로 좌표 필요 (설정 → 활주로)'); }
  sec('지상활주');
  kv('이륙 시작 기준 (사용)', RN[e.rollUsed] || '찾지 못함(이륙 시점 사용)');
  if (S.sig.brake) kv('브레이크 해제 값', e.brakeAuto ? `${e.brakeRel} (설정 ${c.brakeRel} 과 달라 이륙 순간 값으로 자동)` : `${e.brakeRel}`);
  for (const o of ['brake', 'mode', 'gs']) kv(`└ ${RN[o]} 시점`, e.pts['r_' + o] ? `${fmtT(e.pts['r_' + o].t)} (이륙 ${f(e.pts.L.t - e.pts['r_' + o].t, 1)} s 전)` : (o === 'mode' && c.atoMode === '' ? '방식 미지정' : '-'));
  kv('지상활주 시간', f(e.rollT, 2), 's');
  kv('지상활주 거리 (GS 적분 / 직선)', `${f(e.rollGS, 1)} / ${f(e.rollGeo, 1)}`, 'm');
  sec('바퀴별 이륙 (지상→공중)');
  for (const [k, nm] of WHEELS) if (S.sig[k]) kv(`${nm} 떨어짐`, e.wh[k] ? `${fmtT(e.wh[k].t)} · GS ${f(e.wh[k].gs, 1)} · EAS ${f(e.wh[k].eas, 1)}` : '-');
  kv('이륙 (모든 바퀴 공중) GS / EAS', `${f(e.pts.L.gs, 1)} / ${f(e.pts.L.eas, 1)}`, 'km/h');
  sec('이륙완료');
  kv('기준', `${e.href} ≥ ${c.toHeight} m`);
  kv('이륙~이륙완료 시간', f(e.airT, 2), 's');
  kv('이륙~이륙완료 거리 (GS 적분 / 직선)', `${f(e.airGS, 1)} / ${f(e.airGeo, 1)}`, 'm');
  kv(e.rollUsed === 'brake' ? '총 이륙거리 (브레이크 해제~이륙완료)' : '총 이륙거리 (이륙시작~이륙완료)', `${f(e.totGS, 1)} / ${f(e.totGeo, 1)}`, 'm');
  evtWeightSec(e, sec, kv);
  attSec(e, sec, kv);
  if (usarOn()) { const sp = evSpeeds(e), L = usarLims();
    sec(`속도 (km/h, ${sp.src ? esc(S.sig[sp.src].label) : '대기속도 열 없음'} · ${asCalTxt()})`);
    kv(`기수 들기 VR (USAR 51(a)${isFinite(L.vr.v) ? ' ≥ ' + L.vr.v : ''})`, S.sig.pitch ? (isFinite(sp.vr) ? `${f(sp.vr, 1)} · ${fmtT(sp.tR)} (피치 +${c.vrPitch}°)` : '피치가 안 들려 못 찾음') : '피치각 열 없음', 'km/h');
    kv('이륙 순간 VLOF', f(sp.vlof, 1), 'km/h');
    kv(`이륙완료 높이 V15m (USAR 51(b)${isFinite(L.v15.v) ? ' ≥ ' + L.v15.v : ''})`, f(sp.v15, 1), 'km/h'); }
  kv('이륙완료 위도 / 경도', e.pts.C ? `${f(e.pts.C.lat, 6)} / ${f(e.pts.C.lon, 6)}` : '찾지 못함');
  if (G) {
    sec(`활주로 ${esc(rwyName)} 기준 (시단에서 거리 / 중심선 편차)`);
    kv('이륙 시작', rp(e.pts.R)); kv('이륙', rp(e.pts.L)); kv('이륙완료', rp(e.pts.C));
    kv('이륙 시 남은 활주로', f(G.len - e.pts.L.along, 1), 'm');
    kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
  }
}
function evtKpiLd(e, K) {     // 착륙 결과 표
  const { sec, kv, rp, rwyName } = K, c = S.cfg, G = e.rwy;
  $('#evtTitle').textContent = `착륙 #${e.k} 결과`;
  sec('접근');
  kv('접근 기준', `${e.href} ${c.ldHeight} m 통과`);
  kv('기준높이~접지 시간', f(e.airT, 2), 's');
  kv('기준높이~접지 거리 (GS 적분 / 직선)', `${f(e.airGS, 1)} / ${f(e.airGeo, 1)}`, 'm');
  sec(`접지 (${c.tdRef === 'mainBoth' ? '주륜 둘 다' : c.tdRef === 'any' ? '아무 바퀴' : '주륜 중 먼저'} 닿은 시점)`);
  kv('접지 시각', fmtT(e.pts.D.t));
  kv('접지 위도 / 경도', `${f(e.pts.D.lat, 6)} / ${f(e.pts.D.lon, 6)}`);
  kv('접지 GS / EAS', `${f(e.pts.D.gs, 1)} / ${f(e.pts.D.eas, 1)}`, 'km/h');
  kv(`접지 직전 ${c.sinkWin}s 평균 강하율`, `${f(e.sink, 2)}${sinkTag(e.sink)}`, 'm/s');
  if (S.sig.nz) kv('접지 하중 (접지 −0.5~+1 s 최대 nz)', `${f(e.nzPk, 2)}${e.nzPk >= c.nzHard ? ' <b style="color:var(--bad)">하드랜딩 의심</b>' : ''}`, 'g');
  kv('바운스(튐)', e.bounce && e.bounce.n ? `${e.bounce.n}회, 최대 ${f(e.bounce.maxAir, 2)} s 공중` : '없음');
  { const dy = ldDyn(e);          // USAR 75(c) (usar2.js, v0.52)
    if (dy && dy.porp) kv(`퍼포이징 (피치 ±${dy.porp.amp}° 오르내림)`, `${dy.porp.swings}번 = ${dy.porp.cycles}주기, 최대 ${f(dy.porp.maxPP, 1)}°`);
    if (dy && dy.gloop) kv('지상 루프 (기수 변화율 / 활주로 방향 차이 최대)', `${f(dy.gloop.rate, 1)} °/s / ${f(dy.gloop.dev, 1)}°`); }
  for (const [k, nm] of WHEELS) if (S.sig[k]) kv(`${nm} 접지`, e.wh[k] ? `${fmtT(e.wh[k].t)} (접지 +${f(e.wh[k].t - e.pts.D.t, 2)} s)` : '-');
  sec('착륙 지상활주');
  kv('끝 기준', `GS < ${c.stopGs} km/h`);
  kv('지상활주 시간', f(e.rollT, 2), 's');
  kv('지상활주 거리 (GS 적분 / 직선)', `${f(e.rollGS, 1)} / ${f(e.rollGeo, 1)}`, 'm');
  kv(`완전 정지 (GS < ${c.fullStopGs} km/h 1 s, 활주 끝 뒤 20 s 안)`, e.stop ? `${fmtT(e.stop.t)} · 접지~정지 ${f(e.stop.rollGS, 1)} m` : '없음 (택시로 이어짐)');
  if (e.stop) kv(`착륙거리 (기준높이~완전 정지, ${usarOn() ? 'USAR 75' : '14 CFR 25.125'} 방식)`, f(e.stop.totGS, 1), 'm');
  evtWeightSec(e, sec, kv);
  attSec(e, sec, kv);
  if (usarOn()) { const sp = evSpeeds(e), dc = dirCtl(e);
    sec(`속도 (km/h, ${sp.src ? esc(S.sig[sp.src].label) : '대기속도 열 없음'} · ${asCalTxt()})`);
    kv(`${c.ldHeight} m 통과 / 통과 전 ${c.apprWin} s 최소 (USAR 75(a) ≥ VREF${+c.acVref > 0 ? ' ' + c.acVref : ''})`, `${f(sp.vgate, 1)} / ${f(sp.vapp, 1)}`, 'km/h');
    kv('접지', f(sp.vtd, 1), 'km/h');
    if (dc) kv(`접지~GS ${f(dc.gs50, 0)} km/h(50 %) 최대 중심선 편차 (USAR 233(b))`, isFinite(dc.max) ? `${dc.max >= 0 ? '우' : '좌'} ${f(Math.abs(dc.max), 1)}${dc.reached ? '' : ' (50 % 까지 못 줄음)'}` : '-', 'm'); }
  if (G) {
    sec(`활주로 ${esc(rwyName)} 기준 (시단에서 거리 / 중심선 편차)`);
    kv('접지 지점', rp(e.pts.D));
    for (const [k, nm] of WHEELS) if (e.wh[k]) kv(`└ ${nm} 접지 지점`, rp(e.wh[k]));
    kv('착륙활주 끝', rp(e.pts.E));
    kv('정지 후 남은 활주로', f(G.len - e.pts.E.along, 1), 'm');
    kv('지상활주 중 최대 중심선 편차', isFinite(e.maxCross) ? `${e.maxCross >= 0 ? '우' : '좌'} ${f(Math.abs(e.maxCross), 1)}` : '-', 'm');
  }
}
function evtPtsTable(e, keys, names, G) {     // 주요 지점 표
  const cols = [['시각', p => fmtT(p.t)], ['위도', p => f(p.lat, 6)], ['경도', p => f(p.lon, 6)], ['GS', p => f(p.gs, 1)], ['EAS', p => f(p.eas, 1)],
    ['RA m', p => f(p.radalt, 1)], ['MSL m', p => f(p.alt_msl, 1)],
    ...WHEELS.filter(([k]) => S.sig[k]).map(([k, nm]) => ['WOW ' + nm, p => f(p[k], 0)]),
    ...(S.sig.brake ? [['브레이크 해제', p => f(p.brake, 0)]] : []),
    ...(G ? [['시단 거리 m', p => f(p.along, 1)], ['중심선 편차 m', p => f(p.cross, 1)]] : []),
    ['조종방식', p => esc(modeName(p.mode))]];
  $('#evtPts').innerHTML = `<tr><th>지점</th>${names.map(n => `<th>${n}</th>`).join('')}</tr>` +
    cols.map(([cn, fn]) => `<tr><td>${cn}</td>${keys.map(k => `<td class="num">${e.pts[k] ? fn(e.pts[k]) : '-'}</td>`).join('')}</tr>`).join('');
}
function evtTrackPlot(e, i0, i1) {     // 구간 위치도
  const g = S.grid;
  // 위치도
  const tr = trackTraces(i0, i1, 'phase', Math.max(1, Math.ceil((i1 - i0 + 1) / PATH_PTS)));
  if (tr.length) {
    tr.unshift(...rwyTraces());
    { const inR = p => p && p.t >= g.t[i0] && p.t <= g.t[i1], eR = Object.assign({}, e, { pts: Object.fromEntries(Object.entries(e.pts).filter(([, p]) => inR(p))), wh: Object.fromEntries(Object.entries(e.wh || {}).filter(([, p]) => inR(p))) });
      tr.push(...eventPointTraces([eR]), ...wheelPointTraces(eR)); }      // v0.64: 그림 구간 밖 지점(활주이동 중 이륙시작 등)은 빼고
    const lat0 = g.v.lat[e.type === 'to' ? e.L : e.D];
    const lay = Object.assign(geoLayout(lat0), { title: { text: '구간 위치 (색=비행구간)', font: { size: FIG_FONT.title } }, margin: { l: 70, r: 20, t: 40, b: 50 } });
    { const p = e.pts[e.type === 'to' ? 'L' : 'D'],       // 구간 위주 + 그 이착륙에 쓴 활주로(가까운 것)도 다 보이게 (0.84.3: 계산은 geo.js geoRangeOn)
        rw = shownRunways().filter(R => R === e.rwy || (p && isFinite(p.lat) && Math.min(hav(p.lat, p.lon, R.la1, R.lo1), hav(p.lat, p.lon, R.la2, R.lo2)) < R.len + 2000)),
        wm = Math.max(0, ...shownRunways().map(R => rwyWidthOf(R, S.cfg)), +S.cfg.rwyWidth || 45),
        r = geoRangeOn(g.v.lat, g.v.lon, i0, i1, rw, { frac: 0.58, minHalfM: Math.max(wm + 40, 150) });     // 앞뒤 8 % + 활주로 폭, 최소 150 m
      if (r) { lay.xaxis.range = r.x; lay.yaxis.range = r.y; lay.yaxis.constrain = lay.xaxis.constrain = 'range'; } }     // 0.80.2: 'domain' 이면 남북 활주로에서 그림 폭이 칸의 1/3
    mapImages(lay);
    clearNote($('#evtTrk'));
    drawPlot($('#evtTrk'), tr, lay);
  } else note($('#evtTrk'), '위도·경도 없음');
}
function evtTsPlot(e, i0, i1, range, G, rwyName) {     // 시간 그래프 (칸 · 축 배치는 편집기)
  const g = S.grid;
  // 시간 그래프
  const LAY = S.evtLay || EVT_LAYOUT;      // 칸·축 배치: 그래프 위 편집기로 바꿈 (v0.27, 저장됨)
  const keysTs = Object.keys(LAY).filter(k => S.sig[k]);
  const series = keysTs.map(k => Object.assign(sigSeries(k, 'raw', range), { panel: LAY[k][0], axis: LAY[k][1] }));
  const T = g.t.subarray(i0, i1 + 1), PD = Math.max(0, ...Object.values(LAY).map(v => +v[0] || 0)) + 1;      // 0.90.0: 시단 거리 칸 = 배치 맨 아래 다음 칸
  if (G && g.v.lat) {
    const pos = Array.from(T, (_, j) => rwyPos(G, g.v.lat[i0 + j], g.v.lon[i0 + j], e.dir));
    series.push({ key: 'along', panel: PD, axis: 'L1', name: `${rwyName} 시단에서 거리`, unit: 'm', T, Y: Float64Array.from(pos, p => p.along), color: FG() });
    series.push({ key: 'cross', panel: PD, axis: 'R1', name: '중심선 편차(+ 오른쪽)', unit: 'm', T, Y: Float64Array.from(pos, p => p.cross), color: '#d70015' });
  } else if (g.v.gs) {
    const base = e.type === 'to' ? e.R : e.D, cd = cumDist(i0, i1), off = cd[base - i0] || 0;
    series.push({ key: 'dist', panel: PD, axis: 'L1', name: e.type === 'to' ? '이륙시작 기준 이동거리' : '접지 기준 이동거리', unit: 'm', T, Y: Float64Array.from(cd, x => x - off), color: FG() });
  }
  { const vsx = series.find(x => x.key === 'vs'), k = vsx && (/^m\/s$/i.test(vsx.unit || '') ? 1 : /^(ft\/min|fpm)$/i.test(vsx.unit || '') ? 196.85 : 0);
    if (e.type === 'ld' && k) {      // 0.80.2 착륙 수직속도 칸: 강하율 주의 · 부적합 띠 (판정 줄 '강하율' 과 같은 기준, verdict.js sinkLim)
      const cau = +S.cfg.sinkCaution * k, war = sinkLim() * k;
      if (isFinite(cau) && isFinite(war) && war > cau) vsx.crit = [
        { lo: -war, hi: -cau, color: 'rgba(255,149,0,0.10)', label: `강하율 주의 ${f(cau / k, 2)} m/s`, ya: 'bottom' },
        { lo: -Infinity, hi: -war, color: 'rgba(255,59,48,0.10)', label: `부적합 ${f(war / k, 2)} m/s`, ya: 'top' }];
    } }
  $('#evtTs')._cur = { pts: [] };
  stackPlot($('#evtTs'), series, { rel: evtT0On(e), bands: false, events: eventMarks(e).filter(m => m.t >= range[0] && m.t <= range[1]), range, cursorEl: $('#evtCursor'), panelHeight: 170, xTop: S.xTop === 'none' ? 'hms' : S.xTop,
    marks: vdMarksOn(verdictData(), e) });      // 0.90.1 판정 지점 표시
  { const colOf = Object.fromEntries(series.map(x => [x.key, x.color])), work = JSON.parse(JSON.stringify(S.evtLay || EVT_LAYOUT)), edit = () => work;     // 0.94.6: 사본을 고쳐 viewSet 으로 넣음 (S.evtLay 주인 app.js)
    layoutAxisEd($('#evtAxEd'), { keys: () => Object.keys(LAY), pa: k => LAY[k], set: (k, p, ax) => { edit()[k] = [Math.min(PANEL_MAX, p), ax]; }, del: k => { delete edit()[k]; } },
      () => { viewSet('evtLay', work); renderEvt(); }, k => colOf[k]); }
}
/* rwyTraces(): geo.js (공역 + 실제 폭 활주로) */
/* v0.59: 이착륙 상세 맨 위 카드 — 이 이착륙의 판정 항목(값 · 기준 · 판정).
 * 0.77.3: 판정 기준이 없는 항목도 카드로 (회색 띠 '기준 없음', 전에는 아래 결과 표에만) — 카드 = 개요 판정 표의 그 이착륙 줄과 같은 항목 (확인할 것부터).
 *   카드를 누르면 개요 판정 표의 그 줄로 (숨긴 줄이면 '전체' 로 바꿔 보여 줌). 판정 항목이 하나도 없을 때만 핵심 거리 · 속도 카드
 * 판정은 왼쪽 색 띠 + 기호 + 글자 (색만으로 구분하지 않음), 숫자는 글자색 */
const VD_ICON = { ok: '✓', warn: '!', bad: '✕', hold: '?', na: '–' };
function evtVdTiles(e) {
  const idx = (e.type === 'to' ? S.ev.TO : S.ev.LD).indexOf(e), ORD = { bad: 0, hold: 1, warn: 2, ok: 3, na: 4 };
  const R = verdictRows().map((r, n) => Object.assign({ n }, r)).filter(r => r.type === e.type && r.idx === idx && r.val !== null)
    .sort((x, y) => (ORD[x.st] ?? 5) - (ORD[y.st] ?? 5) || x.n - y.n);
  const nNa = R.filter(r => r.st === 'na').length;
  const card = (lab, val, sub, col, go) => `<div class="vt${go ? ' vtgo' : ''}"${col ? ` style="--c:${col}"` : ''}${go ? ` data-vdrow="${go}" role="button" tabindex="0" title="눌러서 개요 판정 표의 이 줄 보기"` : ''}><span>${lab}</span><b>${val}</b><i>${sub}</i></div>`;
  if (!R.length) {        // 판정 항목이 없으면 핵심 숫자만
    const key = e.type === 'to'
      ? [['지상활주 거리', e.rollGS, 'm', 0], ['총 이륙거리', e.totGS, 'm', 0], ['이륙 GS', e.pts.L && e.pts.L.gs, 'km/h', 1]]
      : [['접지 GS', e.pts.D && e.pts.D.gs, 'km/h', 1], ['착륙 지상활주 거리', e.rollGS, 'm', 0], ['착륙거리 (기준높이~정지)', e.stop ? e.stop.totGS : NaN, 'm', 0]];
    return key.filter(([, v]) => Number.isFinite(v)).map(([lab, v, u, d]) => card(lab, `${f(v, d)} <small>${u}</small>`, '측정값', '')).join('');
  }
  return R.map(r => { const [t, col] = VD_ST[r.st] || VD_ST.na;
    return card(esc(r.item), `${r.val}${r.U !== null ? ` <small>± ${r.U}</small>` : ''}${r.unit ? ` <small>${esc(r.unit)}</small>` : ''}`,
      `${VD_ICON[r.st] || '–'} ${t}${r.lim && r.lim !== '-' ? ` · 기준 ${esc(r.lim)}` : ''}`, r.st === 'na' ? '' : col, `${r.type}:${r.idx}:${r.n}`); }).join('') +      // 기준 없음 = 색 띠 없음
    (nNa ? `<p class="vtna"><span>판정 기준이 없는 항목 <b>${nNa}개</b>. 기체 제원 · 합격 기준을 넣으면 합격 · 부적합으로 판정됩니다.</span>`
      + `<button class="btn sub" onclick="openCfgAt('#accBox')">합격 기준 넣기</button></p>` : '');      // 0.80: 카드 위 한 줄 안내 + 바로 가기
}
function wheelPointTraces(e) {
  const out = [], sym = { wow_n: 'circle-open', wow_l: 'triangle-left-open', wow_r: 'triangle-right-open' };
  for (const [k, nm] of WHEELS) {
    const p = e.wh[k]; if (!p || !isFinite(p.lat)) continue;
    const lbl = `${nm} ${e.type === 'to' ? '떨어짐' : '접지'}`;
    out.push({ type: 'scatter', mode: 'markers', name: lbl, x: [p.lon], y: [p.lat], hoverinfo: 'text',
      hovertext: [`${lbl}<br>${fmtT(p.t)}<br>GS ${f(p.gs, 1)} km/h${isFinite(p.along) ? `<br>시단 ${f(p.along, 1)} m, 편차 ${f(p.cross, 1)} m` : ''}`],
      marker: { symbol: sym[k], size: 11, color: FG(), line: { width: LINE_W.data } } });
  }
  return out;
}

/* ---------- 5. 조종방식 ---------- */
function renderModes() {
  const M = S.modes;
  if (!M) {
    $('#modeTable').innerHTML = '';
    note($('#modeGantt'), '비행조종방식 열을 지정하세요.');
    return;
  }
  $('#modeTable').innerHTML = `<tr><th>기록값</th><th title="이륙 지상활주 시작 판정에 사용">자동이륙</th><th>이름</th><th class="num">사용 시간</th><th class="num">전체 %</th><th class="num">비행 중 %</th><th class="num">구간 수</th></tr>` +
    M.values.map(v => {
      const s = M.stat[v];
      return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span>${S.sig.mode.labels[v] ? esc(S.sig.mode.labels[v]) : v}</td>
        <td style="text-align:center"><input type="radio" name="atoMode" data-ato="${v}"${S.cfg.atoMode !== '' && +S.cfg.atoMode === v ? ' checked' : ''}></td>
        <td><input type="text" data-mname="${v}" value="${esc(S.modeNames[v] || '')}" placeholder="${esc(modeName(v))}" style="width:130px"></td>
        <td class="num">${fmtDur(s.tot)}</td><td class="num">${f(100 * s.tot / M.allTot, 1)}</td><td class="num">${M.airTot ? f(100 * s.air / M.airTot, 1) : '-'}</td><td class="num">${s.n}</td></tr>`;
    }).join('') + `<tr><th>합계</th><th></th><th></th><th class="num">${fmtDur(M.allTot)}</th><th class="num">100</th><th class="num">비행 ${fmtDur(M.airTot)}</th><th></th></tr>`;
  const names = M.values.map(modeName);
  clearNote($('#modeGantt'));
  // 타임라인 (시간 = 가로축): 위 고도, 아래 비행구간·조종방식 막대
  const g = S.grid, data = [];
  const alt = S.sig.alt_msl ? 'alt_msl' : S.sig.alt_wgs ? 'alt_wgs' : S.sig.radalt ? 'radalt' : null;
  if (alt) { const s = S.sig[alt]; const [X, Y] = decim(s.t, s.v, 0, s.n); data.push({ type: 'scatter', mode: 'lines', x: X, y: Y, name: s.label, line: { color: sigColor(alt), width: LINE_W.data }, xaxis: 'x', yaxis: 'y2' }); }
  for (const v of M.values) {
    const x = [], y = [];
    for (const sg of M.segs) if (sg.val === v) { x.push(tx(g.t[sg.s]), tx(g.t[sg.e] + g.dt), null); y.push(modeName(v), modeName(v), null); }
    data.push({ type: 'scatter', mode: 'lines', x, y, name: modeName(v), line: { color: modeColor(v), width: LINE_W.band }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  for (const [pi, p] of PHASES.entries()) {
    const x = [], y = [];
    let s0 = -1;
    for (let i = 0; i <= g.N; i++) {
      const inn = i < g.N && S.ev.ph[i] === pi;
      if (inn && s0 < 0) s0 = i;
      if (!inn && s0 >= 0) { x.push(tx(g.t[s0]), tx(g.t[i - 1] + g.dt), null); y.push('비행구간', '비행구간', null); s0 = -1; }
    }
    if (x.length) data.push({ type: 'scatter', mode: 'lines', x, y, name: p[1], line: { color: phColor(pi), width: LINE_W.band }, xaxis: 'x', yaxis: 'y', hoverinfo: 'x+name' });
  }
  const cats = ['비행구간', ...names];
  drawPlot($('#modeGantt'), data, {
    height: 210 + 30 * cats.length, margin: { l: 130, r: 20, t: 40, b: 44 }, title: { text: '시간에 따른 조종방식과 비행구간', font: { size: FIG_FONT.title } }, showlegend: false, hovermode: 'closest',
    xaxis: timeAxis(), yaxis: { domain: [0, 0.66], type: 'category', categoryarray: cats.slice().reverse(), categoryorder: 'array', fixedrange: true,
      tickmode: 'array', tickvals: cats, ticktext: cats },      // 0.88.0: 줄 이름 모두 (보고서 그림에서 하나 걸러 빠지던 것)
    yaxis2: { domain: [0.72, 1], title: { text: alt ? S.sig[alt].label + ' [m]' : '' }, fixedrange: true },
  });
}
/* ---------- 비행시간 · 조종방식 사용 시간표 ---------- */
/* 비행 = 이륙(모든 바퀴 공중) ~ 접지. 시각은 원본 WOW 샘플 기준 */
function flightList() { return flightListOn(S.ev); }     // 계산은 record.js (v0.71)
/* 비행별 요약: 이륙~접지 동안 최대 고도·속도·상승/강하율과 이착륙 거리 (개요 카드·복사) */
function flightSummary() {
  const g = S.grid, V = g.v, alt = V.alt_msl || V.alt_wgs, k = Math.max(1, Math.round(1 / g.dt));
  const mx = (a, i0, i1) => { let m = -Infinity, at = -1; if (a) for (let i = i0; i <= i1; i++) if (a[i] > m) { m = a[i]; at = i; } return at < 0 ? [NaN, NaN] : [m, g.t[at]]; };
  return S.ev.TO.map(e => {
    const ld = S.ev.LD.find(l => l.D > e.L), i0 = e.L, i1 = ld ? ld.D : g.N - 1;
    let up = NaN, dn = NaN;
    if (alt) for (let i = i0 + k; i <= i1 - k; i++) { const v = (alt[i + k] - alt[i - k]) / (2 * k * g.dt); if (!isFinite(v)) continue; if (!(v <= up)) up = v; if (!(v >= dn)) dn = v; }
    const [hMax, hT] = mx(alt, i0, i1), base = alt ? alt[i0] : NaN;
    return { k: e.k, t0: e.pts.L.t, t1: ld ? ld.pts.D.t : NaN, dur: ld ? ld.pts.D.t - e.pts.L.t : NaN, hMax, hT, hAgl: hMax - base, ra: mx(V.radalt, i0, i1)[0],
      eas: mx(V.eas, i0, i1)[0], gs: mx(V.gs, i0, i1)[0], up, dn: -dn, toRoll: e.rollGS, ldRoll: ld ? ld.rollGS : NaN, sink: ld ? ld.sink : NaN, end: !ld };
  });
}
function flightSummaryHtml() {
  const R = flightSummary(); if (!R.length) return '';
  const c = (v, d) => `<td class="num">${f(v, d)}</td>`;
  return `<table class="mt" id="ovFlTable"><tr><th>비행</th><th>이륙~접지</th><th class="num">비행시간</th><th class="num">최대 고도 m<br><small>(이륙점 위)</small></th><th class="num">최대 RA m</th>
    <th class="num">최대 EAS<br>km/h</th><th class="num">최대 GS<br>km/h</th><th class="num">최대 상승률<br>m/s</th><th class="num">최대 강하율<br>m/s</th><th class="num">이륙 활주 m</th><th class="num">착륙 활주 m</th><th class="num">접지 강하율 m/s</th></tr>` +
    R.map(r => `<tr><td>${r.k}</td><td>${fmtT(r.t0)}~${r.end ? '<span class="muted">자료 끝</span>' : fmtT(r.t1)}</td><td class="num">${hms(r.dur, 0)}</td>
      <td class="num" title="${fmtT(r.hT)}">${f(r.hMax, 0)} <small class="muted">(${f(r.hAgl, 0)})</small></td>${c(r.ra, 0)}${c(r.eas, 0)}${c(r.gs, 0)}${c(r.up, 1)}${c(r.dn, 1)}${c(r.toRoll, 0)}${c(r.ldRoll, 0)}${c(r.sink, 2)}</tr>`).join('') + '</table>';
}
/* 조종방식 구간을 [a, b] 시각 범위로 자름 */
function modeIntervals(a, b) {
  const g = S.grid, out = [];
  for (const sg of S.modes.segs) {
    const s0 = Math.max(g.t[sg.s], a), s1 = Math.min(g.t[sg.e] + g.dt, b);
    if (s1 > s0) out.push({ val: sg.val, t0: s0, t1: s1, dur: s1 - s0 });
  }
  return out;
}
function mtRanges() {
  const g = S.grid, R = [{ label: '전체 기록', a: g.t[0], b: g.t[g.N - 1] + g.dt }];
  for (const fl of flightList()) {
    const b = isFinite(fl.t1) ? fl.t1 : g.t[g.N - 1] + g.dt;
    R.push({ label: `비행 #${fl.k} 공중 (이륙 ${fmtT(fl.t0)}~${isFinite(fl.t1) ? '접지 ' + fmtT(fl.t1) : '자료 끝'})`, a: fl.t0, b });
    if (isFinite(fl.r1)) R.push({ label: `비행 #${fl.k} 활주 포함 (${fmtT(fl.r0)}~${fmtT(fl.r1)})`, a: fl.r0, b: fl.r1 });
  }
  return R;
}
function renderModeTimes() {
  const box = $('#mtBox');
  if (!S.modes) { box.innerHTML = '<p class="muted">비행조종방식 열을 지정하세요.</p>'; }
  const g = S.grid, FL = flightList();
  // 비행시간 요약
  const tot = FL.reduce((a, fl) => a + (isFinite(fl.t1) ? fl.t1 - fl.t0 : 0), 0);
  $('#mtFlights').innerHTML = `<div class="kpis">
      <div><span>총 기록 시간</span><b>${hms(g.t[g.N - 1] + g.dt - g.t[0], 1)}</b></div>
      <div><span>비행 횟수</span><b>${FL.length}회</b></div>
      <div><span>총 비행시간 (이륙~접지 합)</span><b>${hms(tot, 1)}</b><i>${fmtDur(tot)}</i></div>
    </div>
    <table class="mt"><tr><th>비행</th><th>이륙 (모든 바퀴 공중)</th><th>접지</th><th class="num">비행시간</th><th>지상활주 시작</th><th>착륙활주 끝</th><th class="num">활주 포함 시간</th></tr>` +
    (FL.map(fl => `<tr><td>#${fl.k}</td><td>${fmtT(fl.t0)}</td><td>${fl.end ? '<span class="muted">자료 끝까지 착륙 없음</span>' : fmtT(fl.t1)}</td>
      <td class="num"><b>${isFinite(fl.t1) ? hms(fl.t1 - fl.t0, 1) : '-'}</b></td><td>${fmtT(fl.r0)}</td><td>${isFinite(fl.r1) ? fmtT(fl.r1) : '-'}</td>
      <td class="num">${isFinite(fl.r1) ? hms(fl.r1 - fl.r0, 1) : '-'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">이륙이 없습니다(WOW 확인).</td></tr>') +
    (FL.length > 1 ? `<tr><th colspan="3">합계</th><th class="num">${hms(tot, 1)}</th><th colspan="3"></th></tr>` : '') + '</table>';
  if (!S.modes) return;
  // 조종방식별 사용 시각 (구간 선택)
  const sel = $('#mtRange'), v0 = sel.value, R = mtRanges();
  sel.innerHTML = R.map((r, i) => `<option value="${i}">${esc(r.label)}</option>`).join('');
  if (v0 && +v0 < R.length) sel.value = v0;
  const r = R[+sel.value || 0], minD = Math.max(0, +$('#mtMin').value || 0);
  const iv = modeIntervals(r.a, r.b), span = r.b - r.a;
  const used = S.modes.values.filter(v => iv.some(x => x.val === v));
  let hidden = 0;
  const rows = used.map(v => {
    const mine = iv.filter(x => x.val === v), sum = mine.reduce((a, x) => a + x.dur, 0);
    const shown = mine.filter(x => x.dur >= minD); hidden += mine.length - shown.length;
    return `<tr><td><span class="sw" style="background:${modeColor(v)}"></span><b>${esc(modeName(v))}</b></td>
      <td>${shown.map(x => `${fmtT(x.t0)}~${fmtT(x.t1)} <span class="muted">(${hms(x.dur, 1)})</span>`).join('<br>') || '<span class="muted">(짧은 구간만)</span>'}</td>
      <td class="num">${mine.length}</td><td class="num"><b>${hms(sum, 1)}</b></td><td class="num">${f(100 * sum / span, 1)}%</td></tr>`;
  });
  const sumAll = iv.reduce((a, x) => a + x.dur, 0);
  box.innerHTML = `<table class="mt" id="mtTable"><tr><th>비행조종방식</th><th>사용 시각 (시작~끝, 지속)</th><th class="num">구간 수</th><th class="num">사용 시간 합</th><th class="num">비율</th></tr>${rows.join('')}
    <tr><th>합계</th><th>${esc(r.label)}</th><th class="num">${iv.length}</th><th class="num">${hms(sumAll, 1)}</th><th class="num">${f(100 * sumAll / span, 1)}%</th></tr></table>` +
    (hidden ? `<p class="hint">${minD}초 미만 짧은 구간 ${hidden}개는 목록에서만 숨겼습니다(합계에는 포함).</p>` : '') +
    (sumAll < span - 0.5 ? `<p class="hint">조종방식 기록이 없는 시간 ${hms(span - sumAll, 1)}은 합계에서 빠집니다.</p>` : '');
}
/* 표를 클립보드로(엑셀·한글에 붙여넣기) */
function copyTables(ids) {
  const html = ids.map(id => $(id).outerHTML).join('<br>');
  const text = ids.map(id => Array.from($(id).querySelectorAll('tr')).map(tr => Array.from(tr.cells).map(c => c.innerText.replace(/\n/g, ' / ')).join('\t')).join('\n')).join('\n\n');
  const done = () => msg('표를 복사했습니다. 엑셀·한글에 붙여넣기 하세요.', 'ok');
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(done, () => fallback());
      return;
    }
  } catch (e) {}
  fallback();
  function fallback() {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove(); done();
  }
}

/* ---------- 6. 정보 ---------- */
function renderInfo() {
  if (anaLater('info', renderInfo)) return;      // 0.96.1: 분석 계산 중에는 끝난 뒤로
  for (const F of S.files) if (F._hashP && !F._hashWait) { F._hashWait = 1; F._hashP.then(() => { F._hashWait = 0; if (curTab === 'info') renderInfo(); }); }      // 0.96.0: 지문은 뒤에서 계산, 끝나면 표를 다시
  $('#infoMeta').innerHTML = `<table><tr><th>프로그램</th><td>비행시험 데이터 분석기 ${APP_VERSION}</td></tr><tr><th>프로파일</th><td>${esc(loadLS('fta.profileCur', '') || '(저장 안 한 설정)')}</td></tr></table>
    <table style="margin-top:6px"><tr><th>파일</th><th class="num">크기</th><th class="num">행</th><th>SHA-256 (파일 지문)</th><th>시간 열 / 보정</th><th>분석에 사용</th></tr>` +
    S.files.map(F => `<tr><td>${esc(F.name)}</td><td class="num">${fmtSize(F.blob.size)}</td><td class="num">${F.rowCount !== null ? F.rowCount.toLocaleString() : '-'}</td><td style="font-family:monospace;font-size:11px">${F.sha256 || (F._hashP ? '<span class="hint">계산 중…</span>' : '-')}</td><td>${
        esc(F.tcol || '-')} / ${F.toff || 0} s${(d => d ? ` (${d > 0 ? '+' : ''}${d / 86400}일)` : '')(fileAlign(F).dayShift)}</td><td>${fileAlign(F).range ? '예' : '아니오'}</td></tr>`).join('')
        + '</table>' +
    (S.repro ? `<h2 style="margin-top:10px">재현 확인 ${S.repro.ok ? '<span style="color:#248a3d">✔ 일치</span>' : '<span style="color:#d70015">✖ 차이 있음</span>'}</h2><p class="hint">분석 기록 ${esc(S.repro.recCreated)}과 비교, 결과 ${S.repro.n}개 항목</p>` +
      (S.repro.rows.length ? `<table><tr><th>구분</th><th>항목</th><th>기록</th><th>지금</th><th></th></tr>${S.repro.rows.map(r => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${r[4] ? '✔' : '✖'}</td></tr>`).join('')}</table>` : '') : '');
  $('#infoTable').innerHTML = `<tr><th>신호</th><th>값 열</th><th>시간 열</th><th class="num">샘플 수</th><th class="num">주기 (Hz)</th><th class="num">간격 중앙값 (s)</th><th class="num">최대 공백 (s)</th><th>시작</th><th>끝</th></tr>` +
    Object.values(S.sig).map(s => `<tr><td>${esc(s.label)}</td><td>${esc(s.col)}</td><td>${esc(s.tcol)}</td><td class="num">${s.n.toLocaleString()}</td>
      <td class="num">${f(s.hz, 2)}</td><td class="num">${f(s.mdt, 4)}</td><td class="num">${f(s.maxGap, 2)}</td><td>${fmtT(s.t[0])}</td><td>${fmtT(s.t[s.n - 1])}</td></tr>`).join('') +
    `<tr><td colspan="9" class="muted">공통 시간축: ${S.grid.hz} Hz, ${S.grid.N.toLocaleString()}점, ${fmtT(S.grid.t[0])}~${fmtT(S.grid.t[S.grid.N - 1])}${gridCoarse() ? `. ${gridCoarseTxt()}.` : ''}</td></tr>`;
  $('#infoMeta').insertAdjacentHTML('beforeend',
      `<p class="hint" id="drawDiag">그리기 상태: 그리기 ${DIAG.draws.toLocaleString()}번 · 겹친 요청 합침 ${DIAG.merged.toLocaleString()} · 빠진 선 다시 그림 ${DIAG.retried.toLocaleString()} · 다시 그려도 실패 ${DIAG.failed.toLocaleString()} · 오류 뒤 탭 복구 ${
          DIAG.rebuilt.toLocaleString()} · 탭 열 때 고쳐 그림 ${DIAG.tabFix.toLocaleString()}`
      +
    (DIAG.errors.length ? '<br>최근 오류: ' + esc(DIAG.errors.slice(-5).join(' / ')) : '') + '</p>');
}

function recompute(keys) { return recalcUI({ cfg: keys }, () => showTab(curTab)); }   // v0.82: 바뀐 설정 키에 걸린 단계만 (pipeline.js), 0.96.1 큰 자료는 쉬면서

