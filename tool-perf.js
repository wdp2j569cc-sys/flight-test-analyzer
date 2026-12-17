'use strict';
/* 분석 도구 화면: 연료 소모 (v0.73) · 비행 성능 (v0.75) — v0.75.1 에 tools.js 에서 옮김. 계산은 fuel.js · perf.js, 여기는 S.fuel · S.perf · 계산 신호 · 표 · 그래프. 동작 그대로 */
/* 연료 소모 (v0.73): 표 자료 S.fuel 과 계산 신호 ff_kg (kg/h). 분석 때 이착륙을 찾은 뒤 한 번 더 부름 (비행 전체 구간의 대체 기준이 이착륙) */
function fuelDat() { return Object.assign(dataOf(), { ev: S.ev || null, sysName: sysModeName }); }
function fuelRefresh() {
  const g = S.grid; S.fuel = null; if (!g) return;
  if (S.sig.ff_kg && S.sig.ff_kg.derived) { delete S.sig.ff_kg; delete g.v.ff_kg; }
  if (!g.v.ff) return;
  const F = S.fuel = fuelOn(fuelDat());
  derivedAdd('ff_kg', fuelKghOn(g, F.rho15), '연료 유량 (질량)', 'kg/h', `연료 유량 × 밀도(ρ15 ${f(F.rho15, 1)} kg/m³, 연료 온도 보정)`);
}
/* ---- 연료 소모 (v0.73) ---- */
const FUEL_BASIS = { mode: '첫 이륙에 이어진 자동이륙 구간 시작~마지막 착륙에 이어진 자동착륙 구간 끝 (이착륙 탭과 같은 방식)', mixed: '자동이륙 · 자동착륙 중 한쪽만 이착륙에 이어져 있어, 다른 쪽은 이륙 활주 시작 · 착륙 정지', event: '이착륙에 이어진 자동이륙 · 자동착륙을 못 찾아 첫 이륙 활주 시작~마지막 착륙 정지', modeAll: '이착륙 사건이 없어 기록 전체의 첫 자동이륙~마지막 자동착륙', none: '자동이륙 · 자동착륙도 이착륙도 못 찾아 비행 전체 줄 없음' };
function fuelHtml(F, id = 'fuelTbl') {
  const pct = x => isFinite(x) ? `${x > 0 ? '+' : ''}${f(x, 1)} %` : '-', w = F.window;
  const lo = 100 * (FUEL_RHO_SPEC[0] / F.rho15 - 1), hi = 100 * (FUEL_RHO_SPEC[1] / F.rho15 - 1);
  const head = `<div class="hint" style="margin:0 0 6px">15 °C 밀도 <b>${f(F.rho15, 1)} kg/m³</b> (${F.rhoSrc === 'gauge' ? '연료량 감소로 구한 값' : '설정 값'})` +
    ` · JP-8 규격 범위 ${FUEL_RHO_SPEC[0]}~${FUEL_RHO_SPEC[1]} 끝값이면 소모량 ${pct(lo)}~${pct(hi)}` +
    `${isFinite(F.rho15Gauge) ? ` · 연료량 감소로 구한 15 °C 밀도 ${f(F.rho15Gauge, 1)} kg/m³ (게이지 정확도에 따름, 참고)` : ''}` +
    ` · 연료 온도 ${F.tempSig ? '열로 보정' : '열이 없어 15 °C 로 봄'}${F.gaugeSig ? '' : ' · 연료량 열이 없어 감소분 비교 없음'}<br>` +
    `비행 전체: ${FUEL_BASIS[w.how]}${isFinite(w.t0) ? ` (${fmtT(w.t0)}~${fmtT(w.t1)})` : ''}. 체계모드가 여러 번이면 합쳐서 평균 = 소모량 합 ÷ 유량 자료 시간 합.</div>`;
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
  const atm = a.oat ? `외기온도 열 있음 · 공중 표준대기 온도 차 평균 <b>${f(a.isaDevMean, 1)} °C</b> (${f(a.isaDevMin, 1)}~${f(a.isaDevMax, 1)}) · 최고 밀도고도 <b>${f(a.densAltMax, 0)} m</b>. 시간 그래프 신호 "표준대기 온도 차" · "밀도고도" · "밀도비 σ" 로도 볼 수 있습니다.`
    : '외기온도 열이 없어 표준대기 온도로 봅니다 (온도 차 · 밀도고도 신호 없음, 상승률 표준일 환산 없음).';
  el.innerHTML = `<div class="card"><h2>비행 성능 <span class="hint">대기 상태 · 순항 · 상승 · 하강 · 엔진 추세 (고도 = 기압고도로 봄, 판정 기준서 10l)</span> <button class="btn sub" id="perfCopy">표 복사</button></h2>
    <div class="hint">${atm}<br>TAS: ${esc(P.tasSrc || '없음 (TAS · EAS · CAS 열 필요)')} · 상승률: ${esc(P.rocSrc || '없음')}</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px">${PERF_INPUTS.map(inp).join('')}</div></div>
    <div class="card"><h2>순항 성능 · 항속 <span class="hint">안정 순항 구간마다 · 비항속거리 = 속도 ÷ 연료 kg/h · 항속 = 구간 끝 남은 연료 ÷ kg/h (예비 연료 안 뺌)</span></h2>
      ${C.segs.length ? perfTbl('perfCru', [['구간'], ['시간 s', 1], ['기압고도 m', 1], ['밀도고도 m', 1], ['ISA 차 °C', 1], ['TAS km/h', 1], ['GS km/h', 1], ['연료 kg/h', 1], ['<b>비항속 공기 km/kg</b>', 1], ['비항속 땅 km/kg', 1], ['남은 연료 kg', 1], ['항속 시간 h', 1], ['항속 거리 km', 1], ['중량 kg', 1], ['스로틀', 1], ['회전수', 1], ['토크', 1]],
        C.segs.map(x => [`<span style="white-space:nowrap">${hm(x.t0)}~${hm(x.t1)}</span>${x === C.best ? ' <b title="최대 비항속거리 구간">★</b>' : ''}`, f(x.dur, 0), f(x.hp, 0), f(x.densAlt, 0), f(x.isaDev, 1), f(x.tas, 1), f(x.gs, 1), f(x.kgh, 1), `<b>${
            f(x.srAir, 3)}</b>`, f(x.srGnd, 3), f(x.fuel, 1), f(x.endur, 2), f(x.range, 0), f(x.w, 0), f(x.thr, 1), f(x.rpm, 0), f(x.trq, 1)]))
        + '<div id="perfCruPlot" class="plot" style="height:300px"></div>' : `<div class="hint">${N}. 공중에서 |상승률| · TAS 폭 · 고도 폭 조건이 최소 시간 넘게 이어진 구간이 없습니다.</div>`}</div>
    <div class="card"><h2>상승 성능 <span class="hint">상승 구간을 기압고도 칸으로 나눠 평균 · 표준일 = 테이프라인 × T표준/T시험 · 직선 맞춤으로 실용(0.508 m/s) · 절대(0) 상승한도</span></h2>
      ${K.bins.length ? perfTbl('perfClb', [['고도 칸 m'], ['시간 s', 1], ['평균 고도 m', 1], ['상승률 (테이프라인) m/s', 1], ['<b>표준일 m/s</b>', 1], ['중량 환산 m/s', 1], ['TAS km/h', 1], ['ISA 차 °C', 1], ['중량 kg', 1]],
        K.bins.map(b => [`${f(b.lo, 0)}~${f(b.hi, 0)}`, f(b.sec, 0), f(b.h, 0), f(b.rocTape, 2), `<b>${f(b.rocStd, 2)}</b>`, f(b.rocW, 2), f(b.tas, 1), f(b.isaDev, 1), f(b.w, 0)]))
        + `<div class="hint" style="margin:6px 0">${F ? `상승률 = ${f(F.c0, 3)} ${F.c1 < 0 ? '−' : '+'} ${f(Math.abs(F.c1) * 1000, 3)} × 고도(km)${F.weighted ? ' (중량 환산 값으로)' : ''} → 실용 상승한도 <b>${f(F.service, 0)} m</b> · 절대 상승한도 <b>${f(F.absolute, 0)} m</b>${
            F.extrap ? ` <span class="warn">자료 고도(${f(F.hTop, 0)} m) 위로 외삽(참고값)</span>` : ''}` : '고도 칸이 3개 넘어야 상승한도를 맞춥니다.'}
          · 상승 구간 ${K.segs.length}개 (${K.segs.map(s => `${hm(s.t0)} ${f(s.h0, 0)} → ${f(s.h1, 0)} m`).join(', ')})</div><div id="perfClbPlot" class="plot" style="height:340px"></div>`
        : `<div class="hint">${N}. 상승률이 기준 넘게 최소 시간 이어진 구간이 없습니다.</div>`}</div>
    <div class="card"><h2>하강 성능</h2>${K.descent.length ? perfTbl('perfDsc', [['구간'], ['시간 s', 1], ['고도 m', 1], ['강하율 m/s', 1], ['TAS km/h', 1], ['활공비 (TAS ÷ 강하율)', 1], ['스로틀', 1], ['회전수', 1]],
        K.descent.map(x => [`${hm(x.t0)}~${hm(x.t1)}`, f(x.dur, 0), `${f(x.h0, 0)} → ${f(x.h1, 0)}`, f(x.rate, 2), f(x.tas, 1), f(x.glide, 1), f(x.thr, 1), f(x.rpm, 0)])) : `<div class="hint">${N}</div>`}</div>
    <div class="card"><h2>엔진 출력 추세 <span class="hint">공중 · 스로틀이 고정된 칸만 스로틀 값으로 묶음 · 보정 회전수 = N/√θ · 보정 토크 = Q/δ. 비행 비교로 같은 스로틀의 보정 값이 줄면 엔진 변화 의심</span></h2>
      ${P.engine.length ? perfTbl('perfEng', [['스로틀', 1], ['시간 s', 1], ['평균 기압고도 m', 1], ['ISA 차 °C', 1], ['회전수', 1], ['<b>보정 회전수</b>', 1], ['토크', 1], ['<b>보정 토크</b>', 1]],
        P.engine.map(x => [f(x.thr, 1), f(x.sec, 0), f(x.hp, 0), f(x.isaDev, 1), f(x.rpm, 0), `<b>${f(x.rpmC, 0)}</b>`, f(x.trq, 1), `<b>${f(x.trqC, 1)}</b>`]))
        + '<div class="row"><div class="fill"><div id="perfEngRpm" class="plot" style="height:280px"></div></div><div class="fill"><div id="perfEngTrq" class="plot" style="height:280px"></div></div></div>'
        : `<div class="hint">${N}. 스로틀 열과 회전수 · 토크 열이 있어야 합니다.</div>`}</div>`;
  $('#perfCopy').onclick = () => copyTables(['#perfCru', '#perfClb', '#perfDsc', '#perfEng'].filter(x => $(x)));
  drawPerfPlots();
}
function drawPerfPlots() {
  const P = S.perf, K = P.climb, F = K.fit, col = seriesPal(), L = (x, y) => ({ margin: { l: 60, r: 20, t: 10, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.25 }, xaxis: { title: { text: x } }, yaxis: { title: { text: y } } });
  const cd = $('#perfCruPlot');
  if (cd && !P.cruise.segs.some(s => isFinite(s.srAir) && isFinite(s.tas))) { cd.style.height = 'auto'; note(cd, '비항속거리를 구할 수 없어 그래프를 그리지 않았습니다. 연료량(또는 연료 소모율) 열이 있어야 합니다.'); }
  else if (cd) { clearNote(cd); drawPlot(cd, [{ type: 'scatter', mode: 'markers', name: '순항 구간', x: P.cruise.segs.map(s => s.tas), y: P.cruise.segs.map(s => s.srAir), text: P.cruise.segs.map(s => `${fmtT(s.t0)} · ${f(s.hp, 0)} m`), marker: { size: 10, color: col[0] } }],
    L('TAS (km/h)', '비항속거리 (km/kg)')); }
  if ($('#perfClbPlot')) {
    const same = K.bins.every(b => !(isFinite(b.rocStd) && isFinite(b.rocTape)) || Math.abs(b.rocStd - b.rocTape) < 1e-6);    // 외기온도 없음 → 표준일 = 테이프라인 (점이 겹쳐 한 벌만)
    const tr = [{ type: 'scatter', mode: 'markers', name: same ? '고도 칸 (표준일 = 테이프라인, 외기온도 없음)' : '고도 칸 표준일', x: K.bins.map(b => b.rocStd), y: K.bins.map(b => b.h), marker: { size: 9, color: col[0] } }];
    if (!same) tr.push({ type: 'scatter', mode: 'markers', name: '테이프라인', x: K.bins.map(b => b.rocTape), y: K.bins.map(b => b.h), marker: { size: 7, color: col[2], symbol: 'diamond-open' } });
    if (F) { const top = isFinite(F.absolute) ? F.absolute : F.hTop; tr.push({ type: 'scatter', mode: 'lines', name: '직선 맞춤', x: [F.c0, F.c0 + F.c1 * top], y: [0, top], line: { color: col[1], width: LINE_W.ref, dash: 'dot' } });
      if (isFinite(F.service)) tr.push({ type: 'scatter', mode: 'markers+text', name: '실용 상승한도', x: [PERF_SERVICE_ROC], y: [F.service], text: [`${f(F.service, 0)} m`], textposition: 'middle right', marker: { size: 10, color: col[3], symbol: 'x' } }); }
    drawPlot($('#perfClbPlot'), tr, Object.assign(L('상승률 (m/s)', '기압고도 (m)'), { showlegend: true }));
  }
  if ($('#perfEngRpm')) {
    const E = P.engine, x = E.map(e => e.thr);
    drawPlot($('#perfEngRpm'),
        [{ type: 'scatter', mode: 'lines+markers', name: '보정 회전수', x, y: E.map(e => e.rpmC), line: { color: col[0], width: 2 } }, { type: 'scatter', mode: 'markers', name: '회전수', x, y: E.map(e => e.rpm), marker: { color: col[2], symbol: 'circle-open', size: 8 } }],
        L('스로틀', '회전수'));
    drawPlot($('#perfEngTrq'),
        [{ type: 'scatter', mode: 'lines+markers', name: '보정 토크', x, y: E.map(e => e.trqC), line: { color: col[0], width: 2 } }, { type: 'scatter', mode: 'markers', name: '토크', x, y: E.map(e => e.trq), marker: { color: col[2], symbol: 'circle-open', size: 8 } }],
        L('스로틀', '토크'));
  }
}