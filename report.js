'use strict';
/* 보고서 · 분석 기록 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- 보고서: 분석 정보·품질·비행시간·이착륙 결과·조종방식 시간표·그림을 한 페이지로 (인쇄 → PDF) ---------- */
/* 0.87.0 (사용자: 보고서 그림의 축 글자가 너무 큼): 그림을 실제로 놓는 크기(인치)를 먼저 정하고 그 크기에서 글자 = 설정 pt.
 * 예전에는 A4 폭(7.1 in) 기준으로 글자를 정한 뒤 높이 제한으로 줄여 놓거나 화면 폭(1050 px)으로 늘려 그림마다 글자 크기가 달랐음.
 * 놓는 폭 = min(본문 폭 × frac, 최대 높이 × 가로/세로), 보고서 img 에 같은 폭(in)을 적어 화면 · 인쇄 모두 같은 크기 */
const REPORT_SPLIT_S = 2700;  // 0.88.0: 이보다 1.2 배 넘게 긴 기록은 조종방식 그림을 45분씩 나눠 더 넣음
const REPORT_MAXH = 6.3;       // 그림 최대 높이 (in, 약 160 mm). 0.88.0 (사용자: 그림을 너무 작게 하지 않아도 됨) 4.9 → 6.3
async function snapPlot(id, w = 1000, h, { frac = 1, maxH = REPORT_MAXH, xRange = null } = {}) {
  const d = $(id); if (!d || !d.data || d.dataset.note) return null;
  h = h || d._fullLayout?.height || 500;
  const inch = Math.min(REPORT_IN * frac, maxH * w / h);
  const src = await presImage(d, w, h, { placeIn: inch, keepTitle: true, scale: 2, xRange });
  return src ? { src, inch: +inch.toFixed(2) } : null;
}
function evtTsSize() {        // 이착륙 시간 그래프: 칸 수만큼 세로로 (화면 비율 그대로, 650~1400)
  const d = $('#evtTs'), L = d && d._fullLayout; return L ? Math.round(Math.min(1400, Math.max(650, L.height * 1000 / Math.max(500, L.width)))) : 650;
}
async function makeReport() {
  const w = window.open('', '_blank');
  if (!w) { msg('팝업이 차단되었습니다. 브라우저에서 이 페이지의 팝업을 허용하세요.', 'err'); return; }
  w.document.write('<meta charset="utf-8"><p style="font-family:sans-serif">보고서를 만드는 중입니다… (그림을 그리느라 잠시 걸립니다)</p>');
  const back = curTab, evtVal = $('#evtSel').value, wasDark = isDark();
  if (wasDark) document.documentElement.dataset.theme = 'light';     // 보고서 그림은 흰 바탕
  try {
    msg('보고서 만드는 중…');
    const img = { ev: [] };
    showTab('trk'); selectWholeRange(); renderTrack(); await sleep(300);
    img.track = await snapPlot('#trkPlot', 900, 650); img.prof = await snapPlot('#trkProf', 1000, 440);
    showTab('evt');
    const evs = [...S.ev.TO.map((e, i) => ['to:' + i, e]), ...S.ev.LD.map((e, i) => ['ld:' + i, e])].sort((a, b) => (a[1].pts.L || a[1].pts.D).t - (b[1].pts.L || b[1].pts.D).t);
    for (const [v, e] of evs) {
      $('#evtSel').value = v; renderEvt(); await sleep(300);
      img.ev.push({ e, title: $('#evtTitle').textContent, kpi: $('#evtKpi').outerHTML, pts: $('#evtPts').outerHTML, wind: $('#evtWindTbl').innerHTML,
        side: await snapPlot('#evtProf', 1000, 780), windImg: await snapPlot('#evtWind', 1000, 720), map: await snapPlot('#evtTrk', 640, 960, { frac: 0.5, maxH: 5.4 }), ts: await snapPlot('#evtTs', 1000, evtTsSize(), { maxH: 9.2 }),
        tsSum: rangeSummaryOn(verdictData(), shownRange($('#evtTs')) || $('#evtTs')._sp.opt.range) });      // 0.90.1 그림 설명에 한 줄 요약
    }
    showTab('info'); $('#mtRange').value = '0'; renderModeTimes(); await sleep(200);
    const flights = $('#mtFlights').innerHTML, mtable = $('#mtBox').innerHTML;
    img.gantt = await snapPlot('#modeGantt', 1000, 650);
    img.ganttParts = [];      // 0.88.0 (사용자: 긴 비행 보고서 그래프): 기록이 길면 시간대별로 나눠 한 장씩 더 (가로 1 in 에 최대 약 7분)
    { const g = S.grid, T0 = g.t[0], T1 = g.t[g.N - 1] + g.dt, dur = T1 - T0, n = dur > REPORT_SPLIT_S * 1.2 ? Math.min(8, Math.ceil(dur / REPORT_SPLIT_S)) : 0;
      for (let k = 0; k < n; k++) { const a = T0 + dur * k / n, b = T0 + dur * (k + 1) / n;
        const im = await snapPlot('#modeGantt', 1000, 560, { xRange: [a, b] }); if (im) img.ganttParts.push(Object.assign(im, { cap: `시간대 ${k + 1}/${n}: ${fmtT(a).replace(/\.\d+$/, '')}~${fmtT(b).replace(/\.\d+$/, '')}` })); } }
    const c = S.cfg, Q = S.quality, rec = analysisRecord(), sysRep = sysModeHtml(1000, false);
    let figN = 0;      // 0.87.0: 그림 번호 [그림 1] … (문서에 놓이는 차례 = 템플릿을 읽는 차례)
    const fig = (im, cap, cls = '') => im ? `<figure${cls ? ` class="${cls}"` : ''}><img src="${im.src}" style="width:${im.inch}in"><figcaption>[그림 ${++figN}] ${esc(cap)}</figcaption></figure>` : '';
    const cfgRows = [['WOW 접지 값', c.wowGround], ['상태 변화 유지시간', c.debounce + ' s'], ['접지 판정', { mainAny: '주륜 중 먼저', mainBoth: '주륜 둘 다', any: '아무 바퀴' }[c.tdRef]],
      ['바운스 확인 구간', c.bounceWin + ' s'], ['지상활주 시작 기준', { brake: '브레이크 해제', mode: '자동이륙 방식 진입', gs: 'GS 기준값' }[c.rollRef]], ['브레이크 해제 값', c.brakeRel],
      ['자동이륙 방식', c.atoMode === '' ? '-' : modeName(+c.atoMode)], ['GS 기준값', c.rollGs + ' km/h'], ['이륙완료', `${c.toRef === 'radalt' ? '레이더 고도' : '해발고도 상승량'} ${c.toHeight} m`],
      ['착륙 접근 기준 높이', c.ldHeight + ' m'], ['착륙활주 끝', `GS < ${c.stopGs} km/h`], ['접지 강하율 구간', c.sinkWin + ' s'], ['강하율 주의 / 경고', `${c.sinkCaution} / ${c.sinkWarn} m/s`], ['하드랜딩 의심 / 완전 정지', `nz ≥ ${c.nzHard} g / GS < ${c.fullStopGs} km/h`], ['활공각 / 조준점', `${c.gsAngle}° / ${c.gsAim} m`],
      ['공통 시간축', `${S.grid.hz} Hz (${c.gridHz ? '지정' : '자동'})`], ['활주로', allRunways().map(G => `${G.label} (${f(G.len, 0)} m)`).join(', ') || '-']];
    const html = ofcOutline(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>비행시험 분석 보고서 - ${esc(base())}</title><style>
      body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;font-size:12px;color:#1d1d1f;max-width:1050px;margin:20px auto;padding:0 16px}
      h1{font-size:20px;border-bottom:2px solid #1d1d1f;padding-bottom:6px} h2{font-size:15px;margin-top:26px;border-left:4px solid #007aff;padding-left:8px} h3{font-size:13px} h2,h3{page-break-after:avoid;break-after:avoid}
      table{border-collapse:collapse;margin:6px 0;width:auto} th,td{border:1px solid #c0c4ca;padding:3px 8px;text-align:left;vertical-align:top;word-break:keep-all} th{background:#f1f3f4}
      td.num,th.num{text-align:right} .muted,.hint{color:#8e8e93;font-size:11px} .sw{display:inline-block;width:10px;height:10px;margin-right:4px}
      figure{margin:8px 0;page-break-inside:avoid;break-inside:avoid} img{max-width:100%;border:1px solid #e0e0e0} figcaption{font-size:11px;color:#8e8e93}
      figure img{display:block;max-width:100%;height:auto;margin:0 auto} figcaption{text-align:center}
      .row2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start} .row2>*{min-width:0} .row2 table{font-size:11px}
      table{page-break-inside:auto} tr{break-inside:avoid}
      .kpis{display:flex;gap:10px} .kpis div{border:1px solid #c0c4ca;padding:6px 12px} .kpis span{display:block;font-size:11px;color:#8e8e93} .kpis b{font-size:17px} .kpis i{display:block;font-size:10px;font-style:normal;color:#8e8e93}
      .ev{margin-top:10px} .bar{position:sticky;top:0;background:#fff;padding:6px 0;border-bottom:1px solid #ddd}
      .bar button{font-size:13px;padding:6px 14px;margin-right:6px} @media print{.bar{display:none} body{margin:0}} .ok{color:#248a3d} .bad{color:#d70015} .cau{color:#c93400}
      .vdhead{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0} .vdall{color:#fff;font-weight:700;padding:3px 10px;border-radius:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact} .vdchip{border:1.5px solid;border-radius:12px;padding:1px 8px}
      ul.brief{margin:6px 0 4px;padding-left:20px;line-height:1.65} ul.brief li{margin:2px 0} ul.brief ul{margin:2px 0;padding-left:18px}
      .rptEnd{margin-top:14px;padding-left:1em} .vdtab tr.vdfirst td{border-top:2px solid #8e8e93} .vdtab small{color:#8e8e93} .sign{margin-top:10px} .sign td{width:120px;height:26px} .ti th{width:90px} .ti td{min-width:160px}
    </style></head><body>
    <div class="bar"><button onclick="print()">인쇄 / PDF로 저장</button><button onclick="(function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!DOCTYPE html>'+document.documentElement.outerHTML],{type:'text/html'}));a.download='flight_test_report.html';document.body.appendChild(a);a.click();})()">HTML 파일로 저장</button></div>
    <h1>비행시험 분석 보고서</h1>
    <table><tr><th>자료</th><td>${S.files.filter(F => F.range).map(F => esc(F.name)).join(', ')}</td></tr>
      <tr><th>시험 시간</th><td>${fmtClock(S.grid.t[0])}~${fmtClock(S.grid.t[S.grid.N - 1])} (${fmtDur(S.grid.t[S.grid.N - 1] - S.grid.t[0])})</td></tr>
      <tr><th>기체 프로파일</th><td>${esc(loadLS('fta.profileCur', '') || '(저장 안 한 설정)')}</td></tr>
      <tr><th>보고서 작성</th><td>${ofcDate(new Date(), true)} · 비행시험 데이터 분석기 ${APP_VERSION}</td></tr>
      <tr><th>기본값과 다른 판정 설정</th><td>${cfgDiff().map(x => esc(`${x.name} ${x.cur}`)).join(', ') || '없음 (모두 기본값)'}</td></tr>
      <tr><th>데이터 품질</th><td>${Q ? `<span class="${Q.summary.warn ? 'bad' : Q.summary.caution ? 'cau' : 'ok'}">경고 ${Q.summary.warn} · 주의 ${Q.summary.caution}</span> (점검 ${Q.summary.items}항목, '분석 정보' 장)` : '-'}</td></tr></table>
    ${reportBriefHtml()}
    ${verdictReportHtml()}
    <h2>1. 비행시간</h2>${flights}
    <h2>2. 이륙·착륙 결과 요약</h2>
    <table><tr><th>구분</th><th>시각</th><th>활주로</th><th class="num">지상활주 거리 (m, ± 95 %)</th><th class="num">지상활주 시간 (s)</th><th>시단 거리 / 중심선 편차</th><th>비고</th></tr>
    ${img.ev.map(({ e }) => e.type === 'to'
      ? `<tr><td>이륙 #${e.k}</td><td>${fmtT(e.pts.L.t)}</td><td>${e.rwy ? esc(e.rwy.label) : '-'}</td><td class="num">${f(e.rollGS, 1)}${uncTxt(eventUnc(e).rollU)}</td>`
          + `<td class="num">${f(e.rollT, 2)}</td><td>${isFinite(e.pts.L.along) ? `이륙 ${f(e.pts.L.along, 1)} m / ${f(e.pts.L.cross, 1)} m` : '-'}</td><td>이륙완료까지 ${f(e.totGS, 1)} m · ${esc(rollRefTxt(e).txt)}</td></tr>`
      : `<tr><td>착륙 #${e.k}</td><td>${fmtT(e.pts.D.t)}</td><td>${e.rwy ? esc(e.rwy.label) : '-'}</td><td class="num">${f(e.rollGS, 1)}${uncTxt(eventUnc(e).rollU)}</td>`
          + `<td class="num">${f(e.rollT, 2)}</td><td>${isFinite(e.pts.D.along) ? `접지 ${f(e.pts.D.along, 1)} m / ${f(e.pts.D.cross, 1)} m` : '-'}</td>`
          + `<td>강하율 ${f(e.sink, 2)} m/s · 바운스 ${e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'}</td></tr>`).join('')}</table>
    ${tdReportHtml()}
    ${S.marks.length ? `<h2>시험점 · 메모</h2><table><tr><th>시각</th><th>이름</th><th>조종방식</th></tr>${S.marks.map(m => `<tr><td>${fmtT(m.t)}</td><td>${esc(m.name)}</td><td>${S.sig.mode ? esc(modeName(sigAt('mode', m.t))) : '-'}</td></tr>`).join('')}</table>` : ''}
    <h2>3. 비행조종방식 · 체계모드 (전체 기록)</h2>${mtable}${fig(img.gantt, '시간에 따른 조종방식과 비행구간')}` +
    `${img.ganttParts.length ? `<h3>시간대별 확대 (기록이 길어 ${img.ganttParts.length}부분으로 나눔)</h3>` + img.ganttParts.map(x => fig(x, '조종방식과 비행구간, ' + x.cap)).join('') : ''}${sysRep ? `<h3>체계모드 수행 순서 (비행 시작~종료)</h3>${sysRep.seg}<h3>체계모드별 유지 시간</h3>${sysRep.sum}` : ''}
    ${S.fuel ? `<h3>연료 소모 (비행 전체 · 체계모드별, 연료량 감소 비교)</h3>${fuelHtml(S.fuel, 'rFuelTbl')}` : ''}
    <h2>4. 비행경로</h2>${fig(img.track, '평면 경로 (색 = 조종방식)')}${fig(img.prof, '고도 프로필 (가로 = 이동 거리)')}
    ${img.ev.map((x, i) => `<div class="ev"><h2>${5 + i}. ${esc(x.title)}</h2>${x.kpi}<div class="row2"><div><h3>주요 지점 값</h3>${x.pts}</div>${fig(x.map, '구간 위치 (지도, 색 = 비행구간)', 'half')}</div>` +
      `${fig(x.side, '평면 경로(위, 위에서 내려다봄. 진행 = 왼쪽 → 오른쪽, 아래 = 진행 방향 오른쪽)와 지면 위 높이(아래)')}` +
      `${x.wind ? `<h3>바람 성분</h3>${x.wind}` : ''}${fig(x.windImg, '정풍 · 측풍 성분 (m/s, 10 m 높이 보정. 정풍 + = 앞에서, 측풍 + = 오른쪽에서. 대기속도는 오른쪽 축 km/h)')}${fig(x.ts, `시간 그래프 (가로 = 기준 시각부터 초, − 이전 · + 이후). ${x.tsSum}`)}</div>`).join('')}
    <div class="ev"><h2>${5 + img.ev.length}. 분석 정보 (재현용)</h2>
      <table><tr><th>파일</th><th class="num">크기</th><th class="num">행</th><th>SHA-256</th><th>시간 열 / 보정</th></tr>${rec.files.filter(x => x.used).map(x => `<tr>`
          + `<td>${esc(x.name)}</td><td class="num">${fmtSize(x.size)}</td><td class="num">${(x.rows || 0).toLocaleString()}</td><td style="font-family:monospace;font-size:10px">${x.sha256 || '-'}</td>`
          + `<td>${esc(x.timeColumn)} / ${x.timeOffset} s${x.dayShift ? ` (${x.dayShift > 0 ? '+' : ''}${x.dayShift / 86400}일)` : ''}</td></tr>`).join('')}</table>
      <h3>판정 설정</h3><table>${cfgRows.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <h3>신호와 열</h3><table><tr><th>신호</th><th>열</th><th>시간 열</th><th class="num">샘플</th><th class="num">주기</th></tr>${Object.values(S.sig).map(x => `<tr>`
          + `<td>${esc(x.label)}</td><td>${esc(x.col)}</td><td>${esc(x.tcol)}</td><td class="num">${x.n.toLocaleString()}</td><td class="num">${f(x.hz, 2)} Hz</td></tr>`).join('')}</table>
      <h3>데이터 품질 점검</h3><table><tr><th>구분</th><th>대상</th><th>값</th><th>판정</th><th>내용</th></tr>${Q.rows.map(r => `<tr><td>${r.item}</td>`
          + `<td>${esc(r.sig)}</td><td>${esc(r.value)}</td><td class="${r.status === '경고' ? 'bad' : r.status === '주의' ? 'cau' : 'ok'}">${r.status}</td><td>${esc(r.note)}</td></tr>`).join('')}</table>
      <p class="hint">같은 결과를 다시 얻으려면: 분석기에서 "분석 기록 열기"로 함께 저장한 분석 기록(.json)을 열고 위 파일로 분석하면 결과가 같은지 자동으로 확인합니다.</p></div>
    <p class="rptEnd" id="rptEnd">끝.</p>
    </body></html>`);
    w.document.open(); w.document.write(html); w.document.close();
    msg('보고서를 새 창에 만들었습니다. 그 창에서 "인쇄 / PDF로 저장"을 누르세요.', 'ok');
  } catch (e) {
    console.error(e); msg('보고서 오류: ' + e.message, 'err');
    try { w.document.body.innerHTML = '<p>보고서를 만들지 못했습니다: ' + esc(e.message) + '</p>'; } catch (x) {}
  } finally {
    if (wasDark) applyTheme();
    showTab(back); if (evtVal) { $('#evtSel').value = evtVal; if (back === 'evt') renderEvt(); }
  }
}

/* 0.87.0 (사용자: 상관에게 바로 보고할 수 있게): 보고서 맨 앞 '보고 요지'. 결론(종합 판정) → 시험 개요 → 이착륙 핵심 수치 → 확인 필요 항목 → 연료 → 자료 품질 */
function reportBriefHtml() {
  const R = verdictRows(), n = verdictCount(R), o = verdictOverall(n), g = S.grid, FL = flightList(), Q = S.quality, TO = S.ev.TO, LD = S.ev.LD;
  const ft = FL.reduce((a, x) => a + (isFinite(x.t1) ? x.t1 - x.t0 : 0), 0), side = x => !isFinite(x) ? '-' : `${x > 0.05 ? '오른쪽 ' : x < -0.05 ? '왼쪽 ' : ''}${f(Math.abs(x), 1)} m`;
  const li = [`종합 판정: <b style="color:${VD_ST[o][1]}">${!TO.length && !LD.length ? '판정 없음 (이착륙 없음)' : VD_ST[o][0]}</b> (적합 ${n.ok} · 주의 ${n.warn} · 부적합 ${n.bad} · 판정 보류 ${n.hold} · 기준 없음 ${n.na})`,
    `시험 개요: ${fmtClock(g.t[0])}~${fmtClock(g.t[g.N - 1])} 기록 (${fmtDur(g.t[g.N - 1] - g.t[0])}), 비행 ${FL.length}회 · 총 비행시간 ${hms(ft, 0)}, 이륙 ${TO.length}회 · 착륙 ${LD.length}회`];
  for (const e of TO) li.push(`이륙 #${e.k} (${fmtT(e.pts.L.t)}${e.rwy ? `, 활주로 ${esc(e.rwy.label)}` : ''}): ` +
    `지상활주 <b>${f(e.rollGS, 1)} m</b>${uncTxt(eventUnc(e).rollU)} · ${f(e.rollT, 1)} s, 이륙 GS ${f(e.pts.L.gs, 0)} km/h${isFinite(e.totGS) ? `, 이륙완료까지 ${f(e.totGS, 0)} m` : ''}`);
  for (const e of LD) li.push(`착륙 #${e.k} (${fmtT(e.pts.D.t)}${e.rwy ? `, 활주로 ${esc(e.rwy.label)}` : ''}): ` +
    `접지 강하율 <b>${f(e.sink, 2)} m/s</b>, 접지 GS ${f(e.pts.D.gs, 0)} km/h` +
    `${isFinite(e.pts.D.along) ? `, 접지점 시단에서 ${f(e.pts.D.along, 0)} m · 중심선 ${side(e.pts.D.cross)}` : ''}, 지상활주 ${f(e.rollGS, 1)} m, 바운스 ${e.bounce && e.bounce.n ? e.bounce.n + '회' : '없음'}`);
  const chk = R.filter(r => r.st === 'bad' || r.st === 'hold' || r.st === 'warn');
  li.push(chk.length ? `확인 필요 ${chk.length}건:<ul>${chk.map(r => `<li><span style="color:${VD_ST[r.st][1]}">${VD_ST[r.st][0]}</span> ${esc(r.ev)} ${esc(r.item)}: ${vdValTxt(r)} (기준 ${esc(r.lim)})</li>`).join('')}</ul>` : '확인 필요 항목: 없음');
  const fl = S.fuel && S.fuel.rows.find(x => x.kind === 'flight');
  if (fl) li.push(`연료: 비행 전체 <b>${f(fl.kg, 1)} kg</b> (평균 ${f(fl.kgh, 1)} kg/h${isFinite(fl.gauge) ? `, 연료량 감소 ${f(fl.gauge, 1)} kg` : ''})`);
  { const MR = S.fuel ? S.fuel.rows.filter(x => x.kind === 'mode' && isFinite(x.kgh)) : [];      // 0.88.0 (사용자): 체계모드별 평균 연료 소모율
    if (MR.length) li.push(`체계모드별 평균 연료 소모율: ${MR.map(x => `${esc(x.name)} <b>${f(x.kgh, 1)} kg/h</b> (${f(x.kg, 1)} kg)`).join(' · ')}`); }
  if (Q) li.push(`자료 품질: 경고 ${Q.summary.warn} · 주의 ${Q.summary.caution} (점검 ${Q.summary.items}항목)${Q.summary.warn ? '. 경고가 있어 결과 신뢰성을 확인하세요' : ''}`);
  return `<h2>보고 요지</h2><ul class="brief">${li.map(x => `<li>${x}</li>`).join('')}</ul>`;
}
/* 보고서 항목 기호 (v0.81, 행정업무운영 편람 항목 구분): 큰 제목 h2 = 1. 2. 3. …, 그 아래 h3 = 가. 나. 다. …, h4 = 1) 2) …
 * 순서는 보고서에 실제로 들어간 제목대로 다시 매김 (선택 장 '시험점 · 메모' 등이 빠지거나 들어가도 번호가 비지 않게). 제목에 붙어 있던 번호는 지움 */
const OFC_GA = '가나다라마바사아자차카타파하';
function ofcOutline(html) {
  let n2 = 0, n3 = 0, n4 = 0;
  return html.replace(/<h([234])(\s[^>]*)?>(?:\s*\d+\.\s+)?/g, (m, lv, at) => {
    const tag = `<h${lv}${at || ''}>`;
    if (lv === '2') { n2++; n3 = n4 = 0; return `${tag}${n2}. `; }
    if (lv === '3') { n3++; n4 = 0; return `${tag}${n2 ? (OFC_GA[n3 - 1] || n3) + '. ' : ''}`; }
    n4++; return `${tag}${n4}) `;
  });
}

/* ---------- 분석 기록: 무엇으로(파일 지문) 어떻게(버전·설정) 계산했는지 남기고, 다시 열어 같은 결과가 나오는지 확인 ---------- */
/* 기록 results (v0.71): 계산은 record.js resultsOn — 여기는 지금 자료 D 와 아직 S 를 읽는 계산 X 를 넘김 */
function resultsSummary(miss = []) {
  const D = Object.assign(evtDat(), { ev: S.ev, posFill: S.posFill, modes: S.modes, quality: S.quality, sysName: sysModeName });
  const X = { dynamics: ldDynRec, modeName, redundancy: redRecord, dataValidity: vbRecord, exceedances: excRecord, rejectGoAround: rtoGaRec };
  return resultsOn(D, X, miss);
}
/* 항목 열의 값 바꾸기: 열 분해능 · ICD LSB·오프셋 (원시 → 공학값) → 단위 칸 단위 → 기준 단위. 이중 계통 #2 열도 그 열의 분해능으로 (v0.44.2) */
function fieldConv(fd, r) {
  let cv = fd.qty && S.umap[fd.key] ? UNITS[fd.qty].list[S.umap[fd.key]] : null, from = S.umap[fd.key];
  const sc = colScale(r);
  if (sc) { const c = cv || [1, 0]; cv = [sc[0] * c[0], sc[1] * c[0] + c[1]]; from = `${scaleTxt(r, sc)}${S.umap[fd.key] ? ' ' + S.umap[fd.key] : ''}`; }
  return cv && (cv[0] !== 1 || cv[1] !== 0) ? { k: cv, from } : null;
}
/* 분석 기록 = 조각마다 만드는 함수 (v0.69, docs/architecture-review.md §26) → recordOn (record.js) 이 모으고 오류 난 조각은 missing 에 적음 */
function analysisRecord() { return recordOn(recordParts(), { appVersion: APP_VERSION, created: new Date().toISOString() }); }
function recordParts() {
  return {
    files: () => S.files.map(F => ({ name: F.name, size: F.blob.size, lastModified: F.blob.lastModified ? new Date(F.blob.lastModified).toISOString() : null,
      sha256: F.sha256 || null, rows: F.rowCount, timeColumn: F.tcol, timeOffset: F.toff || 0, dayShift: F.dayShift || 0, timeAlign: F.tshift && Object.keys(F.tshift).length ? Object.fromEntries(Object.entries(F.tshift).map(([ci, x]) => [F.headers[ci], x])) : undefined, group: groupName(F), used: !!F.range, source: F.src || undefined })),
    profile: () => recordProfile(), results: miss => resultsSummary(miss), marks: () => S.marks, testInfo: () => testInfo(), verdict: () => verdictRows().map(r => ({ ev: r.ev, item: r.item, value: r.val, u95: r.U, unit: r.unit, limit: r.lim, verdict: VD_ST[r.st][0] })),
    criteria: () => critRec(), traces: () => eventTraces(), validation: () => valRecord(),
    corr: () => [...S.ev.TO, ...S.ev.LD].map(correctEvent).map(r => ({ type: r.e.type, k: r.e.k, S0: +r.S0.toFixed(2), Sc: +r.Sc.toFixed(2), Vw: +r.Vw.toFixed(2), kWind: r.kWind, kSlope: r.kSlope, kRho: r.kRho, kWt: r.kWt, wT: isFinite(r.wT) ? +(+r.wT).toFixed(1) : null })),
    steady: () => TOOL.steady ? TOOL.steady.rows.map(r => ({ t0: r.t0, t1: r.t1, mode: r.mode, mean: Object.fromEntries(TOOL.steady.out.map((k, j) => [k, r.st[j].mean])) })) : null,
    icd: () => ICD.dict ? { files: ICD.dict.files, params: ICD.dict.list.length, made: ICD.dict.made, scale: !!S.cfg.icdScale } : null,
    columnRes: () => { const used = new Set(Object.keys(S.sig).map(k => S.sig[k] && S.sig[k].col)); const o = {}; for (const [h, k] of Object.entries(resTab())) if ([...used].some(c => c && c.includes(`: ${h} (분해능×`))) o[h] = k; return o; },
  };
}
// CMP_SKIP (기록 비교에서 뺄 표시용 설정) 은 cfg.js 설정 표의 view
/* 기록과 지금 결과 비교 (같은 버전·같은 파일·같은 설정이면 모두 같아야 함) */
function compareRecord(rec) {
  const rows = [], cur = analysisRecord();
  for (const rf of rec.files) {
    const F = S.files.find(x => x.name === rf.name);
    if (!F) { rows.push(['파일', rf.name, '없음', '열리지 않음', false]); continue; }
    const same = rf.sha256 && F.sha256 ? rf.sha256 === F.sha256 : rf.size === F.blob.size;
    rows.push(['파일', rf.name, rf.sha256 ? rf.sha256.slice(0, 16) + '…' : rf.size + ' B', F.sha256 ? F.sha256.slice(0, 16) + '…' : F.blob.size + ' B', same]);
  }
  if (rec.appVersion !== APP_VERSION) rows.push(['버전', '프로그램', rec.appVersion, APP_VERSION, false]);
  // 설정 차이 (원인 찾기용)
  const rc = (rec.profile && rec.profile.cfg) || {}, cc = cur.profile.cfg;
  for (const k of new Set([...Object.keys(rc), ...Object.keys(cc)])) {
    if (CMP_SKIP.includes(k)) continue;     // 결과에 영향 없는 표시용 설정
    if (rc[k] === undefined && JSON.stringify(cc[k]) === JSON.stringify(DEF_CFG[k])) continue;     // 예전 기록에 없던 설정이 기본값이면 같음
    const x = JSON.stringify(rc[k]), y = JSON.stringify(cc[k]);
    if (x !== y) rows.push(['설정', k, x ?? '-', y ?? '-', false]);
  }
  const flat = (o, pre = '', out = {}) => { if (o && typeof o === 'object') { for (const [k, v] of Object.entries(o)) flat(v, pre ? pre + '.' + k : k, out); } else out[pre] = o; return out; };
  const old = Object.assign({}, rec.results);
  if (old.modes && Object.values(old.modes).some(o => o && o.value !== undefined))     // 0.24 이전: 이름이 열쇠
    old.modes = Object.fromEntries(Object.values(old.modes).map(o => [String(o.value), { name: modeName(o.value), seconds: o.seconds, segments: o.segments }]));
  const a = flat(old), b = flat(cur.results);
  let diff = 0, n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k.startsWith('quality')) continue;
    n++;
    const x = a[k], y = b[k];
    if (x === undefined && /(rollEnded|\.rollU|\.tU|\.sinkU)$|\.dynamics\./.test(k)) { n--; continue; }     // 0.17·0.20·0.52 이후에 생긴 항목은 예전 기록에 없음
    const eqv = x === y || (typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) <= (Math.abs(x) > 1e5 ? 1e-3 : 1e-6 * Math.max(1, Math.abs(x))));
    if (!eqv) { diff++; if (diff <= 30) rows.push(['결과', k, String(x), String(y), false]); }
  }
  const ok = rows.every(r => r[4]) && diff === 0;
  return { ok, n, diff, rows, recCreated: rec.created };
}
